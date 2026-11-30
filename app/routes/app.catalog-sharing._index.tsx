import { EmptyList } from "../components/EmptyList";
import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useFetcher, useLoaderData, useNavigation } from "@remix-run/react";
import {
  Page,
  Card,
  BlockStack,
  InlineStack,
  Text,
  Badge,
  Banner,
  Button,
  Box,
  TextField,
  Select,
  IndexTable,
  Link as PolarisLink,
} from "@shopify/polaris";
import { TitleBar, useAppBridge } from "@shopify/app-bridge-react";
import { SectionTabs } from "../components/SectionTabs";
import { DisclosureCard } from "../components/DisclosureCard";
import { ConfirmAction } from "../components/ConfirmAction";
import { authenticate } from "../shopify.server";
import { requireBilling } from "../services/billing.server";
import { catalogSharingAllowed, CATALOG_SHARE_UPGRADE_MESSAGE } from "../lib/billing";
import { minimumPlan, minimumPlanName } from "../lib/plan-features";
import { listCatalogs } from "../services/catalogs.server";
import {
  CATALOG_SHARE_ENABLED,
  listPublicCatalogs,
  listLeads,
  createPublicCatalog,
  updatePublicCatalog,
  setPublished,
  deletePublicCatalog,
  approveLead,
  declineLead,
  NotAllowedError, DISCOVERY_ENABLED } from "../services/public-catalog.server";
import { formatDate } from "../lib/format";
import prisma from "../db.server";
import {
  claudeAccess,
  CLAUDE_TRIAL_ENDED_COPY,
  CLAUDE_UPGRADE_COPY,
  DRAFTED_BY_CLAUDE_TRUST,
  type ClaudeAccess,
} from "../config/plans";
import { requireClaudeAccess } from "../services/claude-access.server";
import { draft } from "../services/claude.server";
import { UpgradeToClaude } from "../components/UpgradeToClaude";
import { upgradeUrl } from "../lib/upgrade";
import { CopyPanel } from "../components/CopyPanel";
import { useEmailDelivery } from "../lib/use-email-delivery";

const IS_TEST = process.env.NODE_ENV !== "production";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing } = await authenticate.admin(request);
  if (!CATALOG_SHARE_ENABLED()) throw new Response("Not found", { status: 404 });
  const status = await requireBilling(billing, { isTest: IS_TEST });
  const allowed = catalogSharingAllowed(status.plan);
  const appUrl = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;

  const [publicCatalogs, catalogs, leads] = allowed
    ? await Promise.all([listPublicCatalogs(session.shop), listCatalogs(session.shop), listLeads(session.shop)])
    : [[], [], []];

  const shopRow = await prisma.shop.findUnique({
    where: { shopifyDomain: session.shop },
    select: { plan: true, legacyPlan: true, claudeTrialStartedAt: true, claudeEnabled: true },
  });
  const access = claudeAccess(shopRow ?? { plan: "FREE" }, new Date());

  return {
    locked: !allowed,
    upgradeMessage: CATALOG_SHARE_UPGRADE_MESSAGE,
    shop: session.shop,
    appUrl,
    publicCatalogs,
    catalogs: catalogs.map((c) => ({ id: c.id, name: c.name, itemCount: c.itemCount })),
    leads,
    access,
    discoveryEnabled: DISCOVERY_ENABLED(),
  };
};

