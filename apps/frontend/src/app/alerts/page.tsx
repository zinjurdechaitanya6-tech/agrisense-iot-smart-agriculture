'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { useRealtime } from '@/hooks/useRealtime';
import { apiFetch, ApiError } from '@/lib/api';
import type { Alert, Device } from '@/types/api';

export default function AlertsPage() {
  const { user, token } = useAuth();
  const [devices, setDevices] = useState<Device[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [filterStatus, setFilterStatus] = useState<'all' | 'unresolved' | 'unacked'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const qs =
        filterStatus === 'unresolved'
          ? '?resolved=false'
          : filterStatus === 'unacked'
            ? '?acknowledged=false'
            : '';
      const [devList, alertList] = await Promise.all([
        apiFetch<Device[]>('/devices', { token }),
        apiFetch<Alert[]>(`/alerts${qs}`, { token }),
      ]);
      setDevices(devList);
      setAlerts(alertList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load alerts');
    } finally {
      setLoading(false);
    }
  }, [token, filterStatus]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const { connectionState } = useRealtime(
    token,
    devices.map((d) => d.deviceId),
    {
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
    },
  );

  const handleAcknowledge = async (alertId: string) => {
    if (!token) return;
    setError(null);
    try {
      const updated = await apiFetch<Alert>(`/alerts/${alertId}/acknowledge`, {
        method: 'PATCH',
        token,
      });
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? { ...a, acknowledged: updated.acknowledged, acknowledgedAt: updated.acknowledgedAt }
            : a,
        ),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to acknowledge alert');
    }
  };

  const canAck = user?.role === 'ADMIN' || user?.role === 'OPERATOR';

  return (
    <AppShell connectionState={connectionState}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Alerts & Safety Events</h1>
            <p className="text-sm text-slate-500">
              In-app and real-time WebSocket notifications for thresholds, faults, and safety cutoffs.
            </p>
          </div>
          <select
            aria-label="Filter alerts"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | 'unresolved' | 'unacked')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
          >
            <option value="all">All Alerts</option>
            <option value="unresolved">Unresolved Only</option>
            <option value="unacked">Unacknowledged Only</option>
          </select>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Loading alerts...
          </div>
        ) : alerts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            No alerts match the selected filter.
          </div>
        ) : (
          <div className="space-y-3">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-semibold ${
                        a.severity === 'CRITICAL'
                          ? 'bg-rose-100 text-rose-800'
                          : a.severity === 'WARNING'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {a.severity}
                    </span>
                    <span className="font-semibold text-sm text-slate-900">{a.category}</span>
                    <span className="text-xs font-mono text-slate-500">
                      {a.device?.deviceId || a.deviceId}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-medium ${
                        a.resolved
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {a.resolved ? 'Resolved' : 'Unresolved'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{a.message}</p>
                  <p className="text-xs text-slate-400">
                    Created: {new Date(a.createdAt).toLocaleString()}
                  </p>
                </div>

                <div>
                  {a.acknowledged ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      Acknowledged
                    </span>
                  ) : canAck ? (
                    <button
                      type="button"
                      onClick={() => handleAcknowledge(a.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                    >
                      Acknowledge
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Unacknowledged</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
