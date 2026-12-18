import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { UserRound, X } from "lucide-react";

type User = { email: string; name: string; plan: "free" | "plus" };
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
      : {},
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

export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [client, setClient] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [drive, setDrive] = useState<{
    token: string;
    expiresIn: number;
  } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const google = () =>
    (window as Window & { google?: { accounts: { oauth2: Client } } }).google
      ?.accounts.oauth2;

  useEffect(() => {
    if (import.meta.env.VITE_ACCOUNTS !== "true") return;
    let active = true;
    const refresh = () =>
      api("session")
        .then((data) => {
          if (!active) return;
          setClient(data.clientId || "");
          setUser(data.user);
        })
        .catch(() => {
          /* Guest writing stays available offline. */
        });
    const changed = () => {
      setDrive(null);
      void refresh();
    };
    window.addEventListener("storage", changedSession);
    function changedSession(e: StorageEvent) {
      if (e.key === "pagekind.session-change") changed();
    }
    void refresh();
    return () => {
      active = false;
      window.removeEventListener("storage", changedSession);
    };
  }, []);
  useEffect(() => {
    if (!drive) return;
    const timer = setTimeout(() => {
      setDrive(null);
      setMessage("Drive access expired. Reconnect when you need it.");
    }, drive.expiresIn * 1000);
    return () => clearTimeout(timer);
  }, [drive]);
  function open() {
    setMessage("");
    dialog.current?.showModal();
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
      const data = await api(path, body);
      if (path === "drive") setDrive(data);
      else {
        setUser(path === "sign-in" ? data : null);
        setDrive(null);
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
      {children}
      <dialog
        className="modal account-dialog"
        ref={dialog}
        aria-labelledby="account-heading"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="account-heading">
            {user ? "Your account" : "Sign in to Pagekind"}
          </h2>
          <button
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
            <h4>GOOGLE DRIVE</h4>
            <p className="muted">
              Connect to allow access to files Pagekind creates or you choose.
              Sync isn’t active yet. Your notes stay in this browser.
            </p>
            {drive ? (
              <>
                <p role="status">Drive connected for this session</p>
                <button onClick={() => setDrive(null)}>Disconnect Drive</button>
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
              Signing out leaves local notes available to anyone using this
              browser profile.
            </p>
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
