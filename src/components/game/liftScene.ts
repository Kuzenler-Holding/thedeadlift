import { RECKON, boarding, stepOn } from "@/game/rules";
import type { Load, PitView, PlayerView } from "@/game/types";
import { drawActor, exitSpin, newActor, newRig, type Act, type Actor, type Rig } from "./body";
import {
  clamp01, facingToward, freeRect, getPerspectiveScale, glide, lerp, liftProjection, ramp, reducedMotion, rolled, worldToScreen,
  type CameraState, type RoomProjection,
} from "./cellPhysics";
import { INMATE_ARCHETYPES } from "./inmateAppearance";
import {
  climbCurve, drawAccusation, drawBrokenCables, drawCone, drawDawn, drawDeck, drawLeftBelow, drawLiftCables, drawLongShadow,
  drawRays, drawScraps, drawShaft, drawUnfolding, dropDepth, fallDepth, sunk, type CableState, type Focus,
} from "./lift";
import { drawTags, type Box, type Tag } from "./overlay";
import { glowAt, type Ctx } from "./paint";
import type { Particles } from "./particles";
import { HANG, cableSide, drawCandles, drawMasts, drawScale, hanging, type Strain } from "./tableArt";

/** The evening: oaths, fingers, last words, the edge, and what the lift does about it. */

const AMBER = "#d4a72c";
const inmateLook = (look: number) => INMATE_ARCHETYPES[((look % INMATE_ARCHETYPES.length) + INMATE_ARCHETYPES.length) % INMATE_ARCHETYPES.length];
const LIFT_LIGHT = "rgba(206,210,190,0.42)";
const STRAIN: Record<Load, Strain> = { HOLDS: 0, HEAVY: 1, CRUSHING: 2 };
/** Where the needle settles for each of them. */
const NEEDLE = [0.24, 0.57, 0.87] as const;
/** The room everybody gives to whoever is about to go. */
const BERTH = 104;

export interface LiftArgs {
  ctx: Ctx;
  w: number;
  h: number;
  dpr: number;
  cam: CameraState;
  view: PitView;
  now: number;
  clock: number;
  dt: number;
  /** Everybody standing on the deck, posed for idling. */
  actors: Actor[];
  selectedId: string | null;
  /** Whom my job could be used on tonight, and the one it would be used on now. */
  targets: string[];
  targetId: string | null;
  particles: Particles;
}

export interface LiftDrawn {
  proj: RoomProjection;
  actors: Actor[];
  /** Room already taken by names, or null while no words belong on the picture. */
  tags: Box[] | null;
}

/** Time holds its breath for a moment when the hands land. */
function held(t: number): number {
  const at = RECKON.THROW.PUSH_AT + 130;
  const until = at + 90;
  if (reducedMotion() || t < at) return t;
  if (t < until) return at;
  return t < RECKON.THROW.FALL_AT ? lerp(at, RECKON.THROW.FALL_AT, (t - until) / (RECKON.THROW.FALL_AT - until)) : t;
}

