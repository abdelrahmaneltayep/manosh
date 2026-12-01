import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs, SerializeFrom } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { useFetcher, useLoaderData, useRevalidator } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  Badge,
  Banner,
  BlockStack,
  InlineGrid,
  InlineStack,
  Box,
  Button,
  Divider,
  ProgressBar,
  Collapsible,
  ChoiceList,
  Link as PolarisLink,
} from "@shopify/polaris";
import { TitleBar, useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getDashboardMetrics } from "../services/dashboard.server";
import { shouldPromptReview, markReviewPromptShown } from "../services/review-prompt.server";
import { getAttentionCounts, getSetupProgress, dismissSetupGuide, lastStorefrontRequestAt } from "../services/home.server";
import { syncShopPlan } from "../services/billing.server";
import { selectedPlanHandle } from "../lib/billing-v3";
import { isGrowthTier } from "../lib/billing";
import { featureAvailable, shopPlanHandle } from "../lib/plan-features";
import { ensureAlertEmails } from "../services/merchant-alerts.server";
import { requestReview } from "../lib/review-request";
import { attentionItems, guideSteps, setupSteps, setupProgress, storefrontStatus, type AttentionItem, type SetupStep, type StorefrontStatus } from "../lib/home";
import { themeEditorUrl } from "../lib/theme-deep-links";
import { navFlags } from "../lib/nav";
import { EXPIRING_SOON_DAYS } from "../lib/dashboard";
import { quoteStatusBadge } from "../lib/quote-status";
import { formatDate, formatDuration, formatMoney } from "../lib/format";
import { claudeAccess } from "../config/plans";
import { SetupAssistantCard } from "../components/SetupAssistantCard";
import { checkReadiness, loadAnswers, onboardingProgress, saveAnswers, startPracticeQuote } from "../services/onboarding.server";
import { channelLabel, parseAnswers, ONBOARDING_LANGS, LANG_NAMES } from "../lib/onboarding";

// Metrics as they arrive on the client (Dates serialized to strings by Remix).
type Metrics = NonNullable<SerializeFrom<typeof loader>["metrics"]>;

