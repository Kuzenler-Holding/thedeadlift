> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# DESIGN: ROLES, WIN CONDITIONS, PVP & COMMS — The Dead Lift

> Authoritative multiplayer design proposal for **core archetype**, **8–10 friend role balance**, **win-condition resolution**, **open-but-costly PvP**, and **floor/comms architecture** for **The Dead Lift** (`GAME_TITLE` in `src/config/game.ts`).
> Synced directly with `specs/PLATFORM_RESEARCH.md` (`#17`), `specs/DESIGN_LOOP_AND_RESHUFFLE.md` (`#19`), `specs/GAME_DESIGN_V2.md`, `specs/DESIGN_SPEC.md`, and `DEC-001`–`DEC-009`.
> **Status:** Proposal pending team sign-off. Do not mutate `src/**` or `convex/**` until approved.

---

## 0. Shared Baseline Contract (Synced with `DESIGN_LOOP_AND_RESHUFFLE.md`)

- **Target Lobby:** **`8–10` friends** (supports `4–12`), **`2` inmates/cell** (`4` floors at `8p`; `5` floors at `9–10p` with `1` Solo Cell at `9p`).
- **5-Beat Day Loop (`5` Days max):** `CHAPTER_CARD (4s)` → `PRE_DROP (5s)` → `DROP (8s active / 4s empty fast-pass)` → `LOCKDOWN (22s + 1.5s Ready-Skip)` → `PURGE (5s)`.
- **Shared Mechanics Reused Verbatim:** `CHOSEN PLATE` Banquet Manifest, voluntary `PIT CODE` (`CODE-KEPT` / `CODE-BREAKER` silent server flags), `Thermal Containment Override` (`THERMAL SCORCH` `#D4A72C/#C62828` | `CRYO-FREEZE` desaturated bone-steel `#858479/#E4E0D3` — **zero cyan!**), `SCORCHED` / `FROSTBIT` 1-Day scars, `BLOOD-STAINED` 1-Day portrait mark, `Cell Floor Blood Decal`, `PRIOR ALLY` / `PRIOR THREAT` reshuffle pip, `RIDE THE SLAB` (`8s` `RAIDER ON SLAB` intrusion → `1`-for-`1` displacement at `LOCKDOWN` start), `DUMP DOWN SHAFT` / `FORCE-EAT NOW` / `SEAL & KEEP`, and `CONTRABAND TRAY`.
- **`DEC-001` Lock:** Pure concrete-pit prison lore only. Zero zombie, virus, CEDA, bunker-pod, quarantine, or biohazard terminology; zero literal source-film titles, facility names, or character names.

---

## 1. Core Game Archetype for 8–10 Friends

### Side-by-Side Comparison (Models A / B / C)

| Dimension | Model A — Pure Pit Survival & Ideology | Model B — Full Hidden-Role Deduction (`6` Roles) | **Model C — Hybrid Survival + Light Wildcards (`RECOMMENDED`)** |
| --- | --- | --- | --- |
| **30-Second Pitch?** | **Yes** — *"Eat to survive, share or betray, optional Smuggler."* | **No** — 6 unique role abilities on top of scarcity, Thermal Override, and 5 items triggers onboarding overload. | **Yes** — *"Survive 5 Days, watch your plate, catch the Smuggler & Glutton."* Every card is **1 sentence**. |
| **Active Role Pool (`8–10p`)** | `INMATE` (+ optional `SMUGGLER` only) | `RATIONER`, `GLUTTON`, `SOLIDARIST`, `SMUGGLER`, `RAT`, `BUTCHER` | `INMATE` (+ Personal Contract) + **`SMUGGLER`** + **`GLUTTON`** *(+ **`KEEPER`** at `9–10p`)* |
| **Replayability (Match 5+)** | Low–Medium (pure binary gets predictable by Game 3–4 with the same friend group). | Very High (constant role variety, high chaos). | **High** (3-way faction tension + 6 Personal Contracts + daily Pit Protocols + `PIT CODE` choices). |
| **Cognitive Load inside `8s` Drop** | Very Low (cleanest). | High (risks *"overwhelming blur"* during panic timers). | **Low–Medium** (every player still presses the same 3–4 oversized buttons; roles change *incentives*, not UI layout). |
| **Scarcity-First Drama** | Very High | Medium (role powers can overshadow hunger math). | **Very High** (scarcity drives conflict; hidden goals bend *who* breaks `PIT CODE` and *when*). |
| **Lobby Preset Support** | Ship as **`PURIST`** toggle | Ship as **`DEDUCTION`** future/toggle mode | **Ship as `HYBRID` default** |

> **Recommendation: Adopt Model C (`HYBRID`) as the default preset for 8–10 friends**, with a 1-click Lobby Preset selector (`PURIST` = Model A, `HYBRID` = Model C **[Default]**, `DEDUCTION` = Model B for veterans).

---

