# Express API Demo
## ❓What is this Repository about?
This repository contains demo users app developed to server the automation purpose for my other repositories

## ⌘ Getting Started
**Prerequisite**
- setup node: [Windows][1] | [Ubuntu][2] | [macOS][3]

**Setup**
- open a terminal in the root of the repository and install the dependencies

    **```npm install```**
- start the app:
  
    **```npm start```**
    

  
**NOTE**: To know more about this demo api, start the app and then read the [swagger-api-docs][4]

## 🔑 Authentication
- Get an API key from `POST /api/login` with a username and password, then send it in the `x-api-key` header. Login also sets the same key as an HttpOnly `session` cookie, which works in place of the header; the web UI uses the cookie.
- The key (or cookie) is required for every `/api/users` and `/api/test` endpoint **and for GraphQL** at `/graphql`. In the GraphQL explorer, add it under *Headers*.
- `POST /api/login` returns `{apiKey, workspace, expiresAt}`. Sessions last 24 hours, or 30 days with `"rememberMe": true` (which also makes the cookie survive closing the browser). Change the defaults with the `SESSION_TTL_SECONDS` and `REMEMBER_ME_TTL_SECONDS` environment variables, or for one workspace with `PUT /api/test/session {"ttlSeconds": 10}`. `POST /api/logout` revokes a key straight away. `GET /api/me` says who is signed in.
- **Roles**: every user has `access`: `admin` (can change and delete users) or `viewer` (read only; anything else is a 403, in REST and GraphQL). The fixed automation key acts as an admin. In the sample data, `johndoe` and `srinivasaimandi` are admins and `janesmith` is a viewer.
- **Registration**: `POST /api/register` (or `/register.html`) creates a viewer. Its password must have 8–64 characters, upper and lower case letters, a number and a symbol, no spaces, and must not contain the username. (Admins adding users through `POST /api/users` can still set any password.)
- **Forgot password**: `POST /api/forgot-password` emails a reset link, valid once for 30 minutes, to the built-in fake inbox. Read it at `/mail` or with `GET /api/mail`.
- **Two-step verification**: users with `twoFactor: true` get a 6-digit code by email after their password. Finish with `POST /api/login/verify {challenge, code}`; `POST /api/login/resend` sends a new code.
- Passwords can be set but are never returned by the REST API or GraphQL.

## 🗂️ Data
- Users live in memory, in **workspaces**: private copies of the users created from `data/data-backup.json`. Nothing is written to disk, and a restart brings everything back to the seed users.
- Each login gets its own workspace, and so does each browser. Send an `x-workspace` header to choose one by name; with the fixed automation key and no header you share the `default` workspace.
- `POST /api/test/reset`, `POST /api/test/seed` and `GET /api/test/workspace` set up test data for your workspace. `PUT /api/users/reset-data` and the *Reset data* button also reset only your workspace.
- The `admin` (id 0) and `srinivasaimandi` (id 3) users cannot be edited or deleted.
- Besides name, email, username and password, a user has optional profile fields: `role`, `country`, `status`, `skills`, `dateOfBirth`, `experience`, `bio` and `avatar` (an image as a data URL). `GET /api/options` and `GET /api/countries` list the allowed values. Validation errors come back as `{message, field}`.

## 🤖 Automating
- Every element a test needs has a stable `data-testid`; the list is in the developer guide (`docs/index.html`, *Automating the app*).
- The Add/Edit user form has one of each kind of control: a native dropdown, a searchable custom dropdown, radios, checkboxes, a date picker, a slider, a textarea with a character counter and a file upload with drag and drop. The guide shows how to drive each one in Playwright and Selenium.
- Forms are validated in the browser (errors under each field) and again on the server (error banner at the top).
- The users table can be sorted by clicking a column header, filtered by role and status, and paged (5, 10, 25 or 50 rows). Rows can be selected (one by one or the whole page) to export or delete them together. **Export** downloads `users.csv`; **Import** uploads a CSV file (there is a sample at `/samples/users-sample.csv`).
- Every view has its own URL: `/usersPage.html?role=developer&sort=-experience&page=2&limit=5`, and `/users/4` is user 4's detail page.
- The API does the same: `GET /api/users?q=&role=&status=&country=&sort=&page=&limit=` (the total is in the `X-Total-Count` header), `POST /api/users/bulk-delete`, `GET /api/users/export` and `POST /api/users/import`. GraphQL's `users` query takes the same arguments, and `deleteUsers` deletes several users.
- Need more rows? `POST /api/test/seed` with `{"keepSampleUsers": true, "generate": 40}` adds 40 made-up users.
- `GET /api/health` returns 200 once the server is ready. Set `PORT` to run on another port.

## 🧪 Playground (browser features)
`/playground/` needs no sign-in and has one example of each browser feature that needs its own automation API: alert/confirm/prompt dialogs, a new tab and a popup window, nested iframes, a Shadow DOM component, drag and drop (native HTML5 and a pointer-based sortable list), hover, right-click and double-click, the clipboard, geolocation and notification permissions, and HTTP oddities: Basic Auth (`/playground/basic-auth`, `practice` / `letmein`), redirects (`/playground/redirect/3`, `/playground/moved`), any status code (`/playground/status/500`), an HTML 404 page for unknown pages, and broken links and images to find.

## ⏱️ Practising waits (slow and flaky responses)
- Any API endpoint, REST or GraphQL, waits before answering when you send an `x-delay` header or `?delay=` parameter: milliseconds (`1500`, up to 30000) or a range for a random wait (`500-3000`). The response says how long in `X-Delay-Applied`.
- **Chaos mode**: `x-chaos` / `?chaos=` with a rate from 0 to 1 (`on` = 0.2). With rate 0.2, about 1 request in 5 fails with a 500 and another 1 in 5 takes 1.5–4 s longer. `X-Chaos` says which happened.
- `PUT /api/test/timing` with `{"delay": "500-3000", "chaos": 0.2}` saves both for your workspace, so every call slows down, including the web UI's own. The **Network** button in the header does the same. `/api/test/*` and `GET /api/me` are never slowed by saved settings, and `POST /api/test/reset` turns it all off (it also empties the workspace's inbox and goes back to the default session length).
- The UI has plenty to wait for: a loading bar and placeholder rows, buttons that are disabled and spin until the server answers, a username availability check that appears a moment after you stop typing (Save stays disabled until it's done), toasts that dismiss themselves after 4 seconds, and an infinite-scroll view of the table (`/usersPage.html?view=scroll`) that loads 10 more users as you reach the bottom.








[1]:https://www.geeksforgeeks.org/install-node-js-on-windows/
[2]:https://www.geeksforgeeks.org/installation-of-node-js-on-linux/
[3]:https://www.geeksforgeeks.org/how-to-install-nodejs-on-macos/
[4]:http://localhost:9899/api-docs/
