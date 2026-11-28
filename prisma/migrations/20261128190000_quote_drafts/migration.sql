-- Phase 4: unsent portal quotes (drafts) and the reminder settings. New table and defaulted columns only.
-- AlterTable
ALTER TABLE "FollowupPolicy" ADD COLUMN     "draftReminderHours" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "draftReminders" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "QuoteDraft" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "lines" JSONB NOT NULL,
    "remindersSent" INTEGER NOT NULL DEFAULT 0,
    "lastRemindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuoteDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuoteDraft_buyerId_key" ON "QuoteDraft"("buyerId");

-- CreateIndex
CREATE INDEX "QuoteDraft_shopId_updatedAt_idx" ON "QuoteDraft"("shopId", "updatedAt");

-- AddForeignKey
ALTER TABLE "QuoteDraft" ADD CONSTRAINT "QuoteDraft_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteDraft" ADD CONSTRAINT "QuoteDraft_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

