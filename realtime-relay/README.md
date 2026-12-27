# The Dead Lift: movement and voice relay

A Cloudflare Worker with one Durable Object per room. It does two things:

- **Steps.** Forwards `(x, y, vx, vy, facing)` between people who stand in the same place.
- **Introductions for voice.** Browsers talk to each other directly (WebRTC). The relay carries their handshakes and tells each browser who may get its sound right now.

Who is on which level is the secret of the game, so the relay believes no browser about it. A browser shows its seat key, and the relay asks the game server (`pit:channel` in `convex/pit.ts`) who that is and what they may hear. Without the relay the game still works: people walk through Convex, a little less smoothly, and there is no voice.

## Deploy

Needs your Cloudflare login. The site and Convex deploy themselves; this does not.

1. `cd realtime-relay && npm install`
2. Check that `CONVEX_URL` in `wrangler.toml` is the site's `NEXT_PUBLIC_CONVEX_URL`.
3. `npx wrangler login`, then `npx wrangler deploy`
4. Open `https://the-dead-lift-relay.<your-subdomain>.workers.dev/health`. It must say `"protocol":"v5"` and `"server":true`.
5. Only the first time: set `NEXT_PUBLIC_MOVEMENT_WS_URL=wss://the-dead-lift-relay.<your-subdomain>.workers.dev` in Vercel and redeploy the site.

Order does not matter much. A new site with an old relay, or an old tab with a new relay, falls back to Convex steps without voice.

## Voice and IP addresses

**Without the TURN key, players in a voice room can technically find out each other's IP address.** That is how direct connections work. A browser connects only after its player has pressed the microphone, and only to others who have pressed it too; whoever never presses shows nothing. Among friends it is fine, for a streamer with strangers it is not. Such a room can switch to TEXT in the lobby. Steps never reveal an address, only voice does.

With the key, all voice goes through Cloudflare and nobody sees anybody's address. It also helps people behind strict networks. To switch it on:

1. In the Cloudflare dashboard open **Realtime**, then **TURN**, and create a TURN key. Note its ID and its API token.
2. `cd realtime-relay`
3. `npx wrangler secret put TURN_KEY_ID` and paste the ID.
4. `npx wrangler secret put TURN_KEY_API_TOKEN` and paste the token. Never put either into a file in this repository.
5. Open `/health` again: `turn` now shows `reservedGB` and `limitGB` instead of `false`. The site needs no new release.
6. Start a voice room with two people and talk. `reservedGB` goes up. If it does and voice still fails, `npx wrangler tail` shows what Cloudflare answered.

To switch it off: `npx wrangler secret delete TURN_KEY_ID`.

### What it costs

Cloudflare gives 1,000 GB a month for free and charges 0.05 dollars per GB after that. Check their pricing page, this was written from a quote of it. The relay stops at `TURN_MONTHLY_GB` (500) and lets voices connect directly for the rest of the month, **which shows addresses again**.

It counts before it hands out credentials, and far too much on purpose: as if everybody talked without a pause for 70 minutes. A room of eight reserves about 1.5 GB, so the limit is reached after about 330 such rooms. What they really use is nearer 0.07 GB.

The count is an estimate, not a meter. Somebody who takes the credentials out of their own browser can send whatever they like through them for an hour. So also set a billing notification in the Cloudflare dashboard, and delete the TURN key there if the real usage ever looks wrong.

## Run it locally

```
printf 'CONVEX_URL=http://127.0.0.1:3210\n' > .dev.vars
npx wrangler dev --port 8787
```

`.dev.vars` is ignored by git and wins over `wrangler.toml`.
