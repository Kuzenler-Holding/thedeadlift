> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# ARCHITECTURE V2 — Conflict Rulings, Scope Cut & Integration Contract

> Authoritative Lead Architect contract for **The Dead Lift** (`GAME_TITLE` in `src/config/game.ts`).
> Resolves all discrepancies across `GAME_DESIGN_V2.md`, `DESIGN_LOOP_AND_RESHUFFLE.md`, `DESIGN_ROLES_WINCON_PVP.md`, `DECISION_MENU_V2.md`, and live code (`convex/`, `src/`).
> **Status:** Architecture blueprint — **zero `src/**` or `convex/**` edits** until `DECISION_MENU_V2.md` is signed off.
> **Guardrail (`DEC-001`):** Concrete prison pit & descending ration slab only. *L4D2* = visual HUD style ONLY (`#0C0D0B`/`#161814`/`#E4E0D3`/`#858479`/`#B8C94A`/`#D4A72C`/`#C62828`; `CRYO-FREEZE` = bone-steel `#858479`/`#E4E0D3`).

---

## 1. Cross-Spec Conflict Resolution Table

| # | Conflict Area | Competing Proposals / Live Code | Architect Ruling (Single Source of Truth) |
| --- | --- | --- | --- |
| **C1** | **Phase Loop (`PRE_DROP`)** | `GAME_DESIGN_V2` & live schema: 4 phases (`CHAPTER_CARD`, `DROP`, `LOCKDOWN`, `PURGE`) · `LOOP`/`ROLES`/`MENU`: 5 phases (+ `PRE_DROP 5s`) | **5-phase loop:** insert `PRE_DROP` (`5000 ms`) between `CHAPTER_CARD` (`4000 ms`) & `DROP`. Gives bottom floors live Manifest + pings from `t=0`. |
| **C2** | **`LOCKDOWN` Duration** | `GAME_DESIGN_V2` & live `game.ts`: `25000 ms` · `LOOP`/`ROLES`/`MENU`: `22000 ms` + `1500 ms` Ready-Skip | **`LOCKDOWN_MS = 22000`** + **`LOCKDOWN_READY_SKIP_MS = 1500`**. `PRE_DROP` absorbs 5s of talk; keeps `10p` matches ~`5m 32s` cap. |
| **C3** | **`START_HUNGER` & Starvation** | Live `game.ts` / `DEC-004`: `70 HGR`, `35` dmg · `GAME_DESIGN_V2` & `ROLES` math: `65 HGR`, `30` dmg | **`START_HUNGER = 65`**, **`STARVATION_HP_DAMAGE = 30`**. Stops Day-1 cap waste and guarantees dramatic Day-4 `10 HP BLEEDING`. Supersedes `DEC-004` via `DEC-010+`. |
| **C4** | **`HOARD` vs. Thermal Override** | `GAME_DESIGN_V2` & live code: flat `-10 HP` to **both** cellmates · `LOOP`/`MENU`: `10s` `LOCKDOWN` dilemma (`DUMP`/`FORCE-EAT`/`SEAL & KEEP`) | **Thermal Containment Override (`10000 ms`) replaces flat `-10 HP`.** Applies to **holder only** (no collateral burn); timeout auto-runs `DUMP`. `CONTRA` rations exempt. |
| **C5** | **`WINCH CABLE` Modes** | Live code: `WINCH_DROP` / `WINCH_RAID` · `GAME_DESIGN_V2`: free `PASS RATION DOWN` + `SNAG`/`SWAP`/`HOIST LOCK` | Free **`PASS RATION DOWN`** is a core action. `WINCH CABLE` = **`WINCH_RAID`** (swap `LVL-1`), **`WINCH_SNAG`** (steal 1 pocket from `LVL-1`; refund if 0), **`WINCH_LOCK`** (`LVL 01` anti-raid shield). Keep `WINCH_DROP` literal `@deprecated` only until Wave 3. |
| **C6** | **`RIDE THE SLAB` Mode** | `LOOP`/`ROLES`/`MENU`: Option B `8s` `RAIDER ON SLAB` intrusion → `1`-for-`1` swap · Option A: instant swap | **Defer Option B intrusion to V2.1.** V2.0 uses `WINCH_RAID` for vertical displacement so the `2`-inmate cell invariant stays airtight during MVP hardening. |
| **C7** | **`SMUGGLER` Shortcut** | Live `DEC-006`: `1×` on Day 3+ · `GAME_DESIGN_V2`: `1×` on `10–12p` `LVL N` (no min day) · `ROLES`/`MENU`: `1×` on `10p+` `LVL N` **Day 2+** | **`SMUGGLER_DELIVERIES_REQUIRED = 2`**, **`SMUGGLER_SHORTCUT_MIN_DAY = 2`**, **`SMUGGLER_SHORTCUT_MIN_PLAYERS = 10`**, requires `smuggler.alive && smuggler.floor === totalFloors`. Keep `SMUGGLER_LATE_DAY_THRESHOLD` `@deprecated` in Wave 1 until `ChapterCardOverlay.tsx` updates in Wave 3. |
| **C8** | **Quick Shaft Pings** | `GAME_DESIGN_V2`: 3 pings (`MERCY`, `STOP HOARDING`, `SMUGGLER?`) · `LOOP`/`ROLES`/`MENU`: 4 pings | **4 pings:** `SAVE MINE`, `MERCY`, `CODE BREAKER?`, `CRACK TRAY`. Maps 1:1 to `CHOSEN PLATE`, `PASS`, `PIT CODE`, and `CONTRABAND TRAY`. |
| **C9** | **Contract #4 & `CLEAN HANDS`** | `GAME_DESIGN_V2`: `GRAVE ROBBER`, basic `CLEAN HANDS` · `ROLES`/`MENU`: `PLATE PROTECTOR`, `CODE-KEPT` `CLEAN HANDS` | *(V2.1 contracts)* Standardize specs on **`PLATE PROTECTOR`** & `ROLES` `CLEAN HANDS` / `ENFORCER` (includes `SHOVE`). Drop `GRAVE ROBBER` (anti-Code). |
| **C10** | **`SCRAPE TRAY` Synergy** | `GAME_DESIGN_V2` & `LOOP`: `+10 HGR` (`+15` w/ unused `CROWBAR`) · `ROLES` Model B: `GLUTTON` `+15` | **`SCRAPE_HUNGER_GAIN = 10`**, **`SCRAPE_PANIC_GAIN = 8`**, **`+5` w/ unused `CROWBAR`**. No `GLUTTON` scrape buff in Model C (`HYBRID`). |
| **C11** | **Role Roster (`8–10p`)** | `GAME_DESIGN_V2`: `INMATE` + `SMUGGLER` · `ROLES`: `HYBRID` (`GLUTTON` 8p+, `KEEPER` 9p+) | **`HYBRID` default** (`PURIST` toggle in lobby): `4–7p` = `INMATE+SMUGGLER`; `8p` = `+GLUTTON`; `9p+` = `+GLUTTON+KEEPER`. Solo Cell reserved for `INMATE`/`KEEPER` Day 1 (`PANIC_SOLO_GAIN = 8`, free `CCTV PEEK`). |
| **C12** | **PvP (`SHOVE`/`BRAWL`/`CROWBAR`)** | Live `game.ts`: `CROWBAR -35 HP`, `0` panic · `GAME_DESIGN_V2`: `-30/+10 P` · `ROLES`/`MENU`: adds `SHOVE`/`BRAWL` + recoil + loot | **Option C locked:** `CROWBAR` (`-30 HP`, `0` recoil, `+10 P` attk, `+20 P` vic, `BLOOD-STAINED`), `SHOVE` (`1/Drop`, `-10 HP`, `2s` lock, `-5/-10` recoil), `BRAWL` (`1/Lockdown`, `-15 HP`, `-8`/`0` recoil, `BLOOD-STAINED` + Floor Decal). Self-defense keeps `codeBroken = false`. |
| **C13** | **Winner Types** | Live `schema.ts`: `SURVIVORS`, `LAST_ALIVE`, `SMUGGLER` · `ROLES`: adds `ALL_DEAD`, `GLUTTON_DOMINANT`, `GLUTTON FED` | Widen `WinnerType` with **`"ALL_DEAD"`** & **`"GLUTTON_DOMINANT"`**; append co-win/feat strings via **`winnerTags?: string[]`** (e.g. `["GLUTTON_FED"]`). |
| **C14** | **Bot Grace Literal** | `convex/game.ts:68` & `src/lib/localEngine.ts:133` both hardcode `HUMAN_FLOOR_BOT_GRACE_MS = 1800` | Export **`BOT_REACTION_GRACE_MS = 1800`** in `src/config/game.ts`; import in both engines. |
| **C15** | **`PILLS` & `ZIP-TIES` Charges** | Live code / `DEC-005`: 1 use each, `PILLS` clears panic to `0` · `GAME_DESIGN_V2`/`ROLES`: 2 uses, `-45 P`, cures poison, `10s` Lockdown lock | **`PILLS_USES = 2`** (`-45 P`, `+15 HP`, cures `poisonedPending` & `poisonedLingering`), **`ZIP_TIES_USES = 2`** (`8s` Drop / `10s` Lockdown). |
| **C16** | **Comms Default** | Live MVP: strict shaft tabs only · `ROLES`/`MENU`: `OPEN_DISCORD` default + optional `STRICT_SHAFT` lobby badge | **`COMMS_MODE = "OPEN_DISCORD"`** default lobby toggle (`"STRICT_SHAFT"` advisory badge only). Shaft tabs `ABOVE/CELL/BELOW` stay strictly isolated either way. |

