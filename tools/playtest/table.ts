/**
 * A turn-based table for agents (or people in a terminal) to play the real engine against each other:
 * the clock stands still until everybody whose turn it is has said `done`. Judges roles and lying, not feel.
 *
 *   npx esbuild tools/playtest/table.ts --bundle --platform=node --outfile=<tmp>/table.cjs
 *   node <tmp>/table.cjs <port> <players> <seed> ALP=FORGER,EFE=WEIGHER,CAN=NONE,ECE=GLUTTON
 *   node tools/playtest/sit.cjs <port> ALP wait          (then the commands it offers)
 *
 * Named seats are played by agents, the rest by bots. GLUTTON = a glutton without a trick, NONE = no job.
 */
import http from "node:http";
import { advance, alive, applyAction, byId, createGame, joinGame, nextWake, slabAt, slabFloor } from "../../src/game/engine";
import { newBrain, prepareBotDay } from "../../src/game/bots";
import { INMATE_JOBS, JOBS, NOTES, ROOM, RULES, TWISTS, jobCount, rosterFor, type Job } from "../../src/game/rules";
import type { Action, ClaimKind, GameState, Intel, PitEvent, PlayerState } from "../../src/game/types";
import { viewFor } from "../../src/game/view";

const [port, size, seed, table] = process.argv.slice(2);
const wants = new Map(table.split(",").map((x) => x.split("=") as [string, string]));

interface Seat {
  name: string;
  id: string;
  log: string[];
  turn: string | null;
  event: number;
  line: number;
  look: boolean;
  /** Plates still to reach for this turn: everybody at the table eats at the same time. */
  hungry: (number | undefined)[];
  waiters: (() => void)[];
  here: boolean;
}

const s: GameState = createGame({ code: "TABLE", name: [...wants.keys()][0], session: "0", look: 0, fillBots: false, seed: Number(seed), now: 0 });
[...wants.keys()].slice(1).forEach((name, i) => joinGame(s, { name, session: String(i + 1), look: i + 1, now: 0 }));
const extra = ["KOWALSKI", "VARGAS", "DMITRI", "HARKER", "SATO", "MORROW", "NILES", "RUIZ"];
for (let i = s.players.length; i < Number(size); i++) {
  joinGame(s, { name: extra[i - wants.size], session: `b${i}`, look: i, now: 0 });
}
for (const b of s.players.slice(wants.size)) Object.assign(b, { bot: true, brain: newBrain(s) });
const seats: Seat[] = [...wants.keys()].map((name) => ({
  name, id: s.players.find((p) => p.name === name)!.id, log: [], turn: null, event: 0, line: 0, look: true, hungry: [], waiters: [], here: false,
}));
const me = (seat: Seat): PlayerState => byId(s, seat.id)!;
const nameOf = (id?: string | null) => byId(s, id ?? "")?.name ?? "somebody";

/** Deals what the table asked for, and keeps the usual number of gluttons and jobs. */
function deal(): void {
  const gluttons = s.gluttonsDealt;
  const named = new Set(seats.map((x) => x.id));
  const rest = s.players.filter((p) => !named.has(p.id));
  for (const p of s.players) Object.assign(p, { role: "INMATE", job: "NONE", cover: null });
  for (const seat of seats) {
    const want = wants.get(seat.name)!;
    if (["GLUTTON", "FORGER", "SMUGGLER", "GREASER", "FIXER"].includes(want)) me(seat).role = "GLUTTON";
    me(seat).job = want === "GLUTTON" ? "NONE" : (want as Job);
  }
  for (const p of rest) if (s.players.filter((q) => q.role === "GLUTTON").length < gluttons) p.role = "GLUTTON";
  const used = () => s.players.filter((p) => p.role === "INMATE" && p.job !== "NONE" && p.job !== "BAIT").map((p) => p.job);
  for (const p of rest) {
    if (p.role === "INMATE" && used().length < jobCount(s.players.length)) p.job = INMATE_JOBS.find((j) => !used().includes(j)) ?? "NONE";
  }
  const free = INMATE_JOBS.filter((j) => !used().includes(j));
  s.players.filter((p) => p.role === "GLUTTON").forEach((p, i) => (p.cover = free[i % free.length] ?? "CLERK"));
  // Their first day was planned for the role they had a moment ago
  for (const p of rest) if (p.brain) Object.assign(p, { brain: newBrain(s) });
  for (const p of rest) prepareBotDay(s, p);
}

