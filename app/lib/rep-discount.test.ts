import { describe, expect, it } from "vitest";
import {
  cleanPercent,
  decidedPercent,
  parseDiscountCap,
  parseRepDiscount,
  repDiscountHelp,
  repDiscountLabel,
  repDiscountState,
  repQuoteDiscount,
} from "./rep-discount";
import { sendBlockedReason } from "./quote-adjustments";

describe("rep discount rules", () => {
  it("reads the rep's discount: empty or 0 is none, 0.01–100 with 2 decimals", () => {
    expect(parseRepDiscount("")).toEqual({ ok: true, pct: null });
    expect(parseRepDiscount("0")).toEqual({ ok: true, pct: null });
    expect(parseRepDiscount(" 7.50 % ")).toEqual({ ok: true, pct: "7.5" });
    expect(parseRepDiscount("100")).toEqual({ ok: true, pct: "100" });
    for (const bad of ["100.01", "-5", "abc", "5.123", "1e2"]) expect(parseRepDiscount(bad).ok).toBe(false);
  });

  it("reads the owner's cap; blank means 0 (every discount needs approval)", () => {
    expect(parseDiscountCap("")).toEqual({ ok: true, pct: "0" });
    expect(parseDiscountCap("12.50")).toEqual({ ok: true, pct: "12.5" });
    expect(parseDiscountCap("101").ok).toBe(false);
  });

  it("applies within the cap (inclusive) and holds anything above it, comparing exactly", () => {
    expect(repDiscountState("10", "10.00")).toBe("WITHIN_CAP");
    expect(repDiscountState("10.01", "10")).toBe("PENDING");
    expect(repDiscountState("0.1", "0.10")).toBe("WITHIN_CAP");
    expect(repDiscountState("5", "0")).toBe("PENDING");
  });

  it("turns the owner's decision into what goes on the quote", () => {
    expect(decidedPercent("approve", "15", "10")).toEqual({ state: "APPROVED", pct: "15" });
    expect(decidedPercent("cap", "15", "10")).toEqual({ state: "CAPPED", pct: "10" });
    expect(decidedPercent("cap", "15", "0")).toEqual({ state: "REMOVED", pct: null });
    expect(decidedPercent("remove", "15", "10")).toEqual({ state: "REMOVED", pct: null });
  });

  it("puts a percentage discount on the quote for Shopify to apply", () => {
    expect(repQuoteDiscount("7.50", "Riley")).toEqual({ valueType: "PERCENTAGE", value: "7.5", title: "Discount from Riley" });
    expect(cleanPercent("10.00")).toBe("10");
  });

  it("tells the rep where their discount stands, and what the limit means", () => {
    expect(repDiscountLabel("PENDING", "15.00")).toBe("15% discount waiting for approval");
    expect(repDiscountLabel("CAPPED", "15")).toBe("You asked for 15%; cut to your limit");
    expect(repDiscountLabel(null, "15")).toBeNull();
    expect(repDiscountHelp("0")).toMatch(/needs the store owner’s approval/);
    expect(repDiscountHelp("10.00")).toBe("Up to 10% is applied right away. More needs the store owner’s approval.");
  });

  it("blocks sending while a rep discount waits for the owner", () => {
    const future = new Date(Date.now() + 86_400_000);
    expect(sendBlockedReason({ status: "SUBMITTED", expiresAt: future, repDiscountState: "PENDING" })).toMatch(/rep’s discount/);
    expect(sendBlockedReason({ status: "SUBMITTED", expiresAt: future, repDiscountState: "APPROVED" })).toBeNull();
  });
});

describe("rep discount on the quote timeline", async () => {
  const { buildTimeline } = await import("./quote-timeline");
  it("says what the rep asked for and what the owner decided", () => {
    const rows = buildTimeline(
      [
        { type: "REP_DISCOUNT_REQUESTED", createdAt: "2026-11-30T10:00:00Z", payload: { pct: "15", state: "PENDING" } },
        { type: "REP_DISCOUNT_DECIDED", createdAt: "2026-11-30T11:00:00Z", payload: { requested: "15", applied: "10", state: "CAPPED" } },
      ],
      [],
    );
    expect(rows.map((r) => r.text)).toEqual(["Rep’s 15% discount cut to 10%", "Rep asked for a 15% discount, above their limit"]);
  });
});
