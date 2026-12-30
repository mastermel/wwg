import { Alert, List, Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { ArmyBadge } from "@/features/armies/identity/ArmyBadge";
import { endPlace, nearEnemyRange, nearWords, type NearEnemy } from "@/features/maps/near-enemy";
import type { TerrainIndex } from "@/features/maps/terrain";
import { UnitLink } from "@/features/maps/UnitLink";

interface NearEnemyListProps {
  near: readonly NearEnemy[];
  terrain: TerrainIndex;
  onShow?: (unitId: string) => void;
}

/**
 * The units whose moves end near the enemy (decision 0059), each with its army and where it ends,
 * warned of before the Umpire approves their turn.
 */
export function NearEnemyList({ near, terrain, onShow }: NearEnemyListProps) {
  const title = "Moves ending near the enemy";
  return (
    <Alert color="orange" icon={<IconAlertTriangle aria-hidden />} title={title}>
      <Text size="xs" mb="xs">
        {`These units end their moves in an enemy hex or within ${String(nearEnemyRange)} hexes of one, by the orders as given.`}
      </Text>
      <List size="sm" spacing={6} aria-label={title}>
        {near.map(({ unit, army, hex, distance }) => (
          <List.Item key={unit.id}>
            <ArmyBadge army={army} />
            {": "}
            <UnitLink unit={unit} onShow={onShow} />
            {`, ending in ${endPlace(hex, terrain)} (${nearWords(distance)})`}
          </List.Item>
        ))}
      </List>
    </Alert>
  );
}