### Model A — Pure Pit Survival & Ideology (Detailed Breakdown)
- **Core Premise:** No secret traitors besides an optional `1 × SMUGGLER`. Tension comes purely from **math vs. morality**:
  - **Theoretical Co-op Math Proof:** With current locked scarcity `rations = Math.max(1, Math.floor(alive * 0.65))` (`8p → 5 plates/day`), **not everyone can eat every day** (`3` inmates go hungry daily). Yet over `5` Days (`25` total plates = `7` inmates eating `3` meals + `1` eating `4` meals), starting at `65 HUNGER` (`-35/purge`, clamped at `0..100`, `-30 HP` at `0 HGR`) lets a **strictly disciplined rotating lobby** carry **all `8` inmates alive through Day 5** (`70–100 HP`, max `1` starvation tick per `3`-meal inmate—e.g., skipping D1+D2 leaves `0 HGR / 70 HP`, then eating D3–D5 ends at `15 HGR / 70 HP`; skipping D1+D5 ends at `10 HGR / 100 HP`)!
  - **Wait — Why Scarcity Still Breaks Ideology:** One greedy `SEAL & KEEP`, one `TAINTED CAN`, or one selfish `LVL 01` refusing to `PASS RATION DOWN` collapses that fragile rotation math immediately, forcing everyone below into panic violence.
- **Pros:** Unmatched purity; teaches the pit metaphor instantly; zero "memorize a wiki" friction.
- **Cons:** After 3–4 matches, friend groups crack the rotation spreadsheet and games flatten unless players intentionally troll.

---

### Model B — Hidden Roles Social Deduction (Full 6-Role Pool)
> Inspired by high-replayability social deduction lobbies (team + selfish wildcards + enforcers). Kept strictly as an optional **`DEDUCTION`** preset or V3 expansion—not recommended as Day-1 default because layering 6 custom role rules atop `Thermal Containment Override` + 5 items blurs `8s` Drop decisions.

| Role *(Alt Label)* | Team / Alignment | `8p` / `9p` / `10p` Count | Floor Seeding Band (Day 1) | 1-Sentence Ability / Passive | Win Condition |
| --- | --- | --- | --- | --- | --- |
| **`RATIONER`** *(Inmate)* | **Pit Majority** | `3` / `4` / `4` | Any (fills remaining slots) | Standard inmate; starts with `1` of 5 items + optional Personal Contract. | Alive after Day 5 `PURGE` (or `LAST_ALIVE`), no Smuggler heist. |
| **`THE SOLIDARIST`** *(Sosyalist)* | **Pit Majority** | `1` / `1` / `2` | `LVL 02..N-1` (spread across floors) | `PASS RATION DOWN` gives receiver **`+5` bonus `HGR` & `-10` `PANIC`**; `CCTV PEEK` displays `[CODE: CLEAN \| FLAGGED]` stamp on watched floor (no exact role leak). | Alive after Day 5 **AND** `>= 50%` of lobby alive **AND** remained `CODE-KEPT`. |
| **`THE SMUGGLER`** *(Mesajcı)* | **Solo Heist** | `1` / `1` / `1` | `LVL 02..N-1` *(never `LVL 01` Day 1)* | Sees exact `CONTRABAND TRAY` status through shaft feed even on `INTERCOM STATIC` days; `-10 PANIC` when tray passes untouched past their cell. | `CONTRABAND TRAY` reaches bottom untouched **`2×`** (or `1×` Day 2+ if `10p` & Smuggler on `LVL N`) while **alive**. |
| **`THE GLUTTON`** *(Yiyici)* | **Solo Greed** | `1` / `1` / `1` | `LVL 01..N-2` *(never bottom Day 1)* | `SEAL & KEEP` Thermal HP cost halved (`-9 HP` instead of `-18 HP`), **still stamps `SCORCHED`/`FROSTBIT` scar!** `SCRAPE TRAY` gives `+15 HGR`. | Alive after Day 5 `PURGE` **AND** ate `>= 3` rival/extra plates *or* survived `>= 2` Thermal Overrides. |
| **`THE RAT`** *(Saboteur)* | **Chaos / Warden's Asset** | `1` / `1` / `1` | Any except same cell as `SMUGGLER` | `1×/match` **Spoof Telemetry**: forge `1` fake pit-wide Weight-Sensor Alarm on a chosen target floor (`LVL X`) without eating a plate; immune to `INTERCOM STATIC`. | At least **`50%` of lobby eliminated** by Day 5 `PURGE` (or `<= 3` alive) while `RAT` survives (`+350`). |
| **`THE BUTCHER`** *(Executioner)* | **Solo Predator** | `1` / `0` *(or replace `RAT`)* / `1` | `LVL 01..N-1` *(never with `SMUGGLER` Day 1)* | Starts with a guaranteed **`CROWBAR`** (overrides lobby pick) + deals **`+5` bonus `SHOVE`/`CROWBAR` dmg**; corpse-looting grabs **all** unspent charges instead of `1`. Still emits noise & **`BLOOD-STAINED`**. | Score **`>= 2` eliminations** (`SHOVE`/`CROWBAR`/`TAINTED CAN`) **AND** finish alive (`LAST_ALIVE` or Day 5). |

- **8–10p Distribution Summary (Model B):**
  - `8p`: `3 RATIONER` + `1 SOLIDARIST` + `1 SMUGGLER` + `1 GLUTTON` + `1 RAT` + `1 BUTCHER` (`4` floors; wildcards split so **no cell starts with 2 solo/chaos roles**).
  - `9p`: `4 RATIONER` + `1 SOLIDARIST` + `1 SMUGGLER` + `1 GLUTTON` + `1 RAT` + `1 BUTCHER` (`5` floors; Solo Cell reserved for a `RATIONER` or `SOLIDARIST`).
  - `10p`: `4 RATIONER` + `2 SOLIDARIST` + `1 SMUGGLER` + `1 GLUTTON` + `1 RAT` + `1 BUTCHER` (`5` floors; `2` Solidarist anchors stabilize the bloodbath).
