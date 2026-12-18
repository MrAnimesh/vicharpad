import { createStorage, guestStorage, type StorageContext } from "./repository";
import { empty, type Workspace } from "./store";
import { useDrive, type Access } from "./useDrive";
import {
  createContext,
  useContext,
  useCallback,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { UserRound, X } from "lucide-react";

type User = {
  workspaceId: string;
  email: string;
  name: string;
  plan: "free" | "plus";
};
type Client = {
  initCodeClient(config: {
    client_id: string;
    scope: string;
    ux_mode: "popup";
    include_granted_scopes: boolean;
    hint?: string;
    callback: (response: { code?: string }) => void;
    error_callback: () => void;
  }): { requestCode: () => void };
};
const Account = createContext<{ user: User | null; open: () => void } | null>(
  null,
);
const driveScope = "https://www.googleapis.com/auth/drive.file";

async function api(path: string, body?: object) {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify(body),
        }
      : { signal: AbortSignal.timeout(5000) },
  );
  const data = await res.json();
  if (!res.ok)
    throw new Error(
      typeof data.detail === "string" ? data.detail : "Please try again.",
    );
  return data;
}

export function AccountButton() {
  const account = useContext(Account);
  if (!account) return null;
  return (
    <button className="account-trigger" onClick={account.open}>
      <UserRound size={16} />
      {account.user ? "Account" : "Sign in"}
    </button>
  );
}

const WorkspaceContext = createContext({ storage: guestStorage, status: "" });
export const useWorkspace = () => useContext(WorkspaceContext);
export const workspaceGuard: { flush?: () => Promise<boolean> } = {};

