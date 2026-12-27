"use client";

import { useConvex, useMutation, useQueries, type RequestForQueries } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ROOM, RULES } from "@/game/rules";
import type { Action, PitSession, PitView } from "@/game/types";
import { applyConvexPositions, type FloorPositionRow } from "@/lib/livePositions";
import { forgetSeat, freeSeat, holdSession, rememberSeat, type SavedSeat } from "@/lib/seatMemory";
import { getServerNow, observeServerNow } from "@/lib/serverClock";
import { useMovementSync } from "@/lib/useMovementSync";
import type { PlayerFacing } from "@/types/game";

const SESSION_KEY = "deadlift_session";
const PIT_KEY = "deadlift_pit";

/** "I am still here". The server gives up on us after 25 s of silence. */
const HERE_MS = 10_000;
/** Shorter gaps in the line than this are nobody's business. */
const BLIP_MS = 1500;
/** The line looks fine but the server has not answered anything for this long. */
const DEAF_MS = 5000;
/** How long the title screen waits at a door that does not open. */
const GIVE_UP_MS = 15_000;

const createRef = makeFunctionReference<
  "mutation", { name: string; session: string; look: number; fillBots: boolean }, { pitId: string }
>("pit:create");
const joinRef = makeFunctionReference<
  "mutation", { code: string; name: string; session: string; look: number }, { pitId: string }
>("pit:join");
const actRef = makeFunctionReference<
  "mutation",
  { pitId: string; session: string; action: Action; at?: { x: number; y: number } },
  null
>("pit:act");
const leaveRef = makeFunctionReference<"mutation", { pitId: string; session: string }, null>("pit:leave");
const hereRef = makeFunctionReference<
  "mutation",
  { pitId: string; session: string; back?: boolean; bye?: boolean },
  { seat: string; serverNow: number } | null
>("pit:here");
const viewRef = makeFunctionReference<"query", { pitId: string; session: string }, PitView | null>("pit:view");
const rejoinRef = makeFunctionReference<"query", { pitId: string; session: string }, boolean>("pit:rejoin");
const moveRef = makeFunctionReference<
  "mutation",
  { pitId: string; session: string; x: number; y: number; vx: number; vy: number; facing: PlayerFacing; floor: number },
  { serverNow: number } | null
>("pit:move");
const positionsRef = makeFunctionReference<
  "query", { pitId: string; session: string; floor: number }, FloorPositionRow[]
>("pit:positions");

function errorText(err: unknown): string {
  if (err instanceof ConvexError && typeof err.data === "string") return err.data;
  const raw = err instanceof Error ? err.message : "";
  if (/Could not find public function/i.test(raw)) return "ONLINE ROOMS ARE BEING UPDATED. TRY AGAIN SOON";
  return "THE PIT DID NOT ANSWER. TRY AGAIN";
}

/** The movement-sync channel a view belongs to. */
function syncFloor(view: PitView | null): number {
  if (!view || view.phase === "LOBBY" || view.phase === "ENDED") return ROOM.LOBBY_FLOOR;
  return view.phase === "LIFT" || view.phase === "RECKONING" ? ROOM.LIFT_FLOOR : view.me.floor;
}

export type Core = Omit<PitSession, "mode" | "error"> & { active: boolean };

