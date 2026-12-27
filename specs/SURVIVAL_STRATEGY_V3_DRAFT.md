> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# SURVIVAL-STRATEGY V3 DRAFT — The Dead Lift

> Unified V3.0 design draft synthesizing board consensus `#39`–`#46` onto the live 2D Concrete Cell codebase (`5679db8` + Wave 3 unification).
> **Status:** **LOCKED (`D1=A, D2=A, D3=A, D4=A` — `DEC-017`–`DEC-020`).** Ready for V3.0 implementation.
> **Guardrail (`DEC-001`):** Pure vertical concrete prison pit & descending ration slab only. *L4D2* = HUD styling ONLY (`#0C0D0B`/`#161814`/`#1D201A`/`#2C3028`/`#E4E0D3`/`#858479`/`#B8C94A`/`#D4A72C`/`#C62828`; `CRYO_FREEZE` = bone-steel `#858479`/`#E4E0D3`).

---

## 1. Core Shift (V2.0 → V3 Survival-Strategy)

| Pillar | Current V2.0 (Live) | V3 Survival-Strategy (Draft) |
| --- | --- | --- |
| **Elevator & Table** | Rectangular table (`TABLE_RECT ±96/±98`), `floor(alive * 0.65)` plates + `CONTRABAND TRAY` | **Circular central elevator (`SHAFT_RADIUS`)** with **all `N` large personal plates** + **`3–4` scarce Drinks/Carafes** centerpiece |
| **Vitals / HUD Bars** | `HP`, `HUNGER`, `PANIC` (3 bars) | **`HP`, `HUNGER`, `ENERGY`, `TRUST`** (4 bars; drops `PANIC` bar, reuses CRT static on `trust < 35 \|\| energy < 20`) |
| **Violence Rules** | Open Day-1 `SHOVE` / `BRAWL` / `CROWBAR` w/ recoil | **Day-1 `FORCE LOCKED`** against innocents; unlocked only by Hunger, Grudge, Proven Justice, or Day-2+ `AMBUSH` |
| **Waiting Floors** | Quick pings, `CCTV PEEK`, `SCRAPE TRAY` | **`PROPOSE PACT`** (`ABOVE`/`BELOW`), live Plate Burn-Down resentment, **`REST AT BUNK`**, `CCTV PEEK`, `SHAFT TRADE` |
| **Secret Roles** | `INMATE` + `SMUGGLER` + `GLUTTON` + `KEEPER` | **Secret `4v4` (`5v5` @ `10p`) Alignment:** `THE ORDER` (`ADİL`) vs. **`BLIND RAVAGERS`** (`KÖTÜCÜL`) |
| **Win Tension** | Day-5 survival / `SMUGGLER` 2× delivery | Complementary zero-dead-zone Day-5 **`totalHostileActs` + living parity** math (`ORDER` vs. `RAVAGERS`) |

---

## 2. Circular Elevator & Packed Feast Table

- **Geometry:** Circular concrete shaft hole & steel elevator (`SHAFT_RADIUS: 108` replacing `TABLE_RECT` collisions) rendered in 3/4 perspective on the 2D cell floor.
- **Outer Ring (`N` Large Personal Plates):** Every living inmate's chosen big plate sits visibly on the radial ring (`r ≈ 0.68`, `12` evenly spaced perimeter slots), tagged with owner label (`★ YOURS` in `#B8C94A` / `[OWNER]` in bone-steel).
- **Inner Centerpiece (`3–4` Scarce Shared Drinks/Carafes):** Replaces `CONTRABAND TRAY` in core `4v4`/`5v5` (`SMUGGLER` demoted to optional `10–12p` veteran toggle). Potency decays **`-20%` per drop past mid-pit** so lower floors bargain/race to save carafes:

| Drink / Carafe | Effect (Top Half) | Strategic Role |
| --- | --- | --- |
| **`BLACK COFFEE`** | `+40 ENR` | Fuels `WINCH`, double `CCTV`, or Day-2 `AMBUSH` |
| **`BONE TONIC`** | `+20 HP` (cap `115`) / `+15 ENR` | Recovery after `SHOVE`, `GRUDGE`, or starvation |
| **`BITTER TEA`** | `+15 TRUST` / `+20 ENR` | Composure hedge for `ORDER` or bluffing `GLUTTON` |

- **Why Stealing Still Tempts on a Full Table (Scarcity Paradox Solved):**
  1. **Energy Deficit on Own Plate Alone:** Purge drains **`-40 HGR / -22 ENR`**. Own plate restores only **`+35 HGR / +5 ENR / +5 HP / +8 TRUST`**. Even with capped `REST AT BUNK` (`+15 ENR`), own-plate-only living runs **`-2 ENR/day`** — leaving zero spare Energy for `CCTV`, `WINCH`, or `AMBUSH`.
  2. **`OVEREAT` Surge (2nd Plate):** Eating a rival's plate on the table delivers **`+25 ENR / +12 HP`** (`+15 ENR` for `ORDER` revenge/scrap) — instantly sparking the broken-dam domino when the deprived owner hits `< 35 HGR`.
  3. **Hard `RAVAGERS` Quota:** `RAVAGERS` **cannot** win Day 5 passively (`totalHostileActs >= N` team floor, `>= 2` hostile acts per player).

