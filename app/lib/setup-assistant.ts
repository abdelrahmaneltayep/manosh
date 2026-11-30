// The setup assistant on Home (Phase 5, 3.3): what Claude may propose, read
// strictly from its tool output, and the exact settings each proposal would
// set, in plain words. Pure and client-safe.
import type { PriceScope } from "./price-visibility";

export type SetupBlock = "quote_button" | "add_to_quote" | "cart_to_quote" | "price_gate" | "make_offer";

export type SetupProposal =
  | { kind: "quote_button"; summary: string; enabled: boolean | null; label: string | null }
  | {
      kind: "price_rule";
      summary: string;
      scope: PriceScope;
      /** As the merchant wrote it (tag, product or collection name). */
      target: string | null;
      /** The live product or collection it was matched to (set by the server). */
      targetId: string | null;
      targetTitle: string | null;
      hidePrice: boolean;
      hideAtc: boolean;
      ctaLabel: string;
    }
  | { kind: "quote_expiry"; summary: string; days: number }
  | { kind: "add_block"; summary: string; block: SetupBlock }
  | { kind: "ask"; summary: string }
  | { kind: "unsupported"; summary: string };

export const SETUP_REQUEST_MAX = 500;
/** Requests a store can make in a calendar month (UTC). */
export const SETUP_MONTHLY_LIMIT = 30;

const AUDIENCE: Record<string, PriceScope> = {
  everyone: "ALL",
  logged_out: "LOGGED_OUT",
  customer_tag: "CUSTOMER_TAG",
  product: "PRODUCT",
  collection: "COLLECTION",
};
const BLOCKS: SetupBlock[] = ["quote_button", "add_to_quote", "cart_to_quote", "price_gate", "make_offer"];

const text = (v: unknown, max = 300) => (typeof v === "string" ? v.replace(/[\x00-\x1F\x7F]/g, " ").trim().slice(0, max) : "");

/** Read Claude's tool output into one proposal, or null when it doesn't make sense. */
export function readProposal(raw: Record<string, unknown>): SetupProposal | null {
  const summary = text(raw.summary, 400);
  if (!summary) return null;
  switch (raw.action) {
    case "quote_button": {
      const enabled = typeof raw.enabled === "boolean" ? raw.enabled : null;
      const label = text(raw.label, 40) || null;
      return enabled === null && !label ? null : { kind: "quote_button", summary, enabled, label };
    }
    case "price_rule": {
      const scope = AUDIENCE[String(raw.audience)];
      if (!scope) return null;
      const needsTarget = scope === "CUSTOMER_TAG" || scope === "PRODUCT" || scope === "COLLECTION";
      const target = needsTarget ? text(raw.target, 255) || null : null;
      if (needsTarget && !target) return null;
      const hidePrice = raw.hide_price === true;
      const hideAtc = raw.hide_add_to_cart === true;
      if (!hidePrice && !hideAtc) return null;
      return { kind: "price_rule", summary, scope, target, targetId: null, targetTitle: null, hidePrice, hideAtc, ctaLabel: text(raw.button_label, 40) || "Request a Quote" };
    }
    case "quote_expiry": {
      const days = Number(raw.days);
      return Number.isInteger(days) && days >= 1 && days <= 365 ? { kind: "quote_expiry", summary, days } : null;
    }
    case "add_block":
      return BLOCKS.includes(raw.block as SetupBlock) ? { kind: "add_block", summary, block: raw.block as SetupBlock } : null;
    case "ask":
      return { kind: "ask", summary };
    case "unsupported":
      return { kind: "unsupported", summary };
    default:
      return null;
  }
}

export interface CurrentSetup {
  quoteButtonOn: boolean;
  quoteButtonLabel: string;
  quoteExpiryDays: number;
}

const AUDIENCE_LABEL: Record<PriceScope, string> = {
  ALL: "Everyone",
  LOGGED_OUT: "Logged-out visitors",
  CUSTOMER_TAG: "Customers tagged",
  PRODUCT: "Anyone viewing",
  COLLECTION: "Anyone in the collection",
};

