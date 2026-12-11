-- CreateEnum
CREATE TYPE "return_status" AS ENUM ('pending_inspection', 'completed');

-- CreateEnum
CREATE TYPE "inspection_outcome" AS ENUM ('available', 'maintenance', 'lost');

-- CreateTable
CREATE TABLE "asset_returns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "status" "return_status" NOT NULL,
    "returned_on" DATE NOT NULL,
    "condition_at_return" "asset_condition" NOT NULL,
    "missing_items" VARCHAR(1000),
    "damage_notes" VARCHAR(1000),
    "remarks" VARCHAR(1000),
    "processed_by_id" UUID NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inspection_outcome" "inspection_outcome",
    "inspection_condition" "asset_condition",
    "inspection_notes" VARCHAR(1000),
    "inspected_by_id" UUID,
    "inspected_at" TIMESTAMPTZ(3),
    "acknowledged_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_asset_returns" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_asset_returns_status" ON "asset_returns"("status");

-- CreateIndex
CREATE INDEX "idx_asset_returns_processed_at" ON "asset_returns"("processed_at");

-- CreateIndex
CREATE INDEX "idx_asset_returns_processed_by_id" ON "asset_returns"("processed_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_returns_inspected_by_id" ON "asset_returns"("inspected_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_asset_returns_assignment_id" ON "asset_returns"("assignment_id");

-- AddForeignKey
ALTER TABLE "asset_returns" ADD CONSTRAINT "fk_asset_returns_assignment_id" FOREIGN KEY ("assignment_id") REFERENCES "asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_returns" ADD CONSTRAINT "fk_asset_returns_processed_by_id" FOREIGN KEY ("processed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_returns" ADD CONSTRAINT "fk_asset_returns_inspected_by_id" FOREIGN KEY ("inspected_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks (RET-1, RET-4): the inspection fields stay consistent whoever writes them.
ALTER TABLE "asset_returns"
  ADD CONSTRAINT "ck_asset_returns_inspection" CHECK (
    ("inspected_at" IS NULL) = ("inspected_by_id" IS NULL)
    AND ("inspected_at" IS NULL) = ("inspection_outcome" IS NULL)
    AND ("inspected_at" IS NULL) = ("inspection_condition" IS NULL)
    AND ("status" = 'completed') = ("inspected_at" IS NOT NULL)
    AND ("inspection_notes" IS NULL OR "inspected_at" IS NOT NULL)
    AND ("inspection_outcome" IS DISTINCT FROM 'lost' OR "inspection_notes" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_asset_returns_text_not_blank" CHECK (
    ("missing_items" IS NULL OR btrim("missing_items") <> '')
    AND ("damage_notes" IS NULL OR btrim("damage_notes") <> '')
    AND ("remarks" IS NULL OR btrim("remarks") <> '')
    AND ("inspection_notes" IS NULL OR btrim("inspection_notes") <> '')
  );
