/**
 * @author: srinivasaimandi
 */

const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');

/**
 * @swagger
 * /users:
 *   get:
 *     summary: List users, optionally filtered, sorted and paged
 *     description: >
 *       Without parameters, returns every user in id order. The body is always an array;
 *       X-Total-Count gives the number of matching users before paging. Sending page or
 *       limit turns paging on (the other defaults to page 1 / limit 10) and adds the
 *       X-Page, X-Limit and X-Total-Pages headers. Text sorts ignore case; empty values
 *       (no role, no country) always sort last; ties keep id order.
 *     tags: [Users]
 *     parameters:
 *       - $ref: '#/components/parameters/ListQ'
 *       - $ref: '#/components/parameters/ListRole'
 *       - $ref: '#/components/parameters/ListStatus'
 *       - $ref: '#/components/parameters/ListCountry'
 *       - $ref: '#/components/parameters/ListSort'
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *         description: Page number, from 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *         description: Users per page (default 10 when paging)
 *     responses:
 *       200:
 *         description: The matching users (this page only, when paged)
 *         headers:
 *           X-Total-Count:
 *             schema:
 *               type: integer
 *             description: Matching users before paging
 *           X-Page:
 *             schema:
 *               type: integer
 *           X-Limit:
 *             schema:
 *               type: integer
 *           X-Total-Pages:
 *             schema:
 *               type: integer
 *       204:
 *         description: No users match, or the page is past the end
 *       400:
 *         description: Invalid parameter (field names it)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.get('/', userController.getAllUsers);

/**
 * @swagger
 * /users:
 *   post:
 *     summary: Create a new user
 *     tags: [Users]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/NewUser'
 *     responses:
 *       201:
 *         description: User created (the password is not included in the response)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       400:
 *         description: Missing field, invalid email or profile field, or duplicate email/username (emails compare case-insensitively)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.post('/', userController.createUser);

/**
 * @swagger
 * /users/search:
 *   get:
 *     summary: Search users by name or email
 *     tags: [Users]
 *     parameters:
 *       - in: query
 *         name: name
 *         schema:
 *           type: string
 *         description: Name to search for
 *       - in: query
 *         name: email
 *         schema:
 *           type: string
 *         description: Email to search for
 *     responses:
 *       200:
 *         description: List of matching users
 *       204:
 *         description: No users match
 *       400:
 *         description: A query parameter was given more than once
 */
router.get('/search', userController.searchUsers);

/**
 * @swagger
 * /users/username-available:
 *   get:
 *     summary: Check whether a username is free
 *     description: >
 *       The Add/Edit form calls this as you type a username. Usernames match exactly
 *       (case-sensitive), as when saving.
 *     tags: [Users]
 *     parameters:
 *       - in: query
 *         name: username
 *         required: true
 *         schema:
 *           type: string
 *         example: johndoe
 *       - in: query
 *         name: exceptId
 *         schema:
 *           type: integer
 *         description: Ignore this user (the one being edited)
 *     responses:
 *       200:
 *         description: Whether the username is free
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 username:
 *                   type: string
 *                 available:
 *                   type: boolean
 *       400:
 *         description: username missing or repeated, or exceptId not a whole number
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.get('/username-available', userController.usernameAvailable);

/**
 * @swagger
 * /users/count:
 *   get:
 *     summary: Get user count
 *     tags: [Users]
 *     responses:
 *       200:
 *         description: Number of users
 */
router.get('/count', userController.getUserCount);

/**
 * @swagger
 * /users/reset-data:
 *   put:
 *     summary: Reset user data from backup
 *     tags: [Users]
 *     description: Overwrites data.json with data-backup.json.
 *     responses:
 *       200:
 *         description: Data has been reset from backup and cache cleared.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       500:
 *         description: Failed to reset data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 error:
 *                   type: string
 */
router.put('/reset-data', userController.resetData);

/**
 * @swagger
 * /users/bulk:
 *   post:
 *     summary: Bulk add users
 *     tags: [Users]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: array
 *             items:
 *               $ref: '#/components/schemas/NewUser'
 *     responses:
 *       201:
 *         description: Users created (passwords are not included in the response)
 *       400:
 *         description: Body is not an array, or a user is invalid or a duplicate. Nothing is saved if any user fails.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 */
router.post('/bulk', userController.bulkAddUsers);

