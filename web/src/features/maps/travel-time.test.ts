import { describe, expect, it } from "vitest";
import type { HexCellResponse, Nation, TurnPart } from "@/api/generated/model";
import {
  partAfter,
  rulesAfternoonNations,
  rulesMorningNations,
} from "@/features/campaigns/calendar";
import { hexGrid, hexKey, type Hex } from "@/features/maps/hex-grid";
import { ratesFor, ratesOf, reach } from "@/features/maps/movement";
import { indexTerrain, noSettlement } from "@/features/maps/terrain";
import {
  describeTravel,
  travelRange,
  travelTime,
  type Traveller,
} from "@/features/maps/travel-time";

// Around Waterloo in kilometre hexes: room for marches of several turns south from (0, 0).
const grid = hexGrid({ west: 4.2, south: 50.6, east: 4.6, north: 50.8 }, 1000);
const start = { q: 0, r: 0 };
const south = (r: number): Hex => ({ q: 0, r });
const rules = ratesOf(undefined);
const marches = { morningNations: rulesMorningNations, afternoonNations: rulesAfternoonNations };

const terrainOf = (cells: [Hex, HexCellResponse["terrain"]][]) =>
  indexTerrain({
    cells: cells.map(([hex, terrain]) => ({
      ...hex,
      terrain,
      forest: false,
      settlement: noSettlement,
      setByUmpire: true,
    })),
    edges: [],
  });
const flat = terrainOf([]);

const unit = (
  type: Traveller["type"],
  { nation = "Britain", part = "Night" }: { nation?: Nation; part?: TurnPart } = {},
): Traveller => ({
  type,
  ratesOn: (turn) => ratesFor(rules, type, nation, partAfter(part, turn), marches),
});

const turns = (time: ReturnType<typeof travelTime>) =>
  time.kind === "turns" ? time.turns : time.kind;

describe("travelTime", () => {
  it("counts the turns moving every turn", () => {
    const infantry = [unit("LineInfantry")];
    expect(grid.contains(south(9))).toBe(true);
    expect(turns(travelTime(grid, start, south(2), infantry, flat))).toBe(1);
    expect(turns(travelTime(grid, start, south(3), infantry, flat))).toBe(2);
    expect(turns(travelTime(grid, start, south(8), infantry, flat))).toBe(4);
    expect(turns(travelTime(grid, start, south(9), infantry, flat))).toBe(5);
    expect(turns(travelTime(grid, start, south(9), [unit("LightCavalry")], flat))).toBe(3);
  });

  it("goes by each turn's time of day", () => {
    // From a Morning: French infantry go 3, then 2, then 2; Russians 2, then 1, then 2.
    const french = [unit("LineInfantry", { nation: "France", part: "Morning" })];
    const russian = [unit("LineInfantry", { nation: "Russia", part: "Morning" })];
    expect(turns(travelTime(grid, start, south(7), french, flat))).toBe(3);
    expect(turns(travelTime(grid, start, south(7), russian, flat))).toBe(4);
    expect(turns(travelTime(grid, start, south(5), russian, flat))).toBe(3);
  });

  it("goes part of the way into a hex that takes more than a turn", () => {
    // High hills all round, so there's no way round them.
    const around: [Hex, "HighHill"][] = [];
    for (let q = -4; q <= 4; q++)
      for (let r = -4; r <= 4; r++) if (q !== 0 || r !== 0) around.push([{ q, r }, "HighHill"]);
    const hills = terrainOf(around);
    const infantry = [unit("LineInfantry")];
    expect(turns(travelTime(grid, start, south(1), infantry, hills))).toBe(2);
    expect(turns(travelTime(grid, start, south(2), infantry, hills))).toBe(4);
    // Half a turn on the flat, a quarter of the way in, then a turn and a half more.
    const later = terrainOf([[south(2), "HighHill"]]);
    expect(turns(travelTime(grid, start, south(2), infantry, later))).toBe(3);
  });

  it("waits for the next turn when a step doesn't fit what's left of this one", () => {
    // Half a turn on the flat; low hills take a whole turn, so it goes in next turn.
    const hill = terrainOf([[south(2), "LowHill"]]);
    expect(turns(travelTime(grid, start, south(2), [unit("LineInfantry")], hill))).toBe(2);
  });

  it("carries on into the hex it's part of the way into", () => {
    const hills = terrainOf([[south(1), "HighHill"]]);
    const halfway = { ...unit("LineInfantry"), carried: { hex: south(1), progress: 0.5 } };
    expect(turns(travelTime(grid, start, south(1), [halfway], hills))).toBe(1);
  });

  it("goes at the slowest unit's pace, together", () => {
    const together = [unit("LightCavalry"), unit("LineInfantry")];
    expect(turns(travelTime(grid, start, south(8), together, flat))).toBe(4);
  });

  it("says when the way is closed, or it's too far to look", () => {
    const mountain = terrainOf([[south(3), "Mountain"]]);
    expect(travelTime(grid, start, south(3), [unit("LineInfantry")], mountain)).toEqual({
      kind: "closed",
    });
    expect(travelTime(grid, start, south(8), [unit("LineInfantry")], flat, 2)).toEqual({
      kind: "far",
    });
    // Mountains all round it: closed, however far it might look.
    const ringed = terrainOf(
      [south(7), south(9), { q: 1, r: 7 }, { q: 1, r: 8 }, { q: -1, r: 8 }, { q: -1, r: 9 }].map(
        (hex): [Hex, "Mountain"] => [hex, "Mountain"],
      ),
    );
    expect(travelTime(grid, start, south(8), [unit("LineInfantry")], ringed, 2)).toEqual({
      kind: "closed",
    });
    expect(travelTime(grid, start, start, [unit("LineInfantry")], flat)).toEqual({
      kind: "turns",
      turns: 0,
    });
  });
});

