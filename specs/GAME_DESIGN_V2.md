> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# GAME DESIGN V2 — The Dead Lift

> Authoritative V2 gameplay, pacing, condition, protocol, scoring, and visuals-integration spec for **The Dead Lift** (`GAME_TITLE` in `src/config/game.ts`).
> Builds on `specs/DESIGN_SPEC.md`, `specs/PLAYTEST_FEEDBACK_01.md`, and `DEC-001`–`DEC-009` (no breaking changes to locked theme/visual separation).
> **Status:** Proposal pending team sign-off. Do not mutate `src/**` or `convex/**` until approved.

---

## 1. Core Fun Diagnosis & 5 Design Pillars

### Playtest #01 & MVP Balance Friction
| Friction Point | Root Cause in Current MVP | V2 Fix |
| --- | --- | --- |
| **Lower-floor helplessness** | When `rationsRemaining === 0` and the `CONTRABAND TRAY` is breached, bottom floors sit through an `8s` stop + `25s` Lockdown with zero positive plays. | **`4.0s` Fast-Pass Scavenge Window** (`SCRAPE TRAY`, `+10 HUNGER`, `+8 PANIC`, 1 scrap/floor) + **free `PASS RATION DOWN`** + `WINCH CABLE` **`SNAG`** raid on hoarders above. |
| **Fast starvation / wasted top-floor food** | Starting at `70 HUNGER` caps Day 1 eating at `100` (wasting `10`), while unlucky bottom spawns lose `35 HP` on Day 2/3 straight to death. | Start at **`65 HUNGER`** (less waste, immediate `<35` warning after Day 1 skip) + **`30 HP`** starvation tick (longer `BLEEDING <30 HP` climax on Day 4, lethal Day 5) + **No Back-to-Back Bottom Floor** reshuffle guard. |
| **Dead Lockdown downtime** | Flat `25s` Lockdown with no skip; 4 of 5 starting items are single-use, leaving Day 3–5 players idle once spent. | **`READY / SEAL HATCH` skip** (`1.5s` hatch lock once all alive humans ready up), **`2` uses** on `PILLS` & `ZIP-TIES`, free `PASS RATION DOWN` diplomacy action, and **`4.0s`** empty-slab fast-pass. |
| **Smuggler counterplay & pacing swings** | `1x` intact delivery on Day 3+ can abruptly end the game with little social buildup; `INMATE`s have no strong reason to suspect a cellmate or coordinate breaches. | Lock Smuggler win at **`2` intact deliveries** (with `10–12p` late-floor exception), add **`+20 PANIC` + floor alarm** on breach (hot potato: who takes the heat?), and reveal **`SMUGGLER PROGRESS: 1/2`** pit-wide. |
| **Low replayability & flat post-match** | Every Day plays identically; surviving on Day 5 yields no rank, contract goal, or grindhouse role identity beyond `ALIVE` / death reason. | **Daily Pit Protocols** (Day 2–5), **Secret Per-Inmate Contracts**, **`S`–`F` Rank Scoring**, and **13 *L4D2*-style Dossier Medals**. |

### 5 Design Pillars
1. **Zero Dead Floors:** Every concrete cell (`LVL 01` to `LVL N`) always has a contested button to press, a risk to manage, or a bluff to sell—even over an empty steel Slab.
2. **Desperation Creates Drama, Not Soft-Locks:** Low spawns hurt, bleed, and spike panic, but anti-repeat reshuffling, `SCRAPE TRAY`, `PASS RATION DOWN`, and `WINCH CABLE` keep hope (and betrayal) alive until Day 5.
3. **Every Click Leaves Fingerprints:** Hoarding, breaching, hitting with a Crowbar, poisoning food, and peering through CCTV all emit noise, panic, alarms, or tally lights—fueling real social deduction across `ABOVE` / `CELL` / `BELOW` intercoms.
4. **Escalating Pit Volatility:** Day 1 teaches the clean core loop; Days 2–5 stack prison-authentic **Pit Protocols** that flip power hierarchies and force alliances to adapt.
5. **Stories Worth Screenshotting:** Every match ends with an unambiguous verdict, rank grade (`S`–`F`), stat strip, and brutal grindhouse medal summarizing *how* you survived (or died).

---

## 2. Timings, Pacing & Floor/Cell Stay Duration

