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

export function claimText(s: GameState, p: PlayerState, c: Claim): string {
  const all = CLAIM_LINES[c.kind];
  const fresh = p.brain ? all.filter((l) => !p.brain!.said.includes(l)) : all;
  const pool = fresh.length ? fresh : all;
  const line = pool[Math.floor(rand(s) * pool.length)];
  p.brain?.said.push(line);
  const target = s.players.find((q) => q.id === c.targetId);
  return line.replaceAll("{T}", target?.name ?? "SOMEBODY").replaceAll("{J}", JOBS[c.job ?? "NONE"].title);
}
