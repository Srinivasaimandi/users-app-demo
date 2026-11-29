/**
 * @author: srinivasaimandi
 *
 * User data, kept in memory per workspace.
 *
 * A workspace is a private copy of the users, created from the seed data in
 * data/data-backup.json the first time it is used. Separate workspaces let
 * tests run in parallel (and several people practise at once) without one
 * test's add, delete or reset affecting another.
 *
 * Nothing is written to disk: every workspace starts again from the seed
 * when the server restarts, just like login keys.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const SEED_PATH = path.join(__dirname, "../data/data-backup.json");

// Used by the fixed automation key when no x-workspace header is sent
const DEFAULT_WORKSPACE = "default";
// Letters, digits, "-" and "_"; long enough for a UUID
const WORKSPACE_NAME = /^[A-Za-z0-9_-]{1,64}$/;
// Workspaces nobody has used for this long are removed (same as a login key's lifetime)
const WORKSPACE_IDLE_MS = 24 * 60 * 60 * 1000;
// Upper bound so a client inventing names can't grow memory without limit
const MAX_WORKSPACES = 1000;

function maxUserId(users) {
  return users.reduce((max, user) => (user.id > max ? user.id : max), 0);
}

// lastUserId is the highest id ever handed out. It only goes up, so a
// deleted user's id is never given to someone new.
function withLastUserId(data) {
  data.lastUserId = Math.max(
    Number.isInteger(data.lastUserId) ? data.lastUserId : 0,
    maxUserId(data.users || [])
  );
  return data;
}

const seed = withLastUserId(JSON.parse(fs.readFileSync(SEED_PATH, "utf-8")));

function seedCopy() {
  return structuredClone(seed);
}

// name -> { data, lastUsed }
const workspaces = new Map();

function isValidWorkspaceName(name) {
  return typeof name === "string" && WORKSPACE_NAME.test(name);
}

function newWorkspaceName() {
  return crypto.randomUUID();
}

function removeIdleWorkspaces(now = Date.now()) {
  for (const [name, workspace] of workspaces) {
    if (name !== DEFAULT_WORKSPACE && now - workspace.lastUsed > WORKSPACE_IDLE_MS) {
      workspaces.delete(name);
    }
  }
}

function removeLeastRecentlyUsed() {
  let oldestName = null;
  let oldestTime = Infinity;
  for (const [name, workspace] of workspaces) {
    if (name !== DEFAULT_WORKSPACE && workspace.lastUsed < oldestTime) {
      oldestName = name;
      oldestTime = workspace.lastUsed;
    }
  }
  if (oldestName) workspaces.delete(oldestName);
}

// Returns the workspace, creating it from the seed data if it doesn't exist yet
function openWorkspace(name) {
  const now = Date.now();
  let workspace = workspaces.get(name);
  if (!workspace) {
    removeIdleWorkspaces(now);
    if (workspaces.size >= MAX_WORKSPACES) removeLeastRecentlyUsed();
    workspace = { data: seedCopy(), lastUsed: now };
    workspaces.set(name, workspace);
  }
  workspace.lastUsed = now;
  return workspace;
}

// Returns a copy: callers change it freely and only saveData() makes the
// changes stick, so a request that fails half way leaves nothing behind.
function getData(workspaceName) {
  return structuredClone(openWorkspace(workspaceName).data);
}

function saveData(workspaceName, data) {
  openWorkspace(workspaceName).data = withLastUserId(structuredClone(data));
}

function resetData(workspaceName) {
  openWorkspace(workspaceName).data = seedCopy();
}

// The seed users, for building a workspace from scratch
function seedUsers() {
  return seedCopy().users;
}

// Saved timing settings (delay, chaos) for a workspace; see middleware/timing.js.
// Reading doesn't create the workspace, so a request for a name that was
// never used gets no settings rather than a new empty workspace.
function getTiming(workspaceName) {
  const workspace = workspaces.get(workspaceName);
  return (workspace && workspace.timing) || null;
}

// null turns the settings off
function setTiming(workspaceName, timing) {
  openWorkspace(workspaceName).timing = timing;
}

// One user, without copying the whole workspace (sign-in checks run on every request).
// Opens the workspace like getData, so a long "remember me" session whose idle
// workspace was removed gets the seed users back rather than failing.
function findUser(workspaceName, id) {
  const user = openWorkspace(workspaceName).data.users.find((u) => u.id === id);
  return user ? structuredClone(user) : null;
}

// How long new sign-ins to a workspace last, in seconds (PUT /api/test/session);
// null means the server's default. Like timing, reading doesn't create the workspace.
function getSessionTtl(workspaceName) {
  const workspace = workspaces.get(workspaceName);
  return (workspace && workspace.sessionTtl) || null;
}

function setSessionTtl(workspaceName, seconds) {
  openWorkspace(workspaceName).sessionTtl = seconds;
}

function workspaceCount() {
  return workspaces.size;
}

module.exports = {
  DEFAULT_WORKSPACE,
  isValidWorkspaceName,
  newWorkspaceName,
  getData,
  saveData,
  resetData,
  seedUsers,
  workspaceCount,
  maxUserId,
  getTiming,
  setTiming,
  findUser,
  getSessionTtl,
  setSessionTtl,
};