describe("travelTime and reach", () => {
  it("agree on what's 1 turn away", () => {
    const grounds = ["Flat", "LowHill", "HighHill", "Flat", "Mountain"] as const;
    const cells: [Hex, HexCellResponse["terrain"]][] = [];
    for (let q = -4; q <= 4; q++)
      for (let r = -4; r <= 4; r++)
        cells.push([{ q, r }, grounds[Math.abs(q * 3 + r * 7) % grounds.length] ?? "Flat"]);
    const mixed = terrainOf(cells);
    for (const type of ["LineInfantry", "LightCavalry", "SupplyTrain"] as const) {
      const within = reach(grid, start, type, { rates: rules, terrain: mixed });
      for (let q = -3; q <= 3; q++)
        for (let r = -3; r <= 3; r++) {
          const hex = { q, r };
          if (q === 0 && r === 0) continue;
          const found = within.get(hexKey(hex));
          const oneTurn = found !== undefined && found.progress === undefined;
          expect(turns(travelTime(grid, start, hex, [unit(type)], mixed)) === 1).toBe(oneTurn);
        }
    }
  });
});

describe("travelRange", () => {
  it("is exact up to 4 turns, then widens by a quarter, rounded down", () => {
    expect(travelRange(4)).toEqual({ low: 4, high: 4 });
    expect(travelRange(5)).toEqual({ low: 5, high: 6 });
    expect(travelRange(8)).toEqual({ low: 8, high: 10 });
    expect(travelRange(12)).toEqual({ low: 12, high: 15 });
  });
});

describe("describeTravel", () => {
  it("says it in words", () => {
    expect(describeTravel({ kind: "turns", turns: 1 })).toBe(
      "Getting there takes 1 turn, moving every turn.",
    );
    expect(describeTravel({ kind: "turns", turns: 3 })).toBe(
      "Getting there takes 3 turns, moving every turn.",
    );
    expect(describeTravel({ kind: "turns", turns: 5 })).toBe(
      "Getting there takes about 5–6 turns.",
    );
    expect(describeTravel({ kind: "closed" })).toBe("It can't get there: the way is closed.");
    expect(describeTravel({ kind: "far" })).toBe("It's more than 30 turns away.");
  });
});