type ActionResult = { ok: boolean; error?: string; message?: string; draft?: string; upgrade?: boolean; copy?: { to: string; text: string } };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionResult> => {
  const { session, billing } = await authenticate.admin(request);
  if (!CATALOG_SHARE_ENABLED()) throw new Response("Not found", { status: 404 });
  const status = await requireBilling(billing, { isTest: IS_TEST });
  if (!catalogSharingAllowed(status.plan)) {
    return { ok: false, error: CATALOG_SHARE_UPGRADE_MESSAGE };
  }

  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const baseUrl = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;

  // --- F19 dual-mode: Claude drafts the public catalog title -----------------
  if (intent === "ai-catalog-title") {
    const { access, shop } = await requireClaudeAccess(session.shop, { startTrialOnUse: true });
    if (!access.allowed) {
      return { ok: false, upgrade: true, error: access.reason === "trial-ended" ? CLAUDE_TRIAL_ENDED_COPY : CLAUDE_UPGRADE_COPY };
    }
    const { output } = await draft({
      feature: "catalog_title",
      shopId: shop.id,
      input: { catalogName: String(form.get("catalogName") ?? ""), currentTitle: String(form.get("currentTitle") ?? "") },
    });
    return { ok: true, draft: typeof output.title === "string" ? output.title.trim() : "" };
  }

  try {
    switch (intent) {
      case "create": {
        await createPublicCatalog(
          session.shop,
          { catalogId: String(form.get("catalogId") ?? ""), title: String(form.get("title") ?? "") },
          status.plan,
        );
        return { ok: true, message: "Draft catalog created. Publish it when you’re ready." };
      }
      case "update": {
        await updatePublicCatalog(session.shop, String(form.get("id") ?? ""), {
          visibility: (String(form.get("visibility") ?? "") as "LINK" | "LISTED") || undefined,
          showPrices: (String(form.get("showPrices") ?? "") as "HIDDEN" | "AFTER_APPROVAL" | "PUBLIC") || undefined,
        });
        return { ok: true, message: "Settings saved." };
      }
      case "publish":
        await setPublished(session.shop, String(form.get("id") ?? ""), true);
        return { ok: true, message: "Catalog is live." };
      case "unpublish":
        await setPublished(session.shop, String(form.get("id") ?? ""), false);
        return { ok: true, message: "Catalog unlisted. The public page is now offline." };
      case "delete":
        await deletePublicCatalog(session.shop, String(form.get("id") ?? ""));
        return { ok: true, message: "Public catalog removed." };
      case "approve-lead": {
        const res = await approveLead(session.shop, String(form.get("leadId") ?? ""), session.shop, baseUrl);
        if (!res.ok) return { ok: false, error: res.error };
        // Not delivered (no sender connected): the merchant copies the welcome message.
        return res.access
          ? { ok: true, message: "Approved.", copy: res.access }
          : { ok: true, message: "Approved — the buyer has been emailed a secure link." };
      }
      case "decline-lead": {
        const res = await declineLead(session.shop, String(form.get("leadId") ?? ""));
        return res.ok ? { ok: true, message: "Lead declined." } : { ok: false, error: res.error };
      }
      default:
        return { ok: false, error: "Unknown action." };
    }
  } catch (error) {
    if (error instanceof NotAllowedError) return { ok: false, error: error.message };
    throw error;
  }
};

const PRICE_OPTIONS = [
  { label: "Hidden — prices shared only with approved buyers", value: "HIDDEN" },
  { label: "After approval — unlock in the portal once approved", value: "AFTER_APPROVAL" },
  { label: "Public — show reference prices on the page", value: "PUBLIC" },
];
const VIS_OPTIONS = [
  { label: "Link only (unlisted)", value: "LINK" },
  { label: "Listed in the Mannon discovery index", value: "LISTED" },
];
/** "Listed" is offered only while the discovery directory is on (MANNON_FF_DISCOVERY). */
const visOptions = (discovery: boolean) => (discovery ? VIS_OPTIONS : VIS_OPTIONS.filter((o) => o.value !== "LISTED"));
const CATALOG_FIELD_ID = "public-catalog-source";

/** Move focus to the create form's first field (empty-state action). */
function focusField(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
  el?.focus();
}

