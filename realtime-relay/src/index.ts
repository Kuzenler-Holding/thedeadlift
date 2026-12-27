import { DurableObject } from "cloudflare:workers";

export interface Env {
  ROOM_RELAY: DurableObjectNamespace<RoomRelayDO>;
}

type Facing = "UP" | "DOWN" | "LEFT" | "RIGHT";

interface PlayerAttachment {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Facing;
  floor: number;
  seq: number;
  updatedAt: number;
  replaced?: boolean;
}

const VALID_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const VALID_FACINGS = new Set<Facing>(["UP", "DOWN", "LEFT", "RIGHT"]);

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return new Response(
        JSON.stringify({ ok: true, service: "the-dead-lift-relay" }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            "access-control-allow-origin": "*",
          },
        }
      );
    }

    const match = url.pathname.match(/^\/room\/([^/]+)$/);
    if (!match) {
      return new Response("Not found", { status: 404 });
    }

    const roomId = decodeURIComponent(match[1] ?? "");
    const playerId = url.searchParams.get("playerId") ?? "";
    if (!VALID_ID_RE.test(roomId) || !VALID_ID_RE.test(playerId)) {
      return new Response("Invalid roomId or playerId", { status: 400 });
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected Upgrade: websocket", { status: 426 });
    }

    const id = env.ROOM_RELAY.idFromName(roomId);
    const stub = env.ROOM_RELAY.get(id);
    return stub.fetch(request);
  },
};

export class RoomRelayDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keepalive ping/pong is handled at the edge without waking the hibernated DO
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong")
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const playerId = url.searchParams.get("playerId") ?? "";
    if (!VALID_ID_RE.test(playerId)) {
      return new Response("Invalid playerId", { status: 400 });
    }

    // Close any stale socket for the same playerId (mark replaced so close won't broadcast leave)
    for (const stale of this.ctx.getWebSockets(playerId)) {
      const staleAtt = stale.deserializeAttachment() as PlayerAttachment | null;
      if (staleAtt) {
        try {
          stale.serializeAttachment({ ...staleAtt, replaced: true });
        } catch {
          // Ignore already-closed sockets
        }
      }
      try {
        stale.close(1000, "Replaced by newer connection");
      } catch {
        // Ignore already-closed sockets
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server, [playerId]);

    const initial: PlayerAttachment = {
      playerId,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      facing: "UP",
      floor: -1,
      seq: 0,
      updatedAt: 0,
    };
    server.serializeAttachment(initial);

    // Send current room snapshot to the newly connected player
    const players: Array<{
      p: string;
      x: number;
      y: number;
      vx: number;
      vy: number;
      f: Facing;
      fl: number;
      s: number;
    }> = [];

    for (const sock of this.ctx.getWebSockets()) {
      if (sock === server) continue;
      const att = sock.deserializeAttachment() as PlayerAttachment | null;
      if (!att || att.replaced || att.playerId === playerId || att.updatedAt <= 0) continue;
      players.push({
        p: att.playerId,
        x: att.x,
        y: att.y,
        vx: att.vx,
        vy: att.vy,
        f: att.facing,
        fl: att.floor,
        s: att.seq,
      });
    }

    try {
      server.send(JSON.stringify({ t: "snap", players }));
    } catch {
      // Ignore send failure on immediate disconnect
    }

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    if (typeof message !== "string" || message.length > 512) return;

    const prev = ws.deserializeAttachment() as PlayerAttachment | null;
    if (!prev || prev.replaced || !VALID_ID_RE.test(prev.playerId)) return;

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.t !== "m") return;
    if (
      !isFiniteNumber(msg.x) ||
      !isFiniteNumber(msg.y) ||
      !isFiniteNumber(msg.vx) ||
      !isFiniteNumber(msg.vy) ||
      !isFiniteNumber(msg.fl) ||
      !isFiniteNumber(msg.s) ||
      typeof msg.f !== "string" ||
      !VALID_FACINGS.has(msg.f as Facing)
    ) {
      return;
    }

    const seq = Math.floor(msg.s);
    if (seq < 0 || (seq < prev.seq && seq !== 1)) return;

    const x = Math.round(clamp(msg.x, -288, 288) * 10) / 10;
    const y = Math.round(clamp(msg.y, -195, 212) * 10) / 10;
    const vx = Math.round(clamp(msg.vx, -220, 220));
    const vy = Math.round(clamp(msg.vy, -220, 220));
    const facing = msg.f as Facing;
    const floor = Math.round(clamp(msg.fl, 0, 20));
    const now = Date.now();

    // Drop rapid burst packets while moving, but always pass stop packets immediately
    const isStop = vx === 0 && vy === 0;
    if (!isStop && now - prev.updatedAt < 25) return;

    const next: PlayerAttachment = {
      playerId: prev.playerId,
      x,
      y,
      vx,
      vy,
      facing,
      floor,
      seq,
      updatedAt: now,
    };
    ws.serializeAttachment(next);

    const payload = JSON.stringify({
      t: "m",
      p: prev.playerId,
      x,
      y,
      vx,
      vy,
      f: facing,
      fl: floor,
      s: seq,
    });

    for (const sock of this.ctx.getWebSockets()) {
      if (sock === ws) continue;
      try {
        sock.send(payload);
      } catch {
        // Runtime cleans up dead sockets automatically
      }
    }
  }

  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string
  ): Promise<void> {
    this.broadcastLeave(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Ignore already-closed sockets
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcastLeave(ws);
    try {
      ws.close(1011, "Internal relay error");
    } catch {
      // Ignore already-closed sockets
    }
  }

  private broadcastLeave(ws: WebSocket): void {
    const att = ws.deserializeAttachment() as PlayerAttachment | null;
    if (!att?.playerId || att.replaced) return;
    const hasReplacement = this.ctx
      .getWebSockets(att.playerId)
      .some((sock) => {
        if (sock === ws) return false;
        const other = sock.deserializeAttachment() as PlayerAttachment | null;
        return Boolean(other && !other.replaced);
      });
    if (hasReplacement) return;
    const payload = JSON.stringify({ t: "l", p: att.playerId });
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === ws) continue;
      try {
        sock.send(payload);
      } catch {
        // Ignore dead peer
      }
    }
  }
}
