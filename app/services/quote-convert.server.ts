import { isPracticeCompany } from "../lib/onboarding";
import type { Prisma } from "@prisma/client";
import { readAdjustments } from "../lib/quote-adjustments";
import prisma from "../db.server";
import { ensureBuyerCompanyLink } from "./buyer-link.server";
import { appendEvent } from "./events.server";
import { acceptQuote, markOrdered } from "./quote.server";
import {
  buildDraftOrderInput,
  createDraftOrderForQuote,
  sendDraftOrderInvoice,
  DraftOrderError,
  type AdminGraphqlClient,
  type DraftOrderTotals,
} from "./draft-order.server";
import { emailQuoteOrdered } from "./quote-emails.server";
import { claimForOrder, releaseOrderClaim, OrderInProgressError, QuoteAlreadyOrderedError } from "./order-claim.server";

/**
 * F25.2 — merchant one-click convert: an ACCEPTED quote → a native Shopify draft
 * order at the buyer's **exact negotiated prices**, then email the invoice. We
 * reuse the S8 draft-order builder (no second pricing brain) and take line prices
 * verbatim from the quote — we NEVER re-price from the live catalog. Order of
 * operations mirrors S8: Shopify first, then flip the quote to ORDERED +
 * convertedOrderId, so a Shopify failure never strands the quote.
 *
 * The invoice send is best-effort: the order exists regardless, and Shopify owns
 * the email + hosted invoice link. Net-terms / deposit / pay-by-link continue to
 * flow through F2 / F13 on the created order.
 */

export class QuoteConvertError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuoteConvertError";
  }
}

export interface ConvertQuoteResult {
  orderId: string;
  totals: DraftOrderTotals;
  invoiceSent: boolean;
}

export async function convertQuoteToOrder(
  quoteId: string,
  admin: AdminGraphqlClient,
  opts: { currencyCode: string; paymentTermsTemplateId?: string | null; now?: Date; sendInvoice?: boolean },
): Promise<ConvertQuoteResult> {
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    include: { lines: true, company: true, buyer: true },
  });
  if (!quote) throw new QuoteConvertError("Quote not found.");
  if (isPracticeCompany(quote.company.shopifyCompanyId)) {
    throw new QuoteConvertError("This is a practice quote, so it can’t become an order. Your first real request will.");
  }
  // A merchant converts an ACCEPTED quote, or a COUNTERED one the buyer has agreed
  // to offline (we accept it on their behalf first). SUBMITTED/EXPIRED can't convert.
  if (quote.status !== "ACCEPTED" && quote.status !== "COUNTERED") {
    throw new QuoteConvertError("Only an accepted or countered quote can be converted to an order.");
  }
  if (quote.convertedOrderId || quote.draftOrderId) throw new QuoteConvertError("This quote is already an order.");
  if (quote.lines.length === 0) throw new QuoteConvertError("This quote has no line items.");

  // One order per quote, even if the buyer accepts at the same moment.
  let claim: Date;
  try {
    claim = await claimForOrder(quoteId, ["ACCEPTED", "COUNTERED"]);
  } catch (error) {
    if (error instanceof QuoteAlreadyOrderedError || error instanceof OrderInProgressError) throw new QuoteConvertError(error.message);
    throw error;
  }
  try {
    return await convertClaimed(quote, admin, opts);
  } finally {
    await releaseOrderClaim(quoteId, claim);
  }
}

async function convertClaimed(
  quote: Prisma.QuoteGetPayload<{ include: { lines: true; company: true; buyer: true } }>,
  admin: AdminGraphqlClient,
  opts: { currencyCode: string; paymentTermsTemplateId?: string | null; now?: Date; sendInvoice?: boolean },
): Promise<ConvertQuoteResult> {
  const quoteId = quote.id;

  // The native purchasing entity, read from Shopify when the buyer isn't
  // linked yet (Customers → Companies owns it). Nothing is written to Shopify.
  const linked = await ensureBuyerCompanyLink(admin, quote.buyerId);
  if (!linked.ok) throw new QuoteConvertError(linked.merchantMessage);

  // Build from the quote's lines with the AGREED prices, verbatim. price.toString()
  // is the negotiated unit price — Shopify calculates tax + totals on top.
  const input = buildDraftOrderInput({
    currencyCode: opts.currencyCode,
    poReference: quote.poReference,
    paymentTermsTemplateId: opts.paymentTermsTemplateId,
    purchasingEntity: linked.link,
    lines: quote.lines.map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
      price: line.price.toString(),
    })),
    // The discount, shipping and custom items the buyer was sent.
    adjustments: readAdjustments(quote.adjustments),
  });

  // Shopify FIRST (source of truth for money) — then mutate quote state.
  const created = await createDraftOrderForQuote(admin, quoteId, input);

  // Best-effort invoice email (the order stands even if the send hiccups).
  let invoiceSent = false;
  if (opts.sendInvoice !== false) {
    try {
      await sendDraftOrderInvoice(admin, created.id);
      invoiceSent = true;
    } catch (error) {
      if (!(error instanceof DraftOrderError)) throw error;
      const { captureException } = await import("../lib/sentry.server");
      captureException(error);
    }
  }

  // COUNTERED → ACCEPTED → ORDERED (the buyer-accept path's two steps), or straight
  // ACCEPTED → ORDERED. Only now that Shopify has the order do we mutate state.
  if (quote.status === "COUNTERED") await acceptQuote(quoteId, { now: opts.now });
  await markOrdered(quoteId, {
    draftOrderId: created.id,
    totalsSnapshot: { ...created.totals, calculatedAt: new Date().toISOString() } as unknown as Prisma.InputJsonValue,
    now: opts.now,
  });
  await prisma.quote.update({ where: { id: quoteId }, data: { convertedOrderId: created.id } });

  await appendEvent({
    shopId: quote.company.shopId,
    type: "QUOTE_CONVERTED",
    entityType: "Quote",
    entityId: quoteId,
    payload: { orderId: created.id, invoiceSent },
  });

  // Tell the buyer the order is placed (best-effort, logged against the quote).
  await emailQuoteOrdered(quoteId);

  return { orderId: created.id, totals: created.totals, invoiceSent };
}
