import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../db.server";
import { getAttentionCounts } from "./home.server";
import { listQuotesForShop } from "./quote-inbox.server";
import { filterQuotes } from "../lib/quote-views";

const hasDb = Boolean(process.env.DATABASE_URL);
const DOMAIN = "home-counts.myshopify.com";
const DAY = 86_400_000;

describe.skipIf(!hasDb)("Home: quotes to price", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("matches the Quotes list's Needs reply view: a quote past its expiry isn't counted", async () => {
    const shop = await prisma.shop.create({ data: { shopifyDomain: DOMAIN, name: "Home Supply" } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/71", name: "Home Co." } });
    const buyer = await prisma.buyer.create({ data: { companyId: company.id, email: "hi@home.example", status: "ACTIVE" } });
    const quote = (days: number) =>
      prisma.quote.create({ data: { companyId: company.id, buyerId: buyer.id, expiresAt: new Date(Date.now() + days * DAY) } });
    // Two open, one already past its expiry but not yet swept (still SUBMITTED).
    await quote(7);
    await quote(3);
    await quote(-1);

    const counts = await getAttentionCounts(shop.id);
    const needsReply = filterQuotes(await listQuotesForShop(DOMAIN), "needs-reply", "");
    expect(counts.quotesToPrice).toBe(2);
    expect(counts.quotesToPrice).toBe(needsReply.length);
  });
});
