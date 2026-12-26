import React from "react";
import type { ItemId, PlateId } from "@/config/game";

export interface PrisonIconProps {
  className?: string;
}

const DEFAULT_CLASS = "w-5 h-5";

export function CrowbarIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Hooked pry-bar silhouette with split claw notch and angled chisel foot */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M15.8 2.2L20.9 4.5L19.9 6.6L16.5 5.1L15.1 6.5L17.9 7.8L16.9 9.7L13.7 8.2L7.3 14.6L8.4 17.6L6.3 21.8L2.6 20.1L5.4 16.5L4.5 14L12.7 5.8L12.1 4.2L15.8 2.2Z"
      />
    </svg>
  );
}

export function PillsIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Utilitarian split capsule + secondary tablet silhouette */}
      <path
        fill="currentColor"
        d="M13.9 3.1C15.5 1.5 18.1 1.5 19.7 3.1C21.3 4.7 21.3 7.3 19.7 8.9L15.1 13.5L9.3 7.7L13.9 3.1Z"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.3 8.7L14.1 14.5L10.3 18.3C8.7 19.9 6.1 19.9 4.5 18.3C2.9 16.7 2.9 14.1 4.5 12.5L8.3 8.7ZM6 14L9.2 10.8L10.4 12L7.2 15.2L6 14Z"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M17.5 14C19.7 14 21.5 15.8 21.5 18C21.5 20.2 19.7 22 17.5 22C15.3 22 13.5 20.2 13.5 18C13.5 15.8 15.3 14 17.5 14ZM15 17.3V18.7H20V17.3H15Z"
      />
    </svg>
  );
}

export function TaintedCanIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Peeled-back sharp metal lid */}
      <path fill="currentColor" d="M6 3L17.5 1.8L18.2 4.2L6.8 5.4L6 3Z" />
      {/* Ribbed tin body with stark stencil X cutout */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5 6H19V8H5V6ZM5.5 9H18.5V19H5.5V9ZM5 20H19V22H5V20ZM9.3 11.4L12 14.1L14.7 11.4L15.9 12.6L13.2 15.3L15.9 18H14.1L12 15.9L9.9 18H8.1L10.8 15.3L8.1 12.6L9.3 11.4Z"
      />
    </svg>
  );
}

export function ZipTiesIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Tactical rigid restraint loop with ratchet head and locking tail */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M11 3C6.6 3 3 6.6 3 11C3 14.4 5.1 17.3 8.1 18.4V15.9C6.4 15 5.3 13.1 5.3 11C5.3 7.8 7.8 5.3 11 5.3C14.2 5.3 16.7 7.8 16.7 11C16.7 13.1 15.6 15 13.9 15.9V18.4C16.9 17.3 19 14.4 19 11C19 6.6 15.4 3 11 3Z"
      />
      {/* Ratchet lock block */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.2 15.2H13.8V19.6H8.2V15.2ZM9.8 16.7V18.1H12.2V16.7H9.8Z"
      />
      {/* Serrated pull tail */}
      <path
        fill="currentColor"
        d="M14.6 17.1H21.5V19.2H20V18.5H19V19.2H17.6V18.5H16.6V19.2H14.6V17.1Z"
      />
    </svg>
  );
}

export function WinchCableIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top steel winch drum */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5 2H19V4H17V9H19V11H5V9H7V4H5V2ZM9 4V9H15V4H9Z"
      />
      {/* Taut cable and heavy hoist hook */}
      <path
        fill="currentColor"
        d="M11 11H13V14.2L15.2 15.8C16.3 16.6 16.7 18.2 16 19.6C15.3 21.1 13.7 22 12 22C9.8 22 8 20.3 8 18.1H10.2C10.2 19.1 11 19.9 12 19.9C13 19.9 13.8 19.2 13.9 18.3C14 17.7 13.6 17.2 13 16.8L11 15.4V11Z"
      />
    </svg>
  );
}

