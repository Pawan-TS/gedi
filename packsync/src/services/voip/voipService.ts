import { AndroidAudioTypePresets, AudioSession } from '@livekit/react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  ConnectionState,
  RemoteAudioTrack,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type ReconnectContext,
  type RemoteTrack,
} from 'livekit-client';
import { PermissionsAndroid, Platform } from 'react-native';

import { VOIP_CONFIG } from '@/config/constants';
import { getEnv } from '@/config/env';
import { setTtsDuckingListener } from '@/services/tts/ttsService';
import {
  computeReconnectDelayMs,
  computeShouldPublishMic,
  computeTargetRemoteVolume,
  createInitialVoipSnapshot,
  deriveAudioRouteLabel,
  type VoipStateSnapshot,
} from '@/services/voip/voipController';
import { fetchLiveKitToken, VoipConfigurationError } from '@/services/voip/voipTokenService';
import type { VoipMicMode } from '@/store/settingsStore';

type SnapshotListener = (snapshot: VoipStateSnapshot) => void;

class VoipService {
  private snapshot: VoipStateSnapshot = createInitialVoipSnapshot('open_mic');
  private listeners = new Set<SnapshotListener>();

  private room: Room | null = null;
  private activeRideId: string | null = null;
  private desiredConnected = false;
  private isConnecting = false;
  private audioSessionStarted = false;

  private netInfoUnsub: (() => void) | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;

  getSnapshot(): VoipStateSnapshot {
    return this.snapshot;
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private updateSnapshot(partial: Partial<VoipStateSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      ...partial,
    };
    this.snapshot = {
      ...this.snapshot,
      isMicTransmitting: computeShouldPublishMic({
        connectionState: this.snapshot.connectionState,
        micMode: this.snapshot.micMode,
        isMuted: this.snapshot.isMuted,
        isPttPressed: this.snapshot.isPttPressed,
        micPermissionDenied: this.snapshot.micPermissionDenied,
      }),
    };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  async connect(rideId: string, initialMicMode: VoipMicMode): Promise<void> {
    if (this.activeRideId === rideId && this.desiredConnected && this.room) {
      await this.setMicMode(initialMicMode);
      return;
    }

    await this.disconnect();

    const env = getEnv();
    if (!env.livekitUrl && !env.supabaseUrl) {
      this.updateSnapshot({
        connectionState: 'unconfigured',
        micMode: initialMicMode,
        statusDetail: 'LiveKit URL not configured',
      });
      return;
    }

    this.activeRideId = rideId;
    this.desiredConnected = true;
    this.reconnectAttempt = 0;
    this.updateSnapshot({
      ...createInitialVoipSnapshot(initialMicMode),
      connectionState: 'connecting',
      statusDetail: 'Joining pack voice',
    });

    setTtsDuckingListener((ducked) => {
      this.setDuckedByTts(ducked);
    });

    this.netInfoUnsub = NetInfo.addEventListener((state) => {
      const reachable = Boolean(state.isConnected && state.isInternetReachable !== false);
      if (!this.desiredConnected) {
        return;
      }
      if (!reachable) {
        if (this.snapshot.connectionState !== 'offline_paused') {
          this.updateSnapshot({
            connectionState: 'offline_paused',
            statusDetail: 'Cell signal lost · voice paused',
          });
        }
      } else if (
        this.snapshot.connectionState === 'offline_paused' ||
        this.snapshot.connectionState === 'disconnected'
      ) {
        this.scheduleReconnect(250);
      }
    });

    const micGranted = await this.ensureMicrophonePermission();
    this.updateSnapshot({
      micPermissionDenied: !micGranted,
      isMuted: !micGranted,
    });

    await this.startNativeAudioSession();
    await this.establishRoomConnection();
  }

  async disconnect(): Promise<void> {
    this.desiredConnected = false;
    this.activeRideId = null;
    this.reconnectAttempt = 0;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.netInfoUnsub?.();
    this.netInfoUnsub = null;
    setTtsDuckingListener(null);

    const existingRoom = this.room;
    this.room = null;
    if (existingRoom) {
      try {
        existingRoom.removeAllListeners();
        await existingRoom.disconnect(true);
      } catch {
        // Ignore teardown errors during disconnect
      }
    }

    await this.stopNativeAudioSession();

    this.updateSnapshot({
      ...createInitialVoipSnapshot(this.snapshot.micMode),
      connectionState: 'disconnected',
      statusDetail: null,
    });
  }

  async setMicMode(mode: VoipMicMode): Promise<void> {
    this.updateSnapshot({
      micMode: mode,
      isPttPressed: mode === 'open_mic' ? false : this.snapshot.isPttPressed,
    });
    await this.syncLocalMicrophoneTrack();
  }

  async toggleMute(): Promise<void> {
    if (this.snapshot.micPermissionDenied) {
      const granted = await this.ensureMicrophonePermission();
      if (!granted) {
        return;
      }
      this.updateSnapshot({ micPermissionDenied: false, isMuted: false });
      await this.syncLocalMicrophoneTrack();
      return;
    }

    this.updateSnapshot({
      isMuted: !this.snapshot.isMuted,
      isPttPressed: false,
    });
    await this.syncLocalMicrophoneTrack();
  }

  async setPttPressed(pressed: boolean): Promise<void> {
    if (this.snapshot.micMode !== 'ptt') {
      return;
    }
    if (pressed && this.snapshot.isMuted) {
      // Unmute seamlessly if rider holds PTT while muted
      this.updateSnapshot({ isMuted: false, isPttPressed: true });
    } else {
      this.updateSnapshot({ isPttPressed: pressed });
    }
    await this.syncLocalMicrophoneTrack();
  }

  setDuckedByTts(ducked: boolean): void {
    this.updateSnapshot({ isDuckedByTts: ducked });
    const targetVolume = computeTargetRemoteVolume(ducked);

    void AudioSession.setDefaultRemoteAudioTrackVolume(targetVolume).catch(() => {});

    if (!this.room) {
      return;
    }
    for (const participant of this.room.remoteParticipants.values()) {
      try {
        participant.setVolume(targetVolume, Track.Source.Microphone);
      } catch {
        // Ignore individual participant volume errors
      }
    }
  }

  private async ensureMicrophonePermission(): Promise<boolean> {
    if (Platform.OS !== 'android') {
      return true;
    }
    try {
      const alreadyGranted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      );
      if (alreadyGranted) {
        return true;
      }
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      return result === PermissionsAndroid.RESULTS.GRANTED;
    } catch {
      return false;
    }
  }

