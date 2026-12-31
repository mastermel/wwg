import type {
  ForceSize,
  SightedUnitResponse,
  SightingDueResponse,
  SightingRequest,
  SightingStrength,
} from "@/api/generated/model";
import { hexKey } from "@/features/maps/hex-grid";
import { suggestedSize } from "@/features/maps/sightings";

/** One sighting in the start-turn list, as the Umpire is shaping it. */
export interface SightingEntry {
  observingArmyId: string;
  q: number;
  r: number;
  whereabouts: string;
  screened: boolean;
  /** What it sees: only the screen, where there is one (decision 0026). */
  units: readonly SightedUnitResponse[];
  /** What the screen in the hex hides. */
  screenedUnits: readonly SightedUnitResponse[];
  /** Whether it gets past the screen, seeing what it hides too. */
  pastScreen: boolean;
  /** Added by the Umpire rather than found. */
  byHand: boolean;
  /** Of the army's allies rather than the enemy (decision 0055). */
  allied: boolean;
  /** Seen during the turn, out of sight by its end: the hex is where last seen (decision 0057). */
  passing: boolean;
  include: boolean;
  showsHex: boolean;
  showsArmies: boolean;
  showsTypes: boolean;
  /** Whether, showing the types, it says how many of each (decision 0061), or only which. */
  countsTypes: boolean;
  /** Whether it says the force was on boats (step 51); offered only when it was. */
  showsAfloat: boolean;
  strength: SightingStrength;
  size: ForceSize;
}

/**
 * Which sighting of an army's it is: a hex can give one of the enemy and one of allies, each where
 * the turn leaves them and in passing (decision 0057).
 */
export const entryKey = (entry: { q: number; r: number; allied: boolean; passing?: boolean }) =>
  `${hexKey(entry)}${entry.allied ? ":allied" : ""}${entry.passing ? ":passing" : ""}`;

const pointsOf = (units: readonly { points: number }[]) =>
  units.reduce((sum, u) => sum + u.points, 0);

/**
 * The strength a sighting starts with: of allies, exact, as friends can count each other (decision
 * 0055); of scouts alone, hidden, as they have none (decision 0057); else a rough size.
 */
export const suggestedStrength = (
  units: readonly { type: string }[],
  allied: boolean,
): SightingStrength =>
  units.length > 0 && units.every((u) => u.type === "Scouts")
    ? "Hidden"
    : allied
      ? "Exact"
      : "Rough";

/**
 * How many of the enemy's units a sighting found there, and how many of them screen, for the
 * Umpire to judge how much to tell: "3 units there, 1 screening".
 */
export function screeningCount(entry: Pick<SightingEntry, "units" | "screenedUnits">) {
  const all = [...entry.units, ...entry.screenedUnits];
  const screening = all.filter((u) => u.screening).length;
  const there = `${String(all.length)} ${all.length === 1 ? "unit" : "units"} there`;
  if (screening === 0) return `${there}, none screening`;
  if (screening === all.length)
    return all.length === 1 ? `${there}, screening` : `${there}, all screening`;
  return `${there}, ${String(screening)} screening`;
}

/** The units a sighting shows: those it sees, and what the screen hides once past it. */
export const shownUnits = (entry: SightingEntry) =>
  entry.pastScreen ? [...entry.units, ...entry.screenedUnits] : entry.units;

/** A sighting past its screen, or back behind it, with its rough size suggested afresh. */
export const withPastScreen = (entry: SightingEntry, pastScreen: boolean): SightingEntry => {
  const changed = { ...entry, pastScreen };
  const shown = shownUnits(changed);
  return {
    ...changed,
    showsAfloat: shown.some((u) => u.afloat),
    size: suggestedSize(pointsOf(shown)),
  };
};

/**
 * Each sighting the app found, prefilled: everything shown, with a rough size (decision 0020), or
 * the strength `suggestedStrength` gives.
 */
export const initialEntries = (due: readonly SightingDueResponse[]): SightingEntry[] =>
  due.map((d) => ({
    observingArmyId: d.observingArmyId,
    q: d.q,
    r: d.r,
    whereabouts: d.whereabouts,
    screened: d.screened,
    units: d.units,
    screenedUnits: d.screenedUnits,
    pastScreen: false,
    byHand: false,
    allied: d.allied,
    passing: d.passing,
    include: true,
    showsHex: true,
    showsArmies: true,
    showsTypes: true,
    countsTypes: true,
    showsAfloat: d.units.some((u) => u.afloat),
    strength: suggestedStrength(d.units, d.allied),
    size: suggestedSize(pointsOf(d.units)),
  }));

/**
 * What a sighting tells, as shaped: of allies, everything, as they're told in full (decision 0058).
 */
export const shapeOf = (entry: SightingEntry) =>
  entry.allied
    ? {
        showsHex: true,
        showsArmies: true,
        showsTypes: true,
        countsTypes: true,
        showsAfloat: shownUnits(entry).some((u) => u.afloat),
        strength: "Exact" as const,
        size: null,
      }
    : {
        showsHex: entry.showsHex,
        showsArmies: entry.showsArmies,
        showsTypes: entry.showsTypes,
        countsTypes: entry.countsTypes,
        showsAfloat: entry.showsAfloat && shownUnits(entry).some((u) => u.afloat),
        strength: entry.strength,
        size: entry.strength === "Rough" ? entry.size : null,
      };

/** The sightings to send: those included, as shaped. */
export const toRequests = (entries: readonly SightingEntry[]): SightingRequest[] =>
  entries
    .filter((e) => e.include)
    .map((e) => ({
      observingArmyId: e.observingArmyId,
      q: e.q,
      r: e.r,
      ...shapeOf(e),
      // One added by hand lists every unit in the hex, so it tells of them all, screen or not.
      // Allies don't screen from friends, so theirs has no screen to get past.
      pastScreen: !e.allied && (e.byHand || (e.pastScreen && e.screenedUnits.length > 0)),
      allied: e.allied,
      passing: e.passing,
    }));