export function newLiftShow() {
  /** Where everybody stood when the reckoning began. */
  let cast = new Map<string, { x: number; y: number }>();
  let scene = "";
  let last = new Map<string, { x: number; y: number }>();
  let berth = 0;
  let mercies: { from: string; to: string; at: number }[] = [];
  /** The needle of the scale, on a spring. */
  let needle = 0.03;
  let needleV = 0;
  const beats = new Set<string>();
  const fallRig: Rig = newRig();
  const bowRig: Rig = newRig();

  /** Runs `f` once per night. Skipped when we only walked in after it happened. */
  const beat = (name: string, due: boolean, since: number, f: () => void) => {
    if (!due || beats.has(name)) return;
    beats.add(name);
    if (since < 400) f();
  };

  const swing = (to: number, strain: Strain, clock: number, dt: number) => {
    const shiver = reducedMotion() ? 0 : Math.sin(clock * 0.031) * 0.016 * strain;
    needleV += ((to + shiver - needle) * 62 - needleV * 5) * dt;
    needle = clamp01(needle + needleV * dt);
  };

  const spot = (a: { x: number; y: number }): { x: number; y: number } => ({
    x: a.x * getPerspectiveScale(a.y),
    y: a.y * 0.86 - 30,
  });

  function mercy(from: string, to: string, clock: number): void {
    mercies.push({ from, to, at: clock });
  }

  /* ---------------- standing around ---------------- */

  function evening(q: LiftArgs): LiftDrawn {
    const { ctx, view, cam, clock, dt } = q;
    const report = view.report;
    // The scale speaks once everybody has sworn
    const strain: Strain = view.stage === "SWEAR" || !report ? 0 : STRAIN[report.load];
    swing(view.stage === "SWEAR" || !report ? 0 : NEEDLE[strain], strain, clock, dt);
    const list = q.actors;
    const byId = new Map(list.map((a) => [a.id, a]));
    const doomed = view.stage === "LAST_WORDS" ? (byId.get(view.doomed ?? "") ?? null) : null;

    berth += ((doomed ? 1 : 0) - berth) * (1 - Math.exp(-3.2 * dt));
    if (doomed) {
      for (const a of list) {
        if (a === doomed) continue;
        const dx = a.x - doomed.x || 1;
        const dy = (a.y - doomed.y) * 1.3;
        const d = Math.hypot(dx, dy) || 1;
        if (d < BERTH) {
          const go = (BERTH - d) * berth;
          a.x += (dx / d) * go;
          a.y += ((dy / d) * go) / 1.3;
          const r = Math.hypot(a.x / 248, a.y / 160);
          if (r > 1) {
            a.x /= r;
            a.y /= r;
          }
        }
        if (!a.walking) a.facing = facingToward(a.x, a.y, doomed.x, doomed.y);
      }
    }
    last = new Map(list.map((a) => [a.id, { x: a.x, y: a.y }]));

    for (const p of view.players) {
      const a = byId.get(p.id);
      if (!a || a.walking || a.act === "WEIGH") continue;
      const to = p.point ? byId.get(p.point) : undefined;
      if (view.stage === "SWEAR") {
        if (p.sworn) {
          a.act = "SWEAR";
          a.facing = "DOWN";
        }
      } else if (to && a !== doomed) {
        a.act = "POINT";
        a.aim = { x: to.x, y: to.y, z: 42 };
        a.facing = facingToward(a.x, a.y, to.x, to.y);
      } else if (a === doomed) {
        if (a.act !== "TALK") a.act = "PLEAD";
        if (!a.isSelf) a.facing = "DOWN";
      } else if (a.act === "IDLE" && (p.point === "NOBODY" || (view.stage === "TALK" && p.ready))) a.act = "WAIT";
    }

    const portrait = q.w < q.h;
    if (doomed) {
      const f = spot(doomed);
      glide(cam, f.x * 0.86, f.y * 0.8 + (portrait ? 0 : 8), portrait ? 0.5 : 0.42, 2.6, dt);
    } else glide(cam, 0, 0, 0, 5, dt);
    const proj = liftProjection(q.w, q.h, cam);

    const level = view.height + (reducedMotion() ? 0 : Math.sin(clock * 0.0006) * 0.012);
    proj.tilt = hanging(view.snapped, view.cables) + (reducedMotion() ? 0 : Math.sin(clock * 0.0011) * 0.004 + (strain ? Math.sin(clock * (0.003 + strain * 0.0016)) * 0.005 * strain : 0));
    const cables: CableState = { count: view.cables, snapped: view.snapped, strain, breaking: null };
    if (strain && !reducedMotion() && Math.random() < dt * (strain === 2 ? 1.5 : 0.5)) {
      cam.shake = Math.max(cam.shake, strain === 2 ? 0.32 : 0.18);
      q.particles.crumble(clock, strain * 5, 250, 150, 420);
    }
    const since = q.now - view.phaseStartedAt;
    if (view.stage === "SWEAR" && since < boarding(view.day).END && !reducedMotion()) {
      arrive(q, proj, list, level, cables, since);
      return { proj, actors: list, tags: null };
    }
    stand(q, proj, list, level, cables);

    if (doomed) {
      const p = worldToScreen(doomed.x, doomed.y, proj);
      drawCone(ctx, q.w, q.h, p.x, p.y, 116 * proj.baseScale * (1 + berth * 0.1), berth * 0.92);
    }
    return { proj, actors: list, tags: names(q, proj, list, byId) };
  }

  /** The empty table comes back up out of the dark, puts its leaves out, and everybody jumps on. */
  function arrive(q: LiftArgs, proj: RoomProjection, list: Actor[], level: number, cables: CableState, t: number): void {
    const { ctx, view, cam, clock, dpr, particles } = q;
    const T = boarding(view.day);
    const k = proj.baseScale;
    beat("lock", t >= T.LOCK_AT, t - T.LOCK_AT, () => {
      cam.shake = Math.max(cam.shake, 0.5);
      for (const x of [-90, 0, 90]) particles.puff(clock, x, x ? 50 : 95, 8, 110);
    });
    const open = ramp(t, T.LOCK_AT + 60, T.LOCK_AT + T.OPEN_MS);
    beat("open", open >= 1, t - T.LOCK_AT - T.OPEN_MS, () => {
      cam.shake = Math.max(cam.shake, 0.4);
      for (const x of [-260, -130, 0, 130, 260]) particles.puff(clock, x, 180 - Math.abs(x) * 0.6, 6, 80);
    });

    if (open < 1) {
      drawShaft(ctx, q.w, q.h, proj, level, view.surface, clamp01(level / view.surface));
      const rise = clamp01(t / T.LOCK_AT);
      const depth = 3200 * (1 - rise) ** 1.7;
      sunk(ctx, proj, depth, () => {
        drawLiftCables(ctx, proj, cables, clock, "ALL", open, 2.4 * (1 + depth / 900));
        rolled(ctx, proj, (flat) => {
          drawUnfolding(ctx, flat, dpr, view.platesToday, open);
          drawMasts(ctx, flat, open, cables.count - cables.snapped);
        });
        const m = worldToScreen(0, 0, proj);
        glowAt(ctx, m.x, m.y, 300 * k, "WARM", 0.3);
      });
      const dark = ramp(depth, 500, 3200);
      if (dark > 0) {
        const m = worldToScreen(0, 170, proj);
        glowAt(ctx, m.x, m.y, 420 * k, "DARK", dark * 0.9);
      }
      return;
    }

    // In the order the players sit in the view, so the sounds know who lands when
    const living = view.players.filter((p) => p.alive);
    let dip = 0;
    for (const a of list) {
      const i = living.findIndex((p) => p.id === a.id);
      if (i < 0) continue;
      const s = stepOn(view.day, i, living.length);
      const u = t - s.at;
      const to = { x: a.x, y: a.y };
      const side = Math.abs(to.x) > 12 ? Math.sign(to.x) : i % 2 ? 1 : -1;
      // Off the ledge of the shaft: through the back over the rail, or from the sides
      const back = to.y < -50 && Math.abs(to.x) < 130;
      const from = back ? { x: to.x * 1.25, y: -246 } : { x: side * 356, y: Math.min(60, to.y) };
      const land = back ? { x: to.x * 1.1, y: -150 } : { x: side * 246, y: Math.min(50, to.y) };
      a.alpha *= ramp(u, 0, 90);
      a.act = "IDLE";
      if (u < s.jump) {
        const f = clamp01(u / s.jump);
        a.x = lerp(from.x, land.x, f);
        a.y = lerp(from.y, land.y, f);
        a.z = Math.sin(f * Math.PI) * 46 + (1 - f) * 26;
        a.walking = false;
        a.act = "TEETER";
      } else {
        const f = clamp01((u - s.jump) / (s.ms - s.jump));
        const e = 1 - (1 - f) ** 2;
        a.x = lerp(land.x, to.x, e);
        a.y = lerp(land.y, to.y, e);
        a.walking = f < 0.94;
        a.walk = u * 0.013;
        beat(`on:${a.id}`, true, u - s.jump, () => {
          cam.shake = Math.max(cam.shake, 0.2);
          particles.puff(clock, land.x, land.y, 6, 70);
        });
        // The ropes take the weight
        const since = u - s.jump;
        dip += Math.exp(-since / 130) * Math.sin(clamp01(since / 260) * Math.PI) * 13;
      }
      if (a.walking || u < s.jump) a.facing = facingToward(a.x, a.y, to.x, to.y);
    }
    ctx.save();
    ctx.translate(0, dip * k);
    stand(q, proj, list.filter((a) => a.alpha > 0.01), level, cables);
    ctx.restore();
  }

  /** Who points where, and everybody's name. */
  function names(q: LiftArgs, proj: RoomProjection, list: Actor[], byId: Map<string, Actor>): Box[] {
    const { ctx, view, clock } = q;
    const counts = new Map<string, number>();
    if (view.stage === "POINT" || view.stage === "LAST_WORDS")
      for (const p of view.players) if (p.point && p.point !== "NOBODY" && p.alive) counts.set(p.point, (counts.get(p.point) ?? 0) + 1);
    // The server counts, fingers for NOBODY included: red only ever means "goes over if the clock stops now"
    const marked = view.goingOver;
    for (const p of view.players) {
      const from = byId.get(p.id);
      const to = p.point ? byId.get(p.point) : undefined;
      if (from && to && counts.size) drawAccusation(ctx, proj, from, to, to.id === marked ? "DOOMED" : from.isSelf ? "MINE" : "NORMAL", clock);
    }
    mercies = mercies.filter((m) => clock - m.at < 700);
    for (const m of mercies) {
      const from = byId.get(m.from);
      const to = byId.get(m.to);
      if (from && to) drawAccusation(ctx, proj, from, to, "DOOMED", clock, (clock - m.at) / 700);
    }
    const f = freeRect(q.w, q.h, q.cam.inset);
    const size = Math.min(f.w, f.h * 1.5) < 420 ? 12 : 13;
    return drawTags(
      ctx,
      list.map((a): Tag => {
        const at = worldToScreen(a.x, a.y, proj, a.z + (a.act === "SWEAR" ? 92 : 84) * a.look.heightScale);
        return {
          x: at.x, y: at.y, text: a.name, color: a.id === q.selectedId ? AMBER : a.tagColor, size,
          count: counts.get(a.id), doomed: a.id === marked, voice: a.loud,
          mark: q.targets.includes(a.id) ? (a.id === q.targetId ? "HOT" : "COLD") : undefined,
        };
      }),
      f, clock
    );
  }

  /** Shaft, deck, people, cables. */
  function stand(
    q: LiftArgs, proj: RoomProjection, list: Actor[], level: number, cables: CableState,
    extra?: { dropped: number; over: (() => void) | null }
  ): void {
    const { ctx, w, h, view, clock, dpr } = q;
    const day = clamp01(level / view.surface);
    drawShaft(ctx, w, h, proj, level, view.surface, day);
    const k = proj.baseScale;
    list.sort((a, b) => a.y - b.y);
    const deck = () => {
      rolled(ctx, proj, (flat) => {
        drawDeck(ctx, flat, dpr, view.platesToday);
        drawScraps(ctx, flat);
        drawCandles(ctx, flat, clock, 1 - day * 0.5, 0);
        drawScale(ctx, flat, needle);
      });
      const m = worldToScreen(0, -6, proj);
      const swing = reducedMotion() ? 0 : Math.sin(clock * 0.0009) * 12 * k;
      glowAt(ctx, m.x + swing, m.y, 330 * k, day > 0.6 ? "DAY" : "COLD", 0.26 + day * 0.16, 0.62);
      const one = (a: Actor) => {
        a.light = -Math.max(-1, Math.min(1, a.x / 170));
        drawActor(ctx, proj, a, { time: clock, ring: a.isSelf ? "rgba(184,201,74,0.8)" : a.id === q.selectedId ? AMBER : null, rim: LIFT_LIGHT });
      };
      for (const a of list) if (a.y < -14) one(a);
      const whole = extra && extra.dropped > 0 ? 0 : cables.count - cables.snapped;
      rolled(ctx, proj, (flat) => drawMasts(ctx, flat, 1, whole));
      if (extra && extra.dropped > 0) drawLiftCables(ctx, proj, { ...cables, snapped: cables.count, breaking: null }, clock, "STUBS");
      else drawLiftCables(ctx, proj, cables, clock);
      for (const a of list) if (a.y >= -14) one(a);
    };
    if (extra && extra.dropped > 0) {
      sunk(ctx, proj, extra.dropped, deck);
      drawLiftCables(ctx, proj, { ...cables, snapped: cables.count, breaking: null }, clock, "ABOVE");
      const dark = ramp(extra.dropped, 1500, 6500);
      if (dark > 0) {
        const m = worldToScreen(0, 60, proj);
        glowAt(ctx, m.x, m.y, 460 * k, "DARK", dark);
        glowAt(ctx, m.x, m.y, 300 * k, "DARK", dark);
      }
    } else deck();
    extra?.over?.();
  }

  /* ---------------- the reckoning ---------------- */

  function reckoning(q: LiftArgs): LiftDrawn {
    const { ctx, view, cam, clock, dt, particles } = q;
    const report = view.report!;
    const since = q.now - view.phaseStartedAt;
    const thrownId = report.thrownId;
    const T = thrownId ? RECKON.THROW : RECKON.CALM;
    const climbing = since - T.CLIMB_AT;
    const wrong = report.outcome === "WRONG";
    const strained = report.outcome === "STRAINED";
    /** They wanted this. */
    const hooked = !!report.hooked;
    const list = q.actors;
    if (!cast.size) {
      cast = new Map(last);
      for (const a of list) if (!cast.has(a.id)) cast.set(a.id, { x: a.x, y: a.y });
    }
    const thrown = thrownId ? view.players.find((p) => p.id === thrownId) : undefined;
    const portrait = q.w < q.h;

    let body: Actor | null = null;
    const crowd: Actor[] = [];
    for (const a of list) {
      const p = cast.get(a.id) ?? { x: a.x, y: a.y };
      a.x = p.x;
      a.y = p.y;
      a.walking = false;
      a.act = "IDLE";
      a.aim = null;
      if (a.id === thrownId) body = a;
      else crowd.push(a);
    }

    const t = held(since);
    let over: (() => void) | null = null;
    if (body && thrown) {
      const from = cast.get(body.id)!;
      const E0 = { x: from.x * 0.42, y: 110 };
      const E1 = { x: E0.x, y: 180 };
      const back = ramp(t, 0, T.PUSH_AT - 80);
      const push = ramp(t, T.PUSH_AT, T.FALL_AT);
      body.x = lerp(from.x, E0.x, back);
      body.y = lerp(lerp(from.y, E0.y, back), E1.y, push);
      body.facing = "UP";
      const exit = body.look.exit;
      const calm = exit === "SALUTE" || exit === "FOLDED";
      if (hooked) {
        // No begging. They walk to the edge by themselves and open their arms
        body.walk = t * 0.009;
        body.walking = back > 0.05 && back < 0.95;
        body.facing = "DOWN";
        body.act = body.walking || t < 200 ? "IDLE" : "GLEE";
        body.tilt = -0.06 * push * (E0.x < 0 ? -1 : 1);
      } else if (t < T.PUSH_AT) {
        // Two of them have made their peace with it; the rest have not
        body.act = calm ? "EXIT" : t < 260 ? "PLEAD" : "FLINCH";
        body.k = 0.2;
        body.walk = t * 0.011;
        body.walking = back > 0.05 && back < 0.95;
        body.facing = "DOWN";
        if (calm) body.k = 0;
        else if (body.walking) body.act = "PLEAD";
      } else {
        body.act = calm ? "EXIT" : "TEETER";
        body.k = 0;
        body.facing = "DOWN";
        body.tilt = Math.sin(push * Math.PI * 1.5) * 0.2;
      }
      closeIn(view, crowd, body, thrownId!, t, T, wrong);
      const drop = since - T.FALL_AT;
      if (drop > 0) {
        const b = body;
        // Whoever runs gets a moment of thin air for it
        const fall = Math.max(0, drop - (exit === "RUN" && !hooked ? 430 : 90));
        b.act = hooked ? "GLEE" : "EXIT";
        b.k = drop / 1000;
        if (!hooked) b.rig = fallRig;
        b.y = E1.y + ramp(drop, 0, 260) * 16;
        b.z = Math.sin(Math.min(1, drop / 420) * Math.PI) * 30;
        b.tilt = 0;
        const way = E0.x < 0 ? -1 : 1;
        b.spin = hooked ? way * 0.35 * b.k : exitSpin(exit, b.k, way);
        b.alpha = 1 - ramp(drop, 1500, 1850);
        body = null;
        if (drop < 1850) {
          over = () => {
            sunk(ctx, proj, fallDepth(fall), () => {
              if (drop < 160) return;
              drawActor(ctx, proj, b, { time: clock, airborne: true, rim: "rgba(236,232,206,0.95)" });
            });
            if (drop < 160) drawActor(ctx, proj, b, { time: clock, airborne: true });
          };
        }
      }
    }

    /* camera: in on the edge, over it, and back */
    if (thrown && since < T.FALL_AT) glide(cam, (cast.get(thrown.id)?.x ?? 0) * 0.36, portrait ? 62 : 66, portrait ? 0.42 : 0.44, 3.6, dt);
    else if (hooked && since > T.NAME_AT && since < T.CLIMB_AT - 250) glide(cam, 0, portrait ? 80 : 168, portrait ? 0.04 : -0.2, 2.6, dt);
    else if (thrown && since < T.NAME_AT + 300) glide(cam, 0, portrait ? 60 : 104, portrait ? 0.04 : -0.2, 3.6, dt);
    else if (wrong && climbing > 500 && view.snapped >= view.cables) glide(cam, 0, portrait ? 60 : 90, portrait ? 0 : -0.18, 2.4, dt);
    else glide(cam, 0, 0, 0, 2.6, dt);
    beat("push", since > T.PUSH_AT + 120 && !!thrown, since - T.PUSH_AT, () => {
      cam.shake = Math.max(cam.shake, 0.8);
      cam.kickY = 20;
      particles.puff(clock, cast.get(thrownId!)!.x * 0.42, 120, 12, 100);
    });

    /* the lift itself */
    const before = view.height - report.climbed;
    let level = before;
    let dropped = 0;
    const lost = wrong && view.snapped >= view.cables;
    const already = view.snapped - (wrong ? 1 : 0);
    let tilt = hanging(already, view.cables);
    if (climbing > 0) {
      if (wrong) {
        const s = cableSide(view.snapped - 1);
        const swing = Math.exp(-climbing / 420) * Math.cos(climbing / 95);
        // The last one leaves it as crooked as it was
        tilt += (lost ? s * -0.4 * HANG * swing : s * HANG * (1 + 1.5 * swing)) * ramp(climbing, 0, 90);
        level = before - 0.2 * (1 - Math.exp(-climbing / 110)) - 0.09 * Math.sin(climbing / 70) * Math.exp(-climbing / 330);
        if (lost) dropped = dropDepth(climbing - 780);
      } else level = before + report.climbed * climbCurve(climbing, T.CLIMB_MS, strained);
      beat("climb", true, climbing, () => {
        cam.shake = Math.max(cam.shake, wrong ? 1.25 : strained ? 0.8 : 0.45);
        cam.kickY = wrong ? -46 : -14;
        if (wrong) {
          particles.crumble(clock, 60, 260, 170, 420);
          particles.puff(clock, cableSide(view.snapped - 1) * 250, -10, 22, 150, 30);
        }
      });
      beat("gone", lost && climbing > 780, climbing - 780, () => {
        cam.shake = 1.4;
        particles.crumble(clock, 70, 320, 220, 460);
      });
      if (strained && climbing < T.CLIMB_MS && !reducedMotion()) {
        // One jolt per heave
        const n = Math.floor((climbing / T.CLIMB_MS) * 5);
        beat(`heave${n}`, true, 0, () => {
          cam.shake = Math.max(cam.shake, 0.6);
          cam.kickY = 10;
          particles.crumble(clock, 14, 260, 170, 420);
        });
      }
      for (const a of crowd) {
        a.k = clamp01(climbing / (wrong ? 2600 : 3000));
        if (wrong && lost && climbing > 780) {
          a.act = "FALL";
          a.z = Math.min(60, (climbing - 780) * 0.12);
        } else if (wrong && climbing < 1900) {
          a.act = climbing < 520 ? "TEETER" : "BUCKLE";
          a.x += cableSide(view.snapped - 1) * ramp(climbing, 60, 700) * 24;
        } else if (strained && climbing < T.CLIMB_MS + 300) {
          a.act = "BUCKLE";
          a.k = 0.3;
        } else if (!wrong && climbing < T.CLIMB_MS) a.facing = "DOWN";
      }
    }
    let strain: Strain = STRAIN[report.load];
    if (wrong) strain = climbing > 700 ? 0 : since > T.ROLE_AT ? 2 : strain;
    else if (climbing > T.CLIMB_MS) strain = 0;
    else if (strained && climbing > 0) strain = 2;
    swing(NEEDLE[strain], strain, clock, dt);
    const cables: CableState = {
      count: view.cables, snapped: wrong && climbing > 0 ? view.snapped : already, strain, breaking: wrong && climbing > 0 ? climbing : null,
    };
    const proj = liftProjection(q.w, q.h, cam);
    proj.tilt = tilt;
    const everyone = body ? [...crowd, body] : crowd;
    stand(q, proj, everyone, level, cables, { dropped, over });

    const encore = hooked ? (since - T.ROLE_AT) / (T.CLIMB_AT - T.ROLE_AT - 150) : -1;
    if (thrown && encore > 0 && encore < 1) takeBow(q, proj, thrown, encore);
    if (thrown) {
      // The light leaves with them
      const lit = 1 - ramp(since, T.FALL_AT + 500, T.NAME_AT);
      const p = body ? worldToScreen(body.x, body.y, proj) : worldToScreen(cast.get(thrownId!)!.x * 0.42, 180, proj);
      drawCone(ctx, q.w, q.h, p.x, p.y, (body ? 128 : 170) * proj.baseScale, 0.86 * lit);
      const thud = since - (T.FALL_AT + 1720);
      if (thud > 0 && thud < 900) {
        // Very far down, something lands
        const v = worldToScreen(0, 0, proj);
        const y = v.y + 300 * proj.baseScale;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const r = (4 + (thud / 900) * 26) * proj.baseScale;
          ctx.fillStyle = `rgba(186,184,164,${0.34 * (1 - thud / 900)})`;
          ctx.beginPath();
          ctx.arc(v.x + Math.cos(a) * r, y + Math.sin(a) * r * 0.5, (3 + (thud / 900) * 8) * proj.baseScale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      beat("thud", thud > 0, thud, () => (cam.shake = Math.max(cam.shake, 0.4)));
    }
    return { proj, actors: everyone, tags: null };
  }

  /** Far down, the light finds them once more: on their feet, and very pleased. */
  function takeBow(q: LiftArgs, proj: RoomProjection, p: PlayerView, k: number): void {
    const { ctx, clock } = q;
    const on = ramp(k, 0, 0.1) * (1 - ramp(k, 0.9, 1));
    const lip = worldToScreen(0, 180, proj);
    const b = proj.baseScale;
    const at = { x: lip.x, y: lip.y + 176 * b };
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = on;
    const beam = ctx.createLinearGradient(0, lip.y + 50 * b, 0, at.y);
    beam.addColorStop(0, "rgba(196,200,170,0)");
    beam.addColorStop(1, "rgba(196,200,170,0.13)");
    ctx.fillStyle = beam;
    for (let i = 0; i < 3; i++) {
      const w = 1 + i * 0.2;
      ctx.beginPath();
      ctx.moveTo(at.x - 34 * w * b, lip.y + 58 * b);
      ctx.lineTo(at.x + 34 * w * b, lip.y + 58 * b);
      ctx.lineTo(at.x + 62 * w * b, at.y + 6 * b);
      ctx.lineTo(at.x - 62 * w * b, at.y + 6 * b);
      ctx.fill();
    }
    ctx.restore();
    glowAt(ctx, at.x, at.y, 104 * b, "COLD", 0.8 * on, 0.4);
    const a = newActor(p.id, p.name, inmateLook(p.look), 0, 0);
    a.act = "BOW";
    a.k = k;
    a.facing = "RIGHT";
    a.alpha = on;
    a.rig = bowRig;
    drawActor(ctx, { cx: at.x, cy: at.y, baseScale: b * 1.08, camX: 0, camY: 0 }, a, { time: clock, rim: "rgba(255,244,206,0.95)" });
  }

  /** The ones who pointed get there first, and they do the pushing. */
  function closeIn(view: PitView, crowd: Actor[], body: Actor, thrownId: string, t: number, T: typeof RECKON.THROW | typeof RECKON.CALM, wrong: boolean): void {
    const voted = new Set(view.players.filter((p) => p.point === thrownId).map((p) => p.id));
    const order = [...crowd].sort((a, b) => Number(voted.has(b.id)) - Number(voted.has(a.id)) || Math.abs(a.x - body.x) - Math.abs(b.x - body.x));
    const front = Math.min(5, order.length);
    const lay = (row: Actor[], r: number, y: number) => {
      row.sort((a, b) => a.x - b.x);
      row.forEach((a, i) => {
        const u = row.length > 1 ? i / (row.length - 1) - 0.5 : 0.08;
        const to = { x: body.x + u * r * 2.1, y: y - (1 - (u * 2) ** 2) * r * 0.42 };
        const p = cast.get(a.id)!;
        const go = ramp(t, i * 34, T.PUSH_AT - 40);
        a.x = lerp(p.x, to.x, go);
        a.y = lerp(p.y, to.y, go);
        a.walking = go > 0.02 && go < 0.97;
        a.walk = t * 0.012 + i;
        a.facing = facingToward(a.x, a.y, body.x, body.y + 30);
      });
    };
    lay(order.slice(0, front), 62, 84);
    if (order.length > front) lay(order.slice(front), 112, 20);

    const hands = Math.min(3, Math.max(1, voted.size), front);
    const near = [...order.slice(0, front)].sort((a, b) => Math.abs(a.x - body.x) - Math.abs(b.x - body.x));
    const act = (a: Actor, what: Act, k = 0.5) => {
      a.act = what;
      a.k = k;
    };
    near.forEach((a, i) => {
      if (t < T.PUSH_AT - 120) return;
      if (i < hands && t < T.FALL_AT + 260) {
        act(a, "SHOVE", clamp01((t - T.PUSH_AT + 60) / 760));
        a.aim = { x: body.x, y: body.y, z: 46 };
        a.y += Math.sin(clamp01((t - T.PUSH_AT) / 560) * Math.PI * 0.6) * 30;
      } else if (t > T.FALL_AT + 300 && t < T.NAME_AT + 500 && i % 2 === 0) {
        // Looking after them
        a.y += 34 * ramp(t, T.FALL_AT + 300, T.FALL_AT + 700);
        act(a, "PEEK");
        a.facing = "DOWN";
      } else a.facing = "DOWN";
    });
    if (t > T.ROLE_AT) order.forEach((a, i) => {
      // Now they know who it was
      if (wrong) act(a, i % 3 === 0 ? "PLEAD" : i % 3 === 1 ? "FLINCH" : "WAIT", 0.3);
      else act(a, i % 3 === 1 ? "WAIT" : "IDLE");
      a.facing = i % 2 ? "DOWN" : a.x > 0 ? "LEFT" : "RIGHT";
    });
  }

  /* ---------------- after the last night ---------------- */

  function sharedFocus(q: LiftArgs): Focus {
    return q.w > q.h ? { x: q.w * 0.4, y: 0, w: q.w * 0.6, h: q.h } : { x: 0, y: 0, w: q.w, h: q.h * 0.45 };
  }

  /** The lift made it, and you were on it. */
  function dawn(q: LiftArgs, f: Focus, t: number): RoomProjection {
    const { ctx, cam } = q;
    const base = Math.min(f.w / 700, f.h / 620);
    const rise = 1 - ramp(t, 0, 2.2);
    const proj: RoomProjection = { cx: f.x + f.w * 0.5 + cam.shakeX, cy: f.y + f.h * 0.63 + cam.shakeY, baseScale: base, camX: 0, camY: 0 };
    drawDawn(ctx, q.w, q.h, f, proj);
    // It made it up here on whatever rope was left
    const lift: RoomProjection = { ...proj, cy: proj.cy + rise * 120 * base, tilt: hanging(q.view.snapped, q.view.cables) * 0.75 };
    rolled(ctx, lift, (flat) => {
      drawDeck(ctx, flat, q.dpr, q.view.platesToday);
      drawMasts(ctx, flat, 1, q.view.cables - q.view.snapped);
    });
    drawLiftCables(ctx, lift, { count: q.view.cables, snapped: q.view.snapped, strain: 0, breaking: null }, q.clock);
    const list = q.actors;
    list.forEach((a, i) => {
      const n = list.length;
      const u = n > 1 ? i / (n - 1) - 0.5 : 0;
      a.x = u * Math.min(360, n * 78);
      a.y = 20 + (i % 2) * 58 - Math.abs(u) * 40;
      a.z = 0;
      a.walking = false;
      a.act = i % 3 === 1 ? "IDLE" : "SHIELD";
      a.facing = i % 3 === 2 ? "LEFT" : i % 3 === 1 ? "DOWN" : "RIGHT";
      a.light = 0.8;
      a.warm = 0.6;
    });
    list.sort((a, b) => a.y - b.y);
    for (const a of list) drawLongShadow(ctx, lift, a);
    for (const a of list) drawActor(ctx, lift, a, { time: q.clock, rim: "rgba(255,240,200,0.85)" });
    drawRays(ctx, f, proj, t);
    // Eyes that have not seen the sun in days
    const blind = 1 - ramp(t, 0.1, 2.4);
    if (blind > 0) {
      ctx.fillStyle = `rgba(246,236,204,${blind})`;
      ctx.fillRect(0, 0, q.w, q.h);
    }
    drawTags(
      ctx,
      list.map((a) => {
        const at = worldToScreen(a.x, a.y, lift, 86 * a.look.heightScale);
        return { x: at.x, y: at.y, text: a.name, color: a.tagColor, size: 13 };
      }),
      f
    );
    return lift;
  }

  /** Stuck between two levels. Everybody looks down, and somebody laughs all the way. */
  function hookedEnd(q: LiftArgs, f: Focus, t: number): RoomProjection {
    const { ctx, view, clock } = q;
    const still = reducedMotion();
    const base = Math.min(f.w / 660, f.h / 640);
    const proj: RoomProjection = { cx: f.x + f.w * 0.5, cy: f.y + f.h * 0.5, baseScale: base, camX: 0, camY: 0 };
    drawShaft(ctx, q.w, q.h, proj, view.height + 0.36, view.surface, 0);
    const list = q.actors;
    const n = list.length;
    // Past the front edge, where everybody can see it, every nine seconds
    const lap = still ? 0.42 : ((t - 0.7) % 9) / 2.6;
    const side = Math.floor(Math.max(0, t - 0.7) / 9) % 2 ? -1 : 1;
    list.sort((a, b) => a.x - b.x);
    list.forEach((a, i) => {
      const u = n > 1 ? i / (n - 1) - 0.5 : 0;
      a.x = u * Math.min(392, n * 62);
      a.y = 128 - Math.abs(u) * 78 - (i % 2) * 20;
      a.z = 0;
      a.walking = false;
      a.act = "PEEK";
      a.facing = "DOWN";
      a.aim = null;
    });
    const s = cableSide(Math.max(0, view.snapped - 1));
    proj.tilt = view.snapped ? s * HANG + (still ? 0 : Math.sin(clock * 0.0008) * 0.012) : 0;
    needle = NEEDLE[2];
    stand(q, proj, list, view.height + 0.36, { count: view.cables, snapped: view.snapped, strain: 2, breaking: null });
    const deep = ctx.createLinearGradient(0, f.y + f.h * 0.74, 0, f.y + f.h * 1.08);
    deep.addColorStop(0, "rgba(5,6,5,0)");
    deep.addColorStop(1, "rgba(5,6,5,1)");
    ctx.fillStyle = deep;
    ctx.fillRect(0, f.y + f.h * 0.74, q.w, q.h);
    const p = view.players.find((o) => o.id === view.baitWon);
    if (p && t > 0.7 && lap < 1) {
      const a = newActor(p.id, "", inmateLook(p.look), 0, 0);
      a.shadow = true;
      a.act = "GLEE";
      a.rig = bowRig;
      const k = base * 2.5;
      const y = lerp(f.y - 90 * k, f.y + f.h + 100 * k, still ? lap : lap ** 1.25);
      const x = f.x + f.w * (0.5 + side * 0.27) + Math.sin(lap * 4) * 10 * k;
      a.spin = side * (-0.5 + lap * 1.1);
      drawActor(ctx, { cx: x, cy: y, baseScale: k, camX: 0, camY: 0 }, a, { time: clock, airborne: true, rim: "rgba(236,232,206,0.95)" });
    }
    ctx.fillStyle = `rgba(4,5,4,${1 - ramp(t, 0, 1.1)})`;
    ctx.fillRect(0, 0, q.w, q.h);
    return proj;
  }

  function lostCables(q: LiftArgs, f: Focus, t: number): RoomProjection {
    const base = Math.min(f.w / 700, f.h / 560);
    const proj: RoomProjection = { cx: f.x + f.w * 0.5, cy: f.y + f.h * 0.42, baseScale: base, camX: 0, camY: 0 };
    drawShaft(q.ctx, q.w, q.h, proj, q.view.height, q.view.surface, 0);
    glowAt(q.ctx, proj.cx, proj.cy + 260 * base, 330 * base, "DARK", 1);
    drawBrokenCables(q.ctx, f, base, t);
    q.ctx.fillStyle = `rgba(4,5,4,${1 - ramp(t, 0, 1.6)})`;
    q.ctx.fillRect(0, 0, q.w, q.h);
    return proj;
  }

  return {
    mercy,
    /** Forget last night. */
    reset(key: string) {
      if (key === scene) return;
      scene = key;
      cast = new Map();
      last = new Map();
      beats.clear();
      mercies = [];
      berth = 0;
      Object.assign(fallRig, newRig());
      Object.assign(bowRig, newRig());
    },
    draw(q: LiftArgs): LiftDrawn {
      return q.view.phase === "RECKONING" && q.view.report ? reckoning(q) : evening(q);
    },
    /** null: the feast, which belongs to the cell. */
    ending(q: LiftArgs, feast: (f: Focus, t: number) => RoomProjection): LiftDrawn {
      const { view } = q;
      const t = Math.max(0, (q.now - view.phaseStartedAt) / 1000);
      const f = sharedFocus(q);
      const inmate = view.me.role === "INMATE";
      let proj: RoomProjection;
      if (view.winner === "BAIT") proj = hookedEnd(q, f, t);
      else if (view.winner === "INMATES" && view.me.alive && inmate) proj = dawn(q, f, t);
      else if (view.winner === "INMATES") {
        drawLeftBelow(q.ctx, q.w, q.h, f, t, Math.max(1, q.actors.length));
        proj = liftProjection(q.w, q.h, q.cam);
      } else if (inmate && view.snapped >= view.cables) proj = lostCables(q, f, t);
      else proj = feast(f, t);
      return { proj, actors: [], tags: null };
    },
  };
}
