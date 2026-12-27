"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PitCanvasHandle, PitContext } from "@/components/game/PitCanvas";
import { KeysIcon, MouthIcon, SkullIcon, TickIcon } from "@/components/icons/PrisonIcons";
import { boarding, boardingMs } from "@/game/rules";
import type { PitView } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { Board } from "./Board";
import { AtYou, LastWords, Needed, PartnerOaths, PointList, ReadyKey, SayBar, SwearForm, Verdict, togglePoint } from "./LiftTools";
import { JobSlot } from "./JobSlot";
import { useCover, type Insets, type Layout } from "./layout";
import { ChatInput, ChatLog, Clock, Key, Ladder, Sign, Stick, useBeats, type Act } from "./parts";
import { Chat, useTyping } from "./Voice";

export interface LiftHudProps {
  view: PitView;
  act: Act;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onTyping: (typing: boolean) => void;
  onInsets: (insets: Insets) => void;
  layout: Layout;
}

function Hush() {
  const { m } = useI18n();
  return (
    <span className="flex items-center gap-3 font-display text-2xl uppercase leading-none text-pit-amber">
      <span className="relative">
        <MouthIcon className="h-9 w-9" />
        <span className="absolute inset-x-0 top-1/2 h-1 -rotate-[24deg] bg-pit-blood" />
      </span>
      {m.lift.noTalking}
    </span>
  );
}

function SwornCount({ view }: { view: PitView }) {
  const { m } = useI18n();
  const living = view.players.filter((p) => p.alive);
  return (
    <span className="flex items-center gap-1.5 font-display text-2xl leading-none tabular-nums text-pit-bone" aria-label={m.lift.swornCountAria}>
      <TickIcon className="h-5 w-5" />
      {living.filter((p) => p.sworn).length}/{living.length}
    </span>
  );
}

export function DeadKeys({ view, act }: { view: PitView; act: Act }) {
  const { m } = useI18n();
  return (
    <span className="flex items-center gap-4">
      <span className="pit-onscene flex items-center gap-2 font-display text-2xl uppercase leading-none text-pit-alarm">
        <SkullIcon className="h-6 w-6" />
        {m.common.dead}
      </span>
      {view.me.canSkip && (
        <Key tone="bone" className="min-h-11 px-5 text-xl" onClick={() => act({ type: "SKIP" })}>
          {m.common.skip}
        </Key>
      )}
    </span>
  );
}

/** The first night explains itself, once. */
function GetOn({ view }: { view: PitView }) {
  const { m } = useI18n();
  const at = boarding(view.day);
  const step = useBeats(view.phaseStartedAt, [500, at.STEP_AT]);
  if (view.day > 1 || !step) return null;
  return (
    <div role="status" className="absolute inset-x-0 top-[2.5%] flex flex-wrap justify-center gap-x-4 px-16 text-center font-display text-[clamp(1.7rem,4.6vw,4.4rem)] uppercase leading-[0.98] text-pit-bone touch:top-[7%] land:top-1 land:text-3xl">
      <span className="pit-onscene pit-rise">{m.lift.tableBackUp}</span>
      <span className={`pit-onscene text-pit-amber ${step > 1 ? "pit-stamp" : "invisible"}`}>{m.lift.getOn}</span>
    </div>
  );
}

/** Nothing to press until everybody is on the table. */
export function LiftHud(props: LiftHudProps) {
  const { view } = props;
  const on = useBeats(view.phaseStartedAt, [boardingMs(view.day)]) > 0;
  return on || view.stage !== "SWEAR" ? <Evening {...props} /> : <GetOn view={view} />;
}

