// Reset password: opened from the link in the email (?token=...). Checks the
// link first (GET /api/reset-password), then sets the new password
// (POST /api/reset-password) and goes back to sign in.
(() => {
  const { $, send, show, setBusy } = window.Auth;
  const token = new URLSearchParams(window.location.search).get("token") || "";
  const form = $("reset-form");
  const password = $("reset-password");
  const confirm = $("reset-confirm");
  const button = $("reset-btn");
  const errorBox = $("reset-error");
  const sub = $("reset-sub");
  let username = "";

  window.Auth.initPasswordToggles();
  const updateRules = window.Auth.passwordChecklist($("reset-rules"), password, () => username);

  function linkUnusable(message) {
    sub.textContent = message;
    form.hidden = true;
    $("reset-invalid").hidden = false;
  }

  async function checkLink() {
    if (!token) {
      linkUnusable("This page needs the link from the reset email.");
      return;
    }
    // The token works on its own; no workspace needed
    const { ok, data } = await send(`/api/reset-password?token=${encodeURIComponent(token)}`, { method: "GET", workspace: null });
    if (!ok) {
      linkUnusable(data.message || "This reset link can't be used.");
      return;
    }
    username = data.username;
    updateRules();
    sub.textContent = `For ${data.username}. The new password must have:`;
    form.hidden = false;
    password.focus();
  }

  for (const input of [password, confirm]) input.addEventListener("input", () => input.removeAttribute("aria-invalid"));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    show(errorBox, "");
    const weak = window.PasswordRules.problem(password.value, username);
    if (weak) {
      password.setAttribute("aria-invalid", "true");
      show(errorBox, `${weak}.`);
      password.focus();
      return;
    }
    if (confirm.value !== password.value) {
      confirm.setAttribute("aria-invalid", "true");
      show(errorBox, "The passwords don't match.");
      confirm.focus();
      return;
    }
    setBusy(button, true);
    const { ok, data } = await send("/api/reset-password", { body: { token, password: password.value }, workspace: null });
    setBusy(button, false);
    if (ok) {
      window.location.href = `/index.html?reset=1&username=${encodeURIComponent(data.username)}`;
    } else if (data.field === "token") {
      linkUnusable(data.message);
    } else {
      password.setAttribute("aria-invalid", "true");
      show(errorBox, data.message || "Couldn't change the password.");
    }
  });

  checkLink();
})();
