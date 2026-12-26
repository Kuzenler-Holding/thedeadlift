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

---

## 2. Theme vs. Visuals Copy Dictionary (`DEC-001`)
- **Theme (Copyright-Safe *The Platform*):** Concrete Pit, Concrete Cell, Cellmate, Ration Platform (The Slab), Central Shaft Hole, Weight-Sensor Alarm, Gas Blackout & Level Reshuffle, `CONTRABAND TRAY`, The Smuggler.
- **Strictly Forbidden Copy:** "The Platform", "El Hoyo", "Vertical Self-Management Center", film character names, zombie, virus, CEDA, bunker-pod, quarantine, biohazard.
- **Visual Style ONLY (*Left 4 Dead 2*):** Distressed uppercase display headers (`Anton`), 3–4% SVG film-grain overlay, dark corner vignette, `< 30 HP` desaturation + pulsing red bleed-out border, `>= 65 PANIC` CRT scanline/static cue, bone-white inline SVG silhouettes, full-screen chapter cards (`DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/8`).

---

## 3. Locked `100dvh` 3-Column Tactical Cockpit
Desktop viewport is strictly locked to `h-[100dvh] overflow-hidden` with `1px solid #2C3028` borders (mobile stacks cleanly via tabbed panel switcher without breaking zero-slop styling):
- **Top Status Strip (`44px`):** `GAME_TITLE`, Room Code, `DAY XX / 05`, Phase & `tabular-nums` Countdown, Inmates Alive (`X/N`), Audio Mute toggle, Mode indicator (`CONVEX LIVE` or `LOCAL BOT SIM`).
- **Left Column (`24%` / `280px`) — Vertical Pit Cross-Section:** Live elevation cutaway of `LVL 01`..`LVL N` (2 inmates per concrete cell; 1 Solo Cell on odd alive count), real-time descending **Ration Platform (The Slab)** badge, remaining rations counter, dead inmate markers, and pulsing `#C62828` Weight-Sensor alarm flash.
- **Center Stage (`48%`) — Concrete Cell, The Slab & CCTV:**
  - Active cell header (`LVL XX` + `SOLO CELL` badge if odd) + blinking red `REC` tally light when another inmate is peeking your floor.
  - Cellmate status strip (alive/dead, restrained/intimidated status, HP bar) + self vitals (`HP`, `HUNGER`, `PANIC`, Pocket Ration count, Equipped Item silhouette + charges).
  - **The Slab Active Panel (when Slab is on your level):** 8.0s countdown bar + oversized buttons (`TAKE RATION`, `HOARD EXTRA`, `CRACK CONTRABAND TRAY`, `USE ITEM`).
  - **Waiting / Lockdown Panel (when Slab is elsewhere):** Live Pit Event Feed, `CCTV PEEK` (3s grainy security readout of active Slab floor, 1/Drop, 3 charges/match), `EAT POCKET RATION` (during Lockdown), and Lockdown item actions (`CROWBAR STRIKE`, `PILLS`, `WINCH CABLE`).
- **Right Column (`28%` / `320px`) — 3-Channel Vertical Intercom:** Strictly isolated tabs `ABOVE [LVL-1]`, `CELL [LOCAL]`, `BELOW [LVL+1]` (disabled at top/bottom bounds). Zero global chat during live rounds. Dead inmates switch to read-only Spectator Mode + `DEAD [SPECTATOR]` channel.

---

## 4. Authoritative State Machine (Convex `ctx.scheduler.runAfter`)
Every scheduled transition carries a monotonic `phaseToken: number` guard so overlapping schedules or duplicate mutations can never double-advance a room.

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> CHAPTER_CARD : startGame() [assign 2/floor, pick Smuggler, init Day 1]
    CHAPTER_CARD --> DROP : after 3.5s [spawn Slab at LVL 01]
    DROP --> DROP : after 8s [slabFloor < totalFloors => advance to slabFloor + 1]
    DROP --> LOCKDOWN : after 8s [slabFloor == totalFloors => check CONTRABAND TRAY arrival, resolve TAINTED CAN]
    LOCKDOWN --> PURGE : after 25s [Gas Blackout siren, -35 HUNGER, -35 HP if 0 HUNGER]
    PURGE --> ENDED : after 5s [alive <= 1 OR day == 5 OR Smuggler win]
    PURGE --> CHAPTER_CARD : after 5s [recalculate floors = ceil(alive/2), reshuffle inmates, day + 1]
    ENDED --> LOBBY : resetRoom()
```

---

## 5. Mathematical Balance Table (`DEC-004`–`DEC-008`)

| Parameter | Locked Value | Formula / Notes |
| --- | --- | --- |
| Players / Levels | `4..12` (default `8` with bots) | `totalFloors = Math.ceil(aliveCount / 2)`; 2 inmates/level, odd survivor gets random Solo Cell |
| Rations per Day | `Math.max(1, Math.floor(aliveCount * 0.65))` | 8 alive = `5` rations; 6 alive = `3`; 4 alive = `2` (scarcity guaranteed) |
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
