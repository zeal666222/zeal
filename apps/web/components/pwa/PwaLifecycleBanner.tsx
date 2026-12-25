"use client";

import { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";

export function PwaLifecycleBanner() {
  const [offline, setOffline] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    let cleanupSw = () => {};
    if ("serviceWorker" in navigator) {
      let reloading = false;
      const onControllerChange = () => {
        if (reloading) return;
        reloading = true;
        window.location.reload();
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

      navigator.serviceWorker.ready
        .then((reg) => {
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                setWaitingWorker(installing);
              }
            });
          });
        })
        .catch(() => {});

      cleanupSw = () => {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      };
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      cleanupSw();
    };
  }, []);

  const applyUpdate = () => {
    waitingWorker?.postMessage("SKIP_WAITING");
  };

  if (offline) {
    return (
      <div
        role="status"
        className="fixed top-0 inset-x-0 z-[100] flex items-center justify-center gap-2 bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
        You are offline — reconnect to sync live data.
      </div>
    );
  }

  if (waitingWorker) {
    return (
      <div
        role="status"
        className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 rounded-full border border-white/15 bg-[#18181b] px-4 py-2 text-xs font-semibold text-white shadow-xl"
      >
        <RefreshCw className="h-3.5 w-3.5 text-purple-400" />
        A new version of Zeal is ready.
        <button
          type="button"
          onClick={applyUpdate}
          className="rounded-full bg-purple-600 px-3 py-1 text-xs font-bold text-white hover:bg-purple-500"
        >
          Update now
        </button>
      </div>
    );
  }

  return null;
}
