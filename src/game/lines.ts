/** What people say. Quick lines for humans, and the bots' whole vocabulary. */
import { rand } from "./engine";
import { JOBS } from "./rules";
import type { ChatSpec, Claim, ClaimKind, GameState, PlayerState } from "./types";

/**
 * {T} = whoever it is about, {J} = the job they claim, {A} = whoever accused the speaker last,
 * {F} = the speaker's level, {N} = the same, if they swore that nothing came, {C}/{L} = what they swore came and was left there.
 * A line with a hole that cannot be filled is not used.
 */
export const CLAIM_LINES: Record<ClaimKind, readonly string[]> = {
  ATE_EXTRA: [
    "{T} ate more than one. I saw it.", "Ask {T} where my plate went.", "{T} went back for seconds.",
    "I watched {T} chew twice.", "Two plates, {T}. I can count.", "{T} was still eating when the rest of us were done.",
    "I was on level {F} with {T}. That was not one plate.",
  ],
  SHOVED_ME: [
    "{T} shoved me.", "{T} tried to put me down the hole.", "Ask {T} about my bruises.",
    "{T}, what was that push for?", "People who are full do not need to push, {T}.",
  ],
  LIED: [
    "{T} swore a lie.", "That is not what was on the table, {T}.", "I was there. {T} is lying.",
    "{T}'s number is wrong.", "{C} came to level {F}. Read what {T} swore.", "{T}, say your number again. Slowly.",
  ],
  TRUST: [
    "{T} is clean.", "Leave {T} alone.", "I trust {T}.", "Not {T}. Look somewhere else.",
    "I sat next to {T} all day. One plate.", "Throw {T} and you will be sorry.",
  ],
  WEIGHED_HEAVY: ["I weighed {T}. Heavy.", "{T} is heavy. I had my hands on them.", "{T} weighs more than one plate. Explain that."],
  WEIGHED_LIGHT: ["I weighed {T}. Nothing there.", "{T} weighs what a person should.", "{T} is light. Look at somebody else."],
  COUNTED_TWO: ["{T} ate two. It is in my book.", "I counted {T}'s plates. More than one."],
  COUNTED_ONE: ["{T} ate one. I counted.", "{T} took no more than their share."],
  I_ATE_ONE: [
    "One plate. That is all I took.", "I ate one. Count it.", "One. Like everybody should.",
    "I was on level {F}. Took one, left {L}.", "{C} came, I took one. Do the sum.",
  ],
  I_ATE_NOTHING: [
    "I ate nothing today.", "I went hungry for you people.", "Listen to my stomach.",
    "Nothing left on level {N} for me. Who was above us?",
  ],
  I_AM: ["I am {J}.", "Throw me and you lose {J}.", "I did not want to say it. I am {J}.", "{J}. That is me. Now leave me here."],
  I_HAD_A_NOTE: ["There was a note under my bunk.", "I got a note. I am telling you now.", "Somebody left me a note. Ask who else got one."],
  I_HAD_A_STONE: ["Somebody put a stone in my pocket.", "That stone is not mine. Ask my cell.", "I had a stone on me. That was not food."],
  SAW_TWO_BELOW: ["Somebody on the level below me ate twice.", "I saw a shadow under me eat two.", "I looked down from level {F}. One of them had two."],
  NOT_ME: [
    "It wasn't me.", "You have the wrong one.", "Throw me and a rope goes with me.",
    "You are very sure for somebody who was not there, {A}.", "{A} points fast. Ask yourself why.",
    "Wrong, {A}. And the real one is smiling right now.", "Fine. Throw me. Then look at your rope.",
  ],
};

/** Everyone has their own way of typing. */
const HAND: readonly ((l: string) => string)[] = [
  (l) => l,
  (l) => l.toLowerCase().replace(/\.$/, "").replace(/\. /g, "... "),
  (l) => l,
  (l) => l.toUpperCase(),
  (l) => l.replace(/\.$/, ""),
];

/** Who last spoke against `p` today. */
function accuserOf(s: GameState, p: PlayerState): string | null {
  for (let i = s.chat.length - 1; i >= 0 && s.chat[i].day === s.day; i--) {
    const l = s.chat[i];
    if (l.fromId === p.id || l.floor !== 0 || ["TRUST", "WEIGHED_LIGHT", "COUNTED_ONE"].includes(l.claim?.kind ?? "")) continue;
    if (l.claim ? l.claim.targetId === p.id : l.text.toUpperCase().includes(p.name)) return l.fromName;
  }
  return null;
}

interface Picked {
  text: string;
  idx: number;
  style?: number;
  /** Only the placeholders actually referenced by the picked line (no leaked private facts). */
  used: Record<string, string | number>;
}

