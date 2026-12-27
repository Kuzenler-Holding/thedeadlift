"use client";

import React from "react";

/** Mount once: the filters every chalk mark uses. */
export function ChalkDefs() {
  return (
    <svg aria-hidden="true" className="absolute h-0 w-0">
      <filter id="pit-chalk" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.62" numOctaves="2" seed="4" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="d" />
        <feColorMatrix in="n" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  5 0 0 0 -1.35" result="dust" />
        <feComposite in="d" in2="dust" operator="in" />
      </filter>
    </svg>
  );
}

/** One hand's handwriting, on a 20 by 30 grid. */
const DIGITS: Record<string, string> = {
  "0": "M11 3C5 2 3 9 3 15.500S5 27 10 27s7-6 7-12S14 3 9 4",
  "1": "M4.500 9 11 3.500 10.500 27.500",
  "2": "M3.500 9C4 2 16 1 16 9c0 6.500-9 12-12.500 18L17.500 26",
  "3": "M4 5.500C8 1 16 3 15 9c-.5 4-4 5.500-7 5.500 5 0 8.500 2 8.500 6 0 7.500-9 8.500-13 4",
  "4": "M13.500 27.500 13 3 2.500 19.500 18 19",
  "5": "M16.500 3 6 3.500 5 14c5-3 12-1 12 5.500 0 8-10 9.500-14 5",
  "6": "M15 3.500C7 5 3 13 3 20c0 9 14 9.500 14 .5 0-7.500-11-7.500-13.500-1.500",
  "7": "M3 4.500 17 4C12 11 9.500 18 8.500 27.500",
  "8": "M10.500 14C3 12 4 3 10 3s7 8.500 0 11-8 4-7 8c1 7 13 7 14 0 .8-4-2-6.200-6.500-8",
  "9": "M16.500 10C16 1 3 1 3 10c0 7 11.500 7 13.500 .5C16.500 17 15 22 11.500 27.500",
  "?": "M4 8.500C4 1 16.500 1 16.500 8.500c0 5-6 5-6.500 11M10 25.500v1.500",
};

export function ChalkNumber({
  value,
  size = 30,
  bad = false,
  delay = null,
  className = "",
}: {
  /** null = nobody saw. */
  value: number | null;
  size?: number;
  bad?: boolean;
  /** Seconds before it gets written; null = it was already there. */
  delay?: number | null;
  className?: string;
}) {
  const text = value === null ? "?" : String(value);
  return (
    <svg
      viewBox={`-1 0 ${text.length * 20 + 2} 30`}
      height={size}
      width={(size / 30) * (text.length * 20 + 2)}
      // Small digits have no chalk to lose
      className={`${size < 28 ? "" : "pit-chalk"} shrink-0 ${bad ? "text-pit-alarm" : "text-pit-bone"} ${className}`}
      role="img"
      aria-label={value === null ? "did not see" : text}
      fill="none"
      stroke="currentColor"
      strokeWidth={bad ? 4.4 : 3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {[...text].map((c, i) => (
        <path
          key={`${i}${c}`}
          d={DIGITS[c]}
          pathLength={1}
          transform={`translate(${i * 20} 0) rotate(${(i % 2 ? 1.5 : -1.5)} 10 15)`}
          className={delay === null ? "" : "pit-write"}
          style={delay === null ? undefined : { animationDelay: `${delay + i * 0.16}s` }}
        />
      ))}
    </svg>
  );
}

/** Prisoner's count: four strokes and a slash. */
export function Tally({ n, size = 18, className = "" }: { n: number; size?: number; className?: string }) {
  const groups = Array.from({ length: Math.ceil(n / 5) }, (_, g) => Math.min(5, n - g * 5));
  return (
    <span className={`inline-flex gap-1.5 ${className}`} role="img" aria-label={String(n)}>
      {groups.map((k, g) => (
        <svg
          key={g}
          viewBox={`0 0 ${k === 5 ? 26 : k * 5.5 + 2} 22`}
          height={size}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          {Array.from({ length: Math.min(4, k) }, (_, i) => (
            <path key={i} d={`M${3 + i * 5.500 + (i % 2) * 0.8} 2.500 ${2.600 + i * 5.500} 19.500`} />
          ))}
          {k === 5 && <path d="M1 17 24 5" />}
        </svg>
      ))}
    </span>
  );
}

/** Two stories that do not meet. Runs from the number above to the number below. */
export function Crack({ delay = 0, className = "" }: { delay?: number | null; className?: string }) {
  return (
    <svg
      viewBox="0 0 300 26"
      preserveAspectRatio="none"
      className={`${delay === null ? "" : "pit-crack"} block text-pit-alarm ${className}`}
      style={delay === null ? undefined : { animationDelay: `${delay}s` }}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M0 13 22 10 40 15 63 9 84 14 112 8 131 16 158 7 176 17 203 9 224 18 246 8 268 15 284 10 300 13 285 14 269 19 247 13 226 24 201 14 178 23 157 12 133 21 111 12 86 18 62 13 41 18 21 13Z" />
      <path d="M131 16 137 25 141 24ZM203 9 210 1 206 1ZM62 9 57 2 60 2ZM246 13 253 24 256 23Z" />
    </svg>
  );
}
