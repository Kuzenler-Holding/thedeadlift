"use client";

import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { useI18n } from "@/i18n/react";
import { createPitScreen, type PitScreen, type StageProps } from "./stage";

export { IDLE_CONTEXT, type PitContext } from "./stage";

export interface PitCanvasHandle {
  /** One press is one plate: letting go arms the next one. */
  interactDown(): void;
  interactUp(): void;
  ride(): void;
  shove(): void;
  forge(): void;
  grease(): void;
  climb(): void;
  weigh(): void;
  /** Grab whoever hangs over the edge (`context.pullTarget`). `interactDown` does the same while there is one. */
  pull(): void;
  /** SMUGGLER: the stone goes into `context.plantTarget`'s pocket. */
  plant(): void;
  /** The dead pick a level to watch; null follows the slab. Tapping a plate there spoils it. */
  watch(floor: number | null): void;
  setStick(x: number, y: number): void;
}

/**
 * `insets`: pixels of the screen the interface covers right now; every scene centres itself in
 * what is left. `speaking`: ids of the players whose voice is heard right now.
 */
export type PitCanvasProps = StageProps;

export const PitCanvas = forwardRef<PitCanvasHandle, PitCanvasProps>(function PitCanvas(props, ref) {
  const { m } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const screenRef = useRef<PitScreen | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      interactDown: () => screenRef.current?.hold(true),
      interactUp: () => screenRef.current?.hold(false),
      ride: () => screenRef.current?.ride(),
      shove: () => screenRef.current?.shove(),
      forge: () => screenRef.current?.forge(),
      grease: () => screenRef.current?.grease(),
      climb: () => screenRef.current?.climb(),
      weigh: () => screenRef.current?.weigh(),
      pull: () => screenRef.current?.pull(),
      plant: () => screenRef.current?.plant(),
      watch: (floor) => screenRef.current?.watch(floor),
      setStick: (x, y) => screenRef.current?.setStick(x, y),
    }),
    []
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !ctx) return;
    const screen = createPitScreen(canvas, ctx, () => propsRef.current);
    screenRef.current = screen;
    return () => {
      screen.destroy();
      screenRef.current = null;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full touch-none select-none"
      aria-label={m.canvas.ariaLabel}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
});