/** A line this speaker has not used yet and nobody said tonight. */
function pick(s: GameState, p: PlayerState, all: readonly string[], holes: Record<string, string | number | null | undefined> = {}): Picked {
  const facts: typeof holes = { F: p.saw?.floor, N: p.oath?.came === 0 ? p.oath.floor : null, C: p.oath?.came, L: p.oath?.left, A: accuserOf(s, p), ...holes };
  const fits = all.filter((l) => [...l.matchAll(/\{(\w)\}/g)].every((m) => facts[m[1]] !== null && facts[m[1]] !== undefined));
  const fill = (l: string) => l.replace(/\{(\w)\}/g, (_, k: string) => String(facts[k]));
  const tonight = s.chat.filter((l) => l.day === s.day).map((l) => l.text.toUpperCase());
  const unheard = fits.filter((l) => !tonight.some((t) => t.replace(/\W/g, "") === fill(l).toUpperCase().replace(/\W/g, "")));
  const fresh = unheard.filter((l) => !p.brain?.said.includes(l));
  const pool = fresh.length ? fresh : unheard.length ? unheard : fits;
  const line = pool[Math.floor(rand(s) * pool.length)];
  const idx = all.indexOf(line);
  const used: Record<string, string | number> = {};
  for (const m of line.matchAll(/\{(\w)\}/g)) {
    const k = m[1];
    if (k !== "J" && facts[k] !== null && facts[k] !== undefined) used[k] = facts[k] as string | number;
  }
  p.brain?.said.push(line);
  const said = fill(line);
  if (!p.brain) return { text: said, idx, used };
  const style = p.brain.voice % HAND.length;
  // Names stay names, whatever the hand
  const typed = HAND[style](said);
  const text = s.players.reduce((t, q) => t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${q.name.replace(/[^\p{L}\p{N} _-]/gu, "")}(?![\\p{L}\\p{N}])`, "giu"), q.name), typed);
  return { text, idx, style, used };
}

export function claimLine(s: GameState, p: PlayerState, c: Claim): { text: string; spec: ChatSpec } {
  const target = s.players.find((q) => q.id === c.targetId);
  const picked = pick(s, p, CLAIM_LINES[c.kind], { T: target?.name ?? "somebody", J: JOBS[c.job ?? "NONE"].title });
  const spec: ChatSpec = {
    kind: "CLAIM",
    claim: c.kind,
    idx: picked.idx,
    ...(picked.style !== undefined ? { style: picked.style } : {}),
    ...(Object.keys(picked.used).length ? { p: picked.used } : {}),
    ...(c.kind === "I_AM" && c.job ? { job: c.job } : {}),
  };
  return { text: picked.text, spec };
}

export function claimText(s: GameState, p: PlayerState, c: Claim): string {
  return claimLine(s, p, c).text;
}

const CRACK_ABOVE: readonly string[] = [
  "Levels {X} and {Y} do not match. One of them is lying.", "Level {X} says one thing, level {Y} says another.",
  "What happened between level {X} and level {Y}?", "Plates do not vanish between level {X} and level {Y}.",
];
const CRACK_SAME: readonly string[] = [
  "Level {Y} cannot even agree with itself.", "Somebody on level {Y} is lying.",
  "Level {Y}. Same room, different numbers. Talk.", "Level {Y}, which one of you is it?",
];

/** Pointing the table at a crack in the board. */
export function crackLine(s: GameState, p: PlayerState, floor: number, above: number | null): { text: string; spec: ChatSpec } {
  const picked = above
    ? pick(s, p, CRACK_ABOVE, { X: above, Y: floor })
    : pick(s, p, CRACK_SAME, { Y: floor });
  return {
    text: picked.text,
    spec: {
      kind: "CRACK",
      idx: picked.idx,
      ...(picked.style !== undefined ? { style: picked.style } : {}),
      above,
      floor,
    },
  };
}

export function crackText(s: GameState, p: PlayerState, floor: number, above: number | null): string {
  return crackLine(s, p, floor, above).text;
}

/** Small talk with no claim in it, one list per character. `BotBrain.voice` picks the list. */
const ASIDES: readonly (readonly string[])[] = [
  ["I count plates better than most of you breathe.", "Write it down. Numbers do not cry.", "The board has a crack in it. Look there.", "Somebody here cannot subtract.", "Say your level and your number. One by one."],
  ["Don't all look at me like that.", "My hands always shake. It means nothing.", "Can we just not throw anybody? Please?", "I don't like how quiet it is.", "I think I heard chewing last night."],
  ["Lovely evening for a fall.", "The soup was cold. I assume.", "I have heard better lies from the soup.", "If I go, somebody water my bunk.", "Whoever it is, was it at least tasty?"],
  ["Somebody say something useful.", "One of you is sweating and it is not the heat.", "The rope is creaking. Point or shut up.", "I will remember who stayed quiet.", "Less crying. More names."],
  ["Easy. One at a time.", "Let us be sure before we push anyone.", "We climb together or we hang here together.", "The last one we threw was crying. Think.", "Who has not said a word yet?"],
];

export function asideLine(s: GameState, p: PlayerState): { text: string; spec: ChatSpec } {
  const voice = (p.brain?.voice ?? 0) % ASIDES.length;
  const bank = ASIDES[voice];
  const hasThrown = s.players.some((q) => q.death?.cause === "THROWN");
  const all = hasThrown ? bank : bank.filter((l) => !l.startsWith("The last one"));
  const picked = pick(s, p, all);
  const idx = bank.indexOf(all[picked.idx]);
  return {
    text: picked.text,
    spec: {
      kind: "ASIDE",
      voice,
      idx: idx >= 0 ? idx : picked.idx,
      ...(picked.style !== undefined ? { style: picked.style } : {}),
    },
  };
}

export function asideText(s: GameState, p: PlayerState): string {
  return asideLine(s, p).text;
}

/** Into the shaft while the food is on its way: the first half before the own plate, the second half after it. */
export const SHOUTS: readonly string[] = [
  "I can smell it from here.", "Hurry up, you pigs!", "Is anybody alive over there?", "Leave us something!",
  "{N} came to us. Remember that.", "{N} left when we were done.", "Still warm. You are welcome.", "One each, we said!",
];
const COUNTS = SHOUTS.length / 2;

/** `n`: what they say they saw. They may be lying. */
export function shoutLine(s: GameState, fed: { came: number; left: number } | null): { text: string; spec: ChatSpec } {
  const idx = (fed ? COUNTS : 0) + Math.floor(rand(s) * COUNTS);
  const n = !fed ? 0 : idx === COUNTS ? fed.came : fed.left;
  return { text: SHOUTS[idx].replace("{N}", String(n)), spec: { kind: "SHOUT", idx, n } };
}
