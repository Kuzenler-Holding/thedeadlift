"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RULES } from "@/game/rules";
import { pitAudio } from "@/lib/audio";

const BONE = "#e4e0d3";
const DIM = "#858479";
const STEEL = "#1d201a";
const SIGNAL = "#b8c94a";
const BLOOD = "#c62828";

function Body({ x, y, fill = BONE, tilt = 0, arm }: { x: number; y: number; fill?: string; tilt?: number; arm?: "LEFT" | "RIGHT" }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt})`} fill={fill}>
      <circle cy="-35" r="7.5" />
      <path d="M-9-26H9L11 0H4V14H-4V0h-7Z" />
      {arm && <path d={arm === "RIGHT" ? "M6-23 30-27v5L6-16Z" : "M-6-23-30-27v5l24 6Z"} />}
    </g>
  );
}

function Plate({ x, y, full = true }: { x: number; y: number; full?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse rx="12" ry="4" fill={full ? BONE : DIM} />
      {full && <path d="M-7-2a7 7 0 0 1 14 0Z" fill="#d4a72c" />}
    </g>
  );
}

function SlabArt() {
  return (
    <svg viewBox="0 0 360 240" className="h-full w-full" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 80})`}>
          <path d="M10 72H120V80H10ZM240 72H350V80H240Z" fill={DIM} />
          <text x="16" y="28" fill={DIM} fontSize="20" fontFamily="var(--font-anton)">
            {i + 1}
          </text>
        </g>
      ))}
      <path d="M130 0V240M230 0V240" stroke={DIM} strokeDasharray="3 6" />
      <Body x={76} y={58} />
      <Body x={290} y={58} />
      <Body x={96} y={138} arm="RIGHT" />
      <Body x={276} y={138} />
      <Body x={70} y={218} fill={DIM} />
      <Body x={300} y={218} fill={DIM} />
      <rect x="124" y="126" width="112" height="9" fill={SIGNAL} />
      <Plate x={146} y={123} />
      <Plate x={180} y={123} full={false} />
      <Plate x={214} y={123} />
      <path d="M180 150v44m-10-12 10 14 10-14" stroke={SIGNAL} strokeWidth="4" fill="none" />
    </svg>
  );
}

function WinchArt() {
  return (
    <svg viewBox="0 0 360 240" className="h-full w-full" aria-hidden="true">
      <path d="M20 200H340V208H20Z" fill={DIM} />
      <path d="M96 0V104" stroke={BONE} strokeWidth="4" strokeDasharray="8 4" />
      <circle cx="96" cy="136" r="34" fill={STEEL} stroke={BONE} strokeWidth="6" />
      <circle cx="96" cy="136" r="7" fill={BONE} />
      <path d="M96 136 132 160H142" stroke={SIGNAL} strokeWidth="7" fill="none" />
      <Body x={170} y={186} arm="LEFT" />
      <g transform="translate(228 70)">
        <path d="M0 0H100V18H0Z" fill="none" stroke={BONE} strokeWidth="2" />
        <path d="M3 3H97V15H3Z" fill={SIGNAL} />
        <path d="M0 48H100V66H0Z" fill="none" stroke={BONE} strokeWidth="2" />
        <path d="M3 51H97V63H3Z" fill={BLOOD} />
        <path d="m38 45 24 24M62 45 38 69" stroke={BONE} strokeWidth="4" />
      </g>
    </svg>
  );
}

function HoleArt() {
  return (
    <svg viewBox="0 0 360 240" className="h-full w-full" aria-hidden="true">
      <path d="M272 58 176 226H262Z" fill={SIGNAL} opacity=".2" />
      <path d="M10 104H130V112H10ZM240 104H350V112H240ZM10 226H350V234H10Z" fill={DIM} />
      <Body x={82} y={90} arm="RIGHT" />
      <Body x={146} y={104} tilt={34} fill={BLOOD} />
      <path d="M172 124c8 14 6 36 2 56m-11-11 10 15 12-12" stroke={BLOOD} strokeWidth="4" fill="none" />
      <Body x={264} y={90} />
      <Body x={236} y={212} fill={DIM} arm="LEFT" />
      <Plate x={200} y={198} />
    </svg>
  );
}

