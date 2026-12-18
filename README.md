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

Create a public GitHub repository, push this project to its `main` branch, and select **Settings → Pages → Source → GitHub Actions**. The included workflow checks and builds the app, then publishes `dist/`. Relative assets and hash navigation support both repository subpaths and custom domains. No secrets, backend, or API keys are needed.

## Your data

Pagekind stores the workspace in IndexedDB (database `pagekind`, store `workspaces`, key `guest`). Settings provides JSON export, and “Bring your notes” previews text, Markdown, pasted text, and Pagekind JSON imports. Exact duplicates are deselected by default; selected imports add copies and remap internal links without replacing existing notes or appearance preferences. On first use, Pagekind validates and imports a version 1 or 2 workspace from `localStorage` key `luma.workspace.v1`. The old copy remains unchanged for recovery and does not receive later edits. Close tabs running the older app before migrating. Small interface preferences and reading positions remain in localStorage. Keep backups: clearing browser storage removes notes. Different browsers, devices, and site origins have separate workspaces. Local notes are not encrypted. There is no cloud sync, analytics, or AI processing.

Selecting text exposes “Shape this thought”: convert paragraphs to tasks, copy a selection into a linked note, or create a decision template. Extraction retains original text. Editor undo removes the inserted link; the created note remains independently recoverable in the library.

Storage failures preserve the current in-memory workspace and offer export. Invalid saved data is not automatically overwritten. When another tab changes data while this tab has pending edits, saving pauses and offers either merging local copies or loading the other tab.

The app works without network calls after loading, but offline reload/install support is not included. User testing and a full accessibility audit remain release follow-ups.

## Organize and find

Use Inbox and folders to organize notes, including bulk moves and drag-and-drop. Deleting a folder returns its notes to Inbox. Continue lists recently opened notes without changing their edit dates. Search spans the library, including archived notes, with filters for folder, dates, links, unfinished tasks, and trash.

Workspace changes and pending note and folder revisions are saved together in IndexedDB. Unsent edits are combined per note or folder. No data is uploaded. See [Drive storage design](DRIVE-SCHEMA.md) for the local queue and future Drive integration.
