import type AnthropicSDK from "@anthropic-ai/sdk";
import { registerFeature, withSharedRules } from "./registry";

/**
 * Phase 5 (3.3) — the setup assistant on Home. The merchant types what they
 * want; Claude answers with ONE proposed settings change from a closed list,
 * a single clarifying question, or "Mannon can't do that". Nothing is saved
 * here: the merchant reviews the proposal and clicks Apply (guardrail #4), and
 * the server validates it again and saves it through the normal settings code.
 */

export interface SetupAssistantInput {
  request: string;
  /** Plain-language summary of the current settings and plan. */
  current: string;
}

export const SETUP_ASSISTANT_TOOL: AnthropicSDK.Tool = {
  name: "propose_setup_change",
  description: "Propose exactly one Mannon settings change for the merchant to review, or ask one question, or say it isn't possible.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["quote_button", "price_rule", "quote_expiry", "add_block", "ask", "unsupported"],
        description:
          "quote_button: turn the storefront Request a Quote button on or off, or change its label. price_rule: hide prices and/or Add to cart for an audience. quote_expiry: how many days new quotes stay open. add_block: the merchant needs to place a block in the theme editor. ask: the request is ambiguous; ask ONE question. unsupported: Mannon can't do this.",
      },
      summary: {
        type: "string",
        description: "One or two plain sentences for the merchant: what will change, or your one question, or why Mannon can't do it.",
      },
      enabled: { type: "boolean", description: "quote_button: true to turn it on, false to turn it off." },
      label: { type: "string", description: "quote_button: new button label, only if the merchant asked for one." },
      audience: {
        type: "string",
        enum: ["everyone", "logged_out", "customer_tag", "product", "collection"],
        description: "price_rule: who the rule applies to.",
      },
      target: {
        type: "string",
        description: "price_rule: the customer tag, product title or collection title exactly as the merchant wrote it. Empty for everyone or logged_out.",
      },
      hide_price: { type: "boolean", description: "price_rule: hide the price." },
      hide_add_to_cart: { type: "boolean", description: "price_rule: hide the Add to cart button." },
      button_label: { type: "string", description: "price_rule: label of the button shown instead, if the merchant gave one." },
      days: { type: "integer", description: "quote_expiry: days, 1 to 365." },
      block: {
        type: "string",
        enum: ["quote_button", "add_to_quote", "cart_to_quote", "price_gate", "make_offer"],
        description: "add_block: which storefront block to place.",
      },
    },
    required: ["action", "summary"],
  },
};

export const setupAssistantFeature = registerFeature<SetupAssistantInput>({
  key: "setup_assistant",
  system: withSharedRules(
    [
      "Task: help a merchant set up Mannon by proposing ONE settings change they will review before anything is saved.",
      "You can only propose these changes:",
      "- quote_button: turn the storefront Request a Quote button on or off, or change its label.",
      "- price_rule: hide prices and/or Add to cart for everyone, logged-out visitors, customers with a tag, one product, or one collection, with a button label shown instead.",
      "- quote_expiry: how many days new quotes stay open (1 to 365).",
      "- add_block: when the merchant needs a block on their storefront (Request a Quote, Add to Quote, Convert Cart to Quote, price gate, Make an Offer). You never edit theme code; the merchant places the block in the theme editor.",
      "Rules:",
      "- Never approve quotes, send messages to buyers, change prices on a quote, or touch billing or plans: answer unsupported.",
      "- Anything else Mannon doesn't do (WhatsApp, a CRM, shipping rates, discounts codes): answer unsupported and say so plainly. Don't guess.",
      "- If the request could mean two different changes, answer ask with ONE short question.",
      "- 'Guests' or 'visitors who aren't logged in' means logged_out. 'Wholesale customers' with a tag means customer_tag.",
      "- For product or collection names, copy the name exactly as the merchant wrote it into target. Mannon checks it against the store.",
      "- If several changes are asked for, propose the first one and say in the summary that you can do the next after this.",
    ].join("\n"),
  ),
  tool: SETUP_ASSISTANT_TOOL,
  buildUser: (input) => [`Current setup:\n${input.current}`, "", `Merchant's request: ${input.request}`].join("\n"),
});
