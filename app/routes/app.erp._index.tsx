import { EmptyList } from "../components/EmptyList";
import { useState } from "react";
import { ContextualSaveBar } from "../components/ContextualSaveBar";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation, useSubmit } from "@remix-run/react";
import {
  Page,
  Card,
  BlockStack,
  InlineStack,
  InlineGrid,
  Text,
  Badge,
  Banner,
  Button,
  Box,
  TextField,
  Select,
  Checkbox,
  IndexTable,
  Link as PolarisLink,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { ConfirmAction } from "../components/ConfirmAction";
import { DisclosureCard } from "../components/DisclosureCard";
import { supportEmail } from "../lib/support-email.server";
import { authenticate } from "../shopify.server";
import { getShopPlan } from "../services/billing.server";
import { featureAvailable, lockedMessage, minimumPlan, minimumPlanName } from "../lib/plan-features";
import { ERP_KINDS, erpKindName, syncLagExceeded, type ErpKind } from "../lib/erp";
import {
  getConnection,
  saveConnection,
  disconnect,
  listSyncLogs,
  retrySyncLog,
  applyStockUpdate,
  runExportForShop,
  makeConnector,
} from "../services/erp.server";
import { upgradeUrl } from "../lib/upgrade";

const ENABLED = () => process.env.MANNON_FF_ERP_SYNC === "true";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing } = await authenticate.admin(request);
  if (!ENABLED()) throw new Response("Not found", { status: 404 });
  // ERP sync is a Scale feature (plan-features.ts), read from the stored plan.
  const { handle } = await getShopPlan(request, session.shop, billing);
  const isGrowth = featureAvailable("erpSync", handle);
  if (!isGrowth) {
    // A store that left Scale keeps its connection on file (nothing syncs) and
    // can still disconnect it.
    const kept = await getConnection(session.shop);
    return { isGrowth, connection: null, logs: [], lagging: false, kinds: ERP_KINDS, supportEmail: supportEmail(), keptConnection: Boolean(kept) };
  }

  const [connection, logs] = await Promise.all([getConnection(session.shop), listSyncLogs(session.shop)]);
  return {
    isGrowth,
    connection,
    logs,
    lagging: connection ? syncLagExceeded(connection.lastSyncAt, new Date(), 120) : false,
    kinds: ERP_KINDS,
    supportEmail: supportEmail(),
  };
};

type ActionResult = { ok: true; message: string } | { ok: false; error: string };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionResult> => {
  const { session, billing } = await authenticate.admin(request);
  if (!ENABLED()) return { ok: false, error: "This feature isn’t available." };
  const { handle } = await getShopPlan(request, session.shop, billing);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  // Below Scale the only thing allowed is cleaning up: disconnecting.
  if (!featureAvailable("erpSync", handle) && intent !== "disconnect") return { ok: false, error: lockedMessage("erpSync") };

  if (intent === "save") {
    let config: Record<string, unknown> = {};
    try {
      const raw = String(form.get("config") ?? "").trim();
      config = raw ? JSON.parse(raw) : {};
    } catch {
      return { ok: false, error: "Field mapping must be valid JSON." };
    }
    await saveConnection(session.shop, {
      kind: String(form.get("kind") ?? "WEBHOOK") as ErpKind,
      endpoint: String(form.get("endpoint") ?? ""),
      secret: String(form.get("secret") ?? "") || null,
      sandbox: form.get("sandbox") === "on",
      sourceOfTruth: String(form.get("sourceOfTruth") ?? "SHOPIFY") === "ERP" ? "ERP" : "SHOPIFY",
      config,
    });
    return { ok: true, message: "ERP connection saved." };
  }
  if (intent === "disconnect") {
    await disconnect(session.shop);
    return { ok: true, message: "Disconnected." };
  }
  if (intent === "retry") {
    const ok = await retrySyncLog(session.shop, String(form.get("logId") ?? ""));
    return ok ? { ok: true, message: "Queued for retry — runs on the next sync pass." } : { ok: false, error: "That entry wasn’t found." };
  }
  if (intent === "run-export") {
    const summary = await runExportForShop(session.shop, makeConnector);
    return { ok: true, message: `Export run: ${summary.synced} synced, ${summary.failed} failed, ${summary.pending} pending.` };
  }
  if (intent === "simulate-stock") {
    const { applied, errors } = await applyStockUpdate(session.shop, String(form.get("stock") ?? ""));
    return applied > 0 || errors.length === 0
      ? { ok: true, message: `Applied ${applied} stock update(s).${errors.length ? ` ${errors.length} skipped.` : ""}` }
      : { ok: false, error: `No updates applied. ${errors.slice(0, 2).join(" ")}` };
  }
  return { ok: false, error: "Unknown action." };
};

