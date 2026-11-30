import { describe, expect, it } from "vitest";
import { integrationRows, type IntegrationInput } from "./integrations";

const base: IntegrationInput = { plan: "free", flags: { erp: true, accounting: true, email: true, zapier: true }, emailConnected: false, claudeEnabled: true, accounting: null, erp: null, zapierKeys: 0 };

describe("Settings › Integrations rows", () => {
  it("one row per integration, each with its plan", () => {
    const rows = integrationRows(base);
    expect(rows.map((r) => [r.id, r.planLabel, r.status])).toEqual([
      ["email", "Every plan", "Not connected"],
      ["claude", "Growth", "Needs a plan"],
      ["accounting", "Scale", "Needs a plan"],
      ["zapier", "Scale", "Needs a plan"],
      ["erp", "Scale", "Needs a plan"],
    ]);
  });

  it("shows what is connected on a plan that includes it", () => {
    const rows = integrationRows({ ...base, plan: "scale", emailConnected: true, accounting: { provider: "XERO", status: "CONNECTED" }, erp: { kind: "WEBHOOK", status: "CONNECTED" }, zapierKeys: 1 });
    expect(rows.map((r) => r.status)).toEqual(["Connected", "On", "Connected", "Connected", "Connected"]);
    expect(rows.find((r) => r.id === "accounting")?.name).toBe("Accounting (Xero)");
  });

  it("a connection kept after a downgrade reads Paused", () => {
    const rows = integrationRows({ ...base, plan: "growth", erp: { kind: "WEBHOOK", status: "CONNECTED" } });
    expect(rows.find((r) => r.id === "erp")).toMatchObject({ status: "Paused", tone: "warning", action: { content: "Manage" } });
  });

  it("leaves out Zapier while it's switched off (for now)", () => {
    expect(integrationRows({ ...base, flags: { ...base.flags, zapier: false } }).map((r) => r.id)).toEqual(["email", "claude", "accounting", "erp"]);
  });

  it("Zapier keys kept below Scale read Paused", () => {
    expect(integrationRows({ ...base, plan: "growth", zapierKeys: 2 }).find((r) => r.id === "zapier")).toMatchObject({ status: "Paused", tone: "warning", action: { content: "Manage", url: "/app/zapier" } });
  });

  it("leaves out Email while email sending is switched off (for now)", () => {
    expect(integrationRows({ ...base, flags: { ...base.flags, email: false } }).map((r) => r.id)).toEqual(["claude", "accounting", "zapier", "erp"]);
  });

  it("leaves out integrations switched off in this app", () => {
    expect(integrationRows({ ...base, flags: { erp: false, accounting: false, email: true, zapier: false } }).map((r) => r.id)).toEqual(["email", "claude"]);
  });

  it("adds Payments and Agency rows when they're switched on (slice 11)", () => {
    const rows = integrationRows({ ...base, flags: { ...base.flags, payments: true, agency: true } });
    expect(rows.slice(-2).map((r) => [r.id, r.planLabel, r.status, r.action.url])).toEqual([
      ["payments", "Growth", "Needs a plan", "/app/payments"],
      ["agency", "Scale", "Needs a plan", "/app/agency"],
    ]);
    const scale = integrationRows({ ...base, plan: "scale", flags: { ...base.flags, payments: true, agency: true } });
    expect(scale.slice(-2).map((r) => [r.status, r.action.content])).toEqual([["Available", "Set up"], ["Available", "Set up"]]);
  });
});
