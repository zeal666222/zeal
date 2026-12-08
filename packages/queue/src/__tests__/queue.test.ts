// ═══════════════════════════════════════════════════════════════════════════════
// Job Queue — Unit tests
// ═══════════════════════════════════════════════════════════════════════════════
// These tests verify the JobQueueClient API contract. They mock the Supabase
// admin client so they can run without a live database.
// ═══════════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach } from "vitest";
import { JobQueueClient, JobQueueError } from "../client";
import { sendEmail } from "../workers/email-worker";

// ─── Mock @zeal/database/server ──────────────────────────────────────────────
const mockInsert = vi.fn();
const mockInsertSelect = vi.fn();
const mockInsertSingle = vi.fn().mockResolvedValue({
  data: { id: "test-job-id" },
  error: null,
});
const mockRpc = vi.fn();

// Count-query builder: chainable .eq() like the real PostgREST builder,
// resolving queued {count,error} results when awaited.
let statsQueue: Array<{ count: number | null; error: { message: string } | null }> = [];
const eqCalls: Array<[string, unknown]> = [];
function makeCountBuilder(): Record<string, unknown> {
  const b: Record<string, unknown> = {
    eq: vi.fn((col: string, val: unknown) => {
      eqCalls.push([col, val]);
      return b;
    }),
    then: (onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) => {
      const r = statsQueue.shift() ?? { count: 0, error: null };
      const p = Promise.resolve(r);
      return onF ? p.then(onF, onR) : p;
    },
  };
  return b;
}

const mockFrom = vi.fn(() => ({
  insert: mockInsert.mockReturnValue({
    select: mockInsertSelect.mockReturnValue({ single: mockInsertSingle }),
  }),
  select: vi.fn(() => makeCountBuilder()),
}));

vi.mock("@zeal/database/server", () => ({
  createAdminClient: () => ({
    from: mockFrom,
    rpc: mockRpc,
  }),
}));