---

## 3. 4-Stat Engine (`HP`, `HUNGER`, `ENERGY`, `TRUST` — Drops `PANIC` Bar)

| Stat | Start / Max | Daily Purge | Key Triggers & Effects |
| --- | --- | --- | --- |
| **`HP`** | `100` / `100` (`115` temp) | `-30 HP` if `HGR === 0` | `<30 HP` = `BLEEDING` pulse/heartbeat; `0 HP` = eliminated (`ROLE: ???` until `ENDED`). |
| **`HUNGER`** | `70` / `100` | **`-40 HGR`** | `>=70` `WELL-FED` (`+10 ENR` calm); **`<35` `HUNGRY` unlocks desperation violence**; own plate `+35`. |
| **`ENERGY`** | `60` / `100` | **`-22 ENR`** | Action currency (costs below); `<20` triggers CRT static + sluggish action warning. |
| **`TRUST`** | `50` / `100` *(private!)* | `0` | **Self only:** `<35` CRT static & loses `TRUSTED` perks; `>=70 TRUSTED` gives `-5 ENR` on `CCTV`/`PASS` & upper-half reshuffle bias. |

- **Split `TRUST` Visibility (Preserves *Town of Salem* Deduction):**
  - **Private `trust` (`0–100`, `isSelf` only):** Changes immediately on every act — **`own plate +8`**, **`honor Pact +12`**, **`PASS / SHAFT TRADE +15`**, **`steal rival -22`** (**`GLUTTON: -11`**, stays `39` > `35` after 1 steal!), **`break Pact -30`**, **`unprovoked strike -35`**.
  - **Public `repTier` (`CLEAN | SUSPECT | FLAGGED`, all clients):** Flips to **`FLAGGED`** **only** via unforgeable proof: *(a)* `CCTV PEEK` / `WITNESS` catch, *(b)* broken signed Shaft Pact receipt, *(c)* `BLOOD-STAINED` strike, or *(d)* Solo Cell theft. A scraped plate receipt flags **`LVL X` (2 suspects)** — never auto-names the thief!
- **Exact Energy Costs & Recovery:**
  - `REST AT BUNK` (`1×/Day`, `DROP` wait only, cancels on move/hit): **`+15 ENR` (hard cap `75 ENR`)** — never replaces scarce Drinks!
  - `PROPOSE PACT`: **`-5 ENR`** · `CCTV PEEK`: **`-20 ENR`** (`-15` if `TRUSTED`) · `SHOVE`: **`-20 ENR`** · `LACE / SABOTAGE`: **`-25 ENR`** · `BRAWL`: **`-35 ENR`** · `WINCH_RAID / SNAG`: **`-35 ENR`** · `AMBUSH`: **`-35 ENR`**.
- **Thermal Containment Override (`SCORCH` / `CRYO_FREEZE` bone-steel):** Kept **strictly for pocket-`HOARDING`** (tucking a plate into inventory for later). On-table **`OVEREAT` is exempt** — eating a rival's plate already costs `TRUST` + floor receipt.

---

## 4. Restrained Hostility & Resentment Gates

Default Day-1 state against innocent cellmates: **`FORCE LOCKED`** (zero mindless Day-1 RDM). Violence (`SHOVE` / `BRAWL` / `CROWBAR`) unlocks **only** via 4 earned triggers:

| Unlock Trigger | Who / When | Cost & Consequence |
| --- | --- | --- |
| **1. `STARVATION RAGE`** | Anyone at **`HGR < 35`** | Standard `SHOVE -20 ENR` / `BRAWL -35 ENR` — lower floors resent upper thieves and turn lethal. |
| **2. `GRUDGE TOKEN` / `GRUDGE FURY`** | Victim whose plate was stolen or Pact broken | Permanent legal strike unlock vs. thief (**`0` `TRUST` loss**). At **`0 HGR` + `2×` stolen**, `GRUDGE FURY` grants **`+20 ENR`** burst (alignment stays fixed!). |
| **3. `PROVEN JUSTICE`** | `ORDER` vs. publicly `FLAGGED` / `BLOOD-STAINED` / `SCORCHED` cellmate (or `ENFORCER` warrant) | **`0` `TRUST` loss**; enforces pit law legitimately without violating `ORDER` payout (`unprovokedStrikes === 0`). |
| **4. `RAVAGERS AMBUSH`** | `RAVAGERS` only, **`Day 2+`** and **`ENR >= 65`** | **`-35 ENR`**, **`-25 trust`**, stamps **`BLOOD-STAINED`** + `bloodyFloors` + shaft noise. Zero Day-1 spawn-kills! |

