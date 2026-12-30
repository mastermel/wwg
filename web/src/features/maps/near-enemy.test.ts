import { describe, expect, it } from "vitest";
import type { ArmySummary, ArmyUnitResponse, UnitType } from "@/api/generated/model";
import type { UnitInHex } from "@/features/maps/contact";
import type { Hex } from "@/features/maps/hex-grid";
import {
  crossings,
  endPlace,
  nearEnemy,
  nearWords,
  routesOf,
  type Route,
} from "@/features/maps/near-enemy";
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

/** An order along a path, as the API gives it: ending in its last hex unless part way into it. */
const order = (u: ArmyUnitResponse, path: Hex[], progress: number | null = null) => {
  const end = progress === null ? path[path.length - 1] : path[path.length - 2];
  return { unitId: u.id, q: end.q, r: end.r, path, progress };
};

const route = (u: ArmyUnitResponse, of: ArmySummary, ...hexes: Hex[]): Route => ({
  unit: u,
  army: of,
  hexes,
});

describe("routesOf", () => {
  it("starts where the unit is, then goes along its path", () => {
    const starts = [at(guards, wellington, { q: 0, r: 0 }), at(rifles, wellington, { q: 5, r: 5 })];

    expect(
      routesOf(starts, [
        order(guards, [
          { q: 1, r: 0 },
          { q: 2, r: 0 },
        ]),
      ]),
    ).toEqual([
      route(guards, wellington, { q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }),
      route(rifles, wellington, { q: 5, r: 5 }),
    ]);
  });

  it("leaves out a last hex it's only part way into", () => {
    const starts = [at(guards, wellington, { q: 0, r: 0 })];

    expect(
      routesOf(starts, [
        order(
          guards,
          [
            { q: 1, r: 0 },
            { q: 2, r: 0 },
          ],
          0.5,
        ),
      ]),
    ).toEqual([route(guards, wellington, { q: 0, r: 0 }, { q: 1, r: 0 })]);
  });

  it("takes a landing without a path to where it ends", () => {
    const starts = [at(guards, wellington, { q: 0, r: 0 })];

    expect(routesOf(starts, [{ unitId: guards.id, q: 0, r: 1, path: [], progress: null }])).toEqual(
      [route(guards, wellington, { q: 0, r: 0 }, { q: 0, r: 1 })],
    );
  });
});

describe("crossings", () => {
  const a = { q: 0, r: 0 };
  const b = { q: 1, r: 0 };
  const c = { q: 2, r: 0 };
  const d = { q: 3, r: 0 };
  const north = { q: 1, r: -1 };
  const south = { q: 1, r: 1 };

  it("finds routes passing through the same hex, whenever in the turn", () => {
    const found = crossings(wellington, [
      route(guards, wellington, a, b, c),
      route(grenadiers, napoleon, north, b, south),
    ]);

    expect(found).toEqual([
      {
        unit: guards,
        army: wellington,
        hex: b,
        enemies: [{ army: napoleon, units: [grenadiers] }],
      },
    ]);
  });

  it("finds a route through a hex an enemy holds all turn", () => {
    const found = crossings(wellington, [
      route(guards, wellington, a, b, c),
      route(grenadiers, napoleon, b),
    ]);

    expect(found.map((x) => x.hex)).toEqual([b]);
  });

  it("finds units swapping hexes, at the first hex along the route", () => {
    const found = crossings(wellington, [
      route(guards, wellington, a, b),
      route(grenadiers, napoleon, b, a),
    ]);

    expect(found.map((x) => x.hex)).toEqual([a]);
  });

  it("finds an enemy marching through the hex a unit leaves", () => {
    const found = crossings(wellington, [
      route(guards, wellington, b, c),
      route(grenadiers, napoleon, north, b, south),
    ]);

    expect(found.map((x) => x.hex)).toEqual([b]);
  });

  it("leaves out units that start together, and those that only end together", () => {
    expect(
      crossings(wellington, [
        route(guards, wellington, a, b),
        route(grenadiers, napoleon, a, north),
      ]),
    ).toEqual([]);
    expect(
      crossings(wellington, [
        route(guards, wellington, a, b, c),
        route(grenadiers, napoleon, d, c),
      ]),
    ).toEqual([]);
    expect(
      crossings(wellington, [route(guards, wellington, a, b), route(grenadiers, napoleon, b)]),
    ).toEqual([]);
  });

  it("leaves out units that stay put, allies, and routes that never meet", () => {
    expect(
      crossings(wellington, [
        route(guards, wellington, b),
        route(grenadiers, napoleon, north, b, south),
        route(highlanders, wellington, a, north),
        route(prussian, blucher, a, north),
        route(rifles, wellington, c, d),
      ]),
    ).toEqual([expect.objectContaining({ unit: highlanders, hex: north })]);
  });

  it("groups the enemy met in one hex by army, and tells each meeting once, along the route", () => {
    const soult = army("IV Corps", french);
    const cuirassiers = unit(soult, "Cuirassiers");
    const found = crossings(wellington, [
      route(guards, wellington, a, b, c),
      route(grenadiers, napoleon, south, b, north),
      route(cuirassiers, soult, b),
      route(unit(napoleon, "Lancers"), napoleon, d, c, b),
    ]);

    expect(found).toEqual([
      expect.objectContaining({
        unit: guards,
        hex: b,
        enemies: [
          {
            army: napoleon,
            units: [
              expect.objectContaining({ name: "Grenadiers" }),
              expect.objectContaining({ name: "Lancers" }),
            ],
          },
          { army: soult, units: [cuirassiers] },
        ],
      }),
    ]);
  });
});
