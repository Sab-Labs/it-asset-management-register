-- CreateEnum
CREATE TYPE "assignment_status" AS ENUM ('pending_approval', 'pending_acknowledgement', 'active', 'rejected', 'cancelled', 'returned');

-- CreateTable
CREATE TABLE "asset_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "status" "assignment_status" NOT NULL,
    "allocated_on" DATE NOT NULL,
    "condition_at_allocation" "asset_condition" NOT NULL,
    "remarks" VARCHAR(1000),
    "allocated_by_id" UUID NOT NULL,
    "allocated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_reason" VARCHAR(500),
    "acknowledged_at" TIMESTAMPTZ(3),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(500),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_asset_assignments" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_asset_assignments_asset_allocated_at" ON "asset_assignments"("asset_id", "allocated_at");

-- CreateIndex
CREATE INDEX "idx_asset_assignments_employee_allocated_at" ON "asset_assignments"("employee_id", "allocated_at");

-- CreateIndex
CREATE INDEX "idx_asset_assignments_status" ON "asset_assignments"("status");

-- CreateIndex
CREATE INDEX "idx_asset_assignments_allocated_by_id" ON "asset_assignments"("allocated_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_assignments_decided_by_id" ON "asset_assignments"("decided_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_assignments_cancelled_by_id" ON "asset_assignments"("cancelled_by_id");

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "fk_asset_assignments_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "fk_asset_assignments_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "fk_asset_assignments_allocated_by_id" FOREIGN KEY ("allocated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "fk_asset_assignments_decided_by_id" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_assignments" ADD CONSTRAINT "fk_asset_assignments_cancelled_by_id" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BR-14: at most one open assignment per asset, even under concurrent requests (T79).
CREATE UNIQUE INDEX "uq_asset_assignments_open_asset" ON "asset_assignments"("asset_id")
  WHERE "status" IN ('pending_approval', 'pending_acknowledgement', 'active');

-- Checks (ALC-1): the workflow fields stay consistent whoever writes them.
ALTER TABLE "asset_assignments"
  ADD CONSTRAINT "ck_asset_assignments_decision" CHECK (
    ("decided_by_id" IS NULL) = ("decided_at" IS NULL)
    AND ("decision_reason" IS NULL OR "decided_at" IS NOT NULL)
    AND ("status" <> 'rejected' OR "decision_reason" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_asset_assignments_cancellation" CHECK (
    ("cancelled_by_id" IS NULL) = ("cancelled_at" IS NULL)
    AND ("cancelled_at" IS NULL) = ("cancel_reason" IS NULL)
    AND ("status" = 'cancelled') = ("cancelled_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_asset_assignments_acknowledgement"
    CHECK (("acknowledged_at" IS NOT NULL) = ("status" IN ('active', 'returned'))),
  ADD CONSTRAINT "ck_asset_assignments_text_not_blank" CHECK (
    ("remarks" IS NULL OR btrim("remarks") <> '')
    AND ("decision_reason" IS NULL OR btrim("decision_reason") <> '')
    AND ("cancel_reason" IS NULL OR btrim("cancel_reason") <> '')
  );
