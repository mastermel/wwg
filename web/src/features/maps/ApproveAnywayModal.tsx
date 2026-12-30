import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useState } from "react";
import type { ArmySummary } from "@/api/generated/model";
import { ApprovalWarnings } from "@/features/maps/ApprovalWarnings";
import type { EnemyWarnings } from "@/features/maps/near-enemy";
import type { TerrainIndex } from "@/features/maps/terrain";
import { useOnline } from "@/lib/use-online";

interface ApproveAnywayModalProps {
  army: ArmySummary;
  turn: number;
  warnings: EnemyWarnings;
  terrain: TerrainIndex;
  /** Opens a unit on the map to change its order, leaving the turn unapproved. */
  onShow: (unitId: string) => void;
  /** Resolves to whether it was approved: the modal stays open if not. */
  onApprove: () => Promise<boolean>;
  onClose: () => void;
}

/**
 * Asks before **Approve** approves a turn whose moves end near the enemy (decision 0059) or whose
 * routes cross the enemy's (decision 0060): Cancel, or approve anyway. A unit named opens on the
 * map. Mount it only while open.
 */
export function ApproveAnywayModal({
  army,
  turn,
  warnings,
  terrain,
  onShow,
  onApprove,
  onClose,
}: ApproveAnywayModalProps) {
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
        <ApprovalWarnings warnings={warnings} terrain={terrain} onShow={onShow} />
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