export default function CatalogSharing() {
  const emailDelivery = useEmailDelivery();
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const nav = useNavigation();
  const busy = nav.state === "submitting";
  const [catalogId, setCatalogId] = useState(data.catalogs[0]?.id ?? "");
  const [title, setTitle] = useState("");

  // Dual-mode: Claude drafts the public catalog title.
  const titleFetcher = useFetcher<typeof action>();
  const draftingTitle = titleFetcher.state !== "idle";
  const titleData = titleFetcher.data;
  const titleDraft = titleData && titleData.ok && typeof titleData.draft === "string" ? titleData.draft : null;
  const titleErr = titleData && !titleData.ok ? titleData.error : null;
  const access = data.access as ClaudeAccess;

  if (data.locked) {
    return (
      <Page>
        <TitleBar title="Catalog sharing" />
        <SectionTabs active="catalog-sharing" />
        <Banner tone="info" title="Publish a shareable wholesale catalog">
          <p>{data.upgradeMessage}</p>
          <Box paddingBlockStart="200">
            <Button url={upgradeUrl(minimumPlan("catalogSharing"))} variant="primary">{`See ${minimumPlanName("catalogSharing")}`}</Button>
          </Box>
        </Banner>
      </Page>
    );
  }

  const catalogOptions = data.catalogs.map((c) => ({ label: `${c.name} (${c.itemCount} items)`, value: c.id }));
  const firstRun = data.publicCatalogs.length === 0;
  const newLeads = data.leads.filter((l) => l.status === "NEW").length;

  return (
    <Page>
      <TitleBar title="Catalog sharing" />
      <SectionTabs active="catalog-sharing" />
      <BlockStack gap="400">
        {actionData?.message && <Banner tone="success">{actionData.message}</Banner>}
        {actionData?.copy && (
          <CopyPanel
            title="Welcome message for the buyer"
            description={`Mannon doesn’t deliver messages yet. Paste this into a message to ${actionData.copy.to}. It includes their sign-in link, which works once.`}
            text={actionData.copy.text}
            toast="Message copied"
            copyLabel="Copy message"
          />
        )}
        {actionData?.error && <Banner tone="critical">{actionData.error}</Banner>}

        {/* 1. The inbox: access requests (only once there's a page to request from) */}
        {!firstRun && (
          <Card padding="0">
            <Box padding="400">
              <InlineStack gap="200" blockAlign="center">
                <Text as="h2" variant="headingMd">Access requests</Text>
                {newLeads > 0 && <Badge tone="attention">{`${newLeads} new`}</Badge>}
              </InlineStack>
            </Box>
            {data.leads.length === 0 ? (
              <Box paddingInline="400" paddingBlockEnd="400">
                <Text as="p" tone="subdued" variant="bodyMd">
                  No requests yet. When a visitor asks for access on a live catalog, they appear here.
                  Approving one creates their account and unlocks their prices.
                </Text>
              </Box>
            ) : (
              <IndexTable
                resourceName={{ singular: "request", plural: "requests" }}
                itemCount={data.leads.length}
                selectable={false}
                headings={[{ title: "Company" }, { title: "Email" }, { title: "Catalog" }, { title: "Received" }, { title: "Status" }, { title: "Actions", hidden: true }]}
              >
                {data.leads.map((lead, i) => (
                  <IndexTable.Row id={lead.id} key={lead.id} position={i}>
                    <IndexTable.Cell>{lead.companyName ?? "—"}</IndexTable.Cell>
                    <IndexTable.Cell>{lead.email}</IndexTable.Cell>
                    <IndexTable.Cell>{lead.catalogTitle}</IndexTable.Cell>
                    <IndexTable.Cell>{formatDate(lead.createdAt)}</IndexTable.Cell>
                    <IndexTable.Cell>
                      <Badge tone={lead.status === "APPROVED" ? "success" : lead.status === "DECLINED" ? undefined : "attention"}>
                        {lead.status === "NEW" ? "New" : lead.status === "APPROVED" ? "Approved" : "Declined"}
                      </Badge>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {lead.status === "NEW" && (
                        <InlineStack gap="200" wrap={false}>
                          <Form method="post">
                            <input type="hidden" name="intent" value="approve-lead" />
                            <input type="hidden" name="leadId" value={lead.id} />
                            <Button submit size="slim" variant="primary" disabled={busy} accessibilityLabel={`Approve ${lead.email}`}>Approve</Button>
                          </Form>
                          <ConfirmAction
                            label="Decline"
                            title={`Decline ${lead.email}?`}
                            message="They won’t get an account or see your prices. You can’t approve this request later."
                            confirmLabel="Decline request"
                            fields={{ intent: "decline-lead", leadId: lead.id }}
                            size="slim"
                            disabled={busy}
                          />
                        </InlineStack>
                      )}
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            )}
          </Card>
        )}

        {/* 2. The list */}
        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">Your public catalogs</Text>
            {firstRun ? (
              <EmptyList
                heading="No public catalogs yet"
                action={
                  data.catalogs.length === 0
                    ? { content: "Create a catalog", url: "/app/catalogs" }
                    : { content: "Publish a catalog", onAction: () => focusField(CATALOG_FIELD_ID) }
                }
              >
                <p>
                  New buyers can’t find your wholesale range until you publish a catalog as a shareable page.
                  {data.catalogs.length === 0 ? " Start by creating a catalog to publish." : ""}
                </p>
              </EmptyList>
            ) : (
              <BlockStack gap="400">
                {data.publicCatalogs.map((pc) => (
                  <PublicCatalogCard key={pc.id} pc={pc} publicUrl={`${data.appUrl}/catalog/${data.shop}/${pc.slug}`} busy={busy} discovery={data.discoveryEnabled} />
                ))}
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        {/* 3. Create */}
        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingMd">Publish a catalog</Text>
              <Text as="p" tone="subdued" variant="bodySm">
                Pick one of your catalogs and give its public page a title. It starts as a draft.
              </Text>
            </BlockStack>
            {data.catalogs.length === 0 ? (
              <Banner tone="warning" action={{ content: "Go to catalogs", url: "/app/catalogs" }}>
                <p>Create a catalog first, then publish it here.</p>
              </Banner>
            ) : (
              <Form method="post">
                <input type="hidden" name="intent" value="create" />
                <BlockStack gap="200">
                  <InlineStack gap="300" blockAlign="end" wrap>
                    <Box minWidth="16rem">
                      <Select id={CATALOG_FIELD_ID} label="Catalog" options={catalogOptions} value={catalogId} onChange={setCatalogId} name="catalogId" />
                    </Box>
                    <Box minWidth="16rem">
                      <TextField label="Public title" value={title} onChange={setTitle} name="title" autoComplete="off" placeholder="e.g. Spring 2026 wholesale" />
                    </Box>
                    <Button submit variant="primary" disabled={busy}>Create draft</Button>
                  </InlineStack>

                  {access.state === "trial" && access.daysLeft != null && (
                    <InlineStack gap="200" blockAlign="center">
                      <Badge tone="attention">{`Claude trial · ${access.daysLeft} ${access.daysLeft === 1 ? "day" : "days"} left`}</Badge>
                    </InlineStack>
                  )}
                  {access.allowed ? (
                    <BlockStack gap="200">
                      <InlineStack>
                        <Button
                          size="slim"
                          disabled={draftingTitle}
                          loading={draftingTitle}
                          onClick={() =>
                            titleFetcher.submit(
                              { intent: "ai-catalog-title", catalogName: data.catalogs.find((c) => c.id === catalogId)?.name ?? "", currentTitle: title },
                              { method: "post" },
                            )
                          }
                        >
                          ✦ Draft title with Claude
                        </Button>
                      </InlineStack>
                      {titleErr && <Banner tone="warning">{titleErr}</Banner>}
                      {titleDraft && (
                        <Box background="bg-surface-secondary" borderRadius="200" padding="300">
                          <BlockStack gap="200">
                            <Text as="p" variant="bodyMd" fontWeight="semibold">{titleDraft}</Text>
                            <InlineStack gap="200">
                              <Button size="slim" variant="primary" onClick={() => setTitle(titleDraft)}>Use this</Button>
                            </InlineStack>
                            <InlineStack gap="200" blockAlign="center" wrap>
                              <Badge tone="info">✦ Drafted by Claude</Badge>
                              <Text as="span" variant="bodySm">{DRAFTED_BY_CLAUDE_TRUST}</Text>
                            </InlineStack>
                          </BlockStack>
                        </Box>
                      )}
                    </BlockStack>
                  ) : (
                    <UpgradeToClaude access={access} upgradeUrl={upgradeUrl("growth")} />
                  )}
                </BlockStack>
              </Form>
            )}
          </BlockStack>
        </Card>

        {/* 4. Explanation, one click away (open on first run) */}
        <DisclosureCard
          title="How catalog sharing works"
          subtitle="Turn a catalog into a branded public page new buyers can browse and ask to join."
          defaultOpen={firstRun}
        >
          <BlockStack gap="200">
            <Text as="p" variant="bodyMd">
              Publishing turns one of your catalogs into a public page with its own link. Prices are
              hidden by default, and products hidden in the catalog never appear.
            </Text>
            <Text as="p" variant="bodyMd">
              Visitors can request access. When you approve a request, the buyer gets an account and a
              secure sign-in link{emailDelivery ? " by email" : " (you get it to send them)"}, and their prices unlock in the portal.
            </Text>
          </BlockStack>
        </DisclosureCard>
      </BlockStack>
    </Page>
  );
}

type PublicCatalogItem = Awaited<ReturnType<typeof loader>>["publicCatalogs"][number];

function PublicCatalogCard({ pc, publicUrl, busy, discovery }: { pc: PublicCatalogItem; publicUrl: string; busy: boolean; discovery: boolean }) {
  const [showPrices, setShowPrices] = useState(pc.showPrices);
  const [visibility, setVisibility] = useState(!discovery && pc.visibility === "LISTED" ? "LINK" : pc.visibility);
  // Each choice saves as it's made (slice 12: no Save button per card), with a toast.
  const saver = useFetcher<{ ok: boolean; message?: string; error?: string }>();
  const shopify = useAppBridge();
  useEffect(() => {
    if (saver.state === "idle" && saver.data) shopify.toast.show(saver.data.ok ? "Saved" : saver.data.error ?? "Couldn’t save", { isError: !saver.data.ok });
  }, [saver.state, saver.data, shopify]);
  const save = (next: { showPrices: string; visibility: string }) =>
    saver.submit({ intent: "update", id: pc.id, ...next }, { method: "post" });
  return (
    <Box padding="300" borderColor="border" borderWidth="025" borderRadius="200">
      <BlockStack gap="200">
        <InlineStack align="space-between" blockAlign="center" wrap>
          <InlineStack gap="200" blockAlign="center">
            <Text as="h3" variant="headingSm">{pc.title}</Text>
            <Badge tone={pc.status === "LIVE" ? "success" : undefined}>{pc.status === "LIVE" ? "Live" : "Draft"}</Badge>
            {pc.newLeadCount > 0 && <Badge tone="attention">{`${pc.newLeadCount} new request${pc.newLeadCount === 1 ? "" : "s"}`}</Badge>}
          </InlineStack>
          <Text as="span" tone="subdued" variant="bodySm">from {pc.catalogName}</Text>
        </InlineStack>

        {pc.status === "LIVE" ? (
          <Text as="p" variant="bodySm">
            Public link: <PolarisLink url={publicUrl} target="_blank">{publicUrl}</PolarisLink>
          </Text>
        ) : (
          <Text as="p" tone="subdued" variant="bodySm">Draft. Nobody can see this page until you publish it.</Text>
        )}

        <InlineStack gap="300" blockAlign="end" wrap>
          <Box minWidth="18rem">
            <Select
              label="Prices"
              options={PRICE_OPTIONS}
              value={showPrices}
              disabled={busy || saver.state !== "idle"}
              onChange={(v) => {
                setShowPrices(v as typeof showPrices);
                save({ showPrices: v, visibility });
              }}
            />
          </Box>
          <Box minWidth="16rem">
            <Select
              label="Visibility"
              options={visOptions(discovery)}
              value={visibility}
              disabled={busy || saver.state !== "idle"}
              onChange={(v) => {
                setVisibility(v as typeof visibility);
                save({ showPrices, visibility: v });
              }}
            />
          </Box>
        </InlineStack>

        <InlineStack gap="200">
          {pc.status === "LIVE" ? (
            <Form method="post"><input type="hidden" name="intent" value="unpublish" /><input type="hidden" name="id" value={pc.id} /><Button submit disabled={busy}>Unlist catalog</Button></Form>
          ) : (
            <Form method="post"><input type="hidden" name="intent" value="publish" /><input type="hidden" name="id" value={pc.id} /><Button submit variant="primary" disabled={busy}>Publish catalog</Button></Form>
          )}
          <ConfirmAction
            label="Delete"
            title={`Delete ${pc.title}?`}
            message="The public page and its link stop working. Your catalog itself isn’t affected."
            confirmLabel="Delete public catalog"
            fields={{ intent: "delete", id: pc.id }}
            variant="tertiary"
            disabled={busy}
          />
        </InlineStack>
      </BlockStack>
    </Box>
  );
}
