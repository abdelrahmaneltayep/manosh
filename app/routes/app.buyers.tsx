import { useEffect, useState } from "react";
import { LockedFeatures } from "../components/LockedFeatures";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { useActionData, useFetcher, useLoaderData, useSearchParams } from "@remix-run/react";
import {
  Page,
  Card,
  IndexTable,
  Text,
  Button,
  Badge,
  Banner,
  BlockStack,
  InlineStack,
  Select,
  EmptyState,
  Tabs,
  Box,
} from "@shopify/polaris";
import { TitleBar, useAppBridge } from "@shopify/app-bridge-react";
import { SectionTabs } from "../components/SectionTabs";
import { DraftedByClaude } from "../components/DraftedByClaude";
import { UpgradeToClaude } from "../components/UpgradeToClaude";
import { upgradeUrl } from "../lib/upgrade";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { issueMagicLink } from "../services/magic-link.server";
import { claudeAccess, CLAUDE_UNAVAILABLE_COPY, CLAUDE_UPGRADE_COPY, CLAUDE_TRIAL_ENDED_COPY, type ClaudeAccess } from "../config/plans";
import { requireClaudeAccess } from "../services/claude-access.server";
import { draftBuyerSummary, draftReorderPrediction } from "../services/insights-ai.server";
import { listBuyers } from "../services/buyers-list.server";
import { decideApplication, listApplications } from "../services/wholesale.server";
import { CompanyCapError } from "../services/plan-limits.server";
import { navFlags } from "../lib/nav";
import { formatDate, formatMoney } from "../lib/format";
import { CopyPanel } from "../components/CopyPanel";
import { ConfirmAction } from "../components/ConfirmAction";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const flags = navFlags(process.env);
  const [buyers, applications] = await Promise.all([
    listBuyers(session.shop),
    // Pending view: wholesale applications waiting for a decision (was the Applications tab).
    flags.wholesale ? listApplications(session.shop) : Promise.resolve([]),
  ]);
  const companies = await prisma.company.findMany({
    where: { shop: { shopifyDomain: session.shop } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const shopRow = await prisma.shop.findUnique({
    where: { shopifyDomain: session.shop },
    select: { plan: true, legacyPlan: true, claudeTrialStartedAt: true, claudeEnabled: true },
  });
  const access = claudeAccess(shopRow ?? { plan: "FREE" }, new Date());
  return {
    access,
    companies,
    buyers,
    pendingOn: flags.wholesale,
    pending: applications
      .filter((a) => a.status === "PENDING" || a.status === "MORE_INFO")
      .map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "magic-link");

  // AI-13 buyer summary + AI-11 reorder prediction — per-company relationship
  // reads from quote history. Dual-mode: advisory, nothing is written.
  if (intent === "ai-buyer-summary" || intent === "ai-reorder-predict") {
    const { access } = await requireClaudeAccess(session.shop, { startTrialOnUse: true });
    if (!access.allowed) {
      return { kind: "ai" as const, error: access.reason === "trial-ended" ? CLAUDE_TRIAL_ENDED_COPY : CLAUDE_UPGRADE_COPY };
    }
    const companyId = String(form.get("companyId") ?? "");
    try {
      if (intent === "ai-buyer-summary") {
        const summary = await draftBuyerSummary(session.shop, companyId);
        if (!summary) return { kind: "ai" as const, error: "Not enough history for that company yet." };
        return { kind: "summary" as const, summary };
      }
      const r = await draftReorderPrediction(session.shop, companyId);
      if (!r) return { kind: "ai" as const, error: "That company has no orders to predict from yet." };
      return { kind: "reorder" as const, likelihood: r.likelihood, message: r.message };
    } catch {
      return { kind: "ai" as const, error: CLAUDE_UNAVAILABLE_COPY };
    }
  }

  // Pending view: approve or decline an application inline.
  if (intent === "decide") {
    if (!navFlags(process.env).wholesale) return { kind: "decide" as const, ok: false, error: "Wholesale applications aren’t on for this store." };
    const id = String(form.get("applicationId") ?? "");
    const decision = form.get("decision") === "APPROVED" ? "APPROVED" : "REJECTED";
    const baseUrl = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;
    try {
      const sent = await decideApplication(session.shop, id, decision, session.shop, baseUrl);
      const verb = decision === "APPROVED" ? "approved" : "declined";
      return sent.sent
        ? { kind: "decide" as const, ok: true, message: `Application ${verb}. We emailed ${sent.to}.` }
        : { kind: "decide" as const, ok: true, message: `Application ${verb}. No email was sent: copy the message below and send it.`, copy: { to: sent.to, text: sent.body } };
    } catch (error) {
      if (error instanceof CompanyCapError) return { kind: "decide" as const, ok: false, error: error.message };
      throw error;
    }
  }

  const buyerId = String(form.get("buyerId") ?? "");

  // Only issue links for buyers under the authenticated shop.
  const buyer = await prisma.buyer.findFirst({
    where: { id: buyerId, company: { shop: { shopifyDomain: session.shop } } },
  });
  if (!buyer) {
    return { error: "That buyer could not be found." };
  }

  const baseUrl = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;
  const { url, expiresAt } = await issueMagicLink(buyer.id, { baseUrl });
  return { url, email: buyer.email, expiresAt: expiresAt.toISOString() };
};

function RelationshipInsights({
  companies,
  access,
}: {
  companies: { id: string; name: string }[];
  access: Pick<ClaudeAccess, "allowed" | "reason">;
}) {
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? "");
  const fetcher = useFetcher<typeof action>();
  if (!access.allowed) {
    // Manual mode still works (the table above); Claude only adds a read here,
    // so show an honest nudge instead of silently rendering nothing.
    return (
      <Card>
        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">Relationship insights</Text>
          <Text as="p" tone="subdued">
            A plain-language summary of each company's quote history and when they're likely to reorder.
          </Text>
          <UpgradeToClaude access={access as ClaudeAccess} upgradeUrl={upgradeUrl("growth")} />
        </BlockStack>
      </Card>
    );
  }
  if (companies.length === 0) return null;
  const busy = fetcher.state !== "idle";
  const d = fetcher.data;
  const summary = d && "kind" in d && d.kind === "summary" ? d.summary : null;
  const reorder = d && "kind" in d && d.kind === "reorder" ? d : null;
  const err = d && "kind" in d && d.kind === "ai" ? d.error : null;
  const pending = busy ? String(fetcher.formData?.get("intent") ?? "") : "";
  const reorderLabel =
    reorder?.likelihood === "due" ? "Likely due to reorder" : reorder?.likelihood === "soon" ? "Reorder coming soon" : "Not due yet";
  const reorderTone = reorder?.likelihood === "due" ? "attention" : reorder?.likelihood === "soon" ? "info" : "success";
  return (
    <Card>
      <BlockStack gap="300">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">Relationship insights</Text>
          <Text as="p" tone="subdued">
            Pick a company for a summary of its quote history or a reorder estimate. Nothing is changed or sent.
          </Text>
        </BlockStack>
        <Select
          label="Company"
          options={companies.map((c) => ({ label: c.name, value: c.id }))}
          value={companyId}
          onChange={setCompanyId}
        />
        <InlineStack gap="200" wrap>
          <fetcher.Form method="post">
            <input type="hidden" name="intent" value="ai-buyer-summary" />
            <input type="hidden" name="companyId" value={companyId} />
            <Button submit disabled={busy} loading={pending === "ai-buyer-summary"}>
              ✦ Summarize with Claude
            </Button>
          </fetcher.Form>
          <fetcher.Form method="post">
            <input type="hidden" name="intent" value="ai-reorder-predict" />
            <input type="hidden" name="companyId" value={companyId} />
            <Button submit disabled={busy} loading={pending === "ai-reorder-predict"}>
              ✦ Predict reorder
            </Button>
          </fetcher.Form>
        </InlineStack>
        {err && <Banner tone="warning">{err}</Banner>}
        {summary && (
          <DraftedByClaude>
            <Text as="p" variant="bodyMd">{summary}</Text>
          </DraftedByClaude>
        )}
        {reorder && (
          <DraftedByClaude>
            <BlockStack gap="200">
              <Badge tone={reorderTone}>{reorderLabel}</Badge>
              <Text as="p" variant="bodyMd">{reorder.message}</Text>
            </BlockStack>
          </DraftedByClaude>
        )}
      </BlockStack>
    </Card>
  );
}

export default function BuyersPage() {
  const { buyers, companies, access, pending, pendingOn } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const decide = useFetcher<typeof action>();
  const [params, setParams] = useSearchParams();
  const view = pendingOn && params.get("view") === "pending" ? "pending" : "all";

  const data = fetcher.data as { url?: string; email?: string; expiresAt?: string; error?: string } | undefined;
  const link = data?.url ? { url: data.url, email: data.email ?? "", expiresAt: data.expiresAt ?? "" } : null;
  const error = data?.error ?? null;
  // Approve posts through a fetcher; Decline through its confirm dialog (the page action).
  const actionData = useActionData<typeof action>();
  const decided = (decide.data ?? (actionData && "kind" in actionData && actionData.kind === "decide" ? actionData : undefined)) as
    | { ok?: boolean; message?: string; error?: string; copy?: { to: string; text: string } }
    | undefined;

  const tabs = [
    { id: "all", content: "All buyers", accessibilityLabel: `All buyers, ${buyers.length}`, panelID: "buyers-panel" },
    ...(pendingOn
      ? [{ id: "pending", content: "Pending", badge: String(pending.length), accessibilityLabel: `Pending applications, ${pending.length}`, panelID: "buyers-panel" }]
      : []),
  ];

  const rows = buyers.map((buyer, index) => (
    <IndexTable.Row id={buyer.id} key={buyer.id} position={index}>
      <IndexTable.Cell>
        <BlockStack gap="050">
          <Text as="span" fontWeight="semibold">
            {buyer.name ?? buyer.email}
          </Text>
          {buyer.name && (
            <Text as="span" tone="subdued" variant="bodySm">
              {buyer.email}
            </Text>
          )}
        </BlockStack>
      </IndexTable.Cell>
      <IndexTable.Cell>{buyer.company}</IndexTable.Cell>
      <IndexTable.Cell>
        <Text as="span" alignment="end" numeric>
          {buyer.quotes}
        </Text>
      </IndexTable.Cell>
      <IndexTable.Cell>{buyer.lastQuoteAt ? formatDate(buyer.lastQuoteAt) : "—"}</IndexTable.Cell>
      <IndexTable.Cell>
        <Text as="span" alignment="end" numeric>
          {buyer.totalQuoted.length ? buyer.totalQuoted.map((t) => formatMoney(t.amount, t.currencyCode)).join(" + ") : "—"}
        </Text>
      </IndexTable.Cell>
      <IndexTable.Cell>
        <fetcher.Form method="post">
          <input type="hidden" name="buyerId" value={buyer.id} />
          <Button
            submit
            size="slim"
            accessibilityLabel={`Copy a sign-in link for ${buyer.email}`}
            loading={fetcher.state !== "idle" && fetcher.formData?.get("buyerId") === buyer.id}
          >
            Copy sign-in link
          </Button>
        </fetcher.Form>
      </IndexTable.Cell>
    </IndexTable.Row>
  ));

  const pendingRows = pending.map((a, index) => (
    <IndexTable.Row id={a.id} key={a.id} position={index}>
      <IndexTable.Cell>
        <Text as="span" fontWeight="semibold">
          {a.companyName}
        </Text>
      </IndexTable.Cell>
      <IndexTable.Cell>{a.contactEmail}</IndexTable.Cell>
      <IndexTable.Cell>{formatDate(a.createdAt)}</IndexTable.Cell>
      <IndexTable.Cell>
        <Badge tone="attention">{a.status === "MORE_INFO" ? "Waiting for more info" : "Pending"}</Badge>
      </IndexTable.Cell>
      <IndexTable.Cell>
        <InlineStack gap="150" wrap={false}>
          <Button
            size="slim"
            variant="primary"
            accessibilityLabel={`Approve ${a.companyName}`}
            loading={decide.state !== "idle" && decide.formData?.get("applicationId") === a.id && decide.formData?.get("decision") === "APPROVED"}
            onClick={() => decide.submit({ intent: "decide", applicationId: a.id, decision: "APPROVED" }, { method: "post" })}
          >
            Approve
          </Button>
          <ConfirmAction
            label="Decline"
            size="slim"
            variant="tertiary"
            title={`Decline ${a.companyName}?`}
            message={`${a.contactEmail} is told the application wasn’t approved. This can’t be undone.`}
            confirmLabel="Decline application"
            fields={{ intent: "decide", applicationId: a.id, decision: "REJECTED" }}
          />
        </InlineStack>
      </IndexTable.Cell>
    </IndexTable.Row>
  ));

  return (
    <Page secondaryActions={pendingOn ? [{ content: "Application forms", url: "/app/wholesale" }] : undefined}>
      <TitleBar title="Buyers" />
      <SectionTabs active="buyers" />
      <BlockStack gap="400">
        {error && (
          <Banner tone="critical" title="Couldn’t make a sign-in link">
            <p>{error}</p>
          </Banner>
        )}
        {link && (
          <CopyPanel
            title="Sign-in link ready"
            description={`Send this to ${link.email}. It signs them in to their portal once and expires ${formatDate(link.expiresAt)}.`}
            text={link.url}
            toast="Sign-in link copied"
            copyLabel="Copy link"
          />
        )}
        {decided?.error && (
          <Banner tone="critical" title="Couldn’t decide this application">
            <p>{decided.error}</p>
          </Banner>
        )}
        {decided?.ok && decided.message && <Banner tone="success" title={decided.message} />}
        {decided?.copy && (
          <CopyPanel title={`Message for ${decided.copy.to}`} description="Copy it and send it from your email." text={decided.copy.text} toast="Message copied" copyLabel="Copy message" />
        )}

        <Card padding="0">
          {tabs.length > 1 && (
            <Tabs
              tabs={tabs}
              selected={view === "pending" ? 1 : 0}
              onSelect={(i) => setParams(i === 1 ? { view: "pending" } : {}, { replace: true })}
            />
          )}
          <div id="buyers-panel" role="tabpanel" aria-label={view === "pending" ? "Pending applications" : "All buyers"}>
            {view === "pending" ? (
              pending.length === 0 ? (
                <Box padding="600">
                  <BlockStack gap="200" inlineAlign="center">
                    <Text as="p" fontWeight="semibold">No applications waiting</Text>
                    <Text as="p" tone="subdued">New wholesale applications show up here for you to approve or decline.</Text>
                    <Button url="/app/wholesale">Application forms</Button>
                  </BlockStack>
                </Box>
              ) : (
                <IndexTable
                  resourceName={{ singular: "application", plural: "applications" }}
                  itemCount={pending.length}
                  selectable={false}
                  headings={[{ title: "Company" }, { title: "Email" }, { title: "Received" }, { title: "Status" }, { title: "Actions" }]}
                >
                  {pendingRows}
                </IndexTable>
              )
            ) : buyers.length === 0 ? (
              <EmptyState heading="No buyers yet" image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png">
                <p>Buyers appear here once they belong to a B2B company on your store. Then you can send each one a secure sign-in link.</p>
              </EmptyState>
            ) : (
              <IndexTable
                resourceName={{ singular: "buyer", plural: "buyers" }}
                itemCount={buyers.length}
                selectable={false}
                headings={[
                  { title: "Buyer" },
                  { title: "Company" },
                  { title: "Quotes", alignment: "end" },
                  { title: "Last quote" },
                  { title: "Total quoted", alignment: "end" },
                  { title: "Sign-in" },
                ]}
              >
                {rows}
              </IndexTable>
            )}
          </div>
        </Card>
        {view === "all" && buyers.length > 0 && (
          <Text as="p" tone="subdued" variant="bodySm">
            Total quoted adds up the totals Shopify calculated for each quote. Quotes Shopify hasn’t priced yet aren’t included.
          </Text>
        )}
        {view === "all" && <RelationshipInsights companies={companies} access={access} />}
        <LockedFeatures group="buyers" />
      </BlockStack>
    </Page>
  );
}
