import React from "react";

/** Bone silhouettes. All draw in currentColor on a 24-unit grid. */
export interface PrisonIconProps {
  className?: string;
}

function Svg({ className = "h-5 w-5", children }: PrisonIconProps & { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      {children}
    </svg>
  );
}

export function PlateIcon({ className }: PrisonIconProps) {
  return (
    <Svg className={className}>
      <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z" />
      <circle cx="12" cy="12" r="4.4" />
    </Svg>
  );
}

/** An eaten plate. */
export function BoneIcon({ className }: PrisonIconProps) {
  return (
    <Svg className={className}>
      <path d="M5.2 14.2a2.7 2.7 0 1 0 .6 4 2.7 2.7 0 1 0 4-.6l7.8-7.8a2.7 2.7 0 1 0-.6-4 2.7 2.7 0 1 0-4 .6Z" transform="translate(.6 -.1)" />
    </Svg>
  );
}

export function WinchIcon({ className }: PrisonIconProps) {
  return (
    <Svg className={className}>
      <path d="M11 2h2v5.1a5 5 0 0 1 3.6 2.7l4.6-1.7.7 1.9-4.9 1.8a5 5 0 1 1-6-4.7V2Zm1 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
      <path d="M5 20h14v2H5z" />
    </Svg>
  );
}

export function SkullIcon({ className }: PrisonIconProps) {
  return (
    <Svg className={className}>
      <path
        fillRule="evenodd"
        d="M12 2c-5 0-8.5 3.4-8.5 8 0 3 1.4 5 3.5 6.3V20h2.2v-2h1.6v2h2.4v-2h1.6v2H17v-3.7c2.100-1.300 3.500-3.300 3.500-6.300 0-4.600-3.500-8-8.500-8ZM8.500 9a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400Zm7 0a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400ZM12 13.200l1.200 2.300h-2.400Z"
      />
    </Svg>
  );
}

export function FingerIcon({ className }: PrisonIconProps) {
  return (
    <Svg className={className}>
      <path d="M2 9.500 14.500 8c1.300-.100 1.300 2.400 0 2.500l-3 .400H19a3 3 0 0 1 3 3V17a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3v-5.500l-7 .500Z" transform="translate(0 -2)" />
    </Svg>
  );
}

export function VolumeOnIcon({ className }: PrisonIconProps) {
  return (
    <Svg className={className}>
      <path d="M3 9h4l6-5v16l-6-5H3Zm12.500-.800 1.400-1.400a7 7 0 0 1 0 10.400l-1.400-1.400a5 5 0 0 0 0-7.600Z" />
    </Svg>
  );
}

export function VolumeOffIcon({ className }: PrisonIconProps) {
  return (
    <Svg className={className}>
      <path d="M3 9h4l6-5v16l-6-5H3Zm12.300.800 1.400-1.400 1.900 1.900 1.900-1.900 1.400 1.400-1.900 1.900 1.900 1.900-1.400 1.400-1.900-1.900-1.900 1.900-1.400-1.400 1.900-1.900Z" />
    </Svg>
  );
}