const STATUS_TONE: Record<string, "success" | "attention" | "critical"> = { SYNCED: "success", PENDING: "attention", FAILED: "critical" };
const STATUS_LABELS: Record<string, string> = { SYNCED: "Synced", PENDING: "Pending", FAILED: "Failed" };
const CONNECTION_LABELS: Record<string, string> = { CONNECTED: "Connected", ERROR: "Connection error" };

export default function Erp() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const nav = useNavigation();
  const submit = useSubmit();
  const busy = nav.state === "submitting";
  const busyIntent = busy ? String(nav.formData?.get("intent") ?? "") : "";

  const c = data.connection;
  const [kind, setKind] = useState<string>(c?.kind ?? "WEBHOOK");
  const [endpoint, setEndpoint] = useState(c?.endpoint ?? "");
  const [secret, setSecret] = useState("");
  const [sandbox, setSandbox] = useState(c?.sandbox ?? true);
  const [sourceOfTruth, setSourceOfTruth] = useState<string>(c?.sourceOfTruth ?? "SHOPIFY");
  const savedConn = {
    kind: c?.kind ?? "WEBHOOK",
    endpoint: c?.endpoint ?? "",
    sandbox: c?.sandbox ?? true,
    sourceOfTruth: c?.sourceOfTruth ?? "SHOPIFY",
    config: c ? JSON.stringify(c.config, null, 2) : "{}",
  };
  const [config, setConfig] = useState(savedConn.config);
  // Slice 12: the connection saves from the contextual save bar, like every settings form.
  const connDirty =
    kind !== savedConn.kind ||
    endpoint !== savedConn.endpoint ||
    secret !== "" ||
    sandbox !== savedConn.sandbox ||
    sourceOfTruth !== savedConn.sourceOfTruth ||
    config !== savedConn.config;
  const discardConn = () => {
    setKind(savedConn.kind);
    setEndpoint(savedConn.endpoint);
    setSecret("");
    setSandbox(savedConn.sandbox);
    setSourceOfTruth(savedConn.sourceOfTruth);
    setConfig(savedConn.config);
  };
  const [stock, setStock] = useState("");

  if (!data.isGrowth) {
    return (
      <Page backAction={{ content: "Integrations", url: "/app/integrations" }}>
        <TitleBar title="ERP sync" />
      <ContextualSaveBar
        id="erp-connection-save-bar"
        dirty={connDirty}
        saving={busyIntent === "save"}
        onSave={() => (document.getElementById("erp-connection") as HTMLFormElement | null)?.requestSubmit()}
        onDiscard={discardConn}
      />  
        <Banner tone="info" title={`ERP & inventory sync — upgrade to ${minimumPlanName("erpSync")}`}>
          <p>
            Keep stock accurate and export orders to your ERP/WMS (webhook, SFTP,
            NetSuite, or a custom connector). {lockedMessage("erpSync")}
          </p>
          <Box paddingBlockStart="200">
            <Button url={upgradeUrl(minimumPlan("erpSync"))} variant="primary">{`See ${minimumPlanName("erpSync")}`}</Button>
          </Box>
          {"keptConnection" in data && data.keptConnection && (
            <Box paddingBlockStart="300">
              <BlockStack gap="200">
                <Text as="p" variant="bodyMd">Your ERP connection is paused: nothing syncs until you upgrade. You can disconnect it.</Text>
                <Form method="post">
                  <input type="hidden" name="intent" value="disconnect" />
                  <Button submit tone="critical">Disconnect ERP</Button>
                </Form>
              </BlockStack>
            </Box>
          )}
          <Box paddingBlockStart="200">
            <Text as="p" tone="subdued" variant="bodySm">
              Need enterprise-scale sync (bi-directional NetSuite, high volume)? Email{" "}
              <PolarisLink url={`mailto:${data.supportEmail}?subject=${encodeURIComponent("Enterprise ERP sync")}`} target="_blank">
                {data.supportEmail}
              </PolarisLink>{" "}
              and tell us what you need.
            </Text>
          </Box>
        </Banner>
      </Page>
    );
  }

  const runExport = () => {
    const fd = new FormData();
    fd.set("intent", "run-export");
    submit(fd, { method: "post" });
  };

  const syncLog = (
    <Card padding="0" key="log">
      <Box padding="400">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">Sync log</Text>
          <Text as="p" tone="subdued" variant="bodySm">
            Inbound stock updates the oversell guard; paid and approved orders export automatically. A sync
            failure never blocks a Shopify order — it shows here so you can retry it.
          </Text>
        </BlockStack>
      </Box>
      {data.logs.length === 0 ? (
        <EmptyList
          heading="Nothing synced yet"
          action={c ? { content: "Run export now", onAction: runExport, loading: busyIntent === "run-export" } : undefined}
        >
          <p>
            {c
              ? "Orders queue for export once they're paid or approved. Run the queue now, or let the scheduler do it."
              : "Connect your ERP below. Stock updates and order exports will appear here."}
          </p>
        </EmptyList>
      ) : (
        <IndexTable resourceName={{ singular: "sync", plural: "syncs" }} itemCount={data.logs.length} selectable={false} headings={[{ title: "Direction" }, { title: "Entity" }, { title: "Status" }, { title: "Detail" }, { title: "Actions", hidden: true }]}>
          {data.logs.map((l, i) => (
            <IndexTable.Row id={l.id} key={l.id} position={i}>
              <IndexTable.Cell>{l.direction === "INBOUND_STOCK" ? "Inbound stock" : "Outbound order"}</IndexTable.Cell>
              <IndexTable.Cell>{l.entity}</IndexTable.Cell>
              <IndexTable.Cell><Badge tone={STATUS_TONE[l.status] ?? "attention"}>{STATUS_LABELS[l.status] ?? l.status}</Badge></IndexTable.Cell>
              <IndexTable.Cell>
                <Text as="span" tone={l.status === "FAILED" ? "critical" : "subdued"} variant="bodySm">
                  {l.error ?? (l.remoteId ? `→ ${l.remoteId}` : l.status === "SYNCED" ? "Synced" : `Attempt ${l.attempts}`)}
                </Text>
              </IndexTable.Cell>
              <IndexTable.Cell>
                {l.status === "FAILED" && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="retry" />
                    <input type="hidden" name="logId" value={l.id} />
                    <Button submit size="micro" accessibilityLabel={`Retry sync for ${l.entity}`} loading={busyIntent === "retry" && nav.formData?.get("logId") === l.id}>Retry</Button>
                  </Form>
                )}
              </IndexTable.Cell>
            </IndexTable.Row>
          ))}
        </IndexTable>
      )}
    </Card>
  );

  const connection = (
    <Card key="connection">
      <BlockStack gap="300">
        <Form method="post" id="erp-connection">
          <input type="hidden" name="intent" value="save" />
          <BlockStack gap="300">
            <BlockStack gap="100">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="h2" variant="headingMd">Connection</Text>
                {c ? (
                  <Badge tone={c.status === "CONNECTED" ? "success" : "critical"}>
                    {`${CONNECTION_LABELS[c.status] ?? c.status}${c.sandbox ? " · Sandbox" : ""}`}
                  </Badge>
                ) : (
                  <Badge>Not connected</Badge>
                )}
              </InlineStack>
              <Text as="p" tone="subdued" variant="bodySm">
                {c ? `${erpKindName(c.kind as ErpKind)} · ` : ""}Credentials are stored encrypted and never logged.
              </Text>
            </BlockStack>
            <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
              <Select label="Connection type" name="kind" options={data.kinds.map((k) => ({ label: k.name, value: k.id }))} value={kind} onChange={setKind} />
              <Select label="Source of truth for stock" name="sourceOfTruth" options={[{ label: "Shopify", value: "SHOPIFY" }, { label: "ERP", value: "ERP" }]} value={sourceOfTruth} onChange={setSourceOfTruth} />
              <TextField label="Endpoint (webhook URL or SFTP host)" name="endpoint" value={endpoint} onChange={setEndpoint} autoComplete="off" placeholder="https://erp.example.com/hooks/mannon" />
              <TextField label="Secret or credentials" name="secret" type="password" value={secret} onChange={setSecret} autoComplete="off" helpText={c?.hasSecret ? "A secret is stored (encrypted). Leave blank to keep it." : "Stored encrypted; used as the bearer token and inbound secret."} />
            </InlineGrid>
            <TextField label="Field mapping (JSON)" name="config" value={config} onChange={setConfig} multiline={3} autoComplete="off" helpText="Optional. Leave as {} to use the default mapping." />
            <Checkbox label="Sandbox (dry run) mode" name="sandbox" checked={sandbox} onChange={setSandbox} helpText="Exports are logged but not sent to your ERP." />
          </BlockStack>
        </Form>
        {/* Outside the Save form: a nested <form> is invalid HTML and broke Disconnect. */}
        {c && (
          <InlineStack>
            <ConfirmAction
              label="Disconnect"
              variant="tertiary"
              title="Disconnect your ERP?"
              message="Stock updates and order exports stop until you connect again. Your sync log is kept."
              confirmLabel="Disconnect ERP"
              fields={{ intent: "disconnect" }}
            />
          </InlineStack>
        )}
      </BlockStack>
    </Card>
  );

  return (
    <Page
      backAction={{ content: "Integrations", url: "/app/integrations" }}
      primaryAction={
        c ? { content: "Run export now", onAction: runExport, loading: busyIntent === "run-export" } : undefined
      }
    >
      <TitleBar title="ERP sync" />
      <ContextualSaveBar
        id="erp-connection-save-bar"
        dirty={connDirty}
        saving={busyIntent === "save"}
        onSave={() => (document.getElementById("erp-connection") as HTMLFormElement | null)?.requestSubmit()}
        onDiscard={discardConn}
      />
      <BlockStack gap="500">
        {actionData?.ok === true && <Banner tone="success" title={actionData.message} />}
        {actionData?.ok === false && <Banner tone="critical" title={actionData.error} />}
        {data.lagging && (
          <Banner tone="warning" title="Sync lag detected">
            <p>No successful sync in over 2 hours. Check your ERP connection.</p>
          </Banner>
        )}

        {/* Connected: status + log first. Not connected yet: the connection form is the job. */}
        {c ? [syncLog, connection] : [connection, syncLog]}

        {c && (
          <DisclosureCard
            title="Inbound stock (test tool)"
            subtitle="For testing only: paste stock levels to check how an inbound update from your ERP is applied."
            badge={<Badge>Test</Badge>}
          >
            <Form method="post">
              <input type="hidden" name="intent" value="simulate-stock" />
              <BlockStack gap="300">
                <TextField
                  label="Stock levels (variant ID, quantity — one per line)"
                  name="stock"
                  value={stock}
                  onChange={setStock}
                  multiline={3}
                  autoComplete="off"
                  placeholder={"gid://shopify/ProductVariant/1,0\ngid://shopify/ProductVariant/2,24"}
                />
                <InlineStack><Button submit loading={busyIntent === "simulate-stock"}>Apply stock update</Button></InlineStack>
              </BlockStack>
            </Form>
          </DisclosureCard>
        )}
      </BlockStack>
    </Page>
  );
}
