import prisma from "../db.server";
import { appendEvent } from "./events.server";
import { submitQuote } from "./quote.server";
import { demoBuyerEmail, DEMO_BUYER_NAME } from "./demo.server";
import type { AdminGraphqlClient } from "./draft-order.server";
import {
  EMPTY_ANSWERS,
  parseAnswers,
  PRACTICE_COMPANY_NAME,
  PRACTICE_COMPANY_PREFIX,
  PRACTICE_QUANTITIES,
  PRACTICE_TTL_MS,
  type OnboardingAnswers,
  type Readiness,
} from "../lib/onboarding";

/**
 * Setup guide v2 (server side). Answers, readiness and practice progress live
 * in the append-only Event log (codes and ids only, no PII).
 */

/** The latest welcome answers, or null when the merchant hasn't answered or skipped yet. */
export async function loadAnswers(shopId: string): Promise<OnboardingAnswers | null> {
  const last = await prisma.event.findFirst({
    where: { shopId, type: "ONBOARDING_ANSWERED" },
    orderBy: { createdAt: "desc" },
    select: { payload: true },
  });
  return last ? parseAnswers(last.payload) : null;
}

export async function saveAnswers(shopId: string, answers: OnboardingAnswers): Promise<void> {
  await appendEvent({
    shopId,
    type: "ONBOARDING_ANSWERED",
    entityType: "Shop",
    entityId: shopId,
    payload: { ...EMPTY_ANSWERS, ...answers, langs: answers.langs },
  });
}

export const READINESS_QUERY = `#graphql
  query MannonReadiness {
    companies(first: 10) {
      nodes {
        id
        locations(first: 1) { nodes { id } }
        contacts(first: 1) { nodes { id } }
      }
    }
  }
`;

interface ReadinessData {
  companies?: { nodes?: Array<{ id?: string; locations?: { nodes?: unknown[] }; contacts?: { nodes?: unknown[] } }> };
}

/** Pure: does any company have a location and a contact? */
export function readinessFrom(data: ReadinessData | undefined): Readiness {
  const nodes = data?.companies?.nodes ?? [];
  const withLocation = nodes.filter((c) => (c.locations?.nodes?.length ?? 0) > 0);
  return {
    hasCompany: nodes.length > 0,
    hasLocation: withLocation.length > 0,
    hasContact: withLocation.some((c) => (c.contacts?.nodes?.length ?? 0) > 0),
  };
}

/**
 * Read Shopify for the B2B readiness step. Records READINESS_CHECKED once it
 * passes, so later Home loads don't ask Shopify again. Null when Shopify can't
 * be reached (the step then shows its plain instructions).
 */
export async function checkReadiness(shopId: string, admin: AdminGraphqlClient): Promise<Readiness | null> {
  const passed = await prisma.event.count({ where: { shopId, type: "READINESS_CHECKED" } });
  if (passed > 0) return { hasCompany: true, hasLocation: true, hasContact: true };
  try {
    const response = await admin.graphql(READINESS_QUERY);
    const body = (await response.json()) as { data?: ReadinessData };
    const r = readinessFrom(body.data);
    if (r.hasCompany && r.hasLocation && r.hasContact) {
      await appendEvent({ shopId, type: "READINESS_CHECKED", entityType: "Shop", entityId: shopId, payload: { ready: true } });
    }
    return r;
  } catch (error) {
    console.warn("[onboarding] readiness check failed for %s:", shopId, error);
    return null;
  }
}

export const PRACTICE_PRODUCTS_QUERY = `#graphql
  query MannonPracticeProducts {
    products(first: 10, query: "status:active", sortKey: UPDATED_AT, reverse: true) {
      nodes {
        title
        variants(first: 1) { nodes { id sku price } }
      }
    }
  }
`;

interface ProductsData {
  products?: { nodes?: Array<{ title?: string; variants?: { nodes?: Array<{ id?: string; sku?: string | null; price?: string }> } }> };
}

/** Pure: up to two priced variants for the practice lines. */
export function practiceLinesFrom(data: ProductsData | undefined) {
  const lines: Array<{ variantId: string; sku: string | null; title: string; quantity: number; price: string }> = [];
  for (const p of data?.products?.nodes ?? []) {
    const v = p.variants?.nodes?.[0];
    if (!v?.id || !p.title || !(Number(v.price) > 0)) continue;
    lines.push({ variantId: v.id, sku: v.sku ?? null, title: p.title, quantity: PRACTICE_QUANTITIES[lines.length], price: String(v.price) });
    if (lines.length === PRACTICE_QUANTITIES.length) break;
  }
  return lines;
}

