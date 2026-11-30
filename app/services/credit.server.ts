import type { CreditProfile } from "@prisma/client";
import prisma from "../db.server";
import { addDecimal, compareDecimal } from "../lib/decimal";
import { formatMoney } from "../lib/format";
import { sumRevenue } from "./dashboard.server";

/**
 * F2 — credit profiles + the credit check. The check itself is a pure function
 * (unit-tested); the DB helpers around it are thin. Growth-gating is enforced at
 * the route/action layer with requirePlan; a profile row is harmless on any plan.
 */

export const TERM_OPTIONS = [7, 15, 30, 45, 60, 90] as const;
export type TermDays = (typeof TERM_OPTIONS)[number];

export type MoneyTotal = { amount: string; currencyCode: string };

export type CreditDecision =
  | { allowed: true; reason: "ok" }
  | { allowed: false; reason: "on-hold" }
  | { allowed: false; reason: "over-limit"; currencyCode: string; outstanding: string; limit: string; projected: string }
  | { allowed: false; reason: "mixed-currency"; limitCurrency: string | null; currencies: string[] };

export interface CreditCheckInput {
  status: "ACTIVE" | "HOLD";
  /** The limit as stored (a decimal). 0 (or less) means no limit is enforced. */
  creditLimit: string | number;
  /**
   * The limit's currency. A profile saved before limits had a currency has
   * none: then the limit is in the one currency the company is invoiced in.
   */
  limitCurrency: string | null;
  /** Open and overdue invoices, one total per currency. */
  outstanding: MoneyTotal[];
  /** Shopify's total for the order being placed. */
  newOrder: MoneyTotal;
}

/**
 * Pure credit decision. A company on HOLD is always blocked. With a positive
 * limit, the outstanding invoices plus the new order are compared with it,
 * exactly, and only in the limit's currency. Amounts in another currency are
 * never converted: the check stops and the merchant decides (override with a
 * reason on the Credit page). A zero limit means "no limit" and always passes.
 */
export function evaluateCredit(input: CreditCheckInput): CreditDecision {
  if (input.status === "HOLD") return { allowed: false, reason: "on-hold" };
  const limit = String(input.creditLimit).trim();
  if (!/^\d+(\.\d+)?$/.test(limit) || compareDecimal(limit, "0") <= 0) return { allowed: true, reason: "ok" };

  const owed = input.outstanding.filter((o) => compareDecimal(o.amount, "0") > 0);
  const currencies = [...new Set([...owed.map((o) => o.currencyCode), input.newOrder.currencyCode])].sort();
  const limitCurrency = input.limitCurrency ?? (currencies.length === 1 ? currencies[0] : null);
  if (!limitCurrency || currencies.some((c) => c !== limitCurrency)) {
    return { allowed: false, reason: "mixed-currency", limitCurrency: input.limitCurrency, currencies };
  }

  const outstanding = owed.reduce((sum, o) => addDecimal(sum, o.amount), "0");
  const projected = addDecimal(outstanding, input.newOrder.amount);
  if (compareDecimal(projected, limit) > 0) {
    return { allowed: false, reason: "over-limit", currencyCode: limitCurrency, outstanding, limit, projected };
  }
  return { allowed: true, reason: "ok" };
}

/** Plain-language reason for a blocked order (merchant-facing). */
export function creditBlockMessage(decision: CreditDecision): string | null {
  if (decision.allowed) return null;
  if (decision.reason === "on-hold") {
    return "This company is on credit hold. Take it off hold to place orders on terms.";
  }
  if (decision.reason === "mixed-currency") {
    return `This company has invoices or an order in more than one currency (${decision.currencies.join(", ")}), so Mannon can’t check the credit limit${decision.limitCurrency ? ` in ${decision.limitCurrency}` : ""}. Review it and override with a reason.`;
  }
  return `This order would put the company over its credit limit (${formatMoney(decision.projected, decision.currencyCode)} of ${formatMoney(decision.limit, decision.currencyCode)}). Override with a reason or raise the limit.`;
}

