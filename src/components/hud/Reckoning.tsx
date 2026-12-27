"use client";

import React from "react";
import { JobIcon } from "@/components/icons/PrisonIcons";
import { RECKON, RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { Portrait } from "./Portrait";
import { Ladder, useBeats } from "./parts";
import { nameOf } from "./words";

/** The one ending nobody saw coming. The whole screen is theirs. */
function Hooked({ view, id }: { view: PitView; id: string }) {
  const { locale, m, fmt } = useI18n();
  const mine = id === view.me.id;
  const look = view.players.find((p) => p.id === id)?.look ?? 0;
  return (
    <div className="absolute inset-0 overflow-hidden bg-pit-amber text-pit-void" role="status">
      <div className="pit-hooked absolute left-[8vw] top-0 flex h-full w-[min(34vw,60vh)] flex-col items-center touch:left-1/2 touch:h-[52%] touch:w-[44vh] touch:-translate-x-1/2 land:left-[4vw] land:h-full land:w-[34vw] land:translate-x-0">
        <span className="w-2 flex-1 bg-pit-void touch:w-1.5" aria-hidden="true" />
        <JobIcon job="BAIT" className="-mb-[5vh] h-[20vh] w-[20vh] shrink-0 touch:h-[13vh] touch:w-[13vh] land:h-[20vh] land:w-[20vh]" />
        <Portrait look={look} width={330} height={400} still={false} className="max-h-[58%] shrink-0 object-contain!" />
      </div>
      <div className="absolute right-[6vw] top-1/2 w-[50vw] -translate-y-1/2 touch:inset-x-5 touch:top-auto touch:bottom-[8vh] touch:w-auto touch:translate-y-0 touch:text-center land:bottom-auto land:left-[42vw] land:right-4 land:top-1/2 land:-translate-y-1/2 land:text-left">
        <div className="pit-rise mb-2 font-display text-[min(5vw,7vh)] uppercase leading-none touch:text-4xl" style={{ animationDelay: "0.5s" }}>
          {mine ? m.reckoning.youWantedThis : fmt(m.reckoning.otherWantedThis, { name: nameOf(view, id, locale) })}
        </div>
        <div className="pit-slam pit-stencil font-display text-[min(15vw,30vh)] uppercase leading-[0.9] touch:text-[24vw] land:text-[17vw]" style={{ animationDelay: "0.9s" }}>
          {m.common.theBait}
        </div>
        <div className="pit-rise mt-4 inline-block bg-pit-void px-5 pb-3 pt-2 font-display text-[min(6vw,8vh)] uppercase leading-none text-pit-amber touch:text-4xl" style={{ animationDelay: "1.6s" }}>
          {mine ? m.reckoning.youWinAlone : m.reckoning.winsAlone}
        </div>
      </div>
    </div>
  );
}

/** Follows RECKON to the millisecond. Until NAME_AT there is only the picture. */
export function Reckoning({ view }: { view: PitView }) {
  const { locale, m, fmt } = useI18n();
  const { report, me } = view;
  const t = report?.thrownId ? RECKON.THROW : RECKON.CALM;
  const beat = useBeats(view.phaseStartedAt, [t.NAME_AT, t.ROLE_AT, t.CLIMB_AT, t.CLIMB_AT + 40]);
  if (!report || beat === 0) return null;

  const iAmGlutton = me.role === "GLUTTON";
  const thrown = view.players.find((p) => p.id === report.thrownId);
  const caught = report.thrownRole === "GLUTTON";
  const goodThrow = caught !== iAmGlutton;
  const climbs = report.climbed > 0;
  const goodClimb = climbs !== iAmGlutton;
  const spared = !thrown && view.doomed ? view.doomed : null;
  const job = report.thrownJob && report.thrownJob !== "NONE" ? m.jobs[report.thrownJob].title : "";
  const snapped = report.outcome === "WRONG";
  const gone = view.snapped >= view.cables;
  const big = "font-display uppercase leading-none";

  // For two seconds everybody believes they threw an innocent
  if (report.hooked && thrown && beat >= 3) return <Hooked view={view} id={thrown.id} />;

  return (
    <>
      {/* The bait takes a bow down there; the words go up and out of the way */}
      <div
        className={`absolute inset-x-0 h-[55%] from-pit-void via-pit-void/70 to-transparent ${report.hooked ? "top-0 bg-gradient-to-b" : "bottom-0 bg-gradient-to-t"}`}
        aria-hidden="true"
      />
      <div className={`absolute inset-x-0 flex flex-col items-center px-4 text-center ${report.hooked ? "top-[7vh] land:top-4" : "bottom-[9vh] land:bottom-4"}`} role="status">
        {beat < 3 ? (
          thrown ? (
            <>
              <div className={`pit-slam pit-onscene ${big} text-[min(17vw,20vh)] text-pit-bone`}>{nameOf(view, thrown.id, locale)}</div>
              <div className="flex min-h-[min(13vw,15vh)] flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3">
                {beat >= 2 && (
                  <>
                    <span
                      className={`pit-stamp px-5 pb-2 pt-1.5 ${big} text-[min(11vw,11vh)] ${goodThrow ? "bg-pit-signal text-pit-void" : "bg-pit-blood text-[#fff6ea]"}`}
                      style={{ "--tilt": "-2.5deg" } as React.CSSProperties}
                    >
                      {caught ? m.common.glutton : m.common.innocent}
                    </span>
                    {job && !report.hooked && (
                      <span
                        className={`pit-rise pit-onscene ${big} text-[min(9vw,8vh)] ${goodThrow ? "text-pit-bone" : "text-pit-alarm"}`}
                        style={{ animationDelay: "0.8s" }}
                      >
                        {job}
                      </span>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <div className={`pit-slam pit-onscene ${big} text-[min(14vw,17vh)] text-pit-bone`}>
              {spared
                ? spared === me.id
                  ? m.reckoning.youLive
                  : fmt(m.reckoning.otherLives, { name: nameOf(view, spared, locale) })
                : m.reckoning.nobodyThrown}
            </div>
          )
        ) : snapped ? (
          <>
            <div
              className={`pit-stamp flex items-center gap-5 px-6 pb-3 pt-2 ${big} text-[min(13vw,15vh)] ${iAmGlutton ? "bg-pit-signal text-pit-void" : "bg-pit-blood text-[#fff6ea]"}`}
              style={{ "--tilt": "-2deg" } as React.CSSProperties}
            >
              {gone ? m.reckoning.theLiftFalls : m.reckoning.cableSnapped}
            </div>
            {!gone && (
              <div className={`pit-rise pit-onscene mt-4 flex items-center gap-3 ${big} text-[min(7vw,6vh)] ${iAmGlutton ? "text-pit-signal" : "text-pit-alarm"}`} style={{ animationDelay: "0.7s" }}>
                {m.reckoning.oneMoreFalls}
              </div>
            )}
          </>
        ) : (
          <div className="flex items-end gap-8">
            <span className={`pit-slam pit-onscene ${big} text-[min(20vw,24vh)] tabular-nums ${goodClimb ? "text-pit-signal" : "text-pit-alarm"}`}>{fmt(m.common.upN, { n: report.climbed })}</span>
            {report.outcome === "STRAINED" && me.alive && (
              <span className={`pit-rise pit-onscene pb-3 ${big} text-[min(9vw,8vh)] text-pit-alarm`} style={{ animationDelay: "0.5s" }}>
                {fmt(m.common.minusLife, { n: RULES.LIFE_STRAINED })}
              </span>
            )}
          </div>
        )}
      </div>
      {snapped && beat >= 3 && !iAmGlutton && <div className="pit-flash absolute inset-0 bg-pit-blood" aria-hidden="true" />}
      {beat >= 3 && (
        <Ladder
          height={beat >= 4 ? view.height : view.height - report.climbed}
          surface={view.surface}
          ms={climbs ? t.CLIMB_MS : 0}
          tone={!climbs ? "bone" : goodClimb ? "go" : "blood"}
          className="absolute right-[6vw] top-[8vh] h-[62vh] touch:right-2 touch:h-[44vh] land:h-[70vh]"
        />
      )}
    </>
  );
}
