/**
 * @author: srinivasaimandi
 */

const { maxUserId } = require("./dataUtils");
const { isCountryCode } = require("./countries");
const UserOptions = require("../public/scripts/userOptions");

// Account fields: all four are required on create
const USER_FIELDS = ["name", "email", "username", "password"];
// Profile fields: optional; a user gets UserOptions.PROFILE_DEFAULTS for any not given
const PROFILE_FIELDS = Object.keys(UserOptions.PROFILE_DEFAULTS);
// Profile fields that null (or "") clears
const CLEARABLE_FIELDS = ["role", "country", "dateOfBirth", "avatar"];

// Users that cannot be edited or deleted: admin (0) and srinivasaimandi (3).
const PROTECTED_USER_IDS = [0, 3];

const isBlank = (value) => typeof value !== "string" || value.trim() === "";

// Same rule as the Add User form in public/scripts/usersPage.js
const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// Emails are unique regardless of case: Bob@x.com and bob@x.com are the same address
const sameEmail = (a, b) =>
  typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();

// Validation errors are { field, message }; field is null when no single field is to blame
const fieldError = (field, message) => ({ field, message });

// ---------- Avatar ----------

const AVATAR_DATA_URL = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

// The first bytes of each image format, so a renamed text file isn't accepted as a PNG
const IMAGE_SIGNATURES = {
  "image/png": (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/gif": (b) => b.length > 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("latin1")),
  "image/webp": (b) => b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

function avatarError(value) {
  const match = typeof value === "string" ? AVATAR_DATA_URL.exec(value) : null;
  if (!match) {
    return "Avatar must be a PNG, JPEG, GIF or WebP image sent as a base64 data URL";
  }
  const [, type, base64] = match;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > UserOptions.LIMITS.avatarMaxBytes) {
    return `Avatar must be ${UserOptions.LIMITS.avatarMaxBytes / 1024} KB or smaller`;
  }
  if (!IMAGE_SIGNATURES[type](bytes)) {
    return `Avatar content is not a valid ${type.slice(6).toUpperCase()} image`;
  }
  return null;
}

// ---------- Profile ----------

/** Checks the profile fields present in `values`. Returns the first error, or null. */
function validateProfile(values) {
  const [error] = UserOptions.validateProfile(values);
  if (error) return error;
  if (values.country !== undefined && values.country !== null && !isCountryCode(values.country)) {
    return fieldError("country", `Country ${values.country} is not a known country code; see GET /api/countries`);
  }
  if (values.avatar !== undefined && values.avatar !== null) {
    const message = avatarError(values.avatar);
    if (message) return fieldError("avatar", message);
  }
  return null;
}

// ---------- Create / update ----------

/**
 * Checks a new user against the existing users.
 * Returns { field, message }, or null if the user is valid.
 */
function validateNewUser(users, user) {
  const missing = USER_FIELDS.find((field) => isBlank(user[field]));
  if (missing) {
    return fieldError(missing, "All fields are required for each user");
  }
  if (!isValidEmail(user.email)) {
    return fieldError("email", `Email ${user.email} is not a valid email address`);
  }
  if (users.some((existing) => sameEmail(existing.email, user.email))) {
    return fieldError("email", `Email ${user.email} already exists`);
  }
  if (users.some((existing) => existing.username === user.username)) {
    return fieldError("username", `Username ${user.username} already exists`);
  }
  return validateProfile(user);
}

/**
 * Checks partial updates to the user with the given id.
 * Only fields present in `updates` are checked; uniqueness ignores the user itself.
 * Returns { field, message }, or null if the updates are valid.
 */
function validateUserUpdate(users, userId, updates) {
  const blankField = USER_FIELDS.find(
    (field) => updates[field] !== undefined && isBlank(updates[field])
  );
  if (blankField) {
    return fieldError(blankField, `${blankField} cannot be empty`);
  }
  if (updates.email !== undefined && !isValidEmail(updates.email)) {
    return fieldError("email", `Email ${updates.email} is not a valid email address`);
  }
  const others = users.filter((existing) => existing.id !== userId);
  if (
    updates.email !== undefined &&
    others.some((existing) => sameEmail(existing.email, updates.email))
  ) {
    return fieldError("email", `Email ${updates.email} already exists`);
  }
  if (
    updates.username !== undefined &&
    others.some((existing) => existing.username === updates.username)
  ) {
    return fieldError("username", `Username ${updates.username} already exists`);
  }
  return validateProfile(updates);
}

// Tidies one profile value; anything of the wrong type is left for validation to reject
function normalizeProfileValue(field, value) {
  if (typeof value === "string" && field !== "avatar") value = value.trim();
  if (CLEARABLE_FIELDS.includes(field) && (value === null || value === "")) return null;
  if (field === "bio" && value === null) return "";
  if (field === "country" && typeof value === "string") return value.toUpperCase();
  if (field === "role" || field === "status" || field === "access") return typeof value === "string" ? value.toLowerCase() : value;
  if (field === "skills" && Array.isArray(value)) {
    // Duplicates are dropped; order follows the list of skills, not the request
    const given = value.map((skill) => (typeof skill === "string" ? skill.trim().toLowerCase() : skill));
    const known = UserOptions.valuesOf(UserOptions.SKILLS).filter((skill) => given.includes(skill));
    const unknown = given.filter((skill) => !known.includes(skill));
    return [...known, ...unknown];
  }
  return value;
}

/**
 * Copies only the known user fields that are present in `source`.
 * Account fields are trimmed: the login form trims what people type, so a
 * username or password saved with spaces could never be used to log in.
 * Profile fields are tidied; null clears role, country, dateOfBirth and avatar.
 */
function pickUserUpdates(source) {
  const updates = {};
  if (!source || typeof source !== "object") return updates;
  for (const field of USER_FIELDS) {
    const value = source[field];
    if (value !== undefined && value !== null) {
      updates[field] = typeof value === "string" ? value.trim() : value;
    }
  }
  for (const field of PROFILE_FIELDS) {
    if (source[field] !== undefined) {
      updates[field] = normalizeProfileValue(field, source[field]);
    }
  }
  return updates;
}

/** Parses a user id from a URL; only plain whole numbers are accepted ("4abc" is not 4). */
function parseUserId(value) {
  return /^\d+$/.test(String(value)) ? Number(value) : null;
}

// Takes the whole data object, not just the users, so ids freed by deletes
// are not reused. Users pushed earlier in the same batch are counted too.
function nextUserId(data) {
  return Math.max(data.lastUserId || 0, maxUserId(data.users)) + 1;
}

module.exports = {
  PROTECTED_USER_IDS,
  validateNewUser,
  validateUserUpdate,
  pickUserUpdates,
  parseUserId,
  nextUserId,
};
