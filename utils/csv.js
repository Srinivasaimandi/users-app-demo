/**
 * @author: srinivasaimandi
 *
 * CSV export and import of users (RFC 4180: comma separated, fields with
 * commas, quotes or line breaks in double quotes, "" for a quote inside).
 *
 * Skills are one cell separated by ";". Passwords are never exported, and
 * avatars are left out because they are too big for a spreadsheet cell.
 */

const { PROFILE_DEFAULTS } = require("../public/scripts/userOptions");

const EXPORT_COLUMNS = ["id", "name", "email", "username", "role", "country", "status", "skills", "dateOfBirth", "experience", "bio"];
// Columns an import may have; id is accepted (so an export can be edited and
// imported) but ignored, because new users always get new ids
const IMPORT_COLUMNS = ["id", "name", "email", "username", "password", "role", "country", "status", "skills", "dateOfBirth", "experience", "bio"];
const REQUIRED_IMPORT_COLUMNS = ["name", "email", "username", "password"];
const MAX_IMPORT_ROWS = 500;
const SKILL_SEPARATOR = ";";

// A cell starting with one of these is run as a formula by spreadsheet apps,
// so exports put a ' in front, and imports take it off again
const FORMULA_START = /^[=+\-@\t\r]/;

function escapeCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Users -> CSV text with a header row (CRLF line endings). */
function usersToCsv(users) {
  const lines = [EXPORT_COLUMNS.join(",")];
  for (const user of users) {
    const cells = EXPORT_COLUMNS.map((column) => {
      if (column === "skills") return (user.skills || []).join(SKILL_SEPARATOR);
      if (column === "status") return user.status || PROFILE_DEFAULTS.status;
      return user[column];
    });
    lines.push(cells.map(escapeCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * CSV text -> list of records (arrays of strings). Blank lines are skipped.
 * Throws an Error for a quote that is never closed.
 */
function parseCsv(text) {
  const records = [];
  let record = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const input = text.replace(/^﻿/, ""); // byte order mark from Excel

  const endField = () => {
    record.push(field);
    field = "";
  };
  const endRecord = () => {
    endField();
    if (!(record.length === 1 && record[0] === "")) records.push(record);
    record = [];
  };

  while (i < input.length) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        field += '"';
        i += 2;
        continue;
      }
      if (ch === '"') quoted = false;
      else field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") endField();
    else if (ch === "\n") endRecord();
    else if (ch === "\r") {
      if (input[i + 1] === "\n") i++;
      endRecord();
    } else field += ch;
    i++;
  }
  if (quoted) throw new Error("The file has a quoted value that is never closed");
  if (field !== "" || record.length > 0) endRecord();
  return records;
}

function cellValue(text) {
  const value = text.trim();
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

// One CSV row -> the fields for a new user; empty cells are left out so they get defaults
function rowToUser(header, cells) {
  const user = {};
  header.forEach((column, index) => {
    if (column === "id") return;
    const value = cellValue(cells[index] || "");
    if (value === "") return;
    if (column === "skills") {
      user.skills = value.split(SKILL_SEPARATOR).map((skill) => skill.trim()).filter(Boolean);
    } else if (column === "experience") {
      // "abc" or "2.5" stay as they are so validation can say what's wrong
      user.experience = /^-?\d+$/.test(value) ? Number(value) : value;
    } else {
      user[column] = value;
    }
  });
  return user;
}

/**
 * Reads users from CSV text.
 * Returns { rows: [{ row, user }] } or { error: { field, message } } when the
 * file as a whole can't be used. `row` is the line number as a spreadsheet
 * shows it: the header is row 1, the first user row 2.
 */
function csvToUsers(text) {
  let records;
  try {
    records = parseCsv(text);
  } catch (error) {
    return { error: { field: null, message: error.message } };
  }
  if (records.length === 0) {
    return { error: { field: null, message: "The file is empty" } };
  }
  const header = records[0].map((column) => column.trim());
  const unknown = header.find((column) => !IMPORT_COLUMNS.includes(column));
  if (unknown !== undefined) {
    return {
      error: { field: null, message: `Unknown column "${unknown}". Columns can be: ${IMPORT_COLUMNS.join(", ")}` },
    };
  }
  const duplicate = header.find((column, index) => header.indexOf(column) !== index);
  if (duplicate) {
    return { error: { field: null, message: `Column "${duplicate}" appears more than once` } };
  }
  const missing = REQUIRED_IMPORT_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length) {
    return { error: { field: null, message: `Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}` } };
  }
  const dataRows = records.slice(1);
  if (dataRows.length === 0) {
    return { error: { field: null, message: "The file has a header row but no users" } };
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return { error: { field: null, message: `A file can have at most ${MAX_IMPORT_ROWS} users` } };
  }
  return {
    rows: dataRows.map((cells, index) => {
      const row = index + 2;
      // Usually a comma inside a value that should have been quoted
      if (cells.length > header.length) {
        return {
          row,
          error: { field: null, message: `Row has ${cells.length} values but the header has ${header.length} columns` },
        };
      }
      return { row, user: rowToUser(header, cells) };
    }),
  };
}

module.exports = {
  EXPORT_COLUMNS,
  IMPORT_COLUMNS,
  REQUIRED_IMPORT_COLUMNS,
  MAX_IMPORT_ROWS,
  usersToCsv,
  parseCsv,
  csvToUsers,
};
