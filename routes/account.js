/**
 * @author: srinivasaimandi
 *
 * Accounts without signing in: registering, and resetting a forgotten
 * password through a link sent to the fake inbox (routes/mail.js).
 * Passwords set here must follow public/scripts/passwordRules.js.
 */

const express = require("express");
const User = require("../models/User");
const PasswordRules = require("../public/scripts/passwordRules");
const { getData, saveData, newWorkspaceName, isValidWorkspaceName, findUser } = require("../utils/dataUtils");
const { revokeUserSessions } = require("../middleware/auth");
const { resolveWorkspace, INVALID_WORKSPACE_MESSAGE } = require("../middleware/workspace");
const { PROTECTED_USER_IDS, validateNewUser, pickUserUpdates, nextUserId } = require("../utils/userValidation");
const { createResetToken, peekResetToken, useResetToken, RESET_TTL_MS } = require("../utils/accountTokens");
const { sendMail } = require("../utils/mailbox");

const router = express.Router();

// Same rule as utils/userValidation.js
const isValidEmail = (value) => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

// Links in emails point back at whichever host the request came to
const siteUrl = (req) => `${req.protocol}://${req.get("host")}`;

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Create your own account
 *     description: >
 *       Public. Adds a user with viewer access to the workspace named in x-workspace, or to a
 *       new workspace (returned) when there is no header. Sign in afterwards with POST /login
 *       and the same x-workspace header. The password must follow the rules in
 *       PasswordRules (unlike POST /users, where an admin may set any password).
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
 *             required: [name, email, username, password]
 *             properties:
 *               name:
 *                 type: string
 *               email:
 *                 type: string
 *                 format: email
 *               username:
 *                 type: string
 *               password:
 *                 type: string
 *                 example: Sunny-Day-42
 *               twoFactor:
 *                 type: boolean
 *                 default: false
 *     responses:
 *       201:
 *         description: Registered; returns the user (without password) and the workspace
 *       400:
 *         description: A field is missing or invalid, the password breaks a rule, or the email or username is taken
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.post("/register", (req, res) => {
  const requested = req.header("x-workspace");
  if (requested !== undefined && !isValidWorkspaceName(requested)) {
    return res.status(400).json({ message: INVALID_WORKSPACE_MESSAGE });
  }
  const workspace = requested !== undefined ? requested : newWorkspaceName();
  const body = req.body || {};
  // Only these: people can't register themselves as admins
  const { name, email, username, password, twoFactor } = body;
  const fields = pickUserUpdates({ name, email, username, password, twoFactor });
  const data = getData(workspace);
  const user = new User({ ...fields, id: nextUserId(data), status: "active", access: "viewer" });

  const missing = ["name", "email", "username", "password"].find((field) => !user[field]);
  if (missing) {
    return res.status(400).json({ field: missing, message: `${missing[0].toUpperCase()}${missing.slice(1)} is required` });
  }
  const weak = PasswordRules.problem(user.password, user.username);
  if (weak) {
    return res.status(400).json({ field: "password", message: weak });
  }
  const error = validateNewUser(data.users, user);
  if (error) {
    return res.status(400).json(error);
  }
  data.users.push(user);
  saveData(workspace, data);
  res.status(201).json({ message: "Account created. You can sign in now.", workspace, user: User.toPublic(user) });
});

/**
 * @swagger
 * /forgot-password:
 *   post:
 *     summary: Email a password reset link
 *     description: >
 *       Public. If a user in the workspace has this email, sends them a link to
 *       /reset-password.html?token=... that works once, for 30 minutes; asking again
 *       cancels the earlier link. Read it with GET /mail. The answer is the same whether or not
 *       the email exists, so it can't be used to find out who has an account. The workspace
 *       is the x-workspace header, else the signed-in session's, else "default".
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
 *             required: [email]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *     responses:
 *       200:
 *         description: Sent, if the account exists
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Message'
 *       400:
 *         description: Not a valid email address
 */
