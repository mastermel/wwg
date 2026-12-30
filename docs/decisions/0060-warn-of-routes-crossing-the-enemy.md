# 0060. The Umpire is warned before approving routes that cross the enemy's

- **Date:** 2026-12-30
- **Status:** Accepted (extends 0059; settles what 0017 left for later)

## Context

Decision 0059 warns the Umpire, on approving a turn, of moves that end in or near an enemy's
hex. It looks only at where moves end. Two columns can march through the same village in one
turn and end hexes apart, or a column can march through a hex the enemy holds and out the other
side, and nothing is said. Decision 0017 left "units whose paths cross during a turn" for later.
The Umpire may want to stop such moves, so that units never enter the same hex as the enemy at any
point.

## Decision

- **Approving an army's turn also checks its routes.** A unit's route is the hex it starts the
  turn in, then each hex its order's path enters, as the API's `Whereabouts.RoutesAsync` takes it
  (a last hex it's only part way into isn't entered). A unit without an order stays put.
- **Any shared hex in the turn counts,** whenever each unit is there: the army's moving unit's
  route and an enemy unit's route (moving or not) share a hex, where either starts, passes
  through or ends. Within one turn (a part of a day), two units passing through the same hex are
  close in time anyway, and the even-pace timing of sightings in passing (0057) is too rough to
  clear a pair. Units swapping hexes always share one, so they're caught too.
- **Two cases are left out.** A hex where both units start isn't a meeting: they were already
  together, and contact said so. A hex where both end is left to 0059, which already lists it as
  "in an enemy hex".
- **Each pair is listed once,** at the first shared hex along the army's unit's route. Enemy units
  first met in the same hex are grouped by army: "Armée du Nord: Imperial Guard, in Hex (1, 0),
  with Prussian I Corps: 1st Brigade, 2nd Brigade". Units are sorted by name, then by hex along the route.
- **Shown with 0059's warning, in the same dialogs** (a second list, "Routes crossing the
  enemy's"): **Approve** asks first when there's either, and **Approve with a note** lists both.
  Cancel or **Approve anyway**, as before. The enemy's orders count as given, whatever their
  turn's status; scouts count; allies don't (as 0059).
- **Every unit named in either list opens on the map** (its drawer, with Move and Hold), closing
  the dialog and leaving the turn unapproved, so the Umpire can change the order straight away
  (decision 0011) or send the turn back. The app doesn't shorten a move itself: orders stay the
  players' to plot.

### Alternatives considered

- **Same hex at the same moment,** by 0057's replay of the turn. It flags fewer pairs, but its
  timing (every move spread evenly over the whole turn) is rough enough to clear pairs that would
  really meet, and the app would need its own copy of the replay. Rejected for now.
- **Stop the move at the hex before the meeting.** That's the app choosing a route, so it was
  rejected (see above).

## Consequences

- Web: `near-enemy.ts` gains `routesOf`, `crossings` and `EnemyWarnings`; `CrossingList`,
  `ApprovalWarnings` (both lists) and `UnitLink` (a unit's name that opens it on the map) are new;
  0059's `NearEnemyModal` becomes `ApproveAnywayModal`. `ReviewPanel` works the warnings out only
  on approving, from each unit's start and every army's open turn's orders.
- No API change.
