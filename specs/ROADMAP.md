# ROADMAP

Phased delivery plan from Decision Gate to free serverless production deployment. Update checkboxes as milestones merge to `main`.

> **Theme vs. Visuals (`DEC-001`):** Pure *The Platform*-inspired vertical concrete prison pit & descending ration slab (copyright-safe). *Left 4 Dead 2* applies **strictly to the visual HUD aesthetic** — zero zombie/quarantine lore.

---

## Phase 0 — Decision Gate & Team Setup *(Completed 2026-12-26)*
- [x] Preserve baseline brief in `specs/BRIEF.md`.
- [x] Log `DEC-001` in `specs/DECISIONS_LOG.md` (*Platform* theme + *L4D2* HUD visuals only).
- [x] Add root `AGENTS.md` (auto-discovered by all teammates' Antigravity agents).
- [x] Add `specs/AGENT_COLLABORATION.md` and `specs/OPEN_QUESTIONS.md`.
- [x] Push bootstrap repo to GitHub and open interactive Issue #1.
- [x] Teammates tick & edit preferences in GitHub Issue #1 (title + Q1–Q6).
- [x] Sync final decisions back into `specs/OPEN_QUESTIONS.md` & `specs/DECISIONS_LOG.md`, and close Issue #1.

**Exit Criteria:** `GAME_TITLE` chosen (`The Dead Lift`), Q1–Q6 locked (`DEC-003`–`DEC-009`), repo visibility confirmed (private), both sign-offs ticked.

---

## Phase 1 — Design Spec & App Scaffold *(Completed 2026-12-26)*
- [x] Author `specs/DESIGN_SPEC.md`:
  - Tactical HUD research (diegetic HUDs, Fitts's Law for 8s windows, 60-30-10 color balance, zero-layout-shift telemetry).
  - Locked L4D2 visual tokens (color/typography/spacing) + *Platform* concrete-pit copy dictionary & anti-slop checklist.
  - Mermaid diagram of the authoritative Convex state machine.
  - Mathematical balance table (ration scarcity, hunger decay, starvation curve, `CONTRABAND TRAY` pacing).
- [x] Scaffold Next.js (App Router, TypeScript, Tailwind CSS, Framer Motion) + Convex.
- [x] Create `src/config/game.ts` exporting `GAME_TITLE` (single source of truth).
- [x] Configure Google Fonts (`Anton` + `IBM Plex Mono`) and base CSS film-grain / vignette layers.

**Exit Criteria:** `specs/DESIGN_SPEC.md` merged, `npm run build` passes cleanly, `convex/schema.ts` locked.

---

## Phase 2 — Authoritative Convex Backend & Bot AI *(Track A — MVP Completed 2026-12-26)*
- [x] Define `convex/schema.ts` (merged early via schema-lock): `rooms`, `players`, `events`, `messages`, `cctvPeeks`, `hallucinations`.
- [x] Room & Lobby lifecycle: 4-letter room code + inmate nickname join (no login wall), 4–12 inmates, "Fill with Bots" toggle (default 8 inmates / 4 concrete levels), pre-match loadout picker.
- [x] Dynamic Shrinking Tower & Solo Cell allocation (2 inmates/level, odd survivor gets random Solo Cell).
- [x] Authoritative `ctx.scheduler.runAfter` state machine (`convex/game.ts`, mirrored in `src/lib/localEngine.ts` for zero-config Vercel preview):
  - Phase 1: `DROP` (8s per level, Ration Platform descends top-to-bottom).
  - Phase 2: `LOCKDOWN` (25s intercom negotiation & cell actions).
  - Phase 3: `PURGE` — Gas Blackout & Level Reshuffle (5s klaxon, hunger drain, starvation damage, `CONTRABAND TRAY` check, sedation-gas level shuffle).
- [x] Gameplay mutations: `takeRation`, `hoardRation` (Weight-Sensor alarm + `-10 HP` oxygen drop), `eatPocketRation`, `crackContrabandTray`, `useItem` (`CROWBAR`, `PILLS`, `TAINTED CAN`, `ZIP-TIES`, `WINCH CABLE`), `sendIntercom`, `peekCctv`.
- [x] Dual win conditions (Survivors: 5 Days / last inmate alive; Smuggler: `CONTRABAND TRAY` rule locked in `DEC-006`).
- [x] Server-authoritative Panic triggers & per-inmate hallucination events (`DEC-007`).
- [x] `convex/bots.ts`: autonomous scheduled inmate bots (hunger reactions, occasional hoarding, item use, short gritty vertical-class-warfare / feast-or-starve intercom dialogue — zero zombie/quarantine talk).

**Exit Criteria:** Full 5-day solo match (1 human + 7 bots) runs start-to-finish with zero stuck scheduler states or duplicate ticks.

---

## Phase 3 — L4D2-Styled 3-Column Tactical Cockpit & Procedural Audio *(Tracks B & C — MVP Completed 2026-12-26)*
- [x] Locked `100dvh` zero-scroll 3-column cockpit (`1px solid #2C3028` hairline grid):
  - **Left Column:** Vertical Pit Cross-Section Radar (`LVL 01`–`LVL N`), real-time descending Ration Platform (The Slab), dead inmate markers, Weight-Sensor red flash.
  - **Center Stage:** Concrete Cell, cellmate live status, inmate vitals (`HP`, `HUNGER`, `PANIC`), oversized 8s panic-window triggers (`TAKE RATION`, `HOARD EXTRA`, `CRACK CONTRABAND TRAY`, `USE ITEM`), `CCTV PEEK` 3s grainy readout + blinking red `REC` tally light.
  - **Right Column:** 3-Channel Vertical Intercom (`ABOVE [LVL-1]`, `CELL [LOCAL]`, `BELOW [LVL+1]`), strictly isolated (zero global live chat).
- [x] L4D2-style full-screen interstitial chapter cards (`DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/10`).
- [x] Atmospheric states: film grain (3–4%), corner vignette, Low-HP bleed-out (`< 30 HP` desaturation + pulsing red edges), High-Panic CRT static distortion cue.
- [x] Custom inline bone/white SVG silhouette icons (`src/components/icons/PrisonIcons.tsx`): crowbar, pill bottle, rusted can, zip-ties, winch hook, contraband tray, ration plate.
- [x] Zero-asset Web Audio API procedural synthesizer (`src/lib/audio.ts`) with mute toggle: heavy slab/hydraulic clank, muted Weight-Sensor klaxon, mechanical switch clicks, radio static bursts, low-HP heartbeat thump.

**Exit Criteria:** Playable end-to-end UI passing the anti-slop & theme-separation checklist with zero layout shift (`tabular-nums`) and crisp audio feedback.

---

## Phase 3B — Visual 2D Game World, Character Movement & Daily Food Table Overhaul *(In Progress — `feat/visual-2d-cell-game`)*
- [ ] Replace text/chip dashboard with full-viewport `100dvh` **2D Concrete Cell Canvas** (`src/components/game/ConcreteCellCanvas.tsx`) matching Screenshot 2's symmetrical high-angle 3/4 perspective (converging wet concrete walls, back bunk bed, right-wall sink/mirror/toilet, warm upper-right grate light, cold overhead shaft beam, dust motes, CCTV `REC` LED).
- [ ] Build **Smart Room-Anchored Dead-Zone Camera** (`src/components/game/cellPhysics.ts`) that stays centered on the table by default and smoothly pans to reveal corners/walls when moving near edges.
- [ ] Animate **physically descending/ascending Banquet Slab** through the central rectangular shaft cutout (with hydraulic lock shake, dust puff, and abyss clipping).
- [ ] Implement **Daily Generated Food Table** (`tableDishes` in `src/config/game.ts`, `convex/schema.ts`, `convex/game.ts`, `src/lib/localEngine.ts`): distinct 2D dishes per Day + sealed silver Cloche (`CONTRABAND TRAY`); eaten dishes turn into scraped dirty plates/gnawed bones for lower floors.
- [ ] Add **2D Character Movement & Direct In-Room Interaction** (`WASD`/Arrows/Click-to-walk, walk around table perimeter, press `E`/Left-Click directly on dishes to eat, `R`/Right-Click to pocket/hoard, `G`/Click Cloche to breach — zero zoom modal).
- [ ] Upgrade **Bot Spatial AI** (`convex/bots.ts` + `src/lib/localEngine.ts`) so bots walk to specific dishes, hunch over eating, and approach cellmates for melee/restraint actions.
- [ ] Strip AI-slop cards/chips from **Title Screen** (animated cell backdrop + *L4D2* campaign menu), **Pre-Match Holding Cell** (walkable 2D holding room + **`5 / 7 / 10` Fixed Days selector** + 5-icon weapon belt), **Minimal L4D2 Corner HUD**, **diegetic world speech bubbles**, **`[C]` CCTV PiP**, and **visible sedation gas blackout (`PURGE`)**.

---

## Phase 4 — Playtesting, Hardening & V2 Gameplay Expansion *(Track D + Coworker Agent)*
- [ ] **TBD — Win Condition Redesign, Escalating Daily Pit Protocols & Dossier Scoring (`specs/GAME_DESIGN_V2.md`)** — *Assigned to Coworker Agent (do not overwrite from visual/2D track; current `SURVIVORS` / `LAST_ALIVE` / `SMUGGLER` rules preserved parameterized by `room.maxDays`).*
- [ ] Multi-tab / same-LAN human + bot playtest across 4, 5, 8, and 12 inmate configurations (verify even & odd Solo Cell rounds).
- [ ] Convex scheduler idempotency & race-condition audit (guard every scheduled tick with `phaseToken` / `expectedVersion`).
- [ ] Verify `WINCH CABLE` floor-swap invariants, `TAINTED CAN` delayed damage timing, `ZIP-TIES` / `CROWBAR` intimidate lockouts, and Smuggler death handling.
- [ ] Verify zero-leak client queries (inmates cannot inspect hidden Smuggler role, poisoned ration flags, or non-adjacent intercom feeds via network tab).
- [ ] Anti-slop UI audit, theme-separation audit (zero zombie/quarantine lore), keyboard/focus usability, and mute toggle check.

**Exit Criteria:** Zero P0/P1 bugs, verified secret-info isolation, balanced 5-day tension curve.

---

## Phase 5 — Free Production Deployment *(Track D)*
- [ ] Run `npx convex deploy` for production Convex backend.
- [ ] Deploy Next.js frontend to Vercel with `NEXT_PUBLIC_CONVEX_URL` configured.
- [ ] Attach custom domain (optional once title/domain locked).
- [ ] Finalize `README.md` with exact local dev (`npx convex dev` + `npm run dev`) and prod deploy commands.

**Exit Criteria:** Live public/shared URL running real-time multiplayer matches smoothly on free tiers.

---

## Parallel Track Ownership Table

| Track | Scope | Owned Paths | Primary Dependencies |
| --- | --- | --- | --- |
| **Track A — Backend & AI** | Convex schema, state machine, items, secret isolation, inmate bots | `convex/**` | Phase 1 `DESIGN_SPEC.md` + schema lock |
| **Track B — Tactical HUD & VFX** | `100dvh` 3-column cockpit, lobby, chapter cards, CSS effects | `src/app/**`, `src/components/hud/**`, `src/components/lobby/**` | Convex query/mutation types |
| **Track C — Audio & Icons** | Procedural Web Audio synth & inline SVG silhouettes | `src/lib/audio.ts`, `src/components/icons/**` | None (fully parallelizable in Phase 1/2) |
| **Track D — Specs, QA & DevOps** | Docs, playtesting, balance tuning, Vercel/Convex deploy | `specs/**`, `README.md`, deployment config | All tracks |
