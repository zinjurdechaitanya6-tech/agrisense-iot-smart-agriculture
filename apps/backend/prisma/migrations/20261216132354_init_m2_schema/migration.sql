-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'OPERATOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "DeviceStatus" AS ENUM ('ONLINE', 'OFFLINE');

-- CreateEnum
CREATE TYPE "ControlMode" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "ActuatorType" AS ENUM ('PUMP', 'FAN', 'LIGHT');

-- CreateEnum
CREATE TYPE "ActuatorStateValue" AS ENUM ('ON', 'OFF');

-- CreateEnum
CREATE TYPE "CommandStatus" AS ENUM ('PENDING', 'ACKED', 'TIMEOUT', 'FAILED');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'OPERATOR',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "device_uid" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "location" VARCHAR(255),
    "status" "DeviceStatus" NOT NULL DEFAULT 'OFFLINE',
    "control_mode" "ControlMode" NOT NULL DEFAULT 'AUTO',
    "mqtt_username" VARCHAR(64) NOT NULL,
    "metadata" JSONB,
    "last_seen_at" TIMESTAMPTZ(6),
    "owner_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sensor_readings" (
    "id" BIGSERIAL NOT NULL,
    "device_id" UUID NOT NULL,
    "message_id" VARCHAR(128) NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "soil_moisture_pct" DOUBLE PRECISION NOT NULL,
    "temperature_c" DOUBLE PRECISION NOT NULL,
    "humidity_pct" DOUBLE PRECISION NOT NULL,
    "light_lux" DOUBLE PRECISION NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL,
    "ingested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sensor_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "actuator_states" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "actuator_type" "ActuatorType" NOT NULL,
    "state" "ActuatorStateValue" NOT NULL DEFAULT 'OFF',
    "last_changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cooldown_until" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "actuator_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "actuator_commands" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "actuator_type" "ActuatorType" NOT NULL,
    "action" "ActuatorStateValue" NOT NULL,
    "reason" VARCHAR(128) NOT NULL,
    "status" "CommandStatus" NOT NULL DEFAULT 'PENDING',
    "max_duration_sec" INTEGER,
    "issued_by_id" UUID,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acked_at" TIMESTAMPTZ(6),

    CONSTRAINT "actuator_commands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_rules" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "actuator_type" "ActuatorType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "on_threshold" DOUBLE PRECISION NOT NULL,
    "off_threshold" DOUBLE PRECISION NOT NULL,
    "max_runtime_sec" INTEGER NOT NULL DEFAULT 120,
    "cooldown_sec" INTEGER NOT NULL DEFAULT 300,
    "schedule" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "severity" "AlertSeverity" NOT NULL DEFAULT 'WARNING',
    "category" VARCHAR(64) NOT NULL,
    "message" TEXT NOT NULL,
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(6),

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID,
    "action" VARCHAR(128) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "devices_device_uid_key" ON "devices"("device_uid");

-- CreateIndex
CREATE UNIQUE INDEX "devices_mqtt_username_key" ON "devices"("mqtt_username");

-- CreateIndex
CREATE INDEX "devices_owner_id_idx" ON "devices"("owner_id");

-- CreateIndex
CREATE INDEX "sensor_readings_device_id_recorded_at_idx" ON "sensor_readings"("device_id", "recorded_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "sensor_readings_device_id_message_id_key" ON "sensor_readings"("device_id", "message_id");

-- CreateIndex
CREATE UNIQUE INDEX "actuator_states_device_id_actuator_type_key" ON "actuator_states"("device_id", "actuator_type");

-- CreateIndex
CREATE INDEX "actuator_commands_device_id_issued_at_idx" ON "actuator_commands"("device_id", "issued_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "automation_rules_device_id_actuator_type_key" ON "automation_rules"("device_id", "actuator_type");

-- CreateIndex
CREATE INDEX "alerts_device_id_acknowledged_created_at_idx" ON "alerts"("device_id", "acknowledged", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_user_id_created_at_idx" ON "audit_logs"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sensor_readings" ADD CONSTRAINT "sensor_readings_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actuator_states" ADD CONSTRAINT "actuator_states_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actuator_commands" ADD CONSTRAINT "actuator_commands_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actuator_commands" ADD CONSTRAINT "actuator_commands_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