/**
 * OPEN + OVERDUE invoice amounts for a company, one total per currency (never
 * added across currencies). `onlyBuyerId` narrows it to invoices not raised
 * from a quote plus that buyer's own quotes — the public demo shares one
 * company across visitors, so one visitor's orders must not use up another's credit.
 */
export async function outstandingForCompany(
  companyId: string,
  options: { onlyBuyerId?: string } = {},
): Promise<MoneyTotal[]> {
  let quoteScope = {};
  if (options.onlyBuyerId) {
    const own = await prisma.quote.findMany({ where: { buyerId: options.onlyBuyerId }, select: { id: true } });
    quoteScope = { OR: [{ quoteId: null }, { quoteId: { in: own.map((q) => q.id) } }] };
  }
  const rows = await prisma.invoice.findMany({
    where: { companyId, status: { in: ["OPEN", "OVERDUE"] }, ...quoteScope },
    select: { amount: true, currency: true },
  });
  return sumRevenue(rows.map((r) => ({ total: r.amount.toString(), currencyCode: r.currency })));
}

export async function getCreditProfile(companyId: string): Promise<CreditProfile | null> {
  return prisma.creditProfile.findUnique({ where: { companyId } });
}

export interface CompanyCreditRow {
  id: string;
  name: string;
  creditLimit: number;
  /** The limit's currency; null for a profile saved before limits had one. */
  currency: string | null;
  termsDays: number;
  status: "ACTIVE" | "HOLD" | null; // null = no profile yet
}

/** All companies for the shop with their credit profile (if any). */
export async function listCompaniesWithCredit(shopDomain: string): Promise<CompanyCreditRow[]> {
  const companies = await prisma.company.findMany({
    where: { shop: { shopifyDomain: shopDomain } },
    include: { creditProfile: true },
    orderBy: { name: "asc" },
  });
  return companies.map((c) => ({
    id: c.id,
    name: c.name,
    creditLimit: c.creditProfile ? Number(c.creditProfile.creditLimit) : 0,
    currency: c.creditProfile?.currency ?? null,
    termsDays: c.creditProfile?.termsDays ?? 30,
    status: c.creditProfile?.status ?? null,
  }));
}

/** Confirm a company belongs to the shop (ownership guard for credit actions). */
export async function companyBelongsToShop(companyId: string, shopDomain: string): Promise<boolean> {
  const found = await prisma.company.findFirst({
    where: { id: companyId, shop: { shopifyDomain: shopDomain } },
    select: { id: true },
  });
  return found !== null;
}

export interface CreditProfileInput {
  creditLimit: number;
  /** ISO 4217 code of the limit, e.g. "USD". */
  currency: string;
  termsDays: number;
  status: "ACTIVE" | "HOLD";
}

/** Pure validation for the credit-profile form. */
export function validateCreditProfile(input: {
  creditLimit: number;
  currency: string;
  termsDays: number;
  status: string;
}): { ok: true; value: CreditProfileInput } | { ok: false; error: string } {
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "Choose the credit limit’s currency." };
  if (!Number.isFinite(input.creditLimit) || input.creditLimit < 0) {
    return { ok: false, error: "Credit limit must be zero or more (0 means no limit)." };
  }
  if (!TERM_OPTIONS.includes(input.termsDays as TermDays)) {
    return { ok: false, error: "Choose a term of 7, 15, 30, 45, 60, or 90 days." };
  }
  if (input.status !== "ACTIVE" && input.status !== "HOLD") {
    return { ok: false, error: "Status must be active or hold." };
  }
  return { ok: true, value: { creditLimit: input.creditLimit, currency, termsDays: input.termsDays, status: input.status } };
}

export async function upsertCreditProfile(
  companyId: string,
  input: CreditProfileInput,
): Promise<CreditProfile> {
  return prisma.creditProfile.upsert({
    where: { companyId },
    create: {
      companyId,
      creditLimit: input.creditLimit.toFixed(4),
      currency: input.currency,
      termsDays: input.termsDays,
      status: input.status,
    },
    update: {
      creditLimit: input.creditLimit.toFixed(4),
      currency: input.currency,
      termsDays: input.termsDays,
      status: input.status,
    },
  });
}
