// User detail page (/users/:id): everything about one user, with Edit
// (opens the dialog on the users page) and Delete. Viewers get neither.
(async () => {
  if (!(await window.App.initPage())) return;
  const { $, api, toast, confirmAction, isProtected, isHidden, hueOf, initialsOf } = window.App;
  const { ROLES, STATUSES, SKILLS, ACCESS_LEVELS, labelOf } = window.UserOptions;

  // /users/12 -> "12"
  const id = decodeURIComponent(window.location.pathname.split("/").filter(Boolean).pop() || "");

  // Back to the list as it was (search, filters, page) when we came from it
  const backLink = $("back-link");
  try {
    const from = new URL(document.referrer);
    if (from.origin === window.location.origin && from.pathname === "/usersPage.html") backLink.href = from.href;
  } catch (_) {
    // No referrer: the plain list
  }

  function showState(title, text) {
    $("detail-loading").hidden = true;
    $("user-detail").hidden = true;
    $("detail-state").hidden = false;
    $("detail-state-title").textContent = title;
    $("detail-state-text").textContent = text;
  }

  // Empty values show a dash and are marked so tests can tell them apart
  function setText(element, text) {
    const empty = text === null || text === undefined || text === "";
    element.textContent = empty ? "—" : text;
    element.classList.toggle("is-empty", empty);
    element.dataset.empty = String(empty);
  }

  // "1994-06-15" -> "15 June 1994 (32 years old)"
  function describeDate(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(year, month - 1, day);
    const today = new Date();
    let age = today.getFullYear() - year;
    if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) age--;
    const text = date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    return `${text} (${age} years old)`;
  }

  async function countryName(code) {
    if (!code) return null;
    try {
      const response = await fetch(`/api/countries?q=${encodeURIComponent(code)}`, { headers: window.App.headers() });
      if (!response.ok) return code;
      const list = await response.json();
      const match = list.find((c) => c.code === code);
      return match ? match.name : code;
    } catch (_) {
      return code;
    }
  }

  async function show(user) {
    document.title = `${user.name} · Users App`;
    const avatar = $("detail-avatar");
    if (user.avatar) {
      const img = document.createElement("img");
      img.src = user.avatar;
      img.alt = "";
      avatar.replaceChildren(img);
    } else {
      avatar.textContent = initialsOf(user.name);
      avatar.style.setProperty("--hue", hueOf(user.username || user.name));
    }
    $("detail-name").textContent = user.name;
    $("detail-email").textContent = user.email;

    const locked = isProtected(user);
    $("detail-actions").hidden = locked || !window.App.canEdit();
    $("detail-protected").hidden = !locked;
    $("detail-edit").href = `/usersPage.html?edit=${user.id}`;

    setText($("detail-id"), String(user.id));
    setText($("detail-username"), user.username);
    const status = $("detail-status");
    status.dataset.status = user.status || "active";
    status.textContent = labelOf(STATUSES, user.status || "active");
    const access = $("detail-access");
    access.dataset.value = user.access || "viewer";
    setText(access, labelOf(ACCESS_LEVELS, user.access || "viewer"));
    const twoFactor = $("detail-two-factor");
    twoFactor.dataset.value = String(user.twoFactor === true);
    setText(twoFactor, user.twoFactor === true ? "On" : "Off");

    const role = $("detail-role");
    setText(role, user.role ? labelOf(ROLES, user.role) : null);
    role.dataset.value = user.role || "";
    const country = $("detail-country");
    country.dataset.value = user.country || "";
    setText(country, user.country ? user.country : null);
    const dob = $("detail-dob");
    dob.dataset.value = user.dateOfBirth || "";
    setText(dob, describeDate(user.dateOfBirth));
    const years = Number.isInteger(user.experience) ? user.experience : 0;
    const experience = $("detail-experience");
    experience.dataset.value = String(years);
    setText(experience, years === 1 ? "1 year" : `${years} years`);

    const skills = $("detail-skills");
    const list = user.skills || [];
    skills.replaceChildren(
      ...list.map((skill) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.dataset.testid = "detail-skill";
        chip.dataset.value = skill;
        chip.textContent = labelOf(SKILLS, skill);
        return chip;
      })
    );
    if (list.length === 0) setText(skills, null);
    setText($("detail-bio"), user.bio);

    $("detail-loading").hidden = true;
    $("user-detail").hidden = false;

    // The name needs another request; the code shows until it arrives
    if (user.country) setText(country, await countryName(user.country));
  }

  let user = null;

  async function load() {
    // The admin user is never shown in the UI, like on the users page
    if (!/^\d+$/.test(id) || isHidden({ id: Number(id) })) {
      showState("User not found", `There is no user with id “${id}”.`);
      return;
    }
    try {
      user = await api(`/api/users/${id}`);
      await show(user);
    } catch (error) {
      if (window.App.isLeaving()) return;
      if (error.status === 404) showState("User not found", `There is no user with id ${id}. They may have been deleted.`);
      else showState("Couldn't load this user", error.message || "Something went wrong.");
    }
  }

  $("detail-delete").addEventListener("click", async () => {
    if (!user) return;
    const ok = await confirmAction({
      title: `Delete ${user.name}?`,
      text: `${user.name} (${user.username}) will no longer be able to sign in. This can't be undone.`,
      confirmLabel: "Delete user",
    });
    if (!ok) return;
    const button = $("detail-delete");
    window.App.setBusy(button, true);
    try {
      await api(`/api/users/${user.id}`, { method: "DELETE" });
      window.App.flash(`Deleted ${user.name}`);
      window.location.href = backLink.href;
    } catch (error) {
      if (!window.App.isLeaving()) toast(error.message, "error");
      window.App.setBusy(button, false);
    }
  });

  load();
})();