/**
 * @swagger
 * /users/bulk-delete:
 *   post:
 *     summary: Delete several users
 *     description: All or nothing. If any id is protected or doesn't exist, no user is deleted.
 *     tags: [Users]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [ids]
 *             properties:
 *               ids:
 *                 type: array
 *                 items:
 *                   type: integer
 *                 example: [4, 5]
 *     responses:
 *       200:
 *         description: Users deleted
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 deleted:
 *                   type: array
 *                   items:
 *                     type: integer
 *                 count:
 *                   type: integer
 *       400:
 *         description: ids is missing, empty or not all whole numbers
 *       403:
 *         description: An id is a protected user (admin, id 0, and srinivasaimandi, id 3)
 *       404:
 *         description: An id doesn't exist; the message lists them
 */
router.post('/bulk-delete', userController.bulkDeleteUsers);

/**
 * @swagger
 * /users/export:
 *   get:
 *     summary: Download users as a CSV file
 *     description: >
 *       Same filters and sort as GET /users. Columns: id, name, email, username, role, country,
 *       status, skills (separated by ";"), dateOfBirth, experience, bio. Passwords and avatars
 *       are not exported. Values starting with =, +, - or @ get a ' in front so spreadsheet
 *       apps don't run them as formulas.
 *     tags: [Users]
 *     parameters:
 *       - $ref: '#/components/parameters/ListQ'
 *       - $ref: '#/components/parameters/ListRole'
 *       - $ref: '#/components/parameters/ListStatus'
 *       - $ref: '#/components/parameters/ListCountry'
 *       - $ref: '#/components/parameters/ListSort'
 *       - in: query
 *         name: ids
 *         schema:
 *           type: string
 *         example: 1,2,4
 *         description: Only these users
 *     responses:
 *       200:
 *         description: CSV file (Content-Disposition attachment; filename users.csv)
 *         content:
 *           text/csv:
 *             schema:
 *               type: string
 *       400:
 *         description: Invalid parameter
 */
router.get('/export', userController.exportUsers);

/**
 * @swagger
 * /users/import:
 *   post:
 *     summary: Add users from a CSV file
 *     description: >
 *       Send the file as the body with Content-Type text/csv. The header row needs name, email,
 *       username and password; role, country, status, skills (separated by ";"), dateOfBirth,
 *       experience and bio are optional, and an id column is ignored. Each row is checked like
 *       POST /users. All or nothing: if any row fails, no user is added and every failing row is
 *       listed (row 1 is the header). At most 500 users per file.
 *     tags: [Users]
 *     requestBody:
 *       required: true
 *       content:
 *         text/csv:
 *           schema:
 *             type: string
 *             example: "name,email,username,password,role\nAnn Lee,ann@example.com,annlee,secret1,developer\n"
 *     responses:
 *       201:
 *         description: Users added
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 imported:
 *                   type: integer
 *                 users:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/User'
 *       400:
 *         description: The file can't be read, or rows have errors (listed in errors)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ImportError'
 *       415:
 *         description: The body wasn't sent as text/csv
 */
router.post(
  '/import',
  express.text({ type: ['text/csv', 'text/plain', 'application/csv'], limit: '1mb' }),
  userController.importUsers
);

/**
 * @swagger
 * /users/{id}:
 *   get:
 *     summary: Get user by ID
 *     tags: [Users]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: User ID
 *     responses:
 *       200:
 *         description: User found
 *       404:
 *         description: User not found
 */
router.get('/:id', userController.getUserById);

/**
 * @swagger
 * /users/{id}:
 *   put:
 *     summary: Update a user
 *     tags: [Users]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: User ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UserUpdate'
 *     responses:
 *       200:
 *         description: User updated (the password is not included in the response)
 *       400:
 *         description: Empty field, invalid email or profile field, or email/username already used by another user
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 *       403:
 *         description: User is protected from editing (admin, id 0, and srinivasaimandi, id 3)
 *       404:
 *         description: User not found
 */
router.put('/:id', userController.updateUser);

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     summary: Delete a user
 *     tags: [Users]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: User ID
 *     responses:
 *       204:
 *         description: User deleted
 *       403:
 *         description: User is protected from deleting (admin, id 0, and srinivasaimandi, id 3)
 *       404:
 *         description: User not found
 */
router.delete('/:id', userController.deleteUser);

module.exports = router;