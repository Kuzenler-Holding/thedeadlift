# PROJECT BRIEF: [UNNAMED VERTICAL PRISON SURVIVAL GAME] — Real-Time Multiplayer Social Deduction

> **Theme and look only.** §3 and every vitals bar, item and hallucination named below are gone from the game (`DEC-025`, `DEC-036`). The rules are in [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md).

> **Theme Clarification (`DEC-001` — see [`specs/DECISIONS_LOG.md`](./DECISIONS_LOG.md)):**
> - **Theme / Setting:** Pure **vertical concrete prison & descending ration slab**, inspired directly by *The Platform* (*El Hoyo*) and adjusted just enough to avoid copyright (no literal "The Platform", "El Hoyo", "Vertical Self-Management Center", or film character names). **Zero** zombie, virus, CEDA, bunker-pod, or quarantine/biohazard lore.
> - **Visual Aesthetic ONLY:** *Left 4 Dead 2* grindhouse survival HUD meets 2D tactical cutaway (*Buckshot Roulette*, *Darkwood*).
> - **Decisions resolving Section 0** live in [`specs/OPEN_QUESTIONS.md`](./OPEN_QUESTIONS.md).

## 0. MANDATORY AGENT PROTOCOL (STOP & ASK FIRST — DO NOT SKIP)
Before scaffolding or writing ANY code:
1. Analyze this entire specification thoroughly (game loop, edge cases, Convex real-time state machine, and L4D2-styled tactical UI).
2. **Propose 5 strong, original, domain-friendly game titles** that fit a gritty, copyright-safe *The Platform* vertical concrete prison vibe (NO literal "The Platform" / "El Hoyo", NO generic sci-fi clichés like "Silo 09" or "Bunker X"). Short, punchy, memorable names only.
3. **Ask clarifying questions** regarding ambiguous edge cases, item mechanics (e.g., climbing into an occupied floor, `CONTRABAND TRAY` interactions, Panic hallucination cues), or scope trade-offs in a concise numbered list.
4. **WAIT for title selection and answers before writing code.**
5. Once confirmed: store the chosen title in a single centralized config constant (`GAME_TITLE`), output `specs/DESIGN_SPEC.md` first, then build the complete working application.

---

## 1. TECH STACK (100% Free Serverless & Vercel-Ready)
- **Frontend & Hosting:** Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion (sharp mechanical transitions and CRT/fluorescent flickers only). Ready for zero-config deployment on **Vercel** with a custom domain.
- **Backend, Realtime State & Database:** **Convex** (`convex`).
  - Use Convex reactive queries (`useQuery`) for instant live sync across all clients (NO Socket.io, NO external always-on Node server).
  - Use Convex mutations (`useMutation`) for all player actions.
  - Use **Convex Scheduled Functions (`ctx.scheduler.runAfter`)** to drive the authoritative server-side state machine (descending ration slab, 8-second floor stops, Lockdown countdown, Gas Blackout & Level Reshuffle transitions, and autonomous bot AI).
- **Audio Engine:** Zero-asset procedural **Web Audio API** synthesizer (heavy concrete/hydraulic clank when the slab locks, muted emergency klaxon on Weight-Sensor alarm, crisp mechanical switch clicks, radio static bursts, low-HP heartbeat thump) with an accessible mute toggle.

---

