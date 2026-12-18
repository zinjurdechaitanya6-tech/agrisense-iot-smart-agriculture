export type UserRole = 'ADMIN' | 'OPERATOR' | 'VIEWER';
export type DeviceStatus = 'ONLINE' | 'OFFLINE';
export type ControlMode = 'AUTO' | 'MANUAL';
export type ActuatorType = 'WATER_PUMP' | 'EXHAUST_FAN' | 'GROW_LIGHT';
export type ActuatorStateValue = 'ON' | 'OFF';
export type CommandStatus = 'PENDING' | 'SENT' | 'ACKNOWLEDGED' | 'TIMED_OUT' | 'FAILED' | 'CANCELLED';
export type AlertSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt?: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}

export interface Device {
  id: string;
  deviceId: string;
  name: string;
  location: string | null;
  status: DeviceStatus;
  controlMode: ControlMode;
  mqttUsername: string;
  metadata?: Record<string, unknown> | null;
  lastSeenAt: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface SensorValues {
  soilMoisture: number;
  temperature: number;
  humidity: number;
  lightIntensity: number;
}

export interface TelemetryReading {
  id: string;
  deviceId: string;
  messageId: string;
  schemaVersion: number;
  sensors: SensorValues;
  recordedAt: string;
  ingestedAt: string;
}

export interface TelemetryHistoryResponse {
  deviceId: string;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  items: TelemetryReading[];
}

export interface ActuatorState {
  id: string;
  deviceId: string;
  actuatorType: ActuatorType;
  desiredState: ActuatorStateValue;
  reportedState: ActuatorStateValue;
  lastChangedAt: string;
  cooldownUntil: string | null;
  manualOverrideUntil: string | null;
  updatedAt: string;
}

export interface ActuatorCommand {
  id: string;
  deviceId: string;
  schemaVersion: number;
  actuatorType: ActuatorType;
  action: ActuatorStateValue;
  source: 'AUTOMATION' | 'MANUAL';
  reason: string;
  status: CommandStatus;
  maxDurationSec: number | null;
  retryCount: number;
  errorMessage: string | null;
  issuedAt: string;
  ackedAt: string | null;
}

export interface ActuatorsResponse {
  deviceId: string;
  states: ActuatorState[];
  recentCommands: ActuatorCommand[];
}

export interface AutomationRule {
  id: string;
  deviceId: string;
  actuatorType: ActuatorType;
  cropType: string | null;
  enabled: boolean;
  onThreshold: number;
  offThreshold: number;
  maxRuntimeSec: number;
  cooldownSec: number;
  minHoldSec: number;
  staleTimeoutSec: number;
  schedule: { startHour?: number; endHour?: number } | null;
  createdAt: string;
  updatedAt: string;
}

export interface Alert {
  id: string;
  deviceId: string;
  severity: AlertSeverity;
  category: string;
  message: string;
  acknowledged: boolean;
  resolved: boolean;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  device?: {
    deviceId: string;
    name: string;
  };
}

export interface WsTelemetryEvent {
  deviceId: string;
  recordedAt: string;
  sensors: SensorValues;
}

export interface WsDeviceStatusEvent {
  deviceId: string;
  status: DeviceStatus;
  timestamp: string;
}

export interface WsActuatorUpdateEvent {
  deviceId: string;
  actuator: ActuatorType;
  reportedState: ActuatorStateValue;
  updatedAt: string;
}

export interface WsAutomationDecisionEvent {
  deviceId: string;
  actuator: ActuatorType;
  decision: string;
  metric?: number;
  timestamp: string;
}

export interface WsAlertEvent {
  id: string;
  deviceId: string;
  severity: AlertSeverity;
  category: string;
  message: string;
  createdAt: string;
}

export interface WsCommandStatusEvent {
  commandId: string;
  deviceId: string;
  actuator: ActuatorType;
  status: CommandStatus;
}

export type AnalyticsView = 'daily' | 'weekly' | 'monthly';

export interface MetricSummary {
  min: number;
  avg: number;
  max: number;
}

export interface AnalyticsBucket {
  bucket: string;
  label: string;
  count: number;
  avgSoilMoisture: number;
  minSoilMoisture: number;
  maxSoilMoisture: number;
  avgTemperature: number;
  avgHumidity: number;
  avgLightIntensity: number;
}

export interface PumpTimelineEvent {
  id: string;
  source: 'AUTOMATION' | 'MANUAL';
  reason: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  estimatedStop: boolean;
}

export interface WaterUsageReport {
  measurementAvailable: boolean;
  measuredLiters: number | null;
  isEstimate: boolean;
  estimatedFlowLpm: number | null;
  estimatedLiters: number | null;
  totalPumpRuntimeSec: number;
  pumpCycles: number;
  disclaimer: string;
}

export interface TelemetryAnalyticsResponse {
  deviceId: string;
  view: AnalyticsView;
  from: string;
  to: string;
  totalReadings: number;
  summary: {
    soilMoisture: MetricSummary | null;
    temperature: MetricSummary | null;
    humidity: MetricSummary | null;
    lightIntensity: MetricSummary | null;
  };
  buckets: AnalyticsBucket[];
  pumpTimeline: PumpTimelineEvent[];
  waterUsage: WaterUsageReport;
}
