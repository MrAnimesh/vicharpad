# Pagekind Drive storage v1

The Phase 4 pilot uses an account-specific IndexedDB database and a stable
workspace ID derived from the verified Google subject. Only the account queue
can be uploaded, following separate Drive consent. The client scans paginated
file metadata and retrieves unfamiliar revisions, then applies linear changes
in a single transaction. The change-feed cursor, interactive resolution,
retention policy and physical deletion below are future work. Local Markdown
exports are downloads and are not uploaded.

## Phase 2 local behavior

IndexedDB database `pagekind` version 2 retains the Phase 1 workspace snapshot.
The first load seeds one draft per note and folder in the guest partition,
including for legacy localStorage imports. The sync store holds the stable
workspace and device IDs. The heads store tracks the latest revision per
entity. The outbox stores pending payloads. Acknowledged revision metadata
lives in revisions. Drafts coalesce until the first upload attempt. Merely
opening notes or changing local preferences creates no revisions.

For the authorized uploader, `uploadQueue.claim(fileId)` reserves an
eligible revision for two minutes. Always use the returned fileId, including
when it differs from the proposed ID on retry. Call `finish(upload, true)`
only after verified success. A failed attempt uses `finish(upload, false)`
and retries after 1 second, doubling up to 5 minutes. Expired leases can be
reclaimed. Stale completions cannot acknowledge another attempt. Only the connected account runs a scheduler. Guest notes can be copied on first sign-in.

## What lives in Drive

Use the narrow [drive.file permission](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).
Create one visible, unshared Pagekind folder in My Drive per workspace.

```text
Pagekind/
  workspace.json
  revisions/
    2026-12/
      <revisionId>.json
  exports/
    pagekind-backup-2026-12-18.json
```

The month is for housekeeping only. Create exports on request using the existing
v2 backup format. Revision files are plain JSON, readable by anyone with file
access. Explain this before connecting, especially if the folder is shared.

The workspace descriptor is created once. It has no frequently updated list
of notes that two devices could overwrite.

```json
{
  "format": "pagekind.workspace",
  "version": 1,
  "workspaceId": "w1",
  "createdAt": 1797552000000
}
```

