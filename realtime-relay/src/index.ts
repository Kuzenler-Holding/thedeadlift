import { DurableObject } from "cloudflare:workers";
import type { TurnBudgetDO } from "./budget";
import { TURN_TTL_S, hasTurn, mintTurn, monthOf, monthlyLimit, setAside, type IceServer, type TurnEnv } from "./turn";

export { TurnBudgetDO } from "./budget";

/**
 * Forwards steps between people who stand in the same place, and tells nobody else anything:
 * who is on which level is the secret of the game. The relay trusts no browser about that. It
 * gets a seat key and asks the game server (Convex `pit:channel`) who that is and what they may hear.
 *
 * Voices go straight from browser to browser. The relay introduces them to each other and tells
 * each one who may get their sound right now, by the same word of the game server.
 */
export interface Env extends TurnEnv {
  ROOM_RELAY: DurableObjectNamespace<RoomRelayDO>;
  TURN_BUDGET: DurableObjectNamespace<TurnBudgetDO>;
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
  /** Mirrors `VoiceWord` in src/lib/voiceRules.ts. null = no microphones in this room. */
  voice?: { say: string; hear: string[]; wall: string[] } | null;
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
  /** Deaf and mute: closed, taken over by another connection, or the server no longer vouches for them. */
  replaced?: boolean;
  /** Set once their browser said it can do voice. `n`: this page load; a reload means new connections. */
  mic?: { n: string; on: boolean };
  /** What is left of their allowance for introductions, and since when. */
  tokens?: number;
  tokensAt?: number;
  turnAt?: number;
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
/** When somebody's place changed, everybody the server has not been asked about since is looked up too. */
const SWEEP_MS = 1000;
/** Steps are tiny. Introductions carry a session description. */
const MAX_STEP = 512;
const MAX_INTRO = 8192;
/** Introductions: twelve people joining at once fit, a flood does not. */
const INTRO_BURST = 150;
const INTRO_PER_S = 15;
/** One browser, one question at a time. */
const TURN_GAP_MS = 8000;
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

const budget = (env: Env) => env.TURN_BUDGET.get(env.TURN_BUDGET.idFromName(monthOf(Date.now())));
const reserved = async (env: Env) => Math.round((await budget(env).spent()) / 1e7) / 100;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      const turn = hasTurn(env)
        ? { reservedGB: await reserved(env).catch(() => null), limitGB: monthlyLimit(env) / 1e9 }
        : false;
      return Response.json(
        { ok: Boolean(env.CONVEX_URL), service: "the-dead-lift-relay", protocol: PROTOCOL, server: Boolean(env.CONVEX_URL), turn },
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
  /** What each browser was last told about voices. Lost when the relay sleeps, which only costs a repeat. */
  private told = new WeakMap<WebSocket, string>();
  /** Whom to look up next: silent since `since`, in one of these places (null = anywhere). */
  private suspects: { since: number; places: string[] | null } | null = null;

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
    this.tellVoices();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string" || message.length > MAX_INTRO) return;
    const att = this.read(ws);
    if (!att || att.replaced) return;
    const intro = message.startsWith('{"t":"vx"');
    if (intro ? !this.allow(ws, att) : message.length > MAX_STEP) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }
    // "I have moved to another level": only the server can say where to
    if (msg.t === "c") return this.recheck(ws, true);
    if (msg.t === "m") return this.step(ws, att, msg);
    if (msg.t === "vh") return this.voiceHello(ws, att, msg);
    if (msg.t === "vi") return this.sendIce(ws, att);
    if (msg.t === "vx") this.introduce(att, msg);
  }

  /* ---------- voices ---------- */

  /**
   * "I pressed the microphone", and again whenever it opens or closes. Until then this seat is told
   * about nobody and nobody is told about it, so no connection, and no address, can reach it.
   */
  private voiceHello(ws: WebSocket, att: Attachment, msg: Record<string, unknown>): void {
    if (typeof msg.n !== "string" || !VALID_ID_RE.test(msg.n)) return;
    this.write(ws, { ...att, mic: { n: msg.n, on: msg.on === true } });
    this.tellVoices();
  }

  /**
   * How to reach the others. `ice`: only through these servers, so nobody sees anybody's address.
   * null: directly, because there is no TURN key, the month is used up, or Cloudflare refused.
   */
  private async sendIce(ws: WebSocket, att: Attachment): Promise<void> {
    const seats = this.ctx.getWebSockets().flatMap((sock) => this.read(sock) ?? []);
    const others = new Set(seats.filter((x) => !x.replaced && x.place.voice && x.seat !== att.seat).map((x) => x.seat)).size;
    // Nobody to talk to, or the server has not said yet that this room talks: the browser asks again
    if (!att.place.voice || !others) return;
    let ice: IceServer[] | null = null;
    if (hasTurn(this.env)) {
      if (Date.now() - (att.turnAt ?? 0) < TURN_GAP_MS) return;
      this.write(ws, { ...att, turnAt: Date.now() });
      try {
        if (await budget(this.env).take(att.seat, setAside(others), monthlyLimit(this.env))) ice = await mintTurn(this.env);
        else console.warn("TURN budget: refused, voice goes direct");
      } catch (err) {
        console.error("No TURN credentials, voice goes direct:", err instanceof Error ? err.message : err);
      }
    }
    this.send(ws, JSON.stringify({ t: "vi", ice, ttl: TURN_TTL_S }));
  }

  /** Session descriptions and network candidates, from one seat to one other. Who sent it is our word, not theirs. */
  private introduce(att: Attachment, msg: Record<string, unknown>): void {
    if (!att.mic || !att.place.voice || typeof msg.d !== "object") return;
    for (const sock of this.ctx.getWebSockets()) {
      const other = this.read(sock);
      if (!other || other.replaced || other.place.id !== msg.to || other.mic?.n !== msg.m || !other.place.voice) continue;
      this.send(sock, JSON.stringify({ t: "vx", p: att.place.id, n: att.mic.n, d: msg.d }));
    }
  }

  private allow(ws: WebSocket, att: Attachment): boolean {
    const now = Date.now();
    const left = Math.min(INTRO_BURST, (att.tokens ?? INTRO_BURST) + ((now - (att.tokensAt ?? now)) / 1000) * INTRO_PER_S);
    if (left < 1) return false;
    att.tokens = left - 1;
    att.tokensAt = now;
    this.write(ws, att);
    return true;
  }

  /**
   * Tells every browser with voice: who else has it (`peers`, so they can shake hands before they
   * meet), who may get your sound (`to`) while you stand where `say` says, and who around you has a
   * microphone (`mics`). Somebody listening through a wall is in `to` like anybody else; they muffle it.
   */
  private tellVoices(): void {
    const all = this.ctx.getWebSockets().flatMap((sock) => {
      const att = this.read(sock);
      return att && !att.replaced && att.mic && att.place.voice
        ? [{ sock, id: att.place.id, mic: att.mic, v: att.place.voice }]
        : [];
    });
    for (const me of all) {
      const others = all.filter((x) => x.id !== me.id);
      const text = JSON.stringify({
        t: "vs",
        say: me.v.say,
        peers: others.map((x) => [x.id, x.mic.n]),
        to: others.filter((x) => me.v.say && (x.v.hear.includes(me.v.say) || x.v.wall.includes(me.v.say))).map((x) => x.id),
        mics: others.filter((x) => x.mic.on && x.v.hear.some((h) => me.v.hear.includes(h))).map((x) => x.id),
      });
      if (this.told.get(me.sock) === text) continue;
      this.told.set(me.sock, text);
      this.send(me.sock, text);
    }
  }

  /**
   * An honest browser asks again as soon as it is moved. One that keeps quiet about it would go on
   * hearing, and being heard, in its old place; so the others' questions put it on the spot.
   */
  private async sweep(since: number, place: string | null): Promise<void> {
    const waiting = this.suspects;
    this.suspects = { since, places: place === null || waiting?.places === null ? null : [...(waiting?.places ?? []), place] };
    if (waiting) return;
    await new Promise((ok) => setTimeout(ok, SWEEP_MS));
    const { since: until, places } = this.suspects;
    this.suspects = null;
    await Promise.all(
      this.ctx.getWebSockets().map((sock) => {
        const att = this.read(sock);
        if (!att?.place.voice || att.replaced || att.askedAt >= until - SWEEP_MS) return;
        if (!places || places.includes(att.place.voice.say)) return this.recheck(sock, false);
      })
    );
  }

  /* ---------- steps ---------- */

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
      this.tellVoices();
      return this.close(ws, NO_WORD, "No word from the game server");
    }
    const moved = (["day", "floor", "alive"] as const).some((k) => cur.place[k] !== place[k]);
    const voices = JSON.stringify(cur.place.voice) !== JSON.stringify(place.voice);
    if (!asked && !moved && !voices && cur.place.spy === place.spy) return;
    if (moved) this.tellGone(ws, cur);
    this.write(ws, { ...cur, place, pose: moved ? null : cur.pose });
    this.sendSnapshot(ws, place);
    this.tellVoices();
    // Asked for no reason of their own: somebody beside them moved. Otherwise the whole pit may have
    if (asked && place.voice && cur.place.spy === place.spy) {
      this.ctx.waitUntil(this.sweep(askedAt, voices ? null : place.voice.say));
    }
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
    if (att && !att.replaced) this.gone(ws, att);
    this.close(ws, code === 1005 || code === 1006 ? 1000 : code, "");
  }

  webSocketError(ws: WebSocket): void {
    const att = this.read(ws);
    if (att && !att.replaced) this.gone(ws, att);
    this.close(ws, 1011, "Internal relay error");
  }

  private gone(ws: WebSocket, att: Attachment): void {
    this.tellGone(ws, att);
    this.write(ws, { ...att, replaced: true });
    this.tellVoices();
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
