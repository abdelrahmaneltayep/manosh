// Settings › Integrations (Phase 4): one row per integration with its status
// and the plan that includes it. Pure and client-safe.
import { featureAvailable, minimumPlanName, type PlanFeature } from "./plan-features";
import type { PlanHandle } from "./billing-v3";

export interface IntegrationInput {
  plan: PlanHandle;
  flags: { erp: boolean; accounting: boolean; email: boolean; zapier: boolean; payments?: boolean; agency?: boolean };
  emailConnected: boolean;
  claudeEnabled: boolean;
  accounting: { provider: string; status: string } | null;
  erp: { kind: string; status: string } | null;
  /** Active Zapier API keys. */
  zapierKeys: number;
}

export interface IntegrationRow {
  id: "email" | "claude" | "accounting" | "erp" | "zapier" | "payments" | "agency";
  name: string;
  what: string;
  /** "Every plan", or the plan that includes it. */
  planLabel: string;
  status: "Connected" | "Not connected" | "On" | "Off" | "Paused" | "Needs a plan" | "Available";
  tone: "success" | "attention" | "warning" | undefined;
  action: { content: string; url: string };
}

function gated(feature: PlanFeature, plan: PlanHandle) {
  return { allowed: featureAvailable(feature, plan), planLabel: minimumPlanName(feature) };
}

export function integrationRows(i: IntegrationInput): IntegrationRow[] {
  const rows: IntegrationRow[] = [];
  // Email (Postmark) is off for now; its row returns with MANNON_FF_EMAIL.
  if (i.flags.email) rows.push(
    {
      id: "email",
      name: "Email (Postmark)",
      what: "Sends quotes, reminders and alerts from your store’s name. Replies go to your store.",
      planLabel: "Every plan",
      status: i.emailConnected ? "Connected" : "Not connected",
      tone: i.emailConnected ? "success" : "attention",
      action: { content: "Notifications", url: "/app/notifications" },
    },
  );
  const claude = gated("draftWithClaude", i.plan);
  rows.push({
    id: "claude",
    name: "Claude",
    what: "Drafts prices, messages and order reads for you to check. Nothing is sent without your click.",
    planLabel: claude.planLabel,
    status: !claude.allowed ? "Needs a plan" : i.claudeEnabled ? "On" : "Off",
    tone: !claude.allowed ? undefined : i.claudeEnabled ? "success" : undefined,
    action: claude.allowed ? { content: "Settings", url: "/app/settings" } : { content: "Compare plans", url: "/app/plans" },
  });
  if (i.flags.accounting) {
    const a = gated("accountingSync", i.plan);
    const paused = Boolean(i.accounting) && !a.allowed;
    rows.push({
      id: "accounting",
      name: i.accounting ? `Accounting (${i.accounting.provider === "XERO" ? "Xero" : "QuickBooks Online"})` : "Accounting (QuickBooks Online or Xero)",
      what: "Sends invoices and payments to your books.",
      planLabel: a.planLabel,
      status: paused ? "Paused" : !a.allowed ? "Needs a plan" : i.accounting?.status === "CONNECTED" ? "Connected" : i.accounting ? "Paused" : "Not connected",
      tone: paused ? "warning" : i.accounting?.status === "CONNECTED" && a.allowed ? "success" : undefined,
      action: { content: i.accounting ? "Manage" : a.allowed ? "Connect" : "Learn more", url: "/app/accounting" },
    });
  }
  // Zapier is off for now; its row returns with MANNON_FF_ZAPIER.
  const z = gated("zapier", i.plan);
  if (i.flags.zapier) rows.push({
    id: "zapier",
    name: "Zapier",
    what: "Starts a Zap when a quote comes in, is sent or is ordered: a spreadsheet row, a Slack message, a CRM deal.",
    planLabel: z.planLabel,
    status: i.zapierKeys > 0 && !z.allowed ? "Paused" : !z.allowed ? "Needs a plan" : i.zapierKeys > 0 ? "Connected" : "Not connected",
    tone: i.zapierKeys > 0 ? (z.allowed ? "success" : "warning") : undefined,
    action: { content: i.zapierKeys > 0 ? "Manage" : z.allowed ? "Connect" : "Learn more", url: "/app/zapier" },
  });
  if (i.flags.erp) {
    const e = gated("erpSync", i.plan);
    const paused = Boolean(i.erp) && !e.allowed;
    rows.push({
      id: "erp",
      name: "ERP or warehouse",
      what: "Keeps stock in step and sends orders to your ERP.",
      planLabel: e.planLabel,
      status: paused ? "Paused" : !e.allowed ? "Needs a plan" : i.erp?.status === "CONNECTED" ? "Connected" : i.erp ? "Paused" : "Not connected",
      tone: paused ? "warning" : i.erp?.status === "CONNECTED" && e.allowed ? "success" : undefined,
      action: { content: i.erp ? "Manage" : e.allowed ? "Connect" : "Learn more", url: "/app/erp" },
    });
  }
  // Slice 11: Payments and Agency moved out of the Settings tabs into rows here.
  if (i.flags.payments) {
    const p = gated("deposits", i.plan);
    rows.push({
      id: "payments",
      name: "Payments",
      what: "Deposits and pay-by-link on accepted quotes, collected through Shopify.",
      planLabel: p.planLabel,
      status: p.allowed ? "Available" : "Needs a plan",
      tone: undefined,
      action: { content: p.allowed ? "Set up" : "Learn more", url: "/app/payments" },
    });
  }
  if (i.flags.agency) {
    const a = gated("agency", i.plan);
    rows.push({
      id: "agency",
      name: "Agency",
      what: "Manage several stores under one white-labelled portal.",
      planLabel: a.planLabel,
      status: a.allowed ? "Available" : "Needs a plan",
      tone: undefined,
      action: { content: a.allowed ? "Set up" : "Learn more", url: "/app/agency" },
    });
  }
  return rows;
}
