import Link from "next/link";
import { GAME_TITLE } from "@/config/game";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh w-screen items-center justify-center bg-pit-void p-6 text-pit-bone">
      <div className="w-full max-w-lg border border-pit-border bg-pit-steel p-6 sm:p-8 font-mono">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.24em] text-pit-stencil">
          <span className="inline-block h-2 w-2 bg-[#E5534B]" aria-hidden="true" />
          <span>{GAME_TITLE}</span>
        </div>

        <h1 className="mt-3 font-display text-4xl sm:text-5xl uppercase tracking-wider text-pit-bone leading-none">
          LVL 404 <span className="text-[#E5534B]">{"//"}</span> UNLISTED SECTOR
        </h1>

        <p className="mt-4 text-sm leading-relaxed text-pit-bone/85">
          No cell exists at this depth. Return to the main shaft to join a live
          holding cell or start a solo run.
        </p>

        <div className="mt-6 pt-5 border-t border-pit-border">
          <Link
            href="/"
            className="inline-flex items-center gap-2 bg-pit-signal hover:bg-[#c8d85a] px-5 py-2.5 font-display text-xl uppercase tracking-wider text-pit-void transition-colors"
          >
            <span>RETURN TO PIT ▸</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
