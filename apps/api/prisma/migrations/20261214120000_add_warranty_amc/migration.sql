-- M8 warranty and AMC (WAR-1). Additive only: two nullable asset columns and a new table.
-- Recovery: drop table "asset_amc_contracts" and the two columns and index (no existing data changes).

-- AlterTable
ALTER TABLE "assets" ADD COLUMN "warranty_provider" VARCHAR(200),
ADD COLUMN "warranty_reference" VARCHAR(100);

-- CreateTable
CREATE TABLE "asset_amc_contracts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "vendor" VARCHAR(200) NOT NULL,
    "contract_reference" VARCHAR(100) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "cost" DECIMAL(14,2),
    "notes" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_asset_amc_contracts" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_assets_warranty_end_date" ON "assets"("warranty_end_date");

-- CreateIndex
CREATE INDEX "idx_asset_amc_contracts_asset_end_date" ON "asset_amc_contracts"("asset_id", "end_date");

-- CreateIndex
CREATE INDEX "idx_asset_amc_contracts_end_date" ON "asset_amc_contracts"("end_date");

-- CreateIndex
CREATE INDEX "idx_asset_amc_contracts_created_by_id" ON "asset_amc_contracts"("created_by_id");

-- AddForeignKey
ALTER TABLE "asset_amc_contracts" ADD CONSTRAINT "fk_asset_amc_contracts_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_amc_contracts" ADD CONSTRAINT "fk_asset_amc_contracts_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks Prisma cannot express (BR-12; text not blank).
ALTER TABLE "asset_amc_contracts"
  ADD CONSTRAINT "ck_asset_amc_contracts_dates" CHECK ("end_date" >= "start_date"),
  ADD CONSTRAINT "ck_asset_amc_contracts_cost" CHECK ("cost" IS NULL OR "cost" >= 0),
  ADD CONSTRAINT "ck_asset_amc_contracts_text" CHECK (
    btrim("vendor") <> ''
    AND btrim("contract_reference") <> ''
    AND ("notes" IS NULL OR btrim("notes") <> '')
  );
