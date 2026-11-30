import { describe, it, expect } from "vitest";
import {
  agingBucket,
  daysOverdue,
  bucketInvoicesByCurrency,
} from "./aging";

const NOW = new Date("2026-07-27T12:00:00Z");
const d = (iso: string) => new Date(iso);

describe("daysOverdue", () => {
  it("is negative before due, 0 on due day, positive after", () => {
    expect(daysOverdue(d("2026-07-30T12:00:00Z"), NOW)).toBe(-3);
    expect(daysOverdue(d("2026-07-27T12:00:00Z"), NOW)).toBe(0);
    expect(daysOverdue(d("2026-07-20T12:00:00Z"), NOW)).toBe(7);
  });
});

describe("agingBucket", () => {
  it("bins by how overdue an invoice is", () => {
    expect(agingBucket(d("2026-08-10"), NOW)).toBe("current"); // not due
    expect(agingBucket(d("2026-07-27T12:00:00Z"), NOW)).toBe("current"); // due today
    expect(agingBucket(d("2026-07-15"), NOW)).toBe("1-30");
    expect(agingBucket(d("2026-06-01"), NOW)).toBe("31-60");
    expect(agingBucket(d("2026-04-01"), NOW)).toBe("60+");
  });

  it("uses inclusive 30 and 60 day edges", () => {
    // exactly 30 days overdue → still 1-30
    expect(agingBucket(new Date(NOW.getTime() - 30 * 86400000), NOW)).toBe("1-30");
    // 31 days → 31-60
    expect(agingBucket(new Date(NOW.getTime() - 31 * 86400000), NOW)).toBe("31-60");
    // 61 days → 60+
    expect(agingBucket(new Date(NOW.getTime() - 61 * 86400000), NOW)).toBe("60+");
  });
});

describe("bucketInvoicesByCurrency", () => {
  it("sums OPEN/OVERDUE amounts into buckets and ignores PAID/VOID", () => {
    const [usd] = bucketInvoicesByCurrency(
      [
        { amount: "100", currency: "USD", dueDate: d("2026-08-10"), status: "OPEN" }, // current
        { amount: "50", currency: "USD", dueDate: d("2026-07-15"), status: "OVERDUE" }, // 1-30
        { amount: "999", currency: "USD", dueDate: d("2026-07-01"), status: "PAID" }, // ignored
        { amount: "200", currency: "USD", dueDate: d("2026-06-01"), status: "OPEN" }, // 31-60
      ],
      NOW,
    );
    expect(usd).toEqual({ currencyCode: "USD", buckets: { current: "100", "1-30": "50", "31-60": "200", "60+": "0" }, total: "350" });
  });

  it("keeps each currency apart: no bucket or total adds USD to CAD", () => {
    const rows = bucketInvoicesByCurrency(
      [
        { amount: "1000.0000", currency: "USD", dueDate: d("2026-08-10"), status: "OPEN" },
        { amount: "1000.0000", currency: "CAD", dueDate: d("2026-08-10"), status: "OPEN" },
        { amount: "25.5000", currency: "CAD", dueDate: d("2026-04-01"), status: "OVERDUE" },
      ],
      NOW,
    );
    expect(rows.map((r) => [r.currencyCode, r.total, r.buckets.current, r.buckets["60+"]])).toEqual([
      ["CAD", "1025.5000", "1000.0000", "25.5000"],
      ["USD", "1000.0000", "1000.0000", "0"],
    ]);
  });

  it("adds exactly, without float drift", () => {
    const [t] = bucketInvoicesByCurrency(
      [
        { amount: "0.1", currency: "USD", dueDate: "2026-12-31", status: "OPEN" },
        { amount: "0.2", currency: "USD", dueDate: "2026-12-31", status: "OPEN" },
      ],
      "2026-01-01",
    );
    expect(t.buckets.current).toBe("0.3");
    expect(t.total).toBe("0.3");
  });
});
