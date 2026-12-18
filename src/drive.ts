import {
  empty,
  parseWorkspace,
  uniqueFolderName,
  type Workspace,
} from "./store";
import { partition, syncStores, type Revision } from "./revisions";
import type { StorageContext } from "./repository";

const api = "https://www.googleapis.com/drive/v3/files";
const folder = "application/vnd.google-apps.folder";
const invalid = "Drive files need review. Your local notes are safe.";
type FileInfo = {
  id: string;
  name: string;
  shared: boolean;
  version: string;
  appProperties: Record<string, string>;
};
type RecordInfo = {
  entity: string[];
  parents: string[];
  fileId: string;
  version?: string;
};
const entity = (r: Revision) => [
  partition,
  r.kind,
  r.op === "delete" ? r.entityId : r.value.id,
];

export class Drive {
  constructor(
    private token: string,
    readonly id: string,
    private signal: AbortSignal,
  ) {}
  async request(url: string, init: RequestInit = {}) {
    const response = await fetch(url, {
      ...init,
      signal: this.signal,
      headers: { Authorization: "Bearer " + this.token, ...init.headers },
    });
    if (response.status === 401) throw new Error("Reconnect Google Drive");
    if (!response.ok && response.status !== 409)
      throw new Error("Drive unavailable. Changes queued.");
    return response;
  }
  async list() {
    const files: FileInfo[] = [];
    let pageToken = "";
    do {
      const query = new URLSearchParams({
        q:
          "trashed=false and 'me' in owners and appProperties has { key='pagekind' and value='" +
          this.id +
          "' }",
        fields:
          "nextPageToken,incompleteSearch,files(id,name,shared,version,appProperties)",
        pageSize: "1000",
      });
      if (pageToken) query.set("pageToken", pageToken);
      const page = await (await this.request(api + "?" + query)).json();
      if (page.incompleteSearch) throw new Error(invalid);
      files.push(...(page.files ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    if (files.some((f) => f.shared))
      throw new Error("Unshare Pagekind files before syncing.");
    return files;
  }
  async read(id: string) {
    return (
      await this.request(api + "/" + encodeURIComponent(id) + "?alt=media")
    ).json();
  }
  async reserve() {
    const data = await (
      await this.request(api + "/generateIds?count=1&space=drive")
    ).json();
    return data.ids[0] as string;
  }
  async create(
    name: string,
    role: string,
    parent?: string,
    value?: object,
    id?: string,
  ) {
    const meta = {
      id,
      name,
      parents: parent ? [parent] : undefined,
      mimeType: value ? "application/json" : folder,
      appProperties: { pagekind: this.id, role },
    };
    const boundary = crypto.randomUUID();
    const body = value
      ? [
          "--" + boundary,
          "Content-Type: application/json; charset=UTF-8",
          "",
          JSON.stringify(meta),
          "--" + boundary,
          "Content-Type: application/json; charset=UTF-8",
          "",
          JSON.stringify(value),
          "--" + boundary + "--",
          "",
        ].join("\r\n")
      : JSON.stringify(meta);
    const response = await this.request(
      value
        ? "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart"
        : api,
      {
        method: "POST",
        headers: {
          "Content-Type": value
            ? "multipart/related; boundary=" + boundary
            : "application/json",
        },
        body,
      },
    );
    if (response.status === 409) {
      if (!id || JSON.stringify(await this.read(id)) !== JSON.stringify(value))
        throw new Error(invalid);
      return id;
    }
    const created = await response.json();
    if (!created.id || (id && id !== created.id)) throw new Error(invalid);
    return created.id as string;
  }
  async upload(storage: StorageContext) {
    const files = await this.list();
    const find = (role: string) => {
      const matches = files.filter((f) => f.appProperties.role === role);
      if (matches.length > 1)
        throw new Error("Multiple Pagekind folders found. Sync paused.");
      return matches[0]?.id;
    };
    const root = find("root") ?? (await this.create("Pagekind", "root"));
    const descriptor = find("workspace");
    if (descriptor) {
      const doc = await this.read(descriptor);
      if (
        doc.workspaceId !== this.id ||
        doc.version !== 1 ||
        doc.format !== "pagekind.workspace"
      )
        throw new Error(invalid);
    } else
      await this.create("workspace.json", "workspace", root, {
        workspaceId: this.id,
        version: 1,
        format: "pagekind.workspace",
        createdAt: Date.now(),
      });
    const revisions =
      find("revisions") ?? (await this.create("revisions", "revisions", root));
    const months = new Map<string, string>();
    const db = await storage.database();
    while (
      await request(db.transaction("outbox").objectStore("outbox").count())
    ) {
      this.signal.throwIfAborted();
      const upload = await storage.uploadQueue.claim(await this.reserve());
      if (!upload) throw new Error("Changes queued. Retrying soon.");
      try {
        const r = upload.revision;
        if (r.workspaceId !== this.id) throw new Error(invalid);
        const month = new Date(r.savedAt).toISOString().slice(0, 7);
        const dir =
          months.get(month) ??
          find(month) ??
          (await this.create(month, month, revisions));
        months.set(month, dir);
        await this.create(
          r.revisionId + ".json",
          "revision",
          dir,
          r,
          upload.fileId,
        );
      } catch (e) {
        await storage.uploadQueue.finish(upload, false);
        throw e;
      }
      if (!(await storage.uploadQueue.finish(upload, true)))
        throw new Error("Changes queued. Retrying soon.");
    }
  }
  async sync(storage: StorageContext) {
    if (this.id !== storage.workspaceId || !/^[a-f0-9]{64}$/.test(this.id))
      throw new Error(invalid);
    await this.upload(storage);
    const db = await storage.database();
    const known = new Map<string, RecordInfo>();
    const store = db.transaction("revisions").objectStore("revisions");
    const [keys, records] = await Promise.all([
      request(store.getAllKeys()),
      request(store.getAll()),
    ]);
    const byFile = new Map<string, string>();
    records.forEach((r, i) => {
      const id = (keys[i] as string[])[1];
      known.set(id, r);
      byFile.set(r.fileId, id);
    });
    const files = (await this.list()).filter(
      (f) => f.appProperties.role === "revision",
    );
    const updates = new Map<string, Revision>();
    let versionChanged = false;
    for (const file of files) {
      const seen = byFile.get(file.id);
      if (seen) {
        const info = known.get(seen)!;
        if (info.version && info.version !== file.version)
          throw new Error(invalid);
        if (!info.version) versionChanged = true;
        info.version = file.version;
        byFile.delete(file.id);
        continue;
      }
      const r: Revision = await this.read(file.id);
      validate(r, this.id);
      if (known.has(r.revisionId)) throw new Error(invalid);
      updates.set(r.revisionId, r);
      known.set(r.revisionId, {
        entity: entity(r),
        parents: r.parents,
        fileId: file.id,
        version: file.version,
      });
    }
    if (byFile.size) throw new Error(invalid);
    this.signal.throwIfAborted();
    if (!updates.size && !versionChanged) return false;
    return applyRemote(db, known, updates);
  }
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function validate(r: Revision, id: string) {
  if (
    r.format !== "pagekind.revision" ||
    r.version !== 1 ||
    r.workspaceId !== id ||
    !["note", "folder"].includes(r.kind) ||
    !["put", "delete"].includes(r.op) ||
    typeof r.revisionId !== "string" ||
    !r.revisionId ||
    !Array.isArray(r.parents) ||
    r.parents.some((p) => typeof p !== "string") ||
    typeof entity(r)[2] !== "string"
  )
    throw new Error(invalid);
  if (r.op === "put") {
    const w = empty();
    if (r.kind === "note") w.notes.push(r.value);
    else w.folders.push(r.value);
    parseWorkspace(JSON.stringify(w));
  }
}

// Only fast-forward a single branch. Divergent tips remain intact in Drive.
async function applyRemote(
  db: IDBDatabase,
  known: Map<string, RecordInfo>,
  updates: Map<string, Revision>,
) {
  const tips = new Set(known.keys());
  const children = new Map<string, string[]>();
  const pending = new Map<string, number>();
  const roots: string[] = [];
  for (const [id, r] of known) {
    pending.set(id, r.parents.length);
    if (!r.parents.length) roots.push(id);
    for (const parent of r.parents) {
      if (
        JSON.stringify(known.get(parent)?.entity) !== JSON.stringify(r.entity)
      )
        throw new Error(invalid);
      tips.delete(parent);
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(id);
    }
  }
  for (const id of roots) {
    for (const child of children.get(id) ?? []) {
      const left = pending.get(child)! - 1;
      pending.set(child, left);
      if (!left) roots.push(child);
    }
  }
  if (roots.length !== known.size) throw new Error(invalid);
  const seen = new Set<string>();
  for (const tip of tips) {
    const key = JSON.stringify(known.get(tip)!.entity);
    if (seen.has(key))
      throw new Error(
        "Conflicting edits in Drive. Both versions kept. Sync paused.",
      );
    seen.add(key);
  }
  const tx = db.transaction(["workspaces", ...syncStores], "readwrite");
  const workspaces = tx.objectStore("workspaces");
  const [raw, count, stored] = await Promise.all([
    request(workspaces.get(partition)),
    request(tx.objectStore("outbox").count()),
    request(tx.objectStore("revisions").getAllKeys()),
  ]);
  if (count || stored.some((key) => !known.has((key as string[])[1])))
    throw new Error("Changes queued. Retrying soon.");
  const w: Workspace = raw ? parseWorkspace(raw) : empty();
  let changed = false;
  for (const id of tips) {
    const r = updates.get(id);
    if (!r) continue;
    changed = true;
    const key = entity(r);
    if (r.kind === "note") {
      const local = w.notes.find((n) => n.id === key[2]);
      w.notes = w.notes.filter((n) => n.id !== key[2]);
      if (r.op === "put")
        w.notes.unshift({ ...r.value, lastOpenedAt: local?.lastOpenedAt });
      else if (w.preferences.lastNote === key[2]) w.preferences.lastNote = null;
    } else {
      w.folders = w.folders.filter((f) => f.id !== key[2]);
      if (r.op === "put") w.folders.push(r.value);
    }
  }
  if (changed) {
    w.revision = crypto.randomUUID();
    w.folders.sort((a, b) => a.id.localeCompare(b.id));
    w.folders.forEach((f, i) => {
      f.name = uniqueFolderName(f.name.trim(), w.folders.slice(0, i));
    });
    const checked = parseWorkspace(JSON.stringify(w));
    workspaces.put(JSON.stringify(checked), partition);
    for (const id of tips) {
      const info = known.get(id)!;
      tx.objectStore("heads").put(
        { revisionId: id, parents: info.parents, draft: false },
        info.entity,
      );
    }
  }
  for (const [id, info] of known)
    tx.objectStore("revisions").put(info, [partition, id]);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error(invalid));
  });
  return changed;
}
