> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# DECISION MENU V2 — Core Loop, Roles & Pit Mechanics Sign-Off

> **How to answer:** Tick **1 checkbox** per section (or sub-toggle), add any tweak on `Notes / Override:`, and sign at the bottom. Selecting every `(Recommended)` option locks the synced **V2 `HYBRID` blueprint** for `The Dead Lift` (`GAME_TITLE` in `src/config/game.ts`) and unblocks `src/config/game.ts` + `convex/schema.ts` updates.
> **Guardrail (`DEC-001`):** Pure vertical concrete prison pit & descending ration slab only. *L4D2* applies **strictly to the visual HUD aesthetic** (wet concrete, bone ink, `#B8C94A` / `#D4A72C` / `#C62828` signal accents, **zero cyan/neon**, zero banned lore or source-film IP).

### Companion Specs (Quick Links)
| Spec | Focus | Status |
| --- | --- | --- |
| [`PLATFORM_RESEARCH.md`](./PLATFORM_RESEARCH.md) | Source mechanic translation & 8–10 friend social deduction benchmarks | Ready |
| [`DESIGN_LOOP_AND_RESHUFFLE.md`](./DESIGN_LOOP_AND_RESHUFFLE.md) | 5-beat 1-day loop, carryover receipts, reshuffle guardrails & signature pit mechanics | Pending sign-off |
| [`DESIGN_ROLES_WINCON_PVP.md`](./DESIGN_ROLES_WINCON_PVP.md) | Archetype models (A/B/C), win priority, open-but-costly PvP, floors & comms | Pending sign-off |
| [`GAME_DESIGN_V2.md`](./GAME_DESIGN_V2.md) | Rebalanced vitals, items, Daily Pit Protocols, contracts, `S`–`F` scoring & dossier medals | Pending sign-off |

---

## Q1 — Floor Count, Occupancy & Comms Mode

**Floor occupancy (`8–10` friends; dynamic `ceil(alive / 2)` contraction):**
- [x] **(Recommended)** **`2` inmates/floor (`4` floors at `8p`; `5` floors at `9–10p`, `1` Solo Cell at `9p`)** — *Peak cellmate betrayal & blame ambiguity in a `~4m 48s–5m 32s` match that fits cleanly inside `100dvh`; Solo Cell gets free daily `CCTV PEEK` (`+8 PANIC`).*
- [ ] **`1` inmate/floor (`8–10` floors)** — *Maximum vertical isolation, but `56–72s` bottom-floor waits, `~7.5–9m` matches, zero cellmate fights, and `100%` blame leaks on solo alarms.*

**Voice & comms layer:**
- [x] **(Recommended)** **`OPEN_DISCORD` Dual Layer (default) + optional `STRICT_SHAFT` lobby badge** — *Embraces open Discord banter while unforgeable visual receipts, isolated `ABOVE / CELL / BELOW` secret tabs, and 1-tap Quick Pings (`SAVE MINE`, `MERCY`, `CODE BREAKER?`, `CRACK TRAY`) amplify lying.*
- [ ] **`STRICT_SHAFT` Only (mute Discord during `DROP`/`LOCKDOWN`)** — *Purest vertical claustrophobia, but friend groups resist frequent muting and fast `8s` banter slows down.*
- [ ] **Open Global Chat Only (remove isolated shaft tabs)** — *Zero friction, but kills covert floor-to-floor back-channel deals and hurts no-mic players.*

> Notes / Override: Locked per `DEC-010`.

---

## Q2 — Core 1-Day Loop & Pit Signature Mechanics

**5-beat daily cadence (`5` Days max; split stress & talk):**
- [x] **(Recommended)** **`CHAPTER_CARD (4s)` → `PRE_DROP (5s)` → `DROP (8s active / 4s empty fast-pass)` → `LOCKDOWN (22s + 1.5s Ready-Skip)` → `PURGE (5s)`** — *Keeps bottom floors busy with live Manifest burn-down, `SCRAPE TRAY`, and pings while capping `8–10p` matches at `~4m 48s–5m 32s`.*
- [ ] **Keep MVP 3-beat cadence (`DROP 8s` flat → `LOCKDOWN 25s` → `PURGE 5s`, no `PRE_DROP` / fast-pass)** — *Simplest timer flow, but keeps dead empty-slab waits and drops the pre-drop negotiation window.*

**Signature mechanic A — `CHOSEN PLATE` Banquet Manifest:**
- [x] **(Recommended)** **Option B — Owned tags + `PIT CODE` synergy** — *Lobby pick from utilitarian dishes (`IRON SKILLET`, `BONE BROTH`, `SALT PORK`, etc.); eating your own gives `+45 HGR / -5 P` (`CODE-KEPT`), while eating a rival's gives `+40 HGR`, silent `CODE-BREAKER` flag, and a 1-Day theft receipt.*
- [ ] **Option A — Cosmetic tags only (flat `+40 HGR`)** — *Zero extra logic, but wastes dish-theft courtroom drama.*
- [ ] **Option C — Strict owner lock** — *Prevents stealing completely, killing pit betrayal and comedy.*