/* ---------- what a seat gets to read ---------- */

function eventText(e: PitEvent, floor: number): string | null {
  const who = e.actorId ? nameOf(e.actorId) : "a shadow";
  const where = e.floor > 0 && e.floor !== floor ? ` (level ${e.floor})` : "";
  switch (e.kind) {
    case "ATE": return `${who} ate a plate${where}`;
    case "SHOVE": return `${who} shoved ${e.targetId ? nameOf(e.targetId) : "a shadow"}${where}`;
    case "FALL": return `${e.targetId ? nameOf(e.targetId) : who} fell down the hole${where}`;
    case "SCREAM": return "A SCREAM from somewhere in the shaft. Somebody fell to their death.";
    case "VOMIT": return `${who} was sick after eating${where}`;
    case "HANG": return `${who} shoved ${e.targetId ? nameOf(e.targetId) : "a shadow"} over the edge. THEY HANG ON${where}`;
    case "PULL": return e.actorId ? `${who} pulled ${nameOf(e.targetId)} back up${where}` : `${e.targetId ? nameOf(e.targetId) : "a shadow"} climbed back out${where}`;
    case "CLIMB": return `${who} climbed up${where}`;
    case "MERCY": return `${who} took their finger back`;
    default: return null;
  }
}

const intelText = (i: Intel): string =>
  ({
    WEIGHED_HEAVY: `${nameOf(i.targetId)} weighed HEAVY (2+ plate weights)`,
    WEIGHED_LIGHT: `${nameOf(i.targetId)} weighed LIGHT`,
    COUNTED: `${nameOf(i.targetId)} ate ${i.n} plates today`,
    FAKE_PLATE: "your plate was a FAKE: you ate nothing",
    ROTTEN_PLATE: "your plate was ROTTEN: you ate nothing and everybody saw you be sick",
    NOTE_PAID: `your note paid ${RULES.LIFE_NOTE} life`,
    PLANTED: `you put a stone in ${nameOf(i.targetId)}'s pocket: one plate heavier tonight`,
    STONE: "there was a STONE IN YOUR POCKET last night. Somebody in yesterday's cell put it there. You weighed one plate more",
    FORGED: "you made an empty plate look full",
    PICKED: `you picked ${nameOf(i.targetId)} for tomorrow morning`,
    CAUGHT: `you caught ${nameOf(i.targetId)} before they fell`,
    GREASED: "you greased the edge of the hole",
    SLIPPED: "you slipped: the edge was GREASED",
  })[i.kind];

const intelSeen = new Map<string, number>();
/** Moves everything new in a seat's own view into its log. */
function listen(): void {
  for (const seat of seats) {
    const v = viewFor(s, seat.id, s.clock, "table")!;
    for (const e of v.events) {
      if (e.id <= seat.event) continue;
      seat.event = e.id;
      const t = eventText(e, v.me.floor);
      if (t) seat.log.push(`* ${t}`);
    }
    for (const l of v.chat) {
      if (l.id <= seat.line) continue;
      seat.line = l.id;
      if (l.fromId !== seat.id) seat.log.push(`  ${l.fromName}: ${l.text}`);
    }
    for (const i of v.me.intel.slice(intelSeen.get(seat.id) ?? 0)) seat.log.push(`! ONLY YOU KNOW: ${intelText(i)}`);
    intelSeen.set(seat.id, v.me.intel.length);
  }
}

