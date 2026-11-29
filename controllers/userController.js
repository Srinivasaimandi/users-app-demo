/**
 * @author: srinivasaimandi
 */

const { getData, saveData, resetData } = require("../utils/dataUtils");
const User = require("../models/User");
const { parseQuery, queryUsers } = require("../public/scripts/userQuery");
const { usersToCsv, csvToUsers } = require("../utils/csv");
const {
  PROTECTED_USER_IDS,
  validateNewUser,
  validateUserUpdate,
  pickUserUpdates,
  parseUserId,
  nextUserId,
} = require("../utils/userValidation");

/**
 * Lists users, optionally filtered, sorted and paged
 * (?q=&role=&status=&country=&sort=&page=&limit=; see public/scripts/userQuery.js).
 * The body is always an array of users. X-Total-Count is the number of
 * matches before paging; paged requests also get X-Page, X-Limit and X-Total-Pages.
 */
exports.getAllUsers = (req, res) => {
  try {
    const { query, error } = parseQuery(req.query);
    if (error) {
      return res.status(400).json(error);
    }
    const data = getData(req.workspace);
    const result = queryUsers(data.users, query);
    res.setHeader("X-Total-Count", String(result.total));
    if (result.limit !== null) {
      res.setHeader("X-Page", String(result.page));
      res.setHeader("X-Limit", String(result.limit));
      res.setHeader("X-Total-Pages", String(result.totalPages));
    }
    if (result.users.length > 0) {
      res.status(200).json(result.users.map(User.toPublic));
    } else {
      // No Content: no users, nothing matches, or a page past the end
      res.status(204).json([]);
    }
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed to fetch users.", error: error.message });
  }
};

exports.searchUsers = (req, res) => {
  try {
    const data = getData(req.workspace);
    const { name, email } = req.query;
    // ?name=a&name=b arrives as an array; only a single value is supported
    for (const [param, value] of Object.entries({ name, email })) {
      if (value !== undefined && typeof value !== "string") {
        return res
          .status(400)
          .json({ message: `Query parameter ${param} must be a single value` });
      }
    }
    let results = data.users;

    if (name) {
      results = results.filter((user) =>
        user.name.toLowerCase().includes(name.toLowerCase())
      );
    }
    if (email) {
      results = results.filter((user) =>
        user.email.toLowerCase().includes(email.toLowerCase())
      );
    }

    if (results.length > 0) {
      res.status(200).json(results.map(User.toPublic));
    } else {
      // No Content
      res.status(204).json([]);
    }
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed to search users.", error: error.message });
  }
};

// Whether a username is free; exceptId skips the user being edited
exports.usernameAvailable = (req, res) => {
  const { username, exceptId } = req.query;
  if (typeof username !== "string" || username.trim() === "") {
    return res.status(400).json({ field: "username", message: "Query parameter username is required" });
  }
  if (exceptId !== undefined && (typeof exceptId !== "string" || !/^\d+$/.test(exceptId))) {
    return res.status(400).json({ field: "exceptId", message: "exceptId must be a user id" });
  }
  const skip = exceptId === undefined ? null : Number(exceptId);
  const name = username.trim();
  const taken = getData(req.workspace).users.some((user) => user.username === name && user.id !== skip);
  res.json({ username: name, available: !taken });
};

exports.getUserCount = (req, res) => {
  try {
    const data = getData(req.workspace);
    res.status(200).json({ count: data.users.length });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed to get user count.", error: error.message });
  }
};

exports.getUserById = (req, res) => {
  try {
    const data = getData(req.workspace);
    const userId = parseUserId(req.params.id);
    const user = data.users.find((user) => user.id === userId);

    if (user) {
      res.status(200).json(User.toPublic(user));
    } else {
      res.status(404).json({ message: "User not found" });
    }
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed to fetch user.", error: error.message });
  }
};

exports.createUser = (req, res) => {
  const data = getData(req.workspace);
  const newUserData = pickUserUpdates(req.body);
  const newUser = new User({ ...newUserData, id: nextUserId(data) });
  const error = validateNewUser(data.users, newUser);
  if (error) {
    return res.status(400).json(error);
  }
  data.users.push(newUser);
  saveData(req.workspace, data);
  return res.status(201).json(User.toPublic(newUser));
};

exports.bulkAddUsers = (req, res) => {
  const data = getData(req.workspace);
  const newUsersData = req.body;
  if (!Array.isArray(newUsersData)) {
    return res
      .status(400)
      .json({ message: "Request body must be an array of users" });
  }
  const newUsers = [];
  for (const userData of newUsersData) {
    const fields = pickUserUpdates(userData);
    const user = new User({ ...fields, id: nextUserId(data) });
    // Users already pushed in this batch count as existing, so duplicates
    // within the batch are rejected too. Nothing is saved unless all pass.
    const error = validateNewUser(data.users, user);
    if (error) {
      return res.status(400).json(error);
    }
    data.users.push(user);
    newUsers.push(user);
  }
  saveData(req.workspace, data);
  res.status(201).json(newUsers.map(User.toPublic));
};

