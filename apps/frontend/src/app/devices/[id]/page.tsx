'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ActuatorControlsPanel } from '@/components/ActuatorControlsPanel';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { useRealtime } from '@/hooks/useRealtime';
import { apiFetch, ApiError } from '@/lib/api';
import type {
  ActuatorCommand,
  ActuatorState,
  ActuatorsResponse,
  AutomationRule,
  Device,
  TelemetryHistoryResponse,
  TelemetryReading,
} from '@/types/api';

export default function DeviceDetailPage() {
  const params = useParams<{ id: string }>();
  const deviceParam = decodeURIComponent(params.id);
  const { user, token } = useAuth();

  const [device, setDevice] = useState<Device | null>(null);
  const [readings, setReadings] = useState<TelemetryReading[]>([]);
  const [states, setStates] = useState<ActuatorState[]>([]);
  const [commands, setCommands] = useState<ActuatorCommand[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [dev, hist, act, ruleList] = await Promise.all([
        apiFetch<Device>(`/devices/${encodeURIComponent(deviceParam)}`, { token }),
        apiFetch<TelemetryHistoryResponse>(
          `/devices/${encodeURIComponent(deviceParam)}/telemetry?page=1&limit=15`,
          { token },
        ),
        apiFetch<ActuatorsResponse>(
          `/devices/${encodeURIComponent(deviceParam)}/actuators`,
          { token },
        ),
        apiFetch<AutomationRule[]>(
          `/devices/${encodeURIComponent(deviceParam)}/automation-rules`,
          { token },
        ),
      ]);
      setDevice(dev);
      setReadings(hist.items);
      setStates(act.states);
      setCommands(act.recentCommands);
      setRules(ruleList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load device details');
    } finally {
      setLoading(false);
    }
  }, [token, deviceParam]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const { connectionState } = useRealtime(token, device ? [device.deviceId] : [], {
    onTelemetry: (ev) => {
      if (ev.deviceId !== device?.deviceId) return;
      setReadings((prev) => [
        {
          id: `live-${ev.recordedAt}`,
          deviceId: ev.deviceId,
          messageId: 'live',
          schemaVersion: 1,
          sensors: ev.sensors,
          recordedAt: ev.recordedAt,
          ingestedAt: new Date().toISOString(),
        },
        ...prev.slice(0, 14),
      ]);
    },
    onDeviceStatus: (ev) => {
      if (ev.deviceId !== device?.deviceId) return;
      setDevice((prev) => (prev ? { ...prev, status: ev.status, lastSeenAt: ev.timestamp } : prev));
    },
    onActuatorUpdate: (ev) => {
      if (ev.deviceId !== device?.deviceId) return;
      setStates((prev) =>
        prev.map((s) =>
          s.actuatorType === ev.actuator
            ? { ...s, reportedState: ev.reportedState, updatedAt: ev.updatedAt }
            : s,
        ),
      );
    },
    onCommandStatus: (ev) => {
      if (ev.deviceId !== device?.deviceId) return;
      setCommands((prev) =>
        prev.map((c) => (c.id === ev.commandId ? { ...c, status: ev.status } : c)),
      );
    },
  });

  return (
    <AppShell connectionState={connectionState}>
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Loading device details...
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      ) : device ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{device.name}</h1>
              <p className="text-sm text-slate-500 font-mono">{device.deviceId}</p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                device.status === 'ONLINE'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {device.status}
            </span>
          </div>

          {user && token && (
            <ActuatorControlsPanel
              deviceUid={device.deviceId}
              deviceStatus={device.status}
              userRole={user.role}
              token={token}
              states={states}
              recentCommands={commands}
              onCommandSubmitted={(cmd) => setCommands((prev) => [cmd, ...prev])}
            />
          )}

          {/* Automation Rules */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Configured Automation Rules</h2>
            {rules.length === 0 ? (
              <p className="text-xs text-slate-500">No automation rules configured for this device.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {rules.map((r) => (
                  <div key={r.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1">
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span>{r.actuatorType}</span>
                      <span className={r.enabled ? 'text-emerald-700' : 'text-slate-400'}>
                        {r.enabled ? 'ENABLED' : 'DISABLED'}
                      </span>
                    </div>
                    <div>ON: {r.onThreshold} | OFF: {r.offThreshold}</div>
                    <div>Max Runtime: {r.maxRuntimeSec}s | Cooldown: {r.cooldownSec}s</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Historical Readings */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 overflow-x-auto">
            <h2 className="text-base font-semibold text-slate-900">Recent Telemetry Readings</h2>
            {readings.length === 0 ? (
              <p className="text-xs text-slate-500">No telemetry readings recorded yet.</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Recorded At</th>
                    <th className="px-3 py-2">Soil Moisture</th>
                    <th className="px-3 py-2">Temperature</th>
                    <th className="px-3 py-2">Humidity</th>
                    <th className="px-3 py-2">Light</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {readings.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2">{new Date(r.recordedAt).toLocaleString()}</td>
                      <td className="px-3 py-2">{r.sensors.soilMoisture}%</td>
                      <td className="px-3 py-2">{r.sensors.temperature} °C</td>
                      <td className="px-3 py-2">{r.sensors.humidity}%</td>
                      <td className="px-3 py-2">{r.sensors.lightIntensity} lux</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