**Signature mechanic B — `Thermal Containment Override` (`SCORCH` / `CRYO-FREEZE`):**
*(Even Days = `THERMAL SCORCH` `#D4A72C/#C62828`; Odd Days = `CRYO-FREEZE` bone-steel `#858479/#E4E0D3`, zero cyan.)*
- [x] **(Recommended)** **Option B — `10s` Lockdown dilemma (`DUMP` / `FORCE-EAT` / `SEAL & KEEP`) + 1-Day scar** — *Forces a panicked choice: `DUMP` (`0 HP`, `-10 P`), `FORCE-EAT` (`-5 HP`, no scar), or `SEAL & KEEP` (`-18 HP`, `+15 P`, pit alarm, visible `SCORCHED`/`FROSTBIT` scar).*
- [ ] **Option A — MVP flat `-10 HP` oxygen drop on `HOARD`** — *Fastest to build, but no tense post-drop vent dilemma or visible hoarder scar.*
- [ ] **Option C — Unavoidable lethal burn** — *Kills hoarding mind-games and smuggling bluffs outright.*

**Signature mechanic C — `RIDE THE SLAB` (1/match shaft raid):**
- [x] **(Recommended)** **Option B — `8s` `RAIDER ON SLAB` intrusion → `1`-for-`1` displacement at `LOCKDOWN` start** — *Triggers `SHAFT WEIGHT ANOMALY` (`-10 HP` unless `WINCH CABLE` held, `+15 P`) for 1 kinetic action on `LVL Y` (`2` floors w/ unspent `WINCH`), then preserves the `2`-inmate cell grid.*
- [ ] **Option A — Instant `1`-for-`1` displacement (no intrusion beat)** — *Safest UI geometry, but misses the dramatic drop-in ambush window.*
- [ ] **Option C — Free multi-floor descent** — *Breaks floor economy and lets one raider grief the whole bottom half.*

> Notes / Override: Locked per `DEC-011` & `DEC-015` — `RIDE THE SLAB` (`8s` intrusion) is deferred to **V2.1** (`WINCH_RAID` handles vertical swaps in **V2.0**).

---

## Q3 — Day-to-Day Carryover & Reshuffle Rules

**Carryover depth across `PURGE`:**
- [x] **(Recommended)** **Option B — Tactical Receipts Carryover (1-Day expiring evidence)** — *Carries vitals + items plus 1-Day `SCORCHED`/`FROSTBIT` scars, `BLOOD-STAINED` hands, Cell Floor Blood Decal, `CHOSEN PLATE` theft receipt, `PRIOR ALLY | PRIOR THREAT` pair pip, and hidden `CODE-KEPT / CODE-BREAKER` flag; maximizes revenge arcs with zero stat bloat.*
- [ ] **Option A — Light Carryover (MVP: vitals, `pocketRations`, item charges only)** — *Cleanest state surface, but reshuffles erase yesterday's grudges and proof.*
- [ ] **Option C — Deep Sim Carryover (permanent fractures, stacking scars, permanent bounties)** — *Too punishing for a `5–7 min` friend match; snowballs bad Day-1 spawns.*

**Gas Blackout reshuffle policy:**
- [x] **(Recommended)** **1-Day Reshuffle + 3 Guardrails + Day 3+ `BUNK LOCK` Protocol** — *No back-to-back `LVL N` or `LVL 01` (`totalFloors >= 3`), Warden Weight Penalty biases hoarders/breachers/killers downward, and random Day 3+ `BUNK LOCK` forces surviving pairs to wake up eye-to-eye.*
- [ ] **Rigid 2-Day Cell Stays** — *Heightens revenge early, but traps bottom spawns into Day-2 tilt and early quit risk.*
- [ ] **Pure Random 1-Day Reshuffle** — *Zero guardrails; allows unlucky double-bottom runs and weakens karma loops.*

> Notes / Override: Locked per `DEC-012` & `DEC-015` — `BUNK LOCK` protocol and `PRIOR ALLY | PRIOR THREAT` pair matrix ship in **V2.1**.

---

## Q4 — 8–10 Friend Game Archetype & Roles

- [x] **(Recommended)** **Model C — `HYBRID` Default Preset (with `PURIST` & `DEDUCTION` Lobby Toggles)** — *1-sentence cards keep `8s` drops crisp: `8p` = `6 INMATE + 1 SMUGGLER + 1 GLUTTON`; `9p` = `+1 KEEPER`; `10p` = `7 INMATE + 1 SMUGGLER + 1 GLUTTON + 1 KEEPER` (`4–7p` falls back to `INMATES + 1 SMUGGLER`). Pairs with `6` Personal Contracts (`WITNESS`, `CLEAN HANDS`, `BREADLINE`, `PLATE PROTECTOR`, `ENFORCER`, `BOTTOM DOG`) and voluntary `PIT CODE`.*
- [ ] **Model A — `PURIST` (Pure Pit Survival & Ideology)** — *Cleanest 30-second pitch (`INMATE`s + optional `SMUGGLER` only; all `8` can survive on `25` meals), but predictable by Match 4 for the same friend group.*
- [ ] **Model B — `DEDUCTION` (Full 6-Role Chaos Pool)** — *`RATIONER`, `SOLIDARIST`, `SMUGGLER`, `GLUTTON`, `RAT`, `BUTCHER`; maximum replay chaos, but high cognitive overload atop scarcity, Thermal Override, and 5 items during `8s` stops.*

