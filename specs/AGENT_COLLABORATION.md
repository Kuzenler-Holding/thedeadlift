# Multi-Agent Collaboration Guide (Antigravity Team)

Everyone on this project works with **Antigravity**. This guide keeps all teammates' agents aligned, prevents merge conflicts, and ensures clean handoffs across sessions.

---

## 1. Shared Agent Brain via Git
Antigravity automatically discovers and loads root `AGENTS.md` (and optional `.agents/rules/*.md` or `.agents/skills/*/SKILL.md`) for every contributor who clones this repository.
- Put **durable, cross-cutting project rules** in `AGENTS.md` (keep it concise and high-signal).
- Do **not** rely on verbal chat memory for architectural or thematic decisions — commit them to `specs/` (`specs/DECISIONS_LOG.md`, etc.) so every teammate's agent inherits them automatically.
- If the team builds a repeatable workflow later (e.g., running balance sims or checking anti-slop rules), package it as `.agents/skills/<name>/SKILL.md` and commit it.

## 2. Spec-First Workflow
Decisions flow strictly downward:

```
specs/BRIEF.md  →  specs/DECISIONS_LOG.md  →  specs/OPEN_QUESTIONS.md  →  specs/DECISION_MENU_V2.md  →  specs/ARCHITECTURE_V2.md  →  specs/DESIGN_SPEC.md  →  specs/ROADMAP.md  →  Code
```

- Before prompting your agent to build a feature, reference the exact spec file and section (e.g., *"Implement Phase 2 item mutations per `specs/DESIGN_SPEC.md` §3"*).
- If implementation reveals a needed design change (e.g., tuning hunger drain or adding a schema index), **update the relevant doc in `specs/` (and log locked changes in `specs/DECISIONS_LOG.md`) inside the same PR**.

## 3. Parallel Track & File Ownership Matrix
To avoid two Antigravity agents rewriting the same files simultaneously, assign each session to one track from `specs/ROADMAP.md`:

| Track | Owned Files / Directories | Do NOT Edit Directly (open a small handoff PR or coordinate) |
| --- | --- | --- |
| **Game Architect (`game-architect`)** | `specs/ARCHITECTURE_V2.md`, `specs/AGENT_COLLABORATION.md`; **Schema Lock** gatekeeper (`convex/schema.ts`, `src/config/game.ts`, `src/types/game.ts`) during Wave 1 commits only | Track feature implementations (`convex/game.ts`, `src/components/**`, `src/lib/audio.ts`, external UI shell) |
| **Track A (Convex & Bots)** | `convex/**` (excluding unapproved `schema.ts` breaks), `src/lib/localEngine.ts` | `src/components/**`, `src/lib/audio.ts` |
| **Track B (HUD & VFX)** | `src/app/**`, `src/components/hud/**`, `src/components/lobby/**` | `convex/**`, `src/lib/audio.ts`, `src/components/icons/**` |
| **Track C (Audio & Icons)** | `src/lib/audio.ts`, `src/components/icons/**` | `convex/**`, `src/app/**` |
| **Track D (Specs, QA, Deploy)** | `specs/**`, `README.md`, config/deploy docs | Active feature branch files |

> **Game Architect Authority:** Resolves cross-spec conflicts into `specs/ARCHITECTURE_V2.md`, enforces ruthless V2.0 vs. V2.1 scope cuts, owns standalone **Schema Lock** commits, and guards `ClientRoomState` / `GameActions` compatibility with parallel/external UI agents.

If your agent realizes it must touch another track's file, stop and either:
1. Note the required interface in the PR handoff block, OR
2. Land a tiny contract PR first so both tracks build against the agreed signature.

## 4. Convex Schema Lock Protocol
`convex/schema.ts` and `src/config/game.ts` are **shared contracts** across every track.
- Commit and push schema/constant changes to `main` as **small, standalone commits** first (before building parallel features on top of them).
- After any schema/constant commit lands on `main`, every teammate immediately runs `git pull --rebase origin main`.
- Always guard `ctx.scheduler.runAfter` callbacks with a monotonic token/version field (e.g., `phaseToken`) so overlapping dev pushes or rapid actions cannot double-advance a round.

