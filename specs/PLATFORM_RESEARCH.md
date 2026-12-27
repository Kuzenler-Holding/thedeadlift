> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# PLATFORM RESEARCH — Film Mechanics & 8–10 Friend Social Deduction Benchmarks

> Research input for **`The Dead Lift`** (`GAME_TITLE` in `src/config/game.ts`), supporting `specs/DESIGN_LOOP_AND_RESHUFFLE.md` (`@game-designer`) and `specs/DESIGN_ROLES_WINCON_PVP.md` (`@roles-designer`).
> **Status:** Grounded reference brief. Builds on `specs/DECISIONS_LOG.md` (`DEC-001`–`DEC-009`), `specs/DESIGN_SPEC.md`, and `specs/GAME_DESIGN_V2.md`.
> **Critical Guardrail (`DEC-001`):** Film/game titles and source concepts appear **only in research columns below**. Never copy literal film IP, character names, dish tropes, or banned lore into in-game UI copy.

---

## 1. Sources Verified
- **Film References:** *The Platform* (2019) & *The Platform 2* (2024) — vertical concrete tower mechanics, 2 inmates/floor, chosen item & favorite dish, fatal thermal hoarding punishment, monthly reset/reassignment, self-imposed "Law" (Loyalists vs. Barbarians), riding the descending table, untouched "Message" dish, trauma hallucinations, and the director's framing of opulent food vs. concrete brutality.
  - *Craft warning from 2024 sequel reception:* Critics praised its *"grindhouse thought experiments"* (factions, strict food law, dish ownership) while faulting cluttered, opaque rules. **Lesson for *The Dead Lift*:** Keep every prison rule visually legible in 1 glance and optional-to-break rather than buried in lore.
- **Multiplayer Benchmarks:** *Among Us* (4–15p; Innersloth dev playtest notes on pacing & surveillance), *Goose Goose Duck* (up to 16p; wildcard/neutral tension driving 563k+ Steam CCU), *Project Winter* (5–8p; proximity voice + survival scarcity + complexity warning), and *Dread Hunger* (8p; open PvP tempered by mutual survival dependence & blame ambiguity).

---

## 2. Film-to-Game Translation Table

> Column 3 is **100% copyright-safe and `DEC-001`-compliant** (ready for direct use in specs and UI copy).

