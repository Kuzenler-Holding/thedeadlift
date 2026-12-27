# The Dead Lift

Real-time multiplayer vertical concrete prison social deduction game — built on **Next.js (App Router)**, **Convex**, **Tailwind CSS**, and zero-asset procedural **Web Audio API**.

- **The game (`DEC-025`):** Food goes down, people go up. By day a slab of food drops past every cell. By night it comes back up as the lift, with everyone standing on it, and it can only carry so much. Nobody saw what happened on the other levels. Everybody swears they did nothing. See [`specs/GAME_DESIGN_V5.md`](./specs/GAME_DESIGN_V5.md).
- **Visual Style (`DEC-001`):** *Left 4 Dead 2* grindhouse survival HUD aesthetic (`#0C0D0B` / `#161814` wet concrete & steel, `1px solid #2C3028` hairlines, `#E4E0D3` bone ink, `#B8C94A` / `#D4A72C` fluorescent active lock, `#C62828` emergency red, `Anton` + `IBM Plex Mono` `tabular-nums`, film grain, `< 30 HP` bleed-out vignette, bone-white inline SVG silhouettes).

---

## Run Locally

Copy [`.env.example`](./.env.example) to `.env.local` if you want to configure optional or planned Phase 4–5 variables (`cp .env.example .env.local`).

### 1. Instant Solo / Bot Playtest (Zero Backend Setup)
Play immediately against 7 bots without configuring Convex:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. **PLAY SOLO** always runs in the browser on the same engine the server uses.

### 2. Full Real-Time Multiplayer (Convex + Next.js)
Run Convex in one terminal and Next.js in another:

```bash
npx convex dev
```

```bash
npm run dev
```

`npx convex dev` automatically writes `NEXT_PUBLIC_CONVEX_URL` to `.env.local`, which turns on **HOST** and **JOIN**.

---

### 3. Checks

```bash
npm test           # engine rules, whole matches, Convex scheduling, secret isolation
npm run typecheck
npm run sim        # bot balance report (win rates, survivors, causes of death)
```

---

## Free Production Deployment (Convex + Vercel)

1. **Deploy Convex backend:**
   ```bash
   npx convex deploy
   ```
   Copy the generated production deployment URL (`https://<your-deployment>.convex.cloud`).

2. **Deploy Next.js frontend to Vercel:**
   - Import `Kuzenler-Holding/thedeadlift` into Vercel (zero-config Next.js App Router).
   - Add environment variables (see [`.env.example`](./.env.example)):
     - `NEXT_PUBLIC_CONVEX_URL` = your production Convex URL *(optional for solo bot preview; required for live multiplayer rooms)*.
     - `CONVEX_DEPLOY_KEY` = Convex deploy key *(optional, for automated `npx convex deploy --cmd 'npm run build'` builds in Vercel/CI)*.
     - `NEXT_PUBLIC_APP_URL` = canonical site origin for your custom domain / OpenGraph metadata & invite links.
   - Deploy. Every push to `main` redeploys automatically.

---

## Repository Docs & Shared Contracts
- [`AGENTS.md`](./AGENTS.md) — Root rules auto-discovered by every teammate's Antigravity agent.
- [`specs/DESIGN_SPEC.md`](./specs/DESIGN_SPEC.md) — UI tokens and visual system.
- [`specs/DECISIONS_LOG.md`](./specs/DECISIONS_LOG.md) — Locked decisions (`DEC-001`–`DEC-024`).
- [`specs/ROADMAP.md`](./specs/ROADMAP.md) — Phased milestones and parallel track ownership.
- [`src/game/rules.ts`](./src/game/rules.ts) — Every rule number. [`src/config/game.ts`](./src/config/game.ts) holds `GAME_TITLE`.
- [`convex/schema.ts`](./convex/schema.ts) — Authoritative Convex schema contract.
- [`.env.example`](./.env.example) — Sample environment variables for local dev, Phase 4 QA flags, and Phase 5 Vercel/Convex deploy.
