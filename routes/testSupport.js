/**
 * @author: srinivasaimandi
 *
 * Endpoints for setting up test data through the API, so a test can arrange
 * exactly the users it needs and then check them in the UI.
 * They act only on the caller's workspace.
 */

const express = require("express");
const User = require("../models/User");
const {
  getData,
  saveData,
  resetData,
  seedUsers,
  maxUserId,
  getTiming,
  setTiming,
  getSessionTtl,
  setSessionTtl,
} = require("../utils/dataUtils");
const { clearMail } = require("../utils/mailbox");
const { SESSION_TTL_SECONDS, REMEMBER_ME_TTL_SECONDS } = require("../middleware/auth");
const { parseDelay, parseChaos, describeDelay } = require("../middleware/timing");
const {
  PROTECTED_USER_IDS,
  validateNewUser,
  pickUserUpdates,
  nextUserId,
} = require("../utils/userValidation");
const { generateUsers, MAX_GENERATED } = require("../utils/generateUsers");

const router = express.Router();

/**
 * @swagger
 * /test/workspace:
 *   get:
 *     summary: Describe the current workspace
 *     tags: [Test support]
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     responses:
 *       200:
 *         description: The workspace this request works on
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 workspace:
 *                   type: string
 *                 userCount:
 *                   type: integer
 *                 lastUserId:
 *                   type: integer
 */
router.get("/workspace", (req, res) => {
  const data = getData(req.workspace);
  res.json({
    workspace: req.workspace,
    userCount: data.users.length,
    lastUserId: data.lastUserId,
  });
});

/**
 * @swagger
 * /test/reset:
 *   post:
 *     summary: Reset the current workspace to the sample users
 *     description: >
 *       Also turns off the workspace's saved timing settings (delay and chaos), empties its
 *       inbox and goes back to the default session length. Sessions already signed in stay.
 *     tags: [Test support]
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     responses:
 *       200:
 *         description: Workspace reset
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 workspace:
 *                   type: string
 *                 userCount:
 *                   type: integer
 */
router.post("/reset", (req, res) => {
  resetData(req.workspace);
  setTiming(req.workspace, null);
  setSessionTtl(req.workspace, null);
  clearMail(req.workspace);
  res.json({
    message: "Workspace reset to the sample users.",
    workspace: req.workspace,
    userCount: getData(req.workspace).users.length,
  });
});

/**
 * @swagger
 * /test/seed:
 *   post:
 *     summary: Replace the current workspace's users
 *     description: >
 *       Starts from the protected users only (admin and srinivasaimandi), or from all
 *       sample users when keepSampleUsers is true, then adds the given users with new ids,
 *       then `generate` made-up users (the same ones every time; password Password1!).
 *       Every user is validated like POST /users; if any is invalid nothing changes.
 *     tags: [Test support]
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               keepSampleUsers:
 *                 type: boolean
 *                 default: false
 *               users:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/NewUser'
 *               generate:
 *                 type: integer
 *                 minimum: 0
 *                 maximum: 200
 *                 default: 0
 *                 description: How many made-up users to add, e.g. to have pages to walk through
 *     responses:
 *       201:
 *         description: Workspace seeded; returns all its users (without passwords)
 *       400:
 *         description: users is not an array, or a user is invalid or a duplicate
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.post("/seed", (req, res) => {
  const body = req.body || {};
  const newUsers = body.users === undefined ? [] : body.users;
  if (!Array.isArray(newUsers)) {
    return res.status(400).json({ message: "users must be an array" });
  }
  const generate = body.generate === undefined ? 0 : body.generate;
  if (!Number.isInteger(generate) || generate < 0 || generate > MAX_GENERATED) {
    return res
      .status(400)
      .json({ field: "generate", message: `generate must be a whole number from 0 to ${MAX_GENERATED}` });
  }
  const sample = seedUsers();
  const startUsers = body.keepSampleUsers === true
    ? sample
    : sample.filter((user) => PROTECTED_USER_IDS.includes(user.id));
  // Ids continue after the sample users, so they are the same on every run
  const data = { users: startUsers, lastUserId: maxUserId(sample) };

  for (const userData of [...newUsers, ...generateUsers(generate, [...startUsers, ...newUsers])]) {
    const fields = pickUserUpdates(userData);
    const user = new User({ ...fields, id: nextUserId(data) });
    const error = validateNewUser(data.users, user);
    if (error) {
      return res.status(400).json(error);
    }
    data.users.push(user);
  }
  saveData(req.workspace, data);
  res.status(201).json({
    workspace: req.workspace,
    users: data.users.map(User.toPublic),
  });
});

function timingResponse(workspace) {
  const saved = getTiming(workspace) || { delay: null, chaos: 0 };
  return { workspace, delay: describeDelay(saved.delay), chaos: saved.chaos };
}

/**
 * @swagger
 * /test/timing:
 *   get:
 *     summary: The workspace's saved delay and chaos settings
 *     tags: [Test support]
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     responses:
 *       200:
 *         description: The saved settings
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TimingSettings'
 */