---

## 2. Ruthless Scope Cut — V2.0 Core Fun Sprint vs. V2.1 Later

| Feature / System | Tier | Architectural Reason |
| --- | --- | --- |
| **5-beat cadence** (`CHAPTER_CARD 4s`, `PRE_DROP 5s`, `DROP 8s/4s`, `LOCKDOWN 22s+1.5s Ready-Skip`, `PURGE 5s`, `CCTV 3.5s`) | **V2.0 Ship** | Fixes dead downtime immediately; tiny `phaseToken` timer update. |
| **Rebalanced vitals & 5 items** (`65 HGR`, `30` starve, `PILLS 2×`, `ZIP-TIES 2×`, `CROWBAR -30/+10P`, `TAINTED` DOT, `WINCH_RAID/SNAG/LOCK`) | **V2.0 Ship** | Pure config/mutation tuning; huge Day 3–5 replayability gain. |
| **`SCRAPE TRAY` + Free `PASS RATION DOWN` + 4 Quick Pings** | **V2.0 Ship** | Eliminates hopeless bottom floors with minimal state. |
| **`CHOSEN PLATE` Banquet Manifest (Option B)** | **V2.0 Ship** | Core source-film drama for tiny payload (`chosenPlate`, `slabManifest`, theft receipt event). |
| **Thermal Containment Override (`SCORCH`/`CRYO-FREEZE` `10s`) + `SCORCHED`/`FROSTBIT` scar** | **V2.0 Ship** | Holder-only `LOCKDOWN` dilemma replaces flat `-10 HP` hoard penalty. |
| **Model C `HYBRID` Roles** (`INMATE`, `SMUGGLER`, `GLUTTON`, `KEEPER` @ `9p+`) + `PURIST` toggle | **V2.0 Ship** | Unlocks 8–10 friend depth with 1-sentence role cards; reuses existing HUD frame. |
| **Option C PvP** (`SHOVE`, `BRAWL`, `CROWBAR`, self-defense, corpse loot, `BLOOD-STAINED` + `bloodyFloors`) | **V2.0 Ship** | Solves Day-1 RDM while keeping desperate cellmate fights alive. |
| **1-Day Reshuffle Guardrails** (no b2b `LVL 01`/`LVL N`, Warden Weight Penalty) | **V2.0 Ship** | Pure shuffle helper function; zero new tables or UI clutter. |
| **Win Priority + Day-2+ Smuggler Guards + `OPEN_DISCORD` badge + `ROLE: ???` + `S`–`F` Rank Dossier** | **V2.0 Ship** | Anti-anticlimax ending integrity + screenshot-worthy rank summary. |
| **`RIDE THE SLAB` (`8s` `RAIDER ON SLAB` intrusion)** | **V2.1 Defer** | Breaks `2`-inmate cell invariants across targeting, `CCTV`, `SHOVE`, & UI for a `1/match` play. `WINCH_RAID` covers swaps in V2.0. |
| **6 Daily Pit Protocols** (`INVERTED LIFT`, `INTERCOM STATIC`, `BUNK LOCK`, `RATION CUT`, `SENSOR OVERDRIVE`, `EMERGENCY MED-DROP`) | **V2.1 Defer** | `INVERTED LIFT` flips core directionality/bots/radar; nail baseline balance first before mutators. |
| **Model B `DEDUCTION` (6 Roles: `RAT`, `BUTCHER`, `SOLIDARIST`)** | **V2.1 Defer** | High onboarding load + extra spoofed-telemetry UI; validate `HYBRID` with friends first. |
| **6 Personal Contracts + HUD strip** | **V2.1 Defer** | Extra vertical cockpit chrome inside `100dvh`; ship after V2.0 pacing check. |
| **13 Custom SVG Dossier Medals** | **V2.1 Defer** | Art-heavy asset backlog; V2.0 ships `S`–`F` Rank stamp + stat strip. |
| **`SURVIVOR POOL` dead betting (`DEAD PROPHET`)** | **V2.1 Defer** | Needs extra guess state/UI; dead players retain free live CCTV + `DEAD` chat + `ROLE: ???`. |
| **`EXEMPLARY PIT` collective feat & `PRIOR ALLY | PRIOR THREAT` pair matrix** | **V2.1 Defer** | Secondary social polish; requires pair-history tracking beyond 1-Day receipts. |

