-- AlterTable
ALTER TABLE "asset_categories" ADD COLUMN     "default_residual_percent" DECIMAL(5,2),
ADD COLUMN     "default_useful_life_years" SMALLINT;

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "residual_value" DECIMAL(14,2),
ADD COLUMN     "useful_life_years" SMALLINT;


-- M11 (DPR-2, DPR-3): useful life in whole years, 1 to 50.
ALTER TABLE "assets" ADD CONSTRAINT "ck_assets_useful_life"
  CHECK ("useful_life_years" IS NULL OR "useful_life_years" BETWEEN 1 AND 50);

-- BR-38: a residual value needs a purchase cost and never exceeds it.
ALTER TABLE "assets" ADD CONSTRAINT "ck_assets_residual_value"
  CHECK (
    "residual_value" IS NULL
    OR ("purchase_cost" IS NOT NULL AND "residual_value" >= 0 AND "residual_value" <= "purchase_cost")
  );

ALTER TABLE "asset_categories" ADD CONSTRAINT "ck_asset_categories_default_life"
  CHECK ("default_useful_life_years" IS NULL OR "default_useful_life_years" BETWEEN 1 AND 50);

ALTER TABLE "asset_categories" ADD CONSTRAINT "ck_asset_categories_default_residual"
  CHECK ("default_residual_percent" IS NULL OR "default_residual_percent" BETWEEN 0 AND 100);
