import { describe, it, expect } from "vitest";
import {
  navFlags,
  visibleNavParents,
  firstEnabledTabUrl,
  SECTION_GROUPS,
  GROUP_OF_TAB,
  lockedTabs,
  openPages,
  tabPages,
  tabUrl,
  TAB_OF_PAGE,
  type NavFlags,
} from "./nav";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const ALL_ON: NavFlags = {
  quoteRequests: true, quoteForms: true, priceRules: true, offers: true, followups: true,
  analytics: true, reps: true, wholesale: true, priceLists: true, catalogs: true,
  catalogSharing: true, orderRules: true, payments: true, credit: true, tax: true,
  i18n: true, erp: true, accounting: true, agency: true,
};
const ALL_OFF: NavFlags = Object.fromEntries(
  Object.keys(ALL_ON).map((k) => [k, false]),
) as unknown as NavFlags;

describe("navFlags", () => {
  it("hides every flagged feature when nothing is set", () => {
    const f = navFlags({});
    expect(Object.values(f).every((v) => v === false)).toBe(true);
  });

  it("shows a feature only when its exact flag is 'true'", () => {
    expect(navFlags({ MANNON_FF_MAKE_AN_OFFER: "true" }).offers).toBe(true);
    expect(navFlags({ MANNON_FF_MAKE_AN_OFFER: "1" }).offers).toBe(false);
    expect(navFlags({ MANNON_FF_MAKE_AN_OFFER: "false" }).offers).toBe(false);
    expect(navFlags({}).offers).toBe(false);
  });

  it("maps quote-forms and price-rules to the shared capture flag", () => {
    const f = navFlags({ MANNON_FF_QUOTE_CAPTURE: "true" });
    expect(f.quoteForms).toBe(true);
    expect(f.priceRules).toBe(true);
    expect(f.offers).toBe(false);
  });

  it("all flags on → every nav item visible", () => {
    const env: Record<string, string> = {};
    for (const k of [
      "MANNON_FF_QUOTE_WIDGET", "MANNON_FF_QUOTE_CAPTURE", "MANNON_FF_MAKE_AN_OFFER",
      "MANNON_FF_FOLLOWUPS", "MANNON_FF_QUOTE_ANALYTICS", "MANNON_FF_REP_PORTAL",
      "MANNON_FF_WHOLESALE_REG", "MANNON_FF_PRICELISTS", "MANNON_FF_CUSTOM_CATALOGS",
      "MANNON_FF_CATALOG_SHARE", "MANNON_FF_MOQ", "MANNON_FF_FLEX_PAY", "MANNON_FF_CREDIT",
      "MANNON_FF_TAX_VAT", "MANNON_FF_I18N", "MANNON_FF_ERP_SYNC", "MANNON_FF_ACCOUNTING_SYNC",
      "MANNON_FF_WHITE_LABEL",
    ]) env[k] = "true";
    const f = navFlags(env);
    expect(Object.values(f).every((v) => v === true)).toBe(true);
  });
});

describe("merged IA — visibleNavParents (slice 11: seven nav items)", () => {
  it("shows Home + 6 parents in the review's order when every flag is on", () => {
    const labels = visibleNavParents(ALL_ON).map((p) => p.label);
    expect(labels).toEqual(["Quotes", "Buyers", "Pricing & catalog", "Quote forms", "Analytics", "Settings"]);
  });

  it("each parent links to its first switched-on page (never a 404)", () => {
    const byLabel = Object.fromEntries(visibleNavParents(ALL_ON).map((p) => [p.label, p.url]));
    expect(byLabel["Quotes"]).toBe("/app/quotes");
    expect(byLabel["Quote forms"]).toBe("/app/quote-forms");
    expect(byLabel["Pricing & catalog"]).toBe("/app/price-lists");
    expect(byLabel["Buyers"]).toBe("/app/buyers");
    expect(byLabel["Settings"]).toBe("/app/settings");
  });

  it("hides a flag-gated group entirely when all its pages are off", () => {
    const labels = visibleNavParents(ALL_OFF).map((p) => p.label);
    expect(labels).not.toContain("Quote forms");
    expect(labels).not.toContain("Pricing & catalog");
  });

  it("groups pages as the review asked", () => {
    expect(SECTION_GROUPS.quotes.map((t) => t.id)).toEqual(["quotes"]);
    expect(SECTION_GROUPS.buyers.map((t) => t.id)).toEqual(["buyers", "credit"]);
    expect(SECTION_GROUPS.pricing.map((t) => t.label)).toEqual(["Price lists & catalogs", "Storefront rules"]);
    expect(SECTION_GROUPS.forms.map((t) => t.id)).toEqual(["quote-forms"]);
    expect(SECTION_GROUPS.settings.map((t) => t.label)).toEqual([
      "General", "Notifications", "Languages & currencies", "Tax", "Team", "Integrations", "Plan",
    ]);
  });

  it("puts each old page under its new tab", () => {
    expect(TAB_OF_PAGE["requests"]).toBe("quotes");
    expect(TAB_OF_PAGE["offers"]).toBe("quotes");
    expect(TAB_OF_PAGE["followups"]).toBe("quotes");
    expect(TAB_OF_PAGE["catalogs"]).toBe("price-lists");
    expect(TAB_OF_PAGE["catalog-sharing"]).toBe("price-lists");
    expect(TAB_OF_PAGE["order-rules"]).toBe("price-rules");
    expect(TAB_OF_PAGE["reps"]).toBe("team");
    expect(TAB_OF_PAGE["payments"]).toBe("integrations");
    expect(TAB_OF_PAGE["agency"]).toBe("integrations");
    expect(GROUP_OF_TAB["languages"]).toBe("settings");
    expect(GROUP_OF_TAB["plan"]).toBe("settings");
  });

  it("keeps core parents (Quotes/Buyers/Settings) even with all flags off", () => {
    expect(visibleNavParents(ALL_OFF).map((p) => p.label)).toEqual(["Quotes", "Buyers", "Settings"]);
  });

  it("Analytics is standalone — shown only when its flag is on", () => {
    expect(visibleNavParents(ALL_OFF).some((p) => p.label === "Analytics")).toBe(false);
    expect(visibleNavParents({ ...ALL_OFF, analytics: true }).some((p) => p.label === "Analytics")).toBe(true);
  });
});

