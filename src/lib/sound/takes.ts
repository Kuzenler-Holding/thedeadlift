/**
 * Everything you can hear in the pit, one recipe each. A recipe only says what is struck, torn or
 * breathed; how loud it is, how much shaft it gets and who it belongs to stands next to it.
 */
import { Dice, MOUTH, Tape, follow, level, loop, resize, trim, type Body, type Curve, type Take, type Tract } from "./dsp";

/* ---------- what the pit is made of ---------- */

const BLOCK: Body = [[43, 0.5, 0.5], [66, 0.65, 0.42], [97, 0.75, 0.32], [142, 0.85, 0.25], [211, 0.95, 0.19], [318, 0.95, 0.14], [472, 0.85, 0.1], [705, 0.68, 0.07], [1040, 0.45, 0.046], [1560, 0.22, 0.028], [2230, 0.08, 0.018]];
const SLATE: Body = [[128, 0.65, 0.17], [193, 0.8, 0.13], [292, 0.9, 0.105], [436, 0.85, 0.08], [668, 0.65, 0.056], [990, 0.42, 0.038], [1490, 0.2, 0.024], [2200, 0.07, 0.015]];
const LOCK: Body = [[172, 0.8, 0.8], [263, 1, 0.95], [351, 0.8, 0.75], [478, 0.75, 0.66], [597, 0.6, 0.52], [752, 0.5, 0.42], [903, 0.4, 0.34], [1088, 0.32, 0.26], [1340, 0.22, 0.19], [1660, 0.12, 0.13], [2140, 0.05, 0.08]];
const PLATE: Body = [[523, 0.8, 0.34], [905, 1, 0.42], [1219, 0.8, 0.36], [1484, 0.34, 0.22], [2045, 0.36, 0.2], [2162, 0.24, 0.16], [2790, 0.1, 0.1], [3310, 0.05, 0.07]];
/** An empty tin with nothing on it: all hole, no plate. */
const HOLLOW: Body = [[208, 0.85, 0.24], [322, 1, 0.3], [497, 0.7, 0.22], [741, 0.42, 0.15], [1108, 0.18, 0.1]];
const LINK: Body = [[610, 0.7, 0.05], [1090, 1, 0.06], [1650, 0.55, 0.045], [2310, 0.25, 0.03]];
const FLESH: Body = [[66, 0.55, 0.16], [98, 0.7, 0.12], [147, 0.8, 0.085], [226, 0.75, 0.06], [345, 0.55, 0.042], [520, 0.32, 0.03]];
const KNUCKLE: Body = [[213, 1, 0.055], [398, 0.8, 0.042], [652, 0.45, 0.03], [990, 0.2, 0.02]];
const PEBBLE: Body = [[1130, 1, 0.02], [1790, 0.65, 0.015], [2560, 0.25, 0.011]];
const FORK: Body = [[884, 0.5, 0.2], [1322, 0.8, 0.28], [2240, 0.42, 0.2], [3180, 0.12, 0.12]];
const SWITCH: Body = [[390, 0.8, 0.03], [710, 1, 0.026], [1240, 0.5, 0.018], [1930, 0.2, 0.012]];
/** Beams and guide rails: long, low and loose. */
const GIRDER: Body = [[88, 0.9, 0.5], [131, 1, 0.55], [197, 0.9, 0.45], [274, 0.8, 0.4], [391, 0.62, 0.3], [533, 0.45, 0.24], [716, 0.3, 0.18], [985, 0.18, 0.12], [1420, 0.07, 0.08]];
/** Wrist-thick cable. */
const CABLE: Body = [[212, 0.6, 0.5], [331, 1, 0.55], [462, 0.95, 0.5], [618, 0.85, 0.42], [835, 0.6, 0.34], [1130, 0.4, 0.24], [1540, 0.16, 0.15]];

/** A throat made of cable. What it does to a groan is why people look up. */
const STEEL_THROAT: Tract = [[330, 45, 0.8], [545, 50, 1], [830, 70, 0.75], [1260, 110, 0.36], [1830, 180, 0.12]];

/** A steel pipe, tuned by accident. The pit's only instrument. */
const pipe = (f: number, ring = 1.6): Body => [
  [f * 0.5, 0.22, ring * 0.7], [f, 1, ring], [f * 2.003, 0.2, ring * 0.5], [f * 2.756, 0.46, ring * 0.42], [f * 5.404, 0.15, ring * 0.16],
];

/* ---------- the motif: down, down, down, and one step up that is not enough ---------- */

const A3 = 220;
const F3 = 174.6;
const D3 = 146.8;
const EB3 = 155.6;
const D2 = 73.4;

/* ---------- pieces that return in many sounds ---------- */

function plates(t: Tape, at: number, dur: number, count: number, gain: number): void {
  for (let i = 0; i < count; i++) {
    const u = Math.pow(t.dice.next(), 1.5);
    t.hit(at + u * dur, gain * t.dice.in(0.25, 1) * (1 - 0.7 * u), resize(PLATE, t.dice.in(0.82, 1.28), t.dice.in(0.25, 0.6)), 0.4);
  }
}

/** The pawl over the winch wheel: tooth after tooth. */
function ratchet(t: Tape, at: number, dur: number, rate: Curve, gain: Curve): void {
  let x = 0;
  while (x < dur) {
    const u = x / dur;
    const g = follow(gain, u) * t.dice.in(0.7, 1.1);
    t.hit(at + x, g, resize(LINK, 0.62, 1.1), 0.5);
    t.hit(at + x, g * 0.5, resize(LOCK, 0.9, 0.16), 1.4);
    t.hit(at + x + 0.034, g * 0.35, resize(LINK, 0.8, 0.8), 0.5);
    x += t.dice.near(1 / follow(rate, u), 0.05);
  }
}

function impact(t: Tape, at: number, gain: number, floor: Body = SLATE): void {
  t.hit(at, gain, FLESH, 4);
  t.hit(at + 0.004, gain * 0.45, floor, 3);
  t.burst(at, 0.09, gain * 0.7, 900, 240);
  t.noise(at, 0.03, gain * 0.4, { f: 980, q: 0.8, amp: [[0, 0], [0.1, 1], [1, 0]] });
}

/** A second tape with the same sizes and other accidents, for the other ear. */
function both(sec: number, dice: Dice, make: (t: Tape) => void, middle?: Tape): Take {
  const l = new Tape(sec, dice);
  const r = new Tape(sec, dice);
  make(l);
  make(r);
  if (middle) {
    l.add(middle);
    r.add(middle);
  }
  return [l.d, r.d];
}

const one = (sec: number, dice: Dice, make: (t: Tape) => void): Take => {
  const t = new Tape(sec, dice);
  make(t);
  return trim([t.d]);
};

function grunt(t: Tape, at: number, dur: number, gain: number, pitch: number): void {
  t.voice(at, dur, gain, {
    f0: [[0, pitch * 0.9], [0.18, pitch * 1.16], [1, pitch * 0.72]],
    amp: [[0, 0], [0.08, 1], [0.35, 0.7], [1, 0]],
    air: 0.35, rough: [[0, 0.5], [1, 0.25]], from: MOUTH.UH, to: MOUTH.MM, head: t.dice.in(0.94, 1.08),
  });
}

/** Nobody can tell who it is: another throat every time. */
function yell(t: Tape, at: number, dur: number, gain: number, top: number, amp: Curve): void {
  const { dice } = t;
  t.voice(at, dur, gain, {
    f0: [[0, top * 0.66], [0.05, top], [0.2, top * dice.in(1.02, 1.1)], [0.42, top * dice.in(0.93, 1)], [0.7, top * 0.82], [1, top * 0.6]],
    amp, air: [[0, 0.2], [1, 0.45]], rough: [[0, 0.35], [0.3, 0.85], [1, 0.6]],
    from: MOUTH.AH, to: MOUTH.OH, head: dice.in(1, 1.14), vibrato: [dice.in(5, 7), 0.018],
  });
}

function hum(t: Tape, at: number, dur: number, gain: number, f: number, amp: Curve): void {
  t.voice(at, dur, gain, {
    f0: [[0, f * 0.985], [0.06, f], [1, f * t.dice.in(0.994, 1.003)]], amp, air: 0.06, rough: 0.06,
    from: MOUTH.MM, to: MOUTH.OH, head: t.dice.in(0.92, 1.06), vibrato: [t.dice.in(4.2, 5.4), 0.006],
  });
}

function crowdGasp(t: Tape, at: number, count: number, gain: number, dur = 0.36): void {
  for (let i = 0; i < count; i++) {
    const { dice } = t;
    t.breath(at + dice.in(0, 0.09), dur * dice.in(0.75, 1.1), gain * dice.in(0.4, 1), true, { head: dice.in(0.86, 1.16) });
  }
}

/* ---------- the list ---------- */

/** WORLD: the building. PEOPLE: bodies and throats. BED: what never quite stops. HANDS: your own buttons. */
export type Group = "WORLD" | "PEOPLE" | "BED" | "HANDS";

export interface Recipe {
  group: Group;
  /** How many versions exist. The same one never plays twice in a row. */
  takes: number;
  /** Loudest 0.2 s, in dB below full scale, as heard by an ear. */
  db: number;
  /** How much goes into the concrete around you, and into the shaft. */
  room: number;
  shaft: number;
  /** Seamless, runs until somebody stops it. */
  loops?: boolean;
  make: (dice: Dice, take: number) => Take;
}

const recipe = (r: Recipe): Recipe => r;

