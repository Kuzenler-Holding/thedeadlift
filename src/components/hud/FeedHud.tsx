"use client";

import React, { useState } from "react";
import type { PitCanvasHandle, PitContext } from "@/components/game/PitCanvas";
import { BonePlateIcon, DownIcon, JobIcon, PlateIcon, SkullIcon, TickIcon, UpIcon } from "@/components/icons/PrisonIcons";
import { RULES } from "@/game/rules";
import { canWait, foodAt } from "@/game/solo";
import type { PitView } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { Portrait } from "./Portrait";
import type { Layout } from "./layout";
import { ChatLog, HoldKey, Key, Stick, secs, useNow, type Act } from "./parts";
import { Chat, VoiceMark } from "./Voice";
import { foodSide, nameOf, noteText } from "./words";

export interface FeedHudProps {
  view: PitView;
  act: Act;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  onTyping: (typing: boolean) => void;
  layout: Layout;
}

/** How much there was before anybody touched it. This is the number people swear to, so it never moves. */
function Came({ view, left = false }: { view: PitView; left?: boolean }) {
  const { m } = useI18n();
  const saw = view.me.saw;
  // Whoever rides down watches food that is not theirs to swear to
  if (saw?.came == null || (!left && saw.floor !== view.me.floor)) return null;
  const word = "whitespace-nowrap text-4xl touch:text-xl land:text-2xl";
  return (
    <span className="pit-onscene flex items-end gap-3 font-display text-7xl uppercase leading-[0.9] tabular-nums text-pit-bone touch:text-5xl land:text-4xl">
      {saw.came}
      <span className={word}>{m.common.came}</span>
      {left && saw.left !== null && (
        <>
          <span className="ml-4 touch:ml-2">{saw.left}</span>
          <span className={word}>{m.common.leftOver}</span>
        </>
      )}
    </span>
  );
}

/** Where the food is. The one thing everybody in a cell wants to know. */
function Food({ view, now }: { view: PitView; now: number }) {
  const { m, fmt } = useI18n();
  const { where, nextAt } = view.slab;
  const left = secs(nextAt ?? now, now);
  const big = "pit-onscene flex items-center gap-3 font-display text-4xl uppercase leading-none tabular-nums touch:text-3xl land:text-2xl";
  if (where === "HERE") {
    const hot = left <= 3;
    return (
      <div className="flex flex-col items-center gap-2.5 land:gap-1.5">
        <Came view={view} />
        <span className="relative block h-7 w-64 bg-pit-void/85 land:h-6" style={{ boxShadow: "0 0 0 2px #0c0d0b" }}>
          <span
            className={`absolute inset-y-0 left-0 ${hot ? "bg-pit-blood" : "bg-pit-bone/30"}`}
            style={{ width: `${Math.max(0, Math.min(1, ((nextAt ?? now) - now) / RULES.SLAB_STOP_MS)) * 100}%` }}
          />
          <span className="absolute inset-0 grid place-items-center font-display text-xl uppercase leading-none tabular-nums text-pit-bone land:text-lg">
            <span key={hot ? left : "calm"} className={hot ? "pit-tick" : ""}>
              {fmt(m.feed.leavesIn, { n: left })}
            </span>
          </span>
        </span>
      </div>
    );
  }
  if (where === "COMING") {
    return (
      <span className={`${big} text-pit-bone`}>
        {m.feed.foodIn} <span className="text-6xl touch:text-5xl land:text-4xl">{left}</span>
      </span>
    );
  }
  if (where === "ABOVE") {
    const below = foodSide(view) === "BELOW";
    return (
      <span className={`${big} text-pit-bone`}>
        {below ? <DownIcon className="h-7 w-7" /> : <UpIcon className="h-7 w-7" />}
        {m.feed.foodIn} <span className="text-6xl touch:text-5xl land:text-4xl">{secs(foodAt(view, view.me.floor), now)}</span>
      </span>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2.5 land:gap-1.5">
      <Came view={view} left />
      <span className="pit-onscene font-display text-2xl uppercase leading-none tabular-nums text-pit-bone/80 land:text-xl">
        {fmt(m.feed.liftIn, { n: secs(view.phaseEndsAt, now) })}
      </span>
    </div>
  );
}

/** One line, only about the next thing to do. Day one, or the bait's own errand. */
function coach(view: PitView, ctx: PitContext, feed: { baitEatTwo: string; baitGetThrown: string; gluttonEatAnother: string }): string {
  const { me } = view;
  if (me.job === "BAIT" && view.day >= RULES.BAIT_FROM_DAY) return me.ateToday >= RULES.BAIT_PLATES ? feed.baitGetThrown : feed.baitEatTwo;
  if (view.day > 1 || ctx.peeking || ctx.riding) return "";
  return view.slab.where === "HERE" && me.role === "GLUTTON" && me.ateToday > 0 ? feed.gluttonEatAnother : "";
}

function Life({ view, className = "" }: { view: PitView; className?: string }) {
  const { m, fmt } = useI18n();
  const { me } = view;
  const cost = RULES.LIFE_NIGHT;
  const starving = me.life <= cost;
  const late = view.slab.where === "BELOW" || (view.slab.where === "HERE" && !view.slab.plates?.some((p) => p.state === "FULL"));
  const keep = Math.max(0, me.life - cost);
  return (
    <div className={`pit-onscene ${className}`}>
      <div className="flex items-end justify-between gap-3">
        <span className="flex items-end gap-2 font-display leading-none">
          <span key={Math.round(me.life)} className={`pit-tick text-5xl tabular-nums touch:text-4xl ${starving ? "text-pit-alarm" : "text-pit-bone"}`}>
            {Math.round(me.life)}
          </span>
          <span className="pb-0.5 text-xl text-pit-bone/80">{m.common.life}</span>
        </span>
        <span className="flex items-center pb-0.5" role="img" aria-label={fmt(m.common.platesEatenAria, { n: me.ateToday })}>
          {me.ateToday === 0 && <BonePlateIcon className="h-7 w-7 text-pit-bone/60" />}
          {Array.from({ length: me.ateToday }, (_, i) => (
            <PlateIcon key={i} className={`h-7 w-7 ${i > 0 ? "-ml-2 text-pit-alarm" : "text-pit-bone"}`} />
          ))}
        </span>
      </div>
      <div
        className="relative mt-1.5 flex h-4 bg-pit-void/85 touch:h-3"
        role="meter"
        aria-label={m.common.lifeAria}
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
          <span className="bg-pit-blood px-1.5 py-1 font-display text-lg uppercase leading-none tracking-wide text-[#fff6ea]">{late ? m.feed.starveTonight : m.feed.eatOrDie}</span>
        ) : (
          <span className="whitespace-nowrap text-pit-bone/85" style={{ marginLeft: `min(${keep}%, 55%)` }}>
            {fmt(m.feed.tonightCost, { n: cost })}
          </span>
        )}
      </div>
    </div>
  );
}

