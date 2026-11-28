import { createHmac, timingSafeEqual } from "node:crypto";
import { storeSender } from "./store-sender.server";
import { shopNameFor } from "./shop-name.server";
import type { FollowupKind } from "@prisma/client";
import prisma from "../db.server";
import { appendEvent } from "./events.server";
import { expireQuote } from "./quote.server";
import { emailDeliveryEnabled, resolveTemplate, renderTemplate, sendEmail } from "./mailer.server";
import { issueMagicLink } from "./magic-link.server";
import { getPlanLimits } from "../lib/billing";
import {
  computeSchedule,
  isBusinessHours,
  DEFAULT_POLICY,
  type FollowupPolicy,
} from "../lib/followups";

/**
 * F8 — automated follow-ups. Reuses the quote status machine (expireQuote) and
 * the F2 mailer. Scheduling is idempotent and self-heals from the cron, so quotes
 * always have the right nudges even if a call site is missed.
 */

const ACTIVE: Array<"SUBMITTED" | "COUNTERED"> = ["SUBMITTED", "COUNTERED"];

function tokenSecret(): string {
  return process.env.SHOPIFY_API_SECRET || process.env.SESSION_SECRET || "mannon-dev";
}
/** Signed unsubscribe token for a quote (no login needed from the email). */
export function unsubscribeToken(quoteId: string): string {
  return createHmac("sha256", tokenSecret()).update(quoteId).digest("hex").slice(0, 32);
}
export function verifyUnsubscribeToken(quoteId: string, token: string): boolean {
  const expected = unsubscribeToken(quoteId);
  if (token.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

// --- policy ------------------------------------------------------------------

export async function getPolicy(shopDomain: string): Promise<FollowupPolicy & { planMax: number; draftReminders: boolean; draftReminderHours: number }> {
  const shop = await prisma.shop.findUnique({
    where: { shopifyDomain: shopDomain },
    select: { id: true, plan: true, followupPolicy: true },
  });
  const planMax = getPlanLimits(shop?.plan).followupCadenceMax;
  const p = shop?.followupPolicy;
  return {
    enabled: p?.enabled ?? DEFAULT_POLICY.enabled,
    expiryDays: p?.expiryDays ?? DEFAULT_POLICY.expiryDays,
    cadenceDays: p?.cadenceDays ?? DEFAULT_POLICY.cadenceDays,
    maxNudges: p?.maxNudges ?? DEFAULT_POLICY.maxNudges,
    expiryWarningDays: p?.expiryWarningDays ?? 1,
    draftReminders: p?.draftReminders ?? true,
    draftReminderHours: p?.draftReminderHours ?? 24,
    planMax,
  };
}

export async function upsertPolicy(
  shopDomain: string,
  input: {
    enabled: boolean;
    expiryDays: number;
    cadenceDays: number[];
    maxNudges: number;
    expiryWarningDays?: number;
    /** Phase 4: remind buyers about unsent portal quotes, after this many hours. */
    draftReminders?: boolean;
    draftReminderHours?: number;
  },
): Promise<void> {
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
  if (!shop) return;
  await prisma.followupPolicy.upsert({
    where: { shopId: shop.id },
    create: { shopId: shop.id, ...input },
    update: input,
  });
}

// --- scheduling --------------------------------------------------------------

/**
 * After the merchant changes "Expiry reminder (days before)", move the pending
 * reminder on every open quote. A quote that already had its reminder isn't
 * given another (one per quote), and one whose new time has passed gets none.
 */
export async function rescheduleExpiryWarnings(shopDomain: string, now: Date = new Date()): Promise<number> {
  const policy = await getPolicy(shopDomain);
  const quotes = await prisma.quote.findMany({
    where: { company: { shop: { shopifyDomain: shopDomain } }, status: { in: ACTIVE } },
    select: { id: true, createdAt: true, expiresAt: true, followups: { where: { kind: "EXPIRY_WARNING" }, select: { status: true } } },
  });
  let scheduled = 0;
  const warnDays = Math.max(0, Math.min(30, Math.round(policy.expiryWarningDays ?? 1)));
  for (const q of quotes) {
    await prisma.quoteFollowup.deleteMany({ where: { quoteId: q.id, kind: "EXPIRY_WARNING", status: "SCHEDULED" } });
    if (!policy.enabled || warnDays === 0 || q.followups.some((f) => f.status === "SENT")) continue;
    const warnAt = new Date(q.expiresAt.getTime() - warnDays * 24 * 60 * 60 * 1000);
    if (warnAt <= now || warnAt <= q.createdAt) continue;
    await prisma.quoteFollowup.create({ data: { quoteId: q.id, kind: "EXPIRY_WARNING", scheduledFor: warnAt } });
    scheduled++;
  }
  return scheduled;
}

/** (Re)build the SCHEDULED follow-ups for a quote from the shop policy. */
export async function scheduleForQuote(quoteId: string): Promise<void> {
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    include: { company: { include: { shop: { select: { shopifyDomain: true, plan: true } } } } },
  });
  if (!quote || !ACTIVE.includes(quote.status as "SUBMITTED" | "COUNTERED")) return;

  const policy = await getPolicy(quote.company.shop.shopifyDomain);
  // Clear existing scheduled rows, then rebuild.
  await prisma.quoteFollowup.deleteMany({ where: { quoteId, status: "SCHEDULED" } });
  if (!policy.enabled) return;

  const items = computeSchedule(quote.createdAt, quote.expiresAt, policy, policy.planMax);
  if (items.length === 0) return;
  await prisma.quoteFollowup.createMany({
    data: items.map((i) => ({ quoteId, kind: i.kind as FollowupKind, scheduledFor: i.scheduledFor })),
  });
}

