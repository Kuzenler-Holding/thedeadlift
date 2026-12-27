# ROADMAP

> Phases 0 to 3B are history. What they built around Panic, hallucinations, hunger bars, items and CCTV is gone from the game (`DEC-025`, `DEC-036`). The rules are in [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md).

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

## Phase 3.5 — Core Loop, Roles & Platform-Authenticity Design Lock *(Completed 2026-12-26)*

> Synthesizes V2 pacing, vertical-pit signature mechanics, carryover receipts, `8–10` friend role balance, multi-winner resolution, and open-but-costly PvP before mutating shared backend/gameplay contracts (`src/config/game.ts`, `convex/schema.ts`).

- [x] Author [`specs/PLATFORM_RESEARCH.md`](./PLATFORM_RESEARCH.md) — copyright-safe mechanic translation table & 8–10 friend benchmark takeaways.
- [x] Author [`specs/DESIGN_LOOP_AND_RESHUFFLE.md`](./DESIGN_LOOP_AND_RESHUFFLE.md) — 5-beat 1-day loop (`PRE_DROP`, `4s` fast-pass, `22s` `LOCKDOWN` + Ready-Skip), Option B carryover receipts, 1-day reshuffle guardrails, `CHOSEN PLATE`, `Thermal Containment Override`, and `RIDE THE SLAB`.
- [x] Author [`specs/DESIGN_ROLES_WINCON_PVP.md`](./DESIGN_ROLES_WINCON_PVP.md) — Models A/B/C (`HYBRID` recommended), `EXEMPLARY PIT` feat, Day 2+ Smuggler guards, dead `SURVIVOR POOL`, Option C PvP (`SHOVE`/`BRAWL`/`CROWBAR`), `2`/floor grid & `OPEN_DISCORD` dual-layer comms.
- [x] Author [`specs/GAME_DESIGN_V2.md`](./GAME_DESIGN_V2.md) — rebalanced vitals/items, Daily Pit Protocols, Personal Contracts, `S`–`F` scoring & 13 dossier medals.
- [x] Publish executive checkbox sheet [`specs/DECISION_MENU_V2.md`](./DECISION_MENU_V2.md) (Q1–Q6) & unified contract [`specs/ARCHITECTURE_V2.md`](./ARCHITECTURE_V2.md).
- [x] Teammates tick & sign off Q1–Q6 in `specs/DECISION_MENU_V2.md` (all `(Recommended)` accepted).
- [x] Sync locked choices into `specs/DECISIONS_LOG.md` (`DEC-010`–`DEC-015`), then execute **Wave 1 (Schema Lock)** & **Wave 2 (Track A + Track C)** while keeping **Wave 0 (External UI Shell)** untouched.

**Exit Criteria:** All Q1–Q6 checkboxes signed off in `specs/DECISION_MENU_V2.md`, `DEC-010`–`DEC-015` logged in `specs/DECISIONS_LOG.md`, and `DEC-001` audit passes (zero banned lore/IP, zero cyan/neon).

> [!IMPORTANT]
> **Parallel UI Track Safe Contract (Wave 0 -> Wave 3)**
> - **SAFE TO MERGE NOW (Wave 0 — untouched by Wave 1 & Wave 2):** `src/components/hud/**`, `src/components/lobby/**`, `src/app/**`, `public/**` (all existing `ClientRoomState` fields & 12 `GameActions` frozen; `@deprecated` `SMUGGLER_LATE_DAY_THRESHOLD` & `WINCH_DROP` preserved).
> - **IN PROGRESS (Wave 1–2 — Backend/Audio/Icons Only):** `src/config/game.ts`, `src/types/game.ts`, `convex/**`, `src/lib/localEngine.ts`, `src/lib/useGameSession.ts`, `src/lib/audio.ts`, `src/components/icons/PrisonIcons.tsx`.
> - **NEXT (Wave 3 — after Wave 0 UI merges):** Wire V2.0 HUD controls (`PRE_DROP`, `CHOSEN PLATE` Manifest, `10s` Thermal dilemma, `SHOVE`/`BRAWL`, `SCRAPE`/`PASS`, `READY [X/Y]`, `WINCH_SNAG`/`WINCH_LOCK`, `GLUTTON`/`KEEPER`, `S`–`F` Rank Dossier) and remove `@deprecated` shims.
> - **DEFERRED TO V2.1 (`DEC-015`):** `RIDE THE SLAB` intrusion, 6 Daily Pit Protocols, Model B 6-role pool, 6 Personal Contracts, 13 SVG medals, `SURVIVOR POOL`, `EXEMPLARY PIT`, pair matrix.

---