/**
 * Home — the App Home "homepage" pattern, ordered by the merchant's jobs
 * (docs/ux-audit.md):
 *   1. Needs your attention — every inbox with work waiting, one click away.
 *   2. Setup guide — progress, collapsible, dismissible (replaces the 12
 *      onboarding banners that used to stack on Settings).
 *   3. Performance — revenue Mannon made + the four headline metrics (F5,
 *      built from the append-only Event stream; read-only, never computes money).
 */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing, admin } = await authenticate.admin(request);
  // New installs: alerts go to the store's Shopify contact email until changed.
  await ensureAlertEmails(session.shop, admin);
  // Home is where Shopify returns the merchant after they approve a plan, so
  // read the plan from Shopify first: "Choose a plan" must agree with Shopify's
  // own Billing card the moment they land (App Store review 1.2.2).
  await syncShopPlan(request, session.shop, billing);
  const shop = await prisma.shop.findUnique({
    where: { shopifyDomain: session.shop },
    select: { id: true, plan: true, legacyPlan: true, quoteWidgetEnabled: true, claudeTrialStartedAt: true, claudeEnabled: true },
  });
  const flags = navFlags(process.env);
  if (!shop) {
    return { metrics: null, promptReview: false, attention: [], steps: [] as SetupStep[], setupDismissed: false, planSelected: true, analyticsOn: flags.analytics, storefront: null, setupAssistant: false, welcome: false, tailoredTo: null as string | null };
  }
  const planSelected = selectedPlanHandle(shop.plan, shop.legacyPlan) !== null;
  const [metrics, promptReview, counts, progress, lastRequestAt] = await Promise.all([
    getDashboardMetrics(shop.id),
    shouldPromptReview(shop.id),
    getAttentionCounts(shop.id),
    getSetupProgress(shop.id),
    lastStorefrontRequestAt(shop.id),
  ]);
  const storefront = storefrontStatus({
    featureOn: flags.quoteRequests,
    buttonOn: shop.quoteWidgetEnabled === true,
    lastRequestAt: lastRequestAt?.toISOString() ?? null,
    themeEditorUrl: themeEditorUrl(session.shop, process.env.SHOPIFY_API_KEY, "quote_button"),
  });
  // Setup guide v2: welcome answers, Shopify readiness and practice progress (only while the guide shows).
  const [answers, readiness, onboarding] = progress.dismissed
    ? [null, null, { practiceSent: true, realQuoteSent: progress.hasSentQuote }]
    : await Promise.all([loadAnswers(shop.id), checkReadiness(shop.id, admin), onboardingProgress(shop.id)]);
  const growthTier = isGrowthTier(shop.plan);
  const steps = guideSteps(setupSteps({
    quoteWidget: flags.quoteRequests,
    catalogs: flags.catalogs,
    credit: flags.credit,
    tax: flags.tax,
    i18n: flags.i18n,
    payments: flags.payments,
    erp: flags.erp,
    accounting: flags.accounting,
    reps: flags.reps,
    catalogSharing: flags.catalogSharing,
    growthTier,
    scaleTier: featureAvailable("salesReps", shopPlanHandle(shop)),
    planSelected,
    ...progress,
    readiness,
    storefrontLive: shop.quoteWidgetEnabled === true && lastRequestAt != null,
    practiceSent: onboarding.practiceSent,
    realQuoteSent: onboarding.realQuoteSent,
    answers,
    emailOn: process.env.MANNON_FF_EMAIL === "true",
  }));
  // Only count work the shop's plan lets the merchant act on: a count that
  // leads to an upgrade-only page ("14 offers to review" on Free) is noise.
  const handle = shopPlanHandle(shop);
  const attention = attentionItems(counts, {
    quoteRequests: flags.quoteRequests,
    offers: flags.offers && featureAvailable("makeAnOffer", handle),
    wholesale: flags.wholesale,
    catalogSharing: flags.catalogSharing && featureAvailable("catalogSharing", handle),
    credit: flags.credit && featureAvailable("netTerms", handle),
    tax: flags.tax && growthTier, // verifying certificates is part of Growth's tax workflow
  });
  // The setup assistant shows where Claude is on for this store (plan or trial, and switched on).
  const setupAssistant = claudeAccess(shop, new Date()).allowed && shop.claudeEnabled !== false;
  const welcome = !progress.dismissed && answers === null;
  return { metrics, promptReview, attention, steps, setupDismissed: progress.dismissed, planSelected, analyticsOn: flags.analytics, storefront, setupAssistant, welcome, tailoredTo: channelLabel(answers?.channel ?? null) };
};

// Two acknowledgements, both append-only Events so they survive reloads:
// hiding the setup guide, and Shopify's review modal having been shown
// (REVIEW_PROMPT_SHOWN, at most once).
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: session.shop }, select: { id: true } });
  if (!shop) return { ok: true };
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "review");
  if (intent === "onboarding") {
    // Welcome card: codes only (no PII). Skipping saves an empty answer so the card goes away.
    await saveAnswers(shop.id, parseAnswers({ channel: form.get("channel"), companies: form.get("companies"), langs: String(form.get("langs") ?? ""), skipped: form.get("skipped") }));
    return { ok: true };
  }
  if (intent === "start-practice") {
    const started = await startPracticeQuote(session.shop, admin);
    if (started.ok) return redirect(`/app/quotes/${started.quoteId}`);
    return { ok: false as const, error: started.error };
  }
  if (intent === "dismiss-setup") await dismissSetupGuide(shop.id);
  else await markReviewPromptShown(shop.id);
  return { ok: true };
};

function StorefrontCard({ status }: { status: StorefrontStatus }) {
  return (
    <Card>
      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="center" gap="300">
          <Text as="h2" variant="headingMd">
            Storefront
          </Text>
          <Badge tone={status.on ? "success" : "attention"}>{status.label}</Badge>
        </InlineStack>
        <Text as="p" tone="subdued">
          {status.detail}
          {status.lastRequestAt ? ` Last request: ${formatDate(status.lastRequestAt)}.` : ""}
        </Text>
        <InlineStack>
          <Button
            url={status.primary.url}
            target={status.primary.newTab ? "_blank" : undefined}
            accessibilityLabel={status.primary.newTab ? "Open the theme editor in a new tab with the Request a Quote block placed" : undefined}
          >
            {status.primary.content}
          </Button>
        </InlineStack>
      </BlockStack>
    </Card>
  );
}

