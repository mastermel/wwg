import { describe, expect, it } from "vitest";
import type { SightingDueResponse } from "@/api/generated/model";
import {
  entryKey,
  initialEntries,
  screeningCount,
  toRequests,
  withPastScreen,
} from "@/features/maps/sighting-entries";

const due = (afloat: boolean): SightingDueResponse => ({
  observingArmyId: "a",
  q: 1,
  r: 0,
  whereabouts: "1 hex east of the Guard",
  screened: false,
  units: [
    {
      unitId: "u",
      armyId: "p",
      name: "Brigade",
      type: "LineInfantry",
      points: 30,
      afloat,
      screening: false,
    },
  ],
  screenedUnits: [],
  allied: false,
  passing: false,
});

const screened: SightingDueResponse = {
  ...due(false),
  units: [
    {
      unitId: "h",
      armyId: "p",
      name: "Hussars",
      type: "LightCavalry",
      points: 10,
      afloat: false,
      screening: true,
    },
  ],
  screenedUnits: [
    {
      unitId: "c",
      armyId: "p",
      name: "Corps",
      type: "LineInfantry",
      points: 300,
      afloat: true,
      screening: false,
    },
  ],
};

describe("a sighting of allies (decision 0055)", () => {
  const allied = { ...due(false), allied: true };

  it("is prefilled with their exact strength", () => {
    expect(initialEntries([due(false), allied]).map((e) => e.strength)).toEqual(["Rough", "Exact"]);
  });

  it("is sent as allied, with no screen to get past, even added by hand", () => {
    const entries = initialEntries([allied]).map((e) => ({ ...e, byHand: true }));
    expect(toRequests(entries).map((r) => [r.allied, r.pastScreen])).toEqual([[true, false]]);
  });

  it("is told apart from the enemy's in the same hex", () => {
    expect(initialEntries([due(false), allied]).map(entryKey)).toEqual(["1,0", "1,0:allied"]);
  });

  it("is sent in full, however it was shaped (decision 0058)", () => {
    const entries = initialEntries([allied]).map((e) => ({
      ...e,
      showsHex: false,
      showsArmies: false,
      strength: "Rough" as const,
    }));
    expect(toRequests(entries)).toMatchObject([
      {
        showsHex: true,
        showsArmies: true,
        showsTypes: true,
        countsTypes: true,
        strength: "Exact",
        size: null,
      },
    ]);
  });
});

describe("a sighting in passing (decision 0057)", () => {
  const passing = { ...due(false), passing: true };

  it("is sent as in passing", () => {
    expect(toRequests(initialEntries([passing])).map((r) => r.passing)).toEqual([true]);
  });

  it("is told apart from a sighting where the turn leaves units in the same hex", () => {
    expect(initialEntries([due(false), passing]).map(entryKey)).toEqual(["1,0", "1,0:passing"]);
  });
});

describe("a sighting of scouts alone (decision 0057)", () => {
  it("starts with its strength hidden, as scouts have none", () => {
    const scout = {
      unitId: "s",
      armyId: "p",
      name: "Picket",
      type: "Scouts",
      points: 0,
      afloat: false,
      screening: false,
    } as const;
    const scouts = { ...due(false), units: [scout] };
    expect(initialEntries([scouts, due(false)]).map((e) => e.strength)).toEqual([
      "Hidden",
      "Rough",
    ]);
  });
});

describe("a sighting of a screened hex (decision 0026)", () => {
  it("sees only the screen, sized by it", () => {
    expect(initialEntries([screened]).map((e) => e.size)).toEqual(["Small"]);
    expect(toRequests(initialEntries([screened])).map((r) => r.pastScreen)).toEqual([false]);
  });

  it("past the screen, sees what it hides too, sized afresh", () => {
    const entries = initialEntries([screened]).map((e) => withPastScreen(e, true));
    expect(entries.map((e) => [e.size, e.showsAfloat])).toEqual([["Large", true]]);
    expect(toRequests(entries).map((r) => [r.pastScreen, r.showsAfloat])).toEqual([[true, true]]);
  });

  it("added by hand, tells of every unit it lists", () => {
    const entries = initialEntries([due(false)]).map((e) => ({ ...e, byHand: true }));
    expect(toRequests(entries).map((r) => r.pastScreen)).toEqual([true]);
  });
});

describe("a sighting of a force on boats (step 51)", () => {
  it("shows the boats unless the Umpire leaves them out", () => {
    const entries = initialEntries([due(true)]);
    expect(entries.map((e) => e.showsAfloat)).toEqual([true]);
    expect(toRequests(entries).map((r) => r.showsAfloat)).toEqual([true]);
    expect(
      toRequests(entries.map((e) => ({ ...e, showsAfloat: false }))).map((r) => r.showsAfloat),
    ).toEqual([false]);
  });

  it("never says anything of boats for a force ashore", () => {
    const entries = initialEntries([due(false)]).map((e) => ({ ...e, showsAfloat: true }));
    expect(toRequests(entries).map((r) => r.showsAfloat)).toEqual([false]);
  });
});

describe("screeningCount (decision 0026)", () => {
  const unit = { armyId: "p", type: "LightCavalry", points: 10, afloat: false } as const;
  const hussars = { ...unit, unitId: "h", name: "Hussars", screening: true };
  const corps = { ...unit, unitId: "c", name: "Corps", screening: false };

  it("counts the hex's units, seen and hidden, and those screening", () => {
    expect(screeningCount(screened)).toBe("2 units there, 1 screening");
  });

  it("says when every unit screens", () => {
    const both = { units: [hussars, { ...hussars, unitId: "h2" }], screenedUnits: [] };
    expect(screeningCount(both)).toBe("2 units there, all screening");
    expect(screeningCount({ units: [hussars], screenedUnits: [] })).toBe("1 unit there, screening");
  });

  it("says when none screens", () => {
    expect(screeningCount({ units: [corps], screenedUnits: [] })).toBe(
      "1 unit there, none screening",
    );
  });
});
