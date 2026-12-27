import React from "react";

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

/** Three links of the hoist chain. */
export const ChainIcon = icon(
  "ChainIcon",
  "M12 0c2.200 0 4 1.700 4 3.800v3.400C16 9.300 14.200 11 12 11S8 9.300 8 7.200V3.800C8 1.700 9.800 0 12 0Zm0 2.200c-1 0-1.800.7-1.800 1.600v3.400c0 .9.800 1.600 1.800 1.600s1.800-.7 1.800-1.600V3.800c0-.9-.8-1.600-1.800-1.600ZM10.900 8h2.200v8h-2.200ZM12 13c2.200 0 4 1.700 4 3.800v3.400c0 2.100-1.800 3.800-4 3.800s-4-1.700-4-3.800v-3.400C8 14.700 9.800 13 12 13Zm0 2.200c-1 0-1.800.7-1.800 1.600v3.400c0 .9.800 1.600 1.800 1.600s1.800-.7 1.800-1.600v-3.400c0-.9-.8-1.600-1.800-1.600Z",
  { evenOdd: true }
);

export const SkullIcon = icon(
  "SkullIcon",
  "M12 2c-5 0-8.500 3.400-8.500 8 0 3 1.400 5 3.500 6.300V20h2.200v-2h1.600v2h2.400v-2h1.600v2H17v-3.700c2.100-1.300 3.500-3.300 3.500-6.300 0-4.600-3.500-8-8.500-8ZM8.500 9a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400Zm7 0a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400ZM12 13.200l1.200 2.300h-2.400Z",
  { evenOdd: true }
);

export const FingerIcon = icon(
  "FingerIcon",
  "M2 9.500 14.500 8c1.300-.100 1.300 2.400 0 2.500l-3 .400H19a3 3 0 0 1 3 3V17a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3v-5.500l-7 .500Z",
  { transform: "translate(0 -2)" }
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
export const KeysIcon = icon(
  "KeysIcon",
  "M1 5h22v14H1Zm3 3v2h2V8Zm4 0v2h2V8Zm4 0v2h2V8Zm4 0v2h4V8ZM4 12v4h3v-4Zm5 0v4h7v-4Zm9 0v4h2v-4Z",
  { evenOdd: true }
);
export const ShareIcon = icon("ShareIcon", "M12 1.500 18 8h-4v8h-4V8H6ZM3 12h4v7h10v-7h4v10H3Z");
export const TickIcon = icon("TickIcon", "M2 13 5 9.500l4.500 4.200L19.500 3 22 5.800 9.800 20Z");
export const MenuIcon = icon("MenuIcon", "M3 5h18v3H3Zm0 6h18v3H3Zm0 6h18v3H3Z");

export const VolumeOnIcon = icon(
  "VolumeOnIcon",
  "M3 9h4l6-5v16l-6-5H3Zm12.500-.800 1.400-1.400a7 7 0 0 1 0 10.400l-1.400-1.400a5 5 0 0 0 0-7.600Z"
);
export const VolumeOffIcon = icon(
  "VolumeOffIcon",
  "M3 9h4l6-5v16l-6-5H3Zm12.300.800 1.400-1.400 1.900 1.900 1.900-1.900 1.400 1.400-1.900 1.900 1.900 1.900-1.400 1.400-1.900-1.900-1.900 1.900-1.400-1.400 1.900-1.900Z"
);
