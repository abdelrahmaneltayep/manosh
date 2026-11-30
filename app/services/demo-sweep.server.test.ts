import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import prisma from "../db.server";
import { sweepDemoStorefront } from "./demo.server";

const hasDb = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;

describe.skipIf(!hasDb)("demo store sweep (listing demo, 7.3)", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function seedShop(domain: string) {
    const shop = await prisma.shop.create({ data: { shopifyDomain: domain } });
    const old = new Date(Date.now() - 8 * DAY);
    const mk = (createdAt: Date) =>
      prisma.quoteRequest.create({ data: { shopId: shop.id, email: "visitor@example.com", lines: [], createdAt } });
    await mk(old);
    await mk(new Date());
    await prisma.offer.create({ data: { shopId: shop.id, buyerEmail: "visitor@example.com", lineItems: [], listPriceTotal: "12", offeredTotal: "10", createdAt: old } });
    return shop;
  }

  it("clears week-old requests and offers on the demo store only", async () => {
    vi.stubEnv("MANNON_DEMO_SHOP", "demo.myshopify.com");
    const demo = await seedShop("demo.myshopify.com");
    const real = await seedShop("real.myshopify.com");
    expect(await sweepDemoStorefront()).toEqual({ requests: 1, offers: 1 });
    expect(await prisma.quoteRequest.count({ where: { shopId: demo.id } })).toBe(1);
    expect(await prisma.quoteRequest.count({ where: { shopId: real.id } })).toBe(2);
    expect(await prisma.offer.count({ where: { shopId: real.id } })).toBe(1);
  });

  it("does nothing without a demo store", async () => {
    vi.stubEnv("MANNON_DEMO_SHOP", "");
    await seedShop("real.myshopify.com");
    expect(await sweepDemoStorefront()).toEqual({ requests: 0, offers: 0 });
    expect(await prisma.quoteRequest.count()).toBe(2);
  });
});
