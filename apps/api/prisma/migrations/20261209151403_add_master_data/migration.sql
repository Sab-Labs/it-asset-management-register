-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "description" TEXT,
ADD COLUMN     "manager_employee_id" UUID;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "location_id" UUID;

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_locations" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" CITEXT NOT NULL,
    "description" TEXT,
    "custom_field_definitions" JSONB NOT NULL DEFAULT '[]',
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_asset_categories" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_locations_code" ON "locations"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_asset_categories_code" ON "asset_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_asset_categories_name" ON "asset_categories"("name");

-- CreateIndex
CREATE INDEX "idx_departments_manager_employee_id" ON "departments"("manager_employee_id");

-- CreateIndex
CREATE INDEX "idx_employees_location_id" ON "employees"("location_id");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "fk_departments_manager_employee_id" FOREIGN KEY ("manager_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_location_id" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: constraints Prisma cannot express.
ALTER TABLE "departments" ADD CONSTRAINT "ck_departments_code_not_blank" CHECK (length(btrim("code")) > 0);
ALTER TABLE "departments" ADD CONSTRAINT "ck_departments_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "locations" ADD CONSTRAINT "ck_locations_code_not_blank" CHECK (length(btrim("code")) > 0);
ALTER TABLE "locations" ADD CONSTRAINT "ck_locations_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "asset_categories" ADD CONSTRAINT "ck_asset_categories_code_not_blank" CHECK (length(btrim("code")) > 0);
ALTER TABLE "asset_categories" ADD CONSTRAINT "ck_asset_categories_name_not_blank" CHECK (length(btrim("name"::text)) > 0);
ALTER TABLE "asset_categories" ADD CONSTRAINT "ck_asset_categories_custom_fields_array" CHECK (jsonb_typeof("custom_field_definitions") = 'array');
