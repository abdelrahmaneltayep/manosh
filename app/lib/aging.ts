// Client-safe, pure aging + credit-bucket logic. Kept out of *.server so the
// aging dashboard can render buckets without pulling Prisma into the client
// bundle. Amounts are the stored invoice snapshots, added exactly per currency.
import { addDecimal } from "./decimal";

export type AgingBucket = "current" | "1-30" | "31-60" | "60+";

export const AGING_BUCKETS: AgingBucket[] = ["current", "1-30", "31-60", "60+"];

export const AGING_LABELS: Record<AgingBucket, string> = {
  current: "Current",
  "1-30": "1–30 days",
  "31-60": "31–60 days",
  "60+": "60+ days",
};

/**
 * Money is added in whole ten-thousandths (the DB stores amounts to 4 places),
 * so sums and comparisons are exact integer arithmetic, never float drift
 * like 0.1 + 0.2 = 0.30000000000000004. Only the final total becomes a number.
 */
export function toMoneyUnits(amount: number | string): number {
  return Math.round(Number(amount) * 10_000);
}

export function fromMoneyUnits(units: number): number {
  return units / 10_000;
}

/** Exact sum of money amounts. Pure. */
export function sumMoney(amounts: Array<number | string>): number {
  return fromMoneyUnits(amounts.reduce<number>((u, a) => u + toMoneyUnits(a), 0));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days `now` is past `dueDate` (negative/zero when not yet due). */
export function daysOverdue(dueDate: Date | string, now: Date | string): number {
  const due = new Date(dueDate).getTime();
  const at = new Date(now).getTime();
  return Math.floor((at - due) / DAY_MS);
}

/** Which aging bucket an invoice falls in, by how overdue it is. Pure. */
export function agingBucket(dueDate: Date | string, now: Date | string): AgingBucket {
  const d = daysOverdue(dueDate, now);
  if (d <= 0) return "current";
  if (d <= 30) return "1-30";
  if (d <= 60) return "31-60";
  return "60+";
}

export interface AgingInvoice {
  /** The stored invoice amount, as a decimal string (or number from a test). */
  amount: string | number;
  currency: string;
  dueDate: Date | string;
  status: string; // OPEN | OVERDUE | PAID | VOID
}

/** Outstanding money in one currency: the four buckets and their total, as exact decimal strings. */
export interface CurrencyAging {
  currencyCode: string;
  buckets: Record<AgingBucket, string>;
  total: string;
}

/**
 * Bucket outstanding (OPEN/OVERDUE) invoices by age, one set of buckets per
 * currency. Amounts in different currencies are never added together, and
 * nothing is converted. Ordered by currency code (amounts in different
 * currencies aren't compared, even to sort). Pure.
 */
export function bucketInvoicesByCurrency(invoices: AgingInvoice[], now: Date | string): CurrencyAging[] {
  const byCurrency = new Map<string, CurrencyAging>();
  for (const inv of invoices) {
    if (inv.status !== "OPEN" && inv.status !== "OVERDUE") continue;
    const code = inv.currency || "USD";
    const row = byCurrency.get(code) ?? { currencyCode: code, buckets: { current: "0", "1-30": "0", "31-60": "0", "60+": "0" }, total: "0" };
    const amount = String(inv.amount);
    const b = agingBucket(inv.dueDate, now);
    row.buckets[b] = addDecimal(row.buckets[b], amount);
    row.total = addDecimal(row.total, amount);
    byCurrency.set(code, row);
  }
  return [...byCurrency.values()].sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));
}
