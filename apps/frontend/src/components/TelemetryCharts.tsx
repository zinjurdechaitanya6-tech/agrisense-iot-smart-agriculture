'use client';

import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface ChartPoint {
  timeLabel: string;
  soilMoisture: number;
  temperature: number;
  humidity: number;
  lightIntensity: number;
}

export interface SoilThresholdBands {
  onThreshold: number;
  offThreshold: number;
}

const CHARTS: {
  key: keyof Omit<ChartPoint, 'timeLabel'>;
  title: string;
  unit: string;
  color: string;
}[] = [
  { key: 'soilMoisture', title: 'Soil Moisture', unit: '%', color: '#059669' },
  { key: 'temperature', title: 'Temperature', unit: '°C', color: '#ea580c' },
  { key: 'humidity', title: 'Air Humidity', unit: '%', color: '#0284c7' },
  { key: 'lightIntensity', title: 'Light Intensity', unit: 'lux', color: '#ca8a04' },
];

export function TelemetryCharts({
  data,
  soilThresholds,
  showCorrelation = true,
}: {
  data: ChartPoint[];
  soilThresholds?: SoilThresholdBands | null;
  showCorrelation?: boolean;
}) {
  if (data.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 text-sm">
        No telemetry readings available yet for charting.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {CHARTS.map((chart) => {
          const isSoilWithBands =
            chart.key === 'soilMoisture' &&
            soilThresholds &&
            soilThresholds.onThreshold < soilThresholds.offThreshold;

          return (
            <div key={chart.key} className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-semibold text-slate-800">{chart.title}</h3>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  {isSoilWithBands && (
                    <span className="text-[11px] text-slate-600">
                      <span className="text-rose-600 font-medium">&lt;{soilThresholds.onThreshold}%</span>
                      {' · '}
                      <span className="text-amber-600 font-medium">
                        {soilThresholds.onThreshold}–{soilThresholds.offThreshold}%
                      </span>
                      {' · '}
                      <span className="text-emerald-600 font-medium">
                        &ge;{soilThresholds.offThreshold}%
                      </span>
                    </span>
                  )}
                  <span>Unit: {chart.unit}</span>
                </div>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} stroke="#64748b" />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      stroke="#64748b"
                      domain={isSoilWithBands ? [0, 100] : ['auto', 'auto']}
                    />
                    {isSoilWithBands && (
                      <>
                        <ReferenceArea
                          y1={0}
                          y2={soilThresholds.onThreshold}
                          fill="#fecdd3"
                          fillOpacity={0.35}
                        />
                        <ReferenceArea
                          y1={soilThresholds.onThreshold}
                          y2={soilThresholds.offThreshold}
                          fill="#fef08a"
                          fillOpacity={0.35}
                        />
                        <ReferenceArea
                          y1={soilThresholds.offThreshold}
                          y2={100}
                          fill="#bbf7d0"
                          fillOpacity={0.35}
                        />
                        <ReferenceLine
                          y={soilThresholds.onThreshold}
                          stroke="#e11d48"
                          strokeDasharray="4 4"
                        />
                        <ReferenceLine
                          y={soilThresholds.offThreshold}
                          stroke="#059669"
                          strokeDasharray="4 4"
                        />
                      </>
                    )}
                    <Tooltip formatter={(value) => [`${value} ${chart.unit}`, chart.title]} />
                    <Line
                      type="monotone"
                      dataKey={chart.key}
                      stroke={chart.color}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>

      {showCorrelation && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">
                Temperature vs. Humidity Correlation
              </h3>
              <p className="text-xs text-slate-500">
                Paired SHT31 readings comparing ambient temperature (°C) against air humidity (%).
              </p>
            </div>
            <span className="text-xs text-slate-500">{data.length} paired points</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey="temperature"
                  name="Temperature"
                  unit="°C"
                  tick={{ fontSize: 11 }}
                  stroke="#64748b"
                />
                <YAxis
                  type="number"
                  dataKey="humidity"
                  name="Humidity"
                  unit="%"
                  domain={[0, 100]}
                  tick={{ fontSize: 11 }}
                  stroke="#64748b"
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  formatter={(value, name) => [
                    `${value}${name === 'Temperature' ? ' °C' : ' %'}`,
                    String(name),
                  ]}
                />
                <Scatter name="Temp vs Humidity" data={data} fill="#0284c7" isAnimationActive={false} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