function AttentionCard({ items }: { items: AttentionItem[] }) {
  return (
    <Card>
      <BlockStack gap="300">
        <Text as="h2" variant="headingMd">
          Needs your attention
        </Text>
        {items.length === 0 ? (
          <Text as="p" tone="subdued">
            You&rsquo;re all caught up. New quotes, requests and offers show up here as they arrive.
          </Text>
        ) : (
          <BlockStack gap="0">
            {items.map((item, i) => (
              <Box key={item.id}>
                {i > 0 && <Divider />}
                <Box paddingBlock="300">
                  <InlineStack align="space-between" blockAlign="center" gap="300" wrap={false}>
                    <InlineStack gap="300" blockAlign="center" wrap={false}>
                      <Badge tone="attention">{String(item.count)}</Badge>
                      <Text as="span" variant="bodyMd">
                        {item.label.replace(/^\d+\s/, "")}
                      </Text>
                    </InlineStack>
                    <Button url={item.url} accessibilityLabel={`${item.action}: ${item.label}`}>
                      {item.action}
                    </Button>
                  </InlineStack>
                </Box>
              </Box>
            ))}
          </BlockStack>
        )}
      </BlockStack>
    </Card>
  );
}

function StepMarker({ done }: { done: boolean }) {
  return (
    <div
      aria-hidden="true"
      style={{
        width: 20,
        height: 20,
        flex: "0 0 20px",
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 12,
        lineHeight: 1,
        color: "var(--p-color-text-inverse)",
        background: done ? "var(--p-color-bg-fill-success)" : "transparent",
        border: done ? "none" : "1.5px dashed var(--p-color-border-secondary)",
      }}
    >
      {done ? "✓" : ""}
    </div>
  );
}

/**
 * App Home setup-guide composition: progress as text + bar, the whole guide
 * collapses, each step collapses with only the first unfinished one open, and
 * the guide can be dismissed for good.
 */