export const TAKES = {
  /* ---- the slab ---- */

  /** Six seconds of something heavy on rails, getting closer. Ends the moment it arrives. */
  slabTravel: recipe({
    group: "WORLD", takes: 2, db: -26, room: 0.15, shaft: 0.5,
    make: (dice) => both(6, dice, (t) => {
      t.rub(0, 6, 1, { rate: [[0, 21], [0.6, 27], [0.92, 31], [1, 17]], load: [[0, 0.08], [0.5, 0.35], [0.95, 1], [1, 0.5]], rough: 0.85, body: resize(BLOCK, 1.7, 0.7), hiss: 0.12 });
      t.rub(0.4, 5.4, 0.5, { rate: [[0, 60], [0.4, 84], [0.55, 71], [1, 96]], load: [[0, 0], [0.3, 0.5], [0.42, 0.1], [0.7, 0.9], [0.78, 0.2], [1, 0.7]], rough: 0.5, body: GIRDER });
      ratchet(t, 0.05, 5.85, [[0, 3.6], [0.85, 4.1], [1, 2.6]], [[0, 0.2], [0.5, 0.5], [1, 1.5]]);
      t.noise(0, 6, 0.9, { kind: "low", f: [[0, 90], [1, 260]], amp: [[0, 0.1], [0.6, 0.35], [1, 1]] });
      t.muffle([[0, 420], [0.5, 700], [0.85, 1500], [1, 2300]]);
      t.shape([[0, 0], [0.12, 0.45], [0.97, 1], [1, 0.3]]);
    }),
  }),

  /** Two tons of concrete find their lock, and every plate on it jumps. */
  slabArrive: recipe({
    group: "WORLD", takes: 3, db: -16.5, room: 0.35, shaft: 0.4,
    make: (dice) => {
      const mid = new Tape(2.6, dice);
      mid.thump(0.012, 0.6, 1.1, 96, 37);
      mid.hit(0.012, 1.5, BLOCK, 1.1);
      mid.hit(0.012, 0.6, resize(SLATE, 1.5, 1.4), 0.5);
      mid.burst(0.012, 0.2, 1.4, 2000, 220);
      mid.hit(0.07, 0.62, resize(LOCK, dice.in(0.94, 1.05)), 0.9);
      mid.hit(0.215, 0.4, resize(LOCK, dice.in(0.78, 0.86), 0.8), 1.2);
      mid.hit(0.215, 0.35, BLOCK, 3);
      const take = both(2.6, dice, (t) => {
        plates(t, 0.02, 0.75, 17, 0.6);
        for (let i = 0; i < 6; i++) t.hit(0.12 + i * dice.in(0.06, 0.13), 0.32 * (1 - i / 8), resize(LINK, dice.in(0.6, 0.9), 1.4), 0.6);
        t.crumbs(0.03, 1.5, 80, 0.36, [450, 2400], [4, 14]);
        t.noise(0.02, 1.1, 0.3, { f: [[0, 900], [1, 380]], q: 0.6, amp: [[0, 0], [0.06, 1], [0.3, 0.4], [1, 0]] });
      }, mid);
      return trim(take);
    },
  }),

  /** The lock lets go, the chain takes the weight, and it is somebody else's turn to eat. */
  slabLeave: recipe({
    group: "WORLD", takes: 2, db: -22.5, room: 0.25, shaft: 0.45,
    make: (dice) => {
      const mid = new Tape(3, dice);
      mid.hit(0.008, 0.7, resize(LOCK, 1.18, 0.5), 0.8);
      mid.hit(0.16, 0.6, BLOCK, 3.5);
      mid.thump(0.16, 0.35, 0.5, 78, 41);
      const down = new Tape(3, dice);
      down.rub(0.2, 2.7, 1, { rate: [[0, 16], [0.2, 30], [1, 24]], load: [[0, 0], [0.1, 1], [0.5, 0.5], [1, 0]], rough: 0.85, body: resize(BLOCK, 1.6, 0.7), hiss: 0.12 });
      ratchet(down, 0.3, 2.5, [[0, 3.4], [0.2, 4.6], [1, 4.2]], [[0, 0.9], [0.5, 0.5], [1, 0.08]]);
      down.muffle([[0, 2400], [0.35, 1300], [1, 320]]);
      mid.add(down);
      return trim(both(3, dice, (t) => {
        plates(t, 0.16, 0.4, 5, 0.12);
        t.crumbs(0.18, 1.6, 26, 0.09, [500, 2200], [4, 12]);
      }, mid));
    },
  }),

  /** Six steel leaves come up on their hinges and fall into line. */
  leaves: recipe({
    group: "WORLD", takes: 2, db: -20, room: 0.35, shaft: 0.4,
    make: (dice) => {
      const mid = new Tape(1.6, dice);
      mid.rub(0, 0.3, 0.7, { rate: [[0, 40], [1, 95]], load: [[0, 0.2], [0.8, 1], [1, 0]], rough: 0.7, body: GIRDER });
      mid.thump(0.3, 0.3, 0.6, 104, 48);
      return trim(both(1.6, dice, (t) => {
        for (let i = 0; i < 6; i++) t.hit(0.26 + i * dice.in(0.018, 0.034), 0.5, resize(LOCK, dice.in(0.62, 0.9), 0.9), 0.9);
        plates(t, 0.3, 0.35, 8, 0.3);
      }, mid));
    },
  }),

  /** Somebody jumps on, and the steel says so. */
  jumpOn: recipe({
    group: "PEOPLE", takes: 4, db: -27, room: 0.3, shaft: 0.2,
    make: (dice) => one(0.9, dice, (t) => {
      const deck = resize(LOCK, dice.in(0.55, 0.68), 0.5);
      t.thump(0.004, 0.16, 0.6, 128, 58);
      t.hit(0.004, 0.6, deck, 1.8);
      t.hit(dice.in(0.05, 0.08), 0.34, deck, 1.8);
      t.hit(0.006, 0.5, resize(FLESH, 1.4, 0.6), 4);
      t.noise(0.004, 0.09, 0.4, { f: [[0, 760], [1, 360]], q: 0.7, amp: [[0, 0], [0.12, 1], [1, 0]] });
    }),
  }),

  /* ---- food ---- */

  /** Closed mouth, bad manners. */
  chew: recipe({
    group: "PEOPLE", takes: 4, db: -33, room: 0.22, shaft: 0.03,
    make: (dice) => one(1.75, dice, (t) => {
      t.hit(0.02, 0.09, resize(FORK, 0.9, 0.35), 0.5);
      t.rub(0.03, 0.12, 0.12, { rate: [[0, 260], [1, 420]], load: [[0, 0], [0.4, 1], [1, 0]], rough: 0.7, body: resize(PLATE, 1, 0.2) });
      let at = 0.2;
      while (at < 1.55) {
        const len = dice.in(0.09, 0.14);
        t.crumbs(at, len * 0.7, 26, 0.5, [320, 1500], [4, 11], 1.2);
        t.noise(at + 0.02, len, 0.95, { f: [[0, 380], [0.4, dice.in(780, 1050)], [1, 430]], q: 2.2, amp: [[0, 0], [0.3, 1], [0.6, 0.5], [1, 0]], flap: [34, 0.8] });
        t.hit(at, 0.25, resize(FLESH, 1.9, 0.7), 3);
        if (dice.next() < 0.45) t.bubble(at + len + 0.02, 0.16, dice.in(420, 760), 0.03);
        at += dice.in(0.21, 0.31);
      }
      t.muffle(2100).thin(110);
    }),
  }),

  /** One plate gone: a swallow, and tin on concrete. */
  ate: recipe({
    group: "PEOPLE", takes: 3, db: -29, room: 0.3, shaft: 0.08,
    make: (dice) => one(1.05, dice, (t) => {
      gulp(t, 0.01, 0.8);
      const at = dice.in(0.27, 0.33);
      t.hit(at, 0.34, resize(PLATE, dice.in(0.88, 1.02), 0.6), 0.6);
      t.hit(at, 0.3, SLATE, 1.2);
      t.hit(at + 0.075, 0.13, resize(PLATE, 0.96, 0.7), 0.5);
      t.rub(at + 0.08, 0.13, 0.16, { rate: 190, load: [[0, 1], [1, 0]], rough: 0.9, body: resize(SLATE, 1.7, 0.6), hiss: 0.2 });
      t.breath(0.5, 0.5, 0.2, false);
    }),
  }),

  /** Tin on tin. A plate that lands on another plate, and the whole cell looks up. */
  ateSecond: recipe({
    group: "PEOPLE", takes: 2, db: -22.5, room: 0.45, shaft: 0.35,
    make: (dice) => one(2.5, dice, (t) => {
      t.noise(0, 0.2, 0.8, { f: [[0, 560], [1, 1300]], q: 1.6, amp: [[0, 0], [0.5, 1], [1, 0]], flap: [30, 0.9] });
      gulp(t, 0.17, 1.1);
      const at = 0.4;
      const under = resize(PLATE, 0.9, 3.1);
      const top = resize(PLATE, 1.07, 2.4);
      t.hit(at, 0.75, under, 0.35);
      t.hit(at + 0.003, 0.6, top, 0.35);
      for (const [dt, g] of [[0.085, 0.4], [0.143, 0.26], [0.182, 0.17], [0.209, 0.11], [0.228, 0.07]]) t.hit(at + dt, g, dice.next() < 0.5 ? under : top, 0.4);
      t.hit(at, 0.4, SLATE, 1.5);
    }),
  }),

  /** The fork goes through nothing. For the one who was cheated, and nobody else. */
  hollow: recipe({
    group: "PEOPLE", takes: 2, db: -23, room: 0.25, shaft: 0.3,
    make: (dice) => one(2.3, dice, (t) => {
      const tin = resize(HOLLOW, dice.in(0.95, 1.06));
      t.hit(0.006, 1, tin, 0.45);
      t.hit(0.006, 0.12, FORK, 0.4);
      t.hit(0.19, 0.55, resize(tin, 1.012), 0.8);
      t.rub(0.34, 0.42, 0.42, { rate: [[0, 130], [0.6, 74], [1, 48]], load: [[0, 0], [0.2, 1], [1, 0]], rough: 0.6, body: resize(HOLLOW, 1.4, 0.6), hiss: 0.1 });
      t.thump(0.8, 1.1, 0.5, 71, 44);
      t.breath(0.86, 0.75, 0.32, false, { head: 0.92 });
    }),
  }),

  /** It comes back up. */
  sick: recipe({
    group: "PEOPLE", takes: 2, db: -23.5, room: 0.4, shaft: 0.12,
    make: (dice) => one(2.6, dice, (t) => {
      const f = dice.in(108, 138);
      t.breath(0, 0.16, 0.3, true);
      t.voice(0.12, 0.42, 0.9, { f0: [[0, f * 0.9], [0.3, f * 1.25], [1, f * 0.62]], amp: [[0, 0], [0.12, 0.8], [0.6, 1], [1, 0]], air: 0.5, rough: 1, from: MOUTH.UH, to: MOUTH.OH, head: 0.93 });
      const splash = (at: number, len: number, g: number) => {
        t.noise(at, len, g * 0.95, { f: [[0, 1500], [0.2, 900], [1, 420]], q: 0.6, amp: [[0, 0], [0.06, 1], [0.35, 0.55], [1, 0]], flap: [42, 0.7] });
        t.burst(at, 0.16, g * 0.7, 700, 160);
        for (let i = 0; i < 34 * g; i++) t.bubble(at + dice.next() * len * 1.1, g * dice.in(0.1, 0.42), dice.in(260, 980), dice.in(0.012, 0.045));
      };
      splash(0.5, 0.55, 1);
      t.voice(1.02, 0.3, 0.6, { f0: [[0, f], [0.3, f * 1.1], [1, f * 0.6]], amp: [[0, 0], [0.2, 1], [1, 0]], air: 0.6, rough: 1, from: MOUTH.EH, to: MOUTH.UH, head: 0.95 });
      splash(1.24, 0.3, 0.45);
      for (let i = 0; i < 4; i++) t.bubble(1.65 + i * dice.in(0.13, 0.22), 0.13 * (1 - i * 0.18), dice.in(480, 900), 0.05);
      t.breath(1.72, 0.7, 0.24, false, { teeth: 0.1 });
    }),
  }),

  /* ---- bodies ---- */

  /** A rag shoe on wet concrete. */
  step: recipe({
    group: "PEOPLE", takes: 6, db: -38.5, room: 0.2, shaft: 0.02,
    make: (dice) => one(0.3, dice, (t) => {
      t.hit(0.004, 0.55, resize(FLESH, dice.in(1.35, 1.7), 0.6), 5);
      t.hit(0.004, 0.16, SLATE, 3);
      t.noise(0.004, 0.07, 0.6, { f: [[0, 760], [1, 380]], q: 0.7, amp: [[0, 0], [0.12, 1], [0.4, 0.35], [1, 0]] });
      t.noise(dice.in(0.06, 0.085), 0.08, 0.26, { f: [[0, 620], [1, 1150]], q: 0.9, amp: [[0, 0], [0.4, 1], [1, 0]], flap: [60, 0.6] });
      t.crumbs(0.01, 0.13, 9, 0.12, [800, 2400], [3, 8]);
    }),
  }),

  /** An empty tin, kicked. */
  tin: recipe({
    group: "PEOPLE", takes: 5, db: -29, room: 0.4, shaft: 0.06,
    make: (dice) => one(0.7, dice, (t) => {
      const can = resize(PLATE, dice.in(1.25, 1.6), 0.34);
      t.hit(0.004, 0.9, can, 1.1);
      t.hit(0.004, 0.2, SLATE, 2);
      for (let i = 0, at = dice.in(0.09, 0.13); i < 4; i++, at += dice.in(0.07, 0.12) * (1 - i * 0.12)) t.hit(at, 0.34 * 0.6 ** i, resize(PLATE, dice.in(1.2, 1.75), 0.24), 0.7);
      t.rub(0.05, 0.4, 0.09, { rate: [[0, 210], [1, 70]], load: [[0, 0], [0.2, 1], [1, 0]], rough: 0.9, body: resize(PLATE, 1.4, 0.2) });
    }),
  }),

  /** And down the shaft with it: every wall on the way, further and further off. */
  tinDown: recipe({
    group: "PEOPLE", takes: 3, db: -30, room: 0.2, shaft: 0.75,
    make: (dice) => one(3.4, dice, (t) => {
      let at = 0.34;
      for (let i = 0; i < 7; i++) {
        t.hit(at, 0.9 * 0.72 ** i, resize(PLATE, dice.in(1.1, 1.6) * (1 - i * 0.045), 0.5), 0.9);
        t.hit(at + dice.in(0.03, 0.06), 0.3 * 0.72 ** i, resize(PLATE, dice.in(1.3, 1.7), 0.3), 0.6);
        at += dice.in(0.26, 0.44) * (1 - i * 0.04);
      }
    }),
  }),

  /** The same shoe on the deck of the lift. */
  stepSteel: recipe({
    group: "PEOPLE", takes: 5, db: -38, room: 0.3, shaft: 0.08,
    make: (dice) => one(0.5, dice, (t) => {
      const deck = resize(LOCK, dice.in(0.92, 1.05), 0.22);
      t.hit(0.004, 0.5, resize(FLESH, 1.5, 0.6), 5);
      t.hit(0.004, 0.3, deck, 1.6);
      t.hit(dice.in(0.07, 0.1), 0.11, deck, 1.6);
      t.noise(0.004, 0.06, 0.4, { f: [[0, 700], [1, 420]], q: 0.8, amp: [[0, 0], [0.12, 1], [1, 0]] });
      if (dice.next() < 0.6) t.hit(dice.in(0.03, 0.12), 0.03, resize(LINK, 1.1, 1.3), 0.4);
    }),
  }),

  /** Two palms in somebody's chest. */
  shove: recipe({
    group: "PEOPLE", takes: 4, db: -21.5, room: 0.35, shaft: 0.12,
    make: (dice) => one(1, dice, (t) => {
      t.noise(0, 0.12, 0.6, { f: [[0, 420], [0.7, 1250], [1, 800]], q: 0.8, amp: [[0, 0], [0.7, 1], [1, 0]], flap: [50, 0.5] });
      const at = 0.055;
      t.thump(at, 0.2, 0.7, 150, 62);
      impact(t, at, 1);
      impact(t, at + dice.in(0.012, 0.022), 0.6);
      grunt(t, at + 0.012, dice.in(0.2, 0.28), 0.8, dice.in(118, 172));
      for (let i = 0; i < 3; i++) {
        const s = 0.24 + i * dice.in(0.13, 0.17);
        t.noise(s, 0.1, 0.45 * (1 - i * 0.22), { f: [[0, 900], [1, 460]], q: 0.8, amp: [[0, 0], [0.25, 1], [1, 0]], flap: [70, 0.7] });
        t.hit(s, 0.2 * (1 - i * 0.25), resize(FLESH, 1.5, 0.6), 5);
      }
      t.crumbs(0.2, 0.5, 16, 0.08, [700, 2300], [3, 9]);
    }),
  }),

  /** Over the edge, one level down. You hear them leave. */
  fallAway: recipe({
    group: "PEOPLE", takes: 3, db: -23.5, room: 0.2, shaft: 0.5,
    make: (dice) => one(1.7, dice, (t) => {
      yell(t, 0.01, 0.62, 0.85, dice.in(330, 440), [[0, 0], [0.07, 1], [0.55, 0.7], [1, 0]]);
      t.noise(0, 0.72, 0.7, { f: [[0, 520], [0.3, 1000], [1, 300]], q: 0.9, amp: [[0, 0], [0.2, 1], [0.8, 0.5], [1, 0]], flap: [22, 0.75] });
      t.muffle([[0, 3000], [0.18, 2400], [0.42, 620], [1, 520]]);
      const land = new Tape(0.9, dice);
      land.thump(0, 0.3, 0.8, 110, 48);
      impact(land, 0, 1.1);
      grunt(land, 0.03, 0.2, 0.3, 120);
      land.crumbs(0.02, 0.6, 20, 0.12, [500, 1700], [4, 10]);
      land.muffle(720);
      t.add(land, 0.72);
    }),
  }),

  /** Somebody drops into your cell from above. */
  fallIn: recipe({
    group: "PEOPLE", takes: 2, db: -18.5, room: 0.45, shaft: 0.2,
    make: (dice) => one(1.7, dice, (t) => {
      t.noise(0, 0.17, 0.4, { f: [[0, 300], [1, 1200]], q: 0.8, amp: [[0, 0], [0.9, 1], [1, 0]], flap: [24, 0.6] });
      const at = 0.15;
      t.thump(at, 0.34, 1, 128, 46);
      impact(t, at, 1.3, BLOCK);
      impact(t, at + dice.in(0.05, 0.08), 0.5);
      t.voice(at + 0.03, 0.22, 0.5, { f0: [[0, 170], [1, 105]], amp: [[0, 0], [0.06, 1], [1, 0]], air: 0.9, rough: 0.7, from: MOUTH.UH });
      t.crumbs(at, 0.9, 40, 0.16, [500, 2400], [4, 12]);
      t.voice(0.82, 0.55, 0.2, { f0: [[0, 112], [0.4, 128], [1, 88]], amp: [[0, 0], [0.25, 1], [1, 0]], air: 0.5, rough: 0.6, from: MOUTH.MM, to: MOUTH.UH });
    }),
  }),

  /** You are the one falling. Air, then floor. */
  fallMe: recipe({
    group: "PEOPLE", takes: 2, db: -16, room: 0.3, shaft: 0.35,
    make: (dice) => one(1.9, dice, (t) => {
      t.breath(0, 0.2, 0.6, true);
      t.noise(0.04, 0.6, 0.7, { f: [[0, 260], [0.9, 1050], [1, 900]], q: 0.6, amp: [[0, 0], [0.92, 1], [1, 0]], flap: [[[0, 14], [1, 34]], 0.6] });
      const at = 0.62;
      t.thump(at, 0.5, 1.3, 120, 38);
      impact(t, at, 1.5, BLOCK);
      t.voice(at + 0.02, 0.24, 0.9, { f0: [[0, 180], [1, 100]], amp: [[0, 0], [0.06, 1], [1, 0]], air: 0.9, rough: 0.8, from: MOUTH.UH });
      t.crumbs(at, 0.9, 30, 0.14, [500, 2100], [4, 12]);
      t.breath(1.2, 0.5, 0.3, true);
    }),
  }),

  /** You, all the way down. It ends before it is over. */
  dieMe: recipe({
    group: "PEOPLE", takes: 1, db: -15, room: 0.05, shaft: 0.25,
    make: (dice) => both(3.4, dice, (t) => {
      t.breath(0, 0.24, 0.7, true);
      t.noise(0.05, 1.85, 0.9, { f: [[0, 240], [0.95, 900], [1, 900]], q: 0.7, amp: [[0, 0], [0.5, 0.35], [1, 1]], flap: [[[0, 10], [1, 38]], 0.65] });
      t.noise(0.05, 1.85, 0.9, { kind: "low", f: [[0, 80], [1, 210]], amp: [[0, 0], [1, 1]] });
      t.hit(1.9, 1.6, FLESH, 6);
      t.thump(1.9, 1.3, 1.1, 66, 33);
      // What is left is your own ears
      t.whistle(2, 1.35, 0.035, 1840, [[0, 0], [0.1, 1], [1, 0]]);
    }),
  }),

  /** By the fingertips over the edge. Five seconds, and every one is worse than the last. */
  hang: recipe({
    group: "PEOPLE", takes: 3, db: -25, room: 0.3, shaft: 0.32,
    make: (dice) => one(5.3, dice, (t) => {
      const total = 5;
      // Nails and skin on concrete, slipping a little further each time
      let at = 0.02;
      while (at < total) {
        const u = at / total;
        const len = dice.in(0.09, 0.2) + 0.06 * u;
        t.rub(at, len, 0.42 + 0.3 * u, { rate: [[0, dice.in(170, 260)], [1, dice.in(300, 430) + 90 * u]], load: [[0, 0], [0.25, 1], [0.8, 0.8], [1, 0]], rough: 0.95, body: [[430, 0.7, 0.03], [690, 1, 0.028], [1180, 0.8, 0.02], [1720, 0.4, 0.014], [2380, 0.12, 0.01]], hiss: 0.28 });
        if (dice.next() < 0.4 + u * 0.4) t.hit(at, 0.1 + 0.12 * u, resize(FLESH, 2.1, 0.5), 4);
        at += len + (0.52 - 0.4 * u) * dice.in(0.5, 1.15);
      }
      for (let i = 0; i < 5; i++) t.crumbs(i, 0.95, 5 + i * 6, 0.05 + i * 0.016, [700, 2500], [4, 12], 1);
      // Breath through the teeth, shorter and shorter, with more and more voice in it
      const pitch = dice.in(135, 195);
      at = 0.1;
      let inward = true;
      while (at < total) {
        const u = at / total;
        const len = (inward ? 0.34 : 0.46) - 0.19 * u;
        t.breath(at, len, 0.34 + 0.36 * u, inward, { teeth: 0.06, head: 1.02 });
        if (!inward) {
          t.voice(at, len * 0.95, 0.08 + 0.6 * u * u, {
            f0: [[0, pitch * (0.95 + 0.3 * u)], [0.5, pitch * (1.1 + 0.75 * u)], [1, pitch * (0.9 + 0.35 * u)]],
            amp: [[0, 0], [0.15, 1], [0.7, 0.8], [1, 0]], air: 0.4, rough: 0.35 + 0.5 * u,
            from: u > 0.6 ? MOUTH.EH : MOUTH.MM, to: u > 0.6 ? MOUTH.AH : MOUTH.UH,
          });
        }
        at += len + 0.09 - 0.07 * u;
        inward = !inward;
      }
      t.thin(190);
      t.shape([[0, 0.6], [0.5, 0.75], [0.93, 1], [0.955, 1], [1, 0]]);
    }),
  }),

  /** A hand finds a hand. */
  pull: recipe({
    group: "PEOPLE", takes: 2, db: -23.5, room: 0.35, shaft: 0.1,
    make: (dice) => one(2, dice, (t) => {
      t.noise(0.004, 0.035, 0.7, { f: 860, q: 0.8, amp: [[0, 0], [0.06, 1], [1, 0]] });
      t.hit(0.004, 0.6, resize(FLESH, 1.7, 0.7), 2.5);
      heave(t, 0.1, 0.72, dice.in(112, 150));
      t.noise(0.16, 0.66, 0.5, { f: [[0, 500], [0.6, 950], [1, 620]], q: 0.7, amp: [[0, 0], [0.4, 1], [1, 0.2]], flap: [30, 0.8] });
      t.rub(0.18, 0.6, 0.34, { rate: [[0, 60], [1, 110]], load: [[0, 0], [0.5, 1], [1, 0]], rough: 0.95, body: resize(SLATE, 1.5, 0.5), hiss: 0.3 });
      impact(t, 0.86, 0.75);
      impact(t, 0.97, 0.35);
      t.crumbs(0.2, 1, 26, 0.09, [600, 2300], [4, 10]);
      t.breath(1.02, 0.42, 0.45, false);
      t.breath(1.2, 0.6, 0.32, false, { head: 1.1 });
    }),
  }),

  /** Nobody came. Elbows, knees, floor. */
  climbOut: recipe({
    group: "PEOPLE", takes: 2, db: -25.5, room: 0.35, shaft: 0.14,
    make: (dice) => one(2.2, dice, (t) => {
      heave(t, 0.02, 0.62, dice.in(120, 160));
      for (const at of [0.05, 0.34, 0.62]) {
        t.rub(at, 0.2, 0.5, { rate: [[0, 90], [1, 170]], load: [[0, 0], [0.3, 1], [1, 0]], rough: 1, body: resize(SLATE, 1.5, 0.5), hiss: 0.35 });
        t.hit(at + 0.17, 0.35, resize(FLESH, 1.5, 0.6), 5);
      }
      t.noise(0.5, 0.5, 0.4, { f: [[0, 520], [1, 820]], q: 0.7, amp: [[0, 0], [0.5, 1], [1, 0]], flap: [26, 0.8] });
      impact(t, 0.98, 0.7);
      t.breath(1.1, 0.4, 0.5, false);
      t.breath(1.5, 0.22, 0.36, true);
      t.breath(1.72, 0.45, 0.42, false);
    }),
  }),

  /** Somewhere in the shaft, somebody. No name. */
  scream: recipe({
    group: "PEOPLE", takes: 4, db: -25.5, room: 0, shaft: 1.1,
    make: (dice) => one(3.4, dice, (t) => {
      yell(t, 0.02, 2.05, 1, dice.in(370, 620), [[0, 0], [0.03, 1], [0.35, 0.8], [0.6, 0.4], [0.85, 0.12], [1, 0]]);
      t.muffle([[0, 1700], [0.2, 1250], [0.6, 480], [1, 400]]);
      t.add(farThud(dice), 2.2, 0.5);
    }),
  }),

  /* ---- the lift, evening ---- */

  /** Chalk on concrete. Short strokes, an oath each. */
  chalk: recipe({
    group: "PEOPLE", takes: 5, db: -32, room: 0.35, shaft: 0.05,
    make: (dice) => one(0.95, dice, (t) => {
      let at = 0.01;
      const strokes = 2 + Math.floor(dice.next() * 2.99);
      for (let i = 0; i < strokes; i++) {
        const len = dice.in(0.09, 0.2);
        const f = dice.in(1250, 1750);
        t.hit(at, 0.22, [[640, 1, 0.012], [1180, 0.8, 0.01], [1900, 0.4, 0.007]], 0.3);
        t.noise(at, len, 0.9, { f: [[0, f * 0.8], [0.45, f * dice.in(1.1, 1.3)], [1, f * 0.75]], q: 1.7, amp: [[0, 0.25], [0.4, 1], [0.85, 0.7], [1, 0]], flap: [115, 0.85] });
        t.rub(at, len, 0.16, { rate: [[0, 120], [0.5, 210], [1, 130]], load: [[0, 0.3], [0.5, 1], [1, 0]], rough: 0.8, body: resize(SLATE, 2.1, 0.4), hiss: 0.1 });
        at += len + dice.in(0.05, 0.11);
      }
      t.crumbs(0.02, at, 14, 0.06, [900, 2600], [3, 7], 1);
      t.thin(260);
    }),
  }),

  /** One row of the board turns over: a slab of concrete on a hinge. */
  slate: recipe({
    group: "WORLD", takes: 5, db: -22.5, room: 0.4, shaft: 0.16,
    make: (dice) => one(0.7, dice, (t) => {
      const s = dice.in(0.86, 1.1);
      t.rub(0, 0.06, 0.4, { rate: 95, load: [[0, 0.2], [1, 1]], rough: 0.8, body: resize(SLATE, 1.4, 0.6), hiss: 0.3 });
      t.hit(0.05, 1, resize(SLATE, s * 1.12), 0.8);
      t.thump(0.05, 0.17, 0.5, 130, 66);
      t.hit(0.05, 0.6, resize(SLATE, s * 1.9), 0.4);
      t.burst(0.05, 0.08, 1.5, 1900, 350);
      t.crumbs(0.06, 0.4, 14, 0.12, [600, 2300], [4, 10]);
    }),
  }),

  /** Two stories that do not meet: the wall gives. */
  crack: recipe({
    group: "WORLD", takes: 4, db: -19.5, room: 0.45, shaft: 0.34,
    make: (dice) => one(1.3, dice, (t) => {
      let at = 0.006;
      const snaps = 4 + Math.floor(dice.next() * 3);
      for (let i = 0; i < snaps; i++) {
        const g = i === 0 ? 1 : dice.in(0.3, 0.75);
        t.hit(at, g, resize(SLATE, dice.in(1.5, 2.5), 0.55), 0.18);
        t.burst(at, 0.035, g * 0.8, 2600, 700);
        at += dice.in(0.009, 0.04);
      }
      t.hit(0.006, 0.6, BLOCK, 2);
      t.thump(0.01, 0.24, 0.45, 104, 52);
      // It runs on through the concrete
      t.rub(0.05, 0.32, 0.6, { rate: [[0, 190], [1, 42]], load: [[0, 1], [1, 0]], rough: 1, body: resize(SLATE, 1.3, 0.6), hiss: 0.15 });
      t.crumbs(0.06, 1, 44, 0.3, [450, 2200], [4, 13]);
    }),
  }),

  /** The cables take the weight and settle. It holds. */
  loadHolds: recipe({
    group: "WORLD", takes: 2, db: -29, room: 0.25, shaft: 0.5,
    make: (dice) => one(3.2, dice, (t) => {
      t.rub(0.02, 0.3, 0.5, { rate: [[0, 46], [1, 21]], load: [[0, 0.4], [0.3, 1], [1, 0]], rough: 0.7, body: GIRDER });
      t.hit(0.3, 0.5, resize(LOCK, 0.72, 0.8), 2.2);
      t.sing(0.24, 2.9, 1, { f0: [[0, D2 * 0.985], [0.15, D2]], amp: [[0, 0], [0.1, 1], [0.35, 0.55], [1, 0]], partials: 13, damp: 0.35, tilt: 0.4, stretch: 0.0009, wander: 0.5, beat: 0.0016 });
      t.hit(0.62, 0.22, resize(LOCK, 0.95, 0.4), 1.8);
    }),
  }),

  /** Steel bending a little further than it likes to. */
  loadHeavy: recipe({
    group: "WORLD", takes: 2, db: -27.5, room: 0.25, shaft: 0.55,
    make: (dice) => one(3.4, dice, (t) => {
      t.thump(0.01, 0.5, 0.5, 72, 40);
      t.hit(0.01, 0.35, resize(LOCK, 0.6, 0.7), 2.4);
      t.rub(0.1, 2.5, 1.1, { rate: [[0, 24], [0.25, 41], [0.45, 58], [0.62, 49], [0.8, 67], [1, 30]], load: [[0, 0.2], [0.3, 1], [0.48, 0.55], [0.7, 1], [1, 0]], rough: 0.32, body: GIRDER, hiss: 0.02 });
      t.rub(0.5, 1.9, 0.95, { rate: [[0, 98], [0.4, 141], [0.7, 118], [1, 74]], load: [[0, 0], [0.4, 1], [0.6, 0.3], [0.8, 0.8], [1, 0]], rough: 0.2, body: CABLE });
      t.voice(0.35, 2.1, 1.2, { f0: [[0, 52], [0.25, 74], [0.45, 91], [0.6, 80], [0.82, 104], [1, 58]], amp: [[0, 0], [0.3, 1], [0.5, 0.5], [0.8, 1], [1, 0]], air: 0.05, rough: 0.45, from: STEEL_THROAT });
      t.sing(0.1, 3, 0.25, { f0: [[0, D2], [0.6, D2 * 1.035], [1, D2 * 1.01]], amp: [[0, 0], [0.4, 1], [1, 0]], partials: 7, tilt: 0.9, stretch: 0.0012, wander: 0.8, beat: 0.007 });
      t.crumbs(0.4, 2, 18, 0.07, [500, 1800], [4, 11], 1);
    }),
  }),

  /** It screams. Strands go, and everybody looks up. */
  loadCrushing: recipe({
    group: "WORLD", takes: 2, db: -20, room: 0.3, shaft: 0.6,
    make: (dice) => {
      const mid = new Tape(4.2, dice);
      mid.thump(0.01, 0.8, 0.9, 82, 34);
      mid.hit(0.01, 0.7, resize(LOCK, 0.52, 1), 2);
      mid.rub(0.05, 3.3, 1.3, { rate: [[0, 26], [0.3, 52], [0.55, 88], [0.8, 71], [1, 28]], load: [[0, 0.4], [0.35, 1], [0.8, 0.9], [1, 0]], rough: 0.35, body: GIRDER });
      // The scream itself: slip so fast that it turns into a note, and the note bends
      mid.voice(0.5, 2.7, 1.5, {
        f0: [[0, 128], [0.2, 236], [0.34, 318], [0.44, 284], [0.62, 352], [0.7, 402], [0.84, 338], [1, 150]],
        amp: [[0, 0], [0.2, 0.55], [0.38, 1], [0.48, 0.6], [0.68, 1], [0.86, 0.7], [1, 0]], air: 0.12, rough: [[0, 0.4], [0.6, 0.72], [1, 0.5]], from: STEEL_THROAT, to: STEEL_THROAT, head: 1.06,
      });
      mid.rub(0.55, 2.5, 0.6, { rate: [[0, 150], [0.38, 318], [0.5, 291], [0.72, 372], [1, 190]], load: [[0, 0], [0.45, 1], [0.55, 0.6], [0.75, 1], [1, 0]], rough: 0.2, body: resize(CABLE, 1.12, 0.8), hiss: 0.03 });
      for (const at of [0.95, 1.72, 2.35]) mid.ping(at + dice.in(-0.1, 0.1), 0.3, dice.in(520, 860), 0.7);
      return trim(both(4.2, dice, (t) => {
        for (let i = 0; i < 26; i++) t.hit(0.3 + i * 0.092 + dice.in(0, 0.03), 0.09 * Math.sin((i / 26) * Math.PI), resize(LOCK, dice.in(0.8, 1.5), 0.2), 1.5);
        t.crumbs(0.4, 2.8, 60, 0.12, [450, 2200], [4, 12], 1);
      }, mid));
    },
  }),

  /** An arm goes up. Sleeve, then bone. */
  point: recipe({
    group: "PEOPLE", takes: 5, db: -26, room: 0.35, shaft: 0.14,
    make: (dice) => one(0.45, dice, (t) => {
      t.noise(0, 0.085, 0.6, { f: [[0, 480], [0.8, 1350], [1, 900]], q: 0.9, amp: [[0, 0], [0.8, 1], [1, 0]], flap: [60, 0.4] });
      const at = 0.078;
      t.hit(at, 1, resize(KNUCKLE, dice.in(1.02, 1.25), 1.2), 0.7);
      t.hit(at, 0.6, resize(FLESH, 1.5, 0.7), 4);
      t.noise(at, 0.03, 0.8, { f: 1050, q: 0.8, amp: [[0, 0], [0.08, 1], [1, 0]] });
    }),
  }),

  /** An arm goes up, and it is about you. */
  accused: recipe({
    group: "PEOPLE", takes: 3, db: -20.5, room: 0.2, shaft: 0.4,
    make: (dice) => one(1.5, dice, (t) => {
      t.noise(0, 0.085, 0.4, { f: [[0, 480], [0.8, 1350], [1, 900]], q: 0.9, amp: [[0, 0], [0.8, 1], [1, 0]] });
      const at = 0.078;
      t.hit(at, 1.1, resize(KNUCKLE, 0.7, 1.4), 1);
      t.thump(at, 0.32, 0.8, 118, 49);
      t.hit(at, 0.34, pipe(2 * D3 * dice.in(0.995, 1.005), 1.2), 1.2);
      t.hit(at, 0.27, pipe(2 * EB3, 1.1), 1.2);
      t.breath(at + 0.13, 0.32, 0.8, true);
    }),
  }),

  /** An arm comes down again. */
  mercy: recipe({
    group: "PEOPLE", takes: 2, db: -30, room: 0.35, shaft: 0.3,
    make: (dice) => one(1.4, dice, (t) => {
      t.noise(0, 0.26, 0.5, { f: [[0, 1100], [1, 420]], q: 0.8, amp: [[0, 0], [0.25, 1], [1, 0]], flap: [32, 0.6] });
      t.hit(0.2, 0.3, resize(FLESH, 1.6, 0.7), 6);
      t.breath(0.12, 0.7, 0.5, false, { head: dice.in(0.94, 1.1) });
      t.hit(0.1, 0.09, pipe(A3 * 2, 1.1), 1.6);
    }),
  }),

  /** The lamp swings over to one person and everything else stops. */
  lastWords: recipe({
    group: "WORLD", takes: 2, db: -23.5, room: 0.3, shaft: 0.55,
    make: (dice) => one(1.8, dice, (t) => {
      t.hit(0.006, 0.8, resize(LOCK, 1.32, 0.34), 0.8);
      t.hit(0.006, 0.5, KNUCKLE, 0.8);
      t.hit(0.12, 1, resize(LOCK, 0.86, 0.5), 1);
      t.thump(0.12, 0.3, 0.7, 104, 50);
      t.noise(0.14, 0.4, 0.05, { f: 1500, q: 0.8, amp: [[0, 1], [0.2, 0.3], [1, 0]], flap: [100, 0.9] });
      // They step into the light
      t.hit(0.85, 0.3, resize(LOCK, 0.6, 0.35), 4);
      t.hit(1.25, 0.24, resize(LOCK, 0.64, 0.35), 4);
    }),
  }),

  /* ---- the reckoning ---- */

  /** Everybody breathes in. Nobody breathes out. */
  hush: recipe({
    group: "PEOPLE", takes: 2, db: -28, room: 0.3, shaft: 0.1,
    make: (dice) => both(0.55, dice, (t) => crowdGasp(t, 0, 4, 0.5, 0.4)),
  }),

  /** All the hands at once. */
  push: recipe({
    group: "PEOPLE", takes: 2, db: -14, room: 0.35, shaft: 0.35,
    make: (dice) => {
      const mid = new Tape(1.3, dice);
      mid.thump(0.01, 0.42, 1.2, 138, 44);
      for (const [at, g] of [[0.01, 1.2], [0.028, 0.9], [0.052, 0.8]]) impact(mid, at + dice.in(0, 0.006), g);
      mid.hit(0.02, 0.4, resize(LOCK, 0.6, 0.6), 3);
      grunt(mid, 0.02, 0.26, 1, dice.in(112, 132));
      grunt(mid, 0.035, 0.22, 0.7, dice.in(158, 188));
      return trim(both(1.3, dice, (t) => {
        t.noise(0, 0.2, 0.6, { f: [[0, 600], [0.5, 1200], [1, 500]], q: 0.7, amp: [[0, 0.3], [0.3, 1], [1, 0]], flap: [36, 0.7] });
        for (let i = 0; i < 5; i++) t.hit(0.16 + i * dice.in(0.06, 0.1), 0.16, resize(LOCK, dice.in(0.58, 0.72), 0.3), 4);
      }, mid));
    },
  }),

  /** The long way down. It takes as long as it takes, and then something lands. */
  longFall: recipe({
    group: "PEOPLE", takes: 3, db: -23, room: 0.05, shaft: 0.95,
    make: (dice) => one(2.7, dice, (t) => {
      yell(t, 0.01, 1.62, 1, dice.in(350, 540), [[0, 0], [0.04, 1], [0.25, 0.95], [0.5, 0.5], [0.75, 0.2], [1, 0]]);
      t.noise(0, 1.5, 0.8, { f: [[0, 700], [0.15, 1150], [1, 260]], q: 0.8, amp: [[0, 0], [0.1, 1], [0.5, 0.4], [1, 0]], flap: [[[0, 16], [1, 30]], 0.8] });
      t.muffle([[0, 3400], [0.1, 2600], [0.3, 1100], [0.6, 420], [1, 420]]);
      t.add(farThud(dice), 1.7, 0.7);
    }),
  }),

  /** A name, punched into steel. */
  stamp: recipe({
    group: "WORLD", takes: 3, db: -18, room: 0.4, shaft: 0.3,
    make: (dice) => one(1.2, dice, (t) => {
      t.thump(0.004, 0.32, 0.8, 132, 46);
      t.hit(0.004, 0.9, resize(LOCK, dice.in(0.74, 0.8), 0.55), 0.5);
      t.hit(0.004, 1, SLATE, 0.6);
      t.hit(0.004, 0.7, resize(SLATE, 1.9, 1.1), 0.35);
      t.burst(0.004, 0.09, 1.6, 2200, 350);
      t.hit(0.075, 0.24, resize(LOCK, 1.05, 0.4), 1);
    }),
  }),

  /** They were a glutton. Steel closes: a hard, open fifth. */
  caught: recipe({
    group: "WORLD", takes: 1, db: -16.5, room: 0.35, shaft: 0.5,
    make: (dice) => one(3.4, dice, (t) => {
      t.thump(0.004, 0.5, 0.9, 146, 44);
      t.hit(0.004, 1, resize(LOCK, 0.7, 0.8), 0.8);
      t.hit(0.004, 0.7, BLOCK, 0.8);
      t.burst(0.004, 0.12, 0.6, 1900, 260);
      t.hit(0.004, 0.5, pipe(D3 * 2, 2.2), 0.6);
      t.hit(0.28, 0.8, pipe(A3 * 2, 2.6), 0.5);
      t.hit(0.28, 0.35, pipe(A3, 2.2), 0.6);
      t.hit(0.28, 0.4, resize(LOCK, 0.9, 0.5), 1);
      t.sing(0.24, 2.8, 0.9, { f0: D2, amp: [[0, 0], [0.08, 1], [0.4, 0.5], [1, 0]], partials: 16, damp: 0.3, tilt: 0.45, wander: 0.4, beat: 0.002 });
    }),
  }),

  /** They were not. The same steel, and it does not fit. */
  wrong: recipe({
    group: "WORLD", takes: 1, db: -17.5, room: 0.3, shaft: 0.6,
    make: (dice) => one(3.6, dice, (t) => {
      t.thump(0.004, 0.6, 0.9, 118, 34);
      t.hit(0.004, 0.7, BLOCK, 1);
      t.hit(0.004, 0.55, resize(LOCK, 0.6, 0.7), 1.6);
      t.hit(0.004, 0.45, pipe(D3 * 2, 2), 0.8);
      t.hit(0.34, 0.8, pipe(EB3 * 2, 2.4), 0.9);
      t.hit(0.34, 0.66, pipe(D3 * 1.994, 2.4), 0.9);
      t.sing(0.3, 3.1, 1, { f0: [[0, D2 * 1.06], [0.3, D2 * 1.045], [1, D2 * 0.9]], amp: [[0, 0], [0.12, 1], [0.5, 0.6], [1, 0]], partials: 16, damp: 0.24, tilt: 0.45, stretch: 0.0016, wander: 0.7, beat: 0.012 });
      t.breath(0.62, 0.8, 0.3, false, { head: 0.95 });
    }),
  }),

  /** They were the bait, and you bit: a reel runs out, and far below somebody is already whistling. */
  hooked: recipe({
    group: "WORLD", takes: 1, db: -20.5, room: 0.2, shaft: 0.7,
    make: (dice) => one(2.6, dice, (t) => {
      t.hit(0.004, 0.8, resize(KNUCKLE, 0.8, 1.5), 0.8);
      t.hit(0.004, 0.5, SLATE, 1);
      let at = 0.13;
      while (at < 1.15) {
        const u = (at - 0.13) / 1.02;
        t.hit(at, 0.3 * (1 - 0.5 * u) * dice.in(0.7, 1), resize(LINK, 0.95 - 0.2 * u, 0.8), 0.3);
        at += 1 / (62 - 48 * u ** 1.6);
      }
      t.ping(1.24, 0.3, 660, 0.7);
      t.whistle(1.62, 0.17, 0.16, [[0, 820], [0.2, 880], [1, 872]], [[0, 0], [0.15, 1], [0.8, 0.9], [1, 0]]);
      t.whistle(1.84, 0.4, 0.18, [[0, 1090], [0.15, 1175], [0.7, 1175], [1, 1120]], [[0, 0], [0.12, 1], [0.7, 0.8], [1, 0]]);
    }),
  }),

  /** One of two cables lets go. The loose end comes down the shaft, and the deck drops a hand's width. */
  cableSnap: recipe({
    group: "WORLD", takes: 1, db: -13, room: 0.35, shaft: 0.75,
    make: (dice) => {
      const mid = new Tape(4.6, dice);
      mid.ping(0.004, 1, 390, 0.9);
      mid.ping(0.011, 0.6, 610, 0.6);
      mid.burst(0.004, 0.08, 1.3, 3000, 500);
      mid.hit(0.004, 1, resize(CABLE, 0.8, 0.8), 0.2);
      mid.thump(0.09, 0.9, 1.3, 92, 30);
      mid.hit(0.09, 0.9, resize(LOCK, 0.5, 1.1), 1.8);
      mid.hit(0.09, 0.8, BLOCK, 2);
      mid.rub(0.35, 2.6, 0.9, { rate: [[0, 58], [0.3, 34], [0.5, 45], [1, 19]], load: [[0, 0.3], [0.2, 1], [0.45, 0.4], [0.6, 0.8], [1, 0]], rough: 0.35, body: GIRDER });
      let side = 0;
      const take = both(4.6, dice, (t) => {
        // The whip crosses from ear to ear
        const mine = side++;
        for (let i = 0; i < 5; i++) {
          const g = (i % 2 === mine ? 1 : 0.3) * (1.9 - i * 0.3);
          const at = 0.13 + i * 0.19 + i * i * 0.012;
          t.noise(at, 0.2, g, { f: [[0, 500], [0.45, 1650 - i * 170], [1, 380]], q: 1.8, amp: [[0, 0], [0.45, 1], [1, 0]] });
          t.hit(at + 0.17, g * 0.4, resize(CABLE, dice.in(0.9, 1.3), 0.5), 0.6);
        }
        crowdGasp(t, 0.2, 3, 0.55, 0.3);
        plates(t, 0.1, 0.5, 4, 0.05);
        t.crumbs(0.1, 2.6, 80, 0.2, [400, 2200], [4, 14]);
      }, mid);
      return trim(take, 1, 200);
    },
  }),

  /** That was the last one. */
  liftFalls: recipe({
    group: "WORLD", takes: 1, db: -11.5, room: 0.15, shaft: 0.7,
    make: (dice) => {
      const mid = new Tape(4.4, dice);
      mid.thump(0, 0.7, 0.8, 90, 36);
      mid.hit(0, 0.8, resize(LOCK, 0.46, 1.2), 1.6);
      mid.rub(0, 1.9, 1.5, { rate: [[0, 60], [0.5, 190], [1, 420]], load: [[0, 0.7], [0.5, 1], [0.95, 0.7], [1, 0]], rough: 0.3, body: resize(GIRDER, 1.25), hiss: 0.06 });
      mid.noise(0, 2, 1, { kind: "low", f: [[0, 120], [1, 480]], amp: [[0, 0.2], [0.9, 1], [1, 0]] });
      mid.thump(2.02, 1.4, 1.2, 74, 27);
      mid.hit(2.02, 1.1, resize(BLOCK, 0.85, 1.6), 2.4);
      mid.hit(2.03, 0.7, resize(LOCK, 0.44, 1.5), 1.4);
      mid.burst(2.02, 0.5, 1.2, 1500, 110);
      return trim(both(4.4, dice, (t) => {
        for (let i = 0; i < 3; i++) yell(t, dice.in(0.05, 0.22), dice.in(1.6, 1.85), 0.75, dice.in(260, 560), [[0, 0], [0.08, 1], [0.8, 0.8], [1, 0]]);
        t.crumbs(2.02, 2.2, 130, 0.34, [350, 2100], [5, 18]);
        for (let i = 0; i < 9; i++) t.hit(2.1 + dice.next() * 1.2, 0.2, resize(LOCK, dice.in(0.6, 1.4), 0.5), 1);
      }, mid), 1, 250);
    },
  }),

  /** The motor pulls, and for once it sounds like getting somewhere. */
  climb: recipe({
    group: "WORLD", takes: 1, db: -23.5, room: 0.2, shaft: 0.45,
    make: (dice) => both(3.1, dice, (t) => {
      t.hit(0.004, 0.5, resize(LOCK, 0.62, 0.5), 2);
      t.sing(0, 2.9, 1.5, { f0: [[0, 31], [0.12, 46], [0.7, 61], [0.84, 60], [1, 34]], amp: [[0, 0], [0.08, 1], [0.8, 1], [1, 0]], partials: 18, tilt: 0.62, wander: 0.35, beat: 0.006 });
      t.rub(0.05, 2.6, 0.7, { rate: [[0, 50], [0.7, 98], [1, 46]], load: [[0, 0], [0.1, 1], [0.8, 0.8], [1, 0]], rough: 0.5, body: GIRDER });
      ratchet(t, 0.1, 2.35, [[0, 7], [0.6, 12], [1, 8]], [[0, 0.24], [0.7, 0.17], [1, 0.1]]);
      t.noise(0, 2.7, 0.3, { f: [[0, 260], [0.7, 620], [1, 300]], q: 0.6, amp: [[0, 0], [0.4, 1], [0.8, 0.9], [1, 0]] });
      t.hit(2.42, 0.6, resize(LOCK, 0.7, 0.7), 1.4);
    }),
  }),

  /** Five heaves, and each one costs somebody something. */
  climbHeavy: recipe({
    group: "WORLD", takes: 1, db: -22, room: 0.25, shaft: 0.5,
    make: (dice) => both(3.3, dice, (t) => {
      const gap = 0.52;
      const f0 = (k: number) => [[k, 27], [k + 0.05, 43 + k * 5], [k + 0.13, 38], [k + 0.19, 25]] as const;
      t.sing(0, 2.8, 1, { f0: [0, 1, 2, 3, 4].flatMap((i) => [...f0((i * gap) / 2.8)]), amp: [[0, 0], [0.03, 1], [0.92, 1], [1, 0]], partials: 18, tilt: 0.58, wander: 0.3, beat: 0.01 });
      for (let i = 0; i < 5; i++) {
        const at = i * gap;
        t.thump(at + 0.004, 0.3, 0.5, 88, 42);
        t.hit(at + 0.004, 0.45, resize(LOCK, 0.52, 0.5), 2.2);
        t.rub(at + 0.03, 0.42, 1.1, { rate: [[0, 44], [0.5, 86 + i * 11], [1, 52]], load: [[0, 0.3], [0.4, 1], [1, 0]], rough: 0.32, body: GIRDER });
        t.crumbs(at, 0.45, 12, 0.12, [450, 1900], [4, 12]);
        if (i % 2 === 0) grunt(t, at + dice.in(0.02, 0.08), 0.3, 0.42, dice.in(115, 190));
      }
      t.breath(2.62, 0.5, 0.2, false);
    }),
  }),

  /** Lights out. Something comes through the vents. */
  gas: recipe({
    group: "WORLD", takes: 1, db: -26.5, room: 0.15, shaft: 0.35,
    make: (dice) => both(2.6, dice, (t) => {
      t.rub(0, 0.3, 0.4, { rate: [[0, 210], [1, 340]], load: [[0, 0], [0.5, 1], [1, 0]], rough: 0.15, body: resize(CABLE, 1.2, 0.4) });
      t.noise(0.18, 2.2, 0.8, { f: [[0, 1500], [0.4, 1150], [1, 520]], q: 0.5, amp: [[0, 0], [0.3, 1], [0.6, 0.8], [1, 0]], flap: [9, 0.35] });
      for (const [at, g] of [[0.45, 0.6], [0.82, 0.5], [1.14, 0.42]]) {
        t.hit(at, g, resize(LOCK, 0.8, 0.45), 1.6);
        t.hit(at, g * 0.8, resize(FLESH, 1.2), 3);
      }
    }),
  }),

  /* ---- mornings and cards ---- */

  /** Tubes flicker on, one after another, and a horn that has been doing this for years. */
  morning: recipe({
    group: "WORLD", takes: 2, db: -28, room: 0.2, shaft: 0.6,
    make: (dice) => {
      const horn = new Tape(3.4, dice);
      for (const [at, f, len] of [[0.5, A3, 0.5], [1.05, F3, 1.15]] as const) {
        horn.sing(at, len, 0.9, { f0: [[0, f * 0.96], [0.08, f], [1, f * 0.985]], amp: [[0, 0], [0.08, 1], [0.75, 0.85], [1, 0]], partials: 11, tilt: 0.45, wander: 0.15, beat: 0.003 });
      }
      horn.muffle(980, 0.9);
      return trim(both(3.4, dice, (t) => {
        for (let i = 0; i < 9; i++) {
          const at = 0.02 + i * 0.09 + dice.in(0, 0.07);
          t.hit(at, 0.16 * dice.in(0.4, 1), resize(SWITCH, 1.3, 1.6), 0.4);
          t.sing(at, dice.in(0.04, 0.12), 0.35, { f0: 100, amp: [[0, 1], [0.7, 1], [1, 0]], partials: 14, tilt: 0.2, wander: 0, beat: 0, skip: (k) => (k % 2 ? 0.5 : 1) });
        }
        t.sing(0.9, 2.4, 0.14, { f0: 100, amp: [[0, 0], [0.05, 1], [0.5, 0.6], [1, 0]], partials: 14, tilt: 0.3, wander: 0.1, beat: 0, skip: (k) => (k % 2 ? 0.35 : 1) });
      }, horn));
    },
  }),

  /** DAY 3. A wall comes down in front of you. */
  dayCard: recipe({
    group: "WORLD", takes: 2, db: -19, room: 0.3, shaft: 0.6,
    make: (dice) => one(2.6, dice, (t) => {
      t.thump(0.004, 0.75, 0.9, 104, 35);
      t.hit(0.004, 1.3, BLOCK, 0.7);
      t.hit(0.004, 0.8, resize(SLATE, dice.in(1.55, 1.9), 1.2), 0.4);
      t.burst(0.004, 0.14, 1.8, 2100, 260);
      t.hit(0.03, 0.3, pipe(D3, 2.2), 0.9);
      t.hit(0.03, 0.34, pipe(D3 * 2, 1.8), 0.7);
      t.crumbs(0.03, 1.2, 34, 0.14, [450, 2000], [4, 13]);
    }),
  }),

  /** Who could be in here: the motif, once, on a pipe. The last note does not come home. */
  roster: recipe({
    group: "WORLD", takes: 1, db: -24.5, room: 0.25, shaft: 0.7,
    make: (dice) => one(5, dice, (t) => {
      t.hit(0.004, 0.6, BLOCK, 1.2);
      t.thump(0.004, 0.5, 0.6, 92, 40);
      for (const [at, f, g] of [[0.12, A3, 0.8], [0.68, F3, 0.8], [1.24, D3, 1], [2.36, EB3, 0.7]] as const) {
        t.hit(at, g, pipe(f * 2, 2.3), 0.7);
        t.hit(at, g * 0.5, pipe(f, 2.3), 0.9);
        t.hit(at, g * 0.16, resize(LOCK, 1.3, 0.12), 0.7);
      }
      t.sing(1.24, 3.4, 0.45, { f0: D2, amp: [[0, 0], [0.2, 1], [1, 0]], partials: 10, damp: 0.25, tilt: 0.7, wander: 0.6, beat: 0.003 });
    }),
  }),

  /** One card, face up. It sounds the same whatever is on it. */
  card: recipe({
    group: "WORLD", takes: 2, db: -22.5, room: 0.3, shaft: 0.35,
    make: (dice) => one(1.5, dice, (t) => {
      t.noise(0, 0.11, 0.3, { f: [[0, 700], [0.8, 1700], [1, 1000]], q: 0.8, amp: [[0, 0], [0.8, 1], [1, 0]] });
      t.hit(0.1, 0.8, resize(SLATE, 0.95, 1.2), 0.7);
      t.thump(0.1, 0.34, 0.8, 112, 45);
      t.hit(0.1, 0.55, resize(SLATE, 1.8, 1.1), 0.4);
      t.burst(0.1, 0.08, 1.5, 2000, 350);
      t.hit(0.1, 0.2, pipe(D3 * 2, 1.2), 0.8);
    }),
  }),

  /** Somebody did not wake up. Their plate rolls, and nobody stops it. */
  starved: recipe({
    group: "WORLD", takes: 2, db: -24.5, room: 0.4, shaft: 0.4,
    make: (dice) => one(4.6, dice, (t) => {
      const tin = resize(PLATE, dice.in(0.8, 0.86), 0.8);
      t.hit(0.01, 0.9, resize(tin, 1, 2), 0.5);
      t.hit(0.01, 0.3, SLATE, 1);
      // A coin on a table: ever faster, ever lower, and then nothing
      const end = 2.75;
      let at = 0.2;
      let k = 0;
      while (at < end) {
        const left = (end - at) / end;
        const g = 0.5 * Math.pow(left, 0.55) + 0.05;
        t.hit(at, g * (k % 2 ? 0.75 : 1), resize(tin, 1 + 0.14 * (1 - left), 0.28 + 0.4 * left), 0.5);
        t.hit(at, g * 0.25, SLATE, 1.4);
        at += Math.max(0.017, 0.15 * Math.pow(left, 0.72)) * dice.in(0.96, 1.04);
        k++;
      }
      t.hit(end + 0.012, 0.22, SLATE, 1.6);
      t.breath(3.35, 1.05, 0.26, false, { head: 0.95 });
    }),
  }),

  /** Lights gone for the whole day. */
  blackout: recipe({
    group: "WORLD", takes: 1, db: -22.5, room: 0.3, shaft: 0.6,
    make: (dice) => one(2.6, dice, (t) => {
      t.hit(0.006, 1, resize(LOCK, 0.74, 0.6), 0.9);
      t.thump(0.006, 0.4, 0.9, 120, 42);
      t.sing(0.02, 1.7, 1, { f0: [[0, 100], [0.3, 74], [1, 22]], amp: [[0, 1], [0.6, 0.6], [1, 0]], partials: 16, tilt: 0.5, wander: 0.2, beat: 0.002 });
      t.noise(0.02, 1.4, 0.3, { f: [[0, 1300], [1, 200]], q: 0.8, amp: [[0, 1], [1, 0]] });
    }),
  }),

  /* ---- what only you know ---- */

  /** Paper. */
  note: recipe({
    group: "HANDS", takes: 4, db: -31.5, room: 0.15, shaft: 0,
    make: (dice) => one(0.75, dice, (t) => {
      let at = 0;
      for (let i = 0; i < 4; i++) {
        const len = dice.in(0.06, 0.15);
        t.noise(at, len, 0.6, { f: [[0, 1100], [0.5, dice.in(1500, 2000)], [1, 1050]], q: 0.7, amp: [[0, 0], [0.35, 1], [1, 0]], flap: [130, 0.95] });
        t.crumbs(at, len * 1.4, 16, 0.32, [700, 2100], [1.5, 4], 1);
        at += len + dice.in(0.01, 0.07);
      }
      t.thin(240);
      t.noise(at, 0.1, 0.12, { f: [[0, 700], [1, 1100]], q: 0.8, amp: [[0, 0], [0.5, 1], [1, 0]] });
    }),
  }),

  /** Something in your pocket that was not there before. */
  stone: recipe({
    group: "HANDS", takes: 2, db: -23.5, room: 0.25, shaft: 0.12,
    make: (dice) => one(1.5, dice, (t) => {
      t.noise(0, 0.3, 0.4, { f: [[0, 520], [0.5, 900], [1, 600]], q: 0.7, amp: [[0, 0], [0.4, 1], [1, 0.2]], flap: [28, 0.85] });
      const pebble = resize(PEBBLE, dice.in(0.72, 0.82), 1.6);
      for (const [at, g] of [[0.1, 0.24], [0.21, 0.32], [0.27, 0.18]]) t.hit(at, g, pebble, 0.3);
      // Heavier than it should be
      t.hit(0.62, 0.9, resize(PEBBLE, 0.6, 1.8), 0.4);
      t.hit(0.62, 1, resize(SLATE, 1.25, 0.8), 1.4);
      t.thump(0.62, 0.3, 0.6, 108, 52);
      t.hit(0.8, 0.2, pebble, 0.4);
      t.breath(0.74, 0.4, 0.3, true);
    }),
  }),

  /** Your own heart, when there is not much left in it. */
  heart: recipe({
    group: "HANDS", takes: 2, db: -29, room: 0.05, shaft: 0,
    make: (dice) => one(0.62, dice, (t) => {
      t.thump(0.004, 0.17, 0.5, 104, 46);
      t.hit(0.004, 1, resize(FLESH, 1.7), 3);
      t.noise(0.004, 0.07, 0.7, { f: [[0, 560], [1, 200]], q: 0.9, amp: [[0, 0], [0.3, 1], [1, 0]] });
      t.thump(0.2, 0.15, 0.4, 92, 42);
      t.hit(0.2, 0.62, resize(FLESH, 1.5), 3);
      t.noise(0.2, 0.06, 0.45, { f: [[0, 500], [1, 200]], q: 0.9, amp: [[0, 0], [0.3, 1], [1, 0]] });
    }),
  }),

  /* ---- your own hands ---- */

  press: recipe({
    group: "HANDS", takes: 4, db: -32.5, room: 0.08, shaft: 0,
    make: (dice) => one(0.12, dice, (t) => {
      t.hit(0.002, 1, resize(SWITCH, dice.in(0.92, 1.08)), 0.35);
      t.hit(0.002, 0.8, resize(KNUCKLE, dice.in(0.82, 1.14), dice.in(0.5, 0.85)), dice.in(0.6, 1.3));
    }),
  }),

  /** A lever that goes all the way over. */
  ready: recipe({
    group: "HANDS", takes: 2, db: -28.5, room: 0.25, shaft: 0.1,
    make: (dice) => one(0.6, dice, (t) => {
      t.hit(0.002, 0.45, resize(SWITCH, 1.1, 1.2), 0.4);
      t.rub(0.01, 0.07, 0.25, { rate: [[0, 180], [1, 320]], load: [[0, 0.4], [1, 1]], rough: 0.5, body: resize(LOCK, 1.2, 0.2) });
      t.hit(0.085, 1, resize(LOCK, dice.in(1.02, 1.1), 0.34), 0.5);
      t.hit(0.085, 0.9, resize(KNUCKLE, 1.15), 0.6);
      t.thump(0.085, 0.14, 0.4, 150, 80);
    }),
  }),

  /** The same lever, and it is stuck. */
  refuse: recipe({
    group: "HANDS", takes: 2, db: -28, room: 0.15, shaft: 0,
    make: (dice) => one(0.4, dice, (t) => {
      for (const [at, g] of [[0.003, 1], [0.095, 0.75]]) {
        t.hit(at, g, resize(KNUCKLE, dice.in(1.08, 1.3), 1.1), 0.7);
        t.hit(at, g * 0.7, resize(FLESH, 1.8, 0.6), 2.5);
        t.hit(at, g * 0.25, resize(LOCK, dice.in(0.86, 0.94), 0.12), 1.8);
      }
    }),
  }),

  /** The relay of the clock on the wall. */
  tick: recipe({
    group: "HANDS", takes: 3, db: -34, room: 0.2, shaft: 0.06,
    make: (dice) => one(0.2, dice, (t) => {
      t.hit(0.002, 0.8, resize(SWITCH, dice.in(0.7, 0.92), 1.3), 0.5);
      t.hit(0.002, 0.4, resize(LOCK, dice.in(1.3, 1.7), 0.08), 0.8);
    }),
  }),

  tickLast: recipe({
    group: "HANDS", takes: 1, db: -27, room: 0.3, shaft: 0.2,
    make: (dice) => one(0.6, dice, (t) => {
      t.hit(0.002, 0.8, resize(SWITCH, 0.62, 1.5), 0.6);
      t.hit(0.002, 0.8, resize(LOCK, 1.05, 0.3), 0.6);
      t.thump(0.002, 0.2, 0.4, 120, 60);
    }),
  }),

  /** The intercom opens and closes: somebody typed. */
  line: recipe({
    group: "HANDS", takes: 4, db: -35, room: 0.12, shaft: 0.04,
    make: (dice) => one(0.24, dice, (t) => {
      t.hit(0.002, 0.5, resize(SWITCH, 1.1), 0.5);
      t.noise(0.006, dice.in(0.09, 0.15), 0.8, { f: [[0, 760], [0.4, dice.in(900, 1250)], [1, 700]], q: 1.4, amp: [[0, 0.4], [0.2, 1], [0.8, 0.6], [1, 0]], flap: [75, 0.75] });
      t.hit(0.16, 0.3, resize(SWITCH, 0.9), 0.5);
    }),
  }),

  /** A voice from another level. You hear that it is one, and nothing else. */
  shout: recipe({
    group: "PEOPLE", takes: 5, db: -32, room: 0, shaft: 0.9,
    make: (dice) => one(1.1, dice, (t) => {
      const f = dice.in(140, 250);
      const head = dice.in(0.94, 1.12);
      const words = 1 + Math.floor(dice.next() * 2.99);
      let at = 0.02;
      for (let i = 0; i < words; i++) {
        const len = dice.in(0.14, 0.3);
        const from = dice.next() < 0.5 ? MOUTH.EH : MOUTH.UH;
        const to = dice.next() < 0.5 ? MOUTH.AH : MOUTH.OH;
        t.voice(at, len, 1, { f0: [[0, f * dice.in(0.95, 1.1)], [0.3, f * dice.in(1.15, 1.4)], [1, f * dice.in(0.75, 0.95)]], amp: [[0, 0], [0.15, 1], [0.7, 0.8], [1, 0]], air: 0.2, rough: 0.35, from, to, head });
        at += len + dice.in(0.03, 0.09);
      }
      t.muffle(950);
    }),
  }),

  /** Lying down at the edge to look. */
  peek: recipe({
    group: "PEOPLE", takes: 3, db: -34.5, room: 0.25, shaft: 0.12,
    make: (dice) => one(0.8, dice, (t) => {
      t.noise(0, 0.32, 0.6, { f: [[0, 480], [0.5, 820], [1, 520]], q: 0.7, amp: [[0, 0], [0.4, 1], [1, 0]], flap: [24, 0.8] });
      t.hit(0.12, 0.35, resize(FLESH, 1.5, 0.6), 6);
      t.hit(0.24, 0.25, resize(FLESH, 1.7, 0.6), 6);
      t.crumbs(0.2, 0.5, 12, 0.14, [700, 2300], [3, 9]);
    }),
  }),

  /** Onto the slab, hand on the chain. */
  ride: recipe({
    group: "PEOPLE", takes: 2, db: -26.5, room: 0.3, shaft: 0.2,
    make: (dice) => one(1, dice, (t) => {
      t.hit(0.02, 0.5, resize(FLESH, 1.3), 5);
      t.hit(0.02, 0.4, BLOCK, 5);
      for (let i = 0; i < 9; i++) t.hit(0.1 + dice.next() * 0.45, 0.4 * dice.in(0.3, 1), resize(LINK, dice.in(0.6, 0.95), 1.5), 0.5);
      plates(t, 0.05, 0.3, 4, 0.1);
    }),
  }),

  /** One drop, a long way from anything. */
  drip: recipe({
    group: "BED", takes: 4, db: -43, room: 0.1, shaft: 0.9,
    make: (dice) => one(0.4, dice, (t) => {
      const f = dice.in(520, 1050);
      t.hit(0.002, 0.2, [[f * 2.1, 1, 0.01]], 0.2);
      t.bubble(0.006, 0.7, f, 0.05);
      if (dice.next() < 0.5) t.bubble(dice.in(0.09, 0.16), 0.3, f * 1.3, 0.035);
    }),
  }),

  /** The winch wheel of the evening: one slow beat of the tension bed. */
  pulse: recipe({
    group: "BED", takes: 3, db: -35, room: 0.1, shaft: 0.4,
    make: (dice) => one(0.8, dice, (t) => {
      t.thump(0.004, 0.3, 0.8, 88, 45);
      t.hit(0.004, 0.55, resize(GIRDER, 1.2, 0.45), 1.6);
      t.hit(0.004, 0.3, resize(LOCK, 1.1, 0.2), 1.2);
      t.hit(0.004, 0.45, resize(KNUCKLE, dice.in(0.86, 1.12)), 1.6);
    }),
  }),

  /* ---- the end ---- */

  /** The hatch opens. Air, light, and the last note finally goes up. */
  winInmates: recipe({
    group: "WORLD", takes: 1, db: -17.5, room: 0.1, shaft: 0.5,
    make: (dice) => {
      const mid = new Tape(9.2, dice);
      mid.hit(0.02, 0.9, resize(LOCK, 0.6, 1), 1);
      mid.rub(0.12, 1, 0.8, { rate: [[0, 28], [0.5, 62], [1, 36]], load: [[0, 0.3], [0.5, 1], [1, 0]], rough: 0.4, body: GIRDER });
      mid.hit(1.12, 0.9, resize(LOCK, 0.52, 1.2), 1.6);
      mid.thump(1.12, 0.6, 0.8, 90, 36);
      const notes = [[1.5, A3, 0.6], [2, F3, 0.6], [2.5, D3, 0.7], [3.2, EB3, 0.5], [3.8, A3, 0.8], [4.3, D3 * 2, 0.9], [4.9, D3 * 2.52, 1]] as const;
      for (const [at, f, g] of notes) {
        mid.hit(at, g * 0.5, pipe(f * 2, 2.6), 0.6);
        mid.hit(at, g * 0.4, pipe(f, 2.8), 0.8);
      };
      return trim(both(9.2, dice, (t) => {
        t.noise(0.3, 8.6, 0.34, { f: [[0, 240], [0.2, 620], [0.5, 900], [1, 700]], q: 0.4, amp: [[0, 0], [0.12, 0.6], [0.5, 1], [1, 0]], flap: [1.6, 0.4] });
        // The ones who are left, humming with their mouths shut
        for (const f of [D3, A3]) hum(t, 3.7, 5.2, 0.8, f * dice.in(0.996, 1.004), [[0, 0], [0.2, 0.8], [0.6, 1], [1, 0]]);
        for (const f of [D3 * 2, D3 * 2.52, D2 * 2]) hum(t, 4.75, 4.2, 0.7, f * dice.in(0.996, 1.004), [[0, 0], [0.18, 1], [0.6, 0.9], [1, 0]]);
      }, mid), 1, 400);
    },
  }),

  /** Knives and forks on a long table. They keep time with it. */
  winGluttons: recipe({
    group: "WORLD", takes: 1, db: -16.5, room: 0.35, shaft: 0.35,
    make: (dice) => {
      const mid = new Tape(8.2, dice);
      const beat = 0.44;
      const low = [[0, A3 / 2], [2, F3 / 2], [4, D3 / 2], [7, EB3 / 2], [9, D3 / 4]] as const;
      low.forEach(([b, f], i) => {
        const len = i === 4 ? 3.4 : beat * 2.1;
        mid.sing(0.3 + b * beat, len, 1.5, { f0: [[0, f * 0.97], [0.12, f], [1, f * 0.99]], amp: [[0, 0], [0.12, 1], [0.7, 0.8], [1, 0]], partials: 18, damp: 0.12, tilt: 0.36, stretch: 0.0004, wander: 0.35, beat: 0.005 });
      });
      mid.muffle(1500);
      for (const b of [0, 2, 4, 7, 9]) {
        mid.hit(0.3 + b * beat, 0.9, resize(KNUCKLE, 0.55, 2), 2);
        mid.thump(0.3 + b * beat, 0.3, b === 9 ? 1.1 : 0.5, 96, 40);
      }
      mid.hit(0.3 + 9 * beat, 1.1, BLOCK, 1.4);
      return trim(both(8.2, dice, (t) => {
        for (const b of [0, 0.5, 1, 2, 2.5, 3, 4, 4.5, 5, 5.5, 6, 6.5, 7, 8, 8.5, 9]) {
          for (let i = 0; i < 2; i++) t.hit(0.3 + b * beat + dice.in(0, 0.022), dice.in(0.12, 0.28), resize(dice.next() < 0.6 ? FORK : PLATE, dice.in(0.72, 1.05), 0.6), 0.5);
        }
        // And then they just eat
        for (let i = 0; i < 7; i++) {
          const at = 4.9 + dice.next() * 2.4;
          t.crumbs(at, 0.09, 14, 0.2, [320, 1400], [4, 10], 1.2);
          t.hit(at + 0.2, 0.08, resize(PLATE, dice.in(0.85, 1.1), 0.5), 0.5);
        }
      }, mid), 1, 300);
    },
  }),

  /** Down there, fed and very pleased: a burp, and a little tune on the way out. */
  winBait: recipe({
    group: "PEOPLE", takes: 1, db: -24.5, room: 0.02, shaft: 0.7,
    make: (dice) => one(8.2, dice, (t) => {
      t.voice(0.9, 0.85, 1, {
        f0: [[0, 88], [0.2, 118], [0.6, 82], [1, 54]], amp: [[0, 0], [0.06, 0.9], [0.4, 1], [0.8, 0.6], [1, 0]],
        air: 0.12, rough: 1, from: MOUTH.OH, to: MOUTH.EH, head: 0.86,
      });
      t.breath(1.78, 0.45, 0.3, false);
      // The motif with its hat on one side
      const D = 587.3;
      const tune = [[2.6, 0.17, 1.498], [2.84, 0.11, 1.498], [2.98, 0.2, 1.26], [3.24, 0.36, 1], [3.78, 0.13, 1.122], [3.94, 0.13, 1.26], [4.1, 0.17, 1.498], [4.34, 0.62, 2]] as const;
      for (const [at, len, r] of tune) t.whistle(at, len + 0.05, 0.42, [[0, D * r * 0.94], [0.16, D * r], [0.8, D * r], [1, D * r * 0.985]], [[0, 0], [0.12, 1], [0.8, 0.9], [1, 0]]);
      // Chuckle, and the plate goes over the shoulder
      for (let i = 0; i < 3; i++) t.voice(5.45 + i * 0.165, 0.11, 0.5 - i * 0.08, { f0: [[0, 168 - i * 14], [1, 126 - i * 10]], amp: [[0, 0], [0.15, 1], [1, 0]], air: 0.8, rough: 0.35, from: MOUTH.EH, to: MOUTH.UH, head: 0.95 });
      const tin = resize(PLATE, 0.92, 1.3);
      for (const [at, g] of [[6.25, 0.5], [6.52, 0.3], [6.68, 0.19], [6.775, 0.12], [6.83, 0.08]]) t.hit(at, g, tin, 0.4);
      t.muffle([[0, 1900], [1, 2300]]);
    }),
  }),

  /* ---- what never quite stops ---- */

  /** The pit breathing. */
  air: recipe({
    group: "BED", takes: 1, db: -41, room: 0, shaft: 0, loops: true,
    make: (dice) => loop(both(13, dice, (t) => {
      t.noise(0, 13, 1, { kind: "low", f: [[0, 170], [0.3, 260], [0.5, 190], [0.8, 300], [1, 170]], amp: [[0, 0.7], [0.3, 1], [0.55, 0.65], [0.8, 1], [1, 0.7]] });
      t.noise(0, 13, 0.9, { f: [[0, 420], [0.35, 540], [0.6, 390], [0.85, 610], [1, 420]], q: 2.6, amp: [[0, 0.3], [0.35, 1], [0.6, 0.2], [0.85, 0.9], [1, 0.3]] });
      t.sing(0, 13, 0.12, { f0: 58, amp: 1, partials: 5, tilt: 0.7, wander: 0.9, beat: 0.004 });
    }), 2),
  }),

  /** Too heavy, and hanging there. */
  strainHeavy: recipe({
    group: "BED", takes: 1, db: -35, room: 0, shaft: 0.12, loops: true,
    make: (dice) => loop(both(12.5, dice, (t) => {
      t.sing(0, 12.5, 0.5, { f0: [[0, D2], [0.4, D2 * 1.02], [0.7, D2 * 0.99], [1, D2]], amp: 0.8, partials: 8, tilt: 0.8, stretch: 0.0012, wander: 0.9, beat: 0.008 });
      for (const [at, len] of [[0.6, 1.9], [4.1, 1.4], [6.8, 2.3], [10, 1.2]]) {
        const p = dice.in(0.85, 1.2);
        t.rub(at + dice.in(0, 0.5), len, 1, { rate: [[0, 22 * p], [0.5, 44 * p], [1, 26 * p]], load: [[0, 0], [0.4, 1], [1, 0]], rough: 0.4, body: GIRDER });
      }
    }), 1.5),
  }),

  /** Far too heavy. */
  strainCrushing: recipe({
    group: "BED", takes: 1, db: -31, room: 0, shaft: 0.15, loops: true,
    make: (dice) => loop(both(12.5, dice, (t) => {
      t.sing(0, 12.5, 0.6, { f0: [[0, D2], [0.3, D2 * 1.05], [0.6, D2 * 0.98], [0.8, D2 * 1.06], [1, D2]], amp: 0.9, partials: 11, tilt: 0.62, stretch: 0.002, wander: 0.9, beat: 0.013 });
      for (const [at, len] of [[0.2, 2.2], [2.6, 1.7], [4.6, 2.4], [7.4, 1.6], [9.2, 2.4]]) {
        const p = dice.in(0.9, 1.35);
        t.rub(at + dice.in(0, 0.3), len, 1.1, { rate: [[0, 30 * p], [0.5, 68 * p], [1, 34 * p]], load: [[0, 0], [0.4, 1], [1, 0]], rough: 0.35, body: GIRDER });
      }
      for (const at of [1.7, 6.2, 9.6]) t.rub(at + dice.in(0, 0.6), 0.9, 0.5, { rate: [[0, 180], [0.5, 285], [1, 210]], load: [[0, 0], [0.5, 1], [1, 0]], rough: 0.15, body: CABLE });
      for (const at of [3.4, 8.8]) t.ping(at + dice.in(0, 0.8), 0.12, dice.in(420, 640), 0.6);
      t.crumbs(0, 12.4, 90, 0.05, [450, 1900], [4, 12], 1);
    }), 1.5),
  }),

  /** The evening draws in: something low that will not sit still. */
  dread: recipe({
    group: "BED", takes: 1, db: -34, room: 0, shaft: 0.1, loops: true,
    make: (dice) => loop(both(12, dice, (t) => {
      t.sing(0, 12, 1, { f0: D2, amp: 1, partials: 8, tilt: 0.7, wander: 0.7, beat: 0.004 });
      t.sing(0, 12, 0.5, { f0: D2 * 1.4983, amp: 1, partials: 5, tilt: 0.65, wander: 0.9, beat: 0.006 });
      t.noise(0, 12, 0.4, { f: [[0, 230], [0.5, 340], [1, 230]], q: 1.4, amp: [[0, 0.6], [0.5, 1], [1, 0.6]] });
    }), 2),
  }),

  /** On top of it, near the end of the clock: two cables a hair apart. */
  dreadHigh: recipe({
    group: "BED", takes: 1, db: -36, room: 0, shaft: 0.2, loops: true,
    make: (dice) => loop(both(12, dice, (t) => {
      t.sing(0, 12, 0.6, { f0: EB3 * 2, amp: 1, partials: 4, tilt: 1.1, wander: 0.8, beat: 0.007 });
      t.sing(0, 12, 0.6, { f0: D3 * 2, amp: 1, partials: 4, tilt: 1.1, wander: 0.8, beat: 0.005 });
      t.sing(0, 12, 0.3, { f0: A3 * 3.02, amp: 1, partials: 2, tilt: 1, wander: 0.95, beat: 0.009 });
      t.noise(0, 12, 0.3, { f: 620, q: 3, amp: 1, flap: [7, 0.6] });
    }), 2),
  }),

  /** One lamp, over one person. */
  lamp: recipe({
    group: "BED", takes: 1, db: -40, room: 0, shaft: 0.05, loops: true,
    make: (dice) => loop([(() => {
      const t = new Tape(4.4, dice);
      t.sing(0, 4.4, 1, { f0: 100, amp: 1, partials: 12, tilt: 0.35, wander: 0.25, beat: 0, skip: (k) => (k % 2 ? 0.25 : 1) });
      t.noise(0, 4.4, 0.2, { f: 1300, q: 1, amp: 1, flap: [100, 0.8] });
      return t.d;
    })()], 0.4),
  }),
} as const satisfies Record<string, Recipe>;

