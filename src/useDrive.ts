import { useEffect, useState } from "react";
import { Drive } from "./drive";
import type { StorageContext } from "./repository";

export type Access = { token: string; expiresIn: number; workspaceId: string };
export function useDrive(
  storage: StorageContext,
  access: Access | null,
  expire: () => void,
) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    setStatus("");
    if (!access || access.workspaceId !== storage.workspaceId) return;
    const controller = new AbortController();
    const drive = new Drive(
      access.token,
      access.workspaceId,
      controller.signal,
    );
    let timer: number | undefined,
      running = false,
      again = false;
    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = window.setTimeout(sync, delay);
    };
    async function sync() {
      if (controller.signal.aborted) return;
      if (!navigator.onLine) {
        setStatus("Saved offline");
        return;
      }
      if (running) {
        again = true;
        return;
      }
      running = true;
      setStatus("Syncing…");
      try {
        const changed = await drive.sync(storage);
        if (controller.signal.aborted) return;
        if (changed) {
          storage.notifyTabs();
          window.dispatchEvent(new Event(storage.channelName + ".incoming"));
        }
        setStatus(again ? "Changes queued" : "Saved to Drive");
      } catch (error) {
        if (controller.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "";
        if (reason === "Reconnect Google Drive") {
          expire();
          return;
        }
        setStatus(
          !navigator.onLine
            ? "Saved offline"
            : reason.startsWith("Conflicting") ||
                reason.startsWith("Unshare") ||
                reason.startsWith("Multiple") ||
                reason.includes("need review")
              ? reason
              : "Drive unavailable. Changes queued.",
        );
      } finally {
        running = false;
        if (!controller.signal.aborted) {
          schedule(again ? 1000 : 60000);
          again = false;
        }
      }
    }
    const edited = () => {
      setStatus("Changes queued");
      if (running) again = true;
      else schedule(10000);
    };
    const resume = () => schedule(200);
    window.addEventListener(storage.channelName, edited);
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("pagekind.sync", resume);
    void sync();
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener(storage.channelName, edited);
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pagekind.sync", resume);
    };
  }, [access, storage, expire]);
  return status;
}
