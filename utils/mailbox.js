/**
 * @author: srinivasaimandi
 *
 * A fake email inbox, one per workspace, so tests can read the emails the app
 * "sends" (password reset links, sign-in codes) through GET /api/mail or the
 * /mail page. Nothing leaves the server. Kept in memory like everything else.
 */

const MAX_MESSAGES = 50; // per workspace; the oldest go first
const MAX_MAILBOXES = 1000;

// workspace -> messages, newest first
const mailboxes = new Map();
let lastId = 0;

/**
 * Delivers an email. link and code are the parts a test usually wants, also
 * written into the text. Returns the message.
 */
function sendMail(workspace, { to, subject, text, link = null, code = null }) {
  let box = mailboxes.get(workspace);
  if (!box) {
    if (mailboxes.size >= MAX_MAILBOXES) mailboxes.delete(mailboxes.keys().next().value);
    box = [];
    mailboxes.set(workspace, box);
  }
  const message = { id: `m${++lastId}`, to, subject, text, link, code, sentAt: new Date().toISOString(), read: false };
  box.unshift(message);
  box.length = Math.min(box.length, MAX_MESSAGES);
  return { ...message };
}

// Newest first; `to` keeps only mail to that address (ignoring case)
function listMail(workspace, { to } = {}) {
  const box = mailboxes.get(workspace) || [];
  const wanted = typeof to === "string" && to.trim() ? to.trim().toLowerCase() : null;
  return box.filter((message) => !wanted || message.to.toLowerCase() === wanted).map((message) => ({ ...message }));
}

// Opening a message marks it read
function openMail(workspace, id) {
  const message = (mailboxes.get(workspace) || []).find((m) => m.id === id);
  if (!message) return null;
  message.read = true;
  return { ...message };
}

function clearMail(workspace) {
  mailboxes.delete(workspace);
}

module.exports = { sendMail, listMail, openMail, clearMail, MAX_MESSAGES };
