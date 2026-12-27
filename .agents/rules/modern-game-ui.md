# Modern Game UI Rule — Antigravity Team Standard (`DEC-021`)

> Auto-discovered rule for all agents building or modifying UI in **The Dead Lift**.
> Always pair this rule with `AGENTS.md` §3 (`DEC-001` theme separation) and §6 (grindhouse palette & anti-slop ban list).

## Core Principle: Build a Modern Game, Never a Web App
Approach every screen as an indie/AA game UI designer inspired by *Left 4 Dead 2*, *Buckshot Roulette*, *Darkwood*, *Signalis*, *Inscryption*, and *Lethal Company* — never like a SaaS dashboard, marketing site, or internal wiki.

| Anti-Pattern (SaaS / AI Slop — Reject) | Modern Game Craft (Required) |
| --- | --- |
| Pinning a rules/info card permanently over the Title Screen canvas | Sacred playable poster Title Screen: full-viewport live 2D cell + minimal left campaign menu + `HOW TO PLAY` trigger |
| Nested bordered boxes (`border` inside `border` + `divide-y` lists) | Open negative space, top/left accent rules (`border-t-2`, `border-l-2`), flat atmospheric tonal bands |
| Tiny `9px–11px` monospace walls of text & tag-pill strips | Bold uppercase `Anton` headlines, crisp `12px–14px` readable prose, 1-line scannable player verbs |
| Plain text hints like ``(`WASD`/Click)`` or `[E]/LMB` | Styled diegetic `<kbd>` keycaps + real HUD bar legends + inline SVG silhouettes |
| Leaking dev/spec jargon (`V3`, `4 @ 8P`, `ZERO DOWNTIME`, `THE SCARCITY TRAP`, `≥1.25×N`, `-2 ENR/day deficit`) | Punchy, in-world, player-facing copy with zero raw Markdown or balance algebra |
| Dim dark-red `#C62828` micro-text on `#0C0D0B` (fails readability) | `#C62828` for borders/bars/display titles or solid `bg-pit-blood text-pit-bone` badges; `#E4E0D3` (`85%–95%`) for body text; `#E5534B` only for large accent titles |
| Blindly shipping TSX without looking at the rendered UI | Capture and visually inspect desktop + overlay/mobile screenshots before committing |

## Non-Negotiable UI Gates
1. **Title Screen Sacred Rule:** Live canvas stays unobstructed. Zero inline orientation panels, zero version badges, zero multi-line mechanics paragraphs.
2. **Visual-First Codex:** Rules/tutorials live inside a dedicated full-screen `HOW TO PLAY` Codex overlay with bespoke schematic SVGs, real HUD bar mirrors, `<kbd>` keycaps, item silhouettes, and keyboard chapter flipping (`←`/`→`, `1–4`, `ESC`).
3. **Copy Hygiene Audit:** Before committing UI changes, scan visible JSX text for:
   - Raw Markdown backticks or asterisks
   - Internal version tags (`V2`, `V3`, `DEC-XXX`, `@ 8P`)
   - Math formulas (`×N`, algebra expressions)
   - Hardcoded game title strings (always import `GAME_TITLE` / `GAME_SUBTITLE` from `@/config/game`)
   - Hardcoded player-facing copy outside `src/i18n/locales/{en,tr,de,fr,es}.ts` (`DEC-034`): every new or changed string must ship natural, idiomatically localized translations for all 5 languages in the same commit, passing `tests/local/i18n.test.ts`.
4. **Mandatory Screenshot Check:** Run a local build/dev capture against headless Chromium at desktop (`1440×900`) and mobile (`390×844`) viewports, open every screenshot directly, and fix any clipping, overlap, low contrast, or box-soup before committing and pushing to `main`.
