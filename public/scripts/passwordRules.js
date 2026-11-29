/**
 * @author: srinivasaimandi
 *
 * Password rules for registration and password resets, shared by the browser
 * (window.PasswordRules, for the live checklist) and the server
 * (routes/account.js), so both judge a password the same way.
 *
 * Passwords set by an admin through POST/PUT /api/users are not checked, so
 * existing tests that create users with simple passwords keep working.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PasswordRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MIN_LENGTH = 8;
  const MAX_LENGTH = 64;

  // id: stable name for tests (data-rule); label: what the checklist shows
  const RULES = [
    { id: "length", label: `${MIN_LENGTH} to ${MAX_LENGTH} characters`, test: (p) => p.length >= MIN_LENGTH && p.length <= MAX_LENGTH },
    { id: "upper", label: "An uppercase letter", test: (p) => /[A-Z]/.test(p) },
    { id: "lower", label: "A lowercase letter", test: (p) => /[a-z]/.test(p) },
    { id: "number", label: "A number", test: (p) => /\d/.test(p) },
    { id: "symbol", label: "A symbol, such as ! or #", test: (p) => /[^A-Za-z0-9\s]/.test(p) },
    { id: "spaces", label: "No spaces", test: (p) => p.length > 0 && !/\s/.test(p) },
    {
      id: "username",
      label: "Doesn't contain your username",
      test: (p, username) => p.length > 0 && !(username && p.toLowerCase().includes(String(username).toLowerCase())),
    },
  ];

  /** Every rule with whether `password` meets it: [{ id, label, met }] */
  function check(password, username = "") {
    const text = typeof password === "string" ? password : "";
    return RULES.map(({ id, label, test }) => ({ id, label, met: test(text, username) }));
  }

  /** null when the password is fine, otherwise one message naming every rule it breaks */
  function problem(password, username = "") {
    if (typeof password !== "string" || password === "") return "Password is required";
    const unmet = check(password, username).filter((rule) => !rule.met);
    if (unmet.length === 0) return null;
    return `Password must have: ${unmet.map((rule) => rule.label.toLowerCase()).join("; ")}`;
  }

  return { RULES, MIN_LENGTH, MAX_LENGTH, check, problem };
});
