import prisma from "../db.server";
import { CLAUDE_TRIAL_ENDED_COPY, CLAUDE_UPGRADE_COPY } from "../config/plans";
import { lockedMessage } from "../lib/plan-features";
import { priceRuleFeature, priceRuleScopeAllowed } from "../lib/price-visibility";
import {
  monthlyResetDate,
  readProposal,
  SETUP_MONTHLY_LIMIT,
  SETUP_REQUEST_MAX,
  type CurrentSetup,
  type SetupProposal,
  type SetupUndo,
} from "../lib/setup-assistant";
import { storefrontBlockLinks, type StorefrontBlockHandle } from "../lib/theme-deep-links";
import { draft, type ClaudeInvoke } from "./claude.server";
import { requireClaudeAccess } from "./claude-access.server";
import type { AdminGraphqlClient } from "./draft-order.server";
import { priceRulePlanFor, savePriceRule, deletePriceRule } from "./price-visibility.server";
import { getShopSettings, updateShopSettings, validateSettings } from "./settings.server";
import { getWidgetConfig, saveWidgetConfig } from "./quote-widget.server";

/**
 * The setup assistant (Phase 5, 3.3). `proposeSetupChange` asks Claude for one
 * change and checks it against the store (plan, live products and collections)
 * but saves nothing. `applySetupChange` runs only on the merchant's Apply click
 * and saves through the same services as the settings screens; it returns what
 * Undo needs. The assistant can't touch quotes, buyers, prices on a quote or billing.
 */

export type ProposeResult =
  | {
      ok: true;
      proposal: SetupProposal;
      current: CurrentSetup;
      /** Why it can't be applied on this plan (shown instead of Apply). */
      blocked: string | null;
      /** add_block: where the theme editor opens. */
      editorUrl: string | null;
      remaining: number;
    }
  | { ok: false; error: string; upgrade?: boolean };

export async function currentSetup(shopDomain: string): Promise<CurrentSetup> {
  const shop = await prisma.shop.findUnique({
    where: { shopifyDomain: shopDomain },
    select: { quoteWidgetEnabled: true, quoteWidgetLabel: true, quoteExpiryDays: true },
  });
  return {
    quoteButtonOn: shop?.quoteWidgetEnabled === true,
    quoteButtonLabel: shop?.quoteWidgetLabel?.trim() || "Request a Quote",
    quoteExpiryDays: shop?.quoteExpiryDays ?? 14,
  };
}

const BLOCK_HANDLE: Record<string, StorefrontBlockHandle> = {
  quote_button: "quote_button",
  add_to_quote: "add_to_quote",
  cart_to_quote: "cart_to_quote",
  price_gate: "price_gate",
  make_offer: "make_offer_button",
};

/** Find the product or collection the merchant named, in the live store. */
async function findInStore(admin: AdminGraphqlClient, kind: "PRODUCT" | "COLLECTION", name: string) {
  const field = kind === "PRODUCT" ? "products" : "collections";
  const res = await admin.graphql(
    `#graphql
    query MannonSetupFind($q: String!) { ${field}(first: 5, query: $q) { nodes { id title } } }`,
    { variables: { q: `title:"${name.replace(/["\\]/g, " ")}"` } },
  );
  const body = (await res.json()) as { data?: Record<string, { nodes?: Array<{ id: string; title: string }> }> };
  return body.data?.[field]?.nodes ?? [];
}

export async function proposeSetupChange(params: {
  shopDomain: string;
  admin: AdminGraphqlClient;
  request: string;
  now?: Date;
  invoke?: ClaudeInvoke;
}): Promise<ProposeResult> {
  const now = params.now ?? new Date();
  const request = params.request.replace(/\s+/g, " ").trim().slice(0, SETUP_REQUEST_MAX);
  if (!request) return { ok: false, error: "Type what you’d like to set up." };

  const { access, shop } = await requireClaudeAccess(params.shopDomain, { startTrialOnUse: true, now });
  if (!access.allowed) return { ok: false, upgrade: true, error: access.reason === "trial-ended" ? CLAUDE_TRIAL_ENDED_COPY : CLAUDE_UPGRADE_COPY };

  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const used = await prisma.aiEvent.count({ where: { shopId: shop.id, feature: "setup_assistant", createdAt: { gte: monthStart } } });
  if (used >= SETUP_MONTHLY_LIMIT) {
    const reset = monthlyResetDate(now).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
    return { ok: false, error: `You’ve used this month’s ${SETUP_MONTHLY_LIMIT} setup requests. It resets on ${reset}. Every setting is still on its own screen.` };
  }

  const current = await currentSetup(params.shopDomain);
  const rules = await prisma.priceVisibilityRule.count({ where: { shopId: shop.id } });
  const summary = [
    `Plan: ${shop.plan ?? "none"}`,
    `Request a Quote button: ${current.quoteButtonOn ? "on" : "off"}, label "${current.quoteButtonLabel}"`,
    `New quotes stay open: ${current.quoteExpiryDays} days`,
    `Price rules saved: ${rules}`,
  ].join("\n");

  let output: Record<string, unknown>;
  try {
    ({ output } = await draft({ feature: "setup_assistant", shopId: shop.id, input: { request, current: summary }, invoke: params.invoke }));
  } catch {
    return { ok: false, error: "Claude couldn’t be reached just now. Try again in a moment, or use the settings screens." };
  }
  let proposal = readProposal(output);
  if (!proposal) return { ok: false, error: "Claude couldn’t turn that into a setting. Try saying it another way, for example “hide prices for logged-out visitors”." };

  const remaining = Math.max(SETUP_MONTHLY_LIMIT - used - 1, 0);
  let blocked: string | null = null;
  let editorUrl: string | null = null;

  if (proposal.kind === "price_rule") {
    const { plan, legacy } = await priceRulePlanFor(params.shopDomain);
    if (!priceRuleScopeAllowed(plan, proposal.scope, legacy)) blocked = lockedMessage(priceRuleFeature(proposal.scope));
    if (proposal.scope === "PRODUCT" || proposal.scope === "COLLECTION") {
      const noun = proposal.scope === "PRODUCT" ? "product" : "collection";
      const target = proposal.target!;
      let found: Array<{ id: string; title: string }> = [];
      try {
        found = await findInStore(params.admin, proposal.scope, target);
      } catch {
        return { ok: false, error: `Mannon couldn’t check your ${noun}s in Shopify just now. Try again in a moment.` };
      }
      const exact = found.filter((f) => f.title.toLowerCase() === target.toLowerCase());
      const match = exact.length === 1 ? exact[0] : found.length === 1 ? found[0] : null;
      if (!match) {
        proposal =
          found.length === 0
            ? { kind: "unsupported", summary: `I couldn’t find a ${noun} called “${target}” in your store. Check the name and try again.` }
            : { kind: "ask", summary: `Which ${noun} did you mean: ${found.map((f) => `“${f.title}”`).join(", ")}?` };
      } else {
        proposal = { ...proposal, targetId: match.id, targetTitle: match.title };
      }
    }
  }
  if (proposal.kind === "add_block") {
    editorUrl = storefrontBlockLinks(params.shopDomain, process.env.SHOPIFY_API_KEY, [BLOCK_HANDLE[proposal.block]])[0]?.url ?? null;
  }
  return { ok: true, proposal, current, blocked, editorUrl, remaining };
}

