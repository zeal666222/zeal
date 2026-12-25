// Server-only Web Push delivery helper.
// Fails safely when VAPID environment variables are not configured.

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushDeliverySummary {
  configured: boolean;
  attempted: number;
  delivered: number;
  expiredEndpoints: string[];
  failed: number;
}

export function isVapidConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
    process.env.VAPID_PRIVATE_KEY?.trim() &&
    process.env.VAPID_SUBJECT?.trim(),
  );
}

export function sanitizePushPayload(payload: PushPayload): Required<PushPayload> {
  const safeTitle = (payload.title || "Zeal").trim().slice(0, 80) || "Zeal";
  const safeBody =
    (payload.body || "You have a new update in Zeal.").trim().slice(0, 200) ||
    "You have a new update in Zeal.";
  const safeUrl =
    typeof payload.url === "string" && payload.url.startsWith("/") && !payload.url.startsWith("//")
      ? payload.url
      : "/";
  const safeTag =
    typeof payload.tag === "string" && payload.tag.trim()
      ? payload.tag.trim().slice(0, 64)
      : "zeal-notification";
  return { title: safeTitle, body: safeBody, url: safeUrl, tag: safeTag };
}

export function isPermanentPushError(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}

export type PushSender = (
  subscription: StoredPushSubscription,
  payloadJson: string,
) => Promise<{ statusCode?: number } | void>;

/**
 * Delivers a sanitized push payload to owned subscriptions using an injected sender
 * (e.g. `web-push` once installed and configured with staging/prod VAPID keys).
 * Never logs endpoints, keys, or secrets.
 */
export async function deliverPushNotifications(
  subscriptions: StoredPushSubscription[],
  payload: PushPayload,
  sender?: PushSender,
): Promise<PushDeliverySummary> {
  if (!isVapidConfigured() || !sender) {
    return {
      configured: false,
      attempted: 0,
      delivered: 0,
      expiredEndpoints: [],
      failed: 0,
    };
  }

  const serialized = JSON.stringify(sanitizePushPayload(payload));
  const seen = new Set<string>();
  const expiredEndpoints: string[] = [];
  let attempted = 0;
  let delivered = 0;
  let failed = 0;

  for (const sub of subscriptions) {
    if (!sub.endpoint || seen.has(sub.endpoint)) continue;
    seen.add(sub.endpoint);
    attempted += 1;
    try {
      await sender(sub, serialized);
      delivered += 1;
    } catch (error) {
      const statusCode =
        typeof error === "object" && error !== null && "statusCode" in error
          ? Number((error as { statusCode?: unknown }).statusCode)
          : undefined;
      if (isPermanentPushError(statusCode)) {
        expiredEndpoints.push(sub.endpoint);
      } else {
        failed += 1;
      }
    }
  }

  return {
    configured: true,
    attempted,
    delivered,
    expiredEndpoints,
    failed,
  };
}
