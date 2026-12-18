'use client';

import React from 'react';
import { Droplets, Clock, Info } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PumpTimelineEvent, WaterUsageReport } from '@/types/api';

export function PumpTimelineAndWaterPanel({
  pumpTimeline,
  waterUsage,
  flowRateInput,
  onFlowRateChange,
}: {
  pumpTimeline: PumpTimelineEvent[];
  waterUsage: WaterUsageReport | null;
  flowRateInput: string;
  onFlowRateChange: (value: string) => void;
}) {
  const chartData = pumpTimeline.map((ev) => ({
    startedLabel: new Date(ev.startedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    durationSec: ev.durationSec,
    source: ev.source,
  }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Pump Activity Timeline */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-800">
              Pump Activity Timeline (Recorded Events)
            </h3>
          </div>
          <span className="text-xs text-slate-500">{pumpTimeline.length} cycles</span>
        </div>

        {pumpTimeline.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No acknowledged WATER_PUMP irrigation cycles recorded in this period.
          </div>
        ) : (
          <>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="startedLabel" tick={{ fontSize: 11 }} stroke="#64748b" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#64748b" unit="s" />
                  <Tooltip formatter={(v) => [`${v} s`, 'Pump ON Duration']} />
                  <Bar dataKey="durationSec" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 text-xs">
              {pumpTimeline.map((ev) => (
                <div key={ev.id} className="py-1.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-slate-800">
                      {new Date(ev.startedAt).toLocaleString()}
                    </span>
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {ev.source}
                    </span>
                    {ev.estimatedStop && (
                      <span className="ml-1 text-amber-700">(capped/no OFF ACK)</span>
                    )}
                  </div>
                  <span className="font-semibold text-emerald-700">{ev.durationSec}s</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Water Usage Reporting */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-sky-600" />
            <h3 className="text-sm font-semibold text-slate-800">Water Usage Reporting</h3>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
            Estimated Only (No Flow Sensor)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500 font-medium">Actual Measured Volume</div>
            <div className="mt-1 text-sm font-semibold text-slate-700">
              {waterUsage?.measurementAvailable && waterUsage.measuredLiters !== null
                ? `${waterUsage.measuredLiters} L`
                : 'Not Measured'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">No physical flow sensor</div>
          </div>

          <div className="p-3 rounded-lg bg-sky-50 border border-sky-200">
            <div className="text-sky-800 font-medium">Estimated Volume (Nominal)</div>
            <div className="mt-1 text-sm font-semibold text-sky-900">
              {waterUsage?.estimatedLiters !== null && waterUsage?.estimatedLiters !== undefined
                ? `~${waterUsage.estimatedLiters} L (Estimate)`
                : 'Enter Flow Rate'}
            </div>
            <div className="mt-0.5 text-[11px] text-sky-700">
              Runtime: {waterUsage?.totalPumpRuntimeSec ?? 0}s ({waterUsage?.pumpCycles ?? 0} cycles)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="nominal-flow-lpm" className="text-slate-600 font-medium">
            Nominal Pump Flow Rate (L/min):
          </label>
          <input
            id="nominal-flow-lpm"
            type="number"
            min="0.1"
            max="100"
            step="0.1"
            placeholder="e.g. 1.5"
            value={flowRateInput}
            onChange={(e) => onFlowRateChange(e.target.value)}
            className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800"
          />
        </div>

        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            {waterUsage?.disclaimer ??
              'Water volume is an uncalibrated estimate derived from recorded pump ON durations and a user-supplied nominal flow rate. Actual consumption is not measured.'}
          </span>
        </div>
      </div>
    </div>
  );
}