function SetupGuide({ steps, tailoredTo }: { steps: SetupStep[]; tailoredTo: string | null }) {
  const fetcher = useFetcher();
  const practice = useFetcher<{ ok?: boolean; error?: string }>();
  const { done, total } = setupProgress(steps);
  const firstOpen = steps.find((s) => !s.done)?.id ?? null;
  const [guideOpen, setGuideOpen] = useState(true);
  const [openStep, setOpenStep] = useState<string | null>(firstOpen);
  if (fetcher.state !== "idle" || fetcher.data) return null; // hidden at once on dismiss

  return (
    <Card>
      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="start" wrap={false} gap="300">
          <BlockStack gap="100">
            <Text as="h2" variant="headingMd">
              Send your first quote
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {`${done} of ${total} tasks completed · about 10 minutes${tailoredTo ? ` · tailored to ${tailoredTo}` : ""}`}
            </Text>
          </BlockStack>
          <InlineStack gap="200" wrap={false}>
            <Button
              variant="tertiary"
              onClick={() => fetcher.submit({ intent: "dismiss-setup" }, { method: "post" })}
              accessibilityLabel="Dismiss the setup guide"
            >
              Dismiss
            </Button>
            <Button
              variant="tertiary"
              onClick={() => setGuideOpen((v) => !v)}
              ariaExpanded={guideOpen}
              ariaControls="setup-guide-steps"
            >
              {guideOpen ? "Hide steps" : "Show steps"}
            </Button>
          </InlineStack>
        </InlineStack>
        <ProgressBar progress={total ? Math.round((done / total) * 100) : 0} size="small" tone="success" />
        <Collapsible id="setup-guide-steps" open={guideOpen}>
          <BlockStack gap="100">
            {steps.map((step) => {
              const open = openStep === step.id;
              return (
                <Box key={step.id} padding="200" borderRadius="200" background={open ? "bg-surface-secondary" : undefined}>
                  <BlockStack gap="200">
                    <InlineStack gap="300" blockAlign="center" wrap={false}>
                      <StepMarker done={step.done} />
                      <Button
                        variant="plain"
                        textAlign="start"
                        onClick={() => setOpenStep(open ? null : step.id)}
                        ariaExpanded={open}
                        ariaControls={`setup-step-${step.id}`}
                      >
                        {step.title}
                      </Button>
                      <Text as="span" visuallyHidden>
                        {step.done ? "Completed" : "Not completed"}
                      </Text>
                      {step.optional && <Badge>Optional</Badge>}
                      {step.minutes && (
                        <Text as="span" tone="subdued" variant="bodySm">
                          {step.minutes}
                        </Text>
                      )}
                    </InlineStack>
                    <Collapsible id={`setup-step-${step.id}`} open={open}>
                      <Box paddingInlineStart="800">
                        <BlockStack gap="200">
                          <Text as="p" tone="subdued">
                            {step.description}
                          </Text>
                          {step.status && (
                            <InlineStack>
                              <Badge tone={step.status.tone}>{step.status.label}</Badge>
                            </InlineStack>
                          )}
                          {step.action.intent && practice.data && practice.data.ok === false && practice.data.error && (
                            <Banner tone="warning">
                              <p>{practice.data.error}</p>
                            </Banner>
                          )}
                          <InlineStack>
                            {step.action.intent ? (
                              <Button
                                variant={step.done ? "secondary" : "primary"}
                                loading={practice.state !== "idle"}
                                onClick={() => practice.submit({ intent: step.action.intent! }, { method: "post" })}
                              >
                                {step.action.content}
                              </Button>
                            ) : (
                              <Button url={step.action.url} variant={step.done ? "secondary" : "primary"}>
                                {step.action.content}
                              </Button>
                            )}
                          </InlineStack>
                        </BlockStack>
                      </Box>
                    </Collapsible>
                  </BlockStack>
                </Box>
              );
            })}
          </BlockStack>
        </Collapsible>
      </BlockStack>
    </Card>
  );
}

const CHANNEL_CHOICES = [
  { label: "Email", value: "email" },
  { label: "A form on my site", value: "form" },
  { label: "Phone or WhatsApp", value: "phone" },
  { label: "I'm just starting wholesale", value: "new" },
];
const COMPANY_CHOICES = [
  { label: "Yes", value: "yes" },
  { label: "Not yet", value: "no" },
  { label: "Not sure", value: "unsure" },
];

/**
 * Setup guide v2, step 0: three optional questions that tailor the guide's
 * wording (docs/onboarding.md). Codes only; skipping hides the card for good.
 */
function WelcomeCard() {
  const fetcher = useFetcher();
  const [channel, setChannel] = useState<string[]>([]);
  const [companies, setCompanies] = useState<string[]>([]);
  const [langs, setLangs] = useState<string[]>(["en"]);
  if (fetcher.state !== "idle" || fetcher.data) return null;
  const save = (skipped: boolean) =>
    fetcher.submit(
      { intent: "onboarding", channel: channel[0] ?? "", companies: companies[0] ?? "", langs: langs.join(","), skipped: String(skipped) },
      { method: "post" },
    );
  return (
    <Card>
      <BlockStack gap="400">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            Welcome to Mannon
          </Text>
          <Text as="p" tone="subdued">
            Three quick questions so the setup guide fits how you sell. All optional; you can change them later.
          </Text>
        </BlockStack>
        <InlineGrid columns={{ xs: 1, md: 3 }} gap="400">
          <ChoiceList title="How do wholesale buyers ask for prices today?" choices={CHANNEL_CHOICES} selected={channel} onChange={setChannel} />
          <ChoiceList title="Do you use Customers › Companies in Shopify?" choices={COMPANY_CHOICES} selected={companies} onChange={setCompanies} />
          <ChoiceList
            title="Which languages do your buyers use?"
            allowMultiple
            choices={ONBOARDING_LANGS.map((l) => ({ label: LANG_NAMES[l], value: l }))}
            selected={langs}
            onChange={setLangs}
          />
        </InlineGrid>
        <InlineStack align="end" gap="200">
          <Button variant="tertiary" onClick={() => save(true)}>
            Skip
          </Button>
          <Button variant="primary" onClick={() => save(false)}>
            Tailor my setup guide
          </Button>
        </InlineStack>
      </BlockStack>
    </Card>
  );
}

