import type { ArmySummary } from "@/api/generated/model";
import type { UnitInHex } from "@/features/maps/contact";
import { hexDistance, hexKey, hexName, type Hex } from "@/features/maps/hex-grid";
import type { TerrainIndex } from "@/features/maps/terrain";

/**
 * Moves that end near the enemy (decision 0059): before approving an army's turn, the Umpire is
 * warned of each of its units whose orders take it into an enemy's hex or within `nearEnemyRange`
 * hexes of one. A warning only: the Umpire can approve anyway.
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
