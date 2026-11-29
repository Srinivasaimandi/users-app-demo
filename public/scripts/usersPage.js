// Users page: a table of users with search, filters, sorting, paging, row
// selection, bulk delete, CSV export and import, plus the add/edit dialog.
(() => {
  if (!window.App.initPage()) return;
  const { $, api, toast, hueOf, initialsOf, isProtected, icon } = window.App;
  const { ROLES, STATUSES, labelOf } = window.UserOptions;
  const Query = window.UserQuery;
  // Same rule as utils/userValidation.js
  const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  const el = {
    count: $("user-count"),
    search: $("search-input"),
    roleFilter: $("role-filter"),
    statusFilter: $("status-filter"),
    clearFilters: $("clear-filters"),
    table: $("users-table"),
    tbody: document.querySelector("#users-table tbody"),
    selectAll: $("select-all"),
    bulkBar: $("bulk-bar"),
    selectedCount: $("selected-count"),
    exportBtn: $("export-btn"),
    state: $("table-state"),
    stateTitle: $("state-title"),
    stateText: $("state-text"),
    stateAction: $("state-action"),
    pagination: $("pagination"),
    pageSummary: $("pagination-summary"),
    pageSize: $("page-size"),
    pageButtons: $("page-buttons"),
    pagePrev: $("page-prev"),
    pageNext: $("page-next"),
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
  };

  let users = [];
  let loading = true;
  let loadError = "";
  const isLeaving = () => window.App.isLeaving();

  // What the table shows. Kept in the URL (?q=&role=&status=&sort=&page=&limit=)
  // so tests and bookmarks can open any view directly.
  const view = {
    q: "",
    role: "",
    status: "",
    sort: null, // { field, descending }
    page: 1,
    limit: Query.DEFAULT_PAGE_SIZE,
  };
  // Ids of the selected rows; kept while paging and sorting
  const selected = new Set();

  // ---------- URL ----------

  // null or "" removes a parameter
  function updateUrl(changes) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    window.history.replaceState(null, "", url);
  }

  function saveViewToUrl() {
    updateUrl({
      q: view.q.trim() || null,
      role: view.role || null,
      status: view.status || null,
      sort: Query.sortParam(view.sort) || null,
      page: view.page > 1 ? view.page : null,
      limit: view.limit !== Query.DEFAULT_PAGE_SIZE ? view.limit : null,
    });
  }

  // Reads the view from the URL; a value the API wouldn't accept is dropped
  function readViewFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const read = (name) => {
      const value = params.get(name);
      if (value === null) return null;
      const { query, error } = Query.parseQuery({ [name]: value });
      return error ? null : query;
    };
    view.q = params.get("q") || "";
    view.role = (read("role") || {}).role || "";
    view.status = (read("status") || {}).status || "";
    view.sort = (read("sort") || {}).sort || null;
    view.page = (read("page") || {}).page || 1;
    const limit = (read("limit") || {}).limit;
    view.limit = Query.PAGE_SIZES.includes(limit) ? limit : Query.DEFAULT_PAGE_SIZE;
    el.search.value = view.q;
    el.roleFilter.value = view.role;
    el.statusFilter.value = view.status;
    el.pageSize.value = String(view.limit);
    saveViewToUrl();
  }

  // ---------- Filters, sort and paging ----------

  function buildFilterOptions() {
    for (const role of ROLES) el.roleFilter.add(new Option(role.label, role.value));
    el.roleFilter.add(new Option("No role", Query.NO_ROLE));
    for (const status of STATUSES) el.statusFilter.add(new Option(status.label, status.value));
    for (const size of Query.PAGE_SIZES) el.pageSize.add(new Option(String(size), String(size)));
  }

  // Users the UI lists at all (the admin user never shows)
  const listedUsers = () => users.filter((user) => !window.App.isHidden(user));

  function currentQuery() {
    return {
      q: view.q,
      role: view.role || null,
      status: view.status || null,
      country: null,
      sort: view.sort,
      page: null,
      limit: null,
    };
  }

  // Every user matching the search and filters, in table order (all pages)
  const matchingUsers = () => Query.queryUsers(listedUsers(), currentQuery()).users;

  const hasFilters = () => Boolean(view.q.trim() || view.role || view.status);

  // Search and filters change which rows exist: back to page 1, and drop
  // selected rows that no longer match so a bulk action never hits hidden rows
  function changeView(changes) {
    Object.assign(view, changes);
    if (!("page" in changes)) view.page = 1;
    if ("q" in changes || "role" in changes || "status" in changes) pruneSelection();
    saveViewToUrl();
    render();
  }

  function setSearch(value) {
    el.search.value = value;
    changeView({ q: value });
  }

  function clearFilters() {
    el.search.value = "";
    el.roleFilter.value = "";
    el.statusFilter.value = "";
    changeView({ q: "", role: "", status: "" });
  }

  // Header click: ascending, then descending, then back to the default order
  function toggleSort(field) {
    let sort;
    if (!view.sort || view.sort.field !== field) sort = { field, descending: false };
    else if (!view.sort.descending) sort = { field, descending: true };
    else sort = null;
    changeView({ sort });
  }

  // 1 … 4 5 6 … 12: first, last and the pages around the current one
  function pageList(current, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages = new Set([1, total, current - 1, current, current + 1]);
    if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
    if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => pages.add(p));
    const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
    const list = [];
    sorted.forEach((page, i) => {
      if (i > 0 && page - sorted[i - 1] > 1) list.push(null);
      list.push(page);
    });
    return list;
  }

  // ---------- Selection ----------

  const selectable = (user) => !isProtected(user);

  function pruneSelection() {
    const keep = new Set(matchingUsers().map((user) => user.id));
    for (const id of selected) if (!keep.has(id)) selected.delete(id);
  }

  function selectedUsers() {
    return matchingUsers().filter((user) => selected.has(user.id));
  }

  function renderSelection(pageUsers) {
    const pageSelectable = pageUsers.filter(selectable);
    const pageSelected = pageSelectable.filter((user) => selected.has(user.id));
    el.selectAll.disabled = pageSelectable.length === 0;
    el.selectAll.checked = pageSelectable.length > 0 && pageSelected.length === pageSelectable.length;
    el.selectAll.indeterminate = pageSelected.length > 0 && pageSelected.length < pageSelectable.length;

    el.tbody.querySelectorAll('[data-testid="user-row"]').forEach((row) => {
      const isSelected = selected.has(Number(row.dataset.userId));
      row.classList.toggle("is-selected", isSelected);
      row.dataset.selected = String(isSelected);
      const box = row.querySelector('[data-testid="row-checkbox"]');
      if (box) box.checked = isSelected;
    });

    el.bulkBar.hidden = selected.size === 0;
    el.selectedCount.textContent = `${selected.size} selected`;
  }

  // ---------- Rendering ----------

  function sortButton(field) {
    return el.table.querySelector(`.sort-btn[data-sort="${field}"]`);
  }

  function renderSortHeaders() {
    el.table.querySelectorAll(".sort-btn").forEach((button) => {
      const th = button.closest("th");
      const active = view.sort && view.sort.field === button.dataset.sort;
      const direction = active ? (view.sort.descending ? "descending" : "ascending") : "none";
      th.setAttribute("aria-sort", direction);
      button.dataset.direction = direction;
    });
  }

  // User data is only ever set with textContent, never innerHTML
  function buildRow(user) {
    const tr = document.createElement("tr");
    tr.dataset.testid = "user-row";
    tr.dataset.userId = user.id;
    tr.dataset.username = user.username;

    const selectCell = document.createElement("td");
    selectCell.className = "col-select";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "checkbox";
    box.dataset.testid = "row-checkbox";
    box.dataset.action = "select";
    if (selectable(user)) {
      box.setAttribute("aria-label", `Select ${user.name}`);
    } else {
      box.disabled = true;
      box.setAttribute("aria-label", `${user.name} can't be selected`);
      box.title = "Protected users can't be deleted";
    }
    selectCell.appendChild(box);

    const userCell = document.createElement("td");
    userCell.className = "col-user";
    const wrap = document.createElement("div");
    wrap.className = "user";
    const textWrap = document.createElement("div");
    textWrap.className = "user-text";
    const name = document.createElement("a");
    name.className = "user-name";
    name.dataset.testid = "user-name";
    name.href = `/users/${user.id}`;
    name.textContent = user.name;
    const email = document.createElement("div");
    email.className = "user-email";
    email.dataset.testid = "user-email";
    email.textContent = user.email;
    textWrap.append(name, email);
    wrap.append(window.App.avatar(user.name, user.username || user.name, "", user.avatar), textWrap);
    userCell.appendChild(wrap);

    const roleCell = document.createElement("td");
    roleCell.className = "col-role";
    const role = document.createElement("span");
    role.className = user.role ? "role" : "role is-empty";
    role.dataset.testid = "user-role";
    role.textContent = user.role ? labelOf(ROLES, user.role) : "No role";
    roleCell.appendChild(role);

    const statusCell = document.createElement("td");
    statusCell.className = "col-status";
    const status = document.createElement("span");
    status.className = "status";
    status.dataset.testid = "user-status";
    status.dataset.status = user.status || "active";
    status.textContent = labelOf(STATUSES, user.status || "active");
    statusCell.appendChild(status);

    const experienceCell = document.createElement("td");
    experienceCell.className = "col-experience";
    const experience = document.createElement("span");
    const years = Number.isInteger(user.experience) ? user.experience : 0;
    experience.className = "experience";
    experience.dataset.testid = "user-experience";
    experience.dataset.value = String(years);
    experience.textContent = years === 1 ? "1 year" : `${years} years`;
    experienceCell.appendChild(experience);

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

    tr.append(selectCell, userCell, roleCell, statusCell, experienceCell, usernameCell, actionsCell);
    return tr;
  }

  function skeletonRow() {
    const tr = document.createElement("tr");
    tr.className = "skeleton-row";
    tr.dataset.testid = "loading-row";
    tr.innerHTML = `
      <td class="col-select"></td>
      <td class="col-user"><div class="user"><span class="skeleton skeleton-circle"></span>
        <div style="display:grid;gap:8px"><span class="skeleton" style="width:140px"></span><span class="skeleton" style="width:190px"></span></div></div></td>
      <td class="col-role"><span class="skeleton" style="width:80px"></span></td>
      <td class="col-status"><span class="skeleton" style="width:56px"></span></td>
      <td class="col-experience"><span class="skeleton" style="width:48px"></span></td>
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

  function renderPagination(result) {
    const { total, page, limit, totalPages } = result;
    el.pagination.hidden = total === 0;
    if (total === 0) return;
    const first = (page - 1) * limit + 1;
    const last = Math.min(total, page * limit);
    el.pageSummary.textContent = `Showing ${first}–${last} of ${total}`;
    el.pageSummary.dataset.first = String(first);
    el.pageSummary.dataset.last = String(last);
    el.pageSummary.dataset.total = String(total);
    el.pagePrev.disabled = page <= 1;
    el.pageNext.disabled = page >= totalPages;
    el.pageButtons.replaceChildren(
      ...pageList(page, totalPages).map((number) => {
        if (number === null) {
          const gap = document.createElement("span");
          gap.className = "pager-gap";
          gap.setAttribute("aria-hidden", "true");
          gap.textContent = "…";
          return gap;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pager-btn";
        button.dataset.testid = "page-button";
        button.dataset.page = String(number);
        button.textContent = String(number);
        button.setAttribute("aria-label", `Page ${number}`);
        if (number === page) button.setAttribute("aria-current", "page");
        return button;
      })
    );
  }

  function render() {
    const listed = listedUsers();
    el.count.textContent = loading || loadError ? "" : String(listed.length);
    el.clearFilters.hidden = !(view.role || view.status);
    renderSortHeaders();

    if (loading) {
      el.tbody.replaceChildren(skeletonRow(), skeletonRow(), skeletonRow(), skeletonRow());
      el.pagination.hidden = true;
      el.bulkBar.hidden = true;
      el.exportBtn.disabled = true;
      setState();
      return;
    }

    let result = Query.queryUsers(listed, { ...currentQuery(), page: view.page, limit: view.limit });
    // A page past the end (after a delete, or from the URL) goes to the last page
    if (view.page > result.totalPages) {
      view.page = result.totalPages;
      saveViewToUrl();
      result = Query.queryUsers(listed, { ...currentQuery(), page: view.page, limit: view.limit });
    }

    el.tbody.replaceChildren(...result.users.map(buildRow));
    el.exportBtn.disabled = loadError !== "" || result.total === 0;
    renderPagination(loadError ? { total: 0 } : result);
    renderSelection(result.users);

    if (loadError) {
      setState({
        title: "Couldn't load users",
        text: loadError,
        action: { label: "Try again", onClick: load },
      });
    } else if (listed.length === 0) {
      setState({
        title: "No users yet",
        text: "Add a user, import a CSV file, or reset the data to bring back the sample users.",
        action: { label: "Add user", onClick: () => openUserDialog() },
      });
    } else if (result.total === 0) {
      setState({
        title: "No matching users",
        text: view.q.trim()
          ? `Nothing matches “${view.q.trim()}” with these filters. Try a name, email or username.`
          : "No users match these filters.",
        action: { label: "Clear search and filters", onClick: clearSearch },
      });
    } else {
      setState();
    }
  }

  function clearSearch() {
    clearFilters();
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
      // Rows deleted elsewhere can't stay selected
      const ids = new Set(users.map((user) => user.id));
      for (const id of selected) if (!ids.has(id)) selected.delete(id);
    } catch (error) {
      if (!isLeaving()) loadError = error.message || "Something went wrong.";
    } finally {
      loading = false;
      el.refresh.classList.remove("is-spinning");
      if (!isLeaving()) render();
    }
  }

  // ---------- Add / edit dialog ----------
  //
  // Every kind of form control, each needing a different automation API:
  // text inputs, a native <select> (role), a searchable custom dropdown
  // (country), radios (status), checkboxes (skills), a date picker, a slider
  // (experience), a textarea with a counter (bio) and a file upload with
  // drag and drop (avatar).

  const { SKILLS, LIMITS, PROFILE_DEFAULTS } = window.UserOptions;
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
    const user = users.find((u) => String(u.id) === editId && !window.App.isHidden(u));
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
      if (!isLeaving()) showFormError(error.message, error.field);
    } finally {
      el.userSave.disabled = false;
    }
  });

  // ---------- Actions ----------

  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  async function deleteUser(user) {
    const ok = await window.App.confirmAction({
      title: `Delete ${user.name}?`,
      text: `${user.name} (${user.username}) will no longer be able to sign in. This can't be undone.`,
      confirmLabel: "Delete user",
    });
    if (!ok) return;
    try {
      await api(`/api/users/${user.id}`, { method: "DELETE" });
      users = users.filter((u) => u.id !== user.id);
      selected.delete(user.id);
      render();
      toast(`Deleted ${user.name}`);
    } catch (error) {
      if (!isLeaving()) toast(error.message, "error");
    }
  }

  async function deleteSelected() {
    const chosen = selectedUsers();
    if (chosen.length === 0) return;
    const names = chosen.slice(0, 3).map((user) => user.name).join(", ");
    const more = chosen.length > 3 ? ` and ${plural(chosen.length - 3, "other")}` : "";
    const ok = await window.App.confirmAction({
      title: `Delete ${plural(chosen.length, "user")}?`,
      text: `${names}${more} will no longer be able to sign in. This can't be undone.`,
      confirmLabel: `Delete ${plural(chosen.length, "user")}`,
    });
    if (!ok) return;
    const button = $("bulk-delete");
    button.disabled = true;
    try {
      const result = await api("/api/users/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids: chosen.map((user) => user.id) }),
      });
      const deleted = new Set(result.deleted);
      users = users.filter((user) => !deleted.has(user.id));
      selected.clear();
      render();
      toast(`Deleted ${plural(result.count, "user")}`);
    } catch (error) {
      if (!isLeaving()) toast(error.message, "error");
    } finally {
      button.disabled = false;
    }
  }

  // Downloads users.csv from the API: the given users, in table order
  async function exportUsers(list, button) {
    if (list.length === 0) return;
    const params = new URLSearchParams();
    params.set("ids", list.map((user) => user.id).join(","));
    if (view.sort) params.set("sort", Query.sortParam(view.sort));
    button.disabled = true;
    try {
      const count = await window.App.download(`/api/users/export?${params}`, "users.csv");
      toast(`Exported ${plural(count, "user")}`);
    } catch (error) {
      if (!isLeaving()) toast(error.message, "error");
    } finally {
      button.disabled = false;
      render();
    }
  }

  async function resetData() {
    const ok = await window.App.confirmAction({
      title: "Reset all data?",
      text: "This replaces every user with the original sample users. Any changes you've made will be lost.",
      confirmLabel: "Reset data",
    });
    if (!ok) return;
    try {
      await api("/api/users/reset-data", { method: "PUT" });
      selected.clear();
      clearFilters();
      await load();
      if (!loadError) toast("Data reset to the sample users");
    } catch (error) {
      if (!isLeaving()) toast(error.message, "error");
    }
  }

  // ---------- Import dialog ----------
  //
  // A file input with drag and drop. The file goes to POST /api/users/import
  // as text/csv; if any row fails, the server's list of failing rows is shown.

  const MAX_IMPORT_BYTES = 1024 * 1024;
  const importUi = {
    dialog: $("import-dialog"),
    form: $("import-form"),
    input: $("import-file"),
    dropzone: $("import-dropzone"),
    fileName: $("import-file-name"),
    error: $("import-error"),
    errorMessage: $("import-error-message"),
    errorRows: $("import-error-rows"),
    submit: $("import-submit"),
  };
  const IMPORT_HINT = importUi.fileName.textContent;
  let importFile = null;

  function showImportError(message, rows = []) {
    importUi.error.hidden = !message;
    importUi.errorMessage.textContent = message || "";
    importUi.errorRows.replaceChildren(
      ...rows.map(({ row, field, message: rowMessage }) => {
        const li = document.createElement("li");
        li.dataset.testid = "import-error-row";
        li.dataset.row = String(row);
        if (field) li.dataset.field = field;
        li.textContent = `Row ${row}: ${rowMessage}`;
        return li;
      })
    );
  }

  function setImportFile(file) {
    importFile = null;
    showImportError("");
    importUi.submit.disabled = true;
    importUi.fileName.textContent = IMPORT_HINT;
    if (!file) return;
    const isCsv = /\.csv$/i.test(file.name) || ["text/csv", "application/vnd.ms-excel"].includes(file.type);
    if (!isCsv) {
      showImportError("Choose a .csv file.");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      showImportError("Choose a file of 1 MB or less.");
      return;
    }
    importFile = file;
    importUi.fileName.textContent = file.name;
    importUi.submit.disabled = false;
  }

  function openImportDialog() {
    importUi.input.value = "";
    setImportFile(null);
    importUi.dialog.showModal();
    $("import-browse").focus();
    updateUrl({ import: "1" });
  }

  importUi.dialog.addEventListener("close", () => updateUrl({ import: null }));
  importUi.input.addEventListener("change", () => setImportFile(importUi.input.files[0]));
  importUi.dropzone.addEventListener("click", () => importUi.input.click());
  const hasDraggedFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  ["dragenter", "dragover"].forEach((type) =>
    importUi.dropzone.addEventListener(type, (e) => {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      importUi.dropzone.classList.add("is-dragging");
    })
  );
  importUi.dropzone.addEventListener("dragleave", (e) => {
    if (!importUi.dropzone.contains(e.relatedTarget)) importUi.dropzone.classList.remove("is-dragging");
  });
  importUi.dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    importUi.dropzone.classList.remove("is-dragging");
    setImportFile(e.dataTransfer.files[0]);
  });

  importUi.form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!importFile) return;
    showImportError("");
    importUi.submit.disabled = true;
    importUi.dialog.setAttribute("aria-busy", "true");
    try {
      const text = await importFile.text();
      const result = await api("/api/users/import", {
        method: "POST",
        headers: { "Content-Type": "text/csv" },
        body: text,
      });
      importUi.dialog.close();
      toast(`Imported ${plural(result.imported, "user")}`);
      await load();
    } catch (error) {
      if (!isLeaving()) showImportError(error.message, error.details || []);
    } finally {
      importUi.submit.disabled = !importFile;
      importUi.dialog.removeAttribute("aria-busy");
    }
  });

  // ---------- Events ----------

  el.tbody.addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    const id = Number(target.closest("tr").dataset.userId);
    const user = users.find((u) => Number(u.id) === id);
    if (!user) return;
    if (target.dataset.action === "select") {
      if (target.checked) selected.add(id);
      else selected.delete(id);
      render();
    }
    if (target.dataset.action === "edit") openUserDialog(user);
    if (target.dataset.action === "delete") deleteUser(user);
  });

  // Selects (or clears) every selectable row on this page
  el.selectAll.addEventListener("change", () => {
    const pageUsers = Query.queryUsers(listedUsers(), { ...currentQuery(), page: view.page, limit: view.limit }).users;
    for (const user of pageUsers.filter(selectable)) {
      if (el.selectAll.checked) selected.add(user.id);
      else selected.delete(user.id);
    }
    render();
  });

  el.table.querySelector("thead").addEventListener("click", (e) => {
    const button = e.target.closest(".sort-btn");
    if (button) toggleSort(button.dataset.sort);
  });

  el.pageButtons.addEventListener("click", (e) => {
    const button = e.target.closest("[data-page]");
    if (button) changeView({ page: Number(button.dataset.page) });
  });
  el.pagePrev.addEventListener("click", () => changeView({ page: Math.max(1, view.page - 1) }));
  el.pageNext.addEventListener("click", () => changeView({ page: view.page + 1 }));
  el.pageSize.addEventListener("change", () => changeView({ limit: Number(el.pageSize.value) }));
  el.roleFilter.addEventListener("change", () => changeView({ role: el.roleFilter.value }));
  el.statusFilter.addEventListener("change", () => changeView({ status: el.statusFilter.value }));
  el.clearFilters.addEventListener("click", () => {
    el.roleFilter.value = "";
    el.statusFilter.value = "";
    changeView({ role: "", status: "" });
  });

  $("bulk-delete").addEventListener("click", deleteSelected);
  $("bulk-export").addEventListener("click", (e) => exportUsers(selectedUsers(), e.currentTarget));
  $("clear-selection").addEventListener("click", () => {
    selected.clear();
    render();
  });
  el.exportBtn.addEventListener("click", (e) => exportUsers(matchingUsers(), e.currentTarget));
  $("import-btn").addEventListener("click", openImportDialog);
  $("add-btn").addEventListener("click", () => openUserDialog());
  $("reset-btn").addEventListener("click", resetData);
  el.refresh.addEventListener("click", load);
  el.search.addEventListener("input", () => setSearch(el.search.value));

  // "/" jumps to search; Esc in search clears it
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      el.search.focus();
    }
  });
  el.search.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && el.search.value) {
      e.preventDefault();
      setSearch("");
    }
  });

  buildFilterOptions();
  readViewFromUrl();
  loadCountryNames();
  load().then(() => {
    if (loadError || isLeaving()) return;
    if (new URLSearchParams(window.location.search).has("import")) openImportDialog();
    else openDialogFromUrl();
  });
})();