export function ContrabandTrayIcon({
  className = DEFAULT_CLASS,
}: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top handle & heavy sealed steel cloche/lockbox */}
      <path fill="currentColor" d="M9 4H15V6H13.5V7H10.5V6H9V4Z" />
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.5 7.5H19.5L21 15H3L4.5 7.5ZM7 10.5H17V12H7V10.5Z"
      />
      {/* Bolted base tray + dual lock clamps */}
      <path
        fill="currentColor"
        d="M2 16H22V19H19.5V20.5H16.5V19H7.5V20.5H4.5V19H2V16Z"
      />
    </svg>
  );
}

export function RationPlateIcon({
  className = DEFAULT_CLASS,
}: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Institutional rectangular steel mess tray with compartment cutouts */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2 5H22V19H2V5ZM4 7V11.5H9.5V7H4ZM11 7V11.5H15.5V7H11ZM17 7V11.5H20V7H17ZM4 13V17H14.5V13H4ZM16 13V17H20V13H16Z"
      />
    </svg>
  );
}

export function SkullIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Stark angular L4D2-style stencil skull silhouette */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M7 2H17L21 6.5V13.5L18.5 16V18.5H16.5V21.5H14.8V18.5H13.2V21.5H10.8V18.5H9.2V21.5H7.5V18.5H5.5V16L3 13.5V6.5L7 2ZM6.5 9.2L7.5 12.2H10.6L10.2 9.2H6.5ZM13.8 9.2L13.4 12.2H16.5L17.5 9.2H13.8ZM12 12.5L10.8 15.2H13.2L12 12.5Z"
      />
    </svg>
  );
}

export function CctvLensIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Wall-mounted box surveillance camera silhouette */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2 5H17.5L22 9.5L19.5 14.5H14.8L13.2 12.5H11.5V17H6V20H2V14H4.5V15H9.5V12.5H2V5ZM5 8V10H8V8H5Z"
      />
      {/* Lens hood rim */}
      <path fill="currentColor" d="M20.5 10.6L22.5 11.7L21.2 14.2L19.2 13.1L20.5 10.6Z" />
    </svg>
  );
}

export function IntercomIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Concrete-shaft wall intercom plate with louvered grille */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4 2H20V22H4V2ZM6.5 5V6.6H17.5V5H6.5ZM6.5 8.2V9.8H17.5V8.2H6.5ZM6.5 11.4V13H17.5V11.4H6.5ZM7.5 16V19H12.5V16H7.5ZM14.5 16.5V18.5H16.5V16.5H14.5Z"
      />
    </svg>
  );
}

export function VolumeOnIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Sharp mechanical speaker cone + angular output bars */}
      <path fill="currentColor" d="M3 9H7.5L13 4V20L7.5 15H3V9Z" />
      <path
        fill="currentColor"
        d="M15.5 8.5H17.5V15.5H15.5V8.5ZM19 5.5H21V18.5H19V5.5Z"
      />
    </svg>
  );
}

export function VolumeOffIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Sharp mechanical speaker cone + hard X mute mark */}
      <path fill="currentColor" d="M3 9H7.5L13 4V20L7.5 15H3V9Z" />
      <path
        fill="currentColor"
        d="M16.4 8.2L18.5 10.3L20.6 8.2L22 9.6L19.9 11.7L22 13.8L20.6 15.2L18.5 13.1L16.4 15.2L15 13.8L17.1 11.7L15 9.6L16.4 8.2Z"
      />
    </svg>
  );
}

export interface ItemIconProps {
  item: ItemId;
  className?: string;
}

export function ItemIcon({ item, className }: ItemIconProps) {
  switch (item) {
    case "CROWBAR":
      return <CrowbarIcon className={className} />;
    case "PILLS":
      return <PillsIcon className={className} />;
    case "TAINTED_CAN":
      return <TaintedCanIcon className={className} />;
    case "ZIP_TIES":
      return <ZipTiesIcon className={className} />;
    case "WINCH_CABLE":
      return <WinchCableIcon className={className} />;
  }
}

