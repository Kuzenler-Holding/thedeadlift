import React from "react";
import type { Job } from "@/game/rules";

/** Bone silhouettes. All draw in currentColor on a 24-unit grid. */
export interface PrisonIconProps {
  className?: string;
}

function icon(name: string, d: string, extra?: { evenOdd?: boolean; transform?: string }) {
  function Icon({ className = "h-5 w-5" }: PrisonIconProps) {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d={d} fillRule={extra?.evenOdd ? "evenodd" : undefined} transform={extra?.transform} />
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

export const SkullIcon = icon(
  "SkullIcon",
  "M12 2c-5 0-8.500 3.400-8.500 8 0 3 1.400 5 3.500 6.300V20h2.200v-2h1.600v2h2.400v-2h1.600v2H17v-3.700c2.100-1.300 3.500-3.300 3.500-6.300 0-4.600-3.500-8-8.500-8ZM8.500 9a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400Zm7 0a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400ZM12 13.200l1.200 2.300h-2.400Z",
  { evenOdd: true }
);

export const FingerIcon = icon(
  "FingerIcon",
  "M0 8.500h3.200V21H0ZM4.200 9.200 8 3.600c1-1.400 3.200-.6 3 1.100L10.600 7.500H22a2 2 0 0 1 0 4.100h-7.200a1.900 1.900 0 0 1 .3 3.500 1.900 1.900 0 0 1-.9 3.300 1.800 1.800 0 0 1-1.700 2.600H8l-3.800-1.300Z",
  { transform: "matrix(-1 0 0 1 24 0)" }
);

export const PlateIcon = icon(
  "PlateIcon",
  "M12 5.500c5.800 0 10.500 2.900 10.500 6.500s-4.700 6.500-10.500 6.500S1.500 15.600 1.500 12 6.200 5.500 12 5.500Zm0 3c-3.900 0-7 1.600-7 3.500s3.100 3.500 7 3.500 7-1.600 7-3.500-3.100-3.500-7-3.500Zm0 1.200c2.700 0 4.800 1 4.800 2.300s-2.100 2.300-4.800 2.300-4.800-1-4.800-2.300 2.100-2.300 4.800-2.300Z",
  { evenOdd: true }
);

/** The same plate with nothing on it. */
export const BonePlateIcon = icon(
  "BonePlateIcon",
  "M12 5.500c5.800 0 10.500 2.900 10.500 6.500s-4.700 6.500-10.500 6.500S1.500 15.600 1.500 12 6.200 5.500 12 5.500Zm0 1.400c-5 0-9 2.300-9 5.100s4 5.100 9 5.100 9-2.300 9-5.100-4-5.100-9-5.100Z",
  { evenOdd: true }
);

export const HeartIcon = icon("HeartIcon", "M12 21 4.200 13C-.5 8 5.500.8 12 6.500 18.500.8 24.500 8 19.800 13Z");
export const UpIcon = icon("UpIcon", "M12 3 21 13h-5.500v8h-7v-8H3Z");
export const DownIcon = icon("DownIcon", "M12 21 3 11h5.500V3h7v8H21Z");

/** A folded page: everything only you know. */
export const PageIcon = icon(
  "PageIcon",
  "M4 2h11l5 5v15H4Zm3 8v2h10v-2Zm0 4v2h10v-2Zm0 4v2h6v-2Zm7-15v5h5Z",
  { evenOdd: true }
);

export const PencilIcon = icon("PencilIcon", "M16.500 2.500 21.500 7.500 19 10 14 5ZM13 6l5 5L8 21H3v-5Z");
export const MouthIcon = icon(
  "MouthIcon",
  "M2 11c3-4 6-5.500 8-5.500 1 0 1.500.5 2 .5s1-.5 2-.5c2 0 5 1.500 8 5.500-2.500 5-6 8-10 8S4.500 16 2 11Zm3 .200c2 .8 4.500 1.300 7 1.300s5-.5 7-1.300l-4-1.700c-1 0-2 .7-3 .7s-2-.7-3-.7Z",
  { evenOdd: true }
);
/* ---------- voices ---------- */

const MIC = "M12 1.500a4 4 0 0 1 4 4v6a4 4 0 0 1-8 0v-6a4 4 0 0 1 4-4ZM4.500 10H7v1.500a5 5 0 0 0 10 0V10h2.500v1.500a7.500 7.500 0 0 1-6.200 7.400V21H17v2H7v-2h3.700v-2.100a7.500 7.500 0 0 1-6.200-7.400Z";
export const MicIcon = icon("MicIcon", MIC);
/** The bar is cut out of the microphone first, so it reads at any size. */
export function MicOffIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <mask id="mic-cut">
        <path d="M0 0h24v24H0Z" fill="#fff" />
        <path d="M1 3 21 23" stroke="#000" strokeWidth="7" />
      </mask>
      <path d={MIC} mask="url(#mic-cut)" />
      <path d="M1.500 2.500 21.500 22.500" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}
/** This voice does not reach you. */
export function EarOffIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.600" aria-hidden="true">
      <path d="M7 9.500a5.500 5.500 0 1 1 11 0c0 4-3.500 4.500-4 8-.4 2.600-1.800 4-3.700 4A3.300 3.300 0 0 1 7 18.200M10.500 10a2 2 0 0 1 4 0" />
      <path d="M2.500 2.500 21.500 21.500" stroke="#e5534b" strokeWidth="3.200" />
    </svg>
  );
}

