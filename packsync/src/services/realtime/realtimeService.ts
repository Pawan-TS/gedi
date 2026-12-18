import NetInfo from '@react-native-community/netinfo';
import type { RealtimeChannel } from '@supabase/supabase-js';

import {
  validateAlertPayload,
  validateLeavePayload,
  validatePositionPayload,
  validateRideEndPayload,
} from '@/services/realtime/payloadValidator';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/realtime/supabaseClient';
import type { AlertPayload, LeavePayload, PositionPayload, RideEndPayload } from '@/types/events';

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface RealtimeListeners {
  onPosition: (payload: PositionPayload, receivedAtMs: number) => void;
  onAlert?: (payload: AlertPayload, receivedAtMs: number) => void;
  onLeave: (payload: LeavePayload) => void;
  onRideEnd: (payload: RideEndPayload) => void;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
}

export function buildRideTopic(rideId: string): string {
  return `ride:${rideId}`;
}

class RealtimeService {
  private channel: RealtimeChannel | null = null;
  private activeRideId: string | null = null;
  private status: RealtimeConnectionStatus = 'disconnected';
  private listeners: RealtimeListeners | null = null;

  private lastPublishAtMs = 0;
  private pendingLatestPos: PositionPayload | null = null;
  private isOnline = true;
  private netInfoUnsub: (() => void) | null = null;

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.listeners?.onStatusChange?.(next);
    }
  }

  async connect(rideId: string, listeners: RealtimeListeners): Promise<void> {
    if (!isSupabaseConfigured()) {
      this.setStatus('disconnected');
      return;
    }

    if (this.activeRideId === rideId && this.channel) {
      this.listeners = listeners;
      return;
    }

    await this.disconnect();

    this.activeRideId = rideId;
    this.listeners = listeners;
    this.setStatus('connecting');

    this.netInfoUnsub = NetInfo.addEventListener((state) => {
      const reachable = Boolean(state.isConnected && state.isInternetReachable !== false);
      const wasOffline = !this.isOnline;
      this.isOnline = reachable;

      if (reachable && wasOffline) {
        void this.flushPendingPosition();
      }
    });

    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session?.access_token) {
      await supabase.realtime.setAuth(sessionData.session.access_token);
    }

    const topic = buildRideTopic(rideId);
    const channel = supabase.channel(topic, {
      config: {
        private: true,
        broadcast: { self: false, ack: false },
      },
    });

    channel
      .on('broadcast', { event: 'pos' }, ({ payload }) => {
        const validated = validatePositionPayload(payload);
        if (validated) {
          this.listeners?.onPosition(validated, Date.now());
        }
      })
      .on('broadcast', { event: 'alert' }, ({ payload }) => {
        const validated = validateAlertPayload(payload);
        if (validated) {
          this.listeners?.onAlert?.(validated, Date.now());
        }
      })
      .on('broadcast', { event: 'leave' }, ({ payload }) => {
        const validated = validateLeavePayload(payload);
        if (validated) {
          this.listeners?.onLeave(validated);
        }
      })
      .on('broadcast', { event: 'ride_end' }, ({ payload }) => {
        const validated = validateRideEndPayload(payload);
        if (validated) {
          this.listeners?.onRideEnd(validated);
        }
      });

    this.channel = channel;

    channel.subscribe((subscribeStatus) => {
      if (subscribeStatus === 'SUBSCRIBED') {
        this.setStatus('connected');
        void this.flushPendingPosition();
      } else if (
        subscribeStatus === 'CHANNEL_ERROR' ||
        subscribeStatus === 'TIMED_OUT' ||
        subscribeStatus === 'CLOSED'
      ) {
        this.setStatus('disconnected');
      }
    });
  }

  async disconnect(): Promise<void> {
    this.netInfoUnsub?.();
    this.netInfoUnsub = null;
    this.pendingLatestPos = null;
    this.lastPublishAtMs = 0;
    this.activeRideId = null;
    this.listeners = null;

    if (this.channel) {
      const supabase = getSupabaseClient();
      const ch = this.channel;
      this.channel = null;
      await supabase.removeChannel(ch);
    }

    this.setStatus('disconnected');
  }

  /**
   * Throttles to the adaptive polling interval and coalesces when offline:
   * keeps only the latest position and never replays stale breadcrumbs.
   */
  async publishPosition(payload: PositionPayload, minIntervalMs: number): Promise<void> {
    const nowMs = Date.now();
    // Allow small jitter tolerance (85%) so 3s/15s GPS callbacks aren't skipped by a few ms
    if (nowMs - this.lastPublishAtMs < minIntervalMs * 0.85) {
      this.pendingLatestPos = payload;
      return;
    }

    if (!this.isOnline || !this.channel || this.status !== 'connected') {
      this.pendingLatestPos = payload;
      return;
    }

    this.pendingLatestPos = null;
    this.lastPublishAtMs = nowMs;

    const result = await this.channel.send({
      type: 'broadcast',
      event: 'pos',
      payload,
    });

    if (result !== 'ok') {
      this.pendingLatestPos = payload;
    }
  }

  private async flushPendingPosition(): Promise<void> {
    if (!this.pendingLatestPos || !this.channel || this.status !== 'connected') {
      return;
    }
    const latest = this.pendingLatestPos;
    this.pendingLatestPos = null;
    this.lastPublishAtMs = Date.now();

    await this.channel.send({
      type: 'broadcast',
      event: 'pos',
      payload: latest,
    });
  }

  /**
   * Background screen-off fallback: sends latest-only position over Supabase Realtime REST
   * (`httpSend`) when the WebSocket is suspended by iOS/Android.
   */
  async publishPositionFromBackground(
    rideId: string,
    payload: PositionPayload,
    minIntervalMs: number,
  ): Promise<void> {
    if (!isSupabaseConfigured()) {
      return;
    }

    const nowMs = Date.now();
    if (nowMs - this.lastPublishAtMs < minIntervalMs * 0.85) {
      return;
    }
    this.lastPublishAtMs = nowMs;

    // Prefer live WebSocket if still connected
    if (this.channel && this.activeRideId === rideId && this.status === 'connected') {
      await this.channel.send({
        type: 'broadcast',
        event: 'pos',
        payload,
      });
      return;
    }

    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.access_token) {
      return;
    }
    await supabase.realtime.setAuth(sessionData.session.access_token);

    const restChannel = supabase.channel(buildRideTopic(rideId), {
      config: { private: true },
    });

    try {
      await restChannel.httpSend('pos', payload);
    } finally {
      await supabase.removeChannel(restChannel);
    }
  }

  /**
   * High-priority alert broadcast (e.g. Sweep HOLD_UP).
   * Uses the live WebSocket when connected, with REST `httpSend` fallback for <2s delivery.
   */
  async broadcastAlert(rideId: string, payload: AlertPayload): Promise<boolean> {
    if (!isSupabaseConfigured()) {
      return false;
    }

    if (this.channel && this.activeRideId === rideId && this.status === 'connected') {
      const result = await this.channel.send({
        type: 'broadcast',
        event: 'alert',
        payload,
      });
      if (result === 'ok') {
        return true;
      }
    }

    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.access_token) {
      return false;
    }
    await supabase.realtime.setAuth(sessionData.session.access_token);

    const restChannel = supabase.channel(buildRideTopic(rideId), {
      config: { private: true },
    });

    try {
      await restChannel.httpSend('alert', payload);
      return true;
    } catch {
      return false;
    } finally {
      await supabase.removeChannel(restChannel);
    }
  }

  async broadcastLeave(payload: LeavePayload): Promise<void> {
    if (!this.channel || this.status !== 'connected') {
      return;
    }
    await this.channel.send({
      type: 'broadcast',
      event: 'leave',
      payload,
    });
  }

  async broadcastRideEnd(payload: RideEndPayload): Promise<void> {
    if (!this.channel || this.status !== 'connected') {
      return;
    }
    await this.channel.send({
      type: 'broadcast',
      event: 'ride_end',
      payload,
    });
  }
}

export const realtimeService = new RealtimeService();
