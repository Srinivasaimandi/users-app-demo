// Shared by the signed-in pages (users list and user detail): who is signed
// in, API calls, the header (with the Network settings), avatars, busy
// buttons, toasts and the confirm dialog.
// Exposes window.App; load it before the page's own script.
//
// Signing in sets an HttpOnly "session" cookie, which the browser sends with
// every API call, so this file never sees the key. GET /api/me says who the
// cookie belongs to and what they may do.
(() => {
  // Older tests put an API key here instead of signing in. It still works:
  // it's sent as x-api-key, with the workspace below.
  const TOKEN_KEY = "x-api-token";
  // The browser's workspace: the sign-in, register and inbox pages use it.
  // Kept in step with the session's workspace once signed in.
  const WORKSPACE_KEY = "users-app-workspace";
  // A message for the next page to show as a toast (e.g. after deleting on the detail page)
  const FLASH_KEY = "users-app-flash";
  // Must match PROTECTED_USER_IDS in utils/userValidation.js (admin, srinivasaimandi)
  const PROTECTED_USER_IDS = [0, 3];
  // The admin user is never shown in the UI
  const HIDDEN_USER_IDS = [0];
  // How long a toast stays before it dismisses itself
  const TOAST_MS = 4000;

  const $ = (id) => document.getElementById(id);
  const legacyToken = localStorage.getItem(TOKEN_KEY);
  let leaving = false;
  // GET /api/me: { username, name, access, workspace, expiresAt, ... }
  let me = null;

  // Not signed in, or the session ended: back to sign in. reason ("expired",
  // "signed-out") makes the sign-in page say why.
  function goToLogin(reason) {
    leaving = true;
    localStorage.removeItem(TOKEN_KEY);
    window.location.href = reason ? `/index.html?reason=${reason}` : "/index.html";
  }

  function showWorkspace(workspace) {
    const info = document.querySelector('[data-testid="workspace-info"]');
    if (!workspace || !info) return;
    $("workspace-id").textContent = workspace;
    info.hidden = false;
  }

  // The session cookie goes with every request by itself; a legacy key needs headers
  function headers(extra = {}) {
    const result = { "Content-Type": "application/json", ...extra };
    if (legacyToken) {
      result["x-api-key"] = legacyToken;
      const workspace = localStorage.getItem(WORKSPACE_KEY);
      if (workspace) result["x-workspace"] = workspace;
    }
    return result;
  }

  // Throws an Error with the server's message (and .field, .status, .details)
  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, headers: headers(options.headers) });
    showWorkspace(response.headers.get("x-workspace"));
    if (response.status === 401) {
      const data = await response.json().catch(() => null);
      goToLogin(data && data.code === "SESSION_EXPIRED" ? "expired" : null);
      throw new Error("Your session has expired.");
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const error = new Error((data && data.message) || `Request failed (${response.status})`);
      error.status = response.status;
      // Validation errors name the field at fault; CSV imports list each failing row
      error.field = data && data.field;
      error.details = data && data.errors;
      throw error;
    }
    return response;
  }

  // JSON API call; resolves to the parsed body, or null for an empty one (204)
  async function api(path, options = {}) {
    const response = await request(path, options);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  // Fetches a file from the API and hands it to the browser as a download
  async function download(path, fallbackName) {
    const response = await request(path);
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = /filename="?([^";]+)"?/.exec(disposition);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = match ? match[1] : fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return Number(response.headers.get("X-Total-Count"));
  }

  // ---------- Small helpers ----------

  // "Jane Smith" -> "JS", "srinivasaimandi" -> "SR"
  function initialsOf(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    const second = parts.length > 1 ? parts[parts.length - 1][0] : parts[0][1] || "";
    return (parts[0][0] + second).toUpperCase();
  }

  // A stable colour per person, so their avatar looks the same on every visit
  function hueOf(text) {
    let hue = 0;
    for (const ch of String(text || "")) hue = (hue * 31 + ch.codePointAt(0)) % 360;
    return hue;
  }

  // The uploaded picture if there is one, otherwise coloured initials
  function avatar(name, seed, extraClass = "", image = null) {
    if (image) {
      const img = document.createElement("img");
      img.className = `avatar ${extraClass}`.trim();
      img.dataset.testid = "avatar";
      img.alt = "";
      img.src = image;
      return img;
    }
    const span = document.createElement("span");
    span.className = `avatar ${extraClass}`.trim();
    span.dataset.testid = "avatar";
    span.setAttribute("aria-hidden", "true");
    span.textContent = initialsOf(name);
    span.style.setProperty("--hue", hueOf(seed));
    return span;
  }

  function icon(className) {
    const i = document.createElement("i");
    i.className = className;
    i.setAttribute("aria-hidden", "true");
    return i;
  }

  function isProtected(user) {
    return PROTECTED_USER_IDS.includes(Number(user.id));
  }

  function isHidden(user) {
    return HIDDEN_USER_IDS.includes(Number(user.id));
  }

  // Disables a button while its request runs and shows a spinner in place of its icon
  function setBusy(button, busy) {
    button.disabled = busy;
    button.classList.toggle("is-busy", busy);
    if (busy) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  // Dismisses itself after TOAST_MS, or straight away with its close button
  function toast(message, kind = "success") {
    const container = $("toasts");
    const item = document.createElement("div");
    item.className = kind === "error" ? "toast is-error" : "toast";
    item.dataset.testid = kind === "error" ? "toast-error" : "toast-success";
    item.setAttribute("role", "status");
    const text = document.createElement("span");
    text.className = "toast-text";
    text.dataset.testid = "toast-message";
    text.textContent = message;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "toast-close";
    close.dataset.testid = "toast-close";
    close.setAttribute("aria-label", "Dismiss");
    close.appendChild(icon("fas fa-xmark"));
    item.append(icon(kind === "error" ? "fas fa-circle-exclamation" : "fas fa-circle-check"), text, close);
    container.appendChild(item);

    let timer = null;
    const dismiss = () => {
      clearTimeout(timer);
      if (item.classList.contains("is-leaving")) return;
      item.classList.add("is-leaving");
      setTimeout(() => item.remove(), 200);
    };
    close.addEventListener("click", dismiss);
    timer = setTimeout(dismiss, TOAST_MS);
  }

  // Shows a toast on the next page this tab opens
  function flash(message) {
    sessionStorage.setItem(FLASH_KEY, message);
  }

  function showFlash() {
    const message = sessionStorage.getItem(FLASH_KEY);
    if (!message) return;
    sessionStorage.removeItem(FLASH_KEY);
    toast(message);
  }

  // ---------- Confirm dialog ----------

  function confirmAction({ title, text, confirmLabel }) {
    const dialog = $("confirm-dialog");
    $("confirm-title").textContent = title;
    $("confirm-text").textContent = text;
    $("confirm-ok").textContent = confirmLabel;
    dialog.returnValue = "";
    dialog.showModal();
    $("confirm-cancel").focus();
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    });
  }

  // ---------- Network settings (slow responses, chaos mode) ----------
  //
  // Saved for the whole workspace with PUT /api/test/timing, so they slow down
  // (or break) every API call made with this workspace: this page's and any
  // API test's. The header button says when either is on.

  const DELAY_LABELS = { "500": "0.5 s", "1000": "1 s", "3000": "3 s", "500-3000": "Random, 0.5–3 s" };
  let network = { delay: null, chaos: 0 };

  function showNetwork(settings) {
    network = { delay: settings.delay || null, chaos: settings.chaos || 0 };
    const parts = [];
    if (network.delay) parts.push("Slow");
    if (network.chaos > 0) parts.push("Chaos");
    const indicator = $("network-indicator");
    indicator.textContent = parts.join(" · ");
    indicator.hidden = parts.length === 0;
    const button = $("network-button");
    button.dataset.delay = network.delay || "";
    button.dataset.chaos = String(network.chaos);
    button.setAttribute("aria-label", parts.length ? `Network settings: ${parts.join(" and ")}` : "Network settings");
  }

  function openNetworkDialog() {
    const select = $("network-delay");
    // A delay saved through the API that isn't one of the choices
    select.querySelectorAll("[data-custom]").forEach((option) => option.remove());
    if (network.delay && !(network.delay in DELAY_LABELS)) {
      const option = new Option(`${network.delay} ms (set through the API)`, network.delay);
      option.dataset.custom = "true";
      select.add(option);
    }
    select.value = network.delay || "";
    $("network-chaos").checked = network.chaos > 0;
    $("network-error").hidden = true;
    $("network-dialog").showModal();
    select.focus();
  }

  function initNetwork() {
    const select = $("network-delay");
    if (!select) return;
    select.add(new Option("None", ""));
    for (const [value, label] of Object.entries(DELAY_LABELS)) select.add(new Option(label, value));
    $("network-button").addEventListener("click", openNetworkDialog);

    $("network-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const save = $("network-save");
      const chaosOn = $("network-chaos").checked;
      setBusy(save, true);
      try {
        const saved = await api("/api/test/timing", {
          method: "PUT",
          // Keep a rate set through the API; the switch turns on the default one
          body: JSON.stringify({ delay: select.value || null, chaos: chaosOn ? (network.chaos || true) : false }),
        });
        showNetwork(saved);
        $("network-dialog").close();
        toast(saved.delay || saved.chaos ? "Network settings saved" : "Network back to normal");
      } catch (error) {
        if (leaving) return;
        $("network-error").textContent = error.message;
        $("network-error").hidden = false;
      } finally {
        setBusy(save, false);
      }
    });

    // /api/test/* is never slowed down, so this answers straight away
    api("/api/test/timing").then(showNetwork, () => {});
  }

  // ---------- Page setup ----------

  // ---------- Who is signed in ----------

  function showMe() {
    const name = me.username || "Automation key";
    const meAvatar = avatar(name, name, "avatar-sm");
    meAvatar.dataset.testid = "current-user-avatar";
    $("me-avatar").replaceWith(meAvatar);
    $("me-name").textContent = name;
    const access = $("me-access");
    access.textContent = me.access === "admin" ? "Admin" : "Viewer";
    access.dataset.access = me.access;
    $("me").hidden = false;
    document.body.dataset.access = me.access;
  }

  // Back to sign in when the session runs out, even if nothing is clicked.
  // (setTimeout can't wait longer than about 24 days; a request will notice after that.)
  function watchExpiry() {
    if (!me.expiresAt) return;
    const wait = Date.parse(me.expiresAt) - Date.now();
    if (wait < 2 ** 31 - 1) setTimeout(() => goToLogin("expired"), Math.max(0, wait) + 250);
  }

  // ---------- Page setup ----------

  /**
   * Header (who is signed in, log out) and dialog closing. Resolves to the
   * signed-in session (GET /api/me), or null when not signed in, in which
   * case the page is already on its way to the sign-in page.
   */
  async function initPage() {
    $("logout-link").addEventListener("click", async () => {
      try {
        // Revokes the key on the server so it can't be reused, and clears the cookie
        await fetch("/api/logout", { method: "POST", headers: headers() });
      } catch (_) {
        // Sign out locally even if the server can't be reached
      }
      goToLogin("signed-out");
    });

    // Close buttons, and clicks on the dimmed backdrop
    document.querySelectorAll("dialog").forEach((dialog) => {
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
      });
    });

    try {
      me = await api("/api/me");
    } catch (_) {
      // A 401 is already going to the sign-in page; anything else (the server is down) too
      if (!leaving) goToLogin();
      return null;
    }
    if (!legacyToken && me.workspace) localStorage.setItem(WORKSPACE_KEY, me.workspace);
    showMe();
    watchExpiry();
    initNetwork();
    showFlash();
    return me;
  }

  window.App = {
    $,
    api,
    headers,
    download,
    initPage,
    isLeaving: () => leaving,
    // Admins can change users; viewers only read (the server enforces it too)
    canEdit: () => Boolean(me && me.access === "admin"),
    initialsOf,
    hueOf,
    avatar,
    icon,
    setBusy,
    isProtected,
    isHidden,
    toast,
    flash,
    confirmAction,
  };
})();
