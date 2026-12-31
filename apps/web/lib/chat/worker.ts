// apps/web/lib/chat/worker.ts
// ═══════════════════════════════════════════════════════════════════════════════
// Server-side client for the zeal-chat Cloudflare worker.
//
// AI chat lives there end to end — the room, the transcript, the seeker's
// intake, the provider chain and the realtime socket all run on Cloudflare
// (D1 + Workers AI + a Durable Object). Supabase is not on any of these paths;
// it stays what it has always been for this app: identity and money.
//
// Ids minted by the worker carry an `ai-` prefix, which is how the rest of the
// app knows to come here instead of Supabase without a lookup.
// ═══════════════════════════════════════════════════════════════════════════════

import "server-only";
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { requireLocalOrigin } from "../../../../packages/local-ai/mock";

const DEFAULT_WORKER_ORIGIN = "https://zeal-chat.zeal666-app.workers.dev";
let loggedTarget = false;

function workerOrigin() {
  const configured = process.env.CHAT_WORKER_URL?.trim();
  const origin = process.env.AI_PROVIDER_MODE === "mock"
    ? requireLocalOrigin(configured ?? "http://127.0.0.1:8788", 8788)
    : configured || DEFAULT_WORKER_ORIGIN;

  if (process.env.NODE_ENV === "production" && process.env.AI_PROVIDER_MODE !== "mock") {
    try {
      const host = new URL(origin).hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
        throw new Error("CHAT_WORKER_URL must not point to localhost in production.");
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("localhost in production")) throw err;
      throw new Error("CHAT_WORKER_URL is not a valid URL.");
    }
  }

  if (!loggedTarget) {
    loggedTarget = true;
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(origin);
    console.info(`[chat-worker] target=${isLocal ? "local" : "remote"}`);
  }
  return origin;
}

export function fetchChatWorker(path: `/${string}`, init?: RequestInit) {
  return fetch(`${workerOrigin()}${path}`, process.env.AI_PROVIDER_MODE === "mock"
    ? { ...init, redirect: "error" }
    : init);
}

export { AI_CONVERSATION_PREFIX, isAiConversationId } from "./conversation-id";

export class WorkerError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "WorkerError";
    this.status = status;
  }
}

async function call<T>(
  accessToken: string,
  path: `/${string}`,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetchChatWorker(path, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let message = text.slice(0, 200);
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed.error) message = parsed.error;
    } catch { /* keep raw text */ }
    throw new WorkerError(res.status, message || `worker ${res.status}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export interface WorkerProfile {
  name: string | null;
  dob: string | null;
  tob: string | null;
  pob: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  gender: string | null;
  concern: string | null;
  hasChart: boolean;
  shareWithConsultants?: boolean | null;
  updatedAt: string | null;
}

export interface WorkerIntakeState {
  revision: number;
  profile: WorkerProfile | null;
  chartStale: boolean;
  hasBirthData: boolean;
  missing: Array<"name" | "dob" | "pob">;
}

export interface WorkerProfilePatch {
  name?: string | null;
  dob?: string | null;
  tob?: string | null;
  pob?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string | null;
  gender?: string | null;
  concern?: string | null;
  chartSummary?: string;
  expectedRevision?: number;
  shareWithConsultants?: boolean;
}

export interface WorkerConsultant {
  id: string;
  name: string;
  avatar: string | null;
  category: string;
  rate: number;
  isPaid: boolean;
}

export interface WorkerConversation {
  conversationId: string;
  isAI: boolean;
  privateKundali?: boolean;
  sharedProfile?: boolean;
  profileSyncEnabled?: boolean;
  consultantId: string | null;
  consultant: WorkerConsultant | null;
  intake: { chartStale: boolean; hasBirthData: boolean; missing: WorkerIntakeState["missing"] };
}

export interface WorkerMessage {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  type: string;
  createdAt: string;
}

export function createConversation(
  accessToken: string,
  consultantId: string,
): Promise<{ conversationId: string; isAI: boolean; reused: boolean }> {
  return call(accessToken, "/api/conversations", { method: "POST", body: { consultantId } });
}

export interface WorkerConversationSummary {
  title?: string | null;
  isPinned?: boolean;
  isArchived?: boolean;
  conversationId: string;
  consultantId: string | null;
  createdAt: string | null;
  lastMessageAt: string | null;
  lastMessageText: string | null;
  consultantName: string | null;
  consultantAvatar: string | null;
  consultantCategory: string | null;
}

export function listConversations(
  accessToken: string,
): Promise<{ conversations: WorkerConversationSummary[] }> {
  return call(accessToken, "/api/conversations");
}

export function getConversation(accessToken: string, conversationId: string): Promise<WorkerConversation> {
  return call(accessToken, `/api/conversations/${conversationId}`);
}

export function deleteConversation(accessToken: string, conversationId: string): Promise<{ success: boolean }> {
  return call(accessToken, `/api/conversations/${conversationId}`, { method: "DELETE" });
}

export function readMessages(
  accessToken: string,
  conversationId: string,
  limit = 50,
): Promise<{ messages: WorkerMessage[] }> {
  return call(accessToken, `/api/conversations/${conversationId}/messages?limit=${limit}`);
}

export type PrivateChartTradition = "western" | "vedic";
export function getPrivateKundali(accessToken: string, room: string, tradition?: PrivateChartTradition) {
  return call<{ chart: PrivateKundaliChart | null; revision: number; traditions?: PrivateChartTradition[]; tradition?: PrivateChartTradition }>(
    accessToken, `/api/conversations/${encodeURIComponent(room)}/kundali${tradition ? `?tradition=${tradition}` : ""}`);
}

/** The room's chart consent (BUG-001). `verified: false`: the worker could not read it, so show no private chart. */
export function getChartConsent(accessToken: string, room: string) {
  return call<{ refused: boolean; verified: boolean; version?: number }>(
    accessToken, `/api/conversations/${encodeURIComponent(room)}/chart-consent`);
}

export function getIntake(accessToken: string): Promise<WorkerIntakeState> {
  return call(accessToken, "/api/profile/birth");
}

export function putIntake(accessToken: string, patch: WorkerProfilePatch, room?: string): Promise<WorkerIntakeState> {
  const path = room ? `/api/conversations/${encodeURIComponent(room)}/kundali` as const : "/api/profile/birth";
  return call(accessToken, path, { method: "PUT", body: patch });
}

export function wsTicket(
  accessToken: string,
  conversationId: string,
): Promise<{ ticket: string; expiresInSeconds: number }> {
  return call(accessToken, `/api/conversations/${conversationId}/ws-ticket`);
}

/** Upgrade URL handed to the browser. The ticket is the only credential. */
export function wsUrl(conversationId: string, ticket: string): string {
  const base = workerOrigin().replace(/^http/, "ws").replace(/\/+$/, "");
  return `${base}/api/conversations/${conversationId}/ws?ticket=${encodeURIComponent(ticket)}`;
}
