import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { useActionData, useLoaderData, useNavigation, useSubmit } from "@remix-run/react";
import { Banner, BlockStack, Box, Button, Card, Checkbox, FormLayout, InlineStack, Page, Select, Text, TextField } from "@shopify/polaris";
import { TitleBar, useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { requireBilling } from "../services/billing.server";
import { lockedMessage, minimumPlan, minimumPlanName } from "../lib/plan-features";
import { priceRuleFeature, priceRuleScopeAllowed, type PriceScope } from "../lib/price-visibility";
import { QUOTE_CAPTURE_ENABLED, savePriceRule, ScopeNotAllowedError, priceRulePlanFor } from "../services/price-visibility.server";
import { upgradeUrl } from "../lib/upgrade";
import { SCOPES, SCOPE_LABEL, needsRef, pickerType } from "../lib/price-rule-labels";

const IS_TEST = process.env.NODE_ENV !== "production";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing } = await authenticate.admin(request);
  if (!QUOTE_CAPTURE_ENABLED()) throw new Response("Not found", { status: 404 });
  await requireBilling(billing, { isTest: IS_TEST });
  const { plan, legacy } = await priceRulePlanFor(session.shop);
  return { plan, legacy };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  if (!QUOTE_CAPTURE_ENABLED()) throw new Response("Not found", { status: 404 });
  const form = await request.formData();
  try {
    const res = await savePriceRule(session.shop, {
      scope: String(form.get("scope") ?? "ALL") as PriceScope,
      scopeRef: String(form.get("scopeRef") ?? ""),
      hidePrice: form.get("hidePrice") === "on",
      hideAtc: form.get("hideAtc") === "on",
      ctaLabel: String(form.get("ctaLabel") ?? ""),
      priority: Number(form.get("priority") ?? 0),
    });
    if ("error" in res) return { error: res.error };
    return redirect("/app/price-rules?saved=1");
  } catch (error) {
    if (error instanceof ScopeNotAllowedError) return { error: lockedMessage(priceRuleFeature(error.scope)) };
    throw error;
  }
};

export default function NewPriceRule() {
  const { plan, legacy } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const busy = useNavigation().state === "submitting";
  const submit = useSubmit();
  const shopify = useAppBridge();

  const [scope, setScope] = useState<PriceScope>("LOGGED_OUT");
  const [scopeRef, setScopeRef] = useState("");
  const [refTitle, setRefTitle] = useState("");
  const [hidePrice, setHidePrice] = useState(true);
  const [hideAtc, setHideAtc] = useState(false);
  const [ctaLabel, setCtaLabel] = useState("Request a Quote");
  const [priority, setPriority] = useState("0");

  const rulesAllowed = priceRuleScopeAllowed(plan, "ALL", legacy);
  const scopeOptions = SCOPES.map((s) => ({
    label: SCOPE_LABEL[s] + (priceRuleScopeAllowed(plan, s, legacy) ? "" : ` (${minimumPlanName(priceRuleFeature(s))})`),
    value: s,
    disabled: !priceRuleScopeAllowed(plan, s, legacy),
  }));
  const scopeLocked = !priceRuleScopeAllowed(plan, scope, legacy);
  const picker = pickerType(scope);
  const missingRef = needsRef(scope) && !scopeRef.trim();

  const choose = async () => {
    if (!picker) return;
    // Shopify's own resource picker: the merchant searches their catalog by name.
    const selected = (await shopify.resourcePicker({ type: picker, multiple: false })) as Array<{ id: string; title: string }> | undefined;
    if (selected?.[0]) {
      setScopeRef(selected[0].id);
      setRefTitle(selected[0].title);
    }
  };
  const save = () => {
    const fd = new FormData();
    fd.set("scope", scope);
    fd.set("scopeRef", needsRef(scope) ? scopeRef : "");
    fd.set("hidePrice", hidePrice ? "on" : "off");
    fd.set("hideAtc", hideAtc ? "on" : "off");
    fd.set("ctaLabel", ctaLabel);
    fd.set("priority", priority);
    submit(fd, { method: "post" });
  };

  return (
    <Page
      backAction={{ content: "Price rules", url: "/app/price-rules" }}
      title="Create price rule"
      primaryAction={{ content: "Save rule", onAction: save, loading: busy, disabled: !rulesAllowed || scopeLocked || missingRef }}
    >
      <TitleBar title="Create price rule" />
      <BlockStack gap="400">
        {actionData?.error && <Banner tone="critical">{actionData.error}</Banner>}
        {!rulesAllowed && (
          <Banner tone="info" action={{ content: `See ${minimumPlanName("priceRules")}`, url: upgradeUrl(minimumPlan("priceRules")) }}>
            <p>{lockedMessage("priceRules")} Until then shoppers see your prices.</p>
          </Banner>
        )}
        {rulesAllowed && scopeLocked && (
          <Banner tone="info" action={{ content: `Upgrade to ${minimumPlanName("priceRuleTargeting")}`, url: upgradeUrl(minimumPlan("priceRuleTargeting")) }}>
            <p>{lockedMessage("priceRuleTargeting")} Pick “Everyone” or “Logged-out visitors” instead, or upgrade.</p>
          </Banner>
        )}
        <Card>
          <FormLayout>
            <Text as="h2" variant="headingMd">Who it applies to</Text>
            <Select
              label="Applies to"
              options={scopeOptions}
              value={scope}
              onChange={(v) => {
                setScope(v as PriceScope);
                setScopeRef("");
                setRefTitle("");
              }}
              disabled={!rulesAllowed}
            />
            {scope === "CUSTOMER_TAG" && (
              <TextField label="Customer tag" value={scopeRef} onChange={setScopeRef} autoComplete="off" placeholder="e.g. wholesale" helpText="The tag on the customer in Shopify." disabled={!rulesAllowed} />
            )}
            {picker && (
              <InlineStack gap="300" blockAlign="center">
                <Button onClick={choose} disabled={!rulesAllowed || scopeLocked}>
                  {scopeRef ? `Change ${picker}` : `Choose ${picker}`}
                </Button>
                <Text as="span" tone={scopeRef ? undefined : "subdued"}>
                  {scopeRef ? refTitle || scopeRef : `No ${picker} chosen yet`}
                </Text>
              </InlineStack>
            )}
          </FormLayout>
        </Card>
        <Card>
          <FormLayout>
            <Text as="h2" variant="headingMd">What it hides</Text>
            <Checkbox label="Hide price" checked={hidePrice} onChange={setHidePrice} disabled={!rulesAllowed} />
            <Checkbox label="Hide Add to cart" checked={hideAtc} onChange={setHideAtc} disabled={!rulesAllowed} />
            <TextField label="Button label" value={ctaLabel} onChange={setCtaLabel} autoComplete="off" helpText="Shown where the price or Add to cart button was." disabled={!rulesAllowed} />
          </FormLayout>
        </Card>
        <Card>
          <FormLayout>
            <Text as="h2" variant="headingMd">When rules overlap</Text>
            <Box maxWidth="12rem">
              <TextField label="Priority" type="number" value={priority} onChange={setPriority} autoComplete="off" disabled={!rulesAllowed} />
            </Box>
            <Text as="p" tone="subdued">
              The rule with the higher priority wins. With equal priority, the more specific audience wins: a product, then a
              collection, a customer tag, logged-out visitors, then everyone.
            </Text>
          </FormLayout>
        </Card>
      </BlockStack>
    </Page>
  );
}