/** What was under the bunk. Gets a tick once it is done. */
export function NoteScrap({ view, className = "" }: { view: PitView; className?: string }) {
  const { locale } = useI18n();
  if (!view.me.note) return null;
  const done = view.me.noteDone;
  return (
    <div className={`pit-paper relative w-fit px-4 py-2.5 font-mono text-sm font-bold leading-snug ${className}`} style={{ rotate: "-2deg" }}>
      <span className={done ? "line-through decoration-2 opacity-60" : ""}>{noteText(view, locale)}</span>
      <span className="ml-3 whitespace-nowrap text-[#7a1414]">+{RULES.LIFE_NOTE}</span>
      {done && <TickIcon className="pit-stamp absolute -right-0 -top-1 h-9 w-9 text-[#7a1414]" />}
    </div>
  );
}

function Actions({ view, ctx, controls, now }: FeedHudProps & { now: number }) {
  const { locale, m, fmt } = useI18n();
  const { me } = view;
  const c = controls.current;
  const eating = me.eatEndsAt > now ? 1 - (me.eatEndsAt - now) / RULES.EAT_MS : 0;
  const wait = Math.max(0, me.shoveReadyAt - now);
  if (me.doing === "HANG" && me.stunUntil > now) {
    return (
      <span className="pit-stamp flex items-center gap-4 bg-pit-blood px-6 py-3 font-display text-6xl uppercase leading-none tabular-nums text-[#fff6ea] touch:text-4xl">
        {m.feed.holdOn}
        <span key={secs(me.stunUntil, now)} className="pit-tick">{secs(me.stunUntil, now)}</span>
      </span>
    );
  }
  const helped = view.events.some((e) => e.kind === "PULL" && e.targetId === me.id && now - e.at < 1000);
  const slipped = me.intel.some((i) => i.kind === "SLIPPED" && now - i.at < RULES.FALL_STUN_MS);
  if (me.stunUntil > now && !helped) {
    return <span className="pit-stamp bg-pit-blood px-5 py-3 font-display text-3xl uppercase leading-none text-[#fff6ea]">{slipped ? m.feed.slipped : m.feed.knockedDown}</span>;
  }
  return (
    <>
      {ctx.pullTarget && (
        <HoldKey cap="E" tone="go" className="min-h-16 px-7 text-4xl touch:min-w-36 touch:px-5 touch:text-2xl" onDown={() => c?.pull()}>
          {fmt(m.feed.pullUp, { name: nameOf(view, ctx.pullTarget, locale) })}
        </HoldKey>
      )}
      {ctx.eat && (
        <HoldKey cap="E" tone={me.ateToday > 0 ? "dark" : "go"} fill={eating} onDown={() => c?.interactDown()} onUp={() => c?.interactUp()}>
          {m.feed.eat}
        </HoldKey>
      )}
      {ctx.forge && (
        <HoldKey cap="G" tone="blood" onDown={() => c?.forge()}>
          {m.feed.fake}
        </HoldKey>
      )}
      {ctx.grease && !ctx.pullTarget && (
        <HoldKey cap="G" tone="blood" onDown={() => c?.grease()}>
          <JobIcon job="GREASER" className="h-7 w-7" />
          {m.feed.grease}
        </HoldKey>
      )}
      {ctx.climb && !ctx.pullTarget && (
        <HoldKey cap="C" onDown={() => c?.climb()}>
          <UpIcon className="h-7 w-7" />
          {m.feed.climb}
        </HoldKey>
      )}
      {ctx.plantTarget && !ctx.pullTarget && (
        <HoldKey cap="G" tone="blood" onDown={() => c?.plant()}>
          <JobIcon job="SMUGGLER" className="h-7 w-7" />
          {fmt(m.feed.stoneFor, { name: nameOf(view, ctx.plantTarget, locale) })}
        </HoldKey>
      )}
      {(ctx.ride || ctx.riding) && (
        <HoldKey cap="F" onDown={() => c?.ride()}>
          {ctx.riding ? m.feed.getOff : m.feed.ride}
        </HoldKey>
      )}
      {wait > 0 ? (
        <HoldKey cap="SPACE" disabled fill={1 - Math.min(1, wait / RULES.SHOVE_COOLDOWN_MS)} onDown={() => {}}>
          {fmt(m.feed.shoveWait, { n: Math.ceil(wait / 1000) })}
        </HoldKey>
      ) : (
        ctx.shoveTarget && (
          <HoldKey cap="SPACE" onDown={() => c?.shove()}>
            {fmt(m.feed.shove, { name: nameOf(view, ctx.shoveTarget, locale) })}
          </HoldKey>
        )
      )}
    </>
  );
}

