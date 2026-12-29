# 0058. Allied sightings show the units themselves

- **Date:** 2026-12-29
- **Status:** Accepted (amends 0055)

## Context

Decision 0055 let allies sight each other, shaped by the Umpire as enemy sightings are: the hex or
roughly where, the armies, the unit types (not matched to their armies) and the strength. On the
map, each is drawn as an eye like an enemy sighting, only on a rounded square. That suits the
enemy, glimpsed through fog and screens. It doesn't suit friends: troops in sight of each other
know whose regiments they are, and a commander wants to see the ally's units where they stand,
as an Umpire's report shows an ally's positions (decision 0035).

A sighting can't draw the units, because it doesn't record them: it keeps no names, and its types
aren't tied to armies.

## Decision

- **An allied sighting records its units exactly,** as a report's snapshot does: each unit's
  name, type, points and army, in the sighting's hex (where last seen, for one in passing). They're
  copied in as they were, and the units' ids aren't kept.
- **The Umpire includes or skips it, and doesn't shape it.** Everything is shown: the hex, the
  armies, the types, the exact strength and whether they're on boats. The start-turn dialog's
  **Allies in sight** list each hex's units, each with a checkbox and **Skip all**, and no other
  controls. **Add a sighting** still offers allied hexes. The Umpire's reports send an ally's
  chosen units as positions or as sightings, as before, but the sightings aren't shaped either.
  The API ignores a request's shaping fields when `allied`.
- **It's drawn as the units,** where the eye was: each hex's units as their unit symbols in
  their armies' colours, the strongest on top with a count when there are several. They're kept and
  faded by the same rules of turns (0020). The hover label, the hex's drawer and the Sightings
  panel name each unit. They aren't buttons, as the units aren't the viewer's.
- **Older allied sightings keep the eye.** Those made before this have no units to draw.
- **Visibility still doesn't widen** (0055): it's a sighting, copied in, never the ally's live
  positions or orders. An ally's report that carried one passes the units on with it.

### Alternatives considered

- **Draw the types the sighting already has, without recording units.** It needs no API change,
  but without names or each unit's army it only approximates the units.
- **Let the Umpire untick single units in a hex.** This allows for an ally only partly made out.
  It's left out for now, since skipping the hex covers most cases.

## Consequences

- `Sighting` gains `Units` (JSON, as `IntelReport.Snapshot`; a migration, null for enemy
  sightings and older allied ones). `SightingResponse` gains `units` (`SnapshotUnitResponse`s,
  with each hex's centre). `SightingRecords.New` records them, and shows everything, when allied.
  Couriers copy them with the sighting.
- Web: `SightingsFields` drops the shaping controls for allied entries. A new
  `AlliedSightingMarkers` draws the units, and `SightingMarkers` draws only enemy sightings and
  older allied ones. `sightedForce` names the units. The legend's allied entry becomes a unit symbol.
- Turn news and the turn-started email keep wording allied sightings from their recorded fields,
  which are now always full.
