# Luma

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

Notes are stored in `localStorage` under `luma.workspace.v1`. Settings provides JSON export/import. Imports add copies and remap internal links without replacing existing notes or current appearance preferences. Keep backups: clearing browser storage removes notes. Different browsers, devices, and site origins have separate workspaces. Local notes are not encrypted. There is no cloud sync, analytics, or AI processing.

Selecting text exposes “Shape this thought”: convert paragraphs to tasks, copy a selection into a linked note, or create a decision template. Extraction retains original text. Editor undo removes the inserted link; the created note remains independently recoverable in the library.

Storage failures preserve the current in-memory workspace and offer export. Invalid saved data is not automatically overwritten. When another tab changes data while this tab has pending edits, saving pauses and offers either merging local copies or loading the other tab.

The app works without network calls after loading, but offline reload/install support is not included. User testing and a full accessibility audit remain release follow-ups.