export function FeedHud(props: FeedHudProps) {
  const { locale, m, fmt } = useI18n();
  const { view, act, ctx, controls, onTyping, layout } = props;
  const now = useNow(100);
  const { me } = view;
  if (!me.alive) return <DeadFeed {...props} now={now} />;
  const desk = layout === "DESK";
  const solo = view.roomId === "LOCAL";
  const line = coach(view, ctx, m.feed);
  const hanging = view.players.find((p) => p.id !== me.id && p.doing === "HANG" && p.floor === me.floor && p.stunUntil > now);
  // Whoever took your hand, for as long as it takes to say thanks
  const saved = view.events.find((e) => e.kind === "PULL" && e.targetId === me.id && e.actorId && now - e.at < 3000);
  const actions = (
    <>
      <Actions {...props} now={now} />
      {canWait(view, now) && (
        <Key className="min-h-14 px-6 text-2xl" onClick={() => act({ type: "READY", on: true })}>
          {m.common.skip}
        </Key>
      )}
    </>
  );
  const chat = !solo && <Chat view={view} act={act} onTyping={onTyping} placeholder={m.feed.shout} className={desk ? "w-72" : "w-44"} />;

  return (
    <>
      {me.life <= RULES.LIFE_NIGHT && <div className="pit-bleedout" aria-hidden="true" />}
      <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-pit-void/85 to-transparent land:h-24" aria-hidden="true" />
      <div className={`absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-center ${layout === "PHONE" ? "top-24" : "top-5 land:top-3"}`}>
        <Food view={view} now={now} />
        {hanging ? (
          <p className="pit-stamp mt-1 whitespace-nowrap bg-pit-blood px-4 pb-2 pt-1.5 font-display text-4xl uppercase leading-none tabular-nums text-[#fff6ea] touch:text-2xl">
            {fmt(m.feed.hangsOn, { name: hanging.name, n: secs(hanging.stunUntil, now) })}
          </p>
        ) : saved ? (
          <p className="pit-stamp mt-1 whitespace-nowrap bg-pit-signal px-4 pb-2 pt-1.5 font-display text-4xl uppercase leading-none text-pit-void touch:text-2xl">
            {fmt(m.feed.pulledYouUp, { name: nameOf(view, saved.actorId, locale) })}
          </p>
        ) : line && <p className="pit-onscene whitespace-nowrap font-mono text-base font-semibold text-pit-bone land:text-sm">{line}</p>}
      </div>

      {desk ? (
        <>
          <NoteScrap view={view} className="absolute left-7 top-6 text-base" />
          <Life view={view} className="absolute bottom-7 left-7 w-64" />
          <div className="absolute inset-x-80 bottom-8 flex flex-wrap items-end justify-center gap-3">{actions}</div>
          <div className="absolute bottom-7 right-7">{chat}</div>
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
            {chat}
          </div>
        </>
      )}
    </>
  );
}