/** Cancel a quote's remaining scheduled follow-ups (on accept / reject). */
export async function cancelForQuote(quoteId: string): Promise<void> {
  await prisma.quoteFollowup.updateMany({
    where: { quoteId, status: "SCHEDULED" },
    data: { status: "CANCELLED" },
  });
}

// --- dispatch ----------------------------------------------------------------

function isUnsubscribed(reminderState: unknown): boolean {
  return Boolean((reminderState as { unsubscribed?: boolean } | null)?.unsubscribed);
}

export interface DispatchResult {
  sent: number;
  expired: number;
  skipped: number;
}

/**
 * Dispatch all due follow-ups for a shop. Reminders/warnings email the buyer with
 * accept/counter deep-links (respecting quiet hours + unsubscribe + maxNudges);
 * EXPIRED transitions the quote and cancels the rest. `now` is injectable.
 */
export async function dispatchForShop(shopDomain: string, baseUrl: string, now: Date = new Date()): Promise<DispatchResult> {
  const shop = await prisma.shop.findUnique({
    where: { shopifyDomain: shopDomain },
    select: { id: true, timezone: true, emailTemplates: true },
  });
  if (!shop) return { sent: 0, expired: 0, skipped: 0 };
  const businessHoursOk = isBusinessHours(now, shop.timezone);

  const due = await prisma.quoteFollowup.findMany({
    where: {
      status: "SCHEDULED",
      scheduledFor: { lte: now },
      quote: { company: { shopId: shop.id } },
    },
    include: { quote: { include: { buyer: { select: { email: true, name: true } } } } },
    orderBy: { scheduledFor: "asc" },
  });

  let sent = 0;
  let expired = 0;
  let skipped = 0;

  for (const f of due) {
    const quote = f.quote;
    // Terminal quote → nothing to do; cancel this leftover.
    if (!ACTIVE.includes(quote.status as "SUBMITTED" | "COUNTERED") && f.kind !== "EXPIRED") {
      await prisma.quoteFollowup.update({ where: { id: f.id }, data: { status: "CANCELLED" } });
      continue;
    }

    if (f.kind === "EXPIRED") {
      if (ACTIVE.includes(quote.status as "SUBMITTED" | "COUNTERED")) {
        await expireQuote(quote.id).catch(() => undefined);
        expired++;
      }
      await prisma.quoteFollowup.update({ where: { id: f.id }, data: { status: "SENT", sentAt: now } });
      await cancelForQuote(quote.id);
      continue;
    }

    // Reminder / expiry warning. With no sender connected nothing can go out,
    // so leave it SCHEDULED: it stays "Due" on the Follow-ups page, where the
    // merchant copies the reminder and sends it themselves. Never record a
    // reminder as sent when it wasn't.
    if (!emailDeliveryEnabled()) {
      skipped++;
      continue;
    }
    if (isUnsubscribed(quote.reminderState) || !businessHoursOk) {
      skipped++;
      continue; // leave SCHEDULED; a later run in-hours picks it up
    }
    // Never exceed maxNudges.
    const nudgesSent = await prisma.quoteFollowup.count({
      where: { quoteId: quote.id, kind: "REMINDER", status: "SENT" },
    });
    const policy = await getPolicy(shopDomain);
    if (f.kind === "REMINDER" && nudgesSent >= policy.maxNudges) {
      await prisma.quoteFollowup.update({ where: { id: f.id }, data: { status: "CANCELLED" } });
      continue;
    }

    // One expiry reminder per quote, even if a run repeats or the schedule was rebuilt.
    if (f.kind === "EXPIRY_WARNING") {
      const already = await prisma.quoteFollowup.count({ where: { quoteId: quote.id, kind: "EXPIRY_WARNING", status: "SENT" } });
      if (already > 0) {
        await prisma.quoteFollowup.update({ where: { id: f.id }, data: { status: "CANCELLED" } });
        continue;
      }
    }

    const key = f.kind === "EXPIRY_WARNING" ? "followup_expiry_warning" : "followup_reminder";
    const template = resolveTemplate(key, shop.emailTemplates);
    const { subject, body } = renderTemplate(template, {
      buyerName: quote.buyer.name ?? "there",
      quoteUrl: `${baseUrl}/portal/quotes/${quote.id}`,
      expiresAt: quote.expiresAt.toISOString().slice(0, 10),
      unsubscribeUrl: `${baseUrl}/portal/unsubscribe/${quote.id}?t=${unsubscribeToken(quote.id)}`,
      shopName: await shopNameFor(shopDomain),
    });
    const delivery = await sendEmail(
      { ...(await storeSender(shopDomain)), to: quote.buyer.email, subject, html: body.replace(/\n/g, "<br>"), text: body, tag: key },
      { shopId: shop.id, template: key, entityType: "Quote", entityId: quote.id },
    );
    // A failed send stays SCHEDULED, so the next run retries it (and the quote
    // shows the failure with its copy link meanwhile).
    if (!delivery.sent) {
      skipped++;
      continue;
    }
    await prisma.quoteFollowup.update({ where: { id: f.id }, data: { status: "SENT", sentAt: now } });
    await appendEvent({
      shopId: shop.id,
      type: "FOLLOWUP_SENT",
      entityType: "Quote",
      entityId: quote.id,
      payload: { kind: f.kind },
    });
    sent++;
  }

  return { sent, expired, skipped };
}

