// Inbox page (/mail): the fake email inbox for this browser's workspace
// (or ?workspace=<name>). Checks for new mail every few seconds.
(() => {
  const $ = (id) => document.getElementById(id);
  const POLL_MS = 5000;
  const params = new URLSearchParams(window.location.search);
  // ?workspace= wins; otherwise this browser's workspace; with neither, the
  // server uses the signed-in session's (or "default")
  const workspace = params.get("workspace") || localStorage.getItem("users-app-workspace");

  let messages = [];
  let openId = params.get("open");

  function headers() {
    return workspace ? { "x-workspace": workspace } : {};
  }

  function showEmpty(title, text = "") {
    $("mail-message").hidden = true;
    $("mail-empty").hidden = false;
    $("mail-empty-title").textContent = title;
    $("mail-empty-text").textContent = text;
  }

  const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  function renderList() {
    $("mail-count").textContent = String(messages.length);
    $("mail-list").replaceChildren(
      ...messages.map((message) => {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "mail-item";
        button.dataset.testid = "mail-item";
        button.dataset.id = message.id;
        button.dataset.to = message.to;
        button.dataset.subject = message.subject;
        button.dataset.read = String(message.read);
        if (message.id === openId) button.setAttribute("aria-current", "true");
        const top = document.createElement("span");
        top.className = "mail-item-top";
        const to = document.createElement("span");
        to.className = "mail-item-to";
        to.textContent = message.to;
        const time = document.createElement("span");
        time.className = "mail-item-time";
        time.textContent = timeOf(message.sentAt);
        top.append(to, time);
        const subject = document.createElement("span");
        subject.className = "mail-item-subject";
        subject.dataset.testid = "mail-item-subject";
        subject.textContent = message.subject;
        button.append(top, subject);
        li.appendChild(button);
        return li;
      })
    );
    if (messages.length === 0) {
      showEmpty("No mail yet", "Ask for a password reset, or sign in as a user with two-step verification.");
    } else if (!messages.some((m) => m.id === openId)) {
      showEmpty("Choose a message", "");
    }
  }

  // The text, with the link and the code (if any) made easy to use
  function renderBody(message) {
    const parts = message.text.split(/\n\n+/).map((paragraph) => {
      if (message.link && paragraph === message.link) {
        const wrap = document.createElement("p");
        const link = document.createElement("a");
        link.className = "btn btn-primary";
        link.href = message.link;
        link.dataset.testid = "mail-link";
        link.textContent = "Reset password";
        const raw = document.createElement("span");
        raw.className = "mail-raw-link";
        raw.textContent = message.link;
        wrap.append(link, raw);
        return wrap;
      }
      if (message.code && paragraph === message.code) {
        const code = document.createElement("p");
        code.className = "mail-code";
        code.dataset.testid = "mail-code";
        code.textContent = message.code;
        return code;
      }
      const p = document.createElement("p");
      p.textContent = paragraph;
      return p;
    });
    $("mail-body").replaceChildren(...parts);
  }

  async function openMessage(id) {
    openId = id;
    const url = new URL(window.location.href);
    url.searchParams.set("open", id);
    history.replaceState(null, "", url);
    const response = await fetch(`/api/mail/${encodeURIComponent(id)}`, { headers: headers() });
    if (!response.ok) {
      showEmpty("Message not found", "It may have been deleted.");
      return;
    }
    const message = await response.json();
    messages = messages.map((m) => (m.id === id ? message : m));
    renderList();
    $("mail-subject").textContent = message.subject;
    $("mail-to").textContent = message.to;
    $("mail-date").textContent = new Date(message.sentAt).toLocaleString();
    $("mail-date").dateTime = message.sentAt;
    renderBody(message);
    $("mail-empty").hidden = true;
    $("mail-message").hidden = false;
  }

  async function load() {
    const button = $("mail-refresh");
    button.classList.add("is-spinning");
    try {
      const response = await fetch("/api/mail", { headers: headers() });
      $("workspace-id").textContent = response.headers.get("x-workspace") || workspace || "default";
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      messages = await response.json();
      renderList();
      if (openId && messages.some((m) => m.id === openId) && $("mail-message").hidden) openMessage(openId);
    } catch (error) {
      if (messages.length === 0) showEmpty("Couldn't load the inbox", error.message);
    } finally {
      button.classList.remove("is-spinning");
    }
  }

  $("mail-list").addEventListener("click", (e) => {
    const item = e.target.closest("[data-id]");
    if (item) openMessage(item.dataset.id);
  });
  $("mail-refresh").addEventListener("click", load);
  $("mail-clear").addEventListener("click", async () => {
    await fetch("/api/mail", { method: "DELETE", headers: headers() });
    openId = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("open");
    history.replaceState(null, "", url);
    messages = [];
    renderList();
  });

  load();
  // New mail shows up without reloading (only while the tab is visible)
  setInterval(() => {
    if (document.visibilityState === "visible") load();
  }, POLL_MS);
})();
