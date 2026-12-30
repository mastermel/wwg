import { Stack } from "@mantine/core";
import { CrossingList } from "@/features/maps/CrossingList";
import type { EnemyWarnings } from "@/features/maps/near-enemy";
import { NearEnemyList } from "@/features/maps/NearEnemyList";
import type { TerrainIndex } from "@/features/maps/terrain";

interface ApprovalWarningsProps {
  warnings: EnemyWarnings;
  terrain: TerrainIndex;
  /** Opens a unit on the map, leaving the dialog, to change its order. */
  onShow?: (unitId: string) => void;
}

/**
 * What the Umpire is warned of before approving a turn: moves ending near the enemy (decision
 * 0059) and routes crossing the enemy's (decision 0060). Nothing, when there's neither.
 */
export function ApprovalWarnings({ warnings, terrain, onShow }: ApprovalWarningsProps) {
  if (warnings.near.length === 0 && warnings.crossings.length === 0) return null;
  return (
    <Stack gap="sm">
      {warnings.near.length > 0 && (
        <NearEnemyList near={warnings.near} terrain={terrain} onShow={onShow} />
      )}
      {warnings.crossings.length > 0 && (
        <CrossingList crossings={warnings.crossings} terrain={terrain} onShow={onShow} />
      )}
    </Stack>
  );
}