function LiftArt() {
  return (
    <svg viewBox="0 0 360 240" className="h-full w-full" aria-hidden="true">
      <path d="M58 0V176M302 0V176" stroke={DIM} strokeWidth="4" />
      <rect x="46" y="176" width="268" height="12" fill={BONE} />
      <Body x={86} y={162} arm="RIGHT" />
      <Body x={130} y={162} arm="RIGHT" />
      <Body x={186} y={162} fill={BLOOD} />
      <Body x={242} y={162} arm="LEFT" />
      <Body x={282} y={162} arm="LEFT" />
      <g transform="translate(180 74)">
        <path d="M-54 0A54 54 0 0 1 54 0" fill="none" stroke={BONE} strokeWidth="7" />
        <path d="M17-51.300A54 54 0 0 1 54 0" fill="none" stroke={BLOOD} strokeWidth="7" />
        <path d="M0 0 36-30" stroke={SIGNAL} strokeWidth="5" />
      </g>
      <path d="M186 196v32m-9-11 9 13 9-13" stroke={BLOOD} strokeWidth="4" fill="none" />
    </svg>
  );
}

const PANELS = [
  {
    title: "FOOD GOES DOWN",
    art: SlabArt,
    lines: [
      `The slab stops ${RULES.SLAB_STOP_MS / 1000} seconds at every level. Top eats first.`,
      "Eat one plate and you live through the night. Take two and somebody below gets none.",
    ],
  },
  {
    title: "CRANK THE WINCH",
    art: WinchArt,
    lines: [
      "Hold E at the wheel on the left wall. A raised winch lets the lift carry more tonight.",
      "Gluttons can jam it. That looks exactly like cranking, until night.",
    ],
  },
  {
    title: "THE HOLE IS OPEN",
    art: HoleArt,
    lines: [
      "Stand at the edge to spy on the level below. Or ride the slab down and follow the food.",
      "Anyone can shove you in. From the bottom level, that kills you.",
    ],
  },
  {
    title: "PEOPLE GO UP",
    art: LiftArt,
    lines: [
      "At night everyone rides the lift. Too heavy? Point fingers. Whoever has the most gets thrown off.",
      "A glutton's food weighs double. If every level looks clean and the lift is still too heavy, one of you is lying.",
      `Inmates win at the surface. Gluttons win if you are still down here after day ${RULES.MAX_DAYS}.`,
    ],
  },
] as const;

export function HowToPlay({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState(0);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const go = useCallback((next: number) => {
    pitAudio.playClick();
    setPage(Math.max(0, Math.min(PANELS.length - 1, next)));
  }, []);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(page + 1);
      else if (e.key === "ArrowLeft") go(page - 1);
      else if (/^[1-4]$/.test(e.key)) go(Number(e.key) - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose, page]);

  const panel = PANELS[page];
  const Art = panel.art;
  const last = page === PANELS.length - 1;

  return (
    <div role="dialog" aria-modal="true" aria-label="How to play" className="fixed inset-0 z-[58] flex flex-col bg-pit-void p-5 sm:p-10">
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {PANELS.map((p, i) => (
            <button
              key={p.title}
              type="button"
              aria-label={p.title}
              aria-current={i === page}
              onClick={() => go(i)}
              className={`h-9 w-9 font-display text-xl ${i === page ? "bg-pit-signal text-pit-void" : "text-pit-bone/80 hover:text-pit-bone"}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="min-h-9 px-2 font-display text-xl uppercase text-pit-bone hover:text-pit-signal"
        >
          CLOSE
        </button>
      </div>

      <div key={page} className="pit-slam mx-auto grid min-h-0 w-full max-w-5xl flex-1 content-center items-center gap-6 md:grid-cols-2 md:gap-12">
        <div className="mx-auto aspect-[3/2] max-h-[36dvh] w-full md:max-h-none">
          <Art />
        </div>
        <div>
          <h2 className="font-display text-4xl uppercase leading-none text-pit-bone sm:text-6xl">{panel.title}</h2>
          {panel.lines.map((l) => (
            <p key={l} className="mt-4 max-w-md font-mono text-sm leading-relaxed text-pit-bone/95 sm:text-base">
              {l}
            </p>
          ))}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-5xl justify-between">
        <button
          type="button"
          disabled={page === 0}
          onClick={() => go(page - 1)}
          className="min-h-11 font-display text-2xl uppercase text-pit-bone hover:text-pit-signal disabled:invisible"
        >
          ◂ BACK
        </button>
        <button
          type="button"
          onClick={() => (last ? onClose() : go(page + 1))}
          className="min-h-11 bg-pit-signal px-6 font-display text-2xl uppercase text-pit-void hover:bg-pit-bone"
        >
          {last ? "GOT IT" : "NEXT ▸"}
        </button>
      </div>
    </div>
  );
}
