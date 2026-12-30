import { Alert, List, Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { Fragment } from "react";
import { ArmyBadge } from "@/features/armies/identity/ArmyBadge";
import { endPlace, type Crossing } from "@/features/maps/near-enemy";
import type { TerrainIndex } from "@/features/maps/terrain";
import { UnitLink } from "@/features/maps/UnitLink";

interface CrossingListProps {
  crossings: readonly Crossing[];
  terrain: TerrainIndex;
  onShow?: (unitId: string) => void;
}

/**
 * The units whose routes share a hex with the enemy's this turn (decision 0060), each with its
 * army, the hex and the enemy units there, warned of before the Umpire approves their turn.
 */
export function CrossingList({ crossings, terrain, onShow }: CrossingListProps) {
  const title = "Routes crossing the enemy's";
  return (
    <Alert color="orange" icon={<IconAlertTriangle aria-hidden />} title={title}>
      <Text size="xs" mb="xs">
        These units&apos; routes share a hex with an enemy unit&apos;s this turn, where either
        starts, passes through or ends, by the orders as given.
      </Text>
      <List size="sm" spacing={6} aria-label={title}>
        {crossings.map(({ unit, army, hex, enemies }) => (
          <List.Item key={`${unit.id} ${String(hex.q)},${String(hex.r)}`}>
            <ArmyBadge army={army} />
            {": "}
            <UnitLink unit={unit} onShow={onShow} />
            {`, in ${endPlace(hex, terrain)}, with `}
            {enemies.map((enemy, i) => (
              <Fragment key={enemy.army.id}>
                {i > 0 && "; "}
                <ArmyBadge army={enemy.army} />
                {": "}
                {enemy.units.map((u, j) => (
                  <Fragment key={u.id}>
                    {j > 0 && ", "}
                    <UnitLink unit={u} onShow={onShow} />
                  </Fragment>
                ))}
              </Fragment>
            ))}
          </List.Item>
        ))}
      </List>
    </Alert>
  );
}
