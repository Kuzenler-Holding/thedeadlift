"use client";

import React, { useEffect, useRef } from "react";
import { INMATE_ARCHETYPES } from "@/components/game/inmateAppearance";
import { drawActor, newActor } from "@/components/game/body";

/** The very inmate walking around in the scene, drawn by the same code. `head` crops to the face. */
export function Portrait({
  look,
  width,
  height,
  head = false,
  still = true,
  className = "",
}: {
  look: number;
  width: number;
  height: number;
  head?: boolean;
  /** false = it breathes. */
  still?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const n = INMATE_ARCHETYPES.length;
    const appearance = INMATE_ARCHETYPES[((look % n) + n) % n];
    // Pixels per unit of body: feet to hair is about 84 units, a head about 34 of them
    const unit = head ? height / 36 : height / 88;
    const baseScale = unit / (0.9 * appearance.heightScale);
    const cy = head ? height * 0.52 + 61 * unit : height * 0.95;
    const actor = newActor("portrait", "", appearance, 0, 0);
    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      drawActor(ctx, { cx: width / 2, cy, baseScale, camX: 0, camY: 0 }, actor, { time: t });
    };
    draw(0);
    if (still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => draw(performance.now()), 60);
    return () => window.clearInterval(id);
  }, [look, width, height, head, still]);
  return <canvas ref={ref} aria-hidden="true" className={`object-cover object-bottom ${className}`} style={{ width, height }} />;
}
