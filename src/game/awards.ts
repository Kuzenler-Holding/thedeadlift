import { JOBS, RULES } from "./rules";
import type { Award, AwardId, GameState, PlayerState } from "./types";

/** What the pit remembers you for. At most one award each, best stories first. */
export function awardsFor(s: GameState): Award[] {
  const role = new Map(s.players.map((p) => [p.id, p.role]));
  const days = (p: PlayerState) => s.history.flatMap((d) => d.people.filter((x) => x.id === p.id));
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const out: Award[] = [];
  const taken = new Set<string>();
  const give = (
    id: AwardId,
    title: string,
    score: (p: PlayerState) => number,
    line: (p: PlayerState, n: number) => string,
    min = 1
  ) => {
    const best = s.players
      .filter((p) => !taken.has(p.id))
      .map((p) => ({ p, n: score(p) }))
      .sort((a, b) => b.n - a.n)[0];
    if (!best || best.n < min) return;
    taken.add(best.p.id);
    out.push({
      playerId: best.p.id,
      id,
      title,
      line: line(best.p, best.n),
      n: id === "BIGGEST_PIG" ? best.p.stats.plates : best.n,
      ...(id === "SURVIVOR" ? { job: best.p.job } : {}),
    });
  };
  const lies = (p: PlayerState) => days(p).filter((d) => d.lied).length;
  const hits = (p: PlayerState) =>
    p.role === "INMATE" ? days(p).filter((d) => d.point && role.get(d.point) === "GLUTTON").length : 0;
  const misses = (p: PlayerState) =>
    p.role === "INMATE" ? days(p).filter((d) => d.point && role.get(d.point) === "INMATE").length : 0;

  give("PERFECT_FALL", "PERFECT FALL", (p) => (p.id === s.baitWon ? 1 : 0), () => "The Bait. Wanted to be thrown.");
  give("KILLER", "KILLER", (p) => p.stats.kills, (_, n) => plural(n, "kill"));
  give("BEST_LIAR", "BEST LIAR", (p) => (p.alive ? lies(p) : 0), (_, n) => `${plural(n, "lie")}, never thrown`);
  give("BIGGEST_PIG", "BIGGEST PIG", (p) => p.stats.plates * (p.role === "GLUTTON" ? RULES.GLUTTON_WEIGHT : 1), (p) => `${plural(p.stats.plates, "plate")} eaten`, 4);
  give("SHARP_EYE", "SHARP EYE", hits, (_, n) => `Right ${n === 1 ? "once" : `${n} times`}`);
  give("WORST_LIAR", "WORST LIAR", (p) => (p.alive ? 0 : lies(p)), () => "Lied and died");
  give("ALWAYS_WRONG", "ALWAYS WRONG", misses, (_, n) => `Wrong ${n === 1 ? "once" : `${n} times`}`, 2);
  give("CON_ARTIST", "CON ARTIST", (p) => days(p).filter((d) => d.forged).length, (_, n) => plural(n, "fake plate"));
  give("STONES", "POCKET FULL OF STONES", (p) => days(p).filter((d) => d.planted).length, (_, n) => plural(n, "stone") + " planted", 2);
  give("DIRTY_HANDS", "DIRTY HANDS", (p) => days(p).filter((d) => d.noteDone).length, () => "Obeyed the note");
  give("SURVIVOR", "SURVIVOR", (p) => (p.job !== "NONE" && p.job !== "BAIT" && p.alive ? 1 : 0), (p) => JOBS[p.job].title);
  return out.slice(0, 5);
}
