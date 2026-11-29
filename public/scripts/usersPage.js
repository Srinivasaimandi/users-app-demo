// Users page: lists users and lets you add, edit and delete them.
(() => {
  // Must match PROTECTED_USER_IDS in utils/userValidation.js (admin, srinivasaimandi)
  const PROTECTED_USER_IDS = [0, 3];
  // The admin user is never listed
  const HIDDEN_USER_IDS = [0];
  const TOKEN_KEY = "x-api-token";
  const USERNAME_KEY = "users-app-username";
  // Same rule as utils/userValidation.js
  const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  const $ = (id) => document.getElementById(id);
  const el = {
    count: $("user-count"),
    search: $("search-input"),
    table: $("users-table"),
    tbody: document.querySelector("#users-table tbody"),
    state: $("table-state"),
    stateTitle: $("state-title"),
    stateText: $("state-text"),
    stateAction: $("state-action"),
    refresh: $("refresh-btn"),
    userDialog: $("user-dialog"),
    userForm: $("user-form"),
    userTitle: $("user-dialog-title"),
    userText: $("user-dialog-text"),
    userError: $("user-form-error"),
    userSave: $("user-save"),
    passwordHint: $("user-password-hint"),
    fields: {
      name: $("user-name"),
      email: $("user-email"),
      username: $("user-username"),
      password: $("user-password"),
    },
    confirmDialog: $("confirm-dialog"),
    confirmTitle: $("confirm-title"),
    confirmText: $("confirm-text"),
    confirmOk: $("confirm-ok"),
    toasts: $("toasts"),
  };

  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    window.location.replace("index.html");
    return;
  }

  let users = [];
  let loading = true;
  let loadError = "";
  let leaving = false;

  // ---------- API ----------

  // The key is missing or no longer valid (e.g. the server restarted): back to sign in
  function goToLogin() {
    leaving = true;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USERNAME_KEY);
    window.location.href = "index.html";
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", "x-api-key": token },
    });
    if (response.status === 401) {
      goToLogin();
      throw new Error("Your session has expired.");
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error((data && data.message) || `Request failed (${response.status})`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  // ---------- Helpers ----------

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

  function avatar(name, seed, extraClass = "") {
    const span = document.createElement("span");
    span.className = `avatar ${extraClass}`.trim();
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

  // Matches name, email or username; also ignores spaces ("janesmith" finds "Jane Smith")
  function matches(user, query) {
    const haystack = `${user.name || ""} ${user.email || ""} ${user.username || ""}`.toLowerCase();
    const compactQuery = query.replace(/\s+/g, "");
    return haystack.includes(query) || (compactQuery && haystack.replace(/\s+/g, "").includes(compactQuery));
  }

  function toast(message, kind = "success") {
    const item = document.createElement("div");
    item.className = kind === "error" ? "toast is-error" : "toast";
    item.setAttribute("role", "status");
    const text = document.createElement("span");
    text.textContent = message;
    item.append(icon(kind === "error" ? "fas fa-circle-exclamation" : "fas fa-circle-check"), text);
    el.toasts.appendChild(item);
    setTimeout(() => {
      item.classList.add("is-leaving");
      setTimeout(() => item.remove(), 200);
    }, 3200);
  }

  // ---------- Rendering ----------

  // User data is only ever set with textContent, never innerHTML
  function buildRow(user) {
    const tr = document.createElement("tr");
    tr.dataset.userId = user.id;

    const userCell = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "user";
    const textWrap = document.createElement("div");
    textWrap.className = "user-text";
    const name = document.createElement("div");
    name.className = "user-name";
    name.textContent = user.name;
    const email = document.createElement("div");
    email.className = "user-email";
    email.textContent = user.email;
    textWrap.append(name, email);
    wrap.append(avatar(user.name, user.username || user.name), textWrap);
    userCell.appendChild(wrap);

    const usernameCell = document.createElement("td");
    usernameCell.className = "col-username";
    const username = document.createElement("span");
    username.className = "username";
    username.textContent = user.username;
    usernameCell.appendChild(username);

    const actionsCell = document.createElement("td");
    actionsCell.className = "col-actions";
    if (isProtected(user)) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.title = "This user can't be edited or deleted";
      badge.setAttribute("aria-label", "Protected");
      const badgeText = document.createElement("span");
      badgeText.className = "badge-text";
      badgeText.textContent = "Protected";
      badge.append(icon("fas fa-lock"), badgeText);
      actionsCell.appendChild(badge);
    } else {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "row-btn edit-btn";
      editBtn.dataset.action = "edit";
      editBtn.setAttribute("aria-label", `Edit ${user.name}`);
      editBtn.title = "Edit";
      editBtn.appendChild(icon("fas fa-pen"));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "row-btn is-danger delete-btn";
      deleteBtn.dataset.action = "delete";
      deleteBtn.setAttribute("aria-label", `Delete ${user.name}`);
      deleteBtn.title = "Delete";
      deleteBtn.appendChild(icon("fas fa-trash-can"));

      actionsCell.append(editBtn, deleteBtn);
    }

    tr.append(userCell, usernameCell, actionsCell);
    return tr;
  }

  function skeletonRow() {
    const tr = document.createElement("tr");
    tr.className = "skeleton-row";
    tr.innerHTML = `
      <td><div class="user"><span class="skeleton skeleton-circle"></span>
        <div style="display:grid;gap:8px"><span class="skeleton" style="width:140px"></span><span class="skeleton" style="width:190px"></span></div></div></td>
      <td class="col-username"><span class="skeleton" style="width:100px"></span></td>
      <td class="col-actions"></td>`;
    return tr;
  }

  function setState({ title, text, action } = {}) {
    if (!title) {
      el.state.hidden = true;
      el.table.hidden = false;
      return;
    }
    el.table.hidden = true;
    el.state.hidden = false;
    el.stateTitle.textContent = title;
    el.stateText.textContent = text || "";
    el.stateAction.hidden = !action;
    if (action) {
      el.stateAction.textContent = action.label;
      el.stateAction.onclick = action.onClick;
    }
  }

  function render() {
    const listed = users.filter((user) => !HIDDEN_USER_IDS.includes(Number(user.id)));
    const query = el.search.value.trim().toLowerCase();
    const shown = query ? listed.filter((user) => matches(user, query)) : listed;

    el.count.textContent = loading || loadError ? "" : String(listed.length);

    if (loading) {
      el.tbody.replaceChildren(skeletonRow(), skeletonRow(), skeletonRow(), skeletonRow());
      setState();
      return;
    }
    el.tbody.replaceChildren(...shown.map(buildRow));

    if (loadError) {
      setState({
        title: "Couldn't load users",
        text: loadError,
        action: { label: "Try again", onClick: load },
      });
    } else if (listed.length === 0) {
      setState({
        title: "No users yet",
        text: "Add a user, or reset the data to bring back the sample users.",
        action: { label: "Add user", onClick: () => openUserDialog() },
      });
    } else if (shown.length === 0) {
      setState({
        title: "No matching users",
        text: `Nothing matches “${el.search.value.trim()}”. Try a name, email or username.`,
        action: { label: "Clear search", onClick: clearSearch },
      });
    } else {
      setState();
    }
  }

  function clearSearch() {
    el.search.value = "";
    render();
    el.search.focus();
  }

  async function load() {
    loadError = "";
    // Placeholders only on the first load; a refresh keeps the list in place
    loading = users.length === 0;
    el.refresh.classList.add("is-spinning");
    render();
    try {
      const data = await api("/api/users");
      users = Array.isArray(data) ? data : [];
    } catch (error) {
      if (!leaving) loadError = error.message || "Something went wrong.";
    } finally {
      loading = false;
      el.refresh.classList.remove("is-spinning");
      if (!leaving) render();
    }
  }

  // ---------- Add / edit dialog ----------

  let editingUser = null;

  function showFormError(message, field) {
    el.userError.textContent = message;
    el.userError.hidden = false;
    if (field) {
      field.setAttribute("aria-invalid", "true");
      field.focus();
    }
  }

  function openUserDialog(user = null) {
    editingUser = user;
    el.userForm.reset();
    el.userError.hidden = true;
    Object.values(el.fields).forEach((field) => field.removeAttribute("aria-invalid"));

    el.userTitle.textContent = user ? "Edit user" : "Add user";
    el.userText.textContent = user ? `Update ${user.name}'s details.` : "They can sign in straight away.";
    el.userSave.textContent = user ? "Save changes" : "Add user";
    el.passwordHint.hidden = !user;
    el.fields.password.placeholder = user ? "Unchanged" : "";
    if (user) {
      el.fields.name.value = user.name;
      el.fields.email.value = user.email;
      el.fields.username.value = user.username;
    }
    el.userDialog.showModal();
    el.fields.name.focus();
  }

  el.userForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.userError.hidden = true;
    Object.values(el.fields).forEach((field) => field.removeAttribute("aria-invalid"));

    const values = {};
    for (const [key, field] of Object.entries(el.fields)) values[key] = field.value.trim();

    const required = editingUser ? ["name", "email", "username"] : ["name", "email", "username", "password"];
    const missing = required.find((key) => !values[key]);
    if (missing) {
      showFormError(`${missing[0].toUpperCase()}${missing.slice(1)} is required.`, el.fields[missing]);
      return;
    }
    if (!isValidEmail(values.email)) {
      showFormError("Enter a valid email address.", el.fields.email);
      return;
    }
    if (editingUser && !values.password) delete values.password;

    el.userSave.disabled = true;
    try {
      if (editingUser) {
        const updated = await api(`/api/users/${editingUser.id}`, { method: "PUT", body: JSON.stringify(values) });
        users = users.map((user) => (user.id === updated.id ? updated : user));
        toast(`Saved changes to ${updated.name}`);
      } else {
        const created = await api("/api/users", { method: "POST", body: JSON.stringify(values) });
        users.push(created);
        toast(`Added ${created.name}`);
      }
      el.userDialog.close();
      render();
    } catch (error) {
      if (!leaving) showFormError(error.message);
    } finally {
      el.userSave.disabled = false;
    }
  });

  // ---------- Confirm dialog ----------

  function confirmAction({ title, text, confirmLabel }) {
    el.confirmTitle.textContent = title;
    el.confirmText.textContent = text;
    el.confirmOk.textContent = confirmLabel;
    el.confirmDialog.returnValue = "";
    el.confirmDialog.showModal();
    $("confirm-cancel").focus();
    return new Promise((resolve) => {
      el.confirmDialog.addEventListener("close", () => resolve(el.confirmDialog.returnValue === "confirm"), { once: true });
    });
  }

  // ---------- Actions ----------

  async function deleteUser(user) {
    const ok = await confirmAction({
      title: `Delete ${user.name}?`,
      text: `${user.name} (${user.username}) will no longer be able to sign in. This can't be undone.`,
      confirmLabel: "Delete user",
    });
    if (!ok) return;
    try {
      await api(`/api/users/${user.id}`, { method: "DELETE" });
      users = users.filter((u) => u.id !== user.id);
      render();
      toast(`Deleted ${user.name}`);
    } catch (error) {
      if (!leaving) toast(error.message, "error");
    }
  }

  async function resetData() {
    const ok = await confirmAction({
      title: "Reset all data?",
      text: "This replaces every user with the original sample users. Any changes you've made will be lost.",
      confirmLabel: "Reset data",
    });
    if (!ok) return;
    try {
      await api("/api/users/reset-data", { method: "PUT" });
      el.search.value = "";
      await load();
      if (!loadError) toast("Data reset to the sample users");
    } catch (error) {
      if (!leaving) toast(error.message, "error");
    }
  }

  el.tbody.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-action]");
    if (!button) return;
    const id = Number(button.closest("tr").dataset.userId);
    const user = users.find((u) => Number(u.id) === id);
    if (!user) return;
    if (button.dataset.action === "edit") openUserDialog(user);
    if (button.dataset.action === "delete") deleteUser(user);
  });

  $("add-btn").addEventListener("click", () => openUserDialog());
  $("reset-btn").addEventListener("click", resetData);
  el.refresh.addEventListener("click", load);
  el.search.addEventListener("input", render);

  // Close buttons, and clicks on the dimmed backdrop
  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
    });
  });

  // "/" jumps to search; Esc in search clears it
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      el.search.focus();
    }
  });
  el.search.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && el.search.value) {
      e.preventDefault();
      clearSearch();
    }
  });

  $("logout-link").addEventListener("click", async () => {
    try {
      // Revoke the key on the server so it can't be reused
      await fetch("/api/logout", { method: "POST", headers: { "x-api-key": token } });
    } catch (_) {
      // Sign out locally even if the server can't be reached
    }
    goToLogin();
  });

  // Who is signed in (saved by the login page)
  const me = localStorage.getItem(USERNAME_KEY);
  if (me) {
    $("me-avatar").replaceWith(avatar(me, me, "avatar-sm"));
    $("me-name").textContent = me;
    $("me").hidden = false;
  }

  load();
})();
