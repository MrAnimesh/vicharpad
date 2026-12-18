# Pagekind

A little space for your next big thought. A responsive, local-only notepad built with React, TypeScript, Vite, and Tiptap.

## Run

Requires Node.js 22.12+.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. `npm run build` produces `dist/`; `npm run preview` serves that build.

## Verify

```sh
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

## Publish on GitHub Pages

Create a public GitHub repository, push this project to its `main` branch, and select **Settings → Pages → Source → GitHub Actions**. The included workflow checks and builds the app, then publishes `dist/`. Relative assets and hash navigation support both repository subpaths and custom domains. The default guest build needs no secrets, backend, or API keys.

## Your data

Pagekind stores the workspace in IndexedDB (database `pagekind`, store `workspaces`, key `guest`). Settings provides JSON export, and “Bring your notes” previews text, Markdown, pasted text, and Pagekind JSON imports. Exact duplicates are deselected by default; selected imports add copies and remap internal links without replacing existing notes or appearance preferences. On first use, Pagekind validates and imports a version 1 or 2 workspace from `localStorage` key `luma.workspace.v1`. The old copy remains unchanged for recovery and does not receive later edits. Close tabs running the older app before migrating. Small interface preferences and reading positions remain in localStorage. Keep backups: clearing browser storage removes notes. Different browsers, devices, and site origins have separate workspaces. Local notes are not encrypted. Guests have no cloud sync. There is no analytics or AI processing.

Selecting text exposes “Shape this thought”: convert paragraphs to tasks, copy a selection into a linked note, or create a decision template. Extraction retains original text. Editor undo removes the inserted link; the created note remains independently recoverable in the library.

Storage failures preserve the current in-memory workspace and offer export. Invalid saved data is not automatically overwritten. When another tab changes data while this tab has pending edits, saving pauses and offers either merging local copies or loading the other tab.

The app works without network calls after loading, but offline reload/install support is not included. User testing and a full accessibility audit remain release follow-ups.

## Organize and find

Use Inbox and folders to organize notes, including bulk moves and drag-and-drop. Deleting a folder returns its notes to Inbox. Continue lists recently opened notes without changing their edit dates. Search spans the library, including archived notes, with filters for folder, dates, links, unfinished tasks, and trash.

Workspace changes and pending note and folder revisions are saved together in IndexedDB. Unsent edits are combined per note or folder. Notes are never sent to the account API. See [Drive storage design](DRIVE-SCHEMA.md) for the local queue and optional Drive integration.


## Optional Google accounts (FastAPI)

The application lives in `backend/app/`. Its entry point is `main.py`.
HTTP handlers live in `routes/`, shared dependencies in `dependencies.py`,
configuration in `core/`, Google integration in `services/`, API contracts in
`schemas/`, and SQLite access in `db/`. Backend tests live in `backend/tests/`.

The static build stays guest-only. For account support, use Python 3.11+ with a
persistent SQLite volume. Run from the repo root.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
```

Create a Web application OAuth client in Google Cloud. Enable the Drive API,
configure the consent screen and test users, and register
`http://localhost:5173` as the authorized JavaScript origin. Use the same
origin for the Google Identity Services popup code exchange. Set
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the **backend environment**
using a secret manager or shell. Never prefix either setting with VITE_.
The API returns only the public client ID to the browser.

```sh
PAGEKIND_ORIGIN=http://localhost:5173 .venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Start the frontend in a second terminal with
`VITE_ACCOUNTS=true npm run dev -- --port 5173 --strictPort` and browse to
`http://localhost:5173`. Vite proxies /api/ to FastAPI.
For production, build with `VITE_ACCOUNTS=true npm run build`, serve dist
over HTTPS, reverse proxy /api/ on that same origin to FastAPI, update
the Google origin and PAGEKIND_ORIGIN, and set PAGEKIND_DB to a persistent,
private path outside the static site (default `~/.pagekind/accounts.sqlite3`). GitHub Pages alone cannot run FastAPI.

First sign-in creates a Free account. Google subject ID, email, name, creation
time, plan and hashed 30-day session identifiers are stored in SQLite. Plan
changes are server-controlled. No billing or paid feature gates are active.
An account has its own IndexedDB database. At first sign-in on a device,
Bring my notes copies guest notes (including archived notes, excluding Trash)
and folders. Start fresh skips copying. Signing out returns to the original
guest workspace. Local account caches remain on disk. Use separate browser
profiles on shared computers.

In Settings → Account, Connect Google Drive authorizes `drive.file` for the
signed-in Google subject. Connecting starts two-way sync of the account
workspace, including archived and trashed notes. The browser creates a private
Pagekind folder, workspace.json and monthly revision folders. Do not share or
edit these files. Past versions remain readable even after in-app deletion.
Reconnection is required after reload, token expiration or disconnect.
Disconnect stops transfers and clears the in-memory token. To revoke the
grant, remove Pagekind from Google account connections.

Test with disposable notes in two browser profiles before rollout. Connect
the same account, edit a note in one, then use Sync now in the other.
Verify guest isolation on sign-out and reconnect after an offline edit.
Divergent edits pause incoming changes for review. An interactive conflict
resolver and history cleanup are pending.

Run API tests with `.venv/bin/python -m pip install httpx==0.29.0` then
`.venv/bin/python -m unittest discover -s backend/tests -t .`. Run the simulated
account flow with `VITE_ACCOUNTS=true npm run test:e2e -- tests/accounts.spec.ts`.
