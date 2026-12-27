"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/** DESK = mouse and room to spare. PHONE = upright touch screen. LAND = the same phone on its side. */
export type Layout = "DESK" | "PHONE" | "LAND";

// 844x390 is a phone, not a small desktop
const TOUCH = "(pointer: coarse), (max-height: 500px), (max-width: 819px)";
const TALL = "(max-aspect-ratio: 1/1)";

const read = (): Layout =>
  !window.matchMedia(TOUCH).matches ? "DESK" : window.matchMedia(TALL).matches ? "PHONE" : "LAND";

function watch(changed: () => void): () => void {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
}

export function useLayout(): Layout {
  return useSyncExternalStore(watch, read, () => "DESK");
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

type Side = keyof Insets;

/**
 * Tells the canvas how much of the screen the interface covers. Hand the returned function to
 * the element that covers a side: `<aside ref={cover("left")}>`.
 */
export function useCover(report: (insets: Insets) => void): (side: Side) => (el: HTMLElement | null) => void {
  const els = useRef(new Map<Side, HTMLElement>());
  const refs = useRef(new Map<Side, (el: HTMLElement | null) => void>());
  const measure = useRef(() => {});
  const observer = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    measure.current = () => {
      const next = { ...NO_INSETS };
      for (const [side, el] of els.current) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        next[side] = Math.round(
          side === "top" ? r.bottom : side === "left" ? r.right : side === "bottom" ? window.innerHeight - r.top : window.innerWidth - r.left
        );
      }
      report(next);
    };
    const ro = new ResizeObserver(() => measure.current());
    observer.current = ro;
    for (const el of els.current.values()) ro.observe(el);
    const again = () => measure.current();
    window.addEventListener("resize", again);
    measure.current();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", again);
      report(NO_INSETS);
    };
  }, [report]);

  return (side) => {
    let ref = refs.current.get(side);
    if (!ref) {
      ref = (el) => {
        const old = els.current.get(side);
        if (old) observer.current?.unobserve(old);
        if (el) {
          els.current.set(side, el);
          observer.current?.observe(el);
        } else els.current.delete(side);
        measure.current();
      };
      refs.current.set(side, ref);
    }
    return ref;
  };
}
