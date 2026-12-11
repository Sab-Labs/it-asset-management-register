-- Module 4 (M2a): the asset register, per-category tag counters and the lifecycle history.
-- Forward: `npm run db:migrate`. Recovery: restore the pre-migration backup, or drop the three
-- tables and two enum types in reverse order (nothing else references them yet); see
-- docs/database-design.md.

-- CreateEnum
CREATE TYPE "asset_condition" AS ENUM ('new', 'good', 'fair', 'damaged');

-- CreateEnum
CREATE TYPE "asset_status" AS ENUM ('available', 'reserved', 'assigned', 'pending_inspection', 'maintenance', 'retired', 'lost');

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_tag" VARCHAR(64) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category_id" UUID NOT NULL,
    "manufacturer" VARCHAR(100),
    "model" VARCHAR(100),
    "serial_number" VARCHAR(100),
    "description" TEXT,
    "purchase_date" DATE,
    "purchase_cost" DECIMAL(14,2),
    "vendor" VARCHAR(200),
    "invoice_number" VARCHAR(100),
    "warranty_start_date" DATE,
    "warranty_end_date" DATE,
    "amc_details" TEXT,
    "location_id" UUID,
    "department_id" UUID,
    "condition" "asset_condition" NOT NULL,
    "status" "asset_status" NOT NULL DEFAULT 'available',
    "remarks" TEXT,
    "custom_values" JSONB NOT NULL DEFAULT '{}',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_assets" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_tag_sequences" (
    "category_id" UUID NOT NULL,
    "last_value" INTEGER NOT NULL,

    CONSTRAINT "pk_asset_tag_sequences" PRIMARY KEY ("category_id")
);

-- CreateTable
CREATE TABLE "asset_lifecycle_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "from_status" "asset_status",
    "to_status" "asset_status" NOT NULL,
    "reason" TEXT,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pk_asset_lifecycle_events" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_assets_asset_tag" ON "assets"("asset_tag");

-- CreateIndex
CREATE INDEX "idx_assets_category_id" ON "assets"("category_id");

-- CreateIndex
CREATE INDEX "idx_assets_location_id" ON "assets"("location_id");

-- CreateIndex
CREATE INDEX "idx_assets_department_id" ON "assets"("department_id");

-- CreateIndex
CREATE INDEX "idx_assets_status" ON "assets"("status");

-- CreateIndex
CREATE INDEX "idx_assets_created_by_id" ON "assets"("created_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_lifecycle_events_asset_created_at" ON "asset_lifecycle_events"("asset_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_asset_lifecycle_events_actor_id" ON "asset_lifecycle_events"("actor_id");

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "fk_assets_category_id" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "fk_assets_location_id" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "fk_assets_department_id" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "fk_assets_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_tag_sequences" ADD CONSTRAINT "fk_asset_tag_sequences_category_id" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_lifecycle_events" ADD CONSTRAINT "fk_asset_lifecycle_events_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_lifecycle_events" ADD CONSTRAINT "fk_asset_lifecycle_events_actor_id" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Checks the Prisma schema cannot express.
ALTER TABLE "assets"
    ADD CONSTRAINT "ck_assets_asset_tag_not_blank" CHECK (btrim("asset_tag") <> ''),
    ADD CONSTRAINT "ck_assets_name_not_blank" CHECK (btrim("name") <> ''),
    ADD CONSTRAINT "ck_assets_purchase_cost_nonnegative"
        CHECK ("purchase_cost" IS NULL OR "purchase_cost" >= 0),
    ADD CONSTRAINT "ck_assets_warranty_dates" CHECK (
        "warranty_start_date" IS NULL
        OR "warranty_end_date" IS NULL
        OR "warranty_end_date" >= "warranty_start_date"
    ),
    ADD CONSTRAINT "ck_assets_custom_values_object" CHECK (jsonb_typeof("custom_values") = 'object');

ALTER TABLE "asset_tag_sequences"
    ADD CONSTRAINT "ck_asset_tag_sequences_last_value_positive" CHECK ("last_value" >= 1);

-- A serial number is unique when present, whatever its letter case (FUN-17).
CREATE UNIQUE INDEX "uq_assets_serial_number_upper" ON "assets" (upper("serial_number"))
    WHERE "serial_number" IS NOT NULL;
