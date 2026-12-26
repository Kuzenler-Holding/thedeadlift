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
| **DEC-003** | Game Title (`GAME_TITLE` in `src/config/game.ts`) | Pending (Issue #1) | `THE SLAB`, `LEFTOVERS`, `THE CHUTE`, `BOTTOM FEEDERS`, `DEADWEIGHT`, or custom |
| **DEC-004** | Vitals, Starvation & Hoarded Rations | Pending (Issue #1) | Q1 |
| **DEC-005** | Item Charges, `WINCH CABLE` Raid & `TAINTED CAN` Scope | Pending (Issue #1) | Q2 |
| **DEC-006** | Smuggler & `CONTRABAND TRAY` Win Condition Balance | Pending (Issue #1) | Q3 |
| **DEC-007** | Panic Meter Triggers & Hallucination Cues | Pending (Issue #1) | Q4 |
| **DEC-008** | `CCTV PEEK` Limits, `REC` Tally Light & Spectator Mode | Pending (Issue #1) | Q5 |
| **DEC-009** | Bootstrap Cadence & GitHub Repo Visibility | Pending (Issue #1) | Q6 |
