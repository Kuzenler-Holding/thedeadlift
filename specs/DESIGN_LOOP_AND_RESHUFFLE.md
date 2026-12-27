> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# DESIGN: 1-DAY LOOP, CARRYOVER & RESHUFFLE — The Dead Lift

> Authoritative design proposal for the **1-Day experience**, **Day-to-Day carryover**, **Gas Blackout reshuffle**, and **iconic vertical-pit mechanics** for **The Dead Lift** (`GAME_TITLE` in `src/config/game.ts`), tuned for **8–10 friends**.
> Built on `specs/PLATFORM_RESEARCH.md` (`#17`), `specs/GAME_DESIGN_V2.md`, `specs/DESIGN_SPEC.md`, and `DEC-001`–`DEC-009`.
> **Status:** Proposal pending team sign-off. Do not mutate `src/**` or `convex/**` until approved.

---

## 1. Anatomy of 1 Full Day (`LVL 01` vs. Bottom Floor)

### Recommended Cadence: Split Stress & Talk (*5 Beats per Day*)
Preserves the proven tension-to-scheme rhythm: short high-pressure **`PRE_DROP`** + **`8s` Slab stops** paired with a calmer **`22s` `LOCKDOWN`** (+ Ready-Skip) so friends on Discord voice have time to lie, accuse, trade, and coordinate.

- **Target Lobby:** `8–10` friends, **`2` inmates/cell** (`4` floors at `8p`; `5` floors at `9–10p`).
- **Match Length Check (`Days 1–5`, no Ready-Skips):**
  - `8p` (`4→4→3→3→2`, 16 stops): `5 × (4 + 5 + 22 + 5) + 16 × 8` = `180 + 128` = **`308s` (~5m 08s)** *(~`4m 48s` with typical `4.0s` empty fast-passes; ~`3m 50s` with Ready-Skips)*.
  - `10p` (`5→5→4→3→2`, 19 stops): `180 + 152` = **`332s` (~5m 32s)**.
  - `12p` (`6→6→5→4→3`, 24 stops): `180 + 192` = **`372s` (~6m 12s)**.
- *Optional `1`-inmate/floor note (`8` floors for `8p`):* Rejected as baseline because `8 × 8s = 64s` per Drop stretches matches past `7.5 min` and loses cellmate betrayal. If tested later, capping empty floors at `3.0s` keeps Drops near `~44–52s`.

