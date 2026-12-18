import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActuatorControlsPanel } from '@/components/ActuatorControlsPanel';
import AlertsPage from '@/app/alerts/page';
import AnalyticsPage from '@/app/analytics/page';
import AutomationPage from '@/app/automation/page';
import DeviceDetailPage from '@/app/devices/[id]/page';

const mockApiFetch = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/automation',
  useParams: () => ({ id: 'other-device' }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'op@test.com', name: 'Operator', role: 'OPERATOR' },
    token: 'jwt-token',
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('@/lib/api', () => {
  class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    apiFetch: (...args: any[]) => mockApiFetch(...args),
    ApiError,
  };
});

vi.mock('@/hooks/useRealtime', () => ({
  useRealtime: () => ({ connectionState: 'connected', subscriptionError: null }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
  LineChart: ({ children }: any) => <div>{children}</div>,
  ScatterChart: ({ children }: any) => <div>{children}</div>,
  BarChart: ({ children }: any) => <div>{children}</div>,
  Line: () => null,
  Scatter: () => null,
  Bar: () => null,
  ReferenceArea: () => null,
  ReferenceLine: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}));

describe('Controls, Ownership, Automation, Alerts & Analytics', () => {
  it('shows device ownership 403 error on DeviceDetailPage', async () => {
    const { ApiError } = await import('@/lib/api');
    mockApiFetch.mockRejectedValueOnce(new ApiError(403, 'You do not have access to this device'));

    render(<DeviceDetailPage />);
    expect(await screen.findByText(/You do not have access to this device/i)).toBeInTheDocument();
  });

  it('sends manual actuator command and shows SENT status without faking ON state', async () => {
    const onSubmitted = vi.fn();
    mockApiFetch.mockResolvedValueOnce({
      id: 'cmd-12345678',
      deviceId: 'dev-1',
      schemaVersion: 1,
      actuatorType: 'WATER_PUMP',
      action: 'ON',
      source: 'MANUAL',
      reason: 'Manual ON',
      status: 'SENT',
      maxDurationSec: 120,
      retryCount: 0,
      errorMessage: null,
      issuedAt: new Date().toISOString(),
      ackedAt: null,
    });

    render(
      <ActuatorControlsPanel
        deviceUid="esp32-greenhouse-01"
        deviceStatus="ONLINE"
        userRole="OPERATOR"
        token="jwt-token"
        states={[]}
        recentCommands={[]}
        onCommandSubmitted={onSubmitted}
      />,
    );

    const turnOnButtons = screen.getAllByRole('button', { name: 'Turn ON' });
    fireEvent.click(turnOnButtons[0]);

    await waitFor(() => {
      expect(onSubmitted).toHaveBeenCalled();
      expect(screen.getByText(/Waiting for device acknowledgement/i)).toBeInTheDocument();
    });
    // Reported state remains OFF until ACK arrives
    expect(screen.getAllByText('Reported: OFF')).toHaveLength(3);
  });

  it('validates hysteresis on AutomationPage before submitting', async () => {
    mockApiFetch
      .mockResolvedValueOnce([{ id: 'd1', deviceId: 'esp32-01', name: 'Zone A' }])
      .mockResolvedValueOnce([]);

    render(<AutomationPage />);
    expect(await screen.findByText('Create Automation Rule')).toBeInTheDocument();

    // Set invalid hysteresis for WATER_PUMP (on >= off)
    const inputs = screen.getAllByRole('spinbutton');
    fireEvent.change(inputs[0], { target: { value: '60' } }); // onThreshold
    fireEvent.change(inputs[1], { target: { value: '40' } }); // offThreshold
    fireEvent.click(screen.getByRole('button', { name: 'Create Rule' }));

    expect(await screen.findByText(/ON threshold must be less than OFF threshold/i)).toBeInTheDocument();
  });

  it('acknowledges an alert on AlertsPage', async () => {
    mockApiFetch
      .mockResolvedValueOnce([{ id: 'd1', deviceId: 'esp32-01', name: 'Zone A' }])
      .mockResolvedValueOnce([
        {
          id: 'alert-1',
          deviceId: 'd1',
          severity: 'CRITICAL',
          category: 'PUMP_MAX_RUNTIME',
          message: 'Pump reached max runtime',
          acknowledged: false,
          resolved: false,
          createdAt: new Date().toISOString(),
          acknowledgedAt: null,
          resolvedAt: null,
          device: { deviceId: 'esp32-01', name: 'Zone A' },
        },
      ])
      .mockResolvedValueOnce({
        id: 'alert-1',
        acknowledged: true,
        acknowledgedAt: new Date().toISOString(),
      });

    render(<AlertsPage />);
    expect(await screen.findByText('PUMP_MAX_RUNTIME')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(await screen.findByText('Acknowledged')).toBeInTheDocument();
  });

  it('renders historical analytics summary, pump timeline, and estimated water usage', async () => {
    mockApiFetch
      .mockResolvedValueOnce([{ id: 'd1', deviceId: 'esp32-01', name: 'Zone A' }])
      .mockResolvedValueOnce({
        deviceId: 'esp32-01',
        view: 'daily',
        from: new Date().toISOString(),
        to: new Date().toISOString(),
        totalReadings: 2,
        summary: {
          soilMoisture: { min: 40, avg: 45, max: 50 },
          temperature: { min: 25, avg: 26, max: 27 },
          humidity: { min: 60, avg: 62, max: 64 },
          lightIntensity: { min: 10000, avg: 11000, max: 12000 },
        },
        buckets: [
          {
            bucket: '2026-12-18 10:00',
            label: '10:00',
            count: 2,
            avgSoilMoisture: 45,
            minSoilMoisture: 40,
            maxSoilMoisture: 50,
            avgTemperature: 26,
            avgHumidity: 62,
            avgLightIntensity: 11000,
          },
        ],
        pumpTimeline: [
          {
            id: 'cmd-1',
            source: 'AUTOMATION',
            reason: 'SOIL_LOW',
            startedAt: new Date().toISOString(),
            endedAt: new Date().toISOString(),
            durationSec: 60,
            estimatedStop: false,
          },
        ],
        waterUsage: {
          measurementAvailable: false,
          measuredLiters: null,
          isEstimate: true,
          estimatedFlowLpm: 1.5,
          estimatedLiters: 1.5,
          totalPumpRuntimeSec: 60,
          pumpCycles: 1,
          disclaimer: 'Estimated only; no flow sensor installed.',
        },
      })
      .mockResolvedValueOnce([
        {
          id: 'rule-1',
          deviceId: 'd1',
          actuatorType: 'WATER_PUMP',
          enabled: true,
          onThreshold: 35,
          offThreshold: 55,
        },
      ]);

    render(<AnalyticsPage />);
    expect(await screen.findByText(/Min 40.0% · Avg 45.0% · Max 50.0%/i)).toBeInTheDocument();
    expect(screen.getByText(/Temperature vs. Humidity Correlation/i)).toBeInTheDocument();
    expect(screen.getByText(/Pump Activity Timeline/i)).toBeInTheDocument();
    expect(screen.getByText(/~1.5 L \(Estimate\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Not Measured/i)).toBeInTheDocument();
  });
});