/** Ensure active quotes have a schedule and terminal ones are cancelled. */
export async function reconcileScheduleForShop(shopDomain: string): Promise<void> {
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
  if (!shop) return;
  const quotes = await prisma.quote.findMany({
    where: { company: { shopId: shop.id } },
    select: { id: true, status: true, _count: { select: { followups: true } } },
  });
  for (const q of quotes) {
    if (ACTIVE.includes(q.status as "SUBMITTED" | "COUNTERED")) {
      const scheduled = await prisma.quoteFollowup.count({ where: { quoteId: q.id, status: "SCHEDULED" } });
      if (scheduled === 0) await scheduleForQuote(q.id);
    } else {
      await cancelForQuote(q.id);
    }
  }
}

// --- merchant helpers --------------------------------------------------------

export interface NeedsNudgeRow {
  id: string;
  companyName: string;
  expiresAt: Date;
  nextFollowup: Date | null;
  overdue: boolean;
}

export async function needsNudgeList(shopDomain: string, now: Date = new Date()): Promise<NeedsNudgeRow[]> {
  const rows = await prisma.quote.findMany({
    where: { company: { shop: { shopifyDomain: shopDomain } }, status: { in: ACTIVE } },
    include: {
      company: { select: { name: true } },
      followups: { where: { status: "SCHEDULED" }, orderBy: { scheduledFor: "asc" }, take: 1 },
    },
    orderBy: { expiresAt: "asc" },
  });
  return rows.map((q) => ({
    id: q.id,
    companyName: q.company.name,
    expiresAt: q.expiresAt,
    nextFollowup: q.followups[0]?.scheduledFor ?? null,
    overdue: q.followups[0] ? q.followups[0].scheduledFor.getTime() <= now.getTime() : false,
  }));
}

/**
 * Manual "send now" — dispatch the earliest scheduled reminder for a quote.
 * When `customBody` is provided (e.g. a Claude-drafted, merchant-reviewed
 * message), it replaces the template body; the quote link + unsubscribe footer
 * are always appended so the send stays actionable and compliant.
 */
export async function sendNow(
  shopDomain: string,
  quoteId: string,
  baseUrl: string,
  options: { now?: Date; customBody?: string } = {},
): Promise<boolean> {
  const now = options.now ?? new Date();
  const reminder = await buildReminder(shopDomain, quoteId, baseUrl, options.customBody);
  if (!reminder) return false;
  const result = await sendEmail(
    { ...(await storeSender(shopDomain)), to: reminder.to, subject: reminder.subject, html: reminder.body.replace(/\n/g, "<br>"), text: reminder.body, tag: "followup_reminder" },
    { shopId: reminder.shopId, template: "followup_reminder", entityType: "Quote", entityId: quoteId },
  );
  // Only record a send that happened.
  if (!result.sent) return false;
  await recordManualReminder(reminder.shopId, quoteId, now, "email");
  return true;
}

