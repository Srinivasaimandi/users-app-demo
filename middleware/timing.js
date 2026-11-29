/**
 * @author: srinivasaimandi
 *
 * Slow and unreliable responses on purpose, for practising waits in tests.
 *
 *   delay  Wait before answering: milliseconds ("1500") or a random amount in
 *          a range ("500-3000"), up to 30 seconds.
 *   chaos  A rate from 0 to 1 ("on" = 0.2). With rate r, a request fails with
 *          a 500 error with chance r, or is slowed by another 1.5-4 seconds
 *          with chance r.
 *
 * Each can come from, in order:
 *   1. the x-delay / x-chaos request header;
 *   2. the ?delay= / ?chaos= query parameter;
 *   3. the settings saved for the request's workspace (PUT /api/test/timing,
 *      or the Network button in the UI). Saved settings need a valid API key
 *      and never apply to /api/test/* (so they can always be turned off again)
 *      or to /api/me (so the signed-in pages can always start).
 *
 * Responses that were held up say so in X-Delay-Applied (milliseconds), and
 * X-Chaos says what chaos mode did ("error" or "slow").
 */

const { isValidApiKey, apiKeyOf } = require("./auth");
const { resolveWorkspace } = require("./workspace");
const { getTiming } = require("../utils/dataUtils");

const MAX_DELAY_MS = 30000;
// What "on" means for chaos
const DEFAULT_CHAOS_RATE = 0.2;
// Extra wait when chaos mode makes a response slow
const CHAOS_SLOW_MS = { min: 1500, max: 4000 };

const DELAY_MESSAGE = `delay must be milliseconds from 0 to ${MAX_DELAY_MS}, or a range such as 500-3000`;
const CHAOS_MESSAGE = "chaos must be on, off, or a rate from 0 to 1 such as 0.2";

const isWhole = (n) => Number.isInteger(n) && n >= 0;

/**
 * 1500, "1500", "500-3000" or {min, max} -> { value: {min, max} };
 * off (null, 0, "0", "off", "", false) -> { value: null }; anything else -> { error }.
 */
function parseDelay(input) {
  const fail = { error: { field: "delay", message: DELAY_MESSAGE } };
  if (input === undefined || input === null || input === false) return { value: null };
  let min;
  let max;
  if (typeof input === "number") {
    min = max = input;
  } else if (typeof input === "string") {
    const text = input.trim().toLowerCase();
    if (text === "" || text === "off") return { value: null };
    const match = /^(\d{1,6})(?:\s*-\s*(\d{1,6}))?$/.exec(text);
    if (!match) return fail;
    min = Number(match[1]);
    max = match[2] === undefined ? min : Number(match[2]);
  } else if (typeof input === "object" && !Array.isArray(input)) {
    ({ min, max } = input);
  } else {
    return fail;
  }
  if (!isWhole(min) || !isWhole(max) || min > max || max > MAX_DELAY_MS) return fail;
  return { value: max === 0 ? null : { min, max } };
}

/** "on", true, 0.2 or "0.2" -> { value: rate }; off -> { value: 0 }; else { error } */
function parseChaos(input) {
  const fail = { error: { field: "chaos", message: CHAOS_MESSAGE } };
  if (input === undefined || input === null || input === false) return { value: 0 };
  if (input === true) return { value: DEFAULT_CHAOS_RATE };
  let rate = input;
  if (typeof input === "string") {
    const text = input.trim().toLowerCase();
    if (text === "" || text === "off") return { value: 0 };
    if (text === "on") return { value: DEFAULT_CHAOS_RATE };
    if (!/^(0|1|0?\.\d+|1\.0*)$/.test(text)) return fail;
    rate = Number(text);
  }
  if (typeof rate !== "number" || !(rate >= 0 && rate <= 1)) return fail;
  return { value: rate };
}

// "1500" or "500-3000", for messages and the UI; null when off
function describeDelay(delay) {
  if (!delay) return null;
  return delay.min === delay.max ? String(delay.min) : `${delay.min}-${delay.max}`;
}

const randomBetween = ({ min, max }) => min + Math.floor(Math.random() * (max - min + 1));

// The header wins over the query parameter. Missing -> undefined.
function requested(req, header, param) {
  const fromHeader = req.header(header);
  if (fromHeader !== undefined) return fromHeader;
  const fromQuery = req.query[param];
  // ?delay=1&delay=2 arrives as an array, which the parsers reject
  return fromQuery;
}

// The workspace's saved settings, if they apply to this request
function savedTiming(req) {
  // Never for the test endpoints (so they can always be turned off again) or for
  // GET /api/me, which every signed-in page calls first to find out who you are
  if (/^\/api\/(test(\/|$)|me$)/.test(req.originalUrl.split("?")[0])) return null;
  if (!isValidApiKey(apiKeyOf(req))) return null;
  const { workspace, error } = resolveWorkspace(req);
  return error ? null : getTiming(workspace);
}

function chaosError(req, res) {
  const message = "Chaos mode: simulated server error. Try again.";
  if (req.baseUrl === "/graphql") {
    return res.status(500).json({ errors: [{ message, extensions: { code: "INTERNAL_SERVER_ERROR" } }] });
  }
  return res.status(500).json({ message });
}

function timing(req, res, next) {
  const delayInput = requested(req, "x-delay", "delay");
  const chaosInput = requested(req, "x-chaos", "chaos");
  const delay = parseDelay(delayInput);
  if (delay.error) return res.status(400).json(delay.error);
  const chaos = parseChaos(chaosInput);
  if (chaos.error) return res.status(400).json(chaos.error);

  const saved = (delayInput === undefined || chaosInput === undefined) && savedTiming(req);
  const delayRange = delayInput !== undefined ? delay.value : saved ? saved.delay : null;
  const chaosRate = chaosInput !== undefined ? chaos.value : saved ? saved.chaos : 0;

  let wait = delayRange ? randomBetween(delayRange) : 0;
  let outcome = null;
  if (chaosRate > 0) {
    const roll = Math.random();
    if (roll < chaosRate) outcome = "error";
    else if (roll < chaosRate * 2) outcome = "slow";
  }
  if (outcome === "slow") wait += randomBetween(CHAOS_SLOW_MS);
  if (outcome) res.setHeader("X-Chaos", outcome);
  if (wait > 0) res.setHeader("X-Delay-Applied", String(wait));

  const finish = () => (outcome === "error" ? chaosError(req, res) : next());
  if (wait === 0) return finish();
  const timer = setTimeout(finish, wait);
  // The client gave up (e.g. a test timed out): don't answer into the void
  res.on("close", () => clearTimeout(timer));
}

module.exports = {
  timing,
  parseDelay,
  parseChaos,
  describeDelay,
  MAX_DELAY_MS,
  DEFAULT_CHAOS_RATE,
  CHAOS_SLOW_MS,
};
