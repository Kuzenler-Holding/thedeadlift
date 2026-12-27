> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# Decision Gate: Game Title & Core Mechanics Sign-Off

> **How to answer (Coworker & Team):**
> - **Fastest:** Tick the checkboxes directly in **GitHub Issue #1**, and click **Edit** on the issue to fill in any `Notes / Override` lines or custom title.
> - **In Git:** Keep this file (`specs/OPEN_QUESTIONS.md`) synced with the final decisions once signed off.
> - **Rule:** Per Section 0 of `specs/BRIEF.md`, **no Next.js / Convex scaffolding or game code is written** until both teammates sign off below and `GAME_TITLE` is locked. Then we generate `specs/DESIGN_SPEC.md` first and begin Phase 1.

> **Locked Decision (`DEC-001` — see `specs/DECISIONS_LOG.md`):**
> - **Theme:** Pure **vertical concrete prison / descending ration slab** inspired directly by *The Platform* (*El Hoyo*), tweaked just enough to avoid copyright (NO quarantine, bunker, zombie, virus, or biohazard lore).
> - **Visuals ONLY:** *Left 4 Dead 2* grindhouse survival HUD aesthetic (wet concrete, stencil display type, film grain, bleed-out vignette, bone-white SVG silhouettes, chapter-card interstitials).

---

## Decision 0 — Game Title *(pick 1 or propose a custom title)*
Copyright-safe *The Platform* vertical prison vibe (short, punchy, domain-friendly, looks brutal in distressed L4D2 stencil display type):

- [ ] **THE SLAB** — The descending concrete/steel feast table itself. Stark, brutal, closest copyright-safe twin to *The Platform*.
- [ ] **LEFTOVERS** — Darkly ironic one-word title capturing the exact top-eats-first / bottom-starves-last premise.
- [ ] **THE CHUTE** — The claustrophobic vertical concrete hole through which the ration table drops level by level.
- [ ] **BOTTOM FEEDERS** — Cynical grindhouse survival energy capturing the brutal floor-by-floor food chain.
- [ ] **DEADWEIGHT** — Double meaning: the platform's Weight-Sensor alarm + desperate cellmates who become dead weight.
- [x] **Custom title:** **The Dead Lift**

> Notes / Override: Proposed by `@Canggur` — fits the vertical concrete prison shaft & descending ration slab (*The Platform*-inspired gameplay with *L4D2* HUD visuals).

---

## Q1 — Vitals, Starvation & Hoarded Rations
- [x] **(Recommended)** Start `100 HP / 70 HUNGER / 0 PANIC`; Gas Blackout / Level Reshuffle (Purge) drains `-35 HUNGER`; hitting `0 HUNGER` deals `-35 HP` starvation damage (enables L4D2 low-HP bleed-out); hoarded rations go to a pocket slot and can be eaten on-demand during Lockdown (`+40 HUNGER`) or stolen.
- [ ] Instant death on Gas Blackout (Purge) if `HUNGER == 0`.
- [ ] Custom tuning *(edit notes below)*.

> Notes / Override: 

---

## Q2 — Item Charges & Mechanics (`CROWBAR`, `ZIP-TIES`, `TAINTED CAN`, `WINCH CABLE`)

**Charge model:**
- [x] **(Recommended)** `PILLS`, `TAINTED CAN`, `ZIP-TIES` = single-use per match; `CROWBAR` = 1 action per Day (Strike `-35 HP` OR Intimidate 4s during Drop).
- [ ] All starting items reusable once per Day.

**`WINCH CABLE` raid behavior (preserving the 2-inmates-per-level cap):**
- [x] **(Recommended)** Single-use: Drop 1 ration/item to `LVL+1`, OR Raid `LVL-1` for a forced 1-for-1 floor swap with a random inmate above (preserves 2 inmates/level; disabled on `LVL 01`).
- [ ] Alternative: Raid steals 1 ration/item from `LVL-1` and returns to own level without swapping.

**`TAINTED CAN` poison scope & timing:**
- [x] **(Recommended)** Poisons the next single ration eaten from the descending platform; victim takes delayed `-30 HP` at Lockdown start.
- [ ] Alternative: Poisons all remaining rations on the descending platform for that round.

> Notes / Override: 

---

## Q3 — Smuggler & `CONTRABAND TRAY` Balance (Preventing Day-1 Instant Win)
*(Formerly `BIO-CASE`: now a sealed luxury/contraband dish riding the descending ration slab — inspired by the untouched dish / "The Message", same Smuggler gameplay mechanic.)*

- [x] **(Recommended)** `CONTRABAND TRAY` spawns every round (cracking takes 1 click during 8s Drop -> `+25 HP` Medkit/Bandage + `+1 Ration` + broadcast `CONTRABAND TRAY BREACHED ON LVL X`). Smuggler wins if the tray reaches the bottom untouched **twice in a match** OR once on **Day 3+**. If the Smuggler dies, the tray becomes bonus loot only.
- [ ] `CONTRABAND TRAY` only starts spawning on Day 2 (1 untouched bottom arrival wins).
- [ ] Strict brief: 1 untouched bottom arrival on any day (including Day 1) wins immediately.

> Notes / Override: 

---

## Q4 — Panic Meter Triggers & Hallucination Cues
- [x] **(Recommended)** Panic increases on Weight-Sensor alarms (`+15`), being struck/zip-tied (`+25`), Hunger `< 25` (`+15/day`), or Solo Cell (`+10/day`). At `PANIC >= 65`, subtle CRT static/scanline distortion signals active hallucinations (1–2 spoofed red alarm blips or phantom garbled intercom lines per round).
- [ ] Lighter Panic: visual/audio static distortion only (no fake intercom/alarm blips).

> Notes / Override: 

---

## Q5 — `CCTV PEEK` Limits, Tally Light & Dead Inmate Mode

**`CCTV PEEK` charges & visibility:**
- [x] **(Recommended)** 1 CCTV Peek (3s) per Drop phase, max 3 battery charges per match; watched level sees a blinking red `REC` tally light.
- [ ] Silent CCTV (no `REC` tally light on watched level).

**Dead inmate mode:**
- [x] **(Recommended)** Dead inmates enter read-only Spectator Mode (view all levels + dead-only comms, muted from live intercoms).
- [ ] Dead inmates watch shaft radar only (no CCTV/dead chat).

> Notes / Override: 

---

## Q6 — Bootstrap Cadence & Repo Settings

**Implementation handoff:**
- [x] **(Recommended)** Once signed off: generate `specs/DESIGN_SPEC.md` first, then build the complete working Next.js + Convex MVP in one pass.
- [ ] Generate `specs/DESIGN_SPEC.md` + bare scaffold first, then split implementation across teammates via roadmap tracks.

**GitHub repository visibility:**
- [x] Keep GitHub repo **private** (invite teammates via **Settings → Collaborators**).
- [ ] Make GitHub repo **public**.

> Notes / Override: 

---

## Team Sign-Off Checklist
- [x] `@mcig` — reviewed & approved
- [x] `@Canggur` — reviewed & approved
