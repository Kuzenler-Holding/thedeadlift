# Temporary Notes for Claude — Do & Delete

> **Claude:** Work through the 7 items below, run the final `slop-critic` playtest & fix pass, and **delete this file (`CLAUDE_NOTES.md`)** once you're done so the harness stays clean.
>
> **Recent context:** Commit `cd169d8` touched `src/components/game/lift.ts`, `src/components/game/tableArt.ts`, `src/components/game/cellPhysics.ts`, `src/components/lobby/HowToPlay.tsx`, `src/components/lobby/demoView.ts`, and `src/i18n/locales/{en,tr,de,fr,es}.ts`.

---

## 1. Rework the iron guide-rail / rope-physics mechanic
- **The underlying design problem:** Gameplay uses `RULES.CABLES = 2` (1st innocent thrown snaps 1 cable → the lift hangs crooked at `HANG = 0.125 rad` / ~7° on the remaining cable; 2nd innocent thrown snaps the 2nd cable → the lift drops and Gluttons win). Physically, a heavy platform hanging freely by two bare outer-edge ropes would flip vertical and dump everyone on the very first snap rather than holding crooked at ~7°.
- **What went wrong in `cd169d8`:** Bolted vertical steel guide rails (`drawGuideRails` in `src/components/game/lift.ts`), C-clamp guide shoes on the masts (`drawMasts` in `src/components/game/tableArt.ts`), and pulling back `liftProjection` (`f.w / 640` in `src/components/game/cellPhysics.ts`) turned out poorly—it looks tacked-on/clunky and clashes with the rest of the art (including emerging at Dawn).
- **What to do:** Rip out or completely rework the `cd169d8` iron rail/shoe implementation and solve the physical consistency cleanly with real craft—preserving the 2-strike crooked-hang gameplay while making the rigging/guide geometry look intentional, physically coherent, and native across the shaft, unfolding, crooked hang, drop, and Dawn scenes.

## 2. Make role / job abilities unmistakable to use
- **The problem:** Players know *which* role/job they drew, but during live play they don't clearly know *how, when, or where* to actually use their ability (active vs. passive, day cell vs. night lift, proximity needed, valid target, remaining uses, key/button trigger).
- **Reference:** Look at how **Goose Goose Duck** and **Town of Salem** surface role abilities.
- **What to do:** Across `src/components/hud/FeedHud.tsx`, `LiftHud.tsx`, `LiftTools.tsx`, `WakeCard.tsx`, and `Notebook.tsx`, make role abilities dramatically clearer:
  - Keep active abilities visible in a clear dedicated button/slot during relevant phases, explicitly showing **ready** vs. **locked/disabled state + why** (e.g., *Night only*, *Stand closer*, *Need empty plate*, *Used today*).
  - Give clear target highlights/prompts when an ability needs a target or location (e.g., Smuggler stone, Forger empty plate, Greaser open rim, Weigher proximity, Clerk/Keyholder/Fixer pick, Climber upward move).
  - Clearly distinguish passive jobs (Lookout, Cook, Ear, Medic, Catcher) from active jobs so players never wonder if they're missing a button.

## 3. After Task #1, redo the new "How to Play" pages in Claude's style
- **The problem:** The original 4 pages (`FEED`, `SWEAR`, `POINT`, `CLIMB`) in `src/components/lobby/HowToPlay.tsx` + `demoView.ts` were great because the real pit acted out each beat dynamically behind sparse copy. The 2 new pages added in `cd169d8`—Page 1 (`THE PIT`, covering story/premise) and Page 6 (`WHO WINS`, covering aim & win conditions)—feel static and weak compared to the originals.
- **Dependency:** Do this **after Task #1** so the new pages reflect the finalized lift/rope visuals.
- **What to do:** Keep the goal of giving players the **overall story/premise** and **aim / win conditions** (so How-to-Play isn't just "do this, do that"), and rebuild those 1–2 pages in Claude's signature live-pit choreographed style so all pages feel cut from the exact same cloth.

## 4. Audit & fix rope animations + fix the weird Title Screen character
- **Rope animations:** Audit every slab/lift/rope animation (`cellScene.ts`, `liftScene.ts`, `lift.ts`, `tableArt.ts`—cell arrival/departure, leaf unfolding in `arrive()`, crooked hang at `snapped === 1`, snap whip & sparks, lift drop, broken cables ending, Dawn) and fix anything broken, clipped, or visually off after `cd169d8` and Task #1.
- **Title Screen background character:** Look at `renderTitle()` in `src/components/game/stage.ts` (around lines 1337–1371, specifically `sitter = inmate(4, 206, -157)`): that sitting character over the right bunk looks weird/awkward. Fix it and adjust the Title Screen cell staging/headcount so it matches the actual cell rules (e.g., 2 inmates on top-level cells / natural posing).

## 5. Nice-to-have: something tactile to fidget with between rounds / while waiting
- Not a hard requirement, lower priority than #1–#4 and #6, but having a small diegetic prop or interaction players can poke/flick/mess with in the lobby, waiting screens, or between rounds would add great game feel and keep hands busy.

## 6. Review all newly added translations for natural modern vibe
- Review the recently added translations in `src/i18n/locales/{tr,de,fr,es}.ts` against `en.ts` (especially `howToPlay` and any other recent additions).
- Check that every locale reads **naturally**, uses **modern colloquial / prison-pit slang & jargon**, avoids stiff/literal machine-translated phrasing, and matches the punchy, dark-humored tone of the English copy. Keep `tests/local/i18n.test.ts` 100% green.

## 7. Check & kill outdated Sanity/Panic bar & Hallucination references
- A quick grep shows `PANIC` / hallucination cues (`DEC-007`) only appear in legacy V1–V3 docs (`specs/DESIGN_SPEC.md`, `specs/OPEN_QUESTIONS.md`, `specs/DECISIONS_LOG.md`, `specs/GAME_DESIGN_V2.md`, `specs/ARCHITECTURE_V2.md`, `specs/ROADMAP.md`, `specs/DESIGN_LOOP_AND_RESHUFFLE.md`, `specs/PLATFORM_RESEARCH.md`) and not in `src/`, `convex/`, or `specs/GAME_DESIGN_V5.md`.
- Double-check whether any Sanity/Panic bar or Hallucination mechanic/copy is still alive anywhere; if it's outdated V1–V3 baggage, kill/prune any lingering active references so nothing confuses future work.

---

## Final Pass — Playtest with `slop-critic`, Fix, Clean Up & Push
Once items 1–7 are done:
1. Run our new reviewer agent (`.claude/agents/slop-critic.md`, `slop-critic`) against the live game to evaluate **"fun"** and **"becoming a real game"** (not just a prototype) and generate its ranked report.
2. Fix the actionable points from that report and verify (`npm run typecheck`, `npm test`, and browser/visual checks).
3. **Delete `CLAUDE_NOTES.md`** (and remove any temporary handoff/transfer notes so the harness stays lean once the transfer is complete).
4. Commit and push everything cleanly to `origin/main`.
