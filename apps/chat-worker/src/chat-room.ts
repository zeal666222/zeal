// ChatRoom — one Durable Object per AI conversation: the realtime side of the
// transcript, with sockets that hibernate so an idle room costs nothing.
//
// The room never accepts client-authored messages. Only the worker, after it
// has persisted a turn to D1, calls /publish; sockets receive that fan-out.
// That keeps the DO from becoming a second source of truth and removes the
// classic "any socket can spoof a message" hole outright.
import { nextChartConsent, type ChartConsentAction, type StoredChartConsent } from "./kundali/chart-consent-state";
import type { Env } from "./env";
import { verifyRoomTicket } from "./auth";
import { INTAKE_TTL, type IntakeState } from "./kundali/private-intake";

const TAG = "room";
const INTAKE_PREFIX = "kundali-intake:";
// A seeker's refusal to let this room use their saved birth profile. No TTL: it lasts until they grant it again here
// (or the room is deleted). Only the decision is stored, never a profile value.
const CONSENT_PREFIX = "chart-consent:";

export class ChatRoom {
  state: DurableObjectState;
  env: Env;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === "/ws" && req.method === "GET") {
      return this.handleUpgrade(url);
    }
    if (url.pathname === "/chart-consent" && req.method === "POST") {
      const { user, action, expectedVersion, confirm } = await req.json() as { user?: string; action?: ChartConsentAction; expectedVersion?: unknown; confirm?: unknown };
      if (!user || !["get", "refuse", "grant", "mark-global", "lift"].includes(action ?? "") || confirm !== undefined && typeof confirm !== "boolean"
        || (action === "mark-global" || action === "lift") && expectedVersion === undefined
        || expectedVersion !== undefined && !(Number.isSafeInteger(expectedVersion) && (expectedVersion as number) >= 0)) {
        return Response.json({ error: "Invalid consent request" }, { status: 400 });
      }
      // Serialized per room: a refusal and an overlapping grant are applied one after the other (chart-consent-state).
      return this.state.blockConcurrencyWhile(async () => {
        const key = CONSENT_PREFIX + user;
        const { next, result } = nextChartConsent(await this.state.storage.get<StoredChartConsent>(key), action!, Date.now(),
          expectedVersion as number | undefined, confirm === true);
        if (next) await this.state.storage.put(key, next);
        return Response.json(result);
      });
    }
    if (url.pathname === "/kundali-intake" && req.method === "POST") {
      const { user, mode, interpretation, revision, placeLookup, consumeLookup, expectedLookup, placeOptions } = await req.json() as {
        user: string; mode?: IntakeState["mode"] | null; interpretation?: IntakeState["interpretation"]; revision?: number;
        placeLookup?: IntakeState["placeLookup"]; consumeLookup?: string; expectedLookup?: string; placeOptions?: IntakeState["placeOptions"];
      };
      return this.state.blockConcurrencyWhile(async () => {
        const storage = this.state.storage;
        const key = INTAKE_PREFIX + user;
        if (mode === null) {
          await storage.delete(key);
          return Response.json(null);
        }
        if (mode === "ready" || mode === "pending") {
          const now = Date.now();
          let expiresAt = now + INTAKE_TTL;
          if (expectedLookup) {
            const current = await storage.get<IntakeState>(key);
            if (!current || current.placeLookup?.id !== expectedLookup || current.expiresAt <= now) return Response.json(null);
            expiresAt = current.expiresAt;
          }
          const intake: IntakeState = { mode, expiresAt, interpretation, revision, placeLookup,
            ...(mode === "pending" && placeOptions?.length ? { placeOptions: placeOptions.slice(0, 4) } : {}) };
          if (placeLookup) {
            const alarm = await storage.getAlarm();
            if (alarm === null || alarm > intake.expiresAt) await storage.setAlarm(intake.expiresAt);
          }
          await storage.put(key, intake);
          return Response.json(intake);
        }
        const intake = await storage.get<IntakeState>(key);
        if (!intake) return Response.json(null);
        if (intake.expiresAt <= Date.now()) {
          await storage.delete(key);
          return Response.json(null);
        }
        if (consumeLookup) {
          if (intake.placeLookup?.id !== consumeLookup) return Response.json(null);
          const { placeLookup: _, ...remaining } = intake;
          await storage.put(key, remaining);
        }
        return Response.json(intake);
      });
    }

    if (url.pathname === "/publish" && req.method === "POST") {
      return this.handlePublish(req);
    }
    if (url.pathname === "/peers" && req.method === "GET") {
      return Response.json({ peers: this.state.getWebSockets(TAG).length });
    }
    return new Response("not found", { status: 404 });
  }

  async alarm() {
    await this.state.blockConcurrencyWhile(async () => {
      const storage = this.state.storage;
      const now = Date.now();
      let next: number | undefined;
      for (const [key, intake] of await storage.list<IntakeState>({ prefix: INTAKE_PREFIX })) {
        if (!intake.placeLookup) continue;
        if (intake.expiresAt <= now) await storage.delete(key);
        else next = Math.min(next ?? intake.expiresAt, intake.expiresAt);
      }
      if (next !== undefined) await storage.setAlarm(next);
    });
  }

  private async handleUpgrade(url: URL): Promise<Response> {
    const conversationId = this.state.id.name;
    const ticket = url.searchParams.get("ticket") ?? "";
    const verified = await verifyRoomTicket(this.env, ticket);
    if (!verified || verified.conversationId !== conversationId) {
      return new Response("unauthorized", { status: 401 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server, [TAG]);
    try {
      server.send(JSON.stringify({ type: "hello", conversationId, peers: this.state.getWebSockets(TAG).length }));
    } catch { /* hibernated immediately */ }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Fan a persisted message out to every socket in this room. */
  private async handlePublish(req: Request): Promise<Response> {
    const payload = await req.text();
    let sent = 0;
    for (const ws of this.state.getWebSockets(TAG)) {
      try {
        ws.send(payload);
        sent++;
      } catch { /* dead socket — hibernation reaps it */ }
    }
    return Response.json({ ok: true, peers: sent });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message === "string" && message.includes("ping")) {
      try { ws.send(JSON.stringify({ type: "pong", serverTs: Date.now() })); } catch { /* ignore */ }
    }
  }

  webSocketError(_ws: WebSocket, _error: unknown): void { /* hibernation closes on error */ }

  webSocketClose(_ws: WebSocket, _code: number, _reason: string, _wasClean: boolean): void { /* no-op */ }
}
