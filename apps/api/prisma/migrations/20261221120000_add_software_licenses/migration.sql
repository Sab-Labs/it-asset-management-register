-- Software licences and their seats (LIC-1, LIC-2): two tables, an enum, one notification type and a
-- wider ck_notifications_entity. It also deactivates the default Software License category, so new
-- licences use the new register.
-- Recovery: drop "software_license_seats", "software_licenses" and type "license_type", set the
-- category active again, and restore ck_notifications_entity once no licence alerts remain. The
-- unused notification type can stay; PostgreSQL cannot drop it.

-- CreateEnum
CREATE TYPE "license_type" AS ENUM ('subscription', 'perpetual');

-- AlterEnum
ALTER TYPE "notification_type" ADD VALUE 'license_expiry';

-- CreateTable
CREATE TABLE "software_licenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(200) NOT NULL,
    "publisher" VARCHAR(100),
    "vendor" VARCHAR(200),
    "type" "license_type" NOT NULL,
    "total_seats" INTEGER NOT NULL,
    "start_date" DATE,
    "expiry_date" DATE,
    "cost" DECIMAL(14,2),
    "invoice_number" VARCHAR(100),
    "key_reference" VARCHAR(200),
    "notes" VARCHAR(1000),
    "is_closed" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pk_software_licenses" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "software_license_seats" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "license_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_by_id" UUID,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "pk_software_license_seats" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_software_licenses_expiry_date" ON "software_licenses"("expiry_date");
CREATE INDEX "idx_software_licenses_created_by_id" ON "software_licenses"("created_by_id");
CREATE INDEX "idx_software_license_seats_license_assigned_at" ON "software_license_seats"("license_id", "assigned_at");
CREATE INDEX "idx_software_license_seats_employee_id" ON "software_license_seats"("employee_id");
CREATE INDEX "idx_software_license_seats_assigned_by_id" ON "software_license_seats"("assigned_by_id");
CREATE INDEX "idx_software_license_seats_released_by_id" ON "software_license_seats"("released_by_id");

-- AddForeignKey
ALTER TABLE "software_licenses" ADD CONSTRAINT "fk_software_licenses_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "software_license_seats" ADD CONSTRAINT "fk_software_license_seats_license_id" FOREIGN KEY ("license_id") REFERENCES "software_licenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "software_license_seats" ADD CONSTRAINT "fk_software_license_seats_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "software_license_seats" ADD CONSTRAINT "fk_software_license_seats_assigned_by_id" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "software_license_seats" ADD CONSTRAINT "fk_software_license_seats_released_by_id" FOREIGN KEY ("released_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks and a partial index Prisma cannot express.
ALTER TABLE "software_licenses"
  ADD CONSTRAINT "ck_software_licenses_seats" CHECK ("total_seats" BETWEEN 1 AND 100000),
  ADD CONSTRAINT "ck_software_licenses_expiry" CHECK (("type" = 'perpetual') = ("expiry_date" IS NULL)),
  ADD CONSTRAINT "ck_software_licenses_dates" CHECK ("expiry_date" >= "start_date"),
  ADD CONSTRAINT "ck_software_licenses_cost" CHECK ("cost" >= 0),
  ADD CONSTRAINT "ck_software_licenses_text" CHECK (
    btrim("name") <> ''
    AND btrim("publisher") <> ''
    AND btrim("vendor") <> ''
    AND btrim("invoice_number") <> ''
    AND btrim("key_reference") <> ''
    AND btrim("notes") <> ''
  );

ALTER TABLE "software_license_seats"
  ADD CONSTRAINT "ck_software_license_seats_release" CHECK (("released_at" IS NULL) = ("released_by_id" IS NULL));

CREATE UNIQUE INDEX "uq_software_license_seats_open" ON "software_license_seats"("license_id", "employee_id") WHERE "released_at" IS NULL;

-- An expiry alert may point at a licence. Same check as before, with one more record type.
ALTER TABLE "notifications" DROP CONSTRAINT "ck_notifications_entity";
ALTER TABLE "notifications" ADD CONSTRAINT "ck_notifications_entity" CHECK (
    ("entity_type" IS NULL AND "entity_id" IS NULL)
    OR ("entity_type" IN ('asset', 'assignment', 'return', 'transfer', 'maintenance_request', 'amc_contract', 'software_license') AND "entity_id" IS NOT NULL)
  );

-- Assets already in the category stay as they are; the asset register refuses new ones.
UPDATE "asset_categories" SET "is_active" = false, "updated_at" = CURRENT_TIMESTAMP
WHERE "code" = 'SOFTWARE_LICENSE' AND "is_active";
