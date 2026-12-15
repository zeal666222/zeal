"use client";

import { useEffect } from "react";

export function PresenceHeartbeat() {
  useEffect(() => {
    let request: AbortController | null = null;
    const heartbeat = () => {
      if (request) return;
      const controller = new AbortController();
      request = controller;
      void fetch("/api/consultant/heartbeat", { method: "POST", signal: controller.signal })
        .catch(() => {})
        .finally(() => { request = null; });
    };

    const timer = window.setInterval(heartbeat, 45_000);
    document.addEventListener("visibilitychange", heartbeat);
    heartbeat();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", heartbeat);
      request?.abort();
    };
  }, []);

  return null;
}
