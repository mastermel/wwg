# 0057. Units seen in passing, and scouts told apart from forces

- **Date:** 2026-12-15
- **Status:** Accepted (amends 0020 and 0055)

## Context

The sightings due (decision 0020) look only at where the turn's orders leave the units. Two
columns that march past each other, in sight on the way but out of it by the turn's end, give no
sighting, and the Umpire has to notice and add one by hand. On the table they'd have seen each
other.

A sighting of the enemy's scouts (decision 0028) also reads like any other: "Enemy troops: 1
scouts, a small force." A scout doesn't fight and has no points, but the wording suggests a force
on its way.

When the Umpire adds a sighting by hand, the hexes offered name their units but not their armies,
so on a busy map it's hard to find the force wanted.

## Decision

- **Units seen during the turn count too.** The app replays the turn's moves: each unit goes along
  its path at an even pace, crossing into each hex halfway through its step, so every unit's move
  takes the whole turn whatever its length. At each moment, sight works as it does at the end
  (0020: the map's terrain, screens; 0055: allies). A unit of the other side, or of the army's
  allies, seen at some moment while it or its observer was on the move, but not seen where the
  turn leaves it, is **seen in passing**.
- **One sighting per hex where they were last seen.** The sightings due gain these, flagged
  **in passing**, at the hex where they were last in sight, with where that was roughly from the
  observer as it was then ("In passing: 2 hexes east of 1st Division"). The Umpire shapes, skips
  or keeps them as any other. They can't be added by hand: one added by hand is of where units are.
- **A kept sighting records that it was in passing**, and reads so ("…, seen passing").
- **A sighting of only scouts reads as scouts**: "An enemy scout, passing through, not a fighting
  force" (or "2 scouts of the Prussians, …"), with no strength, once its unit types are shown. The
  prompt starts a scouts-only sighting with its strength hidden, since a scout has none.
- **Adding a sighting by hand offers each hex under its armies' names**, enemy first, then allies,
  and the list can be searched.

### Alternatives considered

- **Time each step by its cost** (the movement table, the terrain). Truer, but it needs each
  unit's table and the time of day for every step, for a prompt the Umpire judges anyway. Not
  proposed.
- **Any hex on one route in sight of any hex on the other.** Simpler, but it flags columns that
  follow each other a day apart. Rejected.
- **Units in sight at the start that leave.** Not offered: they were in sight as the last turn
  ended, so the Umpire was prompted then. One that moves while in sight is.

## Consequences

- `Sighting.Passing` (a migration; existing rows `false`); `passing` on `SightingDueResponse`,
  `SightingRequest` and `SightingResponse`. A passing request must match a passing sighting due;
  one sighting per observer, hex, `allied` and `passing`. `Sight.Passing` works them out from each
  unit's route (the last closed turn's hex, then its open order's path).
- Turn news, the turn-started email and the app's `sightedForce` word passing and scouts-only
  sightings.
- Web: `SightingsFields` (an **In passing** badge; **Add a sighting** grouped by army,
  searchable), `sighting-entries.ts` (`entryKey`, the scouts' prefill).
