/**
 * @author: srinivasaimandi
 *
 * Made-up users for POST /api/test/seed {"generate": n}, so a test can get
 * enough rows to page through. The same n always gives the same users.
 */

const { ROLES, STATUSES, SKILLS, LIMITS, valuesOf } = require("../public/scripts/userOptions");

const FIRST_NAMES = [
  "Aarav", "Beatriz", "Chen", "Daniela", "Emeka", "Freya", "Gustavo", "Hana", "Ivan", "Julia",
  "Kofi", "Lena", "Mateo", "Nadia", "Oscar", "Priya", "Quentin", "Rosa", "Sven", "Tomoko",
  "Umar", "Valentina", "Wei", "Ximena", "Yusuf", "Zoe",
];
const LAST_NAMES = [
  "Andersen", "Bianchi", "Costa", "Dubois", "Eze", "Fischer", "Garcia", "Haddad", "Ito", "Jensen",
  "Kowalski", "Lopez", "Murphy", "Nakamura", "Okafor", "Petrov", "Quinn", "Rossi", "Silva", "Tanaka",
];
const COUNTRIES = ["US", "GB", "IN", "DE", "CA", "AU", "IT", "IE", "FR", "JP", "BR", "NG", "ES", "SE"];
const PASSWORD = "Password1!";
const MAX_GENERATED = 200;

// Small deterministic random numbers (mulberry32)
function random(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** n new users (without ids), with usernames and emails not already in `existing`. */
function generateUsers(n, existing = []) {
  const next = random(2026);
  const pick = (list) => list[Math.floor(next() * list.length)];
  existing = existing.filter((user) => user && typeof user === "object");
  const takenUsernames = new Set(existing.map((user) => user.username));
  const takenEmails = new Set(existing.map((user) => String(user.email).toLowerCase()));
  const thisYear = new Date().getFullYear();
  const users = [];

  for (let i = 0; i < n; i++) {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 7 + Math.floor(i / FIRST_NAMES.length)) % LAST_NAMES.length];
    let username = `${first}.${last}`.toLowerCase();
    for (let k = 2; takenUsernames.has(username) || takenEmails.has(`${username}@example.com`); k++) {
      username = `${first}.${last}${k}`.toLowerCase();
    }
    takenUsernames.add(username);
    takenEmails.add(`${username}@example.com`);

    const skills = valuesOf(SKILLS).filter(() => next() < 0.3);
    const age = 22 + Math.floor(next() * 40);
    const month = String(1 + Math.floor(next() * 12)).padStart(2, "0");
    const day = String(1 + Math.floor(next() * 28)).padStart(2, "0");
    const roll = next();
    users.push({
      name: `${first} ${last}`,
      email: `${username}@example.com`,
      username,
      password: PASSWORD,
      // About one in ten has no role, to practise filtering and sorting empty values
      role: roll < 0.1 ? null : pick(valuesOf(ROLES)),
      country: pick(COUNTRIES),
      status: next() < 0.7 ? "active" : pick(valuesOf(STATUSES)),
      skills: skills.length ? skills : [pick(valuesOf(SKILLS))],
      dateOfBirth: `${thisYear - age}-${month}-${day}`,
      experience: Math.min(LIMITS.experienceMax, Math.floor(next() * (age - 18))),
      bio: "",
    });
  }
  return users;
}

module.exports = { generateUsers, MAX_GENERATED, GENERATED_PASSWORD: PASSWORD };
