"use client";

import React, { useEffect, useState } from "react";
import type { PitCanvasHandle, PitContext } from "@/components/game/PitCanvas";
import { BonePlateIcon, DownIcon, MouthIcon, PlateIcon, SkullIcon, TickIcon, UpIcon } from "@/components/icons/PrisonIcons";
import { RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { Portrait } from "./Portrait";
import type { Layout } from "./layout";
import { ChatInput, ChatLog, HoldKey, Key, Keycap, Stick, secs, useNow, type Act } from "./parts";
import { foodSide, nameOf, noteText } from "./words";

export interface FeedHudProps {
  view: PitView;
  act: Act;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  onTyping: (typing: boolean) => void;
  layout: Layout;
}

/** Where the food is. The one thing everybody in a cell wants to know. */
function Food({ view, now }: { view: PitView; now: number }) {
  const { where, nextAt } = view.slab;
  const left = secs(nextAt ?? now, now);
  const big = "pit-onscene flex items-center gap-3 font-display text-4xl uppercase leading-none tabular-nums touch:text-3xl land:text-2xl";
  if (where === "HERE") {
    const hot = left <= 3;
    return (
      <div className="flex flex-col items-center gap-2">
        <span className={`${big} ${hot ? "text-pit-alarm" : "text-pit-signal"}`}>
          LEAVES IN
          <span key={left} className={`text-6xl touch:text-5xl land:text-4xl ${hot ? "pit-tick" : ""}`}>
            {left}
          </span>
        </span>
        <span className="block h-1.5 w-60 bg-pit-void/80" aria-hidden="true">
          <span
            className={`block h-full ${hot ? "bg-pit-alarm" : "bg-pit-signal"}`}
            style={{ width: `${Math.max(0, Math.min(1, ((nextAt ?? now) - now) / RULES.SLAB_STOP_MS)) * 100}%` }}
          />
        </span>
      </div>
    );
  }
  if (where === "COMING") {
    return (
      <span className={`${big} text-pit-bone`}>
        FOOD IN <span className="text-6xl touch:text-5xl land:text-4xl">{left}</span>
      </span>
    );
  }
  if (where === "ABOVE") {
    const below = foodSide(view) === "BELOW";
    return (
      <span className={`${big} text-pit-bone`}>
        {below ? <DownIcon className="h-7 w-7" /> : <UpIcon className="h-7 w-7" />}
        FOOD {foodSide(view)}
      </span>
    );
  }
  const lift = secs(view.phaseEndsAt, now);
  return (
    <span className={`${big} text-pit-bone/80`}>
      LIFT IN <span className="text-5xl touch:text-4xl">{lift}</span>
    </span>
  );
}

/** One line, day one only, and only about the next thing to do. */
function coach(view: PitView, ctx: PitContext): string {
  const { me } = view;
  if (view.day > 1 || ctx.peeking || ctx.riding) return "";
  const glutton = me.role === "GLUTTON";
  if (view.slab.where === "HERE") {
    if (me.ateToday === 0) return ctx.eat ? "" : "Walk to the food.";
    return glutton ? "Eat another. Nobody is looking." : "One is enough. Leave some.";
  }
  if (!view.winch.done) return ctx.crank ? "" : `${glutton ? "Jam" : "Pull"} the chain on the left.`;
  return view.floors > me.floor ? "Look down the hole." : "";
}

function Life({ view, className = "" }: { view: PitView; className?: string }) {
  const { me } = view;
  const cost = RULES.LIFE_NIGHT;
  const starving = me.life <= cost;
  const keep = Math.max(0, me.life - cost);
  return (
    <div className={`pit-onscene ${className}`}>
      <div className="flex items-end justify-between gap-3">
        <span className="flex items-end gap-2 font-display leading-none">
          <span key={Math.round(me.life)} className={`pit-tick text-5xl tabular-nums touch:text-4xl ${starving ? "text-pit-alarm" : "text-pit-bone"}`}>
            {Math.round(me.life)}
          </span>
          <span className="pb-0.5 text-xl text-pit-bone/80">LIFE</span>
        </span>
        <span className="flex items-center pb-0.5" role="img" aria-label={`${me.ateToday} plates eaten today`}>
          {me.ateToday === 0 && <BonePlateIcon className="h-7 w-7 text-pit-bone/60" />}
          {Array.from({ length: me.ateToday }, (_, i) => (
            <PlateIcon key={i} className={`h-7 w-7 ${i > 0 ? "-ml-2 text-pit-alarm" : "text-pit-bone"}`} />
          ))}
        </span>
      </div>
      <div
        className="relative mt-1.5 flex h-4 bg-pit-void/85 touch:h-3"
        role="meter"
        aria-label="Life"
        aria-valuenow={Math.round(me.life)}
        aria-valuemin={0}
        aria-valuemax={RULES.LIFE_MAX}
        style={{ boxShadow: "0 0 0 2px #0c0d0b" }}
      >
        <span className="bg-pit-bone transition-[width] duration-300" style={{ width: `${keep}%` }} />
        <span
          className="transition-[width] duration-300"
          style={{ width: `${Math.min(me.life, cost)}%`, background: "repeating-linear-gradient(135deg,#c62828 0 4px,#4a1715 4px 8px)" }}
        />
      </div>
      <div className="mt-1.5 flex font-mono text-[13px] font-bold leading-none">
        {starving ? (
          <span className="bg-pit-blood px-1.5 py-1 font-display text-lg uppercase leading-none tracking-wide text-[#fff6ea]">EAT OR DIE</span>
        ) : (
          <span className="whitespace-nowrap text-pit-bone/85" style={{ marginLeft: `min(${keep}%, 55%)` }}>
            TONIGHT −{cost}
          </span>
        )}
      </div>
    </div>
  );
}

/** What was under the bunk. Gets a tick once it is done. */
export function NoteScrap({ view, className = "" }: { view: PitView; className?: string }) {
  if (!view.me.note) return null;
  const done = view.me.noteDone;
  return (
    <div className={`pit-paper relative w-fit px-4 py-2.5 font-mono text-sm font-bold leading-snug ${className}`} style={{ rotate: "-2deg" }}>
      <span className={done ? "line-through decoration-2 opacity-60" : ""}>{noteText(view)}</span>
      <span className="ml-3 whitespace-nowrap text-[#7a1414]">+{RULES.LIFE_NOTE}</span>
      {done && <TickIcon className="pit-stamp absolute -right-0 -top-1 h-9 w-9 text-[#7a1414]" />}
    </div>
  );
}

function Actions({ view, ctx, controls, now }: FeedHudProps & { now: number }) {
  const { me, winch } = view;
  const c = controls.current;
  const eating = me.eatEndsAt > now ? 1 - (me.eatEndsAt - now) / RULES.EAT_MS : 0;
  // The server only reports now and then; in between the chain keeps coming down
  const hands = view.players.filter((p) => p.floor === me.floor && p.doing === "CRANK").length;
  const pulled = Math.min(1, winch.progress + (hands * Math.max(0, now - view.serverNow)) / RULES.WINCH_WORK_MS);
  const wait = Math.max(0, me.shoveReadyAt - now);
  if (me.stunUntil > now) {
    return <span className="pit-stamp bg-pit-blood px-5 py-3 font-display text-3xl uppercase leading-none text-[#fff6ea]">KNOCKED DOWN</span>;
  }
  return (
    <>
      {ctx.eat && (
        <HoldKey cap="E" tone={me.ateToday > 0 ? "dark" : "go"} fill={eating} onDown={() => c?.interactDown()} onUp={() => c?.interactUp()}>
          EAT
        </HoldKey>
      )}
      {ctx.crank && !ctx.eat && (winch.jammed || !winch.done) && (
        <HoldKey
          hold
          cap="E"
          tone="go"
          fill={me.cranking === "JAM" ? 0 : pulled}
          onDown={() => c?.interactDown()}
          onUp={() => c?.interactUp()}
        >
          {winch.jammed && me.job === "MECHANIC" ? "FIX" : "PULL"}
        </HoldKey>
      )}
      {ctx.jam && !winch.done && (
        <HoldKey hold cap="Q" tone="blood" fill={me.cranking === "JAM" ? pulled : 0} disabled={me.jamsLeft <= 0} onDown={() => c?.jamDown()} onUp={() => c?.jamUp()}>
          JAM
        </HoldKey>
      )}
      {ctx.forge && (
        <HoldKey cap="G" tone="blood" onDown={() => c?.forge()}>
          FAKE
        </HoldKey>
      )}
      {(ctx.ride || ctx.riding) && (
        <HoldKey cap="F" onDown={() => c?.ride()}>
          {ctx.riding ? "GET OFF" : "RIDE"}
        </HoldKey>
      )}
      {wait > 0 ? (
        <HoldKey cap="SPACE" disabled fill={1 - Math.min(1, wait / RULES.SHOVE_COOLDOWN_MS)} onDown={() => {}}>
          SHOVE {Math.ceil(wait / 1000)}
        </HoldKey>
      ) : (
        ctx.shoveTarget && (
          <HoldKey cap="SPACE" onDown={() => c?.shove()}>
            SHOVE {nameOf(view, ctx.shoveTarget)}
          </HoldKey>
        )
      )}
    </>
  );
}

/** One line down the shaft. Only there when asked for. */
function Shout({ act, onTyping, className = "" }: { act: Act; onTyping: (on: boolean) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (e.target as HTMLElement | null)?.closest("input, button, a, [role=dialog]")) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (open) {
    return <ChatInput act={act} onFocus={onTyping} placeholder="SHOUT" autoFocus onDone={() => setOpen(false)} className={`w-72 ${className}`} />;
  }
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className={`pit-onscene pointer-events-auto flex min-h-11 items-center gap-2 font-display text-xl uppercase leading-none text-pit-bone/85 hover:text-pit-bone ${className}`}
    >
      <Keycap>ENTER</Keycap>
      <MouthIcon className="h-6 w-6" />
      SHOUT
    </button>
  );
}

