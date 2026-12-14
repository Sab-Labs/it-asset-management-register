-- CreateEnum
CREATE TYPE "maintenance_priority" AS ENUM ('low', 'medium', 'high', 'critical');

-- CreateEnum
CREATE TYPE "maintenance_status" AS ENUM ('open', 'assigned', 'in_progress', 'pending_parts', 'completed', 'cancelled');

-- AlterEnum
ALTER TYPE "asset_document_kind" ADD VALUE 'service_report';

-- AlterTable
ALTER TABLE "asset_documents" ADD COLUMN     "maintenance_request_id" UUID;

-- CreateTable
CREATE TABLE "asset_maintenance_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "issue_description" VARCHAR(2000) NOT NULL,
    "priority" "maintenance_priority" NOT NULL,
    "status" "maintenance_status" NOT NULL,
    "assigned_to_id" UUID,
    "service_provider" VARCHAR(200),
    "repair_cost" DECIMAL(14,2),
    "start_date" DATE,
    "completion_date" DATE,
    "prior_asset_status" "asset_status",
    "resolution_notes" VARCHAR(2000),
    "cancel_reason" VARCHAR(500),
    "raised_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_asset_maintenance_requests" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_maintenance_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "from_status" "maintenance_status",
    "to_status" "maintenance_status" NOT NULL,
    "note" VARCHAR(500),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pk_asset_maintenance_events" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_asset_maintenance_requests_asset_created_at" ON "asset_maintenance_requests"("asset_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_asset_maintenance_requests_status" ON "asset_maintenance_requests"("status");

-- CreateIndex
CREATE INDEX "idx_asset_maintenance_requests_assigned_to_id" ON "asset_maintenance_requests"("assigned_to_id");

-- CreateIndex
CREATE INDEX "idx_asset_maintenance_requests_raised_by_id" ON "asset_maintenance_requests"("raised_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_maintenance_events_request_created_at" ON "asset_maintenance_events"("request_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_asset_maintenance_events_actor_id" ON "asset_maintenance_events"("actor_id");

-- CreateIndex
CREATE INDEX "idx_asset_documents_maintenance_request_id" ON "asset_documents"("maintenance_request_id");

-- AddForeignKey
ALTER TABLE "asset_documents" ADD CONSTRAINT "fk_asset_documents_maintenance_request_id" FOREIGN KEY ("maintenance_request_id") REFERENCES "asset_maintenance_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance_requests" ADD CONSTRAINT "fk_asset_maintenance_requests_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance_requests" ADD CONSTRAINT "fk_asset_maintenance_requests_assigned_to_id" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance_requests" ADD CONSTRAINT "fk_asset_maintenance_requests_raised_by_id" FOREIGN KEY ("raised_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance_events" ADD CONSTRAINT "fk_asset_maintenance_events_request_id" FOREIGN KEY ("request_id") REFERENCES "asset_maintenance_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance_events" ADD CONSTRAINT "fk_asset_maintenance_events_actor_id" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- At most one open request per asset (MNT-4).
CREATE UNIQUE INDEX "uq_asset_maintenance_requests_open_asset" ON "asset_maintenance_requests"("asset_id")
  WHERE "status" IN ('open', 'assigned', 'in_progress', 'pending_parts');

ALTER TABLE "asset_maintenance_requests"
  ADD CONSTRAINT "ck_asset_maintenance_requests_cost" CHECK ("repair_cost" IS NULL OR "repair_cost" >= 0),
  ADD CONSTRAINT "ck_asset_maintenance_requests_dates" CHECK (
    "completion_date" IS NULL OR ("start_date" IS NOT NULL AND "completion_date" >= "start_date")
  ),
  -- Completed exactly when a completion date is set, and always with resolution notes.
  ADD CONSTRAINT "ck_asset_maintenance_requests_completion" CHECK (
    ("status" = 'completed') = ("completion_date" IS NOT NULL)
    AND ("status" <> 'completed' OR "resolution_notes" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_asset_maintenance_requests_assignee" CHECK (
    "status" NOT IN ('assigned', 'in_progress', 'pending_parts', 'completed')
    OR "assigned_to_id" IS NOT NULL
  ),
  -- Work started exactly when a start date and the prior asset status are recorded (MNT-2).
  ADD CONSTRAINT "ck_asset_maintenance_requests_started" CHECK (
    ("start_date" IS NULL) = ("prior_asset_status" IS NULL)
    AND ("status" NOT IN ('in_progress', 'pending_parts', 'completed') OR "start_date" IS NOT NULL)
    AND ("status" NOT IN ('open', 'assigned') OR "start_date" IS NULL)
    AND ("prior_asset_status" IS NULL OR "prior_asset_status" IN ('available', 'assigned', 'maintenance'))
  ),
  ADD CONSTRAINT "ck_asset_maintenance_requests_text" CHECK (
    btrim("issue_description") <> ''
    AND ("status" = 'cancelled') = ("cancel_reason" IS NOT NULL)
    AND ("cancel_reason" IS NULL OR btrim("cancel_reason") <> '')
    AND ("resolution_notes" IS NULL OR btrim("resolution_notes") <> '')
    AND ("service_provider" IS NULL OR btrim("service_provider") <> '')
  );

ALTER TABLE "asset_maintenance_events"
  ADD CONSTRAINT "ck_asset_maintenance_events_note" CHECK ("note" IS NULL OR btrim("note") <> '');
