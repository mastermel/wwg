import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useState } from "react";
import type { ArmySummary } from "@/api/generated/model";
import type { NearEnemy } from "@/features/maps/near-enemy";
import { NearEnemyList } from "@/features/maps/NearEnemyList";
import type { TerrainIndex } from "@/features/maps/terrain";
import { useOnline } from "@/lib/use-online";

interface NearEnemyModalProps {
  army: ArmySummary;
  turn: number;
  near: readonly NearEnemy[];
  terrain: TerrainIndex;
  /** Resolves to whether it was approved: the modal stays open if not. */
  onApprove: () => Promise<boolean>;
  onClose: () => void;
}

/**
 * Asks before **Approve** approves a turn whose moves end near the enemy (decision 0059): Cancel,
 * or approve anyway. Mount it only while open.
 */
export function NearEnemyModal({
  army,
  turn,
  near,
  terrain,
  onApprove,
  onClose,
}: NearEnemyModalProps) {
  const online = useOnline();
  const [approving, setApproving] = useState(false);

  const approve = async () => {
    setApproving(true);
    const approved = await onApprove();
    setApproving(false);
    if (approved) onClose();
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={`Approve ${army.name}'s turn ${String(turn)}?`}
      centered
      size="lg"
    >
      <Stack>
        <NearEnemyList near={near} terrain={terrain} />
        <Text size="sm">Approve the turn anyway, or cancel to look at its orders first.</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} data-autofocus>
            Cancel
          </Button>
          <Button
            loading={approving}
            disabled={!online}
            onClick={() => {
              void approve();
            }}
          >
            Approve anyway
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
