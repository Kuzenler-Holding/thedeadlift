# The Dead Lift: game design V5

This is the only current rules document (`DEC-025`). It replaces `GAME_DESIGN_V4.md`. Numbers live in `src/game/rules.ts`, what each player may know lives in `src/game/view.ts`.

## Why V4 was replaced

Five playtests and 4,500 simulated matches said the same thing. The nightly ledger named names, plates and winches per level, so the table testified and nobody had to lie. Food was plentiful, so nobody had an excuse. Throwing somebody was always right, the surface was reached in 1 to 7% of matches, and eight people had 50 seconds to argue and vote at once.

## The idea

**Food goes down. People go up. Nobody knows what happened on the other levels.** The game never tells you who did what. People tell you, and some of them lie. What the game does show is where two stories do not meet.

It must not become a copy of Among Us or Town of Salem: no kill button, no night kills, no body reports, no tasks. The V4 winch was cut for that reason: it was a chore that blurred the one clear rule.

## One day (about 3 minutes, a match is 12 to 15)

1. **Wake (8 s).** A random level, up to 3 per cell. The small cells are at the top and the last level is full (8 players: 2 / 3 / 3): up there is food to steal and nobody can look in, so there are few to hide between. You learn your level and how many plates went down: as many as there are mouths.
2. **Feed (about 50 s).** You know only your own cell. The slab is ABOVE you, COMING, HERE or BELOW, by sound.
   - **Eat** one plate or more. If somebody eats two, somebody below eats none.
   - **Look down.** Shadows, no faces, and nobody counts their plates for you: to say "one of them ate two" you have to watch. You can never look up.
   - **Shove.** The hole is open whenever the slab is elsewhere. From the bottom level a fall kills, from day 2. The pit hears a scream without a name.
   - **Ride** the slab, one level, once a day. Riders do not eat.
   - **Shout.** The neighbouring levels hear a voice, not a name. Bots shout too, once a day each at most, so the last level has something to listen to while it waits. Before their own meal it is noise, after it they may give a count: true from an inmate, off by one from a glutton.
3. **The lift.** It is the food table: at night it comes back up empty, folds out six steel leaves, and everybody jumps on. Nobody has to swear before they stand on it. Everyone alive, one platform, one scale: it holds, it is heavy, or it is crushing (three plates or more over). Kilos come out only after the match, because load minus plates eaten is exactly what the gluttons ate and a careful table solves the match with it. Stages:
   - **Swear (25 s).** Each person swears two numbers: how many plates the slab came with and how many it left with. The form starts on the truth and can be changed. Silence writes down the truth. All oaths open together, and the board marks numbers that do not meet, inside a cell or between two levels. It never says who lied and never does the sums.
   - **Talk (60 s).** Who slept where is public now. Everyone READY skips the clock.
   - **Point (20 s).** Most fingers, at least a third of the living, more than "nobody", and no tie.
   - **Last words (10 s).** Only the accused speaks. Fingers may be taken back, never swung to somebody new.
4. **Reckoning.** Shove, fall, name, role, climb, in that order.
5. **Night.** Hunger is paid.

## The lift

| Night | Climb |
| --- | --- |
| Glutton thrown | +2 |
| Innocent thrown | 0, and one of two ropes snaps. From then on it hangs crooked. The second snap loses the match |
| Nobody thrown, light enough | +2 |
| Nobody thrown, too heavy | +1, everyone loses 15 life |

The surface is 9 levels up. The fifth and last night climbs double. **The lift holds everyone plus one plate each.** A glutton's plate weighs double, so every living glutton makes it too heavy unless somebody goes hungry for them.

**Inmates** win at the surface or when the last glutton is gone. **Gluttons** win if the ropes go, if the fifth night falls short, or if they match the inmates in number.

## Jobs

Every match draws from a pool of fourteen. Inmates get 1 job at 4-5 players, 2 at 6-7, 3 at 8-9, 4 at 10-12; gluttons get one trick each, two at most; there may be a Bait. Every glutton is told an inmate job that was not dealt, as a cover. With a single glutton (4-5 players) there is no Weigher and no Cook, and there is only a Cook when there is a Forger. While everybody swears, gluttons see what their partners have sworn, so they can line their story up.