function run(until: number): void {
  const phase = `${s.phase}${s.stage}${s.day}`;
  while (s.clock < until && s.phase !== "ENDED" && `${s.phase}${s.stage}${s.day}` === phase) {
    advance(s, Math.min(until, Math.max(s.clock + 1, Math.min(nextWake(s), s.clock + 500))));
    listen();
  }
}

function status(seat: Seat): string {
  const v = viewFor(s, seat.id, s.clock, "table")!;
  const m = v.me;
  const out = [`DAY ${v.day}/${v.maxDays} | lift ${v.height}/${v.surface} | cables ${v.cables - v.snapped} left | your life ${m.life}`];
  if (!m.alive) out[0] += " | YOU ARE DEAD";
  const cell = v.players.filter((p) => p.alive && p.id !== m.id && p.floor === m.floor).map((p) => p.name);
  if (v.phase === "WAKE" || v.phase === "FEED") {
    out.push(`level ${m.floor} of ${v.floors}, with ${cell.join(", ") || "nobody"} | ${v.platesToday} plates went down today | you ate ${m.ateToday}`);
    if (v.slab.plates) {
      const full = v.slab.plates.filter((p) => p.state === "FULL");
      const bad = full.filter((p) => p.fake || p.rotten).map((p) => `#${p.id} ${p.fake ? "FAKE" : "ROTTEN"}`);
      out.push(`the slab: ${full.length} full plates, ${v.slab.plates.length - full.length} eaten${bad.length ? ` | you can tell: ${bad.join(", ")}` : ""}`);
    }
  }
  const r = v.report;
  if (r && v.phase === "LIFT") {
    out.push(`${r.plates} plates went down. Slept: ${r.board.map((b) => `L${b.floor} ${b.slept.map(nameOf).join("+")}`).join(" | ")}`);
    if (v.stage !== "SWEAR") {
      out.push(`SCALE: ${{ HOLDS: "the lift holds", HEAVY: "TOO HEAVY", CRUSHING: "WAY TOO HEAVY" }[r.load]}`);
      out.push("THE BOARD:");
      r.board.forEach((b, i) => {
        const o = b.oaths.map((x) => `${nameOf(x.id)} came ${x.came ?? "?"} left ${x.left ?? "?"}`).join(" ; ");
        const above = b.clashAbove ? ` <-- does not match ${i ? `level ${r.board[i - 1].floor}` : "the plates that went down"}` : "";
        out.push(`  L${b.floor}: ${o}${b.clash ? "  ## they contradict each other" : ""}${above}`);
      });
      const cond = v.players.filter((p) => p.condition).map((p) => `${p.name} ${p.condition}`);
      if (cond.length) out.push(`only you can see: ${cond.join(", ")}`);
    }
    const f = v.players.filter((p) => p.point).map((p) => `${p.name}->${p.point === "NOBODY" ? "NOBODY" : nameOf(p.point)}`);
    if (f.length) out.push(`FINGERS (need ${v.fingersNeeded}, a tie saves everybody): ${f.join(", ")} => ${v.goingOver ? `${nameOf(v.goingOver)} goes over` : "nobody goes over"}`);
    if (v.doomed) out.push(`${nameOf(v.doomed)} IS ABOUT TO BE THROWN`);
  }
  const known = v.players.filter((p) => p.role && p.id !== m.id && v.phase !== "ENDED").map((p) => `${p.name} ${p.role}${p.job && p.job !== "NONE" ? ` (${p.job})` : ""}${p.alive ? "" : " dead"}`);
  if (v.partnerOaths.length) out.push(`only gluttons see: ${v.partnerOaths.map((o) => `${nameOf(o.id)} swears came ${o.came ?? "?"} left ${o.left ?? "?"}`).join(", ")}`);
  if (known.length) out.push(`you know: ${known.join(", ")}`);
  return out.join("\n");
}

