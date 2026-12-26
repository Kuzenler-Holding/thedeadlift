import React from "react";
import type { ItemId } from "@/config/game";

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
