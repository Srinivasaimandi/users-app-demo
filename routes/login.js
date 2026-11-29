/**
 * @author: srinivasaimandi
 *
 * Signing in and out. A user with two-step verification turned on signs in
 * in two steps: POST /login (password) emails a code, POST /login/verify
 * (code) starts the session.
 */

const express = require("express");
const crypto = require("crypto");
const { getData, seedUsers, newWorkspaceName, isValidWorkspaceName, findUser, getSessionTtl } = require("../utils/dataUtils");
const {
  addApiKey,
  revokeApiKey,
  apiKeyAuth,
  apiKeyOf,
  setSessionCookie,
  clearSessionCookie,
  SESSION_TTL_SECONDS,
  REMEMBER_ME_TTL_SECONDS,
} = require("../middleware/auth");
const { INVALID_WORKSPACE_MESSAGE, resolveWorkspace } = require("../middleware/workspace");
const { createChallenge, verifyChallenge, resendChallenge, CODE_TTL_MS } = require("../utils/accountTokens");
const { sendMail } = require("../utils/mailbox");

const router = express.Router();

// "jane@example.com" -> "j***@example.com", for "we sent a code to ..."
function maskEmail(email) {
  const [name, domain] = String(email).split("@");
  return `${name.slice(0, 1)}***@${domain || ""}`;
}

function sendCode(workspace, user, code) {
  const minutes = CODE_TTL_MS / 60000;
  sendMail(workspace, {
    to: user.email,
    subject: "Your Users App sign-in code",
    text:
      `Hi ${user.name},\n\nUse this code to finish signing in:\n\n${code}\n\n` +
      `It works for ${minutes} minutes. If you didn't try to sign in, someone may know your password: change it.`,
    code,
  });
}

// Issues a key for the user, sets the session cookie and answers the request
function startSession(res, workspace, userId, remember) {
  const ttlSeconds = getSessionTtl(workspace) || (remember ? REMEMBER_ME_TTL_SECONDS : SESSION_TTL_SECONDS);
  const apiKey = crypto.randomUUID();
  const entry = addApiKey(apiKey, workspace, { userId, ttlSeconds, remember });
  setSessionCookie(res, apiKey, { remember, ttlSeconds });
  res.json({ apiKey, workspace, expiresAt: new Date(entry.expiresAt).toISOString() });
}

/**
 * @swagger
 * /login:
 *   post:
 *     summary: User login
 *     description: >
 *       Returns an API key and the workspace (private copy of the users) it works on, and sets
 *       the same key as an HttpOnly `session` cookie. Send an x-workspace header to sign in to
 *       that workspace, for example as a user you created or registered there. Without it, you
 *       get a new workspace with the sample users.
 *
 *       Sessions last 24 hours by default, or 30 days with rememberMe (which also makes the cookie
 *       outlive the browser). The server's SESSION_TTL_SECONDS and REMEMBER_ME_TTL_SECONDS
 *       environment variables, or PUT /test/session for one workspace, change that.
 *
 *       If the user has two-step verification on, no key is returned yet: the answer has
 *       `twoFactorRequired: true` and a `challenge`, and a 6-digit code is emailed to the user
 *       (read it with GET /mail). Finish with POST /login/verify.
 *     tags: [Auth]
 *     security: []
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - username
 *               - password
 *             properties:
 *               username:
 *                 type: string
 *               password:
 *                 type: string
 *               rememberMe:
 *                 type: boolean
 *                 default: false
 *     responses:
 *       200:
 *         description: Signed in (apiKey, workspace, expiresAt), or a code is needed (twoFactorRequired, challenge, email, workspace)
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: '#/components/schemas/Session'
 *                 - type: object
 *                   properties:
 *                     twoFactorRequired:
 *                       type: boolean
 *                       example: true
 *                     challenge:
 *                       type: string
 *                     email:
 *                       type: string
 *                       example: j***@example.com
 *                     workspace:
 *                       type: string
 *       400:
 *         description: Invalid x-workspace header
 *       401:
 *         description: Invalid credentials
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Message'
 */
router.post("/login", (req, res) => {
  const { username, password, rememberMe } = req.body || {};
  const requested = req.header("x-workspace");
  if (requested !== undefined && !isValidWorkspaceName(requested)) {
    return res.status(400).json({ message: INVALID_WORKSPACE_MESSAGE });
  }
  // A new workspace starts with the sample users, so check against those
  // and only create it once the login succeeds
  const users = requested !== undefined ? getData(requested).users : seedUsers();
  const user = users.find(
    (u) => u.username === username && u.password === password
  );
  if (!user) {
    return res.status(401).json({ message: "Invalid credentials" });
  }
  const workspace = requested !== undefined ? requested : newWorkspaceName();
  getData(workspace); // creates the workspace from the sample users
  const remember = rememberMe === true;
  if (user.twoFactor === true) {
    const { id, code } = createChallenge(workspace, user.id, remember);
    sendCode(workspace, user, code);
    return res.json({
      twoFactorRequired: true,
      challenge: id,
      email: maskEmail(user.email),
      workspace,
      message: `We emailed a 6-digit code to ${maskEmail(user.email)}.`,
    });
  }
  startSession(res, workspace, user.id, remember);
});

