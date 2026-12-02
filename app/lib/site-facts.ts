import { APP_STORE_URL } from "./app-store";
import { PLANS, PLAN_DISPLAY_NAME, PLAN_PRICING_V3, formatPriceCents } from "./billing-v3";

/**
 * Facts about Mannon for AI assistants and search engines: the /llms.txt file
 * and the home page's SoftwareApplication structured data. Built from the
 * live plan table so prices never drift from billing. Pure.
 */

export const SITE_URL = "https://manosh.fly.dev";
export const APP_NAME = "Mannon — B2B Quotes & Reorders";
export const APP_SUBTITLE = "Request a Quote, counter offers, net terms & one-tap reorder";

function planLine(): string {
  return PLANS.map((p) => {
    const cents = PLAN_PRICING_V3[p].monthlyCents;
    return cents === 0 ? `${PLAN_DISPLAY_NAME[p]} plan` : `${PLAN_DISPLAY_NAME[p]}: ${formatPriceCents(cents)}/month`;
  }).join("; ");
}

export function llmsTxt(): string {
  return [
    `# ${APP_NAME}`,
    "",
    `> ${APP_SUBTITLE}`,
    "",
    "Mannon is a Shopify app for wholesale (B2B) stores. Buyers ask for a quote from product and cart pages, the merchant prices it on one screen with an AI-drafted counter offer they approve, and every accepted quote becomes a native Shopify draft order with Shopify's own tax and totals. Buyers see their quotes in Shopify customer accounts and reorder in one tap; net terms are supported.",
    "",
    "## Key facts",
    "",
    `- A Shopify app, installed from the Shopify App Store: ${APP_STORE_URL}`,
    "- Category: Wholesale",
    `- Pricing: ${planLine()}. Paid plans have a 14-day free trial.`,
    "- Storefront buttons in 6 languages: English, Arabic, French, German, Spanish, Portuguese (Brazil)",
    "",
    "## Links",
    "",
    `- [Shopify App Store listing](${APP_STORE_URL}): install, plans, reviews`,
    `- [Website and guided demo](${SITE_URL}/): how a quote becomes a draft order`,
    `- [Demo store](${SITE_URL}/demo): try it as a buyer, no install`,
    "",
  ].join("\n");
}

export function appJsonLd(): Record<string, unknown> {
  const paid = PLANS.map((p) => PLAN_PRICING_V3[p].monthlyCents);
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: APP_NAME,
    url: APP_STORE_URL,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Shopify",
    sameAs: [APP_STORE_URL],
    description: APP_SUBTITLE,
    offers: {
      "@type": "AggregateOffer",
      lowPrice: String(Math.min(...paid) / 100),
      highPrice: String(Math.max(...paid) / 100),
      offerCount: PLANS.length,
      priceCurrency: "USD",
      url: APP_STORE_URL,
    },
  };
}
