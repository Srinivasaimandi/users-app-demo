/**
 * @author: srinivasaimandi
 *
 * Endpoints for setting up test data through the API, so a test can arrange
 * exactly the users it needs and then check them in the UI.
 * They act only on the caller's workspace.
 */

const express = require("express");
const User = require("../models/User");
const { getData, saveData, resetData, seedUsers, maxUserId } = require("../utils/dataUtils");
const {
  PROTECTED_USER_IDS,
  validateNewUser,
  pickUserUpdates,
  nextUserId,
} = require("../utils/userValidation");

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
 *       sample users when keepSampleUsers is true, then adds the given users with new ids.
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
 *                   type: object
 *                   required: [name, email, username, password]
 *                   properties:
 *                     name:
 *                       type: string
 *                     email:
 *                       type: string
 *                     username:
 *                       type: string
 *                     password:
 *                       type: string
 *     responses:
 *       201:
 *         description: Workspace seeded; returns all its users (without passwords)
 *       400:
 *         description: users is not an array, or a user is invalid or a duplicate
 */
router.post("/seed", (req, res) => {
  const body = req.body || {};
  const newUsers = body.users === undefined ? [] : body.users;
  if (!Array.isArray(newUsers)) {
    return res.status(400).json({ message: "users must be an array" });
  }
  const sample = seedUsers();
  const startUsers = body.keepSampleUsers === true
    ? sample
    : sample.filter((user) => PROTECTED_USER_IDS.includes(user.id));
  // Ids continue after the sample users, so they are the same on every run
  const data = { users: startUsers, lastUserId: maxUserId(sample) };

  for (const userData of newUsers) {
    const fields = pickUserUpdates(userData);
    const user = new User({ id: nextUserId(data), ...fields });
    const error = validateNewUser(data.users, user);
    if (error) {
      return res.status(400).json({ message: error });
    }
    data.users.push(user);
  }
  saveData(req.workspace, data);
  res.status(201).json({
    workspace: req.workspace,
    users: data.users.map(User.toPublic),
  });
});

module.exports = router;
