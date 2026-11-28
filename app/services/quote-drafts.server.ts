import prisma from "../db.server";
import { captureException } from "../lib/sentry.server";
import { getPlanLimits } from "../lib/billing";
import { issueMagicLink } from "./magic-link.server";
import { renderTemplate, resolveTemplate, sendEmail } from "./mailer.server";
import { canCreateQuote } from "./plan-limits.server";
import { shopNameFor } from "./shop-name.server";
import { storeSender } from "./store-sender.server";

/**
 * Abandoned quote recovery (Phase 4). A signed-in buyer's unsent portal quote
 * is saved as they work (one draft per buyer) and deleted when they send it.
 * The hourly follow-up job emails a reminder with a sign-in link back to the
 * draft once it has sat untouched for the store's chosen hours.
 *
 * Limits: at most one reminder per draft, two on plans with multi-step
 * follow-ups (Growth and up); none while the plan's quote limit is reached
 * (the buyer couldn't get an answer); none when the store turned it off.
 */

export interface DraftLine {
  variantId: string;
  quantity: number;
}

export const MAX_DRAFT_LINES = 200;

/** Keep only well-formed lines with a quantity above zero. Pure. */
export function cleanDraftLines(raw: unknown): DraftLine[] {
  if (!Array.isArray(raw)) return [];
  const out: DraftLine[] = [];
  for (const l of raw.slice(0, MAX_DRAFT_LINES)) {
    const variantId = typeof l?.variantId === "string" ? l.variantId.slice(0, 255) : "";
    const quantity = Number(l?.quantity);
    if (variantId && Number.isInteger(quantity) && quantity > 0 && quantity < 1_000_000) out.push({ variantId, quantity });
  }
  return out;
}

/** Save (or clear, when empty) the buyer's draft. A change restarts the reminder clock. */
export async function saveDraft(buyer: { id: string; shopId: string }, lines: DraftLine[]): Promise<void> {
  if (lines.length === 0) {
    await prisma.quoteDraft.deleteMany({ where: { buyerId: buyer.id } });
    return;
  }
  await prisma.quoteDraft.upsert({
    where: { buyerId: buyer.id },
    create: { buyerId: buyer.id, shopId: buyer.shopId, lines: lines as object },
    update: { lines: lines as object },
  });
}

export async function loadDraft(buyerId: string): Promise<DraftLine[]> {
  const draft = await prisma.quoteDraft.findUnique({ where: { buyerId }, select: { lines: true } });
  return cleanDraftLines(draft?.lines);
}

/** The buyer sent their quote: the draft is done. */
export async function clearDraft(buyerId: string): Promise<void> {
  await prisma.quoteDraft.deleteMany({ where: { buyerId } });
}

/** How many reminders a draft may get on this plan. */
export function draftReminderLimit(plan: string | null | undefined): number {
  return getPlanLimits(plan).followupCadenceMax > 1 ? 2 : 1;
}

/** Remind buyers about drafts that sat untouched; returns how many were emailed. */
export async function remindAbandonedDrafts(shopDomain: string, baseUrl: string, now: Date = new Date()): Promise<number> {
  const shop = await prisma.shop.findUnique({
    where: { shopifyDomain: shopDomain },
    select: { id: true, plan: true, emailTemplates: true, followupPolicy: { select: { draftReminders: true, draftReminderHours: true } } },
  });
  if (!shop) return 0;
  const policy = shop.followupPolicy ?? { draftReminders: true, draftReminderHours: 24 };
  if (!policy.draftReminders) return 0;
  // On a capped plan at its limit, the buyer's quote couldn't be answered.
  const allowance = await canCreateQuote(shop.id);
  if (!allowance.allowed) return 0;

  const hours = Math.min(Math.max(policy.draftReminderHours, 1), 24 * 14);
  const quietSince = new Date(now.getTime() - hours * 3_600_000);
  const limit = draftReminderLimit(shop.plan);
  const drafts = await prisma.quoteDraft.findMany({
    where: {
      shopId: shop.id,
      updatedAt: { lte: quietSince },
      remindersSent: { lt: limit },
      OR: [{ lastRemindedAt: null }, { lastRemindedAt: { lte: quietSince } }],
      buyer: { status: "ACTIVE" },
    },
    select: { id: true, lines: true, buyer: { select: { id: true, email: true, name: true } } },
    take: 200,
  });

  let sent = 0;
  for (const d of drafts) {
    const lines = cleanDraftLines(d.lines);
    if (lines.length === 0) continue;
    try {
      const { url } = await issueMagicLink(d.buyer.id, { baseUrl, now, next: "/portal/quotes/new" });
      const tpl = renderTemplate(resolveTemplate("quote_draft_reminder", shop.emailTemplates ?? null), {
        buyerName: d.buyer.name ?? "there",
        shopName: await shopNameFor(shopDomain),
        itemCount: String(lines.length),
        resumeUrl: url,
      });
      const result = await sendEmail(
        { ...(await storeSender(shopDomain)), to: d.buyer.email, subject: tpl.subject, html: tpl.body, text: tpl.body, tag: "quote_draft_reminder" },
        { shopId: shop.id, template: "quote_draft_reminder", entityType: "QuoteDraft", entityId: d.id },
      );
      // Counted only when it went out, so a failed send is tried again next hour.
      if (result.sent) {
        await prisma.quoteDraft.update({ where: { id: d.id }, data: { remindersSent: { increment: 1 }, lastRemindedAt: now } });
        sent++;
      }
    } catch (error) {
      captureException(error);
    }
  }
  return sent;
}
