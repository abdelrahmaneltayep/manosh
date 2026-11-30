import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../db.server";
import { setupAssistantFeature } from "./prompts/setup-assistant";
import { applySetupChange, proposeSetupChange, undoSetupChange } from "./setup-assistant.server";
import type { ClaudeInvoke } from "./claude.server";

const hasDb = Boolean(process.env.DATABASE_URL);
const DOMAIN = "setup.myshopify.com";
const fake = (output: Record<string, unknown>): ClaudeInvoke => async () => ({ output, tokensIn: 10, tokensOut: 5 });
const admin = (nodes: Array<{ id: string; title: string }>) => ({
  graphql: async (_q: string, o?: { variables?: Record<string, unknown> }) => ({
    json: async () => ({ data: { collections: { nodes }, products: { nodes } }, query: o?.variables?.q }),
  }),
});

describe("setup assistant prompt", () => {
  it("sends the current setup and the request, and limits Claude to settings", () => {
    const user = setupAssistantFeature.buildUser({ request: "hide prices", current: "Plan: GROWTH" });
    expect(user).toContain("Plan: GROWTH");
    expect(user).toContain("Merchant's request: hide prices");
    expect(setupAssistantFeature.system).toMatch(/Never approve quotes, send messages to buyers, change prices on a quote, or touch billing/);
  });
});

describe.skipIf(!hasDb)("setup assistant", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });
  const seed = (plan: "GROWTH" | "STARTER" | "FREE" = "GROWTH") => prisma.shop.create({ data: { shopifyDomain: DOMAIN, plan, quoteExpiryDays: 14 } });

  it("proposes a collection rule matched to the live collection, saves nothing, then applies and undoes it", async () => {
    await seed();
    const res = await proposeSetupChange({
      shopDomain: DOMAIN,
      admin: admin([{ id: "gid://shopify/Collection/5", title: "Wholesale" }]),
      request: "hide prices for guests on the wholesale collection",
      invoke: fake({ action: "price_rule", summary: "Hide prices on Wholesale.", audience: "collection", target: "wholesale", hide_price: true }),
    });
    if (!res.ok) throw new Error(res.error);
    expect(res.proposal).toMatchObject({ kind: "price_rule", scope: "COLLECTION", targetId: "gid://shopify/Collection/5", targetTitle: "Wholesale" });
    expect(res.blocked).toBeNull();
    expect(await prisma.priceVisibilityRule.count()).toBe(0); // proposing saves nothing
    expect(await prisma.aiEvent.count({ where: { feature: "setup_assistant" } })).toBe(1);

    const applied = await applySetupChange(DOMAIN, res.proposal);
    if (!applied.ok) throw new Error(applied.error);
    expect(await prisma.priceVisibilityRule.findFirst()).toMatchObject({ scope: "COLLECTION", scopeRef: "gid://shopify/Collection/5", hidePrice: true, hideAtc: false });
    await undoSetupChange(DOMAIN, applied.undo);
    expect(await prisma.priceVisibilityRule.count()).toBe(0);
  });

  it("asks which one when several match, and says so when nothing does", async () => {
    await seed();
    const two = await proposeSetupChange({
      shopDomain: DOMAIN,
      admin: admin([{ id: "gid://shopify/Product/1", title: "Mug Large" }, { id: "gid://shopify/Product/2", title: "Mug Small" }]),
      request: "hide add to cart on the mug",
      invoke: fake({ action: "price_rule", summary: "x", audience: "product", target: "mug", hide_add_to_cart: true }),
    });
    expect(two).toMatchObject({ ok: true, proposal: { kind: "ask", summary: "Which product did you mean: “Mug Large”, “Mug Small”?" } });
    const none = await proposeSetupChange({
      shopDomain: DOMAIN,
      admin: admin([]),
      request: "hide prices on the teapot",
      invoke: fake({ action: "price_rule", summary: "x", audience: "product", target: "teapot", hide_price: true }),
    });
    expect(none).toMatchObject({ ok: true, proposal: { kind: "unsupported" } });
  });

  it("isn't offered below Growth, where Claude isn't on the plan", async () => {
    await seed("STARTER");
    const res = await proposeSetupChange({
      shopDomain: DOMAIN,
      admin: admin([]),
      request: "hide prices for customers tagged vip",
      invoke: fake({ action: "price_rule", summary: "x", audience: "customer_tag", target: "vip", hide_price: true }),
    });
    expect(res).toMatchObject({ ok: false, upgrade: true });
    expect(await prisma.aiEvent.count()).toBe(0); // Claude was never called
  });

  it("changes quote expiry through the settings code, with undo", async () => {
    await seed();
    const res = await proposeSetupChange({ shopDomain: DOMAIN, admin: admin([]), request: "30 day quotes", invoke: fake({ action: "quote_expiry", summary: "30 days", days: 30 }) });
    if (!res.ok) throw new Error(res.error);
    const applied = await applySetupChange(DOMAIN, res.proposal);
    if (!applied.ok) throw new Error(applied.error);
    expect((await prisma.shop.findFirstOrThrow()).quoteExpiryDays).toBe(30);
    expect(await undoSetupChange(DOMAIN, applied.undo)).toEqual({ ok: true, message: "Undone: new quotes stay open for 14 days again." });
    expect((await prisma.shop.findFirstOrThrow()).quoteExpiryDays).toBe(14);
  });

  it("turns the quote button on and back off", async () => {
    await seed();
    await prisma.shop.update({ where: { shopifyDomain: DOMAIN }, data: { quoteWidgetEnabled: false } });
    const applied = await applySetupChange(DOMAIN, { kind: "quote_button", summary: "", enabled: true, label: "Get wholesale pricing" });
    if (!applied.ok) throw new Error(applied.error);
    expect(await prisma.shop.findFirstOrThrow()).toMatchObject({ quoteWidgetEnabled: true, quoteWidgetLabel: "Get wholesale pricing" });
    await undoSetupChange(DOMAIN, applied.undo);
    expect(await prisma.shop.findFirstOrThrow()).toMatchObject({ quoteWidgetEnabled: false, quoteWidgetLabel: null });
  });

  it("stops at the monthly limit, and on a plan without Claude", async () => {
    const shop = await seed();
    await prisma.aiEvent.createMany({ data: Array.from({ length: 30 }, () => ({ shopId: shop.id, feature: "setup_assistant" })) });
    const res = await proposeSetupChange({ shopDomain: DOMAIN, admin: admin([]), request: "x", invoke: fake({ action: "ask", summary: "?" }), now: new Date("2026-11-30T12:00:00Z") });
    expect(res).toEqual({ ok: false, error: "You’ve used this month’s 30 setup requests. It resets on December 1. Every setting is still on its own screen." });
    await prisma.shop.update({ where: { id: shop.id }, data: { plan: "FREE" } });
    expect(await proposeSetupChange({ shopDomain: DOMAIN, admin: admin([]), request: "x", invoke: fake({ action: "ask", summary: "?" }) })).toMatchObject({ ok: false, upgrade: true });
  });
});
