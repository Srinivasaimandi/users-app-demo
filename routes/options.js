/**
 * @author: srinivasaimandi
 *
 * Public lists of the choices the user profile fields accept. The Add/Edit
 * form searches countries through GET /countries as you type.
 */

const express = require("express");
const { searchCountries } = require("../utils/countries");
const { ROLES, STATUSES, SKILLS, LIMITS, dateOfBirthRange } = require("../public/scripts/userOptions");

const router = express.Router();

/**
 * @swagger
 * /countries:
 *   get:
 *     summary: Search countries
 *     description: >
 *       Public. Countries whose name contains q, or whose code equals q, ignoring case and
 *       accents; names starting with q come first. Without q, all countries. Use the code
 *       as a user's country.
 *     tags: [Options]
 *     security: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *         example: ind
 *     responses:
 *       200:
 *         description: Matching countries (possibly none)
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   code:
 *                     type: string
 *                     example: IN
 *                   name:
 *                     type: string
 *                     example: India
 *       400:
 *         description: q was given more than once
 */
router.get("/countries", (req, res) => {
  const { q } = req.query;
  if (q !== undefined && typeof q !== "string") {
    return res.status(400).json({ message: "Query parameter q must be a single value" });
  }
  res.json(searchCountries(q));
});

/**
 * @swagger
 * /options:
 *   get:
 *     summary: Choices and limits for the user profile fields
 *     description: Public. Roles, statuses and skills (value and label), plus the limits the server checks.
 *     tags: [Options]
 *     security: []
 *     responses:
 *       200:
 *         description: The choices and limits
 */
router.get("/options", (req, res) => {
  res.json({
    roles: ROLES,
    statuses: STATUSES,
    skills: SKILLS,
    limits: { ...LIMITS, dateOfBirth: dateOfBirthRange() },
  });
});

module.exports = router;