/** The exact settings a proposal sets, as "Setting: from → to" lines. */
export function proposalChanges(p: SetupProposal, current: CurrentSetup): Array<{ setting: string; from: string | null; to: string }> {
  switch (p.kind) {
    case "quote_button":
      return [
        ...(p.enabled === null ? [] : [{ setting: "Request a Quote button", from: current.quoteButtonOn ? "On" : "Off", to: p.enabled ? "On" : "Off" }]),
        ...(p.label ? [{ setting: "Button label", from: current.quoteButtonLabel, to: p.label }] : []),
      ];
    case "price_rule": {
      const who = p.scope === "CUSTOMER_TAG" ? `${AUDIENCE_LABEL.CUSTOMER_TAG} “${p.target}”` : p.scope === "PRODUCT" || p.scope === "COLLECTION" ? `${AUDIENCE_LABEL[p.scope]} “${p.targetTitle ?? p.target}”` : AUDIENCE_LABEL[p.scope];
      return [
        { setting: "New price rule for", from: null, to: who },
        { setting: "Hides", from: null, to: [p.hidePrice ? "Price" : null, p.hideAtc ? "Add to cart" : null].filter(Boolean).join(" and ") },
        { setting: "Button shown instead", from: null, to: p.ctaLabel },
      ];
    }
    case "quote_expiry":
      return [{ setting: "New quotes stay open for", from: `${current.quoteExpiryDays} days`, to: `${p.days} days` }];
    default:
      return [];
  }
}

/** What Undo puts back. */
export type SetupUndo =
  | { kind: "quote_button"; enabled: boolean; label: string | null }
  | { kind: "price_rule"; ruleId: string }
  | { kind: "quote_expiry"; days: number };

/** "Resets on December 1." for the monthly limit message. */
export function monthlyResetDate(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

const GID = (kind: "Product" | "Collection") => new RegExp(`^gid://shopify/${kind}/\\d+$`);

/** A proposal posted back on Apply: rebuilt field by field, never trusted as-is. */
export function readPostedProposal(raw: unknown): SetupProposal | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const summary = text(p.summary, 400) || "Setup change";
  switch (p.kind) {
    case "quote_button": {
      const enabled = typeof p.enabled === "boolean" ? p.enabled : null;
      const label = text(p.label, 40) || null;
      return enabled === null && !label ? null : { kind: "quote_button", summary, enabled, label };
    }
    case "price_rule": {
      const scope = Object.values(AUDIENCE).find((s) => s === p.scope);
      if (!scope) return null;
      const hidePrice = p.hidePrice === true;
      const hideAtc = p.hideAtc === true;
      if (!hidePrice && !hideAtc) return null;
      const target = text(p.target, 255) || null;
      const targetId = typeof p.targetId === "string" ? p.targetId : null;
      if (scope === "CUSTOMER_TAG" && !target) return null;
      if (scope === "PRODUCT" && !(targetId && GID("Product").test(targetId))) return null;
      if (scope === "COLLECTION" && !(targetId && GID("Collection").test(targetId))) return null;
      return {
        kind: "price_rule",
        summary,
        scope,
        target: scope === "ALL" || scope === "LOGGED_OUT" ? null : target,
        targetId: scope === "PRODUCT" || scope === "COLLECTION" ? targetId : null,
        targetTitle: text(p.targetTitle, 255) || null,
        hidePrice,
        hideAtc,
        ctaLabel: text(p.ctaLabel, 40) || "Request a Quote",
      };
    }
    case "quote_expiry": {
      const days = Number(p.days);
      return Number.isInteger(days) && days >= 1 && days <= 365 ? { kind: "quote_expiry", summary, days } : null;
    }
    default:
      return null;
  }
}

/** An Undo posted back: only the three shapes Apply returns. */
export function readPostedUndo(raw: unknown): SetupUndo | null {
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Record<string, unknown>;
  if (u.kind === "quote_button" && typeof u.enabled === "boolean") return { kind: "quote_button", enabled: u.enabled, label: text(u.label, 40) || null };
  if (u.kind === "price_rule" && typeof u.ruleId === "string" && /^[a-z0-9]{10,40}$/.test(u.ruleId)) return { kind: "price_rule", ruleId: u.ruleId };
  if (u.kind === "quote_expiry" && Number.isInteger(u.days) && (u.days as number) >= 1 && (u.days as number) <= 365) return { kind: "quote_expiry", days: u.days as number };
  return null;
}
