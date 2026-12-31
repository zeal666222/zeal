"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { usePresence, channels } from "@zeal/realtime";

export interface VisitorPresenceState extends Record<string, unknown> {
  path: string;
  name: string | null;
  avatar: string | null;
  onlineAt: string;
}

export interface VisitorIdentity {
  id: string;
  name?: string | null;
  avatar?: string | null;
}

let anonymousKey: string | null = null;
const getVisitorKey = () => anonymousKey;
const getServerVisitorKey = () => null;

function initializeVisitorKey(notify: () => void) {
  if (anonymousKey === null) {
    const generated = `anon-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    try {
      anonymousKey = sessionStorage.getItem("zeal-visitor-key") ?? generated;
      sessionStorage.setItem("zeal-visitor-key", anonymousKey);
    } catch {
      anonymousKey ??= generated;
    }
    notify();
  }
  return () => {};
}

// Tracks the current tab on the site-wide presence channel. Presence state is
// replaced (not appended) on every route change, so `onlineAt` doubles as the
// visitor's last-activity timestamp — no heartbeat timers needed.
export function useVisitorPresence(identity: VisitorIdentity | null): void {
  const pathname = usePathname();
  const guestKey = useSyncExternalStore(initializeVisitorKey, getVisitorKey, getServerVisitorKey);
  const key = identity?.id ?? guestKey;
  const name = identity?.name ?? null;
  const avatar = identity?.avatar ?? null;

  const { track, untrack } = usePresence<VisitorPresenceState>(
    key ? channels.sitePresence() : null,
    key ?? "",
    () => {},
  );

  // Presence auto-expires when the socket closes, but a hidden tab keeps the
  // socket open forever — untrack on hidden so "active" means actually looking.
  // Refresh `onlineAt` every 30s while visible and immediately on network reconnect.
  useEffect(() => {
    if (!key) return;
    const sendPresence = () => {
      track({
        path: pathname,
        name,
        avatar,
        onlineAt: new Date().toISOString(),
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        sendPresence();
      } else {
        untrack();
      }
    };
    onVisibility();
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === "visible") sendPresence();
    }, 30_000);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onVisibility);
    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onVisibility);
    };
  }, [pathname, key, name, avatar, track, untrack]);
}
