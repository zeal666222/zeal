import { JobQueueClient, type Job } from "../client";

export interface NotificationJobPayload {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** Push subscription endpoint (web push) */
  endpoint?: string;
  /** FCM device token (mobile push) */
  deviceToken?: string;
  /** Notification category for grouping */
  category?: string;
  /** Deep link to open when tapped */
  actionUrl?: string;
}

async function sendNotification(_payload: NotificationJobPayload): Promise<void> {
  throw new Error("Queued push notification delivery is not configured");
}

export function createNotificationWorker(queue?: JobQueueClient) {
  const client = queue ?? new JobQueueClient();

  return client.process<NotificationJobPayload>(
    "send-notification",
    async (job: Job<NotificationJobPayload>) => {
      await sendNotification(job.payload);
    },
  );
}

export { sendNotification };
