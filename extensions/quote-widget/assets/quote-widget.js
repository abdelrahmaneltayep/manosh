/* F17 + F24.1 — Mannon Request-a-Quote widget (storefront). Loads async; never
   blocks the page. Fetches config + the merchant's custom quote form, renders a
   button + modal, posts to the public API. Anti-spam: a hidden honeypot field +
   a render→submit elapsed timer. */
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
  // Phase 4 file uploads: keep in step with app/lib/quote-files.ts.
  var FILE_EXTS = ["pdf", "png", "jpg", "jpeg", "webp", "csv", "xlsx", "docx"];
  var FILE_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.csv,.xlsx,.docx";
  var FILE_HELP = t("quote.file_help", "PDF, PNG, JPEG, WEBP, CSV, Excel (XLSX), Word (DOCX), up to 5 MB");
  var FILE_MAX = 5 * 1024 * 1024;
  var FILE_COUNT = 3;
  var root = document.querySelector("[data-mannon-qw]");
  if (!root) return;

  var shop = root.getAttribute("data-shop");
  var appUrl = (root.getAttribute("data-app-url") || "").replace(/\/$/, "");
  var source = root.getAttribute("data-source") || "PDP";
  var surface = source === "CART" ? "CART" : "PRODUCT";
  var renderedAt = Date.now();
  var customForm = null; // F24.1: the merchant-built form for this surface (if any)

  // Storefront locale (theme sets <html lang>) drives F24.5 form localization.
  var locale = (document.documentElement.getAttribute("lang") || (window.Shopify && window.Shopify.locale) || "").trim();

  // Pull the custom form config alongside the widget config (both async, non-blocking).
  fetch(appUrl + "/api/quote-form?shop=" + encodeURIComponent(shop) + "&surface=" + surface + "&locale=" + encodeURIComponent(locale))
    .then(function (r) { return r.json(); })
    .then(function (d) { if (d && d.form) customForm = d.form; })
    .catch(function () { /* no custom form → fall back to built-in fields */ });

  // Review 5.1.2: the button is visible from first paint (the block never
  // renders nothing). Config only refines it — label, cart surface, custom
  // fields — or hides it when the merchant turned the widget off. In the theme
  // editor it always stays visible so the merchant can place and style it.
  var designMode = Boolean(window.Shopify && window.Shopify.designMode);
  var btn = root.querySelector("[data-mannon-qw-open]");
  var cfg = { enabled: true, label: btn ? btn.textContent.trim() : t("quote.button", "Request a Quote"), gated: false, cartEnabled: true, customFields: [] };
  if (btn) btn.addEventListener("click", function () { openModal(cfg); });

  function markOff(reason) {
    if (designMode) {
      var note = root.querySelector("[data-mannon-editor-note]");
      if (note) note.textContent = "Mannon · Request a Quote is " + reason + ". Shoppers won't see this button until it's on. Only you see this note.";
      return;
    }
    if (btn) btn.hidden = true;
  }

  fetch(appUrl + "/api/quote-widget-config?shop=" + encodeURIComponent(shop))
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d || !d.enabled) { markOff("off in Mannon → Quote forms"); return; }
      if (source === "CART" && !d.cartEnabled) { markOff("not enabled for the cart page (Growth)"); return; }
      cfg = d;
      // A label left at the English default follows the shopper's language.
      if (d.label && d.label !== "Request a Quote" && d.label !== "Request a quote") {
        if (btn) btn.textContent = d.label;
      } else if (btn) d.label = btn.textContent.trim();
    })
    .catch(function () { /* keep the default button working; the API accepts the submission */ });

  function esc(s) { return String(s == null ? "" : s); }
  function attr(s) { return esc(s).replace(/"/g, "&quot;"); }

  // Render one custom-form field as a labelled control by type. Value key is
  // cf_<key>. Conditional fields (showIf) carry data attrs + start hidden.
  function renderField(f) {
    var name = "cf_" + esc(f.key);
    var req = f.required ? " required" : "";
    var ph = f.placeholder ? ' placeholder="' + attr(f.placeholder) + '"' : "";
    var help = f.help ? '<span class="mannon-qw-help">' + esc(f.help) + "</span>" : "";
    // data-* let applyConditions() toggle visibility; conditional fields hide first.
    var cond = f.showIf && f.showIf.field
      ? ' data-mfif="' + attr(f.showIf.field) + '" data-mfeq="' + attr(f.showIf.equals) + '" style="display:none"'
      : "";
    var lbl = 'data-mfk="' + attr(f.key) + '"' + cond;
    var control;
    switch (f.type) {
      case "checkbox":
        return '<label class="mannon-qw-l mannon-qw-cb" ' + lbl + '><input type="checkbox" name="' + name + '"' + req + "> " + esc(f.label) + help + "</label>";
      case "dropdown":
        var opts = (f.options || []).map(function (o) { return '<option value="' + attr(o) + '">' + esc(o) + "</option>"; }).join("");
        control = '<select name="' + name + '"' + req + "><option value=\"\">" + esc(t("common.choose", "Choose…")) + "</option>" + opts + "</select>";
        break;
      case "number": control = '<input type="number" name="' + name + '"' + req + ph + ">"; break;
      case "email": control = '<input type="email" name="' + name + '"' + req + ph + ">"; break;
      case "phone": control = '<input type="tel" name="' + name + '"' + req + ph + ">"; break;
      case "date": control = '<input type="date" name="' + name + '"' + req + ">"; break;
      case "file": control = '<input type="file" name="' + name + '"' + req + ' accept="' + FILE_ACCEPT + '">' + '<small class="mannon-qw-help">' + FILE_HELP + "</small>"; break;
      case "product": control = '<input type="text" name="' + name + '"' + req + ph + ">"; break;
      default: control = '<input type="text" name="' + name + '"' + req + ph + ">";
    }
    return '<label class="mannon-qw-l" ' + lbl + ">" + esc(f.label) + control + help + "</label>";
  }

  // The current value of field key `k` inside form `f` (checkbox → "true"/"false").
  function answerOf(f, k) {
    var el = f.querySelector('[name="cf_' + k + '"]');
    if (!el) return "";
    if (el.type === "checkbox") return el.checked ? "true" : "false";
    return el.value || "";
  }

  // Show/hide conditional fields based on current answers. A hidden field's
  // control is disabled so it never submits or blocks (required) while hidden.
  function applyConditions(f) {
    var labels = f.querySelectorAll("[data-mfif]");
    for (var i = 0; i < labels.length; i++) {
      var lbl = labels[i];
      var visible = answerOf(f, lbl.getAttribute("data-mfif")) === lbl.getAttribute("data-mfeq");
      lbl.style.display = visible ? "" : "none";
      var ctrl = lbl.querySelector("input,select,textarea");
      if (ctrl) ctrl.disabled = !visible;
    }
  }

  function openModal(cfg) {
    var overlay = document.createElement("div");
    overlay.className = "mannon-qw-overlay";

    // F24.1: prefer the merchant's custom form; else the legacy widget fields.
    var usingForm = customForm && customForm.fields && customForm.fields.length;
    var fields = usingForm
      ? customForm.fields.map(renderField).join("")
      : (cfg.customFields || []).map(function (f) {
          return '<label class="mannon-qw-l">' + esc(f.label) + '<input name="cf_' + esc(f.key) + '"></label>';
        }).join("");
    var title = usingForm ? customForm.name : (cfg.label || t("quote.button", "Request a Quote"));

    overlay.innerHTML =
      '<div class="mannon-qw-modal" role="dialog" aria-modal="true" aria-label="' + attr(t("quote.dialog_label", "Request a quote")) + '">' +
        '<button class="mannon-qw-x" aria-label="' + attr(t("common.close", "Close")) + '">&times;</button>' +
        '<h2>' + esc(title || t("quote.button", "Request a Quote")) + '</h2>' +
        '<form class="mannon-qw-form">' +
          '<label class="mannon-qw-l">' + esc(t("common.email", "Email")) + '<input type="email" name="email" required value="' + attr(root.getAttribute("data-customer-email")) + '"></label>' +
          '<label class="mannon-qw-l">' + esc(t("quote.company_optional", "Company (optional)")) + '<input name="companyName"></label>' +
          '<label class="mannon-qw-l">' + esc(t("common.quantity", "Quantity")) + '<input type="number" name="quantity" min="1" value="1"></label>' +
          fields +
          '<label class="mannon-qw-l">' + esc(t("common.note_optional", "Note (optional)")) + '<textarea name="note" rows="2"></textarea></label>' +
          // Honeypot — visually hidden; a bot fills it, a human never sees it.
          '<input class="mannon-qw-hp" tabindex="-1" autocomplete="off" name="company_url_confirm" aria-hidden="true">' +
          '<button type="submit" class="mannon-qw-btn">' + esc(t("quote.send", "Send request")) + '</button>' +
          '<p class="mannon-qw-msg" role="status"></p>' +
        '</form>' +
      '</div>';

    document.body.appendChild(overlay);
    var close = function () { overlay.remove(); };
    overlay.querySelector(".mannon-qw-x").addEventListener("click", close);
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });

    var formEl = overlay.querySelector("form");
    // F24 PR-8b: evaluate conditional fields now and on every answer change.
    if (usingForm) {
      applyConditions(formEl);
      formEl.addEventListener("input", function () { applyConditions(formEl); });
      formEl.addEventListener("change", function () { applyConditions(formEl); });
    }
    // F24.4 post-submission control: a custom message, or a redirect on success.
    var successMode = usingForm ? (customForm.successMode || "MESSAGE") : "MESSAGE";
    var redirectUrl = usingForm && successMode === "REDIRECT" ? customForm.successValue : null;
    var successText = usingForm && successMode === "MESSAGE" && customForm.successValue ? customForm.successValue : t("quote.thanks", "Thanks — we got your request and will reply with pricing.");

    formEl.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      var custom = {};
      var attached = [];
      var fieldDefs = usingForm ? customForm.fields : (cfg.customFields || []);
      fieldDefs.forEach(function (cf) {
        var el = f.querySelector('[name="cf_' + cf.key + '"]');
        if (!el || el.disabled) return; // a hidden (conditional) field never submits
        if (el.type === "checkbox") custom[cf.key] = el.checked;
        else if (el.type === "file") { if (el.files && el.files[0]) { custom[cf.key] = el.files[0].name; attached.push({ key: cf.key, file: el.files[0] }); } }
        else if (el.value) custom[cf.key] = el.value;
      });
      var payload = {
        shop: shop,
        source: source,
        formId: usingForm ? customForm.formId : null,
        email: f.email.value,
        companyName: f.companyName.value,
        note: f.note.value,
        company_url_confirm: f.company_url_confirm.value,
        elapsedMs: Date.now() - renderedAt,
        customFields: custom,
        lines: [{
          variantId: root.getAttribute("data-variant-id") || null,
          sku: root.getAttribute("data-sku") || null,
          title: root.getAttribute("data-product-title") || null,
          quantity: parseInt(f.quantity.value, 10) || 1
        }]
      };
      var msg = f.querySelector(".mannon-qw-msg");
      // Files: checked here for a quick answer; the server checks them again.
      for (var i = 0; i < attached.length; i++) {
        var file = attached[i].file;
        var ext = (file.name.split(".").pop() || "").toLowerCase();
        if (FILE_EXTS.indexOf(ext) === -1) { msg.textContent = t("quote.file_type", "“{name}” isn’t a file type we accept ({types}).", { name: file.name, types: FILE_HELP }); return; }
        if (file.size > FILE_MAX) { msg.textContent = t("quote.file_size", "“{name}” is larger than 5 MB.", { name: file.name }); return; }
      }
      if (attached.length > FILE_COUNT) { msg.textContent = t("quote.file_count", "You can attach up to {count} files.", { count: FILE_COUNT }); return; }
      msg.textContent = t("common.sending", "Sending…");
      var request;
      if (attached.length) {
        // Answers and files in one request (multipart); no preflight needed.
        var data = new FormData();
        data.append("payload", JSON.stringify(payload));
        attached.forEach(function (a) { data.append("file:" + a.key, a.file, a.file.name); });
        request = { method: "POST", body: data };
      } else {
        request = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
      }
      fetch(appUrl + "/api/quote-request", request)
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok) {
            if (redirectUrl) { window.location.href = redirectUrl; return; }
            msg.textContent = successText; f.reset();
          } else { msg.textContent = (res && res.error) || t("common.error", "Something went wrong. Please try again."); }
        })
        .catch(function () { msg.textContent = t("common.error", "Something went wrong. Please try again."); });
    });
  }
})();