/**
 * @swagger
 * /login/verify:
 *   post:
 *     summary: Finish a two-step sign-in with the emailed code
 *     description: >
 *       Codes last 5 minutes. After 5 wrong codes the sign-in is cancelled and you must
 *       start again with POST /login.
 *     tags: [Auth]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [challenge, code]
 *             properties:
 *               challenge:
 *                 type: string
 *               code:
 *                 type: string
 *                 example: "482913"
 *     responses:
 *       200:
 *         description: Signed in; same as a one-step POST /login
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Session'
 *       401:
 *         description: >
 *           Wrong code (code WRONG_CODE, with attemptsLeft), expired code (CODE_EXPIRED),
 *           too many attempts (TOO_MANY_ATTEMPTS) or unknown challenge (CHALLENGE_INVALID)
 */
router.post("/login/verify", (req, res) => {
  const { challenge, code } = req.body || {};
  if (typeof code !== "string" || !/^\s*\d{6}\s*$/.test(code)) {
    return res.status(400).json({ field: "code", message: "Enter the 6-digit code from the email." });
  }
  const { entry, error } = verifyChallenge(challenge, code);
  if (error) {
    return res.status(401).json(error);
  }
  if (!findUser(entry.workspace, entry.userId)) {
    return res.status(401).json({ code: "ACCOUNT_DELETED", message: "Your account no longer exists." });
  }
  startSession(res, entry.workspace, entry.userId, entry.remember);
});

/**
 * @swagger
 * /login/resend:
 *   post:
 *     summary: Email a new sign-in code
 *     description: The earlier code stops working, and the new one lasts 5 minutes.
 *     tags: [Auth]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [challenge]
 *             properties:
 *               challenge:
 *                 type: string
 *     responses:
 *       200:
 *         description: A new code was sent
 *       401:
 *         description: The sign-in attempt is no longer valid; start again
 */
router.post("/login/resend", (req, res) => {
  const { challenge } = req.body || {};
  const { entry, error } = resendChallenge(challenge);
  if (error) {
    return res.status(401).json(error);
  }
  const user = findUser(entry.workspace, entry.userId);
  if (!user) {
    return res.status(401).json({ code: "ACCOUNT_DELETED", message: "Your account no longer exists." });
  }
  sendCode(entry.workspace, user, entry.code);
  res.json({ message: `We emailed a new code to ${maskEmail(user.email)}.`, email: maskEmail(user.email) });
});

/**
 * @swagger
 * /logout:
 *   post:
 *     summary: User logout
 *     description: >
 *       Revokes the API key sent in the x-api-key header (or the session cookie), so it can no
 *       longer be used, and clears the cookie. The fixed automation key cannot be revoked.
 *     tags: [Auth]
 *     responses:
 *       204:
 *         description: Logged out (also returned if the key was already invalid or expired)
 */
router.post("/logout", (req, res) => {
  revokeApiKey(apiKeyOf(req));
  clearSessionCookie(res);
  res.status(204).send();
});

/**
 * @swagger
 * /me:
 *   get:
 *     summary: Who is signed in
 *     description: >
 *       The signed-in user (without password), their access level, workspace and when the
 *       session ends. With the fixed automation key: automationKey true and access admin.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: The current session
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: integer
 *                 name:
 *                   type: string
 *                 username:
 *                   type: string
 *                 email:
 *                   type: string
 *                 access:
 *                   type: string
 *                   enum: [admin, viewer]
 *                 twoFactor:
 *                   type: boolean
 *                 workspace:
 *                   type: string
 *                 remember:
 *                   type: boolean
 *                 expiresAt:
 *                   type: string
 *                   format: date-time
 *                   nullable: true
 *                 automationKey:
 *                   type: boolean
 *       401:
 *         description: Not signed in, or the session expired (code SESSION_EXPIRED)
 */
router.get("/me", apiKeyAuth, (req, res) => {
  const session = req.session;
  if (session.automation) {
    const { workspace } = resolveWorkspace(req);
    return res.json({ automationKey: true, access: "admin", username: null, workspace: workspace || null, expiresAt: null });
  }
  const { id, name, username, email, twoFactor } = session.user;
  res.json({
    id,
    name,
    username,
    email,
    access: session.access,
    twoFactor: twoFactor === true,
    workspace: session.workspace,
    remember: session.remember,
    expiresAt: new Date(session.expiresAt).toISOString(),
  });
});

module.exports = router;