/** A call does not stop at the cell walls, so people have to. */
function Quiet() {
  return (
    <span className="pit-onscene flex items-center gap-2 font-display text-2xl uppercase leading-none text-pit-amber land:text-xl">
      <span className="relative">
        <MouthIcon className="h-8 w-8" />
        <span className="absolute inset-x-0 top-1/2 h-1 -rotate-[24deg] bg-pit-blood" />
      </span>
      QUIET UNTIL THE LIFT
    </span>
  );
}

export function FeedHud(props: FeedHudProps) {
  const { view, act, ctx, controls, onTyping, layout } = props;
  const now = useNow(100);
  const { me } = view;
  if (!me.alive) return <DeadFeed {...props} now={now} />;
  const desk = layout === "DESK";
  const solo = view.roomId === "LOCAL";
  const hushed = view.comms === "VOICE" && now - view.phaseStartedAt < 6000;
  const line = hushed ? "" : coach(view, ctx);
  const actions = <Actions {...props} now={now} />;
  const shout = view.comms === "TEXT" && !solo && <Shout act={act} onTyping={onTyping} />;

  return (
    <>
      {me.life <= RULES.LIFE_NIGHT && <div className="pit-bleedout" aria-hidden="true" />}
      <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-pit-void/85 to-transparent land:h-24" aria-hidden="true" />
      <div className={`absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-center ${layout === "PHONE" ? "top-24" : "top-5 land:top-3"}`}>
        <Food view={view} now={now} />
        {hushed && <Quiet />}
        {line && <p className="pit-onscene whitespace-nowrap font-mono text-base font-semibold text-pit-bone land:text-sm">{line}</p>}
      </div>

      {desk ? (
        <>
          <NoteScrap view={view} className="absolute left-7 top-6 text-base" />
          <Life view={view} className="absolute bottom-7 left-7 w-64" />
          <div className="absolute inset-x-80 bottom-8 flex flex-wrap items-end justify-center gap-3">{actions}</div>
          <div className="absolute bottom-7 right-7">{shout}</div>
        </>
      ) : (
        <>
          <div className="absolute left-[max(1rem,env(safe-area-inset-left))] top-3 flex flex-col items-start gap-2 land:gap-1">
            <Life view={view} className="w-40" />
            <NoteScrap view={view} />
          </div>
          <div className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-[max(1.25rem,env(safe-area-inset-left))]">
            <Stick onMove={(x, y) => controls.current?.setStick(x, y)} />
          </div>
          <div className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] flex flex-col items-end gap-2.5 land:flex-row-reverse land:flex-wrap-reverse land:items-end land:pl-44">
            {actions}
            {shout}
          </div>
        </>
      )}
    </>
  );
}

