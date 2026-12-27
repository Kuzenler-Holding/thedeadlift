# The Dead Lift: game design V4

> Superseded by [`GAME_DESIGN_V5.md`](./GAME_DESIGN_V5.md) (`DEC-025`). Kept as history.

It replaced the gameplay in `BRIEF.md` §3, `GAME_DESIGN_V2.md`, `ARCHITECTURE_V2.md`, `SURVIVAL_STRATEGY_V3_DRAFT.md`, `DESIGN_ROLES_WINCON_PVP.md` and `DESIGN_LOOP_AND_RESHUFFLE.md`. Numbers live in `src/game/rules.ts`.

## Why V3 was replaced

A full 5-day V3 match took 7 minutes, gave the player about one useful action per day, and ended 8/8 alive. Bot sims averaged 0.73 deaths per match. Players sat in an empty cell between slab stops, managed 4 stats, and never met or accused each other.

## The idea

**Food goes down. People go up.** By day the slab drops past the cells. By night the same slab comes back up as the lift, with every living inmate standing on it. It can only carry so much weight, and what you ate is your weight.

It should feel like *The Platform*, not like a task-and-vent game: no task list, no kill button, no body reports. Scarcity, position and what the table looked like when it reached you do the work.

## One day (about 95 s with 8 players)

1. **Wake.** Everyone wakes on a random level, up to 3 per cell. From day 2 a twist is announced (lean day, feast, blackout, talking scale, upside down).
2. **Feed.** The slab stops at each level. Everything below happens in real time, for everyone at once:
   - **Eat.** One plate buys less than one night of hunger, so honest people get tempted too.
   - **Winch.** Each cell cranks its winch. An idle winch makes the lift weaker.
   - **Look down.** Standing at the edge shows the cell below. You can look down, never up.
   - **Shove.** The hole is open whenever the slab is elsewhere. Falling costs life and a level; from the bottom level it kills.
   - **Ride.** Stay on the slab and go down with the food.
3. **The lift.** All survivors stand together and talk. They see total weight against the limit, and a ledger of plates taken and winch state per level. Never per person.
   - Everyone points a finger, in public, and can swing it until time runs out. The most-pointed inmate goes over the edge (minimum a third of the living, ties save everyone).
   - Light enough: climb 2. Too heavy but somebody was thrown: climb 1. Too heavy and nobody thrown: no climb, everyone is hurt.
4. **Night.** Hunger is paid. At zero life you starve.

## Sides

- **Inmates** win by reaching the surface before the last night, or by throwing out every glutton.
- **Gluttons** (1 to 3, they know each other) win if the lift never arrives or they match the inmates in number. **Every plate they eat weighs double**, and only they can jam a winch, which looks exactly like cranking it.

So an honest ledger with a heavy lift means a glutton is aboard, but not who.

## Architecture

- `src/game/engine.ts`: the whole match as one JSON state. `advance(state, now)`, `applyAction`, `viewFor(player)`. No I/O.
- `convex/pit.ts`: stores that state, schedules `advance`, returns `viewFor`. Solo runs the same engine in the browser (`src/lib/usePitSession.ts`).
- `viewFor` is the only way state leaves the server. Anything secret must be stripped there (`tests/local/engine.test.ts`, "secrets").
- Walking goes through the relay or `pitPositions`, never through the match row.

## Balance (300 bot matches per size, `npm run sim`)

| Players | Gluttons | Inmates win | Deaths | Minutes |
| --- | --- | --- | --- | --- |
| 4 | 1 | 84% | 1.3 | 2.9 |
| 6 | 2 | 33% | 2.6 | 3.4 |
| 8 | 2 | 69% | 3.4 | 4.3 |
| 10 | 3 | 58% | 3.4 | 4.5 |
| 12 | 3 | 58% | 3.5 | 4.7 |

Bots remember evidence better than people and lie worse, so expect gluttons to do better with friends. Minutes count bots pointing early; people who argue will use the full timer.