export const KeysIcon = icon(
  "KeysIcon",
  "M1 5h22v14H1Zm3 3v2h2V8Zm4 0v2h2V8Zm4 0v2h2V8Zm4 0v2h4V8ZM4 12v4h3v-4Zm5 0v4h7v-4Zm9 0v4h2v-4Z",
  { evenOdd: true }
);
export const ShareIcon = icon("ShareIcon", "M12 1.500 18 8h-4v8h-4V8H6ZM3 12h4v7h10v-7h4v10H3Z");
export const LockIcon = icon("LockIcon", "M3 10h3V7a6 6 0 0 1 12 0v3h3v12H3Zm6 0h6V7a3 3 0 0 0-6 0Zm1.500 4v4h3v-4Z", { evenOdd: true });
export const TickIcon = icon("TickIcon", "M2 13 5 9.500l4.500 4.200L19.500 3 22 5.800 9.800 20Z");
export const MenuIcon = icon("MenuIcon", "M3 5h18v3H3Zm0 6h18v3H3Zm0 6h18v3H3Z");

export function GlobeIcon({ className = "h-5 w-5" }: PrisonIconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <ellipse cx="12" cy="12" rx="4.2" ry="9.5" />
      <path d="M2.8 9.2h18.4M2.8 14.8h18.4" />
    </svg>
  );
}

export const VolumeOnIcon = icon(
  "VolumeOnIcon",
  "M3 9h4l6-5v16l-6-5H3Zm12.500-.800 1.400-1.400a7 7 0 0 1 0 10.400l-1.400-1.400a5 5 0 0 0 0-7.600Z"
);
export const VolumeOffIcon = icon(
  "VolumeOffIcon",
  "M3 9h4l6-5v16l-6-5H3Zm12.300.800 1.400-1.400 1.900 1.900 1.900-1.900 1.400 1.400-1.900 1.900 1.900 1.900-1.400 1.400-1.900-1.900-1.900 1.900-1.400-1.400 1.900-1.900Z"
);

/* ---------- jobs ---------- */

const drawn = (d: string, extra?: React.ReactNode) =>
  function Drawn() {
    return (
      <g fill="none" stroke="currentColor" strokeWidth="2.600">
        <path d={d} />
        {extra}
      </g>
    );
  };
const solid = (d: string) =>
  function Solid() {
    return <path d={d} fill="currentColor" fillRule="evenodd" />;
  };

