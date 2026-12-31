import {
  Badge,
  Button,
  Checkbox,
  Group,
  SegmentedControl,
  Select,
  Stack,
  Text,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import type {
  ArmySummary,
  ForceSize,
  SightedUnitResponse,
  SightingStrength,
} from "@/api/generated/model";
import type { UnitInHex } from "@/features/maps/contact";
import { hexName } from "@/features/maps/hex-grid";
import { areAllies, suggestedSize } from "@/features/maps/sightings";
import {
  entryKey,
  screeningCount,
  shownUnits,
  type SightingEntry,
  suggestedStrength,
  withPastScreen,
} from "@/features/maps/sighting-entries";
import { hasStats, unitTypeLabels } from "@/features/units/unit-types";

/** How much of the units' types a sighting tells (decision 0061). */
type TypesShown = "None" | "Types" | "Counts";

const typesShown: { value: TypesShown; label: string }[] = [
  { value: "None", label: "None" },
  { value: "Types", label: "Types only" },
  { value: "Counts", label: "Types and counts" },
];

const typesShownOf = (entry: SightingEntry): TypesShown =>
  !entry.showsTypes ? "None" : entry.countsTypes ? "Counts" : "Types";

const strengths: { value: SightingStrength; label: string }[] = [
  { value: "Hidden", label: "Hidden" },
  { value: "Rough", label: "Rough" },
  { value: "Exact", label: "Exact" },
];

const sizes: { value: ForceSize; label: string }[] = [
  { value: "Small", label: "Small" },
  { value: "Medium", label: "Medium" },
  { value: "Large", label: "Large" },
];

const describeUnits = (units: readonly SightedUnitResponse[]) =>
  units
    .map(
      (u) =>
        `${u.name} (${unitTypeLabels[u.type]}${hasStats(u.type) ? `, ${String(u.points)} points` : ""})`,
    )
    .join("; ");

interface SightingsFieldsProps {
  entries: readonly SightingEntry[];
  onChange: (entries: SightingEntry[]) => void;
  armies: readonly ArmySummary[];
  /** Where the units will be, for the hexes a sighting can be added for. */
  places: readonly UnitInHex[];
  /** Whether the Umpire can add a sighting the app didn't find (the start-turn dialog's). */
  canAdd?: boolean;
  /** What the list is, under its heading. */
  intro?: string;
  /** What the list of allies' sightings is (decision 0055), under its heading. */
  alliedIntro?: string;
  /** What's said when there's none. */
  empty?: string;
  /** Each sighting's name. */
  labelOf?: (entry: SightingEntry, armyName: string) => string;
  /**
   * Whether the sightings say which units screen (decision 0026): those the app found do, but not
   * the Umpire's report's, nor one added by hand.
   */
  showsScreening?: boolean;
}

/**
 * The start-turn dialog's sightings (step 49b, decision 0020): each army's sight of the other
 * side's hexes, prefilled, for the Umpire to change, leave out or add to; then, apart, its sight of
 * its allies' (decision 0055), told in full (decision 0058), which the Umpire can only include or
 * skip, all at once if need be. Also the Umpire's report's
 * (step 70b, decision 0035), which adds none by hand.
 */
export function SightingsFields({
  entries,
  onChange,
  armies,
  places,
  canAdd = true,
  showsScreening = true,
  intro = "What each army sees of the other side as the next turn starts: choose what it learns, or leave one out.",
  alliedIntro = "What each army sees of its allies: they're told each unit, where it stands. Leave one out to skip it.",
  empty = "No army has the other side in sight.",
  labelOf = (entry, armyName) =>
    entry.passing
      ? `${armyName} saw ${entry.allied ? "allies" : "the enemy"} pass ${hexName(entry)}`
      : `${armyName} sees ${entry.allied ? "allies in " : ""}${hexName(entry)}`,
}: SightingsFieldsProps) {
  const [adding, setAdding] = useState<{ armyId: string | null; hex: string | null } | null>(null);
  const change = (index: number, changes: Partial<SightingEntry>) => {
    onChange(entries.map((e, i) => (i === index ? { ...e, ...changes } : e)));
  };
  const armyName = (id: string) => armies.find((a) => a.id === id)?.name ?? "An army";
  // The other side's hexes, then its allies', that an army has no sighting of yet, for adding one.
  const addable = (armyId: string) => {
    const side = armies.find((a) => a.id === armyId)?.side.id;
    const taken = new Set(entries.filter((e) => e.observingArmyId === armyId).map(entryKey));
    const hexes = new Map<string, { q: number; r: number; allied: boolean; units: UnitInHex[] }>();
    for (const place of places) {
      const allied = areAllies(armies, armyId, place.army.id);
      if (!allied && place.army.side.id === side) continue;
      const key = entryKey({ ...place.hex, allied });
      if (taken.has(key)) continue;
      const found = hexes.get(key) ?? { ...place.hex, allied, units: [] };
      hexes.set(key, { ...found, units: [...found.units, place] });
    }
    return [...hexes.entries()].map(([value, hex]) => ({
      value,
      label: `${hexName(hex)}: ${hex.units.map((u) => u.unit.name).join(", ")}`,
      // Whose units they are, for finding them on a busy map (decision 0057).
      group: `${hex.allied ? "Allies: " : ""}${[...new Set(hex.units.map((u) => u.army.name))].join(" and ")}`,
      hex,
    }));
  };
  // The hexes under their armies' names, the enemy's first, then allies'.
  const addableGroups = (armyId: string) => {
    const groups = new Map<
      string,
      { allied: boolean; items: { value: string; label: string }[] }
    >();
    for (const { value, label, group, hex } of addable(armyId)) {
      const found = groups.get(group) ?? { allied: hex.allied, items: [] };
      groups.set(group, { ...found, items: [...found.items, { value, label }] });
    }
    return [...groups]
      .sort(([a, x], [b, y]) => Number(x.allied) - Number(y.allied) || a.localeCompare(b))
      .map(([group, { items }]) => ({ group, items }));
  };
  const add = () => {
    if (!adding?.armyId || !adding.hex) return;
    const found = addable(adding.armyId).find((h) => h.value === adding.hex);
    if (!found) return;
    const { q, r, allied } = found.hex;
    const units = found.hex.units.map((u) => ({
      unitId: u.unit.id,
      armyId: u.army.id,
      name: u.unit.name,
      type: u.unit.type,
      points: u.unit.points,
      afloat: (u.boats?.length ?? 0) > 0,
      screening: false,
    }));
    onChange([
      ...entries,
      {
        observingArmyId: adding.armyId,
        q,
        r,
        whereabouts: "Reported (spies, scouts)",
        screened: false,
        units,
        screenedUnits: [],
        pastScreen: false,
        byHand: true,
        allied,
        passing: false,
        include: true,
        showsHex: true,
        showsArmies: true,
        showsTypes: true,
        countsTypes: true,
        showsAfloat: units.some((u) => u.afloat),
        strength: suggestedStrength(units, allied),
        size: suggestedSize(units.reduce((sum, u) => sum + u.points, 0)),
      },
    ]);
    setAdding(null);
  };
  const armySides = [...new Set(armies.map((a) => a.side.name))].map((side) => ({
    group: side,
    items: armies.filter((a) => a.side.name === side).map((a) => ({ value: a.id, label: a.name })),
  }));
  const indexed = entries.map((entry, index) => ({ entry, index }));
  const enemy = indexed.filter(({ entry }) => !entry.allied);
  const allied = indexed.filter(({ entry }) => entry.allied);

  const field = (entry: SightingEntry, index: number) => {
    const label = labelOf(entry, armyName(entry.observingArmyId));
    return (
      <Stack
        key={`${entry.observingArmyId}-${entryKey(entry)}`}
        gap={6}
        p="xs"
        style={{ border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }}
        role="group"
        aria-label={label}
      >
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Checkbox
            label={label}
            checked={entry.include}
            onChange={(event) => {
              change(index, { include: event.currentTarget.checked });
            }}
          />
          {entry.screened && (
            <Badge color="orange" variant="light">
              Possible screen
            </Badge>
          )}
          {entry.screenedUnits.length > 0 && (
            <Badge color="orange" variant="light">
              Screened hex
            </Badge>
          )}
          {entry.passing && (
            <Badge color="blue" variant="light">
              In passing
            </Badge>
          )}
          {entry.byHand && (
            <Badge color="gray" variant="light">
              Added
            </Badge>
          )}
        </Group>
        {showsScreening && !entry.byHand && !entry.allied && (
          <Text size="xs" fw={500}>
            {screeningCount(entry)}.
          </Text>
        )}
        <Text size="xs" c="dimmed">
          {entry.whereabouts}. {describeUnits(entry.units)}.
        </Text>
        {entry.screenedUnits.length > 0 && (
          <Text size="xs" c="dimmed">
            Behind the screen: {describeUnits(entry.screenedUnits)}.
          </Text>
        )}
        {/* Allies are told in full (decision 0058): only included or skipped. */}
        {entry.include && !entry.allied && (
          <>
            <Group gap="md">
              <Checkbox
                size="xs"
                label="The hex"
                checked={entry.showsHex}
                onChange={(event) => {
                  change(index, { showsHex: event.currentTarget.checked });
                }}
              />
              <Checkbox
                size="xs"
                label="Army and nation"
                checked={entry.showsArmies}
                onChange={(event) => {
                  change(index, { showsArmies: event.currentTarget.checked });
                }}
              />
              {entry.screenedUnits.length > 0 && (
                <Checkbox
                  size="xs"
                  label="Past the screen"
                  checked={entry.pastScreen}
                  onChange={(event) => {
                    const past = event.currentTarget.checked;
                    onChange(entries.map((e, i) => (i === index ? withPastScreen(e, past) : e)));
                  }}
                />
              )}
              {shownUnits(entry).some((u) => u.afloat) && (
                <Checkbox
                  size="xs"
                  label="On boats"
                  checked={entry.showsAfloat}
                  onChange={(event) => {
                    change(index, { showsAfloat: event.currentTarget.checked });
                  }}
                />
              )}
            </Group>
            <Group gap="xs" align="flex-end">
              <Stack gap={2}>
                <Text size="xs" fw={500} id={`types-${String(index)}`}>
                  Unit types
                </Text>
                <SegmentedControl
                  size="xs"
                  aria-labelledby={`types-${String(index)}`}
                  data={typesShown}
                  value={typesShownOf(entry)}
                  onChange={(value) => {
                    change(index, {
                      showsTypes: value !== "None",
                      countsTypes: value === "Counts",
                    });
                  }}
                />
              </Stack>
              <Stack gap={2}>
                <Text size="xs" fw={500} id={`strength-${String(index)}`}>
                  Strength
                </Text>
                <SegmentedControl
                  size="xs"
                  aria-labelledby={`strength-${String(index)}`}
                  data={strengths}
                  value={entry.strength}
                  onChange={(value) => {
                    change(index, { strength: value });
                  }}
                />
              </Stack>
              {entry.strength === "Rough" && (
                <Select
                  size="xs"
                  w={110}
                  label="Size"
                  data={sizes}
                  value={entry.size}
                  allowDeselect={false}
                  onChange={(value) => {
                    if (value) change(index, { size: value });
                  }}
                  comboboxProps={{ withinPortal: false }}
                />
              )}
            </Group>
          </>
        )}
      </Stack>
    );
  };

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        Sightings
      </Text>
      <Text size="xs" c="dimmed">
        {intro}
      </Text>
      {enemy.length === 0 && (
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
      )}
      {enemy.map(({ entry, index }) => field(entry, index))}
      {allied.length > 0 && (
        <>
          <Group justify="space-between" mt="xs">
            <Text size="sm" fw={600}>
              Allies in sight
            </Text>
            <Button
              size="compact-xs"
              variant="subtle"
              disabled={allied.every(({ entry }) => !entry.include)}
              onClick={() => {
                onChange(entries.map((e) => (e.allied ? { ...e, include: false } : e)));
              }}
            >
              Skip all
            </Button>
          </Group>
          <Text size="xs" c="dimmed">
            {alliedIntro}
          </Text>
          {allied.map(({ entry, index }) => field(entry, index))}
        </>
      )}
      {!canAdd ? null : adding ? (
        <Stack gap="xs">
          <Select
            size="xs"
            label="Army told"
            data={armySides}
            value={adding.armyId}
            onChange={(value) => {
              setAdding({ armyId: value, hex: null });
            }}
            comboboxProps={{ withinPortal: false }}
          />
          {adding.armyId && (
            <Select
              size="xs"
              label="What it's told of"
              data={addableGroups(adding.armyId)}
              searchable
              nothingFoundMessage="No such units"
              value={adding.hex}
              onChange={(value) => {
                setAdding({ ...adding, hex: value });
              }}
              comboboxProps={{ withinPortal: false }}
            />
          )}
          <Group gap="xs">
            <Button size="compact-sm" disabled={!adding.hex} onClick={add}>
              Add
            </Button>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => {
                setAdding(null);
              }}
            >
              Cancel
            </Button>
          </Group>
        </Stack>
      ) : (
        <Button
          size="compact-sm"
          variant="subtle"
          leftSection={<IconPlus size={14} aria-hidden />}
          onClick={() => {
            setAdding({ armyId: null, hex: null });
          }}
          style={{ alignSelf: "flex-start" }}
        >
          Add a sighting (spies, scouts)
        </Button>
      )}
    </Stack>
  );
}
