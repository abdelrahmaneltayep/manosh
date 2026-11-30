import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Form, useLoaderData, useNavigation } from "@remix-run/react";
import {
  Page,
  Card,
  BlockStack,
  InlineGrid,
  InlineStack,
  Text,
  Badge,
  Banner,
  Button,
  Box,
  List,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { syncShopPlan, managedPricingUrlFor } from "../services/billing.server";
import { getShopSettings } from "../services/settings.server";
import { getQuoteUsage } from "../services/plan-limits.server";
import { SectionTabs } from "../components/SectionTabs";
import {
  PLAN_PRICING_V3,
  PLAN_DISPLAY_NAME,
  selectedPlanHandle,
  planIndex,
  NO_PER_ORDER_FEES_COPY,
  type PlanHandle,
} from "../lib/billing-v3";

/** The published ladder, in order. `free` is the downgrade target, not a charge. */
const LADDER: PlanHandle[] = ["free", "starter", "growth", "scale"];

/** Honest, plain-language highlights per plan (Polaris content guidelines). */
const HIGHLIGHTS: Record<PlanHandle, string[]> = {
  free: ["Up to 10 quotes / month", "1 company account", "Quick order + reorder"],
  starter: ["Unlimited quotes", "5 company accounts", "1 custom price list", "Storefront quote widget"],
  growth: [
    "Everything in Starter",
    "✦ Draft with Claude on every screen",
    "Net terms + deposits",
    "25 company accounts · 10 price lists",
    "Make-an-Offer rules + full analytics",
  ],
  scale: [
    "Everything in Growth",
    "Sales-rep portal",
    "Accounting + ERP sync",
    "White-label / agency mode",
    "Unlimited companies, price lists & offer rules",
  ],
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing } = await authenticate.admin(request);
  const status = await syncShopPlan(request, session.shop, billing);
  const settings = await getShopSettings(session.shop);
  const usage = settings ? await getQuoteUsage(settings.id) : null;

  const shop = await prisma.shop.findUnique({
    where: { shopifyDomain: session.shop },
    select: { plan: true, legacyPlan: true },
  });
  // The plan Shopify holds a subscription for, or null when the merchant hasn't
  // chosen one (fresh install, reinstall, cancelled). Nothing is shown as
  // "Current" in that state: the app must agree with Shopify's own Billing card
  // (App Store review 1.2.2).
  const current = selectedPlanHandle(shop?.plan ?? null, shop?.legacyPlan ?? false);
  // ?upgrade=growth — set by every "Upgrade" / "See Growth" button (lib/upgrade.ts)
  // so this page can say why the merchant is here and highlight the plan they need.
  const asked = (new URL(request.url).searchParams.get("upgrade") || "").toLowerCase();
  const needed = (LADDER as string[]).includes(asked) ? (asked as PlanHandle) : null;
  return {
    current,
    needed: needed && (!current || planIndex(needed) > planIndex(current)) ? needed : null,
    usage,
    paid: Boolean(status.plan),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  // Shopify App Pricing (managed): the app never creates, changes or cancels a
  // charge. Every plan action opens Shopify's hosted plan-selection page, which
  // handles approval, trial, proration and downgrade to Free. It's on
  // admin.shopify.com, so redirect at the top level (out of the app iframe).
  // The app handle in the URL is read from the Admin API, never guessed
  // (review 1.2.2: a wrong handle 404s on Shopify's side).
  const { session, admin, redirect } = await authenticate.admin(request);
  return redirect(await managedPricingUrlFor(admin, session.shop), { target: "_top" });
};

function dollars(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

export default function Plans() {
  const { current, needed, usage, paid } = useLoaderData<typeof loader>();
  // The one highlighted (primary) plan: the plan a feature asked for, else the
  // next plan up from the current one. A Scale merchant sees no primary button,
  // and neither does a merchant with no plan yet: that choice is theirs.
  const next = current ? LADDER[planIndex(current) + 1] ?? null : null;
  const highlight: PlanHandle | null = needed ?? next;
  const nav = useNavigation();
  const submitting = nav.state === "submitting";
  const pendingPlan = submitting ? String(nav.formData?.get("plan") ?? "") : null;

  return (
    <Page>
      <TitleBar title="Plan" />
      <SectionTabs active="plan" />
      <BlockStack gap="400">
        {/* Where the store stands, in one line (slice 11). With no plan chosen in
            Shopify yet, Free limits apply, but Free isn't shown as Current
            (App Store review 1.2.2). */}
        {usage && (
          <Card>
            <InlineStack align="space-between" blockAlign="center" gap="200">
              <Text as="p" variant="bodyMd" fontWeight="semibold">
                {`${current ? PLAN_DISPLAY_NAME[current] : "Free"} plan · ${
                  usage.cap === null ? `${usage.used} active quotes this month, no limit` : `${usage.used} of ${usage.cap} quotes this month`
                }`}
              </Text>
              {paid && (
                <Form method="post">
                  <Button submit variant="plain">Change or cancel in Shopify</Button>
                </Form>
              )}
            </InlineStack>
          </Card>
        )}
        {usage && usage.cap !== null && usage.used >= usage.cap && (
          <Banner tone="info" title="You’ve used this month’s quotes">
            <p>
              New requests still arrive. You can reply to them once you choose a plan with more quotes, or
              when older quotes expire or are ordered.
            </p>
          </Banner>
        )}
        {needed && (
          <Banner tone="info" title={`That feature is on the ${PLAN_DISPLAY_NAME[needed]} plan`}>
            <p>
              Choose {PLAN_DISPLAY_NAME[needed]} or a higher plan below. Shopify shows the
              price and free trial before anything changes.
            </p>
          </Banner>
        )}
        {!current && (
          <Banner tone="info" title="You haven’t chosen a plan yet">
            <p>
              Until you choose one, Mannon works within the Free plan’s limits. Pick any
              plan below, Free included. Shopify’s plan page opens so you can confirm it.
            </p>
          </Banner>
        )}
        <Text as="p" tone="subdued" variant="bodySm">
          {NO_PER_ORDER_FEES_COPY}
        </Text>

        <InlineGrid columns={{ xs: 1, sm: 2, lg: 4 }} gap="400">
          {LADDER.map((handle) => {
            const price = PLAN_PRICING_V3[handle];
            const isCurrent = handle === current;
            const isDowngrade = current !== null && planIndex(handle) < planIndex(current);
            const cta = isCurrent
              ? "Current plan"
              : handle === "free" && isDowngrade
                ? "Downgrade to Free"
                : isDowngrade
                  ? `Switch to ${PLAN_DISPLAY_NAME[handle]}`
                  : `Choose ${PLAN_DISPLAY_NAME[handle]}`;
            return (
              <Card key={handle}>
                <BlockStack gap="300">
                  <InlineStack align="space-between" blockAlign="center">
                    <Text as="h2" variant="headingMd">
                      {PLAN_DISPLAY_NAME[handle]}
                    </Text>
                    {isCurrent && <Badge tone="success">Current</Badge>}
                  </InlineStack>
                  <Text as="p" variant="headingLg">
                    {dollars(price.monthlyCents)}
                    <Text as="span" variant="bodySm" tone="subdued">
                      {" "}
                      / month
                    </Text>
                  </Text>
                  {price.trialDays > 0 && (
                    <Text as="span" variant="bodySm" tone="subdued">
                      {price.trialDays}-day free trial
                    </Text>
                  )}
                  <Box minHeight="132px">
                    <List type="bullet">
                      {HIGHLIGHTS[handle].map((h) => (
                        <List.Item key={h}>{h}</List.Item>
                      ))}
                    </List>
                  </Box>
                  {isCurrent ? (
                    <Button disabled>Current plan</Button>
                  ) : (
                    <Form method="post">
                      <input type="hidden" name="plan" value={handle} />
                      <Button
                        submit
                        variant={handle === highlight ? "primary" : "secondary"}
                        loading={pendingPlan === handle}
                        tone={handle === "free" && isDowngrade ? "critical" : undefined}
                      >
                        {cta}
                      </Button>
                    </Form>
                  )}
                </BlockStack>
              </Card>
            );
          })}
        </InlineGrid>

        <Text as="p" tone="subdued" variant="bodySm">
          Plans are billed and managed by Shopify. Choosing a plan opens
          Shopify&rsquo;s secure plan page, where your subscription, free trial
          and any change take effect.
        </Text>
      </BlockStack>
    </Page>
  );
}
