import { Marker } from "react-map-gl/maplibre";
import type { ArmySummary, SightingResponse } from "@/api/generated/model";
import { armyColorVar } from "@/features/armies/identity/army-colors";
import classes from "@/features/maps/AlliedSightingMarkers.module.css";
import { hexKey } from "@/features/maps/hex-grid";
import { UnitSymbol } from "@/features/units/UnitSymbol";

/** An army no longer in the campaign: grey, as a report's snapshot draws one. */
const gone = "var(--mantine-color-silver-3)";

/**
 * Allied sightings' units on the map, inside a CampaignMap (decision 0058): each hex's, where a
 * sighting's eye would be, as their unit symbols in their armies' colours, the strongest on top
 * with a count when there are several; faded for the turns after their own. Only the newest
 * sighting of a hex is drawn. For sight only: the hover label and the Sightings panel name them.
 */
export function AlliedSightingMarkers({
  sightings,
  armies,
}: {
  sightings: readonly { sighting: SightingResponse; faded: boolean }[];
  armies: readonly ArmySummary[];
}) {
  const colors = new Map(armies.map((a) => [a.id, armyColorVar(a.color)]));
  const newest = new Map<string, { sighting: SightingResponse; faded: boolean }>();
  for (const drawn of sightings) {
    const { q, r, units } = drawn.sighting;
    if (q === null || r === null || !units || units.length === 0) continue;
    const key = hexKey({ q, r });
    const there = newest.get(key);
    if (!there || there.sighting.turn < drawn.sighting.turn) newest.set(key, drawn);
  }
  return (
    <>
      {[...newest.values()].map(({ sighting, faded }) => {
        const units = [...(sighting.units ?? [])].sort((a, b) => b.points - a.points);
        const top = units.at(0);
        const next = units.at(1);
        if (!top || sighting.latitude === null || sighting.longitude === null) return null;
        return (
          <Marker
            key={sighting.id}
            longitude={sighting.longitude}
            latitude={sighting.latitude}
            anchor="center"
            // Where a sighting's eye is: above the hex's centre, clear of the viewer's own units.
            offset={[0, -18]}
            style={{ pointerEvents: "none" }}
          >
            <span className={classes.allies} data-faded={faded} aria-hidden>
              {next && (
                <span className={classes.under}>
                  <UnitSymbol type={next.type} color={colors.get(next.armyId) ?? gone} width={26} />
                </span>
              )}
              <span className={classes.top}>
                <UnitSymbol type={top.type} color={colors.get(top.armyId) ?? gone} width={26} />
              </span>
              {next && <span className={classes.count}>{units.length}</span>}
            </span>
          </Marker>
        );
      })}
    </>
  );
}
