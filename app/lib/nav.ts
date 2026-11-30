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

// --- merged information architecture (NAV-MIGRATION.md, slice 11) ------------
// Seven nav items: Home · Quotes · Buyers · Pricing & catalog · Quote forms ·
// Analytics · Settings. Inside a parent, each tab may hold several pages
// (`pages`): they keep their own URLs, open with their tab selected, and, where
// `subnav` is set, switch between each other under the tab bar. This data is the
// single source of truth for the tab bar (SectionTabs), the locked-feature card
// (LockedFeatures) and the left nav (visibleNavParents).

export interface SectionPage {
  /** Stable id; matches the page's `<SectionTabs active="…" />`. */
  id: string;
  label: string;
  url: string;
  /** Feature-flag gate; omit for always-on core pages. */
  flag?: keyof NavFlags;
  /** The plan feature the page needs (lib/plan-features.ts). Below it, the page
   *  leaves the tab bar and the section's locked-feature card lists it instead. */
  feature?: PlanFeature;
  /** One line on what it does, for the locked-feature card. */
  pitch?: string;
}

export interface SectionTab extends SectionPage {
  /** The tab's own page's name in the sub-navigation (defaults to `label`). */
  pageLabel?: string;
  /** Other pages that open under this tab. */
  pages?: SectionPage[];
  /** Show a switch between this tab's pages under the tab bar. */
  subnav?: boolean;
}

/** Tabs per parent group, in display order. First entry = the group's default. */
export const SECTION_GROUPS: Record<string, SectionTab[]> = {
  // Quotes: one table with views (New, Offers, Waiting on buyer …), so no tab
  // bar. Requests that couldn't become quotes, offers and follow-ups open here.
  quotes: [
    {
      id: "quotes",
      label: "Quotes",
      url: "/app/quotes",
      pages: [
        { id: "requests", label: "Requests", url: "/app/quote-requests", flag: "quoteRequests" },
        { id: "offers", label: "Offers", url: "/app/quotes?view=offers", flag: "offers", feature: "makeAnOffer", pitch: "Let buyers name their price, answered by your margin rules." },
        { id: "followups", label: "Follow-ups", url: "/app/quotes?view=waiting", flag: "followups" },
      ],
    },
  ],
  // Buyers: accounts (with the Pending view for applications) and their credit.
  buyers: [
    { id: "buyers", label: "Buyers", url: "/app/buyers" },
    { id: "credit", label: "Credit", url: "/app/credit", flag: "credit", feature: "netTerms", pitch: "Net terms, credit limits and invoices with due dates." },
  ],
  // Pricing & catalog: who sees which products at which price, and what the
  // storefront lets logged-out visitors do.
  pricing: [
    {
      id: "price-lists",
      label: "Price lists & catalogs",
      pageLabel: "Price lists",
      url: "/app/price-lists",
      flag: "priceLists",
      subnav: true,
      pages: [
        { id: "catalogs", label: "Catalogs", url: "/app/catalogs", flag: "catalogs" },
        { id: "catalog-sharing", label: "Catalog sharing", url: "/app/catalog-sharing", flag: "catalogSharing", feature: "catalogSharing", pitch: "A public catalog page new buyers can browse and ask to join." },
      ],
    },
    {
      id: "price-rules",
      label: "Storefront rules",
      pageLabel: "Price rules",
      url: "/app/price-rules",
      flag: "priceRules",
      feature: "priceRules",
      pitch: "Hide prices or Add to cart from the visitors you choose.",
      subnav: true,
      pages: [{ id: "order-rules", label: "Order rules", url: "/app/order-rules", flag: "orderRules" }],
    },
  ],
  // Quote forms: capture demand on the storefront.
  forms: [{ id: "quote-forms", label: "Quote forms", url: "/app/quote-forms", flag: "quoteForms" }],
  // Settings: set it up once.
  settings: [
    { id: "general", label: "General", url: "/app/settings" },
    { id: "notifications", label: "Notifications", url: "/app/notifications" },
    { id: "languages", label: "Languages & currencies", url: "/app/i18n", flag: "i18n" },
    { id: "tax", label: "Tax", url: "/app/tax", flag: "tax" },
    {
      id: "team",
      label: "Team",
      pageLabel: "Teammates",
      url: "/app/team",
      subnav: true,
      pages: [{ id: "reps", label: "Sales reps", url: "/app/reps", flag: "reps", feature: "salesReps", pitch: "Give sales reps a login for the accounts they look after." }],
    },
    {
      // One row each on the Integrations page; their own pages open under this tab.
      id: "integrations",
      label: "Integrations",
      url: "/app/integrations",
      pages: [
        { id: "payments", label: "Payments", url: "/app/payments", flag: "payments" },
        { id: "agency", label: "Agency", url: "/app/agency", flag: "agency", feature: "agency", pitch: "Manage several stores under one white-labelled portal." },
      ],
    },
    { id: "plan", label: "Plan", url: "/app/plans" },
  ],
};