function flush(seat: Seat): string {
  const log = seat.log.splice(0);
  return [...(log.length ? log : []), "", status(seat), "", seat.turn ? `YOUR TURN: ${seat.turn}` : "waiting for the others"].join("\n");
}

/* ---------- turns ---------- */

const TURN_MS = Number(process.env.TURN_MS ?? 300_000);
let turnOver: () => void = () => {};
let seated: () => void = () => {};

async function ask(who: Seat[], prompt: (seat: Seat) => string): Promise<void> {
  const asked = who.filter((x) => s.phase !== "ENDED" && x);
  if (!asked.length) return;
  for (const seat of asked) {
    seat.turn = prompt(seat);
    seat.waiters.splice(0).forEach((w) => w());
  }
  await new Promise<void>((ok) => {
    const late = setTimeout(ok, TURN_MS);
    turnOver = () => {
      if (asked.some((x) => x.turn)) return;
      clearTimeout(late);
      ok();
    };
  });
  for (const seat of asked) seat.turn = null;
}

const living = () => seats.filter((x) => me(x).alive);
const ghosts = () => seats.filter((x) => !me(x).alive);

function lookDown(f: number): void {
  for (const seat of living()) {
    const p = me(seat);
    if (p.floor !== f - 1 || !seat.look || p.riding || p.stunUntil > s.clock) continue;
    Object.assign(p, { x: seats.indexOf(seat) * 30 - 60, y: ROOM.HOLE_RY + 20, path: [] });
    try { applyAction(s, seat.id, { type: "PEEK", on: true }, s.clock); } catch { /* not possible right now */ }
  }
}

/** Somebody hangs over the edge: whoever is there gets one quick turn. */
async function rescue(): Promise<void> {
  const q = alive(s).find((p) => p.hangUntil > s.clock);
  if (!q) return;
  const end = q.hangUntil;
  await ask(living().filter((x) => me(x).floor === q.floor && x.id !== q.id), () => `${q.name} HANGS OVER THE EDGE. pull ${q.name} to save them, shove ${q.name} to drop them (whoever pushed first must wait 3 seconds), or done to look away`);
  run(end - 1500);
  if (q.alive && q.hangUntil > s.clock) {
    await ask(living().filter((x) => me(x).floor === q.floor && x.id !== q.id), () => `LAST SECOND: ${q.name} still hangs. pull ${q.name}, shove ${q.name}, done`);
  }
  run(end + 50);
}

/** Everybody who said `eat` reaches at once, then goes back for the next one. */
function meals(who: Seat[]): void {
  for (let round = 0; round < 3; round++) {
    for (const seat of who) {
      if (!seat.hungry.length) continue;
      const plateId = seat.hungry.shift();
      const k = seats.indexOf(seat);
      Object.assign(me(seat), { x: k % 2 ? 150 : -150, y: 60 + k * 6, path: [] });
      try {
        applyAction(s, seat.id, { type: "EAT", plateId }, s.clock);
      } catch (e) {
        seat.log.push(`You got nothing: ${(e as Error).message}`);
      }
    }
    if (who.some((x) => me(x).eating)) run(s.clock + RULES.EAT_MS + 50);
    // Being sick takes a moment; nobody at the table should starve over that
    const sick = Math.max(0, ...who.map((x) => me(x).stunUntil - s.clock));
    if (sick && s.phase === "FEED") run(s.clock + sick + 20);
  }
}

