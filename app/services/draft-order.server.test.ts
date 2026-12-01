import { describe, it, expect } from "vitest";
import {
  DraftOrderError,
  buildDraftOrderInput,
  calculateDraftOrder,
  createDraftOrder,
  mapCalculatedTotals,
  mapCreatedDraftOrder,
  type AdminGraphqlClient,
  paymentSchedulesFor,
  rejectsPresentmentCurrency,
} from "./draft-order.server";

describe("buildDraftOrderInput (pure)", () => {
  it("builds purchasingEntity (company + location + contact) and priceOverride lines", () => {
    const input = buildDraftOrderInput({
      currencyCode: "USD",
      poReference: "PO-42",
      purchasingEntity: {
        companyId: "gid://shopify/Company/1",
        companyLocationId: "gid://shopify/CompanyLocation/2",
        companyContactId: "gid://shopify/CompanyContact/3",
      },
      lines: [{ variantId: "gid://v/1", quantity: 4, price: "8.75" }],
    });

    expect(input.purchasingEntity!.purchasingCompany).toEqual({
      companyId: "gid://shopify/Company/1",
      companyLocationId: "gid://shopify/CompanyLocation/2",
      companyContactId: "gid://shopify/CompanyContact/3",
    });
    expect(input.lineItems).toEqual([
      {
        variantId: "gid://v/1",
        quantity: 4,
        priceOverride: { amount: "8.75", currencyCode: "USD" },
      },
    ]);
    expect(input.poNumber).toBe("PO-42");
  });

  it("omits contact, PO, and payment terms when absent", () => {
    const input = buildDraftOrderInput({
      currencyCode: "USD",
      purchasingEntity: {
        companyId: "c",
        companyLocationId: "l",
        companyContactId: null,
      },
      lines: [{ variantId: "v", quantity: 1, price: "1.00" }],
    });
    expect(input.purchasingEntity!.purchasingCompany.companyContactId).toBeUndefined();
    expect(input.poNumber).toBeUndefined();
    expect(input.paymentTerms).toBeUndefined();
  });

  it("attaches a native payment terms template when provided", () => {
    const input = buildDraftOrderInput({
      currencyCode: "USD",
      paymentTermsTemplateId: "gid://shopify/PaymentTermsTemplate/7",
      purchasingEntity: { companyId: "c", companyLocationId: "l", companyContactId: null },
      lines: [{ variantId: "v", quantity: 1, price: "1.00" }],
    });
    expect(input.paymentTerms).toEqual({
      paymentTermsTemplateId: "gid://shopify/PaymentTermsTemplate/7",
    });
  });
});

const totalsPayload = (id?: string) => ({
  ...(id ? { id } : {}),
  subtotalPriceSet: { shopMoney: { amount: "190.00", currencyCode: "USD" } },
  totalTaxSet: { shopMoney: { amount: "15.20", currencyCode: "USD" } },
  totalPriceSet: { shopMoney: { amount: "205.20", currencyCode: "USD" } },
});

describe("mapCalculatedTotals / mapCreatedDraftOrder (pure)", () => {
  it("maps calculated totals", () => {
    expect(
      mapCalculatedTotals({ calculatedDraftOrder: totalsPayload(), userErrors: [] }),
    ).toEqual({ subtotal: "190.00", totalTax: "15.20", total: "205.20", currencyCode: "USD" });
  });

  it("maps a created draft order id + totals", () => {
    const result = mapCreatedDraftOrder({
      draftOrder: totalsPayload("gid://shopify/DraftOrder/9"),
      userErrors: [],
    });
    expect(result.id).toBe("gid://shopify/DraftOrder/9");
    expect(result.totals.total).toBe("205.20");
  });

  it("throws on userErrors", () => {
    expect(() =>
      mapCalculatedTotals({ userErrors: [{ message: "bad input" }] }),
    ).toThrow(DraftOrderError);
    expect(() =>
      mapCreatedDraftOrder({ userErrors: [{ message: "nope" }] }),
    ).toThrow(DraftOrderError);
  });

  it("throws when no order is returned", () => {
    expect(() => mapCalculatedTotals({})).toThrow(DraftOrderError);
    expect(() => mapCreatedDraftOrder({})).toThrow(DraftOrderError);
  });
});