| Job | Does |
| --- | --- |
| Weigher | Once a night, next to somebody: heavy (two plates' worth or more) or not. A glutton's single plate reads heavy |
| Lookout | Sees faces down the hole |
| Cook | Sees which plates are forged or rotten |
| Ear | Knows every voice in the shaft |
| Medic | Sees who is starving and who is full on the lift, and what the dead really were |
| Clerk | Once a night, learns how many real plates one person ate. A note or a fake plate makes honest people look bad here too |
| Forger (glutton) | Once a day, makes an empty plate look full. Whoever grabs it goes hungry and is told so privately |
| Smuggler (glutton) | Once a day, puts a stone in a cellmate's pocket: they weigh one plate more tonight, on the scale and in the Weigher's hands. The victim finds it the next morning. On the night itself they can only say "I ate one, I swear", and the next day they know it was somebody from yesterday's cell |
| Catcher | Once a day, nobody goes over the edge in their cell: not from a shove, not from a greased edge. It happens by itself and everybody there sees whose arm it was |
| Climber | Once a day, before or after the food, climbs one level up and may eat there. Both cells see who it is |
| Keyholder | On the lift, picks one person who wakes up in the same cell tomorrow. Not on the last night |
| Greaser (glutton) | Once a day, greases the edge of the hole in their cell. The first inmate who looks down slips and falls one level. Nobody pushed and nobody is named. Gluttons know their own and do not slip. Not on the last level |
| Fixer (glutton) | On the lift, picks one person who wakes up on the last level tomorrow. Has the last word over the Keyholder. Not on the last night |
| Bait (own side, 7+ players, half of the matches) | From day 2: eat two plates and get thrown that same night. Then the match ends and the Bait beats everybody. Counts as an inmate for everything else, so throwing a Bait who ate less is an innocent thrown |

**The deck.** The first morning opens with the same card for everybody, and it stays one tap away:

- How many inmates and how many gluttons.
- **Here for sure:** one glutton trick and (from 6 players) one inmate job that really were dealt.
- **Maybe:** 4 to 7 more, always the same number for a table of that size. The other real jobs, every glutton's cover, and lies.
- **One more** (from 7 players): one real job that is on neither list. Its holder is told so. Claiming it is hard to believe and may be true.

The lobby shows the whole pool a table of that size draws from.

**Hanging on.** Shoved over the edge of the last level, you hang by your fingertips for 5 seconds. A cellmate can pull you up at once; whoever pushed you needs 3 seconds before pushing again, and that second push is the fall. Nobody helps, nobody pushes: you climb out alone. The slab arriving saves you too.

**The job key.** Every job that is used sits on one key, `G`, always bottom right. It says what it does and on whom, or why it cannot be used right now (`src/game/jobs.ts`). Jobs that work by themselves say so. A job that needs somebody goes to the person you picked; only without a pick does it take the nearest.

**The tin.** An empty tin lies in every cell and can be kicked or tapped. It is on your own screen only, so it proves nothing.

## What keeps it uncertain

- **Dirty notes.** From day 2 one inmate a day finds one: eat two, swear false, shove somebody. Doing it pays 20 life. So honest people look guilty, and "I had a note" is a story anyone can tell.
- **The dead** may spoil one plate a day (two above 6 living). Whoever eats it is sick in front of their cell and gets nothing.
- **Twists** on days 3 and 4: lean day, feast, blackout, hold your tongues (no talking tonight), upside down.

## After the match

Every night side by side: what each person swore, what was really on the table, who forged, who had a note. Plus up to five awards.

Every night in the recap also names whoever starved or fell, and whoever slipped on grease.

## Tables

The host picks VOICE or TEXT in the lobby. It never changes the rules.

- **VOICE:** microphones inside the game, with walls. In a cell you hear only your cell, on the lift everybody hears everybody, during last words only the doomed speaks, the dead hear the living but are heard only by the dead. Typing still works, so nobody needs a microphone. No Discord call: it has no walls, and nobody wants to run one next to the game.
- **TEXT:** everybody types.

Voice goes from player to player. With a Cloudflare TURN key on the relay it goes through Cloudflare instead, which hides players' addresses from each other. The relay stops handing out that route before the free monthly allowance is used up and falls back to direct connections.

A closed tab hands the body to a brain and keeps the seat. The host seat moves to somebody who is here. Everyone dead in solo: skip to the end.

## Architecture

- `src/game/engine.ts`: the match as one JSON state. `advance(state, now)`, `applyAction`. No I/O.
- `src/game/view.ts`: `viewFor(player)` is the only way state leaves the server. `tests/local/secrets.test.ts` guards it.
- `src/game/bots.ts` (belief as log-odds, what bots do), `src/game/lines.ts` (what they say), `src/game/awards.ts`.
- `convex/pit.ts` stores the state and schedules `advance`. Solo runs the same engine in the browser (`src/lib/usePitSession.ts`).
- Walking goes through the relay or `pitPositions`, never through the match row.
- `RECKON` in `rules.ts` is the one timeline that canvas, cards and sound follow during the reckoning.
