import type { LoaderFunctionArgs } from "@remix-run/node";
import { apiKeyFrom, triggerByKey } from "../lib/zapier";
import { authenticateApiKey, triggerFeed } from "../services/zapier.server";

/**
 * A Zapier polling trigger: the newest items, newest first, each with a unique
 * `id` (Zapier starts one Zap per id it hasn't seen). Read-only.
 * GET /api/zapier/triggers/new_quote | quote_sent | quote_ordered
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const auth = await authenticateApiKey(apiKeyFrom(request.headers));
  if (!auth.ok) return json({ error: auth.error }, auth.status);
  const trigger = triggerByKey(params.trigger);
  if (!trigger) return json({ error: "Unknown trigger." }, 404);
  return json(await triggerFeed(auth.shop, trigger));
};

export const action = () => json({ error: "Use GET." }, 405);
