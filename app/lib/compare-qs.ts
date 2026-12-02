import { APP_STORE_URL } from "./app-store";
import { PLAN_PRICING_V3, formatPriceCents } from "./billing-v3";

/**
 * "Mannon vs QS Request a Quote" comparison page (Bestappify plan, step 8).
 * Rival facts are copied from QS's public App Store listing on CHECKED_ON and
 * must be re-checked before they are changed; Mannon's prices come from the
 * live plan table. Honest on purpose: the rows where QS is ahead stay in.
 */

export const CHECKED_ON = "December 2, 2026";
export const RIVAL_NAME = "QS Request a Quote, Hide Price";
export const RIVAL_URL = "https://apps.shopify.com/request-for-quote-by-omega";
export const INSTALL_URL = `${APP_STORE_URL}?utm_source=mannon_site&utm_medium=compare&utm_campaign=vs_qs`;

const starter = formatPriceCents(PLAN_PRICING_V3.starter.monthlyCents);
const growth = formatPriceCents(PLAN_PRICING_V3.growth.monthlyCents);
const trial = PLAN_PRICING_V3.starter.trialDays;

export interface CompareRow {
  label: string;
  mannon: string;
  rival: string;
}

export const COMPARE_ROWS: CompareRow[] = [
  { label: "Rating", mannon: "New, no reviews yet", rival: "4.8 from 720 reviews" },
  { label: "Built for Shopify badge", mannon: "No", rival: "Yes" },
  { label: "On the App Store since", mannon: "2026", rival: "2019" },
  { label: "Free plan", mannon: "10 quotes a month", rival: "10 quote requests a month" },
  { label: "Unlimited quotes from", mannon: `${starter}/month (Starter)`, rival: "$36.99/month (Pro)" },
  { label: "Quote to order", mannon: "Every plan: the accepted quote becomes a Shopify draft order", rival: "Starter ($16.99/month) and up: PDF or draft order" },
  { label: "Free trial on paid plans", mannon: `${trial} days`, rival: "3 days" },
  { label: "Counter offers", mannon: `Price and send a counter on every plan; AI drafts it for you to approve on Growth (${growth}/month)`, rival: "Buyers counter live; reps reply within discount caps you set" },
  { label: "Hide prices / call for price", mannon: `Starter (${starter}/month): hide for everyone or for logged-out visitors; by tag, product or collection on Growth`, rival: "Basic on Free, advanced on Starter" },
  { label: "Buyer reorder", mannon: "Passwordless portal with one-tap reorder", rival: "Not listed" },
  { label: "Net terms", mannon: `Growth (${growth}/month): buyers choose payment terms when they accept, with invoices and credit limits`, rival: "Listed as a feature" },
  { label: "Margin alerts", mannon: "Not listed", rival: "Pro ($36.99/month)" },
  { label: "CRM sync", mannon: "Not listed", rival: "HubSpot, Mailchimp and more (Pro)" },
  { label: "Storefront languages", mannon: "6 on every plan", rival: "Multi-language on Pro" },
];

export const CHOOSE_RIVAL = [
  "You want an established app with hundreds of reviews and the Built for Shopify badge.",
  "You send quotes as PDFs or sync quote contacts to HubSpot or Mailchimp.",
  "You want margin and profit-leak alerts on every quote.",
];

export const CHOOSE_MANNON = [
  `You want unlimited quotes for ${starter} a month.`,
  "You want every accepted quote to become a Shopify draft order, priced by Shopify, on any plan.",
  "Your wholesale buyers reorder the same products and should do it in one tap.",
  `You want ${trial} days to try it with real buyers.`,
];
