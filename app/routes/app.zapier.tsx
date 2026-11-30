import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Form, isRouteErrorResponse, useActionData, useLoaderData, useNavigation, useRouteError } from "@remix-run/react";
import { Badge, Banner, BlockStack, Box, Button, Card, IndexTable, InlineStack, List, Page, Text, TextField } from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { useState } from "react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { SectionTabs } from "../components/SectionTabs";
import { ConfirmAction } from "../components/ConfirmAction";
import { CopyPanel } from "../components/CopyPanel";
import { featureAvailable, lockedMessage, minimumPlanName, shopPlanHandle } from "../lib/plan-features";
import { ZAPIER_ENABLED, ZAPIER_TRIGGERS, MAX_API_KEYS } from "../lib/zapier";
import { formatDateTime } from "../lib/format";
import { createApiKey, listApiKeys, revokeApiKey } from "../services/zapier.server";

/** Settings › Integrations › Zapier: make a key, paste it into Zapier, pick a trigger. */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  if (!ZAPIER_ENABLED()) throw new Response("Not found", { status: 404 });
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: session.shop }, select: { plan: true, legacyPlan: true } });
  return {
    unlocked: featureAvailable("zapier", shopPlanHandle(shop)),
    keys: await listApiKeys(session.shop),
    triggers: ZAPIER_TRIGGERS.map(({ key, label, description }) => ({ key, label, description })),
    // The Mannon app in Zapier, while it's invite-only (set when it's published there).
    zapierUrl: process.env.MANNON_ZAPIER_INVITE_URL || null,
  };
};

type ActionResult = { ok: true; message: string; key?: string } | { ok: false; error: string };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionResult> => {
  const { session } = await authenticate.admin(request);
  if (!ZAPIER_ENABLED()) throw new Response("Not found", { status: 404 });
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  if (intent === "create") {
    const made = await createApiKey(session.shop, String(form.get("name") ?? "Zapier"));
    return made.ok ? { ok: true, message: "API key made.", key: made.key } : { ok: false, error: made.error };
  }
  if (intent === "revoke") {
    const done = await revokeApiKey(session.shop, String(form.get("id") ?? ""));
    return done ? { ok: true, message: "Key revoked. Zaps using it stop at their next check." } : { ok: false, error: "This key was already revoked." };
  }
  return { ok: false, error: "Unknown action." };
};