### Phase & Action Timing Table
| Phase / Timer | Current MVP | Proposed V2 | Behavior & Urgency Beat |
| --- | --- | --- | --- |
| **`CHAPTER_CARD`** | `3500 ms` | **`4000 ms`** | Shows `DAY 0X // CONCRETE PIT`, `ALIVE X/N`, your floor `LVL XX`, **Active Pit Protocol**, and daily `CROWBAR` reset (reset stays at `PURGE → CHAPTER_CARD`). |
| **`DROP` (Full / Active)** | `8000 ms` | **`8000 ms`** | Applies when `rationsRemaining > 0` OR `contrabandIntact === true`. Color shifts: `#B8C94A` (`>4s`) → `#D4A72C` (`2–4s`) → `#C62828` strobe (`<2s`). |
| **`DROP` (Empty Fast-Pass)** | `8000 ms` | **`4000 ms`** | Applies when `rationsRemaining === 0 && !contrabandIntact`. Displays **`FAST PASS // SCRAPE ONLY`** dashed bar so cellmates contest 1 scrap instead of staring at dead air. |
| **`BOT_REACTION_GRACE`** | `1800 ms`* | **`1800 ms`** | Exported to `GAME_CONFIG`. Bots sharing the human's floor pause before Slab actions so humans get first-click agency. *(Currently hardcoded in engine.)* |
| **`LOCKDOWN`** | `25000 ms` | **`25000 ms`** + **Ready-Skip** | Preserves intercom scheming time. Add **`READY / SEAL HATCH`** toggle; once **all alive humans** click Ready, start **`1500 ms`** hatch-clank countdown straight to `PURGE`. |
| **`PURGE`** | `5000 ms` | **`5000 ms`** | Gas Blackout siren, `-35 HUNGER`, starvation/lingering-poison ticks, reshuffle strobe. |
| **`CCTV_DURATION`** | `3000 ms` | **`3500 ms`** | Extra half-second to read cellmate state & Slab tray fill; still expires instantly when Slab advances floors or exits `DROP`. |
| **`CROWBAR_INTIMIDATE`** | `4000 ms` | **`4000 ms`** | Blocks cellmate **Slab actions only** (`TAKE`, `HOARD`, `CRACK`, `SCRAPE`). |
| **`ZIP_TIES` (Drop / Lockdown)** | `8000 ms` / N/A | **`8000 ms` / `10000 ms`** | Full Drop stop block during `DROP`; `10s` total action lock when fired during `LOCKDOWN`. |
| **`READY_SKIP_COUNTDOWN`** | N/A | **`1500 ms`** | Dramatic clank warning before early exit from `LOCKDOWN` → `PURGE`. |

### Target Match Length Check (Days 1–5)
- **8 Inmates (`4→4→3→3→2` floors, 16 stops):**
  - *All trays intact (worst case):* `5 × (4 + 25 + 5) + 16 × 8` = **`298s` (~5m 00s)**.
  - *Typical (1 empty fast-pass/day):* **`~278s` (~4m 38s)**; **`~3m 45s`** with average Ready-Skips.
- **12 Inmates (`6→6→5→4→3` floors, 24 stops):**
  - *All trays intact:* `170 + 192` = **`362s` (~6m 02s)**.
  - *Typical (8 empty fast-pass stops):* **`~330s` (~5m 30s)**.
- **Result:** Lands squarely in the **`5–7 min`** target window (including lobby/dossier wrap-up) while slicing dead downtime in half.

### Recommended Floor / Cell Stay Duration: **1-Day Reshuffle + 3 Guardrails**
Verdict: **Keep 1-Day Gas Blackout Reshuffle as the baseline** (do *not* adopt rigid 2-day film-style stays).
- *Why reject pure 2-day stays:* In a 5-day web match, 2 consecutive forced days on `LVL N` causes `0` rations → `0 HUNGER` → early snowball tilt and quit risk.
- *Why upgrade pure random reshuffle:* Pure RNG occasionally drops the same player at the bottom twice in a row while robbing cellmates of revenge arcs.

