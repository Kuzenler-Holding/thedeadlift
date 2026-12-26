# AGENTS.md — Project Rules for All Antigravity Agents

> Auto-discovered by Antigravity for every teammate working in this repository. Keep edits concise and high-signal.

## 1. Current Phase Status
- **Active Phase:** **Phase 1–3 — Design Spec, Bootstrap & MVP Implementation** *(Phase 0 signed off on 2026-12-26; `GAME_TITLE = "The Dead Lift"`)*
- Always `git fetch --all --prune && git pull --rebase origin main` before writing code, and commit & push to `origin/main` per `DEC-002`.
- Keep `specs/DESIGN_SPEC.md`, `convex/schema.ts`, and `src/config/game.ts` as authoritative shared contracts across all tracks.

## 2. Source of Truth Hierarchy
Read in this order before starting any task:
1. `specs/BRIEF.md` — Immutable project brief & baseline requirements.
2. `specs/DECISIONS_LOG.md` — Locked team decisions (`DEC-001` onwards).
3. `specs/OPEN_QUESTIONS.md` — Pending & locked answers to title and edge-case mechanics (synced with GitHub Issue #1).
4. `specs/DESIGN_SPEC.md` — Authoritative UI system, state machine diagram, and balance math *(created first after Phase 0)*.
5. `specs/ROADMAP.md` — Milestones, exit criteria, and parallel track ownership.
6. `specs/AGENT_COLLABORATION.md` — Multi-agent workflow, schema lock rules, and PR handoff protocol.

## 3. Theme vs. Visuals Separation (`DEC-001` — CRITICAL)
Do **NOT** mix the lore/theme with the visual reference:
- **Theme / Lore (Copyright-Safe *The Platform*):** Brutal **vertical concrete prison pit**, concrete cells, 2 inmates (`cellmates`) per level, descending **Ration Platform (The Slab)** dropping through the central floor hole, top-to-bottom starvation scarcity, **Gas Blackout & Level Reshuffle**, and a sealed **`CONTRABAND TRAY`**. Avoid literal film IP ("The Platform", "El Hoyo", "Vertical Self-Management Center", character names). **STRICTLY NO** zombie, virus, CEDA, bunker-pod, or quarantine/biohazard lore or copy.
- **Visuals / UI Style ONLY (*Left 4 Dead 2*):** Apply *L4D2* strictly to the **HUD aesthetic** (grindhouse wet-concrete palette, stencil display fonts, film grain, low-HP bleed-out vignette, bone-white SVG silhouettes, chapter-card interstitials like `DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/10`).

## 4. Centralized Title Constant
- Once selected, store the game title in a single constant `GAME_TITLE` inside `src/config/game.ts`.
- Import `GAME_TITLE` everywhere (HTML `<title>`, lobby header, chapter cards, metadata, docs). Never hardcode the title across components.

## 5. Locked Tech Stack
- **Frontend & Hosting:** Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion (sharp mechanical transitions and CRT/fluorescent flickers only). Zero-config Vercel deployment.
- **Realtime Backend & DB:** **Convex** (`useQuery`, `useMutation`, `ctx.scheduler.runAfter`). No Socket.io, no external always-on Node server.
- **Audio:** Zero-asset procedural **Web Audio API** synthesizer (`src/lib/audio.ts`) with an accessible mute toggle.

## 6. Strict Anti-AI-Slop UI Rules
**Visual Aesthetic:** *Left 4 Dead 2* Grindhouse Survival HUD meets 2D Tactical Surveillance Cutaway (*Buckshot Roulette*, *Darkwood*).

- **Surfaces:** `#0C0D0B`, `#161814` (grimy wet concrete / weathered steel).
- **Grid:** Hard `1px solid #2C3028` hairline borders inside a locked `100dvh` zero-scroll 3-column cockpit.
- **Ink:** `#E4E0D3` (dirty bone off-white), `#858479` (weathered stencil gray).
- **Signal Accents ONLY:** `#B8C94A` / `#D4A72C` (fluorescent green-yellow for active slab lock & countdowns); `#C62828` (dried blood / emergency red for damage, Weight-Sensor alarms, Gas Blackout sirens).
- **Typography:** `Anton` or `Oswald` (uppercase display, chapter cards, level codes) + `IBM Plex Mono` or `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every timer, stat, and intercom line.
- **Icons:** Custom inline high-contrast white/bone SVG silhouettes.
- **STRICTLY BANNED:** Generic SaaS dashboards, purple/indigo/cyan/neon gradients, glassmorphism/`backdrop-blur`, soft blurry drop-shadows, `rounded-xl`/`rounded-2xl` bubbly boxes, emoji spam.

## 7. Team Collaboration Rules
Follow `specs/AGENT_COLLABORATION.md`:
- **Commit & Push to `main` (`DEC-002`):** Whenever an agent finishes a task and commits, it **MUST also push directly to `main`** (`git pull --rebase origin main && git push origin main`) so every teammate stays synced immediately.
- Respect track file ownership boundaries (`convex/`, `src/components/hud/`, `src/lib/audio.ts`, `src/components/icons/`, `specs/`).
- **Schema Lock:** `convex/schema.ts` and `src/config/game.ts` are shared contracts — commit and push them as small, dedicated standalone commits to `main` first so teammates can pull before building on them.
- Optional feature branches (`feat/<track>-<slug>`, `fix/<slug>`, `spec/<slug>`) or `git worktree` may be used for parallel local sessions or risky experiments, then merged and pushed to `main`.
- Include the handoff template from `specs/AGENT_COLLABORATION.md` in commit notes, Issue comments, or optional PR descriptions so teammates' Antigravity agents have full context.
