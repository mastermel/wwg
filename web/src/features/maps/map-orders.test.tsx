import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ArmySummary,
  ArmyTurnDetails,
  ArmyTurnEventDto,
  CampaignMapResponse,
  CampaignGridResponse,
  CampaignResponse,
  CampaignTurnsResponse,
  TownResult,
  UnitPosition,
} from "@/api/generated/model";
import { noSettlement } from "@/features/maps/terrain";
import { expectNoAxeViolations, renderApp } from "@/test/render";
import { server } from "@/test/server";
import { testUser } from "@/test/session";

// Where a click on the stand-in map lands; each test can move it.
const click = vi.hoisted(() => ({ at: { longitude: 4.4, latitude: 50.72 } }));

// Where the page asked the stand-in map to go.
const eased = vi.hoisted(() => [] as { center: [number, number]; zoom?: number }[]);

// MapLibre needs WebGL, which jsdom lacks: the map is a stand-in whose button clicks `click.at`.
// Its children (markers, ghosts, the range) need a real map, so they aren't drawn: e2e covers them.
// Through its `mapRef` it's looking at much of Belgium, at zoom 8, and records where it's sent.
vi.mock("@/features/maps/CampaignMap", async () => {
  const { useImperativeHandle } = await import("react");
  return {
    CampaignMap: ({
      mapRef,
      onMapClick,
    }: {
      mapRef?: React.Ref<unknown>;
      onMapClick?: (point: { longitude: number; latitude: number }) => void;
    }) => {
      useImperativeHandle(mapRef, () => ({
        getContainer: () => document.createElement("div"),
        getBounds: () => ({
          getWest: () => 3,
          getSouth: () => 50,
          getEast: () => 6,
          getNorth: () => 51.5,
        }),
        getZoom: () => 8,
        easeTo: (options: { center: [number, number]; zoom?: number }) => eased.push(options),
      }));
      return (
        <div role="application" aria-label="Campaign map">
          <button type="button" onClick={() => onMapClick?.(click.at)}>
            Click the map
          </button>
        </div>
      );
    },
  };
});

const campaignId = "0192f5c1-0000-7000-8000-00000000c001";
const armyId = "0192f5c1-0000-7000-8000-00000000a001";
const unitId = "0192f5c1-0000-7000-8000-00000000b001";
const turnId = "0192f5c1-0000-7000-8000-00000000d001";

const army: ArmySummary = {
  id: armyId,
  name: "Armée du Nord",
  commander: {
    memberId: "0192f5c1-0000-7000-8000-00000000e001",
    userId: testUser.id,
    firstName: testUser.firstName,
    lastName: testUser.lastName,
  },
  side: { id: "0192f5c1-0000-7000-8000-00000000f001", name: "Coalition" },
  color: "Blue",
  nation: "France",
};

const running: CampaignTurnsResponse = {
  stage: "Running",
  openTurn: 1,
  startProblems: [],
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
};

// Turn 1 closed, turn 2 open.
const secondTurn: CampaignTurnsResponse = {
  ...running,
  openTurn: 2,
  turns: [
    ...running.turns.map((t) => ({ ...t, closedAt: t.closedAt ?? "2026-09-03T12:00:00Z" })),
    {
      number: 2,
      openedAt: "2026-09-03T12:00:00Z",
      closedAt: null,
      submitted: 1,
      armies: 2,
      armyTurns: [],
      pending: [],
    },
  ],
};

const submittedEvent: ArmyTurnEventDto = {
  kind: "Submitted",
  at: "2026-09-03T11:00:00Z",
  byName: "Nico Commander",
  note: null,
  unitNotes: [],
};
const approvedEvent: ArmyTurnEventDto = {
  kind: "Approved",
  at: "2026-09-03T12:00:00Z",
  byName: "Uma Umpire",
  note: null,
  unitNotes: [],
};

const draft = (changes: Partial<ArmyTurnDetails> = {}): ArmyTurnDetails => ({
  id: turnId,
  turn: 1,
  open: true,
  status: "Draft",
  submittedAt: null,
  completedAt: null,
  orders: [],
  history: [],
  ...changes,
});

const hold: UnitPosition = {
  unitId,
  armyId,
  turn: 1,
  status: "Draft",
  kind: "Hold",
  latitude: 50.7,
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
};

