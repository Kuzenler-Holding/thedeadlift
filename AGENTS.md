# AGENTS.md — Project Rules for All Antigravity Agents

> Auto-discovered by Antigravity for every teammate working in this repository. Keep edits concise and high-signal.

## 1. Current Phase Status
- **Active Phase:** **V5 build and playtesting (`DEC-025`)** *(Phase 0 signed off on 2026-12-26; `GAME_TITLE = "The Dead Lift"`)*
- Always `git fetch --all --prune && git pull --rebase origin main` before writing code, and commit & push to `origin/main` per `DEC-002`.
- Keep `specs/GAME_DESIGN_V5.md`, `convex/schema.ts`, and `src/game/rules.ts` as authoritative shared contracts across all tracks.

## 2. Source of Truth Hierarchy
Read in this order before starting any task:
0. `specs/GAME_DESIGN_V5.md` — **The current rules.** Wins over every other document on gameplay (`DEC-025`).
1. `specs/BRIEF.md` — Original project brief (theme and look still apply, §3 gameplay does not).
2. `specs/DECISIONS_LOG.md` — Locked team decisions (`DEC-001` onwards).
3. `specs/OPEN_QUESTIONS.md` — Pending & locked answers to title and edge-case mechanics (synced with GitHub Issue #1).
4. `specs/DESIGN_SPEC.md` — Visual tokens and UI system (its state machine and balance math are V1–V3 history).
5. `specs/ROADMAP.md` — Milestones, exit criteria, and parallel track ownership.
6. `specs/AGENT_COLLABORATION.md` — Multi-agent workflow, schema lock rules, and PR handoff protocol.

## 3. Theme vs. Visuals Separation (`DEC-001` — CRITICAL)
Do **NOT** mix the lore/theme with the visual reference:
- **Theme / Lore (Copyright-Safe *The Platform*):** Brutal **vertical concrete prison pit**, concrete cells, up to 3 inmates (`cellmates`) per level, descending **Ration Platform (The Slab)** dropping through the central floor hole, top-to-bottom starvation scarcity, the nightly **Lift** with a weight limit, and a **Gas Blackout & Level Reshuffle**. Avoid literal film IP ("The Platform", "El Hoyo", "Vertical Self-Management Center", character names). **STRICTLY NO** zombie, virus, CEDA, bunker-pod, or quarantine/biohazard lore or copy.
- **Visuals / UI Style ONLY (*Left 4 Dead 2*):** Apply *L4D2* strictly to the **HUD aesthetic** (grindhouse wet-concrete palette, stencil display fonts, film grain, low-HP bleed-out vignette, bone-white SVG silhouettes, chapter-card interstitials like `DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/10`).

## 4. Centralized Title Constant
- Once selected, store the game title in a single constant `GAME_TITLE` inside `src/config/game.ts`.
- Import `GAME_TITLE` everywhere (HTML `<title>`, lobby header, chapter cards, metadata, docs). Never hardcode the title across components.

## 5. Locked Tech Stack
- **Frontend & Hosting:** Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion (sharp mechanical transitions and CRT/fluorescent flickers only). Zero-config Vercel deployment.
- **Realtime Backend & DB:** **Convex** (`useQuery`, `useMutation`, `ctx.scheduler.runAfter`). No Socket.io, no external always-on Node server.
- **Audio:** Zero-asset procedural **Web Audio API** synthesizer (`src/lib/audio.ts`) with an accessible mute toggle.

## 6. Modern Game UI Mindset & Strict Anti-AI-Slop Rules (`DEC-021`)
**Visual Aesthetic:** *Left 4 Dead 2* Grindhouse Survival HUD meets 2D Tactical Surveillance Cutaway (*Buckshot Roulette*, *Darkwood*, *Signalis*, *Inscryption*, *Lethal Company*).

- **Modern Game Studio Mindset (Not Web/SaaS):** Build every screen (Title, Holding Cell Lobby, How-to-Play Codex, Match HUD, Chapter Cards, Endgame Dossier) with the craft, restraint, and visual hierarchy of modern indie/AA games. Never build SaaS dashboards, web admin modals, marketing hero copy blocks, or documentation accordions.
- **Title Screen Sacred Rule:** Keep the Title Screen as a clean playable poster — full-viewport live 2D concrete cell world + stark left-aligned campaign menu only. Never pin rule panels, changelogs, version tags, or multi-line mechanics dumps over the live canvas. Rules belong behind an explicit `HOW TO PLAY` trigger opening a dedicated full-screen Game Codex overlay.
- **Show, Don't Wall-of-Text:** Teach rules visually through bespoke schematic SVGs, real HUD bar legends, styled `<kbd>` keycaps, item silhouettes, and scannable 1-line player verbs (`12px–14px` readable body text, bold display headers, generous negative space). Avoid nested bordered boxes (`border` inside `border` + `divide-y`) and `9px` pill soup.
- **Zero Developer/Spec Leakage in Player UI:** Never render internal version tags (`V2`, `V3`, `4 @ 8P`), design-doc buzzwords (`ZERO DOWNTIME`, `THE SCARCITY TRAP`), balance formulas (`≥1.25×N`, `-2 ENR/day deficit`), or raw Markdown syntax (backticks like `` `WASD` ``) in visible UI. Write punchy, diegetic, player-facing copy.
- **Contrast Discipline:** Never use dim dark-red `#C62828` for small body text on dark backgrounds; reserve `#C62828` for display headers, borders, accent bars, or solid blood badges with bone ink (`bg-pit-blood text-pit-bone`), and keep readable body prose in `#E4E0D3` (`text-pit-bone/85–95`).
- **Mandatory Visual Verification:** For any UI feature or layout change, capture and inspect desktop + overlay/mobile screenshots before committing and pushing to `main`. Never rely on TSX inspection alone.
- **Surfaces:** `#0C0D0B`, `#161814` (grimy wet concrete / weathered steel).
- **Grid:** Hard `1px solid #2C3028` hairline borders inside a locked `100dvh` zero-scroll viewport.
- **Ink:** `#E4E0D3` (dirty bone off-white), `#858479` (weathered stencil gray).
- **Signal Accents ONLY:** `#B8C94A` / `#D4A72C` (fluorescent green-yellow for active slab lock & countdowns); `#C62828` (dried blood / emergency red for damage, Weight-Sensor alarms, Gas Blackout sirens).
- **Typography:** `Anton` or `Oswald` (uppercase display, chapter cards, level codes) + `IBM Plex Mono` or `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every timer, stat, and intercom line.
- **Icons:** Custom inline high-contrast white/bone SVG silhouettes.
- **STRICTLY BANNED:** Generic SaaS dashboards, purple/indigo/cyan/neon gradients, glassmorphism/`backdrop-blur`, soft blurry drop-shadows, `rounded-xl`/`rounded-2xl` bubbly boxes, emoji spam.

## 7. Team Collaboration Rules
Follow `specs/AGENT_COLLABORATION.md`:
- **Commit & Push to `main` (`DEC-002`):** Whenever an agent finishes a task and commits, it **MUST also push directly to `main`** (`git pull --rebase origin main && git push origin main`) so every teammate stays synced immediately.
- Respect track file ownership boundaries (`convex/`, `src/components/hud/`, `src/lib/audio.ts`, `src/components/icons/`, `specs/`).
- **Schema Lock:** `convex/schema.ts`, `src/game/rules.ts` and `src/game/types.ts` are shared contracts — commit and push them as small, dedicated standalone commits to `main` first so teammates can pull before building on them.
- Optional feature branches (`feat/<track>-<slug>`, `fix/<slug>`, `spec/<slug>`) or `git worktree` may be used for parallel local sessions or risky experiments, then merged and pushed to `main`.
- Include the handoff template from `specs/AGENT_COLLABORATION.md` in commit notes, Issue comments, or optional PR descriptions so teammates' Antigravity agents have full context.

## 8. Mandatory 5-Language Localization (`DEC-034`)
- **Supported locales:** English (`en`), Turkish (`tr`), German (`de`), French (`fr`), and Spanish (`es`), living under `src/i18n/locales/`.
- **Every new feature or copy edit MUST ship all 5 languages in the same commit.** Never hardcode player-facing English strings in JSX/TSX, errors, awards, or bot dialogue.
- Add keys to `src/i18n/locales/en.ts` first, then add natural, modern, **idiomatically localized** entries (matching local prison-pit slang/jargon and dark humor — never stiff word-for-word machine translations) in `tr.ts`, `de.ts`, `fr.ts`, and `es.ts`.
- Keep Turkish copy free of apostrophe case suffixes attached to dynamic names (`{T}`, `{A}`, `{name}`, `{who}`) so vowel harmony never breaks.
- Keep `chat.claims`, `chat.crackAbove`, `chat.crackSame`, and `chat.asides` at exact array length and placeholder parity across all 5 locales so `ChatSpec` renders consistently per player in multiplayer.
- Before committing, run `npm run typecheck` and `npm test` (`tests/local/i18n.test.ts` enforces 100% key, array-length, and `{placeholder}` parity across all locales).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
