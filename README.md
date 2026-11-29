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
- Get an API key from `POST /api/login` with a username and password, then send it in the `x-api-key` header.
- The key is required for every `/api/users` and `/api/test` endpoint **and for GraphQL** at `/graphql`. In the GraphQL explorer, add it under *Headers*.
- `POST /api/login` returns `{apiKey, workspace}`. Login keys expire after 24 hours and are cleared when the server restarts. `POST /api/logout` revokes a key straight away.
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

## ⏱️ Practising waits (slow and flaky responses)
- Any API endpoint, REST or GraphQL, waits before answering when you send an `x-delay` header or `?delay=` parameter: milliseconds (`1500`, up to 30000) or a range for a random wait (`500-3000`). The response says how long in `X-Delay-Applied`.
- **Chaos mode**: `x-chaos` / `?chaos=` with a rate from 0 to 1 (`on` = 0.2). With rate 0.2, about 1 request in 5 fails with a 500 and another 1 in 5 takes 1.5–4 s longer. `X-Chaos` says which happened.
- `PUT /api/test/timing` with `{"delay": "500-3000", "chaos": 0.2}` saves both for your workspace, so every call slows down, including the web UI's own. The **Network** button in the header does the same. `/api/test/*` is never slowed, and `POST /api/test/reset` turns it all off.
- The UI has plenty to wait for: a loading bar and placeholder rows, buttons that are disabled and spin until the server answers, a username availability check that appears a moment after you stop typing (Save stays disabled until it's done), toasts that dismiss themselves after 4 seconds, and an infinite-scroll view of the table (`/usersPage.html?view=scroll`) that loads 10 more users as you reach the bottom.








[1]:https://www.geeksforgeeks.org/install-node-js-on-windows/
[2]:https://www.geeksforgeeks.org/installation-of-node-js-on-linux/
[3]:https://www.geeksforgeeks.org/how-to-install-nodejs-on-macos/
[4]:http://localhost:9899/api-docs/
