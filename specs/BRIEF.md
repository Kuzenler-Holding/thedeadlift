# PROJECT BRIEF: [UNNAMED VERTICAL SURVIVAL GAME] — Real-Time Multiplayer Social Deduction

> Immutable baseline specification provided at project kickoff. Decisions resolving Section 0 live in [`specs/OPEN_QUESTIONS.md`](./OPEN_QUESTIONS.md).

## 0. MANDATORY AGENT PROTOCOL (STOP & ASK FIRST — DO NOT SKIP)
Before scaffolding or writing ANY code:
1. Analyze this entire specification thoroughly (game loop, edge cases, Convex real-time state machine, and L4D2-inspired tactical UI).
2. **Propose 5 strong, original, domain-friendly game titles** that fit a gritty, late-2000s Valve / Left 4 Dead 2 quarantine survival vibe (NO generic sci-fi clichés like "Silo 09", "Bunker X", or "The Platform"). Short, punchy, memorable names only.
3. **Ask me any clarifying questions** regarding ambiguous edge cases, item mechanics (e.g., climbing into an occupied floor, Bio-Case interactions, Panic hallucination cues), or scope trade-offs in a concise numbered list.
4. **WAIT for my title selection and answers before writing code.**
5. Once confirmed: store the chosen title in a single centralized config constant (`GAME_TITLE`), output `DESIGN_SPEC.md` first, then build the complete working application.

---

## 1. TECH STACK (100% Free Serverless & Vercel-Ready)
- **Frontend & Hosting:** Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion (sharp mechanical transitions and CRT/fluorescent flickers only). Ready for zero-config deployment on **Vercel** with a custom domain.
- **Backend, Realtime State & Database:** **Convex** (`convex`).
  - Use Convex reactive queries (`useQuery`) for instant live sync across all clients (NO Socket.io, NO external always-on Node server).
  - Use Convex mutations (`useMutation`) for all player actions.
  - Use **Convex Scheduled Functions (`ctx.scheduler.runAfter`)** to drive the authoritative server-side state machine (hydraulic lift descent, 8-second floor stops, Lockdown countdown, Purge/Pod Shift transitions, and autonomous bot AI).
- **Audio Engine:** Zero-asset procedural **Web Audio API** synthesizer (heavy hydraulic clank on lift lock, muted emergency klaxon on Weight Sensor alarm, crisp mechanical switch clicks, radio static bursts, low-HP heartbeat thump) with an accessible mute toggle.

---