- **Risk Note:** With `1 BUTCHER` + `1 RAT` + `1 GLUTTON` + `1 SMUGGLER` simultaneously, `PIT CODE` collapses fast into paranoia brawls—fun as a **"Weekend Chaos" preset**, risky as first-time onboarding.

---

### Model C — Hybrid Core Survival + Light Secret Roles & Personal Contracts *(RECOMMENDED)*

**Why it wins for 8–10 friends:** Keeps **90% of the lobby playing clean, legible survival** while injecting just enough **3-way ideological friction** (`SURVIVE & CODE` vs. `HEIST` vs. `GREED`) so no two nights feel the same—and every role fits in **1 crisp sentence** inside the cockpit header.

#### The 30-Second Lobby Pitch (Read Aloud on Discord)
> *"You're in a vertical concrete pit for 5 Days, 2 per cell. Each day The Slab drops your chosen dishes—fewer than there are mouths. Eat your own plate to keep the Pit Code, steal someone's plate or hoard and you risk burns, scars, and revenge after tonight's reshuffle. Most of you are **Inmates** with a secret bonus contract trying to survive Day 5. One of you is the **Smuggler** trying to slip the sealed Contraband Tray to the bottom untouched twice. One of you is the **Glutton** who only wins if they gorge past the Code and live. At 9–10 players, one **Keeper** checks CCTV for Code-Breakers. Don't trust the loud voice on Discord—trust the scars."*

#### Exact 8–10 Player Roster (Model C — Default `HYBRID` Preset)

| Role | `8p` | `9p` | `10p` | Day-1 Floor Band | 1-Sentence Role Card (Shown Privately) | Alignment & Primary Win Condition |
| --- | --- | --- | --- | --- | --- | --- |
| **`INMATE`** | **`6`** | **`6`** | **`7`** | Any *(fills open slots)* | *"Survive 5 Days and complete your secret Personal Contract."* | **Pit Majority** — Alive after Day 5 `PURGE` (or `LAST_ALIVE`), no Smuggler heist. |
| **`SMUGGLER`** | **`1`** | **`1`** | **`1`** | `LVL 02..N-1` *(never `LVL 01` Day 1)* | *"Deliver the sealed `CONTRABAND TRAY` untouched to the bottom `2×` while alive."* | **Solo Heist** — Immediate solo victory on `2nd` intact delivery (`1×` Day 2+ shortcut if `10p` & Smuggler stands on `LVL N`). |
| **`GLUTTON`** | **`1`** | **`1`** | **`1`** | `LVL 01..N-2` *(never bottom Day 1)* | *"Stay alive to Day 5 after stealing `3` rival/extra plates—`SEAL & KEEP` hurts you less, not your scars."* | **Solo Greed** — Live through Day 5 `PURGE` with **`gluttonQuota >= 3`** (`+1` per rival `CHOSEN PLATE` eaten, `+1` per `SEAL & KEEP` endured; halves thermal HP to `-9 HP`, still stamps `SCORCHED`/`FROSTBIT` scar!). |
| **`KEEPER`** | `0` *(opt)* | **`1`** | **`1`** | `LVL 02..N-1` *(never w/ `GLUTTON` Day 1)* | *"Keep the `PIT CODE`: your `CCTV PEEK` reveals `[CODE: CLEAN \| FLAGGED]` without naming roles."* | **Pit Enforcer (Majority+)** — Alive after Day 5 **AND** `CODE-KEPT` **AND** (`>= 50%` initial lobby alive **OR** `0` living `GLUTTON`/`SMUGGLER`). |

*(Note: For **`4–7` player** small lobbies, automatically disable `GLUTTON` and `KEEPER` → fall back cleanly to `N-1 INMATES + 1 SMUGGLER`.)*

#### Synced Personal Contracts (`INMATE`s Only — `+200` Dossier Points)
Updated from `GAME_DESIGN_V2.md` §5 to lock directly into `DESIGN_LOOP_AND_RESHUFFLE.md` (zero early endings, pure replayability hooks):

| Contract | Completion Criteria | Link to `DESIGN_LOOP_AND_RESHUFFLE.md` |
| --- | --- | --- |
| **`WITNESS`** | Complete `2` live `CCTV PEEK` scans (`1+` during an active theft, breach, or alarm). | Unmasks `GLUTTON` / `SMUGGLER` bluffs on Discord. |
| **`CLEAN HANDS`** | Finish **alive** while keeping **`CODE-KEPT`** (`0` rival plates, `0` strikes/kills, `0` `SEAL & KEEP`). | Ideological purity flex; earns instant trust if `KEEPER` peeks you! |
| **`BREADLINE`** | Send `1+` `PASS RATION DOWN` (or `DUMP DOWN SHAFT`) and survive `1+` more `PURGE`. | Makes upper floors genuinely altruistic on Days 1–3. |
| **`PLATE PROTECTOR`** | Eat your **own** `CHOSEN PLATE` once **OR** breach `1` `CONTRABAND TRAY`. | Anchors personal plate drama & hot-potato tray breaks. |
| **`ENFORCER`** | Land `2` control plays (`CROWBAR`, `ZIP-TIES`, `SHOVE` knockback, or `WINCH CABLE` swap/snag). | Rewards decisive Day 2–4 policing against breakers. |
| **`BOTTOM DOG`** | End any Day on `LVL N` and finish the match **alive**. | Turns dreaded bottom spawns into a pride story. |

