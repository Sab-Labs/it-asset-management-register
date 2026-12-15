-- CreateEnum
CREATE TYPE "disposal_method" AS ENUM ('sold', 'donated', 'recycled', 'scrapped', 'returned_to_vendor', 'other');

-- AlterEnum
ALTER TYPE "inspection_outcome" ADD VALUE 'retired';

-- CreateTable
CREATE TABLE "asset_retirements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "retirement_date" DATE NOT NULL,
    "disposal_method" "disposal_method",
    "disposal_date" DATE,
    "disposal_value" DECIMAL(14,2),
    "notes" VARCHAR(1000),
    "retired_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_asset_retirements" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_asset_retirements_retirement_date" ON "asset_retirements"("retirement_date");

-- CreateIndex
CREATE INDEX "idx_asset_retirements_retired_by_id" ON "asset_retirements"("retired_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_asset_retirements_asset_id" ON "asset_retirements"("asset_id");

-- AddForeignKey
ALTER TABLE "asset_retirements" ADD CONSTRAINT "fk_asset_retirements_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_retirements" ADD CONSTRAINT "fk_asset_retirements_retired_by_id" FOREIGN KEY ("retired_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Checks (BR-35, RTR-2): disposal never before retirement, no negative value, no blank text.
ALTER TABLE "asset_retirements"
  ADD CONSTRAINT "ck_asset_retirements_dates" CHECK (
    "disposal_date" IS NULL OR "disposal_date" >= "retirement_date"
  ),
  ADD CONSTRAINT "ck_asset_retirements_value" CHECK (
    "disposal_value" IS NULL OR "disposal_value" >= 0
  ),
  ADD CONSTRAINT "ck_asset_retirements_text" CHECK (
    btrim("reason") <> ''
    AND ("notes" IS NULL OR btrim("notes") <> '')
  );
