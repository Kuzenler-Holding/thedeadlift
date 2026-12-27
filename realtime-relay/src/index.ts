import { DurableObject } from "cloudflare:workers";

/**
 * Forwards steps between people who stand in the same place, and tells nobody else anything:
 * who is on which level is the secret of the game. The relay trusts no browser about that. It
 * gets a seat key and asks the game server (Convex `pit:channel`) who that is and what they may hear.
 */
export interface Env {
  ROOM_RELAY: DurableObjectNamespace<RoomRelayDO>;
  /** The game server, e.g. https://name.eu-west-1.convex.cloud */
  CONVEX_URL?: string;
}

type Facing = "UP" | "DOWN" | "LEFT" | "RIGHT";

/** The server's word on one player. Mirrors `channel` in convex/pit.ts. */
interface Place {
  pitId: string;
  id: string;
  day: number;
  floor: number;
  alive: boolean;
  /** One more level they may listen to; -1 = none. */
  spy: number;
}

interface Pose {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Facing;
  seq: number;
}

interface Attachment {
  seat: string;
  place: Place;
  askedAt: number;
  /** A question from the browser is waiting for ASK_GAP_MS to pass. */
  waiting?: boolean;
  /** null until their first step on this channel. */
  pose: Pose | null;
  movedAt: number;
  /** Deaf and mute: another connection took over, or the server no longer vouches for them. */
  replaced?: boolean;
}

/** Part of the address, so a browser and a relay of different ages never talk past each other. */
const PROTOCOL = "v5";
const VALID_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const VALID_FACINGS = new Set<unknown>(["UP", "DOWN", "LEFT", "RIGHT"]);
const LIFT_FLOOR = 20;
/** On the levels the server's word goes stale: somebody fell, or stopped looking down. */
const RECHECK_MS = 15_000;
/** One browser cannot make the relay ask more often than this. */
const ASK_GAP_MS = 200;
/** Close codes a browser understands (src/lib/useMovementSync.ts). */
const REPLACED = 4001;
const NO_WORD = 4002;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** null = the server says no such seat. Throws when the server cannot be reached. */
async function askServer(env: Env, seat: string): Promise<Place | null> {
  const res = await fetch(`${(env.CONVEX_URL ?? "").replace(/\/+$/, "")}/api/query`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: "pit:channel", args: { seat }, format: "json" }),
  });
  const body = (await res.json()) as { status?: string; value?: Place | null };
  if (body.status !== "success") throw new Error("no answer");
  return body.value ?? null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json(
        { ok: Boolean(env.CONVEX_URL), service: "the-dead-lift-relay", protocol: PROTOCOL, server: Boolean(env.CONVEX_URL) },
        { headers: { "access-control-allow-origin": "*" } }
      );
    }
    const [, protocol, pitId, extra] = url.pathname.split("/");
    if (protocol !== PROTOCOL || !pitId || extra !== undefined) return new Response("Not found", { status: 404 });
    const seat = url.searchParams.get("seat") ?? "";
    if (!VALID_ID_RE.test(pitId) || !VALID_ID_RE.test(seat)) return new Response("Bad request", { status: 400 });
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected Upgrade: websocket", { status: 426 });
    }
    return env.ROOM_RELAY.get(env.ROOM_RELAY.idFromName(pitId)).fetch(request);
  },
};

