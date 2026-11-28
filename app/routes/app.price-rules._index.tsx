import { useState } from "react";
import { storefrontBlockLinks } from "../lib/theme-deep-links";
import { StorefrontSetupCard } from "../components/StorefrontSetupCard";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { useActionData, useLoaderData, useNavigation, useSearchParams } from "@remix-run/react";
import {
  Page, Card, BlockStack, InlineStack, Text, Badge, Banner, Box, Select, TextField, IndexTable, EmptyState, FormLayout,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { SectionTabs } from "../components/SectionTabs";
import { DisclosureCard } from "../components/DisclosureCard";
import { ConfirmAction } from "../components/ConfirmAction";
import { authenticate } from "../shopify.server";
import { requireBilling } from "../services/billing.server";
import { lockedMessage, minimumPlanName } from "../lib/plan-features";
import { evaluateVisibility, orderRules, pickPriceRule, priceRuleFeature, priceRuleScopeAllowed, type StorefrontContext } from "../lib/price-visibility";
import { QUOTE_CAPTURE_ENABLED, listPriceRules, deletePriceRule, priceRulePlanFor } from "../services/price-visibility.server";
import { SCOPE_LABEL } from "../lib/price-rule-labels";

const IS_TEST = process.env.NODE_ENV !== "production";

/** Product and collection names for the rules that target them (display only). */
async function refTitles(admin: { graphql: (q: string, o?: { variables?: Record<string, unknown> }) => Promise<Response> }, ids: string[]) {
  if (ids.length === 0) return {} as Record<string, string>;
  try {
    const res = await admin.graphql(
      `#graphql
      query MannonPriceRuleRefs($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title } ... on Collection { id title } } }`,
      { variables: { ids } },
    );
    const body = (await res.json()) as { data?: { nodes?: Array<{ id?: string; title?: string } | null> } };
    return Object.fromEntries((body.data?.nodes ?? []).filter((n): n is { id: string; title: string } => !!n?.id && !!n.title).map((n) => [n.id, n.title]));
  } catch {
    return {} as Record<string, string>;
  }
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing, admin } = await authenticate.admin(request);
  if (!QUOTE_CAPTURE_ENABLED()) throw new Response("Not found", { status: 404 });
  await requireBilling(billing, { isTest: IS_TEST });
  // Same plan source as the save path (the shop's stored v3 plan), so the list
  // never marks a scope paused that the server would accept, or the reverse.
  const { plan, legacy } = await priceRulePlanFor(session.shop);
  // The order rules win in, so the list reads top to bottom like the storefront decides.
  const rules = orderRules(await listPriceRules(session.shop));
  const titles = await refTitles(admin, rules.filter((r) => r.scope === "PRODUCT" || r.scope === "COLLECTION").map((r) => r.scopeRef!).filter(Boolean));
  return { rules, titles, plan, legacy, themeLinks: storefrontBlockLinks(session.shop, process.env.SHOPIFY_API_KEY, ["price_gate"]) };
};

type ActionResult = { ok: boolean; message?: string; error?: string };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionResult> => {
  const { session } = await authenticate.admin(request);
  if (!QUOTE_CAPTURE_ENABLED()) throw new Response("Not found", { status: 404 });
  const form = await request.formData();
  if (String(form.get("intent") ?? "") === "delete") {
    await deletePriceRule(session.shop, String(form.get("id") ?? ""));
    return { ok: true, message: "Rule deleted." };
  }
  return { ok: false, error: "Unknown action." };
};

type Visitor = "logged-out" | "logged-in" | "tag" | "product" | "collection";