| Source Concept *(Research Only)* | Why It Creates Psychological Tension | Copyright-Safe Mechanic for **The Dead Lift** |
| --- | --- | --- |
| **Vertical tower, 2 inmates/cell, central hole** *(2019/2024)* | Forced intimacy with 1 stranger who is simultaneously your only ally, shield, witness, and immediate rival for the same finite surface. | **Shrinking Concrete Pit:** `2` inmates per **Concrete Cell** (`LVL 01..N`), central floor hole, dynamic floor contraction after deaths (`ceil(alive/2)`). Odd survivor gets a **Solo Cell** (zero cellmate risk, 100% blame clarity if alarms fire). |
| **1 chosen personal item per inmate** *(2019/2024)* | Asymmetric power inside a symmetrical box. Knowing what your cellmate brought (or hiding it) flips every negotiation and bluff. | **Pre-Match Contraband Loadout (1 of 5):** `CROWBAR`, `PILLS`, `TAINTED CAN`, `ZIP-TIES`, `WINCH CABLE`. Reveal silhouettes *only* on action, CCTV peek, or close cell inspection. |
| **1 chosen favorite dish on the banquet table** *(2024)* | Personal ownership transforms generic "rations" into *emotional property*. Eating someone else's dish feels like a personal insult—and creates a readable trail down the shaft. | **Personal Ration Order (`CHOSEN PLATE`):** In the lobby, every inmate selects 1 concrete-prison-styled dish (`IRON SKILLET`, `SALT PORK`, `RICE MASH`, `BONE BROTH`, `HARD BISCUIT`, `TINNED FIG`, `CANNED PEAR`, `SPICED STEW`, etc.). The Slab visibly carries each inmate's tagged plate—letting you *respect* your neighbor's dish or *devour* it in front of the CCTV. |
| **Opulent feast vs. desecrated scraps** *(2019)* | Watching pristine tableware descend into gouged, picked-over slop visualizes inequality faster than any stat bar. | **Diegetic Slab Degradation:** Visual carriage states progress `FULL` (stacked steel trays & named plates) → `PARTIAL` (displaced bowls, missing tagged dishes) → `PICKED CLEAN` (scraped bare steel grate with **`SCRAPE TRAY`** lifeline). |
| **Fatal temperature punishment for keeping food off the slab** *(2019)* | Eliminates risk-free stockpiling. Keeping even a bite after the table drops triggers lethal **heat (scorch)** or **cold (freeze)** until you discard it—forcing instant consumption vs. sheer panic. | **Thermal Containment Override (`SCORCH / FREEZE`):** Replace consequence-free hoarding with a ticking cell-climate penalty when an inmate holds an **unsealed/stolen Slab plate** past the `DROP` window (cell vents spike red **THERMAL SCORCH** or frost-blue-free gray **CRYO-CHILL** — stick to bone/amber/crimson visual language per `DEC-001`! — dealing HP + Panic unless dumped, eaten in time, or sealed inside an authorized pocket ration slot). *(See Upgrade #2 below.)* |
| **Gas reset & random floor reassignment** *(2019/2024)* | Yesterday's god wakes up tomorrow's beggar—often staring straight at the inmate they starved, robbed, or beat. Every cruel decision accrues *delayed karmic debt*. | **Gas Blackout & Level Reshuffle (`PURGE → CHAPTER_CARD`):** Every Day ends with blackout siren + floor swap (using `V2` anti-repeat guardrails so players rotate top-to-bottom). Add **persistent Scars / Grudge Tags / Blood Evidence** so yesterday's `LVL 01` glutton wakes up beside their victim with visible receipts. |
| **Informal "Law": Loyalists vs. Barbarians** *(2024)* | Moral tribalism without hard locks: the system doesn't *force* solidarity—players police it themselves. Enforcing the rule turns righteous idealists into brutal zealots, and eating dead peers' shares sparks civil war. | **Voluntary Ration Pact (`PIT CODE`):** No hard lockout! Instead, **opt-in social rule** visible on the shaft ledger: eat *only* your tagged `CHOSEN PLATE` (`CODE-KEPT`), or grab any plate (`CODE-BROKEN`). Enforcers/Allies gain intel & trust pips while violators become marked `BREAKER` targets (bounty/moral license for cellmates & `WINCH CABLE` raids). |
| **The untouched luxury dish / "The Message"** *(2019)* | Asking starving friends to *skip* food to pass 1 intact dish to the bottom tests greed vs. faith every single stop. | **`CONTRABAND TRAY` & The Smuggler:** Sealed luxury lockbox riding The Slab daily. Non-Smugglers face a hot-potato incentive: crack it for `+25 HP` + ration (taking blame/alarm/panic) *or* leave it intact—risking a solo **Smuggler** victory if delivered untouched. |
| **Riding / dropping down the platform shaft** *(2019/2024)* | Moving *with* the table violates containment and turns passive inmates into armed vigilantes or desperate raiders descending floor-by-floor. | **Shaft Hitch / Drop Raid (`RIDE THE SLAB`):** High-risk maneuver to drop `1–2` floors onto a rival's stop (to deliver food, confiscate hoarded plates, enforce the Pit Code, or shield the `CONTRABAND TRAY`) while leaving your own cell exposed and triggering heavy shaft alarms. |
| **Cellmate violence, restraint & desperation** *(2019/2024)* | Confining 2 hungry rivals with 1 rope/blade makes betrayal a *calculated survival math* question—yet killing blindly leaves corpses, bloodstains, and trauma. | **Open-but-Costly Cell Violence:** Attacks (`CROWBAR`, `ZIP-TIES`, unarmed shove) are permitted, but inflict **attacker Panic**, **noise/CCTV witness tags**, **persistent Floor Bloodstains** visible to tomorrow's cellmates, and **counter-risk**. Dead cellmates yield loot/pocket rations—never mindless free RDM. |
| **Vertical class warfare & one-way scarcity** *(2019/2024)* | Top floors eat daily in comfort and preach patience; bottom floors watch bare steel and hear echoes. Scarcity makes polite ethics collapse under hunger math. | **Guaranteed Scarcity Curve + Shaft Intercom:** `floor(alive * 0.65)` rations (fewer than living inmates) + strictly isolated `ABOVE [LVL-1]` / `CELL [LOCAL]` / `BELOW [LVL+1]` comms so top-floor bluffing vs. bottom-floor begging feels raw and claustrophobic. |
| **Hauntings / trauma hallucinations after extreme acts** *(2019)* | Violating taboos fractures perception—making players doubt whether voices and alarms are real. | **`PANIC >= 65` Spoofed Telemetry:** Intentional CRT static/scanline distortion + `1–2` fake red alarm blips or phantom garbled intercom lines (visible *only* to the paranoid inmate). *(Already locked in `DEC-007`.)* |
| **Faking death to bypass reset** *(2024)* | Clever desperate gamble during Gas Blackout. | **Optional / Deferred Note (Low V2 Priority):** Do *not* add full fake-death escapes to core 5-day loop (breaks lobby legibility). Could inspire a single rare Day 4–5 **Dead Drop** decoy item in a future expansion. |

### Banned In-Game Copy (`DEC-001` Reminder)
Never surface in UI, tooltips, medals, or lobby copy: *"The Platform"*, *"El Hoyo"*, *"Vertical Self-Management Center"*, *"Goreng"*, *"Trimagasi"*, *"Imoguiri"*, *"Baharat"*, *"Miharu"*, *"Perempuán"*, *"Zamiatin"*, *"Dagin Babi"*, *"Sahabat"*, *"Robespierre"*, *"Anointed"*, *"panna cotta"*, *"Messiah"*, or any zombie / virus / CEDA / bunker-pod / quarantine / biohazard term.

---

## 3. Top 5 "More Like *The Platform*" Upgrades

Ranked by **authenticity-to-complexity ratio** for a 5–7 minute, 8–10 friend browser game:

### 1. Favorite Dish Banquet Table (`CHOSEN PLATE` Loadout)
- **What it is:** Alongside their starting item, every player picks **1 signature dish** in the lobby (strictly utilitarian/iconic prison-banquet silhouettes, zero film names). On Day 1+, The Slab spawns a **curated banquet manifest**: `floor(alive * 0.65)` plates pulled directly from living (and even *fallen*!) inmates' selections, visibly tagged with the owner's callsign/icon (`[KAI'S ROAST]`, `[MIRA'S BROTH]`).
- **Why it hits harder than generic rations:** Turning anonymous `+40 HUNGER` clicks into *"Wait—who ate MY dish on LVL 01?!"* creates instant social comedy, grudges, and forensic proof in friend groups with **zero extra rules to memorize**.
- **Design hooks:**
  - *For `@game-designer`:* Integrate dish manifest into `FULL → PARTIAL → PICKED CLEAN` Slab rendering + empty-plate trace left behind (`TAKEN BY ???` or glimpsed on `CCTV PEEK`).
  - *For `@roles-designer`:* Pairs directly with Upgrade #3 (Solidarity Pact) and makes **Dead Inmate Plates** controversial loot (eating a dead friend's dish triggers heavier Panic / notoriety).

### 2. Thermal Scorch / Freeze Hoarding Punishment (`CLIMATE OVERRIDE`)
- **What it is:** In current MVP/V2, `HOARD EXTRA` gives a pocket ration at `-10 HP` oxygen cost + red alarm. Upgrading this to a **Thermal Containment Penalty** makes it unmistakably inspired by the pit: keeping an **unsealed Slab plate** after The Slab departs triggers the cell's ceiling/floor vents—either **SCORCH** (searing amber-red vignette, steam hiss, escalating HP burn) or **FREEZE** (desaturated frost-gray vignette, shiver/lockout crackle, slowed action speed)—until the hoarder **purges/drops it** down the hole or eats/endures the full penalty cycle.
- **Anti-frustration rule:** Keep **1 legitimate sealed `POCKET RATION` option** *only* if balanced as a brutal trade-off (e.g., thermal burn drops HP by `-15` to `-20` AND leaves a **visible `SCORCHED` / `FROSTBIT` scar** carried into Day 2+ so tomorrow's cellmate *immediately knows* you hoarded yesterday!).
- **Strict palette note (`DEC-001`):** Render `FREEZE` in icy *desaturated bone-steel/pale slate* (`#858479` / `#E4E0D3`), **NOT** neon cyan! Render `SCORCH` in `#D4A72C` / `#C62828`.

### 3. Voluntary Solidarity Pact (`PIT CODE`: Keepers vs. Breakers)
- **What it is:** A lightweight, **player-enforced moral rule** (never a hard mechanical button lockout!):
  - **The Code:** *"Eat only your own `CHOSEN PLATE`. Trade or pass extras downward. Never crack or hoard in secret."*
  - Players who abide earn a quiet **`CODE-KEPT`** dossier streak (and lower Panic at Purge).
  - Players who grab another inmate's dish, hoard, attack first, or steal get silently flagged in server memory as **`CODE-BREAKER`** (surfaced via `CCTV PEEK`, plate leftovers, or **Thermal Scars**—*not* a free global nametag!).
- **Why it makes *The Dead Lift* unforgettable:** Half your friends will earnestly try to organize a "fair sharing run" on Day 1 while 1–2 greedy players (or hidden roles) immediately break it—turning Discord voice into hilarious courtroom trials by Day 2 without hard-coding a single forced vote phase.
- **Design hooks:** `@roles-designer` can bind factions/roles (*Solidarist / Enforcer*, *Glutton / Breaker*, *Smuggler*) directly to `PIT CODE` compliance without inflating the ruleset.

### 4. Risky Shaft Descent / Raid (`RIDE THE SLAB` — Limited 1-Way Gambit)
- **What it is:** Once per match (or via upgraded `WINCH CABLE` / dedicated high-risk button when The Slab leaves *your* floor), an inmate can **drop onto The Slab** and ride down **1 floor (`LVL X → LVL X+1`)** (or `2` floors with `WINCH CABLE`) during `DROP`.
- **Why it's electric:** Gives trapped players kinetic, cinematic agency:
  - **Altruistic play:** Ride down to hand-deliver a plate or guard the `CONTRABAND TRAY` past a suspected thief.
  - **Predator play:** Drop onto the floor of a wounded rival who just triggered a hoard alarm to confiscate their loot—while **abandoning your own floor** and triggering a pit-wide `SHAFT WEIGHT ANOMALY` clank!
- **Structural safeguard (`2`-inmate cap):** If destination already holds 2 inmates, resolve either as a brief `8s` **3-inmate Slab Intrusion** (evicts/swaps automatically at `LOCKDOWN` start back to an open slot) OR a clean **forced 1-for-1 vertical displacement** (`LVL X ↔ LVL X+1`) preserving the clean 2-per-cell UI grid. Recommend **temporary `8s` intrusion → displaced swap at Lockdown** or simple **1-for-1 swap** so HUD geometry never breaks!

### 5. Day-to-Day Reshuffle Revenge Arcs (`SCARS, RECEIPTS & GRUDGES`)
- **What it is:** Reshuffling stops feeling like random RNG when **yesterday's sins follow you physically into tomorrow's cell**. Track 3–4 readable physical receipts that carry across `PURGE`:
  - **Cell Bloodstains / Bruise Marks:** Attacking a cellmate leaves visible blood traces on *your* hands/portrait for `1` full Day (detectable by your new cellmate on Day 2!).
  - **Thermal Scars (`SCORCHED` / `FROSTBIT`):** Visible burn/frost badge on inmates punished for hoarding yesterday.
  - **Empty-Dish Receipts:** Last known holder/floor of an eaten `CHOSEN PLATE` (`"YOUR SKILLET VANISHED ON LVL 01"`).
  - **Grudge Memory Pip:** Automatic subtle icon when reassigned next to a former attacker, thief, or someone who passed you a ration yesterday (`PRIOR ALLY` / `PRIOR THREAT`).
- **Why it wins:** Creates emergent soap-opera storytelling (*"WAIT—you woke up across from the guy who stole your broth on Day 1?!"*) every single Gas Blackout.

---

## 4. 8–10 Friend Multiplayer Benchmarks & Takeaways

| Benchmark | Player Sweet Spot | What Keeps Friends Hooked | Exact Design Takeaway for **The Dead Lift** |
| --- | --- | --- | --- |
| ***Among Us*** | 4–15 *(best 8–10)* | Tight task-vs-deception rhythm, verifiable surveillance (Cams/Vitals/Logs), Ghost tasks after death, Quickchat pings. **Dev lesson:** *"always in crisis"* left zero room for detective work. | **1. Split Stress & Talk:** Pair frantic `8s` Slab stops with `25s` calmer `LOCKDOWN` scheming (+ Ready-Skip).<br>**2. Receipts Beat Guesses:** `CCTV PEEK`, `REC` light, dish manifests, and scars give concrete evidence.<br>**3. Zero Dead Ghosts:** Let dead inmates keep **1 light action** (e.g., *Ghost Static / CCTV Relay* or *Vote Tie-Breaker Clue* — opt-in, never spoiling hidden roles directly, OR rich **Dead-Only Betting/Camera Console** + spectate) so early deaths stay vocal and laughing. |
| ***Goose Goose Duck*** | Up to 16 *(best 8–12)* | **3-way faction chaos** (Team + Killers + Independent Neutrals/Wildcards) + crisp 1-sentence specialty role cards so lobbies never stagnate into stale binary votes. | **Light Asymmetric Roles + Wildcards:** With 8–10 friends, pure binary *"7 Inmates vs. 1 Smuggler"* gets repetitive after 3 matches. Layer **2–3 easy-to-grok hidden roles / personal agendas** (e.g., 1 `SMUGGLER` + 1 optional wildcard/opportunist + light Inmate contracts) where every card reads in **1 sentence**. |
| ***Project Winter*** | 5–8 | Survival bars (HP/Heat/Hunger) turn every *shortage* into suspicion; **proximity voice** forces real local lies; exclusive traitor crates reward opportunistic sabotage. **Review caution:** stacking too many mechanics causes an *"overwhelming blur."* | **1. Scarcity-First Deduction:** Hunger and Thermal punishments drive natural conflict even without a "murder button."<br>**2. Keep Per-Phase UI Minimal:** Never ask a player to manage crafting trees + 6 abilities inside `8s`. Max **3–4 big fixed buttons** per phase.<br>**3. Comms Reality Check:** Friends *will* stay on Discord voice! Don't fight Discord—design **private visual secrets** (`CHOSEN PLATE` tags, `CCTV` peeks, secret `CONTRABAND`/`POISON` pips, `PANIC` hallucinations) so talking openly on Discord *amplifies* lying rather than breaking the game. |
| ***Dread Hunger*** | 8 | **Open PvP tempered by mutual survival cost:** Attacking crew is *always legal*, yet reckless Day-1 RDM ruins your own chances (lost ally labor, counter-damage, visible wounds, wasted ammo). Sabotage mimics natural bad luck. | **Open-but-Costly Tactical Violence (Anti-RDM):** Don't ban cellmate attacks—*price* them! Require attacker HP/Panic/Stamina exposure, **broadcast shaft struggle noise** (`THUD ON LVL X`), stain the attacker's portrait (`BLOOD-STAINED` for Day +1), and allow **defensive Counter-Shove / `ZIP-TIES`** so Day-1 griefing loses matches while desperate Day-3 murder wins them. |

### Zero-Downtime Checklist for Bottom-Floor & Waiting Players (8–10 Friends)
If you are on `LVL 04`/`LVL 05` (or `LVL 08`), you sit idle for `24–32s` per Drop *unless* every second offers a real micro-decision. Proven fixes from the 4 benchmarks:
1. **Live Shaft Surveillance (`CCTV PEEK` + Free Passive Feed Metadata):** Even *without* spending a camera charge, bottom floors should see **real-time Dish Manifest burn-down** (*`[KAI'S ROAST] — GONE ON LVL 01`*, *`[SLAB WEIGHT: 3/5]`*) ticking down floor by floor—building furious anticipation!
2. **Pre-Drop Deals & Shaft Negotiations:** Use `ABOVE` / `BELOW` quick-pings (`SAVE MINE`, `DROP EXTRA`, `CODE BREAKER?`, `CRACK TRAY`) so bottom players actively lobby `LVL 03`/`LVL 04` *before* the Slab arrives.
3. **Guaranteed Bottom-Floor Play (`SCRAPE TRAY` + `WINCH CABLE` Raid/Snag):** Never let a `0`-ration floor have zero clickable buttons (`V2` `4.0s` Fast-Pass + `SCRAPE` + `WINCH` snag/swap + optional `RIDE THE SLAB` ambush).
4. **Dead Spectator Engagement:** Beyond read-only view + Dead Chat, offer **live CCTV switching** across all floors + post-death **Survivor Pool Call** (predict next death / Smuggler identity for bragging rights + bonus Dossier fun stat) so knocked-out friends stay invested for the remaining 2–3 minutes.
5. **Ready-Skip + Fast Pacing:** Keep matches inside **5–7 minutes** (`~4–5` rounds) so an early death costs only ~2 minutes before the rematch lobby—matching *Among Us*/*Goose Goose Duck* "one more round!" energy.

---

## 5. Coordination Hooks for `@game-designer` & `@roles-designer`

- **To `@game-designer` (`specs/DESIGN_LOOP_AND_RESHUFFLE.md`):**
  - Build **Upgrade #1 (`CHOSEN PLATE` Banquet Manifest)**, **Upgrade #2 (`SCORCH / FREEZE` Thermal Override + visible scar)**, **Upgrade #4 (`RIDE THE SLAB` 1-floor drop/raid)**, and **Upgrade #5 (Carryover Receipts: Bloodstain, Thermal Scar, Dish Theft Ledger, Prior Ally/Threat Pip)** into your Day 1 → Day 5 loop & Carryover Matrix.
  - Preserve `V2`'s `4.0s` Empty Fast-Pass + `LOCKDOWN` Ready-Skip and *Among Us*'s stress/talk cadence (`8s` panic stops → `25s` negotiation).
  - Double-check **Free vs. Costly** thermal/hoard penalty so `LVL 01` players can't starve everyone risk-free AND bottom floors have real live telemetry while waiting.
- **To `@roles-designer` (`specs/DESIGN_ROLES_WINCON_PVP.md`):**
  - Build around **8–10 friends on Discord voice** (assume global voice exists for fun chaos, while making *in-game* shaft intercoms + private CCTV/dish/hallucination intel unforgeable and rewarding!).
  - Evaluate **Model C (Hybrid Core Survival + 2–3 Light Hidden Roles/Factions)** strongly against *Goose Goose Duck*'s 3-way chaos vs. *Project Winter*'s complexity ceiling—leverage **Upgrade #3 (`PIT CODE`: Loyal/Keepers vs. Breakers)** as the social backbone.
  - Use *Dread Hunger*'s **Open-but-Costly Tactical Violence** model (`BLOOD-STAINED` receipt, counter-damage/noise, attacker Panic) to crush mindless Day-1 RDM without banning dramatic cellmate betrayals.
  - Keep **dead/bottom players** engaged with crisp multi-winner outcomes so nobody rage-quits on Day 2.