## 5. Commit, Push & Worktree Discipline (`DEC-002`)
- **Mandatory Auto-Push to `main` (`DEC-002`):** Whenever an agent finishes a task and commits, it **MUST also push directly to `main`**:
  ```bash
  git pull --rebase origin main && git push origin main
  ```
- Keep commits small, focused (prefer one roadmap bullet per commit), and scoped to your assigned track's owned files.
- **Optional branches / PRs:** Use `feat/<track>-<slug>`, `fix/<slug>`, `schema/<slug>`, or `spec/<slug>` only for large, risky, or experimental changes — then merge and push to `main`.
- **Parallel local agents:** When running two Antigravity sessions on the same machine at once, use `git worktree` so each agent has an isolated working tree:
  ```bash
  git worktree add ../cakma-track-b -b feat/b-shaft-radar
  ```

## 6. Cross-Agent Handoff Template (Commits / Issues / Optional PRs)
Copy this block into commit notes, GitHub Issue comments, or optional PR descriptions so the next teammate (or their Antigravity agent) can pick up immediately with zero lost context:

```markdown
## Summary
<!-- 1–3 bullets on what changed -->

## Specs Followed / Updated
- Reference: `specs/...` §...
- Spec / `DECISIONS_LOG.md` updated in this PR? Yes / No

## Track & Files Owned
- Track: A / B / C / D
- Key files touched: `...`

## Invariants & Security Checked
- [ ] Convex scheduler calls remain idempotent (`phaseToken` / state guard)
- [ ] No secret state leaked to unauthorized clients (Smuggler role, Contraband Tray state, poisoned ration, non-adjacent intercom)
- [ ] `GAME_TITLE` imported from `src/config/game.ts` (never hardcoded)

## Verification
- Commands run & result: `...`
- Manual check / screenshot: `...`

## Open Edge Cases / Next Handoff
- <!-- Anything the next track/agent needs to know -->
```

## 7. Anti-Slop, Theme & Correctness Review Checklist
Before merging any UI or backend PR, verify:
- [ ] **Theme vs. Visuals (`DEC-001`):** Theme & copy stay 100% vertical concrete prison / descending ration platform (copyright-safe — no literal "The Platform" / "El Hoyo"); zero zombie, virus, CEDA, or quarantine-biohazard lore. *L4D2* applies to visual HUD styling only.
- [ ] **Modern Game UI Craft (`DEC-021`):** Feels like a modern indie/AA game (zero SaaS cards, nested `border`/`divide-y` box soup, or `9px` pill clutter); Title Screen remains clean and unobstructed; rules live behind `HOW TO PLAY` Codex with visual schematics, `<kbd>` keycaps, and icons.
- [ ] **Player Copy Hygiene (`DEC-021`):** Zero developer/spec leakage (`V2`/`V3` badges, `4 @ 8P`, design buzzwords, algebra formulas like `≥1.25×N`, raw Markdown backticks) and zero dim `#C62828` micro-text on dark surfaces.
- [ ] **Visual Verification (`DEC-021`):** Desktop (`1440×900`) and overlay/mobile (`390×844`) screenshots captured and visually inspected before pushing UI changes.
- [ ] **UI:** Locked `100dvh` viewport (zero page scroll), `1px solid #2C3028` hairlines, strict L4D2 palette (`#0C0D0B`, `#161814`, `#E4E0D3`, `#858479`, `#B8C94A`/`#D4A72C`, `#C62828`), `tabular-nums` on every counter/timer.
- [ ] **UI Ban List:** Zero purple/indigo/cyan/neon gradients, zero `backdrop-blur`/glassmorphism, zero soft drop-shadows, zero `rounded-xl`/`rounded-2xl`, zero emoji spam, zero SaaS card look.
- [ ] **Backend:** Dynamic floor shrinking works for both even and odd surviving inmate counts (Solo Cell).
- [ ] **Backend:** No Socket.io / external Node server introduced — 100% Convex + Next.js + Web Audio.