### Second-by-Second Experience Proof (`8p` Typical Day, `4` Floors)
| Window | Phase | What **`LVL 01` (Top Floor)** Actively Does | What **`LVL 04/05` (Bottom Floor)** Actively Does |
| --- | --- | --- | --- |
| **`0:00–0:04`** | **`CHAPTER_CARD`** (`4.0s`) | Reads `DAY 0X`, `ALIVE X/N`, **Pit Protocol**, and celebrates top spawn. Scans new cellmate's **carryover badges** (`SCORCHED`, `FROSTBIT`, `BLOOD-STAINED`, `PRIOR THREAT/ALLY`). | Reads same banner + `SMUGGLER: X/2`. Checks who woke up across from them and opens mental revenge list (`PRIOR THREAT` from yesterday's theft/attack). |
| **`0:04–0:09`** | **`PRE_DROP`** (`5.0s`) *(new micro-beat)* | Opens **Banquet Manifest** (`CHOSEN PLATE` owners on Slab). Sets bluff/deal with cellmate & pings `BELOW` (`STAY ON CODE`, `CRACK TRAY?`). Arms `CROWBAR` or `ZIP-TIES` before hatch opens. | **Zero downtime:** Inspects Manifest (`[MY PLATE]` is riding through `LVL 01–03`!). Spams 1-tap shaft pings to `LVL-1` (`SAVE MINE`, `MERCY`, `CODE BREAKER?`). Negotiates over Discord voice while deciding whether to spend `CCTV PEEK`. |
| **`0:09–0:17`** | **`DROP` — `LVL 01`** (`8.0s`) | **Peak panic window:** Picks own `CHOSEN PLATE` (`CODE-KEPT`), steals a rival's plate (`CODE-BREAKER`), takes extra **unsealed plate** (arms Thermal Override!), cracks `CONTRABAND TRAY` (`+20 PANIC` hot potato), plants `TAINTED CAN`, or uses `CROWBAR` / `ZIP-TIES`. On exit (`t=6–8s`): optional **`RIDE THE SLAB`** (`LVL 01 → 02`). | **Live surveillance suspense:** Watches **real-time Manifest burn-down** (`[KAI'S BROTH] — GONE ON LVL 01`, `[SLAB: 4/5]`). Optionally fires **`CCTV PEEK` (`3.5s`)** — flips red **`REC`** tally on `LVL 01` and catches the thief *red-handed*. |
| **`0:17–0:33`** | **`DROP` — `LVL 02..03`** (`16.0s`) | **Post-Slab reckoning:** If holding an unsealed extra plate, **`SCORCH` / `FREEZE` vent alarm** begins inside their cell (must decide: dump, force-eat, or endure burn/scar). Watches Manifest descend, monitors downward shaft for **`RIDE THE SLAB` raiders**, yells tray warnings downward. | Tracks shrinking plate count (`2/5 → 1/5 → 0/5`), monitors `CONTRABAND TRAY: SEALED / BREACHED`, readies `CROWBAR` / `ZIP-TIES` / `PILLS` ambush, and calls out liars on `ABOVE` radio using live Manifest + CCTV timestamps. |
| **`0:33–0:41`** | **`DROP` — Bottom** (`8.0s` active / **`4.0s` fast-pass** empty) | Observes final Slab status & who got starved; checks cellmate's reaction to any thermal alarm or stolen plate receipt. | **Guaranteed climax:** Contests remaining plate(s) or intact **`CONTRABAND TRAY`** (`SMUGGLER` showdown!). If empty & breached, **`4.0s` `FAST PASS // SCRAPE ONLY`** lets cellmates race for **`SCRAPE TRAY`** (`+10 HGR / +8 P`, `+15` w/ unused `CROWBAR`) — never dead air! |
| **`0:41–1:03`** | **`LOCKDOWN`** (`22.0s` + **`1.5s` Ready-Skip**) | Resolves **Thermal Override** (first `10s`: `DUMP`, `FORCE-EAT`, or `SEAL & KEEP`), `POISONED` acute hit, or optional **`PASS RATION DOWN`** (`-15 P` free). Defends against `WINCH CABLE` raids (`HOIST LOCK`). Talks/accuses on Discord; clicks **`READY`** when done. | Executes comeback plays: **`WINCH CABLE`** (`FORCE SWAP UP` or `SNAG RATION` from `LVL-1`!), **`CROWBAR STRIKE`** (`-30 HP`, leaves `BLOOD-STAINED` mark!), `ZIP-TIES` (`10s`), `PILLS` (cures poison/panic), begs `ABOVE` for dumps/mercy, checks **theft receipt** for revenge. Clicks **`READY`** when done. |
| **`1:03–1:08`** | **`PURGE`** (`5.0s`) | Gas Blackout shutter closes: `-35 HGR`, `WELL-FED` (`>=70`) calms `-10 P`, `SCORCHED`/`FROSTBIT`/`BLOOD-STAINED` marks stamp for tomorrow, `CROWBAR` resets (`1/day`). | Same resolution + `STARVING` (`0 HGR` → `-30 HP`), `<25 HGR` (`+12 P`), lingering `POISONED` (`-10 HP`), `SOLO` (`+8 P`). Reshuffle runs into next Day (or match ends). |

*Why this eliminates boredom:* Neither floor ever waits passively for `>8s` without live intel ticking (Manifest burn-down), comms/pings, thermal crisis management, `CCTV` surveillance, or guaranteed end-of-drop `SCRAPE` / `WINCH` agency.