/* -------------------------------------------------------------------------- */
/* V2.0 Chosen Plates (CHOSEN_PLATES) — utilitarian stencil silhouettes       */
/* -------------------------------------------------------------------------- */

export function IronSkilletIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Heavy cast-iron skillet pan with rim lip, hang-hole handle, and seared slab */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.5 4.8L10.3 6.1C12.2 6.6 13.7 7.9 14.3 9.7H22.2V14.3H14.3C13.7 16.1 12.2 17.4 10.3 17.9L8.5 19.2L6.7 17.9C3.8 17.1 1.7 14.8 1.7 12C1.7 9.2 3.8 6.9 6.7 6.1L8.5 4.8ZM8.5 7.9C5.9 7.9 3.9 9.7 3.9 12C3.9 14.3 5.9 16.1 8.5 16.1C11.1 16.1 13.1 14.3 13.1 12C13.1 9.7 11.1 7.9 8.5 7.9ZM18.4 11.1V12.9H20.8V11.1H18.4Z"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.1 9.6H10.9L11.6 12L10.9 14.4H6.1L5.4 12L6.1 9.6ZM6.9 11.3L10.1 10.6L10.3 11.4L7.1 12.1L6.9 11.3ZM6.7 12.9L9.9 12.2L10.1 13L6.9 13.7L6.7 12.9Z"
      />
    </svg>
  );
}

export function BoneBrothIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Protruding marrow bone stub rising from battered steel mess bowl */}
      <path
        fill="currentColor"
        d="M17.3 2.5C18.5 2.1 19.7 2.8 19.9 3.9C20.9 4.3 21.3 5.6 20.6 6.6C20.2 7.2 19.5 7.5 18.8 7.5L15.4 10.9H11.6L16.3 6.2C16 5.5 16.1 4.7 16.5 4.1C16.7 3.4 16.9 2.7 17.3 2.5Z"
      />
      {/* Angular steam ticks above broth surface */}
      <path
        fill="currentColor"
        d="M5.2 4.2H6.8V6.2L5.6 7.5L6.8 8.8V10H5.2V9.3L3.9 7.5L5.2 5.7V4.2ZM9.2 3.2H10.8V5.6L9.5 7L10.8 8.4V10H9.2V8.9L7.8 7L9.2 5.1V3.2Z"
      />
      {/* Heavy flanged steel bowl base */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2 11.4H22V13.4H20.4L18.4 19.2H16.6V21H7.4V19.2H5.6L3.6 13.4H2V11.4ZM5.8 14.2L6.6 16.2H17.4L18.2 14.2H5.8Z"
      />
    </svg>
  );
}

export function SaltPorkIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Coarse salt crystal pips above scored rind */}
      <path
        fill="currentColor"
        d="M5.5 3.6H7.2V5.3H5.5V3.6ZM10.8 3.2H12.4V4.8H10.8V3.2ZM16.2 3.8H17.8V5.4H16.2V3.8Z"
      />
      {/* Thick cured pork slab with rind score notches and fat-marbling cutouts */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.5 6.4H19.5L20.8 8.8V16.8H3.2V8.8L4.5 6.4ZM7 6.4V8.5H8.5V6.4H7ZM11.3 6.4V8.5H12.8V6.4H11.3ZM15.5 6.4V8.5H17V6.4H15.5ZM5.2 10.4V11.9H18.8V10.4H5.2ZM5.2 13.5V14.8H14.5V13.5H5.2ZM16 13.5V14.8H18.8V13.5H16Z"
      />
      {/* Flat steel serving slab */}
      <path fill="currentColor" d="M2 18.2H22V20.8H2V18.2Z" />
    </svg>
  );
}

