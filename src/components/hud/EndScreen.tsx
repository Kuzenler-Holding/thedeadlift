"use client";

import React, { useState } from "react";
import { JobIcon, SkullIcon, TickIcon, UpIcon } from "@/components/icons/PrisonIcons";
import type { DayTruth, NightReport, PitView, PlayerView } from "@/game/types";
import { MESSAGES, fmt, formatAward, formatList, translateWinReason, type Locale } from "@/i18n";
import { useI18n } from "@/i18n/react";
import { ChalkNumber } from "./chalk";
import type { Layout, Insets } from "./layout";
import { useCover } from "./layout";
import { Portrait } from "./Portrait";
import { Key, type Act } from "./parts";
import { nameOf } from "./words";

/** The result, with how close it was. */
function headline(view: PitView, locale: Locale): string {
  const m = MESSAGES[locale];
  if (view.winner === "BAIT") return view.baitWon === view.me.id ? m.end.theyTookBait : m.end.youTookBait;
  const short = view.surface - view.height;
  if (view.winner === "INMATES") {
    if (short > 0) return m.end.noGluttonsLeft;
    return view.me.alive && view.me.role === "INMATE" ? m.end.youGotOut : m.end.theyGotOut;
  }
  if (view.snapped >= view.cables) return m.end.theLiftFell;
  if (view.day >= view.maxDays && short > 0) return short === 1 ? m.end.oneLevelShort : fmt(m.end.nLevelsShort, { n: short });
  return translateWinReason(view.winReason, locale);
}

/** The last body, when it was that body that ended it. */
function lastStraw(view: PitView, locale: Locale): string {
  const m = MESSAGES[locale];
  if (view.winner === "BAIT") {
    // The people who did the bait's work for them
    const hands = (view.truths?.at(-1)?.people ?? []).filter((p) => p.point === view.baitWon).map((p) => nameOf(view, p.id, locale));
    return hands.length ? fmt(m.end.helped, { names: formatList(hands, locale) }) : "";
  }
  const last = (role: PlayerView["role"]) =>
    view.players
      .filter((p) => p.death && p.role === role)
      // Hunger comes after the lift, so it is the later death of the same day
      .sort((a, b) => b.death!.day - a.death!.day || Number(b.death!.cause === "STARVED") - Number(a.death!.cause === "STARVED"))[0];
  const how = (p: PlayerView) => {
    const name = nameOf(view, p.id, locale);
    if (p.death!.cause === "STARVED") return fmt(m.end.starved, { name });
    if (p.death!.cause === "FELL") return fmt(m.end.fell, { name });
    return p.id === view.me.id ? fmt(m.end.youWereThrown, { name }) : fmt(m.end.wasThrown, { name });
  };
  if (view.winner === "INMATES") {
    const p = view.height < view.surface ? last("GLUTTON") : undefined;
    return p ? fmt(m.end.lastGlutton, { how: how(p) }) : "";
  }
  const p = last("INMATE");
  if (!p) return "";
  if (view.snapped >= view.cables) return fmt(m.end.noCablesLeft, { how: how(p) });
  const living = view.players.filter((x) => x.alive);
  const bad = living.filter((x) => x.role === "GLUTTON").length;
  return bad * 2 >= living.length ? fmt(m.end.tooFewLeft, { how: how(p) }) : "";
}

/** The three lies furthest from the truth. People who told the same one share the line. */
function bigLies(view: PitView) {
  const told = new Map<string, { ids: string[]; said: number | null; was: number; off: number }>();
  for (const t of view.truths ?? []) {
    for (const p of t.people) {
      const level = t.levels.find((l) => l.floor === p.oath?.floor);
      if (!p.lied || !p.oath || !level) continue;
      const off = (said: number | null, was: number) => (said === null ? 0.5 : Math.abs(said - was));
      const came = off(p.oath.came, level.came) >= off(p.oath.left, level.left);
      const said = came ? p.oath.came : p.oath.left;
      const was = came ? level.came : level.left;
      const key = `${t.day} ${level.floor} ${came} ${said}`;
      const same = told.get(key);
      if (same) same.ids.push(p.id);
      else told.set(key, { ids: [p.id], said, was, off: off(said, was) });
    }
  }
  return [...told.values()].sort((a, b) => b.off - a.off).slice(0, 3);
}

