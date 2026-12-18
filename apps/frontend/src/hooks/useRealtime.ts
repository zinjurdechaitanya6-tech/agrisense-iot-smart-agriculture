'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type {
  WsActuatorUpdateEvent,
  WsAlertEvent,
  WsAutomationDecisionEvent,
  WsCommandStatusEvent,
  WsDeviceStatusEvent,
  WsTelemetryEvent,
} from '@/types/api';

const WS_BASE_URL = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3001';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

export interface RealtimeCallbacks {
  onTelemetry?: (event: WsTelemetryEvent) => void;
  onDeviceStatus?: (event: WsDeviceStatusEvent) => void;
  onActuatorUpdate?: (event: WsActuatorUpdateEvent) => void;
  onAutomationDecision?: (event: WsAutomationDecisionEvent) => void;
  onAlertNew?: (event: WsAlertEvent) => void;
  onCommandStatus?: (event: WsCommandStatusEvent) => void;
}

export function useRealtime(
  token: string | null,
  deviceIds: string[],
  callbacks: RealtimeCallbacks,
) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (!token) {
      setConnectionState('disconnected');
      return;
    }

    setConnectionState('connecting');
    const socket = io(`${WS_BASE_URL}/realtime`, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 2000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionState('connected');
      setSubscriptionError(null);
      for (const deviceId of deviceIds) {
        socket.emit('subscribe:device', { deviceId }, (ack?: { subscribed?: boolean; error?: string }) => {
          if (ack && !ack.subscribed) {
            setSubscriptionError(ack.error || `Failed to subscribe to ${deviceId}`);
          }
        });
      }
    });

    socket.io.on('reconnect_attempt', () => {
      setConnectionState('reconnecting');
    });

    socket.on('disconnect', () => {
      setConnectionState('disconnected');
    });

    socket.on('connect_error', () => {
      setConnectionState('error');
    });

    socket.on('telemetry:update', (ev: WsTelemetryEvent) => callbacksRef.current.onTelemetry?.(ev));
    socket.on('device:status', (ev: WsDeviceStatusEvent) => callbacksRef.current.onDeviceStatus?.(ev));
    socket.on('actuator:update', (ev: WsActuatorUpdateEvent) => callbacksRef.current.onActuatorUpdate?.(ev));
    socket.on('automation:decision', (ev: WsAutomationDecisionEvent) =>
      callbacksRef.current.onAutomationDecision?.(ev),
    );
    socket.on('alert:new', (ev: WsAlertEvent) => callbacksRef.current.onAlertNew?.(ev));
    socket.on('command:status', (ev: WsCommandStatusEvent) => callbacksRef.current.onCommandStatus?.(ev));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, deviceIds.join(',')]);

  return { connectionState, subscriptionError };
}