/** Shown once every setup task is done, until the merchant hides it. */
function SetupDoneCard() {
  const fetcher = useFetcher();
  if (fetcher.state !== "idle" || fetcher.data) return null;
  return (
    <Card>
      <BlockStack gap="300">
        <InlineStack gap="200" blockAlign="center">
          <Badge tone="success">Setup complete</Badge>
          <Text as="h2" variant="headingMd">
            Your first quote is out
          </Text>
        </InlineStack>
        <Text as="p" tone="subdued">
          New requests land in Quotes › Needs reply. Price them, send them, and buyers accept on your payment terms.
        </Text>
        <InlineStack gap="200">
          <Button url="/app/quotes" variant="primary">
            Go to quotes
          </Button>
          <Button variant="tertiary" onClick={() => fetcher.submit({ intent: "dismiss-setup" }, { method: "post" })}>
            Hide
          </Button>
        </InlineStack>
      </BlockStack>
    </Card>
  );
}

function MetricTile({ label, value, url }: { label: string; value: string; url?: string }) {
  return (
    <Box background="bg-surface-secondary" borderRadius="200" padding="300">
      <BlockStack gap="100">
        <Text as="span" variant="bodySm" tone="subdued">
          {url ? (
            <PolarisLink url={url} monochrome removeUnderline>
              {label}
            </PolarisLink>
          ) : (
            label
          )}
        </Text>
        <Text as="p" variant="headingXl">
          {value}
        </Text>
      </BlockStack>
    </Box>
  );
}

function PerformanceCard({ metrics, analyticsOn }: { metrics: Metrics | null; analyticsOn: boolean }) {
  const primary = metrics?.revenue[0] ?? null;
  const others = metrics?.revenue.slice(1) ?? [];
  const tileUrl = analyticsOn ? "/app/analytics" : undefined;
  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h2" variant="headingMd">
            Performance
          </Text>
          {analyticsOn && (
            <Button variant="plain" url="/app/analytics">
              View analytics
            </Button>
          )}
        </InlineStack>
        <BlockStack gap="100">
          <Text as="span" variant="bodySm" tone="subdued">
            Revenue Mannon made for you
          </Text>
          <Text as="p" variant="heading2xl">
            {primary ? formatMoney(primary.amount, primary.currencyCode) : "—"}
          </Text>
          {others.length > 0 && (
            <Text as="p" variant="bodySm" tone="subdued">
              plus {others.map((r) => formatMoney(r.amount, r.currencyCode)).join(", ")}
            </Text>
          )}
          <Text as="p" variant="bodySm" tone="subdued">
            {metrics && metrics.ordersCount > 0
              ? `Across ${metrics.ordersCount} order${metrics.ordersCount === 1 ? "" : "s"} sent to Shopify from accepted quotes.`
              : "Your first accepted quote becomes an order here. Shopify calculates every total."}
          </Text>
        </BlockStack>
        <InlineGrid columns={{ xs: 2, md: 4 }} gap="300">
          <MetricTile label="Quotes sent" value={String(metrics?.quotesSent ?? 0)} url={tileUrl} />
          <MetricTile label="Quotes accepted" value={String(metrics?.quotesAccepted ?? 0)} url={tileUrl} />
          <MetricTile label="Reorders" value={String(metrics?.reorders ?? 0)} url={tileUrl} />
          <MetricTile
            label="Median time to quote"
            value={metrics?.medianTimeToQuoteMs == null ? "—" : formatDuration(metrics.medianTimeToQuoteMs)}
            url={tileUrl}
          />
        </InlineGrid>
      </BlockStack>
    </Card>
  );
}