export function useOnlinePit(setError: (e: string | null) => void): Core {
  const [session, setSession] = useState("");
  const [pitId, setPitId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const bootRef = useRef<Promise<void> | null>(null);
  const sessionRef = useRef("");
  const spotRef = useRef<{ x: number; y: number } | null>(null);

  const sitDown = useCallback((s: string, id: string | null) => {
    window.sessionStorage.setItem(SESSION_KEY, s);
    if (id) window.sessionStorage.setItem(PIT_KEY, id);
    else window.sessionStorage.removeItem(PIT_KEY);
    sessionRef.current = s;
    setSession(s);
    setPitId(id);
  }, []);

  useEffect(() => {
    let gone = false;
    bootRef.current = (async () => {
      let s = window.sessionStorage.getItem(SESSION_KEY);
      let id = window.sessionStorage.getItem(PIT_KEY);
      if (id) setBusy(true);
      if (!s || !(await holdSession(s))) {
        // New tab, or the copy of one that is still playing: somebody else
        s = crypto.randomUUID();
        id = null;
        void holdSession(s);
      }
      if (gone) return;
      sitDown(s, id);
      setBusy(false);
      setReady(true);
    })();
    return () => {
      gone = true;
    };
  }, [sitDown]);

  /* ---------------- what the server shows us ---------------- */

  // `useQueries` hands errors over instead of throwing them: a bad pit id must not take the page down
  const view$ = useQueries(
    useMemo(
      (): RequestForQueries => (pitId && session ? { view: { query: viewRef, args: { pitId, session } } } : {}),
      [pitId, session]
    )
  );
  const raw = view$.view as PitView | null | undefined | Error;
  const seen = pitId && raw && !(raw instanceof Error) && raw.roomId === pitId ? raw : null;
  const view = useTurningWinch(seen);
  if (seen) observeServerNow(seen.serverNow);

  const createMut = useMutation(createRef);
  const joinMut = useMutation(joinRef);
  const actMut = useMutation(actRef);
  const leaveMut = useMutation(leaveRef);
  const moveMut = useMutation(moveRef);
  const hereMut = useMutation(hereRef);
  const line = useLine();

  // Remember the seat for as long as there is something to come back to
  const code = view?.code;
  const over = view?.phase === "ENDED";
  useEffect(() => {
    if (!pitId || !code) return;
    if (over) forgetSeat(pitId, session);
    else rememberSeat({ pitId, code, session });
  }, [pitId, code, over, session]);

  /** Our place in a lobby is given away after a minute of silence. Then we knock again, once. */
  const knockRef = useRef<{ pitId: string; code: string; name: string; look: number } | null>(null);
  const me = view?.players.find((p) => p.id === view.me.id);
  if (view && me) {
    knockRef.current = view.phase === "LOBBY" ? { pitId: view.roomId, code: view.code, name: me.name, look: me.look } : null;
  }
  useEffect(() => {
    if (!pitId || raw === undefined || seen) return;
    const knock = knockRef.current;
    knockRef.current = null;
    if (raw === null) forgetSeat(pitId, session);
    else setError(errorText(raw));
    if (raw !== null || knock?.pitId !== pitId) return sitDown(session, null);
    joinMut({ code: knock.code, name: knock.name, look: knock.look, session }).then(
      (res) => sitDown(session, res.pitId),
      (err) => {
        setError(errorText(err));
        sitDown(session, null);
      }
    );
  }, [raw, seen, pitId, session, joinMut, setError, sitDown]);

  /* ---------------- telling the server we are here ---------------- */

  const [seat, setSeat] = useState<string | null>(null);
  const inside = Boolean(view);
  useEffect(() => {
    if (!inside || !pitId) return;
    let waiting = false;
    let gone = false;
    const here = () => {
      // Offline calls pile up and all arrive later; one is enough
      if (waiting) return;
      waiting = true;
      hereMut({ pitId, session, back: !document.hidden })
        .then((res) => {
          if (!res || gone) return;
          observeServerNow(res.serverNow);
          setSeat(res.seat);
        })
        .catch(() => undefined)
        .finally(() => {
          waiting = false;
        });
    };
    const onVisible = () => {
      if (!document.hidden) here();
    };
    // Closing and reloading look the same from here, so this only shortens the server's patience.
    // A phone that locks says nothing at all: it gets the full 25 s.
    const bye = () => void hereMut({ pitId, session, bye: true }).catch(() => undefined);
    here();
    const id = window.setInterval(here, HERE_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("pagehide", bye);
    return () => {
      gone = true;
      setSeat(null);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("pagehide", bye);
    };
  }, [inside, pitId, session, hereMut]);

  /* ---------------- walking ---------------- */

  const floor = syncFloor(view);
  const floorRef = useRef(floor);
  floorRef.current = floor;
  const alive = Boolean(view?.me.alive);
  const phase = view?.phase;
  const spying = alive && view?.me.job === "LOOKOUT" && view.me.doing === "PEEK";
  const peerKey = (view?.players ?? [])
    .filter((p) => !p.bot && !p.away && p.alive && p.floor !== null && p.id !== view?.me.id)
    .map((p) => p.id)
    .join();
  const peers = useMemo(() => (peerKey ? peerKey.split(",") : []), [peerKey]);

  const { livePositionsRef, needRows, sendMove } = useMovementSync({
    roomId: view ? pitId : null,
    seat,
    playerId: view?.me.id ?? null,
    floor,
    alive,
    place: [view?.day, floor, alive, spying].join(),
    peers,
    // Bots by the hole and shoves need to know roughly; on the lift only the WEIGHER's reach does
    reportMs: phase === "FEED" ? 1200 : phase === "LIFT" ? 3000 : 0,
    onConvexFallbackMove: useCallback(
      async (x: number, y: number, facing: PlayerFacing, vx: number, vy: number) => {
        if (!pitId) return;
        const res = await moveMut({ pitId, session, x, y, vx, vy, facing, floor: floorRef.current });
        if (res) observeServerNow(res.serverNow);
      },
      [pitId, session, moveMut]
    ),
  });

  const cells = phase === "WAKE" || phase === "FEED";
  const rowQueries = useMemo((): RequestForQueries => {
    if (!needRows || !pitId) return {};
    const on = (f: number) => ({ query: positionsRef, args: { pitId, session, floor: f } });
    if (!alive && cells) return { "-1": on(-1) };
    return spying ? { [floor]: on(floor), [floor + 1]: on(floor + 1) } : { [floor]: on(floor) };
  }, [needRows, pitId, session, alive, cells, spying, floor]);
  const rows = useQueries(rowQueries);
  const selfId = view?.me.id ?? "";
  useEffect(() => {
    const lists = Object.entries(rows).filter((x): x is [string, FloorPositionRow[]] => Array.isArray(x[1]));
    if (!lists.length) return;
    const receivedAt = performance.now();
    const apply = () => {
      for (const [f, list] of lists) {
        applyConvexPositions(livePositionsRef.current, list, selfId, Number(f), receivedAt, performance.now());
      }
    };
    apply();
    const id = window.setInterval(apply, 1000);
    return () => window.clearInterval(id);
  }, [rows, selfId, livePositionsRef]);

  /* ---------------- the way back in ---------------- */

  const [saved, setSaved] = useState<SavedSeat | null>(null);
  const lookForSeat = useCallback(() => {
    freeSeat().then(setSaved, () => setSaved(null));
  }, []);
  useEffect(() => {
    if (!ready || pitId) return;
    lookForSeat();
    // Another tab may have closed, or taken the seat
    window.addEventListener("focus", lookForSeat);
    return () => window.removeEventListener("focus", lookForSeat);
  }, [ready, pitId, lookForSeat]);
  const offer = !pitId && ready ? saved : null;
  const alive$ = useQueries(
    useMemo(
      (): RequestForQueries =>
        offer ? { seat: { query: rejoinRef, args: { pitId: offer.pitId, session: offer.session } } } : {},
      [offer]
    )
  ).seat as boolean | undefined | Error;
  const forget = useCallback(() => {
    if (saved) forgetSeat(saved.pitId, saved.session);
    lookForSeat();
  }, [saved, lookForSeat]);
  useEffect(() => {
    // That match is over or gone; maybe there is an older one
    if (offer && alive$ === false) forget();
  }, [offer, alive$, forget]);
  const takeSeat = useCallback(
    async (s: SavedSeat) => {
      if (!(await holdSession(s.session))) return lookForSeat();
      sitDown(s.session, s.pitId);
    },
    [lookForSeat, sitDown]
  );
  const rejoin = useMemo(
    () => (offer && alive$ === true ? { code: offer.code, go: () => void takeSeat(offer), forget } : null),
    [offer, alive$, takeSeat, forget]
  );

  /* ---------------- doors and hands ---------------- */

  const enter = async (go: (session: string) => Promise<{ pitId: string; session: string }>) => {
    setBusy(true);
    try {
      await bootRef.current;
      const late = new Promise<never>((_, no) => window.setTimeout(() => no(new Error("too late")), GIVE_UP_MS));
      const res = await Promise.race([go(sessionRef.current), late]);
      sitDown(res.session, res.pitId);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return {
    active: view !== null,
    view,
    offline: line.down,
    rejoin,
    busy: busy || Boolean(pitId && !seen),
    create: (name, look) =>
      enter(async (s) => ({ ...(await createMut({ name, look, session: s, fillBots: true })), session: s })),
    join: (code, name, look) =>
      enter(async (own) => {
        const wanted = code.trim().toUpperCase();
        // The link to a match we fell out of leads back into the same body, not to a locked door
        const old = await freeSeat((x) => x.code === wanted && x.session !== own).catch(() => null);
        const s = old && (await holdSession(old.session)) ? old.session : own;
        return { ...(await joinMut({ code: wanted, name, look, session: s })), session: s };
      }),
    act: useCallback(
      (action: Action) => {
        if (!pitId) return;
        // Pressed into a dead line, it would all happen at once when the line is back
        if (line.isDown()) return setError("NOBODY HEARS YOU. THE LINE IS DEAD");
        const at = spotRef.current ?? undefined;
        actMut({ pitId, session, action, at }).catch((err) => setError(errorText(err)));
      },
      [pitId, session, actMut, setError, line]
    ),
    move: useCallback(
      (x: number, y: number, facing: PlayerFacing, vx: number, vy: number) => {
        spotRef.current = { x, y };
        sendMove(x, y, facing, vx, vy);
      },
      [sendMove]
    ),
    leave: () => {
      if (pitId) {
        leaveMut({ pitId, session }).catch(() => undefined);
        if (view?.phase === "LOBBY") forgetSeat(pitId, session);
      }
      knockRef.current = null;
      sitDown(session, null);
    },
    livePositionsRef,
  };
}

/** Is the line to the server down? Changes state only when the answer does, not with every message. */
function useLine(): { down: boolean; isDown: () => boolean } {
  const convex = useConvex();
  const [down, setDown] = useState(false);
  const sinceRef = useRef<number | null>(null);
  const isDown = useCallback(() => {
    const at = performance.now();
    const c = convex.connectionState();
    if (c.isWebSocketConnected) sinceRef.current = null;
    else sinceRef.current ??= at;
    const cut = sinceRef.current !== null && at - sinceRef.current > (c.hasEverConnected ? BLIP_MS : DEAF_MS);
    const asked = c.timeOfOldestInflightRequest;
    return cut || Boolean(asked && Date.now() - asked.getTime() > DEAF_MS);
  }, [convex]);
  useEffect(() => {
    const id = window.setInterval(() => setDown(isDown()), 500);
    return () => window.clearInterval(id);
  }, [isDown]);
  return useMemo(() => ({ down, isDown }), [down, isDown]);
}

/** The server settles winches only when something happens. In between the handle visibly turns. */
function useTurningWinch(view: PitView | null): PitView | null {
  const hands =
    view?.phase === "FEED" && !view.winch.done
      ? view.players.filter((p) => p.floor === view.me.floor && p.doing === "CRANK").length
      : 0;
  const [, turn] = useState(0);
  useEffect(() => {
    if (!hands) return;
    const id = window.setInterval(() => turn((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [hands]);
  if (!view || !hands) return view;
  const turned = (Math.max(0, getServerNow() - view.serverNow) * hands) / RULES.WINCH_WORK_MS;
  return { ...view, winch: { ...view.winch, progress: Math.min(0.99, view.winch.progress + turned) } };
}