function Evening(props: LiftHudProps) {
  const { m } = useI18n();
  const { view, act, ctx, controls, selectedId, onSelect, onTyping, onInsets, layout } = props;
  const { stage, me, report } = view;
  const cover = useCover(onInsets);
  const desk = layout === "DESK";
  const living = view.players.filter((p) => p.alive);
  const target = living.find((p) => p.id === selectedId && p.id !== me.id);
  const hush = view.twist === "SILENCE" && me.alive;
  // On a call people talk; the lines are there for whoever has no voice, and to reach the bots
  const bots = living.some((p) => p.bot || p.away);
  const [more, setMore] = useState(false);
  // With voices in the room all of this waits behind one key
  const mute = useTyping(view);
  const typing = mute || more;
  const lines = me.alive && !hush && (mute || bots);
  const showLines = lines && typing;

  // While pointing, a tap on a body is a finger
  const latest = useRef({ view, act });
  latest.current = { view, act };
  const pointing = useRef(false);
  useEffect(() => {
    // A name picked while talking is not a finger
    const opened = stage === "POINT" && !pointing.current;
    pointing.current = stage === "POINT";
    if (stage !== "POINT" || !selectedId || opened) return;
    if (latest.current.view.me.alive && selectedId !== latest.current.view.me.id) {
      togglePoint(latest.current.view, latest.current.act, selectedId);
    }
    onSelect(null);
  }, [stage, selectedId, onSelect]);
  // Nobody stays picked from one stage to the next
  useEffect(() => onSelect(null), [stage, view.day, onSelect]);

  if (!report || !stage) return null;

  const board = (
    <Board
      view={view}
      report={report}
      selectedId={stage === "TALK" ? selectedId : null}
      onSelect={me.alive && stage === "TALK" ? onSelect : stage === "POINT" && me.alive ? (id) => id && togglePoint(view, act, id) : undefined}
    />
  );
  const say = <SayBar view={view} act={act} target={target} onClear={() => onSelect(null)} />;
  const input = (
    <ChatInput act={act} onFocus={onTyping} placeholder={me.alive ? m.lift.sayPlaceholder : m.feed.talkToDead} className="w-full" />
  );
  const lastWords = (
    <LastWords view={view} act={act}>
      <SayBar view={view} act={act} target={undefined} onClear={() => {}} className="justify-center" />
      <Chat view={view} act={act} onTyping={onTyping} placeholder={m.lift.sayPlaceholder} autoFocus className="w-full max-w-md" />
    </LastWords>
  );

  if (stage === "LAST_WORDS") {
    return (
      <div ref={cover("bottom")} className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-pit-void via-pit-void/75 to-transparent px-5 pb-8 pt-10 land:pb-3 land:pt-4">
        <div className="pit-rise w-full max-w-3xl">{lastWords}</div>
      </div>
    );
  }

  if (desk) {
    return (
      <>
        <aside ref={cover("left")} className="absolute bottom-5 left-5 top-5 flex w-[21rem] flex-col gap-2.5 short:bottom-3 short:top-3">
          <div className="pit-scroll pointer-events-auto max-h-full shrink-0 overflow-y-auto">{board}</div>
          {typing && stage !== "SWEAR" && (
            <div className="pointer-events-auto flex min-h-0 flex-1 flex-col justify-end gap-2">
              <ChatLog view={view} className="max-h-64 bg-pit-void/70 px-3 py-2 empty:hidden" />
              {!hush && input}
            </div>
          )}
          {!typing && stage !== "SWEAR" && !hush && (
            <span className="mt-auto">
              <Key aria-label={m.lobby.chat} className="h-12 px-4" onClick={() => setMore(true)}>
                <KeysIcon className="h-8 w-8" />
              </Key>
            </span>
          )}
        </aside>

        {stage !== "SWEAR" && (
          <div ref={cover("top")} className="absolute left-[23rem] right-28 top-0 flex justify-center">
            <Sign view={view} report={report} className="w-[21rem] short:w-[18rem]" />
          </div>
        )}
        <Ladder height={view.height} surface={view.surface} className="absolute right-6 top-24 h-[46vh] max-h-96" />

        <div ref={cover("bottom")} className="absolute bottom-0 left-[23rem] right-0 flex flex-col items-center bg-gradient-to-t from-pit-void via-pit-void/70 to-transparent px-6 pb-6 pt-8 short:pb-3 short:pt-5">
          {stage === "POINT" && (
            <div className="mb-4 short:mb-2">
              <AtYou view={view} />
            </div>
          )}
          <div key={stage} className="pit-rise flex w-full items-end justify-center gap-7">
            <Clock until={view.phaseEndsAt} className="pit-onscene mr-3 min-w-[1.6em]! shrink-0 border-r-4 border-pit-bone/25 pr-7 text-7xl short:text-6xl" />
            {!me.alive ? (
              <DeadKeys view={view} act={act} />
            ) : stage === "SWEAR" ? (
              <>
                <PartnerOaths view={view} className="self-center" />
                <SwearForm view={view} act={act} big />
              </>
            ) : stage === "TALK" ? (
              <>
                {hush ? (
                  <Hush />
                ) : (
                  showLines && <div className="min-w-0 max-w-2xl">{say}</div>
                )}
                <div className="flex shrink-0 flex-col items-end gap-2.5">
                  <JobSlot view={view} ctx={ctx} controls={controls} pickedId={target?.id} />
                  <ReadyKey view={view} act={act} />
                </div>
              </>
            ) : (
              <div className="min-w-0 max-w-4xl flex-1">
                <div className="pit-onscene mb-2.5 flex items-center gap-4">
                  <Verdict view={view} className="text-5xl short:text-4xl" />
                  <Needed view={view} />
                </div>
                <PointList view={view} act={act} className="grid grid-cols-4 gap-2 xl:grid-cols-5" />
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  return <TouchLift {...props} board={board} say={say} input={input} lines={lines} hush={hush} cover={cover} />;
}

type Tab = "TOOL" | "BOARD" | "SAY";

/** Upright: a sheet along the bottom. On its side: the same sheet down the left edge. */
function TouchLift({
  view,
  act,
  ctx,
  controls,
  selectedId,
  layout,
  board,
  say,
  input,
  lines,
  hush,
  cover,
}: LiftHudProps & {
  board: React.ReactNode;
  say: React.ReactNode;
  input: React.ReactNode;
  lines: boolean;
  hush: boolean;
  cover: ReturnType<typeof useCover>;
}) {
  const { m } = useI18n();
  const { stage, me, report } = view;
  const words = useTyping(view);
  const land = layout === "LAND";
  const target = view.players.find((p) => p.id === selectedId && p.alive && p.id !== me.id);
  const first: Tab = stage === "TALK" || !me.alive ? "BOARD" : "TOOL";
  const [tab, setTab] = useState<{ stage: typeof stage; tab: Tab }>({ stage, tab: first });
  const now = tab.stage === stage ? tab.tab : first;
  const go = (t: Tab) => setTab({ stage, tab: t });

  // Tapping a body brings up what you can say about it
  const [seen, setSeen] = useState(selectedId);
  if (seen !== selectedId) {
    setSeen(selectedId);
    if (target && stage === "TALK" && lines) go("SAY");
  }
  if (!report || !stage) return null;

  const tabs: { id: Tab; label: React.ReactNode }[] = [];
  if (stage === "POINT" && me.alive) tabs.push({ id: "TOOL", label: m.lift.tabPoint });
  if (stage !== "SWEAR") tabs.push({ id: "BOARD", label: m.lift.tabBoard });
  if (!me.alive || (stage === "TALK" && !hush)) {
    // Among voices the tab is only a small picture
    tabs.push({ id: "SAY", label: words ? (me.alive ? m.lift.tabSay : m.lift.tabChat) : <KeysIcon className="h-7 w-7" /> });
  }

  return (
    <>
      {stage !== "SWEAR" && (
        <div ref={cover("top")} className={`absolute top-0 flex justify-center ${land ? "left-[46%] right-16" : "inset-x-16"}`}>
          <Sign view={view} report={report} className="w-56" />
        </div>
      )}
      <div
        ref={cover(land ? "left" : "bottom")}
        key={layout}
        className={`pit-slate pointer-events-auto absolute flex flex-col ${
          land
            ? "inset-y-0 left-0 w-[44%] max-w-[23rem] pl-[env(safe-area-inset-left)]"
            : "inset-x-0 bottom-0 max-h-[45dvh] pb-[env(safe-area-inset-bottom)]"
        }`}
        style={{ boxShadow: "0 0 0 2px #000, inset 0 2px 0 #4a4e43" }}
      >
        {!land && (
          <div className="pointer-events-none absolute inset-x-3 bottom-full mb-3 flex items-end justify-between">
            {me.alive && stage === "TALK" ? <Stick size={96} onMove={(x, y) => controls.current?.setStick(x, y)} /> : <span />}
            {me.alive && stage === "TALK" && <JobSlot view={view} ctx={ctx} controls={controls} pickedId={target?.id} />}
          </div>
        )}
        {!land && stage === "POINT" && (
          <div className="absolute inset-x-0 bottom-full flex flex-col items-center">
            <Verdict view={view} className="pit-onscene mb-2.5 text-4xl" />
            <span className="w-full">
              <AtYou view={view} />
            </span>
          </div>
        )}
        <div className="flex h-14 shrink-0 items-center gap-1 pl-2 pr-2 land:h-12">
          <Clock until={view.phaseEndsAt} className="mr-1 text-4xl" />
          {tabs.length > 1 &&
            tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={now === t.id}
                onClick={() => go(t.id)}
                className={`h-full px-3 font-display text-xl uppercase leading-none ${now === t.id ? "text-pit-bone shadow-[inset_0_-4px_0_#e4e0d3]" : "text-pit-bone/60"}`}
              >
                {t.label}
              </button>
            ))}
          <span className="ml-auto flex items-center">
            {stage === "TALK" && me.alive && <ReadyKey view={view} act={act} className="min-h-11 px-4 text-xl" />}
            {stage === "POINT" && me.alive && <Needed view={view} />}
            {stage === "SWEAR" && <SwornCount view={view} />}
            {!me.alive && <DeadKeys view={view} act={act} />}
          </span>
        </div>
        <div className="pit-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {stage === "SWEAR" && me.alive ? (
            <div className="px-4 pb-5 pt-1">
              <SwearForm view={view} act={act} big={false} />
              <PartnerOaths view={view} className="mt-3 flex flex-wrap justify-center gap-x-6" />
            </div>
          ) : now === "TOOL" && stage === "POINT" ? (
            <PointList view={view} act={act} className="grid grid-cols-2 gap-2 px-3 pb-3 sm:grid-cols-3 land:grid-cols-2!" />
          ) : now === "SAY" ? (
            <div className="flex h-full flex-col gap-2.5 px-3 pb-3">
              <ChatLog view={view} max={30} className="max-h-28 min-h-0 flex-1 empty:hidden land:max-h-24" />
              {lines && say}
              {input}
            </div>
          ) : (
            board
          )}
        </div>
        {land && stage === "POINT" && (
          <div className="shrink-0 px-4 pb-3 pt-1.5">
            <Verdict view={view} className="text-3xl" />
          </div>
        )}
        {hush && stage === "TALK" && (
          <div className="px-4 py-3">
            <Hush />
          </div>
        )}
      </div>
      {land && (
        <div className="absolute bottom-3 left-[46%] right-3 flex items-end justify-between gap-3">
          {stage === "POINT" ? (
            <div className="flex-1">
              <AtYou view={view} />
            </div>
          ) : (
            stage === "TALK" && me.alive ? <JobSlot view={view} ctx={ctx} controls={controls} pickedId={target?.id} /> : <span />
          )}
          {me.alive && stage === "TALK" && <Stick size={96} onMove={(x, y) => controls.current?.setStick(x, y)} />}
        </div>
      )}
      <Ladder
        height={view.height}
        surface={view.surface}
        className={`absolute right-1 ${land ? "top-36 h-32" : "top-40 h-[22dvh]"}`}
      />
    </>
  );
}
