# 0056. Moving a unit, a hex out of reach tells how long it would take

- **Date:** 2026-12-15
- **Status:** Accepted

## Context

While moving a unit, the map shades the hexes it can reach this turn, and tapping any other hex
only says it can't get there. Commanders planning a march over several turns count hexes and
terrain by eye. The rules give no such estimate on the table, and part of the game is not knowing
how a march will go: rests (decision 0018: a third moving turn in a row is a forced march), the
enemy, concentration and supply all slow it down.

## Decision

- **Tapping a hex out of reach while moving** (a unit, or a hex's units together) outlines it and
  says how many turns getting there would take, in the move prompt, in place of the "can't get
  there this turn" notification. The Umpire, whose moves may go further, sees the same estimate
  for a target past the turn.
- **The count is the fewest turns moving every turn**, with no force-march orders, by each turn's
  own rates: the time of day cycles from the open turn, so the Morning and Afternoon marches
  (decision 0053) count, and a hex that takes more than a turn is gone part of the way into as the
  movement rules allow. Units together go at the slowest one's pace. Terrain only: the enemy, the
  concentration limits, supply and rests aren't counted, as the commander doesn't know them.
- **Up to 4 turns it's exact** ("3 turns, moving every turn"). **Beyond, it's a range**: from that
  count to a quarter as many again, rounded down ("about 5–6 turns", "about 12–15 turns"), so it
  widens with distance. It's deterministic: the same hex always gives the same answer, so tapping
  again can't narrow it.
- **It looks 30 turns ahead at most** ("more than 30 turns away"), and says when the way is closed.
- **It's information only.** It sets no order and draws no route: commanders still choose each
  turn's move themselves.

### Alternatives considered

- **A random spread.** It would feel less mechanical, but tapping again would average it out
  unless seeded, and a seeded one is no more uncertain than a fixed rule.
- **"Head that way":** setting this turn's order towards the hex. Rejected: plotting each turn's
  move is the commander's job.
- **Drawing the whole route.** Clutters the map on a phone, and comes close to plotting the march.

## Consequences

- Web only: `travel-time.ts` (`travelTime`, `travelRange`, `describeTravel`), `partAfter`
  (`calendar.ts`) for the time of day a number of turns on, and the Map page's move prompt. No API
  change.
- The low end of a range past 2 turns includes forced marches by moving turns in a row, with
  their attrition; the high end is the room for resting them off.