*(Core `HYBRID` hooks: `GLUTTON` halves `SEAL & KEEP` HP to `-9` while keeping scars & chasing `gluttonQuota >= 3`; `KEEPER` sees `[CODE: CLEAN | FLAGGED]` on `CCTV PEEK` with no exact role leak.)*

> Notes / Override: Locked per `DEC-013` & `DEC-015` — `HYBRID` + `PURIST` toggle ship in **V2.0**; Model B `DEDUCTION` and 6 Personal Contracts ship in **V2.1**.

---

## Q5 — Win Conditions & Post-Match Retention

- [x] **(Recommended)** **Option C — Deterministic Tiered Co-Wins + Wildcard Hijack + Anti-Anticlimax Guards** — *Checks in order: `1. SMUGGLER_WIN` (`LOCKDOWN` start Day 2–5: `2×` intact deliveries, or `1×` `10p+` `LVL N` shortcut **Day 2+ only**, `+600`) → `2. ALL_DEAD` (`TOP CORPSE`) → `3. LAST_ALIVE` (`+400`, `+500` Glutton) → `4. DAY_5_SURVIVAL` independent payouts (`INMATE +250`, `KEEPER +350`, `GLUTTON` hijack `// GLUTTON FED` `+400` or `GLUTTON DOMINANT` if `<40%` survive). Includes non-ending **`EXEMPLARY PIT`** feat (`+1` next-day ration, `-15 P`, `+150` stamp) and dead retention (**live CCTV switcher**, daily **`SURVIVOR POOL`** call `+150 DEAD PROPHET`, `DEAD` chat, **`ROLE: ???`** until `ENDED`).*
- [ ] **Option A — Strict Solo Winner Only (`LAST_ALIVE` / `SMUGGLER`)** — *Only 1 winner; drives degenerate Day 1–3 kill-fests and invalidates cooperation/`PIT CODE` plays.*
- [ ] **Option B — Pure Shared Co-Op Survival** — *All survivors tie equally; lets passive top-floor hoarders coast with flattened tension.*

> Notes / Override: Locked per `DEC-014` & `DEC-015` — `EXEMPLARY PIT`, `SURVIVOR POOL`, and 13 custom SVG medals ship in **V2.1** (`S`–`F` Rank Dossier + dead CCTV switcher ship in **V2.0**).

---

## Q6 — PvP / Attacking Rules

- [x] **(Recommended)** **Option C — Open-but-Costly Tactical Violence** — *Always legal, priced against Day-1 RDM (`-59 HP` recoil & `+88 PANIC` to chase down a healthy Day-1 cellmate): **`SHOVE`** (`1/Drop`: `-10 HP`, `2.0s` knockback, `-5/-10 HP` recoil, `+10/+12 P`, `THUD ON LVL X`), **`BRAWL`** (`1/Lockdown`: `-15 HP`, `-8 HP` recoil or `0` if restrained/`<30 HP`, `+12/+15 P`, `BLOOD-STAINED` + Floor Blood Decal), **`CROWBAR STRIKE`** (`1/day`, `-30 HP`, `0` recoil, `BLOOD-STAINED` + decal). Self-defense keeps `CODE-KEPT`. Kills transfer all `pocketRations` + `1` random unspent `{PILLS, ZIP-TIES, WINCH CABLE}` (no `CROWBAR` dupe; destroys `TAINTED CAN`), add Warden Weight Penalty, and ping `FLATLINE DETECTED — LVL X`.*
- [ ] **Option A — Free-For-All Brawl (no recoil, no evidence, no noise)** — *Instant chaos, but Day-1 spawn-kills leave friends spectating for 4 minutes.*
- [ ] **Option B — Item-Only Combat (`CROWBAR` / `TAINTED CAN` / `ZIP-TIES` lock)** — *Zero RDM, but strips desperate unarmed cellmates of any last-plate contest.*

> Notes / Override: Locked per `DEC-014`.

---

## Team Sign-Off

> Quick lock: check **Accept all `(Recommended)`** below, or override individual Q1–Q6 boxes above, then record as `DEC-010+` in `specs/DECISIONS_LOG.md`.
> **Delivery Plan:** Architect V2.0 vs. V2.1 scope cut in [`ARCHITECTURE_V2.md`](./ARCHITECTURE_V2.md) §2 is locked as the delivery plan (`DEC-015`).

- [x] **Accept all `(Recommended)` defaults across Q1–Q6**
- [x] `@Canggur` — reviewed & approved *(Date: `2026-12-26`)*
- [x] `@mcig` — reviewed & approved *(Date: `2026-12-26`)*