export default function PriceRules() {
  const { rules, titles, plan, legacy, themeLinks } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const busy = useNavigation().state === "submitting";
  const [params] = useSearchParams();

  const rulesAllowed = priceRuleScopeAllowed(plan, "ALL", legacy);
  const firstRun = rules.length === 0;
  // Rules that run on the storefront: on, and in the plan.
  const live = rules.filter((r) => r.active && priceRuleScopeAllowed(plan, r.scope, legacy));
  const label = (r: (typeof rules)[number]) =>
    `${SCOPE_LABEL[r.scope]}${r.scopeRef ? `: ${titles[r.scopeRef] ?? r.scopeRef}` : ""}`;

  // Preview as: the same decision the storefront makes, for a visitor you describe.
  const [visitor, setVisitor] = useState<Visitor>("logged-out");
  const [tag, setTag] = useState("");
  const [ref, setRef] = useState("");
  const refOptions = (scope: "PRODUCT" | "COLLECTION") =>
    rules.filter((r) => r.scope === scope && r.scopeRef).map((r) => ({ label: titles[r.scopeRef!] ?? r.scopeRef!, value: r.scopeRef! }));
  const ctx: StorefrontContext = {
    loggedIn: visitor !== "logged-out",
    customerTags: visitor === "tag" && tag.trim() ? [tag.trim()] : [],
    productId: visitor === "product" ? ref || null : null,
    collectionIds: visitor === "collection" && ref ? [ref] : [],
  };
  const winner = pickPriceRule(live, ctx);
  const decision = evaluateVisibility(live, ctx);
  const rank = winner ? rules.findIndex((r) => r.id === winner.id) + 1 : 0;

  return (
    <Page
      primaryAction={{
        content: "Create rule",
        url: "/app/price-rules/new",
        disabled: !rulesAllowed,
        helpText: rulesAllowed ? undefined : lockedMessage("priceRules"),
      }}
    >
      <TitleBar title="Price rules" />
      <SectionTabs active="price-rules" />
      <BlockStack gap="400">
        {params.get("saved") === "1" && !actionData && <Banner tone="success">Rule saved.</Banner>}
        {actionData?.message && <Banner tone="success">{actionData.message}</Banner>}
        {actionData?.error && <Banner tone="critical">{actionData.error}</Banner>}
        {!rulesAllowed && (
          <Banner tone="info" title={`Price rules are on ${minimumPlanName("priceRules")}`} action={{ content: "Compare plans", url: "/app/plans" }}>
            <p>{lockedMessage("priceRules")} Until then shoppers see your prices, and any rule already saved is paused.</p>
          </Banner>
        )}

        <Card padding="0">
          <Box padding="400">
            <BlockStack gap="100">
              <Text as="h2" variant="headingMd">Your rules, in the order they win</Text>
              <Text as="p" tone="subdued" variant="bodySm">
                When several rules match a visitor, the one higher in this list applies: higher priority first, then the more
                specific audience (a product, a collection, a customer tag, logged-out visitors, everyone).
              </Text>
            </BlockStack>
          </Box>
          {firstRun ? (
            <EmptyState
              heading="No price rules yet"
              action={rulesAllowed ? { content: "Create rule", url: "/app/price-rules/new" } : undefined}
              image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
            >
              <p>Every visitor sees your prices until you add a rule. Start with logged-out visitors to keep wholesale prices private.</p>
            </EmptyState>
          ) : (
            <IndexTable
              resourceName={{ singular: "rule", plural: "rules" }}
              itemCount={rules.length}
              selectable={false}
              headings={[{ title: "Order" }, { title: "Applies to" }, { title: "Hides" }, { title: "Button label" }, { title: "Priority", alignment: "end" }, { title: "Status" }, { title: "Actions", hidden: true }]}
            >
              {rules.map((r, i) => (
                <IndexTable.Row id={r.id} key={r.id} position={i}>
                  <IndexTable.Cell>{String(i + 1)}</IndexTable.Cell>
                  <IndexTable.Cell>{label(r)}</IndexTable.Cell>
                  <IndexTable.Cell>{[r.hidePrice ? "Price" : null, r.hideAtc ? "Add to cart" : null].filter(Boolean).join(", ") || "—"}</IndexTable.Cell>
                  <IndexTable.Cell>{r.ctaLabel}</IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" alignment="end" numeric>
                      {String(r.priority)}
                    </Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    {!r.active ? (
                      <Badge>Off</Badge>
                    ) : priceRuleScopeAllowed(plan, r.scope, legacy) ? (
                      <Badge tone="success">Active</Badge>
                    ) : (
                      <Badge tone="attention">{`Paused · needs ${minimumPlanName(priceRuleFeature(r.scope))}`}</Badge>
                    )}
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <ConfirmAction
                      label="Delete"
                      title="Delete this price rule?"
                      message={`${label(r)} will see prices and Add to cart again, unless another rule hides them.`}
                      confirmLabel="Delete rule"
                      fields={{ intent: "delete", id: r.id }}
                      size="micro"
                      variant="tertiary"
                      disabled={busy}
                    />
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          )}
        </Card>

        {!firstRun && (
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">Preview as</Text>
              <FormLayout>
                <FormLayout.Group>
                  <Select
                    label="Visitor"
                    options={[
                      { label: "A logged-out visitor", value: "logged-out" },
                      { label: "A logged-in customer", value: "logged-in" },
                      { label: "A customer with a tag", value: "tag" },
                      { label: "Anyone on a product", value: "product" },
                      { label: "Anyone in a collection", value: "collection" },
                    ]}
                    value={visitor}
                    onChange={(v) => {
                      setVisitor(v as Visitor);
                      setRef("");
                    }}
                  />
                  {visitor === "tag" && <TextField label="Customer tag" value={tag} onChange={setTag} autoComplete="off" placeholder="e.g. wholesale" />}
                  {(visitor === "product" || visitor === "collection") && (
                    <Select
                      label={visitor === "product" ? "Product" : "Collection"}
                      options={[{ label: "Choose one with a rule", value: "" }, ...refOptions(visitor === "product" ? "PRODUCT" : "COLLECTION")]}
                      value={ref}
                      onChange={setRef}
                    />
                  )}
                </FormLayout.Group>
              </FormLayout>
              <Box background="bg-surface-secondary" borderRadius="200" padding="300">
                <div aria-live="polite">
                  {winner && (decision.hidePrice || decision.hideAtc) ? (
                    <Text as="p">
                      {`Rule ${rank} applies (${label(winner)}): `}
                      <strong>{[decision.hidePrice ? "the price is hidden" : null, decision.hideAtc ? "Add to cart is hidden" : null].filter(Boolean).join(" and ")}</strong>
                      {`, and they see a “${decision.ctaLabel}” button.`}
                    </Text>
                  ) : (
                    <InlineStack gap="200">
                      <Text as="p">No rule applies: this visitor sees your prices and Add to cart.</Text>
                    </InlineStack>
                  )}
                </div>
              </Box>
              <Text as="p" tone="subdued" variant="bodySm">
                Uses the same decision as your storefront. Paused and switched-off rules don’t apply.
              </Text>
            </BlockStack>
          </Card>
        )}

        <DisclosureCard
          title="Add the price gate to your storefront"
          subtitle="Rules run on your storefront through the price gate theme block."
          defaultOpen={firstRun}
        >
          <BlockStack gap="300">
            <Text as="p" variant="bodyMd">
              A hidden price is never sent to the browser. Your storefront only receives the decision to hide it and your button label.
            </Text>
            <StorefrontSetupCard bare links={themeLinks} />
          </BlockStack>
        </DisclosureCard>
      </BlockStack>
    </Page>
  );
}
