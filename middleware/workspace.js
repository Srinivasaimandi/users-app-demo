/**
 * @author: srinivasaimandi
 */

const { workspaceForKey, apiKeyOf } = require("./auth");
const { DEFAULT_WORKSPACE, isValidWorkspaceName } = require("../utils/dataUtils");

const INVALID_WORKSPACE_MESSAGE =
    "Invalid x-workspace header: use 1-64 letters, digits, '-' or '_'";

/**
 * Which workspace (copy of the users) a request works on:
 *   1. the x-workspace header, if sent;
 *   2. otherwise the workspace the login key (header or session cookie) was issued for;
 *   3. otherwise (the fixed automation key) the shared "default" workspace.
 * Returns { workspace } or { error }.
 */
function resolveWorkspace(req) {
    const requested = req.header("x-workspace");
    if (requested !== undefined) {
        return isValidWorkspaceName(requested)
            ? { workspace: requested }
            : { error: INVALID_WORKSPACE_MESSAGE };
    }
    return { workspace: workspaceForKey(apiKeyOf(req)) || DEFAULT_WORKSPACE };
}

// Sets req.workspace for the routes after it; use after apiKeyAuth
function workspaceContext(req, res, next) {
    const { workspace, error } = resolveWorkspace(req);
    if (error) {
        return res.status(400).json({ message: error });
    }
    req.workspace = workspace;
    res.setHeader("x-workspace", workspace);
    next();
}

module.exports = { resolveWorkspace, workspaceContext, INVALID_WORKSPACE_MESSAGE };
