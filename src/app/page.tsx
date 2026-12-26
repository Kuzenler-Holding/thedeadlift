import { GAME_SUBTITLE, GAME_TITLE } from "@/config/game";

export default function HomePage() {
  return (
    <main className="h-[100dvh] w-screen overflow-hidden bg-pit-void text-pit-bone flex flex-col justify-between p-6 border border-pit-border">
      <header className="flex items-center justify-between border-b border-pit-border pb-3 text-xs tracking-widest uppercase text-pit-stencil">
        <span>CONCRETE PIT // SECTOR 01</span>
        <span className="text-pit-signal tabular-nums">PHASE 1 BOOTSTRAP ONLINE</span>
      </header>

      <section className="max-w-2xl mx-auto w-full border border-pit-border bg-pit-steel p-8">
        <p className="text-[11px] uppercase tracking-[0.25em] text-pit-stencil mb-2">
          {GAME_SUBTITLE}
        </p>
        <h1 className="font-display text-6xl sm:text-7xl tracking-wider uppercase text-pit-bone leading-none">
          {GAME_TITLE}
        </h1>
        <div className="mt-6 grid grid-cols-3 border border-pit-border bg-pit-void text-xs uppercase tabular-nums">
          <div className="p-3 border-r border-pit-border">
            <div className="text-pit-stencil text-[10px]">CELL OCCUPANCY</div>
            <div className="text-pit-signal text-lg font-bold mt-1">2 / LEVEL</div>
          </div>
          <div className="p-3 border-r border-pit-border">
            <div className="text-pit-stencil text-[10px]">SLAB LOCK WINDOW</div>
            <div className="text-pit-amber text-lg font-bold mt-1">08.0 SEC</div>
          </div>
          <div className="p-3">
            <div className="text-pit-stencil text-[10px]">SURVIVAL TARGET</div>
            <div className="text-pit-bone text-lg font-bold mt-1">05 DAYS</div>
          </div>
        </div>
        <p className="mt-5 text-xs text-pit-stencil leading-relaxed">
          Bootstrap active and Vercel-ready. Core Convex state machine, 2-inmates-per-level
          tower, 3-column tactical cockpit, and procedural Web Audio are incoming in the next
          commit.
        </p>
      </section>

      <footer className="flex items-center justify-between border-t border-pit-border pt-3 text-[11px] uppercase tracking-widest text-pit-stencil tabular-nums">
        <span>RATION PLATFORM TELEMETRY</span>
        <span>VERCEL DEPLOY READY</span>
      </footer>
    </main>
  );
}
