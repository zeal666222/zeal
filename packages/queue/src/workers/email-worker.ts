import { JobQueueClient, type Job } from "../client";

export interface EmailJobPayload {
  to: string;
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
  templateId?: string;
  templateData?: Record<string, unknown>;
}

async function sendEmail(payload: EmailJobPayload, jobId?: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = payload.from?.trim() || process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) throw new Error("Queue email provider or sender is not configured");
  if (!payload.to?.trim() || !payload.subject?.trim() || !payload.html?.trim()) {
    throw new Error("Queued email requires a recipient, subject, and HTML body");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (jobId) headers["Idempotency-Key"] = `zeal-queue-email/${jobId}`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers,
    body: JSON.stringify({
      to: [payload.to],
      from,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
      reply_to: payload.replyTo,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Queue email provider rejected the request (HTTP ${response.status})`);
  const receipt = await response.json() as { id?: string } | null;
  if (!receipt?.id) throw new Error("Queue email provider returned no acceptance receipt");
}

export function createEmailWorker(queue?: JobQueueClient) {
  const client = queue ?? new JobQueueClient();

  return client.process<EmailJobPayload>("send-email", async (job: Job<EmailJobPayload>) => {
    await sendEmail(job.payload, job.id);
  });
}

export { sendEmail };
