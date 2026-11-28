import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { createQuoteRequest } from "../services/quote-widget.server";
import { captureException } from "../lib/sentry.server";
import type { IncomingFile } from "../services/quote-files.server";
import { MAX_FILES_PER_REQUEST, MAX_UPLOAD_REQUEST_BYTES } from "../lib/quote-files";

/**
 * F17 — public submission endpoint for the storefront "Request a Quote" widget.
 * CORS-enabled (the storefront is a different origin). Anti-spam (honeypot +
 * rate limit + too-fast) is enforced in the service; spam gets a generic OK so
 * bots learn nothing. All input is validated + escaped server-side.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, { status: 405, headers: CORS });

  // Two shapes: JSON (answers only), or multipart when the buyer attached files
  // ("payload" = the same JSON, "file:<fieldKey>" = each file). Multipart form
  // data is a simple cross-origin request, so no extra preflight is needed.
  let body: Record<string, unknown> = {};
  const files: IncomingFile[] = [];
  const isMultipart = (request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");
  try {
    if (isMultipart) {
      const length = Number(request.headers.get("content-length"));
      if (!Number.isFinite(length) || length <= 0 || length > MAX_UPLOAD_REQUEST_BYTES) {
        return json({ ok: false, error: `Files can be up to 5 MB each, ${MAX_FILES_PER_REQUEST} at most.` }, { status: 413, headers: CORS });
      }
      const form = await request.formData();
      body = JSON.parse(String(form.get("payload") ?? "{}")) as Record<string, unknown>;
      for (const [key, value] of form.entries()) {
        if (!key.startsWith("file:") || typeof value === "string") continue;
        files.push({ fieldKey: key.slice(5), name: value.name, size: value.size, bytes: new Uint8Array(await value.arrayBuffer()) });
      }
    } else {
      body = (await request.json()) as Record<string, unknown>;
    }
  } catch {
    return json({ ok: false, error: "Invalid request." }, { status: 400, headers: CORS });
  }

  const shop = String(body.shop ?? "");
  if (!shop) return json({ ok: false, error: "Missing shop." }, { status: 400, headers: CORS });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "0.0.0.0";
  const baseUrl = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;

  // This is a public, cross-origin storefront endpoint. An unhandled throw here
  // would surface to the shopper's browser as a 5xx / HTML error page — a
  // storefront "web error" that fails App Store review (2.1.1). So every failure
  // becomes a logged, CORS-safe JSON response the widget can render instead.
  try {
    const result = await createQuoteRequest(
      shop,
      {
        email: body.email,
        companyName: body.companyName,
        note: body.note,
        lines: body.lines,
        honeypot: body.company_url_confirm,
        elapsedMs: typeof body.elapsedMs === "number" ? body.elapsedMs : undefined,
        customFields: (body.customFields as Record<string, unknown>) ?? undefined,
        source: (body.source as "PDP" | "CART" | "WIDGET") ?? "PDP",
        formId: typeof body.formId === "string" ? body.formId : null,
        channel: body.channel === "CAPTURE" ? "CAPTURE" : "WIDGET",
        files,
      },
      { rateKey: `${shop}:${ip}`, baseUrl },
    );

    // A silent (spam/rate-limited) result looks identical to success to the client.
    if (result.ok) return json({ ok: true }, { headers: CORS });
    return json({ ok: false, error: result.error }, { status: 400, headers: CORS });
  } catch (error) {
    captureException(error);
    return json(
      { ok: false, error: "We couldn’t submit your request right now. Please try again in a moment." },
      { status: 200, headers: CORS },
    );
  }
};

// Remix routes OPTIONS (and GET) to the loader, not the action, so the browser's
// CORS preflight for the storefront's JSON POST must be answered here — with the
// CORS headers — or the widget's submission is blocked before it ever reaches
// the action. Caught by the e2e API suite (tests/api.e2e.ts).
export const loader = ({ request }: LoaderFunctionArgs) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  return json({ ok: false, error: "Method not allowed" }, { status: 405, headers: CORS });
};
