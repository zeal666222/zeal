import type { SupabaseClient } from "@supabase/supabase-js";
import {
  deliverPushNotifications,
  isVapidConfigured,
  type PushDeliverySummary,
  type PushPayload,
  type PushSender,
  type StoredPushSubscription,
} from "./web-push";

/**
 * Creates a real server-only PushSender backed by the installed `web-push` package.
 * Never logs VAPID private keys, subscription keys, or full endpoints.
 */
export async function createWebPushSender(): Promise<PushSender | undefined> {
  if (!isVapidConfigured()) return undefined;
  const webPush = await import("web-push");
  webPush.setVapidDetails(
    process.env.VAPID_SUBJECT!.trim(),
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(),
    process.env.VAPID_PRIVATE_KEY!.trim(),
  );
  return async (sub: StoredPushSubscription, payloadJson: string) => {
    await webPush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payloadJson,
    );
  };
}

/**
 * Loads owned subscriptions for a single user, delivers a sanitized push payload,
 * and cleans up permanently expired (404/410) subscriptions.
 */
export async function sendPushToUser(
  admin: SupabaseClient,
  userId: string,
  payload: PushPayload,
  injectedSender?: PushSender,
): Promise<PushDeliverySummary> {
  const sender = injectedSender ?? (await createWebPushSender());
  if (!sender) {
    return { configured: false, attempted: 0, delivered: 0, expiredEndpoints: [], failed: 0 };
  }

  const { data, error } = await admin
    .from("PushSubscription")
    .select("endpoint, p256dh, auth")
    .eq("userId", userId);

  if (error || !data?.length) {
    return { configured: true, attempted: 0, delivered: 0, expiredEndpoints: [], failed: 0 };
  }

  const summary = await deliverPushNotifications(data as StoredPushSubscription[], payload, sender);

  if (summary.expiredEndpoints.length > 0) {
    await admin
      .from("PushSubscription")
      .delete()
      .eq("userId", userId)
      .in("endpoint", summary.expiredEndpoints);
  }

  return summary;
}
