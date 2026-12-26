# AGENTS.md — Project Rules for All Antigravity Agents

> Auto-discovered by Antigravity for every teammate working in this repository. Keep edits concise and high-signal.

## 1. Current Phase Lock (STOP)
- **Active Phase:** **Phase 0 — Decision Gate**
- **Do NOT scaffold Next.js, Convex, or write game code** (`package.json`, `src/`, `convex/`) until:
  1. GitHub Issue #1 (`[Decision Gate] Game Title & Core Mechanics Sign-Off`) and `specs/OPEN_QUESTIONS.md` are ticked and approved by the team.
  2. `GAME_TITLE` is finalized.
  3. `specs/DESIGN_SPEC.md` is authored first (per Section 0 of `specs/BRIEF.md`).

## 2. Source of Truth Hierarchy
Read in this order before starting any task:
1. `specs/BRIEF.md` — Immutable project brief & baseline requirements.
2. `specs/OPEN_QUESTIONS.md` — Locked answers to title and edge-case mechanics (synced with GitHub Issue #1).
3. `specs/DESIGN_SPEC.md` — Authoritative UI system, state machine diagram, and balance math *(created first after Phase 0)*.
4. `specs/ROADMAP.md` — Milestones, exit criteria, and parallel track ownership.
5. `specs/AGENT_COLLABORATION.md` — Multi-agent workflow, schema lock rules, and PR handoff protocol.

## 3. Centralized Title Constant
- Once selected, store the game title in a single constant `GAME_TITLE` inside `src/config/game.ts`.
- Import `GAME_TITLE` everywhere (HTML `<title>`, lobby header, chapter cards, metadata, docs). Never hardcode the title across components.

## 4. Locked Tech Stack
- **Frontend & Hosting:** Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion (sharp mechanical transitions and CRT/fluorescent flickers only). Zero-config Vercel deployment.
- **Realtime Backend & DB:** **Convex** (`useQuery`, `useMutation`, `ctx.scheduler.runAfter`). No Socket.io, no external always-on Node server.
- **Audio:** Zero-asset procedural **Web Audio API** synthesizer (`src/lib/audio.ts`) with an accessible mute toggle.

## 5. Strict Anti-AI-Slop UI Rules
**Aesthetic:** *Left 4 Dead 2* Grindhouse Survival HUD meets 2D Tactical Surveillance Cutaway (*Buckshot Roulette*, *Darkwood*).

- **Surfaces:** `#0C0D0B`, `#161814` (grimy wet concrete / weathered steel).
- **Grid:** Hard `1px solid #2C3028` hairline borders inside a locked `100dvh` zero-scroll 3-column cockpit.
- **Ink:** `#E4E0D3` (dirty bone off-white), `#858479` (weathered stencil gray).
- **Signal Accents ONLY:** `#B8C94A` / `#D4A72C` (fluorescent green-yellow for active lift lock & countdowns); `#C62828` (dried blood / emergency red for damage, alarms, Purge sirens).
- **Typography:** `Anton` or `Oswald` (uppercase display, chapter cards, floor codes) + `IBM Plex Mono` or `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every timer, stat, and intercom line.
- **Icons:** Custom inline high-contrast white/bone SVG silhouettes.
- **STRICTLY BANNED:** Generic SaaS dashboards, purple/indigo/cyan/neon gradients, glassmorphism/`backdrop-blur`, soft blurry drop-shadows, `rounded-xl`/`rounded-2xl` bubbly boxes, emoji spam.

## 6. Team Collaboration Rules
Follow `specs/AGENT_COLLABORATION.md`:
- Branch per task: `feat/<track>-<slug>`, `fix/<slug>`, or `spec/<slug>`. Never push directly to `main` after Phase 0.
- Respect track file ownership boundaries (`convex/`, `src/components/hud/`, `src/lib/audio.ts`, `src/components/icons/`, `specs/`).
- **Schema Lock:** `convex/schema.ts` and `src/config/game.ts` are shared contracts — modify only in small, dedicated `schema/<name>` PRs merged to `main` first.
- Include the PR handoff template from `specs/AGENT_COLLABORATION.md` so teammates' Antigravity agents have full context.