export function RiceMashIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Upright blunt tin spoon planted diagonally */}
      <path
        fill="currentColor"
        d="M17.9 2.5L20.1 3.9L15.4 10.8H12.8L17.9 2.5Z"
      />
      {/* Faceted domed grain mound with carved grain ticks */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.2 11.4L6.4 7.6L10.8 6.4L15.8 7.5L19.4 11.4H4.2ZM7.4 9.1H9.1V10.3H7.4V9.1ZM10.4 7.9H12.2V9.1H10.4V7.9ZM11.8 9.6H13.5V10.7H11.8V9.6Z"
      />
      {/* Institutional flat-bottom steel bowl */}
      <path
        fill="currentColor"
        d="M2.2 12.6H21.8V14.4H20.3L18.2 19.2H16.5V21H7.5V19.2H5.8L3.7 14.4H2.2V12.6Z"
      />
    </svg>
  );
}

export function HardBiscuitIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Dense chamfered hardtack square with fractured corner bite and pinholes */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.8 3.5H15.2V6.3H17.8V8.8H20.5V16.8L18.8 18.5H4.8L3.5 17.2V4.8L4.8 3.5ZM6.8 6.5V8.3H8.6V6.5H6.8ZM11.1 6.5V8.3H12.9V6.5H11.1ZM6.8 10.6V12.4H8.6V10.6H6.8ZM11.1 10.6V12.4H12.9V10.6H11.1ZM15.4 10.6V12.4H17.2V10.6H15.4ZM6.8 14.6V16.4H8.6V14.6H6.8ZM11.1 14.6V16.4H12.9V14.6H11.1ZM15.4 14.6V16.4H17.2V14.6H15.4Z"
      />
      {/* Hard slab bottom edge */}
      <path fill="currentColor" d="M3.5 19.5H19L20.5 18V20.8H3.5V19.5Z" />
    </svg>
  );
}

export function TinnedFigIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Rolled-back key pull tab above oval tin */}
      <path fill="currentColor" d="M4 3.4H10.6V5.8H5.6V6.6H4V3.4Z" />
      <path fill="currentColor" d="M11.6 3.9H14V5.3H11.6V3.9Z" />
      {/* Shallow oval steel ration tin frame */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 7.4H18.5L22 10.8V16.4L18.5 19.8H5.5L2 16.4V10.8L5.5 7.4ZM6.3 9.4L4 11.7V15.5L6.3 17.8H17.7L20 15.5V11.7L17.7 9.4H6.3Z"
      />
      {/* Twin halved fig wedges with vertical seed-notch cutouts */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.6 10.3L11.2 12.9C11.7 14.4 10.9 16.2 9.4 16.6C7.6 17 6.1 15.8 6.1 14.1L8.6 10.3ZM8.4 13.1V15.3H9.3V13.1H8.4Z"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M15.4 10.3L17.9 14.1C17.9 15.8 16.4 17 14.6 16.6C13.1 16.2 12.3 14.4 12.8 12.9L15.4 10.3ZM14.7 13.1V15.3H15.6V13.1H14.7Z"
      />
    </svg>
  );
}

export function CannedPearIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Peeled flat metal lid angled above squat preserve tin */}
      <path fill="currentColor" d="M5.4 3.4L15.2 2L15.8 4.4L6 5.8L5.4 3.4Z" />
      {/* Ribbed cylindrical tin body with stark negative-space pear half cutout */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.5 6.4H19.5V8.2H4.5V6.4ZM5 9.2H19V19H5V9.2ZM4.5 20H19.5V21.8H4.5V20ZM12.8 10L13.7 10.5L13.1 11.4L13.6 12.5L15.1 14.6C15.6 16.2 14.3 17.8 12 17.8C9.7 17.8 8.4 16.2 8.9 14.6L10.4 12.5L11.2 10.8H12.2L12.8 10Z"
      />
    </svg>
  );
}

