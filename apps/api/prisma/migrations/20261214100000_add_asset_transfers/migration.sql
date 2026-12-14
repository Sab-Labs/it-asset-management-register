-- CreateEnum
CREATE TYPE "transfer_kind" AS ENUM ('employee', 'department', 'location');

-- CreateEnum
CREATE TYPE "transfer_status" AS ENUM ('pending_approval', 'pending_acknowledgement', 'completed', 'rejected', 'cancelled');

-- AlterEnum
ALTER TYPE "assignment_status" ADD VALUE 'transferred';

-- CreateTable
CREATE TABLE "asset_transfers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "kind" "transfer_kind" NOT NULL,
    "status" "transfer_status" NOT NULL,
    "transfer_date" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "from_assignment_id" UUID,
    "to_assignment_id" UUID,
    "from_employee_id" UUID,
    "to_employee_id" UUID,
    "from_department_id" UUID,
    "to_department_id" UUID,
    "from_location_id" UUID,
    "to_location_id" UUID,
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_reason" VARCHAR(500),
    "acknowledged_at" TIMESTAMPTZ(3),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(500),
    "completed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_asset_transfers" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_asset_transfers_to_assignment_id" ON "asset_transfers"("to_assignment_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_asset_requested_at" ON "asset_transfers"("asset_id", "requested_at");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_status" ON "asset_transfers"("status");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_from_assignment_id" ON "asset_transfers"("from_assignment_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_from_employee_id" ON "asset_transfers"("from_employee_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_to_employee_id" ON "asset_transfers"("to_employee_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_from_department_id" ON "asset_transfers"("from_department_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_to_department_id" ON "asset_transfers"("to_department_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_from_location_id" ON "asset_transfers"("from_location_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_to_location_id" ON "asset_transfers"("to_location_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_requested_by_id" ON "asset_transfers"("requested_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_decided_by_id" ON "asset_transfers"("decided_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_transfers_cancelled_by_id" ON "asset_transfers"("cancelled_by_id");

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_from_assignment_id" FOREIGN KEY ("from_assignment_id") REFERENCES "asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_to_assignment_id" FOREIGN KEY ("to_assignment_id") REFERENCES "asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_from_employee_id" FOREIGN KEY ("from_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_to_employee_id" FOREIGN KEY ("to_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_from_department_id" FOREIGN KEY ("from_department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_to_department_id" FOREIGN KEY ("to_department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_from_location_id" FOREIGN KEY ("from_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_to_location_id" FOREIGN KEY ("to_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_requested_by_id" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_decided_by_id" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "fk_asset_transfers_cancelled_by_id" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- TRF-2: a transferred assignment was acknowledged before it was handed on. Compared as text
-- because a new enum value cannot be used in the transaction that adds it.
ALTER TABLE "asset_assignments" DROP CONSTRAINT "ck_asset_assignments_acknowledgement";
ALTER TABLE "asset_assignments" ADD CONSTRAINT "ck_asset_assignments_acknowledgement"
  CHECK (("acknowledged_at" IS NOT NULL) = ("status"::text IN ('active', 'returned', 'transferred')));

-- One open transfer per asset, even under concurrent requests (T91).
CREATE UNIQUE INDEX "uq_asset_transfers_open_asset" ON "asset_transfers"("asset_id")
  WHERE "status" IN ('pending_approval', 'pending_acknowledgement');

ALTER TABLE "asset_transfers"
  -- The target matches the kind; an employee transfer names the assignment it hands over.
  ADD CONSTRAINT "ck_asset_transfers_target" CHECK (
    ("kind" = 'employee'
      AND "from_assignment_id" IS NOT NULL AND "from_employee_id" IS NOT NULL
      AND "to_employee_id" IS NOT NULL
      AND "from_location_id" IS NULL AND "to_location_id" IS NULL)
    OR ("kind" = 'department'
      AND "to_department_id" IS NOT NULL
      AND "from_assignment_id" IS NULL AND "to_assignment_id" IS NULL
      AND "from_employee_id" IS NULL AND "to_employee_id" IS NULL
      AND "from_location_id" IS NULL AND "to_location_id" IS NULL)
    OR ("kind" = 'location'
      AND "to_location_id" IS NOT NULL
      AND "from_assignment_id" IS NULL AND "to_assignment_id" IS NULL
      AND "from_employee_id" IS NULL AND "to_employee_id" IS NULL
      AND "from_department_id" IS NULL AND "to_department_id" IS NULL)
  ),
  -- Completed exactly when completed_at is set; only a completed employee transfer has a new
  -- assignment and an acknowledgement.
  ADD CONSTRAINT "ck_asset_transfers_completion" CHECK (
    ("completed_at" IS NOT NULL) = ("status" = 'completed')
    AND ("to_assignment_id" IS NOT NULL) = ("kind" = 'employee' AND "status" = 'completed')
    AND ("acknowledged_at" IS NOT NULL) = ("kind" = 'employee' AND "status" = 'completed')
  ),
  ADD CONSTRAINT "ck_asset_transfers_decision" CHECK (
    ("decided_by_id" IS NULL) = ("decided_at" IS NULL)
    AND ("decision_reason" IS NULL OR "decided_at" IS NOT NULL)
    AND ("status" <> 'rejected' OR "decision_reason" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_asset_transfers_cancellation" CHECK (
    ("cancelled_by_id" IS NULL) = ("cancelled_at" IS NULL)
    AND ("cancelled_at" IS NULL) = ("cancel_reason" IS NULL)
    AND ("status" = 'cancelled') = ("cancelled_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_asset_transfers_text_not_blank" CHECK (
    btrim("reason") <> ''
    AND ("decision_reason" IS NULL OR btrim("decision_reason") <> '')
    AND ("cancel_reason" IS NULL OR btrim("cancel_reason") <> '')
  );
