-- M3: files attached to assets (FUN-15; decisions DOC-1 to DOC-4).

-- CreateEnum
CREATE TYPE "asset_document_kind" AS ENUM ('invoice', 'document', 'image');

-- CreateEnum
CREATE TYPE "document_scan_status" AS ENUM ('quarantined', 'clean');

-- CreateTable
CREATE TABLE "asset_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "kind" "asset_document_kind" NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "storage_name" UUID NOT NULL,
    "content_type" VARCHAR(50) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "scan_status" "document_scan_status" NOT NULL DEFAULT 'quarantined',
    "uploaded_by_id" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),
    "removed_by_id" UUID,

    CONSTRAINT "pk_asset_documents" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_asset_documents_asset_uploaded_at" ON "asset_documents"("asset_id", "uploaded_at");

-- CreateIndex
CREATE INDEX "idx_asset_documents_uploaded_by_id" ON "asset_documents"("uploaded_by_id");

-- CreateIndex
CREATE INDEX "idx_asset_documents_removed_by_id" ON "asset_documents"("removed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_asset_documents_storage_name" ON "asset_documents"("storage_name");

-- AddForeignKey
ALTER TABLE "asset_documents" ADD CONSTRAINT "fk_asset_documents_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_documents" ADD CONSTRAINT "fk_asset_documents_uploaded_by_id" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_documents" ADD CONSTRAINT "fk_asset_documents_removed_by_id" FOREIGN KEY ("removed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks (DOC-1): the same limits the API applies, so no other writer can bypass them.
ALTER TABLE "asset_documents"
  ADD CONSTRAINT "ck_asset_documents_name_not_blank" CHECK (btrim("name") <> ''),
  ADD CONSTRAINT "ck_asset_documents_size_bytes" CHECK ("size_bytes" BETWEEN 1 AND 10485760),
  ADD CONSTRAINT "ck_asset_documents_content_type"
    CHECK ("content_type" IN ('application/pdf', 'image/png', 'image/jpeg')),
  ADD CONSTRAINT "ck_asset_documents_image_kind"
    CHECK ("kind" <> 'image' OR "content_type" IN ('image/png', 'image/jpeg')),
  ADD CONSTRAINT "ck_asset_documents_sha256_format" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "ck_asset_documents_removal"
    CHECK (("removed_at" IS NULL) = ("removed_by_id" IS NULL));
