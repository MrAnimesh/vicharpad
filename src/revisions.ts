import type { Folder, Note, Workspace } from "./store";

type Entity =
  | { kind: "note"; value: Omit<Note, "lastOpenedAt"> }
  | { kind: "folder"; value: Folder };
type Change =
  | (Entity & { op: "put" })
  | { kind: Entity["kind"]; op: "delete"; entityId: string };
type Identity = { workspaceId: string; deviceId: string };
export type Revision = Identity &
  Change & {
    format: "pagekind.revision";
    version: 1;
    revisionId: string;
    parents: string[];
    savedAt: number;
  };

export const partition = "guest";
export const syncStores = ["sync", "heads", "revisions", "outbox"];
type Head = { revisionId: string; draft: boolean; parents: string[] };
type Entry = {
  revision: Revision;
  attempts: number;
  nextAttempt: number;
  fileId?: string;
  lease?: string;
};

function entityKey(change: Change) {
  return [
    partition,
    change.kind,
    change.op === "delete" ? change.entityId : change.value.id,
  ];
}

function changes(before: Workspace | null, after: Workspace): Change[] {
  const result: Change[] = [];
  for (const kind of ["folder", "note"] as const) {
    const list = (w: Workspace | null): Entity[] =>
      kind === "note"
        ? (w?.notes ?? []).map(({ lastOpenedAt, ...value }) => ({
            kind,
            value,
          }))
        : (w?.folders ?? []).map((value) => ({ kind, value }));
    const previous = new Map(
      list(before).map(({ value }) => [value.id, value]),
    );
    for (const entity of list(after)) {
      const old = previous.get(entity.value.id);
      previous.delete(entity.value.id);
      if (!old || JSON.stringify(old) !== JSON.stringify(entity.value))
        result.push({ ...entity, op: "put" });
    }
    for (const entityId of previous.keys())
      result.push({ kind, entityId, op: "delete" });
  }
  return result;
}

// All requests run inside the workspace write. A failed enqueue rolls back the edit.
export function stageChanges(
  tx: IDBTransaction,
  before: Workspace | null,
  after: Workspace,
  bootstrap = false,
  workspaceId?: string,
) {
  const sync = tx.objectStore("sync");
  const read = sync.get(partition);
  read.onsuccess = () => {
    let identity: Identity = read.result;
    if (identity && bootstrap) return;
    if (!identity) {
      identity = {
        workspaceId: workspaceId ?? crypto.randomUUID(),
        deviceId: crypto.randomUUID(),
      };
      sync.add(identity, partition);
      before = null;
    }
    const heads = tx.objectStore("heads");
    const queue = tx.objectStore("outbox");
    for (const change of changes(before, after)) {
      const key = entityKey(change);
      const lookup = heads.get(key);
      lookup.onsuccess = () => {
        const head: Head | undefined = lookup.result;
        // A draft can change until the first attempt. After that the bytes are fixed.
        const revisionId = head?.draft ? head.revisionId : crypto.randomUUID();
        const parents = !head
          ? []
          : head.draft
            ? head.parents
            : [head.revisionId];
        const revision: Revision = {
          format: "pagekind.revision",
          version: 1,
          ...identity,
          ...change,
          revisionId,
          parents,
          savedAt: Date.now(),
        };
        heads.put({ revisionId, parents, draft: true }, key);
        queue.put({ revision, attempts: 0, nextAttempt: 0 } satisfies Entry, [
          partition,
          revisionId,
        ]);
      };
    }
  };
}

export type Upload = {
  revision: Revision;
  fileId: string;
  lease: string;
  attempts: number;
};

// The authorized transport supplies a preallocated Drive ID. No network I/O here.
export function claimUpload(
  tx: IDBTransaction,
  fileId: string,
  now: number,
  done: (upload: Upload | null) => void,
) {
  const queue = tx.objectStore("outbox");
  const scan = queue.openCursor(
    IDBKeyRange.bound([partition], [partition, []]),
  );
  scan.onsuccess = () => {
    const cursor = scan.result;
    if (!cursor) {
      done(null);
      return;
    }
    const entry: Entry = cursor.value;
    if (entry.nextAttempt > now) {
      cursor.continue();
      return;
    }
    const { revision } = entry;
    function claim() {
      const lease = crypto.randomUUID();
      const upload = {
        revision,
        fileId: entry.fileId ?? fileId,
        lease,
        attempts: entry.attempts + 1,
      };
      queue.put({ ...upload, nextAttempt: now + 120_000 }, [
        partition,
        revision.revisionId,
      ]);
      if (!entry.attempts)
        tx.objectStore("heads").put(
          {
            revisionId: revision.revisionId,
            parents: revision.parents,
            draft: false,
          },
          entityKey(revision),
        );
      done(upload);
    }
    if (!revision.parents.length) {
      claim();
      return;
    }
    let remaining = revision.parents.length;
    let missing = false;
    for (const parent of revision.parents) {
      const check = tx.objectStore("revisions").getKey([partition, parent]);
      check.onsuccess = () => {
        if (!check.result) missing = true;
        if (--remaining === 0) {
          if (missing) cursor.continue();
          else claim();
        }
      };
    }
  };
}

export function finishUpload(
  tx: IDBTransaction,
  upload: Upload,
  success: boolean,
  now: number,
  done: (accepted: boolean) => void,
) {
  const queue = tx.objectStore("outbox");
  const key = [partition, upload.revision.revisionId];
  const lookup = queue.get(key);
  lookup.onsuccess = () => {
    const entry: Entry | undefined = lookup.result;
    if (!entry || entry.lease !== upload.lease) {
      done(false);
      return;
    }
    if (success) {
      const { revision: r } = entry;
      tx.objectStore("revisions").add(
        {
          entity: entityKey(r),
          parents: r.parents,
          fileId: entry.fileId,
          savedAt: r.savedAt,
        },
        key,
      );
      queue.delete(key);
    } else {
      const delay = Math.min(300_000, 1000 * 2 ** (entry.attempts - 1));
      queue.put({ ...entry, lease: undefined, nextAttempt: now + delay }, key);
    }
    done(true);
  };
}
