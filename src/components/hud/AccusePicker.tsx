import React, { useEffect, useRef } from "react";
import { useFocusTrap } from "@/components/useFocusTrap";
import { formatFloorCode } from "@/config/game";
import type { ClientPlayerView } from "@/types/game";

export function AccusePicker({
  targets,
  chargesLeft,
  busy,
  onPick,
  onClose,
}: {
  targets: ClientPlayerView[];
  chargesLeft: number;
  busy: boolean;
  onPick: (playerId: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useFocusTrap(ref, true);

  // Focus the first inmate on open, give focus back to the opener on close
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("[data-target]")?.focus();
    return () => opener?.focus();
  }, []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Accuse an inmate"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed left-1/2 -translate-x-1/2 top-36 lg:top-32 z-30 w-[calc(100vw-7.5rem)] min-w-[260px] max-w-md max-h-[calc(100dvh-23rem)] lg:max-h-[calc(100dvh-16rem)] flex flex-col border border-pit-amber bg-pit-void font-mono"
    >
      <div className="flex items-center justify-between gap-2 border-b border-pit-border px-3 py-1.5">
        <h2 className="font-display text-lg uppercase tracking-wider text-pit-amber leading-none">
          Who stole today?
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 border border-pit-border px-2 py-1 text-[10px] uppercase text-pit-bone hover:border-pit-signal"
        >
          Esc ✕
        </button>
      </div>
      <p className="px-3 pt-1.5 text-[11px] leading-snug text-pit-bone">
        Right: the thief is flagged. Wrong: it costs you trust.
        <span className="block text-pit-amber tabular-nums">Accusations left: {chargesLeft}</span>
      </p>
      <div className="min-h-0 overflow-y-auto pit-scroll grid grid-cols-2 gap-1.5 p-2">
        {targets.map((t) => (
          <button
            key={t.id}
            data-target
            type="button"
            disabled={busy}
            onClick={() => onPick(t.id)}
            className="min-h-[40px] flex items-center justify-between gap-1.5 border border-pit-border bg-pit-slab px-2 py-1 text-left hover:border-pit-amber disabled:opacity-40"
          >
            <span className="truncate text-[11px] font-bold uppercase text-pit-bone">{t.nickname}</span>
            <span className="shrink-0 text-[10px] tabular-nums text-pit-bone/70">
              {formatFloorCode(t.floor)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
