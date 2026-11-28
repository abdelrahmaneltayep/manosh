import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../db.server";
import { getCreditSummary } from "./invoice.server";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("credit summary", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("Outstanding, Overdue and Due in 7 days from stored invoice amounts, added exactly", async () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const day = 86_400_000;
    const shop = await prisma.shop.create({ data: { shopifyDomain: "cs.myshopify.com" } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/71", name: "Owes Co." } });
    const inv = (amount: string, dueIn: number, status: "OPEN" | "OVERDUE" | "PAID" = "OPEN", currency = "USD") =>
      prisma.invoice.create({ data: { companyId: company.id, amount, currency, status, dueDate: new Date(now.getTime() + dueIn * day) } });
    await inv("100.10", -3); // past due, still OPEN
    await inv("0.20", -10, "OVERDUE");
    await inv("50.00", 2); // due in 2 days
    await inv("70.00", 30); // later
    await inv("999.00", 1, "PAID"); // paid: not owed
    await inv("40.00", 5, "OPEN", "CAD");

    const s = await getCreditSummary("cs.myshopify.com", now);
    expect(s.outstanding).toEqual({ count: 5, totals: [{ amount: "220.3", currencyCode: "USD" }, { amount: "40", currencyCode: "CAD" }] });
    expect(s.overdue).toEqual({ count: 2, totals: [{ amount: "100.3", currencyCode: "USD" }] });
    expect(s.dueIn7Days).toEqual({ count: 2, totals: [{ amount: "50", currencyCode: "USD" }, { amount: "40", currencyCode: "CAD" }] });
  });
});