  private async startNativeAudioSession(): Promise<void> {
    if (this.audioSessionStarted) {
      return;
    }
    try {
      await AudioSession.configureAudio({
        android: {
          preferredOutputList: ['bluetooth', 'headset', 'speaker', 'earpiece'],
          audioTypeOptions: AndroidAudioTypePresets.communication,
        },
        ios: {
          defaultOutput: 'speaker',
        },
      });
      await AudioSession.startAudioSession();
      this.audioSessionStarted = true;

      const outputs = await AudioSession.getAudioOutputs().catch(() => []);
      this.updateSnapshot({
        audioRouteLabel: deriveAudioRouteLabel(outputs),
      });
    } catch {
      // Do not crash ride screen if audio hardware is busy
    }
  }

  private async stopNativeAudioSession(): Promise<void> {
    if (!this.audioSessionStarted) {
      return;
    }
    this.audioSessionStarted = false;
    try {
      await AudioSession.stopAudioSession();
    } catch {
      // Ignore cleanup failures
    }
  }

  private async establishRoomConnection(): Promise<void> {
    const rideId = this.activeRideId;
    if (!this.desiredConnected || !rideId || this.isConnecting) {
      return;
    }
    this.isConnecting = true;

    try {
      const { token, livekitUrl } = await fetchLiveKitToken(rideId);
      if (!this.desiredConnected || this.activeRideId !== rideId) {
        return;
      }

      if (this.room) {
        this.room.removeAllListeners();
        await this.room.disconnect(true).catch(() => {});
        this.room = null;
      }

      const room = new Room({
        adaptiveStream: false,
        dynacast: false,
        stopLocalTrackOnUnpublish: false,
        audioCaptureDefaults: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        publishDefaults: {
          audioPreset: {
            maxBitrate: VOIP_CONFIG.opusMaxBitrateBps,
          },
          dtx: VOIP_CONFIG.dtx,
          red: VOIP_CONFIG.red,
          forceStereo: false,
          stopMicTrackOnMute: false,
        },
        reconnectPolicy: {
          nextRetryDelayInMs: (context: ReconnectContext) => {
            if (!this.desiredConnected || context.retryCount >= VOIP_CONFIG.reconnectMaxAttempts) {
              return null;
            }
            return computeReconnectDelayMs(context.retryCount);
          },
        },
      });

      this.attachRoomListeners(room, rideId);
      this.room = room;

      await room.connect(livekitUrl, token, {
        autoSubscribe: true,
        maxRetries: 3,
      });

      if (!this.desiredConnected || this.activeRideId !== rideId) {
        await room.disconnect(true).catch(() => {});
        return;
      }

      this.reconnectAttempt = 0;
      this.updateSnapshot({
        connectionState: 'connected',
        statusDetail: null,
      });

      await this.syncLocalMicrophoneTrack();
    } catch (error: unknown) {
      if (!this.desiredConnected || this.activeRideId !== rideId) {
        return;
      }
      if (error instanceof VoipConfigurationError) {
        this.updateSnapshot({
          connectionState: 'unconfigured',
          statusDetail: 'LiveKit not configured',
        });
        return;
      }

      const net = await NetInfo.fetch().catch(() => null);
      const isReachable = net ? Boolean(net.isConnected && net.isInternetReachable !== false) : true;

      if (!isReachable) {
        this.updateSnapshot({
          connectionState: 'offline_paused',
          statusDetail: 'Cell signal lost · voice paused',
        });
      } else {
        this.updateSnapshot({
          connectionState: 'reconnecting',
          statusDetail: 'Reconnecting voice...',
        });
        this.scheduleReconnect();
      }
    } finally {
      this.isConnecting = false;
    }
  }

