import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../db.server";
import {
  checkReadiness,
  loadAnswers,
  onboardingProgress,
  practiceLinesFrom,
  readinessFrom,
  recordPracticeSent,
  saveAnswers,
  startPracticeQuote,
  sweepPractice,
} from "./onboarding.server";
import { listQuotesForShop } from "./quote-inbox.server";
import { sendQuoteForShop } from "./quote-send.server";
import { getDashboardMetrics } from "./dashboard.server";
import type { AdminGraphqlClient } from "./draft-order.server";

const hasDb = Boolean(process.env.DATABASE_URL);
const DOMAIN = "onboarding.myshopify.com";

function fakeAdmin(data: unknown, calls: string[] = []): AdminGraphqlClient {
  return {
    graphql: async (query: string) => {
      calls.push(query);
      return { json: async () => ({ data }) };
    },
  };
}

const PRODUCTS = {
  products: {
    nodes: [
      { title: "Free sample", variants: { nodes: [{ id: "gid://shopify/ProductVariant/0", price: "0.00" }] } },
      { title: "Harbor Blend Espresso, 1 kg", variants: { nodes: [{ id: "gid://shopify/ProductVariant/1", sku: "HB-1", price: "21.50" }] } },
      { title: "Ethiopia Single Origin, 1 kg", variants: { nodes: [{ id: "gid://shopify/ProductVariant/2", price: "26.00" }] } },
      { title: "Third", variants: { nodes: [{ id: "gid://shopify/ProductVariant/3", price: "5.00" }] } },
    ],
  },
};

describe("readinessFrom / practiceLinesFrom (pure)", () => {
  it("needs one company with a location and a contact", () => {
    expect(readinessFrom(undefined)).toEqual({ hasCompany: false, hasLocation: false, hasContact: false });
    expect(readinessFrom({ companies: { nodes: [{ id: "c", locations: { nodes: [] }, contacts: { nodes: [{}] } }] } })).toEqual({ hasCompany: true, hasLocation: false, hasContact: false });
    expect(readinessFrom({ companies: { nodes: [{ id: "c", locations: { nodes: [{}] }, contacts: { nodes: [{}] } }] } })).toEqual({ hasCompany: true, hasLocation: true, hasContact: true });
  });

  it("uses two priced products, skipping free ones, at wholesale quantities", () => {
    expect(practiceLinesFrom(PRODUCTS)).toEqual([
      { variantId: "gid://shopify/ProductVariant/1", sku: "HB-1", title: "Harbor Blend Espresso, 1 kg", quantity: 24, price: "21.50" },
      { variantId: "gid://shopify/ProductVariant/2", sku: null, title: "Ethiopia Single Origin, 1 kg", quantity: 12, price: "26.00" },
    ]);
  });
});

