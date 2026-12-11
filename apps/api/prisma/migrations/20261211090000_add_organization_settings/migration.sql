-- Module 2 setup (M1): organization settings, one row for the whole organization.
-- Forward: `npm run db:migrate`. Recovery: restore from the pre-migration backup, or drop the
-- table (it holds no foreign keys and nothing references it yet); see docs/database-design.md.

-- CreateTable
CREATE TABLE "organization_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "name" VARCHAR(200) NOT NULL DEFAULT 'My Organization',
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "time_zone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "asset_tag_prefix" VARCHAR(10) NOT NULL DEFAULT 'AST',
    "allocation_approval_enabled" BOOLEAN NOT NULL DEFAULT false,
    "warranty_reminder_days" SMALLINT[] DEFAULT ARRAY[90, 60, 30, 0]::SMALLINT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pk_organization_settings" PRIMARY KEY ("id")
);

-- Exactly one row: the id can only ever be 1, and the primary key stops a second id 1.
ALTER TABLE "organization_settings"
    ADD CONSTRAINT "ck_organization_settings_singleton" CHECK ("id" = 1),
    ADD CONSTRAINT "ck_organization_settings_name_not_blank" CHECK (btrim("name") <> ''),
    ADD CONSTRAINT "ck_organization_settings_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "ck_organization_settings_time_zone_not_blank" CHECK (btrim("time_zone") <> ''),
    ADD CONSTRAINT "ck_organization_settings_asset_tag_prefix_format"
        CHECK ("asset_tag_prefix" ~ '^[A-Z0-9]{1,10}$'),
    -- 1 to 6 days, each 0 to 365, no NULL entries, and never a NULL list.
    ADD CONSTRAINT "ck_organization_settings_warranty_reminder_days" CHECK (
        "warranty_reminder_days" IS NOT NULL
        AND array_ndims("warranty_reminder_days") = 1
        AND cardinality("warranty_reminder_days") BETWEEN 1 AND 6
        AND array_position("warranty_reminder_days", NULL) IS NULL
        AND 0 <= ALL ("warranty_reminder_days")
        AND 365 >= ALL ("warranty_reminder_days")
    );

-- The one row, with the agreed defaults (SET-2).
INSERT INTO "organization_settings" DEFAULT VALUES;
