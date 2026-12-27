"use client";

import React from "react";
import type { PitCanvasHandle, PitContext } from "@/components/game/PitCanvas";
import { SkullIcon } from "@/components/icons/PrisonIcons";
import { RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { Chat, ClimbGauge, Keycap, Stick, nameOf, secs, slabPhrase, useNow, type Act } from "./parts";

function ShaftStrip({ view, now }: { view: PitView; now: number }) {
  const { slab, floors } = view;
  const row = 100 / floors;
  const travelling = slab.here ? 0 : Math.min(1, Math.max(0, (slab.nextAt - now) / RULES.SLAB_TRAVEL_MS));
  const dir = view.twist === "INVERTED" ? -1 : 1;
  const pos = slab.floor - travelling * dir;
  const onStrip = slab.floor >= 1 && slab.floor <= floors;
  return (
    <div className="absolute left-3 top-32 sm:left-5 sm:top-1/2 sm:-translate-y-1/2" aria-label={`You are on level ${view.me.floor} of ${floors}`}>
      <div className="w-14 bg-pit-void/85 py-1 text-center font-mono text-xs text-pit-bone/80 sm:w-16">LEVEL</div>
      <div className="relative w-14 border border-pit-border bg-pit-void/85 sm:w-16">
        {view.floorViews.map((f) => (
          <div
            key={f.floor}
            className={`flex h-11 items-center justify-between border-b border-pit-border px-2 last:border-b-0 sm:h-12 ${
              f.isMine ? "bg-pit-bone text-pit-void" : "text-pit-bone/80"
            }`}
          >
            <span className="font-display text-xl leading-none">{f.floor}</span>
            <span className="grid grid-cols-2 gap-0.5" aria-label={`${f.heads} inmates`}>
              {Array.from({ length: Math.min(6, f.heads) }, (_, i) => (
                <span key={i} className={`h-2 w-2 ${f.isMine ? "bg-pit-void" : "bg-pit-stencil"}`} />
              ))}
            </span>
          </div>
        ))}
        {onStrip && (
          <span
            aria-hidden="true"
            className="absolute left-full h-1.5 w-5 transition-[top] duration-200 ease-linear"
            style={{ top: `calc(${Math.max(0, (pos - 0.5) * row)}% - 3px)` }}
          >
            <span className={`block h-full ${slab.here ? "bg-pit-signal" : "bg-pit-amber"}`} />
          </span>
        )}
      </div>
    </div>
  );
}

function LifeBar({ view }: { view: PitView }) {
  const { me } = view;
  const cost = RULES.LIFE_NIGHT;
  const starving = me.life <= cost;
  const keep = Math.max(0, me.life - cost);
  return (
    <div className="w-full bg-pit-void/85 p-2.5 sm:w-64">
      <div className="flex items-baseline justify-between font-display uppercase">
        <span className="text-lg leading-none text-pit-bone">LIFE</span>
        <span className="text-2xl leading-none tabular-nums text-pit-bone">{Math.round(me.life)}</span>
      </div>
      <div
        className="mt-1.5 flex h-3.5 border border-pit-stencil/60 bg-pit-steel"
        role="meter"
        aria-label="Life"
        aria-valuenow={Math.round(me.life)}
        aria-valuemin={0}
        aria-valuemax={RULES.LIFE_MAX}
      >
        <span className={starving ? "bg-pit-blood" : "bg-pit-bone"} style={{ width: `${keep}%` }} />
        <span
          className="border-l border-pit-void"
          style={{
            width: `${Math.min(me.life, cost)}%`,
            background: "repeating-linear-gradient(135deg,#c62828 0 3px,#4a1715 3px 6px)",
          }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-xs">
        {starving ? (
          <span className="bg-pit-blood px-1.5 font-bold text-pit-bone">EAT OR STARVE TONIGHT</span>
        ) : (
          <span className="text-pit-bone/80">NIGHT TAKES {cost}</span>
        )}
        <span className="flex items-center gap-0.5 text-pit-bone" aria-label={`${me.ateToday} plates eaten today`}>
          {me.ateToday === 0 ? (
            <span className="text-pit-amber">NOT EATEN</span>
          ) : (
            <span className={me.ateToday > 1 ? "font-bold text-pit-alarm" : ""}>
              ATE {me.ateToday} {me.ateToday === 1 ? "PLATE" : "PLATES"}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

interface PromptProps {
  keyLabel: string;
  label: string;
  tone?: "PLAIN" | "GO" | "BLOOD";
  disabled?: boolean;
  progress?: number;
  onDown: () => void;
  onUp?: () => void;
}

function Prompt({ keyLabel, label, tone = "PLAIN", disabled, progress = 0, onDown, onUp }: PromptProps) {
  const tones = {
    PLAIN: "border-pit-bone/60 bg-pit-void/90 text-pit-bone",
    GO: "border-pit-signal bg-pit-signal text-pit-void",
    BLOOD: "border-pit-blood bg-pit-blood text-pit-bone",
  } as const;
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onDown();
      }}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`pit-hold pointer-events-auto relative flex min-h-12 items-center gap-2 overflow-hidden border px-3.5 font-display text-lg uppercase tracking-wide disabled:opacity-45 sm:min-h-11 ${tones[tone]}`}
    >
      {progress > 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-pit-bone/40"
          style={{ width: `${Math.min(100, progress * 100)}%` }}
        />
      )}
      <span className="relative flex items-center gap-2">
        <Keycap>{keyLabel}</Keycap>
        {label}
      </span>
    </button>
  );
}

function coachLine(view: PitView, ctx: PitContext, tone: "WAIT" | "HERE" | "GONE"): string {
  const { me } = view;
  if (ctx.riding) return "You are riding down. Everyone you pass will see you.";
  if (tone === "HERE") {
    if (me.ateToday === 0) return "Take one plate. Hold still while you eat.";
    return me.role === "GLUTTON"
      ? "Another one? It counts double. Check who is watching."
      : "A second plate weighs the lift down tonight.";
  }
  if (ctx.peeking) return "You can see the level below. Your cellmate can see your back.";
  if (!view.winch.done) {
    return me.role === "GLUTTON"
      ? "Jam the winch. It looks just like cranking it."
      : "Crank the winch on the left wall while you wait.";
  }
  if (tone === "WAIT") return "Winch is up. Now watch your cellmate when the slab lands.";
  return view.floors > me.floor
    ? "Look down the hole and see who eats too much."
    : "Remember who did what. Tonight you all talk.";
}

export function FeedHud({
  view,
  act,
  ctx,
  controls,
  onChatFocus,
}: {
  view: PitView;
  act: Act;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  onChatFocus: (focused: boolean) => void;
}) {
  const now = useNow(150);
  const { me } = view;
  const phrase = slabPhrase(view, me.floor, now);
  const shoveWait = secs(me.shoveReadyAt, now);
  const eatProgress = me.eatEndsAt > now ? 1 - (me.eatEndsAt - now) / RULES.EAT_MS : 0;
  const stunned = me.stunUntil > now;

  return (
    <>
      {me.alive && me.life <= RULES.LIFE_NIGHT && (
        <div className="pit-bleedout" aria-hidden="true" />
      )}
      <div className="absolute inset-x-0 top-0 flex justify-center px-14 pt-3 text-center sm:pt-4">
        <div className="flex w-full max-w-sm flex-col bg-pit-void/85 sm:w-auto sm:min-w-80">
          <div
            className={`px-3 py-1 font-display text-xl uppercase leading-tight tracking-wide tabular-nums sm:text-3xl ${
              phrase.tone === "HERE" ? "bg-pit-signal text-pit-void" : "text-pit-bone"
            }`}
          >
            {me.alive ? phrase.text : view.slab.floor >= 1 && view.slab.floor <= view.floors ? `SLAB: LEVEL ${view.slab.floor}` : `LIFT RISES IN ${secs(view.phaseEndsAt, now)}`}
          </div>
          <div className="flex items-center justify-center gap-3 px-3 py-1.5">
            <span className="whitespace-nowrap font-mono text-xs font-bold text-pit-bone">
              DAY {view.day}/{view.maxDays}
            </span>
            <ClimbGauge height={view.height} surface={view.surface} />
          </div>
          {me.alive && view.day === 1 && (
            <p className="px-3 pb-2 font-mono text-[13px] leading-snug text-pit-bone">
              {coachLine(view, ctx, phrase.tone)}
            </p>
          )}
        </div>
      </div>

      <ShaftStrip view={view} now={now} />

      <div className="absolute inset-x-3 bottom-3 grid grid-cols-2 items-end gap-3 sm:inset-x-5 sm:bottom-5 sm:grid-cols-[16rem_1fr_18rem]">
        {me.alive ? (
          <div className="order-3 col-span-2 sm:order-1 sm:col-span-1">
            <LifeBar view={view} />
          </div>
        ) : (
          <span className="hidden sm:block" />
        )}

        <div className="order-2 flex flex-wrap items-end justify-end gap-2 sm:justify-center">
          {me.alive && stunned && (
            <span className="bg-pit-blood px-3 py-2 font-display text-lg text-pit-bone">KNOCKED DOWN</span>
          )}
          {me.alive && !stunned && (
            <>
              {ctx.eat && (
                <Prompt
                  keyLabel="E"
                  label={eatProgress > 0 ? "EATING" : me.ateToday > 0 ? "EAT ANOTHER" : "EAT"}
                  tone={me.ateToday > 0 ? "PLAIN" : "GO"}
                  progress={eatProgress}
                  onDown={() => controls.current?.interactDown()}
                  onUp={() => controls.current?.interactUp()}
                />
              )}
              {ctx.crank && !ctx.eat && !view.winch.done && (
                <Prompt
                  keyLabel="HOLD E"
                  label="CRANK"
                  tone="GO"
                  progress={view.winch.progress}
                  onDown={() => controls.current?.interactDown()}
                  onUp={() => controls.current?.interactUp()}
                />
              )}
              {ctx.jam && !view.winch.done && (
                <Prompt
                  keyLabel="HOLD Q"
                  label="JAM"
                  tone="BLOOD"
                  onDown={() => controls.current?.jamDown()}
                  onUp={() => controls.current?.jamUp()}
                />
              )}
              {(ctx.ride || ctx.riding) && (
                <Prompt keyLabel="F" label={ctx.riding ? "STEP OFF" : "RIDE"} onDown={() => controls.current?.ride()} />
              )}
              {ctx.shoveTarget && (
                <Prompt
                  keyLabel="SPACE"
                  label={shoveWait > 0 ? `SHOVE ${shoveWait}` : `SHOVE ${nameOf(view, ctx.shoveTarget)}`}
                  disabled={shoveWait > 0}
                  onDown={() => controls.current?.shove()}
                />
              )}
            </>
          )}
        </div>

        <div className="order-1 col-span-2 sm:order-3 sm:col-span-1">
          <Chat
            compact
            view={view}
            act={act}
            onFocusChange={onChatFocus}
            placeholder={me.alive ? "Shout down the shaft" : "Talk to the dead"}
          />
        </div>
        {me.alive && (
          <div className="order-2 -mt-2 justify-self-start [grid-row:2] sm:hidden">
            <Stick onMove={(x, y) => controls.current?.setStick(x, y)} />
          </div>
        )}
      </div>
    </>
  );
}

/** Sits under the scale on a phone lift, where the top of the screen is taken. */
export function DeadBanner({ view }: { view: PitView }) {
  const death = view.players.find((p) => p.id === view.me.id)?.death;
  const cause = { THROWN: "THROWN OFF THE LIFT", FELL: "FELL INTO THE PIT", STARVED: "STARVED IN THE NIGHT" } as const;
  return (
    <div className={`absolute left-3 flex items-center gap-2 bg-pit-blood px-2.5 py-1.5 text-pit-bone sm:left-5 sm:top-4 ${
        view.phase === "LIFT" ? "top-48" : "top-20"
      }`}>
      <SkullIcon className="h-6 w-6" />
      <div>
        <div className="font-display text-base leading-none">YOU ARE DEAD</div>
        <div className="font-mono text-xs">{death ? cause[death.cause] : "WATCHING"}</div>
      </div>
    </div>
  );
}
