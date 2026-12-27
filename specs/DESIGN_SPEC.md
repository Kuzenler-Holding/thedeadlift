# DESIGN SPEC — The Dead Lift

> Authoritative UI system, state machine, balance math, and shared contracts for **The Dead Lift** (`GAME_TITLE` in `src/config/game.ts`).
> Enforces `DEC-001` through `DEC-009`.

---

## 1. Tactical HUD Research & UX Principles
1. **Diegetic Surveillance HUD:** Every UI element behaves as an institutional prison-pit telemetry monitor or concrete-shaft intercom unit—never a SaaS card or marketing page.
2. **Fitts's Law for 8-Second Slab Windows:** When The Slab locks onto the player's level (`8s`), primary actions (`TAKE RATION`, `HOARD EXTRA`, `CRACK CONTRABAND TRAY`, `USE ITEM`) occupy oversized, fixed-coordinate hit targets (`>= 56px` height) directly in the center stage so panic clicks never mis-hit or shift layout.
3. **60-30-10 Grindhouse Color Discipline:**
   - **60% Base Surfaces:** `#0C0D0B` (wet concrete void), `#161814` (weathered steel panels).
   - **30% Structural Grid & Ink:** `1px solid #2C3028` hard hairlines, `#E4E0D3` (dirty bone ink), `#858479` (weathered stencil gray).
   - **10% Signal Accents ONLY:** `#B8C94A` / `#D4A72C` (sickly fluorescent green-yellow for active Slab lock, countdowns, and owned controls); `#C62828` (dried blood / emergency red for damage, Weight-Sensor alarms, `REC` tally light, Gas Blackout sirens).
4. **Zero-Layout-Shift Telemetry:** All timers, HP/Hunger/Panic bars, ration counts, level numbers (`LVL 01`), and intercom timestamps use `IBM Plex Mono` with `font-variant-numeric: tabular-nums`.
5. **Anti-AI-Slop Ban List:** Zero purple/indigo/cyan/neon gradients, zero `backdrop-blur`/glassmorphism, zero soft drop-shadows, zero `rounded-xl`/`rounded-2xl` cards, zero emoji spam. Corners are sharp (`0px` or `2px` max).
6. **Modern Game UI Craft (`DEC-021`):** Build every surface like a modern indie/AA game (*L4D2*, *Buckshot Roulette*, *Darkwood*, *Signalis*, *Inscryption*) — never a SaaS app or docs accordion. Keep the Title Screen sacred and unobstructed; teach mechanics visually (schematic SVGs, HUD bar legends, styled `<kbd>` keycaps, item silhouettes) inside a dedicated full-screen `HOW TO PLAY` Codex; strip all developer jargon, version badges (`V3`), balance algebra, and raw Markdown from player-facing copy; never put dim `#C62828` micro-text on dark surfaces; verify every UI change via rendered screenshots.

---

## 2. Theme vs. Visuals Copy Dictionary (`DEC-001`)
- **Theme (Copyright-Safe *The Platform*):** Concrete Pit, Concrete Cell, Cellmate, Ration Platform (The Slab), Central Shaft Hole, Weight-Sensor Alarm, Gas Blackout & Level Reshuffle, `CONTRABAND TRAY`, The Smuggler.
- **Strictly Forbidden Copy:** "The Platform", "El Hoyo", "Vertical Self-Management Center", film character names, zombie, virus, CEDA, bunker-pod, quarantine, biohazard.
- **Visual Style ONLY (*Left 4 Dead 2*):** Distressed uppercase display headers (`Anton`), 3–4% SVG film-grain overlay, dark corner vignette, `< 30 HP` desaturation + pulsing red bleed-out border, `>= 65 PANIC` CRT scanline/static cue, bone-white inline SVG silhouettes, full-screen chapter cards (`DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/8`).

---

## 3. Full-Viewport `100dvh` 2D Concrete Cell World + Minimal L4D2 Diegetic HUD (`DEC-010`)
> Supersedes the old 3-column text/chip cockpit layout. Every screen is a live, atmospheric 2D visual game—never a SaaS dashboard, protocol manual, or scrolling text log.