/** The dead see the whole pit, names, faces and all. */
function DeadFeed({ view, act, ctx, controls, onTyping, layout, now }: FeedHudProps & { now: number }) {
  const { locale, m, fmt } = useI18n();
  const { me, slab } = view;
  const desk = layout === "DESK";
  const [spoiled, setSpoiled] = useState<number | null>(null);
  const [follow, setFollow] = useState(true);
  const plates = (slab.plates ?? []).filter((p) => p.state === "FULL" && !p.fake && !p.rotten);
  const solo = view.roomId === "LOCAL";
  // Events come and go; whoever swallowed it stays known until morning
  const eater = view.events.find((e) => e.kind === "VOMIT" && e.actorId && e.at >= view.phaseStartedAt)?.actorId ?? null;
  const [sick, setSick] = useState<string | null>(null);
  if (eater && eater !== sick) setSick(eater);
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
          {m.common.youAreDead}
        </span>
      </div>

      <nav aria-label={m.common.levelsAria} className={`pointer-events-auto absolute flex flex-col gap-1 ${desk ? "left-7 top-24" : "left-3 top-16 land:top-3"}`}>
        {Array.from({ length: view.floors }, (_, i) => i + 1).map((f) => {
          const here = slab.floor === f;
          const on = ctx.watching === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={on}
              aria-label={fmt(m.common.watchLevelAria, { n: f })}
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
                    <span className="absolute left-1/2 top-0 -translate-x-1/2">
                      <VoiceMark id={p.id} />
                    </span>
                    {p.role === "GLUTTON" && <span className="absolute inset-x-1 bottom-0 h-1.5 bg-pit-blood" aria-label={fmt(m.lift.gluttonPartnerAria, { name: p.name })} />}
                  </span>
                ))}
              {here && <PlateIcon className={`absolute right-1.5 top-1 h-6 w-6 ${slab.where === "HERE" ? "text-pit-signal" : "text-pit-bone/60"}`} />}
            </button>
          );
        })}
      </nav>

      <div className={`absolute flex gap-3 ${desk ? "inset-x-80 bottom-8 items-end justify-center" : "bottom-5 right-4 flex-col items-end"}`}>
        {spoiled === view.day ? (
          <span key={sick} className="pit-stamp bg-pit-blood px-4 py-2.5 text-right font-display text-3xl uppercase leading-none text-[#fff6ea] touch:max-w-[14rem] touch:text-xl">
            {sick ? fmt(m.feed.ateYourRotten, { name: nameOf(view, sick, locale) }) : m.feed.spoiled}
          </span>
        ) : (
          me.canRot &&
          plates.length > 0 && (
            <Key tone="blood" className="min-h-14 px-6 text-2xl" onClick={spoil}>
              {m.feed.spoilPlate}
            </Key>
          )
        )}
        {me.canSkip && (
          <Key tone="bone" className="min-h-14 px-6 text-2xl" onClick={() => act({ type: "SKIP" })}>
            {m.common.skip}
          </Key>
        )}
      </div>

      {!solo && (
        <div className={`absolute flex flex-col gap-2 ${desk ? "bottom-7 right-7 w-72" : "bottom-5 left-3 w-52 land:left-48"}`}>
          <ChatLog view={view} max={4} fade={now ? 20000 : 0} className="bg-pit-void/70 px-3 py-2 empty:hidden" />
          <Chat view={view} act={act} onTyping={onTyping} placeholder={m.feed.talkToDead} />
        </div>
      )}
    </>
  );
}
