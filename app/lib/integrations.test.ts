import { describe, expect, it } from "vitest";
import { integrationRows, type IntegrationInput } from "./integrations";

const base: IntegrationInput = { plan: "free", flags: { erp: true, accounting: true, email: true }, emailConnected: false, claudeEnabled: true, accounting: null, erp: null };

describe("Settings › Integrations rows", () => {
  it("one row per integration, each with its plan", () => {
    const rows = integrationRows(base);
    expect(rows.map((r) => [r.id, r.planLabel, r.status])).toEqual([
      ["email", "Every plan", "Not connected"],
      ["claude", "Growth", "Needs a plan"],
      ["accounting", "Scale", "Needs a plan"],
      ["erp", "Scale", "Needs a plan"],
    ]);
  });

  it("shows what is connected on a plan that includes it", () => {
    const rows = integrationRows({ ...base, plan: "scale", emailConnected: true, accounting: { provider: "XERO", status: "CONNECTED" }, erp: { kind: "WEBHOOK", status: "CONNECTED" } });
    expect(rows.map((r) => r.status)).toEqual(["Connected", "On", "Connected", "Connected"]);
    expect(rows.find((r) => r.id === "accounting")?.name).toBe("Accounting (Xero)");
  });

  it("a connection kept after a downgrade reads Paused", () => {
    const rows = integrationRows({ ...base, plan: "growth", erp: { kind: "WEBHOOK", status: "CONNECTED" } });
    expect(rows.find((r) => r.id === "erp")).toMatchObject({ status: "Paused", tone: "warning", action: { content: "Manage" } });
  });

  it("leaves out Email while email sending is switched off (for now)", () => {
    expect(integrationRows({ ...base, flags: { ...base.flags, email: false } }).map((r) => r.id)).toEqual(["claude", "accounting", "erp"]);
  });

  it("leaves out integrations switched off in this app", () => {
    expect(integrationRows({ ...base, flags: { erp: false, accounting: false, email: true } }).map((r) => r.id)).toEqual(["email", "claude"]);
  });
});