router.get("/timing", (req, res) => {
  res.json(timingResponse(req.workspace));
});

/**
 * @swagger
 * /test/timing:
 *   put:
 *     summary: Slow down or break every API call in this workspace
 *     description: >
 *       Saves a delay and a chaos rate for the workspace. They then apply to every REST and
 *       GraphQL call made with an API key for this workspace, including the web UI's own calls,
 *       until changed or until POST /test/reset. They never apply to /test/* endpoints.
 *       A request's own x-delay / x-chaos header (or ?delay= / ?chaos=) takes precedence.
 *       Both fields replace what was saved; a missing field means off.
 *     tags: [Test support]
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               delay:
 *                 oneOf:
 *                   - type: integer
 *                   - type: string
 *                 nullable: true
 *                 example: 500-3000
 *                 description: Milliseconds (0-30000), or a range "min-max" for a random delay. null or 0 for none
 *               chaos:
 *                 oneOf:
 *                   - type: number
 *                   - type: boolean
 *                   - type: string
 *                 nullable: true
 *                 example: 0.2
 *                 description: Rate from 0 to 1, true or "on" (0.2), false or "off" (0)
 *     responses:
 *       200:
 *         description: Saved
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TimingSettings'
 *       400:
 *         description: Invalid delay or chaos
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.put("/timing", (req, res) => {
  const body = req.body || {};
  const delay = parseDelay(body.delay);
  if (delay.error) return res.status(400).json(delay.error);
  const chaos = parseChaos(body.chaos);
  if (chaos.error) return res.status(400).json(chaos.error);
  const off = delay.value === null && chaos.value === 0;
  setTiming(req.workspace, off ? null : { delay: delay.value, chaos: chaos.value });
  res.json(timingResponse(req.workspace));
});

// ---------- Session length ----------

const MAX_SESSION_TTL_SECONDS = 365 * 24 * 60 * 60;

function sessionResponse(workspace) {
  return {
    workspace,
    ttlSeconds: getSessionTtl(workspace),
    defaultTtlSeconds: SESSION_TTL_SECONDS,
    rememberMeTtlSeconds: REMEMBER_ME_TTL_SECONDS,
  };
}

/**
 * @swagger
 * /test/session:
 *   get:
 *     summary: How long sign-ins to this workspace last
 *     description: ttlSeconds is null when the server defaults apply.
 *     tags: [Test support]
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     responses:
 *       200:
 *         description: The setting and the server defaults
 */
router.get("/session", (req, res) => {
  res.json(sessionResponse(req.workspace));
});

/**
 * @swagger
 * /test/session:
 *   put:
 *     summary: Make sign-ins to this workspace expire sooner (or later)
 *     description: >
 *       Every later POST /login to this workspace (with or without rememberMe) gets a session
 *       of ttlSeconds, so a test can watch a session expire, e.g. {"ttlSeconds": 10}.
 *       Sessions already signed in keep their time. null goes back to the server defaults;
 *       so does POST /test/reset.
 *     tags: [Test support]
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ttlSeconds:
 *                 type: integer
 *                 nullable: true
 *                 minimum: 1
 *                 example: 10
 *     responses:
 *       200:
 *         description: Saved
 *       400:
 *         description: ttlSeconds is not a whole number of seconds in range
 */
router.put("/session", (req, res) => {
  const ttl = (req.body || {}).ttlSeconds;
  if (ttl !== null && ttl !== undefined && (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_SESSION_TTL_SECONDS)) {
    return res.status(400).json({
      field: "ttlSeconds",
      message: `ttlSeconds must be a whole number from 1 to ${MAX_SESSION_TTL_SECONDS}, or null`,
    });
  }
  setSessionTtl(req.workspace, ttl === undefined ? null : ttl);
  res.json(sessionResponse(req.workspace));
});

module.exports = router;