function mockAdmin(byMutation: Record<string, unknown>): AdminGraphqlClient & {
  calls: Array<{ query: string; variables: unknown }>;
} {
  const calls: Array<{ query: string; variables: unknown }> = [];
  return {
    calls,
    graphql: async (query, options) => {
      calls.push({ query, variables: options?.variables });
      const key = query.includes("draftOrderCalculate")
        ? "draftOrderCalculate"
        : "draftOrderCreate";
      return { json: async () => ({ data: { [key]: byMutation[key] } }) };
    },
  };
}

describe("calculateDraftOrder / createDraftOrder (mocked admin)", () => {
  const input = buildDraftOrderInput({
    currencyCode: "USD",
    purchasingEntity: { companyId: "c", companyLocationId: "l", companyContactId: null },
    lines: [{ variantId: "v", quantity: 1, price: "1.00" }],
  });

  it("calculates via the admin client", async () => {
    const admin = mockAdmin({
      draftOrderCalculate: { calculatedDraftOrder: totalsPayload(), userErrors: [] },
    });
    const totals = await calculateDraftOrder(admin, input);
    expect(totals.total).toBe("205.20");
    expect(admin.calls[0].variables).toEqual({ input });
  });

  it("creates via the admin client", async () => {
    const admin = mockAdmin({
      draftOrderCreate: {
        draftOrder: totalsPayload("gid://shopify/DraftOrder/1"),
        userErrors: [],
      },
    });
    const created = await createDraftOrder(admin, input);
    expect(created.id).toBe("gid://shopify/DraftOrder/1");
  });

  it("surfaces Shopify userErrors as a DraftOrderError", async () => {
    const admin = mockAdmin({
      draftOrderCreate: { draftOrder: null, userErrors: [{ message: "Company location required" }] },
    });
    await expect(createDraftOrder(admin, input)).rejects.toBeInstanceOf(DraftOrderError);
  });
});

// Live QA TC6: Shopify rejected NET terms sent as a bare template id ("An
// issue date is required with net payment terms"). The schedule now travels
// with the template.
describe("paymentSchedulesFor + buildDraftOrderInput with terms", () => {
  const now = new Date("2026-11-02T08:00:00.000Z");
  const entity = { companyId: "gid://shopify/Company/1", companyLocationId: "gid://shopify/CompanyLocation/1", companyContactId: "gid://shopify/CompanyContact/1" };
  const line = { variantId: "gid://shopify/ProductVariant/1", quantity: 1, price: "10.00" };

  it("NET terms carry an issue date", () => {
    expect(paymentSchedulesFor({ paymentTermsType: "NET", dueInDays: 30 }, now)).toEqual({ paymentSchedules: [{ issuedAt: "2026-11-02T08:00:00.000Z" }] });
    const input = buildDraftOrderInput({ currencyCode: "USD", purchasingEntity: entity, lines: [line], paymentTermsTemplateId: "gid://shopify/PaymentTermsTemplate/3", paymentTerm: { paymentTermsType: "NET", dueInDays: 30 }, now });
    expect(input.paymentTerms).toEqual({ paymentTermsTemplateId: "gid://shopify/PaymentTermsTemplate/3", paymentSchedules: [{ issuedAt: "2026-11-02T08:00:00.000Z" }] });
  });

  it("FIXED terms carry a due date from dueInDays, and refuse without one", () => {
    expect(paymentSchedulesFor({ paymentTermsType: "FIXED", dueInDays: 10 }, now)).toEqual({ paymentSchedules: [{ dueAt: "2026-11-12T08:00:00.000Z" }] });
    expect(() => paymentSchedulesFor({ paymentTermsType: "FIXED", dueInDays: null }, now)).toThrow(DraftOrderError);
  });

  it("on-receipt and on-fulfillment terms send only the template id", () => {
    expect(paymentSchedulesFor({ paymentTermsType: "RECEIPT", dueInDays: null }, now)).toEqual({});
    expect(paymentSchedulesFor({ paymentTermsType: "FULFILLMENT", dueInDays: null }, now)).toEqual({});
    expect(paymentSchedulesFor(null, now)).toEqual({});
  });
});