/** A running campaign where the signed-in Player commands one army with one unit. */
function serveCommander(
  turn: ArmyTurnDetails,
  turns: CampaignTurnsResponse = running,
  earlier: ArmyTurnDetails[] = [],
) {
  const requests: { method: string; url: string; body: unknown }[] = [];
  const record = async (request: Request) => {
    const text = await request.text();
    requests.push({
      method: request.method,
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
        myRole: "Player",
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
    http.get(`*/api/campaigns/${campaignId}/armies`, () => HttpResponse.json([army])),
    http.get(`*/api/campaigns/${campaignId}/units`, () =>
      HttpResponse.json([
        {
          id: unitId,
          armyId,
          name: "Imperial Guard",
          type: "LineInfantry",
          fightingFactor: 6,
          points: 30,
        },
      ]),
    ),
    http.get(`*/api/campaigns/${campaignId}/turns`, () => HttpResponse.json(turns)),
    http.get(`*/api/campaigns/${campaignId}/positions`, () =>
      HttpResponse.json([{ ...hold, turn: 0, status: "Completed", kind: "Move" }]),
    ),
    http.get(`*/api/armies/${armyId}/turns`, () => HttpResponse.json([...earlier, turn])),
    http.put(`*/api/army-turns/${turnId}/orders/${unitId}`, async ({ request }) => {
      await record(request);
      return HttpResponse.json(hold);
    }),
    http.delete(`*/api/army-turns/${turnId}/orders/${unitId}`, async ({ request }) => {
      await record(request);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`*/api/army-turns/${turnId}/submit`, async ({ request }) => {
      await record(request);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return requests;
}

const openMap = () => renderApp(`/campaigns/${campaignId}/map`);

describe("a commander's turn", () => {
  beforeEach(() => {
    // In hex (0, -1): the one north of the Guard's (0, 0), in the middle of the area.
    click.at = { longitude: 4.45, latitude: 50.71 };
  });

  it("lists their units' orders, and holds Submit until every unit has one", async () => {
    serveCommander(draft());

    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    expect(within(panel).getByText("1 of 2 armies have submitted this turn.")).toBeInTheDocument();
    expect(within(panel).getByText("Draft")).toBeInTheDocument();
    expect(within(panel).getByText("No order yet")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Submit turn 1" })).toBeDisabled();
    expect(within(panel).getByText(/1 to go/)).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("lists the orders in the army's order of battle, counting those given", async () => {
    serveCommander(draft({ orders: [hold] }));
    server.use(
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          { id: unitId, armyId, name: "Imperial Guard", type: "LineInfantry", division: "Guard" },
          {
            id: "0192f5c1-0000-7000-8000-00000000b099",
            armyId,
            name: "Lancers",
            type: "LightCavalry",
            division: "Guard",
            brigade: "Guard Cavalry",
          },
        ]),
      ),
    );

    await openMap();

    const orders = await screen.findByRole("list", { name: "Armée du Nord's orders" });
    const guard = within(orders).getByRole("list", { name: "Guard" });
    expect(guard.previousElementSibling).toHaveTextContent("Guard 1 of 1 ordered");
    expect(within(guard).getByText("Holds")).toBeInTheDocument();
    // The Lancers aren't on the map yet, so there's nothing to order.
    const cavalry = within(guard).getByRole("list", { name: "Guard Cavalry" });
    expect(cavalry.previousElementSibling).toHaveTextContent("None on the map yet");
    expect(within(cavalry).getByText("Lancers")).toBeInTheDocument();
  });

  it("starts a brigade with every unit ordered folded, and keeps it open once one isn't", async () => {
    serveCommander(draft({ orders: [hold] }));
    server.use(
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          {
            id: unitId,
            armyId,
            name: "Imperial Guard",
            type: "LineInfantry",
            brigade: "Old Guard",
          },
        ]),
      ),
      // Taken back, the army's turn has no orders.
      http.delete(`*/api/army-turns/${turnId}/orders/${unitId}`, () => {
        server.use(http.get(`*/api/armies/${armyId}/turns`, () => HttpResponse.json([draft()])));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    await openMap();

    const brigade = await screen.findByRole("button", { name: "Old Guard 1 of 1 ordered" });
    expect(brigade).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Holds")).not.toBeVisible();

    await user.click(brigade);
    await user.click(screen.getByRole("button", { name: "Undo Imperial Guard's order" }));

    expect(await screen.findByRole("button", { name: "Old Guard 0 of 1 ordered" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("No order yet")).toBeVisible();
  });

  it("picks a brigade out on the map from its heading, and lets it go", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          {
            id: unitId,
            armyId,
            name: "Imperial Guard",
            type: "LineInfantry",
            brigade: "Old Guard",
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Old Guard: actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Pick out on the map" }));

    const heading = screen.getByRole("button", { name: /^Old Guard \d/ });
    expect(heading).toHaveTextContent("Picked out on the map");
    await expectNoAxeViolations(document.body);

    await user.click(screen.getByRole("button", { name: "Old Guard: actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Show every unit" }));
    expect(heading).not.toHaveTextContent("Picked out on the map");
  });

  it("holds the rest of a brigade from its heading, in one request", async () => {
    const lancersId = "0192f5c1-0000-7000-8000-00000000b098";
    const hussarsId = "0192f5c1-0000-7000-8000-00000000b097";
    serveCommander(draft({ orders: [hold] }));
    const sent: unknown[] = [];
    server.use(
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          { id: unitId, armyId, name: "Imperial Guard", type: "LineInfantry", brigade: "Guard" },
          { id: lancersId, armyId, name: "Lancers", type: "LightCavalry", brigade: "Guard" },
          { id: hussarsId, armyId, name: "Hussars", type: "LightCavalry", brigade: "Guard" },
        ]),
      ),
      http.get(`*/api/campaigns/${campaignId}/positions`, () =>
        HttpResponse.json(
          [unitId, lancersId, hussarsId].map((id) => ({
            ...hold,
            unitId: id,
            turn: 0,
            status: "Completed",
            kind: "Move",
          })),
        ),
      ),
      http.post(`*/api/army-turns/${turnId}/hold`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json([]);
      }),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Guard: actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Hold the 2 without orders" }));

    expect(await screen.findByText("The other 2 units in Guard will hold.")).toBeInTheDocument();
    // The Guard already holds: only the rest are sent.
    expect(sent).toEqual([{ unitIds: [lancersId, hussarsId] }]);
  });

  it("offers no hold for a brigade whose units all have orders", async () => {
    serveCommander(draft({ orders: [hold] }));
    server.use(
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          { id: unitId, armyId, name: "Imperial Guard", type: "LineInfantry", brigade: "Guard" },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Guard: actions" }));

    expect(
      await screen.findByRole("menuitem", { name: "Pick out on the map" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^Hold/, hidden: true })).not.toBeInTheDocument();
  });

  it("says when the turn falls, and marks a move by night", async () => {
    const night: CampaignTurnsResponse = {
      ...running,
      turns: running.turns.map((t) =>
        t.number === 1 ? { ...t, part: "Night", date: "1815-06-17" } : t,
      ),
    };
    serveCommander(
      draft({
        orders: [
          {
            unitId: unitId,
            armyId,
            turn: 1,
            status: "Draft",
            kind: "Move",
            q: 0,
            r: -1,
            latitude: 50.7,
            longitude: 4.4,
            path: [{ q: 0, r: -1 }],
            byUmpire: false,
            progress: null,
            forceMarch: false,
            livesOffTheLand: false,
            boats: [],
            carriedBy: null,
          },
        ],
      }),
      night,
    );

    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    expect(within(panel).getByText("17 June 1815, Night.")).toBeInTheDocument();
    expect(within(panel).getByText("1 of 2 armies have submitted this turn.")).toBeInTheDocument();
    expect(within(panel).getByRole("status")).toHaveTextContent(/It's night/);
    expect(within(panel).getByText("Moves 1 hex, by night")).toBeInTheDocument();
  });

  it("names the armies still to submit", async () => {
    const otherId = "0192f5c1-0000-7000-8000-00000000a002";
    serveCommander(draft(), {
      ...running,
      turns: running.turns.map((t) => (t.number === 1 ? { ...t, pending: [otherId] } : t)),
    });
    server.use(
      http.get(`*/api/campaigns/${campaignId}/armies`, () =>
        HttpResponse.json([
          army,
          { ...army, id: otherId, name: "Army of the Lower Rhine", commander: null },
        ] satisfies ArmySummary[]),
      ),
    );

    await openMap();

    const panel = await screen.findByRole("region", { name: "Turn 1" });
    const pending = within(panel).getByRole("list", { name: "Still to submit" });
    expect(
      within(pending)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Army of the Lower Rhine"]);
  });

  it("orders a unit to hold from its drawer", async () => {
    const requests = serveCommander(draft());
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Imperial Guard" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Hold" }),
    );

    expect(await screen.findByText("Imperial Guard will hold.")).toBeInTheDocument();
    expect(requests).toEqual([
      {
        method: "PUT",
        url: `/api/army-turns/${turnId}/orders/${unitId}`,
        body: { kind: "Hold", path: null, livesOffTheLand: false },
      },
    ]);
  });

  it("moves a unit: choose Move, tap a hex it can reach, then confirm", async () => {
    const requests = serveCommander(draft());
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Imperial Guard" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Move" }),
    );
    expect(screen.getByText(/Tap a shaded hex/)).toHaveTextContent("Imperial Guard");
    await user.click(screen.getByRole("button", { name: "Click the map" }));
    expect(screen.getByText(/to here\?/)).toHaveTextContent("Move Imperial Guard 1 hex to here?");
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Imperial Guard will move.")).toBeInTheDocument();
    expect(requests).toEqual([
      {
        method: "PUT",
        url: `/api/army-turns/${turnId}/orders/${unitId}`,
        body: { kind: "Move", path: [{ q: 0, r: -1 }], forceMarch: false, livesOffTheLand: false },
      },
    ]);
    expect(screen.queryByText(/to here\?/)).not.toBeInTheDocument();
  });

  describe("moving a hex's units together", () => {
    const lancersId = "0192f5c1-0000-7000-8000-00000000b098";
    const hussarsId = "0192f5c1-0000-7000-8000-00000000b097";
    /** The Guard, the Lancers and the Hussars, all in one hex; what's sent to move them. */
    const serveStack = (turn: ArmyTurnDetails) => {
      serveCommander(turn);
      const sent: unknown[] = [];
      server.use(
        http.get(`*/api/campaigns/${campaignId}/units`, () =>
          HttpResponse.json([
            { id: unitId, armyId, name: "Imperial Guard", type: "LineInfantry" },
            { id: lancersId, armyId, name: "Lancers", type: "LightCavalry" },
            { id: hussarsId, armyId, name: "Hussars", type: "LightCavalry" },
          ]),
        ),
        http.get(`*/api/campaigns/${campaignId}/positions`, () =>
          HttpResponse.json(
            [unitId, lancersId, hussarsId].map((id) => ({
              ...hold,
              unitId: id,
              turn: 0,
              status: "Completed",
              kind: "Move",
            })),
          ),
        ),
        http.post(`*/api/army-turns/${turnId}/move`, async ({ request }) => {
          sent.push(await request.json());
          return HttpResponse.json([]);
        }),
        http.post(`*/api/army-turns/${turnId}/hold`, async ({ request }) => {
          sent.push(await request.json());
          return HttpResponse.json([]);
        }),
        http.post(`*/api/army-turns/${turnId}/undo`, async ({ request }) => {
          sent.push(await request.json());
          return new HttpResponse(null, { status: 204 });
        }),
      );
      return sent;
    };

    it("takes back all their orders from the hex's drawer, once confirmed", async () => {
      const ordered = [unitId, lancersId, hussarsId].map((id) => ({ ...hold, unitId: id }));
      const sent = serveStack(draft({ orders: ordered }));
      const user = userEvent.setup();
      await openMap();

      await user.click(await screen.findByRole("button", { name: "Lancers" }));
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("button", { name: "All 3 units here" }));
      expect(within(drawer).queryByRole("button", { name: /^(Move|Hold) / })).toBeNull();
      await user.click(within(drawer).getByRole("button", { name: "Undo all 3 orders" }));
      const confirm = await screen.findByRole("dialog", { name: "Undo 3 orders?" });
      expect(sent).toEqual([]);
      await user.click(within(confirm).getByRole("button", { name: "Undo orders" }));

      expect(await screen.findByText("Undid the 3 units' orders.")).toBeInTheDocument();
      expect(sent).toEqual([{ unitIds: [unitId, lancersId, hussarsId] }]);
    });

    it("takes back only those with orders, beside the rest's own actions", async () => {
      const sent = serveStack(draft({ orders: [hold, { ...hold, unitId: lancersId }] }));
      const user = userEvent.setup();
      await openMap();

      await user.click(await screen.findByRole("button", { name: "Lancers" }));
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("button", { name: "All 3 units here" }));
      await user.click(within(drawer).getByRole("button", { name: "Undo the 2 orders" }));
      await user.click(
        within(await screen.findByRole("dialog", { name: "Undo 2 orders?" })).getByRole("button", {
          name: "Undo orders",
        }),
      );

      expect(await screen.findByText("Undid the 2 units' orders.")).toBeInTheDocument();
      expect(sent).toEqual([{ unitIds: [unitId, lancersId] }]);
    });

    it("holds them all from the hex's drawer", async () => {
      const sent = serveStack(draft());
      const user = userEvent.setup();
      await openMap();

      await user.click(await screen.findByRole("button", { name: "Lancers" }));
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("button", { name: "All 3 units here" }));
      await user.click(within(drawer).getByRole("button", { name: "Hold all 3" }));

      expect(await screen.findByText("The 3 units will hold.")).toBeInTheDocument();
      expect(sent).toEqual([{ unitIds: [unitId, lancersId, hussarsId] }]);
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });

    it("holds only those without orders", async () => {
      const sent = serveStack(draft({ orders: [hold] }));
      const user = userEvent.setup();
      await openMap();

      await user.click(await screen.findByRole("button", { name: "Lancers" }));
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("button", { name: "All 3 units here" }));
      await user.click(within(drawer).getByRole("button", { name: "Hold the 2 without orders" }));

      expect(await screen.findByText("The 2 units will hold.")).toBeInTheDocument();
      expect(sent).toEqual([{ unitIds: [lancersId, hussarsId] }]);
    });

    it("moves them all from the hex's drawer, then confirms", async () => {
      const sent = serveStack(draft());
      const user = userEvent.setup();
      await openMap();

      await user.click(await screen.findByRole("button", { name: "Lancers" }));
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("button", { name: "All 3 units here" }));
      await user.click(within(drawer).getByRole("button", { name: "Move all 3" }));
      expect(screen.getByText(/Tap a shaded hex/)).toHaveTextContent(
        "Tap a shaded hex for where all 3 units move to, together.",
      );
      await user.click(screen.getByRole("button", { name: "Click the map" }));
      expect(screen.getByText(/to here\?/)).toHaveTextContent("Move all 3 units 1 hex to here?");
      await user.click(screen.getByRole("button", { name: "Confirm" }));

      expect(await screen.findByText("The 3 units will move together.")).toBeInTheDocument();
      expect(sent).toEqual([
        { unitIds: [unitId, lancersId, hussarsId], path: [{ q: 0, r: -1 }], forceMarch: false },
      ]);
    });

    it("moves only those without orders", async () => {
      const sent = serveStack(draft({ orders: [hold] }));
      const user = userEvent.setup();
      await openMap();

      await user.click(await screen.findByRole("button", { name: "Lancers" }));
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("button", { name: "All 3 units here" }));
      await user.click(within(drawer).getByRole("button", { name: "Move the 2 without orders" }));
      await user.click(screen.getByRole("button", { name: "Click the map" }));
      await user.click(screen.getByRole("button", { name: "Confirm" }));

      expect(await screen.findByText("The 2 units will move together.")).toBeInTheDocument();
      expect(sent).toEqual([expect.objectContaining({ unitIds: [lancersId, hussarsId] })]);
    });

    it("isn't offered for a single unit without an order", async () => {
      serveStack(draft({ orders: [hold, { ...hold, unitId: lancersId }] }));
      const user = userEvent.setup();
      await openMap();

      await user.click(await screen.findByRole("button", { name: "Lancers" }));
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("button", { name: "All 3 units here" }));

      expect(within(drawer).queryByRole("button", { name: /^Move / })).not.toBeInTheDocument();
      expect(within(drawer).queryByRole("button", { name: /^Hold / })).not.toBeInTheDocument();
    });
  });

  it("won't pick a hex further than the unit can move, but says how long it would take", async () => {
    const requests = serveCommander(draft());
    const user = userEvent.setup();
    // In hex (-3, 1): three hexes away, and line infantry moves two.
    click.at = { longitude: 4.272, latitude: 50.6967 };
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Imperial Guard" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Move" }),
    );
    await user.click(screen.getByRole("button", { name: "Click the map" }));

    expect(screen.getByText(/Tap a shaded hex/)).toHaveTextContent(
      "It can't get there this turn: getting there takes 2 turns, moving every turn. Tap a shaded hex for where Imperial Guard moves to.",
    );
    expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/Tap a shaded hex/)).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it("force marches a unit a hex further, and warns what moving costs", async () => {
    const requests = serveCommander(draft());
    server.use(
      http.get(`*/api/armies/${armyId}/marches`, () =>
        HttpResponse.json([
          {
            unitId,
            movesInRow: 0,
            forceMarchesInRow: 0,
            forcedMarchTurns: 2,
            moveCosts: 2,
            forceMarchCosts: 2,
            orderCosts: 0,
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    // In hex (-3, 1): three hexes away; line infantry moves two, or three by force march.
    click.at = { longitude: 4.272, latitude: 50.6967 };
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Imperial Guard" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Move" }),
    );
    expect(
      // FF 6, 30 points: 1 × 2 × 30 ÷ 50.
      await screen.findByText(
        "Moving costs double attrition (about 1.2 points): its 3rd turn of forced march.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Force march (a hex further)" }));
    await user.click(screen.getByRole("button", { name: "Click the map" }));
    await user.click(await screen.findByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Imperial Guard will force march.")).toBeInTheDocument();
    expect(requests).toEqual([
      expect.objectContaining({
        body: expect.objectContaining({ kind: "Move", forceMarch: true }) as unknown,
      }),
    ]);
  });

  it("lets a French unit live off the land, keeping its order", async () => {
    const requests = serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/supply-settings`, () =>
        HttpResponse.json({ reach: 1, exemptTypes: [], offTheLandNations: ["France"] }),
      ),
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          {
            id: unitId,
            armyId,
            unitId: "l",
            factionId: "f",
            nation: "France",
            name: "Imperial Guard",
            type: "LineInfantry",
            fightingFactor: 6,
            points: 30,
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Imperial Guard" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("switch", {
        name: /Living off the land/,
      }),
    );

    expect(await screen.findByText("Imperial Guard will live off the land.")).toBeInTheDocument();
    expect(requests).toEqual([
      expect.objectContaining({
        body: { kind: "Hold", path: null, livesOffTheLand: true },
      }),
    ]);
  });

  it("offers living off the land only to units whose nation may", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/supply-settings`, () =>
        HttpResponse.json({ reach: 1, exemptTypes: [], offTheLandNations: ["Spain"] }),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Imperial Guard" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /Living off the land/ })).not.toBeInTheDocument();
  });

  it("warns that the orders leave a unit out of supply, and says so in its drawer", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/supply`, () =>
        HttpResponse.json({
          units: [
            {
              unitId,
              armyId,
              state: "Unsupplied",
              depotId: null,
              unsuppliedTurns: 6,
              nextState: "Unsupplied",
              nextUnsuppliedTurns: 7,
            },
          ],
          depots: [],
        }),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    const warnings = await screen.findByRole("list", { name: "Supply" });
    expect(warnings).toHaveTextContent(
      "Imperial Guard: out of supply after this turn (its 7th turn: attrition).",
    );
    await user.click(screen.getByRole("button", { name: "Imperial Guard" }));
    expect(
      await within(await screen.findByRole("dialog")).findByText(
        "Out of supply: 6 turns (attrition from the 7th); still after this turn's orders.",
      ),
    ).toBeInTheDocument();
  });

  it("shows what was seen of the enemy this turn, and marks the turn", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings`, () =>
        HttpResponse.json([
          {
            id: "0192f5c1-0000-7000-8000-00000000e101",
            observingArmyId: armyId,
            turn: 1,
            q: null,
            r: null,
            latitude: null,
            longitude: null,
            whereabouts: "1 hex south-east of Imperial Guard",
            armyIds: null,
            unitTypes: ["LightCavalry"],
            strength: "Hidden",
            size: null,
            points: null,
            byUmpire: false,
            sharedByArmyId: null,
            typesCounted: true,
          },
        ]),
      ),
    );
    await openMap();

    expect(await screen.findByRole("list", { name: "Sightings" })).toHaveTextContent(
      "1 hex south-east of Imperial Guard: Enemy troops: 1 light cavalry.",
    );
    expect(
      screen.getByRole("button", { name: /^Turn 1 \(open\):.*, enemy sighted$/ }),
    ).toBeInTheDocument();
  });

  it("shows what was seen of allies apart, and marks the turn (decision 0055)", async () => {
    serveCommander(draft());
    const seen = (id: string, allied: boolean) => ({
      id,
      observingArmyId: armyId,
      turn: 1,
      q: null,
      r: null,
      latitude: null,
      longitude: null,
      whereabouts: "1 hex south-east of Imperial Guard",
      armyIds: null,
      unitTypes: ["LineInfantry"],
      strength: "Exact",
      size: null,
      points: 40,
      byUmpire: false,
      sharedByArmyId: null,
      typesCounted: true,
      allied,
    });
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings`, () =>
        HttpResponse.json([
          seen("0192f5c1-0000-7000-8000-00000000e101", false),
          seen("0192f5c1-0000-7000-8000-00000000e102", true),
        ]),
      ),
    );
    await openMap();

    expect(await screen.findByRole("list", { name: "Sightings" })).toHaveTextContent(
      "Enemy troops: 1 line infantry, 40 points.",
    );
    expect(screen.getByRole("list", { name: "Allied sightings" })).toHaveTextContent(
      "1 hex south-east of Imperial Guard: Allied troops: 1 line infantry, 40 points.",
    );
    expect(
      screen.getByRole("button", { name: /^Turn 1 \(open\):.*, enemy and allies sighted$/ }),
    ).toBeInTheDocument();
  });

  it("names each unit of an allied sighting (decision 0058)", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings`, () =>
        HttpResponse.json([
          {
            id: "0192f5c1-0000-7000-8000-00000000e103",
            observingArmyId: armyId,
            turn: 1,
            q: null,
            r: null,
            latitude: null,
            longitude: null,
            whereabouts: "1 hex south-east of Imperial Guard",
            armyIds: [armyId],
            unitTypes: ["LineInfantry"],
            strength: "Exact",
            size: null,
            points: 40,
            byUmpire: false,
            sharedByArmyId: null,
            typesCounted: true,
            afloat: false,
            allied: true,
            passing: false,
            units: [
              {
                name: "Allied brigade",
                type: "LineInfantry",
                q: 1,
                r: 1,
                latitude: 50.7,
                longitude: 4.4,
                points: 40,
                armyId,
              },
            ],
          },
        ]),
      ),
    );
    await openMap();

    expect(await screen.findByRole("list", { name: "Allied sightings" })).toHaveTextContent(
      /: Allied brigade \(line infantry, 40 points\)\.$/,
    );
  });

  it("centres the map on a unit chosen from the turn panel, zoomed in, and opens its drawer", async () => {
    serveCommander(draft());
    eased.length = 0;
    const user = userEvent.setup();
    await openMap();

    const choose = await screen.findByRole("button", { name: "Imperial Guard" });
    await user.click(choose);

    const drawer = await screen.findByRole("dialog", { name: "Hex (0, 0)" });
    expect(drawer).toHaveFocus();
    expect(within(drawer).getByRole("region", { name: "Imperial Guard" })).toBeInTheDocument();
    expect(eased).toHaveLength(1);
    const [longitude, latitude] = eased[0]?.center ?? [];
    expect(longitude).toBeCloseTo(4.45, 1);
    expect(latitude).toBeCloseTo(50.675, 1);
    expect(eased[0]?.zoom).toBeGreaterThan(8);

    // Closed, focus goes back to the unit in the panel.
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(choose).toHaveFocus();
    });
  });

  it("keeps the map in use while a drawer is open: another hex changes it", async () => {
    serveCommander(draft());
    const user = userEvent.setup();
    await openMap();
    await user.click(await screen.findByRole("button", { name: "Imperial Guard" }));
    await screen.findByRole("dialog", { name: "Hex (0, 0)" });

    // Hex (0, -1), north of the Guard's.
    await user.click(screen.getByRole("button", { name: "Click the map" }));

    expect(await screen.findByRole("dialog", { name: "Hex (0, −1)" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Hex (0, 0)" })).not.toBeInTheDocument();
  });

  it("opens a tapped hex's drawer: its units, what was seen there, its terrain, then the viewer's markers", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/sightings`, () =>
        HttpResponse.json([
          {
            id: "0192f5c1-0000-7000-8000-00000000e101",
            observingArmyId: armyId,
            turn: 1,
            q: 0,
            r: 0,
            latitude: 50.675,
            longitude: 4.45,
            whereabouts: "Hex (0, 0)",
            armyIds: null,
            unitTypes: ["LightCavalry"],
            strength: "Hidden",
            size: null,
            points: null,
            byUmpire: false,
            sharedByArmyId: null,
            typesCounted: true,
          },
        ]),
      ),
    );
    // In the Guard's hex, (0, 0), in the middle of the area.
    click.at = { longitude: 4.45, latitude: 50.675 };
    const user = userEvent.setup();
    await openMap();
    await screen.findByRole("list", { name: "Sightings" });

    await user.click(screen.getByRole("button", { name: "Click the map" }));

    const drawer = within(await screen.findByRole("dialog", { name: "Hex (0, 0)" }));
    await drawer.findByRole("region", { name: "Imperial Guard" });
    expect(drawer.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Imperial Guard",
      "Sightings",
      "Terrain",
      "My markers",
    ]);
    expect(drawer.getByRole("region", { name: "Sightings" })).toHaveTextContent(
      "Enemy troops: 1 light cavalry.",
    );
    expect(drawer.getByRole("button", { name: "Hold" })).toBeInTheDocument();
  });

  it("warns of their hexes over a concentration limit, and totals a hex's in its drawer", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/concentration`, () =>
        HttpResponse.json({
          infantryTypes: ["LineInfantry"],
          cavalryTypes: ["HeavyCavalry"],
          infantryLimit: 25,
          cavalryLimit: 160,
        }),
      ),
    );
    const user = userEvent.setup();
    await openMap();

    const warnings = await screen.findByRole("list", { name: "Over the concentration limits" });
    expect(warnings).toHaveTextContent("Hex (0, 0): Coalition has 30 points of infantry, over 25.");
    expect(
      within(screen.getByRole("region", { name: "Legend" })).getByText(
        "Over a concentration limit",
      ),
    ).toBeInTheDocument();
    await expectNoAxeViolations(document.body);

    // The warning's hex is a link: its drawer, with focus in it, and the map centred on it.
    eased.length = 0;
    await user.click(within(warnings).getByRole("button", { name: "Hex (0, 0)" }));

    const dialog = await screen.findByRole("dialog", { name: "Hex (0, 0)" });
    expect(dialog).toHaveFocus();
    const [longitude, latitude] = eased[0]?.center ?? [];
    expect(longitude).toBeCloseTo(4.45, 1);
    expect(latitude).toBeCloseTo(50.675, 1);
    const drawer = within(dialog);
    const counted = within(drawer.getByRole("region", { name: "Concentration" }));
    expect(counted.getByRole("row", { name: /Infantry/ })).toHaveTextContent(
      "30 of 25 pointsOver the limit",
    );
    expect(counted.getByRole("row", { name: /Cavalry/ })).toHaveTextContent("0 of 160 points");
  });

  const allyId = "0192f5c1-0000-7000-8000-00000000a002";
  const chief = (armyOf: string, name: string) => ({
    id: `0192f5c1-0000-7000-8000-0000000c${armyOf.slice(-4)}`,
    armyId: armyOf,
    name,
    type: "Commander",
    fightingFactor: 0,
    points: 0,
    isCommanderInChief: true,
  });
  /** The commander's army and an ally, each with a Commander in Chief if given. */
  const serveAlly = (chiefs: { ours: boolean; theirs: boolean }, ourOwn = false) => {
    server.use(
      http.get(`*/api/campaigns/${campaignId}/armies`, () =>
        HttpResponse.json([
          army,
          {
            ...army,
            id: allyId,
            name: "Grouchy's Wing",
            commander: ourOwn ? army.commander : null,
            color: "Green",
          },
        ]),
      ),
      http.get(`*/api/campaigns/${campaignId}/units`, () =>
        HttpResponse.json([
          {
            id: unitId,
            armyId,
            name: "Imperial Guard",
            type: "LineInfantry",
            fightingFactor: 6,
            points: 30,
            isCommanderInChief: false,
          },
          ...(chiefs.ours ? [chief(armyId, "Napoleon")] : []),
          ...(chiefs.theirs ? [chief(allyId, "Grouchy")] : []),
        ]),
      ),
    );
  };

  it("won't send a report to an ally without a Commander in Chief", async () => {
    serveCommander(draft());
    serveAlly({ ours: true, theirs: false });
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Send a report" }));
    const dialog = await screen.findByRole("dialog", { name: "Send a report" });
    await user.click(within(dialog).getByRole("combobox", { name: "To" }));

    expect(
      screen.getByRole("option", { name: "Grouchy's Wing (no Commander in Chief)" }),
    ).toHaveAttribute("data-combobox-disabled", "true");
    expect(within(dialog).getByRole("button", { name: "Send by courier" })).toBeDisabled();
  });

  it("won't send a report to another army of the same commander", async () => {
    serveCommander(draft());
    serveAlly({ ours: true, theirs: true }, true);
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Send a report" }));
    const dialog = await screen.findByRole("dialog", { name: "Send a report" });
    await user.click(within(dialog).getByRole("combobox", { name: "To" }));

    // Decision 0036: one Player's armies know what each other knows.
    expect(screen.getByRole("option", { name: "Grouchy's Wing (yours too)" })).toHaveAttribute(
      "data-combobox-disabled",
      "true",
    );
    expect(within(dialog).getByRole("button", { name: "Send by courier" })).toBeDisabled();
  });

  it("won't send a report without our own Commander in Chief, and says why", async () => {
    serveCommander(draft());
    serveAlly({ ours: false, theirs: true });
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Send a report" }));
    const dialog = await screen.findByRole("dialog", { name: "Send a report" });
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Come to Ligny.");

    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Armée du Nord has no Commander in Chief, whom a courier rides from.",
    );
    expect(within(dialog).getByRole("button", { name: "Send by courier" })).toBeDisabled();
  });

  it("keeps reports from allies, shows one on the map, and sends one by courier", async () => {
    const requests = serveCommander(draft());
    serveAlly({ ours: true, theirs: true });
    server.use(
      http.get(`*/api/campaigns/${campaignId}/reports`, () =>
        HttpResponse.json([
          {
            id: "0192f5c1-0000-7000-8000-00000000f101",
            fromArmyId: allyId,
            toArmyId: armyId,
            sentTurn: 1,
            arrivedTurn: 1,
            status: "Arrived",
            note: "We hold Wavre.",
            snapshot: [
              {
                name: "IV Corps",
                type: "LineInfantry",
                q: 2,
                r: 0,
                latitude: 50.7,
                longitude: 4.5,
                points: 40,
              },
            ],
            sightingCount: 2,
          },
        ]),
      ),
      http.post(`*/api/armies/${armyId}/reports`, async ({ request }) => {
        requests.push({
          method: "POST",
          url: new URL(request.url).pathname,
          body: await request.json(),
        });
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    await openMap();

    const received = await screen.findByRole("list", { name: "Reports received" });
    expect(received).toHaveTextContent("From Grouchy's Wing, sent turn 1, arrived turn 1.");
    expect(received).toHaveTextContent("“We hold Wavre.”");
    expect(received).toHaveTextContent("2 sightings, on their turns.");
    const show = within(received).getByRole("button", { name: "Show their 1 unit" });
    await user.click(show);
    expect(within(received).getByRole("button", { name: "Hide their units" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Send a report" }));
    const dialog = await screen.findByRole("dialog", { name: "Send a report" });
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Come to Ligny.");
    await user.click(within(dialog).getByRole("button", { name: "Send by courier" }));

    expect(
      await screen.findByText("Sent a report to Grouchy's Wing by courier."),
    ).toBeInTheDocument();
    expect(requests.at(-1)).toEqual({
      method: "POST",
      url: `/api/armies/${armyId}/reports`,
      body: {
        toArmyId: allyId,
        note: "Come to Ligny.",
      },
    });
  });

  it("keeps a report from the Umpire, with no courier", async () => {
    serveCommander(draft());
    server.use(
      http.get(`*/api/campaigns/${campaignId}/reports`, () =>
        HttpResponse.json([
          {
            id: "0192f5c1-0000-7000-8000-00000000f102",
            fromArmyId: null,
            fromUmpire: true,
            toArmyId: armyId,
            sentTurn: 1,
            arrivedTurn: 1,
            status: "Arrived",
            note: "Your allies are to the east.",
            snapshot: [
              {
                name: "IV Corps",
                type: "LineInfantry",
                q: 2,
                r: 0,
                latitude: 50.7,
                longitude: 4.5,
                points: 40,
                armyId: allyId,
              },
            ],
            sightingCount: 1,
          },
        ]),
      ),
    );
    await openMap();

    const received = await screen.findByRole("list", { name: "Reports received" });
    expect(received).toHaveTextContent("From the Umpire, turn 1.");
    expect(received).toHaveTextContent("“Your allies are to the east.”");
    expect(within(received).getByRole("button", { name: "Show the 1 unit" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Reports sent" })).not.toBeInTheDocument();
  });

  it("takes an order back", async () => {
    const requests = serveCommander(draft({ orders: [hold] }));
    const user = userEvent.setup();
    await openMap();

    expect(await screen.findByText("Holds")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo Imperial Guard's order" }));

    expect(await screen.findByText("Undid Imperial Guard's order.")).toBeInTheDocument();
    expect(requests.map((r) => r.method)).toEqual(["DELETE"]);
  });

  it("sends the commander's note to the Umpire when submitting", async () => {
    const requests = serveCommander(draft({ orders: [hold] }));
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Submit turn 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Submit this turn?" });
    await user.type(
      within(dialog).getByRole("textbox", { name: "Note for the Umpire" }),
      "  Low on shot.  ",
    );
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("Submitted Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([
      {
        method: "POST",
        url: `/api/army-turns/${turnId}/submit`,
        body: { note: "Low on shot." },
      },
    ]);
  });

  it("submits the turn after confirming", async () => {
    const requests = serveCommander(draft({ orders: [hold] }));
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Submit turn 1" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Submit" }),
    );

    expect(await screen.findByText("Submitted Armée du Nord's turn 1.")).toBeInTheDocument();
    expect(requests).toEqual([
      { method: "POST", url: `/api/army-turns/${turnId}/submit`, body: null },
    ]);
  });

  it("shows the Umpire's notes on a turn sent back", async () => {
    serveCommander(
      draft({
        orders: [hold],
        history: [
          {
            kind: "SentBack",
            at: "2026-09-03T12:00:00Z",
            byName: "Uma Umpire",
            note: "Too cautious.",
            unitNotes: [{ unitId, text: "Advance on the ridge." }],
          },
        ],
      }),
    );

    await openMap();

    expect(await screen.findByRole("status", { name: "Sent back" })).toHaveTextContent(
      "Uma Umpire sent this turn back: Too cautious.",
    );
    expect(screen.getByText("Umpire: Advance on the ridge.")).toBeInTheDocument();
  });

  it("shows the Umpire's note on approving the turn", async () => {
    serveCommander(
      draft({
        status: "Completed",
        orders: [hold],
        history: [
          { ...submittedEvent, note: null },
          { ...approvedEvent, note: "Well marched." },
        ],
      }),
    );

    await openMap();

    expect(await screen.findByRole("status", { name: "Approved" })).toHaveTextContent(
      "Uma Umpire approved this turn: Well marched.",
    );
  });

  it("shows the Umpire's note on approving the last turn, through the next", async () => {
    const lastTurn = draft({
      id: "last-turn",
      open: false,
      status: "Completed",
      orders: [hold],
      history: [
        { ...approvedEvent, note: "Well marched." },
        { ...approvedEvent, kind: "Reverted", note: null },
        { ...approvedEvent, note: "Hold the bridge at all costs." },
      ],
    });
    serveCommander(
      draft({ id: "next-turn", turn: 2, status: "Submitted", orders: [{ ...hold, turn: 2 }] }),
      secondTurn,
      [lastTurn],
    );

    await openMap();

    expect(await screen.findByRole("status", { name: "The Umpire on turn 1" })).toHaveTextContent(
      "Hold the bridge at all costs.",
    );
    expect(screen.queryByText(/Well marched/)).not.toBeInTheDocument();
  });

  it("shows nothing for an approval without a note", async () => {
    serveCommander(
      draft({ status: "Completed", orders: [hold], history: [{ ...approvedEvent, note: null }] }),
    );

    await openMap();

    expect(await screen.findByText(/^Approved: the next turn starts/)).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Approved" })).not.toBeInTheDocument();
  });

  it("changes nothing once submitted", async () => {
    serveCommander(draft({ status: "Submitted", orders: [hold] }));

    await openMap();

    expect(await screen.findByText("Submitted: the Umpire reviews it next.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Undo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit turn/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Imperial Guard" })).not.toBeInTheDocument();
  });

  it("marks an order the Umpire set", async () => {
    serveCommander(draft({ orders: [{ ...hold, byUmpire: true }] }));

    await openMap();

    expect(await screen.findByText("Holds · set by the Umpire")).toBeInTheDocument();
  });
});

describe("finding a town", () => {
  beforeEach(() => {
    eased.length = 0;
  });

  it("lists the game's towns and the area's places, and shows the chosen one's hex", async () => {
    serveCommander(draft());
    const searches: string[] = [];
    server.use(
      http.get(`*/api/campaigns/${campaignId}/grid`, () =>
        HttpResponse.json({
          cells: [
            {
              q: 0,
              r: -1,
              terrain: "Flat",
              forest: false,
              settlement: { ...noSettlement, size: "Town", name: "Plancenoit" },
              setByUmpire: true,
            },
          ],
          edges: [],
        } satisfies CampaignGridResponse),
      ),
      http.get(`*/api/campaigns/${campaignId}/map/towns`, ({ request }) => {
        searches.push(new URL(request.url).searchParams.get("search") ?? "");
        return HttpResponse.json([
          {
            name: "Plancenoit",
            description: "Plancenoit, Walloon Brabant, Belgium",
            q: 1,
            r: 0,
            longitude: 4.5,
            latitude: 50.68,
          },
        ] satisfies TownResult[]);
      }),
    );
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Find a town" }));
    await user.type(await screen.findByRole("combobox", { name: "Find a town" }), "planc");

    // The game's own town first, then the real world's; the API's search waits for the typing.
    expect(
      await screen.findByRole("option", {
        name: "Plancenoit, Walloon Brabant, Belgium",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Plancenoit, Hex (0, −1)",
      "Plancenoit, Walloon Brabant, Belgium",
    ]);
    expect(searches).toEqual(["planc"]);
    await expectNoAxeViolations(document.body);
    await user.click(screen.getByRole("option", { name: "Plancenoit, Hex (0, −1)" }));

    const dialog = await screen.findByRole("dialog", { name: /^Hex \(0, −1\)/ });
    expect(dialog).toHaveFocus();
    expect(eased).toHaveLength(1);
    expect(screen.queryByRole("combobox", { name: "Find a town" })).not.toBeInTheDocument();
  });

  it("says when nothing on the map has that name", async () => {
    serveCommander(draft());
    server.use(http.get(`*/api/campaigns/${campaignId}/map/towns`, () => HttpResponse.json([])));
    const user = userEvent.setup();
    await openMap();

    await user.click(await screen.findByRole("button", { name: "Find a town" }));
    await user.type(await screen.findByRole("combobox", { name: "Find a town" }), "Atlantis");

    expect(await screen.findByText("No town by that name on the map.")).toBeInTheDocument();
  });
});
