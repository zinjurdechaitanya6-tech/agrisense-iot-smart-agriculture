import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DashboardPage from '@/app/dashboard/page';

const mockApiFetch = vi.fn();
let capturedCallbacks: any = {};
let mockConnectionState = 'connected';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/dashboard',
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'op@test.com', name: 'Operator', role: 'OPERATOR' },
    token: 'jwt-token',
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('@/lib/api', () => ({
  apiFetch: (...args: any[]) => mockApiFetch(...args),
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
}));

vi.mock('@/hooks/useRealtime', () => ({
  useRealtime: (_token: any, _ids: any, cbs: any) => {
    capturedCallbacks = cbs;
    return { connectionState: mockConnectionState, subscriptionError: null };
  },
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
  LineChart: ({ children }: any) => <div>{children}</div>,
  ScatterChart: ({ children }: any) => <div>{children}</div>,
  Line: () => null,
  Scatter: () => null,
  ReferenceArea: () => null,
  ReferenceLine: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}));

describe('Dashboard, Live Telemetry & WebSocket Reconnection', () => {
  it('displays API error state when device loading fails', async () => {
    mockApiFetch.mockRejectedValueOnce(new Error('Network down'));
    render(<DashboardPage />);
    expect(await screen.findByText(/Failed to load dashboard/i)).toBeInTheDocument();
  });

  it('updates sensor readings live on telemetry:update and reflects WebSocket reconnection state', async () => {
    mockConnectionState = 'reconnecting';
    mockApiFetch
      .mockResolvedValueOnce([
        {
          id: 'd1',
          deviceId: 'esp32-greenhouse-01',
          name: 'Zone A',
          location: 'North',
          status: 'ONLINE',
          controlMode: 'AUTO',
          mqttUsername: 'esp32-greenhouse-01',
          lastSeenAt: new Date().toISOString(),
          ownerId: 'u1',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ])
      .mockResolvedValueOnce([]) // alerts
      .mockResolvedValueOnce({ deviceId: 'esp32-greenhouse-01', page: 1, limit: 30, total: 0, totalPages: 0, items: [] })
      .mockResolvedValueOnce({ deviceId: 'esp32-greenhouse-01', states: [], recentCommands: [] });

    render(<DashboardPage />);

    expect(await screen.findByText('Reconnecting...')).toBeInTheDocument();
    await waitFor(() => expect(capturedCallbacks.onTelemetry).toBeDefined());

    act(() => {
      capturedCallbacks.onTelemetry({
        deviceId: 'esp32-greenhouse-01',
        recordedAt: new Date().toISOString(),
        sensors: {
          soilMoisture: 41.5,
          temperature: 28.2,
          humidity: 58.0,
          lightIntensity: 14500,
        },
      });
    });

    expect(await screen.findByText('41.5%')).toBeInTheDocument();
    expect(screen.getByText('28.2 °C')).toBeInTheDocument();
    expect(screen.getByText('58.0%')).toBeInTheDocument();
    expect(screen.getByText('14500 lux')).toBeInTheDocument();
  });
});
