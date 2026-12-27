/** What people say. Quick lines for humans, and the bots' whole vocabulary. */
import { rand } from "./engine";
import { JOBS } from "./rules";
import type { Claim, ClaimKind, GameState, PlayerState } from "./types";

/** {T} = whoever it is about, {J} = the job they claim. */
export const CLAIM_LINES: Record<ClaimKind, readonly string[]> = {
  ATE_EXTRA: [
    "{T} ATE MORE THAN ONE. I SAW IT.", "ASK {T} WHERE MY PLATE WENT.", "{T} WENT BACK FOR SECONDS.",
    "I WATCHED {T} CHEW TWICE.", "TWO PLATES, {T}. I CAN COUNT.",
  ],
  JAMMED: [
    "{T} JAMMED OUR WINCH.", "I CRANKED. {T} BROKE IT.", "THAT WINCH WAS FINE UNTIL {T} TOUCHED IT.",
    "{T} WAS CRANKING IT BACKWARDS.",
  ],
  SHOVED_ME: ["{T} SHOVED ME.", "{T} TRIED TO PUT ME DOWN THE HOLE.", "ASK {T} ABOUT MY BRUISES."],
  LIED: [
    "{T} SWORE A LIE.", "THAT IS NOT WHAT WAS ON THE TABLE, {T}.", "I WAS THERE. {T} IS LYING.",
    "{T}'S NUMBER IS WRONG.",
  ],
  TRUST: ["{T} IS CLEAN.", "LEAVE {T} ALONE.", "I TRUST {T}.", "NOT {T}. LOOK SOMEWHERE ELSE."],
  WEIGHED_HEAVY: ["I WEIGHED {T}. HEAVY.", "{T} IS HEAVY. I HAD MY HANDS ON THEM."],
  WEIGHED_LIGHT: ["I WEIGHED {T}. NOTHING THERE.", "{T} WEIGHS WHAT A PERSON SHOULD."],
  OATH_FALSE: ["I CHECKED {T}'S OATH. IT IS FALSE.", "{T} SWORE FALSE. IT IS IN MY BOOK."],
  OATH_TRUE: ["{T} SWORE TRUE. I CHECKED.", "{T}'S NUMBERS HOLD UP."],
  I_ATE_ONE: ["ONE PLATE. THAT'S ALL I TOOK.", "I ATE ONE. COUNT IT.", "ONE. LIKE EVERYBODY SHOULD."],
  I_ATE_NOTHING: ["I ATE NOTHING TODAY.", "I WENT HUNGRY FOR YOU PEOPLE.", "LISTEN TO MY STOMACH."],
  I_CRANKED: ["I CRANKED THAT WINCH MYSELF.", "MY WINCH IS UP.", "LOOK AT MY HANDS. I CRANKED."],
  I_AM: ["I AM {J}.", "THROW ME AND YOU LOSE {J}."],
  I_HAD_A_NOTE: ["THERE WAS A NOTE UNDER MY BUNK. I DID WHAT IT SAID.", "A NOTE MADE ME DO IT."],
  SAW_TWO_BELOW: ["SOMEBODY ON THE LEVEL BELOW ME ATE TWICE.", "I SAW A SHADOW UNDER ME EAT TWO."],
  NOT_ME: ["IT WASN'T ME.", "YOU HAVE THE WRONG ONE.", "THROW ME AND A CABLE GOES WITH ME."],
};

/** A line this speaker has not used yet and nobody said tonight. */
function pick(s: GameState, p: PlayerState, all: readonly string[], fill = (l: string) => l): string {
  const tonight = s.chat.filter((l) => l.day === s.day).map((l) => l.text);
  const unheard = all.filter((l) => !tonight.includes(fill(l)));
  const fresh = unheard.filter((l) => !p.brain?.said.includes(l));
  const pool = fresh.length ? fresh : unheard.length ? unheard : all;
  const line = pool[Math.floor(rand(s) * pool.length)];
  p.brain?.said.push(line);
  return fill(line);
}

export function claimText(s: GameState, p: PlayerState, c: Claim): string {
  const target = s.players.find((q) => q.id === c.targetId);
  return pick(s, p, CLAIM_LINES[c.kind], (l) =>
    l.replaceAll("{T}", target?.name ?? "SOMEBODY").replaceAll("{J}", JOBS[c.job ?? "NONE"].title)
  );
}

/** Pointing the table at a crack in the board. */
export function crackText(s: GameState, p: PlayerState, floor: number, above: number | null): string {
  const lines = above
    ? ["LEVELS {A} AND {F} DO NOT MATCH. ONE OF THEM IS LYING.", "{A} SAYS ONE THING, {F} SAYS ANOTHER.", "WHAT HAPPENED BETWEEN {A} AND {F}?"]
    : ["LEVEL {F} CANNOT EVEN AGREE WITH ITSELF.", "SOMEBODY ON LEVEL {F} IS LYING.", "LEVEL {F}. SAME ROOM, DIFFERENT NUMBERS. TALK."];
  return pick(s, p, lines, (l) => l.replaceAll("{F}", String(floor)).replaceAll("{A}", String(above)));
}

/** Small talk with no claim in it, one list per character. `BotBrain.voice` picks the list. */
const ASIDES: readonly (readonly string[])[] = [
  ["I COUNT PLATES BETTER THAN MOST OF YOU BREATHE.", "WRITE IT DOWN. NUMBERS DO NOT CRY.", "THE BOARD HAS A CRACK IN IT. LOOK THERE.", "SOMEBODY HERE CANNOT SUBTRACT."],
  ["DON'T ALL LOOK AT ME LIKE THAT.", "MY HANDS ALWAYS SHAKE. IT MEANS NOTHING.", "CAN WE JUST NOT THROW ANYBODY? PLEASE?", "I DON'T LIKE HOW QUIET IT IS."],
  ["LOVELY EVENING FOR A FALL.", "THE SOUP WAS COLD. I ASSUME.", "I HAVE HEARD BETTER LIES FROM THE SOUP.", "IF I GO, SOMEBODY WATER MY BUNK."],
  ["SOMEBODY SAY SOMETHING USEFUL.", "ONE OF YOU IS SWEATING AND IT IS NOT THE HEAT.", "THE CABLE IS CREAKING. POINT OR SHUT UP.", "I WILL REMEMBER WHO STAYED QUIET."],
  ["EASY. ONE AT A TIME.", "LET US BE SURE BEFORE WE PUSH ANYONE.", "WE CLIMB TOGETHER OR WE HANG HERE TOGETHER.", "THE LAST ONE WE THREW WAS CRYING. THINK."],
];

export function asideText(s: GameState, p: PlayerState): string {
  const all = ASIDES[(p.brain?.voice ?? 0) % ASIDES.length].filter(
    // No talk of the last one we threw before there was one
    (l) => !l.startsWith("THE LAST ONE") || s.players.some((q) => q.death?.cause === "THROWN")
  );
  return pick(s, p, all);
}
