import { describe, expect, it } from "vitest";
import { monthlyResetDate, proposalChanges, readPostedProposal, readPostedUndo, readProposal } from "./setup-assistant";

const current = { quoteButtonOn: false, quoteButtonLabel: "Request a Quote", quoteExpiryDays: 14 };

describe("reading Claude's proposal", () => {
  it("keeps only the closed list of changes, with what each needs", () => {
    expect(readProposal({ action: "quote_expiry", summary: "30 days", days: 30 })).toEqual({ kind: "quote_expiry", summary: "30 days", days: 30 });
    expect(readProposal({ action: "quote_expiry", summary: "x", days: 400 })).toBeNull();
    expect(readProposal({ action: "price_rule", summary: "x", audience: "logged_out", hide_price: true })).toMatchObject({ kind: "price_rule", scope: "LOGGED_OUT", target: null, ctaLabel: "Request a Quote" });
    expect(readProposal({ action: "price_rule", summary: "x", audience: "collection", hide_price: true })).toBeNull(); // no name
    expect(readProposal({ action: "price_rule", summary: "x", audience: "everyone" })).toBeNull(); // hides nothing
    expect(readProposal({ action: "quote_button", summary: "x" })).toBeNull(); // changes nothing
    expect(readProposal({ action: "approve_quote", summary: "x" })).toBeNull();
    expect(readProposal({ action: "ask", summary: "Which collection?" })).toEqual({ kind: "ask", summary: "Which collection?" });
    expect(readProposal({ action: "unsupported", summary: "" })).toBeNull();
  });

  it("shows the exact settings, from and to", () => {
    expect(proposalChanges({ kind: "quote_button", summary: "", enabled: true, label: "Get pricing" }, current)).toEqual([
      { setting: "Request a Quote button", from: "Off", to: "On" },
      { setting: "Button label", from: "Request a Quote", to: "Get pricing" },
    ]);
    expect(proposalChanges({ kind: "quote_expiry", summary: "", days: 30 }, current)).toEqual([{ setting: "New quotes stay open for", from: "14 days", to: "30 days" }]);
    const rule = readProposal({ action: "price_rule", summary: "x", audience: "collection", target: "wholesale", hide_price: true, hide_add_to_cart: true })!;
    expect(proposalChanges({ ...rule, targetTitle: "Wholesale" } as never, current).map((c) => c.to)).toEqual(["Anyone in the collection “Wholesale”", "Price and Add to cart", "Request a Quote"]);
    expect(proposalChanges({ kind: "ask", summary: "?" }, current)).toEqual([]);
  });
});

describe("what the browser posts back", () => {
  it("rebuilds a proposal field by field and refuses forged ones", () => {
    expect(readPostedProposal({ kind: "price_rule", scope: "PRODUCT", targetId: "gid://shopify/Product/9", hidePrice: true, ctaLabel: "Ask us" })).toMatchObject({ scope: "PRODUCT", targetId: "gid://shopify/Product/9", ctaLabel: "Ask us" });
    expect(readPostedProposal({ kind: "price_rule", scope: "PRODUCT", targetId: "gid://shopify/Collection/9", hidePrice: true })).toBeNull();
    expect(readPostedProposal({ kind: "price_rule", scope: "ADMIN", hidePrice: true })).toBeNull();
    expect(readPostedProposal({ kind: "ask", summary: "?" })).toBeNull(); // nothing to apply
    expect(readPostedProposal({ kind: "quote_expiry", days: 0 })).toBeNull();
    expect(readPostedProposal("junk")).toBeNull();
  });
  it("accepts only the undo shapes Apply returns", () => {
    expect(readPostedUndo({ kind: "quote_expiry", days: 14 })).toEqual({ kind: "quote_expiry", days: 14 });
    expect(readPostedUndo({ kind: "price_rule", ruleId: "cmx3abcdef0001" })).toEqual({ kind: "price_rule", ruleId: "cmx3abcdef0001" });
    expect(readPostedUndo({ kind: "price_rule", ruleId: "'; DROP" })).toBeNull();
    expect(readPostedUndo({ kind: "billing" })).toBeNull();
  });
  it("the monthly limit resets on the 1st (UTC)", () => {
    expect(monthlyResetDate(new Date("2026-11-30T23:00:00Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});