- **Title Screen (`!room`):** Full-screen `100dvh` `ConcreteCellCanvas` running an animated concrete cell backdrop with a circular banquet Slab slowly descending through the center shaft. Left-aligned *L4D2* campaign menu overlay (`GAME_SUBTITLE` stencil line, `Anton` `GAME_TITLE`, minimal callsign input, `▸ PLAY SOLO (BOTS)`, `▸ HOST MULTIPLAYER`, `▸ JOIN BY CODE`, separated `▸ HOW TO PLAY` trigger). Top-right icon-only Mute toggle. **Zero** inline rules cards, version tags, or multi-line mechanics paragraphs over the live canvas (`DEC-021`).
- **How-to-Play Codex Overlay (`PitBriefingPanel`):** Opened on demand via `HOW TO PLAY` (or `?` / `H`) from the Title Screen or Holding Cell Lobby. Full-screen atmospheric 4-chapter manual (`01 THE PIT`, `02 SURVIVE`, `03 FACTIONS`, `04 FORCE & KEYS`) with a left chapter rail, bespoke circular slab schematic SVG, 4-bar vitals legend, styled `<kbd>` keycaps, starting gear silhouettes, and keyboard flipping (`←`/`→`, `1–4`, `ESC`). Zero nested box walls, raw Markdown, or internal algebra.
- **Pre-Match Holding Cell (`room.phase === "LOBBY"`):** Full-screen walkable `ConcreteCellCanvas` showing joined human and projected bot inmates standing/walking inside the holding cell. Minimal top stencil bar (`CODE`, host toggles for **`DAYS: [ 5 | 7 | 10 ]`**, **`BOTS`**, **`SMUGGLER`**, **`DISCORD`/`STRICT`**, `HOW TO PLAY`, `LEAVE`). Zero static version badges. Minimal bottom *L4D2* weapon belt (5 square silhouette icons + compact personal plate & look cyclers + `DROP THE SLAB ▸`).
- **Live Match Viewport (`ConcreteCellCanvas` + Corner Overlays):**
  - **High-Angle Symmetrical 3/4 Perspective:** Converging cast-concrete gray-green walls (`#252c27`, `#333c36`, `#181d1a`, `#0b0d0c`), panel seams, distressed left-wall floor stencil (`01`..`06`), back-center concrete bunk bed with rumpled mattress, right-wall concrete sink/dual taps/mirror/toilet, warm upper-right grate light, cold overhead shaft light, drifting dust motes, upper-left CCTV camera box with blinking red `● REC` LED when watched.
  - **Smart Room-Anchored Dead-Zone Camera:** Room render frame is ~1.34× larger than the viewport so corners extend past the default crop. Inside the central dead-zone (`±88px X`, `±68px Y`) the camera stays steadily anchored on the central table. Walking toward corners, back bunk, side walls, or foreground apron smoothly pans (exponentially damped lerp) to reveal non-visible margins while keeping the character clearly visible.
  - **Physically Moving Banquet Slab & Direct In-Room Food Spread:** Pitch-black rectangular central shaft cutout with inner concrete walls & steel guide cables. The Slab physically descends from above (`-620 → 0`) into the hole with lock shake + dust puff, holds for `12s`, and physically drops down (`0 → +420`) into the abyss (streaking back upward during `LOCKDOWN → PURGE`). Each Day generates `tableDishes` (distinct 2D foods around the table perimeter) plus the sealed silver cloche (`CONTRABAND TRAY`) at `(0, 0)`. Walking next to the table focuses the character on the table; pressing **`E` / Left-Clicking** a dish eats it directly (no zoom modal), **`R` / Right-Clicking** hoards/pockets it (Weight-Sensor Alarm), and **`G` / Clicking** the cloche breaches it. Eaten dishes persist as scraped dirty plates, gnawed bones, and stains.
  - **Top-Center Minimal Stencil Strip:** `DAY XX / MAX  •  LVL XX` + slim countdown bar + top-right Mute/Exit icons (plus subtle `SMUGGLER` icon if `self.role === "SMUGGLER"`).
  - **Left Edge — Slim `44px` Diegetic Vertical Shaft Gauge:** Pure visual floor pips `01..0N`, sliding `#B8C94A` Slab block, red alarm pulse, skull pips, and `[C]` CCTV trigger (opens a grainy `220×145` PiP mini-screen top-left showing the watched floor's inmates & remaining dishes).
  - **Bottom-Left — Classic L4D2 Survivor & Cellmate Bars:** Stencil silhouette portrait, thick HP (`#E4E0D3` / pulsing `#C62828` `< 30`) and Hunger (`#D4A72C`) bars, Panic static tremor, plus compact cellmate bar.
  - **Bottom-Center — Icon Belt & Hotkeys:** Equipped Item silhouette `[Q]` (secondary `[2]` when dual-mode `CROWBAR` or `WINCH_CABLE`) + Pocket Ration slot `[F]` (`xN`).
  - **Bottom-Right — Collapsible Radio/Shout Trigger (`[ENTER]`):** Compact mic toggle + `[▲ ABOVE | ● CELL | ▼ BELOW]` selector that expands a 1-line shout input + 3 single-word shout buttons (`SPARE!`, `TRUCE`, `ALARM!`). Messages render diegetically as in-world speech bubbles (above speaker for `CELL`, dropping from shaft top for `▲ ABOVE`, rising from floor hole for `▼ BELOW`).
  - **Overlays:** `CHAPTER_CARD` = stark L4D2 campaign title card; `PURGE` (Gas Blackout) = top/bottom emergency klaxon banners over the **live 2D cell visibly flooding with sedation gas** (fade to black final `0.8s`); `ENDED` = clean L4D2 finale credits roster.

---

## 4. Authoritative State Machine (Convex `ctx.scheduler.runAfter`)
> **NOTE — Win Condition Ownership:** *Win Condition V2 redesign, Escalating Pit Protocols, and Dossier Scoring (`specs/GAME_DESIGN_V2.md`) are **TBD / Owned by Coworker Agent**. Current `SURVIVORS` (after `room.maxDays ?? GAME_CONFIG.MAX_DAYS`), `LAST_ALIVE`, and `SMUGGLER` rules remain intact until the coworker merges V2.*

Every scheduled transition carries a monotonic `phaseToken: number` guard so overlapping schedules or duplicate mutations can never double-advance a room.

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> CHAPTER_CARD : startGame() [assign 2/floor, pick Smuggler, generate tableDishes, init Day 1]
    CHAPTER_CARD --> DROP : after 3.5s [spawn Slab at LVL 01]
    DROP --> DROP : after 12s [slabFloor < totalFloors => advance to slabFloor + 1]
    DROP --> LOCKDOWN : after 12s [slabFloor == totalFloors => check CONTRABAND TRAY arrival, resolve TAINTED CAN]
    LOCKDOWN --> PURGE : after 25s [Gas Blackout siren, -35 HUNGER, -35 HP if 0 HUNGER]
    PURGE --> ENDED : after 5s [alive <= 1 OR day == maxDays OR Smuggler win]
    PURGE --> CHAPTER_CARD : after 5s [recalculate floors = ceil(alive/2), reshuffle inmates, new tableDishes, day + 1]
    ENDED --> LOBBY : resetRoom()
```

---

## 5. Mathematical Balance Table (`DEC-004`–`DEC-010`)
> **NOTE:** *Win Condition thresholds and item/protocol V2 rebalances are **TBD / Owned by Coworker Agent** (`specs/GAME_DESIGN_V2.md`).*

| Parameter | Locked Value | Formula / Notes |
| --- | --- | --- |
| Players / Levels | `4..12` (default `8` with bots) | `totalFloors = Math.ceil(aliveCount / 2)`; 2 inmates/level, odd survivor gets random Solo Cell |
| Fixed Days Options | `5`, `7`, or `10` (default `5`) | Host-selectable in Pre-Match Holding Cell (`room.maxDays`) |
| Slab Floor Stop (`DROP`) | `12.0s` (`DROP_FLOOR_MS = 12000`) | Room to walk to table, inspect daily dishes, eat/hoard, or contest cellmate |
| Daily Generated Table | `rationsTotal = Math.max(1, Math.floor(aliveCount * 0.65))` | Fresh menu each Day (`ROAST_FOWL`, `RIB_ROAST`, `STEW_POT`, `BREAD_LOAF`, `FRUIT_BOWL`, `CAKE_TIER`, `WINE_DECANT`, `CANNED_HASH`) positioned around central Cloche; eaten dishes become scraped plates/bones |
| Starting Vitals | `100 HP`, `70 HUNGER`, `0 PANIC` | Low-HP bleed-out at `HP < 30`; Hallucinations at `PANIC >= 65` |
| `TAKE RATION` | `+40 HUNGER` (silent) | Consumes 1 Slab ration; if top ration is laced (`TAINTED CAN`), victim flags `poisonedPending = true` (`-30 HP` at Lockdown start) |
| `HOARD EXTRA` | `+1` Pocket Ration | Consumes 1 Slab ration, broadcasts pit-wide Weight-Sensor red alarm (`LVL X`), `-10 HP` oxygen drop to everyone on `LVL X`, `+15 PANIC` pit-wide |
| `EAT POCKET RATION` | `+40 HUNGER` | Usable during Lockdown (or Drop) if `pocketRations > 0` |
| Gas Blackout (`PURGE`) | `-35 HUNGER` | If `HUNGER` reaches `0`, inmate takes `-35 HP` starvation damage; Hunger `< 25` adds `+15 PANIC`; Solo Cell adds `+10 PANIC` |
| `CROWBAR` | `1 action / Day` | Strike cellmate `-35 HP` (+25 Panic to victim) OR Intimidate during Drop (blocks cellmate Slab actions for `4s`) |
| `PILLS` | `1 use / match` | Resets `PANIC = 0` and grants `+15 HP` (capped at `115` temp HP) |
| `TAINTED CAN` | `1 use / match` | Laces next single ration taken from Slab (`-30 HP` delayed at Lockdown start) |
| `ZIP-TIES` | `1 use / match` | Restrains cellmate for entire `8s` Slab stop on current floor (+25 Panic to victim) |
| `WINCH CABLE` | `1 use / match` | Drop 1 pocket ration to `LVL+1` OR Raid `LVL-1` for forced 1-for-1 floor swap with random alive inmate above (disabled on `LVL 01`) |
| `CONTRABAND TRAY` | Spawns every Day | 1 click during `8s` Drop -> `+25 HP` + `+1` Pocket Ration + pit-wide `CONTRABAND TRAY BREACHED ON LVL X`. Smuggler wins solo if tray arrives untouched at bottom **2x in match** OR **1x on Day 3+**. If Smuggler dies, bonus loot only. |
| `CCTV PEEK` | `1 / Drop`, `3 / match` | 3s grainy security readout of active Slab floor; sets `cctvWatchedFloor` so watched inmates see blinking red `REC` tally light |
| Win Conditions | `5 Days` / Last Alive / Smuggler | Survivors win if alive after Day 5 Purge or last inmate standing; Smuggler wins immediately on `CONTRABAND TRAY` delivery threshold |

---

## 6. Secret Information Isolation Rules
Client queries (`getRoomState`) MUST strip sensitive fields before returning:
- `role === "SMUGGLER"` is returned **only** for the requesting player (or all players once `phase === "ENDED"`).
- `slab.poisonedNextRation` is **never** sent to clients (only the poisoner sees confirmation in their own private feed).
- Intercom messages are filtered strictly to channels the requesting player is authorized to view (`ABOVE`, `CELL`, `BELOW` for their current floor, or `DEAD` when dead/spectating).
- Hallucinations are returned **only** to the targeted player when `panic >= 65`.
