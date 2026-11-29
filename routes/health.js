/**
 * @author: srinivasaimandi
 */

const express = require("express");
const { workspaceCount } = require("../utils/dataUtils");

const router = express.Router();

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Health check
 *     description: Public. Returns 200 once the server is ready, so CI can wait for it before running tests.
 *     tags: [Test support]
 *     security: []
 *     responses:
 *       200:
 *         description: Server is up
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: ok
 *                 uptimeSeconds:
 *                   type: integer
 *                 workspaces:
 *                   type: integer
 *                   description: Number of workspaces currently in memory
 */
router.get("/health", (req, res) => {
  res.json({
    status: "ok",
    uptimeSeconds: Math.round(process.uptime()),
    workspaces: workspaceCount(),
  });
});

module.exports = router;
