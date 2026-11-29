/**
 * @author: srinivasaimandi
 */

const express = require("express");
const crypto = require("crypto");
const { getData, seedUsers, newWorkspaceName, isValidWorkspaceName } = require("../utils/dataUtils");
const { addApiKey, revokeApiKey } = require("../middleware/auth");
const { INVALID_WORKSPACE_MESSAGE } = require("../middleware/workspace");

const router = express.Router();

/**
 * @swagger
 * /login:
 *   post:
 *     summary: User login
 *     description: >
 *       Returns an API key and the workspace (private copy of the users) it works on.
 *       Send an x-workspace header to sign in to that workspace, for example to log in
 *       as a user you created there. Without it, you get a new workspace with the sample users.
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
 *     responses:
 *       200:
 *         description: Login successful, returns an API key valid for 24 hours
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 apiKey:
 *                   type: string
 *                 workspace:
 *                   type: string
 *       400:
 *         description: Invalid x-workspace header
 *       401:
 *         description: Invalid credentials
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 */
router.post("/login", (req, res) => {
  const { username, password } = req.body || {};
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
  if (user) {
    const workspace = requested !== undefined ? requested : newWorkspaceName();
    getData(workspace); // creates the workspace from the sample users
    const newApiKey = crypto.randomUUID();
    addApiKey(newApiKey, workspace);
    res.json({ apiKey: newApiKey, workspace });
  } else {
    res.status(401).json({ message: "Invalid credentials" });
  }
});

/**
 * @swagger
 * /logout:
 *   post:
 *     summary: User logout
 *     description: Revokes the API key sent in the x-api-key header, so it can no longer be used. The fixed automation key cannot be revoked.
 *     tags: [Auth]
 *     responses:
 *       204:
 *         description: Logged out (also returned if the key was already invalid or expired)
 */
router.post("/logout", (req, res) => {
  revokeApiKey(req.header("x-api-key"));
  res.status(204).send();
});

module.exports = router;