const JOB_ART: Partial<Record<Job, () => React.ReactElement>> = {
  WEIGHER: solid("M10.700 2h2.600v3H20v2.200h-.800L22.500 14a4.300 3.500 0 0 1-8.600 0l3.200-6.800h-3.800V19H18v3H6v-3h4.700V7.200H6.900L10.100 14a4.300 3.500 0 0 1-8.600 0l3.300-6.800H4V5h6.700Z"),
  LOOKOUT: solid(
    "M12 4.500c5 0 9 3.700 11.300 7.500-2.300 3.800-6.300 7.500-11.300 7.500S3 15.800.700 12C3 8.200 7 4.500 12 4.500Zm0 3a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9Zm0 2.200a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600Z"
  ),
  COOK: solid("M6.500 14.300A5.200 5.200 0 0 1 6.200 4.500a6.200 6.200 0 0 1 11.600 0 5.200 5.200 0 0 1-.3 9.800V17h-11ZM6.500 18.700h11V22h-11Z"),
  EAR: drawn("M6 9a6 6 0 1 1 12 0c0 4.500-3.800 5-4.300 8.500-.4 3-2 4.300-4.100 4.300A3.600 3.600 0 0 1 6 18.300M9.800 9.500a2.300 2.300 0 0 1 4.600 0c0 2-2.400 2-2.400 4.300"),
  MEDIC: solid("M8.700 2h6.600v6.700H22v6.600h-6.700V22H8.700v-6.700H2V8.700h6.700Z"),
  CLERK: drawn("M4.500 3v18M9.500 3v18M14.500 3v18M19.500 3v18M1 17.500 23 6.500"),
  FORGER: solid(
    "M11 4.500v15C5.600 19.200 1.200 16 1.200 12S5.600 4.800 11 4.500ZM13 4.500c5.500.300 9.800 3.500 9.800 7.500s-4.300 7.200-9.800 7.500v-2c4.300-.300 7.700-2.600 7.700-5.500S17.300 6.800 13 6.500Z"
  ),
  SMUGGLER: solid("M4.200 10 10 4.200l2 6.300-5 3.800ZM11.700 3.700l6 1.500 2.800 5.600-6.900.300ZM3 11.700l3.700 4L8 20.500H4.800L1.800 16ZM8.400 15.600l5-3.200 7.700-.300 1.700 4.200-3 4.200H9.800Z"),
  // Two open hands under somebody
  CATCHER: solid("M12 1.500a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM1.500 11.500l2.800-.800 2.900 5.300h9.600l2.900-5.300 2.800.800-3.300 9.500a2 2 0 0 1-1.900 1.300H6.700A2 2 0 0 1 4.800 21ZM8.500 9h7l1 5h-9Z"),
  // A ladder with the way pointed out
  CLIMBER: drawn("M3 22.500v-21M11 22.500v-21M3 6h8M3 12h8M3 18h8M18.500 21V6M15 9.700 18.500 6 22 9.700"),
  KEYHOLDER: solid("M7.500 6a6 6 0 0 1 5.800 4.500H23v3.200h-2.200V18h-3.200v-4.300h-4.300A6 6 0 1 1 7.500 6Zm0 3.700a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600Z"),
  // A drop running over the edge
  GREASER: solid("M12.500 1.500c3.200 4.400 5 7.200 5 9.500a5 5 0 0 1-10 0c0-2.300 1.800-5.100 5-9.500ZM1.500 18H15v-1.500h3V18h4.500v3H20v1.500h-3V21H1.500Z"),
  // Strings from above
  FIXER: drawn("M3 3h18M6 3v8M12 3v5M18 3v8M12 14v5M8.500 22.500 12 18.500l3.500 4M6 11l6 3.500 6-3.500", <circle cx="12" cy="10.500" r="2.500" fill="currentColor" stroke="none" />),
  BAIT: drawn("M16 7v7.800a5.800 5.800 0 0 1-11.600 0V10l4 4", <circle cx="16" cy="4" r="2.300" />),
};

/** What a job does, in one silhouette. A plain inmate has none. */
export function JobIcon({ job, className = "h-6 w-6" }: { job: Job; className?: string }) {
  const Art = JOB_ART[job];
  if (!Art) return null;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <Art />
    </svg>
  );
}

/** One body in a line-up. */
export function HeadIcon({ className = "", missing = false, mouth = false, asks = false }: { className?: string; missing?: boolean; mouth?: boolean; asks?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 26"
      className={className}
      fill={missing ? "none" : "currentColor"}
      stroke={missing ? "currentColor" : "none"}
      strokeWidth="1.600"
      strokeDasharray="3 2"
      aria-hidden="true"
    >
      <path d="M12 1.500a6 6 0 0 1 6 6c0 2.600-1.300 4.700-3 5.700 4 .8 7 3.300 7.500 11.300h-21C2 16.500 5 14 9 13.200c-1.700-1-3-3.100-3-5.700a6 6 0 0 1 6-6Z" />
      {mouth && <path d="M8.300 8.600h7.400c-.3 2.400-1.900 3.700-3.700 3.700S8.600 11 8.300 8.600Z" fill="#0c0d0b" />}
      {asks && <path d="M9.200 6.800c0-1.900 1.200-3 2.900-3s2.900 1 2.900 2.600c0 2-2 2-2 3.700h-1.900c0-2.300 1.900-2.500 1.900-3.700 0-.6-.4-1-1-1s-1 .5-1 1.400ZM11 11h2.100v2H11Z" fill="#0c0d0b" stroke="none" />}
    </svg>
  );
}

/** Three heads: who can be in here. */
export const CrowdIcon = icon(
  "CrowdIcon",
  "M12 3.500a3.700 3.700 0 0 1 1.900 6.900c2.700.7 4.300 3.200 4.600 9.600h-13c.3-6.400 1.900-8.900 4.600-9.600A3.700 3.700 0 0 1 12 3.500ZM5 5.500c.9 0 1.700.4 2.200 1-.5 1.800-.1 3.300.9 4.600-2.400 1.400-3.700 3.900-4.100 6.900H.500c.200-4 1.200-5.800 3-6.400A3 3 0 0 1 5 5.500Zm14 0a3 3 0 0 1 1.500 6.100c1.800.6 2.800 2.400 3 6.400H20c-.4-3-1.700-5.500-4.100-6.900 1-1.300 1.400-2.800.9-4.600a3 3 0 0 1 2.200-1Z"
);
