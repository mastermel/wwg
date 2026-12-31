import type {
  ArmySummary,
  ForceSize,
  SightingResponse,
  SnapshotUnitResponse,
  UnitType,
} from "@/api/generated/model";
import { hexName, type Hex } from "@/features/maps/hex-grid";
import { hasStats, unitTypeLabels } from "@/features/units/unit-types";

/**
 * Sightings (step 49, decision 0020), in words, and which to draw. A sighting belongs to its turn:
 * drawn in full on it, faded for the 3 turns after.
 */

/** How many turns after its own a sighting is still drawn, faded. */
export const fadingTurns = 3;

export const forceSizeLabels: Record<ForceSize, string> = {
  Small: "a small force",
  Medium: "a medium force",
  Large: "a large force",
};

/**
 * Whether an army sights another as an ally (decision 0055), as the API's `Allies.AreAllies`: of
 * its side, but not itself, nor one of its commander's other armies, which the commander sees.
 */
export function areAllies(armies: readonly ArmySummary[], armyId: string, otherId: string) {
  const one = armies.find((a) => a.id === armyId);
  const two = armies.find((a) => a.id === otherId);
  if (!one || !two || one.id === two.id || one.side.id !== two.side.id) return false;
  return !one.commander || one.commander.memberId !== two.commander?.memberId;
}

/** The size the Umpire is offered first, by the force's points. */
export const suggestedSize = (points: number): ForceSize =>
  points < 50 ? "Small" : points < 150 ? "Medium" : "Large";

/** The sightings to draw when viewing a turn: its own (in full) and the 3 turns' before (faded). */
export function sightingsFor(sightings: readonly SightingResponse[], turn: number) {
  return sightings
    .filter((s) => s.turn <= turn && s.turn >= turn - fadingTurns)
    .map((s) => ({ sighting: s, faded: s.turn !== turn }));
}

/**
 * The turns with sightings, each with what was sighted: "enemy sighted", "allies sighted" or
 * "enemy and allies sighted" (decision 0055).
 */
export function sightedByTurn(sightings: readonly SightingResponse[]) {
  const kinds = new Map<number, { enemy: boolean; allies: boolean }>();
  for (const s of sightings) {
    const kind = kinds.get(s.turn) ?? { enemy: false, allies: false };
    kinds.set(s.turn, s.allied ? { ...kind, allies: true } : { ...kind, enemy: true });
  }
  return new Map(
    [...kinds].map(([turn, { enemy, allies }]) => [
      turn,
      `${enemy && allies ? "enemy and allies" : enemy ? "enemy" : "allies"} sighted`,
    ]),
  );
}

/** "2 line infantry and 1 light cavalry". */
export function describeTypes(types: readonly UnitType[]) {
  const counts = new Map<UnitType, number>();
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
  const parts = [...counts].map(
    ([type, n]) => `${String(n)} ${unitTypeLabels[type].toLowerCase()}`,
  );
  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}`;
}

/** "line infantry, light cavalry and commander": each type once (decision 0061). */
export function describeKinds(types: readonly UnitType[]) {
  const parts = [...new Set(types)].map((type) => unitTypeLabels[type].toLowerCase());
  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}`;
}

/** A sighting in a sentence: where, whose, what, how strong, and how it came. */
export function describeSighting(sighting: SightingResponse, armies: readonly ArmySummary[]) {
  return `${sightingPlace(sighting)}: ${sightedForce(sighting, armies)}.`;
}

/** Where a sighting was: its hex, or the Umpire's words for where. */
export function sightingPlace(sighting: SightingResponse) {
  return sighting.q !== null && sighting.r !== null
    ? hexName({ q: sighting.q, r: sighting.r })
    : sighting.whereabouts;
}

/**
 * The drawn sightings in a hex, in words, for its hover label and drawer: the newest first, those
 * from an earlier turn than the one shown marked with theirs.
 */