describe("currency: agreed presentment currency and charged totals", () => {
  const base = {
    currencyCode: "USD",
    purchasingEntity: {
      companyId: "gid://shopify/Company/1",
      companyLocationId: "gid://shopify/CompanyLocation/2",
      companyContactId: "gid://shopify/CompanyContact/3",
    },
    lines: [{ variantId: "gid://v/1", quantity: 12, price: "949.95" }],
  };
  const money = (amount: string, currencyCode: string) => ({ amount, currencyCode });

  it("asks Shopify to present the draft in the agreed (override) currency", () => {
    expect(buildDraftOrderInput(base).presentmentCurrencyCode).toBe("USD");
  });

  it("snapshots presentment money (what is charged), not the shop-money estimate", () => {
    const totals = mapCalculatedTotals({
      calculatedDraftOrder: {
        subtotalPriceSet: { shopMoney: money("16993.86", "USD"), presentmentMoney: money("23736.00", "CAD") },
        totalTaxSet: { shopMoney: money("0.00", "USD"), presentmentMoney: money("0.00", "CAD") },
        totalPriceSet: { shopMoney: money("16993.86", "USD"), presentmentMoney: money("23736.00", "CAD") },
      },
      userErrors: [],
    });
    expect(totals).toEqual({ subtotal: "23736.00", totalTax: "0.00", total: "23736.00", currencyCode: "CAD" });
  });

  it("falls back to shop money when Shopify returns no presentment money", () => {
    const totals = mapCalculatedTotals({
      calculatedDraftOrder: { totalPriceSet: { shopMoney: money("11399.40", "USD") } },
      userErrors: [],
    });
    expect(totals).toMatchObject({ total: "11399.40", currencyCode: "USD" });
  });

  it("recognises a refused presentment currency, and nothing else", () => {
    expect(rejectsPresentmentCurrency([{ field: ["presentmentCurrencyCode"], message: "is not supported" }])).toBe(true);
    expect(rejectsPresentmentCurrency([{ field: null, message: "Presentment currency USD is not enabled for this market" }])).toBe(true);
    expect(rejectsPresentmentCurrency([{ field: ["lineItems"], message: "Add at least 1 product" }])).toBe(false);
    expect(rejectsPresentmentCurrency(undefined)).toBe(false);
  });

  function recordingAdmin(responses: unknown[]) {
    const inputs: Array<Record<string, unknown>> = [];
    const admin: AdminGraphqlClient = {
      graphql: async (_query, options) => {
        inputs.push(options?.variables?.input as Record<string, unknown>);
        const next = responses.shift();
        return { json: async () => next };
      },
    };
    return { admin, inputs };
  }
  const calculated = (currency: string) => ({
    data: {
      draftOrderCalculate: {
        calculatedDraftOrder: { totalPriceSet: { shopMoney: money("1.00", "USD"), presentmentMoney: money("1.00", currency) } },
        userErrors: [],
      },
    },
  });

  it("retries once without the presentment currency when Shopify refuses it", async () => {
    const { admin, inputs } = recordingAdmin([
      { data: { draftOrderCalculate: { calculatedDraftOrder: null, userErrors: [{ field: ["presentmentCurrencyCode"], message: "not supported" }] } } },
      calculated("CAD"),
    ]);
    const totals = await calculateDraftOrder(admin, buildDraftOrderInput(base));
    expect(inputs).toHaveLength(2);
    expect(inputs[0].presentmentCurrencyCode).toBe("USD");
    expect(inputs[1]).not.toHaveProperty("presentmentCurrencyCode");
    expect(totals.currencyCode).toBe("CAD");
  });

  it("does not retry other userErrors", async () => {
    const { admin, inputs } = recordingAdmin([
      { data: { draftOrderCalculate: { calculatedDraftOrder: null, userErrors: [{ field: ["lineItems"], message: "Add at least 1 product" }] } } },
    ]);
    await expect(calculateDraftOrder(admin, buildDraftOrderInput(base))).rejects.toBeInstanceOf(DraftOrderError);
    expect(inputs).toHaveLength(1);
  });
});
