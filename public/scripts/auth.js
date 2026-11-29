// Shared by the pages you use without signing in: sign in, register, forgot
// and reset password, and the inbox. Exposes window.Auth.
(() => {
  const WORKSPACE_KEY = "users-app-workspace";
  const $ = (id) => document.getElementById(id);

  // Each browser works on its own copy of the data (a workspace), so parallel
  // test sessions don't affect each other. It is kept across sign-ins, so a
  // user you add or register can sign in later from the same browser, and the
  // inbox shows that workspace's mail. Signed-in pages keep it in step with
  // the session's workspace.
  // (getRandomValues, not randomUUID: randomUUID needs HTTPS or localhost.)
  function browserWorkspace() {
    let workspace = localStorage.getItem(WORKSPACE_KEY);
    if (!workspace) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      workspace = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(WORKSPACE_KEY, workspace);
    }
    return workspace;
  }

  /**
   * Calls the API in the browser's workspace. Never throws: resolves to
   * { ok, status, data }, with data.message set when the server can't be reached.
   */
  async function send(path, { method = "POST", body, workspace = browserWorkspace() } = {}) {
    const headers = { "Content-Type": "application/json" };
    if (workspace) headers["x-workspace"] = workspace;
    try {
      const response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await response.text();
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch (_) {
        // Not JSON
      }
      return { ok: response.ok, status: response.status, data };
    } catch (_) {
      return { ok: false, status: 0, data: { message: "Couldn't reach the server. Check that it's running and try again." } };
    }
  }

  // Shows a message in an element, or hides it when there is none
  function show(element, message) {
    element.textContent = message || "";
    element.hidden = !message;
  }

  // Disables a button and shows a spinner while its request runs (same look as the signed-in pages)
  function setBusy(button, busy) {
    button.disabled = busy;
    button.classList.toggle("is-busy", busy);
    if (busy) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  // Eye buttons: <button data-toggle-password="password-input-id">
  function initPasswordToggles() {
    document.querySelectorAll("[data-toggle-password]").forEach((button) => {
      const input = $(button.dataset.togglePassword);
      button.addEventListener("click", () => {
        const showing = input.type === "password";
        input.type = showing ? "text" : "password";
        button.setAttribute("aria-pressed", String(showing));
        button.setAttribute("aria-label", showing ? "Hide password" : "Show password");
        button.querySelector("i").className = showing ? "fas fa-eye-slash" : "fas fa-eye";
      });
    });
  }

  /**
   * Fills <ul> with the password rules (passwordRules.js) and ticks them off
   * as the password is typed. Each item: data-testid="password-rule",
   * data-rule (e.g. "upper") and data-met ("true"/"false").
   * getUsername returns the username to check against.
   */
  function passwordChecklist(list, input, getUsername = () => "") {
    const items = window.PasswordRules.RULES.map((rule) => {
      const li = document.createElement("li");
      li.className = "rule";
      li.dataset.testid = "password-rule";
      li.dataset.rule = rule.id;
      const icon = document.createElement("i");
      icon.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.textContent = rule.label;
      li.append(icon, text);
      return li;
    });
    list.replaceChildren(...items);
    const update = () => {
      const results = window.PasswordRules.check(input.value, getUsername());
      results.forEach((result, i) => {
        items[i].dataset.met = String(result.met);
        items[i].querySelector("i").className = result.met ? "fas fa-check" : "fas fa-circle";
      });
      list.dataset.allMet = String(results.every((result) => result.met));
    };
    input.addEventListener("input", update);
    update();
    return update;
  }

  // Same rule as the server
  const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  window.Auth = { $, browserWorkspace, send, show, setBusy, initPasswordToggles, passwordChecklist, isValidEmail };
})();
