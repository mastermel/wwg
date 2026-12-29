import { describe, expect, it } from "vitest";
import type { ArmySummary, ArmyUnitResponse, UnitType } from "@/api/generated/model";
import type { UnitInHex } from "@/features/maps/contact";
import type { Hex } from "@/features/maps/hex-grid";
import { endPlace, nearEnemy, nearWords } from "@/features/maps/near-enemy";
import { indexTerrain, noSettlement } from "@/features/maps/terrain";

const coalition = { id: "s1", name: "Coalition" };
const french = { id: "s2", name: "French Empire" };

const army = (id: string, side: typeof coalition): ArmySummary => ({
  id,
  name: id,
  commander: null,
  side,
  color: "Blue",
  nation: "None",
});
const wellington = army("Anglo-Allied", coalition);
const blucher = army("Prussians", coalition);
const napoleon = army("Armée du Nord", french);

const unit = (of: ArmySummary, name: string, type: UnitType = "LineInfantry") =>
  ({
    id: name,
    armyId: of.id,
    unitId: "l",
    factionId: "f",
    nation: "None",
    name,
    type,
    fightingFactor: 5,
    points: 10,
    division: null,
    brigade: null,
    corps: null,
    corpsCommander: null,
    divisionCommander: null,
    brigadeCommander: null,
    importOrder: null,
    isCommanderInChief: false,
  }) satisfies ArmyUnitResponse;

const at = (u: ArmyUnitResponse, of: ArmySummary, hex: Hex): UnitInHex => ({
  unit: u,
  army: of,
  hex,
});

const guards = unit(wellington, "Guards");
const highlanders = unit(wellington, "Highlanders");
const rifles = unit(wellington, "Rifles");
const prussian = unit(blucher, "I Corps");
const grenadiers = unit(napoleon, "Grenadiers");

describe("nearEnemy", () => {
  it("finds the army's moves ending in an enemy hex or within two hexes, nearest first", () => {
    const starts = [
      at(guards, wellington, { q: 0, r: 0 }),
      at(highlanders, wellington, { q: 0, r: 1 }),
      at(rifles, wellington, { q: -5, r: 0 }),
      at(grenadiers, napoleon, { q: 9, r: 0 }),
    ];
    const ends = [
      at(guards, wellington, { q: 3, r: 0 }), // 2 hexes from the grenadiers
      at(highlanders, wellington, { q: 5, r: 0 }), // in their hex
      at(rifles, wellington, { q: -4, r: 0 }), // far off
      at(grenadiers, napoleon, { q: 5, r: 0 }), // where its orders leave it
    ];

    expect(nearEnemy(wellington, starts, ends)).toEqual([
      { unit: highlanders, army: wellington, hex: { q: 5, r: 0 }, distance: 0 },
      { unit: guards, army: wellington, hex: { q: 3, r: 0 }, distance: 2 },
    ]);
  });

  it("leaves out a move ending three hexes away", () => {
    const starts = [at(guards, wellington, { q: 0, r: 0 })];
    const ends = [at(guards, wellington, { q: 2, r: 0 }), at(grenadiers, napoleon, { q: 5, r: 0 })];

    expect(nearEnemy(wellington, starts, ends)).toEqual([]);
  });

  it("leaves out units that don't move, and units new to the map", () => {
    const starts = [at(guards, wellington, { q: 4, r: 0 })];
    const ends = [
      at(guards, wellington, { q: 4, r: 0 }),
      at(rifles, wellington, { q: 5, r: 0 }),
      at(grenadiers, napoleon, { q: 5, r: 0 }),
    ];

    expect(nearEnemy(wellington, starts, ends)).toEqual([]);
  });

  it("doesn't count allies, nor other armies' moves", () => {
    const starts = [at(guards, wellington, { q: 0, r: 0 }), at(prussian, blucher, { q: 0, r: 1 })];
    const ends = [
      at(guards, wellington, { q: 1, r: 0 }),
      at(prussian, blucher, { q: 1, r: 0 }),
      at(grenadiers, napoleon, { q: 2, r: 0 }),
    ];

    expect(nearEnemy(blucher, starts, ends)).toEqual([
      { unit: prussian, army: blucher, hex: { q: 1, r: 0 }, distance: 1 },
    ]);
    expect(nearEnemy(wellington, starts.slice(0, 1), ends.slice(0, 2))).toEqual([]);
  });
});

describe("endPlace", () => {
  it("names the hex, and its settlement if it has a name", () => {
    const terrain = indexTerrain({
      cells: [
        {
          q: 0,
          r: 0,
          terrain: "Flat",
          forest: false,
          settlement: { ...noSettlement, size: "Town", name: "Ligny" },
          setByUmpire: true,
        },
      ],
      edges: [],
    });

    expect(endPlace({ q: 0, r: 0 }, terrain)).toBe("Hex (0, 0), Ligny");
    expect(endPlace({ q: 1, r: -1 }, terrain)).toBe("Hex (1, −1)");
  });
});

describe("nearWords", () => {
  it("says how near the enemy", () => {
    expect(nearWords(0)).toBe("in an enemy hex");
    expect(nearWords(1)).toBe("1 hex from the enemy");
    expect(nearWords(2)).toBe("2 hexes from the enemy");
  });
});
