# 0061. A sighting can name the unit types without counting them

- **Date:** 2026-12-30
- **Status:** Accepted (extends 0020)

## Context

Decision 0020 lets the Umpire show or hide a sighting's unit types, all or nothing. Shown, every
unit's type is kept, so the observers read exact counts: "2 line infantry, 1 light cavalry and 1
commander". That is often more than a glimpse across a valley would give, especially of a
screened hex (0026), yet hiding the types tells nothing of the force's make-up. The Umpire wants
something in between: "one or more line infantry, light cavalry and a commander".

## Decision

- **Unit types becomes three choices:** **None**, **Types only** and **Types and counts** (the
  default, as before). The start-turn dialog and the Umpire's report (0035) both offer them.
- **Types only keeps each type once.** The sighting stores the distinct types, so the count
  can't be read from the data, only from the strength the Umpire chose to show.
- **Worded as one or more of each:** "Prussians: line infantry, light cavalry and commander (one
  or more of each), a medium force", in the app and the turn email. Scouts alone become "Enemy
  scouts" or "Scouts of the Prussians", not "An enemy scout".
- **Allies are still told everything** (0058), counts included.

### Alternatives considered

- **A tick box per type,** to leave out, say, the commander. More flexible, but more clutter in an
  already busy dialog; left for later if the Umpire needs it.
- **Keeping every type and only hiding the counts in the app.** A commander could read the counts
  from the API, so it was rejected.

## Consequences

- API: `SightingRequest` and `UmpireSightingRequest` take `countsTypes` (default true);
  `Sighting.TypesCounted` (a migration, true for older sightings) and `typesCounted` on
  `SightingResponse`; couriers copy it; `TurnNews` words it.
- Web: `SightingsFields`' **Unit types** is a segmented control (`countsTypes` on
  `SightingEntry`); `sightedForce` words uncounted types (`describeKinds`).