describe.skipIf(!hasDb)("onboarding (DB)", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  const seedShop = () => prisma.shop.create({ data: { shopifyDomain: DOMAIN, name: "Onboarding Supply" } });

  it("stores the latest welcome answers", async () => {
    const shop = await seedShop();
    expect(await loadAnswers(shop.id)).toBeNull();
    await saveAnswers(shop.id, { channel: "email", companies: "no", langs: ["en"], skipped: false });
    await saveAnswers(shop.id, { channel: "phone", companies: "yes", langs: ["en", "ar"], skipped: false });
    expect(await loadAnswers(shop.id)).toEqual({ channel: "phone", companies: "yes", langs: ["en", "ar"], skipped: false });
  });

  it("asks Shopify for readiness until it passes, then remembers", async () => {
    const shop = await seedShop();
    const calls: string[] = [];
    const missing = await checkReadiness(shop.id, fakeAdmin({ companies: { nodes: [] } }, calls));
    expect(missing).toEqual({ hasCompany: false, hasLocation: false, hasContact: false });
    const ready = await checkReadiness(shop.id, fakeAdmin({ companies: { nodes: [{ id: "c", locations: { nodes: [{}] }, contacts: { nodes: [{}] } }] } }, calls));
    expect(ready?.hasContact).toBe(true);
    await checkReadiness(shop.id, fakeAdmin({}, calls));
    expect(calls).toHaveLength(2); // the third call used the recorded pass
  });

  it("creates one practice quote from the store's products, hidden from the Quotes list, and reopens it", async () => {
    const shop = await seedShop();
    const first = await startPracticeQuote(DOMAIN, fakeAdmin(PRODUCTS));
    expect(first.ok).toBe(true);
    const again = await startPracticeQuote(DOMAIN, fakeAdmin(PRODUCTS));
    expect(again).toEqual(first);
    const quote = await prisma.quote.findUniqueOrThrow({ where: { id: first.ok ? first.quoteId : "" }, include: { lines: true, buyer: true, company: true } });
    expect(quote.company.shopifyCompanyId.startsWith("practice:")).toBe(true);
    expect(quote.buyer.email.endsWith("@demo.mannon.invalid")).toBe(true);
    expect(quote.lines.map((l) => [l.title, l.quantity])).toEqual([["Harbor Blend Espresso, 1 kg", 24], ["Ethiopia Single Origin, 1 kg", 12]]);
    expect(await listQuotesForShop(DOMAIN)).toHaveLength(0);
    expect(await prisma.company.count({ where: { shopId: shop.id } })).toBe(1);
  });

  it("explains when the store has no priced product", async () => {
    await seedShop();
    const r = await startPracticeQuote(DOMAIN, fakeAdmin({ products: { nodes: [] } }));
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/active product with a price/) });
  });

  it("sweeps practice data after 24 hours and never touches real companies", async () => {
    const shop = await seedShop();
    const start = new Date("2026-12-01T10:00:00Z");
    await startPracticeQuote(DOMAIN, fakeAdmin(PRODUCTS), start);
    await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/9", name: "Real Co." } });
    expect(await sweepPractice(shop.id, new Date(start.getTime() + 23 * 3600e3))).toBe(0);
    // createdAt is set by the database: age it like the drafts tests do (Prisma, not raw SQL).
    await prisma.company.updateMany({ where: { shopifyCompanyId: { startsWith: "practice:" } }, data: { createdAt: new Date(Date.now() - 25 * 3600e3) } });
    expect(await sweepPractice(shop.id)).toBe(1);
    expect(await prisma.quote.count()).toBe(0);
    expect(await prisma.company.count()).toBe(1);
  });

  it("prices and sends the practice quote without a Shopify company (no buyer-link lookup)", async () => {
    await seedShop();
    const started = await startPracticeQuote(DOMAIN, fakeAdmin(PRODUCTS));
    const quoteId = started.ok ? started.quoteId : "";
    const queries: Array<{ query: string; input?: Record<string, unknown> }> = [];
    const admin: AdminGraphqlClient = {
      graphql: async (query: string, options?: { variables?: Record<string, unknown> }) => {
        queries.push({ query, input: options?.variables?.input as Record<string, unknown> | undefined });
        return {
          json: async () => ({
            data: {
              draftOrderCalculate: {
                calculatedDraftOrder: {
                  subtotalPriceSet: { shopMoney: { amount: "828.00", currencyCode: "USD" } },
                  totalTaxSet: { shopMoney: { amount: "0.00", currencyCode: "USD" } },
                  totalPriceSet: { shopMoney: { amount: "828.00", currencyCode: "USD" } },
                },
                userErrors: [],
              },
            },
          }),
        };
      },
    };
    const sent = await sendQuoteForShop({ shopDomain: DOMAIN, quoteId, admin, currencyCode: "USD", lines: [], adjustments: { discount: null, shipping: null, customItems: [] }, buyerMessage: null });
    expect(sent.ok).toBe(true);
    expect(queries).toHaveLength(1); // only draftOrderCalculate, no customers/company lookup
    expect(queries[0].input && "purchasingEntity" in queries[0].input).toBe(false);
  });

  it("leaves practice quotes out of Home metrics, before and after the sweep", async () => {
    const shop = await seedShop();
    const started = await startPracticeQuote(DOMAIN, fakeAdmin(PRODUCTS));
    expect(started.ok).toBe(true);
    expect((await getDashboardMetrics(shop.id)).quotesSent).toBe(0);
    await prisma.company.updateMany({ where: { shopifyCompanyId: { startsWith: "practice:" } }, data: { createdAt: new Date(Date.now() - 25 * 3600e3) } });
    await sweepPractice(shop.id);
    const after = await getDashboardMetrics(shop.id);
    expect([after.quotesSent, after.hasActivity]).toEqual([0, false]);
  });

  it("separates practice sends from real quotes", async () => {
    const shop = await seedShop();
    expect(await onboardingProgress(shop.id)).toEqual({ practiceSent: false, realQuoteSent: false });
    await prisma.event.create({ data: { shopId: shop.id, type: "QUOTE_COUNTERED", entityType: "Quote", entityId: "p1" } });
    await recordPracticeSent(shop.id, "p1");
    expect(await onboardingProgress(shop.id)).toEqual({ practiceSent: true, realQuoteSent: false });
    await prisma.event.create({ data: { shopId: shop.id, type: "QUOTE_COUNTERED", entityType: "Quote", entityId: "q1" } });
    expect(await onboardingProgress(shop.id)).toEqual({ practiceSent: true, realQuoteSent: true });
  });

  it("counts the practice step as done for a store that already sends real quotes", async () => {
    const shop = await seedShop();
    await prisma.event.create({ data: { shopId: shop.id, type: "QUOTE_COUNTERED", entityType: "Quote", entityId: "q1" } });
    expect(await onboardingProgress(shop.id)).toEqual({ practiceSent: true, realQuoteSent: true });
  });
});
