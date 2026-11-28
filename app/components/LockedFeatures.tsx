import { useRouteLoaderData } from "@remix-run/react";
import { Badge, BlockStack, Box, Button, Card, Divider, InlineStack, Link, Text } from "@shopify/polaris";
import { lockedTabs, type NavFlags } from "../lib/nav";
import type { PlanHandle } from "../lib/billing-v3";

/**
 * One card per section for the features the store's plan doesn't include
 * (in place of tabs that only showed an upgrade page). Each row names the
 * plan that includes it and links to the page that explains it; one button
 * compares plans. Renders nothing when the plan includes everything.
 */
export function LockedFeatures({ group }: { group: string }) {
  const shell = useRouteLoaderData("routes/app") as { nav?: NavFlags; plan?: PlanHandle } | undefined;
  if (!shell?.plan) return null;
  const locked = lockedTabs(group, shell.nav, shell.plan);
  if (locked.length === 0) return null;
  return (
    <Card>
      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="center" gap="200">
          <Text as="h2" variant="headingMd">
            More with a higher plan
          </Text>
          <Button url="/app/plans">Compare plans</Button>
        </InlineStack>
        <BlockStack gap="0">
          {locked.map((t, i) => (
            <Box key={t.id}>
              {i > 0 && <Divider />}
              <Box paddingBlock="300">
                <InlineStack align="space-between" blockAlign="center" gap="300" wrap={false}>
                  <BlockStack gap="050">
                    <Link url={t.url} removeUnderline>
                      <Text as="span" fontWeight="semibold">
                        {t.label}
                      </Text>
                    </Link>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {t.pitch}
                    </Text>
                  </BlockStack>
                  <Badge>{t.planName}</Badge>
                </InlineStack>
              </Box>
            </Box>
          ))}
        </BlockStack>
      </BlockStack>
    </Card>
  );
}