## Phase 3B — Visual 2D Game World, Character Movement & Daily Food Table Overhaul *(Completed 2026-12-27)*
- [x] Replace text/chip dashboard with full-viewport `100dvh` **2D Concrete Cell Canvas** (`src/components/game/ConcreteCellCanvas.tsx`) matching Screenshot 2's symmetrical high-angle 3/4 perspective (converging wet concrete walls, back bunk bed, right-wall sink/mirror/toilet, warm upper-right grate light, cold overhead shaft beam, dust motes, CCTV `REC` LED).
- [x] Build **Smart Room-Anchored Dead-Zone Camera** (`src/components/game/cellPhysics.ts`) that stays centered on the table by default and smoothly pans to reveal corners/walls when moving near edges.
- [x] Animate **physically descending/ascending Banquet Slab** through the central rectangular shaft cutout (with hydraulic lock shake, dust puff, and abyss clipping).
- [x] Implement **Daily Generated Food Table** (`tableDishes` in `src/config/game.ts`, `convex/schema.ts`, `convex/game.ts`, `src/lib/localEngine.ts`): distinct 2D dishes per Day + sealed silver Cloche (`CONTRABAND TRAY`); eaten dishes turn into scraped dirty plates/gnawed bones for lower floors.
- [x] Add **2D Character Movement & Direct In-Room Interaction** (`WASD`/Arrows/Click-to-walk, walk around table perimeter, press `E`/Left-Click directly on dishes to eat, `R`/Right-Click to pocket/hoard, `G`/Click Cloche to breach — zero zoom modal).
- [x] Upgrade **Bot Spatial AI** (`convex/bots.ts` + `src/lib/localEngine.ts`) so bots walk to specific dishes, hunch over eating, and approach cellmates for melee/restraint actions.
- [x] Strip AI-slop cards/chips from **Title Screen** (animated cell backdrop + *L4D2* campaign menu), **Pre-Match Holding Cell** (walkable 2D holding room + **`5 / 7 / 10` Fixed Days selector** + 5-icon weapon belt), **Minimal L4D2 Corner HUD**, **diegetic world speech bubbles**, **`[C]` CCTV PiP**, and **visible sedation gas blackout (`PURGE`)**.

---

## Phase 4 — Playtesting, Hardening & Balance *(Track D — automated part completed 2026-12-27)*
- [x] Simulated full matches for 4, 5, 8 and 12 inmates, even and odd Solo Cell rounds (`npm test`).
- [ ] Human playtest: 2+ people on separate devices play one match from lobby to dossier.
- [x] Convex scheduler idempotency & race-condition audit (`tests/convex/scheduler.test.ts`).
- [x] `WINCH CABLE`, `TAINTED CAN`, `ZIP-TIES`, `CROWBAR` and Smuggler death rules (`tests/convex/items.test.ts`).
- [x] Zero-leak client queries (`tests/convex/secrets.test.ts`).
- [x] Anti-slop UI audit, theme audit, keyboard/focus usability, mute toggle.
- [x] Balance: `RAVAGERS` win 43-46% of 5-day bot matches at 5, 8 and 12 inmates (`npm run sim`, `DEC-022`).

**Known gaps:** 10-day matches lean to `ORDER` (28% `RAVAGERS` wins at 8 inmates). Targets are calibrated on bots, so revisit them after the human playtest.

**Exit Criteria:** Zero P0/P1 bugs, verified secret-info isolation, balanced 5-day tension curve.

---

## Phase 5 — Free Production Deployment *(Track D — live at https://thedeadlift.vercel.app)*
- [x] Production Convex backend exists and the live frontend points at it (checked 2026-12-27).
- [x] Next.js frontend on Vercel with `NEXT_PUBLIC_CONVEX_URL` configured.
- [ ] Confirm the Convex functions redeploy together with the frontend after the Phase 4 merge.
- [ ] Attach custom domain (optional).
- [x] `README.md` covers local dev, checks and production deploy.

**Exit Criteria:** Live public/shared URL running real-time multiplayer matches smoothly on free tiers.

---

## Parallel Track Ownership Table

| Track | Scope | Owned Paths | Primary Dependencies |
| --- | --- | --- | --- |
| **Track A — Backend & AI** | Convex schema, state machine, items, secret isolation, inmate bots | `convex/**` | Phase 1 `DESIGN_SPEC.md` + schema lock |
| **Track B — Tactical HUD & VFX** | `100dvh` 3-column cockpit, lobby, chapter cards, CSS effects | `src/app/**`, `src/components/hud/**`, `src/components/lobby/**` | Convex query/mutation types |
| **Track C — Audio & Icons** | Procedural Web Audio synth & inline SVG silhouettes | `src/lib/audio.ts`, `src/components/icons/**` | None (fully parallelizable in Phase 1/2) |
| **Track D — Specs, QA & DevOps** | Docs, playtesting, balance tuning, Vercel/Convex deploy | `specs/**`, `README.md`, deployment config | All tracks |