/** A tab's pages, its own first. */
export function tabPages(tab: SectionTab): SectionPage[] {
  return [{ id: tab.id, label: tab.pageLabel ?? tab.label, url: tab.url, flag: tab.flag, feature: tab.feature, pitch: tab.pitch }, ...(tab.pages ?? [])];
}

/** Is a page switched on in this app? Core pages always are. */
export function pageEnabled(p: SectionPage, flags: NavFlags | undefined): boolean {
  return !p.flag || Boolean(flags?.[p.flag]);
}

/** Is a page inside the store's plan? Unknown plan → treat as inside. */
export function pageInPlan(p: SectionPage, plan: PlanHandle | undefined): boolean {
  return !p.feature || !plan || featureAvailable(p.feature, plan);
}

/** The tab's pages this store can open: switched on, and inside its plan. */
export function openPages(tab: SectionTab, flags: NavFlags | undefined, plan?: PlanHandle): SectionPage[] {
  return tabPages(tab).filter((p) => pageEnabled(p, flags) && pageInPlan(p, plan));
}

/** Where a tab lands: its first open page, else its first switched-on page
 *  (which shows its own locked state), else null when nothing is switched on. */
export function tabUrl(tab: SectionTab, flags: NavFlags | undefined, plan?: PlanHandle): string | null {
  const open = openPages(tab, flags, plan);
  if (open.length) return open[0].url;
  return tabPages(tab).find((p) => pageEnabled(p, flags))?.url ?? null;
}

export interface LockedTab {
  id: string;
  label: string;
  url: string;
  pitch: string;
  /** The plan that includes it, e.g. "Growth". */
  planName: string;
}

/** Pages in a group whose feature is on in this app but not in the store's plan. Pure. */
export function lockedTabs(group: string, flags: NavFlags | undefined, plan: PlanHandle): LockedTab[] {
  return (SECTION_GROUPS[group] ?? [])
    .flatMap(tabPages)
    .filter((p) => p.feature && pageEnabled(p, flags) && !featureAvailable(p.feature, plan))
    .map((p) => ({ id: p.id, label: p.label, url: p.url, pitch: p.pitch ?? "", planName: minimumPlanName(p.feature!) }));
}

/** Which group a page id belongs to. */
export const GROUP_OF_TAB: Record<string, string> = Object.fromEntries(
  Object.entries(SECTION_GROUPS).flatMap(([group, tabs]) => tabs.flatMap(tabPages).map((p) => [p.id, group])),
);

/** Which tab a page id opens under. */
export const TAB_OF_PAGE: Record<string, string> = Object.fromEntries(
  Object.values(SECTION_GROUPS).flatMap((tabs) => tabs.flatMap((t) => tabPages(t).map((p) => [p.id, t.id]))),
);

interface NavParentDef {
  label: string;
  /** A tabbed group (from SECTION_GROUPS) … */
  group?: string;
  /** … or a standalone page (with its own flag + url). */
  url?: string;
  flag?: keyof NavFlags;
}

/** The nav parents after Home, in order. Home (rel="home") is added separately
 *  in the NavMenu; App Bridge requires it. Seven items in all. */
const NAV_PARENTS: NavParentDef[] = [
  { label: "Quotes", group: "quotes" },
  { label: "Buyers", group: "buyers" },
  { label: "Pricing & catalog", group: "pricing" },
  { label: "Quote forms", group: "forms" },
  { label: "Analytics", url: "/app/analytics", flag: "analytics" },
  { label: "Settings", group: "settings" },
];

/** The first switched-on page in a group (for parent-alias redirects like
 *  /app/pricing). null when the group is empty or entirely flag-disabled. */
export function firstEnabledTabUrl(group: string, flags: NavFlags): string | null {
  for (const tab of SECTION_GROUPS[group] ?? []) {
    const url = tabUrl(tab, flags);
    if (url) return url;
  }
  return null;
}

/** The nav links to render, resolved against the feature flags. A tabbed parent
 *  shows when ≥1 of its pages is switched on and links to the first one (so the
 *  nav never points at a 404). A standalone parent shows when its flag is on
 *  (or always, if it has none). */
export function visibleNavParents(flags: NavFlags): { label: string; url: string }[] {
  const out: { label: string; url: string }[] = [];
  for (const p of NAV_PARENTS) {
    if (p.group) {
      const url = firstEnabledTabUrl(p.group, flags);
      if (url) out.push({ label: p.label, url });
    } else if (!p.flag || flags[p.flag]) {
      out.push({ label: p.label, url: p.url! });
    }
  }
  return out;
}