*Notice how **`CLEAN HANDS`** vs. **`GLUTTON`**, and **`KEEPER`**'s `[CODE: FLAGGED]` CCTV stamp, create layered suspicion automatically:* a player flagged by `KEEPER` could be the **`SMUGGLER`**, the **`GLUTTON`**, OR just a desperate starving **`INMATE`** who ate a rival's broth once on Day 2!

---

## 2. Exact Win Conditions & Multi-Winner vs. Solo-Winner Rules

### Ending Structure Options
- **Option A — Strict Solo Winner Only (`LAST_ALIVE` / `SMUGGLER`):** *Only 1 person wins.* **Rejected:** drives degenerate Day 1–3 kill-fests and invalidates cooperation/`PIT CODE` runs.
- **Option B — Pure Shared Co-Op Survival:** *All living players tie as winners.* **Rejected:** flattens tension when top-floor gluttons coast behind passive survivors.
- **Option C — Deterministic Tiered Resolution with Co-Wins + Wildcard Hijack *(`RECOMMENDED`)*:** One crisp winner banner + role-specific co-win eligibility so **cooperation pays, betrayal pays, and matches NEVER end abruptly on Day 1**.

### Exact Anti-Anticlimax Guardrails
1. **No Day-1 Ending Lock:** `SMUGGLER`'s `1`-delivery `LVL N` shortcut (`10p` lobbies) activates **only on `Day >= 2`**. On Day 1, even an intact tray landing on `LVL N` with the Smuggler standing there advances progress to **`SMUGGLER PROGRESS: 1/2`**—guaranteeing **every friend plays at least 2 full Days**!
2. **Minimum Tension Broadcast:** After `SMUGGLER: 1/2`, top status bar & Pit Cross-Section lock to pulsing amber/red (`SMUGGLER: 1/2 — CRACK THE TRAY`). Nobody loses silently without warning.
3. **No Instant "Untouched Dish" Cheese:** A regular `CHOSEN PLATE` arriving untouched never ends the match abruptly (see **`EXEMPLARY PIT`** feat below).
4. **Dead Smuggler/Wildcard Safety:** If the `SMUGGLER` dies, intact deliveries still display `TRAY ARRIVED — NO OWNER?` *(do **not** reveal role death until `ENDED`!)* so living players stay paranoid until Day 5—while internally the Smuggler can **no longer win**.

### Deterministic Resolution Priority Table (Exact Phase Hooks)

Evaluated in strict top-to-bottom order—first match transitions `phase -> ENDED` and freezes the match:

| Priority | Checked At | Trigger ID | Exact Condition | Primary Banner | Who Earns Winner Bonus (`+pts`) |
| --- | --- | --- | --- | --- | --- |
| **1** | **`LOCKDOWN` Start** *(Days 2–5)* | **`SMUGGLER_WIN`** | `contrabandIntact === true` **AND** `smuggler.alive` **AND** (`smugglerDeliveries >= 2` **OR** `[playerCount >= 10 && day >= 2 && smuggler.floor === totalFloors]`) | **`CONTRABAND DELIVERED — SMUGGLER WINS`** | **`SMUGGLER`** (`+600` solo heist). All other roles lose primary objective (still ranked by Dossier score). |
| **2** | **`PURGE` End** *(Days 1–5)* | **`ALL_DEAD`** | `aliveCount === 0` after Gas Blackout ticks | **`PIT CONSUMED ALL`** | None (`+0` win bonus). Highest Dossier score stamped **`TOP CORPSE`**. |
| **3** | **`PURGE` End** *(Days 1–5)* | **`LAST_ALIVE`** | `aliveCount === 1` | **`LAST INMATE STANDING`** | The **1** survivor (`+400` solo bonus; `+500` if `GLUTTON` with quota met). *(Takes precedence over Day 5 co-win.)* |
| **4** | **`PURGE` End** *(Day 5 only)* | **`DAY_5_SURVIVAL`** | `aliveCount >= 2` (and no `SMUGGLER_WIN`) | **`DAY 05 CLEARED — SURVIVORS WIN`** *(appends **`// GLUTTON FED`** if Glutton also hit quota)* | **Role Truth Table below** (`INMATE`s, `KEEPER`, `GLUTTON` co-wins resolved independently!). |