---

## 3. Unified Technical Contract Blueprint (Proposed Wave 1 Delta — No Edits Yet)

### 3.1 `src/config/game.ts`
- **Modified:** `CHAPTER_CARD_MS: 4000`, `LOCKDOWN_MS: 22000`, `CCTV_DURATION_MS: 3500`, `START_HUNGER: 65`, `STARVATION_HP_DAMAGE: 30`, `CROWBAR_DAMAGE: 30`, `PANIC_ATTACK_GAIN: 20`, `PANIC_STARVE_GAIN: 12`, `PANIC_SOLO_GAIN: 8`.
- **Added:** `PRE_DROP_MS: 5000`, `DROP_EMPTY_FLOOR_MS: 4000`, `BOT_REACTION_GRACE_MS: 1800`, `LOCKDOWN_READY_SKIP_MS: 1500`, `THERMAL_OVERRIDE_MS: 10000`, `ZIP_TIES_LOCKDOWN_MS: 10000`, `SHOVE_DROP_DMG: 10`, `SHOVE_RECOIL_HP: 5`, `SHOVE_RECOIL_HIGH_HP: 10`, `SHOVE_HIGH_HP_THRESHOLD: 50`, `SHOVE_KNOCKBACK_MS: 2000`, `SHOVE_ATTACKER_PANIC: 10`, `SHOVE_VICTIM_PANIC: 12`, `BRAWL_LOCKDOWN_DMG: 15`, `BRAWL_RECOIL_HP: 8`, `BRAWL_ATTACKER_PANIC: 12`, `BRAWL_VICTIM_PANIC: 15`, `CROWBAR_ATTACKER_PANIC: 10`, `CROWBAR_INTIMIDATE_ATTACKER_PANIC: 4`, `CROWBAR_INTIMIDATE_VICTIM_PANIC: 8`, `KILL_PANIC_SHOCK: 20`, `SCRAPE_HUNGER_GAIN: 10`, `SCRAPE_CROWBAR_BONUS: 5`, `SCRAPE_PANIC_GAIN: 8`, `PASS_RATION_PANIC_RELIEF: 15`, `THERMAL_FORCE_EAT_HP: 5`, `THERMAL_SEAL_HP: 18`, `THERMAL_SEAL_PANIC: 15`, `THERMAL_DUMP_PANIC_RELIEF: 10`, `GLUTTON_THERMAL_SEAL_HP: 9`, `GLUTTON_QUOTA: 3`, `OWN_PLATE_HUNGER_GAIN: 45`, `OWN_PLATE_PANIC_RELIEF: 5`, `WELL_FED_THRESHOLD: 70`, `WELL_FED_CALM: 10`, `HUNGER_WARN_THRESHOLD: 35`, `SHAKEN_PANIC_THRESHOLD: 35`, `PILLS_USES: 2`, `PILLS_PANIC_RELIEF: 45`, `ZIP_TIES_USES: 2`, `TAINTED_CAN_DOT_DAMAGE: 10`, `CONTRA_BREACH_PANIC: 20`, `CONTRA_BREACH_CELLMATE_PANIC: 10`, `SMUGGLER_SHORTCUT_MIN_DAY: 2`, `SMUGGLER_SHORTCUT_MIN_PLAYERS: 10`.
- **Deprecated (keep Wave 1–2 for Wave 0 UI build safety, delete Wave 3):** `SMUGGLER_LATE_DAY_THRESHOLD: 3`.
- **New constants/types:** `CHOSEN_PLATES` (10 utilitarian dishes: `IRON_SKILLET`..`COLD_LENTILS`), `QUICK_PINGS` (`["SAVE MINE", "MERCY", "CODE BREAKER?", "CRACK TRAY"]`), `LobbyPreset = "PURIST" | "HYBRID"`, `CommsMode = "OPEN_DISCORD" | "STRICT_SHAFT"`, `RANK_THRESHOLDS` (`S`–`F`).

