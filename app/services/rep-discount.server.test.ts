import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../db.server";
import { applyRepDiscount, decideRepDiscount, pendingRepDiscountCount, setRepDiscountCap } from "./rep-discount.server";
import { readAdjustments } from "../lib/quote-adjustments";
import { listQuotesForShop } from "./quote-inbox.server";
import { getAttentionCounts } from "./home.server";

const hasDb = Boolean(process.env.DATABASE_URL);
const DOMAIN = "reps-discount.myshopify.com";

describe.skipIf(!hasDb)("rep discount caps", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function seed(cap = "10") {
    const shop = await prisma.shop.create({ data: { shopifyDomain: DOMAIN, name: "Rep Supply", plan: "SCALE" } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/91", name: "Rep Co." } });
    const buyer = await prisma.buyer.create({ data: { companyId: company.id, email: "bo@rep.example", status: "ACTIVE" } });
    const rep = await prisma.salesRep.create({ data: { shopId: shop.id, email: "riley@rep.example", name: "Riley", status: "ACTIVE" } });
    expect(await setRepDiscountCap(DOMAIN, rep.id, cap)).toBe(true);
    const quote = await prisma.quote.create({
      data: {
        companyId: company.id,
        buyerId: buyer.id,
        placedByRepId: rep.id,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        adjustments: { discount: null, shipping: { title: "Freight", price: "40" }, customItems: [] },
      },
    });
    return { shop, rep, quote };
  }

  it("puts a discount within the cap straight on the quote, keeping other adjustments", async () => {
    const { shop, rep, quote } = await seed("10");
    expect(await applyRepDiscount({ shopId: shop.id, quoteId: quote.id, repId: rep.id, pct: "10" })).toBe("WITHIN_CAP");
    const q = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
    expect(readAdjustments(q.adjustments)).toEqual({
      discount: { valueType: "PERCENTAGE", value: "10", title: "Discount from Riley" },
      shipping: { title: "Freight", price: "40" },
      customItems: [],
    });
    expect(q.repDiscountState).toBe("WITHIN_CAP");
    expect(await pendingRepDiscountCount(shop.id)).toBe(0);
  });

  it("holds a discount above the cap for the owner; the quote is flagged on the list and Home", async () => {
    const { shop, rep, quote } = await seed("10");
    expect(await applyRepDiscount({ shopId: shop.id, quoteId: quote.id, repId: rep.id, pct: "15" })).toBe("PENDING");
    const q = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
    expect(readAdjustments(q.adjustments).discount).toBeNull();
    expect((await listQuotesForShop(DOMAIN))[0].discountToApprove).toBe(true);
    expect((await getAttentionCounts(shop.id)).repDiscounts).toBe(1);
    const events = await prisma.event.findMany({ where: { type: "REP_DISCOUNT_REQUESTED" } });
    expect(events[0].payload).toEqual({ repId: rep.id, pct: "15", cap: "10", state: "PENDING" });
  });

  it("lets the owner approve, cut to the cap, or remove — once", async () => {
    for (const [decision, expected] of [
      ["approve", "15"],
      ["cap", "10"],
      ["remove", null],
    ] as const) {
      const { shop, rep, quote } = await seed("10");
      await applyRepDiscount({ shopId: shop.id, quoteId: quote.id, repId: rep.id, pct: "15" });
      const decided = await decideRepDiscount(DOMAIN, quote.id, decision);
      expect(decided).toMatchObject({ ok: true, pct: expected });
      const q = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
      expect(readAdjustments(q.adjustments).discount?.value ?? null).toBe(expected);
      expect(readAdjustments(q.adjustments).shipping).toEqual({ title: "Freight", price: "40" });
      expect(await decideRepDiscount(DOMAIN, quote.id, "approve")).toEqual({ ok: false, error: "This discount was already decided." });
      await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
    }
  });

  it("refuses another store's quote and an already-sent quote", async () => {
    const { shop, rep, quote } = await seed("0");
    await applyRepDiscount({ shopId: shop.id, quoteId: quote.id, repId: rep.id, pct: "5" });
    expect((await decideRepDiscount("other.myshopify.com", quote.id, "approve")).ok).toBe(false);
    await prisma.quote.update({ where: { id: quote.id }, data: { status: "COUNTERED" } });
    expect(await decideRepDiscount(DOMAIN, quote.id, "approve")).toEqual({ ok: false, error: "This quote was already sent, so its discount can’t change here." });
    expect(await setRepDiscountCap("other.myshopify.com", rep.id, "50")).toBe(false);
  });
});
