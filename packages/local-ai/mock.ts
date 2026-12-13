export class LocalMockError extends Error {
  constructor(reason: "failed" | "timed out") {
    super(`Local mock AI ${reason}. Please try again.`);
    this.name = "LocalMockError";
  }
}

export const LOCAL_MOCK_MODEL = "zeal-local-mock-v1";

export function mockAI(
  options: { stream?: boolean; signal?: AbortSignal; totalWallMs?: number; offlineMockContent?: string },
  scenario?: string,
) {
  options.signal?.throwIfAborted();
  if (scenario === "timeout" || (options.totalWallMs ?? Infinity) <= 0) {
    throw new LocalMockError("timed out");
  }
  if (scenario && scenario !== "success") throw new LocalMockError("failed");

  const content = options.offlineMockContent ?? "I'm a local test AI. I can help you think through your options and pick one practical next step.";
  const response = options.stream
    ? new Response(
        `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
        { headers: { "Content-Type": "text/event-stream" } },
      )
    : Response.json({ choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] });
  return { response, provider: "mock" as const, attempts: [] };
}

export function requireLocalOrigin(value: string, port: number) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.port !== String(port)
    || url.username || url.password || url.pathname !== "/" || url.search || url.hash
  ) {
    throw new Error("Local mock mode requires an explicit loopback service URL.");
  }
  return url.origin;
}

export function rejectExternalAIUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new LocalMockError("failed");
  }
  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
  ) {
    return parsed.toString();
  }
  throw new LocalMockError("failed");
}