### 3.2 `src/types/game.ts` (`ClientRoomState` / `GameActions`)
- **`GamePhase`:** add `"PRE_DROP"` (keep all 6 existing literals).
- **`RoleId`:** `"INMATE" | "SMUGGLER" | "GLUTTON" | "KEEPER"`.
- **`WinnerType`:** add `"ALL_DEAD" | "GLUTTON_DOMINANT"`.
- **`ItemUseMode`:** add `"WINCH_SNAG" | "WINCH_LOCK"` (mark `"WINCH_DROP"` `@deprecated` until Wave 3).
- **Additive optional props (`?`) for Wave 0 compatibility:**
  - `ClientRoomState`: `lobbyPreset?: LobbyPreset`, `commsMode?: CommsMode`, `readyCount?: number`, `readyTotal?: number`, `thermalMode?: "SCORCH" | "CRYO_FREEZE"`, `winnerTags?: string[]`, `dossier?: ClientDossierRow[]`.
  - `ClientPlayerView`: `chosenPlate?: PlateId`, `scar?: "SCORCHED" | "FROSTBIT" | null`, `bloodStained?: boolean`, `lockdownReady?: boolean`, `pendingThermal?: boolean` *(self only)*, `gluttonQuota?: number` *(self or `ENDED`)*, `codeBroken?: boolean` *(self or `ENDED`)*, `poisonedPending?: boolean` *(self)*, `poisonedLingering?: boolean` *(self)*, `shovedUntil?: number`, `shoveUsedThisDrop?: boolean`, `brawlUsedThisLockdown?: boolean`, `rank?: "S"|"A"|"B"|"C"|"D"|"F"`, `score?: number`.
  - `ClientFloorView`: `hasBloodDecal?: boolean`, `isHoistLocked?: boolean`.
  - `ClientSlabView`: `manifest?: { slot: number; plateId: PlateId; ownerLabel: string; status: "ON_SLAB" | "TAKEN" | "GHOST"; takenOnFloor?: number }[]`, `scrapedThisDrop?: boolean`, `poisonedBySelf?: boolean`.
  - `ClientCctvView`: `codeStatus?: "CLEAN" | "FLAGGED"` *(`KEEPER` only)*.
