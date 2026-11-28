import { describe, it, expect } from "vitest";
import {
  ruleMatches,
  orderRules,
  pickPriceRule,
  evaluateVisibility,
  priceRuleScopeAllowed,
  SHOW_ALL,
  type PriceRuleLite,
  type StorefrontContext,
} from "./price-visibility";

const rule = (over: Partial<PriceRuleLite> = {}): PriceRuleLite => ({
  id: "r1",
  scope: "ALL",
  scopeRef: null,
  hidePrice: true,
  hideAtc: false,
  ctaLabel: "Request a Quote",
  active: true,
  priority: 0,
  ...over,
});

const ctx = (over: Partial<StorefrontContext> = {}): StorefrontContext => ({ loggedIn: true, ...over });

describe("ruleMatches by scope", () => {
  it("ALL always; LOGGED_OUT only for anonymous", () => {
    expect(ruleMatches(rule({ scope: "ALL" }), ctx())).toBe(true);
    expect(ruleMatches(rule({ scope: "LOGGED_OUT" }), ctx({ loggedIn: false }))).toBe(true);
    expect(ruleMatches(rule({ scope: "LOGGED_OUT" }), ctx({ loggedIn: true }))).toBe(false);
  });
  it("CUSTOMER_TAG is case-insensitive; PRODUCT + COLLECTION match their ref", () => {
    expect(ruleMatches(rule({ scope: "CUSTOMER_TAG", scopeRef: "VIP" }), ctx({ customerTags: ["vip"] }))).toBe(true);
    expect(ruleMatches(rule({ scope: "CUSTOMER_TAG", scopeRef: "VIP" }), ctx({ customerTags: ["retail"] }))).toBe(false);
    expect(ruleMatches(rule({ scope: "PRODUCT", scopeRef: "gid://p/1" }), ctx({ productId: "gid://p/1" }))).toBe(true);
    expect(ruleMatches(rule({ scope: "COLLECTION", scopeRef: "gid://c/9" }), ctx({ collectionIds: ["gid://c/9"] }))).toBe(true);
  });
  it("ignores inactive rules", () => {
    expect(ruleMatches(rule({ active: false }), ctx())).toBe(false);
  });
});

describe("pickPriceRule priority + specificity", () => {
  it("higher priority wins; ties break by specificity (PRODUCT > ALL)", () => {
    const all = rule({ id: "all", scope: "ALL", priority: 0 });
    const prod = rule({ id: "prod", scope: "PRODUCT", scopeRef: "gid://p/1", priority: 0 });
    expect(pickPriceRule([all, prod], ctx({ productId: "gid://p/1" }))?.id).toBe("prod");
    const hi = rule({ id: "hi", scope: "ALL", priority: 9 });
    expect(pickPriceRule([hi, prod], ctx({ productId: "gid://p/1" }))?.id).toBe("hi");
    expect(pickPriceRule([], ctx())).toBeNull();
  });
});

describe("evaluateVisibility — THE INVARIANT: no price in the decision", () => {
  it("returns SHOW_ALL when nothing matches", () => {
    expect(evaluateVisibility([], ctx())).toEqual(SHOW_ALL);
  });
  it("returns only hide flags + CTA label — never a price key", () => {
    const d = evaluateVisibility([rule({ scope: "LOGGED_OUT", hidePrice: true, hideAtc: true, ctaLabel: "Get a quote" })], ctx({ loggedIn: false }));
    expect(d).toEqual({ hidePrice: true, hideAtc: true, ctaLabel: "Get a quote" });
    const keys = Object.keys(d);
    expect(keys.sort()).toEqual(["ctaLabel", "hideAtc", "hidePrice"]);
    // No bare price/amount key may ever appear on a decision (hidePrice is a flag).
    expect(keys).not.toContain("price");
    expect(keys).not.toContain("amount");
  });
  it("a rule that hides nothing collapses to SHOW_ALL", () => {
    expect(evaluateVisibility([rule({ hidePrice: false, hideAtc: false })], ctx())).toEqual(SHOW_ALL);
  });
});

describe("priceRuleScopeAllowed gate (v3 ladder)", () => {
  it("Scale and Growth get every scope", () => {
    for (const plan of ["SCALE", "GROWTH", "Growth"]) {
      expect(priceRuleScopeAllowed(plan, "LOGGED_OUT")).toBe(true);
      expect(priceRuleScopeAllowed(plan, "CUSTOMER_TAG")).toBe(true);
      expect(priceRuleScopeAllowed(plan, "COLLECTION")).toBe(true);
    }
  });
  it("no plan selected (TRIAL), Free and cancelled get no rules", () => {
    expect(priceRuleScopeAllowed("TRIAL", "LOGGED_OUT")).toBe(false);
    expect(priceRuleScopeAllowed("TRIAL", "PRODUCT")).toBe(false);
    expect(priceRuleScopeAllowed("FREE", "ALL")).toBe(false);
    expect(priceRuleScopeAllowed("CANCELLED", "LOGGED_OUT")).toBe(false);
  });
  it("a grandfathered legacy Starter shop maps up to Growth", () => {
    expect(priceRuleScopeAllowed("STARTER", "PRODUCT", true)).toBe(true);
  });
});

describe("priceRuleScopeAllowed gate (2-tier)", () => {
  it("broad scopes are Starter; targeted scopes are Growth", () => {
    expect(priceRuleScopeAllowed("STARTER", "ALL")).toBe(true);
    expect(priceRuleScopeAllowed("STARTER", "LOGGED_OUT")).toBe(true);
    expect(priceRuleScopeAllowed("STARTER", "CUSTOMER_TAG")).toBe(false);
    expect(priceRuleScopeAllowed("STARTER", "PRODUCT")).toBe(false);
    expect(priceRuleScopeAllowed("GROWTH", "COLLECTION")).toBe(true);
    expect(priceRuleScopeAllowed(null, "ALL")).toBe(false); // unpaid
  });
});

describe("one order for the storefront and the admin list (Phase 4)", () => {
  const r = (id: string, scope: PriceRuleLite["scope"], priority: number, scopeRef: string | null = null): PriceRuleLite => ({
    id, scope, scopeRef, priority, hidePrice: true, hideAtc: false, ctaLabel: id, active: true,
  });
  const rules = [r("a", "ALL", 0), r("b", "LOGGED_OUT", 0), r("c", "PRODUCT", 0, "gid://shopify/Product/1"), r("d", "ALL", 5), r("e", "CUSTOMER_TAG", 0, "vip")];

  it("lists rules by priority, then the more specific audience", () => {
    expect(orderRules(rules).map((x) => x.id)).toEqual(["d", "c", "e", "b", "a"]);
  });

  it("the rule the storefront picks is always the first matching one in the list", () => {
    const contexts = [
      { loggedIn: false },
      { loggedIn: true, customerTags: ["VIP"] },
      { loggedIn: false, productId: "gid://shopify/Product/1" },
      { loggedIn: true },
    ];
    for (const ctx of contexts) {
      const firstInList = orderRules(rules).find((x) => ruleMatches(x, ctx));
      expect(pickPriceRule(rules, ctx)?.id).toBe(firstInList?.id);
    }
  });
});