export type SoundName = keyof typeof TAKES;

function gulp(t: Tape, at: number, gain: number): void {
  const { dice } = t;
  t.hit(at, gain * 0.35, resize(KNUCKLE, 1.3, 0.7), 1);
  t.bubble(at + 0.012, gain * 0.7, dice.in(210, 270), 0.07);
  t.voice(at + 0.02, 0.09, gain * 0.5, { f0: [[0, 170], [1, 92]], amp: [[0, 0], [0.3, 1], [1, 0]], air: 0.4, rough: 0.6, from: MOUTH.MM, to: MOUTH.OH });
  t.bubble(at + 0.085, gain * 0.5, dice.in(330, 420), 0.05);
  t.hit(at + 0.13, gain * 0.2, resize(KNUCKLE, 1.7, 0.6), 0.8);
}

/** Teeth together, and lift. */
function heave(t: Tape, at: number, dur: number, pitch: number): void {
  t.voice(at, dur, 0.8, {
    f0: [[0, pitch * 0.9], [0.45, pitch * 1.3], [0.8, pitch * 1.45], [1, pitch]],
    amp: [[0, 0], [0.15, 0.6], [0.7, 1], [0.92, 0.8], [1, 0]], air: 0.35, rough: [[0, 0.3], [0.8, 0.85], [1, 0.6]],
    from: MOUTH.MM, to: MOUTH.EH, head: t.dice.in(0.95, 1.08),
  });
}

/** Flesh on concrete, so far down that only the low part comes back up. */
function farThud(dice: Dice): Tape {
  const t = new Tape(0.95, dice);
  t.thump(0.01, 0.42, 1, 98, 41);
  impact(t, 0.01, 1.4, BLOCK);
  t.crumbs(0.05, 0.6, 14, 0.25, [300, 900], [5, 14]);
  return t.muffle(430);
}

/** One take of one sound, at its place in the mix. Pure maths, so a worker can do it. */
export function renderTake(name: SoundName, take: number): Take {
  const r: Recipe = TAKES[name];
  // A name gives its own accidents, so no two sounds share a crack in the same spot
  let seed = 2166136261;
  for (let i = 0; i < name.length; i++) seed = Math.imul(seed ^ name.charCodeAt(i), 16777619);
  return level(r.make(new Dice(seed + take * 7919), take), r.db);
}
