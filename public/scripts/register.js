// Register page: POST /api/register in the browser's workspace, then on to
// sign in. The password checklist ticks rules off as you type; everything is
// checked again by the server.
(() => {
  const { $, send, show, setBusy, isValidEmail } = window.Auth;
  window.Auth.initPasswordToggles();

  const form = $("register-form");
  const button = $("register-btn");
  const errorBox = $("register-error");
  const fields = {
    name: $("reg-name"),
    email: $("reg-email"),
    username: $("reg-username"),
    password: $("reg-password"),
    confirm: $("reg-confirm"),
  };
  const updateRules = window.Auth.passwordChecklist($("reg-rules"), fields.password, () => fields.username.value.trim());
  fields.username.addEventListener("input", updateRules);

  function setError(field, message) {
    fields[field].setAttribute("aria-invalid", "true");
    show($(`reg-${field}-error`), message);
  }

  function clearErrors() {
    show(errorBox, "");
    for (const field of Object.keys(fields)) {
      fields[field].removeAttribute("aria-invalid");
      show($(`reg-${field}-error`), "");
    }
  }

  // Typing in a field clears its error
  form.addEventListener("input", (e) => {
    const field = Object.keys(fields).find((key) => fields[key] === e.target);
    if (!field) return;
    fields[field].removeAttribute("aria-invalid");
    show($(`reg-${field}-error`), "");
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();
    const values = {
      name: fields.name.value.trim(),
      email: fields.email.value.trim(),
      username: fields.username.value.trim(),
      password: fields.password.value,
      twoFactor: $("reg-two-factor").checked,
    };

    const errors = {};
    if (!values.name) errors.name = "Name is required.";
    if (!values.email) errors.email = "Email is required.";
    else if (!isValidEmail(values.email)) errors.email = "Enter a valid email address.";
    if (!values.username) errors.username = "Username is required.";
    const weak = window.PasswordRules.problem(values.password, values.username);
    if (weak) errors.password = `${weak}.`;
    if (!fields.confirm.value) errors.confirm = "Type the password again.";
    else if (fields.confirm.value !== values.password) errors.confirm = "The passwords don't match.";
    const wrong = Object.keys(errors);
    if (wrong.length) {
      wrong.forEach((field) => setError(field, errors[field]));
      fields[wrong[0]].focus();
      return;
    }

    setBusy(button, true);
    const { ok, data } = await send("/api/register", { body: values });
    setBusy(button, false);
    if (ok) {
      window.location.href = `/index.html?registered=${encodeURIComponent(values.username)}`;
      return;
    }
    // Server errors (a taken username or email) go in the banner, and the field is marked
    show(errorBox, data.message || "Couldn't create the account.");
    if (data.field && fields[data.field]) {
      fields[data.field].setAttribute("aria-invalid", "true");
      fields[data.field].focus();
    }
  });
})();