---

## 2. Day-to-Day Carryover Matrix (Buffs, Debuffs & Memory)

### Carryover Depth Options
- **Option A — Light Carryover (Current MVP):** Only `HP`, `HUNGER`, `PANIC`, `pocketRations`, and item charges carry over. *Lowest complexity, weak storytelling — reshuffles wipe yesterday's social drama.*
- **Option B — Tactical Receipts Carryover *(RECOMMENDED)*:** Adds crisp, **1-Day-expiring physical receipts** (`SCORCHED`/`FROSTBIT`, `BLOOD-STAINED`, `PRIOR ALLY/THREAT`, theft ledger line, floor blood decal) plus silent `CODE-BREAKER` server tracking. *Delivers maximum soap-opera revenge energy with zero cluttered permanent debuff stacks!*
- **Option C — Deep Sim Carryover:** Permanent max-HP fractures, multi-day stacking scars, permanent `WANTED` pit bounties, durability wear. *Too punishing for a 5–7 min friend-group game; snowballs bad Day 1 RNG.*

### Complete Carryover Matrix (Option B — Recommended)
| State / Attribute | Carries to Day `N+1`? | Duration / Reset Rule | Visibility | Gameplay / Social Effect |
| --- | --- | --- | --- | --- |
| **`HP` / Wounds (`BLEEDING <30`)** | **Yes** | Persistent until healed (`PILLS`, `CONTRABAND TRAY`, `EMERGENCY MED-DROP`). | Self + Cellmate (`CCTV` too). | Low HP screams desperation — easy mugging target or sympathetic ally. |
| **`HUNGER` / Starvation Debt** | **Yes** | `-35` each `PURGE`; `0 HGR` deals `-30 HP` (no stacking multi-day debt multiplier). | Self + Cellmate warning tier (`HUNGRY`/`STARVING`). | Keeps bottom-floor recovery possible once reshuffled up. |
| **`WELL-FED` Buff (`>=70 HGR`)** | **Evaluated at Purge** | Grants `-10 PANIC` calm at `PURGE`; resets next Day if Hunger falls `<70`. | Self (`#B8C94A` pip). | Rewards eating smartly and sharing cleanly. |
| **`PANIC` / Trauma** | **Yes** | Reduced by `PILLS` (`-45`), `WELL-FED` (`-10`), `PASS RATION DOWN` (`-15`). | Self (CRT distortion); others see only erratic claims. | `>=65` spawns private spoofed alarms/intercoms (`DEC-007`). |
| **`SCORCHED` / `FROSTBIT` Scar** | **Yes** *(new)* | **1 full Day** after enduring Thermal Override (`SEAL & KEEP`). Clears at next `PURGE`. | **Visible badge on portrait** (cellmate + CCTV). | Unforgeable receipt that you hoarded yesterday! |
| **`BLOOD-STAINED` Hands** | **Yes** *(new)* | **1 full Day** after attacking (`CROWBAR STRIKE`) or killing. Clears at next `PURGE`. | **Visible badge on portrait** (cellmate + CCTV). | Anti-RDM proof: tomorrow's cellmate *immediately* suspects you. |
| **Cell Floor Blood Decal** | **Yes** *(new)* | **1 full Day** on the specific `LVL XX` where violence/death happened. | Anyone waking on that `LVL XX`. | Pure environmental dread (`"BLOOD FROM YESTERDAY"`). |
| **`PIT CODE` Notoriety** | **Yes (hidden)** | Match-long server flag (`CODE-KEPT` streak vs. `CODE-BREAKER`). | **NOT global!** Revealed via CCTV, scars, Manifest gaps, or Dossier. | Drives Warden Weight Penalty, faction tension, and Medal payouts. |
| **Theft Receipt (`CHOSEN PLATE`)** | **Yes** *(new)* | Pinned **1 Day** during next `PRE_DROP`: `"YOUR BROTH VANISHED ON LVL 01"`. | Plate owner only (shareable on voice). | Fuels forensic courtroom trials on Discord. |
| **Stolen / Kept Items & Pockets** | **Yes** | Sealed `pocketRations` persist; `CROWBAR` resets `1/day` at `PURGE → CHAPTER_CARD`; `PILLS`/`ZIP-TIES` keep remaining charges; `WINCH`/`TAINTED CAN` stay spent. | Self only *(corpse loot hook for `@roles-designer`)*. | Creates strategic saving (e.g., holding `PILLS` or `WINCH` for Day 4). |
| **`PRIOR ALLY` / `PRIOR THREAT` Pip** | **Yes** *(new)* | Shown automatically when reshuffled beside someone who **fed** or **harmed/robbed** you on any prior Day. | Pair-specific subtle badge (mutual). | Ignites instant revenge arcs & loyalty pacts after Gas Blackout. |
| **Alliances / Grudges (Soft)** | **Emergent** | No hard lock; players honor/betray freely over voice & `PIT CODE`. | Voice + badges above. | Zero artificial diplomacy bars. |