---

## 5. Zero-Downtime Vertical Alliance Loop (While Slab Travels)

Waiting floors (`LVL 02..N` while Slab is elsewhere) always have 5 live levers:
1. **`PROPOSE PACT` (`ABOVE` / `BELOW`, `-5 ENR`, `1/day`):** 1-tap vertical contract (`SAVE MY PLATE` / `SEND A DRINK` / `HOLD VS. THIEF`). Honored at Purge = both **`+12 TRUST / +10 ENR`**; broken = **`-30 TRUST`** + instant victim ping + public `FLAGGED`!
2. **Live Plate Burn-Down Feed:** Real-time shaft ticker (`[VARGAS'S STEW] — GONE ON LVL 01`) builds lower-floor **Resentment** and targets `GRUDGE` investigations before the Slab even arrives.
3. **`REST AT BUNK` (`BUNK_RECT`):** Click/hold bunk while waiting (`1×/Day`, `+15 ENR`, cap `75`). Vulnerable if cellmate triggers a legal `SHOVE` / `AMBUSH`!
4. **`CCTV PEEK` (`-20 ENR`, `3.5s`):** Catch live plate thefts (`FLAGGED` proof!) or `WITNESS` `[STOLEN: 0 | 1+]`.
5. **`SHAFT TRADE` (`LOCKDOWN`, `+15 TRUST`):** Pass a pocket plate or Drink down (`LVL+1`, or `LVL-1` w/ `WINCH`) to cement vertical alliances.

---

## 6. Secret *Town of Salem*-Style Alignments (`4v4` @ `8p`, `5v5` @ `10p`)

Scaling: **`ceil(N/2)` `THE ORDER`** vs. **`floor(N/2)` `RAVAGERS`** (`4–5p` omits `SABOTEUR`/`ENFORCER`). **Zero leak:** every player sees ONLY their own alignment/sub-role until `ENDED`.

| Faction | Sub-Role | Scaling | 1-Sentence Secret Card (Self Only) |
| --- | --- | --- | --- |
| **`THE ORDER` (`ADİL`)** | **`WITNESS`** | `1 @ 6p+` | Your `CCTV PEEK` also reports `[STOLEN PLATES: 0 \| 1+]` without naming roles. |
| **`THE ORDER` (`ADİL`)** | **`ENFORCER`** | `1 @ 8p+` | Once/day issue a **`JUSTICE WARRANT`** strike (`0` `TRUST` loss) on a `FLAGGED` suspect. |
| **`THE ORDER` (`ADİL`)** | **`HONEST HAND`** | Fills rest | Eating your own plate or honoring a Pact restores bonus `TRUST` + `ENERGY`. |
| **`RAVAGERS` (`KÖTÜCÜL`, *BLIND*)** | **`GLUTTON`** | `1 @ 6p+` | Stealing a rival's plate gives `+15` extra `ENERGY` and halved `TRUST` drain (`-11`). |
| **`RAVAGERS` (`KÖTÜCÜL`, *BLIND*)** | **`SABOTEUR`** | `1 @ 8p+` | `1×/match` **`Plate Frame`**: swap owner labels on 2 uneaten dishes to bait `ORDER` infighting. |
| **`RAVAGERS` (`KÖTÜCÜL`, *BLIND*)** | **`SCAVENGER`** | Fills rest | Full win credit requires `>= 2` hostile acts (steals, frames, Pact breaks, ambushes, or hoards). |

- **Why `BLIND RAVAGERS`:** No Mafia-style Day-1 list. Predators must read stolen-plate trails and wink-wink Shaft Pacts — risking eating *each other's* plates instead of stomping blind `ORDER` by Day 2.
- **Zero-Dead-Zone Win Conditions** (`totalHostileActs` = rival steal, broken Pact, `Plate Frame`, `AMBUSH`, pocket `SEAL`):
  - **Day 3+ Early Wipe:** `aliveOrder === 0 && aliveRavagers > 0` → **`RAVAGERS TAKE THE PIT`**.
  - **Day 5 `PURGE` (`aliveCount > 0`):** **`RAVAGERS` win** iff `aliveRavagers > 0 && totalHostileActs >= N && (aliveRavagers >= aliveOrder || totalHostileActs >= Math.ceil(N * 1.25))` (`8p`: `>= 8` w/ parity, OR `>= 10` hostile acts); **else `ORDER` wins** (`ALL_DEAD` if `0` alive).
  - **Individual Full Payout:** `RAVAGERS` need **`>= 2` hostile acts**; `ORDER` needs **`unprovokedStrikes === 0`**. (`CORRUPT OATH` team flip intentionally **cut** to protect `4v4` parity.)

