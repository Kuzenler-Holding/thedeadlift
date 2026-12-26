# Decision Gate: Game Title & Core Mechanics Sign-Off

> **How to answer (Coworker & Team):**
> - **Fastest:** Tick the checkboxes directly in **GitHub Issue #1**, and click **Edit** on the issue to fill in any `Notes / Override` lines or custom title.
> - **In Git:** Keep this file (`specs/OPEN_QUESTIONS.md`) synced with the final decisions once signed off.
> - **Rule:** Per Section 0 of `specs/BRIEF.md`, **no Next.js / Convex scaffolding or game code is written** until both teammates sign off below and `GAME_TITLE` is locked. Then we generate `specs/DESIGN_SPEC.md` first and begin Phase 1.

---

## Decision 0 — Game Title *(pick 1 or propose a custom title)*
Gritty late-2000s Valve / *Left 4 Dead 2* quarantine vibe (short, punchy, domain-friendly, no sci-fi clichés):

- [ ] **DEADWEIGHT** — Freight lift counterweight + Weight-Sensor snitch + roommates who become dead weight
- [ ] **DEAD DROP** — Descending ration lift + covert sabotage (`TAINTED CAN`, `BIO-CASE`)
- [ ] **DOWNSHAFT** — Gritty, single-word, immediately readable, clean domain/repo name
- [ ] **BOTTOM FEEDERS** — Cynical grindhouse vertical food-chain energy with dark Valve humor
- [ ] **LAST HOIST** — Bleak quarantine desperation grounded in heavy freight machinery
- [ ] **Custom title:** *(edit this line)*

> Notes / Override: 

---

## Q1 — Vitals, Starvation & Hoarded Rations
- [ ] **(Recommended)** Start `100 HP / 70 HUNGER / 0 PANIC`; Purge drains `-35 HUNGER`; hitting `0 HUNGER` deals `-35 HP` starvation damage (enables L4D2 low-HP bleed-out); hoarded rations go to a pocket slot and can be eaten on-demand during Lockdown (`+40 HUNGER`) or stolen.
- [ ] Instant death on Purge if `HUNGER == 0`.
- [ ] Custom tuning *(edit notes below)*.

> Notes / Override: 

---

## Q2 — Item Charges & Mechanics (`CROWBAR`, `ZIP-TIES`, `TAINTED CAN`, `WINCH CABLE`)

**Charge model:**
- [ ] **(Recommended)** `PILLS`, `TAINTED CAN`, `ZIP-TIES` = single-use per match; `CROWBAR` = 1 action per Day (Strike `-35 HP` OR Intimidate 4s during Drop).
- [ ] All starting items reusable once per Day.

**`WINCH CABLE` raid behavior (preserving the 2-players-per-floor cap):**
- [ ] **(Recommended)** Single-use: Drop 1 ration/item to `LVL+1`, OR Raid `LVL-1` for a forced 1-for-1 floor swap with a random occupant above (preserves 2 players/floor; disabled on `LVL 01`).
- [ ] Alternative: Raid steals 1 ration/item from `LVL-1` and returns to own floor without swapping.

**`TAINTED CAN` poison scope & timing:**
- [ ] **(Recommended)** Poisons the next single ration eaten from the lift; victim takes delayed `-30 HP` at Lockdown start.
- [ ] Alternative: Poisons all remaining rations on the lift for that round.

> Notes / Override: 

---

## Q3 — Smuggler & `BIO-CASE` Balance (Preventing Day-1 Instant Win)
- [ ] **(Recommended)** Bio-Case spawns every round (cracking takes 1 click during 8s Drop -> `+25 HP` Medkit + `+1 Ration` + broadcast `BIO-CASE BREACHED ON LVL X`). Smuggler wins if Bio-Case reaches the bottom untouched **twice in a match** OR once on **Day 3+**. If Smuggler dies, Bio-Case becomes bonus loot only.
- [ ] Bio-Case only starts spawning on Day 2 (1 untouched bottom arrival wins).
- [ ] Strict brief: 1 untouched bottom arrival on any day (including Day 1) wins immediately.

> Notes / Override: 

---

## Q4 — Panic Meter Triggers & Hallucination Cues
- [ ] **(Recommended)** Panic increases on Weight-Sensor alarms (`+15`), being struck/zip-tied (`+25`), Hunger `< 25` (`+15/day`), or Solo Cell (`+10/day`). At `PANIC >= 65`, subtle CRT static/scanline distortion signals active hallucinations (1–2 spoofed red alarm blips or phantom garbled intercom lines per round).
- [ ] Lighter Panic: visual/audio static distortion only (no fake intercom/alarm blips).

> Notes / Override: 

---

## Q5 — `CCTV PEEK` Limits, Tally Light & Dead Player Mode

**`CCTV PEEK` charges & visibility:**
- [ ] **(Recommended)** 1 CCTV Peek (3s) per Drop phase, max 3 battery charges per match; watched floor sees a blinking red `REC` tally light.
- [ ] Silent CCTV (no `REC` tally light on watched floor).

**Dead player mode:**
- [ ] **(Recommended)** Dead players enter read-only Spectator Mode (view all floors + dead-only comms, muted from live intercoms).
- [ ] Dead players watch shaft radar only (no CCTV/dead chat).

> Notes / Override: 

---

## Q6 — Bootstrap Cadence & Repo Settings

**Implementation handoff:**
- [ ] **(Recommended)** Once signed off: generate `specs/DESIGN_SPEC.md` first, then build the complete working Next.js + Convex MVP in one pass.
- [ ] Generate `specs/DESIGN_SPEC.md` + bare scaffold first, then split implementation across teammates via roadmap tracks.

**GitHub repository visibility:**
- [ ] Keep GitHub repo **private** (invite teammates via **Settings → Collaborators**).
- [ ] Make GitHub repo **public**.

> Notes / Override: 

---

## Team Sign-Off Checklist
- [ ] `@mcig` — reviewed & approved
- [ ] Coworker (`@handle`) — reviewed & approved