export default function Zapier() {
  const { unlocked, keys, triggers, zapierUrl } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const nav = useNavigation();
  const making = nav.state === "submitting" && nav.formData?.get("intent") === "create";
  const [name, setName] = useState("Zapier");

  return (
    <Page backAction={{ content: "Integrations", url: "/app/integrations" }} title="Zapier">
      <TitleBar title="Zapier" />
      <SectionTabs active="integrations" />
      <BlockStack gap="400">
        {actionData?.ok === false && <Banner tone="critical" title={actionData.error} />}
        {actionData?.ok === true && !actionData.key && <Banner tone="success" title={actionData.message} />}
        {actionData?.ok === true && actionData.key && (
          <CopyPanel
            title="Your API key"
            description="Paste it into Zapier when it asks for your Mannon API key. It isn’t shown again: if you lose it, make a new one and revoke this one."
            text={actionData.key}
            toast="API key copied"
            copyLabel="Copy key"
          />
        )}
        {!unlocked && (
          <Banner tone="info" title={`Zapier is on ${minimumPlanName("zapier")}`} action={{ content: "Compare plans", url: "/app/plans" }}>
            <p>{lockedMessage("zapier")} Keys you already made stop working below it, and start again when you upgrade.</p>
          </Banner>
        )}

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">Connect Zapier</Text>
            <List type="number">
              <List.Item>Make an API key below.</List.Item>
              <List.Item>In Zapier, start a Zap, choose Mannon, and paste the key when asked.</List.Item>
              <List.Item>Pick what starts the Zap, then send it anywhere Zapier reaches: a spreadsheet, Slack, your CRM.</List.Item>
            </List>
            {zapierUrl ? (
              <InlineStack>
                <Button url={zapierUrl} target="_blank" accessibilityLabel="Open Mannon in Zapier (opens in a new tab)">Open Mannon in Zapier</Button>
              </InlineStack>
            ) : (
              <Text as="p" tone="subdued">Mannon’s Zapier app isn’t listed in Zapier yet. Contact Mannon support for an invite link.</Text>
            )}
            {unlocked && (
              <Form method="post">
                <input type="hidden" name="intent" value="create" />
                <InlineStack gap="300" blockAlign="end" wrap>
                  <Box minWidth="240px">
                    <TextField label="Key name" name="name" value={name} onChange={setName} autoComplete="off" helpText="So you can tell your keys apart." maxLength={60} />
                  </Box>
                  <Button submit variant="primary" loading={making} disabled={keys.length >= MAX_API_KEYS}>Make API key</Button>
                </InlineStack>
              </Form>
            )}
            <Text as="p" tone="subdued" variant="bodySm">
              Zapier can read your quotes through this key (company, buyer name and email, status, and the totals Shopify calculated). It can’t change anything in Mannon or Shopify.
            </Text>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">What can start a Zap</Text>
            {triggers.map((t) => (
              <BlockStack key={t.key} gap="050">
                <Text as="h3" variant="headingSm">{t.label}</Text>
                <Text as="p" tone="subdued">{t.description}</Text>
              </BlockStack>
            ))}
            <Text as="p" tone="subdued" variant="bodySm">Zapier checks Mannon every few minutes, so a Zap can start a few minutes after it happens.</Text>
          </BlockStack>
        </Card>

        <Card padding="0">
          <Box padding="400">
            <Text as="h2" variant="headingMd">API keys</Text>
          </Box>
          {keys.length === 0 ? (
            <Box padding="400" paddingBlockStart="0">
              <Text as="p" tone="subdued">No keys yet. Make one above to connect Zapier.</Text>
            </Box>
          ) : (
            <IndexTable
              resourceName={{ singular: "key", plural: "keys" }}
              itemCount={keys.length}
              selectable={false}
              headings={[{ title: "Name" }, { title: "Key starts with" }, { title: "Made" }, { title: "Last used" }, { title: "Actions", hidden: true }]}
            >
              {keys.map((k, i) => (
                <IndexTable.Row id={k.id} key={k.id} position={i}>
                  <IndexTable.Cell>{k.name}</IndexTable.Cell>
                  <IndexTable.Cell><Badge>{`${k.prefix}…`}</Badge></IndexTable.Cell>
                  <IndexTable.Cell>{formatDateTime(k.createdAt)}</IndexTable.Cell>
                  <IndexTable.Cell>{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Not used yet"}</IndexTable.Cell>
                  <IndexTable.Cell>
                    <ConfirmAction
                      label="Revoke"
                      size="micro"
                      variant="tertiary"
                      title={`Revoke “${k.name}”?`}
                      message="Zaps using this key stop at their next check. This can’t be undone; make a new key to reconnect."
                      confirmLabel="Revoke key"
                      fields={{ intent: "revoke", id: k.id }}
                    />
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}

export function ErrorBoundary() {
  // Zapier is switched off (MANNON_FF_ZAPIER): the loader 404s. Say so plainly,
  // rather than "couldn't load", which suggests something broke.
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <Page backAction={{ content: "Integrations", url: "/app/integrations" }}>
        <TitleBar title="Zapier" />
        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">Zapier isn’t available</Text>
            <Text as="p" tone="subdued">
              Mannon doesn’t connect to Zapier at the moment. Your other integrations are on the Integrations page.
            </Text>
            <InlineStack>
              <Button url="/app/integrations">Go to Integrations</Button>
            </InlineStack>
          </BlockStack>
        </Card>
      </Page>
    );
  }
  return (
    <Page>
      <TitleBar title="Zapier" />
      <Banner tone="critical" title="We couldn’t load Zapier settings" action={{ content: "Try again", url: "/app/zapier" }}>
        <p>Your keys and Zaps are safe. Reload the page, and if this keeps happening contact Mannon support.</p>
      </Banner>
    </Page>
  );
}