export type ApplyResult = { ok: true; message: string; undo: SetupUndo } | { ok: false; error: string };

/** Save a proposal the merchant approved, through the normal settings code. */
export async function applySetupChange(shopDomain: string, proposal: SetupProposal): Promise<ApplyResult> {
  if (proposal.kind === "quote_button") {
    const config = await getWidgetConfig(shopDomain);
    const shop = await prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { quoteWidgetEnabled: true, quoteWidgetLabel: true } });
    if (!config || !shop) return { ok: false, error: "Your store couldn’t be found." };
    await saveWidgetConfig(shopDomain, {
      enabled: proposal.enabled ?? shop.quoteWidgetEnabled,
      label: proposal.label ?? shop.quoteWidgetLabel ?? "",
      gated: config.gated,
      cartEnabled: config.cartEnabled,
      customFields: config.customFields,
    });
    return { ok: true, message: "Request a Quote button updated.", undo: { kind: "quote_button", enabled: shop.quoteWidgetEnabled, label: shop.quoteWidgetLabel } };
  }
  if (proposal.kind === "price_rule") {
    const needsRef = proposal.scope === "CUSTOMER_TAG" || proposal.scope === "PRODUCT" || proposal.scope === "COLLECTION";
    const ref = proposal.scope === "CUSTOMER_TAG" ? proposal.target : proposal.targetId;
    if (needsRef && !ref) return { ok: false, error: "This rule needs a tag, product or collection. Ask again with its name." };
    try {
      const saved = await savePriceRule(shopDomain, { scope: proposal.scope, scopeRef: ref, hidePrice: proposal.hidePrice, hideAtc: proposal.hideAtc, ctaLabel: proposal.ctaLabel });
      if ("error" in saved) return { ok: false, error: saved.error };
      return { ok: true, message: "Price rule created.", undo: { kind: "price_rule", ruleId: saved.id } };
    } catch {
      return { ok: false, error: lockedMessage(priceRuleFeature(proposal.scope)) };
    }
  }
  if (proposal.kind === "quote_expiry") {
    const settings = await getShopSettings(shopDomain);
    if (!settings) return { ok: false, error: "Your store couldn’t be found." };
    const { id: _id, ...rest } = settings;
    const parsed = validateSettings({ ...rest, quoteExpiryDays: proposal.days });
    if (!parsed.ok) return { ok: false, error: parsed.error };
    await updateShopSettings(shopDomain, parsed.settings);
    return { ok: true, message: `New quotes now stay open for ${proposal.days} days.`, undo: { kind: "quote_expiry", days: settings.quoteExpiryDays } };
  }
  return { ok: false, error: "There’s nothing to apply for this answer." };
}

/** Put back what an applied proposal changed. */
export async function undoSetupChange(shopDomain: string, undo: SetupUndo): Promise<{ ok: boolean; message: string }> {
  if (undo.kind === "quote_button") {
    const config = await getWidgetConfig(shopDomain);
    if (!config) return { ok: false, message: "Your store couldn’t be found." };
    await saveWidgetConfig(shopDomain, { enabled: undo.enabled, label: undo.label ?? "", gated: config.gated, cartEnabled: config.cartEnabled, customFields: config.customFields });
    return { ok: true, message: "Undone: the button is back as it was." };
  }
  if (undo.kind === "price_rule") {
    await deletePriceRule(shopDomain, undo.ruleId);
    return { ok: true, message: "Undone: the price rule was removed." };
  }
  const settings = await getShopSettings(shopDomain);
  if (!settings) return { ok: false, message: "Your store couldn’t be found." };
  const { id: _id, ...rest } = settings;
  const parsed = validateSettings({ ...rest, quoteExpiryDays: undo.days });
  if (!parsed.ok) return { ok: false, message: parsed.error };
  await updateShopSettings(shopDomain, parsed.settings);
  return { ok: true, message: `Undone: new quotes stay open for ${undo.days} days again.` };
}