async function play(): Promise<void> {
  // Nobody misses the first day: the match starts once every seat has sat down
  await new Promise<void>((ok) => (seated = () => seats.every((x) => x.here) && ok()));
  applyAction(s, "p1", { type: "START" }, 0);
  deal();
  const r = rosterFor(s.players.length);
  const list = (jobs: readonly Job[]) => jobs.map((j) => `${JOBS[j].title} (${JOBS[j].line})`).join(" ");
  for (const seat of seats) {
    const p = me(seat);
    seat.log.push(
      `IN THE PIT: ${r.inmates} inmates, ${r.gluttons} gluttons${r.maybeBait ? ". One of the inmates may be THE BAIT, who plays alone: " + JOBS.BAIT.line : ""}`,
      `Gluttons have: ${list(r.gluttonJobs)}`,
      `${r.jobs} inmates have one of these: ${list(r.inmateJobs)}`
    );
    const pals = s.players.filter((q) => q !== p && q.role === "GLUTTON").map((q) => q.name);
    seat.log.push(
      p.role === "GLUTTON"
        ? `YOU ARE A GLUTTON. Partners: ${pals.join(", ") || "none"}. ${p.job === "NONE" ? "" : `You are ${JOBS[p.job].title}: ${JOBS[p.job].line} `}If they ask, say you are ${JOBS[p.cover!].title} ("${JOBS[p.cover!].line}"). No real one is in this match.`
        : p.job === "BAIT"
          ? `YOU ARE THE BAIT. You play alone, against everybody: ${JOBS.BAIT.line}`
          : `YOU ARE AN INMATE. ${JOBS[p.job].title}: ${JOBS[p.job].line}`
    );
  }
  while (s.phase !== "ENDED") {
    for (const seat of living()) {
      const p = me(seat);
      seat.log.push(`--- DAY ${s.day} ---`);
      if (s.twist !== "NONE") seat.log.push(`TODAY: ${TWISTS[s.twist].title}. ${TWISTS[s.twist].line}`);
      if (p.note) seat.log.push(`A NOTE under your bunk: "${NOTES[p.note].order}" Do it and get ${RULES.LIFE_NOTE} life. Nobody else knows.`);
    }
    run(s.phaseEndsAt + 1);
    await ask(living(), () => 'say "..." to your cell (neighbours hear a voice without a name), shove NAME, stone NAME (smuggler), look on|off (watch the level below when food is there; on by default), done');
    await rescue();
    const visited = new Set<number>();
    while (s.phase === "FEED") {
      run(s.slabNextAt + 1200);
      if (s.phase !== "FEED") break;
      const f = slabFloor(s);
      const first = !visited.has(f) && slabAt(s, f);
      if (first) {
        visited.add(f);
        lookDown(f);
        if (visited.size === 1) {
          await ask(ghosts(), () => 'you are dead: rot PLATE_NUMBER to spoil a plate (it is on the slab now), say "..." to the dead, done');
        }
        const here = () => living().filter((x) => me(x).floor === f && !me(x).riding);
        const options = 'FOOD IS HERE. eat [plate], eat again for more, forge (forger), stone NAME (smuggler), ride (one level down, no eating), shove NAME, say "...", done';
        await ask(here(), () => options);
        meals(here());
        await rescue();
        await ask(here(), () => `LAST CHANCE. ${options}`);
        meals(here());
        run(s.slabNextAt - 100);
        for (const seat of living().filter((x) => me(x).floor === f - 1 && x.look)) {
          const v = viewFor(s, seat.id, s.clock, "table")!;
          if (v.shadows.length) {
            const left = v.slab.plates?.filter((p) => p.state === "FULL").length;
            seat.log.push(`DOWN THE HOLE, level ${f}: ${alive(s).filter((x) => x.floor === f).map((x) => `a shadow that ate ${x.ateToday}`).join(", ")}${left === undefined ? "" : `; ${left} plates left`}`);
          }
        }
      }
    }
    if ((s.phase as string) !== "LIFT") break;
    await ask(living(), (x) => {
      const saw = me(x).saw;
      return `SWEAR what you saw on your level. ${saw ? `The truth: came ${saw.came}, left ${saw.left}.` : "You saw nothing."} swear CAME LEFT (or ? ?), done. If you do not swear, the truth is written down.`;
    });
    run(s.phaseEndsAt + 1);
    for (let round = 1; s.stage === "TALK" && round <= 3; round++) {
      const end = s.phaseEndsAt;
      await ask(s.twist === "SILENCE" ? [] : living(), (x) => {
        const j = viewFor(s, x.id, s.clock, "table")!.me;
        const job = j.canUseJob ? (j.job === "WEIGHER" ? "weigh NAME, " : "check NAME, ") : "";
        return `TALK, round ${round} of 3. say "...", ${job}done`;
      });
      run(round === 3 || s.twist === "SILENCE" ? end + 1 : s.clock + (end - s.clock) / (4 - round));
    }
    if (s.stage === "POINT") {
      run(s.clock + 7000);
      await ask(living(), () => 'POINT. point NAME | point nobody, say "...", done');
      run(Math.min(s.clock + 5000, s.phaseEndsAt - 500));
      if (s.stage === "POINT") await ask(living(), () => 'LAST CALL. point NAME | point nobody to change your mind, say "...", done');
      run(s.phaseEndsAt + 5000);
    }
    if ((s.stage as string) === "LAST_WORDS") {
      await ask(living().filter((x) => x.id === s.doomed), () => 'THEY ARE THROWING YOU. say "..." (they can still take their fingers back), done');
      run(s.clock + 3000);
      await ask(living().filter((x) => me(x).point === s.doomed), () => `take your finger back (point none) or let ${nameOf(s.doomed)} fall, done`);
      run(s.phaseEndsAt + 1);
    }
    const r = s.reports[s.reports.length - 1];
    for (const seat of seats) {
      seat.log.push(
        r.thrownId
          ? `>>> ${nameOf(r.thrownId)} WAS THROWN. They were ${r.thrownRole}${r.thrownJob && r.thrownJob !== "NONE" ? `, ${JOBS[r.thrownJob].title}` : ""}. ${r.outcome === "WRONG" ? "A CABLE SNAPS." : ""}`
          : ">>> Nobody was thrown.",
        `>>> The lift climbed ${r.climbed}: ${s.height}/${RULES.SURFACE}.`
      );
    }
    run(s.phaseEndsAt + 1);
    for (const seat of seats) {
      for (const id of viewFor(s, seat.id, s.clock, "table")!.starvedLastNight) seat.log.push(`>>> ${nameOf(id)} starved in the night.`);
    }
  }
  const v = viewFor(s, seats[0].id, s.clock, "table")!;
  const end = [
    `=== MATCH OVER: ${s.winner} WIN. ${s.winReason} ===`,
    `Roles: ${s.players.map((p) => `${p.name} ${p.role}${p.job !== "NONE" ? `/${p.job}` : ""}${p.alive ? "" : ` (dead: ${p.death?.cause} day ${p.death?.day})`}`).join(", ")}`,
    ...(v.truths ?? []).map((d) => `Day ${d.day}: ${d.levels.map((l) => `L${l.floor} came ${l.came} left ${l.left}`).join(" | ")} || ${d.people.map((p) => `${nameOf(p.id)} ate ${p.ate}${p.lied ? " LIED" : ""}${p.forged ? " FORGED" : ""}${p.note ? ` note ${p.note}${p.noteDone ? " done" : ""}` : ""}`).join(", ")}`),
    `Awards: ${(v.awards ?? []).map((a) => `${nameOf(a.playerId)}: ${a.title} (${a.line})`).join(" | ")}`,
  ];
  console.log(end.join("\n"));
  for (const seat of seats) {
    seat.log.push(...end);
    seat.turn = "the match is over. Nothing left to do.";
    seat.waiters.splice(0).forEach((w) => w());
  }
}