export class RoomRelayDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keepalive ping/pong is handled at the edge without waking the hibernated DO
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const seat = url.searchParams.get("seat") ?? "";
    let place: Place | null;
    try {
      place = await askServer(this.env, seat);
    } catch {
      return new Response("The game server does not answer", { status: 503 });
    }
    if (!place || place.pitId !== url.pathname.split("/")[2]) return new Response("Not your pit", { status: 403 });

    for (const stale of this.ctx.getWebSockets(seat)) {
      const att = this.read(stale);
      if (att) stale.serializeAttachment({ ...att, replaced: true });
      this.close(stale, REPLACED, "Replaced by a newer connection");
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [seat]);
    this.write(server, { seat, place, askedAt: Date.now(), pose: null, movedAt: 0 });
    this.sendSnapshot(server, place);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string" || message.length > 512) return;
    const att = this.read(ws);
    if (!att || att.replaced) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }
    // "I have moved to another level": only the server can say where to
    if (msg.t === "c") return this.recheck(ws, true);
    if (msg.t === "m") this.step(ws, att, msg);
  }

  private step(ws: WebSocket, att: Attachment, msg: Record<string, unknown>): void {
    const { place } = att;
    if (!place.alive || msg.fl !== place.floor) return;
    if (![msg.x, msg.y, msg.vx, msg.vy, msg.s].every(finite) || !VALID_FACINGS.has(msg.f)) return;
    const seq = Math.floor(msg.s as number);
    if (seq < 0 || (att.pose && seq < att.pose.seq && seq !== 1)) return;
    const now = Date.now();
    const pose: Pose = {
      x: Math.round(clamp(msg.x as number, -288, 288) * 10) / 10,
      y: Math.round(clamp(msg.y as number, -195, 212) * 10) / 10,
      vx: Math.round(clamp(msg.vx as number, -220, 220)),
      vy: Math.round(clamp(msg.vy as number, -220, 220)),
      facing: msg.f as Facing,
      seq,
    };
    // Drop rapid burst packets while moving, but always pass stop packets immediately
    if ((pose.vx !== 0 || pose.vy !== 0) && now - att.movedAt < 25) return;
    this.write(ws, { ...att, pose, movedAt: now });

    const payload = JSON.stringify({ t: "m", ...this.wire(place, pose) });
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === ws) continue;
      const other = this.read(sock);
      if (!other || other.replaced || !this.hears(other.place, place)) continue;
      this.send(sock, payload);
      const onLevel = place.floor > 0 && place.floor < LIFT_FLOOR;
      if (onLevel && other.place.alive && now - other.askedAt > RECHECK_MS) this.ctx.waitUntil(this.recheck(sock, false));
    }
  }

  /** The dead hear the whole pit; the living hear their own cell, and the one they are allowed to look into. */
  private hears(who: Place, from: Place): boolean {
    if (who.day !== from.day) return false;
    return !who.alive || who.floor === from.floor || who.spy === from.floor;
  }

  /** Asks the server again where this player is. `asked`: by the browser, which waits for an answer. */
  private async recheck(ws: WebSocket, asked: boolean): Promise<void> {
    const before = this.read(ws);
    if (!before || before.replaced) return;
    const soon = before.askedAt + ASK_GAP_MS - Date.now();
    if (asked && soon > 0) {
      if (before.waiting) return;
      this.write(ws, { ...before, waiting: true });
      await new Promise((ok) => setTimeout(ok, soon));
    }
    const att = this.read(ws);
    if (!att || att.replaced) return;
    const askedAt = Math.max(Date.now(), att.askedAt + 1);
    this.write(ws, { ...att, askedAt, waiting: false });
    let place: Place | null = null;
    try {
      place = await askServer(this.env, att.seat);
    } catch {
      // Without the server's word nobody hears anything; the browser comes back later
    }
    const cur = this.read(ws);
    // A newer question is on its way: this answer may already be old
    if (!cur || cur.replaced || cur.askedAt !== askedAt) return;
    if (!place) {
      this.tellGone(ws, cur);
      this.write(ws, { ...cur, replaced: true });
      return this.close(ws, NO_WORD, "No word from the game server");
    }
    const moved = (["day", "floor", "alive"] as const).some((k) => cur.place[k] !== place[k]);
    if (!asked && !moved && cur.place.spy === place.spy) return;
    if (moved) this.tellGone(ws, cur);
    this.write(ws, { ...cur, place, pose: moved ? null : cur.pose });
    this.sendSnapshot(ws, place);
  }

  /** Everybody they can hear right now. Replaces whatever the browser knew. */
  private sendSnapshot(ws: WebSocket, place: Place): void {
    const players = this.ctx.getWebSockets().flatMap((sock) => {
      const att = sock === ws ? null : this.read(sock);
      return att?.pose && !att.replaced && att.place.id !== place.id && this.hears(place, att.place)
        ? [this.wire(att.place, att.pose)]
        : [];
    });
    this.send(ws, JSON.stringify({ t: "snap", fl: place.floor, players }));
  }

  private wire(place: Place, p: Pose) {
    return { p: place.id, x: p.x, y: p.y, vx: p.vx, vy: p.vy, f: p.facing, fl: place.floor, s: p.seq };
  }

  webSocketClose(ws: WebSocket, code: number): void {
    const att = this.read(ws);
    if (att && !att.replaced) this.tellGone(ws, att);
    this.close(ws, code === 1005 || code === 1006 ? 1000 : code, "");
  }

  webSocketError(ws: WebSocket): void {
    const att = this.read(ws);
    if (att && !att.replaced) this.tellGone(ws, att);
    this.close(ws, 1011, "Internal relay error");
  }

  private tellGone(ws: WebSocket, att: Attachment): void {
    if (!att.pose) return;
    const payload = JSON.stringify({ t: "l", p: att.place.id });
    for (const sock of this.ctx.getWebSockets()) {
      const other = sock === ws ? null : this.read(sock);
      if (other && !other.replaced && this.hears(other.place, att.place)) this.send(sock, payload);
    }
  }

  private read(ws: WebSocket): Attachment | null {
    return ws.deserializeAttachment() as Attachment | null;
  }

  private write(ws: WebSocket, att: Attachment): void {
    ws.serializeAttachment(att);
  }

  private send(ws: WebSocket, payload: string): void {
    try {
      ws.send(payload);
    } catch {
      // Runtime cleans up dead sockets automatically
    }
  }

  private close(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // Already closed
    }
  }
}
