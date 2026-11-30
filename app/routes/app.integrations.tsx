import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Badge, Banner, BlockStack, Box, Button, Card, Divider, InlineStack, Page, Text } from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { SectionTabs } from "../components/SectionTabs";
import { EMAIL_ENABLED, emailDeliveryEnabled } from "../services/mailer.server";
import { integrationRows } from "../lib/integrations";
import { ZAPIER_ENABLED } from "../lib/zapier";
import { navFlags } from "../lib/nav";
import { shopPlanHandle } from "../lib/plan-features";

/** Settings › Integrations: every connection on one page, with its plan. */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = await prisma.shop.findUnique({
    where: { shopifyDomain: session.shop },
    select: { id: true, plan: true, legacyPlan: true, claudeEnabled: true },
  });
  const [accounting, erp, zapierKeys] = shop
    ? await Promise.all([
        prisma.accountingConnection.findFirst({ where: { shopId: shop.id }, select: { provider: true, status: true }, orderBy: { connectedAt: "desc" } }),
        prisma.erpConnection.findUnique({ where: { shopId: shop.id }, select: { kind: true, status: true } }),
        prisma.apiKey.count({ where: { shopId: shop.id, revokedAt: null } }),
      ])
    : [null, null, 0];
  const flags = navFlags(process.env);
  return {
    rows: integrationRows({
      plan: shopPlanHandle(shop),
      flags: { erp: flags.erp, accounting: flags.accounting, email: EMAIL_ENABLED(), zapier: ZAPIER_ENABLED(), payments: flags.payments, agency: flags.agency },
      emailConnected: emailDeliveryEnabled(),
      claudeEnabled: shop?.claudeEnabled ?? true,
      accounting: accounting ? { provider: accounting.provider, status: accounting.status } : null,
      erp: erp ? { kind: erp.kind, status: erp.status } : null,
      zapierKeys,
    }),
  };
};

export default function Integrations() {
  const { rows } = useLoaderData<typeof loader>();
  return (
    <Page>
      <TitleBar title="Integrations" />
      <SectionTabs active="integrations" />
      <Card>
        <BlockStack gap="0">
          {rows.map((r, i) => (
            <Box key={r.id}>
              {i > 0 && <Divider />}
              <Box paddingBlock="400">
                <InlineStack align="space-between" blockAlign="center" gap="400" wrap={false}>
                  <BlockStack gap="100">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="h2" variant="headingSm">
                        {r.name}
                      </Text>
                      <Badge>{r.planLabel}</Badge>
                    </InlineStack>
                    <Text as="p" tone="subdued">
                      {r.what}
                    </Text>
                  </BlockStack>
                  <InlineStack gap="300" blockAlign="center" wrap={false}>
                    <Badge tone={r.tone}>{r.status}</Badge>
                    <Button url={r.action.url} accessibilityLabel={`${r.action.content}: ${r.name}`}>
                      {r.action.content}
                    </Button>
                  </InlineStack>
                </InlineStack>
              </Box>
            </Box>
          ))}
        </BlockStack>
      </Card>
    </Page>
  );
}

export function ErrorBoundary() {
  return (
    <Page>
      <TitleBar title="Integrations" />
      <Banner tone="critical" title="We couldn’t load your integrations" action={{ content: "Try again", url: "/app/integrations" }}>
        <p>Your connections are safe. Reload the page, and if this keeps happening contact Mannon support.</p>
      </Banner>
    </Page>
  );
}
