'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { PumpTimelineAndWaterPanel } from '@/components/PumpTimelineAndWaterPanel';
import { TelemetryCharts } from '@/components/TelemetryCharts';
import { useAuth } from '@/context/AuthContext';
import { useRealtime } from '@/hooks/useRealtime';
import { apiFetch, ApiError } from '@/lib/api';
import type {
  AnalyticsView,
  AutomationRule,
  Device,
  TelemetryAnalyticsResponse,
} from '@/types/api';

export default function AnalyticsPage() {
  const { token } = useAuth();
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [view, setView] = useState<AnalyticsView>('daily');
  const [flowRateInput, setFlowRateInput] = useState<string>('1.5');
  const [analytics, setAnalytics] = useState<TelemetryAnalyticsResponse | null>(null);
  const [soilThresholds, setSoilThresholds] = useState<{
    onThreshold: number;
    offThreshold: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<Device[]>('/devices', { token })
      .then((list) => {
        setDevices(list);
        if (list.length > 0) setSelectedDeviceId(list[0].deviceId);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load devices'))
      .finally(() => setLoading(false));
  }, [token]);

  const loadAnalytics = useCallback(async () => {
    if (!token || !selectedDeviceId) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ view });
      const parsedFlow = Number(flowRateInput);
      if (Number.isFinite(parsedFlow) && parsedFlow >= 0.1 && parsedFlow <= 100) {
        params.set('estimatedFlowLpm', String(parsedFlow));
      }

      const [res, rules] = await Promise.all([
        apiFetch<TelemetryAnalyticsResponse>(
          `/devices/${encodeURIComponent(selectedDeviceId)}/telemetry/analytics?${params.toString()}`,
          { token },
        ),
        apiFetch<AutomationRule[]>(
          `/devices/${encodeURIComponent(selectedDeviceId)}/automation-rules`,
          { token },
        ).catch(() => [] as AutomationRule[]),
      ]);

      setAnalytics(res);
      const pumpRule = Array.isArray(rules)
        ? rules.find((r) => r.actuatorType === 'WATER_PUMP')
        : undefined;
      setSoilThresholds(
        pumpRule
          ? { onThreshold: pumpRule.onThreshold, offThreshold: pumpRule.offThreshold }
          : null,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [token, selectedDeviceId, view, flowRateInput]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const { connectionState } = useRealtime(
    token,
    devices.map((d) => d.deviceId),
    {},
  );

  const chartData = useMemo(
    () =>
      (analytics?.buckets ?? []).map((b) => ({
        timeLabel: b.label,
        soilMoisture: b.avgSoilMoisture,
        temperature: b.avgTemperature,
        humidity: b.avgHumidity,
        lightIntensity: b.avgLightIntensity,
      })),
    [analytics],
  );

  const summary = analytics?.summary;

  return (
    <AppShell connectionState={connectionState}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Historical Analytics</h1>
            <p className="text-sm text-slate-500">
              Daily, weekly, and monthly aggregated trends, pump timeline, and estimated water usage (
              {analytics?.totalReadings ?? 0} readings in range).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {devices.length > 0 && (
              <select
                aria-label="Select analytics device"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.deviceId}>
                    {d.name} ({d.deviceId})
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Select analytics view"
              value={view}
              onChange={(e) => setView(e.target.value as AnalyticsView)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            >
              <option value="daily">Daily (Last 24 Hours · Hourly)</option>
              <option value="weekly">Weekly (Last 7 Days · Daily)</option>
              <option value="monthly">Monthly (Last 30 Days · Daily)</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}

        {summary && analytics && analytics.totalReadings > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs">
              <div className="text-slate-500 font-medium">Soil Moisture (%)</div>
              <div className="mt-1 text-slate-900 font-semibold">
                Min {summary.soilMoisture?.min.toFixed(1)}% · Avg{' '}
                {summary.soilMoisture?.avg.toFixed(1)}% · Max {summary.soilMoisture?.max.toFixed(1)}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs">
              <div className="text-slate-500 font-medium">Temperature (°C)</div>
              <div className="mt-1 text-slate-900 font-semibold">
                Min {summary.temperature?.min.toFixed(1)}°C · Avg{' '}
                {summary.temperature?.avg.toFixed(1)}°C · Max {summary.temperature?.max.toFixed(1)}°C
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs">
              <div className="text-slate-500 font-medium">Humidity (%)</div>
              <div className="mt-1 text-slate-900 font-semibold">
                Min {summary.humidity?.min.toFixed(1)}% · Avg {summary.humidity?.avg.toFixed(1)}% ·
                Max {summary.humidity?.max.toFixed(1)}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs">
              <div className="text-slate-500 font-medium">Light (lux)</div>
              <div className="mt-1 text-slate-900 font-semibold">
                Min {summary.lightIntensity?.min.toFixed(1)} · Avg{' '}
                {summary.lightIntensity?.avg.toFixed(1)} · Max{' '}
                {summary.lightIntensity?.max.toFixed(1)}
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Loading historical analytics...
          </div>
        ) : (
          <>
            <TelemetryCharts data={chartData} soilThresholds={soilThresholds} />
            <PumpTimelineAndWaterPanel
              pumpTimeline={analytics?.pumpTimeline ?? []}
              waterUsage={analytics?.waterUsage ?? null}
              flowRateInput={flowRateInput}
              onFlowRateChange={setFlowRateInput}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