- **`GameActions` (all additive optional in Wave 1, required in Wave 3):** `setLobbyPreset?`, `setCommsMode?`, `setChosenPlate?`, `scrapeTray?`, `passRationDown?`, `resolveThermal? (choice: "DUMP"|"FORCE_EAT"|"SEAL")`, `shoveCellmate?`, `brawlCellmate?`, `toggleReady?`, `sendQuickPing?`, `spectateFloor? (floor: number)`.

### 3.3 `convex/schema.ts`
- **`rooms` add:** `lobbyPreset`, `commsMode`, `thermalEndsAt` (`optional number`), `lockdownOriginalEndsAt` (`optional number`), `scrapedFloor` (`optional number`), `hoistLockedFloor` (`optional number`), `bloodyFloors` (`number[]`), `manifest` (`array<{slot, plateId, ownerId, ownerLabel, status, takenOnFloor?}>`), `readyPlayerIds` (`id("players")[]`), `winnerTags` (`optional string[]`). Widen `phase` (+`"PRE_DROP"`) & `winnerType` (+`"ALL_DEAD" | "GLUTTON_DOMINANT"`).
- **`players` add:** `chosenPlate`, `scar` (`optional "SCORCHED"|"FROSTBIT"`), `bloodStained` (`boolean`), `poisonedLingering` (`boolean`), `codeBroken` (`boolean`), `gluttonQuota` (`number`), `weightPenalty` (`boolean`), `attackedByIdsToday` (`id("players")[]`), `prevFloor` (`optional number`), `pendingThermal` (`boolean`), `shovedUntil` (`number`), `shoveUsedThisDrop` (`boolean`), `brawlUsedThisLockdown` (`boolean`), `lockdownReady` (`boolean`), `score` (`number`). Widen `role` (+`"GLUTTON" | "KEEPER"`).

