// Rep discount caps (Phase 5). Each sales rep has a maximum order discount the
// owner sets. A rep may ask for a discount when placing an order for a buyer:
// up to the cap it goes on the quote straight away; above the cap the quote
// waits for the owner to approve it, cut it to the cap, or remove it.
// The discount is a percentage passed to Shopify as the draft order's applied
// discount: Shopify calculates the money. Pure and client-safe.

import type { QuoteDiscount } from "./quote-adjustments";

export type RepDiscountState = "WITHIN_CAP" | "PENDING" | "APPROVED" | "CAPPED" | "REMOVED";
export type RepDiscountDecision = "approve" | "cap" | "remove";

const PERCENT_RE = /^\d{1,3}(\.\d{1,2})?$/;

/** Hundredths of a percent, so 12.5 and 12.50 compare equal without float drift. */
function hundredths(pct: string): number {
  const [whole, frac = ""] = pct.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

/** "12.50" -> "12.5", "10.00" -> "10". Display and storage form of a percentage. */
export function cleanPercent(pct: string | number | { toString(): string }): string {
  const s = String(pct).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return s;
  const [whole, frac = ""] = s.split(".");
  const f = frac.replace(/0+$/, "");
  return `${String(Number(whole))}${f ? `.${f}` : ""}`;
}

export type ParsedPercent = { ok: true; pct: string | null } | { ok: false; error: string };

/** A rep's requested discount: empty or 0 means none; otherwise 0.01–100 with up to 2 decimals. */
export function parseRepDiscount(raw: unknown): ParsedPercent {
  const v = String(raw ?? "").trim().replace(/%$/, "").trim();
  if (!v) return { ok: true, pct: null };
  if (!PERCENT_RE.test(v) || hundredths(v) > 10_000) return { ok: false, error: "Enter a discount between 0 and 100%, like 5 or 7.5." };
  if (hundredths(v) === 0) return { ok: true, pct: null };
  return { ok: true, pct: cleanPercent(v) };
}

/** The owner's cap for a rep: 0–100 with up to 2 decimals (0 means every discount needs approval). */
export function parseDiscountCap(raw: unknown): { ok: true; pct: string } | { ok: false; error: string } {
  const v = String(raw ?? "").trim().replace(/%$/, "").trim() || "0";
  if (!PERCENT_RE.test(v) || hundredths(v) > 10_000) return { ok: false, error: "Enter a maximum discount between 0 and 100%." };
  return { ok: true, pct: cleanPercent(v) };
}

/** Within the cap the discount applies now; above it the owner decides. */
export function repDiscountState(requested: string, cap: string): "WITHIN_CAP" | "PENDING" {
  return hundredths(cleanPercent(requested)) <= hundredths(cleanPercent(cap)) ? "WITHIN_CAP" : "PENDING";
}

/** The order discount that goes on the quote (Shopify applies it). */
export function repQuoteDiscount(pct: string, repName: string): QuoteDiscount {
  return { valueType: "PERCENTAGE", value: cleanPercent(pct), title: `Discount from ${repName}`.slice(0, 100) };
}

/** What a decision leaves on the quote: the percentage to apply, or none. */
export function decidedPercent(decision: RepDiscountDecision, requested: string, cap: string): { state: RepDiscountState; pct: string | null } {
  if (decision === "approve") return { state: "APPROVED", pct: cleanPercent(requested) };
  if (decision === "cap" && hundredths(cleanPercent(cap)) > 0) return { state: "CAPPED", pct: cleanPercent(cap) };
  return { state: "REMOVED", pct: null };
}

/** The rep's own view of their request on a quote. */
export function repDiscountLabel(state: RepDiscountState | null | undefined, pct: string | null | undefined): string | null {
  if (!state || !pct) return null;
  const p = `${cleanPercent(pct)}%`;
  switch (state) {
    case "WITHIN_CAP":
      return `${p} discount applied`;
    case "PENDING":
      return `${p} discount waiting for approval`;
    case "APPROVED":
      return `${p} discount approved`;
    case "CAPPED":
      return `You asked for ${p}; cut to your limit`;
    case "REMOVED":
      return `${p} discount not approved`;
  }
}

/** Help text for the rep's discount field. */
export function repDiscountHelp(cap: string): string {
  const c = cleanPercent(cap);
  return hundredths(c) === 0
    ? "Any discount needs the store owner’s approval before the quote is sent."
    : `Up to ${c}% is applied right away. More needs the store owner’s approval.`;
}
