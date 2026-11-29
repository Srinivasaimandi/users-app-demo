/**
 * @author: srinivasaimandi
 *
 * The fake email inbox (utils/mailbox.js). Public like a real inbox would be
 * to its owner: the workspace name, a random id, is what keeps it private.
 * The /mail page shows the same messages.
 */

const express = require("express");
const { resolveWorkspace } = require("../middleware/workspace");
const { listMail, openMail, clearMail } = require("../utils/mailbox");

const router = express.Router();

// x-workspace header, else the signed-in session's workspace, else "default"
function workspaceOf(req, res) {
  const { workspace, error } = resolveWorkspace(req);
  if (error) {
    res.status(400).json({ message: error });
    return null;
  }
  res.setHeader("x-workspace", workspace);
  return workspace;
}

/**
 * @swagger
 * /mail:
 *   get:
 *     summary: Read the workspace's inbox
 *     description: >
 *       Public. Every email the app sent in this workspace (password reset links, sign-in codes),
 *       newest first, at most 50. The workspace is the x-workspace header, else the signed-in
 *       session's, else "default". `link` and `code` hold the useful part of each email, so a
 *       test doesn't have to parse the text.
 *     tags: [Mail]
 *     security: []
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *         description: Only mail to this address (ignoring case)
 *     responses:
 *       200:
 *         description: The messages (possibly none)
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Mail'
 */
router.get("/mail", (req, res) => {
  const workspace = workspaceOf(req, res);
  if (!workspace) return;
  const { to } = req.query;
  if (to !== undefined && typeof to !== "string") {
    return res.status(400).json({ field: "to", message: "Query parameter to must be a single value" });
  }
  res.json(listMail(workspace, { to }));
});

/**
 * @swagger
 * /mail/{id}:
 *   get:
 *     summary: Open one email (marks it read)
 *     tags: [Mail]
 *     security: []
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: The message
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Mail'
 *       404:
 *         description: No such message in this workspace
 */
router.get("/mail/:id", (req, res) => {
  const workspace = workspaceOf(req, res);
  if (!workspace) return;
  const message = openMail(workspace, req.params.id);
  if (!message) {
    return res.status(404).json({ message: "Message not found" });
  }
  res.json(message);
});

/**
 * @swagger
 * /mail:
 *   delete:
 *     summary: Empty the workspace's inbox
 *     tags: [Mail]
 *     security: []
 *     parameters:
 *       - $ref: '#/components/parameters/Workspace'
 *     responses:
 *       204:
 *         description: Emptied
 */
router.delete("/mail", (req, res) => {
  const workspace = workspaceOf(req, res);
  if (!workspace) return;
  clearMail(workspace);
  res.status(204).send();
});

module.exports = router;