export type StartPracticeResult = { ok: true; quoteId: string } | { ok: false; error: string };

/**
 * Create (or reopen) the practice quote: a sample buyer at a practice company
 * asks for the store's own products. The buyer uses the demo domain, so it is
 * hidden from real lists, and everything is deleted after 24 hours.
 */
export async function startPracticeQuote(shopDomain: string, admin: AdminGraphqlClient, now = new Date()): Promise<StartPracticeResult> {
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
  if (!shop) return { ok: false, error: "This store couldn't be found." };
  await sweepPractice(shop.id, now);

  const open = await prisma.quote.findFirst({
    where: { company: { shopId: shop.id, shopifyCompanyId: { startsWith: PRACTICE_COMPANY_PREFIX } }, status: { in: ["SUBMITTED", "COUNTERED"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (open) return { ok: true, quoteId: open.id };

  let lines: ReturnType<typeof practiceLinesFrom> = [];
  try {
    const response = await admin.graphql(PRACTICE_PRODUCTS_QUERY);
    lines = practiceLinesFrom(((await response.json()) as { data?: ProductsData }).data);
  } catch (error) {
    console.warn("[onboarding] practice products failed for %s:", shopDomain, error);
    return { ok: false, error: "Shopify's products aren't available right now. Try again in a moment." };
  }
  if (lines.length === 0) return { ok: false, error: "Add an active product with a price in Shopify first; the practice quote uses your own products." };

  const company = await prisma.company.create({
    data: { shopId: shop.id, shopifyCompanyId: `${PRACTICE_COMPANY_PREFIX}${now.getTime()}`, name: PRACTICE_COMPANY_NAME },
  });
  const buyer = await prisma.buyer.create({ data: { companyId: company.id, email: demoBuyerEmail(), name: DEMO_BUYER_NAME, status: "ACTIVE" } });
  const quote = await submitQuote({ companyId: company.id, buyerId: buyer.id, lines, expiryDays: 1, now });
  await appendEvent({ shopId: shop.id, type: "PRACTICE_QUOTE_STARTED", entityType: "Quote", entityId: quote.id });
  return { ok: true, quoteId: quote.id };
}

/** Record that the practice quote was sent (the guide's step 2). */
export async function recordPracticeSent(shopId: string, quoteId: string): Promise<void> {
  await appendEvent({ shopId, type: "PRACTICE_QUOTE_SENT", entityType: "Quote", entityId: quoteId });
}

/** Delete practice companies (and their buyer and quote) older than the TTL. Returns how many. */
export async function sweepPractice(shopId: string, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - PRACTICE_TTL_MS);
  const res = await prisma.company.deleteMany({
    where: { shopId, shopifyCompanyId: { startsWith: PRACTICE_COMPANY_PREFIX }, createdAt: { lt: cutoff } },
  });
  return res.count;
}

/**
 * Ids of every practice quote this shop has had: recorded ones (kept after the
 * 24-hour sweep) plus any still on a practice company. Metrics leave these out.
 */
export async function practiceQuoteIds(shopId: string): Promise<Set<string>> {
  const [events, live] = await Promise.all([
    prisma.event.findMany({ where: { shopId, type: { in: ["PRACTICE_QUOTE_STARTED", "PRACTICE_QUOTE_SENT"] } }, select: { entityId: true } }),
    prisma.quote.findMany({ where: { company: { shopId, shopifyCompanyId: { startsWith: PRACTICE_COMPANY_PREFIX } } }, select: { id: true } }),
  ]);
  return new Set([...events.map((e) => e.entityId).filter((id): id is string => !!id), ...live.map((q) => q.id)]);
}

/** Practice sends, and real (non-practice) quotes sent. */
export async function onboardingProgress(shopId: string): Promise<{ practiceSent: boolean; realQuoteSent: boolean }> {
  const [practice, countered] = await Promise.all([
    prisma.event.count({ where: { shopId, type: "PRACTICE_QUOTE_SENT" } }),
    prisma.event.count({ where: { shopId, type: "QUOTE_COUNTERED" } }),
  ]);
  const realQuoteSent = countered - practice > 0;
  // A store that already sends real quotes doesn't need the practice run.
  return { practiceSent: practice > 0 || realQuoteSent, realQuoteSent };
}
