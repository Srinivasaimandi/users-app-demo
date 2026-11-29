// Sign-in page. POST /api/login sets the session cookie; users with
// two-step verification then enter the code from their email
// (POST /api/login/verify).
(() => {
  const { $, send, show, setBusy } = window.Auth;
  const DEMO_USERNAME = "srinivasaimandi";
  const DEMO_PASSWORD = "$test123#";
  // How long "Send a new code" waits before it can be used again
  const RESEND_WAIT_SECONDS = 30;

  const loginForm = $("login-form");
  const verifyForm = $("verify-form");
  const usernameInput = $("username-id");
  const passwordInput = $("password-id");
  const rememberInput = $("remember-me");
  const codeInput = $("code-id");
  const notice = $("login-notice");
  const errorBox = $("login-error");
  const loginButton = $("login-btn");
  const verifyButton = $("verify-btn");
  const resendButton = $("resend-code");

  // The two-step sign-in in progress
  let challenge = null;
  let resendTimer = null;

  function showError(message) {
    show(errorBox, message);
  }

  function clearError() {
    show(errorBox, "");
    for (const input of [usernameInput, passwordInput, codeInput]) input.removeAttribute("aria-invalid");
  }

  function signedIn() {
    window.location.href = "usersPage.html";
  }

  // ---------- Why you're here ----------

  const params = new URLSearchParams(window.location.search);
  const REASONS = {
    expired: "Your session has expired. Sign in again.",
    "signed-out": "You've signed out.",
  };
  if (params.get("registered")) {
    usernameInput.value = params.get("registered");
    show(notice, "Account created. Sign in with your new password.");
  } else if (params.get("reset")) {
    if (params.get("username")) usernameInput.value = params.get("username");
    show(notice, "Password changed. Sign in with your new password.");
  } else if (REASONS[params.get("reason")]) {
    show(notice, REASONS[params.get("reason")]);
  }

  // Already signed in (e.g. "remember me" from an earlier visit): straight to the users
  if (!params.get("reason")) {
    fetch("/api/me").then((response) => {
      if (response.ok) signedIn();
    }, () => {});
  }

  // ---------- Step 1: password ----------

  window.Auth.initPasswordToggles();

  $("use-demo").addEventListener("click", () => {
    usernameInput.value = DEMO_USERNAME;
    passwordInput.value = DEMO_PASSWORD;
    clearError();
    loginButton.focus();
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();
    show(notice, "");

    const username = usernameInput.value.trim();
    const password = passwordInput.value.trim();
    if (!username || !password) {
      if (!username) usernameInput.setAttribute("aria-invalid", "true");
      if (!password) passwordInput.setAttribute("aria-invalid", "true");
      showError("Enter your username and password.");
      (username ? passwordInput : usernameInput).focus();
      return;
    }

    setBusy(loginButton, true);
    const { ok, status, data } = await send("/api/login", {
      body: { username, password, rememberMe: rememberInput.checked },
    });
    setBusy(loginButton, false);
    if (ok && data.twoFactorRequired) {
      startVerify(data);
    } else if (ok) {
      signedIn();
    } else {
      showError(status === 401 ? "Incorrect username or password." : data.message || "Sign in failed.");
      passwordInput.select();
    }
  });

  // ---------- Step 2: code from the email ----------

  function setStep(step) {
    const verifying = step === "verify";
    loginForm.hidden = verifying;
    verifyForm.hidden = !verifying;
    $("login-credentials").hidden = verifying;
    $("auth-title").textContent = verifying ? "Check your email" : "Sign in";
    if (!verifying) {
      $("auth-sub").textContent = "Manage users and explore the demo API.";
      challenge = null;
      clearInterval(resendTimer);
    }
  }

  // "Send a new code" stays disabled for a while, counting down
  function waitBeforeResend() {
    let left = RESEND_WAIT_SECONDS;
    resendButton.disabled = true;
    resendButton.textContent = `Send a new code (${left})`;
    clearInterval(resendTimer);
    resendTimer = setInterval(() => {
      left -= 1;
      if (left > 0) {
        resendButton.textContent = `Send a new code (${left})`;
        return;
      }
      clearInterval(resendTimer);
      resendButton.disabled = false;
      resendButton.textContent = "Send a new code";
    }, 1000);
  }

  function startVerify(data) {
    challenge = data.challenge;
    setStep("verify");
    $("auth-sub").textContent = `We emailed a 6-digit code to ${data.email}. It works for 5 minutes.`;
    codeInput.value = "";
    codeInput.focus();
    waitBeforeResend();
  }

  // Codes are digits only
  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
  });

  verifyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();
    show(notice, "");
    const code = codeInput.value.trim();
    if (!/^\d{6}$/.test(code)) {
      codeInput.setAttribute("aria-invalid", "true");
      showError("Enter the 6-digit code from the email.");
      codeInput.focus();
      return;
    }
    setBusy(verifyButton, true);
    const { ok, data } = await send("/api/login/verify", { body: { challenge, code } });
    setBusy(verifyButton, false);
    if (ok) {
      signedIn();
      return;
    }
    if (data.code === "WRONG_CODE" || data.field === "code") {
      codeInput.setAttribute("aria-invalid", "true");
      showError(data.message);
      codeInput.select();
    } else {
      // Expired, too many attempts: start again
      setStep("password");
      showError(data.message || "Sign in failed. Try again.");
      passwordInput.value = "";
      passwordInput.focus();
    }
  });

  resendButton.addEventListener("click", async () => {
    clearError();
    setBusy(resendButton, true);
    const { ok, data } = await send("/api/login/resend", { body: { challenge } });
    setBusy(resendButton, false);
    if (ok) {
      show(notice, data.message);
      codeInput.value = "";
      codeInput.focus();
      waitBeforeResend();
    } else {
      setStep("password");
      showError(data.message || "Sign in again.");
    }
  });

  $("verify-back").addEventListener("click", () => {
    clearError();
    show(notice, "");
    setStep("password");
    passwordInput.value = "";
    usernameInput.focus();
  });
})();