/** The dead see the whole pit, names, faces and all. */
function DeadFeed({ view, act, ctx, controls, onTyping, layout, now }: FeedHudProps & { now: number }) {
  const { me, slab } = view;
  const desk = layout === "DESK";
  const [spoiled, setSpoiled] = useState<number | null>(null);
  const [follow, setFollow] = useState(true);
  const plates = (slab.plates ?? []).filter((p) => p.state === "FULL" && !p.fake && !p.rotten);
  const solo = view.roomId === "LOCAL";
  const spoil = () => {
    const plate = plates[Math.floor(Math.random() * plates.length)];
    if (!plate) return;
    act({ type: "ROT", plateId: plate.id });
    setSpoiled(view.day);
  };
  return (
    <>
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-pit-void/85 to-transparent" aria-hidden="true" />
      <div className="absolute left-1/2 top-5 -translate-x-1/2 land:top-3">
        <span className="pit-onscene flex items-center gap-3 font-display text-4xl uppercase leading-none text-pit-alarm touch:text-2xl">
          <SkullIcon className="h-8 w-8 touch:h-6 touch:w-6" />
          YOU ARE DEAD
        </span>
      </div>

      <nav aria-label="Levels" className={`pointer-events-auto absolute flex flex-col gap-1 ${desk ? "left-7 top-24" : "left-3 top-16 land:top-3"}`}>
        {Array.from({ length: view.floors }, (_, i) => i + 1).map((f) => {
          const here = slab.floor === f;
          const on = ctx.watching === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={on}
              aria-label={`Watch level ${f}`}
              onClick={() => {
                // Tapping the one you are on goes back to following the food
                const next = on && !follow ? null : f;
                setFollow(next === null);
                controls.current?.watch(next);
              }}
              className={`relative flex h-[4.2rem] w-52 items-end gap-0.5 overflow-hidden pl-11 pr-2 touch:h-14 touch:w-40 touch:pl-9 land:h-16 ${on ? "bg-pit-bone/25" : "bg-pit-void/75 hover:bg-pit-steel"}`}
              style={{ boxShadow: on ? "inset 4px 0 0 #e4e0d3, 0 2px 0 #33362e" : "0 2px 0 #33362e" }}
            >
              <span className="pit-stencil absolute left-2.5 top-1/2 -translate-y-1/2 font-display text-4xl leading-none text-pit-bone touch:text-3xl">{f}</span>
              {view.players
                .filter((p) => p.alive && p.floor === f)
                .map((p) => (
                  <span key={p.id} className="relative" title={p.name}>
                    <Portrait look={p.look} width={desk ? 38 : 32} height={desk ? 44 : 38} head />
                    {p.role === "GLUTTON" && <span className="absolute inset-x-1 bottom-0 h-1.5 bg-pit-blood" aria-label={`${p.name}, glutton`} />}
                  </span>
                ))}
              {here && <PlateIcon className={`absolute right-1.5 top-1 h-6 w-6 ${slab.where === "HERE" ? "text-pit-signal" : "text-pit-bone/60"}`} />}
            </button>
          );
        })}
      </nav>

      <div className={`absolute flex gap-3 ${desk ? "inset-x-80 bottom-8 items-end justify-center" : "bottom-5 right-4 flex-col items-end"}`}>
        {spoiled === view.day ? (
          <span className="pit-stamp pit-onscene font-display text-3xl uppercase leading-none text-pit-alarm">SPOILED</span>
        ) : (
          me.canRot &&
          plates.length > 0 && (
            <Key tone="blood" className="min-h-14 px-6 text-2xl" onClick={spoil}>
              SPOIL A PLATE
            </Key>
          )
        )}
        {me.canSkip && (
          <Key tone="bone" className="min-h-14 px-6 text-2xl" onClick={() => act({ type: "SKIP" })}>
            SKIP
          </Key>
        )}
      </div>

      {!solo && (
        <div className={`absolute flex flex-col gap-2 ${desk ? "bottom-7 right-7 w-72" : "bottom-5 left-3 w-52 land:left-48"}`}>
          <ChatLog view={view} max={4} fade={now ? 20000 : 0} className="bg-pit-void/70 px-3 py-2 empty:hidden" />
          <ChatInput act={act} onFocus={onTyping} placeholder="TALK TO THE DEAD" />
        </div>
      )}
    </>
  );
}
