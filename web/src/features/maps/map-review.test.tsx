import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import type {
  ArmySummary,
  ArmyTurnDetails,
  CampaignMapResponse,
  CampaignResponse,
  CampaignTurnsResponse,
} from "@/api/generated/model";
import { expectNoAxeViolations, renderApp } from "@/test/render";
import { server } from "@/test/server";

// MapLibre needs WebGL, which jsdom lacks: the map is a stand-in (e2e covers the real one), and
// clicking it clicks at a fixed point.
vi.mock("@/features/maps/CampaignMap", () => ({
  CampaignMap: ({
    onMapClick,
  }: {
    onMapClick?: (point: { longitude: number; latitude: number }) => void;
  }) => (
    <div role="application" aria-label="Campaign map">
      <button type="button" onClick={() => onMapClick?.({ longitude: 4.4, latitude: 50.7 })}>
        Click the map
      </button>
    </div>
  ),
}));

const campaignId = "0192f5c1-0000-7000-8000-00000000c001";
const nord: ArmySummary = {
  id: "0192f5c1-0000-7000-8000-00000000a001",
  name: "Armée du Nord",
  commander: {
    memberId: "0192f5c1-0000-7000-8000-00000000e001",
    userId: "0192f5c1-0000-7000-8000-00000000f001",
    firstName: "Bob",
    lastName: "Tester",
  },
  side: { id: "0192f5c1-0000-7000-8000-00000000f001", name: "Coalition" },
  color: "Blue",
  nation: "France",
};
const prussians: ArmySummary = {
  ...nord,
  id: "0192f5c1-0000-7000-8000-00000000a002",
  name: "Prussian I Corps",
  commander: null,
  color: "Red",
  nation: "Prussia",
};
const guardId = "0192f5c1-0000-7000-8000-00000000b001";

const armyTurn = (army: ArmySummary, changes: Partial<ArmyTurnDetails>): ArmyTurnDetails => ({
  id: army.id.replace("a00", "d00"),
  turn: 1,
  open: true,
  status: "Draft",
  submittedAt: null,
  completedAt: null,
  orders: [],
  history: [],
  ...changes,
});

/** Where a unit was placed, in turn 0. */
const at = (unitId: string, armyId: string, q: number, r: number) => ({
  unitId,
  armyId,
  turn: 0,
  status: "Completed" as const,
  kind: "Move" as const,
  latitude: 50.7,
  longitude: 4.4,
  byUmpire: true,
  progress: null,
  forceMarch: false,
  livesOffTheLand: false,
  boats: [],
  carriedBy: null,
  q,
  r,
  path: [],
});

const turns = (startProblems: string[]): CampaignTurnsResponse => ({
  stage: "Running",
  openTurn: 1,
  startProblems,
  turns: [
    {
      number: 0,
      openedAt: "2026-09-01T12:00:00Z",
      closedAt: "2026-09-02T12:00:00Z",
      submitted: 2,
      armies: 2,
      armyTurns: [],
      pending: [],
    },
    {
      number: 1,
      openedAt: "2026-09-02T12:00:00Z",
      closedAt: null,
      submitted: 1,
      armies: 2,
      armyTurns: [],
      pending: [],
    },
  ],
});