---

## 3. What Happens When Floors Reshuffle on Day 2+

### Recommended Reshuffle Rule (1-Day Baseline + 3 Guardrails)
Retain **1-Day Gas Blackout Reshuffle** (do *not* lock rigid 2-day stays in a 5-day web match):
1. **No Back-to-Back Bottom (`totalFloors >= 3`):** Today's `LVL N` inmates are excluded from tomorrow's `LVL N` pool.
2. **No Back-to-Back Crown (`totalFloors >= 3`):** Today's `LVL 01` inmates cannot roll `LVL 01` twice straight.
3. **Warden Weight Penalty:** Any inmate who triggered a **Thermal Override**, **Hoard**, or **`CONTRABAND TRAY` breach** today drops into the **lower-half preference pool** tomorrow (still obeying Rule #1).
4. **Special Exception — `BUNK LOCK` Protocol (Day 3+ only):** Random 1-night pause on reshuffling so surviving pairs face yesterday's choices eye-to-eye.

### How Strategy Shifts Across Days 2–5
| Day | Pit Shape (`8–10p`) | Strategic Shift After Reshuffle |
| --- | --- | --- |
| **Day 2 — *The Reckoning*** | `4–5` floors | Yesterday's `LVL 01` hoarders/attackers drop into mid/bottom wearing **`SCORCHED` / `BLOOD-STAINED`** marks. Victims carry **`CHOSEN PLATE` theft receipts** straight to new cellmates. Intel trickles *down* the pit; first **`SMUGGLER: 1/2`** alert makes the tray explosive. |
| **Day 3 — *The Fracture*** | `3–4` floors | **Day 3+ Protocols unlock** (`INVERTED LIFT`, `BUNK LOCK`). Players who conserved `WINCH CABLE`, `PILLS`, or sealed `pocketRations` dictate terms. Voluntary **`PIT CODE`** either stabilizes or shatters into vigilantism. |
| **Day 4 — *The Crisis*** | `3` floors | Shrinking pit compresses intercom distance—nearly everyone hears everyone indirectly. Starved inmates hit `10 HP BLEEDING`; **`RIDE THE SLAB`** ambushes and `TAINTED CAN` eliminations swing lobbies. |
| **Day 5 — *The Final Lift*** | `2` floors | Pure pressure cooker: **top and bottom are adjacent**, every scar/grudge is known, no hiding behind 4 buffers. `CODE-KEEPERS` rush to close surviving purge math while wounded rivals gamble on `LAST_ALIVE` / `SMUGGLER` finishes. |

### 3 Emergent Reshuffle Storylines
1. **Karma Drop:** Day 1 `LVL 01` inmate eats someone's `BONE BROTH` and seals a second plate (`SCORCHED` scar). Day 2 they wake up on `LVL 04` next to the hungry owner — holding `0` leverage and `1` glowing burn mark.
2. **The CCTV Whistleblower:** Day 2 bottom-floor scout burns a camera charge to witness `LVL 02` break `PIT CODE`. Day 3 reshuffle puts that scout on `LVL 01` — they instantly warn `BELOW` and refuse to feed the culprit.
3. **Locked Revenge:** Day 3 rolls **`BUNK LOCK`** right after Cellmate A zip-tied Cellmate B away from the last ration. Neither gets an escape hatch on Day 3.

---

## 4. Iconic Vertical-Pit Mechanics (Copyright-Safe, `DEC-001` Clean)

### 1. Personal Ration Order (`CHOSEN PLATE` Banquet Manifest)
- **Lobby Loadout:** Alongside 1 starting item, each inmate selects **1 signature plate** from a concrete-prison utilitarian menu (zero film dish names!):
  `IRON SKILLET` · `BONE BROTH` · `SALT PORK` · `RICE MASH` · `HARD BISCUIT` · `TINNED FIG` · `CANNED PEAR` · `SPICED STEW` · `CHARRED ROAST` · `COLD LENTILS`.
- **Spawn Rule:** Each Day spawns `calcRationsForDay(alive)` plates drawn from living inmates' picks — **biased toward lower-floor inmates first**, so bottom floors literally watch *their own plate* descend through `LVL 01..03`! *(If a plate's owner died earlier, render its ghost slot as `[EMPTY SEAT // CALLSIGN]`, `+40 HGR` & `+10 PANIC` morbid guilt if eaten.)*
- **Options:**
  - **A — Cosmetic Tags Only:** Funny labels, identical `+40 HGR`. *(Missed social juice.)*
  - **B — Owned Tags + `PIT CODE` Synergy *(RECOMMENDED)*:** Eating **your own** `CHOSEN PLATE` gives **`+45 HGR`**, **`-5 PANIC`** comfort, and preserves `CODE-KEPT`. Eating **another living inmate's** plate gives `+40 HGR`, silently flags **`CODE-BREAKER`**, and queues a **1-Day theft receipt** for the owner.
  - **C — Strict Owner Lock:** Only owner can eat. *(Rejected — kills betrayal & comedy.)*

