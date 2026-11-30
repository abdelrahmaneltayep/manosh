import { afterAll, beforeEach, describe, it, expect } from "vitest";
import prisma from "../db.server";
import { evaluateCredit, creditBlockMessage, outstandingForCompany, validateCreditProfile, type CreditCheckInput } from "./credit.server";

const usd = (amount: string) => ({ amount, currencyCode: "USD" });
const cad = (amount: string) => ({ amount, currencyCode: "CAD" });
const check = (over: Partial<CreditCheckInput>) =>
  evaluateCredit({ status: "ACTIVE", creditLimit: "5000", limitCurrency: "USD", outstanding: [], newOrder: usd("0"), ...over });

describe("evaluateCredit (one currency: unchanged behaviour)", () => {
  it("blocks a company on hold regardless of numbers", () => {
    const d = check({ status: "HOLD", outstanding: [usd("0")], newOrder: usd("1") });
    expect(d).toEqual({ allowed: false, reason: "on-hold" });
  });

  it("allows when no limit is set (0 = unlimited), whatever the currencies", () => {
    expect(check({ creditLimit: "0", outstanding: [usd("99999"), cad("5")], newOrder: usd("99999") }).allowed).toBe(true);
  });

  it("allows when projected total is within the limit", () => {
    expect(check({ outstanding: [usd("2000")], newOrder: usd("1000") }).allowed).toBe(true);
  });

  it("blocks when outstanding + new order exceeds the limit", () => {
    const d = check({ creditLimit: "5000.0000", outstanding: [usd("4500")], newOrder: usd("1000") });
    expect(d).toEqual({ allowed: false, reason: "over-limit", currencyCode: "USD", outstanding: "4500", limit: "5000.0000", projected: "5500" });
  });

  it("allows exactly at the limit (not a breach)", () => {
    expect(check({ outstanding: [usd("4000")], newOrder: usd("1000") }).allowed).toBe(true);
  });

  it("compares exactly, never with float drift", () => {
    expect(check({ creditLimit: "0.3", outstanding: [usd("0.1")], newOrder: usd("0.2") }).allowed).toBe(true);
    expect(check({ creditLimit: "0.3", outstanding: [usd("0.1")], newOrder: usd("0.2001") }).allowed).toBe(false);
  });

  it("a limit saved before limits had a currency is in the one currency the company is invoiced in", () => {
    expect(check({ limitCurrency: null, outstanding: [cad("4000")], newOrder: cad("1000") }).allowed).toBe(true);
    expect(check({ limitCurrency: null, outstanding: [cad("4500")], newOrder: cad("1000") }).reason).toBe("over-limit");
  });
});

describe("evaluateCredit across currencies", () => {
  it("refuses to compare an invoice in another currency with the limit", () => {
    const d = check({ outstanding: [usd("1000"), cad("1000")], newOrder: usd("10") });
    expect(d).toEqual({ allowed: false, reason: "mixed-currency", limitCurrency: "USD", currencies: ["CAD", "USD"] });
  });

  it("refuses a new order in another currency than the limit", () => {
    expect(check({ outstanding: [usd("10")], newOrder: cad("10") }).reason).toBe("mixed-currency");
    expect(check({ outstanding: [], newOrder: cad("10") }).reason).toBe("mixed-currency");
  });

  it("refuses when a limit with no currency meets two currencies", () => {
    expect(check({ limitCurrency: null, outstanding: [usd("1"), cad("1")], newOrder: usd("1") })).toMatchObject({ reason: "mixed-currency", limitCurrency: null });
  });

  it("ignores a zero balance in another currency", () => {
    expect(check({ outstanding: [usd("10"), cad("0")], newOrder: usd("10") }).allowed).toBe(true);
  });
});

describe("creditBlockMessage", () => {
  it("is null when allowed", () => {
    expect(creditBlockMessage({ allowed: true, reason: "ok" })).toBeNull();
  });
  it("explains an over-limit block with the currency", () => {
    const msg = creditBlockMessage({ allowed: false, reason: "over-limit", currencyCode: "USD", outstanding: "4500", limit: "5000", projected: "5500" });
    expect(msg).toContain("over its credit limit");
    expect(msg).toContain("$5,500.00");
  });
  it("explains a mixed-currency stop and the override", () => {
    expect(creditBlockMessage({ allowed: false, reason: "mixed-currency", limitCurrency: "USD", currencies: ["CAD", "USD"] })).toBe(
      "This company has invoices or an order in more than one currency (CAD, USD), so Mannon can’t check the credit limit in USD. Review it and override with a reason.",
    );
  });
});

describe("validateCreditProfile", () => {
  it("accepts a valid profile and normalises the currency", () => {
    expect(validateCreditProfile({ creditLimit: 5000, currency: "usd", termsDays: 30, status: "ACTIVE" })).toEqual({
      ok: true,
      value: { creditLimit: 5000, currency: "USD", termsDays: 30, status: "ACTIVE" },
    });
  });
  it("requires a currency", () => {
    expect(validateCreditProfile({ creditLimit: 5000, currency: "", termsDays: 30, status: "ACTIVE" }).ok).toBe(false);
  });
  it("rejects a non-standard term", () => {
    expect(validateCreditProfile({ creditLimit: 5000, currency: "USD", termsDays: 20, status: "ACTIVE" }).ok).toBe(false);
  });
  it("rejects a negative limit", () => {
    expect(validateCreditProfile({ creditLimit: -1, currency: "USD", termsDays: 30, status: "ACTIVE" }).ok).toBe(false);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("outstandingForCompany", () => {
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("gives one total per currency, never one sum", async () => {
    const shop = await prisma.shop.create({ data: { shopifyDomain: "credit-fx.myshopify.com" } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/7", name: "FX Co." } });
    const due = new Date(Date.now() + 86_400_000);
    for (const [amount, currency, status] of [
      ["1000", "USD", "OPEN"],
      ["1000", "CAD", "OVERDUE"],
      ["0.1", "USD", "OPEN"],
      ["500", "USD", "PAID"],
    ] as const) {
      await prisma.invoice.create({ data: { companyId: company.id, amount, currency, status, dueDate: due } });
    }
    const totals = await outstandingForCompany(company.id);
    expect(totals.sort((a, b) => a.currencyCode.localeCompare(b.currencyCode))).toEqual([
      { amount: "1000", currencyCode: "CAD" },
      { amount: "1000.1", currencyCode: "USD" },
    ]);
  });
});