  private attachRoomListeners(room: Room, rideId: string): void {
    room
      .on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
        if (!this.desiredConnected || this.activeRideId !== rideId) {
          return;
        }
        if (state === ConnectionState.Connected) {
          this.updateSnapshot({ connectionState: 'connected', statusDetail: null });
        } else if (
          state === ConnectionState.Reconnecting ||
          state === ConnectionState.SignalReconnecting
        ) {
          this.updateSnapshot({
            connectionState: 'reconnecting',
            statusDetail: 'Reconnecting voice...',
          });
        }
      })
      .on(RoomEvent.Reconnecting, () => {
        if (!this.desiredConnected) return;
        this.updateSnapshot({
          connectionState: 'reconnecting',
          statusDetail: 'Reconnecting voice...',
        });
      })
      .on(RoomEvent.Reconnected, () => {
        if (!this.desiredConnected) return;
        this.reconnectAttempt = 0;
        this.updateSnapshot({
          connectionState: 'connected',
          statusDetail: null,
        });
        void this.syncLocalMicrophoneTrack();
      })
      .on(RoomEvent.Disconnected, () => {
        if (!this.desiredConnected || this.activeRideId !== rideId) {
          return;
        }
        this.updateSnapshot({
          connectionState: 'reconnecting',
          activeSpeakerNames: [],
          isLocalSpeaking: false,
          statusDetail: 'Voice dropped · retrying',
        });
        this.scheduleReconnect();
      })
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio && track instanceof RemoteAudioTrack) {
          const targetVolume = computeTargetRemoteVolume(this.snapshot.isDuckedByTts);
          track.setVolume(targetVolume);
        }
      })
      .on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        const remoteNames: string[] = [];
        let localSpeaking = false;
        const localIdentity = room.localParticipant.identity;

        for (const speaker of speakers) {
          if (speaker.identity === localIdentity) {
            localSpeaking = true;
          } else {
            remoteNames.push(speaker.name || 'Rider');
          }
        }

        this.updateSnapshot({
          activeSpeakerNames: remoteNames,
          isLocalSpeaking: localSpeaking,
        });
      })
      .on(RoomEvent.MediaDevicesError, () => {
        this.updateSnapshot({
          micPermissionDenied: true,
          isMuted: true,
          statusDetail: 'Mic unavailable · listen only',
        });
      });
  }

  private scheduleReconnect(explicitDelayMs?: number): void {
    if (!this.desiredConnected || !this.activeRideId) {
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    const delayMs =
      explicitDelayMs ??
      computeReconnectDelayMs(
        this.reconnectAttempt,
        VOIP_CONFIG.reconnectBaseDelayMs,
        VOIP_CONFIG.reconnectMaxDelayMs,
      );
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.establishRoomConnection();
    }, delayMs);
  }

  private async syncLocalMicrophoneTrack(): Promise<void> {
    const room = this.room;
    if (!room || room.state !== ConnectionState.Connected) {
      return;
    }

    const shouldPublish = computeShouldPublishMic({
      connectionState: this.snapshot.connectionState,
      micMode: this.snapshot.micMode,
      isMuted: this.snapshot.isMuted,
      isPttPressed: this.snapshot.isPttPressed,
      micPermissionDenied: this.snapshot.micPermissionDenied,
    });

    try {
      await room.localParticipant.setMicrophoneEnabled(shouldPublish, {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
    } catch {
      // Never crash ride mode if microphone hardware temporarily fails
    }
  }
}

export const voipService = new VoipService();
