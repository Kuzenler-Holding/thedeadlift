# DECISIONS LOG

Running record of locked architectural, thematic, and gameplay decisions. Keep entries concise and immutable once locked (supersede with a new `DEC-XXX` row rather than rewriting history).

---

## Locked Decisions

| ID | Date | Topic | Decision | Source / Impact |
| --- | --- | --- | --- | --- |
| **DEC-001** | 2026-12-26 | **Theme vs. Visual Direction** | **Theme:** Pure **vertical concrete prison / descending ration slab** inspired directly by *The Platform* (*El Hoyo*), tweaked just enough to avoid copyright (zero literal use of "The Platform", "El Hoyo", "Vertical Self-Management Center", or film character names; **NO** zombie, virus, CEDA, bunker-pod, or quarantine/biohazard lore).<br>**Visuals ONLY:** *Left 4 Dead 2* grindhouse survival HUD aesthetic (wet concrete & dark steel surfaces, bone ink, stencil gray, fluorescent yellow-green & dried blood accents, `Anton`/`Oswald` + mono `tabular-nums`, film grain, low-HP bleed-out vignette, bone-white SVG silhouettes, chapter-card interstitials). | User directive. Terminology locked: `Concrete Pit`, `Concrete Cell`, `Cellmate`, `Ration Platform (The Slab)`, `Gas Blackout & Level Reshuffle`, `CONTRABAND TRAY` (replaces `BIO-CASE`), `DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/10`. |
| **DEC-002** | 2026-12-26 | **Git Workflow — Auto-Push to `main`** | When any Antigravity agent finishes a task and commits, it **MUST also push directly to `origin/main`** (`git pull --rebase origin main && git push origin main`). Feature branches/PRs are optional for large or risky changes; default workflow is small, track-scoped commits pushed directly to `main`. | User directive. Updates `AGENTS.md`, `specs/AGENT_COLLABORATION.md`, and `README.md`. |

---

## Pending Decisions (Tracked in GitHub Issue #1 & `specs/OPEN_QUESTIONS.md`)

| ID | Topic | Status | Target |
| --- | --- | --- | --- |
| **DEC-002** | Game Title (`GAME_TITLE` in `src/config/game.ts`) | Proposed by `@Canggur` — awaiting `@mcig` (Issue #1) | `The Dead Lift` |
| **DEC-003** | Vitals, Starvation & Hoarded Rations | Proposed by `@Canggur` — awaiting `@mcig` (Issue #1) | Q1 Recommended (`100 HP / 70 HUNGER / 0 PANIC`, `-35 HUNGER` on Purge, `-35 HP` starvation at `0 HUNGER`, pocket ration `+40 HUNGER`) |
| **DEC-004** | Item Charges, `WINCH CABLE` Raid & `TAINTED CAN` Scope | Proposed by `@Canggur` — awaiting `@mcig` (Issue #1) | Q2 Recommended (`PILLS`/`TAINTED CAN`/`ZIP-TIES` single-use, `CROWBAR` 1/day, `WINCH CABLE` drop or 1-for-1 floor swap, `TAINTED CAN` poisons next single ration `-30 HP` at Lockdown) |
| **DEC-005** | Smuggler & `CONTRABAND TRAY` Win Condition Balance | Proposed by `@Canggur` — awaiting `@mcig` (Issue #1) | Q3 Recommended (spawns every round; Smuggler wins on 2 untouched arrivals OR 1 on Day 3+) |
| **DEC-006** | Panic Meter Triggers & Hallucination Cues | Proposed by `@Canggur` — awaiting `@mcig` (Issue #1) | Q4 Recommended (CRT static + 1–2 spoofed alarms/intercom lines at `PANIC >= 65`) |
| **DEC-007** | `CCTV PEEK` Limits, `REC` Tally Light & Spectator Mode | Proposed by `@Canggur` — awaiting `@mcig` (Issue #1) | Q5 Recommended (1 peek/Drop, 3 charges/match, blinking `REC` light; dead read-only Spectator Mode + dead comms) |
| **DEC-008** | Bootstrap Cadence & GitHub Repo Visibility | Proposed by `@Canggur` — awaiting `@mcig` (Issue #1) | Q6 Recommended (`DESIGN_SPEC.md` first -> full Next.js + Convex MVP in one pass; keep repo **private**) |
