// Shared by the signed-in pages (users list and user detail): the API key,
// API calls, the header, avatars, toasts and the confirm dialog.
// Exposes window.App; load it before the page's own script.
(() => {
  const TOKEN_KEY = "x-api-token";
  const USERNAME_KEY = "users-app-username";
  // Set by the sign-in page; the server also remembers it for the login key
  const WORKSPACE_KEY = "users-app-workspace";
  // A message for the next page to show as a toast (e.g. after deleting on the detail page)
  const FLASH_KEY = "users-app-flash";
  // Must match PROTECTED_USER_IDS in utils/userValidation.js (admin, srinivasaimandi)
  const PROTECTED_USER_IDS = [0, 3];
  // The admin user is never shown in the UI
  const HIDDEN_USER_IDS = [0];

  const $ = (id) => document.getElementById(id);
  const token = localStorage.getItem(TOKEN_KEY);
  let leaving = false;

  // The key is missing or no longer valid (e.g. the server restarted): back to sign in
  function goToLogin() {
    leaving = true;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USERNAME_KEY);
    window.location.href = "/index.html";
  }

  function showWorkspace(workspace) {
    const info = document.querySelector('[data-testid="workspace-info"]');
    if (!workspace || !info) return;
    $("workspace-id").textContent = workspace;
    info.hidden = false;
  }

  function headers(extra = {}) {
    const result = { "Content-Type": "application/json", "x-api-key": token, ...extra };
    const workspace = localStorage.getItem(WORKSPACE_KEY);
    if (workspace) result["x-workspace"] = workspace;
    return result;
  }

  // Throws an Error with the server's message (and .field, .status, .details)
  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, headers: headers(options.headers) });
    showWorkspace(response.headers.get("x-workspace"));
    if (response.status === 401) {
      goToLogin();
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

  function toast(message, kind = "success") {
    const container = $("toasts");
    const item = document.createElement("div");
    item.className = kind === "error" ? "toast is-error" : "toast";
    item.dataset.testid = kind === "error" ? "toast-error" : "toast-success";
    item.setAttribute("role", "status");
    const text = document.createElement("span");
    text.textContent = message;
    item.append(icon(kind === "error" ? "fas fa-circle-exclamation" : "fas fa-circle-check"), text);
    container.appendChild(item);
    setTimeout(() => {
      item.classList.add("is-leaving");
      setTimeout(() => item.remove(), 200);
    }, 3200);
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

  // ---------- Page setup ----------

  // Header (who is signed in, log out) and dialog closing; returns false if not signed in
  function initPage() {
    if (!token) {
      leaving = true;
      window.location.replace("/index.html");
      return false;
    }
    $("logout-link").addEventListener("click", async () => {
      try {
        // Revoke the key on the server so it can't be reused
        await fetch("/api/logout", { method: "POST", headers: { "x-api-key": token } });
      } catch (_) {
        // Sign out locally even if the server can't be reached
      }
      goToLogin();
    });

    const me = localStorage.getItem(USERNAME_KEY);
    if (me) {
      const meAvatar = avatar(me, me, "avatar-sm");
      meAvatar.dataset.testid = "current-user-avatar";
      $("me-avatar").replaceWith(meAvatar);
      $("me-name").textContent = me;
      $("me").hidden = false;
    }

    // Close buttons, and clicks on the dimmed backdrop
    document.querySelectorAll("dialog").forEach((dialog) => {
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
      });
    });
    showFlash();
    return true;
  }

  window.App = {
    $,
    api,
    download,
    initPage,
    isLeaving: () => leaving,
    initialsOf,
    hueOf,
    avatar,
    icon,
    isProtected,
    isHidden,
    toast,
    flash,
    confirmAction,
  };
})();
