# 0055. Allies sight each other, as the Umpire shapes it

- **Date:** 2026-12-10
- **Status:** Accepted (amends 0020 and 0035; amended by 0058)

## Context

Decision 0020 kept allies out of the sightings ("Allies are not sighted"): a commander learns of
an ally only from what the ally sends. Decision 0037 then cut reports between allies down to
hand-written messages, and 0040 notes that a commander never sees an ally's units. So two allied
armies can march side by side, even share a hex, and neither knows the other is there, unless the
Umpire thinks to send an Umpire's report (0035) with the ally's positions. Nothing prompts them
to.

On the table, troops in sight of friendly troops would see them, and usually know them for
friends. The sighting mechanism already does what's needed: it finds what each army can see by
the terrain and lets the Umpire shape what's learnt. It only looks at the other side.

## Decision

- **The sightings due take in allies.** When the next turn starts, each army is also offered
  every hex of **its own side's units, other than its own army's**, that its units can see, by the
  same sight rules (0020: the map's terrain, in elevation steps). Armies with the same commander
  as the observer are left out, since the commander already sees those (0040).
- **One sighting per hex per side.** A hex holding both enemy and allied units (contact) gives the
  observer two sightings: one of the enemy and one of the allies. Each sighting records whether it
  is **allied**.
- **The Umpire shapes them as they do enemy ones:** the hex or roughly where, army and nation,
  unit types, strength (exact or rough), afloat. They are prefilled as enemy sightings are (the
  hex, the armies, the types), but with the **exact strength** rather than a rough size, since
  friends can count each other. The Umpire can cut any of it back, or skip the sighting.
- **They are listed apart:** in the start-turn dialog, under **Allies in sight** after the enemy
  sightings, with a **Skip all** for a turn where the Umpire wants none.
- **Screens don't hide allies.** A screen faces the enemy, so an allied sighting shows every unit
  in the hex and never lists hidden units. The **possible screen** flag still counts the
  *enemy's* screening units in the line of sight, as it does now.
- **The Umpire can add one by hand,** as with enemy sightings (spies, scouts, a messenger met on
  the road), of any hex holding the observer's allies.
- **The Umpire's reports can carry allied sightings too** (amending 0035): the chosen units of
  the recipient's allies go as exact positions, as now, or, switched over, as sightings shaped the
  same way (one per hex, prefilled with exact strength). The recipient's own army's units and its
  commander's other armies' are never sighted.
- **Kept and drawn by the same rules of turns** (0020: in full on its turn, faded for the 3 turns
  after, again from the turn history). It is labelled **Allied troops** rather than **Enemy
  troops**, and drawn in a friendly style.
- **Visibility doesn't widen.** An allied sighting is a sighting, copied in as it was then. It
  never grants the ally's positions or orders, and it isn't passed on: reports between allies stay
  messages only (0037).

### Alternatives considered

- **A per-campaign setting, off by default.** It would keep existing campaigns as they are, but
  the Umpire can already skip every allied sighting each turn with one click. Not proposed unless
  a campaign wants allies blind to each other as a rule.
- **Allies always see each other, with no Umpire step.** This is simpler, but it bypasses the
  Umpire's judgement (fog, a misread uniform), which 0020 made the core of sightings.
- **Leave it to Umpire's reports (0035).** That needs no work, but nothing prompts the Umpire, so
  it's easily forgotten, which is the gap that prompted this proposal.

## Consequences

- `Sighting` gains `Allied` (a migration; existing rows are `false`). `SightingDueResponse`,
  `SightingRequest` and `SightingResponse` gain `allied`. A request's hex check accepts the
  observer's own side's units (not its own army's, nor its commander's other armies) when
  `allied`, and the other side's otherwise. A duplicate is keyed on observer, hex and `allied`.
- `Sight.Candidates` also yields the observer's allied hexes, with no screen hiding
  (`Screened` false, `Hidden` empty). It needs the armies' commanders to leave out the
  commander's own other armies.
- `UmpireSightingRequest` gains `allied`: the Umpire's reports accept a sighting of the
  recipient's side when `allied`, still refusing the recipient's own army's units and its
  commander's other armies'. `SendIntelligenceModal` lets the allies' chosen units go as
  positions or as sightings.
- Web: `SightingsFields` (an **Allies in sight** group, its fuller prefill and **Skip all**,
  **Add a sighting** offering allied hexes), `sightings.ts` (the **Allied troops** label),
  `SightingMarkers` (the friendly style, and its legend entry), `SightingsPanel` (enemy and allied
  sightings apart). Turn news and the turn-started email should count allied sightings apart from
  enemy ones.
- DESIGN.md: step 49's description and the sightings endpoints' rows, and a new step for the
  work. Likely three commits (API, web, e2e), each under ~500 lines, and the e2e sightings flow
  extended with an allied sighting.

