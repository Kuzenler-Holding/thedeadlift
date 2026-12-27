# The Dead Lift — Cloudflare Movement Relay

Streamer-safe, $0/month WebSocket movement relay powered by **Cloudflare Workers Durable Objects** (SQLite-backed + **WebSocket Hibernation API**).

- **Zero IP leaks:** All players connect to Cloudflare's nearest global edge POP — peers never see each other's IP addresses.
- **Zero Convex movement calls:** While connected, `(x, y, vx, vy, facing)` streams exclusively through this relay.
- **Free tier headroom:** Cloudflare counts incoming WS messages at 20:1 against 100k reqs/day (up to ~2M incoming moves/day) and outgoing broadcasts + `ping`/`pong` auto-responses are free.

## 3-Step Deploy (Free Plan)

```bash
cd realtime-relay
npm install
npx wrangler login
npx wrangler deploy
```

Wrangler will print your live Worker URL, e.g.:

```
https://the-dead-lift-relay.<your-subdomain>.workers.dev
```

Set it in your `.env.local` and Vercel Project Environment Variables (using `wss://`):

```env
NEXT_PUBLIC_MOVEMENT_WS_URL=wss://the-dead-lift-relay.<your-subdomain>.workers.dev
```

Redeploy Next.js/Vercel so clients pick up the public URL. While `NEXT_PUBLIC_MOVEMENT_WS_URL` is unset (or during any transient disconnect), the game automatically falls back to Convex's split `playerPositions` table.
