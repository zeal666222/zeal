import { JobQueueClient, type Job } from "../client";

export interface ReportJobPayload {
  type: "revenue" | "users" | "consultations" | "export" | "custom";
  format: "pdf" | "csv" | "json";
  requestedBy: string;
  dateRange?: {
    from: string;
    to: string;
  };
  filters?: Record<string, unknown>;
  /** Where to store the generated report (R2 path, etc.) */
  outputKey?: string;
  /** Email to notify when report is ready */
  notifyEmail?: string;
}

async function generateReport(_payload: ReportJobPayload): Promise<string> {
  throw new Error("Queued report generation is not configured");
}

export function createReportWorker(queue?: JobQueueClient) {
  const client = queue ?? new JobQueueClient();
  return client.process<ReportJobPayload>("generate-report", async (job: Job<ReportJobPayload>) => {
    await generateReport(job.payload);
  });
}

export { generateReport };
