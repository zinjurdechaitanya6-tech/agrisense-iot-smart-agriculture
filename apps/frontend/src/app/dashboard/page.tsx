'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Cpu,
  Droplets,
  Lightbulb,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import { ActuatorControlsPanel } from '@/components/ActuatorControlsPanel';
import { AppShell } from '@/components/AppShell';
import { ChartPoint, TelemetryCharts } from '@/components/TelemetryCharts';
import { useAuth } from '@/context/AuthContext';
import { useRealtime } from '@/hooks/useRealtime';
import { apiFetch, ApiError } from '@/lib/api';
import type {
  ActuatorCommand,
  ActuatorState,
  ActuatorsResponse,
  Alert,
  AutomationRule,
  Device,
  TelemetryHistoryResponse,
  WsAutomationDecisionEvent,
} from '@/types/api';

function isStale(isoTime?: string | null): boolean {
  if (!isoTime) return true;
  return Date.now() - new Date(isoTime).getTime() > 60_000;
}

export default function DashboardPage() {
  const { user, token } = useAuth();
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [latestSensors, setLatestSensors] = useState<{
    soilMoisture: number;
    temperature: number;
    humidity: number;
    lightIntensity: number;
    recordedAt: string;
  } | null>(null);
  const [actuatorStates, setActuatorStates] = useState<ActuatorState[]>([]);
  const [recentCommands, setRecentCommands] = useState<ActuatorCommand[]>([]);
  const [soilThresholds, setSoilThresholds] = useState<{
    onThreshold: number;
    offThreshold: number;
  } | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [automationFeed, setAutomationFeed] = useState<WsAutomationDecisionEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const selectedDevice = useMemo(
    () => devices.find((d) => d.deviceId === selectedDeviceId) || null,
    [devices, selectedDeviceId],
  );

  const loadDevicesAndAlerts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [devList, alertList] = await Promise.all([
        apiFetch<Device[]>('/devices', { token }),
        apiFetch<Alert[]>('/alerts?resolved=false', { token }),
      ]);
      setDevices(devList);
      setAlerts(alertList);
      if (devList.length > 0) {
        setSelectedDeviceId((prev) => prev || devList[0].deviceId);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadDevicesAndAlerts();
  }, [loadDevicesAndAlerts]);

  const loadSelectedDeviceData = useCallback(async () => {
    if (!token || !selectedDeviceId) return;
    try {
      const [history, actRes, rules] = await Promise.all([
        apiFetch<TelemetryHistoryResponse>(
          `/devices/${encodeURIComponent(selectedDeviceId)}/telemetry?page=1&limit=30`,
          { token },
        ),
        apiFetch<ActuatorsResponse>(
          `/devices/${encodeURIComponent(selectedDeviceId)}/actuators`,
          { token },
        ),
        apiFetch<AutomationRule[]>(
          `/devices/${encodeURIComponent(selectedDeviceId)}/automation-rules`,
          { token },
        ).catch(() => [] as AutomationRule[]),
      ]);
      const pumpRule = Array.isArray(rules)
        ? rules.find((r) => r.actuatorType === 'WATER_PUMP')
        : undefined;
      setSoilThresholds(
        pumpRule
          ? { onThreshold: pumpRule.onThreshold, offThreshold: pumpRule.offThreshold }
          : null,
      );
      const ordered = [...history.items].reverse();
      setChartData(
        ordered.map((r) => ({
          timeLabel: new Date(r.recordedAt).toLocaleTimeString(),
          soilMoisture: r.sensors.soilMoisture,
          temperature: r.sensors.temperature,
          humidity: r.sensors.humidity,
          lightIntensity: r.sensors.lightIntensity,
        })),
      );
      if (history.items.length > 0) {
        const latest = history.items[0];
        setLatestSensors({
          ...latest.sensors,
          recordedAt: latest.recordedAt,
        });
      } else {
        setLatestSensors(null);
      }
      setActuatorStates(actRes.states);
      setRecentCommands(actRes.recentCommands);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load device telemetry');
    }
  }, [token, selectedDeviceId]);

  useEffect(() => {
    void loadSelectedDeviceData();
  }, [loadSelectedDeviceData]);

  const ownedDeviceIds = useMemo(() => devices.map((d) => d.deviceId), [devices]);

  const { connectionState } = useRealtime(token, ownedDeviceIds, {
    onTelemetry: (ev) => {
      if (ev.deviceId !== selectedDeviceId) return;
      setLatestSensors({ ...ev.sensors, recordedAt: ev.recordedAt });
      setChartData((prev) => [
        ...prev.slice(-29),
        {
          timeLabel: new Date(ev.recordedAt).toLocaleTimeString(),
          ...ev.sensors,
        },
      ]);
    },
    onDeviceStatus: (ev) => {
      setDevices((prev) =>
        prev.map((d) =>
          d.deviceId === ev.deviceId
            ? { ...d, status: ev.status, lastSeenAt: ev.timestamp }
            : d,
        ),
      );
    },
    onActuatorUpdate: (ev) => {
      if (ev.deviceId !== selectedDeviceId) return;
      setActuatorStates((prev) => {
        const exists = prev.some((s) => s.actuatorType === ev.actuator);
        if (!exists) {
          return [
            ...prev,
            {
              id: ev.actuator,
              deviceId: ev.deviceId,
              actuatorType: ev.actuator,
              desiredState: ev.reportedState,
              reportedState: ev.reportedState,
              lastChangedAt: ev.updatedAt,
              cooldownUntil: null,
              manualOverrideUntil: null,
              updatedAt: ev.updatedAt,
            },
          ];
        }
        return prev.map((s) =>
          s.actuatorType === ev.actuator
            ? { ...s, reportedState: ev.reportedState, updatedAt: ev.updatedAt }
            : s,
        );
      });
    },
    onCommandStatus: (ev) => {
      if (ev.deviceId !== selectedDeviceId) return;
      setRecentCommands((prev) =>
        prev.map((c) => (c.id === ev.commandId ? { ...c, status: ev.status } : c)),
      );
    },
    onAutomationDecision: (ev) => {
      setAutomationFeed((prev) => [ev, ...prev].slice(0, 10));
    },
    onAlertNew: (ev) => {
      setAlerts((prev) => [
        {
          id: ev.id,
          deviceId: ev.deviceId,
          severity: ev.severity,
          category: ev.category,
          message: ev.message,
          acknowledged: false,
          resolved: false,
          createdAt: ev.createdAt,
          acknowledgedAt: null,
          resolvedAt: null,
          device: { deviceId: ev.deviceId, name: ev.deviceId },
        },
        ...prev,
      ]);
    },
  });

  const onlineCount = devices.filter((d) => d.status === 'ONLINE').length;
  const staleReading = latestSensors ? isStale(latestSensors.recordedAt) : false;

  return (
    <AppShell connectionState={connectionState}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Greenhouse Overview</h1>
            <p className="text-sm text-slate-500">
              Real-time monitoring, actuator control, and active safety alerts.
            </p>
          </div>
          {devices.length > 0 && (
            <select
              aria-label="Select device"
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.deviceId}>
                  {d.name} ({d.deviceId}) — {d.status}
                </option>
              ))}
            </select>
          )}
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}

        {/* Fleet Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>Registered Devices</span>
              <Cpu className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{devices.length}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-slate-500 text-xs font-medium">Online / Offline</div>
            <div className="mt-2 text-2xl font-bold text-emerald-700">
              {onlineCount}{' '}
              <span className="text-sm font-normal text-slate-500">
                / {devices.length - onlineCount} offline
              </span>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-slate-500 text-xs font-medium">Active Alerts</div>
            <div className="mt-2 text-2xl font-bold text-amber-600">{alerts.length}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-slate-500 text-xs font-medium">Selected Status</div>
            <div className="mt-2 text-lg font-bold text-slate-900">
              {selectedDevice ? selectedDevice.status : 'No Device'}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 text-sm">
            Loading devices and telemetry...
          </div>
        ) : devices.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-slate-700 font-medium">No devices registered yet.</p>
            <Link
              href="/devices"
              className="inline-block px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              Register a Device
            </Link>
          </div>
        ) : (
          <>
            {/* Sensor Cards */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Live Sensor Readings</h2>
                {latestSensors ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>Updated: {new Date(latestSensors.recordedAt).toLocaleString()}</span>
                    {staleReading && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">
                        Stale (&gt;60s)
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">Awaiting first reading...</span>
                )}
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <Droplets className="w-4 h-4 text-emerald-600" />
                    Soil Moisture
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestSensors ? `${latestSensors.soilMoisture.toFixed(1)}%` : '--'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <Thermometer className="w-4 h-4 text-orange-600" />
                    Temperature
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestSensors ? `${latestSensors.temperature.toFixed(1)} °C` : '--'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <Wind className="w-4 h-4 text-sky-600" />
                    Air Humidity
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestSensors ? `${latestSensors.humidity.toFixed(1)}%` : '--'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <Sun className="w-4 h-4 text-yellow-600" />
                    Light Intensity
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestSensors ? `${latestSensors.lightIntensity} lux` : '--'}
                  </div>
                </div>
              </div>
            </div>

            {/* Actuator Controls */}
            {selectedDevice && user && token && (
              <ActuatorControlsPanel
                deviceUid={selectedDevice.deviceId}
                deviceStatus={selectedDevice.status}
                userRole={user.role}
                token={token}
                states={actuatorStates}
                recentCommands={recentCommands}
                onCommandSubmitted={(cmd) => setRecentCommands((prev) => [cmd, ...prev])}
              />
            )}

            {/* Live Charts */}
            <TelemetryCharts data={chartData} soilThresholds={soilThresholds} />

            {/* Active Alerts & Recent Automation Activity */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Active Alerts
                  </h3>
                  <Link href="/alerts" className="text-xs text-emerald-700 font-semibold hover:underline">
                    View all
                  </Link>
                </div>
                {alerts.length === 0 ? (
                  <p className="text-xs text-slate-500">No active unresolved alerts.</p>
                ) : (
                  <ul className="space-y-2">
                    {alerts.slice(0, 5).map((a) => (
                      <li
                        key={a.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">{a.category}</span>
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                            {a.severity}
                          </span>
                        </div>
                        <p className="text-slate-600">{a.message}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-emerald-600" />
                  Recent Automation Activity
                </h3>
                {automationFeed.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Waiting for live automation decisions on connected devices.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {automationFeed.map((ev, idx) => (
                      <li
                        key={`${ev.timestamp}-${idx}`}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between"
                      >
                        <span>
                          <strong>{ev.deviceId}</strong>: {ev.actuator} -&gt;{' '}
                          <span className="font-semibold text-emerald-700">{ev.decision}</span>
                        </span>
                        <span className="text-slate-500">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
