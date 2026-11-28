-- Phase 4: files buyers attach to storefront quote requests (private, new table only).
-- CreateTable
CREATE TABLE "QuoteFile" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "requestId" TEXT,
    "quoteId" TEXT,
    "email" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuoteFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuoteFile_shopId_email_idx" ON "QuoteFile"("shopId", "email");

-- CreateIndex
CREATE INDEX "QuoteFile_requestId_idx" ON "QuoteFile"("requestId");

-- CreateIndex
CREATE INDEX "QuoteFile_quoteId_idx" ON "QuoteFile"("quoteId");

-- AddForeignKey
ALTER TABLE "QuoteFile" ADD CONSTRAINT "QuoteFile_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteFile" ADD CONSTRAINT "QuoteFile_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "QuoteRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteFile" ADD CONSTRAINT "QuoteFile_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

