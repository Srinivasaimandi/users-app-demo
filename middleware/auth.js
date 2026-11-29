/**
 * @author: srinivasaimandi
 *
 * Sign-in sessions.
 *
 * A session is identified by an API key. Clients send it either in the
 * x-api-key header (API tests) or in the "session" cookie that POST /api/login
 * sets (the web UI). The header wins when both are sent.
 *
 * Two kinds of key:
 *   - the fixed automation key: never expires, acts as an admin;
 *   - login keys from POST /api/login: belong to one user in one workspace and
 *     expire after SESSION_TTL_SECONDS (or REMEMBER_ME_TTL_SECONDS with
 *     "remember me"; or the workspace's own setting, PUT /api/test/session).
 *
 * A login key's access level (admin or viewer) is read from its user on every
 * request, so changing a user's access takes effect straight away.
 */

const { findUser } = require("../utils/dataUtils");

// Fixed key for automation; it never expires and cannot be revoked.
const VALID_API_KEY = 'b7f2e1a4-9c3d-4e8a-8f2e-2c1a7d6b5e9c';

const SESSION_COOKIE = "session";

function secondsFromEnv(name, fallback) {
    const value = Number(process.env[name]);
    return Number.isInteger(value) && value > 0 ? value : fallback;
}

// How long a sign-in lasts without and with "remember me"
const SESSION_TTL_SECONDS = secondsFromEnv("SESSION_TTL_SECONDS", 24 * 60 * 60); // 24 hours
const REMEMBER_ME_TTL_SECONDS = secondsFromEnv("REMEMBER_ME_TTL_SECONDS", 30 * 24 * 60 * 60); // 30 days
const API_KEY_TTL_MS = SESSION_TTL_SECONDS * 1000;

// An expired key is remembered this long, so it gets "session expired" rather than "invalid"
const EXPIRED_KEY_MEMORY_MS = 24 * 60 * 60 * 1000;

const INVALID_KEY_MESSAGE = 'Unauthorized: Invalid API Key';
const EXPIRED_MESSAGE = 'Your session has expired. Sign in again.';
const READ_ONLY_MESSAGE = "Viewers can only read. Ask an admin to make this change.";

// The fixed key's session: an admin with no user behind it
const AUTOMATION_SESSION = Object.freeze({ automation: true, access: "admin", user: null });

// Login keys: apiKey -> { workspace, userId, expiresAt (ms since epoch), remember }.
// Kept in memory, so a restart clears them.
const loginKeys = new Map();

function removeExpiredKeys(now = Date.now()) {
    for (const [key, { expiresAt }] of loginKeys) {
        if (expiresAt + EXPIRED_KEY_MEMORY_MS <= now) loginKeys.delete(key);
    }
}

/**
 * Starts a session. workspace: the data the key works on when a request sends
 * no x-workspace header. Returns the stored entry.
 */
function addApiKey(apiKey, workspace, { userId = null, ttlSeconds = SESSION_TTL_SECONDS, remember = false } = {}) {
    removeExpiredKeys();
    const entry = { workspace, userId, remember, expiresAt: Date.now() + ttlSeconds * 1000 };
    loginKeys.set(apiKey, entry);
    return entry;
}

// The workspace a login key was issued for, or null (fixed key, unknown key)
function workspaceForKey(apiKey) {
    const entry = loginKeys.get(apiKey);
    return entry ? entry.workspace : null;
}

function revokeApiKey(apiKey) {
    return loginKeys.delete(apiKey);
}

// Signs a user out everywhere, e.g. after their password changes
function revokeUserSessions(workspace, userId) {
    for (const [key, entry] of loginKeys) {
        if (entry.workspace === workspace && entry.userId === userId) loginKeys.delete(key);
    }
}

function parseCookies(header) {
    const cookies = {};
    for (const part of String(header || "").split(";")) {
        const index = part.indexOf("=");
        if (index < 1) continue;
        const name = part.slice(0, index).trim();
        if (!(name in cookies)) cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    }
    return cookies;
}

// The key a request signs in with: the x-api-key header, else the session cookie
function apiKeyOf(req) {
    const fromHeader = req.header('x-api-key');
    if (fromHeader !== undefined) return fromHeader;
    return parseCookies(req.headers.cookie)[SESSION_COOKIE];
}

/**
 * Looks up a key. Returns { session } or { error: { message, code? } }.
 * A login session is { apiKey, workspace, userId, expiresAt, remember, user, access }.
 */
function checkApiKey(apiKey) {
    if (apiKey === VALID_API_KEY) return { session: AUTOMATION_SESSION };
    const entry = typeof apiKey === "string" ? loginKeys.get(apiKey) : undefined;
    if (!entry) return { error: { message: INVALID_KEY_MESSAGE } };
    if (entry.expiresAt <= Date.now()) {
        return { error: { code: "SESSION_EXPIRED", message: EXPIRED_MESSAGE } };
    }
    const user = entry.userId === null ? null : findUser(entry.workspace, entry.userId);
    if (entry.userId !== null && !user) {
        // Deleted since signing in
        loginKeys.delete(apiKey);
        return { error: { code: "ACCOUNT_DELETED", message: "Your account no longer exists." } };
    }
    return { session: { apiKey, ...entry, user, access: user ? user.access || "viewer" : "admin" } };
}

function isValidApiKey(apiKey) {
    return Boolean(checkApiKey(apiKey).session);
}

// Sets req.session for the routes after it
function apiKeyAuth(req, res, next) {
    const { session, error } = checkApiKey(apiKeyOf(req));
    if (error) {
        return res.status(401).json(error);
    }
    req.session = session;
    next();
}

// Use after apiKeyAuth: viewers may read (GET) but not change anything
function requireWriteAccess(req, res, next) {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method) || req.session.access === "admin") {
        return next();
    }
    res.status(403).json({ code: "READ_ONLY", message: READ_ONLY_MESSAGE });
}

// "Remember me" makes the cookie outlive the browser; otherwise it goes when the browser closes.
// Not Secure, so it also works over plain http (localhost, Docker); SameSite=Lax keeps
// other sites from sending it with their requests.
function setSessionCookie(res, apiKey, { remember, ttlSeconds }) {
    const parts = [`${SESSION_COOKIE}=${apiKey}`, "Path=/", "HttpOnly", "SameSite=Lax"];
    if (remember) parts.push(`Max-Age=${ttlSeconds}`);
    res.append("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(res) {
    res.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

module.exports = {
    apiKeyAuth,
    requireWriteAccess,
    addApiKey,
    revokeApiKey,
    revokeUserSessions,
    isValidApiKey,
    checkApiKey,
    apiKeyOf,
    workspaceForKey,
    setSessionCookie,
    clearSessionCookie,
    API_KEY_TTL_MS,
    SESSION_TTL_SECONDS,
    REMEMBER_ME_TTL_SECONDS,
    SESSION_COOKIE,
    READ_ONLY_MESSAGE,
};