/** The Umpire's running campaign, with each army's open turn as given. */
function serveUmpire(nordTurn: ArmyTurnDetails, prussianTurn: ArmyTurnDetails, problems: string[]) {
  const requests: { url: string; body: unknown }[] = [];
  const record = async (request: Request) => {
    const text = await request.text();
    requests.push({
      url: new URL(request.url).pathname,
      body: text ? (JSON.parse(text) as unknown) : null,
    });
  };
  server.use(
    http.get(`*/api/campaigns/${campaignId}`, () =>
      HttpResponse.json({
        id: campaignId,
        name: "The Hundred Days",
        description: null,
        umpire: null,
        myRole: "Umpire",
        playerCount: 1,
        createdAt: "2026-09-01T12:00:00Z",
        updatedAt: "2026-09-01T12:00:00Z",
      } satisfies CampaignResponse),
    ),
    http.get(`*/api/campaigns/${campaignId}/map`, () =>
      HttpResponse.json({
        bounds: { west: 4.2, south: 50.55, east: 4.7, north: 50.8 },
        labelLanguage: "en",
        distanceUnit: "Kilometres",
        layers: {
          roads: true,
          places: true,
          water: true,
          forests: true,
          hills: true,
          contours: false,
          grid: true,
        },
        hexSize: 4828,
      } satisfies CampaignMapResponse),
    ),
    http.get(`*/api/campaigns/${campaignId}/armies`, () => HttpResponse.json([nord, prussians])),
    http.get(`*/api/campaigns/${campaignId}/units`, () =>
      HttpResponse.json([
        {
          id: guardId,
          armyId: nord.id,
          name: "Imperial Guard",
          type: "LineInfantry",
          fightingFactor: 6,
          points: 30,
        },
      ]),
    ),
    http.get(`*/api/campaigns/${campaignId}/turns`, () => HttpResponse.json(turns(problems))),
    http.get(`*/api/campaigns/${campaignId}/positions`, () =>
      HttpResponse.json([at(guardId, nord.id, 0, 0)]),
    ),
    http.get(`*/api/campaigns/${campaignId}/attrition`, () => HttpResponse.json([])),
    http.get(`*/api/campaigns/${campaignId}/sightings/due`, () => HttpResponse.json([])),
    http.get(`*/api/armies/${nord.id}/turns`, () => HttpResponse.json([nordTurn])),
    http.get(`*/api/armies/${prussians.id}/turns`, () => HttpResponse.json([prussianTurn])),
    http.post("*/api/army-turns/:id/:action", async ({ request }) => {
      await record(request);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`*/api/campaigns/${campaignId}/turns`, async ({ request }) => {
      await record(request);
      return HttpResponse.json(turns([]));
    }),
  );
  return requests;
}

const submitted = armyTurn(nord, {
  status: "Submitted",
  submittedAt: "2026-09-03T12:00:00Z",
  orders: [
    {
      unitId: guardId,
      armyId: nord.id,
      turn: 1,
      status: "Submitted",
      kind: "Move",
      latitude: 50.72,
      longitude: 4.4,
      byUmpire: false,
      progress: null,
      forceMarch: false,
      livesOffTheLand: false,
      boats: [],
      carriedBy: null,
      q: 0,
      r: 0,
      path: [],
    },
  ],
});
const approved = armyTurn(nord, {
  status: "Completed",
  submittedAt: "2026-09-03T12:00:00Z",
  completedAt: "2026-09-03T13:00:00Z",
});
const waiting = armyTurn(prussians, {});

const openMap = () => renderApp(`/campaigns/${campaignId}/map`);

describe("the Umpire's turn", () => {
  it("shows each army's turn, and what stops the next turn starting", async () => {
    serveUmpire(submitted, waiting, ["Prussian I Corps has no commander: submit its turn for it."]);

    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    expect(await within(panel).findByText("Submitted")).toBeInTheDocument();
    expect(within(panel).getByText(/^1 move, 0 holds\. Submitted/)).toBeInTheDocument();
    expect(
      within(panel).getByText("No commander: give its orders on the map (0 so far)."),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "Submit for them: Prussian I Corps" }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText("Prussian I Corps has no commander: submit its turn for it."),
    ).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Start turn 2" })).toBeDisabled();
    await expectNoAxeViolations(document.body);
  });

  it("shows the Umpire the note that came with the latest submission", async () => {
    const withNote = (note: string | null, at: string) => ({
      kind: "Submitted" as const,
      at,
      byName: "Bob Tester",
      note,
      unitNotes: [],
    });
    serveUmpire(
      {
        ...submitted,
        history: [
          withNote("Stale note.", "2026-09-03T10:00:00Z"),
          withNote("Holding the bridge. Watch our flank.", "2026-09-03T12:00:00Z"),
        ],
      },
      waiting,
      [],
    );

    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    expect(await within(panel).findByText("Note from the commander")).toBeInTheDocument();
    expect(within(panel).getByText("Holding the bridge. Watch our flank.")).toBeInTheDocument();
    expect(within(panel).queryByText("Stale note.")).not.toBeInTheDocument();
  });

  it("approves a submitted turn", async () => {
    const requests = serveUmpire(submitted, waiting, []);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Approve Armée du Nord's turn" }));

    expect(await screen.findByText("Approved Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([{ url: `/api/army-turns/${submitted.id}/approve`, body: null }]);
  });

  it("approves a submitted turn with a note for its commander", async () => {
    const requests = serveUmpire(submitted, waiting, []);
    const user = userEvent.setup();
    await openMap();

    await user.click(
      await screen.findByRole("button", { name: "Approve with a note: Armée du Nord" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1" });
    await user.type(
      within(dialog).getByRole("textbox", { name: "Note for the commander" }),
      " The ford will be contested. ",
    );
    await user.click(within(dialog).getByRole("button", { name: "Approve" }));

    expect(await screen.findByText("Approved Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([
      {
        url: `/api/army-turns/${submitted.id}/approve`,
        body: { note: "The ford will be contested." },
      },
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("approves without a note when the note is left blank", async () => {
    const requests = serveUmpire(submitted, waiting, []);
    const user = userEvent.setup();
    await openMap();

    await user.click(
      await screen.findByRole("button", { name: "Approve with a note: Armée du Nord" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1" });
    await user.click(within(dialog).getByRole("button", { name: "Approve" }));

    expect(await screen.findByText("Approved Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([{ url: `/api/army-turns/${submitted.id}/approve`, body: null }]);
  });

  it("sends a turn back with notes on it and on a unit", async () => {
    const requests = serveUmpire(submitted, waiting, []);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Send back Armée du Nord's turn" }));
    const dialog = await screen.findByRole("dialog", { name: "Send back Armée du Nord's turn 1" });
    await user.type(within(dialog).getByRole("textbox", { name: "Note" }), " Too cautious. ");
    await user.type(
      within(dialog).getByRole("textbox", { name: "Imperial Guard" }),
      "Advance on the ridge.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));

    expect(await screen.findByText("Sent back Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([
      {
        url: `/api/army-turns/${submitted.id}/send-back`,
        body: {
          note: "Too cautious.",
          unitNotes: [{ unitId: guardId, text: "Advance on the ridge." }],
        },
      },
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reopens an approved turn, notes left out", async () => {
    const requests = serveUmpire(approved, waiting, []);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Reopen Armée du Nord's turn" }));
    const dialog = await screen.findByRole("dialog", { name: "Reopen Armée du Nord's turn 1" });
    await user.click(within(dialog).getByRole("button", { name: "Reopen" }));

    expect(await screen.findByText("Reopened Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([
      { url: `/api/army-turns/${approved.id}/revert`, body: { note: null, unitNotes: null } },
    ]);
  });

  it("starts the next turn after confirming", async () => {
    const requests = serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Start turn 2" }),
    );

    expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
    expect(requests).toEqual([
      { url: `/api/campaigns/${campaignId}/turns`, body: { attrition: [], sightings: [] } },
    ]);
  });

  it("asks the Umpire to confirm the attrition, each loss editable", async () => {
    const requests = serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/attrition`, () =>
        HttpResponse.json([
          {
            unitId: guardId,
            armyId: nord.id,
            name: "Imperial Guard",
            fightingFactor: 6,
            points: 30,
            forcedMarchTurns: 3,
            forcedMarchMultiplier: 2,
            unsuppliedTurns: 0,
            multiplier: 2,
            loss: 1,
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText(
        "Armée du Nord: FF 6, 30 points; its 3rd turn of forced march, double attrition.",
      ),
    ).toBeInTheDocument();
    const loss = within(dialog).getByRole("textbox", { name: "Points Imperial Guard loses" });
    expect(loss).toHaveValue("1");
    await user.clear(loss);
    expect(within(dialog).getByRole("button", { name: "Start turn 2" })).toBeDisabled();
    await user.type(loss, "2");
    await user.click(within(dialog).getByRole("button", { name: "Start turn 2" }));

    expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
    expect(requests).toEqual([
      {
        url: `/api/campaigns/${campaignId}/turns`,
        body: { attrition: [{ unitId: guardId, points: 2 }], sightings: [] },
      },
    ]);
  });

  it("submits an army's draft for it", async () => {
    const requests = serveUmpire(approved, waiting, []);
    const user = userEvent.setup();
    await openMap();

    await user.click(
      await screen.findByRole("button", { name: "Submit for them: Prussian I Corps" }),
    );

    expect(await screen.findByText("Submitted Prussian I Corps's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([{ url: `/api/army-turns/${waiting.id}/submit`, body: null }]);
  });
});

describe("the Umpire's list of an army's units", () => {
  const lancersId = "0192f5c1-0000-7000-8000-00000000b002";
  /** The Guard and the Lancers, one brigade, beside the Umpire's usual campaign. */
  const serveBrigade = (nordTurn: ArmyTurnDetails) => {
    const requests = serveUmpire(nordTurn, waiting, []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json(
          [
            { id: guardId, name: "Imperial Guard", type: "LineInfantry" },
            { id: lancersId, name: "Lancers", type: "LightCavalry" },
          ].map((u) => ({ ...u, armyId: nord.id, brigade: "Guard", fightingFactor: 4, points: 9 })),
        ),
      ),
      http.get(`*/api/campaigns/${campaignId}/positions`, () =>
        HttpResponse.json([at(guardId, nord.id, 0, 0), at(lancersId, nord.id, 0, 0)]),
      ),
    );
    return requests;
  };

  it("unfolds them, and holds the rest of a brigade from its heading", async () => {
    const requests = serveBrigade(armyTurn(nord, {}));
    const user = userEvent.setup();
    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    const fold = await within(panel).findByRole("button", { name: "Units (0 of 2 ordered)" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(within(panel).queryByText("Lancers")).not.toBeInTheDocument();
    await user.click(fold);
    expect(within(panel).getByRole("button", { name: "Lancers" })).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Guard: actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Hold the 2 without orders" }));

    expect(await screen.findByText("The other 2 units in Guard will hold.")).toBeInTheDocument();
    expect(requests).toEqual([
      {
        url: `/api/army-turns/${armyTurn(nord, {}).id}/hold`,
        body: { unitIds: [guardId, lancersId] },
      },
    ]);
    await expectNoAxeViolations(document.body);
  });

  it("leaves an approved turn's orders as they are", async () => {
    serveBrigade(approved);
    const user = userEvent.setup();
    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    await user.click(await within(panel).findByRole("button", { name: /^Units/ }));
    await user.click(within(panel).getByRole("button", { name: "Guard: actions" }));

    expect(
      await screen.findByRole("menuitem", { name: "Pick out on the map" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^Hold/, hidden: true })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Lancers" })).not.toBeInTheDocument();
  });
});

describe("the Umpire's couriers", () => {
  const courier = {
    reportId: "0192f5c1-0000-7000-8000-00000000f101",
    fromArmyId: nord.id,
    toArmyId: prussians.id,
    fromCommanderInChief: "Napoleon",
    toCommanderInChief: "Blücher",
    sentTurn: 1,
    status: "EnRoute",
    q: 1,
    r: 0,
    latitude: 50.7,
    longitude: 4.5,
    arrivesNext: false,
    amongTheEnemy: true,
    turnsToRide: 1.5,
    waiting: null,
    arrivedTurn: null,
    stoppedTurn: null,
    stoppedNote: null,
    stoppedBy: null,
    note: "Hold at Wavre.",
    includesSnapshot: false,
    sightingCount: 0,
  };

  it("lists each on its way, flagged among the enemy, and cancels one with why", async () => {
    serveUmpire(approved, waiting, []);
    const stopped: { id: string; body: unknown }[] = [];
    server.use(
      http.get(`*/api/campaigns/${campaignId}/couriers`, () => HttpResponse.json([courier])),
      http.post("*/api/reports/:id/stop", async ({ params, request }) => {
        stopped.push({ id: String(params.id), body: await request.json() });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    await openMap();

    const couriers = await screen.findByRole("list", { name: "Couriers" });
    expect(couriers).toHaveTextContent(
      "Armée du Nord (Napoleon) to Prussian I Corps (Blücher): Hex (1, 0), about 2 turns to ride.",
    );
    expect(couriers).toHaveTextContent("Sent turn 1. Carries a message.");
    expect(couriers).toHaveTextContent("Among the enemy");
    await user.click(
      within(couriers).getByRole("button", {
        name: "Cancel the courier from Armée du Nord (Napoleon) to Prussian I Corps (Blücher)",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: /Why/ }), " Taken by hussars. ");
    await user.click(within(dialog).getByRole("button", { name: "Cancel the courier" }));

    expect(
      await screen.findByText(
        "Cancelled the courier from Armée du Nord (Napoleon) to Prussian I Corps (Blücher).",
      ),
    ).toBeInTheDocument();
    expect(stopped).toEqual([{ id: courier.reportId, body: { note: "Taken by hussars." } }]);
  });

  it("says why one waits", async () => {
    serveUmpire(approved, waiting, []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/couriers`, () =>
        HttpResponse.json([
          {
            ...courier,
            toCommanderInChief: null,
            turnsToRide: null,
            waiting: "NoCommanderInChief",
          },
        ]),
      ),
    );
    await openMap();

    expect(await screen.findByRole("list", { name: "Couriers" })).toHaveTextContent(
      "Hex (1, 0), waiting: Prussian I Corps has no Commander in Chief on the map.",
    );
  });

  it("keeps those arrived or cancelled in the history, with why", async () => {
    serveUmpire(approved, waiting, []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/couriers`, () =>
        HttpResponse.json([
          {
            ...courier,
            reportId: "0192f5c1-0000-7000-8000-00000000f102",
            status: "Stopped",
            amongTheEnemy: false,
            turnsToRide: null,
            stoppedTurn: 2,
            stoppedNote: "Taken by hussars.",
            stoppedBy: "Una Umpire",
          },
          {
            ...courier,
            status: "Arrived",
            amongTheEnemy: false,
            turnsToRide: null,
            arrivedTurn: 2,
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    expect(await screen.findByText("None on their way.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "History (2)" }));
    // The panel's transition leaves it display: none in jsdom.
    const history = screen.getByRole("list", {
      name: "Couriers arrived or cancelled",
      hidden: true,
    });
    expect(history).toHaveTextContent("Sent turn 1, cancelled turn 2 by Una Umpire.");
    expect(history).toHaveTextContent("Why: Taken by hussars.");
    expect(history).toHaveTextContent("Sent turn 1, arrived turn 2.");
  });
});

describe("sightings when starting the next turn", () => {
  it("prefills each army's sighting, for the Umpire to shape, and sends what they chose", async () => {
    const requests = serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings/due`, () =>
        HttpResponse.json([
          {
            observingArmyId: nord.id,
            q: 1,
            r: 0,
            whereabouts: "1 hex south-east of Imperial Guard",
            screened: true,
            units: [
              {
                unitId: "0192f5c1-0000-7000-8000-00000000b009",
                armyId: prussians.id,
                name: "1st Brigade",
                type: "LightInfantry",
                points: 200,
                afloat: false,
              },
            ],
            screenedUnits: [],
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
    const sighting = await within(await screen.findByRole("dialog")).findByRole("group", {
      name: "Armée du Nord sees Hex (1, 0)",
    });
    expect(sighting).toHaveTextContent("Possible screen");
    expect(sighting).toHaveTextContent("1st Brigade (Light Infantry, 200 points)");
    await user.click(within(sighting).getByRole("checkbox", { name: "The hex" }));
    await user.click(within(sighting).getByText("Exact"));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Start turn 2" }),
    );

    expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
    expect(requests.at(-1)?.body).toEqual({
      attrition: [],
      sightings: [
        {
          observingArmyId: nord.id,
          q: 1,
          r: 0,
          showsHex: false,
          showsArmies: true,
          showsTypes: true,
          countsTypes: true,
          showsAfloat: false,
          strength: "Exact",
          size: null,
          pastScreen: false,
        },
      ],
    });
  });

  it("marks a sighting in passing, and sends it as one (decision 0057)", async () => {
    const requests = serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings/due`, () =>
        HttpResponse.json([
          {
            observingArmyId: nord.id,
            q: 1,
            r: 0,
            whereabouts: "Seen passing, 1 hex south-east of Imperial Guard",
            screened: false,
            units: [
              {
                unitId: "0192f5c1-0000-7000-8000-00000000b009",
                armyId: prussians.id,
                name: "1st Brigade",
                type: "LineInfantry",
                points: 20,
                afloat: false,
              },
            ],
            screenedUnits: [],
            allied: false,
            passing: true,
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
    const sighting = await within(await screen.findByRole("dialog")).findByRole("group", {
      name: "Armée du Nord saw the enemy pass Hex (1, 0)",
    });
    expect(sighting).toHaveTextContent("In passing");
    expect(sighting).toHaveTextContent("Seen passing, 1 hex south-east of Imperial Guard.");
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Start turn 2" }),
    );

    expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
    expect(requests.at(-1)?.body).toMatchObject({ sightings: [{ q: 1, passing: true }] });
  });

  it("offers hexes to add a sighting by hand under their armies' names (decision 0057)", async () => {
    serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
    const rhin: ArmySummary = {
      ...prussians,
      id: "0192f5c1-0000-7000-8000-00000000a003",
      name: "Armée du Rhin",
      side: { id: "0192f5c1-0000-7000-8000-00000000f002", name: "France" },
    };
    const unit = (id: string, armyId: string, name: string) => ({
      id,
      armyId,
      name,
      type: "LineInfantry",
      fightingFactor: 5,
      points: 20,
    });
    server.use(
      http.get(`*/api/campaigns/${campaignId}/armies`, () =>
        HttpResponse.json([nord, prussians, rhin]),
      ),
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          unit(guardId, nord.id, "Imperial Guard"),
          unit("0192f5c1-0000-7000-8000-00000000b011", prussians.id, "Pirch's Brigade"),
          unit("0192f5c1-0000-7000-8000-00000000b012", rhin.id, "Lobau's Corps"),
        ]),
      ),
      http.get(`*/api/campaigns/${campaignId}/positions`, () =>
        HttpResponse.json([
          at(guardId, nord.id, 0, 0),
          at("0192f5c1-0000-7000-8000-00000000b011", prussians.id, -1, 0),
          at("0192f5c1-0000-7000-8000-00000000b012", rhin.id, 3, 0),
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Add a sighting (spies, scouts)" }));
    await user.click(dialog.getByRole("combobox", { name: "Army told" }));
    await user.click(screen.getByRole("option", { name: "Armée du Nord" }));
    await user.click(dialog.getByRole("combobox", { name: "What it's told of" }));

    const hexes = screen.getByRole("listbox");
    expect(within(hexes).getByText("Armée du Rhin")).toBeInTheDocument();
    expect(within(hexes).getByText("Allies: Prussian I Corps")).toBeInTheDocument();
    expect(
      within(hexes)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Hex (3, 0): Lobau's Corps", "Hex (−1, 0): Pirch's Brigade"]);
  });

  it("sends a sighting naming the unit types without counting them (decision 0061)", async () => {
    const requests = serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings/due`, () =>
        HttpResponse.json([
          {
            observingArmyId: nord.id,
            q: 1,
            r: 0,
            whereabouts: "1 hex south-east of Imperial Guard",
            screened: false,
            units: [
              {
                unitId: "0192f5c1-0000-7000-8000-00000000b009",
                armyId: prussians.id,
                name: "1st Brigade",
                type: "LineInfantry",
                points: 20,
                afloat: false,
                screening: false,
              },
            ],
            screenedUnits: [],
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
    const sighting = await within(await screen.findByRole("dialog")).findByRole("group", {
      name: "Armée du Nord sees Hex (1, 0)",
    });
    expect(within(sighting).getByRole("radio", { name: "Types and counts" })).toBeChecked();
    await user.click(within(sighting).getByText("Types only"));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Start turn 2" }),
    );

    expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
    expect(requests.at(-1)?.body).toMatchObject({
      sightings: [{ showsTypes: true, countsTypes: false }],
    });
  });

  it("lists what a screen hides, and sends a sighting past it", async () => {
    const requests = serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
    const unit = (unitId: string, name: string, type: "LightCavalry" | "LineInfantry") => ({
      unitId,
      armyId: prussians.id,
      name,
      type,
      points: 20,
      afloat: false,
      screening: type === "LightCavalry",
    });
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings/due`, () =>
        HttpResponse.json([
          {
            observingArmyId: nord.id,
            q: 1,
            r: 0,
            whereabouts: "1 hex south-east of Imperial Guard",
            screened: false,
            units: [unit("0192f5c1-0000-7000-8000-00000000b009", "Hussars", "LightCavalry")],
            screenedUnits: [unit("0192f5c1-0000-7000-8000-00000000b010", "Corps", "LineInfantry")],
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
    const sighting = await within(await screen.findByRole("dialog")).findByRole("group", {
      name: "Armée du Nord sees Hex (1, 0)",
    });
    expect(sighting).toHaveTextContent("2 units there, 1 screening.");
    expect(sighting).toHaveTextContent("Behind the screen: Corps (Line Infantry, 20 points).");
    await user.click(within(sighting).getByRole("checkbox", { name: "Past the screen" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Start turn 2" }),
    );

    expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
    expect(requests.at(-1)?.body).toMatchObject({ sightings: [{ pastScreen: true }] });
  });

  describe("of allies (decision 0055)", () => {
    const due = (allied: boolean, q: number, name: string) => ({
      observingArmyId: nord.id,
      q,
      r: 0,
      whereabouts: `${String(q)} hexes south-east of Imperial Guard`,
      screened: false,
      units: [
        {
          unitId: `0192f5c1-0000-7000-8000-00000000b01${String(q)}`,
          armyId: prussians.id,
          name,
          type: "LineInfantry",
          points: 40,
          afloat: false,
        },
      ],
      screenedUnits: [],
      allied,
    });

    async function openStart() {
      const requests = serveUmpire(approved, armyTurn(prussians, { status: "Completed" }), []);
      server.use(
        http.get(`*/api/campaigns/${campaignId}/sightings/due`, () =>
          HttpResponse.json([due(false, 1, "1st Brigade"), due(true, 2, "Allied brigade")]),
        ),
      );
      const user = userEvent.setup();
      await openMap();
      await user.click(await screen.findByRole("button", { name: "Start turn 2" }));
      const dialog = await screen.findByRole("dialog");
      return { requests, user, dialog };
    }

    it("lists them apart, with their exact strength, and sends them as allied", async () => {
      const { requests, user, dialog } = await openStart();

      expect(await within(dialog).findByText("Allies in sight")).toBeInTheDocument();
      const allies = within(dialog).getByRole("group", {
        name: "Armée du Nord sees allies in Hex (2, 0)",
      });
      expect(allies).toHaveTextContent("Allied brigade (Line Infantry, 40 points)");
      // Told in full (decision 0058): only included or skipped.
      expect(within(allies).getAllByRole("checkbox")).toHaveLength(1);
      expect(within(allies).queryByText("Strength")).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Start turn 2" }));

      expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
      expect(requests.at(-1)?.body).toMatchObject({
        sightings: [
          { q: 1, strength: "Rough", allied: false },
          {
            q: 2,
            showsHex: true,
            showsArmies: true,
            showsTypes: true,
            strength: "Exact",
            size: null,
            allied: true,
            pastScreen: false,
          },
        ],
      });
    });

    it("skips them all at once", async () => {
      const { requests, user, dialog } = await openStart();

      await user.click(await within(dialog).findByRole("button", { name: "Skip all" }));
      expect(
        within(
          within(dialog).getByRole("group", { name: "Armée du Nord sees allies in Hex (2, 0)" }),
        ).getByRole("checkbox", { name: "Armée du Nord sees allies in Hex (2, 0)" }),
      ).not.toBeChecked();
      expect(within(dialog).getByRole("button", { name: "Skip all" })).toBeDisabled();
      await user.click(within(dialog).getByRole("button", { name: "Start turn 2" }));

      expect(await screen.findByText("Turn 2 has started.")).toBeInTheDocument();
      expect(requests.at(-1)?.body).toMatchObject({ sightings: [{ q: 1, allied: false }] });
      expect((requests.at(-1)?.body as { sightings: unknown[] }).sightings).toHaveLength(1);
    });
  });
});

describe("contact and concentration in the Umpire's turn", () => {
  const french = {
    ...prussians,
    side: { id: "0192f5c1-0000-7000-8000-00000000f002", name: "French Empire" },
  };
  const lancersId = "0192f5c1-0000-7000-8000-00000000b002";

  /** The guard (Coalition) at (0, 0), French lancers (220 points of cavalry) at (1, 0). */
  function serveContact(guardOrder: ArmyTurnDetails["orders"]) {
    serveUmpire(armyTurn(nord, { orders: guardOrder }), armyTurn(french, {}), []);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/armies`, () => HttpResponse.json([nord, french])),
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          {
            id: guardId,
            armyId: nord.id,
            name: "Imperial Guard",
            type: "LineInfantry",
            fightingFactor: 6,
            points: 30,
          },
          {
            id: lancersId,
            armyId: french.id,
            name: "Lancers",
            type: "HeavyCavalry",
            fightingFactor: 5,
            points: 220,
          },
        ]),
      ),
      http.get(`*/api/campaigns/${campaignId}/positions`, () =>
        HttpResponse.json([at(guardId, nord.id, 0, 0), at(lancersId, french.id, 1, 0)]),
      ),
      http.get(`*/api/campaigns/${campaignId}/concentration`, () =>
        HttpResponse.json({
          infantryTypes: ["LineInfantry"],
          cavalryTypes: ["HeavyCavalry"],
          infantryLimit: 200,
          cavalryLimit: 160,
        }),
      ),
    );
  }

  it("warns of a side over a limit where the units are", async () => {
    serveContact([]);

    await openMap();

    const warnings = await screen.findByRole("list", { name: "Contact and concentration" });
    expect(warnings).toHaveTextContent(
      "Hex (1, 0): French Empire has 220 points of cavalry, over 160.",
    );
    expect(warnings).not.toHaveTextContent("Contact:");
    await expectNoAxeViolations(document.body);
  });

  it("warns of contact where the orders as given take a unit", async () => {
    serveContact([{ ...at(guardId, nord.id, 1, 0), turn: 1, status: "Draft", byUmpire: false }]);

    await openMap();

    const warnings = await screen.findByRole("list", { name: "Contact and concentration" });
    expect(warnings).toHaveTextContent(
      "Hex (1, 0): Contact: Coalition and French Empire. French Empire has 220 points of cavalry, over 160.",
    );
    expect(
      screen.getByText("Where the units will be, by the orders as given."),
    ).toBeInTheDocument();
  });
});

describe("moves near the enemy, and routes crossing it (decisions 0059, 0060)", () => {
  const french = {
    ...prussians,
    side: { id: "0192f5c1-0000-7000-8000-00000000f002", name: "French Empire" },
  };
  const lancersId = "0192f5c1-0000-7000-8000-00000000b002";

  type Order = ArmyTurnDetails["orders"][number];
  /** An order along a path, ending in its last hex. */
  const along = (unitId: string, armyId: string, path: { q: number; r: number }[]): Order => {
    const end = path[path.length - 1];
    return {
      ...at(unitId, armyId, end.q, end.r),
      turn: 1,
      status: "Submitted",
      byUmpire: false,
      path,
    };
  };

  /**
   * The guard (Coalition) at (0, 0), submitted with its order; French lancers at `lancersAt`,
   * with their order (as a Draft) if given.
   */
  function serveMoves(
    guardOrder: Order,
    lancersAt: { q: number; r: number } = { q: 4, r: 0 },
    lancersOrder?: Order,
  ) {
    const turn = armyTurn(nord, {
      status: "Submitted",
      submittedAt: "2026-09-03T12:00:00Z",
      orders: [guardOrder],
    });
    const requests = serveUmpire(
      turn,
      armyTurn(french, { orders: lancersOrder ? [{ ...lancersOrder, status: "Draft" }] : [] }),
      [],
    );
    server.use(
      http.get(`*/api/campaigns/${campaignId}/armies`, () => HttpResponse.json([nord, french])),
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          {
            id: guardId,
            armyId: nord.id,
            name: "Imperial Guard",
            type: "LineInfantry",
            fightingFactor: 6,
            points: 30,
          },
          {
            id: lancersId,
            armyId: french.id,
            name: "Lancers",
            type: "HeavyCavalry",
            fightingFactor: 5,
            points: 20,
          },
        ]),
      ),
      http.get(`*/api/campaigns/${campaignId}/positions`, () =>
        HttpResponse.json([
          at(guardId, nord.id, 0, 0),
          at(lancersId, french.id, lancersAt.q, lancersAt.r),
        ]),
      ),
    );
    return { requests, turn };
  }

  /** The guard (Coalition) at (0, 0), submitted to move to (q, 0); French lancers at (4, 0). */
  const serveNear = (q: number) =>
    serveMoves({ ...at(guardId, nord.id, q, 0), turn: 1, status: "Submitted", byUmpire: false });

  it("asks before approving, listing each unit, and cancelling approves nothing", async () => {
    const { requests } = serveNear(2);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Approve Armée du Nord's turn" }));
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1?" });
    expect(
      within(dialog).getByRole("list", { name: "Moves ending near the enemy" }),
    ).toHaveTextContent(
      "Armée du Nord: Imperial Guard, ending in Hex (2, 0) (2 hexes from the enemy)",
    );
    await expectNoAxeViolations(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it("approves anyway", async () => {
    const { requests, turn } = serveNear(4);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Approve Armée du Nord's turn" }));
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1?" });
    expect(within(dialog).getByRole("listitem")).toHaveTextContent("(in an enemy hex)");
    await user.click(within(dialog).getByRole("button", { name: "Approve anyway" }));

    expect(await screen.findByText("Approved Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([{ url: `/api/army-turns/${turn.id}/approve`, body: null }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("warns in the dialog for approving with a note", async () => {
    const { requests, turn } = serveNear(3);
    const user = userEvent.setup();
    await openMap();

    await user.click(
      await screen.findByRole("button", { name: "Approve with a note: Armée du Nord" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1" });
    expect(
      within(dialog).getByRole("list", { name: "Moves ending near the enemy" }),
    ).toHaveTextContent("Imperial Guard, ending in Hex (3, 0) (1 hex from the enemy)");
    await user.click(within(dialog).getByRole("button", { name: "Approve anyway" }));

    expect(await screen.findByText("Approved Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([{ url: `/api/army-turns/${turn.id}/approve`, body: null }]);
  });

  /** The guard marches east four hexes; the lancers cross its route from north to south at (1, 0). */
  const serveCrossing = () =>
    serveMoves(
      along(guardId, nord.id, [
        { q: 1, r: 0 },
        { q: 2, r: 0 },
        { q: 3, r: 0 },
        { q: 4, r: 0 },
      ]),
      { q: 1, r: -2 },
      along(lancersId, french.id, [
        { q: 1, r: -1 },
        { q: 1, r: 0 },
        { q: 1, r: 1 },
        { q: 1, r: 2 },
      ]),
    );

  it("asks before approving a route that crosses the enemy's, and approves anyway", async () => {
    const { requests, turn } = serveCrossing();
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Approve Armée du Nord's turn" }));
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1?" });
    expect(
      within(dialog).getByRole("list", { name: "Routes crossing the enemy's" }),
    ).toHaveTextContent(
      "Armée du Nord: Imperial Guard, in Hex (1, 0), with Prussian I Corps: Lancers",
    );
    expect(
      within(dialog).queryByRole("list", { name: "Moves ending near the enemy" }),
    ).not.toBeInTheDocument();
    await expectNoAxeViolations(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Approve anyway" }));

    expect(await screen.findByText("Approved Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([{ url: `/api/army-turns/${turn.id}/approve`, body: null }]);
  });

  it("warns of crossing routes in the dialog for approving with a note", async () => {
    serveCrossing();
    const user = userEvent.setup();
    await openMap();

    await user.click(
      await screen.findByRole("button", { name: "Approve with a note: Armée du Nord" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1" });
    expect(
      within(dialog).getByRole("list", { name: "Routes crossing the enemy's" }),
    ).toHaveTextContent("Imperial Guard, in Hex (1, 0)");
    expect(within(dialog).getByRole("button", { name: "Approve anyway" })).toBeInTheDocument();
  });

  it("opens a unit named in a warning on the map, leaving the turn unapproved", async () => {
    const { requests } = serveCrossing();
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Approve Armée du Nord's turn" }));
    const dialog = await screen.findByRole("dialog", { name: "Approve Armée du Nord's turn 1?" });
    await user.click(within(dialog).getByRole("button", { name: "Lancers" }));

    const drawer = await screen.findByRole("dialog");
    expect(drawer).not.toHaveAccessibleName("Approve Armée du Nord's turn 1?");
    expect(within(drawer).getByRole("region", { name: "Lancers" })).toBeInTheDocument();
    await waitFor(() => {
      expect(drawer).toContainElement(document.activeElement as HTMLElement);
    });
    expect(requests).toEqual([]);
  });

  it("approves in one click when no move ends within two hexes", async () => {
    const { requests, turn } = serveNear(1);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Approve Armée du Nord's turn" }));

    expect(await screen.findByText("Approved Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([{ url: `/api/army-turns/${turn.id}/approve`, body: null }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("a unit added since the start", () => {
  const hussarsId = "0192f5c1-0000-7000-8000-00000000b003";

  /** The guard where turn 1 starts, and hussars added to the Armée du Nord since. */
  function serveHussars() {
    const requests = serveUmpire(approved, waiting, ["Place 1 unit on the map."]);
    server.use(
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          {
            id: guardId,
            armyId: nord.id,
            name: "Imperial Guard",
            type: "LineInfantry",
            fightingFactor: 6,
            points: 30,
          },
          {
            id: hussarsId,
            armyId: nord.id,
            name: "Hussars",
            type: "LightCavalry",
            fightingFactor: 4,
            points: 12,
          },
        ]),
      ),
      http.put(`*/api/army-units/${hussarsId}/placement`, async ({ request }) => {
        await record(request);
        return HttpResponse.json({ ...at(hussarsId, nord.id, -1, 0) });
      }),
    );
    async function record(request: Request) {
      requests.push({ url: new URL(request.url).pathname, body: await request.json() });
    }
    return requests;
  }

  it("is listed for the Umpire to place, holding up the next turn", async () => {
    serveHussars();

    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    expect(await within(panel).findByText("Not on the map yet")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Place Hussars" })).toBeInTheDocument();
    expect(
      within(panel).queryByRole("button", { name: "Place Imperial Guard" }),
    ).not.toBeInTheDocument();
    expect(within(panel).getByText("Place 1 unit on the map.")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Start turn 2" })).toBeDisabled();
    await expectNoAxeViolations(document.body);
  });

  it("is placed where the Umpire clicks, once they confirm", async () => {
    const requests = serveHussars();
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Place Hussars" }));
    expect(screen.getByText(/Click the map where/)).toHaveTextContent("Hussars");
    await user.click(screen.getByRole("button", { name: "Click the map" }));
    const dialog = await screen.findByRole("dialog", { name: "Place Hussars here?" });
    // The stand-in map's click, (4.4, 50.7), is in hex (-1, 0) of this area's grid.
    expect(dialog).toHaveTextContent("Hex (−1, 0).");
    await user.click(within(dialog).getByRole("button", { name: "Place unit" }));

    expect(await screen.findByText("Placed Hussars.")).toBeInTheDocument();
    expect(requests).toEqual([
      { url: `/api/army-units/${hussarsId}/placement`, body: { q: -1, r: 0 } },
    ]);
  });

  it("isn't placed if the Umpire cancels", async () => {
    const requests = serveHussars();
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Place Hussars" }));
    await user.click(screen.getByRole("button", { name: "Click the map" }));
    const dialog = await screen.findByRole("dialog", { name: "Place Hussars here?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(requests).toEqual([]);
    // Still placing: the Umpire can choose another hex.
    expect(screen.getByText(/Click the map where/)).toHaveTextContent("Hussars");
  });
});
