import { Group, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconEye } from "@tabler/icons-react";
import { useRef, type KeyboardEvent } from "react";
import type { ArmyTurnStatus, CampaignTurnsResponse } from "@/api/generated/model";
import { Section } from "@/components/Section";
import classes from "@/features/maps/PanelList.module.css";
import { turnWhen } from "@/features/campaigns/calendar";

const statusLabels: Record<ArmyTurnStatus, string> = {
  Draft: "draft",
  Submitted: "submitted",
  Completed: "approved",
};

interface TurnListProps {
  turns: CampaignTurnsResponse;
  /** The turn shown on the map. */
  viewing: number;
  onView: (turn: number) => void;
  /** The Umpire (every army's progress), or a commander (their own army's status). */
  manager: boolean;
  /**
   * The turns with sightings the viewer may see (step 49b), marked with an eye, each with what was
   * sighted ("enemy sighted", or allies' too: decision 0055).
   */
  sighted?: ReadonlyMap<number, string>;
  /** The armies' names by id: a commander of several sees each one's status by name (0036). */
  armyNames?: ReadonlyMap<string, string>;
}

/** A commander's status for the turn: "Draft", or by army when they have several. */
const ownProgress = (
  armyTurns: CampaignTurnsResponse["turns"][number]["armyTurns"],
  names?: ReadonlyMap<string, string>,
) =>
  armyTurns
    .map((a) =>
      armyTurns.length > 1
        ? `${names?.get(a.armyId) ?? "An army"}: ${statusLabels[a.status]}`
        : statusLabels[a.status],
    )
    .join(", ") || "—";

/**
 * The campaign's turns, newest first (DESIGN.md §3.13): choosing one shows the units where they
 * were after it. The arrow keys step through them: up and right to newer, down and left to older.
 */
export function TurnList({ turns, viewing, onView, manager, sighted, armyNames }: TurnListProps) {
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const newestFirst = [...turns.turns].reverse();

  const step = (event: KeyboardEvent, number: number) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const next = Math.min(turns.openTurn, Math.max(0, number + by));
    onView(next);
    buttons.current.get(next)?.focus();
  };

  return (
    <Section title="Turns" description="Choose one to see where the units were after it.">
      <Stack component="ul" gap={2} p={0} m={0} aria-label="Turns">
        {newestFirst.map((turn) => {
          const open = turn.closedAt === null;
          const progress =
            turn.number === 0
              ? "Setup"
              : manager
                ? `${String(turn.submitted)} of ${String(turn.armies)} submitted`
                : ownProgress(turn.armyTurns, armyNames);
          // When it fell, first: "17 June 1815, Afternoon · 2 of 3 submitted".
          const detail = [turnWhen(turn), progress].filter(Boolean).join(" · ");
          return (
            <li key={turn.number} style={{ listStyle: "none" }}>
              <UnstyledButton
                ref={(element) => {
                  if (element) buttons.current.set(turn.number, element);
                  else buttons.current.delete(turn.number);
                }}
                className={classes.row}
                aria-label={`Turn ${String(turn.number)}${open ? " (open)" : ""}: ${detail}${sighted?.has(turn.number) ? `, ${sighted.get(turn.number) ?? ""}` : ""}`}
                aria-pressed={turn.number === viewing}
                onClick={() => {
                  onView(turn.number);
                }}
                onKeyDown={(event) => {
                  step(event, turn.number);
                }}
              >
                <Group gap={6} wrap="nowrap">
                  <Text size="sm" fw={500} component="span">
                    Turn {turn.number}
                    {open && " (open)"}
                  </Text>
                  {sighted?.has(turn.number) && <IconEye size={14} aria-hidden />}
                </Group>{" "}
                <Text size="xs" c={turn.number === viewing ? undefined : "dimmed"} component="span">
                  {detail}
                </Text>
              </UnstyledButton>
            </li>
          );
        })}
      </Stack>
    </Section>
  );
}
