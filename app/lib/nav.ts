import { featureAvailable, minimumPlanName, type PlanFeature } from "./plan-features";
import type { PlanHandle } from "./billing-v3";
// Which admin nav links to show. Every feature route below `throw`s a 404 (or
// renders a disabled state) when its flag is off; linking to a disabled one from
// the NavMenu makes the embedded app show "Something went wrong" on tab click
// (App Store review 2.1.1 — 404s are not acceptable). So the nav is rendered
// from the set of ENABLED features: a disabled feature is simply not linked.
//
// Core routes (Home, Quotes, Buyers, Settings) have no flag and never 404, so
// they're always in the nav and aren't listed here.

export interface NavFlags {
  quoteRequests: boolean;
  quoteForms: boolean;
  priceRules: boolean;
  offers: boolean;
  followups: boolean;
  analytics: boolean;
  reps: boolean;
  wholesale: boolean;
  priceLists: boolean;
  catalogs: boolean;
  catalogSharing: boolean;
  orderRules: boolean;
  payments: boolean;
  credit: boolean;
  tax: boolean;
  i18n: boolean;
  erp: boolean;
  accounting: boolean;
  agency: boolean;
}

/** Resolve nav visibility from the feature-flag env. Pure + unit-tested. Each key
 *  maps to the exact flag the matching route checks, so the nav can never link to
 *  a route that would 404. */
export function navFlags(env: Record<string, string | undefined>): NavFlags {
  const on = (k: string) => env[k] === "true";
  return {
    quoteRequests: on("MANNON_FF_QUOTE_WIDGET"),
    quoteForms: on("MANNON_FF_QUOTE_CAPTURE"),
    priceRules: on("MANNON_FF_QUOTE_CAPTURE"),
    offers: on("MANNON_FF_MAKE_AN_OFFER"),
    followups: on("MANNON_FF_FOLLOWUPS"),
    analytics: on("MANNON_FF_QUOTE_ANALYTICS"),
    reps: on("MANNON_FF_REP_PORTAL"),
    wholesale: on("MANNON_FF_WHOLESALE_REG"),
    priceLists: on("MANNON_FF_PRICELISTS"),
    catalogs: on("MANNON_FF_CUSTOM_CATALOGS"),
    catalogSharing: on("MANNON_FF_CATALOG_SHARE"),
    orderRules: on("MANNON_FF_MOQ"),
    payments: on("MANNON_FF_FLEX_PAY"),
    credit: on("MANNON_FF_CREDIT"),
    tax: on("MANNON_FF_TAX_VAT"),
    i18n: on("MANNON_FF_I18N"),
    erp: on("MANNON_FF_ERP_SYNC"),
    accounting: on("MANNON_FF_ACCOUNTING_SYNC"),
    agency: on("MANNON_FF_WHITE_LABEL"),
  };
}

// --- merged information architecture (NAV-MIGRATION.md) -----------------------
// The 22 old pages fold into 7 nav parents; each old page becomes a tab. This
// data is the single source of truth for BOTH the in-page tab bar (SectionTabs)
// and the left-nav (visibleNavParents), so they can never drift apart.

export interface SectionTab {
  /** Stable id; matches the page's `<SectionTabs active="…" />`. */
  id: string;
  label: string;
  url: string;
  /** Feature-flag gate; omit for always-on core tabs (Quotes, Buyers, General). */
  flag?: keyof NavFlags;
  /** The plan feature the page needs (lib/plan-features.ts). Below it, the tab
   *  leaves the tab bar and the section's locked-feature card lists it instead. */
  feature?: PlanFeature;
  /** One line on what it does, for the locked-feature card. */
  pitch?: string;
}

