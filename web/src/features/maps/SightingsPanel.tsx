import { List, Stack, Text } from "@mantine/core";
import type { ArmySummary, SightingResponse } from "@/api/generated/model";
import { Section } from "@/components/Section";
import { HexLink } from "@/features/maps/HexLink";
import { sightedForce, sightingPlace } from "@/features/maps/sightings";

interface SightingsPanelProps {
  /** The viewer's sightings (the Umpire's, every army's). */
  sightings: readonly SightingResponse[];
  armies: readonly ArmySummary[];
  /** The turn shown on the map. */
  turn: number;
  /** The Umpire sees every army's, under the army that saw them. */
  manager: boolean;
}

/**
 * The sightings made for the turn shown (step 49b, decision 0020), in words: what the Umpire
 * revealed of the other side, then of allies (decision 0055). Nothing when there's none.
 */
export function SightingsPanel({ sightings, armies, turn, manager }: SightingsPanelProps) {
  const shown = sightings.filter((s) => s.turn === turn);
  if (shown.length === 0) return null;
  const enemy = shown.filter((s) => !s.allied);
  const allied = shown.filter((s) => s.allied);
  const list = (them: readonly SightingResponse[], label: string) => (
    <List size="sm" spacing={4} aria-label={label}>
      {them.map((sighting) => (
        <List.Item key={sighting.id}>
          {manager && (
            <Text span size="sm" fw={600}>
              {armies.find((a) => a.id === sighting.observingArmyId)?.name ?? "An army"} saw{" "}
            </Text>
          )}
          {sighting.q !== null && sighting.r !== null ? (
            <HexLink hex={{ q: sighting.q, r: sighting.r }} />
          ) : (
            sightingPlace(sighting)
          )}
          : {sightedForce(sighting, armies)}.
        </List.Item>
      ))}
    </List>
  );
  return (
    <Section
      title="Sightings"
      description={`What was seen of the ${
        enemy.length === 0 ? "allies" : allied.length === 0 ? "enemy" : "enemy and allies"
      } on turn ${String(turn)}.`}
    >
      <Stack gap="xs">
        {enemy.length > 0 && list(enemy, "Sightings")}
        {allied.length > 0 && (
          <>
            <Text size="sm" fw={600}>
              Allies
            </Text>
            {list(allied, "Allied sightings")}
          </>
        )}
      </Stack>
    </Section>
  );
}
