/**
 * @author: srinivasaimandi
 *
 * Short-lived secrets for account flows, kept in memory:
 *   - password reset tokens (the link in the "Reset your password" email);
 *   - two-step sign-in challenges (the 6-digit code in the "Your sign-in code" email).
 */

const crypto = require("crypto");

const RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CODE_ATTEMPTS = 5;
// Expired entries are kept this long, so they get "expired" rather than "invalid"
const KEEP_EXPIRED_MS = 60 * 60 * 1000;

const resetTokens = new Map(); // token -> { workspace, userId, expiresAt }
const challenges = new Map(); // id -> { workspace, userId, remember, code, expiresAt, attemptsLeft }

function prune(map, now = Date.now()) {
  for (const [key, entry] of map) {
    if (entry.expiresAt + KEEP_EXPIRED_MS <= now) map.delete(key);
  }
}

const fail = (code, message) => ({ error: { code, message } });

// ---------- Password reset ----------

// Only the newest link works: asking again cancels the earlier ones
function createResetToken(workspace, userId) {
  prune(resetTokens);
  for (const [token, entry] of resetTokens) {
    if (entry.workspace === workspace && entry.userId === userId) resetTokens.delete(token);
  }
  const token = crypto.randomBytes(24).toString("hex");
  resetTokens.set(token, { workspace, userId, expiresAt: Date.now() + RESET_TTL_MS });
  return token;
}

/** { entry } if the token can still be used, otherwise { error: { code, message } } */
function peekResetToken(token) {
  const entry = typeof token === "string" ? resetTokens.get(token) : undefined;
  if (!entry) {
    return fail("TOKEN_INVALID", "This reset link isn't valid. It may have been used already, or replaced by a newer one.");
  }
  if (entry.expiresAt <= Date.now()) {
    return fail("TOKEN_EXPIRED", "This reset link has expired. Ask for a new one.");
  }
  return { entry: { ...entry } };
}

function useResetToken(token) {
  resetTokens.delete(token);
}

// ---------- Two-step sign-in ----------

const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

function createChallenge(workspace, userId, remember) {
  prune(challenges);
  const id = crypto.randomUUID();
  const code = newCode();
  challenges.set(id, {
    workspace,
    userId,
    remember,
    code,
    expiresAt: Date.now() + CODE_TTL_MS,
    attemptsLeft: MAX_CODE_ATTEMPTS,
  });
  return { id, code };
}

function liveChallenge(id) {
  const entry = typeof id === "string" ? challenges.get(id) : undefined;
  if (!entry || entry.attemptsLeft <= 0) {
    return fail("CHALLENGE_INVALID", "This sign-in attempt isn't valid any more. Sign in again.");
  }
  if (entry.expiresAt <= Date.now()) {
    return fail("CODE_EXPIRED", "This code has expired. Send a new one, or sign in again.");
  }
  return { entry };
}

/**
 * Checks a code. { entry } on success (the challenge is then used up);
 * otherwise { error } with attemptsLeft for a wrong code.
 */
function verifyChallenge(id, code) {
  const { entry, error } = liveChallenge(id);
  if (error) return { error };
  const given = typeof code === "string" ? code.replace(/\s/g, "") : "";
  if (given.length === entry.code.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(entry.code))) {
    challenges.delete(id);
    return { entry: { ...entry } };
  }
  entry.attemptsLeft -= 1;
  if (entry.attemptsLeft <= 0) {
    return fail("TOO_MANY_ATTEMPTS", "Too many wrong codes. Sign in again.");
  }
  const left = entry.attemptsLeft;
  return {
    error: {
      code: "WRONG_CODE",
      field: "code",
      message: `That code isn't right. ${left} attempt${left === 1 ? "" : "s"} left.`,
      attemptsLeft: left,
    },
  };
}

// A fresh code (the old one stops working) and a fresh 5 minutes
function resendChallenge(id) {
  const entry = typeof id === "string" ? challenges.get(id) : undefined;
  if (!entry || entry.attemptsLeft <= 0) return liveChallenge(id);
  entry.code = newCode();
  entry.expiresAt = Date.now() + CODE_TTL_MS;
  return { entry: { ...entry } };
}

module.exports = {
  createResetToken,
  peekResetToken,
  useResetToken,
  createChallenge,
  verifyChallenge,
  resendChallenge,
  RESET_TTL_MS,
  CODE_TTL_MS,
  MAX_CODE_ATTEMPTS,
};
