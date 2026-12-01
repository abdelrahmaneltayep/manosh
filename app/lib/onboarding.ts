/**
 * Setup guide v2 (onboarding): the welcome answers, the B2B readiness result
 * and the practice quote. Pure helpers only; the server side lives in
 * services/onboarding.server.ts.
 *
 * Research and prototype: docs/onboarding.md.
 */

export type BuyerChannel = "email" | "form" | "phone" | "new";
export type UsesCompanies = "yes" | "no" | "unsure";
export const ONBOARDING_LANGS = ["en", "ar", "fr", "de", "es", "pt-BR"] as const;
export type OnboardingLang = (typeof ONBOARDING_LANGS)[number];

/** What the merchant told us on the welcome card. Codes only (no PII), stored in an Event payload. */
export interface OnboardingAnswers {
  channel: BuyerChannel | null;
  companies: UsesCompanies | null;
  langs: OnboardingLang[];
  skipped: boolean;
}

export const EMPTY_ANSWERS: OnboardingAnswers = { channel: null, companies: null, langs: [], skipped: false };

const CHANNELS: BuyerChannel[] = ["email", "form", "phone", "new"];
const COMPANIES: UsesCompanies[] = ["yes", "no", "unsure"];

/** Read answers from a form or a stored payload; anything unknown is dropped. Pure. */
export function parseAnswers(raw: unknown): OnboardingAnswers {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const channel = CHANNELS.includes(o.channel as BuyerChannel) ? (o.channel as BuyerChannel) : null;
  const companies = COMPANIES.includes(o.companies as UsesCompanies) ? (o.companies as UsesCompanies) : null;
  const list = Array.isArray(o.langs) ? o.langs : typeof o.langs === "string" ? o.langs.split(",") : [];
  const langs = [...new Set(list.map(String).filter((l): l is OnboardingLang => (ONBOARDING_LANGS as readonly string[]).includes(l)))];
  return { channel, companies, langs, skipped: o.skipped === true || o.skipped === "true" };
}

/** Plain-language label for the guide's "Tailored to" line. Pure. */
export function channelLabel(channel: BuyerChannel | null): string | null {
  if (!channel) return null;
  return { email: "buyers who email you", form: "buyers who use a form", phone: "buyers who call or message you", new: "a new wholesale channel" }[channel];
}

/** How to bring in the first real request, by how buyers ask today. Pure. */
export function firstRequestHint(channel: BuyerChannel | null): string {
  switch (channel) {
    case "email":
      return "Reply to your next buyer email with a product link; their request lands in Quotes.";
    case "form":
      return "Point your wholesale form to a product page; the Request a Quote button replaces it.";
    case "phone":
      return "Send buyers a product link on WhatsApp or by text; they request a quote in two taps.";
    case "new":
      return "Share a product link with your three best buyers.";
    default:
      return "Share a product link with a buyer; their request lands in Quotes.";
  }
}

export const LANG_NAMES: Record<OnboardingLang, string> = { en: "English", ar: "Arabic", fr: "French", de: "German", es: "Spanish", "pt-BR": "Portuguese (Brazil)" };

// --- B2B readiness -----------------------------------------------------------

/** What Shopify needs before it can price a real quote. */
export interface Readiness {
  hasCompany: boolean;
  hasLocation: boolean;
  hasContact: boolean;
}

export function readinessReady(r: Readiness): boolean {
  return r.hasCompany && r.hasLocation && r.hasContact;
}

/** The first thing to fix, in the merchant's words, or null when ready. Pure. */
export function readinessGap(r: Readiness): string | null {
  if (!r.hasCompany) return "You don't have a company in Shopify yet. Shopify prices quotes for companies, so add your first wholesale buyer as a company.";
  if (!r.hasLocation) return "Your company needs a location (where you ship to) before Shopify can price a quote.";
  if (!r.hasContact) return "Add a contact to your company: that's the buyer who requests and accepts quotes.";
  return null;
}

// --- practice quote ----------------------------------------------------------

/** Mannon Company rows for the practice quote carry this prefix instead of a Shopify id. */
export const PRACTICE_COMPANY_PREFIX = "practice:";
export const PRACTICE_COMPANY_NAME = "Demo Café Co. (practice)";
/** Practice buyers, quotes and the company are deleted after this long. */
export const PRACTICE_TTL_MS = 24 * 60 * 60 * 1000;

export function isPracticeCompany(shopifyCompanyId: string | null | undefined): boolean {
  return typeof shopifyCompanyId === "string" && shopifyCompanyId.startsWith(PRACTICE_COMPANY_PREFIX);
}

/** Quantities for the practice lines: a realistic wholesale order. */
export const PRACTICE_QUANTITIES = [24, 12];
