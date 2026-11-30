/* F21 (PR-4) — Mannon Make-an-Offer widget (storefront). Loads async; never
   blocks the page. Fetches config, renders a button + modal, posts to the public
   API. Anti-spam: a hidden honeypot field + a render→submit elapsed timer. On
   Scale the buyer can get an instant answer; on Growth it's reviewed by email. */
(function () {
  // Storefront languages (Phase 5): shopper-facing text comes from the theme's
  // locale files through the mannon-i18n snippet; English is the fallback.
  var I18N = (function () {
    try { var el = document.querySelector("script[data-mannon-i18n]"); return el ? JSON.parse(el.textContent) : {}; } catch (e) { return {}; }
  })();
  function t(key, fallback, vars) {
    var s = I18N[key];
    if (typeof s !== "string" || !s || s.indexOf("translation missing") !== -1) s = fallback;
    if (vars) for (var k in vars) s = s.split("{" + k + "}").join(String(vars[k]));
    return s;
  }
  var root = document.querySelector("[data-mannon-mao]");
  if (!root) return;

  var shop = root.getAttribute("data-shop");
  var appUrl = (root.getAttribute("data-app-url") || "").replace(/\/$/, "");
  var source = root.getAttribute("data-source") || "PRODUCT";
  var renderedAt = Date.now();

  // Review 5.1.2: the button is visible from first paint on every plan. Config
  // refines the label and surfaces (instant answers on Scale) or hides the
  // button when the merchant turned the surface off — never in the theme editor.
  var designMode = Boolean(window.Shopify && window.Shopify.designMode);
  var btn = root.querySelector("[data-mannon-mao-open]");
  var cfg = { enabled: true, label: btn ? btn.textContent.trim() : t("offer.button", "Make an offer"), surfaces: { button: true }, instant: false };
  if (btn) btn.addEventListener("click", function () { openModal(cfg); });

  function markOff(reason) {
    if (designMode) {
      var note = root.querySelector("[data-mannon-editor-note]");
      if (note) note.textContent = "Mannon · Make an Offer is " + reason + ". Shoppers won't see this button until then. Only you see this note.";
      return;
    }
    if (btn) btn.hidden = true;
  }

  fetch(appUrl + "/api/offer-config?shop=" + encodeURIComponent(shop))
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (d && !d.enabled && d.needsPlan) { markOff("on the " + d.needsPlan + " plan and up"); return; }
      if (!d || !d.enabled) { markOff("off in Mannon"); return; }
      if (!d.surfaces || !d.surfaces.button) { markOff("off for the button surface in Mannon → Offers"); return; }
      cfg = d;
      // A label left at the English default follows the shopper's language.
      if (d.label && d.label !== "Make an offer" && d.label !== "Make an Offer") {
        if (btn) btn.textContent = d.label;
      } else if (btn) d.label = btn.textContent.trim();
    })
    .catch(function () { /* keep the default button working; the API decides on submit */ });

  function esc(s) { return String(s == null ? "" : s); }
  function attr(s) { return esc(s).replace(/"/g, "&quot;"); }
  function num(s) { var n = parseFloat(String(s).replace(/[^0-9.]/g, "")); return isFinite(n) ? n : 0; }

  function openModal(cfg) {
    var unitList = num(root.getAttribute("data-list-price"));
    var overlay = document.createElement("div");
    overlay.className = "mannon-mao-overlay";
    overlay.innerHTML =
      '<div class="mannon-mao-modal" role="dialog" aria-modal="true" aria-label="' + attr(t("offer.button", "Make an offer")) + '">' +
        '<button class="mannon-mao-x" aria-label="' + attr(t("common.close", "Close")) + '">&times;</button>' +
        '<h2>' + esc(cfg.label || t("offer.button", "Make an offer")) + '</h2>' +
        (unitList > 0 ? '<p class="mannon-mao-list">' + esc(t("offer.list_price", "List price: {price} each", { price: unitList.toFixed(2) })) + '</p>' : "") +
        '<form class="mannon-mao-form">' +
          '<label class="mannon-mao-l">' + esc(t("common.email", "Email")) + '<input type="email" name="email" required value="' + esc(root.getAttribute("data-customer-email")) + '"></label>' +
          '<label class="mannon-mao-l">' + esc(t("common.quantity", "Quantity")) + '<input type="number" name="quantity" min="1" value="1"></label>' +
          '<label class="mannon-mao-l">' + esc(t("offer.your_offer", "Your offer (per unit)")) + '<input type="number" name="offer" min="0" step="0.01" required></label>' +
          '<label class="mannon-mao-l">' + esc(t("common.note_optional", "Note (optional)")) + '<textarea name="note" rows="2"></textarea></label>' +
          // Honeypot — visually hidden; a bot fills it, a human never sees it.
          '<input class="mannon-mao-hp" tabindex="-1" autocomplete="off" name="company_url_confirm" aria-hidden="true">' +
          '<button type="submit" class="mannon-mao-btn">' + esc(t("offer.send", "Send offer")) + '</button>' +
          '<p class="mannon-mao-msg" role="status"></p>' +
        '</form>' +
      '</div>';

    document.body.appendChild(overlay);
    var close = function () { overlay.remove(); };
    overlay.querySelector(".mannon-mao-x").addEventListener("click", close);
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });

    overlay.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      var qty = parseInt(f.quantity.value, 10) || 1;
      var unitOffer = num(f.offer.value);
      var msg = f.querySelector(".mannon-mao-msg");
      if (!(unitOffer > 0)) { msg.textContent = t("offer.enter", "Enter your offer."); return; }

      var payload = {
        shop: shop,
        source: source,
        email: f.email.value,
        offeredTotal: unitOffer * qty,
        company_url_confirm: f.company_url_confirm.value,
        elapsedMs: Date.now() - renderedAt,
        note: f.note.value,
        lines: [{
          variantId: root.getAttribute("data-variant-id") || null,
          sku: root.getAttribute("data-sku") || null,
          title: root.getAttribute("data-product-title") || null,
          quantity: qty,
          listPrice: unitList
        }]
      };
      msg.textContent = t("common.sending", "Sending…");
      fetch(appUrl + "/api/offer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok) { msg.textContent = (res && res.error) || t("common.error", "Something went wrong. Please try again."); return; }
          msg.textContent = outcomeMessage(res.outcome, res.counterTotal, qty);
          if (res.outcome === "accepted" || res.outcome === "declined") f.querySelector(".mannon-mao-btn").disabled = true;
        })
        .catch(function () { msg.textContent = t("common.error", "Something went wrong. Please try again."); });
    });
  }

  function outcomeMessage(outcome, counterTotal, qty) {
    switch (outcome) {
      case "accepted": return t("offer.accepted", "Accepted! We’ll email you to finish the order.");
      case "declined": return t("offer.declined", "We can’t meet that price this time — thanks for the offer.");
      case "countered":
        return counterTotal && qty
          ? t("offer.countered_at", "We countered at {price} each. Check your email to accept.", { price: (counterTotal / qty).toFixed(2) })
          : t("offer.countered", "We sent a counteroffer. Check your email to accept.");
      default: return t("offer.thanks", "Thanks — we got your offer and will reply by email.");
    }
  }
})();
