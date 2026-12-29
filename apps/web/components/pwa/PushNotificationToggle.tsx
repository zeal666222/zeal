"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";

type SubscriptionStatus = "checking" | "denied" | "subscribed" | "idle";

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
const subscribeToCapability = () => () => {};
const getServerCapability = () => "checking" as const;

function getCapability() {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return "unsupported";
  }
  if (!publicKey) return "unconfigured";
  if (Notification.permission === "denied") return "denied";
  return "supported";
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function PushNotificationToggle() {
  const capability = useSyncExternalStore(subscribeToCapability, getCapability, getServerCapability);
  const [subscriptionStatus, setStatus] = useState<SubscriptionStatus>("checking");
  const status = capability === "supported" ? subscriptionStatus : capability;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (capability !== "supported") return;

    let cancelled = false;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (!cancelled) setStatus(sub ? "subscribed" : "idle");
      })
      .catch(() => {
        if (!cancelled) setStatus("idle");
      });
    return () => {
      cancelled = true;
    };
  }, [capability]);

  const subscribe = async () => {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "idle");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const res = await fetch("/api/notifications/push-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? "Could not save notification subscription");
      }
      setStatus("subscribed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not enable notifications");
    } finally {
      setBusy(false);
    }
  };

  const unsubscribe = async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const res = await fetch("/api/notifications/push-subscription", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        if (!res.ok) throw new Error("Could not remove notification subscription");
        await sub.unsubscribe();
      }
      setStatus("idle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disable notifications");
    } finally {
      setBusy(false);
    }
  };

  if (status === "checking") {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Checking notification support…
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {status === "subscribed" ? (
            <Bell className="h-4 w-4 text-emerald-500 shrink-0" />
          ) : (
            <BellOff className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Browser Push Notifications</p>
            <p className="text-xs text-muted-foreground">
              {status === "unsupported" && "This browser does not support push notifications."}
              {status === "unconfigured" && "Push notifications are not configured in this environment."}
              {status === "denied" && "Notifications are blocked in your browser settings."}
              {status === "subscribed" && "Active on this device. You can disable it anytime."}
              {status === "idle" && "Get alerts for bookings, messages, and important updates."}
            </p>
          </div>
        </div>
        {status === "idle" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void subscribe()}
            className="shrink-0 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
          >
            {busy ? "Enabling…" : "Enable"}
          </button>
        )}
        {status === "subscribed" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void unsubscribe()}
            className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-foreground disabled:opacity-50"
          >
            {busy ? "Disabling…" : "Disable"}
          </button>
        )}
      </div>
      {error && <p className="text-xs text-rose-500">{error}</p>}
    </div>
  );
}
