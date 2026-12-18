import { VOIP_CONFIG } from '@/config/constants';
import type { VoipMicMode } from '@/store/settingsStore';

export type VoipConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline_paused'
  | 'unconfigured';

export interface VoipStateSnapshot {
  connectionState: VoipConnectionState;
  micMode: VoipMicMode;
  isMuted: boolean;
  isPttPressed: boolean;
  isMicTransmitting: boolean;
  isDuckedByTts: boolean;
  micPermissionDenied: boolean;
  activeSpeakerNames: string[];
  isLocalSpeaking: boolean;
  audioRouteLabel: string;
  statusDetail: string | null;
}

export function createInitialVoipSnapshot(micMode: VoipMicMode = 'open_mic'): VoipStateSnapshot {
  return {
    connectionState: 'disconnected',
    micMode,
    isMuted: false,
    isPttPressed: false,
    isMicTransmitting: false,
    isDuckedByTts: false,
    micPermissionDenied: false,
    activeSpeakerNames: [],
    isLocalSpeaking: false,
    audioRouteLabel: 'AUDIO',
    statusDetail: null,
  };
}

export function computeShouldPublishMic(params: {
  connectionState: VoipConnectionState;
  micMode: VoipMicMode;
  isMuted: boolean;
  isPttPressed: boolean;
  micPermissionDenied: boolean;
}): boolean {
  if (params.micPermissionDenied || params.isMuted) {
    return false;
  }
  if (params.connectionState !== 'connected') {
    return false;
  }
  if (params.micMode === 'ptt') {
    return params.isPttPressed;
  }
  return true;
}

export function computeTargetRemoteVolume(isDuckedByTts: boolean): number {
  return isDuckedByTts ? VOIP_CONFIG.duckedRemoteVolume : VOIP_CONFIG.normalRemoteVolume;
}

export function computeReconnectDelayMs(
  retryCount: number,
  baseDelayMs: number = VOIP_CONFIG.reconnectBaseDelayMs,
  maxDelayMs: number = VOIP_CONFIG.reconnectMaxDelayMs,
): number {
  const safeCount = Math.max(0, Math.floor(retryCount));
  const rawDelay = baseDelayMs * Math.pow(2, Math.min(safeCount, 10));
  return Math.min(maxDelayMs, rawDelay);
}

export function deriveAudioRouteLabel(availableOutputs: string[]): string {
  if (availableOutputs.includes('bluetooth')) {
    return 'BT';
  }
  if (availableOutputs.includes('headset')) {
    return 'WIRED';
  }
  if (availableOutputs.includes('speaker') || availableOutputs.includes('force_speaker')) {
    return 'SPK';
  }
  return 'AUDIO';
}
