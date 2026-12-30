import type { ArmySummary, UnitPosition } from "@/api/generated/model";
import type { UnitInHex } from "@/features/maps/contact";
import { hexDistance, hexKey, hexName, type Hex } from "@/features/maps/hex-grid";
import type { TerrainIndex } from "@/features/maps/terrain";

/**
 * Moves that end near the enemy (decision 0059), and routes that cross the enemy's (decision 0060):
 * before approving an army's turn, the Umpire is warned of each of its units whose orders take it
 * into an enemy's hex or within `nearEnemyRange` hexes of one, or along a route sharing a hex with
 * an enemy unit's this turn. Warnings only: the Umpire can approve anyway.
 */

/** How close to the enemy a move may end, in hexes, before the Umpire is warned. */
export const nearEnemyRange = 2;

/** One of the army's units that ends its move near the enemy. */
export interface NearEnemy {
  unit: UnitInHex["unit"];
  army: ArmySummary;
  /** Where its move ends. */
  hex: Hex;
  /** How far it is from the nearest enemy unit, in hexes: 0 in its hex. */
  distance: number;
}

/**
 * The army's units that move this turn (end in another hex than they start in) and end within
 * `range` hexes of a unit of the other side, nearest first. The enemy is where the orders as given
 * leave it, whatever its turn's status, as contact is worked out (step 46).
 */
export function nearEnemy(
  army: ArmySummary,
  starts: readonly UnitInHex[],
  ends: readonly UnitInHex[],
  range = nearEnemyRange,
): NearEnemy[] {
  const startOf = new Map(starts.map((s) => [s.unit.id, hexKey(s.hex)]));
  const enemy = ends.filter((e) => e.army.side.id !== army.side.id).map((e) => e.hex);
  if (enemy.length === 0) return [];

  const near: NearEnemy[] = [];
  for (const end of ends) {
    if (end.army.id !== army.id) continue;
    const start = startOf.get(end.unit.id);
    // Not on the map before this turn, or not moving: its orders take it nowhere new.
    if (start === undefined || start === hexKey(end.hex)) continue;
    const distance = Math.min(...enemy.map((hex) => hexDistance(end.hex, hex)));
    if (distance <= range) near.push({ unit: end.unit, army: end.army, hex: end.hex, distance });
  }
  return near.sort(
    (a, b) => a.distance - b.distance || a.unit.name.localeCompare(b.unit.name, "en"),
  );
}

/** Where a move ends, in words: "Hex (3, −2), Brussels". */
export function endPlace(hex: Hex, terrain: TerrainIndex) {
  const name = terrain.cell(hex)?.settlement.name;
  return name ? `${hexName(hex)}, ${name}` : hexName(hex);
}

/** How near the enemy it ends, in words. */
export const nearWords = (distance: number) =>
  distance === 0
    ? "in an enemy hex"
    : `${String(distance)} ${distance === 1 ? "hex" : "hexes"} from the enemy`;

/** A unit's route this turn: the hex it starts in, then each hex it enters, in order. */
export interface Route {
  unit: UnitInHex["unit"];
  army: ArmySummary;
  /** One hex for a unit that stays put. */
  hexes: Hex[];
}

/**
 * Each unit's route by the orders as given, as the API's `Whereabouts.RoutesAsync`: its start,
 * then its path, but for a last hex it's only part way into (it's still in the hex before). A
 * unit without an order, or one not on the map before this turn, stays where it is.
 */
export function routesOf(
  starts: readonly UnitInHex[],
  orders: readonly Pick<UnitPosition, "unitId" | "q" | "r" | "path" | "progress">[],
): Route[] {
  const orderOf = new Map(orders.map((o) => [o.unitId, o]));
  return starts.map(({ unit, army, hex }) => {
    const order = orderOf.get(unit.id);
    const hexes = [hex];
    if (order) {
      const steps = order.progress === null ? order.path : order.path.slice(0, -1);
      // A landing or boarding has no path: only where it ends.
      for (const step of [...steps, { q: order.q, r: order.r }]) {
        if (hexKey(step) !== hexKey(hexes[hexes.length - 1])) hexes.push(step);
      }
    }
    return { unit, army, hexes };
  });
}

/** Enemy units an army's moving unit meets: those of one army, in the same hex. */
export interface CrossingArmy {
  army: ArmySummary;
  units: UnitInHex["unit"][];
}

/** One of the army's units whose route shares a hex with enemy units' routes. */
export interface Crossing {
  unit: UnitInHex["unit"];
  army: ArmySummary;
  /** The first hex along its route that an enemy unit's route shares too. */
  hex: Hex;
  /** The enemy units whose routes first meet its route there, by army. */
  enemies: CrossingArmy[];
}

/**
 * The army's units that move this turn and whose route shares a hex with a unit of the other side
 * (decision 0060): any hex, at any time in the turn, whether either starts, passes through or ends
 * there. Where both start is no meeting (they were together already), and where both end is
 * left to `nearEnemy`, which says so. Each pair is told once, at the first such hex along the
 * army's unit's route. By unit name, then along its route.
 */
export function crossings(army: ArmySummary, routes: readonly Route[]): Crossing[] {
  const enemy = routes
    .filter((r) => r.army.side.id !== army.side.id)
    .map((r) => ({ ...r, keys: r.hexes.map(hexKey) }));
  if (enemy.length === 0) return [];

  const found: Crossing[] = [];
  for (const route of routes) {
    if (route.army.id !== army.id || route.hexes.length < 2) continue;
    const last = route.hexes.length - 1;
    const byStep = new Map<number, Map<string, CrossingArmy>>();
    for (const other of enemy) {
      const step = route.hexes.findIndex((hex, i) => {
        const j = other.keys.indexOf(hexKey(hex));
        if (j < 0) return false;
        const bothStart = i === 0 && j === 0;
        const bothEnd = i === last && j === other.keys.length - 1;
        return !bothStart && !bothEnd;
      });
      if (step < 0) continue;
      const armies = byStep.get(step) ?? new Map<string, CrossingArmy>();
      byStep.set(step, armies);
      const entry = armies.get(other.army.id) ?? { army: other.army, units: [] };
      armies.set(other.army.id, entry);
      entry.units.push(other.unit);
    }
    for (const [step, armies] of [...byStep].sort(([a], [b]) => a - b)) {
      found.push({
        unit: route.unit,
        army: route.army,
        hex: route.hexes[step],
        enemies: [...armies.values()]
          .map((a) => ({ ...a, units: a.units.sort((x, y) => x.name.localeCompare(y.name, "en")) }))
          .sort((a, b) => a.army.name.localeCompare(b.army.name, "en")),
      });
    }
  }
  // Stable: each unit's crossings stay in order along its route.
  return found.sort((a, b) => a.unit.name.localeCompare(b.unit.name, "en"));
}

/** What the Umpire is warned of before approving an army's turn. */
export interface EnemyWarnings {
  near: NearEnemy[];
  crossings: Crossing[];
}

/** Whether there's anything to warn of. */
export const warnsOf = (warnings: EnemyWarnings) =>
  warnings.near.length > 0 || warnings.crossings.length > 0;
