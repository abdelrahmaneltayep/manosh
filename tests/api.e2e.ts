import { describe, test } from "@e2e-dev/web";
import { expect } from "e2e";

// Public HTTP surface: health, the storefront quote-request endpoint's CORS
// contract, and the customer-account quotes endpoint failing closed.
describe("public API", { tags: ["smoke", "api"] }, () => {
  test("/healthz answers with a value-free config signal", async ({ app }) => {
    const res = await fetch(new URL("/healthz", app.baseUrl));
    expect([200, 503]).toContain(res.status);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as { status: string; configOk: boolean };
    expect(body).toMatchObject({ status: expect.stringMatching(/^(ok|degraded)$/), configOk: expect.any(Boolean) });
    expect(body.configOk).toBe(res.status === 200);
    // No secret values and no variable names leak in the public body.
    expect(JSON.stringify(body)).not.toMatch(/SHOPIFY_|DATABASE_URL|ANTHROPIC/);
  });

  test("/api/quote-request answers the storefront preflight and rejects a bad body", async ({ app }) => {
    const url = new URL("/api/quote-request", app.baseUrl);
    const preflight = await fetch(url, { method: "OPTIONS" });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("*");

    const bad = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(bad.status).toBe(400);
    expect(bad.headers.get("access-control-allow-origin")).toBe("*");
    expect(await bad.json()).toMatchObject({ ok: false, error: expect.any(String) });

    const wrongMethod = await fetch(url, { method: "GET" });
    expect([405, 400]).toContain(wrongMethod.status);
  });

  test("/api/quote-request takes files as multipart, with CORS, and refuses oversized uploads", async ({ app }) => {
    const url = new URL("/api/quote-request", app.baseUrl);
    // A multipart submission for an unknown shop: a CORS-safe JSON refusal, never a 5xx.
    const form = new FormData();
    form.append("payload", JSON.stringify({ shop: "no-such-shop.myshopify.com", email: "a@b.co", lines: [{ sku: "A", quantity: 1 }], elapsedMs: 5000 }));
    form.append("file:drawing", new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: "application/pdf" }), "drawing.pdf");
    const res = await fetch(url, { method: "POST", body: form });
    expect(res.status).toBe(400);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toMatchObject({ ok: false, error: expect.any(String) });

    // Over the size cap: refused before the body is read.
    const big = await fetch(url, {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": String(40 * 1024 * 1024) },
      body: "--x--",
    }).catch(() => null);
    if (big) {
      expect(big.status).toBe(413);
      expect(big.headers.get("access-control-allow-origin")).toBe("*");
    }
  });

  test("/files/<id> refuses a link without a valid signature", async ({ app }) => {
    const res = await fetch(new URL("/files/anything?expires=9999999999999&sig=forged", app.baseUrl));
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
  });

  test("/api/account/quotes fails closed without a customer session token", async ({ app }) => {
    const res = await fetch(new URL("/api/account/quotes", app.baseUrl));
    // shopify-app-remix answers a missing/invalid customer-account token with
    // 401 or 410; a 200 is only acceptable when the body is the disabled shape.
    expect([401, 410, 200]).toContain(res.status);
    if (res.status === 200) {
      expect(await res.json()).toMatchObject({ enabled: false, quotes: [] });
    }
  });

  test("/api/zapier is off by default, and refuses a missing or unknown key when on", async ({ app }) => {
    // Zapier is off for now (MANNON_FF_ZAPIER unset): every Zapier endpoint answers 404.
    const off = await fetch(new URL("/api/zapier/me", app.baseUrl));
    if (off.status === 404) {
      expect((await fetch(new URL("/api/zapier/triggers/new_quote", app.baseUrl))).status).toBe(404);
      expect((await fetch(new URL("/api/zapier/me", app.baseUrl), { method: "POST" })).status).toBe(404);
      return;
    }
    for (const path of ["/api/zapier/me", "/api/zapier/triggers/new_quote"]) {
      const none = await fetch(new URL(path, app.baseUrl));
      expect(none.status).toBe(401);
      expect(none.headers.get("cache-control")).toMatch(/no-store/);
      expect(await none.json()).toMatchObject({ error: expect.any(String) });
      const wrong = await fetch(new URL(path, app.baseUrl), { headers: { "x-api-key": "mnn_not-a-real-key" } });
      expect(wrong.status).toBe(401);
      const bearer = await fetch(new URL(path, app.baseUrl), { headers: { authorization: "Bearer mnn_not-a-real-key" } });
      expect(bearer.status).toBe(401);
    }
    const post = await fetch(new URL("/api/zapier/me", app.baseUrl), { method: "POST" });
    expect(post.status).toBe(405);
  });
});
