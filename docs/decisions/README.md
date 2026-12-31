# Decision log

[`DESIGN.md`](../../DESIGN.md) describes the design **as it is now**. This
folder records **why** it changed, so the reasoning survives after the design
doc is updated.

## When to add an entry

Add one when a decision:

- changes something already in `DESIGN.md`, or
- picks between real alternatives that someone might later question
  (a library, a data-model rule, a security trade-off).

Small, obvious choices don't need an entry.

## Format

One file per decision: `NNNN-short-title.md`, numbered in order. Keep it short:

```markdown
# NNNN. Title

- **Date:** YYYY-MM-DD
- **Status:** Accepted | Superseded by NNNN

## Context
What prompted the decision.

## Decision
What we chose.

## Consequences
What this makes easier or harder; follow-up work.
```

Entries aren't edited after they're accepted, except to mark them superseded.
A reversal gets a new entry.

## Index

| # | Decision | Date |
|---|---|---|
| [0001](0001-design-review-hardening.md) | Design review: security, correctness and maintainability changes | 2026-09-27 |
| [0002](0002-single-repo-for-api-and-web.md) | One repository for the API and the React front-end | 2026-09-27 |
| [0003](0003-request-validation-and-trimming.md) | Public DTOs, property-targeted attributes and opt-in trimming | 2026-09-27 |
| [0004](0004-refresh-token-in-httponly-cookie.md) | Refresh token in an HttpOnly cookie, access token in memory | 2026-09-27 |
| [0005](0005-front-end-stack.md) | Front-end stack: Mantine, TanStack Router/Query, installable PWA | 2026-09-27 |
| [0006](0006-deploy-after-phase-1.md) | Deploy after Phase 1, on Komodo, before building accounts | 2026-09-27 |
| [0007](0007-end-to-end-tests.md) | End-to-end tests against the production image | 2026-09-28 |
| [0008](0008-backups-in-the-app.md) | Database backups, made by the app | 2026-09-28 |
| [0009](0009-campaign-map-stack.md) | The campaign map: MapLibre, OpenFreeMap, Mapterhorn and a server-side geocoder | 2026-09-28 |
| [0010](0010-turns-factions-and-visibility.md) | Turns in step, per army; orders; factions; one visibility rule | 2026-09-28 |
| [0011](0011-umpire-edits-orders.md) | The Umpire edits orders on a commander's behalf | 2026-09-29 |
| [0012](0012-admin-masquerade.md) | Admins masquerade as other users | 2026-09-30 |
| [0013](0013-wasatch-wargamers-branding.md) | The app is called Wasatch Wargamers, with a new mark | 2026-09-30 |
| [0014](0014-hex-grid-movement.md) | A hex grid, terrain and the rules' movement replace free movement | 2026-09-30 |
| [0015](0015-global-factions-and-units.md) | Factions and units are the club's, shared by every campaign | 2026-09-30 |
| [0016](0016-hex-terrain-in-detail.md) | A hex's map terrain, its settlement in parts, its actual terrain, and river courses | 2026-09-30 |
| [0017](0017-two-sides-contact-and-concentration.md) | Two sides a campaign, contact between them, and concentration by side | 2026-10-01 |
| [0018](0018-forced-marches-and-attrition.md) | Forced marches, attrition, and each unit's points history | 2026-10-01 |
| [0019](0019-supply-by-army.md) | Supply: each army's depots, routes by road and waterway, living off the land | 2026-10-01 |
| [0020](0020-sightings-and-couriers.md) | Sightings the Umpire shapes, and intelligence by courier between allies | 2026-10-01 |
| [0021](0021-towns-and-victory-points.md) | Towns and victory points, held by armies | 2026-10-01 |
| [0022](0022-boats-carry-units.md) | Units embark on boats, which go with them; boats are built in river towns | 2026-10-01 |
| [0023](0023-email-notifications.md) | Email notifications: whenever there's something to do, each one a user can turn off | 2026-10-02 |
| [0024](0024-commanders-and-order-of-battle.md) | Commanders on the map, and each unit's division and brigade | 2026-10-03 |
| [0025](0025-importing-the-unit-library.md) | Importing the unit library from the club's CSV, and archiving hand-entered units | 2026-10-03 |
| [0026](0026-screening.md) | Screening: a status light troops' commanders turn on, which hides their hex | 2026-10-03 |
| [0027](0027-whats-in-a-hex-first.md) | A hex's units and sightings come before its terrain on the map | 2026-10-03 |
| [0028](0028-scouts.md) | Scouts: non-combat observers the Umpire adds to an army | 2026-10-03 |
| [0029](0029-turns-shown-as-played.md) | Every turn is shown as it was played: where the units started, and their moves | 2026-10-04 |
| [0030](0030-imported-formation-commanders.md) | Formation commanders imported as Commander units | 2026-10-04 |
| [0031](0031-moving-a-hex-together.md) | A hex's units move together along one path, at the pace of the slowest | 2026-11-20 |
| [0032](0032-commander-in-chief.md) | Each army's Commander in Chief, chosen by the Umpire | 2026-11-20 |
| [0033](0033-couriers-between-commanders-in-chief.md) | Couriers ride between Commanders in Chief, and the Umpire cancels them with a note | 2026-11-20 |
| [0034](0034-commanders-have-no-ff-or-points.md) | Commanders have no FF or points | 2026-11-20 |
| [0035](0035-umpire-intelligence-reports.md) | The Umpire sends an army intelligence: allies' positions, enemy sightings, a note | 2026-11-21 |
| [0036](0036-a-player-commands-several-armies.md) | A Player can command several armies, all of one side | 2026-11-21 |
| [0037](0037-reports-between-allies-are-messages-only.md) | Reports between allies are hand-written messages only | 2026-11-21 |
| [0038](0038-the-hex-drawer-leaves-the-map-in-use.md) | The hex drawer leaves the map in use, and a unit chosen from a list is centred | 2026-11-21 |
| [0039](0039-units-and-ghosts-side-by-side.md) | Units and the ghosts of units moving in share a hex side by side | 2026-11-21 |
| [0040](0040-commanders-see-their-concentration.md) | Commanders see their own concentration, and the hexes named in warnings are links | 2026-11-22 |
| [0041](0041-a-hexs-moves-stand-out.md) | A chosen hex's moves stand out, and the rest fade | 2026-11-22 |
| [0042](0042-ci-deploys-to-komodo.md) | CI redeploys the production stack through the Komodo API | 2026-11-23 |
| [0043](0043-the-api-reports-the-version.md) | The API reports the version, and the offline cache is busted by the API contract | 2026-11-23 |
| [0044](0044-the-app-updates-itself.md) | The app reloads itself into a new deploy, and a new API build drops the saved data | 2026-11-23 |
| [0045](0045-e2e-docker-and-deploy-on-main-only.md) | The e2e, docker and deploy jobs run on `main` only, never on PRs | 2026-11-23 |
| [0046](0046-find-a-town-on-the-map.md) | Everyone can find a town on the map | 2026-11-23 |
| [0047](0047-the-umpires-note-on-approving.md) | The Umpire can leave a note when approving a turn | 2026-11-23 |
| [0048](0048-courier-speed.md) | Couriers ride faster than light cavalry, at a speed the Umpire sets | 2026-11-23 |
| [0049](0049-despatch-emails.md) | Every email is a despatch: one layout with the app's icon, a ledger and a letter | 2026-11-23 |
| [0050](0050-attrition-warnings.md) | Commanders see the attrition their orders cost | 2026-11-23 |
| [0051](0051-armies-still-to-submit.md) | Everyone sees which armies haven't submitted the turn | 2026-11-24 |
| [0052](0052-force-march-a-hex-faster.md) | A force march is a hex a turn faster, on every ground | 2026-11-25 |
| [0053](0053-time-of-day-march-a-hex.md) | The time of day's march is a hex a turn, on every ground | 2026-11-25 |
| [0054](0054-private-map-markers.md) | Everyone can keep their own markers on the map | 2026-11-25 |
| [0055](0055-allies-sight-each-other.md) | Allies sight each other, as the Umpire shapes it | 2026-12-10 |
| [0056](0056-how-long-to-get-there.md) | Moving a unit, a hex out of reach tells how long it would take | 2026-12-15 |
| [0057](0057-sightings-in-passing.md) | Units seen in passing, and scouts told apart from forces | 2026-12-15 |
| [0058](0058-allied-sightings-show-the-units.md) | Allied sightings show the units themselves | 2026-12-29 |
| [0059](0059-warn-of-moves-ending-near-the-enemy.md) | The Umpire is warned before approving moves that end near the enemy | 2026-12-29 |
| [0060](0060-warn-of-routes-crossing-the-enemy.md) | The Umpire is warned before approving routes that cross the enemy's | 2026-12-30 |
| [0061](0061-unit-types-without-counts.md) | A sighting can name the unit types without counting them | 2026-12-30 |
