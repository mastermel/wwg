import { Anchor, Text } from "@mantine/core";
import type { ArmyUnitResponse } from "@/api/generated/model";

interface UnitLinkProps {
  unit: ArmyUnitResponse;
  /** Opens the unit on the map (its drawer, with Move and Hold); without it, only the name. */
  onShow?: (unitId: string) => void;
}

/** A unit named in a warning, in bold: a link that opens it on the map, as `HexLink` does a hex. */
export function UnitLink({ unit, onShow }: UnitLinkProps) {
  if (!onShow) {
    return (
      <Text span size="sm" fw={600}>
        {unit.name}
      </Text>
    );
  }
  return (
    <Anchor
      component="button"
      type="button"
      inherit
      fw={600}
      // The text's own colour, underlined: the theme's link colour fails contrast on a warning.
      c="inherit"
      underline="always"
      title="Show it on the map"
      style={{ verticalAlign: "baseline" }}
      onClick={() => {
        onShow(unit.id);
      }}
    >
      {unit.name}
    </Anchor>
  );
}
