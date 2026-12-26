# ROADMAP

Phased delivery plan from Decision Gate to free serverless production deployment. Update checkboxes as milestones merge to `main`.

---

## Phase 0 — Decision Gate & Team Setup *(In Progress)*
- [x] Preserve baseline brief in `specs/BRIEF.md`.
- [x] Add root `AGENTS.md` (auto-discovered by all teammates' Antigravity agents).
- [x] Add `specs/AGENT_COLLABORATION.md` and `specs/OPEN_QUESTIONS.md`.
- [x] Push bootstrap repo to GitHub and open interactive Issue #1.
- [ ] Teammates tick & edit preferences in GitHub Issue #1 (title + Q1–Q6).
- [ ] Sync final decisions back into `specs/OPEN_QUESTIONS.md` and close Issue #1.

**Exit Criteria:** `GAME_TITLE` chosen, Q1–Q6 locked, repo visibility confirmed, both sign-offs ticked.

---

## Phase 1 — Design Spec & App Scaffold
- [ ] Author `specs/DESIGN_SPEC.md`:
  - Tactical HUD research (diegetic HUDs, Fitts's Law for 8s windows, 60-30-10 color balance, zero-layout-shift telemetry).
  - Locked color/typography/spacing tokens & anti-slop checklist.
  - Mermaid diagram of the authoritative Convex state machine.
  - Mathematical balance table (ration scarcity, hunger decay, starvation curve, Bio-Case pacing).
- [ ] Scaffold Next.js (App Router, TypeScript, Tailwind CSS, Framer Motion) + Convex.
- [ ] Create `src/config/game.ts` exporting `GAME_TITLE` (single source of truth).
- [ ] Configure Google Fonts (`Anton` or `Oswald` + `IBM Plex Mono` or `JetBrains Mono`) and base CSS film-grain / vignette layers.

**Exit Criteria:** `specs/DESIGN_SPEC.md` merged, `npm run build` passes cleanly, `npx convex dev` connects with zero errors.

---

## Phase 2 — Authoritative Convex Backend & Bot AI *(Track A)*
- [ ] Define `convex/schema.ts` (merged early via schema-lock PR): `rooms`, `players`, `floors`, `lift`, `events`, `messages`, `cctvPeeks`, `hallucinations`.
- [ ] Room & Lobby lifecycle: 4-letter room code + nickname join (no login wall), 4–12 players, "Fill with Bots" toggle (default 8 players / 4 floors), pre-match loadout picker.
- [ ] Dynamic Shrinking Tower & Solo Cell allocation (2 players/floor, odd survivor gets random Solo Cell).
- [ ] Authoritative `ctx.scheduler.runAfter` state machine:
  - Phase 1: `DROP` (8s per floor, top-to-bottom).
  - Phase 2: `LOCKDOWN` (25s intercom negotiation & cell actions).
  - Phase 3: `PURGE` (5s klaxon, hunger drain, starvation damage, Bio-Case check, pod shuffle).
- [ ] Gameplay mutations: `takeRation`, `hoardRation` (Weight Sensor alarm + `-10 HP` oxygen drop), `eatPocketRation`, `crackBioCase`, `useItem` (`CROWBAR`, `PILLS`, `TAINTED CAN`, `ZIP-TIES`, `WINCH CABLE`), `sendIntercom`, `peekCctv`.
- [ ] Dual win conditions (Survivors: 5 Days / last alive; Smuggler: Bio-Case rule locked in Q3).
- [ ] Server-authoritative Panic triggers & per-player hallucination events (Q4).
- [ ] `convex/bots.ts`: autonomous scheduled bot actors (hunger reactions, occasional hoarding, item use, short gritty in-character intercom messages).

**Exit Criteria:** Full 5-day solo match (1 human + 7 bots) runs start-to-finish with zero stuck scheduler states or duplicate ticks.

---

## Phase 3 — L4D2 3-Column Tactical Cockpit & Procedural Audio *(Tracks B & C)*
- [ ] Locked `100dvh` zero-scroll 3-column cockpit (`1px solid #2C3028` hairline grid):
  - **Left Column:** Vertical Shaft Elevation Radar (`LVL 01`–`LVL N`), real-time lift position, dead markers, Weight Sensor red flash.
  - **Center Stage:** Bunker Cell, roommate live status, player vitals (`HP`, `HUNGER`, `PANIC`), oversized 8s panic-window triggers (`TAKE RATION`, `HOARD EXTRA`, `CRACK BIO-CASE`, `USE ITEM`), `CCTV PEEK` 3s grainy readout + optional `REC` tally light.
  - **Right Column:** 3-Channel Vertical Intercom (`ABOVE [LVL-1]`, `CELL [LOCAL]`, `BELOW [LVL+1]`), strictly isolated (zero global live chat).
- [ ] L4D2-style full-screen interstitial chapter cards (`DAY 03 // QUARANTINE SHAFT — SURVIVORS: 6/10`).
- [ ] Atmospheric states: film grain (3–4%), corner vignette, Low-HP bleed-out (`< 30 HP` desaturation + pulsing red edges), High-Panic CRT static distortion cue.
- [ ] Custom inline bone/white SVG silhouette icons (`src/components/icons/`): crowbar, pill bottle, rusted can, zip-ties, winch hook, bio-case, ration.
- [ ] Zero-asset Web Audio API procedural synthesizer (`src/lib/audio.ts`) with mute toggle: hydraulic lift clank, muted Weight Sensor klaxon, mechanical switch clicks, radio static bursts, low-HP heartbeat thump.

**Exit Criteria:** Playable end-to-end UI passing the anti-slop review checklist with zero layout shift (`tabular-nums`) and crisp audio feedback.

---

## Phase 4 — Playtesting, Hardening & Balance *(Track D)*
- [ ] Multi-tab human + bot playtest across 4, 5, 8, and 12 player configurations (verify even & odd Solo Cell rounds).
- [ ] Convex scheduler idempotency & race-condition audit (guard every scheduled tick with `phaseToken` / `expectedVersion`).
- [ ] Verify `WINCH CABLE` floor-swap invariants, `TAINTED CAN` delayed damage timing, `ZIP-TIES` / `CROWBAR` intimidate lockouts, and Smuggler death handling.
- [ ] Verify zero-leak client queries (players cannot inspect enemy hidden role, poisoned ration flags, or non-adjacent intercom feeds via network tab).
- [ ] Anti-slop UI audit, keyboard/focus usability, and mute toggle check.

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
| **Track A — Backend & AI** | Convex schema, state machine, items, secret isolation, bots | `convex/**` | Phase 1 `DESIGN_SPEC.md` + schema lock |
| **Track B — Tactical HUD & VFX** | `100dvh` 3-column cockpit, lobby, chapter cards, CSS effects | `src/app/**`, `src/components/hud/**`, `src/components/lobby/**` | Convex query/mutation types |
| **Track C — Audio & Icons** | Procedural Web Audio synth & inline SVG silhouettes | `src/lib/audio.ts`, `src/components/icons/**` | None (fully parallelizable in Phase 1/2) |
| **Track D — Specs, QA & DevOps** | Docs, playtesting, balance tuning, Vercel/Convex deploy | `specs/**`, `README.md`, deployment config | All tracks |
