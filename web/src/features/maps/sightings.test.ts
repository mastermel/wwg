import { describe, expect, it } from "vitest";
import type { ArmySummary, SightingResponse } from "@/api/generated/model";
import {
  areAllies,
  describeSighting,
  describeTypes,
  sightedByTurn,
  sightingsFor,
  sightingsIn,
  suggestedSize,
} from "@/features/maps/sightings";

const prussians: ArmySummary = {
  id: "p",
  name: "Prussian I Corps",
  commander: null,
  side: { id: "s2", name: "Coalition" },
  color: "Red",
  nation: "Prussia",
};

const sighting = (changes: Partial<SightingResponse>): SightingResponse => ({
  id: "s",
  observingArmyId: "a",
  turn: 3,
  q: 1,
  r: -2,
  latitude: 50.7,
  longitude: 4.4,
  whereabouts: "2 hexes north of Imperial Guard",
  armyIds: [prussians.id],
  unitTypes: ["LineInfantry", "LineInfantry", "LightCavalry"],
  strength: "Rough",
  afloat: null,
  size: "Medium",
  points: null,
  byUmpire: false,
  sharedByArmyId: null,
  allied: false,
  passing: false,
  units: null,
  typesCounted: true,
  ...changes,
});

describe("describeSighting", () => {
  it("says where, whose, what and how strong", () => {
    expect(describeSighting(sighting({}), [prussians])).toBe(
      "Hex (1, −2): Prussian I Corps: 2 line infantry and 1 light cavalry, a medium force.",
    );
  });

  it("gives only roughly where, and nothing more, when that's all that was seen", () => {
    expect(
      describeSighting(
        sighting({
          q: null,
          r: null,
          armyIds: null,
          unitTypes: null,
          strength: "Hidden",
          size: null,
        }),
        [],
      ),
    ).toBe("2 hexes north of Imperial Guard: Enemy troops.");
  });

  it("names an allied sighting's units, the strongest first (decision 0058)", () => {
    const unit = { q: 1, r: -2, latitude: 50.7, longitude: 4.4, armyId: prussians.id };
    expect(
      describeSighting(
        sighting({
          allied: true,
          units: [
            { ...unit, name: "Uhlans", type: "Scouts", points: 0 },
            { ...unit, name: "1st Brigade", type: "LineInfantry", points: 25 },
          ],
        }),
        [prussians],
      ),
    ).toBe(
      "Hex (1, −2): Prussian I Corps: 1st Brigade (line infantry, 25 points) and Uhlans (scouts).",
    );
  });

  it("calls allies' troops allied, when their army isn't told (decision 0055)", () => {
    expect(describeSighting(sighting({ armyIds: null, allied: true }), [])).toMatch(
      /: Allied troops: /,
    );
  });

  it("says a force was seen passing (decision 0057)", () => {
    expect(describeSighting(sighting({ passing: true }), [prussians])).toMatch(
      /: Prussian I Corps: 2 line infantry and 1 light cavalry, a medium force, seen passing\.$/,
    );
  });

  it("calls a sighting of scouts alone no fighting force, without its strength (decision 0057)", () => {
    const scouts = sighting({ unitTypes: ["Scouts"], strength: "Rough", size: "Small" });
    expect(describeSighting(scouts, [prussians])).toMatch(
      /: A scout of Prussian I Corps, passing through: not a fighting force\.$/,
    );
    expect(describeSighting({ ...scouts, armyIds: null }, [])).toMatch(
      /: An enemy scout, passing through: not a fighting force\.$/,
    );
    expect(
      describeSighting(
        { ...scouts, armyIds: null, allied: true, unitTypes: ["Scouts", "Scouts"], passing: true },
        [],
      ),
    ).toMatch(/: 2 allied scouts, seen passing: not a fighting force\.$/);
  });

  it("names each type once, one or more of each, when the types aren't counted (decision 0061)", () => {
    const uncounted = sighting({
      unitTypes: ["LineInfantry", "LightCavalry", "Commander"],
      typesCounted: false,
    });
    expect(describeSighting(uncounted, [prussians])).toBe(
      "Hex (1, −2): Prussian I Corps: line infantry, light cavalry and commander (one or more of each), a medium force.",
    );
    const scouts = sighting({ unitTypes: ["Scouts"], typesCounted: false });
    expect(describeSighting(scouts, [prussians])).toMatch(
      /: Scouts of Prussian I Corps, passing through: not a fighting force\.$/,
    );
    expect(describeSighting({ ...scouts, armyIds: null }, [])).toMatch(
      /: Enemy scouts, passing through: not a fighting force\.$/,
    );
  });

  it("says where a sighting came from: an ally's report, or the Umpire", () => {
    expect(
      describeSighting(sighting({ strength: "Exact", points: 60, sharedByArmyId: "p" }), [
        prussians,
      ]),
    ).toMatch(/, 60 points \(from Prussian I Corps's report\)\.$/);
    expect(describeSighting(sighting({ byUmpire: true }), [prussians])).toMatch(/\(reported\)\.$/);
  });

  it("says when the force was on boats, if the Umpire showed it", () => {
    expect(describeSighting(sighting({ afloat: true }), [prussians])).toMatch(/, on boats\.$/);
    expect(describeSighting(sighting({ afloat: false }), [prussians])).not.toMatch(/boats/);
  });
});

describe("sightingsFor", () => {
  it("draws a turn's own in full, and the 3 turns' before faded", () => {
    const all = [1, 2, 3, 4, 5].map((turn) => sighting({ id: String(turn), turn }));

    expect(sightingsFor(all, 5).map((s) => [s.sighting.turn, s.faded])).toEqual([
      [2, true],
      [3, true],
      [4, true],
      [5, false],
    ]);
    expect(sightingsFor(all, 1).map((s) => s.sighting.turn)).toEqual([1]);
  });
});

describe("sightingsIn", () => {
  it("words a hex's sightings without where, newest first, marking earlier turns'", () => {
    const drawn = [
      { sighting: sighting({ id: "1", turn: 3 }), faded: true },
      { sighting: sighting({ id: "2", turn: 4, byUmpire: true, size: "Large" }), faded: false },
      { sighting: sighting({ id: "3", turn: 4, q: 0 }), faded: false },
    ];

    expect(sightingsIn({ q: 1, r: -2 }, drawn, [prussians])).toEqual([
      "Prussian I Corps: 2 line infantry and 1 light cavalry, a large force (reported).",
      "Turn 3: Prussian I Corps: 2 line infantry and 1 light cavalry, a medium force.",
    ]);
    expect(sightingsIn({ q: 5, r: 5 }, drawn, [prussians])).toEqual([]);
  });
});

describe("suggestedSize and describeTypes", () => {
  it("offer a size by the points, and count the types", () => {
    expect([20, 100, 300].map(suggestedSize)).toEqual(["Small", "Medium", "Large"]);
    expect(describeTypes(["Scouts"])).toBe("1 scouts");
  });
});

describe("areAllies (decision 0055)", () => {
  const commander = (memberId: string) => ({
    memberId,
    userId: memberId,
    firstName: "A",
    lastName: "Commander",
  });
  const army = (id: string, side: string, by: string | null): ArmySummary => ({
    ...prussians,
    id,
    side: { id: side, name: side },
    commander: by ? commander(by) : null,
  });
  const armies = [
    army("a", "s1", "m1"),
    army("b", "s1", "m2"),
    army("c", "s1", "m1"),
    army("d", "s2", "m3"),
    army("e", "s1", null),
  ];

  it("are the armies of its side, but itself and its commander's others", () => {
    expect(["a", "b", "c", "d", "e"].filter((id) => areAllies(armies, "a", id))).toEqual([
      "b",
      "e",
    ]);
  });

  it("for an army with no commander, every other army of its side", () => {
    expect(["a", "b", "c", "d"].filter((id) => areAllies(armies, "e", id))).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("sightedByTurn", () => {
  it("says what each turn's sightings were of (decision 0055)", () => {
    const marks = sightedByTurn([
      sighting({ turn: 1 }),
      sighting({ turn: 2, allied: true }),
      sighting({ turn: 3 }),
      sighting({ turn: 3, allied: true }),
    ]);
    expect([...marks]).toEqual([
      [1, "enemy sighted"],
      [2, "allies sighted"],
      [3, "enemy and allies sighted"],
    ]);
  });
});
