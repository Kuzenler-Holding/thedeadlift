"use client";

import React from "react";
import { ChainIcon, SkullIcon } from "@/components/icons/PrisonIcons";
import { JOBS, RECKON, RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { Ladder, useBeats } from "./parts";
import { nameOf } from "./words";

/** Follows RECKON to the millisecond. Until NAME_AT there is only the picture. */
export function Reckoning({ view }: { view: PitView }) {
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
  const job = report.thrownJob && report.thrownJob !== "NONE" ? JOBS[report.thrownJob].title : "";
  const snapped = report.outcome === "WRONG";
  const gone = view.snapped >= view.cables;
  const big = "font-display uppercase leading-none";

  return (
    <>
      <div className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-pit-void via-pit-void/70 to-transparent" aria-hidden="true" />
      <div className="absolute inset-x-0 bottom-[9vh] flex flex-col items-center px-4 text-center land:bottom-4" role="status">
        {beat < 3 ? (
          thrown ? (
            <>
              <div className={`pit-slam pit-onscene ${big} text-[min(17vw,20vh)] text-pit-bone`}>{nameOf(view, thrown.id)}</div>
              <div className="flex min-h-[min(13vw,15vh)] flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3">
                {beat >= 2 && (
                  <>
                    <span
                      className={`pit-stamp px-5 pb-2 pt-1.5 ${big} text-[min(11vw,11vh)] ${goodThrow ? "bg-pit-signal text-pit-void" : "bg-pit-blood text-[#fff6ea]"}`}
                      style={{ "--tilt": "-2.5deg" } as React.CSSProperties}
                    >
                      {caught ? "GLUTTON" : "INNOCENT"}
                    </span>
                    {job && (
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
              {spared ? `${nameOf(view, spared)} ${spared === me.id ? "LIVE" : "LIVES"}` : "NOBODY THROWN"}
            </div>
          )
        ) : snapped ? (
          <>
            <div
              className={`pit-stamp flex items-center gap-5 px-6 pb-3 pt-2 ${big} text-[min(13vw,15vh)] ${iAmGlutton ? "bg-pit-signal text-pit-void" : "bg-pit-blood text-[#fff6ea]"}`}
              style={{ "--tilt": "-2deg" } as React.CSSProperties}
            >
              {gone ? "THE LIFT FALLS" : "CABLE SNAPPED"}
            </div>
            {!gone && (
              <div className={`pit-rise pit-onscene mt-4 flex items-center gap-3 ${big} text-[min(7vw,6vh)] text-pit-alarm`} style={{ animationDelay: "0.7s" }}>
                <ChainIcon className="h-[1em] w-[1em]" />1 LEFT
                <SkullIcon className="h-[1em] w-[1em]" />
              </div>
            )}
          </>
        ) : (
          <div className="flex items-end gap-8">
            <span className={`pit-slam pit-onscene ${big} text-[min(20vw,24vh)] tabular-nums ${goodClimb ? "text-pit-signal" : "text-pit-alarm"}`}>UP {report.climbed}</span>
            {report.outcome === "STRAINED" && me.alive && (
              <span className={`pit-rise pit-onscene pb-3 ${big} text-[min(9vw,8vh)] text-pit-alarm`} style={{ animationDelay: "0.5s" }}>
                −{RULES.LIFE_STRAINED} LIFE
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