#### Day 5 `DAY_5_SURVIVAL` Role Payout Truth Table
| Role | Survives Day 5, Goal Met | Survives Day 5, Goal **Failed** | Dead Before Day 5 End |
| --- | --- | --- | --- |
| **`INMATE`** | **WIN** (`+250`, plus `+200` if Contract completed) | *(Surviving IS primary goal!)* | **LOSS** (ranked by Dossier score + Contract if non-survival goal met) |
| **`KEEPER`** *(Model C)* | **WIN** (`+350` — alive + `CODE-KEPT` + `[alive >= ceil(N/2) OR 0 living wildcards]`) | **PARTIAL / NO ROLE BONUS** (`+100` survival consolation; failed oath if `CODE-BREAKER` or too many dead) | **LOSS** |
| **`GLUTTON`** *(Model C)* | **CO-WIN HIJACK** (`+400` — alive + `gluttonQuota >= 3`; tags banner **`// GLUTTON FED`**; *if `aliveCount < ceil(N * 0.4)` upgrades to **`GLUTTON DOMINANT`**!*) | **LOSS** (`+0` win bonus; `+50` per stolen/extra plate kept) | **LOSS** |
| **`SMUGGLER`** | *(Won early via Priority #1)* | **LOSS** (`+0` win bonus; `+150` per intact delivery achieved) | **LOSS** |
| **`RAT`** *(Model B)* | **WIN** (`+350` — alive + `>= 50%` lobby eliminated) | **LOSS** (`+0`) | **LOSS** |
| **`BUTCHER`** *(Model B)* | **WIN** (`+400` — alive + `>= 2` eliminations) | **LOSS** (`+0`) | **LOSS** |

#### The "Untouched Dish / Message" Collective Feat (`EXEMPLARY PIT`)
How to honor the emotional myth of sending an **untouched meal** down to the bottom *without* abrupt 60-second cheese wins:
- **Condition:** On **Day 2–5**, **ALL living inmates on `LVL 01..N-1` stay `CODE-KEPT` during `DROP`** **AND** **`>= 1` non-contraband `CHOSEN PLATE` reaches `LVL N` intact** (owner doesn't need to be on `LVL N`—even better if passed to a bottom stranger!).
- **Reward (Non-Ending, High Drama):** Triggers a rare pit-wide siren chime **`THE MESSAGE ARRIVED — PIT CODE HONORED`**:
  - Next Day spawns **`+1` bonus ration** on The Slab (`WARDEN PAUSE`),
  - Every living inmate calms **`-15 PANIC`**,
  - Unlocks the prestigious **`EXEMPLARY PIT`** Dossier stamp on Day 5 *(+150 Dossier bonus to everyone who stayed `CODE-KEPT`)*.
- *Why this sings:* Tempts `GLUTTON` and starving inmates all the more—trying to pull off an `EXEMPLARY PIT` run with 10 friends shouting over Discord is pure gaming gold!

#### Dead Inmate Retention (Zero Alt-Tabbing for 8–10 Friends)
Matches run `~4–6 min`, so an early Day-2 death waits only `~2.5 min`—still, keep dead friends actively entertained:
1. **Live CCTV Switcher:** Free unrestricted camera switching across all living cells (does **NOT** trigger red `REC` lights on living players).
2. **`SURVIVOR POOL` Call:** 1 free click per Day picking `NEXT TO FALL` + `SUSPECTED SMUGGLER` (results revealed only at `ENDED`; awards `+150` **`DEAD PROPHET`** Dossier bonus for bragging rights).
3. **`DEAD [SPECTATOR]` Chat:** Isolated text channel invisible to living inmates.
4. **Role Concealment Until `ENDED`:** When someone dies, their pit badge prints **`ELIMINATED — ROLE: ???`** *(never leaks `SMUGGLER` or `GLUTTON` early!)*.

---

## 3. PvP / Attacking Rules ("Should attacking each other be free?")

### Compare 3 Combat Models

| Model | Rule Summary | Day-1 RDM Risk | Day 3–5 Desperation Drama | Verdict |
| --- | --- | --- | --- | --- |
| **Option A — Free-For-All Brawl** | Click attack anytime; high dmg, zero recoil, zero evidence, zero noise. | **Fatal** — friends spawn-kill cellmates for laughs on Day 1, leaving 4 dead spectating for 4 minutes. | Medium (feels sloppy, no tactical tension). | **Rejected** |
| **Option B — Item-Only Combat** | Hard lockout unless carrying `CROWBAR`, `TAINTED CAN`, or `ZIP-TIES`. | None | **Low** — once items spend or on unarmed cells, cornered rivals stare helplessly at the last plate. | **Rejected** |
| **Option C — Open-but-Costly Tactical Violence** | **Always allowed** (armed `CROWBAR` or unarmed **`SHOVE / BRAWL`**), **heavily priced** by recoil HP, attacker Panic, loud shaft noise, `BLOOD-STAINED` 1-Day marks, floor blood decals, and Warden Weight Penalty. | **Near Zero** (killing a healthy Day-1 cellmate wrecks *your own* HP, Panic, reputation, and Day-2 floor!). | **Electric** — desperate Day 3–5 ambushes, last-plate shoves, and bloody revenge arcs feel earned. | **`RECOMMENDED`** |

---

### Exact Option C Combat Specification (Synced with `DESIGN_LOOP_AND_RESHUFFLE.md`)

> **UI Simplicity Guardrail:** During `8s` `DROP`, add at most **1 compact secondary button** (`SHOVE`) alongside the oversized Slab actions—keeping max `4` crisp click targets inside the panic window. Zero stance micro-trees during `DROP`!

| Action | Availability | Target Effect | Attacker Cost & Counter-Risk | Evidence / Noise / Moral Receipt |
| --- | --- | --- | --- | --- |
| **`SHOVE`** *(Unarmed, `DROP`)* | `1/Drop`, alive cellmate (or `RAIDER ON SLAB`) | **`-10 HP`** + **`2.0s` Slab knockback** *(blocks Slab clicks for 2s; steals contest!)*, `+12 PANIC` victim. | **`-5 HP` recoil** *(doubles to **`-10 HP`** automatically if victim is `STEADY`/`WELL-FED` w/ `HP >= 50` and not `RESTRAINED`!)* + **`+10 PANIC`**. | Broadcasts **`THUD ON LVL X`** (`ABOVE`/`BELOW` hear it!). No `BLOOD-STAINED` mark *unless* killing blow (`HP <= 0`). Flags `CODE-BREAKER` if first-strike on `CODE-KEPT`. |
| **`BRAWL`** *(Unarmed, `LOCKDOWN`)* | `1/Lockdown`, alive cellmate | **`-15 HP`**, `+15 PANIC` victim. *(Finishes weakened rivals!)* | **`-8 HP` counter-dmg** *(0 recoil only if victim is `RESTRAINED` by `ZIP-TIES` OR `HP < 30 BLEEDING`)* + **`+12 PANIC`**. | Broadcasts **`STRUGGLE ON LVL X`** pit-wide. Stamps **`BLOOD-STAINED` (1 Day)** + **Cell Floor Blood Decal** on `LVL X`. Flags `CODE-BREAKER` if first-strike. |
| **`CROWBAR STRIKE`** *(Item, `1/day`)* | `DROP` or `LOCKDOWN` *(shared daily charge w/ Intimidate)* | **`-30 HP`**, `+20 PANIC` victim. *(Pure weapon advantage — zero recoil!)* | **`0` recoil HP**, **`+10 PANIC`** attacker. | Broadcasts **`STRUGGLE ON LVL X`**. Stamps **`BLOOD-STAINED` (1 Day)** + **Cell Floor Blood Decal**. Flags `CODE-BREAKER` if first-strike. |
| **`CROWBAR INTIMIDATE`** *(Item, `1/day`)* | `DROP` only | **`0 HP`**, **`4.0s` Slab action block**, `+8 PANIC` victim. | `0` recoil HP, `+4 PANIC` attacker. | Loud metal clang (`THREAT ON LVL X` on adjacent floors). No `BLOOD-STAINED`. |
| **`ZIP-TIES`** *(Item, `2/match`)* | `DROP` (`8s`) or `LOCKDOWN` (`10s`) | Full action lock (`RESTRAINED`), `+20 PANIC` victim. *Makes `BRAWL` free of recoil!* | `1` charge spent. | Quiet restraint (only cellmate & `CCTV PEEK` witness it — **great counter-play vs. violent cellmates**!). |
| **`TAINTED CAN`** *(Item, `1/match`)* | `DROP` (laces next Slab plate) | Delayed **`-30 HP` + `+20 PANIC`** at `LOCKDOWN` start + lingering **`POISONED` (`-10 HP`/Purge)**. | `1` charge spent (risks hitting yourself or an ally!). | **Silent assassination** (`[LACED]` pip visible only to user). No `BLOOD-STAINED` mark! |
| **`RIDE THE SLAB` Intrusion** *(1/match)* | Final `2s` of `DROP` → `8s` on `LVL Y` | Rider gets **`1` kinetic action** (`SHOVE`, `CROWBAR`, hand ration, or crack/guard tray) before `1`-for-`1` displacement. | **`-10 HP` landing** *(waived w/ unspent `WINCH CABLE`)* + **`+15 PANIC`**. | Pit-wide **`SHAFT WEIGHT ANOMALY: LVL X → Y`** + normal attack receipts. |

*Self-Defense Exemption (`PIT CODE`):* Striking or shoving a cellmate who **already attacked you this Day** (or already bears `BLOOD-STAINED` / `SCORCHED` / `FROSTBIT` receipts) **does NOT flag the defender as `CODE-BREAKER`**, preserving `KEEPER` oaths and `CLEAN HANDS` contracts *(kills/first-strikes still void `CLEAN HANDS`)*. Defensive blows **still stamp `BLOOD-STAINED`**—fueling courtroom drama (*"I had blood on my hands because HE swung first!"*).

### Corpse-Looting & Kill Consequences (Anti-RDM Math)
When any attack reduces a cellmate to `0 HP` (`ELIMINATED`):
1. **Loot Drop (Juicy but Bounded):**
   - **Transfers `100%` of victim's `pocketRations`** *(already sealed — bypasses Thermal Override!)*.
   - **Transfers `1` random unspent consumable charge** from `{PILLS, ZIP-TIES, WINCH CABLE}` *(does NOT duplicate `CROWBAR` beyond `1/day` and destroys unspent `TAINTED CAN` so killers don't become unstoppable terminators)*.
2. **Severe Killer Toll:**
   - **`+20 PANIC` kill shock** *(instant jump toward `SHAKEN`/`PARANOID`)*
   - **`BLOOD-STAINED` portrait (1 full Day)** + **permanent-for-1-day Cell Floor Blood Decal** on `LVL X`
   - **Warden Weight Penalty** *(pushed into lower-half reshuffle pool on Day `N+1`!)*
   - Victim's future Slab slot turns into **`[EMPTY SEAT // CALLSIGN]`** (`+10 PANIC` morbid guilt if eaten)
   - Pit-wide chime: **`FLATLINE DETECTED — LVL X`** *(exact killer hidden if `2` others present via raid, obvious in normal `2`-person cell — **huge anti-RDM deterrent**!)*

#### Anti-RDM EV Proof: Day 1 Spawn-Kill vs. Day 4 Desperation Kill
- **Mindless Day-1 Kill (`SHOVE`/`BRAWL` chase on healthy `100 HP` cellmate across Days 1–3, `1/phase` cooldown):**
  - Needs multiple phases (`4× SHOVE` [`40`] + `4× BRAWL` [`60`] = `100 dmg`), absorbing **`-59 HP` cumulative recoil** (`10+8+10+8+10+8+5+0` → attacker ends at **`41 HP`**, barely above `BLEEDING`!), **`+88 PANIC`** (`4×10 + 4×12`, straight into `PARANOID`!), **`BLOOD-STAINED`**, **`0` pocket rations looted on Day 1**, **`FLATLINE DETECTED — LVL X`** instantly outing them to 7 friends, and **Warden Weight Penalty** dropping them toward `LVL 04/05` next Day! **Result: catastrophic throw.**
- **Calculated Day-4 Kill (`CROWBAR` + `SHOVE` on `35 HP` hoarder):**
  - Attacker finishes target in `1` `CROWBAR STRIKE` (`-30 HP`, `0` recoil) + `1` `SHOVE` (`-10 HP`, `-5 HP` recoil since target `<50 HP` — or `0` recoil if `<=30 HP`), steals **`2` sealed pocket rations + `1` `PILLS` charge** (cures panic & heals `+15 HP`!), avoids Day-5 starvation, and **actually survives** — *if* they can talk their way out of the blood on their hands. **Result: unforgettable thriller.**

---

## 4. Floor Assignment & Comms for 8–10 Friends

### Floor Grid Trade-Off: `2` Inmates/Floor vs. `1` Inmate/Floor

| Metric | **`2` Inmates/Floor (`4–5` Floors) — `RECOMMENDED`** | `1` Inmate/Floor (`8–10` Floors) |
| --- | --- | --- |
| **Floors (`8p` / `9p` / `10p`)** | `4` / `5` *(1 Solo Cell)* / `5` | `8` / `9` / `10` |
| **Max Wait While Slab Drops** | `24–32s` *(fast, watch Manifest burn-down + CCTV)* | **`56–72s`** *(bottom players zone out on their phone)* |
| **Typical Match Length (5 Days)** | **`~4m 48s–5m 32s`** *(sweet spot for rapid rematches)* | **`~7m 30s–9m 15s`** *(fatigues quick session loops)* |
| **Cellmate Tension** | **Peak** — Crowbar standoffs, `SHOVE` plate-fights, `ZIP-TIES`, `BLOOD-STAINED` wakeups, hot-potato `CONTRABAND TRAY` blame! | **Zero** — nobody to shove, intimidate, zip-tie, or frame for a cracked tray! |
| **Role & Blame Ambiguity** | **Rich** — `2` suspects per alarm/breach forces real interrogation. | **Broken** — `BREACHED ON LVL 03` outs the lone inmate with `100%` certainty. |
| **Cockpit Layout (`100dvh`)** | Crisp, legible concrete cross-section at desktop & tablet. | Cramped micro-bars requiring vertical scroll (breaks `100dvh` rule). |

> **Recommendation: Lock `2` inmates/floor (`ceil(alive / 2)` dynamic contraction).** On Day 5 at `8–10p`, `2–4` survivors collapse into **`2` adjacent floors**—zero dead buffer zones!

### Solo Cell Rules (`9p` Day 1 or Any Odd `aliveCount`)
- **Zero competition** for remaining rations, `SCRAPE TRAY`, or `CONTRABAND TRAY`.
- **`PANIC_SOLO_GAIN = +8`** at `PURGE` (mild isolation hum).
- **Free Daily `CCTV PEEK`:** Costs **`0` battery charges** while in a Solo Cell (still max `1/Drop`) — turns lonely cells into high-value scouting hubs!
- **Blame Risk:** Any `HOARD`, `THERMAL ALARM`, or `CONTRABAND TRAY BREACH` on a Solo Cell has **100% blame clarity** (zero cellmate scapegoat).
- **Seeding Guardrail (Model C/B):** Never place a `SMUGGLER` or `GLUTTON` alone in Day 1's `9p` Solo Cell — assign `9p` Day-1 Solo Cell to an `INMATE` or `KEEPER`.

### Voice & Comms Architecture (Discord Voice Reality vs. Strict Shaft Intercom)

| Comms Model | How Friends Play | Pros | Cons |
| --- | --- | --- | --- |
| **Option A — Strict In-Game Vertical Shaft Intercom Only** | Mute Discord; talk only inside `ABOVE` / `CELL` / `BELOW` text tabs. | Purest vertical claustrophobia & realism. | Friend groups resist constant muting; slows fast `8s` banter & laughs. |
| **Option B — Open Global Voice / Chat Only** | Global chat + open Discord, remove shaft tabs. | Zero friction. | Kills sneaky floor-to-floor side deals & lowers strategic depth for mic-less players. |
| **Option C — Discord-Compatible Dual Layer *(`RECOMMENDED`)*:** | **Assume Discord voice stays open** + keep isolated **`ABOVE` / `CELL` / `BELOW` intercom** & 1-tap Quick Pings + **unforgeable visual secrets**. | Hilarious courtroom lying on open voice *AND* covert back-channel deals in shaft chat! Works with OR without mics. | Relies on honor system against screen-sharing (standard for all social deduction games). |

#### 4 Rules That Make Discord Voice *Enhance* (Not Break) *The Dead Lift*
1. **Unforgeable Private Visual Receipts:** Talking loudly on Discord cannot forge a **`CHOSEN PLATE` theft log**, a **`SCORCHED`/`FROSTBIT` scar**, a **`BLOOD-STAINED` hand**, a **`[CODE: FLAGGED]` CCTV readout**, a **`[LACED]` pipe-icon**, or **`PANIC >= 65` spoofed red blips**! Friends lie freely on voice until someone *shows up next to them after reshuffle* and catches the mark.
2. **Covert Shaft Back-Channel:** Even on open Discord, `ABOVE` / `CELL` / `BELOW` text tabs stay strictly isolated per floor—so you can secretly offer `PASS RATION DOWN` or plot a `WINCH CABLE` raid with `LVL-1` *while* pretending to be broke on voice!
3. **1-Tap Quick Shaft Pings (Zero-Typing Panic Aid):** `SAVE MINE`, `MERCY`, `CODE BREAKER?`, `CRACK TRAY` buttons sit directly beside the intercom during `PRE_DROP` & `DROP` (works smoothly on mobile/no-mic nights too).
4. **Hard Anti-Spoil Death Rule + Lobby Toggle:**
   - **Never reveal a dead inmate's role until `phase === "ENDED"`** (`ELIMINATED — ROLE: ???`).
   - Add a lightweight **Lobby Comms Banner Toggle**: **`OPEN DISCORD`** *(Default — full banter, rely on hidden receipts)* vs. **`STRICT SHAFT`** *(House-rule reminder badge: mute voice during `DROP`/`LOCKDOWN`, unmute during `PURGE`/`ENDED`)*.

---

## 5. Cross-Spec Sync Delta (Pending Team Sign-Off — Do Not Edit Code Yet)

> Consolidated contract delta bridging `GAME_DESIGN_V2.md`, `DESIGN_LOOP_AND_RESHUFFLE.md`, and this spec for **Track A (`src/config/game.ts`, `convex/schema.ts`)** and **Track B (HUD/Icons)**:

| Layer | Proposed New / Changed Key | Value / Type | Notes |
| --- | --- | --- | --- |
| **Preset** | `LOBBY_PRESET` | `"PURIST" \| "HYBRID" \| "DEDUCTION"` | Default **`"HYBRID"`** (Model C). |
| **Roles** | `role` | `"INMATE" \| "SMUGGLER" \| "GLUTTON" \| "KEEPER" \| "RAT" \| "BUTCHER"` | Returned ONLY to owner until `phase === "ENDED"`. Dead badges show `ROLE: ???`. |
| **Glutton** | `GLUTTON_QUOTA` / `GLUTTON_THERMAL_HP` | `3` / `9` | Rival/extra plates eaten or `SEAL & KEEP` count; halved burn still stamps `SCORCHED`/`FROSTBIT`. |
| **Smuggler** | `SMUGGLER_SHORTCUT_MIN_DAY` | `2` | Prevents Day-1 instant win on `10p` `LVL N` shortcut. |
| **Keeper** | `KEEPER_CCTV_CODE_PING` | `boolean` (`true`) | Shows `[CODE: CLEAN \| FLAGGED]` on `CCTV PEEK` without leaking exact role. |
| **PvP (`SHOVE`)** | `SHOVE_DROP_DMG` / `RECOIL` / `KNOCKBACK_MS` | `10` / `5` (`10` if target `HP>=50`) / `2000` | `1/Drop`; loud `THUD ON LVL X`; no blood unless lethal. |
| **PvP (`BRAWL`)** | `BRAWL_LOCKDOWN_DMG` / `RECOIL` / `PANIC` | `15` / `8` (`0` if restrained/`<30 HP`) / `12` attk, `15` vic | `1/Lockdown`; `BLOOD-STAINED` + Floor Blood Decal. |
| **Loot** | `CORPSE_LOOT_POLICY` | All `pocketRations` + `1` random unspent `{PILLS, ZIP-TIES, WINCH CABLE}` | Never dupes `CROWBAR`; destroys unspent `TAINTED CAN`. |
| **Collective Feat** | `EXEMPLARY_PIT_BONUS_RATIONS` | `+1` ration + `-15 PANIC` + `+150` score | Fires on Day 2–5 if all above `CODE-KEPT` & `>=1` `CHOSEN PLATE` reaches `LVL N` untouched. |
| **Comms** | `COMMS_MODE` | `"OPEN_DISCORD" \| "STRICT_SHAFT"` | Default `"OPEN_DISCORD"`; informational house-rule badge + keeps `ABOVE/CELL/BELOW` isolated. |
| **Spectator** | `survivorPoolGuess` | `{ nextOutId?, smugglerId? }` | Dead-only daily brag-rights prediction (`+150` `DEAD PROPHET` Dossier bonus). |
| **Dossier Stamps** | New Badges | `GLUTTON FED`, `EXEMPLARY PIT`, `OATH KEEPER`, `DEAD PROPHET`, `TOP CORPSE` | Rendered in `#B8C94A` / `#D4A72C` / `#C62828` bone-stencil style (`DEC-001` compliant). |

### Final `DEC-001` & Coordination Check
- **Zero** zombie/virus/CEDA/bunker-pod/quarantine/biohazard terms.
- **Zero** literal source-film titles, facility names, or character names.
- **Zero** cyan/blue/purple/neon visuals (`CRYO-FREEZE` strictly `#858479` / `#E4E0D3`).
- Synced 100% with `DESIGN_LOOP_AND_RESHUFFLE.md` timings, carryover badges (`SCORCHED`, `FROSTBIT`, `BLOOD-STAINED`, `PRIOR ALLY/THREAT`), `PIT CODE`, `CHOSEN PLATE`, `Thermal Containment Override`, and `RIDE THE SLAB`.