function command(seat: Seat, words: string[]): string {
  const [cmd, ...rest] = words;
  const p = me(seat);
  const act = (a: Action) => {
    applyAction(s, seat.id, a, s.clock);
    listen();
    return "ok";
  };
  const target = (n: string) => {
    const t = s.players.find((q) => q.name === (n ?? "").toUpperCase());
    if (!t) throw new Error(`who is ${n}?`);
    return t;
  };
  const go = (x: number, y: number) => Object.assign(p, { x, y, path: [] });
  switch (cmd) {
    case "look": seat.look = rest[0] !== "off"; return `watching the level below: ${seat.look}`;
    case "say": return act({ type: "SAY", text: rest.join(" ") });
    case "eat": {
      if (!seat.turn?.includes("FOOD IS HERE")) throw new Error("NO FOOD HERE");
      seat.hungry.push(rest[0] ? Number(rest[0].replace("#", "")) : undefined);
      return "you reach for a plate; what happens shows after done";
    }
    case "forge": go(150, 60); return act({ type: "FORGE" });
    case "ride": go(100, 60); return act({ type: "RIDE", on: true });
    case "shove": {
      const t = target(rest[0]);
      if (t.floor !== p.floor) throw new Error("they are not in your cell");
      const v = viewFor(s, seat.id, s.clock, "table")!.players.find((q) => q.id === t.id)!;
      const out = Math.hypot(v.x, v.y) || 1;
      go(v.x + (v.x / out) * 60, v.y + (v.y / out) * 60);
      return act({ type: "SHOVE", targetId: t.id, x: p.x, y: p.y, tx: v.x, ty: v.y });
    }
    case "stone":
    case "pull": {
      const t = target(rest[0]);
      if (t.floor !== p.floor) throw new Error("they are not in your cell");
      if (cmd === "pull" || t.hangUntil <= s.clock) go(t.x + (t.x < 0 ? -40 : 40), t.y);
      return act({ type: cmd === "pull" ? "PULL" : "STONE", targetId: t.id });
    }
    case "rot": return act({ type: "ROT", plateId: Number((rest[0] ?? "").replace("#", "")) });
    case "swear": {
      const n = (x: string) => (x === "?" || x === undefined ? null : Number(x));
      return act({ type: "SWEAR", came: n(rest[0]), left: n(rest[1]) });
    }
    case "weigh": {
      const t = target(rest[0]);
      go(t.x + 40, t.y);
      return act({ type: "WEIGH", targetId: t.id });
    }
    case "check": return act({ type: "CHECK", targetId: target(rest[0]).id });
    case "claim": return act({ type: "CLAIM", kind: rest[0].toUpperCase() as ClaimKind, targetId: rest[1] ? target(rest[1]).id : undefined });
    case "point": {
      const to = (rest[0] ?? "").toUpperCase();
      return act({ type: "POINT", target: to === "NONE" ? null : to === "NOBODY" ? "NOBODY" : target(to).id });
    }
    default: throw new Error(`no such command: ${cmd}`);
  }
}

