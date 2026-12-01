import { firstRequestHint, LANG_NAMES, readinessGap, readinessReady, type OnboardingAnswers, type Readiness } from "./onboarding";
// Home (App Home "homepage" pattern, docs/ux-audit.md). Two pure builders the
// route renders and the tests pin down:
//
//  - attentionItems(): the "Needs your attention" list — one row per inbox that
//    has work waiting, with a count and the link that opens that inbox. This is
//    job #1 (answer buyers who want a price), so it sits at the top of Home.
//  - setupSteps(): the setup guide that replaces the 12 onboarding banners that
//    used to stack on top of Settings. Core steps first, then optional ones for
//    features that are switched on. Progress = done / total.
//
// Client-safe: no server imports.

export interface AttentionCounts {
  requests: number; // storefront requests waiting for a reply (NEW)
  quotesToPrice: number; // buyer quotes waiting for the merchant (SUBMITTED)
  expiringSoon: number; // open quotes that expire in the next few days
  offers: number; // Make-an-Offer offers waiting (PENDING)
  applications: number; // wholesale applications waiting (PENDING / MORE_INFO)
  accessRequests: number; // shareable-catalog access requests (NEW)
  overdueInvoices: number; // net-terms invoices past due
  taxToVerify: number; // company tax profiles waiting for verification
  repDiscounts: number; // rep discounts above their limit waiting for the owner
}

export interface AttentionFlags {
  quoteRequests: boolean;
  offers: boolean;
  wholesale: boolean;
  catalogSharing: boolean;
  credit: boolean;
  tax: boolean;
}

