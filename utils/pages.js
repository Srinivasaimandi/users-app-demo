/**
 * @author: srinivasaimandi
 *
 * Small server-rendered HTML pages: the 404 page for browsers, the playground's
 * status-code pages and its Basic Auth result. They use the app's stylesheet
 * and theme, so they look like the rest of the UI.
 */

const STATUS_TEXT = {
  200: "OK",
  201: "Created",
  400: "Bad request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Page not found",
  410: "Gone",
  418: "I'm a teapot",
  429: "Too many requests",
  500: "Server error",
  502: "Bad gateway",
  503: "Service unavailable",
};

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

/**
 * A page with a big label (e.g. "404"), a title and a line of text.
 * testid names the page so tests can tell them apart, e.g. "error-page".
 */
function renderPage({ label, title, text, testid }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} · Users App</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles/app.css" />
  <script src="/scripts/theme.js"></script>
</head>
<body class="auth-page">
  <main class="auth status-page" data-testid="${escapeHtml(testid)}">
    <p class="status-code" data-testid="status-code">${escapeHtml(label)}</p>
    <h1 class="auth-title" data-testid="page-title">${escapeHtml(title)}</h1>
    <p class="auth-sub" data-testid="status-text">${escapeHtml(text)}</p>
    <nav class="auth-links" aria-label="Where next">
      <a href="/" data-testid="home-link">Sign in</a>
      <a href="/playground/" data-testid="playground-link">Playground</a>
    </nav>
  </main>
</body>
</html>`;
}

function statusPage(status, text) {
  const title = STATUS_TEXT[status] || `Status ${status}`;
  return renderPage({ label: String(status), title, text, testid: status >= 400 ? "error-page" : "status-page" });
}

module.exports = { renderPage, statusPage, escapeHtml };