### 2. Thermal Containment Override (`SCORCH / FREEZE` — Replaces Risk-Free Hoarding)
- **Core Rule:** Taking **1 extra unsealed plate** off The Slab (`HOARD`) after eating—or pocketing a plate instead of eating during `DROP`—triggers the cell's climate vents the instant cables leave (`LOCKDOWN` start).
- **Daily Polarity:** Even Days = **`THERMAL SCORCH`** (`#D4A72C` / `#C62828` heat vignette + steam hiss); Odd Days = **`CRYO-FREEZE`** (*desaturated bone-steel `#858479` / `#E4E0D3` frost vignette — **NO cyan!** per `DEC-001`* + brittle crackle).
- **Options:**
  - **A — Current MVP (`-10 HP` Instant Oxygen Drop):** Simple, flat, zero panic choice after `DROP`.
  - **B — `10s` Thermal Dilemma + Scar *(RECOMMENDED)*:** During the first `10s` of `LOCKDOWN`, vents scream and the holder picks `1` of `3` buttons *(no selection by `t=10s` auto-triggers `DUMP`)*:
    1. **`DUMP DOWN SHAFT`:** Drops plate to `LVL+1` (or pit void on `LVL N`), **`0 HP` burn, no scar, `-10 P` relief** — turns panicked hoarding into chaotic downward giveaways!
    2. **`FORCE-EAT NOW`:** Consumes immediately (`+40 HGR`), **`-5 HP`** singe/chill, **no scar** (punishes indecisive clicks without ruining the match).
    3. **`SEAL & KEEP` (`pocketRations +1`):** Endures full **`-18 HP`** thermal hit + **`+15 P`** + pit-wide **`THERMAL ALARM ON LVL X`** + **`SCORCHED` / `FROSTBIT` scar for Day `N+1`**. *(Note: factory-sealed `CONTRABAND TRAY` rations bypass Thermal Override and keep their own breach alarm/+20 P.)*
  - **C — Lethal Unavoidable Burn:** Instant death for holding scraps. *(Rejected — removes risky smuggling/hoarding mind-games.)*

