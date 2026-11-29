/**
 * @author: srinivasaimandi
 *
 * Choices and rules for the user profile fields, shared by the browser and
 * the server so both check a user the same way and give the same messages.
 * The browser loads this file as a script (window.UserOptions); the server
 * requires it (utils/userValidation.js).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UserOptions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ROLES = [
    { value: "developer", label: "Developer" },
    { value: "qa-engineer", label: "QA engineer" },
    { value: "designer", label: "Designer" },
    { value: "product-manager", label: "Product manager" },
    { value: "support", label: "Support" },
  ];

  const STATUSES = [
    { value: "active", label: "Active" },
    { value: "invited", label: "Invited" },
    { value: "suspended", label: "Suspended" },
  ];

  // What a user may do once signed in: admins change and delete users, viewers only read
  const ACCESS_LEVELS = [
    { value: "admin", label: "Admin" },
    { value: "viewer", label: "Viewer" },
  ];

  const SKILLS = [
    { value: "javascript", label: "JavaScript" },
    { value: "typescript", label: "TypeScript" },
    { value: "java", label: "Java" },
    { value: "python", label: "Python" },
    { value: "sql", label: "SQL" },
    { value: "selenium", label: "Selenium" },
    { value: "playwright", label: "Playwright" },
    { value: "api-testing", label: "API testing" },
  ];

  const LIMITS = {
    minAge: 16,
    maxAge: 100,
    experienceMin: 0,
    experienceMax: 40,
    bioMaxLength: 500,
    // What the server stores. The form shrinks larger pictures before sending them.
    avatarMaxBytes: 200 * 1024,
    // What the form accepts from the file picker or a drop
    avatarFileMaxBytes: 2 * 1024 * 1024,
    avatarTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"],
  };

  // Values a user gets for any profile field that isn't given
  const PROFILE_DEFAULTS = {
    role: null,
    country: null,
    status: "active",
    skills: [],
    dateOfBirth: null,
    experience: 0,
    bio: "",
    avatar: null,
    // Account settings, kept with the profile so every way of saving a user handles them
    access: "viewer",
    twoFactor: false,
  };

  const valuesOf = (list) => list.map((item) => item.value);
  const labelOf = (list, value) => {
    const item = list.find((entry) => entry.value === value);
    return item ? item.label : value;
  };

  const pad = (n) => String(n).padStart(2, "0");
  const isoDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

  // "2001-02-30" is not a date; only real calendar dates in YYYY-MM-DD pass
  function parseIsoDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
  }

  // Earliest and latest allowed date of birth (as YYYY-MM-DD) on a given day
  function dateOfBirthRange(today = new Date()) {
    const year = today.getFullYear();
    const latest = new Date(year - LIMITS.minAge, today.getMonth(), today.getDate());
    const earliest = new Date(year - LIMITS.maxAge, today.getMonth(), today.getDate());
    return { min: isoDate(earliest), max: isoDate(latest) };
  }

  const MESSAGES = {
    role: `Role must be one of: ${valuesOf(ROLES).join(", ")}`,
    status: `Status must be one of: ${valuesOf(STATUSES).join(", ")}`,
    skillsType: "Skills must be a list",
    skill: (value) => `Skill ${value} is not one of: ${valuesOf(SKILLS).join(", ")}`,
    dateFormat: "Date of birth must be a real date in YYYY-MM-DD format",
    tooYoung: `User must be at least ${LIMITS.minAge} years old`,
    tooOld: `Date of birth can't be more than ${LIMITS.maxAge} years ago`,
    experience: `Experience must be a whole number of years from ${LIMITS.experienceMin} to ${LIMITS.experienceMax}`,
    bioType: "Bio must be text",
    bioLength: `Bio must be ${LIMITS.bioMaxLength} characters or fewer`,
    access: `Access must be one of: ${valuesOf(ACCESS_LEVELS).join(", ")}`,
    twoFactor: "twoFactor must be true or false",
  };

  /**
   * Checks the profile fields present in `values` (absent ones are skipped).
   * Country and avatar need server-side data, so the server checks those itself.
   * Returns a list of { field, message }; empty when everything is valid.
   */
  function validateProfile(values, today = new Date()) {
    const errors = [];
    const has = (field) => values[field] !== undefined;
    const fail = (field, message) => errors.push({ field, message });

    if (has("role") && values.role !== null && !valuesOf(ROLES).includes(values.role)) {
      fail("role", MESSAGES.role);
    }
    if (has("status") && !valuesOf(STATUSES).includes(values.status)) {
      fail("status", MESSAGES.status);
    }
    if (has("skills")) {
      if (!Array.isArray(values.skills)) {
        fail("skills", MESSAGES.skillsType);
      } else {
        const unknown = values.skills.find((skill) => !valuesOf(SKILLS).includes(skill));
        if (unknown !== undefined) fail("skills", MESSAGES.skill(unknown));
      }
    }
    if (has("dateOfBirth") && values.dateOfBirth !== null) {
      const range = dateOfBirthRange(today);
      if (!parseIsoDate(values.dateOfBirth)) fail("dateOfBirth", MESSAGES.dateFormat);
      // YYYY-MM-DD strings sort the same way as the dates they stand for
      else if (values.dateOfBirth > range.max) fail("dateOfBirth", MESSAGES.tooYoung);
      else if (values.dateOfBirth < range.min) fail("dateOfBirth", MESSAGES.tooOld);
    }
    if (has("experience")) {
      const years = values.experience;
      if (!Number.isInteger(years) || years < LIMITS.experienceMin || years > LIMITS.experienceMax) {
        fail("experience", MESSAGES.experience);
      }
    }
    if (has("bio")) {
      if (typeof values.bio !== "string") fail("bio", MESSAGES.bioType);
      else if (values.bio.length > LIMITS.bioMaxLength) fail("bio", MESSAGES.bioLength);
    }
    if (has("access") && !valuesOf(ACCESS_LEVELS).includes(values.access)) {
      fail("access", MESSAGES.access);
    }
    if (has("twoFactor") && typeof values.twoFactor !== "boolean") {
      fail("twoFactor", MESSAGES.twoFactor);
    }
    return errors;
  }

  return {
    ACCESS_LEVELS,
    ROLES,
    STATUSES,
    SKILLS,
    LIMITS,
    PROFILE_DEFAULTS,
    MESSAGES,
    valuesOf,
    labelOf,
    dateOfBirthRange,
    validateProfile,
  };
});