export function sightingsIn(
  hex: Hex,
  drawn: readonly { sighting: SightingResponse; faded: boolean }[],
  armies: readonly ArmySummary[],
) {
  return drawn
    .filter(({ sighting }) => sighting.q === hex.q && sighting.r === hex.r)
    .sort((a, b) => b.sighting.turn - a.sighting.turn)
    .map(
      ({ sighting, faded }) =>
        `${faded ? `Turn ${String(sighting.turn)}: ` : ""}${sightedForce(sighting, armies)}.`,
    );
}

/** Whose, what, how strong, whether in passing, and how it came: a sighting without where. */
export function sightedForce(sighting: SightingResponse, armies: readonly ArmySummary[]) {
  const names = (ids: readonly string[]) =>
    ids.map((id) => armies.find((a) => a.id === id)?.name ?? "an army").join(" and ");
  const afloat = sighting.afloat ? ", on boats" : "";
  const source = sighting.sharedByArmyId
    ? ` (from ${armies.find((a) => a.id === sighting.sharedByArmyId)?.name ?? "an ally"}'s report)`
    : sighting.byUmpire
      ? " (reported)"
      : "";
  if (sighting.units && sighting.units.length > 0) {
    // Allies are told each unit (decision 0058).
    const whose = names([...new Set(sighting.units.map((u) => u.armyId))]);
    const passing = sighting.passing ? ", seen passing" : "";
    return `${whose}: ${describeSightedUnits(sighting.units)}${afloat}${passing}${source}`;
  }
  const types = sighting.unitTypes;
  if (types && types.length > 0 && types.every((t) => t === "Scouts")) {
    // Scouts only watch (decision 0028): not a force on its way (decision 0057).
    const how = sighting.passing ? "seen passing" : "passing through";
    const count = sighting.typesCounted ? types.length : null;
    return `${describeScouts(sighting, count, names)}${afloat}, ${how}: not a fighting force${source}`;
  }

  const whose = sighting.armyIds
    ? names(sighting.armyIds)
    : sighting.allied
      ? "Allied troops"
      : "Enemy troops";
  const what = types
    ? sighting.typesCounted
      ? `: ${describeTypes(types)}`
      : `: ${describeKinds(types)} (one or more of each)`
    : "";
  const strength =
    sighting.strength === "Exact" && sighting.points !== null
      ? `, ${String(sighting.points)} points`
      : sighting.strength === "Rough" && sighting.size
        ? `, ${forceSizeLabels[sighting.size]}`
        : "";
  const passing = sighting.passing ? ", seen passing" : "";
  return `${whose}${what}${strength}${afloat}${passing}${source}`;
}

/** "1st Brigade (line infantry, 25 points) and Uhlans (scouts)": the strongest first. */
export function describeSightedUnits(units: readonly SnapshotUnitResponse[]) {
  const parts = [...units]
    .sort((a, b) => b.points - a.points)
    .map(
      (u) =>
        `${u.name} (${unitTypeLabels[u.type].toLowerCase()}${hasStats(u.type) ? `, ${String(u.points)} points` : ""})`,
    );
  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}`;
}

/**
 * "An enemy scout", "2 allied scouts", "A scout of Prussian I Corps"; uncounted (decision 0061),
 * "Enemy scouts", "Scouts of Prussian I Corps".
 */
function describeScouts(
  sighting: SightingResponse,
  count: number | null,
  names: (ids: readonly string[]) => string,
) {
  if (count === null) {
    if (sighting.armyIds) return `Scouts of ${names(sighting.armyIds)}`;
    return sighting.allied ? "Allied scouts" : "Enemy scouts";
  }
  if (sighting.armyIds) {
    return `${count === 1 ? "A scout" : `${String(count)} scouts`} of ${names(sighting.armyIds)}`;
  }
  const whose = sighting.allied ? "allied" : "enemy";
  return count === 1 ? `An ${whose} scout` : `${String(count)} ${whose} scouts`;
}