---

## 7. 2D Canvas & Convex Reuse Checklist

| File | Minimal Delta Required (Reuses Live `5679db8` + Wave 3 Stack) |
| --- | --- |
| `src/config/game.ts` | Add `SHAFT_RADIUS: 108`, radial `TABLE_DISH_SLOTS` (outer ring `r≈0.68`, inner drinks `r≈0.25`), `DRINK_CATALOG` (3 drinks), `ENERGY`/`TRUST` constants, `AMBUSH_MIN_ENR: 65`. Update `clampToCellWalkable` / `dishNormToWorld` / `getTablePerimeterSpot` from `TABLE_RECT` to radial math. |
| `src/components/game/cellPhysics.ts` | Swap `isNearTable` (L152–161) to `Math.hypot(x, y) <= CELL_WORLD.SHAFT_RADIUS + CELL_WORLD.TABLE_INTERACT_MARGIN`. `worldToScreen`, `screenToWorld`, camera, `moveWithCellCollisions`, `isDishReachable` stay untouched! |
| `src/components/game/ConcreteCellCanvas.tsx` | Replace 5 `TABLE_RECT` draw/hit refs (L915, 1313, 1339, 1924, 2084) with perspective-projected circular pit hole & round Slab ring; wire `BUNK_RECT` (L1802) click/`[R]` → `restAtBunk`; render Drinks at inner ring & `FORCE LOCKED` vs. `GRUDGE`/`JUSTICE`/`AMBUSH` ring on cellmate hover. |
| `src/components/hud/TacticalCockpit.tsx` | Swap `PANIC` bar for `ENERGY` + `TRUST` bars (4 bars max, keep CRT static on `trust < 35 \|\| energy < 20`); add `PROPOSE PACT` button in shaft rail; render `repTier` pill (`CLEAN/SUSPECT/FLAGGED`), `GRUDGE`/`WARRANT`, and `Plate Frame` action. |
| `convex/schema.ts` & `src/types/game.ts` | `v.optional(...)` additions only: `rooms.totalHostileActs`, `rooms.activePacts[]`, `rooms.tableDishes` item `itemCategory?: "FOOD" \| "DRINK"`; `players.alignment`, `subRole`, `energy`, `trust`, `repTier`, `hostileActs`, `unprovokedStrikes`, `restedToday`, `grudgeTargetIds[]`, `frameUsed`, `warrantUsedToday`. Never expose raw `trust`, `alignment`, `subRole`, or `poisoned*` to non-self clients! |
| `convex/game.ts`, `convex/bots.ts`, `src/lib/localEngine.ts` | Mirror `seedAlignments` (`BLIND RAVAGERS`), `resolveDishOrDrink` (`-20%` mid-pit drink decay, `OVEREAT` exemption), `restAtBunk`, `proposePact`/`resolvePact`, `frameDishes` (`SABOTEUR`), `canAttackTarget` (4 gates), `resolveV3Win`, and V3 bot heuristics (`REST`, Pacts, blind Ravager quotas, `ORDER` Justice). Zero `TABLE_RECT` edits needed — engines already call `clampToCellWalkable` / `getTablePerimeterSpot`! |

---

## 8. Four Open Decisions for User Sign-Off (Before Coding)

| # | Decision | Option A **(Recommended)** | Option B (Alternative) |
| --- | --- | --- | --- |
| **D1** | **`RAVAGERS` (`KÖTÜCÜL`) Knowledge** | **`BLIND RAVAGERS`** — predators deduce allies via thefts & shaft Pacts (fair `4v4`, max paranoia). | **Known Allies (Mafia-style)** — Ravagers see each other Day 1 (faster chaos, risks Day-2 steamroll). |
| **D2** | **Centerpiece on Circular Slab** | **`DRINK CARAFE` tray** (`3–4` scarce Energy/Trust drinks; `SMUGGLER` optional `10–12p` toggle). | **Keep `CONTRABAND TRAY` active in `8p`** alongside Drinks (adds 3rd faction tension, busier Slab). |
| **D3** | **Thermal Override (`SCORCH`/`CRYO_FREEZE`)** | **Keep for pocket-`HOARDING` only** (exempts on-table `OVEREAT`; reuses built V2 overlays/scars). | **Drop Thermal Override in V3** (purest 4-stat ruleset; pocket hoarding costs `TRUST` + `ENERGY` only). |
| **D4** | **`SABOTEUR` `Plate Frame` Timing** | **Ship in V3.0 Core** (reuses existing `tableDishes.ownerId/ownerLabel`; peak *Town of Salem* play!). | **Defer to V3.1** (keep `RAVAGERS` as `GLUTTON` + `SCAVENGER` only for faster initial balance pass). |