exports.updateUser = (req, res) => {
  const data = getData(req.workspace);
  const userId = parseUserId(req.params.id);
  const userIndex = data.users.findIndex((user) => user.id === userId);

  if (PROTECTED_USER_IDS.includes(userId)) {
    return res
      .status(403)
      .json({ message: `User with id ${userId} is restricted from editing` });
  }
  if (userIndex === -1) {
    return res.status(404).json({ message: "User not found" });
  }
  const updates = pickUserUpdates(req.body);
  const error = validateUserUpdate(data.users, userId, updates);
  if (error) {
    return res.status(400).json(error);
  }
  const updatedUser = { ...data.users[userIndex], ...updates };
  data.users[userIndex] = updatedUser;
  saveData(req.workspace, data);
  res.status(200).json(User.toPublic(updatedUser));
};

exports.deleteUser = (req, res) => {
  const data = getData(req.workspace);
  const userId = parseUserId(req.params.id);
  const userIndex = data.users.findIndex((user) => user.id === userId);

  if (PROTECTED_USER_IDS.includes(userId)) {
    return res
      .status(403)
      .json({ message: `User with id ${userId} is restricted from deleting` });
  } else if (userIndex === -1) {
    return res.status(404).json({ message: "User not found" });
  } else {
    data.users.splice(userIndex, 1);
    saveData(req.workspace, data);
    return res.status(204).send();
  }
};

exports.resetData = (req, res) => {
  try {
    resetData(req.workspace);
    res.status(200).json({ message: "Data has been reset from backup.", workspace: req.workspace });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Failed to reset data.", error: error.message });
  }
};

// ---------- Bulk delete ----------

/**
 * Deletes several users at once. Body: { ids: [1, 2] }.
 * All or nothing: if any id is protected or missing, nothing is deleted.
 */
exports.bulkDeleteUsers = (req, res) => {
  const ids = req.body && req.body.ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res
      .status(400)
      .json({ field: "ids", message: "ids must be a non-empty array of user ids" });
  }
  if (!ids.every((id) => Number.isInteger(id) && id >= 0)) {
    return res
      .status(400)
      .json({ field: "ids", message: "Every id must be a whole number" });
  }
  const uniqueIds = [...new Set(ids)];
  const protectedIds = uniqueIds.filter((id) => PROTECTED_USER_IDS.includes(id));
  if (protectedIds.length) {
    return res.status(403).json({
      field: "ids",
      message: `User${protectedIds.length > 1 ? "s" : ""} with id ${protectedIds.join(", ")} ${protectedIds.length > 1 ? "are" : "is"} restricted from deleting`,
    });
  }
  const data = getData(req.workspace);
  const missingIds = uniqueIds.filter((id) => !data.users.some((user) => user.id === id));
  if (missingIds.length) {
    return res.status(404).json({
      field: "ids",
      message: `User${missingIds.length > 1 ? "s" : ""} not found: ${missingIds.join(", ")}`,
    });
  }
  data.users = data.users.filter((user) => !uniqueIds.includes(user.id));
  saveData(req.workspace, data);
  res.status(200).json({ deleted: uniqueIds, count: uniqueIds.length });
};

// ---------- CSV export / import ----------

// "3,5,9" -> [3, 5, 9]; null if not given; undefined if malformed
function parseIdList(value) {
  if (value === undefined) return null;
  if (typeof value !== "string" || !/^\s*\d+(\s*,\s*\d+)*\s*$/.test(value)) return undefined;
  return value.split(",").map((id) => Number(id.trim()));
}

/**
 * Downloads users as a CSV file. Takes the same filters and sort as
 * GET /users, plus ids=1,2,3 to export only those users.
 */
exports.exportUsers = (req, res) => {
  const { query, error } = parseQuery(req.query);
  if (error) {
    return res.status(400).json(error);
  }
  const ids = parseIdList(req.query.ids);
  if (ids === undefined) {
    return res
      .status(400)
      .json({ field: "ids", message: "ids must be a comma-separated list of user ids, e.g. ids=1,2,3" });
  }
  const data = getData(req.workspace);
  const users = ids ? data.users.filter((user) => ids.includes(user.id)) : data.users;
  const result = queryUsers(users, query);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="users.csv"');
  res.setHeader("X-Total-Count", String(result.users.length));
  res.status(200).send(usersToCsv(result.users));
};

/**
 * Adds users from a CSV file sent as the request body (Content-Type: text/csv).
 * All or nothing: every row is checked like POST /users, and if any row
 * fails, nothing is added and every failing row is listed.
 */
exports.importUsers = (req, res) => {
  if (typeof req.body !== "string") {
    return res
      .status(415)
      .json({ field: null, message: "Send the CSV file as the request body with Content-Type: text/csv" });
  }
  const { rows, error } = csvToUsers(req.body);
  if (error) {
    return res.status(400).json(error);
  }
  const data = getData(req.workspace);
  const added = [];
  const errors = [];
  for (const { row, user: fields, error: rowError } of rows) {
    if (rowError) {
      errors.push({ row, ...rowError });
      continue;
    }
    const user = new User({ ...pickUserUpdates(fields), id: nextUserId(data) });
    // Rows already accepted count as existing, so duplicates inside the file are caught
    const validationError = validateNewUser(data.users, user);
    if (validationError) {
      errors.push({ row, ...validationError });
      continue;
    }
    data.users.push(user);
    added.push(user);
  }
  if (errors.length) {
    return res.status(400).json({
      field: null,
      message: `${errors.length} row${errors.length > 1 ? "s have" : " has"} errors; no users were imported`,
      errors,
    });
  }
  saveData(req.workspace, data);
  res.status(201).json({ imported: added.length, users: added.map(User.toPublic) });
};
