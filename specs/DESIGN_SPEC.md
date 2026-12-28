# DESIGN SPEC — The Dead Lift

> Colours, type and the look of the HUD for **The Dead Lift** (`GAME_TITLE` in `src/config/game.ts`). The rules, the phases and what each player may know are in [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`); the V1–V3 state machine and balance table that used to be here are in the git history (`DEC-036`).
> Enforces `DEC-001` through `DEC-009`.

---

## 1. Tactical HUD Research & UX Principles
1. **Diegetic Surveillance HUD:** Every UI element behaves as an institutional prison-pit telemetry monitor or concrete-shaft intercom unit—never a SaaS card or marketing page.
2. **One place per control:** EAT, SHOVE and RIDE sit where the thumb is, the job key is always bottom right. A control that cannot be used stays where it is, goes dark and says why in a few words.
3. **60-30-10 Grindhouse Color Discipline:**
   - **60% Base Surfaces:** `#0C0D0B` (wet concrete void), `#161814` (weathered steel panels).
   - **30% Structural Grid & Ink:** `1px solid #2C3028` hard hairlines, `#E4E0D3` (dirty bone ink), `#858479` (weathered stencil gray).
   - **10% Signal Accents ONLY:** `#B8C94A` / `#D4A72C` (sickly fluorescent green-yellow for active Slab lock, countdowns, and owned controls); `#C62828` (dried blood / emergency red for damage, Weight-Sensor alarms, `REC` tally light, Gas Blackout sirens).
4. **Zero-Layout-Shift Telemetry:** All timers, the life bar, plate counts, level numbers (`LVL 01`), and intercom timestamps use `IBM Plex Mono` with `font-variant-numeric: tabular-nums`.
5. **Anti-AI-Slop Ban List:** Zero purple/indigo/cyan/neon gradients, zero `backdrop-blur`/glassmorphism, zero soft drop-shadows, zero `rounded-xl`/`rounded-2xl` cards, zero emoji spam. Corners are sharp (`0px` or `2px` max).
6. **Modern Game UI Craft (`DEC-021`):** Build every surface like a modern indie/AA game (*L4D2*, *Buckshot Roulette*, *Darkwood*, *Signalis*, *Inscryption*) — never a SaaS app or docs accordion. Keep the Title Screen sacred and unobstructed; teach mechanics visually (schematic SVGs, HUD bar legends, styled `<kbd>` keycaps, item silhouettes) inside a dedicated full-screen `HOW TO PLAY` Codex; strip all developer jargon, version badges (`V3`), balance algebra, and raw Markdown from player-facing copy; never put dim `#C62828` micro-text on dark surfaces; verify every UI change via rendered screenshots.

---

## 2. Theme vs. Visuals Copy Dictionary (`DEC-001`)
- **Theme (Copyright-Safe *The Platform*):** Concrete Pit, Concrete Cell, Cellmate, Ration Platform (The Slab), Central Shaft Hole, Weight-Sensor Alarm, Gas Blackout & Level Reshuffle, `CONTRABAND TRAY`, The Smuggler.
- **Strictly Forbidden Copy:** "The Platform", "El Hoyo", "Vertical Self-Management Center", film character names, zombie, virus, CEDA, bunker-pod, quarantine, biohazard.
- **Visual Style ONLY (*Left 4 Dead 2*):** Distressed uppercase display headers (`Anton`), 3–4% SVG film-grain overlay, dark corner vignette, `< 30 HP` desaturation + pulsing red bleed-out border, bone-white inline SVG silhouettes, full-screen chapter cards (`DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/8`).

---

## 3. The Screens
Every screen is the live 2D cell or lift, full `100dvh`, with as little on top of it as possible.

- **Title:** the top cell, two inmates, the table comes down, they eat, it goes on. A left-aligned menu and nothing else (`DEC-021`).
- **How to play:** full-screen pages that play the real game in miniature. The line that is being shown lights up.
- **Lobby:** a cell you can walk around in. Your look and name left, START bottom right.
- **Cell (day):** one timer on top, life bottom left, actions bottom middle, job key bottom right.
- **Lift (night):** the table with two ropes under it. A snapped rope hangs it crooked for the rest of the match.
- **Life:** one bar. There are no hunger, energy, trust, panic or sanity bars (`DEC-036`).
- **Ropes:** two hemp ropes, each down one side, under the table and up the other. They belong to the table: where it is not, there are none. An iron shoe on the left and right corner carries them (`rigging.ts`): through a collar, round a sheave, under the table. A wound knot above the collar is what jams when one rope is gone. In a cell they pass the floor through a slot on either side of the hole.