/**
 * The reminder as text for the merchant to copy and send themselves, used while
 * no sender is connected. The link in it is a fresh sign-in link that opens the
 * quote (the buyer has no other way in). Earlier links the buyer has keep working.
 * for that buyer. The cadence advances exactly as a sent reminder would, so the
 * quote leaves "Needs a nudge" once the merchant has dealt with it.
 */
export async function copyReminder(
  shopDomain: string,
  quoteId: string,
  baseUrl: string,
  options: { now?: Date; customBody?: string } = {},
): Promise<{ to: string; subject: string; body: string } | null> {
  const now = options.now ?? new Date();
  const base = await buildReminder(shopDomain, quoteId, baseUrl, options.customBody);
  if (!base) return null;
  const { url } = await issueMagicLink(base.buyerId, { baseUrl, now, next: `/portal/quotes/${quoteId}` });
  const reminder = await buildReminder(shopDomain, quoteId, baseUrl, options.customBody, url);
  if (!reminder) return null;
  await recordManualReminder(reminder.shopId, quoteId, now, "copy");
  // The unsubscribe line is for automatic reminders. A message the merchant
  // sends personally doesn't need it, so drop any line that carries that link.
  const body = reminder.body
    .split("\n")
    .filter((line) => !line.includes("/portal/unsubscribe/"))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { to: reminder.to, subject: reminder.subject, body };
}

/** Render the reminder for an open quote owned by the shop. `quoteLink` overrides the portal URL. */
async function buildReminder(
  shopDomain: string,
  quoteId: string,
  baseUrl: string,
  customBody?: string,
  quoteLink?: string,
): Promise<{ shopId: string; buyerId: string; to: string; subject: string; body: string } | null> {
  const owned = await prisma.quote.findFirst({
    where: { id: quoteId, company: { shop: { shopifyDomain: shopDomain } } },
    include: { company: { include: { shop: { select: { id: true, emailTemplates: true } } } }, buyer: { select: { id: true, email: true, name: true } } },
  });
  if (!owned || !ACTIVE.includes(owned.status as "SUBMITTED" | "COUNTERED")) return null;

  const quoteUrl = quoteLink ?? `${baseUrl}/portal/quotes/${owned.id}`;
  const unsubscribeUrl = `${baseUrl}/portal/unsubscribe/${owned.id}?t=${unsubscribeToken(owned.id)}`;
  const template = resolveTemplate("followup_reminder", owned.company.shop.emailTemplates);
  const rendered = renderTemplate(template, {
    buyerName: owned.buyer.name ?? "there",
    quoteUrl,
    expiresAt: owned.expiresAt.toISOString().slice(0, 10),
    unsubscribeUrl,
    shopName: await shopNameFor(shopDomain),
  });
  const custom = customBody?.trim();
  const body = custom
    ? `${custom}\n\nView your quote: ${quoteUrl}\n\nTo stop these reminders: ${unsubscribeUrl}`
    : rendered.body;
  return { shopId: owned.company.shop.id, buyerId: owned.buyer.id, to: owned.buyer.email, subject: rendered.subject, body };
}

/** Advance the cadence and log the reminder. `via` says how it left: email, or copied by the merchant. */
async function recordManualReminder(shopId: string, quoteId: string, now: Date, via: "email" | "copy"): Promise<void> {
  // Mark the earliest scheduled reminder as sent (so the cadence advances).
  const next = await prisma.quoteFollowup.findFirst({
    where: { quoteId, status: "SCHEDULED", kind: "REMINDER" },
    orderBy: { scheduledFor: "asc" },
  });
  if (next) await prisma.quoteFollowup.update({ where: { id: next.id }, data: { status: "SENT", sentAt: now } });

  await appendEvent({
    shopId,
    type: "FOLLOWUP_SENT",
    entityType: "Quote",
    entityId: quoteId,
    payload: { kind: "REMINDER", manual: true, via },
  });
}

export async function unsubscribeQuote(quoteId: string): Promise<void> {
  await prisma.quote.update({
    where: { id: quoteId },
    data: { reminderState: { unsubscribed: true } },
  });
  await cancelForQuote(quoteId);
}
