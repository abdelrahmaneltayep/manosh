import { PassThrough } from "stream";
import { renderToPipeableStream } from "react-dom/server";
import { RemixServer } from "@remix-run/react";
import {
  createReadableStreamFromReadable,
  type EntryContext,
} from "@remix-run/node";
import { isbot } from "isbot";
import { addDocumentResponseHeaders } from "./shopify.server";
import { initSentry, captureException } from "./lib/sentry.server";
import { initAnalytics } from "./lib/analytics.server";
import { startScheduler } from "./services/scheduler.server";

export const streamTimeout = 5000;

// One-time server startup: wire up error reporting (Sentry) and the AARRR
// funnel sink (PostHog). Both no-op unless their env vars are set.
void initSentry();
void initAnalytics();
// Background jobs on a timer in the app (MANNON_SCHEDULER=on in fly.toml).
startScheduler();

/**
 * Remix's server-side error hook — every loader/action/render error lands here.
 * Report to Sentry (no-op unless configured); user-facing errors are still
 * handled by route ErrorBoundaries as friendly pages. Ignore aborted requests
 * (client navigated away), which aren't real failures.
 */
export function handleError(
  error: unknown,
  { request }: { request: Request },
) {
  if (!request.signal.aborted) {
    captureException(error);
    console.error(error);
  }
}

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  remixContext: EntryContext
) {
  // The buyer portal is a standalone, non-embedded surface — it must NOT get
  // Shopify's admin-embedding document headers (CSP frame-ancestors targeting
  // the admin). The portal sets its own anti-clickjacking headers.
  const { pathname } = new URL(request.url);
  const isPortal = pathname === "/portal" || pathname.startsWith("/portal/");
  if (!isPortal) {
    addDocumentResponseHeaders(request, responseHeaders);
  }
  const userAgent = request.headers.get("user-agent");
  const callbackName = isbot(userAgent ?? '')
    ? "onAllReady"
    : "onShellReady";

  return new Promise((resolve, reject) => {
    const { pipe, abort } = renderToPipeableStream(
      <RemixServer
        context={remixContext}
        url={request.url}
      />,
      {
        [callbackName]: () => {
          const body = new PassThrough();
          const stream = createReadableStreamFromReadable(body);

          responseHeaders.set("Content-Type", "text/html");
          resolve(
            new Response(stream, {
              headers: responseHeaders,
              status: responseStatusCode,
            })
          );
          pipe(body);
        },
        onShellError(error) {
          reject(error);
        },
        onError(error) {
          responseStatusCode = 500;
          console.error(error);
        },
      }
    );

    // Automatically timeout the React renderer after 6 seconds, which ensures
    // React has enough time to flush down the rejected boundary contents
    setTimeout(abort, streamTimeout + 1000);
  });
}
