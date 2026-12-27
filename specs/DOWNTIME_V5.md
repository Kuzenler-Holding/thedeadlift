# Downtime V5: Something to do while the Slab is elsewhere (`DEC-024`)

Goal: nobody stands idle while waiting. Every wait offers a small, meaningful choice about information, survival or trust.

## Shared limits
- **When:** `DROP` while the Slab is not on your floor, and `LOCKDOWN`. Not in `PRE_DROP`, `PURGE`, or while restrained, dead, or holding an unresolved hot plate.
- **Budget:** `FREE_ACTIONS_PER_DAY = 3`. Each action type at most once per day. `REST` counts as one. Looking up or down is free and unlimited.
- **Time:** room actions take `ACTIVITY_MS = 3000` standing at the spot. Walking away, being hit or the Slab arriving cancels it, with no cost and no use spent. The server decides the result.
- Food effects are always smaller than a plate. Actions soften a bad day, they never replace eating.

## 1. Look up / look down
- At the shaft edge, choose `LOOK UP` or `LOOK DOWN` (not above `LVL 01`, not below the last floor). The view moves to that cell: its inmates, their movement and what they do, and the Slab if it is there. `LOOK BACK` or moving returns.
- While looking you cannot see your own cell, and you cannot use anything else. The Slab arriving at your floor brings you back.
- **Eyewitness:** if a plate that is not theirs is eaten on that floor while you are looking, you privately learn who took it. This is not proof by itself: use `ACCUSE`.
- Inmates being watched see a subtle `EYES ON YOU FROM ABOVE / BELOW`, without a name.
- Never reveal side, role, trust, poison or pocket contents of watched inmates.

## 2. The room (walk to it)
| Spot | Action | Effect |
| --- | --- | --- |
| Bunk | `REST` | as today: `+15 ENERGY`, cap 75 |
| Sink | `WASH UP` | `-10 ENERGY`; removes blood stains and lowers reputation one step (`FLAGGED` to `SUSPECT`, `SUSPECT` to `CLEAN`). Does not undo a caught crime. The cellmate sees it happen |
| Toilet / drain | `SEARCH` | a gamble: 45% scraps `+10 HUNGER`, 30% stashed pep `+12 ENERGY`, 25% cut hand `-6 HP` (never fatal) |
| Wall grate | `LISTEN` | `-8 ENERGY`; privately learn how many plates were stolen today on the floors above, and on the floors below |

## 3. Your cellmate
| Action | Effect |
| --- | --- |
| `PATCH UP` | `-12 ENERGY`; cellmate `+12 HP` (max 100), you `+6 TRUST`. Needs a hurt cellmate |
| `SHARE FOOD` | give 1 pocket ration to the cellmate; you `+10 TRUST`. Counts as the `ORDER` daily deed only if they were below 50 Hunger |
| `BONES` | a quick wager of 10 `ENERGY`, only if the cellmate accepts within 6s. Both secretly pick `SKULL`, `RIB` or `FIST` within 6s (skull beats rib, rib beats fist, fist beats skull). Winner takes 10 from the loser; a draw gives both `+3 TRUST`. No pick counts as a loss. Both need 10 Energy |

## 4. Neighbours above and below
| Action | Effect |
| --- | --- |
| `VOUCH` | for one inmate on the next floor up or down: `-5 ENERGY`, their reputation improves one step now. If they are proven a thief before the blackout you lose 15 `TRUST`, otherwise you gain 5 |
| Pact, intercom, quick pings, pass food down | as today, listed in the same place so they are easy to find |

## 5. Presentation
- Spots in the room glow softly when usable, with a short prompt on approach (`E`, or tap).
- One compact `WHILE YOU WAIT` panel lists what can be done now with cost and gain in plain words, and the actions left today. Tapping a room action walks there. It closes itself when the Slab arrives and never covers the timer, vitals or the task.
- Each action has its own pose, sound and floating result.
- **Your task is always on screen:** secret side, role, today's goal and whether it is done, and progress toward the personal payout. Visible in every phase, on phones, on the chapter card, and after death. Only to that player.

## 6. Bots
Bots use these actions at a believable rate with only what a person in their seat would know, including answering `BONES`.

## 7. Checks
- The fairness targets in `RULES_V4_FAIR_PLAY.md` still hold after these are added.
- No action is the best choice every day: in simulation no single action should change the personal win rate by more than 8 points.