export function SpicedStewIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Rigid angular heat chevrons (no curly cartoon steam) */}
      <path
        fill="currentColor"
        d="M7.2 3H8.8V5.1L7.5 6.6L8.8 8.1V9.5H7.2V8.6L5.6 6.6L7.2 4.6V3ZM11 2.2H12.6V4.6L11.3 6.2L12.6 7.8V9.5H11V8.3L9.4 6.2L11 4.1V2.2Z"
      />
      {/* Heavy ladle handle sticking out top-right */}
      <path
        fill="currentColor"
        d="M17.8 3.2L19.8 4.4L16.3 9.5H13.9L17.8 3.2Z"
      />
      {/* Two-handled institutional stock pot with heavy rim band */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.2 10.4H19.8V12.2H22.2V14.6H19.8V18.6L18 20.6H6L4.2 18.6V14.6H1.8V12.2H4.2V10.4ZM6.6 13.6V15H17.4V13.6H6.6ZM7.2 16.4V17.8H11.2V16.4H7.2ZM12.8 16.4V17.8H16.8V16.4H12.8Z"
      />
    </svg>
  );
}

export function CharredRoastIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Protruding shank bone stub extending right */}
      <path
        fill="currentColor"
        d="M16 10.6H19.3C19.6 9.5 20.8 9.2 21.6 10C22.2 10.6 22.2 11.4 21.8 12C22.2 12.6 22.2 13.4 21.6 14C20.8 14.8 19.6 14.5 19.3 13.4H16V10.6Z"
      />
      {/* Heavy charred meat slab with diagonal grill-sear slashes */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.6 6.2H14.4L16.5 8.8V15.4L14.4 17.6H4.6L2.4 15.2V8.8L4.6 6.2ZM5 13.6L8.2 8.2H9.8L6.6 13.6H5ZM8.8 14.8L12 9.4H13.6L10.4 14.8H8.8ZM12.4 15.8L14.4 12.4H15.8L13.8 15.8H12.4Z"
      />
      {/* Flat tray baseline */}
      <path fill="currentColor" d="M2 18.8H22V21H2V18.8Z" />
    </svg>
  );
}

export function ColdLentilsIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Flat unheated spoon resting horizontally above cold level bowl */}
      <path
        fill="currentColor"
        d="M3.5 5.2C3.5 4.2 4.6 3.6 6.2 3.6C7.8 3.6 8.9 4.2 8.9 5.2C8.9 6.2 7.8 6.8 6.2 6.8C4.6 6.8 3.5 6.2 3.5 5.2Z"
      />
      <path fill="currentColor" d="M8.4 4.5H20.5V5.9H8.4V4.5Z" />
      {/* Wide shallow mess bowl with flat top rim and lentil grain cutouts */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2 9H22V11.2H20.6L18.4 18.4H16.6V20.4H7.4V18.4H5.6L3.4 11.2H2V9ZM5.8 11.4V13.2H7.6V11.4H5.8ZM9.2 11.4V13.2H11V11.4H9.2ZM12.8 11.4V13.2H14.6V11.4H12.8ZM16.2 11.4V13.2H18V11.4H16.2ZM7.5 14.4V16.2H9.3V14.4H7.5ZM11.1 14.4V16.2H12.9V14.4H11.1ZM14.7 14.4V16.2H16.5V14.4H14.7Z"
      />
    </svg>
  );
}

export interface PlateIconProps {
  plateId: PlateId;
  className?: string;
}

export function PlateIcon({ plateId, className }: PlateIconProps) {
  switch (plateId) {
    case "IRON_SKILLET":
      return <IronSkilletIcon className={className} />;
    case "BONE_BROTH":
      return <BoneBrothIcon className={className} />;
    case "SALT_PORK":
      return <SaltPorkIcon className={className} />;
    case "RICE_MASH":
      return <RiceMashIcon className={className} />;
    case "HARD_BISCUIT":
      return <HardBiscuitIcon className={className} />;
    case "TINNED_FIG":
      return <TinnedFigIcon className={className} />;
    case "CANNED_PEAR":
      return <CannedPearIcon className={className} />;
    case "SPICED_STEW":
      return <SpicedStewIcon className={className} />;
    case "CHARRED_ROAST":
      return <CharredRoastIcon className={className} />;
    case "COLD_LENTILS":
      return <ColdLentilsIcon className={className} />;
  }
}