### 3.4 Engine Parity, `phaseToken` Idempotency & Secret-Leak Audit
- **100% Parity (`convex/game.ts` ↔ `src/lib/localEngine.ts`):** Mirror identical pure helpers (role seeding, `calcManifest`, `reshuffleFloors` guardrails, combat recoil/self-defense, `resolveThermal`, `resolveWin`, `calcDossierScore`, `projectClientRoomState`). Both import every constant from `src/config/game.ts` — zero engine literals.
- **`phaseToken` Idempotency:** Every `ctx.scheduler.runAfter` (`PRE_DROP→DROP`, `DROP→next floor/LOCKDOWN`, `THERMAL_TIMEOUT`, `LOCKDOWN→PURGE`, `PURGE→CHAPTER_CARD/ENDED`) checks `room.phaseToken === args.expectedToken`. **Ready-Skip:** when last alive human readies, bump `phaseToken`, store `lockdownOriginalEndsAt`, clamp `phaseEndsAt = now + 1500`, reschedule `1.5s` callback (un-ready restores `lockdownOriginalEndsAt` + bumps token again). **Thermal `10s`:** guard on `room.phase === "LOCKDOWN" && p.pendingThermal` so late clicks/timeouts cannot double-fire.
- **Zero Secret Leaks (enforced in `projectClientRoomState`):**

| Secret Field | Allowed Audience | Leak Guard |
| --- | --- | --- |
| `role` | `isSelf` or `phase === "ENDED"` | Always `null` for others, incl. dead (`ELIMINATED — ROLE: ???`). |
| `poisonedNextRation` / `poisonedByPlayerId` | Poisoner (`poisonedBySelf` boolean) only | Never serialized to other clients; `poisonedPending`/`Lingering` = `isSelf` only. |
| `codeBroken` / `gluttonQuota` / `pendingThermal` | `isSelf` or `phase === "ENDED"` | `KEEPER` sees **only** `codeStatus: "CLEAN" \| "FLAGGED"` inside active `cctvPeeks`. |
| `CHOSEN PLATE` theft receipt | Plate owner only | Stored in `events` with `visibleOnlyTo: ownerId`. |
| Intercom & Hallucinations | Adjacent floors (`±1` / `CELL`) / `DEAD` channel | Filtered server-side; `hallucinations` scoped to `targetPlayerId`. |
| Dead CCTV Switcher | Dead inmates (`!self.alive`) | Read-only projection — **never** writes `cctvPeeks`, zero `REC` leak. |

---

## 4. Team & Parallel UI-Agent Coordination Protocol

```mermaid
flowchart LR
  W0["Wave 0: External UI Shell Merge"] --> W1["Wave 1: Schema-Lock Commit (Architect)"]
  W1 --> W2A["Wave 2: Track A (convex/ + localEngine.ts)"]
  W1 --> W2C["Wave 2: Track C (audio.ts + icons/)"]
  W2A --> W3["Wave 3: Track B (HUD Wiring)"]
  W2C --> W3
  W3 --> W4["Wave 4: QA Playtest & Balance Pass"]
```

- **Wave 0 — External UI Agent Merges Visual Shell *(Do NOT wait for V2 backend)*:**
  - **FROZEN / SAFE `ClientRoomState` fields (guaranteed zero breaking renames):** `mode`, `roomId`, `code`, `day`, `maxDays`, `phaseEndsAt`, `serverNow`, `fillWithBots`, `totalFloors`, `aliveCount`, `totalCount`, `smugglerDeliveries`, `winnerSummary`, `self`/`cellmate`/`players` (`id`, `nickname`, `isBot`, `isHost`, `isSelf`, `alive`, `floor`, `slotIndex`, `hp`, `hunger`, `panic`, `item`, `itemChargesLeft`, `pocketRations`, `cctvChargesLeft`, `cctvUsedThisDrop`, `restrainedUntil`, `intimidatedUntil`, `role`, `deathReason`), `floors` (`floor`, `inmates`, `isSoloCell`, `hasWeightAlarm`, `isCctvWatched`), `slab` (`currentFloor`, `rationsTotal`, `rationsRemaining`, `contrabandIntact`, `contrabandBreachedFloor`, `contrabandBreachedBy`, `weightAlarmFloor`, `weightAlarmAt`), `events`, `messages`, `activeCctv`, plus existing 12 `GameActions` & 6 `GamePhase` / 3 `WinnerType` literals.
  - **Render defensively:** treat `"PRE_DROP"`, `"ALL_DEAD"`, `"GLUTTON_DOMINANT"`, `"GLUTTON"`, `"KEEPER"`, and every `?` V2 prop above as optional until Wave 3.
