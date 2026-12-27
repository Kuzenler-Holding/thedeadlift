"use client";

/**
 * Which matches this browser has a body in, so a closed tab, a crash or QUIT is not the end.
 * A tab plays under a session (sessionStorage). Every session is written down here with its pit;
 * a browser lock, which dies with its tab, tells whether some other tab is playing it right now.
 */

const SEATS_KEY = "deadlift_seats";
/** The server throws rooms away after a day. */
const KEEP_MS = 24 * 60 * 60 * 1000;
const KEEP_MAX = 6;

export interface SavedSeat {
  pitId: string;
  code: string;
  session: string;
  at: number;
}

export function savedSeats(): SavedSeat[] {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(SEATS_KEY) ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.filter(
      (x): x is SavedSeat =>
        [x?.pitId, x?.code, x?.session].every((v) => typeof v === "string" && v) && Date.now() - x.at < KEEP_MS
    );
  } catch {
    return [];
  }
}

function store(list: SavedSeat[]): void {
  try {
    window.localStorage.setItem(SEATS_KEY, JSON.stringify(list.slice(0, KEEP_MAX)));
  } catch {
    // Storage blocked: there is just no way back after a closed tab
  }
}

export function rememberSeat(seat: Omit<SavedSeat, "at">): void {
  store([{ ...seat, at: Date.now() }, ...savedSeats().filter((x) => x.pitId !== seat.pitId || x.session !== seat.session)]);
}

export function forgetSeat(pitId: string, session: string): void {
  store(savedSeats().filter((x) => x.pitId !== pitId || x.session !== session));
}

/* ---------- one tab per session ---------- */

const lockName = (session: string) => `deadlift:${session}`;
const mine = new Set<string>();

function tryHold(session: string): Promise<boolean> {
  return new Promise((done) => {
    navigator.locks
      .request(lockName(session), { ifAvailable: true }, (lock) => {
        if (!lock) return done(false);
        mine.add(session);
        done(true);
        // Never let go: closing the tab does that, however it closes
        return new Promise<void>(() => {});
      })
      .catch(() => done(true));
  });
}

/** Claims a session for this tab. False when another tab is playing it (a duplicated tab copies ours). */
export async function holdSession(session: string): Promise<boolean> {
  if (mine.has(session) || !navigator.locks) return true;
  // While reloading, the page we replace may still be letting go
  for (let i = 0; i < 4; i++) {
    if (await tryHold(session)) return true;
    await new Promise((ok) => window.setTimeout(ok, 250));
  }
  return false;
}

/** The newest saved seat that no other tab is sitting in. */
export async function freeSeat(match: (seat: SavedSeat) => boolean = () => true): Promise<SavedSeat | null> {
  const seats = savedSeats().filter(match);
  // Without locks we cannot tell, and two tabs in one body is worse than no way back
  if (!seats.length || !navigator.locks) return null;
  const held = new Set((await navigator.locks.query()).held?.map((l) => l.name));
  return seats.find((x) => mine.has(x.session) || !held.has(lockName(x.session))) ?? null;
}
