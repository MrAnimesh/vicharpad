import {
  partition as GUEST,
  stageChanges,
  syncStores,
  claimUpload,
  finishUpload,
  type Upload,
} from "./revisions";
import {
  KEY,
  empty,
  parseWorkspace,
  rewriteLinks,
  uniqueFolderName,
  type Workspace,
  type Note,
} from "./store";
export class StorageConflict extends Error {
  constructor(public incoming: Workspace) {
    super("Another tab changed this workspace.");
  }
}
export class LoadFailure extends Error {
  constructor(public raw: string) {
    super("The saved workspace could not be loaded.");
  }
}
export interface WorkspaceRepository {
  load(): Promise<Workspace | null>;
  reset(): Promise<void>;
  save(workspace: Workspace, expectedRevision: string | null): Promise<void>;
  export(workspace: Workspace): Promise<string>;
  observe(
    onChange: (workspace: Workspace) => void,
    onError: () => void,
  ): () => void;
}
const STORE = "workspaces";
export function createStorage(workspaceId?: string) {
  const CHANNEL = "pagekind.workspace." + (workspaceId ?? GUEST);
  let connection: Promise<IDBDatabase> | undefined;

  function database() {
    if (!connection) {
      connection = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(
          workspaceId ? "pagekind." + workspaceId : "pagekind",
          2,
        );
        request.onupgradeneeded = () => {
          for (const name of [STORE, ...syncStores]) {
            if (!request.result.objectStoreNames.contains(name))
              request.result.createObjectStore(name);
          }
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            connection = undefined;
          };
          db.onclose = () => {
            connection = undefined;
          };
          resolve(db);
        };
      }).catch((error) => {
        connection = undefined;
        throw error;
      });
    }
    return connection;
  }

  // Run revision checks and writes in the same transaction, including across tabs.
  async function transact<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore, raw: string | null | undefined) => T,
  ): Promise<T> {
    const db = await database();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(
        mode === "readwrite" ? [STORE, ...syncStores] : STORE,
        mode,
      );
      const store = tx.objectStore(STORE);
      const request = store.get(GUEST);
      let result: T;
      let failure: unknown;
      request.onsuccess = () => {
        try {
          result = run(store, request.result);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(failure ?? tx.error ?? new Error("Storage transaction aborted"));
    });
  }

  async function queueWrite<T>(
    run: (tx: IDBTransaction, done: (value: T) => void) => void,
  ): Promise<T> {
    const db = await database();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(syncStores, "readwrite");
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(tx.error ?? new Error("Queue transaction aborted"));
      run(tx, (value) => {
        result = value;
      });
    });
  }

  const uploadQueue = {
    claim(fileId: string, now = Date.now()) {
      return queueWrite<Upload | null>((tx, done) =>
        claimUpload(tx, fileId, now, done),
      );
    },
    finish(upload: Upload, success: boolean, now = Date.now()) {
      return queueWrite<boolean>((tx, done) =>
        finishUpload(tx, upload, success, now, done),
      );
    },
  };

  function decode(raw: string | null | undefined) {
    if (raw == null) return null;
    try {
      return parseWorkspace(raw);
    } catch {
      throw new LoadFailure(raw);
    }
  }

  let channel: BroadcastChannel | undefined;

  function notifyTabs() {
    channel?.postMessage("changed");
  }

  const repository: WorkspaceRepository = {
    async reset() {
      // A sentinel keeps the retained legacy copy from being imported again.
      await transact("readwrite", (store, raw) => {
        // A different tab may already have recovered the workspace.
        let existing: Workspace | null = null;
        try {
          existing = decode(raw);
        } catch (error) {
          if (!(error instanceof LoadFailure)) throw error;
        }
        if (existing) throw new StorageConflict(existing);
        for (const name of syncStores) {
          const target = store.transaction.objectStore(name);
          target.delete(
            name === "sync" ? GUEST : IDBKeyRange.bound([GUEST], [GUEST, []]),
          );
        }
        store.put(null, GUEST);
      });
      notifyTabs();
    },
    async load() {
      return transact("readwrite", (store, raw) => {
        if (raw !== undefined) {
          const workspace = decode(raw);
          if (workspace)
            stageChanges(store.transaction, null, workspace, true, workspaceId);
          return workspace;
        }
        if (workspaceId) return null;
        const original = localStorage.getItem(KEY);
        if (original === null) return null;
        const migrated = decode(original)!;
        stageChanges(store.transaction, null, migrated, true);
        store.add(JSON.stringify(migrated), GUEST);
        return migrated;
      });
    },
    async save(workspace, expectedRevision) {
      await transact("readwrite", (store, raw) => {
        const existing = decode(raw);
        if (existing && existing.revision !== expectedRevision)
          throw new StorageConflict(existing);
        if (!existing && expectedRevision !== null)
          throw new Error("The stored workspace was removed.");
        stageChanges(
          store.transaction,
          existing,
          workspace,
          false,
          workspaceId,
        );
        store.put(JSON.stringify(workspace), GUEST);
      });
      notifyTabs();
      window.dispatchEvent(new Event(CHANNEL));
    },
    async export(workspace) {
      return JSON.stringify(workspace, null, 2);
    },
    observe(onChange, onError) {
      let active = true;

      const refresh = async () => {
        try {
          const workspace = await transact("readonly", (_, raw) => decode(raw));
          if (active && workspace) onChange(workspace);
        } catch {
          if (active) onError();
        }
      };
      try {
        channel = new BroadcastChannel(CHANNEL);
        channel.onmessage = refresh;
      } catch {
        /* Focus refresh and transactional checks still work. */
      }
      window.addEventListener("focus", refresh);
      window.addEventListener(CHANNEL + ".incoming", refresh);
      void refresh();
      return () => {
        active = false;
        channel?.close();
        channel = undefined;
        window.removeEventListener("focus", refresh);
        window.removeEventListener(CHANNEL + ".incoming", refresh);
      };
    },
  };

  return {
    repository,
    uploadQueue,
    workspaceId,
    channelName: CHANNEL,
    database,
    notifyTabs,
  };
}
export type StorageContext = ReturnType<typeof createStorage>;
export const guestStorage = createStorage();
export const { repository, uploadQueue } = guestStorage;
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const content = (n?: Note) =>
  n ? { ...n, lastOpenedAt: undefined } : undefined;