**V2 Reshuffle Rules (executed at `PURGE → CHAPTER_CARD`):**
1. **No Back-to-Back Bottom (`totalFloors >= 3`):** Inmates on `LVL N` today are excluded from `LVL N` tomorrow unless no eligible inmates remain.
2. **No Back-to-Back Crown (`totalFloors >= 3`):** Inmates on `LVL 01` today cannot roll `LVL 01` consecutively, guaranteeing top-floor power rotates.
3. **Warden Weight Penalty:** Inmates who triggered a `HOARD` Weight-Sensor Alarm or breached a `CONTRABAND TRAY` today take a **soft downward bias** (placed into the lower-half pool before randomizing, still respecting Rule #1). *The pit punishes excess weight—turning hoarding into a calculated hedge.*
4. **Occasional Multi-Day Dread (`BUNK LOCK` Protocol, Day 3+ only):** Multi-day psychological tension returns as a **special Day 3–5 Pit Protocol** (never Day 2, never back-to-back) that skips reshuffling for one night so you wake up across from the cellmate you just betrayed.

---

## 3. Character Condition & Vitals System

### Core Vital Numbers (`DEC-004` Refined)
- **Start:** `100 HP` (`MAX_HP: 100`, `MAX_TEMP_HP: 115`), **`65 HUNGER`** (`MAX_HUNGER: 100`), `0 PANIC` (`MAX_PANIC: 100`).
- **Drain & Recovery:** `PURGE` drains **`-35 HUNGER`**; `TAKE RATION` / `EAT POCKET RATION` restores **`+40 HUNGER`**; `SCRAPE TRAY` (empty Slab) restores **`+10 HUNGER`** and adds **`+8 PANIC`**; `STARVATION` (`HUNGER === 0` at `PURGE`) deals **`-30 HP`**; `HUNGER < 25` at `PURGE` adds **`+12 PANIC`**.

### 5-Day Starvation Curve (Bottom-Floor Stress Test)
| Scenario | Day 1 End | Day 2 End | Day 3 End | Day 4 End | Day 5 End |
| --- | --- | --- | --- | --- | --- |
| **Zero food, zero scrapes** | `30 HGR` (`HUNGRY`) / `100 HP` / `0 P` | `0 HGR` / `70 HP` / `12 P` | `0 HGR` / `40 HP` / `24 P` | `0 HGR` / **`10 HP` (`BLEEDING`)** / `36 P` | **DEAD (`0 HP`)** |
| **Zero food, wins `SCRAPE` daily** | `40 HGR` / `100 HP` / `8 P` | `15 HGR` (`HUNGRY`) / `100 HP` / `28 P` | `0 HGR` / `70 HP` / `48 P` (`SHAKEN`) | `0 HGR` / `40 HP` / `68 P` (`PARANOID`) | `0 HGR` / **`10 HP` (`BLEEDING`)** / `88 P` |
| **Eats 1 ration on Day 1 only** | `65 HGR` / `100 HP` / `0 P` | `30 HGR` (`HUNGRY`) / `100 HP` / `0 P` | `0 HGR` / `70 HP` / `12 P` | `0 HGR` / `40 HP` / `24 P` | `0 HGR` / `10 HP` / `36 P` |

*Takeaway:* Every single ration now matters. Skipping even Day 1 drops you straight into the amber `HUNGRY` pulse; fighting over empty-slab scraps legitimately buys a 1-day HP lifeline while pushing you straight into `SHAKEN`/`PARANOID` by Days 3–4; reaching Day 4 starved puts you in dramatic *L4D2* `BLEEDING` crisis before Day 5 finishes you.

### Complete Threshold & Condition States
| Condition | Trigger | Gameplay Effect | HUD / Audio Cue |
| --- | --- | --- | --- |
| **`WELL-FED`** | `HUNGER >= 70` | **`-10 PANIC`** composure calm at `PURGE` start. | Steady `#B8C94A` status pip on vital bar. |
| **`STEADY`** | `HUNGER 35–69` | Baseline; no buff or penalty. | Standard `#E4E0D3` telemetry. |
| **`HUNGRY`** | `HUNGER 1–34` | Warning tier; no direct HP damage yet (`HUNGER < 25` adds `+12 PANIC` at `PURGE`). | Amber pulsing edge vignette (`.pit-hunger-warn`). |
| **`STARVING`** | `HUNGER === 0` | At `PURGE`: **`-30 HP`** (+ **`+12 PANIC`** from `< 25` threshold). | Harsh amber-red border pulse + `STARVING` tag. |
| **`BLEEDING`** | `HP < 30` | Critical state (never locks out player actions). | Desaturation + pulsing `#C62828` bleed-out border + heartbeat ramp. |
| **`SHAKEN`** | `PANIC 35–64` | Warning tier; **no spoofed events yet**. | Mild CRT scanlines (`.pit-panic-crt-mild`) + low hum. |
| **`PARANOID`** | `PANIC >= 65` | `1–2` spoofed red alarm blips or phantom garbled intercom lines/round (`visibleOnlyTo` target; **never** hijacks player inputs). | Strong CRT static (`.pit-panic-crt`) + micro chromatic glint. |
| **`POISONED`** | Consumed laced ration (`TAINTED CAN`) | Pending silently until `LOCKDOWN` start → **`-30 HP` + `+20 PANIC`**, then sets **lingering `POISONED`** (`-10 HP` at next `PURGE` unless cured by `PILLS`). | Sickly ochre badge (`POISONED`) + cracked-tin silhouette. |
| **`RESTRAINED`** | Hit by `ZIP-TIES` | Blocks **all** Slab, Scrape, Pocket-Eat, and Item actions (`8s` Drop or `10s` Lockdown); `+20 PANIC`. | Crossed nylon zip-tie overlay + lockout countdown. |
| **`INTIMIDATED`** | Hit by `CROWBAR` during `DROP` | Blocks **Slab actions only** (`TAKE`, `HOARD`, `CRACK`, `SCRAPE`) for `4.0s`; victim can still pop `PILLS` or eat a pocket ration. | Crowbar shadow bracket over Slab buttons + `4.0s` drain. |

### Panic Triggers Table (`DEC-007` Expanded)
- Weight-Sensor `HOARD` Alarm: **`+15 PANIC`** pit-wide (`+20` under `SENSOR OVERDRIVE`).
- Breaching `CONTRABAND TRAY`: **`+20 PANIC`** to breacher, **`+10 PANIC`** to cellmate.
- Attacking (`CROWBAR STRIKE`): **`+10 PANIC`** to attacker, **`+20 PANIC`** to victim.
- `ZIP-TIES` / `WINCH CABLE` Swap: **`+20 PANIC`** to zip-tied victim; **`+15 PANIC`** to both swapped inmates.
- `SCRAPE TRAY` on empty Slab: **`+8 PANIC`** to scraper.
- Low Hunger (`HUNGER < 25` at `PURGE`): **`+12 PANIC`** (fires for both severe `HUNGRY` and `STARVING`).
- `SOLO CELL` at `PURGE`: **`+8 PANIC`** (reduced from `+10`).

### Solo Cell Balance (`odd aliveCount`)
- **Zero competition** for rations, scraps, or the `CONTRABAND TRAY`.
- **`PANIC_SOLO_GAIN` reduced to `8`** (down from `10`).
- **Shaft Focus Passive:** While assigned `SOLO CELL`, the day's `1` `CCTV PEEK` **costs `0` battery charges** (still max `1 / Drop`), turning quiet isolation into a scouting advantage since `CROWBAR` / `ZIP-TIES` have no cellmate target.

### Lower-Floor Agency & Counterplay Summary
1. **`SCRAPE TRAY` (Core Action, Free):** Available during the `4.0s` empty-Slab fast-pass (`rationsRemaining === 0 && !contrabandIntact`). **First click per floor wins** `+10 HUNGER` and `+8 PANIC` (second cellmate gets `PICKED CLEAN`). *Optional micro-synergy:* holding an unspent `CROWBAR` boosts scrape to `+15 HUNGER` (prying stuck residue from the grate).
2. **`PASS RATION DOWN` (Core Action, Free):** Available during `LOCKDOWN` on `LVL 01..N-1` when `pocketRations > 0`. Sends `1` pocket ration down to a random alive inmate on `LVL+1`, **consuming `0` item charges**, soothing sender **`-15 PANIC`**, and earning **`+100` Dossier points**. Makes `BELOW` shaft intercom begging real!
3. **Quick Shaft Radio Pings (Zero-Typing Diplomacy):** `3` compact 1-tap buttons beside the waiting intercom (`MERCY`, `STOP HOARDING`, `SMUGGLER?`) so players negotiate fast inside `8s` stops.
4. **Hoarder Counter-Raid (`WINCH CABLE: SNAG`):** Lower floors can steal a pocket ration straight from `LVL-1` during `LOCKDOWN` instead of just praying for reshuffle luck.

---

## 4. Rules, Roles, Items & Escalating Daily Pit Modifiers

### Core Slab & Lockdown Actions
| Action | Phase | Availability | Effect & Risk |
| --- | --- | --- | --- |
| **`TAKE RATION`** | `DROP` | `rationsRemaining > 0` | Silent `+40 HUNGER` (flags `poisonedPending` if top ration is laced). |
| **`HOARD EXTRA`** | `DROP` | `rationsRemaining > 0` | `+1` Pocket Ration. Triggers pit-wide **Weight-Sensor Alarm (`LVL X`)**, **`-10 HP`** oxygen drop to **both** inmates on `LVL X`, **`+15 PANIC`** pit-wide, and Warden Weight Penalty. |
| **`CRACK CONTRABAND TRAY`** | `DROP` | `contrabandIntact` | **`+25 HP`** + **`+1` Pocket Ration**. Broadcasts `CONTRABAND TRAY BREACHED ON LVL X` (floor only, 2 suspects), **`+20 PANIC`** to breacher (`+10` cellmate), Warden Weight Penalty. |
| **`SCRAPE TRAY`** | `DROP` (empty) | `0` rations & tray breached (`1 / floor`) | **`+10 HUNGER`** + **`+8 PANIC`** (optional synergy: `+15 HUNGER` if holding unused `CROWBAR` charge). First click wins. |
| **`EAT POCKET RATION`** | `DROP` or `LOCKDOWN` | `pocketRations > 0` | Silent `+40 HUNGER`. *(Keep accessible during Slab lock per Playtest #01.)* |
| **`PASS RATION DOWN`** | `LOCKDOWN` | `pocketRations > 0`, `floor < totalFloors` | Free transfer of `1` pocket ration to `LVL+1`, sender **`-15 PANIC`**, `+100` score. |
| **`CCTV PEEK`** | `DROP` | `1 / Drop`, `3 / match` | `3.5s` grainy security feed of active Slab floor; lights blinking red **`REC`** tally on watched cell. Free on `SOLO CELL` days. |

### Rebalanced 5 Starting Items (`DEC-005` V2)
| Item | Charges | Current MVP | Proposed V2 Effect | Counterplay Role |
| --- | --- | --- | --- | --- |
| **`CROWBAR`** | **`1 / DAY`** *(reset at `PURGE → CHAPTER_CARD`)* | Strike `-35 HP` OR Intimidate `4s`. No attacker cost. | **Strike:** **`-30 HP`**, `+20 PANIC` victim, **`+10 PANIC` attacker**, broadcasts `STRUGGLE ON LVL X`. **Intimidate:** `4.0s` Slab action block. | Daily enforcement & Smuggler suppression; self-panic keeps constant violence risky. |
| **`PILLS`** | **`2 USES`** *(up from `1`)* | Panic → `0`, `+15 HP` (max `115`). | **`-45 PANIC`**, **`+15 HP`** (capped at `115` temp HP), **cures `POISONED` (pending or lingering)**. | Hard counter to `TAINTED CAN` & late-match hallucination spirals. |
| **`TAINTED CAN`** | **`1 USE`** | Next Slab ration deals `-30 HP` at Lockdown. | Secretly laces next ration (`rationsRemaining > 0`): at `LOCKDOWN` deals **`-30 HP` + `+20 PANIC`**, then applies **lingering `POISONED` (`-10 HP` at next `PURGE`)** unless cured by `PILLS`. | Asymmetric assassination & paranoia generator (private `[LACED]` pip only to user). |
| **`ZIP-TIES`** | **`2 USES`** *(up from `1`)* | `8s` Slab stop lock only. | Usable in **`DROP`** (`8.0s` Slab lock) **OR `LOCKDOWN`** (`10.0s` full action block—stops strikes, swaps, & passing). `+20 PANIC` to victim. | Clean control counter to `CROWBAR`, hoarders, and Smugglers protecting trays. |
| **`WINCH CABLE`** | **`1 USE`** | Drop ration to `LVL+1` OR Swap `LVL-1` (dead on `LVL 01`). | **`LVL 02+` (`LOCKDOWN`):** Choose **`FORCE SWAP UP`** (`1`-for-`1` with `LVL-1`, `+15 PANIC` both, broadcasts `SHAFT BREACH: LVL X↔Y`) **OR `SNAG RATION`** (steal `1` pocket ration from `LVL-1`; refunds charge if none held). **`LVL 01`:** **`HOIST LOCK`** (shields floor from raids/swaps today). | Pure power play once `PASS RATION DOWN` is free; zero dead floor states. |

### `CONTRABAND TRAY` & Smuggler Tension (`DEC-006` V2)
- Spawns **sealed** every Day alongside rations (`SMUGGLER` identity stays isolated strictly to that player until `ENDED`).
- **Win Threshold:** **`2` intact deliveries** arriving at `LVL N` while the Smuggler is **alive** (even on Day 3+ — *removes cheap single-drop Day 3 instant wins!*).
  - *Large-Lobby Scaling (`10–12` players, `totalFloors >= 5`):* **`2` intact deliveries** anywhere while alive, **OR `1` intact delivery** if the Smuggler personally stands on `LVL N` when the untouched tray arrives.
- **Pit-Wide Pressure:** After delivery #1, top HUD and Cross-Section lock to pulsing amber/red: **`SMUGGLER PROGRESS: 1/2 — CRACK THE TRAY`**, driving Day 2–5 accusations, `CCTV PEEK` traps, and `CROWBAR` standoffs.
- **Hot-Potato Dilemma:** Every `INMATE` wants the tray cracked to stop the Smuggler, yet cracking it flags **your floor** (`BREACHED ON LVL X`), inflicts **`+20 PANIC`**, and adds a Warden Weight Penalty—so cellmates bluff and coerce each other into taking the blame.
- **Dead Smuggler:** Tray remains crackable as bonus loot (`+25 HP`, `+1` pocket ration, alarm cost); Smuggler cannot win while dead.

### Escalating Daily Pit Protocols (Day 2–5)
> **Rule:** Day 1 is always **`STANDARD LIFT`** (clean onboarding). Days 2–5 roll **1** protocol randomly without back-to-back repeats, announced in full on the `4.0s` `CHAPTER_CARD`. All copy is pure concrete-prison lore (`DEC-001`).

| Protocol | Eligible Days | Mechanical Rule | Strategic Impact |
| --- | --- | --- | --- |
| **`STANDARD LIFT`** | Day 1 (always) | Default ruleset. | Clean onboarding of Slab, alarm, and intercom loop. |
| **`RATION CUT`** | Day 2–5 | `-1` ration on The Slab today (min `1`). | Forces bottom-floor `SCRAPE` fights and `HOARD` friction. |
| **`INTERCOM STATIC`** | Day 2–5 | `ABOVE`/`BELOW` shaft intercom corrupts ~35% of chars (or caps `28` chars); `CELL [LOCAL]` stays clear. | Paranoia spikes; Smugglers slip trays past blind floors. |
| **`SENSOR OVERDRIVE`** | Day 2–5 | `HOARD` oxygen drop rises to **`-15 HP`**; alarm panic rises to **`+20 PANIC`** pit-wide. | Brutal punishment for greed; rewards discipline or baiting rivals. |
| **`EMERGENCY MED-DROP`** | Day 2–5 | `+1` bonus ration on Slab (cap `aliveCount`) and all alive inmates heal **`+10 HP`** on Chapter Card. | Prevents premature wipes and fuels a feeding frenzy before Day 5. |
| **`INVERTED LIFT`** | **Day 3–5 only** | Slab ascends **bottom-to-top (`LVL N → LVL 01`)**. `PASS RATION DOWN` flips upward to `LVL-1` for the day so lower floors can share with upper floors. | Total hierarchy reversal; `LVL 01` tyrants suddenly beg for scraps. |
| **`BUNK LOCK`** | **Day 3–5 only** | Skip reshuffle tonight—surviving pairs wake in the exact same cells (solo orphan collapses upward). | Weaponizes grudges from yesterday's Crowbar hits or hoards. |

---

## 5. Win Conditions & Layered Objectives

### Primary Win Conditions
| Winner Type | Trigger | Outcome |
| --- | --- | --- |
| **`SMUGGLER`** | `smugglerDeliveries >= required` (`2`, or `1` if `10–12p` & Smuggler on `LVL N`) while Smuggler is **alive**. Resolves at `LOCKDOWN` start when intact tray lands. | Immediate solo heist victory. All other inmates lose primary objective (still ranked by Dossier score). |
| **`LAST_ALIVE`** | Exactly `1` inmate alive after any `PURGE` (prioritize over `SURVIVORS` on Day 5). | Immediate solo survival victory (`+400` bonus). |
| **`SURVIVORS`** | `>= 2` inmates alive after Day 5 `PURGE` (without Smuggler heist). | Co-victory for surviving **`INMATE`s**; a surviving `SMUGGLER` who failed delivery does **not** earn winner bonus. |

### Dossier Ranking Tie-Breakers (Post-Match Order)
1. **Primary Win Flag** (Winner > Non-Winner Alive > Dead)
2. **Total Dossier Score** (highest)
3. **Final Condition** (`hp + hunger`, highest)
4. **Days Survived** (highest), then **Final `PANIC`** (lowest)
5. **Hoards Triggered** (lowest — discipline tie-break)

### Optional Secret Per-Inmate Contracts (Replayability Layer — Phase 4B Toggle)
Every `INMATE` draws `1` private Contract at match start (hidden from others until `ENDED`). **`SMUGGLER`** receives no extra contract (their heist *is* their agenda). Contracts never end the match early; completion awards **`+200` Dossier Points**.

| Contract | Completion Criteria | Playstyle Hook |
| --- | --- | --- |
| **`WITNESS`** | Complete `2` live `CCTV PEEK` scans (at least `1` while a ration/tray action occurs on watched floor). | Rewards observant scouts. |
| **`CLEAN HANDS`** | Finish **alive** with `0` Crowbar Strikes, `0` Tainted Cans, and `0` Hoard Alarms. | High-tension pacifist flex. |
| **`BREADLINE`** | Send `1+` `PASS RATION DOWN` and survive at least `1` more `PURGE` (or reach Day 5). | Turns upper floors altruistic. |
| **`GRAVE ROBBER`** | Hold `2+` Pocket Rations simultaneously **OR** breach `1` `CONTRABAND TRAY`. | Greed tension against Smuggler/cellmates. |
| **`ENFORCER`** | Land `2` control actions (`CROWBAR`, `ZIP-TIES`, or `WINCH CABLE` swap/snag). | Rewards aggressive table control. |
| **`BOTTOM DOG`** | End any Day on `LVL N` and finish the match **alive**. | Makes early bad spawns a pride badge. |

---

## 6. Scoring System & *L4D2*-Style Post-Match Dossier Awards

### Exact Point Formula (Transparent, Auditable)
| Category | Event / Stat | Points | Cap / Notes |
| --- | --- | --- | --- |
| **Survival** | Each Day survived | `+100` | Max `+500` (`+100` per skipped remaining day if `SMUGGLER` wins early). |
| | Primary Win Bonus | `+250` (`+400` `LAST_ALIVE` / `+600` `SMUGGLER`) | Failed `SMUGGLER` gets `+0` win bonus (`+150` per intact delivery instead). |
| | Final `HP` / `HUNGER` (alive only) | `+3 / HP`, `+2 / HUNGER` | Max `+300 HP` + `+200 HGR` (temp HP capped at `100` for score). |
| **Economy** | `PASS RATION DOWN` | `+100` | Max `+300` counted. |
| | `CONTRABAND TRAY` Breached | `+75` | `INMATE`s only. |
| | `SCRAPE TRAY` (empty Slab grit) | `+40` | Max `3` counted (`+120`). |
| | `HOARD` Weight-Sensor Alarm | `-25` | Slight discipline tax per alarm triggered. |
| **Control / Combat** | `CROWBAR STRIKE` | `+60` (`+150` if lethal) | Replaces `+60` on killing blow. |
| | `INTIMIDATE` / `ZIP-TIES` block | `+35` | Awarded when target fails/misses a live action or loses Slab access. |
| | `WINCH CABLE` swap or `SNAG` | `+90` | Successful raid/swap only. |
| | `TAINTED CAN` hit | `+80` (`+150` if lethal) | Counts on `LOCKDOWN` trigger (or `PURGE` lingering kill). |
| **Intel & Grit** | `CCTV PEEK` live scan | `+50` (`+125` if live breach/alarm witnessed) | Non-stacking per peek. |
| | `CLEAR MIND` (alive, `PANIC < 35`) | `+100` | Rewards composure/smart `PILLS` use. |
| **Objective** | Secret Contract Completed | `+200` | `INMATE`s only (when Contracts enabled). |

### Rank Grades (`S`–`F`)
| Grade | Score Threshold | Stamp Color | Label |
| --- | --- | --- | --- |
| **`S`** | `>= 1,500` | `#B8C94A` | `PIT LEGEND` |
| **`A`** | `1,200–1,499` | `#B8C94A` | `HARDENED` |
| **`B`** | `950–1,199` | `#E4E0D3` | `MADE THE CUT` |
| **`C`** | `650–949` | `#E4E0D3` | `SCRAPED BY` |
| **`D`** | `350–649` | `#D4A72C` | `SHORT TIMER` |
| **`F`** | `< 350` | `#C62828` | `CHUTE BAIT` |

### *L4D2*-Style Post-Match Dossier Medals (Priority Order, 1 Primary Badge per Inmate)
| Priority | Medal Title | Unlock Condition |
| --- | --- | --- |
| 1 | **`SILENT SMUGGLER`** | Won solo via `SMUGGLER` intact deliveries. |
| 2 | **`LAST BREATH`** | Won `LAST_ALIVE`, **or** survived Day 5 at `HP <= 15`. |
| 3 | **`TOP-FLOOR TYRANT`** | Spent `>= 2` days on `LVL 01` AND triggered `>= 2` Hoards or Crowbar/Zip-Tie actions. |
| 4 | **`THE SAINT`** | `>= 2` `PASS RATION DOWN` (or `>= 1` with `0` attacks & `0` hoards). |
| 5 | **`BLACK-BOX CHEF`** | Damaged or killed an inmate with `TAINTED CAN`. |
| 6 | **`BLOOD CROWBAR`** | Highest total damage dealt (`>= 60`) or `1+` Crowbar elimination. |
| 7 | **`GHOST IN THE SHAFT`** | `>= 2` `CCTV PEEK` scans (1+ alarm/breach caught) AND `>= 1` `WINCH CABLE` raid/swap. |
| 8 | **`TRAY BREAKER`** | Breached `>= 1` `CONTRABAND TRAY` (priority bump if `>= 2`). |
| 9 | **`GUTTER RAT`** | Triggered `>= 2` `SCRAPE TRAY` scraps and survived past Day 3. |
| 10 | **`IRON NERVES`** | Survived Day 5 with `peakPanic < 35` (or final `PANIC < 20`). |
| 11 | **`DEAD WEIGHT`** | Most `HOARD` alarms triggered while dying before Day 5. |
| 12 | **`FIRST DOWN`** | First inmate eliminated in the match. |
| 13 | **`CELLMATE'S SHADOW`** | Default fallback medal when no specialty condition matches. |

*Dossier row readout:* `[GRADE] CALLSIGN · ROLE · MEDAL · Full-wrap Status/Cause · DAY | DMG | SHR | HRD | CCTV | SCR · SCORE` (no ellipsis truncation per Playtest #01).

---

## 7. Config Delta (`src/config/game.ts`)

| Parameter | Current MVP | Proposed V2 | Why |
| --- | --- | --- | --- |
| `CHAPTER_CARD_MS` | `3500` | `4000` | Time to read Active Pit Protocol + floor assignment. |
| `DROP_FLOOR_MS` | `8000` | `8000` | Proven human readability; unchanged for active floors. |
| `DROP_EMPTY_FLOOR_MS` *(new)* | *(none; `8000`)* | `4000` | Fast-pass `SCRAPE TRAY` window eliminates dead stops. |
| `BOT_REACTION_GRACE_MS` *(export)* | `1800` *(engine literal)* | `1800` | Centralizes Track A fix inside shared config. |
| `LOCKDOWN_READY_SKIP_MS` *(new)* | *(none)* | `1500` | Countdown after all alive humans click `READY`. |
| `ZIP_TIES_LOCKDOWN_MS` *(new)* | *(none)* | `10000` | Lockdown control duration for `ZIP-TIES`. |
| `CCTV_DURATION_MS` | `3000` | `3500` | Extra frame time to inspect cellmate + tray state. |
| `START_HUNGER` | `70` | `65` | Less Day 1 cap waste; Day 1 skip triggers `<35` warning. |
| `STARVATION_HP_DAMAGE` | `35` | `30` | Creates Day 4 `BLEEDING` crisis instead of abrupt death. |
| `SCRAPE_HUNGER_GAIN` *(new)* | *(none)* | `10` | Empty-Slab lifeline (`+15` optional w/ unused `CROWBAR`). |
| `SCRAPE_PANIC_GAIN` *(new)* | *(none)* | `8` | Desperation cost keeps rations `4×` superior. |
| `PASS_RATION_PANIC_RELIEF` *(new)* | *(none)* | `15` | Rewards free downward sharing & intercom mercy. |
| `WELL_FED_THRESHOLD` / `CALM` *(new)* | *(none)* | `70` / `10` | `-10 PANIC` at `PURGE` for maintaining nourishment. |
| `CROWBAR_DAMAGE` | `35` | `30` | Prevents 2-hit burst kills; balances daily charge. |
| `CROWBAR_ATTACKER_PANIC` *(new)* | `0` | `10` | Adds psychological cost to repeated violence. |
| `PILLS_USES` *(new)* | `1` *(implicit)* | `2` | Makes `PILLS` viable past Day 1 + antidote utility. |
| `PILLS_PANIC_RELIEF` *(new)* | *(full reset)* | `45` | Balanced across `2` charges instead of `2×` full resets. |
| `TAINTED_CAN_DOT_DAMAGE` *(new)* | `0` | `10` | Lingering `POISONED` tick at `PURGE` unless cured. |
| `ZIP_TIES_USES` *(new)* | `1` *(implicit)* | `2` | Lifts `ZIP-TIES` to compete with daily `CROWBAR`. |
| `CONTRA_BREACH_PANIC` *(new)* | `0` | `20` | Hot-potato risk on cracking tray (`+10` cellmate). |
| `SMUGGLER_LATE_DAY_THRESHOLD` | `3` | *(remove / replace)* | Stops cheap 1-drop Day 3 wins; use `2` deliveries (`1` if `10–12p` & Smuggler on `LVL N`). |
| `PANIC_ATTACK_GAIN` | `25` | `20` | Smoother curve alongside attacker/breach/scrape sources. |
| `PANIC_STARVE_GAIN` | `15` | `12` | Avoids instant `PARANOID` lock on Day 2 bottom. |
| `PANIC_SOLO_GAIN` | `10` | `8` | Balances zero cellmate weapon utility. |
| `SHAKEN_PANIC_THRESHOLD` *(new)* | `35` *(CSS only)* | `35` | Aligns code constant with Track B `.pit-panic-crt-mild`. |
| `HUNGER_WARN_THRESHOLD` *(new)* | `35` *(CSS only)* | `35` | Aligns code constant with Track B `.pit-hunger-warn`. |

**Compact Convex Schema Delta (for Track A once approved):**
- `rooms`: `activeProtocol` (literal union of 7 protocols), `slabDirection` (`"DOWN" | "UP"`), `scrapedFloor` (`number`), `hoistLockedFloor` (`optional number`), `readyPlayerIds` (`id("players")[]`).
- `players`: `poisonedLingering` (`boolean`), `weightPenalty` (`boolean`), `lockdownReady` (`boolean`), `contractId` (`optional string`), `contractCompleted` (`optional boolean`), `stats` object (`daysSurvived`, `damageDealt`, `rationsShared`, `hoardsTriggered`, `traysBreached`, `scrapsTaken`, `cctvScans`, `cctvCaughtLive`, `controlBlocks`, `winchPlays`, `poisonHits`, `kills`, `peakPanic`, `firstBloodVictim`, `bottomDays`, `topDays`, `deathOrder`).

---

## 8. Visual & HUD Integration Contract (Parallel Visuals Sync)

> Strict `DEC-001` compliance: wet-concrete surfaces (`#0C0D0B`, `#161814`), `1px solid #2C3028` hairlines, `#E4E0D3` / `#858479` bone ink, `#B8C94A` / `#D4A72C` / `#C62828` signal accents ONLY, `Anton`/`Oswald` + `IBM Plex Mono tabular-nums`. **Zero** purple/cyan/neon, glassmorphism, soft shadows, rounded SaaS cards, zombies, or biohazard glyphs.

- **Slab Visual Fill States (Center Stage + `PitCrossSection`):**
  - [ ] **`FULL`** (`rationsRemaining / rationsTotal > 0.6`): Heavy stacked steel trays & bowls silhouette; solid `#B8C94A` carriage rail.
  - [ ] **`PARTIAL`** (`1` .. `60%`): Half-depleted trays, displaced cutlery silhouettes, clear empty tray slots matching remaining count.
  - [ ] **`PICKED CLEAN`** (`0` remaining): Gouged bare steel plate, scrape marks, muted `#858479` frame + **`SCRAPE TRAY`** CTA highlight.
  - [ ] **`CONTRABAND TRAY` Attachable State:** `SEALED` (riveted dark-steel lockbox + `#D4A72C` stencil tag `SMUGGLER: X/2`), `BREACHED` (pried open empty lid + `#C62828` `BREACHED LVL XX` flash).
- **Inmate Condition Portraits & Vignettes:**
  - [ ] `STEADY` / `WELL-FED`: Upright bone-white stencil portrait; `WELL-FED` adds crisp `#B8C94A` status pip.
  - [ ] `HUNGRY` (`1–34`) / `STARVING` (`0`): Hollowed/hunched silhouette variant + amber `.pit-hunger-warn` edge pulse escalating to red-amber on `0`.
  - [ ] `BLEEDING` (`<30 HP`): Slumped portrait, dried-blood accents, viewport desaturation + pulsing `#C62828` perimeter bleed-out.
  - [ ] `SHAKEN` (`35–64`) / `PARANOID` (`>=65`): Progressive CRT scanline drift → heavy static + subtle `1px` bone/red split.
  - [ ] `POISONED`: Ochre status pill + cracked tin-can SVG icon *(strictly NO biohazard/virus symbols)*.
  - [ ] `RESTRAINED` / `INTIMIDATED`: Crossed nylon zip-tie overlay across portrait/controls (`8s`/`10s` drain); angled crowbar shadow bracket over Slab buttons (`4s` drain).
  - [ ] `DEAD`: Desaturated `ELIMINATED` X-stencil stamp + compact wrap-safe cause text.
- **Floor Depth & Protocol Atmosphere Cues:**
  - [ ] `LVL 01` (Top): Overhead grate fluorescent wash (subtle `#E4E0D3`/`#B8C94A` tint), cleaner concrete seams.
  - [ ] Mid Floors (`LVL 02..N-1`): Neutral `#0C0D0B` wet concrete, vertical winch guide cables, steel floor-hole rims.
  - [ ] Bottom Floor (`LVL N`): Crushed dark soot vignette, rusted drain-grate lines, crimson/amber emergency floor strips.
  - [ ] **`INVERTED LIFT` Mode:** Upward winch chevron indicators on shaft cables + `#D4A72C` caution stripe.
  - [ ] **`BUNK LOCK` Mode:** Heavy steel clamp glyph bridging cell dividers (indicates no reshuffle tonight).
  - [ ] **`REC` Tally Light:** Blinking `#C62828` circle + thin viewfinder corner brackets on watched cell header during `CCTV PEEK`.
- **Timer & Urgency Beats:**
  - [ ] `CHAPTER_CARD` (`4.0s`): Full-screen distressed card highlighting **Active Pit Protocol** banner, `DAY 0X // CONCRETE PIT`, `ALIVE X/N`, and your `LVL XX` stencil.
  - [ ] `DROP` bar: Monotonic color transition `#B8C94A` → `#D4A72C` (`<4s`) → `#C62828` strobe + `1px` micro-jitter (`<2s`); dashed gray/amber rail during `4.0s` `FAST PASS // SCRAPE ONLY`.
  - [ ] `LOCKDOWN` bar: Embed **`READY [X/Y]`** seal-hatch indicator + `<5s` red `PURGE IMMINENT` pulse.
  - [ ] `PURGE` (`5.0s`): Closing shutter gas vignette + quick monochrome strobe wipe into next `CHAPTER_CARD`.
- **Scoring, Contracts & Post-Match Dossier Assets:**
  - [ ] Distressed rubber-stamp SVG letters **`S`**, **`A`**, **`B`**, **`C`**, **`D`**, **`F`** (matching Rank color table above).
  - [ ] `13` inline bone-white `24×24` SVG Medal silhouettes (`SILENT SMUGGLER`, `LAST BREATH`, `TOP-FLOOR TYRANT`, `THE SAINT`, `BLACK-BOX CHEF`, `BLOOD CROWBAR`, `GHOST IN THE SHAFT`, `TRAY BREAKER`, `GUTTER RAT`, `IRON NERVES`, `DEAD WEIGHT`, `FIRST DOWN`, `CELLMATE'S SHADOW`).
  - [ ] Optional collapsible **Secret Contract Strip** under self vitals (compact `CONTRACT: [TEXT] 0/2` line, fits locked `100dvh` cockpit).
  - [ ] Updated Dossier table row supporting wrap-safe cause text, Rank Stamp, Medal badge, stat strip (`DAY | DMG | SHR | HRD | CCTV | SCR`), and `tabular-nums` total score.