/* -------------------------------------------------------------------------- */
/* V2.0 Condition / Action / Role stencil SVG silhouettes                     */
/* -------------------------------------------------------------------------- */

export function ScorchedIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Brutal angular furnace-brand flame tongues with hollow core diamond */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2L14.8 9.2L17.4 6.6L19.8 14.2L17.5 17.6H6.5L4.2 14.2L6.6 6.6L9.2 9.2L12 2ZM12 10.6L9.9 14.2L12 16.4L14.1 14.2L12 10.6Z"
      />
      {/* Seared base grate bar */}
      <path fill="currentColor" d="M3.5 19H20.5V21.5H3.5V19Z" />
    </svg>
  );
}

export function FrostbitIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Chilled steel gantry beam with jagged icicle monoliths (no snowflake) */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2 3H22V6H20.1L17.8 16.8L15.4 6H14.5L12 21.5L9.5 6H8.6L6.2 15.2L3.9 6H2V3ZM11.3 8.2L12 16.2L12.7 8.2H11.3Z"
      />
      {/* Detached snapped fracture sliver */}
      <path fill="currentColor" d="M5.1 17.6L6.8 16.8L6.2 19.8L5.1 17.6Z" />
      <path fill="currentColor" d="M17.2 18.2L18.9 17.4L18.2 20.6L17.2 18.2Z" />
    </svg>
  );
}

export function BloodStainedIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Stark angular splatter flecks */}
      <path fill="currentColor" d="M4 5.2L6.6 3.5L7.4 6.2L5 7.4L4 5.2Z" />
      <path fill="currentColor" d="M17.2 3.8L20 4.8L18.5 7.6L16.4 6.3L17.2 3.8Z" />
      <path fill="currentColor" d="M19.2 11.4L21.5 12.6L20.4 15L18.3 13.7L19.2 11.4Z" />
      {/* Heavy smeared drip mass */}
      <path
        fill="currentColor"
        d="M11.6 2.5L15.2 9.4L14.3 13L16.2 15.8L15.6 18.4H20V21H4V18.4H6.4L5.6 14L7.2 11.5L7.8 14.8L9 13.8L8 9.2L11.6 2.5Z"
      />
    </svg>
  );
}

export function ShoveIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Kinetic forward thrust chevrons */}
      <path
        fill="currentColor"
        d="M2 7.5H4.2L6.4 12L4.2 16.5H2L4.2 12L2 7.5Z"
      />
      {/* Rigid forearm and vertical open-palm shove */}
      <path
        fill="currentColor"
        d="M6.8 9.8H11.6V6.2L14 5.5V9.6H15.6V14.4H14V18.5L11.6 17.8V14.2H6.8V9.8Z"
      />
      {/* Recoil impact barrier bar */}
      <path
        fill="currentColor"
        d="M18.2 3.5H21V11.2L22.2 12L21 12.8V20.5H18.2V14.2L16.6 12L18.2 9.8V3.5Z"
      />
    </svg>
  );
}

export function BrawlIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Boxy clenched fist driving right */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2 9.5H6.2V7H12.8L15 9.2V14.8L12.8 17H6.2V14.5H2V9.5ZM8 9V12.5H9.3V9H8ZM10.4 9V12.5H11.7V9H10.4Z"
      />
      {/* Sharp fractured impact burst wedges */}
      <path
        fill="currentColor"
        d="M16.2 3.2L18.6 4.4L16.8 8.2L15 7.2L16.2 3.2ZM16.8 10.6L22 8.2L21.5 11.4L17.2 12L21.5 12.6L22 15.8L16.8 13.4V10.6ZM15 16.8L16.8 15.8L18.6 19.6L16.2 20.8L15 16.8Z"
      />
    </svg>
  );
}