export function EndScreen({
  view,
  act,
  leave,
  layout,
  onInsets,
}: {
  view: PitView;
  act: Act;
  leave: () => void;
  layout: Layout;
  onInsets: (insets: Insets) => void;
}) {
  const { locale, m, fmt, list } = useI18n();
  const cover = useCover(onInsets);
  const { me } = view;
  const bait = view.winner === "BAIT" ? view.players.find((p) => p.id === view.baitWon) : undefined;
  const won = bait ? bait.id === me.id : (view.winner === "GLUTTONS") === (me.role === "GLUTTON");
  const gluttons = view.players.filter((p) => p.role === "GLUTTON");
  const side = layout !== "PHONE";
  const host = view.hostId === me.id;
  const [all, setAll] = useState(false);
  const straw = lastStraw(view, locale);
  const lies = bigLies(view);

  return (
    <div
      ref={cover(side ? "left" : "bottom")}
      key={side ? "side" : "sheet"}
      className={`pointer-events-auto absolute flex flex-col bg-pit-void/92 ${side ? "inset-y-0 left-0 w-[40%]" : "inset-x-0 bottom-0 h-[55dvh]"}`}
    >
      {side && <span className="pointer-events-none absolute inset-y-0 left-full w-24 bg-gradient-to-r from-pit-void/92 to-transparent" aria-hidden="true" />}
      <div className="pit-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-9 pb-8 pt-9 touch:px-5 touch:pb-5 touch:pt-5">
        {bait && (
          <div className="pit-slam relative -mx-9 -mt-9 mb-7 flex h-[34vh] items-end gap-6 overflow-hidden bg-pit-amber px-9 text-pit-void touch:-mx-5 touch:-mt-5 touch:mb-5 touch:h-[17vh] touch:gap-4 touch:px-5 land:h-[34vh]">
            <Portrait look={bait.look} width={250} height={270} head className="max-h-[92%] w-auto! shrink-0" />
            <div className="min-w-0 pb-6 font-display uppercase leading-[0.95] touch:pb-3">
              <div className="text-3xl touch:text-xl">{m.common.theBait}</div>
              <div className="pit-stencil text-[clamp(2.4rem,5vw,5.4rem)]">{bait.id === me.id ? m.common.you : bait.name}</div>
            </div>
            <JobIcon job="BAIT" className="absolute right-6 top-0 h-24 w-24 touch:h-14 touch:w-14" />
          </div>
        )}
        <div className="pit-slam">
          <span className={`mb-2 inline-block px-2.5 pb-1 pt-0.5 font-display text-2xl uppercase leading-none ${won ? "bg-pit-signal text-pit-void" : "bg-pit-blood text-[#fff6ea]"}`}>
            {won ? (bait ? m.end.wonAlone : me.alive ? m.end.won : m.end.wonDead) : m.end.lost}
          </span>
          <h1 className="pit-stencil font-display text-[clamp(2.6rem,5.6vw,6rem)] uppercase leading-[1.06] text-pit-bone">{headline(view, locale)}</h1>
          {straw && <p className="mt-4 font-display text-2xl uppercase leading-tight text-pit-bone/85 touch:text-xl">{straw}</p>}
        </div>

        <section className="mt-7 flex flex-wrap gap-x-7 gap-y-3 touch:mt-5" aria-label={m.end.theGluttonsAria}>
          {gluttons.map((p, i) => (
            <div key={p.id} className="pit-rise flex items-end gap-3" style={{ animationDelay: `${0.5 + i * 0.25}s` }}>
              <Portrait look={p.look} width={76} height={84} head className="bg-pit-blood touch:max-h-16" />
              <div className="pb-1">
                <div className="font-display text-2xl uppercase leading-none text-pit-bone">{p.id === me.id ? m.common.you : p.name}</div>
                <div className="mt-1 font-display text-lg uppercase leading-none text-pit-alarm">{m.common.glutton}</div>
              </div>
            </div>
          ))}
        </section>

        {lies.length > 0 && (
          <ul className="mt-8 space-y-2.5 touch:mt-6" aria-label={m.end.biggestLiesAria}>
            {lies.map((l, i) => {
              const names = list(l.ids.map((id) => nameOf(view, id, locale)));
              const said = l.said ?? m.common.nothing;
              const tpl = fmt(m.end.sworeLine, { names, said: "__SAID__", was: l.was });
              const [before, after] = tpl.split("__SAID__");
              return (
                <li
                  key={i}
                  className="pit-rise text-balance font-display text-3xl uppercase leading-none text-pit-bone touch:text-2xl"
                  style={{ animationDelay: `${1.1 + i * 0.5}s` }}
                >
                  {before}
                  <span className="text-pit-alarm">{said}</span>
                  {after}
                </li>
              );
            })}
          </ul>
        )}

        {view.awards && view.awards.length > 0 && (
          <ul className="mt-9 space-y-3 touch:mt-6" aria-label={m.end.awardsAria}>
            {view.awards.map((a) => {
              const p = view.players.find((x) => x.id === a.playerId);
              const rendered = formatAward(a, locale);
              return (
                <li key={a.id ?? a.title} className="flex items-center gap-3">
                  {p && <Portrait look={p.look} width={40} height={44} head className="pit-mugshot shrink-0" />}
                  <div className="min-w-0">
                    <div className="font-display text-2xl uppercase leading-none text-pit-amber touch:text-xl">{rendered.title}</div>
                    <div className="mt-1 font-mono text-sm leading-tight text-pit-bone">
                      <b>{nameOf(view, a.playerId, locale)}</b> · {rendered.line}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {view.truths && view.truths.length > 0 && (
          <section ref={(el) => { if (el && all) el.scrollIntoView({ block: "start" }); }} className="mt-9 touch:mt-7" aria-label={m.end.truthsAria}>
            {all ? (
              view.truths.map((t) => <Night key={t.day} view={view} truth={t} report={view.reports.find((r) => r.day === t.day)} />)
            ) : (
              <Key className="min-h-12 px-5 text-xl" onClick={() => setAll(true)}>
                {m.end.everyNight}
              </Key>
            )}
          </section>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-5 px-9 pb-7 pt-3 touch:px-5 touch:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {host ? (
          <Key tone="go" className="min-h-14 px-8 text-3xl land:min-h-12 land:px-5 land:text-2xl" onClick={() => act({ type: "REMATCH" })}>
            {m.end.playAgain}
          </Key>
        ) : (
          <span className="font-display text-xl uppercase leading-tight text-pit-bone/80">{fmt(m.end.waitingFor, { name: nameOf(view, view.hostId, locale) })}</span>
        )}
        <button type="button" onClick={leave} className="min-h-12 px-2 font-display text-2xl uppercase text-pit-bone/85 hover:text-pit-bone">
          {m.common.leave}
        </button>
      </div>
    </div>
  );
}

/** What somebody did that they would rather not have told. */
function deeds(view: PitView, t: DayTruth, locale: Locale): { id: string; text: string; bad: boolean; done?: boolean }[] {
  const m = MESSAGES[locale];
  return t.people.flatMap((p) => {
    const out: { id: string; text: string; bad: boolean; done?: boolean }[] = [];
    if (p.ate > 1) out.push({ id: p.id, text: fmt(m.end.deedAte, { n: p.ate }), bad: true });
    if (p.forged) out.push({ id: p.id, text: m.end.deedForged, bad: true });
    if (p.planted) out.push({ id: p.id, text: fmt(m.end.deedPlanted, { name: nameOf(view, p.planted, locale) }), bad: true });
    if (p.greased) out.push({ id: p.id, text: m.end.deedGreased, bad: true });
    if (p.slipped) out.push({ id: p.id, text: m.end.deedSlipped, bad: false });
    if (p.picked) {
      const sent = view.players.find((q) => q.id === p.id)?.job === "FIXER";
      out.push({ id: p.id, text: fmt(sent ? m.end.deedSentDown : m.end.deedTookIn, { name: nameOf(view, p.picked, locale) }), bad: sent });
    }
    if (p.shoved > 0) out.push({ id: p.id, text: p.shoved > 1 ? fmt(m.end.deedShovedMany, { n: p.shoved }) : m.end.deedShovedOne, bad: false });
    if (p.note) out.push({ id: p.id, text: fmt(m.end.deedNote, { order: m.notes[p.note].replace(/\.$/, "") }), bad: false, done: p.noteDone });
    return out;
  });
}

function Night({ view, truth, report }: { view: PitView; truth: DayTruth; report?: NightReport }) {
  const { locale, m, fmt } = useI18n();
  const thrown = view.players.find((p) => p.id === report?.thrownId);
  const caught = report?.thrownRole === "GLUTTON";
  const did = deeds(view, truth, locale);
  const died = view.players.filter((p) => p.death?.day === truth.day && p.death.cause !== "THROWN");
  return (
    <article className="mt-6 border-t-2 border-pit-bone/25 pt-4">
      <header className="flex items-end justify-between gap-3 font-display uppercase leading-none">
        <span className="pit-stencil text-3xl text-pit-bone/60">{fmt(m.common.night, { n: truth.day })}</span>
        <span className="flex items-center gap-1.5 text-2xl tabular-nums text-pit-bone">
          <UpIcon className="h-5 w-5" />
          {report?.climbed ?? 0}
        </span>
      </header>
      {thrown && (
        <div className="mt-2.5 flex items-center gap-2.5 font-display text-xl uppercase leading-none">
          <SkullIcon className="h-5 w-5 shrink-0 text-pit-bone/70" />
          <span className="text-pit-bone">{nameOf(view, thrown.id, locale)}</span>
          <span className={`px-2 pb-1 pt-0.5 text-lg ${caught ? "bg-pit-signal text-pit-void" : "bg-pit-blood text-[#fff6ea]"}`}>
            {caught ? m.common.glutton : report?.thrownJob && report.thrownJob !== "NONE" ? m.jobs[report.thrownJob].title : m.common.innocent}
          </span>
        </div>
      )}

      <div className="mt-3 space-y-1.5">
        {truth.levels.map((l) => {
          const lies = truth.people.filter((p) => p.lied && p.oath?.floor === l.floor);
          return (
            <div key={l.floor} className="grid grid-cols-[1.8rem_1fr] items-start gap-x-2">
              <span className="pt-1 font-display text-2xl leading-none text-pit-bone/45">{l.floor}</span>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 font-mono text-[13px] leading-tight text-pit-bone/75">{l.slept.map((id) => nameOf(view, id, locale)).join(" · ")}</span>
                  <Numbers came={l.came} left={l.left} />
                </div>
                {lies.map((p) => (
                  <div key={p.id} className="mt-1 flex items-center justify-between gap-3 text-pit-alarm">
                    <span className="font-mono text-[13px] font-bold">{fmt(m.end.sworeRow, { name: nameOf(view, p.id, locale) })}</span>
                    <Numbers came={p.oath!.came} left={p.oath!.left} bad />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {did.length > 0 && (
        <ul className="mt-3 space-y-1 font-mono text-[13px] leading-snug text-pit-bone">
          {did.map((d, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <b className={d.bad ? "text-pit-alarm" : "text-pit-amber"}>{nameOf(view, d.id, locale)}</b>
              <span className="uppercase">{d.text}</span>
              {d.done && <TickIcon className="h-3.5 w-3.5" />}
            </li>
          ))}
        </ul>
      )}
      {died.map((p) => (
        <div key={p.id} className="mt-2.5 flex items-center gap-2.5 font-display text-xl uppercase leading-none text-pit-bone">
          <SkullIcon className="h-5 w-5 shrink-0 text-pit-bone/70" />
          {fmt(p.death!.cause === "STARVED" ? m.end.starved : m.end.fell, { name: nameOf(view, p.id, locale) })}
        </div>
      ))}
    </article>
  );
}

function Numbers({ came, left, bad = false }: { came: number | null; left: number | null; bad?: boolean }) {
  return (
    <span className="grid w-24 shrink-0 grid-cols-[1fr_auto_1fr] items-center justify-items-center">
      <ChalkNumber value={came} size={21} bad={bad} />
      <span className={`font-mono text-sm ${bad ? "text-pit-alarm" : "text-pit-bone/50"}`}>▸</span>
      <ChalkNumber value={left} size={21} bad={bad} />
    </span>
  );
}
