# 0059. The Umpire is warned before approving moves that end near the enemy

- **Date:** 2026-12-29
- **Status:** Accepted

## Context

Contact (decision 0017) warns the Umpire of hexes holding both sides, by the orders as given. It
says nothing of a unit ordered to end its move beside the enemy, or a hex or two short. That's
often where the Umpire wants to look before letting a turn stand: a commander may have
blundered into reach of the enemy, or be closing for a battle the Umpire will have to set up.
And approving is one click, so it's easy to pass over.

## Decision

- **Approving an army's turn checks its moves first.** A unit is listed when its orders take it
  to a new hex (it ends somewhere other than it started the turn) that is an enemy unit's hex or
  within two hexes of one (`nearEnemyRange`).
- **The enemy is where the orders as given leave it,** whatever its turn's status, as contact is
  worked out. Every unit of the other side counts, scouts included; allies don't.
- **It warns, and doesn't refuse.** **Approve** asks first (*Approve Armée du Nord's turn 1?*),
  listing each unit with its army, its name, the hex its move ends in (and the settlement there)
  and how near the enemy that is, nearest first; **Cancel** or **Approve anyway**. **Approve with
  a note** shows the same list above the note, its button reading **Approve anyway**. With
  nothing to warn of, **Approve** stays one click.
- **Worked out in the app** from what the Umpire's map already loads, as contact is: no API
  change.

### Alternatives considered

- **Check in the API and return a warning from approve.** It would cover every client, but the
  app is the only one, and it already has everything needed; an extra round trip and a "confirm"
  flag on the endpoint buy nothing yet.
- **Use where the enemy starts the turn.** Steadier, as the enemy's orders may change until
  approved, but it misses the case that matters most: both sides marching towards each other.
  The Umpire sees the enemy's ghosts on the map either way.
- **Leave scouts out,** as contact does. Kept in for now: a scout ending beside the enemy is still
  something the Umpire may want to see. It's a filter away if it proves noisy.

## Consequences

- Web: `near-enemy.ts` (`nearEnemy`, `nearEnemyRange`, `endPlace`, `nearWords`), `NearEnemyList`,
  and `NearEnemyModal` for plain **Approve**; `ApproveModal` takes the list too. `ReviewPanel`
  works it out from each unit's start (`armyUnits`) and the orders as given (`places`).
- A commander isn't warned: they don't see where the enemy is.