export function ScrapeIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Angled steel scraper bar dragging across tray */}
      <path
        fill="currentColor"
        d="M17.8 2.8L20.8 4.9L11.4 16.8H7.2L17.8 2.8Z"
      />
      {/* Kicked-up jagged crumb shavings along scrape vector */}
      <path
        fill="currentColor"
        d="M3.2 12.8L5.2 11.6L5.8 13.8L3.8 14.8L3.2 12.8ZM6.6 9.8L8.4 9.1L8.8 11.1L7 11.6L6.6 9.8ZM2.2 15.5L4.6 15.2L4.2 16.8H2.2V15.5Z"
      />
      {/* Institutional tray ledge */}
      <path
        fill="currentColor"
        d="M2 17.5H22V20.8H2V17.5ZM20 15.5H22V17.5H20V15.5Z"
      />
    </svg>
  );
}

export function PassRationIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Compact ration tray dropped from above */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.8 2.8H17.2V7.8H6.8V2.8ZM8.6 4.4V6.2H12.2V4.4H8.6ZM13.4 4.4V6.2H15.4V4.4H13.4Z"
      />
      {/* Concrete floor hatch brackets framing central shaft */}
      <path
        fill="currentColor"
        d="M2 10.6H6.8V13.4H2V10.6ZM17.2 10.6H22V13.4H17.2V10.6Z"
      />
      {/* Heavy downward stencil drop arrow */}
      <path
        fill="currentColor"
        d="M9.8 9.2H14.2V14.8H16.8L12 21.4L7.2 14.8H9.8V9.2Z"
      />
    </svg>
  );
}

export function GluttonIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Rigid prison mess fork on left */}
      <path
        fill="currentColor"
        d="M2.2 3H3.4V8H3.9V3H5V8H5.5V3H6.6V10.6L5.2 11.8V21H3.6V11.8L2.2 10.6V3Z"
      />
      {/* Stacked triple-slab quota rations over heavy base tray */}
      <path
        fill="currentColor"
        d="M8.4 5H15.6V7.6H8.4V5ZM7.9 9H16.1V11.6H7.9V9ZM7.5 13H16.5V15.6H7.5V13ZM7 17.4H17V20.6H7V17.4Z"
      />
      {/* Squared steel butcher cleaver on right */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M17.8 3H22V13H20.8V21H18.8V13H17.8V3ZM19.2 4.8V6.4H20.6V4.8H19.2Z"
      />
    </svg>
  );
}

export function KeeperIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Chamfered prison-door inspection shield with horizontal visor peephole */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.2 2.5H17.8L21.5 6.2V17.8L17.8 21.5H6.2L2.5 17.8V6.2L6.2 2.5ZM10.8 4.8V6.2H13.2V4.8H10.8ZM4.8 9L6.8 8H17.2L19.2 9V15L17.2 16H6.8L4.8 15V9ZM10.8 17.8V19.2H13.2V17.8H10.8Z"
      />
      {/* Vertical barred shutter iris pupil */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9.6 9.5H14.4V14.5H9.6V9.5ZM11.3 10.9V13.1H12.7V10.9H11.3Z"
      />
    </svg>
  );
}

export function ReadyLatchIcon({ className = DEFAULT_CLASS }: PrisonIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Left mounting collar */}
      <path
        fill="currentColor"
        d="M2.5 5H7.2V8.2H5.2V15.8H7.2V19H2.5V5Z"
      />
      {/* Horizontal steel deadbolt jammed home right + upper handle lug */}
      <path
        fill="currentColor"
        d="M10.4 5.4H13.2V9.2H19.4V14.8H3.8V9.2H10.4V5.4Z"
      />
      {/* Right strike-plate keeper block */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M16.2 3.5H21.5V20.5H16.2V16H19.8V8H16.2V3.5Z"
      />
    </svg>
  );
}