export function AccountProvider({ children }: { children: ReactNode }) {
  const [checking, setChecking] = useState(
    import.meta.env.VITE_ACCOUNTS === "true",
  );
  const [user, setUser] = useState<User | null>(null);
  const [client, setClient] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [drive, setDrive] = useState<Access | null>(null);
  const [storage, setStorage] = useState(guestStorage);
  const [pending, setPending] = useState<{
    storage: StorageContext;
    guest: Workspace;
  } | null>(null);
  const expire = useCallback(() => {
    setDrive(null);
    setMessage("Drive access expired. Reconnect to sync.");
  }, []);
  const status = useDrive(storage, drive, expire);
  const generation = useRef(0);
  async function flush() {
    if (workspaceGuard.flush && !(await workspaceGuard.flush()))
      throw new Error(
        "Save your changes or resolve the conflict before switching accounts.",
      );
  }
  function switchTo(next: StorageContext, restore = false) {
    if (!restore && location.hash.startsWith("#note/"))
      history.replaceState(null, "", "#editor");
    setStorage(next);
    setPending(null);
  }
  async function identify(next: User | null, restore = false) {
    const current = ++generation.current;
    setDrive(null);
    await flush();
    if (current !== generation.current) return;
    if (!next) {
      setUser(null);
      switchTo(guestStorage);
      return;
    }
    if (!/^[a-f0-9]{64}$/.test(next.workspaceId))
      throw new Error("Update the account server to enable Drive.");
    const target = createStorage(next.workspaceId);
    const existing = await target.repository.load();
    const guest = existing ? null : await guestStorage.repository.load();
    if (current !== generation.current) return;
    setUser(next);
    if (!existing && guest && guest.notes.some((n) => !n.trashed)) {
      setPending({ storage: target, guest });
      if (!dialog.current?.open) open();
      return;
    }
    if (!existing) await target.repository.save(empty(), null);
    if (current === generation.current) switchTo(target, restore);
  }
  async function choose(copy: boolean) {
    if (!pending) return;
    setBusy(true);
    const current = generation.current;
    try {
      const { guest, storage: target } = pending;
      const workspace = empty();
      if (copy) {
        workspace.notes = guest.notes.filter((n) => !n.trashed);
        workspace.folders = guest.folders;
        workspace.preferences = {
          ...guest.preferences,
          lastNote: workspace.notes.some(
            (n) => n.id === guest.preferences.lastNote,
          )
            ? guest.preferences.lastNote
            : null,
        };
      }
      await target.repository.save(workspace, null);
      if (current === generation.current) {
        switchTo(target);
        setMessage(
          copy
            ? "Copied to your local account workspace. Connect Drive to sync."
            : "Your guest notes are still on this device.",
        );
      }
    } catch {
      setMessage("Couldn't create this workspace. Reload to try again.");
    } finally {
      setBusy(false);
    }
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const google = () =>
    (window as Window & { google?: { accounts: { oauth2: Client } } }).google
      ?.accounts.oauth2;

  useEffect(() => {
    if (import.meta.env.VITE_ACCOUNTS !== "true") return;
    let active = true;
    const refresh = async (restore = false) => {
      const current = generation.current;
      try {
        const data = await api("session");
        if (!active || current !== generation.current) return;
        setClient(data.clientId || "");
        if (data.user || !restore) await identify(data.user, restore);
      } catch {
        if (active && !restore && generation.current === current)
          await identify(null);
      } finally {
        if (active) setChecking(false);
      }
    };
    const changed = () => {
      generation.current++;
      setDrive(null);
      setUser(null);
      setPending(null);
      void refresh();
    };
    window.addEventListener("storage", changedSession);
    function changedSession(e: StorageEvent) {
      if (e.key === "pagekind.session-change") changed();
    }
    void refresh(true);
    return () => {
      active = false;
      window.removeEventListener("storage", changedSession);
    };
  }, []);
  useEffect(() => {
    if (!drive) return;
    const timer = setTimeout(() => {
      expire();
    }, drive.expiresIn * 1000);
    return () => clearTimeout(timer);
  }, [drive, expire]);
  function open() {
    setMessage("");
    if (!dialog.current?.open) dialog.current?.showModal();
    if (google()) {
      setReady(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => setReady(true);
    script.onerror = () =>
      setMessage("Couldn’t load Google. Close and retry when online.");
    document.head.append(script);
  }
  function notify() {
    try {
      localStorage.setItem("pagekind.session-change", crypto.randomUUID());
    } catch {
      /* Optional tab notification. */
    }
  }
  async function submit(path: string, body: object) {
    setBusy(true);
    setMessage("");
    try {
      if (path !== "drive") await flush();
      const current = generation.current;
      const data = await api(path, body);
      if (current !== generation.current) return;
      if (path === "drive") {
        if (data.workspaceId !== storage.workspaceId || !data.workspaceId)
          throw new Error("Reconnect using your signed-in account.");
        setDrive(data);
      } else {
        await identify(path === "sign-in" ? data : null);
        notify();
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Couldn’t connect. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function authorize() {
    const cancelled = () => {
      setBusy(false);
      setMessage("Connection cancelled. You can keep writing locally.");
    };
    setBusy(true);
    setMessage("");
    try {
      google()!
        .initCodeClient({
          client_id: client,
          scope: "openid email profile" + (user ? " " + driveScope : ""),
          include_granted_scopes: false,
          ux_mode: "popup",
          hint: user?.email,
          callback: (result) =>
            result.code
              ? void submit(user ? "drive" : "sign-in", { code: result.code })
              : cancelled(),
          error_callback: cancelled,
        })
        .requestCode();
    } catch {
      cancelled();
    }
  }
  return (
    <Account.Provider value={client ? { user, open } : null}>
      <WorkspaceContext.Provider
        value={{
          storage,
          status: status || (storage.workspaceId ? "Drive disconnected" : ""),
        }}
      >
        {!checking && children}
      </WorkspaceContext.Provider>
      <dialog
        className="modal account-dialog"
        ref={dialog}
        onCancel={(e) => {
          if (pending || busy) e.preventDefault();
        }}
        aria-labelledby="account-heading"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="account-heading">
            {user ? "Your account" : "Sign in to Pagekind"}
          </h2>
          <button
            disabled={!!pending || busy}
            aria-label="Close account"
            className="icon-button"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        {user ? (
          <>
            <h4>{user.plan === "plus" ? "PAGEKIND PLUS" : "PAGEKIND FREE"}</h4>
            <strong>{user.name}</strong>
            <p className="muted">{user.email}</p>
            {pending ? (
              <>
                <h3>Bring your thoughts with you</h3>
                <p className="muted">
                  Copy {pending.guest.notes.filter((n) => !n.trashed).length}{" "}
                  guest notes into this account? Archived notes are included.
                  Trash stays behind. Your guest originals stay on this device.
                </p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => choose(true)}
                >
                  Bring my notes
                </button>
                <button
                  className="guest-action"
                  disabled={busy}
                  onClick={() => choose(false)}
                >
                  Start fresh
                </button>
                <p className="fine-print">
                  Start fresh skips the guest copy. Connecting Drive still
                  retrieves existing notes.
                </p>
              </>
            ) : (
              <>
                <h4>GOOGLE DRIVE</h4>
                <p className="muted">
                  Connecting syncs this account’s notes and folders to Pagekind
                  in Google Drive. Earlier versions, including deleted text,
                  remain in Drive.
                </p>
                {drive ? (
                  <>
                    <p role="status">{status}</p>
                    <button
                      disabled={status === "Syncing…"}
                      className="primary"
                      onClick={async () => {
                        try {
                          await flush();
                          window.dispatchEvent(new Event("pagekind.sync"));
                        } catch {
                          setMessage("Save your local changes before syncing.");
                        }
                      }}
                    >
                      Sync now
                    </button>
                    <button
                      className="guest-action"
                      onClick={() => setDrive(null)}
                    >
                      Disconnect Drive
                    </button>
                  </>
                ) : (
                  <button
                    className="primary"
                    disabled={!ready || busy}
                    onClick={authorize}
                  >
                    Connect Google Drive
                  </button>
                )}
                <p className="fine-print">
                  Reconnect after reloading. Signing out returns to guest notes.
                  Local account data stays in this browser.
                </p>
              </>
            )}
            <button disabled={busy} onClick={() => submit("sign-out", {})}>
              Sign out
            </button>
          </>
        ) : (
          <>
            <p className="muted">
              Your first sign-in creates a free account. Pagekind saves your
              Google account ID, name and email. Your notes stay on this device.
            </p>
            <button
              className="primary"
              disabled={!ready || busy}
              onClick={authorize}
            >
              Continue with Google
            </button>
            <button
              className="guest-action"
              onClick={() => {
                dialog.current?.close();
                if (!location.hash.startsWith("#note/"))
                  location.hash = "editor";
              }}
            >
              Continue as guest
            </button>
          </>
        )}
        {message && (
          <p role="status" className="muted">
            {message}
          </p>
        )}
      </dialog>
    </Account.Provider>
  );
}
