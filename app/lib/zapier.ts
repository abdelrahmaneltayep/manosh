// Zapier (Phase 5): what Mannon offers in Zapier. Polling triggers: Zapier
// asks Mannon every few minutes for the newest items and starts a Zap for each
// one it hasn't seen (it remembers the `id`). Pure and client-safe.

/** Zapier is off for now (owner decision, 30 Nov 2026): the code stays; MANNON_FF_ZAPIER=true turns it on. */
export const ZAPIER_ENABLED = (env: Record<string, string | undefined> = process.env) => env.MANNON_FF_ZAPIER === "true";

export type ZapierTriggerKey = "new_quote" | "quote_sent" | "quote_ordered";

export interface ZapierTrigger {
  key: ZapierTriggerKey;
  label: string;
  description: string;
  /** The Event types that mark it (append-only log). */
  eventTypes: string[];
}

export const ZAPIER_TRIGGERS: ZapierTrigger[] = [
  { key: "new_quote", label: "New quote", description: "A buyer asks for a quote, from your store, the portal, or a rep.", eventTypes: ["QUOTE_SUBMITTED"] },
  { key: "quote_sent", label: "Quote sent", description: "You send a priced quote to a buyer.", eventTypes: ["QUOTE_COUNTERED"] },
  { key: "quote_ordered", label: "Quote ordered", description: "A buyer accepts a quote and Shopify creates the draft order.", eventTypes: ["DRAFT_ORDER_CREATED"] },
];

export function triggerByKey(key: string | undefined): ZapierTrigger | null {
  return ZAPIER_TRIGGERS.find((t) => t.key === key) ?? null;
}

/** Most items one poll returns (Zapier keeps only the ids it hasn't seen). */
export const ZAPIER_PAGE_SIZE = 50;
/** Active keys a store may have at once. */
export const MAX_API_KEYS = 5;

/** Read the key from a request: `X-Api-Key: <key>` or `Authorization: Bearer <key>`. */
export function apiKeyFrom(headers: Headers): string | null {
  const direct = headers.get("x-api-key")?.trim();
  if (direct) return direct;
  const auth = headers.get("authorization")?.trim() ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(auth);
  return m ? m[1] : null;
}