## 2. UI/UX RESEARCH & VISUAL DIRECTION (STRICT ANTI-AI-SLOP)
Before writing UI code, research and apply modern tactical game UI principles (diegetic HUDs, Fitts's Law for high-stress 8-second decisions, 60-30-10 color balance, strict zero-layout-shift telemetry) and document the system in `DESIGN_SPEC.md`.

**STRICTLY BANNED ("AI-Slop" Blacklist):**
- NO generic SaaS dashboard look.
- NO purple/indigo/cyan/neon gradients, NO glassmorphism/backdrop-blur cards, NO soft blurry drop-shadows, NO `rounded-xl`/`rounded-2xl` bubbly boxes, NO emoji spam.

**REQUIRED AESTHETIC: "Left 4 Dead 2" Grindhouse Survival HUD meets 2D Tactical Surveillance Cutaway**
- **Visual References:** *Left 4 Dead 2* HUD & campaign posters, *Buckshot Roulette*, *Darkwood*. Gritty, sweaty, industrial quarantine facility—NOT clean/sterile sci-fi.
- **Color Palette (Strict):**
  - Base Surfaces: Grimy wet concrete & weathered dark steel (`#0C0D0B`, `#161814`).
  - Structural Grid: Hard `1px solid #2C3028` hairline borders inside a locked full-viewport `100dvh` cockpit layout (zero page scrolling).
  - Primary Ink: Dirty bone off-white (`#E4E0D3`) and weathered stencil gray (`#858479`).
  - Signal Accents ONLY: Sickly Fluorescent Green-Yellow (`#B8C94A` / `#D4A72C`) for active lift lock & countdowns; Dried Blood / Emergency Red (`#C62828`) for damage, weight-sensor alarms, and Purge sirens.
- **Typography:**
  - Heavy distressed/condensed uppercase display font (`Anton` or `Oswald`) for floor codes, alerts, and L4D2-style full-screen round transition cards (e.g., film-grain interstitial: `DAY 03 // QUARANTINE SHAFT — SURVIVORS: 6/10`).
  - `IBM Plex Mono` or `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every timer, stat, and intercom line so numbers never jitter.
- **Atmospheric Feedback:**
  - Subtle CSS SVG film-grain overlay (3–4% opacity) + dark corner vignette.
  - **Low-HP State (< 30 HP):** Subtle screen desaturation + pulsing red edges (classic L4D2 bleed-out feel).
  - **High-Panic State:** Distinct subtle static distortion cue so players realize deceptive UI glitches/fake intercom messages are an intentional Panic mechanic, not a bug.
  - **Item Icons:** Custom inline high-contrast white/bone SVG silhouettes (L4D2 HUD style: crowbar, pill bottle, rusted can, zip-ties, winch hook), NOT colorful cartoon icons.

**Main 3-Column Tactical Cockpit (`100dvh`):**
1. **Left Column — Vertical Shaft Cross-Section:** Live elevation radar of all active floors (`LVL 01` to `LVL N`), showing the hydraulic Supply Lift descending in real time, highlighting the player's current floor, dead players, and flashing red on any floor that triggers the Weight Sensor alarm.
2. **Center Stage — Bunker Cell, Supply Lift & CCTV:**
   - Displays current cell, roommate live status, and player vitals (`HP`, `HUNGER`, `PANIC`).
   - When the Supply Lift locks onto your floor (8-second panic window): oversized, unmistakable tactical action triggers (`TAKE RATION`, `HOARD EXTRA`, `CRACK BIO-CASE`, `USE ITEM`).
   - **Anti-Downtime Mechanic (`CCTV PEEK`):** While the lift is on OTHER floors, waiting players can spend limited CCTV battery/cooldown to tap into a 3-second grainy security readout of the currently active floor to witness who is hoarding or attacking.
3. **Right Column — 3-Channel Vertical Intercom:** Strictly isolated radio feeds for `ABOVE [LVL-1]`, `CELL [LOCAL]`, and `BELOW [LVL+1]` (zero global chat during live rounds).

---

## 3. CORE GAMEPLAY & SOCIAL DEDUCTION MECHANICS
1. **Lobby & Dynamic Shrinking Tower:**
   - Instant join via 4-letter Room Code + Nickname (no login wall).
   - Supports **4 to 12 players** (balanced around the 8–10 player / 4–5 floor sweet spot).
   - **"Fill with Bots"** toggle (defaults to 8 total players for instant solo playtesting of a full 4-floor shaft).
   - **Dynamic Floor Recalculation:** 2 players per floor. Each round, total floors shrink automatically to match surviving players (e.g., 8 alive = 4 floors; 6 alive = 3 floors). If an **odd number** survive, 1 random player is assigned a **Solo Cell** (safe from a roommate attack, but if a Hoard alarm triggers on their floor, everyone knows 100% who did it).
2. **Pre-Match Loadout (Pick 1 Starting Item):**
   - `CROWBAR`: Strike roommate (-35 HP) or intimidate (blocks them from interacting with the lift for 4s).
   - `PILLS`: Clears Panic meter and grants +15 temporary HP.
   - `TAINTED CAN`: Secretly lace remaining rations on the lift (next player who eats takes delayed -30 HP).
   - `ZIP-TIES`: Restrain roommate during the 8-second lift stop so you control the supplies.
   - `WINCH CABLE`: Lower 1 ration/item directly to the floor below, OR perform a risky floor-swap / raid against the floor above.
3. **Mathematical Scarcity & The Weight-Sensor Snitch:**
   - Each round, the Supply Lift spawns at `LVL 01` with strictly fewer rations than alive players (`Math.max(1, Math.floor(alivePlayers * 0.65))`), making a boring "everyone shares peacefully" meta mathematically impossible.
   - **Silent Eat vs. Loud Hoard:** `TAKE RATION` silently restores +40 Hunger. `HOARD EXTRA` pockets an emergency ration for later, BUT trips the lift's Weight Sensor: **broadcasts a facility-wide red alarm (`ALERT: EXCESS RATIONS STOLEN ON LVL X`)** and triggers a mild oxygen drop (-10 HP to that floor). When pods shuffle next round, this fuels immediate paranoia and targeted revenge.
4. **Authoritative Round Loop (Convex Scheduler):**
   - **Phase 1 — THE DROP:** Lift descends from `LVL 01` to the bottom, locking **8 seconds per floor**. Active floor acts; other floors watch radar, talk on intercom, or use `CCTV PEEK`.
   - **Phase 2 — LOCKDOWN & COMMS (25s):** Lift locks at the bottom. High-tension vertical intercom negotiation, bluffs, and cell actions/attacks.
   - **Phase 3 — PURGE & POD SHIFT (5s):** Emergency klaxon + L4D2-style chapter card (`DAY X`). Surviving players' modular bunker pods mechanically shuffle onto new random floors with new roommates.
5. **Dual Win Conditions:**
   - **Survivors:** Survive 5 Days (rounds) OR be the last survivor alive.
   - **Hidden Role — THE SMUGGLER (1 player per match):** A sealed `BIO-CASE` rides the Supply Lift every round. Regular players can crack it open during their 8s window for bonus medkits/rations. If the Bio-Case reaches the bottom floor **untouched**, the Smuggler triggers facility self-destruct and wins solo immediately.

---

## 4. FINAL DELIVERABLES (AFTER SECTION 0 CONFIRMATION)
1. `DESIGN_SPEC.md` (UI research, layout system, state machine diagram, and balancing notes).
2. Complete Next.js + Convex codebase (`convex/schema.ts`, `convex/game.ts`, `convex/bots.ts`, modular frontend HUD components, Web Audio procedural sound engine).
3. Autonomous bots driven by Convex scheduled mutations (reacting to hunger, occasionally hoarding and triggering alarms, using items, and sending short gritty in-character intercom messages).
4. Concise `README.md` with exact commands to run locally (`npx convex dev` + `npm run dev`) and deploy free to production (`npx convex deploy` + Vercel `NEXT_PUBLIC_CONVEX_URL`).
