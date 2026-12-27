"use client";

import { useEffect } from "react";
import { GAME_TITLE } from "@/config/game";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RouteError] Unhandled route error:", error);
    // Whatever broke may well be the room we were in. Do not walk straight back into it
    try {
      window.sessionStorage.removeItem("deadlift_pit");
    } catch {
      // Storage blocked: then there is nothing saved either
    }
  }, [error]);

  return (
    <main className="flex min-h-dvh w-screen items-center justify-center bg-pit-void p-6 text-pit-bone">
      <div className="w-full max-w-lg border border-pit-blood bg-pit-steel p-6 sm:p-8 font-mono">
        <div className="inline-flex items-center gap-2 bg-pit-blood px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-pit-bone">
          <span>SIGNAL FAULT</span>
        </div>

        <div className="mt-3 text-[11px] uppercase tracking-[0.22em] text-pit-stencil">
          {GAME_TITLE}
        </div>

        <h1 className="mt-1 font-display text-4xl sm:text-5xl uppercase tracking-wider text-pit-bone leading-none">
          SHAFT INTERRUPTED
        </h1>

        <p className="mt-4 text-sm leading-relaxed text-pit-bone/85">
          The cable slipped and the lights went out. If your match is still running, the title screen will let you
          back in.
        </p>

        <div className="mt-6 pt-5 border-t border-pit-border flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="bg-pit-signal hover:bg-[#c8d85a] px-5 py-2.5 font-display text-xl uppercase tracking-wider text-pit-void transition-colors"
          >
            RETRY ▸
          </button>
          <button
            type="button"
            onClick={() => window.location.assign("/")}
            className="border border-pit-bone/35 bg-pit-void/90 hover:border-pit-signal hover:text-pit-signal px-5 py-2.5 font-display text-xl uppercase tracking-wider text-pit-bone transition-colors"
          >
            RETURN TO TITLE
          </button>
        </div>
      </div>
    </main>
  );
}
