> **History only.** Replaced by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). There is no panic or sanity meter and nothing hallucinates (`DEC-036`).

# Playtest Feedback #01 — Gamer QA Report (2026-12-26)

Tested live at `http://localhost:3000` across `1440x900`, `1024x768`, and `390x844` (Entry -> Lobby -> Day 1..5 -> Post-Match Dossier).

## Findings & Action Items
- **Console Errors:** `/favicon.ico` 404/403 -> add `src/app/icon.svg`.
- **P0 Bugs:** None (full 5-day loop ran cleanly with zero JS exceptions or deadlocks).
- **P1 Fixes:**
  1. **Bot Reaction Grace & Ration/Tray Economy (`Track A`):** Add 1.5–2s bot reaction grace on human's floor during `DROP`; tune bot greed/hoarding and `CONTRABAND TRAY` breach rates so lower floors get real counterplay and Smuggler win tension is viable.
  2. **Crowbar Daily Reset & Button Consistency (`Track A + B`):** Reset `CROWBAR` charge at `CHAPTER_CARD` start (not `DROP`), keep spent `CROWBAR` button visible as disabled (`USED TODAY`) instead of disappearing.
  3. **Pocket Ration Access During Slab Stop (`Track B`):** Keep `EAT POCKET RATION` available during Slab lock when `pocketRations > 0`.
  4. **Intercom Clarity & Day Scoping (`Track A + B`):** Filter live shaft intercom to current `day` after floor reshuffles; label shaft channels clearly as `LVL XX↔YY`.
  5. **Post-Match & Narrow-Viewport Polish (`Track B`):** Remove ellipsis truncation on death reasons in Post-Match Dossier; tighten `1024x768` intercom header & action bar; show `ALIVE X/N` & room code on `390x844` mobile header.
  6. **Single `<main>` & Fresh CCTV (`Track A + B`):** Render a single `<main>` landmark; expire stale CCTV peeks when The Slab advances floors.
- **P2 L4D2 / *The Platform* Feel Polish (`Track B`):**
  1. Vertical shaft cable & descent indicator in `PitCrossSection.tsx`.
  2. Progressive Hunger `< 35` warning pulse & escalating Panic CRT intensity (`>= 35` subtle, `>= 65` strong).
  3. Clearer `CONTRABAND TRAY: SEALED (SMUGGLER THREAT)` vs `BREACHED` HUD indicator.
