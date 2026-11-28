import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../db.server";
import { listBuyers } from "./buyers-list.server";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("Buyers list", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("shows quotes, the last quote and the total of Shopify's own totals, per currency", async () => {
    const shop = await prisma.shop.create({ data: { shopifyDomain: "bl.myshopify.com" } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/61", name: "List Co." } });
    const buyer = await prisma.buyer.create({ data: { companyId: company.id, email: "kim@list.example", name: "Kim" } });
    const demo = await prisma.buyer.create({ data: { companyId: company.id, email: "visitor-1@demo.mannon.invalid" } });
    const quote = (snapshot: object | null, at: string, buyerId = buyer.id) =>
      prisma.quote.create({ data: { companyId: company.id, buyerId, expiresAt: new Date("2027-01-01"), createdAt: new Date(at), totalsSnapshot: snapshot ?? undefined } });
    await quote({ subtotal: "100.10", totalTax: "0", total: "110.10", currencyCode: "USD" }, "2026-11-01T00:00:00Z");
    await quote({ subtotal: "0.20", totalTax: "0", total: "0.20", currencyCode: "USD" }, "2026-11-03T00:00:00Z");
    await quote({ subtotal: "50", totalTax: "0", total: "55.00", currencyCode: "CAD" }, "2026-11-02T00:00:00Z");
    await quote(null, "2026-11-05T00:00:00Z"); // not priced by Shopify yet
    await quote({ subtotal: "1", totalTax: "0", total: "1.00", currencyCode: "USD" }, "2026-11-04T00:00:00Z", demo.id);

    const rows = await listBuyers("bl.myshopify.com");
    expect(rows.map((r) => r.email)).toEqual(["kim@list.example"]); // demo visitors hidden
    expect(rows[0]).toMatchObject({
      quotes: 4,
      lastQuoteAt: "2026-11-05T00:00:00.000Z",
      unpriced: 1,
      // Exact decimals (0.1 + 0.2 never becomes 110.30000000000001).
      totalQuoted: [
        { amount: "110.30", currencyCode: "USD" },
        { amount: "55.00", currencyCode: "CAD" },
      ],
    });
  });

  it("a buyer with no priced quote shows no total", async () => {
    const shop = await prisma.shop.create({ data: { shopifyDomain: "bl2.myshopify.com" } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/62", name: "New Co." } });
    await prisma.buyer.create({ data: { companyId: company.id, email: "new@list.example" } });
    expect((await listBuyers("bl2.myshopify.com"))[0]).toMatchObject({ quotes: 0, lastQuoteAt: null, totalQuoted: [] });
  });
});
