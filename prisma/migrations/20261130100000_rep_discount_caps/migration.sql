-- CreateEnum
CREATE TYPE "RepDiscountState" AS ENUM ('WITHIN_CAP', 'PENDING', 'APPROVED', 'CAPPED', 'REMOVED');

-- AlterEnum


ALTER TYPE "EventType" ADD VALUE 'REP_DISCOUNT_REQUESTED';
ALTER TYPE "EventType" ADD VALUE 'REP_DISCOUNT_DECIDED';

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "repDiscountPct" DECIMAL(5,2),
ADD COLUMN     "repDiscountState" "RepDiscountState";

-- AlterTable
ALTER TABLE "SalesRep" ADD COLUMN     "maxDiscountPct" DECIMAL(5,2) NOT NULL DEFAULT 0;

