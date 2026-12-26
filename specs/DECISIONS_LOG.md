# DECISIONS LOG

Running record of locked architectural, thematic, and gameplay decisions. Keep entries concise and immutable once locked (supersede with a new `DEC-XXX` row rather than rewriting history).

---

## Locked Decisions

| ID | Date | Topic | Decision | Source / Impact |
| --- | --- | --- | --- | --- |
| **DEC-001** | 2026-12-26 | **Theme vs. Visual Direction** | **Theme:** Pure **vertical concrete prison / descending ration slab** inspired directly by *The Platform* (*El Hoyo*), tweaked just enough to avoid copyright (zero literal use of "The Platform", "El Hoyo", "Vertical Self-Management Center", or film character names; **NO** zombie, virus, CEDA, bunker-pod, or quarantine/biohazard lore).<br>**Visuals ONLY:** *Left 4 Dead 2* grindhouse survival HUD aesthetic (wet concrete & dark steel surfaces, bone ink, stencil gray, fluorescent yellow-green & dried blood accents, `Anton`/`Oswald` + mono `tabular-nums`, film grain, low-HP bleed-out vignette, bone-white SVG silhouettes, chapter-card interstitials). | User directive. Terminology locked: `Concrete Pit`, `Concrete Cell`, `Cellmate`, `Ration Platform (The Slab)`, `Gas Blackout & Level Reshuffle`, `CONTRABAND TRAY` (replaces `BIO-CASE`), `DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/10`. |
| **DEC-002** | 2026-12-26 | **Git Workflow — Auto-Push to `main`** | When any Antigravity agent finishes a task and commits, it **MUST also push directly to `origin/main`** (`git pull --rebase origin main && git push origin main`). Feature branches/PRs are optional for large or risky changes; default workflow is small, track-scoped commits pushed directly to `main`. | User directive. Updates `AGENTS.md`, `specs/AGENT_COLLABORATION.md`, and `README.md`. |
| **DEC-003** | 2026-12-26 | **Game Title (`GAME_TITLE`)** | Locked to **`The Dead Lift`** in `src/config/game.ts`. Imported everywhere; never hardcoded. | Issue #1 sign-off (`@Canggur` + `@mcig`). |
| **DEC-004** | 2026-12-26 | **Vitals, Starvation & Hoarded Rations (Q1)** | Start `100 HP / 70 HUNGER / 0 PANIC`; Gas Blackout drains `-35 HUNGER`; hitting `0 HUNGER` deals `-35 HP` starvation damage (enables L4D2 `< 30 HP` bleed-out); hoarded rations go to a pocket slot (`+40 HUNGER` on-demand during Lockdown or stealable). | Issue #1 sign-off. |
| **DEC-005** | 2026-12-26 | **Item Charges & Mechanics (Q2)** | `PILLS`, `TAINTED CAN`, `ZIP-TIES`, `WINCH CABLE` = single-use per match; `CROWBAR` = 1 action/day (Strike `-35 HP` OR Intimidate 4s during Drop). `WINCH CABLE` drops 1 ration/item to `LVL+1` OR raids `LVL-1` for forced 1-for-1 floor swap (disabled on `LVL 01`). `TAINTED CAN` poisons next single ration on slab (`-30 HP` delayed at Lockdown start). | Issue #1 sign-off. |
| **DEC-006** | 2026-12-26 | **Smuggler & `CONTRABAND TRAY` Balance (Q3)** | `CONTRABAND TRAY` spawns every round (1 click during 8s Drop -> `+25 HP` + `+1 Ration` + pit-wide `CONTRABAND TRAY BREACHED ON LVL X`). Smuggler wins solo if tray reaches bottom untouched **twice in a match** OR once on **Day 3+**. If Smuggler dies, tray becomes bonus loot only. | Issue #1 sign-off. |
| **DEC-007** | 2026-12-26 | **Panic Meter & Hallucination Cues (Q4)** | Panic increases on Weight-Sensor alarms (`+15`), struck/zip-tied (`+25`), Hunger `< 25` (`+15/day`), Solo Cell (`+10/day`). At `PANIC >= 65`, CRT static/scanline distortion signals active hallucinations (1–2 spoofed red alarm blips or phantom garbled intercom lines per round). | Issue #1 sign-off. |
| **DEC-008** | 2026-12-26 | **`CCTV PEEK` & Dead Inmate Mode (Q5)** | 1 CCTV Peek (3s) per Drop phase, max 3 battery charges/match; watched level sees blinking red `REC` tally light. Dead inmates enter read-only Spectator Mode (view all levels + dead-only comms, muted from live intercoms). | Issue #1 sign-off. |
| **DEC-009** | 2026-12-26 | **Bootstrap Cadence & Repo Visibility (Q6)** | Generate `specs/DESIGN_SPEC.md` first, bootstrap & push for Vercel, then build complete Next.js + Convex MVP. Keep GitHub repository **private**. | Issue #1 sign-off. |

---

## Pending Decisions
*None — Phase 0 Decision Gate closed on 2026-12-26.*
