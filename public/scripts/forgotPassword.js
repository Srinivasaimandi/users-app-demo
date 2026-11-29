// Forgot password: POST /api/forgot-password, then point to the inbox where
// the reset link arrives. The answer is the same whether or not the email
// has an account, like a real site.
(() => {
  const { $, send, show, setBusy, isValidEmail } = window.Auth;
  const form = $("forgot-form");
  const input = $("forgot-email");
  const button = $("forgot-btn");
  const errorBox = $("forgot-error");

  input.addEventListener("input", () => input.removeAttribute("aria-invalid"));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    show(errorBox, "");
    const email = input.value.trim();
    if (!isValidEmail(email)) {
      input.setAttribute("aria-invalid", "true");
      show(errorBox, email ? "Enter a valid email address." : "Enter your email address.");
      input.focus();
      return;
    }
    setBusy(button, true);
    const { ok, data } = await send("/api/forgot-password", { body: { email } });
    setBusy(button, false);
    if (!ok) {
      show(errorBox, data.message || "Couldn't send the link. Try again.");
      return;
    }
    form.hidden = true;
    $("forgot-sent").hidden = false;
    show($("forgot-sent-text"), `${data.message} Check the inbox for ${email}.`);
  });
})();
