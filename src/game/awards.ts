import { JOBS, RULES } from "./rules";
import type { Award, GameState, PlayerState } from "./types";

/** What the pit remembers you for. At most one award each, best stories first. */
export function awardsFor(s: GameState): Award[] {
  const role = new Map(s.players.map((p) => [p.id, p.role]));
  const days = (p: PlayerState) => s.history.flatMap((d) => d.people.filter((x) => x.id === p.id));
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const out: Award[] = [];
  const taken = new Set<string>();
  const give = (title: string, score: (p: PlayerState) => number, line: (p: PlayerState, n: number) => string, min = 1) => {
    const best = s.players
      .filter((p) => !taken.has(p.id))
      .map((p) => ({ p, n: score(p) }))
      .sort((a, b) => b.n - a.n)[0];
    if (!best || best.n < min) return;
    taken.add(best.p.id);
    out.push({ playerId: best.p.id, title, line: line(best.p, best.n) });
  };
  const lies = (p: PlayerState) => days(p).filter((d) => d.lied).length;
  const hits = (p: PlayerState) =>
    p.role === "INMATE" ? days(p).filter((d) => d.point && role.get(d.point) === "GLUTTON").length : 0;
  const misses = (p: PlayerState) =>
    p.role === "INMATE" ? days(p).filter((d) => d.point && role.get(d.point) === "INMATE").length : 0;

  give("WORST HANDS IN THE PIT", (p) => p.stats.kills, (_, n) => `Put ${plural(n, "body", "bodies")} down the hole`);
  give("BEST LIAR", (p) => (p.alive ? lies(p) : 0), (_, n) => `${plural(n, "false oath")} and still standing`);
  give("BIGGEST PIG", (p) => p.stats.plates * (p.role === "GLUTTON" ? RULES.GLUTTON_WEIGHT : 1), (p) => `${plural(p.stats.plates, "plate")} eaten`, 4);
  give("WAS RIGHT ALL ALONG", hits, (_, n) => `Pointed at a glutton ${n === 1 ? "once" : `${n} times`}`);
  give("WORST LIAR", (p) => (p.alive ? 0 : lies(p)), () => "Swore false and paid for it");
  give("DO NOT ASK THEM", misses, (_, n) => `Pointed at an innocent ${n} times`, 2);
  give("SABOTEUR", (p) => p.stats.jams, (_, n) => `Jammed ${plural(n, "winch", "winches")}`);
  give("DIRTY HANDS", (p) => days(p).filter((d) => d.noteDone).length, () => "Did what the note said");
  give("BACKBONE", (p) => Math.floor(p.stats.cranked / 1000), (_, n) => `${n} seconds on the winch`, 20);
  give("ON THE JOB", (p) => (p.job !== "NONE" && p.alive ? 1 : 0), (p) => `${JOBS[p.job].title}, to the end`);
  return out.slice(0, 5);
}