## 2. UI/UX RESEARCH & VISUAL DIRECTION (STRICT ANTI-AI-SLOP)
Before writing UI code, research and apply modern tactical game UI principles (diegetic HUDs, Fitts's Law for high-stress 8-second decisions, 60-30-10 color balance, strict zero-layout-shift telemetry) and document the system in `specs/DESIGN_SPEC.md`.

**STRICTLY BANNED ("AI-Slop" Blacklist):**
- NO generic SaaS dashboard look.
- NO purple/indigo/cyan/neon gradients, NO glassmorphism/backdrop-blur cards, NO soft blurry drop-shadows, NO `rounded-xl`/`rounded-2xl` bubbly boxes, NO emoji spam.

**REQUIRED VISUAL AESTHETIC (LOOK ONLY): "Left 4 Dead 2" Grindhouse Survival HUD meets 2D Tactical Surveillance Cutaway**
- **Visual References:** *Left 4 Dead 2* HUD & campaign posters, *Buckshot Roulette*, *Darkwood*. Grimy, brutal, wet-concrete vertical prison—NOT clean/sterile sci-fi and NOT zombie/quarantine lore.
- **Color Palette (Strict):**
  - Base Surfaces: Grimy wet concrete & weathered dark steel (`#0C0D0B`, `#161814`).
  - Structural Grid: Hard `1px solid #2C3028` hairline borders inside a locked full-viewport `100dvh` cockpit layout (zero page scrolling).
  - Primary Ink: Dirty bone off-white (`#E4E0D3`) and weathered stencil gray (`#858479`).
  - Signal Accents ONLY: Sickly Fluorescent Green-Yellow (`#B8C94A` / `#D4A72C`) for active slab lock & countdowns; Dried Blood / Emergency Red (`#C62828`) for damage, weight-sensor alarms, and Gas Blackout sirens.
- **Typography:**
  - Heavy distressed/condensed uppercase display font (`Anton` or `Oswald`) for level codes, alerts, and L4D2-style full-screen round transition cards (e.g., film-grain interstitial: `DAY 03 // CONCRETE PIT — INMATES ALIVE: 6/10`).
  - `IBM Plex Mono` or `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every timer, stat, and intercom line so numbers never jitter.
- **Atmospheric Feedback:**
  - Subtle CSS SVG film-grain overlay (3–4% opacity) + dark corner vignette.
  - **Low-HP State (< 30 HP):** Subtle screen desaturation + pulsing red edges (classic L4D2 bleed-out feel).
  - **High-Panic State:** Distinct subtle static distortion cue so players realize deceptive UI glitches/fake intercom messages are an intentional Panic mechanic, not a bug.
  - **Item Icons:** Custom inline high-contrast white/bone SVG silhouettes (L4D2 HUD style: crowbar, pill bottle, rusted can, zip-ties, winch hook, contraband tray), NOT colorful cartoon icons.

**Main 3-Column Tactical Cockpit (`100dvh`):**
1. **Left Column — Vertical Pit Cross-Section:** Live elevation radar of all active levels (`LVL 01` to `LVL N`), showing the descending **Ration Platform (The Slab)** dropping through the central hole in real time, highlighting the player's current cell level, dead inmates, and flashing red on any level that triggers the Weight-Sensor alarm.
2. **Center Stage — Concrete Cell, The Slab & CCTV:**
   - Displays current concrete cell, cellmate live status, and inmate vitals (`HP`, `HUNGER`, `PANIC`).
   - When the Ration Platform locks onto your level (8-second panic window): oversized, unmistakable tactical action triggers (`TAKE RATION`, `HOARD EXTRA`, `CRACK CONTRABAND TRAY`, `USE ITEM`).
   - **Anti-Downtime Mechanic (`CCTV PEEK`):** While the slab is on OTHER levels, waiting inmates can spend limited CCTV battery/cooldown to tap into a 3-second grainy security readout of the currently active level to witness who is hoarding or attacking.
3. **Right Column — 3-Channel Vertical Intercom:** Strictly isolated shaft radio feeds for `ABOVE [LVL-1]`, `CELL [LOCAL]`, and `BELOW [LVL+1]` (zero global chat during live rounds).

---

## 3. CORE GAMEPLAY & SOCIAL DEDUCTION MECHANICS
1. **Lobby & Dynamic Shrinking Tower:**
   - Instant join via 4-letter Room Code + Inmate Nickname (no login wall).
   - Supports **4 to 12 players** (balanced around the 8–10 player / 4–5 level sweet spot).
   - **"Fill with Bots"** toggle (defaults to 8 total inmates for instant solo playtesting of a full 4-level pit).
   - **Dynamic Floor Recalculation:** 2 inmates per concrete cell level. Each round, total levels shrink automatically to match surviving inmates (e.g., 8 alive = 4 levels; 6 alive = 3 levels). If an **odd number** survive, 1 random inmate is assigned a **Solo Cell** (safe from a cellmate attack, but if a Hoard alarm triggers on their level, everyone knows 100% who did it).
2. **Pre-Match Loadout (Pick 1 Starting Item):**
   - `CROWBAR`: Strike cellmate (-35 HP) or intimidate (blocks them from interacting with the slab for 4s).
   - `PILLS`: Clears Panic meter and grants +15 temporary HP.
   - `TAINTED CAN`: Secretly lace remaining rations on the slab (next inmate who eats takes delayed -30 HP).
   - `ZIP-TIES`: Restrain cellmate during the 8-second slab stop so you control the food.
   - `WINCH CABLE`: Lower 1 ration/item directly to the level below, OR perform a risky floor-swap / raid against the level above.
3. **Mathematical Scarcity & The Weight-Sensor Snitch:**
   - Each round, the Ration Platform spawns at `LVL 01` with strictly fewer rations than alive inmates (`Math.max(1, Math.floor(alivePlayers * 0.65))`), making a boring "everyone shares peacefully" meta mathematically impossible.
   - **Silent Eat vs. Loud Hoard:** `TAKE RATION` silently restores +40 Hunger. `HOARD EXTRA` pockets an emergency ration for later, BUT trips the platform's Weight Sensor: **broadcasts a pit-wide red alarm (`ALERT: EXCESS RATIONS STOLEN ON LVL X`)** and triggers a mild oxygen drop (-10 HP to that level). When sedation gas reshuffles inmates next round, this fuels immediate paranoia and targeted revenge.
4. **Authoritative Round Loop (Convex Scheduler):**
   - **Phase 1 — THE DROP:** The Ration Platform descends from `LVL 01` to the bottom, locking **8 seconds per level**. Active level acts; other levels watch the cross-section radar, talk on intercom, or use `CCTV PEEK`.
   - **Phase 2 — LOCKDOWN & COMMS (25s):** Slab locks at the bottom. High-tension vertical intercom negotiation, bluffs, and cell actions/attacks.
   - **Phase 3 — GAS BLACKOUT & LEVEL RESHUFFLE (5s):** Emergency klaxon + sedation gas + L4D2-style chapter card (`DAY X // CONCRETE PIT`). Surviving inmates wake up reassigned to new random levels with new cellmates.
5. **Dual Win Conditions:**
   - **Survivors:** Survive 5 Days (rounds) OR be the last inmate alive.
   - **Hidden Role — THE SMUGGLER (1 inmate per match):** A sealed `CONTRABAND TRAY` (luxury/untouched dish inspired by *The Platform*'s "Message") rides the descending platform every round. Regular inmates can crack it open during their 8s window for bonus medkits/rations. If the `CONTRABAND TRAY` reaches the bottom floor **untouched**, the Smuggler triggers their win condition (sabotage / message delivered) and wins solo immediately *(pacing refined in Q3)*.

---

## 4. FINAL DELIVERABLES (AFTER SECTION 0 CONFIRMATION)
1. `specs/DESIGN_SPEC.md` (UI research, layout system, state machine diagram, and balancing notes).
2. Complete Next.js + Convex codebase (`convex/schema.ts`, `convex/game.ts`, `convex/bots.ts`, modular frontend HUD components, Web Audio procedural sound engine).
3. Autonomous inmate bots driven by Convex scheduled mutations (reacting to hunger, occasionally hoarding and triggering alarms, using items, and sending short gritty vertical-class-warfare intercom messages).
4. Concise `README.md` with exact commands to run locally (`npx convex dev` + `npm run dev`) and deploy free to production (`npx convex deploy` + Vercel `NEXT_PUBLIC_CONVEX_URL`).