Use UUIDs for new application IDs. Examples abbreviate IDs for readability.
Retain existing note and folder IDs, including imported non-UUID strings.
Use Drive file IDs for network operations. Tag files with private
[appProperties](https://developers.google.com/workspace/drive/api/guides/properties)
for discovery (format, workspaceId, revisionId where applicable). Never depend
on filenames or folder names for identity. If multiple workspaces exist,
let the user choose. Never automatically combine them.

## Revision contract

Each upload adds one immutable snapshot of a changed entity. Use the existing
[editor types](src/store.ts) and keep the sync schema version separate from
the backup version. All times are UTC Unix milliseconds.

```ts
import type { Note, Folder } from "./src/store";

type Revision = {
  format: "pagekind.revision";
  version: 1;
  workspaceId: string;
  revisionId: string;
  parents: string[];
  deviceId: string;
  savedAt: number;
} & (
  | { kind: "note"; op: "put"; value: Omit<Note, "lastOpenedAt"> }
  | { kind: "folder"; op: "put"; value: Folder }
  | { kind: "note" | "folder"; op: "delete"; entityId: string }
);
```

For puts the entity ID is value.id. For deletes it is entityId. Every parent
must belong to the same workspace, kind and entity. Roots have no parents,
ordinary edits have one, and resolutions reference all branches reviewed.
Device IDs are random installation IDs. Neither clocks nor device IDs decide
which edit wins.

```json
{
  "format": "pagekind.revision",
  "version": 1,
  "workspaceId": "w1",
  "revisionId": "r2",
  "parents": ["r1"],
  "deviceId": "laptop",
  "savedAt": 1797552060000,
  "kind": "note",
  "op": "put",
  "value": {
    "id": "n1",
    "title": "Garden plan",
    "folderId": "f1",
    "createdAt": 1797552000000,
    "updatedAt": 1797552060000,
    "pinned": true,
    "archived": false,
    "trashed": false,
    "doc": {
      "type": "doc",
      "content": [{
        "type": "paragraph",
        "content": [{
          "type": "text",
          "text": "Plant basil",
          "marks": [{ "type": "highlight", "attrs": { "color": "sage" } }]
        }]
      }]
    }
  }
}
```

Store the full Tiptap document, including marks, task state and links such as
`#note/n2`. Preserve optional template and import source metadata. Derive
backlinks, search indexes and previews locally. Keep reading position, recent
visits, last active note, appearance preferences and tab revisions local.

Folders are logical records. Renaming one changes only its own revision.

```json
{
  "format": "pagekind.revision",
  "version": 1,
  "workspaceId": "w1",
  "revisionId": "f-r1",
  "parents": [],
  "deviceId": "laptop",
  "savedAt": 1797552000000,
  "kind": "folder",
  "op": "put",
  "value": {
    "id": "f1",
    "name": "Home",
    "createdAt": 1797552000000,
    "updatedAt": 1797552000000
  }
}
```

Inbox means folderId is null. Resolve references after fetching all pages.
For a deleted folder, show surviving notes in Inbox. Preserve unresolved
references during partial downloads. Disambiguate duplicate folder names in
stable ID order using uniqueFolderName. Never delete notes with a folder.

Moving to Trash or restoring is a normal put with trashed true or false.
Removing a note from Trash records a deletion marker.

```json
{
  "format": "pagekind.revision",
  "version": 1,
  "workspaceId": "w1",
  "revisionId": "r4",
  "parents": ["r3"],
  "deviceId": "phone",
  "savedAt": 1797552200000,
  "kind": "note",
  "op": "delete",
  "entityId": "n1"
}
```

## Local IndexedDB stores

Partition every key by Google account ID and workspace ID. Keep guest data in
a separate namespace. Confirm the destination before uploading guest notes.
Keep authorization tokens out of snapshots, exports and the queue.

| Store | Key within partition | Contents |
| --- | --- | --- |
| entities | kind, entityId | current value, known branch tips, draft base |
| revisions | revisionId | parents, entity identity, Drive ID, digest, sync state |
| outbox | revisionId | immutable upload payload, reserved Drive ID, retry state |
| sync | workspace | root ID, changes cursor, last completed sync |

## Sync and recovery

1. Migrate the local workspace after validation, preserving IDs. Verify the
   IndexedDB transaction before switching reads. Retain the original for recovery.
2. Save edits and pending work in one local transaction. Combine unsent edits
   during a writing pause. Freeze a revision before its first upload attempt.
   Later typing creates a new draft based on that revision.
3. On first connection, capture a [changes token](https://developers.google.com/workspace/drive/api/guides/manage-changes)
   before listing files. Scan all pages, then replay changes from that token.
   Subsequent runs fetch changes since the last committed cursor. Commit each
   page and its cursor together. Rescan if the cursor becomes unusable.
4. Validate schema, IDs, document and parent graph before applying. Quarantine
   malformed files, unsupported versions and mismatched duplicates. Missing
   files, changed payloads or revoked access are recovery events, never deletes.
5. Upload parents first. Persist a [pre-generated Drive ID](https://developers.google.com/workspace/drive/api/guides/create-file)
   before sending. Retry the same bytes with that ID after timeouts. On HTTP
   409 verify the existing payload before acknowledging. Keep failed work queued,
   back off on rate limits and pause on expired authorization or full storage.
6. Recheck remote changes after upload. Show pending, reconnect, conflict or
   synced status based on the outcome. Background sync requires an open,
   authorized session in this browser-only design.

## Two devices editing the same note

If laptop B and phone C both descend from A, neither supersedes the other.
Keep both until reviewed. A resolution D references [B, C], even when the
user selects just one version. For Keep both, first save the other version as
a new note with a new ID, then resolve the original. Existing links continue
to target the original. Treat concurrent edits and deletion the same way.
An offline device returning with A alone cannot revive a deleted note.

## Release boundaries

At 30 uploads per day, one user creates 10,950 files per year. At 20 KiB per
snapshot that is about 214 MiB of payload. A full history scan also slows new
device setup. Start with a limited pilot and measure this before public sync.
Keep revision cleanup disabled until a checkpoint format preserves ancestry,
deletion markers, unresolved branches and recovery for long-offline devices.
Deletion markers hide content but leave older files and exports readable.
Before enabling permanent deletion for synced users, implement and test
purging historical content and explain which independent backups remain.

Test two-device offline edits, interrupted uploads, account switching, lost
access, folder deletion, duplicate names, conflict resolution and fresh-device
rebuilds. Verify rich text and link targets survive migration and restore.
