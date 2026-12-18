'use client';

import React, { useState } from 'react';
import { Droplets, Fan, Lightbulb, Loader2 } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import type {
  ActuatorCommand,
  ActuatorState,
  ActuatorStateValue,
  ActuatorType,
  DeviceStatus,
  UserRole,
} from '@/types/api';

const ACTUATOR_META: {
  type: ActuatorType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { type: 'WATER_PUMP', label: 'Water Irrigation Pump', icon: Droplets },
  { type: 'EXHAUST_FAN', label: 'Temperature Exhaust Fan', icon: Fan },
  { type: 'GROW_LIGHT', label: 'Agricultural Grow Light', icon: Lightbulb },
];

export function ActuatorControlsPanel({
  deviceUid,
  deviceStatus,
  userRole,
  token,
  states,
  recentCommands,
  onCommandSubmitted,
}: {
  deviceUid: string;
  deviceStatus: DeviceStatus;
  userRole: UserRole;
  token: string;
  states: ActuatorState[];
  recentCommands: ActuatorCommand[];
  onCommandSubmitted: (cmd: ActuatorCommand) => void;
}) {
  const [submitting, setSubmitting] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const canControl = userRole === 'ADMIN' || userRole === 'OPERATOR';

  const handleManual = async (actuator: ActuatorType, action: ActuatorStateValue) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting((prev) => ({ ...prev, [actuator]: true }));

    try {
      const cmd = await apiFetch<ActuatorCommand>(
        `/devices/${encodeURIComponent(deviceUid)}/actuators/${actuator}/manual`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            action,
            reason: `Manual ${action} from dashboard`,
            idempotencyKey: `ui-${deviceUid}-${actuator}-${action}-${Date.now()}`,
          }),
        },
      );
      onCommandSubmitted(cmd);
      setInfoMsg(
        `Command ${cmd.id.slice(0, 8)} sent (${actuator} -> ${action}, status: ${cmd.status}). Waiting for device acknowledgement...`,
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to send actuator command');
    } finally {
      setSubmitting((prev) => ({ ...prev, [actuator]: false }));
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Actuator Controls</h2>
          <p className="text-xs text-slate-500">
            Reported state updates only after MQTT device acknowledgement.
          </p>
        </div>
        {deviceStatus === 'OFFLINE' && (
          <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-rose-100 text-rose-800">
            Device OFFLINE — remote control disabled
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-sm">
          {infoMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {ACTUATOR_META.map(({ type, label, icon: Icon }) => {
          const st = states.find((s) => s.actuatorType === type);
          const reported = st?.reportedState ?? 'OFF';
          const latestCmd = recentCommands.find((c) => c.actuatorType === type);
          const isInFlight =
            submitting[type] || latestCmd?.status === 'PENDING' || latestCmd?.status === 'SENT';
          const overrideActive =
            st?.manualOverrideUntil && new Date(st.manualOverrideUntil) > new Date();

          return (
            <div key={type} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon
                    className={`w-5 h-5 ${reported === 'ON' ? 'text-emerald-600' : 'text-slate-400'}`}
                  />
                  <span className="font-medium text-sm text-slate-900">{label}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                    reported === 'ON'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  Reported: {reported}
                </span>
              </div>

              <div className="text-xs text-slate-600 space-y-1">
                <div>
                  Desired: <span className="font-medium">{st?.desiredState ?? 'OFF'}</span>
                </div>
                {latestCmd && (
                  <div>
                    Last Command:{' '}
                    <span
                      className={`font-semibold ${
                        latestCmd.status === 'ACKNOWLEDGED'
                          ? 'text-emerald-700'
                          : latestCmd.status === 'FAILED' || latestCmd.status === 'TIMED_OUT'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {latestCmd.status}
                    </span>
                    {latestCmd.errorMessage && (
                      <span className="block text-rose-600">{latestCmd.errorMessage}</span>
                    )}
                  </div>
                )}
                {overrideActive && st?.manualOverrideUntil && (
                  <div className="text-amber-700">
                    Manual override until {new Date(st.manualOverrideUntil).toLocaleTimeString()}
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={!canControl || deviceStatus !== 'ONLINE' || Boolean(isInFlight)}
                  onClick={() => handleManual(type, 'ON')}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isInFlight && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Turn ON
                </button>
                <button
                  type="button"
                  disabled={!canControl || deviceStatus !== 'ONLINE' || Boolean(isInFlight)}
                  onClick={() => handleManual(type, 'OFF')}
                  className="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-700 text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Turn OFF
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
