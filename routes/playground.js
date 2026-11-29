/**
 * @author: srinivasaimandi
 *
 * Server side of the Playground (public/playground/): pages that need the
 * server to behave in a particular way. All HTML, all public.
 *
 *   /playground/basic-auth      HTTP Basic Auth (practice / letmein)
 *   /playground/redirect/:n     n redirects (302) in a row, then the landing page
 *   /playground/moved           a permanent redirect (301) to the landing page
 *   /playground/status/:code    an HTML page with that status, e.g. 500
 */

const express = require("express");
const crypto = require("crypto");
const { renderPage, statusPage } = require("../utils/pages");

const router = express.Router();

const BASIC_AUTH = { username: "practice", password: "letmein" };
const MAX_REDIRECTS = 10;

const sendHtml = (res, status, html) => res.status(status).type("html").send(html);

// Compares without leaking where the first difference is
function sameText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function basicCredentials(req) {
  const match = /^Basic\s+(\S+)$/i.exec(req.header("authorization") || "");
  if (!match) return null;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  return colon < 0 ? null : { username: decoded.slice(0, colon), password: decoded.slice(colon + 1) };
}

router.get("/basic-auth", (req, res) => {
  const given = basicCredentials(req);
  if (given && sameText(given.username, BASIC_AUTH.username) && sameText(given.password, BASIC_AUTH.password)) {
    return sendHtml(
      res,
      200,
      renderPage({
        label: "Signed in",
        title: "Basic Auth worked",
        text: `You signed in as ${BASIC_AUTH.username} with HTTP Basic Auth.`,
        testid: "basic-auth-success",
      })
    );
  }
  // The header makes the browser show its own sign-in prompt
  res.setHeader("WWW-Authenticate", 'Basic realm="Users App Playground", charset="UTF-8"');
  sendHtml(
    res,
    401,
    renderPage({
      label: "401",
      title: "Sign in needed",
      text: "This page uses HTTP Basic Auth. The username is practice and the password is letmein.",
      testid: "basic-auth-failed",
    })
  );
});

router.get("/redirect/:n", (req, res) => {
  const n = /^\d+$/.test(req.params.n) ? Number(req.params.n) : NaN;
  if (!(n >= 1 && n <= MAX_REDIRECTS)) {
    return sendHtml(res, 400, statusPage(400, `Use a number of redirects from 1 to ${MAX_REDIRECTS}, e.g. /playground/redirect/3.`));
  }
  res.redirect(302, n > 1 ? `/playground/redirect/${n - 1}` : "/playground/landing.html?from=redirect");
});

router.get("/moved", (req, res) => {
  res.redirect(301, "/playground/landing.html?from=moved");
});

router.get("/status/:code", (req, res) => {
  const code = /^\d{3}$/.test(req.params.code) ? Number(req.params.code) : NaN;
  if (!(code >= 200 && code <= 599) || (code >= 300 && code < 400)) {
    return sendHtml(res, 400, statusPage(400, "Use a status code from 200 to 299 or 400 to 599, e.g. /playground/status/500."));
  }
  if (code === 204 || code === 205) return res.status(code).end();
  const text =
    code >= 500
      ? "Something went wrong on the server. This one is on purpose, so you can check how tests handle it."
      : code >= 400
        ? "The request couldn't be completed. This one is on purpose."
        : "This page answered with the status code you asked for.";
  sendHtml(res, code, statusPage(code, text));
});

module.exports = { router, BASIC_AUTH };
