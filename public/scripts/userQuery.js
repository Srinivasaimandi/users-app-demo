/**
 * @author: srinivasaimandi
 *
 * Filtering, sorting and paging of the users list, shared by the browser and
 * the server so the table and GET /api/users put users in the same order.
 * The browser loads this file as a script (window.UserQuery, after
 * userOptions.js); the server requires it.
 *
 * Parameters (all optional):
 *   q       text in the name, email or username (spaces ignored too)
 *   role    a role value, or "none" for users without a role
 *   status  a status value
 *   country a country code, e.g. IN
 *   sort    a field to sort by; "-" in front sorts descending (sort=-experience)
 *   page    page number, from 1
 *   limit   users per page, 1 to 100
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./userOptions"));
  else root.UserQuery = factory(root.UserOptions);
})(typeof self !== "undefined" ? self : this, function (UserOptions) {
  const { ROLES, STATUSES, valuesOf, labelOf } = UserOptions;

  // Fields that can be sorted by, and the value each one sorts on.
  // Role and status sort by the label people see.
  const SORT_FIELDS = {
    id: (user) => user.id,
    name: (user) => user.name,
    email: (user) => user.email,
    username: (user) => user.username,
    role: (user) => (user.role ? labelOf(ROLES, user.role) : null),
    status: (user) => labelOf(STATUSES, user.status || "active"),
    country: (user) => user.country || null,
    experience: (user) => (Number.isInteger(user.experience) ? user.experience : 0),
    dateOfBirth: (user) => user.dateOfBirth || null,
  };

  const PAGE_SIZES = [5, 10, 25, 50];
  const DEFAULT_PAGE_SIZE = 10;
  const MAX_LIMIT = 100;
  // role=none finds users without a role
  const NO_ROLE = "none";

  const MESSAGES = {
    repeated: (param) => `Query parameter ${param} must be a single value`,
    role: `role must be one of: ${[...valuesOf(ROLES), NO_ROLE].join(", ")}`,
    status: `status must be one of: ${valuesOf(STATUSES).join(", ")}`,
    country: "country must be a 2-letter country code",
    sort: `sort must be one of: ${Object.keys(SORT_FIELDS).join(", ")}, optionally starting with "-" for descending`,
    page: "page must be a whole number of 1 or more",
    limit: `limit must be a whole number from 1 to ${MAX_LIMIT}`,
  };

  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

  /**
   * Reads and checks the parameters (strings, as in a URL).
   * Returns { query } or { error: { field, message } }.
   * query.page / query.limit are null when the list isn't paged.
   */
  function parseQuery(params) {
    const query = { q: "", role: null, status: null, country: null, sort: null, page: null, limit: null };
    const fail = (field, message) => ({ error: { field, message } });

    for (const param of ["q", "role", "status", "country", "sort", "page", "limit"]) {
      const value = params[param];
      if (value !== undefined && value !== null && typeof value !== "string") {
        return fail(param, MESSAGES.repeated(param));
      }
    }
    const given = (param) => typeof params[param] === "string" && params[param].trim() !== "";
    const text = (param) => params[param].trim();

    if (given("q")) query.q = text("q");
    if (given("role")) {
      const role = text("role").toLowerCase();
      if (role !== NO_ROLE && !valuesOf(ROLES).includes(role)) return fail("role", MESSAGES.role);
      query.role = role;
    }
    if (given("status")) {
      const status = text("status").toLowerCase();
      if (!valuesOf(STATUSES).includes(status)) return fail("status", MESSAGES.status);
      query.status = status;
    }
    if (given("country")) {
      const country = text("country").toUpperCase();
      if (!/^[A-Z]{2}$/.test(country)) return fail("country", MESSAGES.country);
      query.country = country;
    }
    if (given("sort")) {
      const sort = text("sort");
      const field = sort.replace(/^-/, "");
      if (!Object.prototype.hasOwnProperty.call(SORT_FIELDS, field)) return fail("sort", MESSAGES.sort);
      query.sort = { field, descending: sort.startsWith("-") };
    }
    const wholeNumber = (param) => (/^\d+$/.test(text(param)) ? Number(text(param)) : NaN);
    if (given("page")) {
      const page = wholeNumber("page");
      if (!(page >= 1)) return fail("page", MESSAGES.page);
      query.page = page;
    }
    if (given("limit")) {
      const limit = wholeNumber("limit");
      if (!(limit >= 1 && limit <= MAX_LIMIT)) return fail("limit", MESSAGES.limit);
      query.limit = limit;
    }
    // Asking for a page or a limit turns paging on; the other gets its default
    if (query.page !== null || query.limit !== null) {
      query.page = query.page || 1;
      query.limit = query.limit || DEFAULT_PAGE_SIZE;
    }
    return { query };
  }

  // Matches name, email or username; also ignores spaces ("janesmith" finds "Jane Smith")
  function matchesText(user, text) {
    const query = text.trim().toLowerCase();
    if (!query) return true;
    const haystack = `${user.name || ""} ${user.email || ""} ${user.username || ""}`.toLowerCase();
    const compactQuery = query.replace(/\s+/g, "");
    return haystack.includes(query) || (compactQuery !== "" && haystack.replace(/\s+/g, "").includes(compactQuery));
  }

  function filterUsers(users, query) {
    return users.filter((user) => {
      if (query.q && !matchesText(user, query.q)) return false;
      if (query.role === NO_ROLE && user.role) return false;
      if (query.role && query.role !== NO_ROLE && user.role !== query.role) return false;
      if (query.status && (user.status || "active") !== query.status) return false;
      if (query.country && user.country !== query.country) return false;
      return true;
    });
  }

  /**
   * Sorts a copy of the users. Empty values (no role, no country...) always
   * come last, in either direction. Ties keep id order, so the result is stable.
   * Text ignores case and compares numbers inside it as numbers.
   */
  function sortUsers(users, sort) {
    const list = [...users];
    if (!sort) return list.sort((a, b) => a.id - b.id);
    const valueOf = SORT_FIELDS[sort.field];
    const direction = sort.descending ? -1 : 1;
    return list.sort((a, b) => {
      const x = valueOf(a);
      const y = valueOf(b);
      const xEmpty = x === null || x === undefined || x === "";
      const yEmpty = y === null || y === undefined || y === "";
      if (xEmpty !== yEmpty) return xEmpty ? 1 : -1;
      let order = 0;
      if (!xEmpty) order = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
      return order * direction || a.id - b.id;
    });
  }

  /**
   * Filters, sorts and (if query.page is set) pages the users.
   * Returns { users, total, page, limit, totalPages }; total counts every
   * match, before paging. A page past the end is empty.
   */
  function queryUsers(users, query) {
    const sorted = sortUsers(filterUsers(users, query), query.sort);
    const total = sorted.length;
    if (query.page === null || query.page === undefined) {
      return { users: sorted, total, page: 1, limit: null, totalPages: 1 };
    }
    const start = (query.page - 1) * query.limit;
    return {
      users: sorted.slice(start, start + query.limit),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  // { field, descending } -> "name" / "-name"; null -> ""
  function sortParam(sort) {
    return sort ? `${sort.descending ? "-" : ""}${sort.field}` : "";
  }

  return {
    SORT_FIELDS,
    PAGE_SIZES,
    DEFAULT_PAGE_SIZE,
    MAX_LIMIT,
    NO_ROLE,
    MESSAGES,
    parseQuery,
    matchesText,
    filterUsers,
    sortUsers,
    queryUsers,
    sortParam,
  };
});