/** Tabs per parent group, in display order. First entry = the group's default. */
export const SECTION_GROUPS: Record<string, SectionTab[]> = {
  // Jobs-to-be-done order (docs/ux-audit.md): every group opens on the inbox or
  // list the merchant works in most, setup-only tabs come last.
  // Quotes — "answer buyers who want a price": every negotiation inbox lives here.
  quotes: [
    { id: "quotes", label: "Quotes", url: "/app/quotes" },
    { id: "requests", label: "Requests", url: "/app/quote-requests", flag: "quoteRequests" },
    { id: "offers", label: "Offers", url: "/app/quotes?view=offers", flag: "offers", feature: "makeAnOffer", pitch: "Let buyers name their price, answered by your margin rules." },
    { id: "followups", label: "Follow-ups", url: "/app/quotes?view=waiting", flag: "followups" },
  ],
  // Quote forms — "capture demand on my storefront".
  forms: [
    { id: "quote-forms", label: "Quote forms", url: "/app/quote-forms", flag: "quoteForms" },
    { id: "languages", label: "Languages", url: "/app/i18n", flag: "i18n" },
  ],
  // Pricing & catalog — "decide who sees which products at which price".
  pricing: [
    { id: "price-lists", label: "Price lists", url: "/app/price-lists", flag: "priceLists" },
    { id: "catalogs", label: "Catalogs", url: "/app/catalogs", flag: "catalogs" },
    { id: "catalog-sharing", label: "Catalog sharing", url: "/app/catalog-sharing", flag: "catalogSharing", feature: "catalogSharing", pitch: "A public catalog page new buyers can browse and ask to join." },
    { id: "price-rules", label: "Price rules", url: "/app/price-rules", flag: "priceRules", feature: "priceRules", pitch: "Hide prices or Add to cart from the visitors you choose." },
    { id: "order-rules", label: "Order rules", url: "/app/order-rules", flag: "orderRules" },
  ],
  // Buyers — "onboard and look after B2B accounts" (applications → accounts → reps → credit).
  buyers: [
    { id: "buyers", label: "Buyers", url: "/app/buyers" },
    { id: "reps", label: "Reps", url: "/app/reps", flag: "reps", feature: "salesReps", pitch: "Give sales reps a login for the accounts they look after." },
    { id: "credit", label: "Credit", url: "/app/credit", flag: "credit", feature: "netTerms", pitch: "Net terms, credit limits and invoices with due dates." },
  ],
  // Settings — "set it up once".
  settings: [
    { id: "general", label: "General", url: "/app/settings" },
    { id: "notifications", label: "Notifications", url: "/app/notifications" },
    { id: "payments", label: "Payments", url: "/app/payments", flag: "payments" },
    { id: "tax", label: "Tax & VAT", url: "/app/tax", flag: "tax" },
    // Email, Claude, accounting and ERP on one page, each with its plan (Phase 4).
    { id: "integrations", label: "Integrations", url: "/app/integrations" },
    { id: "agency", label: "Agency", url: "/app/agency", flag: "agency", feature: "agency", pitch: "Manage several stores under one white-labelled portal." },
  ],
};

/** Which group a tab id belongs to. */
export interface LockedTab {
  id: string;
  label: string;
  url: string;
  pitch: string;
  /** The plan that includes it, e.g. "Growth". */
  planName: string;
}

/** Tabs in a group whose feature is on in this app but not in the store's plan. Pure. */
export function lockedTabs(group: string, flags: NavFlags | undefined, plan: PlanHandle): LockedTab[] {
  return (SECTION_GROUPS[group] ?? [])
    .filter((t) => t.feature && (!t.flag || flags?.[t.flag]) && !featureAvailable(t.feature, plan))
    .map((t) => ({ id: t.id, label: t.label, url: t.url, pitch: t.pitch ?? "", planName: minimumPlanName(t.feature!) }));
}

export const GROUP_OF_TAB: Record<string, string> = Object.fromEntries(
  Object.entries(SECTION_GROUPS).flatMap(([group, tabs]) => tabs.map((t) => [t.id, group])),
);

interface NavParentDef {
  label: string;
  /** A tabbed group (from SECTION_GROUPS) … */
  group?: string;
  /** … or a standalone page (with its own flag + url). */
  url?: string;
  flag?: keyof NavFlags;
}

/** The 7 top-level nav parents, in order. Home (rel="home") is added separately
 *  in the NavMenu — App Bridge requires it and it isn't one of the seven. */
const NAV_PARENTS: NavParentDef[] = [
  { label: "Quotes", group: "quotes" },
  { label: "Quote forms", group: "forms" },
  { label: "Pricing & catalog", group: "pricing" },
  { label: "Buyers", group: "buyers" },
  { label: "Analytics", url: "/app/analytics", flag: "analytics" },
  { label: "Settings", group: "settings" },
  { label: "Pricing plans", url: "/app/plans" },
];

/** The first enabled tab URL in a group (for parent-alias redirects like
 *  /app/pricing → the first visible pricing tab). null when the group is empty or
 *  entirely flag-disabled. */
export function firstEnabledTabUrl(group: string, flags: NavFlags): string | null {
  const tabs = SECTION_GROUPS[group];
  if (!tabs) return null;
  const enabled = tabs.filter((t) => !t.flag || flags[t.flag]);
  return enabled[0]?.url ?? null;
}

/** The nav links to render, resolved against the feature flags. A tabbed parent
 *  shows when ≥1 of its tabs is enabled and links to its first enabled tab (so
 *  the nav never points at a 404). A standalone parent shows when its flag is on
 *  (or always, if it has none). */
export function visibleNavParents(flags: NavFlags): { label: string; url: string }[] {
  const out: { label: string; url: string }[] = [];
  for (const p of NAV_PARENTS) {
    if (p.group) {
      const enabled = SECTION_GROUPS[p.group].filter((t) => !t.flag || flags[t.flag]);
      if (enabled.length > 0) out.push({ label: p.label, url: enabled[0].url });
    } else if (p.flag) {
      if (flags[p.flag]) out.push({ label: p.label, url: p.url! });
    } else {
      out.push({ label: p.label, url: p.url! });
    }
  }
  return out;
}
