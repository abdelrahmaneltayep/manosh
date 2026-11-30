// Mannon's app in Zapier (Zapier Platform CLI). Published by the owner with the
// Zapier CLI (`zapier push`); see README.md. Read-only polling triggers against
// Mannon's /api/zapier endpoints, authenticated with a store's API key.
const { version: platformVersion } = require("zapier-platform-core");
const { version } = require("./package.json");

const BASE_URL = process.env.MANNON_BASE_URL || "https://manosh.fly.dev";

// Every request carries the store's key.
const addApiKey = (request, z, bundle) => {
  request.headers = request.headers || {};
  request.headers["X-Api-Key"] = bundle.authData.apiKey;
  return request;
};

// Mannon answers errors with { error: "plain words" }: show those words in Zapier.
const explainErrors = (response, z) => {
  if (response.status === 401 || response.status === 403) {
    let message = "Mannon refused this API key.";
    try {
      message = JSON.parse(response.content).error || message;
    } catch (e) {
      /* keep the default */
    }
    throw new z.errors.Error(message, "AuthenticationError", response.status);
  }
  response.throwForStatus();
  return response;
};

const quoteSample = {
  id: "evt_sample",
  happened_at: "2026-11-30T10:00:00.000Z",
  quote_id: "q_sample",
  quote_number: "SAMPLE",
  status: "SUBMITTED",
  source: "WIDGET",
  company_name: "Harbor Coffee Wholesale",
  buyer_email: "buyer@example.com",
  buyer_name: "Sam Buyer",
  po_reference: "PO-1001",
  line_count: 3,
  total: "1250.00",
  currency: "USD",
  expires_at: "2026-12-14T10:00:00.000Z",
  draft_order_id: null,
  admin_url: null,
};

const quoteFields = [
  { key: "quote_number", label: "Quote number" },
  { key: "status", label: "Status" },
  { key: "source", label: "Where it came from" },
  { key: "company_name", label: "Company" },
  { key: "buyer_email", label: "Buyer email" },
  { key: "buyer_name", label: "Buyer name" },
  { key: "po_reference", label: "PO number" },
  { key: "line_count", label: "Items", type: "integer" },
  { key: "total", label: "Total (calculated by Shopify)" },
  { key: "currency", label: "Currency" },
  { key: "expires_at", label: "Expires", type: "datetime" },
  { key: "happened_at", label: "Happened at", type: "datetime" },
  { key: "draft_order_id", label: "Shopify draft order ID" },
  { key: "admin_url", label: "Open in Mannon" },
];

const trigger = (key, noun, label, description) => ({
  key,
  noun,
  display: { label, description },
  operation: {
    perform: { url: `${BASE_URL}/api/zapier/triggers/${key}` },
    sample: quoteSample,
    outputFields: quoteFields,
  },
});

module.exports = {
  version,
  platformVersion,
  authentication: {
    type: "custom",
    fields: [
      {
        key: "apiKey",
        label: "Mannon API key",
        required: true,
        type: "password",
        helpText: "In Shopify admin, open Mannon › Settings › Integrations › Zapier and click Make API key.",
      },
    ],
    test: { url: `${BASE_URL}/api/zapier/me` },
    connectionLabel: "{{store_name}}",
  },
  beforeRequest: [addApiKey],
  afterResponse: [explainErrors],
  triggers: {
    new_quote: trigger("new_quote", "Quote", "New Quote", "Triggers when a buyer asks for a quote: from your store, the buyer portal, or a sales rep."),
    quote_sent: trigger("quote_sent", "Quote", "Quote Sent", "Triggers when you send a priced quote to a buyer."),
    quote_ordered: trigger("quote_ordered", "Quote", "Quote Ordered", "Triggers when a buyer accepts a quote and Shopify creates the draft order."),
  },
  searches: {},
  creates: {},
};