/** Three-way reconciliation keeps remote data and copies only conflicting local notes. */
export function reconcile(
  base: Workspace | null,
  local: Workspace,
  remote: Workspace,
): { workspace: Workspace; copies: Map<string, string> } {
  const original = base || empty();
  const folders = [...remote.folders];
  const folderRemap = new Map<string, string>();
  for (const old of original.folders) {
    if (
      !local.folders.some((f) => f.id === old.id) &&
      equal(
        remote.folders.find((f) => f.id === old.id),
        old,
      )
    ) {
      const i = folders.findIndex((f) => f.id === old.id);
      if (i >= 0) folders.splice(i, 1);
    }
  }
  for (const f of local.folders) {
    const old = original.folders.find((x) => x.id === f.id),
      other = remote.folders.find((x) => x.id === f.id);
    if (equal(f, old)) continue;
    if (!other || equal(other, old)) {
      const i = folders.findIndex((x) => x.id === f.id);
      if (i >= 0) folders.splice(i, 1);
      folders.push({ ...f, name: uniqueFolderName(f.name, folders) });
    } else if (!equal(f, other)) {
      const id = crypto.randomUUID();
      folderRemap.set(f.id, id);
      folders.push({ ...f, id, name: uniqueFolderName(f.name, folders) });
    }
  }
  const notes = [...remote.notes];
  const copies = new Map<string, string>();
  const localIds = new Set<string>();
  for (const old of original.notes) {
    if (
      !local.notes.some((n) => n.id === old.id) &&
      equal(content(remote.notes.find((n) => n.id === old.id)), content(old))
    ) {
      const i = notes.findIndex((n) => n.id === old.id);
      if (i >= 0) notes.splice(i, 1);
    }
  }
  for (const n of local.notes) {
    const old = original.notes.find((x) => x.id === n.id),
      other = remote.notes.find((x) => x.id === n.id);
    if (equal(content(n), content(old)) || equal(content(n), content(other))) {
      const i = notes.findIndex((x) => x.id === n.id);
      if (i >= 0)
        notes[i] = {
          ...notes[i],
          lastOpenedAt:
            Math.max(n.lastOpenedAt || 0, notes[i].lastOpenedAt || 0) ||
            undefined,
        };
      continue;
    }
    if (equal(content(other), content(old)) || (!other && !old)) {
      const i = notes.findIndex((x) => x.id === n.id);
      if (i >= 0) notes.splice(i, 1);
      notes.push(n);
      localIds.add(n.id);
    } else {
      const id = crypto.randomUUID();
      copies.set(n.id, id);
      localIds.add(id);
      notes.push({
        ...n,
        id,
        title: (n.title || "Untitled thought") + " (local copy)",
      });
    }
  }
  return {
    copies,
    workspace: {
      ...local,
      folders,
      notes: notes.map((n) => {
        const localNote = localIds.has(n.id);
        const folderId =
          localNote && n.folderId
            ? folderRemap.get(n.folderId) || n.folderId
            : n.folderId;
        return {
          ...n,
          folderId: folders.some((f) => f.id === folderId) ? folderId : null,
          doc: localNote ? rewriteLinks(n.doc, copies) : n.doc,
        };
      }),
      revision: remote.revision,
    },
  };
}