export interface AttentionItem {
  id: keyof AttentionCounts;
  count: number;
  /** Plain-language line, already pluralised ("3 quotes to price"). */
  label: string;
  url: string;
  /** Short verb + noun for the row's action. */
  action: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Rows with work waiting, most urgent job first. Empty array = all caught up. */
export function attentionItems(c: AttentionCounts, f: AttentionFlags): AttentionItem[] {
  const rows: (AttentionItem | null)[] = [
    c.repDiscounts > 0
      ? { id: "repDiscounts", count: c.repDiscounts, label: plural(c.repDiscounts, "rep discount to approve", "rep discounts to approve"), url: "/app/quotes?view=needs-reply", action: "Review discounts" }
      : null,
    c.quotesToPrice > 0
      ? { id: "quotesToPrice", count: c.quotesToPrice, label: plural(c.quotesToPrice, "quote to price", "quotes to price"), url: "/app/quotes?view=needs-reply", action: "Price quotes" }
      : null,
    f.quoteRequests && c.requests > 0
      ? { id: "requests", count: c.requests, label: plural(c.requests, "storefront request to answer", "storefront requests to answer"), url: "/app/quote-requests", action: "Answer requests" }
      : null,
    f.offers && c.offers > 0
      ? { id: "offers", count: c.offers, label: plural(c.offers, "offer to review", "offers to review"), url: "/app/quotes?view=offers", action: "Review offers" }
      : null,
    c.expiringSoon > 0
      ? { id: "expiringSoon", count: c.expiringSoon, label: plural(c.expiringSoon, "quote expiring soon", "quotes expiring soon"), url: "/app/quotes?view=open", action: "View quotes" }
      : null,
    f.wholesale && c.applications > 0
      ? { id: "applications", count: c.applications, label: plural(c.applications, "wholesale application to review", "wholesale applications to review"), url: "/app/buyers?view=pending", action: "Review applications" }
      : null,
    f.catalogSharing && c.accessRequests > 0
      ? { id: "accessRequests", count: c.accessRequests, label: plural(c.accessRequests, "catalog access request", "catalog access requests"), url: "/app/catalog-sharing", action: "Review requests" }
      : null,
    f.credit && c.overdueInvoices > 0
      ? { id: "overdueInvoices", count: c.overdueInvoices, label: plural(c.overdueInvoices, "overdue invoice", "overdue invoices"), url: "/app/credit", action: "View invoices" }
      : null,
    f.tax && c.taxToVerify > 0
      ? { id: "taxToVerify", count: c.taxToVerify, label: plural(c.taxToVerify, "tax profile to verify", "tax profiles to verify"), url: "/app/tax", action: "Verify tax profiles" }
      : null,
  ];
  return rows.filter((r): r is AttentionItem => r !== null);
}

// --- setup guide ---------------------------------------------------------------

export interface SetupState {
  // feature switches (MANNON_FF_*), so optional steps only show for live features
  quoteWidget: boolean;
  catalogs: boolean;
  credit: boolean;
  tax: boolean;
  i18n: boolean;
  payments: boolean;
  erp: boolean;
  accounting: boolean;
  reps: boolean;
  catalogSharing: boolean;
  /** Growth or Scale — several optional steps need it. */
  growthTier: boolean;
  /** Scale — reps, ERP and accounting steps need it (plan-features.ts). */
  scaleTier?: boolean;
  /** A plan is selected in Shopify (Free counts). False on a fresh install. */
  planSelected: boolean;
  /** Setup guide v2: Shopify B2B readiness (null = not checked / Shopify unreachable). */
  readiness?: Readiness | null;
  /** The practice quote was sent. */
  practiceSent?: boolean;
  /** A real (non-practice) quote was sent. When absent, hasSentQuote is used. */
  realQuoteSent?: boolean;
  /**
   * A request has arrived from the storefront, proof the block is on the page.
   * The button switch is on by default at install, so it can't prove that alone.
   */
  storefrontLive?: boolean;
  /** The welcome answers, when given. */
  answers?: OnboardingAnswers | null;
  /** Buyers get an email when a quote is sent (MANNON_FF_EMAIL). */
  emailOn?: boolean;
  // progress signals from the database
  hasQuoteWidget: boolean;
  hasBuyer: boolean;
  hasSentQuote: boolean;
  hasCustomCatalog: boolean;
  hasCreditProfile: boolean;
  hasTaxRules: boolean;
  hasI18nSetup: boolean;
  hasDepositPolicy: boolean;
  hasErpConnection: boolean;
  hasAccountingConnection: boolean;
  hasRep: boolean;
  hasPublicCatalog: boolean;
}

export interface SetupStep {
  id: string;
  title: string;
  description: string;
  done: boolean;
  optional: boolean;
  /** A link, or a Home action (intent) such as starting the practice quote. */
  action: { content: string; url?: string; intent?: string };
  /** Rough time, shown beside the title ("2 min"). */
  minutes?: string;
  /** A status chip under the description (readiness check). */
  status?: { tone: "success" | "attention"; label: string };
}

export function setupSteps(s: SetupState): SetupStep[] {
  const steps: SetupStep[] = [];
  const add = (step: SetupStep) => steps.push(step);
  // Core path (setup guide v2): readiness → practice → storefront → first real quote → plan.
  // Research and prototype: docs/onboarding.md.
  const r = s.readiness ?? null;
  const ready = r ? readinessReady(r) : false;
  add({
    id: "readiness",
    title: "Check your B2B setup in Shopify",
    description: r
      ? (readinessGap(r) ?? "You have a company with a location and a contact, so Shopify can price your quotes.")
      : "Shopify prices quotes for companies. Check that Customers › Companies has at least one company with a location and a contact.",
    done: ready,
    optional: false,
    minutes: "2 min",
    status: r ? (ready ? { tone: "success", label: "Ready" } : { tone: "attention", label: "Needs attention" }) : undefined,
    action: { content: ready ? "View companies" : "Open Companies in Shopify", url: "shopify://admin/companies" },
  });
  add({
    id: "practice",
    title: "Send a practice quote",
    description: "A sample buyer asks for your own products. Change a price and send it to see what your buyer gets. Nothing reaches a real buyer, and it's deleted after 24 hours.",
    done: s.practiceSent === true,
    optional: false,
    minutes: "3 min",
    action: { content: s.practiceSent ? "Open the practice quote again" : "Open the practice quote", intent: "start-practice" },
  });
  if (s.quoteWidget) {
    const langs = (s.answers?.langs ?? []).filter((l) => l !== "en");
    add({
      id: "storefront",
      title: "Add Request a Quote to your product page",
      description:
        "Buyers ask for a quote from any product page. The theme editor opens with the block already placed, and nothing changes until you save. This ticks when the first request comes in from your store; try it yourself on a product page." +
        (langs.length ? ` The button also shows in ${langs.map((l) => LANG_NAMES[l]).join(" and ")} when your store uses those languages.` : ""),
      done: s.storefrontLive ?? s.hasQuoteWidget,
      optional: false,
      minutes: "2 min",
      action: { content: "Set up the button", url: "/app/quote-requests?setup=1" },
    });
  }
  add({
    id: "quote",
    title: "Answer your first real request",
    description:
      firstRequestHint(s.answers?.channel ?? null) +
      (s.emailOn ? " Price it and send it; the buyer gets an email." : " Email alerts are off, so after you send a quote, copy the buyer's sign-in link and send it yourself."),
    done: s.realQuoteSent ?? s.hasSentQuote,
    optional: false,
    minutes: "when it arrives",
    action: { content: "Open quotes", url: "/app/quotes" },
  });
  add({
    id: "plan",
    title: "Choose a plan",
    description: "Pick the plan that fits your volume, Free included. Shopify's plan page opens so you can confirm it.",
    done: s.planSelected,
    optional: false,
    minutes: "1 min",
    action: { content: "Compare plans", url: "/app/plans" },
  });
  if (!s.quoteWidget) {
    add({ id: "buyer", title: "Invite your first buyer", description: "Buyers come from your Shopify B2B companies. Send one a passwordless sign-in link to their portal.", done: s.hasBuyer, optional: true, action: { content: "Go to buyers", url: "/app/buyers" } });
  }
  // Optional — only for features that are switched on, in the order merchants need them.
  if (s.catalogs) add({ id: "catalog", title: "Build a custom catalog", description: "Show each company only the products they're allowed to see.", done: s.hasCustomCatalog, optional: true, action: { content: "Build a catalog", url: "/app/catalogs" } });
  if (s.credit && s.growthTier) add({ id: "credit", title: "Set a credit profile", description: "Give a company a credit limit and net terms so orders on terms raise an invoice with a due date.", done: s.hasCreditProfile, optional: true, action: { content: "Set credit", url: "/app/credit" } });
  if (s.tax) add({ id: "tax", title: "Set your tax rules", description: "Collect exemption certificates and verify buyers. Shopify calculates the tax.", done: s.hasTaxRules, optional: true, action: { content: "Set tax rules", url: "/app/tax" } });
  if (s.i18n) add({ id: "i18n", title: "Add languages and currencies", description: "Let buyers use the portal in their language and see prices in their currency.", done: s.hasI18nSetup, optional: true, action: { content: "Add languages", url: "/app/i18n" } });
  if (s.payments && s.growthTier) add({ id: "deposit", title: "Set a default deposit", description: "Pre-fill a deposit percentage for large orders. Payment runs through Shopify checkout.", done: s.hasDepositPolicy, optional: true, action: { content: "Set a deposit", url: "/app/payments" } });
  if (s.reps && s.scaleTier) add({ id: "reps", title: "Invite your sales reps", description: "Give reps a login scoped to the accounts they look after.", done: s.hasRep, optional: true, action: { content: "Invite reps", url: "/app/reps" } });
  if (s.catalogSharing && s.growthTier) add({ id: "share", title: "Publish a shareable catalog", description: "A public page new buyers can browse and request access to. Prices stay hidden until you approve them.", done: s.hasPublicCatalog, optional: true, action: { content: "Publish a catalog", url: "/app/catalog-sharing" } });
  if (s.erp && s.scaleTier) add({ id: "erp", title: "Connect your ERP", description: "Keep stock accurate and send orders to your ERP or warehouse.", done: s.hasErpConnection, optional: true, action: { content: "Connect ERP", url: "/app/erp" } });
  if (s.accounting && s.scaleTier) add({ id: "accounting", title: "Connect your accounting", description: "Send invoices and payments to QuickBooks Online or Xero.", done: s.hasAccountingConnection, optional: true, action: { content: "Connect accounting", url: "/app/accounting" } });
  return steps;
}

/**
 * The setup guide shows at most this many tasks (Built for Shopify allows 5).
 * The core path comes first; optional feature steps fill any spare slot.
 */
export const SETUP_GUIDE_MAX = 5;

/** The tasks the guide shows: core first, then optional, capped at SETUP_GUIDE_MAX. */
export function guideSteps(steps: SetupStep[]): SetupStep[] {
  const core = steps.filter((s) => !s.optional);
  const optional = steps.filter((s) => s.optional);
  return [...core, ...optional].slice(0, SETUP_GUIDE_MAX);
}

// --- storefront status ------------------------------------------------------

export interface StorefrontStatusInput {
  /** The quote button feature exists in this deployment (MANNON_FF_QUOTE_WIDGET). */
  featureOn: boolean;
  /** The merchant switched the button on in Mannon. */
  buttonOn: boolean;
  /** When the last request came in from the store (ISO), if any. */
  lastRequestAt: string | null;
  /** Theme editor link that adds the Request a Quote block, if the shop/key are usable. */
  themeEditorUrl: string | null;
}

export interface StorefrontStatus {
  on: boolean;
  label: "Quote button: on" | "Quote button: off";
  /** One plain sentence about what this means for buyers. */
  detail: string;
  lastRequestAt: string | null;
  primary: { content: string; url: string; /** Opens in a new tab (the theme editor), like StorefrontSetupCard. */ newTab?: boolean };
}

/**
 * Home's storefront card. Mannon can't read the theme (no theme scope), so
 * "on" means switched on in Mannon; a recent storefront request is the proof
 * it shows on the store. Null when the feature isn't part of this deployment.
 */
export function storefrontStatus(i: StorefrontStatusInput): StorefrontStatus | null {
  if (!i.featureOn) return null;
  if (!i.buttonOn) {
    return {
      on: false,
      label: "Quote button: off",
      detail: "Buyers can\u2019t ask for a quote from your store yet.",
      lastRequestAt: i.lastRequestAt,
      primary: { content: "Turn on the button", url: "/app/quote-requests?setup=1" },
    };
  }
  return {
    on: true,
    label: "Quote button: on",
    detail: i.lastRequestAt
      ? "Buyers are sending requests from your store."
      : "No requests from your store yet. If buyers can\u2019t see the button, add the block to your product page in the theme editor.",
    lastRequestAt: i.lastRequestAt,
    primary: i.lastRequestAt || !i.themeEditorUrl
      ? { content: "Button settings", url: "/app/quote-requests?setup=1" }
      : { content: "Open theme editor", url: i.themeEditorUrl, newTab: true },
  };
}

export function setupProgress(steps: SetupStep[]): { done: number; total: number; complete: boolean } {
  const done = steps.filter((s) => s.done).length;
  return { done, total: steps.length, complete: done === steps.length };
}
