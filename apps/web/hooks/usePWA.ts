"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// usePWA — service worker registration + install prompt handling
// ═══════════════════════════════════════════════════════════════════════════════

import { useEffect, useState, useCallback, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function subscribeOnlineStatus(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

const getOfflineStatus = () => !navigator.onLine;
const getServerOfflineStatus = () => false;

export function usePWA() {
  const [isInstallable, setIsInstallable] = useState(false);
  const isOffline = useSyncExternalStore(subscribeOnlineStatus, getOfflineStatus, getServerOfflineStatus);
  const [swReady, setSwReady] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        setSwReady(reg.active !== null);
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "activated") {
              setSwReady(true);
              // Trigger prefetch of likely navigation targets after SW activates
              worker.postMessage("PREFETCH");
            }
          });
        });
        // If SW is already active, trigger prefetch
        if (reg.active) {
          reg.active.postMessage("PREFETCH");
        }
      } catch {
        // SW registration failed — non-critical
      }
    };

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setIsInstallable(true);
    };

    void register();
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setIsInstallable(false);
    return outcome === "accepted";
  }, [deferredPrompt]);

  const updateServiceWorker = useCallback(async () => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      await reg.update();
      if (reg.waiting) {
        reg.waiting.postMessage("SKIP_WAITING");
      }
    }
  }, []);

  return { isInstallable, isOffline, swReady, promptInstall, updateServiceWorker };
}
