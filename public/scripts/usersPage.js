// Users page: lists users and lets you add, edit and delete them.
(() => {
  // Must match PROTECTED_USER_IDS in utils/userValidation.js (admin, srinivasaimandi)
  const PROTECTED_USER_IDS = [0, 3];
  // The admin user is never listed
  const HIDDEN_USER_IDS = [0];
  const TOKEN_KEY = "x-api-token";
  const USERNAME_KEY = "users-app-username";
  // Set by the sign-in page; the server also remembers it for the login key
  const WORKSPACE_KEY = "users-app-workspace";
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
      role: $("user-role"),
      dateOfBirth: $("user-dob"),
      experience: $("user-experience"),
      bio: $("user-bio"),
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
    const headers = { "Content-Type": "application/json", "x-api-key": token };
    const workspace = localStorage.getItem(WORKSPACE_KEY);
    if (workspace) headers["x-workspace"] = workspace;
    const response = await fetch(path, { ...options, headers });
    showWorkspace(response.headers.get("x-workspace"));
    if (response.status === 401) {
      goToLogin();
      throw new Error("Your session has expired.");
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const error = new Error((data && data.message) || `Request failed (${response.status})`);
      // Validation errors name the field at fault
      error.field = data && data.field;
      throw error;
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  // ---------- Helpers ----------

  function showWorkspace(workspace) {
    if (!workspace) return;
    $("workspace-id").textContent = workspace;
    document.querySelector('[data-testid="workspace-info"]').hidden = false;
  }

  // Page state lives in the URL (?q=, ?new=1, ?edit=<id>) so tests and
  // bookmarks can open it directly. null removes a parameter.
  function updateUrl(changes) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    window.history.replaceState(null, "", url);
  }

  function setSearch(value) {
    el.search.value = value;
    updateUrl({ q: value.trim() || null });
    render();
  }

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

  // The uploaded picture if there is one, otherwise coloured initials
  function avatar(name, seed, extraClass = "", image = null) {
    if (image) {
      const img = document.createElement("img");
      img.className = `avatar ${extraClass}`.trim();
      img.dataset.testid = "avatar";
      img.alt = "";
      img.src = image;
      return img;
    }
    const span = document.createElement("span");
    span.className = `avatar ${extraClass}`.trim();
    span.dataset.testid = "avatar";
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
    item.dataset.testid = kind === "error" ? "toast-error" : "toast-success";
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
    tr.dataset.testid = "user-row";
    tr.dataset.userId = user.id;
    tr.dataset.username = user.username;

    const userCell = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "user";
    const textWrap = document.createElement("div");
    textWrap.className = "user-text";
    const name = document.createElement("div");
    name.className = "user-name";
    name.dataset.testid = "user-name";
    name.textContent = user.name;
    const email = document.createElement("div");
    email.className = "user-email";
    email.dataset.testid = "user-email";
    email.textContent = user.email;
    textWrap.append(name, email);
    wrap.append(avatar(user.name, user.username || user.name, "", user.avatar), textWrap);
    userCell.appendChild(wrap);

    const roleCell = document.createElement("td");
    roleCell.className = "col-role";
    const role = document.createElement("span");
    role.className = user.role ? "role" : "role is-empty";
    role.dataset.testid = "user-role";
    role.textContent = user.role ? window.UserOptions.labelOf(window.UserOptions.ROLES, user.role) : "No role";
    const status = document.createElement("span");
    status.className = "status";
    status.dataset.testid = "user-status";
    status.dataset.status = user.status || "active";
    status.textContent = window.UserOptions.labelOf(window.UserOptions.STATUSES, user.status || "active");
    roleCell.append(role, status);

    const usernameCell = document.createElement("td");
    usernameCell.className = "col-username";
    const username = document.createElement("span");
    username.className = "username";
    username.dataset.testid = "user-username";
    username.textContent = user.username;
    usernameCell.appendChild(username);

    const actionsCell = document.createElement("td");
    actionsCell.className = "col-actions";
    if (isProtected(user)) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.dataset.testid = "protected-badge";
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
      editBtn.dataset.testid = "edit-user-button";
      editBtn.setAttribute("aria-label", `Edit ${user.name}`);
      editBtn.title = "Edit";
      editBtn.appendChild(icon("fas fa-pen"));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "row-btn is-danger delete-btn";
      deleteBtn.dataset.action = "delete";
      deleteBtn.dataset.testid = "delete-user-button";
      deleteBtn.setAttribute("aria-label", `Delete ${user.name}`);
      deleteBtn.title = "Delete";
      deleteBtn.appendChild(icon("fas fa-trash-can"));

      actionsCell.append(editBtn, deleteBtn);
    }

    tr.append(userCell, roleCell, usernameCell, actionsCell);
    return tr;
  }

  function skeletonRow() {
    const tr = document.createElement("tr");
    tr.className = "skeleton-row";
    tr.dataset.testid = "loading-row";
    tr.innerHTML = `
      <td><div class="user"><span class="skeleton skeleton-circle"></span>
        <div style="display:grid;gap:8px"><span class="skeleton" style="width:140px"></span><span class="skeleton" style="width:190px"></span></div></div></td>
      <td class="col-role"><span class="skeleton" style="width:80px"></span></td>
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
    setSearch("");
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
  //
  // Every kind of form control, each needing a different automation API:
  // text inputs, a native <select> (role), a searchable custom dropdown
  // (country), radios (status), checkboxes (skills), a date picker, a slider
  // (experience), a textarea with a counter (bio) and a file upload with
  // drag and drop (avatar).

  const { ROLES, STATUSES, SKILLS, LIMITS, PROFILE_DEFAULTS } = window.UserOptions;
  const AVATAR_HINT = "PNG, JPEG, GIF or WebP, up to 2 MB";
  // Pictures bigger than this (or than the server's limit) are shrunk before sending
  const AVATAR_SIZE = 256;

  let editingUser = null;

  // Builds the role options, status radios and skill checkboxes from userOptions.js
  function buildChoices() {
    for (const role of ROLES) el.fields.role.add(new Option(role.label, role.value));

    const choice = (type, name, item, testid) => {
      const label = document.createElement("label");
      label.className = "choice";
      const input = document.createElement("input");
      input.type = type;
      input.name = name;
      input.value = item.value;
      input.dataset.testid = testid;
      const text = document.createElement("span");
      text.textContent = item.label;
      label.append(input, text);
      return label;
    };
    $("status-choices").append(...STATUSES.map((s) => choice("radio", "status", s, `user-status-${s.value}`)));
    $("skill-choices").append(...SKILLS.map((s) => choice("checkbox", "skills", s, `user-skill-${s.value}`)));
  }
  buildChoices();

  const statusInputs = () => [...el.userForm.querySelectorAll('input[name="status"]')];
  const skillInputs = () => [...el.userForm.querySelectorAll('input[name="skills"]')];

  // ----- Field errors -----

  // Where each field's error shows, and which element is marked invalid / focused
  const fieldParts = {
    name: { target: el.fields.name },
    email: { target: el.fields.email },
    username: { target: el.fields.username },
    password: { target: el.fields.password },
    role: { target: el.fields.role },
    country: { target: $("user-country") },
    dateOfBirth: { target: el.fields.dateOfBirth, error: "user-dob-error" },
    experience: { target: el.fields.experience },
    status: { target: $("user-status"), focus: () => (statusInputs().find((i) => i.checked) || statusInputs()[0]) },
    skills: { target: $("user-skills"), focus: () => skillInputs()[0] },
    bio: { target: el.fields.bio },
    avatar: { target: $("avatar-dropzone"), focus: () => $("avatar-browse") },
  };
  for (const [field, parts] of Object.entries(fieldParts)) {
    parts.error = $(parts.error || `user-${field}-error`);
  }

  // message: shown under the field; without one the field is only marked (server errors)
  function setFieldError(field, message) {
    const parts = fieldParts[field];
    if (!parts) return;
    parts.target.setAttribute("aria-invalid", "true");
    if (message) {
      parts.error.textContent = message;
      parts.error.hidden = false;
    }
  }

  function clearFieldError(field) {
    const parts = fieldParts[field];
    if (!parts) return;
    parts.target.removeAttribute("aria-invalid");
    parts.error.hidden = true;
    parts.error.textContent = "";
  }

  function clearAllErrors() {
    el.userError.hidden = true;
    el.userError.textContent = "";
    Object.keys(fieldParts).forEach(clearFieldError);
  }

  function focusField(field) {
    const parts = fieldParts[field];
    if (!parts) return;
    const target = parts.focus ? parts.focus() : parts.target;
    if (target) target.focus();
  }

  // Server errors go in the banner at the top; the field at fault is marked too
  function showFormError(message, field) {
    el.userError.textContent = message;
    el.userError.hidden = false;
    if (field && fieldParts[field]) {
      setFieldError(field);
      focusField(field);
    } else {
      el.userError.scrollIntoView({ block: "nearest" });
    }
  }

  // Changing a field clears its error
  function fieldOf(target) {
    if (target.name === "status") return "status";
    if (target.name === "skills") return "skills";
    return Object.keys(fieldParts).find((field) => fieldParts[field].target === target);
  }
  el.userForm.addEventListener("input", (e) => {
    const field = fieldOf(e.target);
    if (field && field !== "avatar") clearFieldError(field);
  });
  el.userForm.addEventListener("change", (e) => {
    const field = fieldOf(e.target);
    if (field && field !== "avatar") clearFieldError(field);
  });

  // ----- Slider and bio counter -----

  function updateExperience() {
    const years = Number(el.fields.experience.value);
    const text = years === 1 ? "1 year" : `${years} years`;
    $("user-experience-value").textContent = text;
    el.fields.experience.setAttribute("aria-valuetext", text);
  }
  el.fields.experience.addEventListener("input", updateExperience);

  function updateBioCounter() {
    const length = el.fields.bio.value.length;
    const counter = $("user-bio-counter");
    counter.textContent = `${length} / ${LIMITS.bioMaxLength}`;
    counter.classList.toggle("is-over", length > LIMITS.bioMaxLength);
  }
  el.fields.bio.addEventListener("input", updateBioCounter);

  // ----- Country: searchable dropdown -----
  //
  // Typing waits briefly, then asks GET /api/countries?q= and lists the
  // matches; a test has to type, wait for the options, then click one.
  // Arrow keys, Enter and Esc work as in any combobox.

  const countryNames = new Map(); // code -> name, for showing a saved country
  const country = {
    input: $("user-country"),
    list: $("country-listbox"),
    value: $("user-country-value"),
    selected: null, // { code, name }
    options: [],
    active: -1,
    request: 0,
    timer: null,
  };

  async function loadCountryNames() {
    try {
      const response = await fetch("/api/countries");
      const list = await response.json();
      list.forEach((c) => countryNames.set(c.code, c.name));
    } catch (_) {
      // Names are only for display; codes still work
    }
  }

  function setCountry(selected) {
    country.selected = selected;
    country.value.value = selected ? selected.code : "";
    country.input.value = selected ? selected.name : "";
    country.input.dataset.value = selected ? selected.code : "";
  }

  function openCountryList() {
    country.list.hidden = false;
    country.input.setAttribute("aria-expanded", "true");
  }

  function closeCountryList() {
    clearTimeout(country.timer);
    country.request++; // ignore any answer still on its way
    country.list.hidden = true;
    country.input.setAttribute("aria-expanded", "false");
    country.input.removeAttribute("aria-activedescendant");
    country.active = -1;
  }

  function countryStatus(text, testid) {
    const li = document.createElement("li");
    li.className = "combo-status";
    li.dataset.testid = testid;
    li.setAttribute("role", "presentation");
    li.textContent = text;
    country.list.replaceChildren(li);
  }

  function renderCountryOptions() {
    if (country.options.length === 0) {
      countryStatus("No countries match", "country-no-results");
      return;
    }
    country.list.replaceChildren(
      ...country.options.map((c, index) => {
        const li = document.createElement("li");
        li.className = "combo-option";
        li.id = `country-option-${c.code}`;
        li.dataset.testid = "country-option";
        li.dataset.value = c.code;
        li.dataset.index = index;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(Boolean(country.selected && country.selected.code === c.code)));
        const name = document.createElement("span");
        name.textContent = c.name;
        const code = document.createElement("span");
        code.className = "combo-code";
        code.setAttribute("aria-hidden", "true");
        code.textContent = c.code;
        li.append(name, code);
        return li;
      })
    );
    setActiveCountry(country.active);
  }

  function setActiveCountry(index) {
    const items = country.list.querySelectorAll('[role="option"]');
    items.forEach((item) => item.classList.remove("is-active"));
    country.active = index;
    if (index < 0 || !items[index]) {
      country.input.removeAttribute("aria-activedescendant");
      return;
    }
    items[index].classList.add("is-active");
    items[index].scrollIntoView({ block: "nearest" });
    country.input.setAttribute("aria-activedescendant", items[index].id);
  }

  function searchCountries(query) {
    clearTimeout(country.timer);
    const request = ++country.request;
    openCountryList();
    countryStatus("Searching…", "country-loading");
    country.timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/countries?q=${encodeURIComponent(query)}`);
        if (!response.ok) throw new Error();
        const list = await response.json();
        if (request !== country.request) return;
        list.forEach((c) => countryNames.set(c.code, c.name));
        country.options = list;
        country.active = -1;
        renderCountryOptions();
      } catch (_) {
        if (request === country.request) countryStatus("Couldn't load countries", "country-error");
      }
    }, 300);
  }

  function chooseCountry(index) {
    const chosen = country.options[index];
    if (!chosen) return;
    setCountry(chosen);
    closeCountryList();
    clearFieldError("country");
  }

  country.input.addEventListener("input", () => {
    // Typing over a chosen country un-chooses it
    if (country.selected && country.input.value !== country.selected.name) {
      country.selected = null;
      country.value.value = "";
      country.input.dataset.value = "";
    }
    searchCountries(country.input.value.trim());
  });

  country.input.addEventListener("click", () => {
    if (country.list.hidden) searchCountries(country.selected ? "" : country.input.value.trim());
  });

  country.input.addEventListener("keydown", (e) => {
    const open = !country.list.hidden;
    const count = country.list.querySelectorAll('[role="option"]').length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        searchCountries(country.selected ? "" : country.input.value.trim());
      } else if (count) {
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActiveCountry((country.active + step + count) % count);
      }
    } else if (e.key === "Enter" && open) {
      // Picks the highlighted country (or the only match) instead of submitting the form
      e.preventDefault();
      if (country.active >= 0) chooseCountry(country.active);
      else if (count === 1) chooseCountry(0);
    } else if (e.key === "Escape" && open) {
      // Closes the list, not the dialog
      e.preventDefault();
      e.stopPropagation();
      closeCountryList();
    }
  });

  country.input.addEventListener("blur", () => {
    closeCountryList();
    // Leaving with a country chosen puts its full name back
    if (country.selected) country.input.value = country.selected.name;
  });

  // mousedown would blur the input before the click lands
  country.list.addEventListener("mousedown", (e) => e.preventDefault());
  country.list.addEventListener("click", (e) => {
    const option = e.target.closest('[role="option"]');
    if (option) chooseCountry(Number(option.dataset.index));
  });

  // ----- Avatar: file upload with drag and drop -----

  const avatarUi = {
    input: $("user-avatar"),
    dropzone: $("avatar-dropzone"),
    preview: $("avatar-preview"),
    initials: $("avatar-initials"),
    fileName: $("avatar-file-name"),
    remove: $("avatar-remove"),
  };
  let avatarValue = null; // data URL, or null for none
  let avatarChanged = false;
  let avatarFileError = "";

  function showAvatar(label) {
    const wrap = $("avatar-preview-wrap");
    const seed = el.fields.username.value || el.fields.name.value;
    // Neutral until there's a name, so the empty placeholder doesn't look like an error
    if (seed) wrap.style.setProperty("--hue", hueOf(seed));
    else wrap.style.removeProperty("--hue");
    avatarUi.initials.textContent = initialsOf(el.fields.name.value);
    avatarUi.initials.hidden = Boolean(avatarValue);
    avatarUi.preview.hidden = !avatarValue;
    if (avatarValue) avatarUi.preview.src = avatarValue;
    else avatarUi.preview.removeAttribute("src");
    avatarUi.remove.hidden = !avatarValue;
    avatarUi.fileName.textContent = label || AVATAR_HINT;
  }

  function avatarError(message) {
    avatarFileError = message;
    clearFieldError("avatar");
    if (message) setFieldError("avatar", message);
  }

  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  // Small pictures are sent as they are; bigger ones are shrunk to a 256px JPEG
  async function prepareAvatar(file) {
    const dataUrl = await readAsDataUrl(file);
    const img = await loadImage(dataUrl);
    const { naturalWidth: w, naturalHeight: h } = img;
    if (file.size <= LIMITS.avatarMaxBytes && Math.max(w, h) <= AVATAR_SIZE * 2) return dataUrl;
    const scale = Math.min(1, AVATAR_SIZE / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  }

  async function takeAvatarFile(file) {
    if (!file) return;
    if (!LIMITS.avatarTypes.includes(file.type)) {
      avatarError("Choose a PNG, JPEG, GIF or WebP image.");
      return;
    }
    if (file.size > LIMITS.avatarFileMaxBytes) {
      avatarError("Choose an image of 2 MB or less.");
      return;
    }
    avatarUi.dropzone.setAttribute("aria-busy", "true");
    try {
      avatarValue = await prepareAvatar(file);
      avatarChanged = true;
      avatarError("");
      showAvatar(file.name);
    } catch (_) {
      avatarError("That file couldn't be read as an image.");
    } finally {
      avatarUi.dropzone.removeAttribute("aria-busy");
    }
  }

  avatarUi.input.addEventListener("change", () => takeAvatarFile(avatarUi.input.files[0]));

  // Anywhere in the box opens the file picker, except Remove
  avatarUi.dropzone.addEventListener("click", (e) => {
    if (!e.target.closest("#avatar-remove")) avatarUi.input.click();
  });

  avatarUi.remove.addEventListener("click", () => {
    avatarValue = null;
    avatarChanged = true;
    avatarUi.input.value = "";
    avatarError("");
    showAvatar();
  });

  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  ["dragenter", "dragover"].forEach((type) =>
    avatarUi.dropzone.addEventListener(type, (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      avatarUi.dropzone.classList.add("is-dragging");
    })
  );
  avatarUi.dropzone.addEventListener("dragleave", (e) => {
    if (!avatarUi.dropzone.contains(e.relatedTarget)) avatarUi.dropzone.classList.remove("is-dragging");
  });
  avatarUi.dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    avatarUi.dropzone.classList.remove("is-dragging");
    takeAvatarFile(e.dataTransfer.files[0]);
  });
  // A file dropped next to the box shouldn't replace the page with the image
  window.addEventListener("dragover", (e) => hasFiles(e) && e.preventDefault());
  window.addEventListener("drop", (e) => hasFiles(e) && e.preventDefault());

  // The placeholder initials follow the name
  el.fields.name.addEventListener("input", () => {
    if (!avatarValue) showAvatar(avatarUi.fileName.textContent === AVATAR_HINT ? "" : avatarUi.fileName.textContent);
  });

  // ----- Open, fill, validate, save -----

  function openUserDialog(user = null) {
    editingUser = user;
    el.userForm.reset();
    clearAllErrors();
    closeCountryList();

    el.userTitle.textContent = user ? "Edit user" : "Add user";
    el.userText.textContent = user ? `Update ${user.name}'s details.` : "They can sign in straight away.";
    el.userSave.textContent = user ? "Save changes" : "Add user";
    el.passwordHint.hidden = !user;
    el.fields.password.placeholder = user ? "Unchanged" : "";

    // Users made through the API may not have every profile field
    const values = { ...PROFILE_DEFAULTS, ...(user || {}) };
    el.fields.name.value = user ? user.name : "";
    el.fields.email.value = user ? user.email : "";
    el.fields.username.value = user ? user.username : "";
    el.fields.role.value = values.role || "";
    setCountry(values.country ? { code: values.country, name: countryNames.get(values.country) || values.country } : null);
    const range = window.UserOptions.dateOfBirthRange();
    el.fields.dateOfBirth.min = range.min;
    el.fields.dateOfBirth.max = range.max;
    el.fields.dateOfBirth.value = values.dateOfBirth || "";
    el.fields.experience.value = String(values.experience || 0);
    statusInputs().forEach((input) => (input.checked = input.value === values.status));
    skillInputs().forEach((input) => (input.checked = (values.skills || []).includes(input.value)));
    el.fields.bio.value = values.bio || "";
    avatarValue = values.avatar || null;
    avatarChanged = false;
    avatarFileError = "";
    updateExperience();
    updateBioCounter();
    showAvatar();

    el.userDialog.showModal();
    $("user-dialog").querySelector(".dialog-body").scrollTop = 0;
    el.fields.name.focus();
    updateUrl(user ? { edit: user.id, new: null } : { new: "1", edit: null });
  }

  el.userDialog.addEventListener("close", () => {
    closeCountryList();
    updateUrl({ new: null, edit: null });
  });

  // Opens the dialog the URL asks for (?new=1 or ?edit=<id>) once users are loaded
  function openDialogFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.has("new")) {
      openUserDialog();
      return;
    }
    const editId = params.get("edit");
    if (editId === null) return;
    const user = users.find((u) => String(u.id) === editId && !HIDDEN_USER_IDS.includes(Number(u.id)));
    if (!user) {
      toast(`User ${editId} not found`, "error");
      updateUrl({ edit: null });
    } else if (isProtected(user)) {
      toast(`${user.name} can't be edited`, "error");
      updateUrl({ edit: null });
    } else {
      openUserDialog(user);
    }
  }

  function readForm() {
    const values = {};
    for (const key of ["name", "email", "username", "password"]) values[key] = el.fields[key].value.trim();
    const status = statusInputs().find((input) => input.checked);
    Object.assign(values, {
      role: el.fields.role.value || null,
      country: country.value.value || null,
      status: status ? status.value : undefined,
      skills: skillInputs().filter((input) => input.checked).map((input) => input.value),
      dateOfBirth: el.fields.dateOfBirth.value || null,
      experience: Number(el.fields.experience.value),
      bio: el.fields.bio.value.trim(),
    });
    return values;
  }

  // The form asks for more than the API does: role, country, date of birth
  // and a skill are optional in the API but required here.
  function validateForm(values) {
    const errors = {};
    const add = (field, message) => {
      if (!errors[field]) errors[field] = message;
    };
    const required = editingUser ? ["name", "email", "username"] : ["name", "email", "username", "password"];
    for (const key of required) {
      if (!values[key]) add(key, `${key[0].toUpperCase()}${key.slice(1)} is required.`);
    }
    if (values.email && !isValidEmail(values.email)) add("email", "Enter a valid email address.");
    if (!values.role) add("role", "Choose a role.");
    if (!values.country) {
      add("country", country.input.value.trim() ? "Choose a country from the list." : "Choose a country.");
    }
    // A half-typed date leaves the input empty but marked bad
    if (el.fields.dateOfBirth.validity.badInput) add("dateOfBirth", "Enter a complete date.");
    else if (!values.dateOfBirth) add("dateOfBirth", "Enter a date of birth.");
    if (!values.status) add("status", "Choose a status.");
    if (values.skills.length === 0) add("skills", "Choose at least one skill.");
    for (const { field, message } of window.UserOptions.validateProfile(values)) add(field, `${message}.`);
    if (avatarFileError) add("avatar", avatarFileError);
    return errors;
  }

  el.userForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAllErrors();

    const values = readForm();
    const errors = validateForm(values);
    const fields = Object.keys(fieldParts).filter((field) => errors[field]);
    if (fields.length) {
      fields.forEach((field) => setFieldError(field, errors[field]));
      focusField(fields[0]);
      return;
    }
    if (editingUser && !values.password) delete values.password;
    if (avatarChanged) values.avatar = avatarValue;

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
      if (!leaving) showFormError(error.message, error.field);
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
      setSearch("");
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
  el.search.addEventListener("input", () => setSearch(el.search.value));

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
    const meAvatar = avatar(me, me, "avatar-sm");
    meAvatar.dataset.testid = "current-user-avatar";
    $("me-avatar").replaceWith(meAvatar);
    $("me-name").textContent = me;
    $("me").hidden = false;
  }

  el.search.value = new URLSearchParams(window.location.search).get("q") || "";
  loadCountryNames();
  load().then(() => {
    if (!loadError && !leaving) openDialogFromUrl();
  });
})();
