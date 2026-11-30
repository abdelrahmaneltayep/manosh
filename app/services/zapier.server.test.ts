import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import prisma from "../db.server";
import { ZAPIER_ENABLED, apiKeyFrom, triggerByKey } from "../lib/zapier";
import { authenticateApiKey, createApiKey, listApiKeys, revokeApiKey, triggerFeed } from "./zapier.server";
import { appendEvent } from "./events.server";

const hasDb = Boolean(process.env.DATABASE_URL);
const DOMAIN = "zap.myshopify.com";

describe("reading the key from a request", () => {
  it("takes X-Api-Key or a Bearer token", () => {
    expect(apiKeyFrom(new Headers({ "x-api-key": " mnn_abc " }))).toBe("mnn_abc");
    expect(apiKeyFrom(new Headers({ authorization: "Bearer mnn_xyz" }))).toBe("mnn_xyz");
    expect(apiKeyFrom(new Headers({ authorization: "Basic abc" }))).toBeNull();
    expect(apiKeyFrom(new Headers())).toBeNull();
  });
  it("is off unless MANNON_FF_ZAPIER=true", () => {
    expect(ZAPIER_ENABLED({})).toBe(false);
    expect(ZAPIER_ENABLED({ MANNON_FF_ZAPIER: "1" })).toBe(false);
    expect(ZAPIER_ENABLED({ MANNON_FF_ZAPIER: "true" })).toBe(true);
  });
  it("knows its three triggers", () => {
    expect(triggerByKey("new_quote")?.eventTypes).toEqual(["QUOTE_SUBMITTED"]);
    expect(triggerByKey("nope")).toBeNull();
  });
});

describe.skipIf(!hasDb)("Zapier keys and trigger feeds", () => {
  beforeEach(async () => {
    vi.stubEnv("SHOPIFY_API_KEY", "app-key-1");
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  });

  async function seed(plan: "SCALE" | "GROWTH" = "SCALE") {
    const shop = await prisma.shop.create({ data: { shopifyDomain: DOMAIN, name: "Zap Supply", plan } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/5", name: "Zap Co." } });
    const buyer = await prisma.buyer.create({ data: { companyId: company.id, email: "kim@zap.example", name: "Kim", status: "ACTIVE" } });
    return { shop, company, buyer };
  }

  it("stores only a hash, shows the key once, and lists keys without it", async () => {
    await seed();
    const made = await createApiKey(DOMAIN, "My Zap");
    if (!made.ok) throw new Error(made.error);
    expect(made.key).toMatch(/^mnn_[A-Za-z0-9_-]{32}$/);
    const row = await prisma.apiKey.findFirstOrThrow();
    expect(row.keyHash).not.toContain(made.key);
    expect(JSON.stringify(row)).not.toContain(made.key);
    expect(row.prefix).toBe(made.key.slice(0, 8));
    expect(await listApiKeys(DOMAIN)).toEqual([expect.objectContaining({ name: "My Zap", prefix: made.key.slice(0, 8), lastUsedAt: null })]);
  });

  it("accepts a live key, refuses unknown, revoked and below-plan keys", async () => {
    const { shop } = await seed();
    const made = await createApiKey(DOMAIN);
    if (!made.ok) throw new Error(made.error);
    expect(await authenticateApiKey(made.key)).toMatchObject({ ok: true, shop: { id: shop.id, shopifyDomain: DOMAIN } });
    expect((await prisma.apiKey.findFirstOrThrow()).lastUsedAt).not.toBeNull();
    expect(await authenticateApiKey("mnn_wrong")).toMatchObject({ ok: false, status: 401 });
    expect(await authenticateApiKey(null)).toMatchObject({ ok: false, status: 401 });

    await prisma.shop.update({ where: { id: shop.id }, data: { plan: "GROWTH" } });
    expect(await authenticateApiKey(made.key)).toMatchObject({ ok: false, status: 403, error: "Zapier needs the Scale plan." });
    await prisma.shop.update({ where: { id: shop.id }, data: { plan: "SCALE" } });

    expect(await revokeApiKey("other.myshopify.com", (await listApiKeys(DOMAIN))[0].id)).toBe(false);
    expect(await revokeApiKey(DOMAIN, (await listApiKeys(DOMAIN))[0].id)).toBe(true);
    expect(await authenticateApiKey(made.key)).toMatchObject({ ok: false, status: 401 });
    expect(await listApiKeys(DOMAIN)).toEqual([]);
  });

  it("won't make keys below Scale or past the limit", async () => {
    await seed("GROWTH");
    expect(await createApiKey(DOMAIN)).toEqual({ ok: false, error: "Zapier needs the Scale plan." });
    await prisma.shop.update({ where: { shopifyDomain: DOMAIN }, data: { plan: "SCALE" } });
    for (let i = 0; i < 5; i++) expect((await createApiKey(DOMAIN)).ok).toBe(true);
    expect((await createApiKey(DOMAIN)).ok).toBe(false);
  });

  it("feeds each trigger newest first with Shopify's totals, never another store's or demo quotes", async () => {
    const { shop, company, buyer } = await seed();
    const expiresAt = new Date(Date.now() + 7 * 86_400_000);
    const priced = await prisma.quote.create({
      data: { companyId: company.id, buyerId: buyer.id, expiresAt, status: "COUNTERED", poReference: "PO-9", totalsSnapshot: { subtotal: "90.00", totalTax: "10.00", total: "100.00", currencyCode: "CAD" } },
    });
    const fresh = await prisma.quote.create({ data: { companyId: company.id, buyerId: buyer.id, expiresAt } });
    const demoBuyer = await prisma.buyer.create({ data: { companyId: company.id, email: "buyer@demo.mannon.invalid", status: "ACTIVE" } });
    const demo = await prisma.quote.create({ data: { companyId: company.id, buyerId: demoBuyer.id, expiresAt } });
    for (const q of [priced, fresh, demo]) await appendEvent({ shopId: shop.id, type: "QUOTE_SUBMITTED", entityType: "Quote", entityId: q.id });
    await appendEvent({ shopId: shop.id, type: "QUOTE_COUNTERED", entityType: "Quote", entityId: priced.id });
    // Another store's event pointing at this quote id is ignored.
    const other = await prisma.shop.create({ data: { shopifyDomain: "other.myshopify.com", plan: "SCALE" } });
    await appendEvent({ shopId: other.id, type: "QUOTE_SUBMITTED", entityType: "Quote", entityId: fresh.id });

    const newQuotes = await triggerFeed(shop, triggerByKey("new_quote")!);
    expect(newQuotes.map((i) => i.quote_id)).toEqual([fresh.id, priced.id]);
    expect(new Set(newQuotes.map((i) => i.id)).size).toBe(2);
    expect(await triggerFeed(other, triggerByKey("new_quote")!)).toEqual([]);

    const sent = await triggerFeed(shop, triggerByKey("quote_sent")!);
    expect(sent).toEqual([
      expect.objectContaining({
        quote_id: priced.id,
        status: "COUNTERED",
        company_name: "Zap Co.",
        buyer_email: "kim@zap.example",
        po_reference: "PO-9",
        total: "100.00",
        currency: "CAD",
        admin_url: `https://${DOMAIN}/admin/apps/app-key-1/app/quotes/${priced.id}`,
      }),
    ]);
    expect(await triggerFeed(shop, triggerByKey("quote_ordered")!)).toEqual([]);
  });
});