router.post("/forgot-password", (req, res) => {
  const { workspace, error } = resolveWorkspace(req);
  if (error) {
    return res.status(400).json({ message: error });
  }
  const email = (req.body || {}).email;
  if (!isValidEmail(email)) {
    return res.status(400).json({ field: "email", message: "Enter a valid email address" });
  }
  const address = email.trim().toLowerCase();
  const user = getData(workspace).users.find((u) => String(u.email).toLowerCase() === address);
  if (user && PROTECTED_USER_IDS.includes(user.id)) {
    sendMail(workspace, {
      to: user.email,
      subject: "Your Users App password",
      text:
        `Hi ${user.name},\n\nSomeone asked to reset your password, but ${user.username} is a built-in ` +
        `demo account and its password can't be changed.\n\nRegister your own account to practise resetting a password.`,
    });
  } else if (user) {
    const token = createResetToken(workspace, user.id);
    const link = `${siteUrl(req)}/reset-password.html?token=${token}`;
    sendMail(workspace, {
      to: user.email,
      subject: "Reset your Users App password",
      text:
        `Hi ${user.name},\n\nWe got a request to reset the password for ${user.username}. ` +
        `Open this link within ${RESET_TTL_MS / 60000} minutes to choose a new one:\n\n${link}\n\n` +
        `If you didn't ask for this, you can ignore this email; your password won't change.`,
      link,
    });
  }
  res.json({ message: "If an account uses that email, we've sent it a link to reset the password." });
});

/**
 * @swagger
 * /reset-password:
 *   get:
 *     summary: Check a password reset link
 *     description: Public. Whether the token from the email can still be used, and for whom.
 *     tags: [Auth]
 *     security: []
 *     parameters:
 *       - in: query
 *         name: token
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: The link works
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 username:
 *                   type: string
 *                 expiresAt:
 *                   type: string
 *                   format: date-time
 *       400:
 *         description: TOKEN_INVALID (unknown, used or replaced) or TOKEN_EXPIRED
 */
router.get("/reset-password", (req, res) => {
  const { entry, error } = peekResetToken(req.query.token);
  if (error) {
    return res.status(400).json({ field: "token", ...error });
  }
  const user = findUser(entry.workspace, entry.userId);
  if (!user) {
    return res.status(400).json({ field: "token", code: "TOKEN_INVALID", message: "This account no longer exists." });
  }
  res.json({ username: user.username, expiresAt: new Date(entry.expiresAt).toISOString() });
});

/**
 * @swagger
 * /reset-password:
 *   post:
 *     summary: Choose a new password with a reset link
 *     description: >
 *       Public. Uses up the token, sets the password (which must follow the rules in
 *       PasswordRules), signs the user out everywhere and emails them to say so.
 *     tags: [Auth]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token, password]
 *             properties:
 *               token:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Password changed
 *       400:
 *         description: The token can't be used (field token), or the password breaks a rule (field password)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.post("/reset-password", (req, res) => {
  const { token, password } = req.body || {};
  const { entry, error } = peekResetToken(token);
  if (error) {
    return res.status(400).json({ field: "token", ...error });
  }
  const data = getData(entry.workspace);
  const user = data.users.find((u) => u.id === entry.userId);
  if (!user) {
    useResetToken(token);
    return res.status(400).json({ field: "token", code: "TOKEN_INVALID", message: "This account no longer exists." });
  }
  const newPassword = typeof password === "string" ? password.trim() : password;
  const weak = PasswordRules.problem(newPassword, user.username);
  if (weak) {
    return res.status(400).json({ field: "password", message: weak });
  }
  user.password = newPassword;
  saveData(entry.workspace, data);
  useResetToken(token);
  revokeUserSessions(entry.workspace, user.id);
  sendMail(entry.workspace, {
    to: user.email,
    subject: "Your Users App password was changed",
    text:
      `Hi ${user.name},\n\nThe password for ${user.username} was just changed, and you were signed out everywhere.\n\n` +
      `If this wasn't you, reset it again straight away.`,
  });
  res.json({ message: "Password changed. Sign in with your new password.", username: user.username });
});

module.exports = router;
