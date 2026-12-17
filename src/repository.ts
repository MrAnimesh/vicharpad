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
export const repository: WorkspaceRepository = {
  async reset() {
    localStorage.removeItem(KEY);
  },
  async load() {
    let raw = "";
    try {
      raw = localStorage.getItem(KEY) || "";
      return raw ? parseWorkspace(raw) : null;
    } catch {
      throw new LoadFailure(raw || "Browser storage is unavailable.");
    }
  },
  async save(workspace, expectedRevision) {
    const write = () => {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        let existing: Workspace;
        try {
          existing = parseWorkspace(raw);
        } catch {
          throw new Error(
            "Stored data could not be read. Export your current notes before resetting.",
          );
        }
        if (existing.revision !== expectedRevision)
          throw new StorageConflict(existing);
      }
      localStorage.setItem(KEY, JSON.stringify(workspace));
    };
    if (navigator.locks)
      await navigator.locks.request("luma-workspace-write", write);
    else write();
  },
  async export(workspace) {
    return JSON.stringify(workspace, null, 2);
  },
  observe(onChange, onError) {
    const handler = (event: StorageEvent) => {
      if (event.key !== KEY) return;
      if (!event.newValue) {
        onError();
        return;
      }
      try {
        onChange(parseWorkspace(event.newValue));
      } catch {
        onError();
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  },
};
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
