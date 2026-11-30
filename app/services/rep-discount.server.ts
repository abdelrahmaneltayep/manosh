import prisma from "../db.server";
import { readAdjustments } from "../lib/quote-adjustments";
import {
  cleanPercent,
  decidedPercent,
  repDiscountState,
  repQuoteDiscount,
  type RepDiscountDecision,
} from "../lib/rep-discount";
import { appendEvent } from "./events.server";

/**
 * Rep discount caps (Phase 5). See app/lib/rep-discount.ts for the rules.
 * Only the percentage is stored; Shopify applies it to the draft order and
 * calculates every amount when the quote is priced and sent.
 */

/** Set a rep's maximum discount (owner only, from the Reps page). */
export async function setRepDiscountCap(shopDomain: string, repId: string, pct: string): Promise<boolean> {
  const updated = await prisma.salesRep.updateMany({
    where: { id: repId, shop: { shopifyDomain: shopDomain } },
    data: { maxDiscountPct: pct },
  });
  return updated.count === 1;
}

/**
 * Put the rep's requested discount on the quote they just placed: on the
 * quote's adjustments when it's within their cap, else held for the owner.
 */
export async function applyRepDiscount(params: { shopId: string; quoteId: string; repId: string; pct: string }): Promise<"WITHIN_CAP" | "PENDING"> {
  const rep = await prisma.salesRep.findUniqueOrThrow({ where: { id: params.repId }, select: { name: true, email: true, maxDiscountPct: true } });
  const cap = cleanPercent(rep.maxDiscountPct.toString());
  const state = repDiscountState(params.pct, cap);
  const quote = await prisma.quote.findUniqueOrThrow({ where: { id: params.quoteId }, select: { adjustments: true } });
  const adjustments = readAdjustments(quote.adjustments);
  await prisma.$transaction(async (tx) => {
    await tx.quote.update({
      where: { id: params.quoteId },
      data: {
        repDiscountPct: params.pct,
        repDiscountState: state,
        ...(state === "WITHIN_CAP"
          ? { adjustments: { ...adjustments, discount: repQuoteDiscount(params.pct, rep.name ?? rep.email) } as object }
          : {}),
      },
    });
    await appendEvent(
      {
        shopId: params.shopId,
        type: "REP_DISCOUNT_REQUESTED",
        entityType: "Quote",
        entityId: params.quoteId,
        payload: { repId: params.repId, pct: params.pct, cap, state },
      },
      tx,
    );
  });
  return state;
}

export type DecideResult = { ok: true; state: string; pct: string | null; title: string | null } | { ok: false; error: string };

/** The owner approves the rep's discount, cuts it to the cap, or removes it. */
export async function decideRepDiscount(shopDomain: string, quoteId: string, decision: RepDiscountDecision): Promise<DecideResult> {
  const quote = await prisma.quote.findFirst({
    where: { id: quoteId, company: { shop: { shopifyDomain: shopDomain } } },
    select: {
      status: true,
      adjustments: true,
      repDiscountPct: true,
      repDiscountState: true,
      company: { select: { shopId: true } },
      placedByRep: { select: { id: true, name: true, email: true, maxDiscountPct: true } },
    },
  });
  if (!quote) return { ok: false, error: "This quote couldn’t be found." };
  if (quote.repDiscountState !== "PENDING" || !quote.repDiscountPct) return { ok: false, error: "This discount was already decided." };
  if (quote.status !== "SUBMITTED") return { ok: false, error: "This quote was already sent, so its discount can’t change here." };

  const requested = cleanPercent(quote.repDiscountPct.toString());
  // A removed rep has no cap left: cutting to it means no discount.
  const cap = quote.placedByRep ? cleanPercent(quote.placedByRep.maxDiscountPct.toString()) : "0";
  const decided = decidedPercent(decision, requested, cap);
  const repName = quote.placedByRep?.name ?? quote.placedByRep?.email ?? "your rep";
  const discount = decided.pct ? repQuoteDiscount(decided.pct, repName) : null;
  const adjustments = { ...readAdjustments(quote.adjustments), discount };

  const changed = await prisma.$transaction(async (tx) => {
    // Only a still-pending discount changes, so two clicks can't both decide.
    const updated = await tx.quote.updateMany({
      where: { id: quoteId, repDiscountState: "PENDING", status: "SUBMITTED" },
      data: { repDiscountState: decided.state, adjustments: adjustments as object },
    });
    if (updated.count !== 1) return false;
    await appendEvent(
      {
        shopId: quote.company.shopId,
        type: "REP_DISCOUNT_DECIDED",
        entityType: "Quote",
        entityId: quoteId,
        payload: { repId: quote.placedByRep?.id ?? null, requested, applied: decided.pct, state: decided.state },
      },
      tx,
    );
    return true;
  });
  if (!changed) return { ok: false, error: "This discount was already decided." };
  return { ok: true, state: decided.state, pct: decided.pct, title: discount?.title ?? null };
}

/** Quotes whose rep discount waits for the owner (Home attention list). */
export function pendingRepDiscountCount(shopId: string): Promise<number> {
  return prisma.quote.count({ where: { company: { shopId }, repDiscountState: "PENDING", status: "SUBMITTED" } });
}
