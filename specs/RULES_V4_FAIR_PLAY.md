> **History only.** Superseded by `DEC-024`. The current rules are in [`GAME_DESIGN_V4.md`](./GAME_DESIGN_V4.md).

# Rules V4: Fair Play & Pit Economy (`DEC-023`)

Supersedes the hostile-act targets of `DEC-020` / `DEC-022`. Everything not mentioned here stays as it is.

## Why
Bot matches with mixed starting items showed three problems:
- **The win rule is a raw count.** It depends on group size, match length, items and play style. The same targets gave `RAVAGERS` 48%, 73% and 65% wins at 5, 8 and 12 inmates.
- **`ORDER` cannot fight back.** Nothing `ORDER` does lowers the count, so good play is not rewarded.
- **There is no scarcity.** Everyone has a plate every day and 93-96% survive, so the top/bottom tension that defines the game is missing.

## 1. The Pit Ledger (team score)
Each inmate can score **at most 1 point per day** for their secret side. The cap makes the score independent of group size, match length and farming.

| Side | How the daily point is earned |
| --- | --- |
| `RAVAGERS` | Commit a crime that day and **do not get caught**: steal a rival plate, break a pact, frame plates, seal a hoarded plate, ambush. |
| `ORDER` | Do a deed that day: lower food to the floor below, honor a pact with someone on another floor, prove a theft by CCTV, make a correct accusation, or serve a warrant on a thief. |

- **Caught crimes do not count.** A Ravager whose crime is proven that day (CCTV, solo-cell theft, broken pact, correct accusation) scores 0 for the day, whatever else they did. A broken pact is always proven, so it never scores.
- Points are settled at blackout. An inmate who dies keeps earlier points and scores nothing on the day of death.
- `ORDER` thefts and `RAVAGERS` deeds score nothing. A Ravager can still share food to look innocent.
- **The side with more points wins.** A tie goes to `ORDER`. In odd groups `ORDER` has one more member and usually scores more.
- Unchanged: `ALL_DEAD`, `LAST_ALIVE`, `SMUGGLER` and the Day 3+ wipe. If no Ravager is alive at the end, `ORDER` wins.
- Players see both team totals, updated only at blackout. They never see who scored.
- Personal payout: `RAVAGERS` need at least 2 scored days, `ORDER` need at least 1 scored day and no unprovoked strikes. Dead members of the winning team who met this still win.

## 2. Accuse
During `LOCKDOWN`, a living inmate can accuse any living inmate of stealing **today**. `ACCUSE_CHARGES = 2` per match, at most 1 per day, no Energy cost.
- **Right** (the target stole a plate today): the target becomes `FLAGGED`, their crime is proven, the accuser gains `+10 TRUST`. The whole pit reads that the accusation was right.
- **Wrong:** the accuser loses `15 TRUST` and becomes `SUSPECT`. The whole pit reads that it was wrong.
- The result shows only whether the target stole. It never shows a side or role. `ORDER` inmates can be caught too.

This makes cellmates witnesses, gives the intercom something to argue about, and gives thieves a reason to choose when to strike.

## 3. Short Rations (scarcity that rotates)
- Day 1 is a full table. From Day 2, some personal plates do not arrive: `floor(alive * SHORT_RATION_PCT[day])`, starting around `0 / 12% / 20% / 25% / 25%`; later days stay at the last value.
- **Fair rotation:** nobody is shorted again until every living inmate has been shorted as often. Ties are random.
- The missing plate shows on the manifest as not sent, so everyone knows who needs help. The shorted inmate scrapes for `+10` extra Hunger and drinks at full potency that day.
- Hunger from one missed plate must not kill a healthy inmate. Two in a row without help should hurt.

## 4. Forgiveness
- **Reputation fades one step a day:** `FLAGGED` becomes `SUSPECT`, then `CLEAN`. One mistake does not make someone a target for the whole match.
- **Nobody is beaten to death on Day 1.** Blows on Day 1 stop at 1 HP.

## 5. Fairness targets (checked by simulation, mixed random items)
| Measure | Target |
| --- | --- |
| Team win rate, 5/8/12 inmates at 5 days; 8 inmates at 7 and 10 days | 42-58% each |
| Personal win rate by starting item and by Day 1 floor | within 10 points of the average |
| Personal win rate by role inside one team | within 12 points of the team |
| Survivors at the end of a 5-day match | 60-85% |
| Deaths on Day 1 | 0 |

Bots stand in for people, so these numbers are a starting point. Revisit them after real matches.
