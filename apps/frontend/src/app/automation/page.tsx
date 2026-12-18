'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { useRealtime } from '@/hooks/useRealtime';
import { apiFetch, ApiError } from '@/lib/api';
import type { ActuatorType, AutomationRule, Device } from '@/types/api';

const DEMO_DEFAULTS: Record<ActuatorType, { onThreshold: number; offThreshold: number; maxRuntimeSec: number; cooldownSec: number }> = {
  WATER_PUMP: { onThreshold: 35, offThreshold: 50, maxRuntimeSec: 120, cooldownSec: 300 },
  EXHAUST_FAN: { onThreshold: 30, offThreshold: 26, maxRuntimeSec: 600, cooldownSec: 0 },
  GROW_LIGHT: { onThreshold: 3000, offThreshold: 6000, maxRuntimeSec: 600, cooldownSec: 0 },
};

export default function AutomationPage() {
  const { user, token } = useAuth();
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create form state
  const [actuatorType, setActuatorType] = useState<ActuatorType>('WATER_PUMP');
  const [cropType, setCropType] = useState('tomato (demo example)');
  const [onThreshold, setOnThreshold] = useState(35);
  const [offThreshold, setOffThreshold] = useState(50);
  const [maxRuntimeSec, setMaxRuntimeSec] = useState(120);
  const [cooldownSec, setCooldownSec] = useState(300);
  const [startHour, setStartHour] = useState(6);
  const [endHour, setEndHour] = useState(20);
  const [useSchedule, setUseSchedule] = useState(false);

  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR';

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

  const loadRules = useCallback(async () => {
    if (!token || !selectedDeviceId) return;
    setError(null);
    try {
      const list = await apiFetch<AutomationRule[]>(
        `/devices/${encodeURIComponent(selectedDeviceId)}/automation-rules`,
        { token },
      );
      setRules(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load automation rules');
    }
  }, [token, selectedDeviceId]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const { connectionState } = useRealtime(
    token,
    devices.map((d) => d.deviceId),
    {},
  );

  const handleActuatorChange = (type: ActuatorType) => {
    setActuatorType(type);
    const d = DEMO_DEFAULTS[type];
    setOnThreshold(d.onThreshold);
    setOffThreshold(d.offThreshold);
    setMaxRuntimeSec(d.maxRuntimeSec);
    setCooldownSec(d.cooldownSec);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedDeviceId) return;
    setError(null);
    setSuccessMsg(null);

    if (actuatorType === 'EXHAUST_FAN' && onThreshold <= offThreshold) {
      setError('For EXHAUST_FAN, ON threshold must be greater than OFF threshold (hysteresis).');
      return;
    }
    if (actuatorType !== 'EXHAUST_FAN' && onThreshold >= offThreshold) {
      setError(`For ${actuatorType}, ON threshold must be less than OFF threshold (hysteresis).`);
      return;
    }

    try {
      const created = await apiFetch<AutomationRule>(
        `/devices/${encodeURIComponent(selectedDeviceId)}/automation-rules`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            actuatorType,
            cropType: cropType.trim() || undefined,
            onThreshold: Number(onThreshold),
            offThreshold: Number(offThreshold),
            maxRuntimeSec: Number(maxRuntimeSec),
            cooldownSec: Number(cooldownSec),
            schedule: useSchedule ? { startHour: Number(startHour), endHour: Number(endHour) } : undefined,
          }),
        },
      );
      setRules((prev) => [...prev, created]);
      setSuccessMsg(`Created ${created.actuatorType} rule for ${selectedDeviceId}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create rule');
    }
  };

  const handleToggle = async (ruleId: string) => {
    if (!token) return;
    setError(null);
    try {
      const updated = await apiFetch<AutomationRule>(`/automation-rules/${ruleId}/toggle`, {
        method: 'PATCH',
        token,
      });
      setRules((prev) => prev.map((r) => (r.id === ruleId ? updated : r)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to toggle rule');
    }
  };

  const handleQuickUpdate = async (rule: AutomationRule, newOn: number, newOff: number) => {
    if (!token) return;
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await apiFetch<AutomationRule>(`/automation-rules/${rule.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ onThreshold: newOn, offThreshold: newOff }),
      });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
      setSuccessMsg(`Updated ${rule.actuatorType} thresholds.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update rule');
    }
  };

  return (
    <AppShell connectionState={connectionState}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Automation Rules & Safety</h1>
            <p className="text-sm text-slate-500">
              Configure per-device hysteresis thresholds, pump runtime limits, and schedules.
            </p>
          </div>
          {devices.length > 0 && (
            <select
              aria-label="Select device for rules"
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
        </div>

        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
          <p className="font-semibold">Hysteresis & Safety Interlocks</p>
          <p>
            Separate ON and OFF thresholds prevent relay chatter. Invalid or stale telemetry blocks automatic
            activation, and water pumps enforce a hard maximum runtime and mandatory cooldown. Note: prefilled
            values are <strong>demonstration defaults only</strong> — configure thresholds per crop.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
            {successMsg}
          </div>
        )}

        {canEdit && selectedDeviceId && (
          <form
            onSubmit={handleCreate}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
          >
            <h2 className="text-sm font-semibold text-slate-900">Create Automation Rule</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Actuator</label>
                <select
                  value={actuatorType}
                  onChange={(e) => handleActuatorChange(e.target.value as ActuatorType)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="WATER_PUMP">WATER_PUMP</option>
                  <option value="EXHAUST_FAN">EXHAUST_FAN</option>
                  <option value="GROW_LIGHT">GROW_LIGHT</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Crop Profile</label>
                <input
                  value={cropType}
                  onChange={(e) => setCropType(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">ON Threshold</label>
                <input
                  type="number"
                  step="any"
                  value={onThreshold}
                  onChange={(e) => setOnThreshold(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">OFF Threshold</label>
                <input
                  type="number"
                  step="any"
                  value={offThreshold}
                  onChange={(e) => setOffThreshold(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Max Runtime (s)</label>
                <input
                  type="number"
                  min={10}
                  max={1800}
                  value={maxRuntimeSec}
                  onChange={(e) => setMaxRuntimeSec(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Cooldown (s)</label>
                <input
                  type="number"
                  min={0}
                  max={86400}
                  value={cooldownSec}
                  onChange={(e) => setCooldownSec(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={useSchedule}
                  onChange={(e) => setUseSchedule(e.target.checked)}
                />
                <span>Restrict to UTC schedule window</span>
              </label>
              {useSchedule && (
                <div className="flex items-center gap-2">
                  <span>Start Hour (UTC):</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={startHour}
                    onChange={(e) => setStartHour(Number(e.target.value))}
                    className="w-16 px-2 py-1 border border-slate-300 rounded"
                  />
                  <span>End Hour (UTC):</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={endHour}
                    onChange={(e) => setEndHour(Number(e.target.value))}
                    className="w-16 px-2 py-1 border border-slate-300 rounded"
                  />
                </div>
              )}
              <button
                type="submit"
                className="ml-auto px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
              >
                Create Rule
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Loading rules...
          </div>
        ) : rules.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            No automation rules configured for this device.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {rules.map((rule) => (
              <RuleCard
                key={rule.id}
                rule={rule}
                canEdit={canEdit}
                onToggle={() => handleToggle(rule.id)}
                onSave={(onT, offT) => handleQuickUpdate(rule, onT, offT)}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function RuleCard({
  rule,
  canEdit,
  onToggle,
  onSave,
}: {
  rule: AutomationRule;
  canEdit: boolean;
  onToggle: () => void;
  onSave: (onT: number, offT: number) => void;
}) {
  const [onT, setOnT] = useState(rule.onThreshold);
  const [offT, setOffT] = useState(rule.offThreshold);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-sm text-slate-900">{rule.actuatorType}</h3>
          <p className="text-xs text-slate-500">{rule.cropType || 'General profile'}</p>
        </div>
        <button
          type="button"
          disabled={!canEdit}
          onClick={onToggle}
          className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
            rule.enabled
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-slate-200 text-slate-700'
          }`}
        >
          {rule.enabled ? 'Enabled' : 'Disabled'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label className="text-slate-500 block">ON Threshold</label>
          <input
            type="number"
            step="any"
            disabled={!canEdit}
            value={onT}
            onChange={(e) => setOnT(Number(e.target.value))}
            className="w-full px-2 py-1 rounded border border-slate-300"
          />
        </div>
        <div>
          <label className="text-slate-500 block">OFF Threshold</label>
          <input
            type="number"
            step="any"
            disabled={!canEdit}
            value={offT}
            onChange={(e) => setOffT(Number(e.target.value))}
            className="w-full px-2 py-1 rounded border border-slate-300"
          />
        </div>
      </div>

      <div className="text-xs text-slate-500 space-y-0.5">
        <div>Max Runtime: {rule.maxRuntimeSec}s | Cooldown: {rule.cooldownSec}s</div>
        <div>Min Hold: {rule.minHoldSec}s | Stale Timeout: {rule.staleTimeoutSec}s</div>
        {rule.schedule && (
          <div>
            Schedule (UTC): {rule.schedule.startHour}:00 – {rule.schedule.endHour}:00
          </div>
        )}
      </div>

      {canEdit && (
        <button
          type="button"
          onClick={() => onSave(onT, offT)}
          className="w-full py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-900"
        >
          Save Thresholds
        </button>
      )}
    </div>
  );
}
