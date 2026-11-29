// Light / dark theme switch, shared by both pages.
// Loaded in <head> so the saved theme applies before the page paints.
// Light is the default; the choice is saved in localStorage.
(function () {
  const KEY = "users-app-theme";

  function current() {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  }

  function apply(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      const dark = theme === "dark";
      button.setAttribute("aria-pressed", String(dark));
      button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      button.dataset.tooltip = dark ? "Light theme" : "Dark theme";
      const icon = button.querySelector("i");
      if (icon) icon.className = dark ? "fas fa-sun" : "fas fa-moon";
    });
  }

  apply(current());

  document.addEventListener("DOMContentLoaded", () => {
    apply(current());
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const next = current() === "dark" ? "light" : "dark";
        localStorage.setItem(KEY, next);
        apply(next);
      });
    });
  });
})();