### 3. Risky Shaft Descent / Raid (`RIDE THE SLAB`)
- **Core Rule:** **Once per match**, during the last **`2.0s` exit window** as The Slab leaves your floor in the direction of travel (`LVL X → X+1`, or upward under `INVERTED LIFT`), an inmate may hit **`RIDE THE SLAB`** *(disabled on terminal floor)*.
- **Cost & Noise:** Broadcasts pit-wide **`SHAFT WEIGHT ANOMALY: LVL X → Y`**; deals **`-10 HP` landing impact** *(waived if carrying unspent `WINCH CABLE`, which also unlocks a **`2`-floor jump**!)* + **`+15 PANIC`**.
- **Options for `2`-Inmate Cell Cap Preservation:**
  - **A — Instant `1`-for-`1` Displacement:** Rider lands on `LVL Y` immediately swapping seats with a random occupant back to `LVL X`. *(Safest UI geometry; zero layout change.)*
  - **B — `8s` Temporary Slab Intrusion → Displacement at `LOCKDOWN` *(RECOMMENDED)*:** During `LVL Y`'s `8s` Drop stop, the rider appears as a **compact `RAIDER ON SLAB` badge** and gets **1 kinetic action** (hand off a ration, guard/crack `CONTRABAND TRAY`, `CROWBAR` ambush, or shove) — then automatically displaces `1` random occupant back to `LVL X` at `LOCKDOWN` start (or claims an empty seat cleanly if `LVL Y` was Solo/dead). *Zero broken 3-card layout if rendered on The Slab strip!*
  - **C — Free Multi-Floor Descent:** Breaks floor economy and lets 1 griefing player raid all bottom floors. *(Rejected.)*

---

## 5. Coordination Hooks for `@roles-designer` (`specs/DESIGN_ROLES_WINCON_PVP.md`)

To keep both docs seamless across **8–10 friends on Discord voice**:
- **`PIT CODE` Integration:** This spec tracks silent `CODE-KEPT` / `CODE-BREAKER` flags triggered by eating others' `CHOSEN PLATE`s, Thermal `SEAL & KEEP`, tray breaches, and first-strike attacks—ready to bind directly to Solidarist/Keeper vs. Glutton/Breaker roles or Contracts.
- **Open-but-Costly PvP Receipt:** `BLOOD-STAINED` (1 Day) + Cell Floor Blood Decal + attacker `+10 PANIC` directly enforces anti-RDM without banning cellmate attacks; specify whether corpse-looting transfers unspent items (`PILLS`/`ZIP-TIES`) + `pocketRations` inside `DESIGN_ROLES_WINCON_PVP.md`.
- **Discord Voice Reality:** All critical receipts (`CHOSEN PLATE` theft log, `SCORCHED`/`FROSTBIT`, `BLOOD-STAINED`, `CCTV PEEK`, `PANIC >= 65` hallucinations) are **unforgeable visual states** — open voice amplifies bluffing instead of breaking deduction.
- **Target Grid Confirmation:** This day loop assumes **`2` inmates/cell (`4–5` floors for `8–10p`)**, `PRE_DROP: 5s`, `LOCKDOWN: 22s` (+ Ready-Skip), and `RIDE THE SLAB` capped at `1`-for-`1` displacement. Flag any change if `@roles-designer` proposes different floor/phase counts.
- **Palette Contract (`DEC-001`):** `CRYO-FREEZE` uses desaturated bone-steel/pale slate (`#858479` / `#E4E0D3`) — **no cyan/blue**. `THERMAL SCORCH` uses `#D4A72C` / `#C62828`.
