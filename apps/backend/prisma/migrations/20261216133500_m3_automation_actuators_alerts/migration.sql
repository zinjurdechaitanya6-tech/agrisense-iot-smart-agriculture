-- CreateEnum
CREATE TYPE "CommandSource" AS ENUM ('AUTOMATION', 'MANUAL');

-- AlterEnum
BEGIN;
CREATE TYPE "ActuatorType_new" AS ENUM ('WATER_PUMP', 'EXHAUST_FAN', 'GROW_LIGHT');
ALTER TABLE "actuator_states" ALTER COLUMN "actuator_type" TYPE "ActuatorType_new" USING ("actuator_type"::text::"ActuatorType_new");
ALTER TABLE "actuator_commands" ALTER COLUMN "actuator_type" TYPE "ActuatorType_new" USING ("actuator_type"::text::"ActuatorType_new");
ALTER TABLE "automation_rules" ALTER COLUMN "actuator_type" TYPE "ActuatorType_new" USING ("actuator_type"::text::"ActuatorType_new");
ALTER TYPE "ActuatorType" RENAME TO "ActuatorType_old";
ALTER TYPE "ActuatorType_new" RENAME TO "ActuatorType";
DROP TYPE "public"."ActuatorType_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "CommandStatus_new" AS ENUM ('PENDING', 'SENT', 'ACKNOWLEDGED', 'TIMED_OUT', 'FAILED', 'CANCELLED');
ALTER TABLE "public"."actuator_commands" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "actuator_commands" ALTER COLUMN "status" TYPE "CommandStatus_new" USING ("status"::text::"CommandStatus_new");
ALTER TYPE "CommandStatus" RENAME TO "CommandStatus_old";
ALTER TYPE "CommandStatus_new" RENAME TO "CommandStatus";
DROP TYPE "public"."CommandStatus_old";
ALTER TABLE "actuator_commands" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;

-- AlterTable
ALTER TABLE "actuator_commands" ADD COLUMN     "error_message" VARCHAR(255),
ADD COLUMN     "idempotency_key" VARCHAR(128),
ADD COLUMN     "retry_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "schema_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "source" "CommandSource" NOT NULL DEFAULT 'AUTOMATION';

-- AlterTable
ALTER TABLE "actuator_states" DROP COLUMN "state",
ADD COLUMN     "desired_state" "ActuatorStateValue" NOT NULL DEFAULT 'OFF',
ADD COLUMN     "manual_override_until" TIMESTAMPTZ(6),
ADD COLUMN     "reported_state" "ActuatorStateValue" NOT NULL DEFAULT 'OFF';

-- AlterTable
ALTER TABLE "alerts" ADD COLUMN     "acknowledged_by_id" UUID,
ADD COLUMN     "resolved" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resolved_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "automation_rules" ADD COLUMN     "crop_type" VARCHAR(64),
ADD COLUMN     "min_hold_sec" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "stale_timeout_sec" INTEGER NOT NULL DEFAULT 60;

-- CreateIndex
CREATE UNIQUE INDEX "actuator_commands_idempotency_key_key" ON "actuator_commands"("idempotency_key");

