-- M12 notifications (REQ Module 13; FUN-23, NOT-1 to NOT-4).
-- CreateEnum
CREATE TYPE "notification_type" AS ENUM ('asset_allocated', 'asset_returned', 'asset_transferred', 'maintenance_created', 'maintenance_completed', 'asset_retired', 'warranty_expiry', 'amc_expiry');

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "message" VARCHAR(300) NOT NULL,
    "asset_id" UUID,
    "entity_type" VARCHAR(40),
    "entity_id" UUID,
    "dedupe_key" VARCHAR(200),
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pk_notifications" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_notifications_recipient_created_at" ON "notifications"("recipient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_notifications_recipient_read_at" ON "notifications"("recipient_id", "read_at");

-- CreateIndex
CREATE INDEX "idx_notifications_asset_id" ON "notifications"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_notifications_recipient_dedupe_key" ON "notifications"("recipient_id", "dedupe_key");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "fk_notifications_recipient_id" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "fk_notifications_asset_id" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks: non-empty text, a known entity kind, and a read time no earlier than creation.
ALTER TABLE "notifications"
  ADD CONSTRAINT "ck_notifications_text" CHECK (length(btrim("title")) > 0 AND length(btrim("message")) > 0),
  ADD CONSTRAINT "ck_notifications_entity" CHECK (
    ("entity_type" IS NULL AND "entity_id" IS NULL)
    OR ("entity_type" IN ('asset', 'assignment', 'return', 'transfer', 'maintenance_request', 'amc_contract') AND "entity_id" IS NOT NULL)
  ),
  ADD CONSTRAINT "ck_notifications_read_at" CHECK ("read_at" IS NULL OR "read_at" >= "created_at");