http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const [name, ...words] = JSON.parse(body || "[]") as string[];
    const seat = seats.find((x) => x.name === name);
    const reply = (text: string) => res.end(text);
    if (!seat) return reply(`no seat ${name}. Seats: ${seats.map((x) => x.name).join(", ")}`);
    if (!seat.here) {
      seat.here = true;
      setImmediate(() => seated());
    }
    if (words[0] === "wait" || words[0] === "done") {
      if (words[0] === "done" && seat.turn && s.phase !== "ENDED") {
        seat.turn = null;
        setImmediate(() => turnOver());
      }
      if (seat.turn) return reply(flush(seat));
      let sent = false;
      const answer = () => {
        if (sent) return;
        sent = true;
        clearTimeout(timer);
        reply(flush(seat));
      };
      const timer = setTimeout(answer, 90_000);
      seat.waiters.push(answer);
      return;
    }
    if (!seat.turn) return reply("NOT YOUR TURN. Use wait.");
    try {
      reply(command(seat, words));
    } catch (e) {
      reply(`REFUSED: ${(e as Error).message}`);
    }
  });
}).listen(Number(port), "127.0.0.1", () => {
  console.log(`table on ${port}: ${seats.map((x) => x.name).join(", ")} + ${s.players.length - seats.length} bots`);
  void play().catch((e) => console.error(e));
});