describe("JobQueueClient", () => {
  let queue: JobQueueClient;

  beforeEach(() => {
    vi.clearAllMocks();
    statsQueue = [];
    eqCalls.length = 0;
    queue = new JobQueueClient();
  });

  describe("enqueue", () => {
    it("inserts a job with default options", async () => {
      const id = await queue.enqueue("send-email", {
        to: "user@example.com",
        subject: "Hello",
      });

      expect(id).toBe("test-job-id");
      expect(mockFrom).toHaveBeenCalledWith("JobQueue");
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "send-email",
          payload: { to: "user@example.com", subject: "Hello" },
          priority: 0,
          maxAttempts: 3,
          status: "pending",
        }),
      );
    });

    it("respects custom priority and maxAttempts", async () => {
      await queue.enqueue(
        "send-email",
        { to: "user@example.com" },
        { priority: 10, maxAttempts: 5 },
      );

      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          priority: 10,
          maxAttempts: 5,
        }),
      );
    });

    it("respects scheduledAt", async () => {
      const futureDate = new Date("2025-01-01T00:00:00Z");
      await queue.enqueue(
        "send-email",
        { to: "user@example.com" },
        { scheduledAt: futureDate },
      );

      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          scheduledAt: futureDate.toISOString(),
        }),
      );
    });

    it("throws JobQueueError on insert failure", async () => {
      mockInsertSingle.mockResolvedValueOnce({
        data: null,
        error: { message: "DB connection lost" },
      });

      await expect(
        queue.enqueue("send-email", { to: "x" }),
      ).rejects.toThrow(JobQueueError);
    });
  });

  describe("dequeue", () => {
    it("calls claim_queue_jobs RPC with correct params", async () => {
      mockRpc.mockResolvedValueOnce({
        data: [
          {
            id: "job-1",
            type: "send-email",
            payload: { to: "a@b.com" },
            status: "processing",
          },
        ],
        error: null,
      });

      const jobs = await queue.dequeue("send-email", 5);

      expect(mockRpc).toHaveBeenCalledWith("claim_queue_jobs", {
        p_type: "send-email",
        p_batch_size: 5,
      });
      expect(jobs).toHaveLength(1);
      expect(jobs[0]!.id).toBe("job-1");
    });

    it("returns empty array when no jobs available", async () => {
      mockRpc.mockResolvedValueOnce({ data: [], error: null });

      const jobs = await queue.dequeue("send-email");
      expect(jobs).toEqual([]);
    });

    it("throws JobQueueError on RPC failure", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "RPC timeout" },
      });

      await expect(queue.dequeue("send-email")).rejects.toThrow(JobQueueError);
    });
  });

  describe("complete", () => {
    it("calls complete_queue_job RPC", async () => {
      mockRpc.mockResolvedValueOnce({ data: true, error: null });

      const result = await queue.complete("job-123");

      expect(mockRpc).toHaveBeenCalledWith("complete_queue_job", {
        p_job_id: "job-123",
      });
      expect(result).toBe(true);
    });
  });

  describe("fail", () => {
    it("calls fail_queue_job RPC with error message", async () => {
      mockRpc.mockResolvedValueOnce({ data: true, error: null });

      const result = await queue.fail("job-123", "Network timeout");

      expect(mockRpc).toHaveBeenCalledWith("fail_queue_job", {
        p_job_id: "job-123",
        p_error_msg: "Network timeout",
      });
      expect(result).toBe(true);
    });
  });

  describe("stats", () => {
    it("returns queue statistics", async () => {
      // total query resolves first, then one per status
      statsQueue = [
        { count: 65, error: null }, // total
        { count: 10, error: null }, // pending
        { count: 3, error: null },  // processing
        { count: 50, error: null }, // completed
        { count: 2, error: null },  // failed
      ];

      const stats = await queue.stats("send-email");

      expect(stats).toEqual({
        total: 65,
        pending: 10,
        processing: 3,
        completed: 50,
        failed: 2,
      });
      expect(eqCalls).toContainEqual(["type", "send-email"]);
      expect(eqCalls).toContainEqual(["status", "pending"]);
    });
  });

  it("skips polling when the worker starts with an aborted signal", () => {
    queue.process("send-email", vi.fn(), { signal: AbortSignal.abort() });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("does not retry a successful handler when completion could not be recorded", async () => {
    mockRpc
      .mockResolvedValueOnce({ data: [{ id: "job-123" }], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "database timeout" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const worker = queue.process("send-email", async () => {});
    try {
      await vi.waitFor(() => expect(log).toHaveBeenCalled());
      expect(mockRpc.mock.calls.map(([name]) => name)).toEqual(["claim_queue_jobs", "complete_queue_job"]);
    } finally {
      worker.stop();
      log.mockRestore();
    }
  });

  it("requires an email provider receipt and reuses the job id for delivery retries", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ id: "accepted" }));
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("RESEND_API_KEY", "test-only");
    vi.stubEnv("RESEND_FROM_EMAIL", "sender@example.com");
    const message = { to: "user@example.com", subject: "Hello", html: "<p>Hello</p>" };
    try {
      await expect(sendEmail(message, "job-123")).rejects.toThrow("no acceptance receipt");
      await expect(sendEmail(message, "job-123")).resolves.toBeUndefined();
      expect(fetch.mock.calls.map(([, options]) => options.headers["Idempotency-Key"]))
        .toEqual(["zeal-queue-email/job-123", "zeal-queue-email/job-123"]);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  describe("cleanupCompleted", () => {
    it("calls cleanup_queue_jobs RPC", async () => {
      mockRpc.mockResolvedValueOnce({ data: 42, error: null });

      const deleted = await queue.cleanupCompleted(14);

      expect(mockRpc).toHaveBeenCalledWith("cleanup_queue_jobs", {
        p_older_than_days: 14,
      });
      expect(deleted).toBe(42);
    });
  });
});