describe("tabs that hold several pages", () => {
  const rules = SECTION_GROUPS.pricing.find((t) => t.id === "price-rules")!;
  it("lands on the first page the plan opens", () => {
    expect(tabUrl(rules, ALL_ON, "starter")).toBe("/app/price-rules");
    // Price rules need Starter: on Free the tab opens on Order rules.
    expect(tabUrl(rules, ALL_ON, "free")).toBe("/app/order-rules");
    expect(openPages(rules, ALL_ON, "free").map((p) => p.id)).toEqual(["order-rules"]);
  });
  it("falls back to a switched-on locked page, else null", () => {
    expect(tabUrl(rules, { ...ALL_OFF, priceRules: true }, "free")).toBe("/app/price-rules");
    expect(tabUrl(rules, ALL_OFF, "free")).toBeNull();
  });
  it("its own page keeps a short name in the sub-navigation", () => {
    expect(tabPages(SECTION_GROUPS.pricing[0]).map((p) => p.label)).toEqual(["Price lists", "Catalogs", "Catalog sharing"]);
  });
});

describe("firstEnabledTabUrl", () => {
  it("returns the first switched-on page; null when the group is fully off", () => {
    expect(firstEnabledTabUrl("pricing", ALL_ON)).toBe("/app/price-lists");
    expect(firstEnabledTabUrl("pricing", { ...ALL_OFF, catalogs: true })).toBe("/app/catalogs");
    expect(firstEnabledTabUrl("pricing", { ...ALL_OFF, orderRules: true })).toBe("/app/order-rules");
    expect(firstEnabledTabUrl("pricing", ALL_OFF)).toBeNull();
    expect(firstEnabledTabUrl("nope", ALL_ON)).toBeNull();
  });
});

describe("SECTION_GROUPS integrity (tab bar ↔ nav share one source)", () => {
  const pages = Object.values(SECTION_GROUPS).flat().flatMap(tabPages);
  it("no page id twice", () => {
    expect(new Set(pages.map((p) => p.id)).size).toBe(pages.length);
  });

  it("GROUP_OF_TAB resolves every page id back to its group", () => {
    for (const [group, tabs] of Object.entries(SECTION_GROUPS)) {
      for (const p of tabs.flatMap(tabPages)) expect(GROUP_OF_TAB[p.id]).toBe(group);
    }
  });

  it("every page URL has a route, so old and new links land somewhere", () => {
    const routes = new Set(readdirSync(join(__dirname, "../routes")).map((f) => f.replace(/\.tsx?$/, "")));
    for (const p of pages) {
      const path = p.url.split("?")[0].replace(/^\//, "").replace(/\//g, ".");
      expect(routes.has(path) || routes.has(`${path}._index`), `${p.url} has no route`).toBe(true);
    }
  });
});

describe("locked pages (one card instead of upgrade-only tabs)", () => {
  const all = ALL_ON;
  it("lists the features a plan doesn't include, with the plan that does", () => {
    expect(lockedTabs("buyers", all, "free").map((t) => [t.id, t.planName])).toEqual([["credit", "Growth"]]);
    expect(lockedTabs("buyers", all, "growth")).toEqual([]);
    expect(lockedTabs("settings", all, "growth").map((t) => t.id)).toEqual(["reps", "agency"]);
    expect(lockedTabs("settings", all, "scale")).toEqual([]);
    expect(lockedTabs("pricing", all, "free").map((t) => t.id)).toEqual(["catalog-sharing", "price-rules"]);
    expect(lockedTabs("pricing", all, "starter").map((t) => t.id)).toEqual(["catalog-sharing"]);
  });
  it("leaves out features that aren't switched on in this app", () => {
    expect(lockedTabs("settings", { ...all, reps: false }, "free").map((t) => t.id)).toEqual(["agency"]);
  });
  it("every locked page explains itself in one line", () => {
    for (const group of Object.keys(SECTION_GROUPS)) for (const t of lockedTabs(group, all, "free")) expect(t.pitch.length).toBeGreaterThan(10);
  });
});
