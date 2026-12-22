-- BRAND-1: the organization logo, managed by a Super Admin and shown in the sidebar and on the
-- sign-in page. Rows are never deleted: a replaced or removed logo keeps its row for history.

-- CreateTable
CREATE TABLE "organization_logos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "content" BYTEA NOT NULL,
    "content_type" VARCHAR(50) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),
    "removed_by_id" UUID,

    CONSTRAINT "pk_organization_logos" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_organization_logos_uploaded_by_id" ON "organization_logos"("uploaded_by_id");

-- CreateIndex
CREATE INDEX "idx_organization_logos_removed_by_id" ON "organization_logos"("removed_by_id");

-- AddForeignKey
ALTER TABLE "organization_logos" ADD CONSTRAINT "fk_organization_logos_uploaded_by_id" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_logos" ADD CONSTRAINT "fk_organization_logos_removed_by_id" FOREIGN KEY ("removed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks: the same limits the API applies, so no other writer can bypass them. Only raster
-- images: SVG can carry script and is never accepted.
ALTER TABLE "organization_logos"
  ADD CONSTRAINT "ck_organization_logos_content_type"
    CHECK ("content_type" IN ('image/png', 'image/jpeg')),
  ADD CONSTRAINT "ck_organization_logos_size_bytes" CHECK ("size_bytes" BETWEEN 1 AND 524288),
  ADD CONSTRAINT "ck_organization_logos_size_matches"
    CHECK (octet_length("content") = "size_bytes"),
  ADD CONSTRAINT "ck_organization_logos_sha256_format" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "ck_organization_logos_removal"
    CHECK (("removed_at" IS NULL) = ("removed_by_id" IS NULL));

-- At most one current logo. The expression is constant, so any two current rows collide.
CREATE UNIQUE INDEX "uq_organization_logos_current" ON "organization_logos" ((true))
  WHERE "removed_at" IS NULL;