- **Wave 1 — Schema-Lock Standalone Commit *(Lead Architect)*:** Triggered the moment `DECISION_MENU_V2.md` is signed off (log `DEC-010+` in `DECISIONS_LOG.md`). Commit `src/config/game.ts`, `src/types/game.ts`, `convex/schema.ts` alone & push to `origin/main` (`@deprecated` shims keep Wave 0 `tsc` green). All tracks `git pull --rebase origin main`.
- **Wave 2 — Track A + Track C in Parallel:**
  - **Track A:** `convex/game.ts`, `convex/bots.ts`, `src/lib/localEngine.ts` (bots use `PRE_DROP` pings, `SHOVE`, `BRAWL`, `SCRAPE`, `PASS`, `WINCH_SNAG/LOCK`, `GLUTTON` thermal logic, `KEEPER` peek).
  - **Track C:** `src/lib/audio.ts` (new procedural cues: `thermalScorch`, `cryoFreeze`, `shoveThud`, `brawlImpact`, `scrapeGrate`, `readyLatch`, `flatlineBeep`) + `src/components/icons/` (10 dish icons, `SCORCHED`/`FROSTBIT`/`BLOOD-STAINED` marks, `SHOVE`/`BRAWL`/`SCRAPE`/`PASS` SVGs; zero cyan/biohazard).
- **Wave 3 — Track B HUD Integration:** Wire `PRE_DROP`, Manifest burn-down, `10s` Thermal dilemma buttons, `SCRAPE TRAY`, `PASS RATION DOWN`, `READY [X/Y]`, `SHOVE`/`BRAWL`, `WINCH_SNAG`/`WINCH_LOCK`, 4 Quick Pings, `GLUTTON`/`KEEPER` cards, `S`–`F` Rank Dossier. Clean up `@deprecated` `WINCH_DROP` (`CellCenterStage.tsx`) & `SMUGGLER_LATE_DAY_THRESHOLD` (`ChapterCardOverlay.tsx`).
- **Wave 4 — Gamer QA Live Playtest & Balance Pass:** Verify `4p`, `5p` (Solo Cell), `8p`, `9p` (Solo Cell + `KEEPER`), `10p` (`SMUGGLER` Day-1 block vs Day-2+ shortcut), Ready-Skip `phaseToken` race fuzzing, network-tab secret leak checks, `DEC-001` visual/copy audit, `npm run build`, and live browser playtest.

---

## 5. 2D Concrete Cell Unification (Wave 3 Addendum)

> Unifies V2.0 mechanics onto `@mcig`'s 2D concrete cell (`5679db8`), eliminating split-brain state between `tableDishes` and `manifest`.

- **2D Drop Pacing:** `DROP_FLOOR_MS = 12000` (preserves real-time 2D walking reach around `CELL_WORLD.TABLE_RECT`) and `DROP_EMPTY_FLOOR_MS = 4500` (fast-pass `SCRAPE TRAY` window).
- **Single Dish Source of Truth (`rooms.tableDishes`):** Each 2D dish carries `CHOSEN PLATE` ownership (`ownerId`, `ownerLabel` via `generateDailyTableDishes(day, count, owners?)`), dish perks (`getDishDef(kind)` -> `hungerGain`, `hpGain`, `panicDelta`), and targeted per-dish lacing (`poisoned`, `poisonedByPlayerId`). Clients receive only `ownerLabel`, `isOwnDish`, and `poisonedBySelf` — **never** raw `poisoned` or `ownerId`.
- **Player Preference & Compatibility:** `players.preferredDish?: DishKind` (+ `setPreferredDish?`) pairs directly with `SLAB_DISH_CATALOG`; legacy `manifest` / `chosenPlate` remain optional migration shims until Wave 3 retires them.
- **2D Spatial Melee:** `SHOVE` (`1/Drop`) and `BRAWL` (`1/Lockdown`) resolve on 2D cell coordinates (`posX`, `posY`, `facing`, `pose: "STRIKE"`, knockback clamped via `clampToCellWalkable`), preserving V2.0 Option C recoil, `BLOOD-STAINED`, `bloodyFloors`, and self-defense `codeBroken` rules.
