// Login page: signs in with POST /api/login and stores the API key.

const DEMO_USERNAME = "srinivasaimandi";
const DEMO_PASSWORD = "$test123#";
const WORKSPACE_KEY = "users-app-workspace";

// Each browser works on its own copy of the data (a workspace), so parallel
// test sessions don't affect each other. It is kept across sign-ins, so a
// user you add can sign in later from the same browser.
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

const form = document.getElementById("login-form");
const usernameInput = document.getElementById("username-id");
const passwordInput = document.getElementById("password-id");
const errorBox = document.getElementById("login-error");
const submitButton = document.getElementById("login-btn");
const togglePassword = document.getElementById("toggle-password");

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function clearError() {
  errorBox.hidden = true;
  usernameInput.removeAttribute("aria-invalid");
  passwordInput.removeAttribute("aria-invalid");
}

// Show / hide the password
togglePassword.addEventListener("click", () => {
  const show = passwordInput.type === "password";
  passwordInput.type = show ? "text" : "password";
  togglePassword.setAttribute("aria-pressed", String(show));
  togglePassword.setAttribute("aria-label", show ? "Hide password" : "Show password");
  togglePassword.querySelector("i").className = show ? "fas fa-eye-slash" : "fas fa-eye";
});

// Fill in the demo account
document.getElementById("use-demo").addEventListener("click", () => {
  usernameInput.value = DEMO_USERNAME;
  passwordInput.value = DEMO_PASSWORD;
  clearError();
  submitButton.focus();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();

  const username = usernameInput.value.trim();
  const password = passwordInput.value.trim();
  if (!username || !password) {
    if (!username) usernameInput.setAttribute("aria-invalid", "true");
    if (!password) passwordInput.setAttribute("aria-invalid", "true");
    showError("Enter your username and password.");
    (username ? passwordInput : usernameInput).focus();
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Signing in…";
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-workspace": browserWorkspace() },
      body: JSON.stringify({ username, password }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.apiKey) {
      localStorage.setItem("x-api-token", data.apiKey);
      // Shown in the users page header
      localStorage.setItem("users-app-username", username);
      window.location.href = "usersPage.html";
      return;
    }
    showError(response.status === 401 ? "Incorrect username or password." : data.message || "Sign in failed.");
    passwordInput.select();
  } catch (err) {
    showError("Couldn't reach the server. Check that it's running and try again.");
  }
  submitButton.disabled = false;
  submitButton.textContent = "Sign in";
});