function ExpiringSoonCard({ metrics }: { metrics: Metrics }) {
  if (metrics.expiringSoon.length === 0) return null;
  return (
    <Card>
      <BlockStack gap="300">
        <Text as="h2" variant="headingMd">
          Expiring in the next {EXPIRING_SOON_DAYS} days
        </Text>
        <BlockStack gap="0">
          {metrics.expiringSoon.map((quote, index) => {
            const badge = quoteStatusBadge(quote.status);
            return (
              <Box key={quote.id}>
                {index > 0 && <Divider />}
                <Box paddingBlock="300">
                  <InlineStack align="space-between" blockAlign="center" gap="200">
                    <PolarisLink url={`/app/quotes/${quote.id}`} removeUnderline>
                      <Text as="span" fontWeight="semibold">
                        {quote.companyName}
                      </Text>
                    </PolarisLink>
                    <InlineStack gap="300" blockAlign="center">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <Text as="span" variant="bodySm" tone="subdued">
                        Expires {formatDate(quote.expiresAt)}
                      </Text>
                    </InlineStack>
                  </InlineStack>
                </Box>
              </Box>
            );
          })}
        </BlockStack>
      </BlockStack>
    </Card>
  );
}

export default function Index() {
  const { metrics, promptReview, attention, steps, setupDismissed, planSelected, analyticsOn, storefront, setupAssistant, welcome, tailoredTo } = useLoaderData<typeof loader>();
  const shopify = useAppBridge();
  const reviewFetcher = useFetcher();
  // Review prompt: once the merchant has turned a quote into an order, ask
  // Shopify to show its own review modal over the app (App Bridge Reviews API).
  // There is no button and no link: Shopify decides whether the modal appears,
  // and a declined request shows nothing. Recorded (REVIEW_PROMPT_SHOWN) only
  // when Shopify showed it, so Mannon asks at most once.
  useEffect(() => {
    if (!promptReview) return;
    let active = true;
    void requestReview(shopify).then((record) => {
      if (record && active) reviewFetcher.submit({ intent: "review" }, { method: "post" });
    });
    return () => {
      active = false;
    };
    // Ask once per visit to Home; the fetcher and App Bridge handles are stable enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptReview]);
  const showGuide = !setupDismissed && steps.length > 0 && !setupProgress(steps).complete;
  const showDone = !setupDismissed && steps.length > 0 && setupProgress(steps).complete;

  return (
    <Page>
      <TitleBar title="Mannon" />
      <BlockStack gap="400">
        <AttentionCard items={attention as AttentionItem[]} />
        {storefront && <StorefrontCard status={storefront as StorefrontStatus} />}
        {showGuide && welcome && <WelcomeCard />}
        {showGuide && <SetupGuide steps={steps} tailoredTo={tailoredTo} />}
        {showDone && <SetupDoneCard />}
        {setupAssistant && <SetupAssistantCard />}
        {/* The guide's "Choose a plan" step covers this while the guide is open. */}
        {!planSelected && !showGuide && (
          <Banner tone="info" title="You haven’t chosen a plan yet" action={{ content: "Choose a plan", url: "/app/plans" }}>
            <p>Until you choose one, Mannon works within the Free plan’s limits.</p>
          </Banner>
        )}
        <PerformanceCard metrics={metrics} analyticsOn={analyticsOn} />
        {metrics && <ExpiringSoonCard metrics={metrics} />}
      </BlockStack>
    </Page>
  );
}

// Merchant-facing errors stay a friendly page, never a raw stack trace.
export function ErrorBoundary() {
  const revalidator = useRevalidator();
  const retrying = revalidator.state === "loading";
  return (
    <Page>
      <TitleBar title="Mannon" />
      <Banner
        tone="critical"
        title="We couldn’t load your home page"
        action={{ content: retrying ? "Retrying…" : "Retry", onAction: () => revalidator.revalidate(), loading: retrying, disabled: retrying }}
      >
        <p>Your data is safe. Retry, and if this keeps happening contact Mannon support.</p>
      </Banner>
    </Page>
  );
}
