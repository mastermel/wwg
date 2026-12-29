import { ActionIcon, Alert, Box, Button, Grid, Group, Stack, Switch, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconAnchor,
  IconArrowBackUp,
  IconArrowMoveRight,
  IconCloudOff,
  IconHandStop,
  IconHistory,
  IconMap,
  IconMapPin,
  IconMaximize,
  IconMinimize,
  IconMountain,
  IconSettings,
  IconSwords,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMediaQuery } from "@mantine/hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { useListArmies } from "@/api/generated/endpoints/armies/armies";
import {
  useGetCampaign,
  useGetCampaignCalendar,
  useGetCampaignConcentration,
} from "@/api/generated/endpoints/campaigns/campaigns";
import {
  useGetCampaignGrid,
  useGetCampaignMap,
  useListHexDetails,
} from "@/api/generated/endpoints/maps/maps";
import { useGetMovementTable } from "@/api/generated/endpoints/turns/turns";
import {
  useListAttritionDue,
  useListMarches,
  useListPositions,
  useListTurns,
  usePlaceUnit,
} from "@/api/generated/endpoints/turns/turns";
import { useListCampaignUnits } from "@/api/generated/endpoints/army-units/army-units";
import {
  useListCouriers,
  useListReports,
} from "@/api/generated/endpoints/intelligence/intelligence";
import { useListSightings } from "@/api/generated/endpoints/sightings/sightings";
import { useGetScoreboard, useGetVictorySettings } from "@/api/generated/endpoints/victory/victory";
import {
  useGetSupply,
  useGetSupplySettings,
  useListDepots,
} from "@/api/generated/endpoints/supply/supply";
import type {
  ArmyTurnDetails,
  CampaignMapResponse,
  DepotResponse,
  MapBounds,
  MeResponse,
} from "@/api/generated/model";
import { useListMarkers } from "@/api/generated/endpoints/markers/markers";
import type { MarkerResponse } from "@/api/generated/model";
import { ConfirmModal } from "@/components/ConfirmModal";
import { AlliedSightingMarkers } from "@/features/maps/AlliedSightingMarkers";
import { HexMarkers } from "@/features/maps/HexMarkers";
import { MarkerFormModal } from "@/features/maps/MarkerFormModal";
import { MarkerPins } from "@/features/maps/MarkerPins";
import { MarkersPanel } from "@/features/maps/MarkersPanel";
import { markerTitleFor, placesOnTheMap, realPlaceIn } from "@/features/maps/markers";
import { useMarkers } from "@/features/maps/use-markers";
import { BackLink } from "@/components/BackLink";
import { EmptyState } from "@/components/EmptyState";
import { LinkButton } from "@/components/LinkButton";
import { Page } from "@/components/Page";
import { QueryState } from "@/components/QueryState";
import { Section } from "@/components/Section";
import { useSession } from "@/features/auth/session-context";
import { canManage } from "@/features/campaigns/campaign-access";
import { refreshCampaign } from "@/features/campaigns/campaign-cache";
import { ArmiesPanel } from "@/features/maps/ArmiesPanel";
import { DepotFormModal, type DepotDraft } from "@/features/maps/DepotFormModal";
import { CourierMarkers } from "@/features/maps/CourierMarkers";
import { DepotMarkers } from "@/features/maps/DepotMarkers";
import { DepotsPanel } from "@/features/maps/DepotsPanel";
import { describeSupply } from "@/features/maps/supply";
import { SupplyWarnings } from "@/features/maps/SupplyWarnings";
import { depotName, useDepots } from "@/features/maps/use-depots";
import { CampaignMap } from "@/features/maps/CampaignMap";
import {
  afterOrders,
  commanderWarnings,
  depotThreats,
  hexConcentration,
  hexWarnings,
} from "@/features/maps/contact";
import type { Point } from "@/features/maps/geo";
import { hexDistance, hexGrid, hexKey, hexName, type Hex } from "@/features/maps/hex-grid";
import {
  arrivalChoice,
  atDestinations,
  destinations,
  focusedMoves,
  ghostChoice,
} from "@/features/maps/move-focus";
import { sideBySide } from "@/features/maps/hex-halves";
import {
  classOf,
  pathTo,
  ratesFor,
  ratesOf,
  reach,
  shareOfTheWay,
  stackReach,
  stepCost,
} from "@/features/maps/movement";
import {
  movesAs,
  orderedGroups,
  type OrderedGroup,
  stackCanForceMarch,
  stackGroups,
  stackMoveCost,
  stackMovers,
} from "@/features/maps/stack-moves";
import { indexTerrain } from "@/features/maps/terrain";
import { canForceMarch, forceMarching, moveCost } from "@/features/maps/marches";
import { OrderActions, type BoatOptions } from "@/features/maps/OrderActions";
import { OrderOverlay, type PendingMove } from "@/features/maps/OrderOverlay";
import { PastTurnPanel } from "@/features/maps/PastTurnPanel";
import { hexes, withLivingOffTheLand } from "@/features/maps/orders";
import { ReviewPanel } from "@/features/maps/ReviewPanel";
import { SetupPanel } from "@/features/maps/SetupPanel";
import { TurnList } from "@/features/maps/TurnList";
import { HexDetailsList } from "@/features/maps/HexDetailsList";
import { MapLegend } from "@/features/maps/MapLegend";
import classes from "@/features/maps/MapPage.module.css";
import { describeHex, hoverLines } from "@/features/maps/hex-info";
import {
  aboardAfter,
  boatCount,
  boatsNeeded,
  buildsBoats,
  canBuildBoatsAt,
  canEmbark,
  freeBoatsFor,
  landingHexes,
  tiedBoats,
  usualBoatCapacity,
} from "@/features/maps/boats";
import { useGetBoatSettings } from "@/api/generated/endpoints/boats/boats";
import { useFullScreen } from "@/features/maps/use-full-screen";
import { HexInfoPopup } from "@/features/maps/HexInfoPopup";
import { SelectedHexLayer } from "@/features/maps/SelectedHexLayer";
import { CouriersPanel } from "@/features/maps/CouriersPanel";
import { HoldingFlags } from "@/features/maps/HoldingFlags";
import { ScoreboardPanel } from "@/features/maps/ScoreboardPanel";
import { IntelligencePanel } from "@/features/maps/IntelligencePanel";
import { SightingMarkers } from "@/features/maps/SightingMarkers";
import { SnapshotMarkers } from "@/features/maps/SnapshotMarkers";
import { sightedByTurn, sightingsFor, sightingsIn } from "@/features/maps/sightings";
import { SightingsPanel } from "@/features/maps/SightingsPanel";
import { HexWarningsLayer } from "@/features/maps/HexWarningsLayer";
import {
  gameMaxHexesAcross,
  hexesAcross,
  shownRealLayers,
  showsGameLayer,
  showsOtherMoves,
  showsTrails,
  showsMarkers,
  showsPieces,
  useHiddenLayers,
  type GameLayer,
} from "@/features/maps/map-layers";
import { MapLayersControl } from "@/features/maps/MapLayersControl";
import { TerrainLayer } from "@/features/maps/TerrainLayer";
import { TurnPanel } from "@/features/maps/TurnPanel";
import { TurnProgress } from "@/features/maps/TurnProgress";
import { standsOut, type PickedOut } from "@/features/maps/pick-out";
import { unitsIn, type PlacedUnit, type UnitStack } from "@/features/maps/stacks";
import { HexDrawer } from "@/features/maps/HexDrawer";
import { ShowHexContext } from "@/features/maps/show-hex";
import { TownSearch } from "@/features/maps/TownSearch";
import { UnitMarkers } from "@/features/maps/UnitMarkers";
import { useOpenTurns, useOrders } from "@/features/maps/use-orders";
import { useReview } from "@/features/maps/use-review";
import { travelTime, travelWords } from "@/features/maps/travel-time";
import { partAfter } from "@/features/campaigns/calendar";
import { hasStats } from "@/features/units/unit-types";
import { errorMessage } from "@/lib/errors";
import { useOnline } from "@/lib/use-online";

// The map is online only: nothing about it is saved for offline use.
const live = { query: { meta: { persist: false } } } as const;

/** The campaign's map, for every member (DESIGN.md §3.13). Online only. */
export function MapPage({ campaignId }: { campaignId: string }) {
  const campaign = useGetCampaign(campaignId);
  const map = useGetCampaignMap(campaignId, live);
  const { user } = useSession();
  const online = useOnline();
  const manager = campaign.data !== undefined && canManage(campaign.data, user);

  const settingsButton = (
    <LinkButton
      variant="default"
      leftSection={<IconSettings size={16} aria-hidden />}
      disabled={!online}
      renderLink={(props) => (
        <Link to="/campaigns/$id/map/settings" params={{ id: campaignId }} {...props} />
      )}
    >
      Map settings
    </LinkButton>
  );
  const terrainButton = (
    <LinkButton
      variant="default"
      leftSection={<IconMountain size={16} aria-hidden />}
      disabled={!online}
      renderLink={(props) => (
        <Link to="/campaigns/$id/map/terrain" params={{ id: campaignId }} {...props} />
      )}
    >
      Terrain
    </LinkButton>
  );
  const campaignPageButton = (
    <LinkButton
      leftSection={<IconSwords size={16} aria-hidden />}
      renderLink={(props) => <Link to="/campaigns/$id" params={{ id: campaignId }} {...props} />}
    >
      Campaign
    </LinkButton>
  );

  return (
    <Page
      wide
      title="Map"
      actions={
        manager && (
          <Group gap="xs">
            {campaignPageButton}
            {map.data?.bounds && terrainButton}
            {settingsButton}
          </Group>
        )
      }
      back={
        <BackLink
          renderLink={(props) => (
            <Link to="/campaigns/$id" params={{ id: campaignId }} {...props} />
          )}
        >
          {campaign.data?.name ?? "The campaign"}
        </BackLink>
      }
    >
      {!online ? (
        <Alert
          role="status"
          color="gray"
          icon={<IconCloudOff aria-hidden />}
          title="The map needs a connection"
        >
          It isn&apos;t saved on this device. It will load when you&apos;re back online.
        </Alert>
      ) : (
        <QueryState query={map}>
          {(settings) =>
            settings.bounds ? (
              <MapWorkspace
                campaignId={campaignId}
                settings={settings}
                bounds={settings.bounds}
                manager={manager}
                user={user}
              />
            ) : (
              <EmptyState icon={IconMap} title="No map yet" action={manager && settingsButton}>
                {manager
                  ? "Choose the campaign's area in the map settings."
                  : "The Umpire hasn't chosen the campaign's area yet."}
              </EmptyState>
            )
          }
        </QueryState>
      )}
    </Page>
  );
}

interface MapWorkspaceProps {
  campaignId: string;
  settings: CampaignMapResponse;
  bounds: MapBounds;
  manager: boolean;
  user: MeResponse | null;
}

/** The map with its units, and beside it what the viewer can do now. */
function MapWorkspace({ campaignId, settings, bounds, manager, user }: MapWorkspaceProps) {
  const queryClient = useQueryClient();
  const turns = useListTurns(campaignId, live);
  const units = useListCampaignUnits(campaignId, live);
  const armies = useListArmies(campaignId, live);
  const setup = turns.data?.stage === "Setup";
  // A past turn chosen from the turn list; null for now (the open turn).
  const [viewing, setViewing] = useState<number | null>(null);
  // The army the Umpire picked out on the map, if any; or a formation anyone picked out from its
  // heading beside the map (step 64). Picking one out lets the other go.
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [pickedOut, setPickedOut] = useState<PickedOut | null>(null);
  const highlightArmy = (armyId: string | null) => {
    setHighlighted(armyId);
    setPickedOut(null);
  };
  const pickOut = (formation: PickedOut | null) => {
    setPickedOut(formation);
    setHighlighted(null);
  };
  const standingOut = standsOut(pickedOut, manager ? highlighted : null);
  const past = !setup && viewing !== null && viewing !== turns.data?.openTurn ? viewing : null;
  // Once running, the open turn of every army the viewer can see: the Umpire's, all of them; a
  // commander's, their own.
  const myArmies = useMemo(
    () => (armies.data ?? []).filter((a) => user && a.commander?.userId === user.id),
    [armies.data, user],
  );
  const openTurns = useOpenTurns(
    turns.data?.stage === "Running" ? (manager ? (armies.data ?? []) : myArmies) : [],
  );
  // Once running, a turn shows as it was played (decision 0029): the units where they started
  // it, and its orders, whatever their army turn's status (turn 0 has none: it's the placements).
  const shownTurn = setup ? null : (past ?? turns.data?.openTurn ?? null);
  const shownOrders = useMemo(
    () =>
      shownTurn !== null && shownTurn > 0
        ? openTurns.flatMap(({ turns }) => turns.find((t) => t.turn === shownTurn)?.orders ?? [])
        : [],
    [shownTurn, openTurns],
  );
  // While setting up, the Umpire works on turn 0's placements; once running, where units were
  // after the turn before the one shown; otherwise, where units are now.
  const positionsOf =
    setup && manager
      ? { turn: 0 }
      : shownTurn !== null
        ? { turn: Math.max(shownTurn - 1, 0) }
        : undefined;
  const positions = useListPositions(campaignId, positionsOf, {
    query: { meta: { persist: false }, enabled: turns.data !== undefined },
  });
  const place = usePlaceUnit();
  const [placing, setPlacing] = useState<string | null>(null);
  const mapArea = useRef<HTMLDivElement>(null);
  // On a phone the setup list is under the map: once the banner is drawn, bring it and the map
  // back into view (below the header: the Stack's scroll margin).
  const [moving, setMoving] = useState<PlacedUnit | null>(null);
  const [target, setTarget] = useState<Hex | null>(null);
  // A hex out of reach, tapped while moving: how long getting there would take (decision 0056).
  const [estimating, setEstimating] = useState<Hex | null>(null);
  // The move being chosen is a force march (step 47): a hex a turn faster, by day.
  const [forceMarch, setForceMarch] = useState(false);
  // Landing a unit from its boats (step 51): the moving unit chooses where it lands.
  const [landing, setLanding] = useState(false);
  // Moving a hex's units together (step 66): all of them, `moving` the first.
  const [together, setTogether] = useState<readonly PlacedUnit[] | null>(null);
  // A hex's units whose orders are to be taken back together, once confirmed (step 66g).
  const [takingBack, setTakingBack] = useState<OrderedGroup | null>(null);
  useEffect(() => {
    if (placing || moving) mapArea.current?.scrollIntoView({ block: "start" });
  }, [placing, moving]);

  const everyUnit = useMemo(
    () =>
      (units.data ?? []).flatMap((unit) => {
        const army = armies.data?.find((a) => a.id === unit.armyId);
        return army ? [{ unit, army }] : [];
      }),
    [units.data, armies.data],
  );
  // Units placed during the turn shown (added later, decision 0029): not there at its start, so
  // where they were placed, without a ghost.
  const arrived = useMemo(
    () =>
      new Set(
        positions.data
          ? shownOrders
              .filter((o) => !positions.data.some((p) => p.unitId === o.unitId))
              .map((o) => o.unitId)
          : [],
      ),
    [positions.data, shownOrders],
  );
  const onMap = useMemo<PlacedUnit[]>(
    () =>
      [...(positions.data ?? []), ...shownOrders.filter((o) => arrived.has(o.unitId))].flatMap(
        (position) => {
          const known = everyUnit.find((u) => u.unit.id === position.unitId);
          return known
            ? [
                {
                  ...known,
                  hex: { q: position.q, r: position.r },
                  latitude: position.latitude,
                  longitude: position.longitude,
                  headingInto:
                    position.progress !== null && position.path.length > 0
                      ? { hex: position.path.at(-1) ?? position, progress: position.progress }
                      : undefined,
                  livesOffTheLand: position.livesOffTheLand,
                  // Worn down to 0 points it has lost its boats: they're free (decision 0022). A
                  // scout's or Commander's points are always 0 (decisions 0028, 0034): it keeps
                  // them.
                  boats:
                    known.unit.points === 0 && hasStats(known.unit.type)
                      ? []
                      : aboardAfter(position),
                },
              ]
            : [];
        },
      ),
    [positions.data, shownOrders, arrived, everyUnit],
  );
  // Boats tied to units (step 51) go with them: not drawn, listed or ordered on their own.
  const tied = useMemo(() => tiedBoats(onMap), [onMap]);
  const shownOnMap = useMemo(() => onMap.filter((p) => !tied.has(p.unit.id)), [onMap, tied]);
  const boatSettings = useGetBoatSettings(campaignId, live);
  const boatCapacity = boatSettings.data?.capacity ?? usualBoatCapacity;
  const placingUnit = everyUnit.find((u) => u.unit.id === placing);
  // Once running, the units added since the start that the Umpire hasn't placed yet: not where
  // the open turn starts. Placing one can't be undone, so it asks first (the hex chosen).
  const unplaced = useMemo(
    () =>
      !setup && manager && past === null && positions.data
        ? everyUnit.filter((u) => !positions.data.some((p) => p.unitId === u.unit.id))
        : [],
    [setup, manager, past, positions.data, everyUnit],
  );
  const [placingIn, setPlacingIn] = useState<Hex | null>(null);
  // Depots (step 48a): those the viewer may see, and the Umpire placing, moving or changing one.
  const depots = useListDepots(campaignId, live);
  const supplySettings = useGetSupplySettings(campaignId, live);
  // Supply (step 48): the viewer's armies' (the Umpire's, every army's), once running.
  const supply = useGetSupply(campaignId, {
    query: { meta: { persist: false }, enabled: turns.data?.stage === "Running" },
  });
  // Sightings (step 49b): the viewer's armies' (the Umpire's, every army's), every turn's.
  const sightings = useListSightings(campaignId, {
    query: { meta: { persist: false }, enabled: turns.data?.stage === "Running" },
  });
  const viewingTurn = past ?? turns.data?.openTurn ?? 0;
  const drawnSightings = useMemo(
    // The Umpire sees the units themselves; a commander, what was seen of them.
    () => (manager ? [] : sightingsFor(sightings.data ?? [], viewingTurn)),
    [manager, sightings.data, viewingTurn],
  );
  const sightedTurns = useMemo(() => sightedByTurn(sightings.data ?? []), [sightings.data]);
  // Intelligence between allies (step 49d): the viewer's reports, and the Umpire's couriers.
  const running = turns.data?.stage === "Running";
  const reports = useListReports(campaignId, {
    query: { meta: { persist: false }, enabled: running },
  });
  const couriers = useListCouriers(campaignId, {
    query: { meta: { persist: false }, enabled: running && manager },
  });
  const [shownReport, setShownReport] = useState<string | null>(null);
  // Couriers ride between Commanders in Chief (step 68): the armies with one.
  const chiefs = useMemo(
    () => new Set((units.data ?? []).filter((u) => u.isCommanderInChief).map((u) => u.armyId)),
    [units.data],
  );
  // Victory points (step 50): the totals, and the holders the viewer may know.
  const scoreboard = useGetScoreboard(campaignId, live);
  const victorySettings = useGetVictorySettings(campaignId, live);
  // The attrition the open turn's orders cost (decision 0050): the viewer's armies' units.
  const attrition = useListAttritionDue(campaignId, {
    query: { meta: { persist: false }, enabled: running },
  });
  const underAttrition = useMemo(
    () => new Set((attrition.data ?? []).map((d) => d.unitId)),
    [attrition.data],
  );
  const outOfSupply = useMemo(
    () =>
      new Set(
        (supply.data?.units ?? []).filter((s) => s.state === "Unsupplied").map((s) => s.unitId),
      ),
    [supply.data],
  );
  const depotChanges = useDepots(campaignId);
  const [placingDepot, setPlacingDepot] = useState<{
    draft: DepotDraft;
    depot?: DepotResponse;
  } | null>(null);
  const [depotForm, setDepotForm] = useState<DepotResponse | "new" | null>(null);
  const [removingDepot, setRemovingDepot] = useState<DepotResponse | null>(null);
  // The viewer's own markers (step 80, decision 0054): adding one to a hex, changing or removing one.
  const markers = useListMarkers(campaignId);
  const markerChanges = useMarkers(campaignId);
  const [markerForm, setMarkerForm] = useState<{
    hex: Hex;
    title: string;
    marker?: MarkerResponse;
  } | null>(null);
  const [removingMarker, setRemovingMarker] = useState<MarkerResponse | null>(null);
  const commanded = manager ? [] : openTurns;
  const orders = useOrders(campaignId);
  const review = useReview(campaignId);
  const openTurn = turns.data?.turns.find((t) => t.closedAt === null);
  const turnOf = (armyId: string) => openTurns.find((c) => c.army.id === armyId)?.turn;
  const grid = useMemo(() => hexGrid(bounds, settings.hexSize), [bounds, settings.hexSize]);
  // What the viewer shows on the map (its Layers panel): of what the campaign's settings show,
  // the real map's layers as they choose; the game map's too, once close enough to read it.
  const layers = useHiddenLayers(campaignId);
  // The map opens on the campaign's area: start from that, so a small area's game map is drawn
  // from the first frame (WebKit can miss layers first shown just after the map loads).
  const [zoomedIn, setZoomedIn] = useState(
    () => hexesAcross(bounds, settings.hexSize) <= gameMaxHexesAcross,
  );
  const shownSettings = useMemo(
    () => ({ ...settings, layers: shownRealLayers(settings.layers, layers.hidden) }),
    [settings, layers.hidden],
  );
  const showGame = (key: GameLayer) =>
    zoomedIn && showsGameLayer(settings.layers, layers.hidden, key);
  // The pieces over the maps (units, sightings, markers, orders), which a viewer can hide to see
  // the ground. The reach while choosing where to move stays: it's the choice being made.
  const pieces = showsPieces(layers.hidden);
  const terrain = useGetCampaignGrid(campaignId, live);
  const movementTable = useGetMovementTable(campaignId, live);
  const calendar = useGetCampaignCalendar(campaignId, live);
  const concentration = useGetCampaignConcentration(campaignId, {
    query: { meta: { persist: false } },
  });
  const costs = useMemo(
    () => ({ rates: ratesOf(movementTable.data), terrain: indexTerrain(terrain.data) }),
    [movementTable.data, terrain.data],
  );
  // While moving: the hexes the unit can reach this turn by the terrain and the campaign's
  // table, and (for the Umpire, who can go past that after a warning, closed steps too; decision
  // 0011) anywhere in the grid.
  // A unit on boats moves as boats do (step 51).
  const movingType = moving && (moving.boats?.length ?? 0) > 0 ? "Boat" : moving?.unit.type;
  const withinTurn = useMemo(() => {
    if (!moving || landing) return null;
    if (together) {
      const movers = stackMovers(together, costs.rates, openTurn?.part, calendar.data, forceMarch);
      return stackReach(grid, moving.hex, movers, costs);
    }
    if (!movingType) return null;
    // Faster or slower by the time of day, for some nations' infantry (step 45), and faster by
    // force march (step 47).
    const byDay = ratesFor(
      costs.rates,
      movingType,
      moving.unit.nation,
      openTurn?.part,
      calendar.data,
    );
    return reach(grid, moving.hex, movingType, {
      ...costs,
      rates: forceMarch ? forceMarching(byDay, movingType) : byDay,
      carried: moving.headingInto,
    });
  }, [
    grid,
    moving,
    together,
    movingType,
    landing,
    costs,
    openTurn?.part,
    calendar.data,
    forceMarch,
  ]);
  // The moving unit's forced marches, for what the move costs: its commander's and the Umpire's.
  const marches = useListMarches(moving?.army.id ?? "", {
    query: { meta: { persist: false }, enabled: moving !== null },
  });
  // On boats, moving is rest (decision 0022): it costs nothing more.
  const movingCost = together
    ? stackMoveCost(together, marches.data, forceMarch)
    : moving && (moving.boats?.length ?? 0) === 0
      ? moveCost(
          marches.data?.find((m) => m.unitId === moving.unit.id),
          forceMarch,
          moving.unit,
        )
      : null;
  const reachable = useMemo(
    () =>
      moving && movingType && manager && !landing
        ? together
          ? stackReach(
              grid,
              moving.hex,
              stackMovers(together, costs.rates, null, undefined, false),
              {
                ...costs,
                budget: Infinity,
              },
            )
          : reach(grid, moving.hex, movingType, { ...costs, budget: Infinity })
        : withinTurn,
    [grid, moving, together, movingType, manager, landing, withinTurn, costs],
  );
  // Where the shown turn's orders (as given, in the open turn) leave the units: the Umpire's
  // contact and concentration (step 46), depot threats and sightings.
  const afterTheOrders = useMemo(() => afterOrders(onMap, shownOrders), [onMap, shownOrders]);
  const warnings = useMemo(
    () =>
      !setup && concentration.data
        ? hexWarnings(afterTheOrders, concentration.data, costs.terrain)
        : [],
    [setup, concentration.data, afterTheOrders, costs.terrain],
  );
  // Depots with the other side's units in their hex: the Umpire captures or destroys them.
  const threats = useMemo(
    () =>
      manager && !setup ? depotThreats(afterTheOrders, depots.data ?? [], armies.data ?? []) : [],
    [manager, setup, afterTheOrders, depots.data, armies.data],
  );
  // What's in a hex (step 57): a click or tap on it (or on a unit's marker) opens its drawer, and
  // on a screen with a mouse, a label says what's in the hex it's over. Only while not placing or
  // moving.
  const hexDetails = useListHexDetails(campaignId, live);
  const canHover = useMediaQuery("(hover: hover) and (pointer: fine)");
  // The hex whose drawer is open, with a marker's stack if chosen by one (zoomed out, a stack can
  // take in the hexes around), and the unit shown of several; by id, so they follow the positions.
  const [chosen, setChosen] = useState<{ hex: Hex; stack?: readonly string[] } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<Hex | null>(null);
  // What a mouse over a unit's marker or a ghost previews (step 75c), as choosing it would: the
  // hex, and the stack where it takes in others; `over`, the hex the marker's in, which the
  // pointer must stay near (a marker restacked from under it never says the pointer left).
  const [previewed, setPreviewed] = useState<{
    hex: Hex;
    stack?: readonly string[];
    over: Hex;
  } | null>(null);
  const idle = !placingUnit && !placingDepot && !moving;
  const describeAt = useMemo(() => {
    const known = armies.data ?? [];
    return (hex: Hex) => ({
      info: describeHex(
        hex,
        costs.terrain,
        hexDetails.data ?? [],
        depots.data ?? [],
        known,
        scoreboard.data?.settlements,
        victorySettings.data?.mode,
      ),
      sightings: sightingsIn(hex, drawnSightings, known),
    });
  }, [
    costs.terrain,
    hexDetails.data,
    depots.data,
    armies.data,
    scoreboard.data,
    victorySettings.data,
    drawnSightings,
  ]);
  const hoveredHex = idle ? hovered : null;
  const hoverCard = useMemo(
    () => (hoveredHex ? describeAt(hoveredHex) : null),
    [hoveredHex, describeAt],
  );
  const chosenCard = useMemo(() => (chosen ? describeAt(chosen.hex) : null), [chosen, describeAt]);
  // The chosen hex's points against the concentration limits, of the units the viewer sees, where
  // the shown turn's orders leave them (as the warnings count them).
  const chosenConcentration = useMemo(() => {
    const counted =
      chosen && concentration.data
        ? hexConcentration(chosen.hex, afterTheOrders, concentration.data, costs.terrain)
        : null;
    return (
      counted && {
        counted,
        note: setup
          ? "Where the units are placed."
          : past !== null
            ? "Where the units ended up this turn."
            : "Where the units will be, by the orders as given.",
      }
    );
  }, [chosen, concentration.data, afterTheOrders, costs.terrain, setup, past]);
  const chosenUnits = useMemo(
    () =>
      !chosen
        ? []
        : chosen.stack
          ? shownOnMap.filter((p) => chosen.stack?.includes(p.unit.id))
          : unitsIn(chosen.hex, shownOnMap),
    [chosen, shownOnMap],
  );
  // Only while nothing's chosen: a chosen hex keeps its moves standing out wherever the mouse is.
  const previewing =
    idle && !chosen && previewed && hovered && hexDistance(hovered, previewed.over) <= 1
      ? previewed
      : null;
  const previewUnits = !previewing
    ? []
    : previewing.stack
      ? shownOnMap.filter((p) => previewing.stack?.includes(p.unit.id))
      : unitsIn(previewing.hex, shownOnMap);
  const hoverAt = (point: Point | null) => {
    const hex = point && idle ? grid.hexAt(point) : null;
    const inside = hex && grid.contains(hex) ? hex : null;
    setHovered((was) => (was && inside && hexKey(was) === hexKey(inside) ? was : inside));
  };
  const targetPath = target && reachable ? pathTo(reachable, target) : null;
  // Part of the way into it, when it takes more than a turn (the commander's moves only).
  const targetProgress = target && !manager ? withinTurn?.get(hexKey(target))?.progress : undefined;
  // The units being moved: the one, or a hex's together.
  const movingUnits = together ?? (moving ? [moving] : []);
  const movingIds = new Set(movingUnits.map((p) => p.unit.id));
  // Why the Umpire's move breaks the rules, if it crosses a closed step (for any of the units):
  // the first one's reason.
  const closedStep =
    moving && targetPath
      ? targetPath
          .flatMap((hex, i) =>
            movingUnits.map((placed) =>
              stepCost(
                costs.rates,
                costs.terrain,
                classOf(movesAs(placed)),
                i === 0 ? moving.hex : (targetPath[i - 1] ?? hex),
                hex,
              ),
            ),
          )
          .find((step) => step.closedBecause !== null)?.closedBecause
      : undefined;
  const pastTurn = target !== null && !withinTurn?.has(hexKey(target));
  // How many turns getting there takes (decision 0056): to a hex out of reach, or to the Umpire's
  // target past the turn. Moving every turn, each by its time of day.
  const estimateFor = estimating ?? (pastTurn ? target : null);
  const travel = useMemo(() => {
    if (!moving || !estimateFor) return null;
    const part = openTurn?.part;
    const travellers = (together ?? [moving]).map((placed) => {
      const type = movesAs(placed);
      return {
        type,
        carried: placed.headingInto,
        ratesOn: (turn: number) =>
          ratesFor(
            costs.rates,
            type,
            placed.unit.nation,
            part ? partAfter(part, turn) : part,
            calendar.data,
          ),
      };
    });
    return travelTime(grid, moving.hex, estimateFor, travellers, costs.terrain);
  }, [moving, together, estimateFor, openTurn?.part, costs, calendar.data, grid]);
  const travelling = travel && travelWords(travel);
  const lineOf = (from: Hex, path: readonly Hex[]) =>
    [from, ...path].map((hex): [number, number] => {
      const { longitude, latitude } = grid.centre(hex);
      return [longitude, latitude];
    });
  // The shown turn's moves (decision 0029), past or open, whatever their army turn's status.
  const allMoves: PendingMove[] = [
    ...shownOrders.flatMap((order) => {
      const placed = onMap.find((p) => p.unit.id === order.unitId);
      return placed &&
        order.kind === "Move" &&
        !arrived.has(order.unitId) &&
        !movingIds.has(placed.unit.id)
        ? [
            {
              placed,
              toHex: { q: order.q, r: order.r },
              to: order,
              // A move from before the grid has no path: a straight line.
              line: lineOf(
                placed.hex,
                order.path.length > 0 ? order.path : [{ q: order.q, r: order.r }],
              ),
            },
          ]
        : [];
    }),
    ...(moving && target && targetPath
      ? movingUnits.map((placed) => ({
          placed,
          toHex: target,
          to: grid.centre(target),
          line: lineOf(moving.hex, targetPath),
        }))
      : []),
  ];

  // A picked-out army's or formation's moves only; the rest would clutter it.
  const pickedMoves = standingOut ? allMoves.filter((m) => standingOut(m.placed)) : allMoves;
  // The chosen hex's moves stand out, or those a mouse previews, and where they go is outlined
  // (decision 0041); not while placing or moving, which draw their own.
  const focusUnits = idle ? (chosen ? chosenUnits : previewUnits) : [];
  const focusIds = focusUnits.length > 0 ? new Set(focusUnits.map((p) => p.unit.id)) : null;
  // Without trails (step 75e), units on their way are drawn where they're going, as units, but
  // those whose moves stand out and those being moved.
  const arrivals = showsTrails(layers.hidden)
    ? []
    : pickedMoves.filter(
        (m) => !movingIds.has(m.placed.unit.id) && !focusIds?.has(m.placed.unit.id),
      );
  const arriving = new Set(arrivals.map((m) => m.placed.unit.id));
  // The rest fade, or, for a viewer who'd rather (step 75d), go while a hex is chosen with moves.
  const chosenMoves =
    idle && chosen && !showsOtherMoves(layers.hidden) ? focusedMoves(pickedMoves, focusIds) : [];
  const moves = (chosenMoves.length > 0 ? chosenMoves : pickedMoves).filter(
    (m) => !arriving.has(m.placed.unit.id),
  );
  const markedUnits = arrivals.length > 0 ? atDestinations(shownOnMap, arrivals) : shownOnMap;
  // Where they're drawn: side by side in a hex with both units and ghosts (decision 0039).
  const drawn = sideBySide(pieces ? markedUnits : [], pieces ? moves : [], grid);
  const focused = focusedMoves(drawn.moves, focusIds);

  const movingName = together ? `all ${String(together.length)} units` : moving?.unit.name;
  const stopMoving = () => {
    setMoving(null);
    setTogether(null);
    setTarget(null);
    setEstimating(null);
    setForceMarch(false);
    setLanding(false);
  };
  // Where the landing unit can land: its hex, across a river side, or onto a lake's shore.
  const landingAt = useMemo(
    () => (moving && landing ? landingHexes(moving.hex, costs.terrain) : null),
    [moving, landing, costs.terrain],
  );
  const landAt = async (hex: Hex) => {
    const turn = moving && turnOf(moving.army.id);
    if (!moving || !turn) return;
    if (!landingAt?.some((h) => hexKey(h) === hexKey(hex))) {
      notifications.show({
        color: "red",
        message: `${moving.unit.name} lands in its hex, across a river side of it, or from a lake onto its shore.`,
      });
      return;
    }
    // Living off the land as its order says, if it lands again (the switch shows once it lands).
    const order = {
      kind: "Disembark",
      path: hexKey(hex) === hexKey(moving.hex) ? [] : [hex],
      livesOffTheLand: livingOffTheLand(moving),
    } as const;
    if (await orders.give(moving.army.id, turn.id, moving.unit, order)) stopMoving();
  };
  const chooseTarget = (point: Point) => {
    if (!moving) return;
    const hex = grid.hexAt(point);
    if (landing) {
      void landAt(hex);
      return;
    }
    if (grid.contains(hex) && hexKey(hex) !== hexKey(moving.hex) && !reachable?.has(hexKey(hex))) {
      // Out of reach this turn: how long it would take instead (decision 0056).
      setTarget(null);
      setEstimating(hex);
      return;
    }
    const problem = !grid.contains(hex)
      ? "That's outside the campaign's area."
      : hexKey(hex) === hexKey(moving.hex)
        ? together
          ? "They're there already: choose another hex, or Hold."
          : `${moving.unit.name} is there already: choose another hex, or Hold.`
        : null;
    if (problem) {
      notifications.show({ color: "red", message: problem });
    } else {
      setEstimating(null);
      setTarget(hex);
    }
  };
  // Whether a unit lives off the land this turn (step 48b): as its order says, or as it did.
  const livingOffTheLand = (placed: PlacedUnit) =>
    turnOf(placed.army.id)?.orders.find((o) => o.unitId === placed.unit.id)?.livesOffTheLand ??
    placed.livesOffTheLand ??
    false;
  const confirmMove = async () => {
    const turn = moving && turnOf(moving.army.id);
    if (!moving || !turn || !targetPath) return;
    if (together) {
      const order = { unitIds: together.map((p) => p.unit.id), path: targetPath, forceMarch };
      if (await orders.moveAll(moving.army.id, turn.id, order)) stopMoving();
      return;
    }
    const order = {
      kind: "Move",
      path: targetPath,
      forceMarch,
      livesOffTheLand: livingOffTheLand(moving),
    } as const;
    if (await orders.give(moving.army.id, turn.id, moving.unit, order)) stopMoving();
  };

  const placeAt = async (point: { longitude: number; latitude: number }) => {
    if (!placingUnit) return;
    const hex = grid.hexAt(point);
    if (!grid.contains(hex)) {
      notifications.show({ color: "red", message: "That's outside the campaign's area." });
      return;
    }
    if (setup) await placeIn(hex);
    else setPlacingIn(hex);
  };

  const placeIn = async (hex: Hex) => {
    if (!placingUnit) return;
    try {
      await place.mutateAsync({ id: placingUnit.unit.id, data: hex });
      notifications.show({ color: "green", message: `Placed ${placingUnit.unit.name}.` });
      setPlacing(null);
      setPlacingIn(null);
      await refreshCampaign(queryClient, campaignId);
    } catch (error) {
      notifications.show({
        color: "red",
        message: errorMessage(error, `${placingUnit.unit.name} couldn't be placed. Try again.`),
      });
      setPlacingIn(null);
    }
  };

  const placeDepot = async (point: Point) => {
    if (!placingDepot) return;
    const hex = grid.hexAt(point);
    if (!grid.contains(hex)) {
      notifications.show({ color: "red", message: "That's outside the campaign's area." });
      return;
    }
    const { draft, depot } = placingDepot;
    const data = { kind: draft.kind, name: draft.name || null, q: hex.q, r: hex.r };
    const saved = depot
      ? await depotChanges.update(depot, data)
      : await depotChanges.create(draft.armyId, data);
    if (saved) setPlacingDepot(null);
  };

  // What choosing a unit's marker opens: the hex of the stack's first unit, where the marker is;
  // the stack itself only when it takes in the hexes around.
  const stackChoice = (stack: UnitStack) => {
    // Units drawn where they're going (step 75e) choose as their ghosts would.
    const arrival = arrivalChoice(stack.units, arrivals);
    if (arrival) return arrival;
    const hex = stack.units[0]?.hex ?? grid.hexAt(stack);
    return {
      hex,
      stack: stack.units.some((p) => hexKey(p.hex) !== hexKey(hex)) ? stack.units : undefined,
    };
  };
  // A mouse previews what choosing a marker would (step 75c), while it's over it (`over`).
  const preview = (
    choice: { hex: Hex; stack?: readonly PlacedUnit[] } | null | undefined,
    over: Hex | undefined,
  ) => {
    setPreviewed(
      choice && over ? { hex: choice.hex, stack: choice.stack?.map((p) => p.unit.id), over } : null,
    );
  };
  const openHex = (hex: Hex, stack?: readonly PlacedUnit[], unit?: PlacedUnit) => {
    setChosen({ hex, stack: stack?.map((p) => p.unit.id) });
    setSelected(unit?.unit.id ?? null);
  };
  const closeDrawer = () => {
    setChosen(null);
    setSelected(null);
  };
  // A unit chosen from the turn panel: its hex's drawer, with focus in it, and the hex brought
  // into the middle of the map, in view.
  const [drawerFocus, setDrawerFocus] = useState(0);
  const chooseUnit = (placed: PlacedUnit) => {
    openHex(placed.hex, undefined, placed);
    setDrawerFocus((n) => n + 1);
    centreOn(placed.hex);
  };
  // A hex named in a panel (decision 0040): its drawer, with focus in it, and the hex centred.
  const showHex = (hex: Hex) => {
    openHex(hex);
    setDrawerFocus((n) => n + 1);
    centreOn(hex);
  };
  const mapRef = useRef<MapRef>(null);
  // A new marker's title: the hex's name in the game, else the real world's town in it (step 80).
  const addMarker = (hex: Hex) => {
    const map = mapRef.current;
    const title = markerTitleFor(hex, costs.terrain, () =>
      map ? realPlaceIn(placesOnTheMap(map.getMap()), hex, grid, settings.labelLanguage) : null,
    );
    setMarkerForm({ hex, title });
  };
  const editMarker = (marker: MarkerResponse) => {
    setMarkerForm({ hex: marker, title: marker.title, marker });
  };
  // The hex in the middle of the part of the map the drawer leaves (its left on a computer, its
  // top on a phone), zoomed in to the game map if the view is wider, with the map scrolled into
  // view. MapLibre skips the animation for those who prefer reduced motion.
  const centreOn = (hex: Hex) => {
    const map = mapRef.current;
    if (!map) return;
    const phone = window.matchMedia("(max-width: 48em)").matches;
    mapArea.current?.scrollIntoView({ block: phone ? "start" : "nearest", behavior: "instant" });
    const box = map.getContainer().getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    // The drawer's size (HexDrawer: Mantine's "sm", 23.75rem; a phone's, half the screen at most).
    const covered = phone
      ? Math.max(0, box.bottom - window.innerHeight / 2)
      : Math.max(0, 23.75 * rem - box.left);
    // Not when it would leave too little of the map to centre in.
    const offset: [number, number] = phone
      ? [0, covered < box.height - 80 ? -covered / 2 : 0]
      : [covered < box.width - 80 ? covered / 2 : 0, 0];
    const view = map.getBounds();
    const across = hexesAcross(
      {
        west: view.getWest(),
        south: view.getSouth(),
        east: view.getEast(),
        north: view.getNorth(),
      },
      settings.hexSize,
    );
    const { longitude, latitude } = grid.centre(hex);
    map.easeTo({
      center: [longitude, latitude],
      offset,
      zoom:
        across > gameMaxHexesAcross
          ? map.getZoom() + Math.log2(across / (gameMaxHexesAcross / 2))
          : undefined,
    });
  };
  // In the unit's drawer: boarding its army's free boats, landing from them, or building one.
  const boatOptions = (unit: PlacedUnit, turn: ArmyTurnDetails): BoatOptions => {
    const aboard = unit.boats?.length ?? 0;
    const free = freeBoatsFor(unit, onMap, turn.orders);
    const give = (kind: "Embark" | "BuildBoat", done: string) => {
      void orders
        .give(
          unit.army.id,
          turn.id,
          unit.unit,
          { kind, path: null, livesOffTheLand: kind === "BuildBoat" && livingOffTheLand(unit) },
          done,
        )
        .then((saved) => {
          if (saved) closeDrawer();
        });
    };
    return {
      aboard,
      embark:
        aboard === 0 && canEmbark(unit.unit.type) && free.length > 0
          ? { needed: boatsNeeded(unit.unit.points, boatCapacity), free: free.length }
          : undefined,
      canBuild:
        aboard === 0 && buildsBoats(unit.unit.type) && canBuildBoatsAt(unit.hex, costs.terrain),
      overloaded:
        manager && aboard > 0 && unit.unit.points > aboard * boatCapacity
          ? `${String(unit.unit.points)} points on ${boatCount(aboard)} of ${String(boatCapacity)}: more than they carry.`
          : undefined,
      onEmbark: () => {
        give("Embark", `${unit.unit.name} will embark.`);
      },
      onBuild: () => {
        give("BuildBoat", `${unit.unit.name} will build a boat.`);
      },
      onLand: () => {
        setForceMarch(false);
        setMoving(unit);
        setLanding(true);
        setTarget(null);
        closeDrawer();
      },
    };
  };
  // The drawer's actions for a hex's units together (step 66): each army's units in the chosen
  // hex (never a zoomed-out marker's others), two or more. Those without orders move or hold
  // together (units on boats hold beside units ashore, but move only with each other); those
  // with orders have them taken back together (66g).
  const inChosenHex = chosen && past === null && !setup ? unitsIn(chosen.hex, shownOnMap) : [];
  const freeGroups = stackGroups(inChosenHex, turnOf, manager);
  const withOrders = orderedGroups(inChosenHex, turnOf, manager);
  const stackArmies = [
    ...new Map([...freeGroups, ...withOrders].map((g) => [g.army.id, g.army])).values(),
  ];
  const stackActions = stackArmies.length > 0 && (
    <Stack gap="xs" align="flex-start">
      {stackArmies.map((army) => {
        const turn = turnOf(army.id);
        const free = freeGroups.find((g) => g.army.id === army.id);
        const ordered = withOrders.find((g) => g.army.id === army.id);
        // Every one of its units there (loose boats aside), or only some of them.
        const there = inChosenHex.filter(
          (p) => p.army.id === army.id && p.unit.type !== "Boat",
        ).length;
        const of = stackArmies.length > 1 ? ` of ${army.name}` : "";
        const which = free
          ? free.units.length === there
            ? `all ${String(there)}`
            : `the ${String(free.units.length)} without orders`
          : "";
        return (
          <Stack key={army.id} gap="xs" align="flex-start">
            <Group gap="xs">
              {free && !free.mixed && (
                <Button
                  variant="light"
                  leftSection={<IconArrowMoveRight size={16} aria-hidden />}
                  onClick={() => {
                    setLanding(false);
                    setForceMarch(false);
                    setTogether(free.units);
                    setMoving(free.units[0] ?? null);
                    setTarget(null);
                    closeDrawer();
                  }}
                >
                  {`Move ${which}${of}`}
                </Button>
              )}
              {free && (
                <Button
                  variant="light"
                  leftSection={<IconHandStop size={16} aria-hidden />}
                  disabled={!turn || orders.busy}
                  onClick={() => {
                    if (!turn) return;
                    void orders
                      .holdAll(
                        army.id,
                        turn.id,
                        free.units.map((p) => p.unit.id),
                      )
                      .then((saved) => {
                        if (saved) closeDrawer();
                      });
                  }}
                >
                  {`Hold ${which}${of}`}
                </Button>
              )}
              {ordered && (
                <Button
                  variant="light"
                  color="gray"
                  leftSection={<IconArrowBackUp size={16} aria-hidden />}
                  disabled={!turn || orders.busy}
                  onClick={() => {
                    setTakingBack(ordered);
                  }}
                >
                  {`Undo ${ordered.units.length === there ? "all " : "the "}${String(ordered.units.length)} orders${of}`}
                </Button>
              )}
            </Group>
            {free?.mixed && (
              <Text size="sm" c="dimmed">
                {stackArmies.length > 1 ? `${army.name}: units` : "Units"} on boats and units ashore
                move separately.
              </Text>
            )}
          </Stack>
        );
      })}
      {freeGroups.length > 0 && (
        <Text size="xs" c="dimmed">
          A move together goes at the slowest one&apos;s pace; each unit still has its own order.
        </Text>
      )}
    </Stack>
  );
  const takeBack = async () => {
    const turn = takingBack && turnOf(takingBack.army.id);
    if (!takingBack || !turn) return;
    const unitIds = takingBack.units.map((p) => p.unit.id);
    if (await orders.undoAll(takingBack.army.id, turn.id, unitIds)) {
      setTakingBack(null);
      closeDrawer();
    }
  };
  const view = (number: number) => {
    setViewing(number);
    stopMoving();
    setPlacing(null);
    closeDrawer();
  };

  const desktop = useMediaQuery("(min-width: 62em)");
  const fullScreen = useFullScreen(desktop);
  // Full screen is a computer's: a phone's map is most of the screen already.
  const full = fullScreen.full;
  // The map, with what's being placed or moved above it; on a computer, it can fill the screen.
  const mapColumn = (
    <Stack
      gap="sm"
      ref={mapArea}
      className={full ? classes.full : undefined}
      style={{ scrollMarginTop: "calc(var(--app-shell-header-height, 60px) + 0.5rem)" }}
    >
      {placingUnit && (
        <Alert role="status" color="navy" icon={<IconMapPin aria-hidden />}>
          <Group justify="space-between" gap="xs">
            <Text size="sm">
              Click the map where <strong>{placingUnit.unit.name}</strong> goes.
            </Text>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => {
                setPlacing(null);
              }}
            >
              Cancel
            </Button>
          </Group>
        </Alert>
      )}
      {placingDepot && (
        <Alert role="status" color="navy" icon={<IconMapPin aria-hidden />}>
          <Group justify="space-between" gap="xs">
            <Text size="sm">
              Click the map where <strong>{placingDepot.draft.name || "the depot"}</strong> goes.
            </Text>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => {
                setPlacingDepot(null);
              }}
            >
              Cancel
            </Button>
          </Group>
        </Alert>
      )}
      {past !== null && (
        <Alert role="status" color="gray" icon={<IconHistory aria-hidden />}>
          <Group justify="space-between" gap="xs">
            <Text size="sm">
              {past === 0
                ? "Showing where the Umpire placed the units."
                : `Showing turn ${String(past)}: where the units started it, and their moves.`}
            </Text>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => {
                setViewing(null);
              }}
            >
              Back to now
            </Button>
          </Group>
        </Alert>
      )}
      {moving && landing && (
        <Alert role="status" color="navy" icon={<IconAnchor aria-hidden />}>
          <Group justify="space-between" gap="xs">
            <Text size="sm">
              Tap a shaded hex for where <strong>{moving.unit.name}</strong> lands: its own, or
              across a river side.
            </Text>
            <Button size="compact-sm" variant="default" onClick={stopMoving}>
              Cancel
            </Button>
          </Group>
        </Alert>
      )}
      {moving && !landing && (
        <Alert role="status" color="navy" icon={<IconArrowMoveRight aria-hidden />}>
          <Group justify="space-between" gap="xs">
            <Stack gap={4}>
              <Text size="sm">
                {target && targetPath ? (
                  <>
                    {targetProgress === undefined ? (
                      <>
                        Move <strong>{movingName}</strong> {hexes(targetPath.length)} to here?
                      </>
                    ) : (
                      <>
                        Move <strong>{moving.unit.name}</strong>{" "}
                        {targetPath.length > 1 ? `${hexes(targetPath.length - 1)}, and ` : ""}
                        {shareOfTheWay(targetProgress)} of the way into here? It takes more than a
                        turn: it gets there next turn, going on.
                      </>
                    )}
                    {pastTurn &&
                      (together
                        ? closedStep
                          ? ` One of them can't go that way (${closedStep}), but you may take them there.`
                          : " That's further than one of them can go in a turn."
                        : closedStep
                          ? ` It can't go that way (${closedStep}), but you may take it there.`
                          : " That's further than it can go in a turn.")}
                    {pastTurn && travelling && ` Getting there takes ${travelling}.`}
                  </>
                ) : (
                  <>
                    {estimating &&
                      travel &&
                      (travelling ? (
                        <>
                          {together ? "They" : "It"} can&apos;t get there this turn: getting there
                          takes {travelling}.{" "}
                        </>
                      ) : (
                        <>{together ? "They" : "It"} can&apos;t get there: the way is closed. </>
                      ))}
                    Tap a shaded hex for where <strong>{movingName}</strong>{" "}
                    {together ? "move to, together" : "moves to"}.
                  </>
                )}
              </Text>
              {movingCost && (
                // What the move costs in attrition (decision 0050): a warning of its own.
                <Group gap={6} wrap="nowrap" align="flex-start">
                  <IconAlertTriangle
                    size={18}
                    color="var(--mantine-color-red-filled)"
                    style={{ flexShrink: 0 }}
                    aria-hidden
                  />
                  <Text size="sm" fw={600}>
                    {movingCost}
                  </Text>
                </Group>
              )}
            </Stack>
            {(together
              ? stackCanForceMarch(together, costs.rates, openTurn?.part)
              : canForceMarch(costs.rates, movingType ?? moving.unit.type, openTurn?.part)) && (
              <Switch
                size="sm"
                label="Force march (a hex further)"
                checked={forceMarch}
                onChange={(event) => {
                  setForceMarch(event.currentTarget.checked);
                  // The shaded hexes change: choose again.
                  setTarget(null);
                }}
              />
            )}
            <Group gap="xs">
              {target && (
                <Button size="compact-sm" loading={orders.busy} onClick={() => void confirmMove()}>
                  {pastTurn ? "Move anyway" : "Confirm"}
                </Button>
              )}
              <Button size="compact-sm" variant="default" onClick={stopMoving}>
                Cancel
              </Button>
            </Group>
          </Group>
        </Alert>
      )}
      {/* The map takes the rest of the screen, and at least enough to be useful. */}
      <Box className={classes.mapBox}>
        <Group gap="xs" pos="absolute" top={10} left={10} style={{ zIndex: 2 }}>
          <MapLayersControl
            campaign={settings.layers}
            layers={layers}
            zoomedIn={zoomedIn}
            warnings={manager || myArmies.length > 0}
            pieces
          />
          <TownSearch
            campaignId={campaignId}
            cells={terrain.data?.cells ?? []}
            onChoose={showHex}
          />
          {desktop &&
            (full ? (
              <Button
                variant="default"
                leftSection={<IconMinimize size={18} aria-hidden />}
                title="Or press Esc"
                onClick={fullScreen.exit}
              >
                Exit full screen
              </Button>
            ) : (
              <ActionIcon
                variant="default"
                size="lg"
                aria-label="Full screen"
                onClick={fullScreen.enter}
              >
                <IconMaximize size={18} aria-hidden />
              </ActionIcon>
            ))}
        </Group>
        <CampaignMap
          mapRef={mapRef}
          settings={shownSettings}
          grid={showGame("grid")}
          onHover={canHover ? hoverAt : undefined}
          onViewChange={(view) => {
            setZoomedIn(hexesAcross(view, settings.hexSize) <= gameMaxHexesAcross);
          }}
          bounds={bounds}
          cursor={placingUnit || placingDepot || moving ? "crosshair" : undefined}
          onMapClick={
            placingUnit
              ? (point) => void placeAt(point)
              : placingDepot
                ? (point) => void placeDepot(point)
                : moving
                  ? chooseTarget
                  : (point) => {
                      const hex = grid.hexAt(point);
                      if (grid.contains(hex)) openHex(hex);
                    }
          }
        >
          {/* Mounted from the start and hidden by zoom: added later, WebKit can miss them. */}
          {settings.layers.grid && terrain.data && (
            <TerrainLayer
              grid={grid}
              terrain={terrain.data}
              show={{
                terrain: showGame("terrain"),
                roads: showGame("roads"),
                rivers: showGame("rivers"),
                waterways: showGame("waterways"),
                towns: showGame("towns"),
                bridges: showGame("bridges"),
              }}
            />
          )}
          <HexWarningsLayer
            grid={grid}
            warnings={warnings}
            visible={pieces && showGame("warnings")}
          />
          <OrderOverlay
            moves={drawn.moves}
            focus={new Set(focused.map((m) => m.placed.unit.id))}
            grid={grid}
            onSelect={
              idle
                ? (ghostMoves) => {
                    const choice = ghostChoice(ghostMoves);
                    if (choice) openHex(choice.hex, choice.stack);
                  }
                : undefined
            }
            onHover={(ghostMoves) => {
              const choice = ghostMoves && ghostChoice(ghostMoves);
              preview(choice, ghostMoves?.at(0)?.toHex);
            }}
            reachable={
              landingAt
                ? landingAt.map((hex) => grid.corners(hex))
                : withinTurn
                  ? [...withinTurn.values()]
                      .filter(({ from }) => from !== null)
                      .map(({ hex }) => grid.corners(hex))
                  : undefined
            }
          />
          <SelectedHexLayer
            grid={grid}
            hex={idle ? (chosen?.hex ?? previewing?.hex ?? null) : estimating}
            destinations={destinations(focused, chosen?.hex ?? previewing?.hex ?? null)}
          />
          {pieces && <DepotMarkers depots={depots.data ?? []} armies={armies.data ?? []} />}
          {showsMarkers(layers.hidden) && <MarkerPins markers={markers.data ?? []} />}
          {pieces && showGame("towns") && (
            <HoldingFlags
              settlements={scoreboard.data?.settlements ?? []}
              armies={armies.data ?? []}
            />
          )}
          {pieces && (
            <>
              <SightingMarkers sightings={drawnSightings} armies={armies.data ?? []} />
              <AlliedSightingMarkers sightings={drawnSightings} armies={armies.data ?? []} />
              <SnapshotMarkers
                report={reports.data?.find((r) => r.id === shownReport)}
                armies={armies.data ?? []}
              />
            </>
          )}
          {hoveredHex && hoverCard && (
            <HexInfoPopup
              at={grid.centre(hoveredHex)}
              title={hoverCard.info.title}
              // With the pieces hidden, the ground alone.
              lines={hoverLines(
                hoverCard.info,
                pieces ? unitsIn(hoveredHex, shownOnMap) : [],
                pieces ? hoverCard.sightings : [],
              )}
              // Above the sighting's eye, which is above the hex's centre.
              offset={pieces && hoverCard.sightings.length > 0 ? 34 : 12}
            />
          )}
          <UnitMarkers
            units={drawn.units}
            outOfSupply={past === null ? outOfSupply : undefined}
            underAttrition={past === null ? underAttrition : undefined}
            highlight={standingOut}
            arriving={arriving}
            onSelect={(stack) => {
              // While placing, choosing a unit (or stack) puts the new one there too.
              if (placingUnit) {
                void placeAt({ longitude: stack.longitude, latitude: stack.latitude });
                return;
              }
              // While placing a depot, choosing a unit (or stack) puts it in that hex.
              if (placingDepot) {
                void placeDepot({ longitude: stack.longitude, latitude: stack.latitude });
                return;
              }
              // While moving, choosing a unit (or stack) moves there.
              if (moving) {
                chooseTarget({ longitude: stack.longitude, latitude: stack.latitude });
                return;
              }
              const choice = stackChoice(stack);
              openHex(choice.hex, choice.stack);
            }}
            onHover={(stack) => {
              const choice = stack && stackChoice(stack);
              // Over the marker's hex: where its units are drawn, not always the hex chosen.
              preview(choice, stack ? (stack.units[0]?.hex ?? grid.hexAt(stack)) : undefined);
            }}
          />
          {/* Over the units: a stack's count would cover it. */}
          {pieces && manager && past === null && (
            <CourierMarkers
              campaignId={campaignId}
              // Beside its hex's units, in their west half when ghosts share it.
              couriers={(couriers.data ?? []).map((courier) =>
                drawn.split.has(hexKey(courier))
                  ? { ...courier, ...grid.half(courier, "west") }
                  : courier,
              )}
              armies={armies.data ?? []}
            />
          )}
        </CampaignMap>
      </Box>
    </Stack>
  );
  // What the viewer does this turn: the Umpire's review, a commander's orders, a past turn.
  const turnPanel =
    turns.data &&
    (past !== null && turns.data.turns[past] ? (
      <PastTurnPanel
        turn={turns.data.turns[past]}
        armies={armies.data ?? []}
        armyTurns={openTurns}
        units={units.data ?? []}
        openTurn={turns.data.openTurn}
        warnings={warnings}
        warningsTitle={manager ? undefined : commanderWarnings}
        threats={threats}
        terrain={costs.terrain}
        onBack={() => {
          setViewing(null);
        }}
      />
    ) : setup && manager ? (
      <SetupPanel
        campaignId={campaignId}
        turns={turns.data}
        units={everyUnit.map((u) => ({
          ...u,
          placed: onMap.some((p) => p.unit.id === u.unit.id),
        }))}
        placing={placing}
        onPlace={setPlacing}
        pickedOut={pickedOut}
        onPickOut={pickOut}
      />
    ) : !setup && manager && openTurn ? (
      <ReviewPanel
        campaignId={campaignId}
        places={afterTheOrders}
        open={openTurn}
        problems={turns.data.startProblems}
        armyTurns={openTurns}
        units={units.data ?? []}
        review={review}
        warnings={warnings}
        threats={threats}
        terrain={costs.terrain}
        unplaced={unplaced}
        placing={placing}
        onPlace={setPlacing}
        armyUnits={everyUnit
          .filter((u) => !tied.has(u.unit.id))
          .map((u) => ({ ...u, placed: onMap.find((p) => p.unit.id === u.unit.id) }))}
        orders={orders}
        onChoose={chooseUnit}
        pickedOut={pickedOut}
        onPickOut={pickOut}
      />
    ) : !setup && commanded.length > 0 && openTurn ? (
      <TurnPanel
        open={openTurn}
        armies={armies.data ?? []}
        commanded={commanded}
        units={everyUnit
          .filter((u) => myArmies.some((a) => a.id === u.army.id) && !tied.has(u.unit.id))
          .map((u) => ({ ...u, placed: onMap.find((p) => p.unit.id === u.unit.id) }))}
        orders={orders}
        onChoose={chooseUnit}
        pickedOut={pickedOut}
        onPickOut={pickOut}
        warnings={warnings}
        terrain={costs.terrain}
      />
    ) : (
      <Section title={setup ? "Setting up" : `Turn ${String(turns.data.openTurn)}`}>
        <Text size="sm">
          {setup || !openTurn ? (
            "The Umpire is placing the armies. Your units appear here once the campaign starts."
          ) : (
            <TurnProgress turn={openTurn} armies={armies.data ?? []} />
          )}
        </Text>
      </Section>
    ));
  const otherPanels = (
    <>
      <HexDetailsList campaignId={campaignId} />
      {manager && (armies.data?.length ?? 0) > 0 && (
        <ArmiesPanel
          armies={armies.data ?? []}
          onMap={onMap.reduce(
            (counts, p) => counts.set(p.army.id, (counts.get(p.army.id) ?? 0) + 1),
            new Map<string, number>(),
          )}
          highlighted={highlighted}
          onHighlight={highlightArmy}
        />
      )}
      {turns.data?.stage === "Running" && past === null && (
        <SupplyWarnings
          supply={supply.data}
          units={units.data ?? []}
          depots={depots.data ?? []}
          armyIds={(manager ? (armies.data ?? []) : myArmies).map((a) => a.id)}
        />
      )}
      {running && !manager && myArmies.length > 0 && (
        <IntelligencePanel
          campaignId={campaignId}
          reports={reports.data ?? []}
          mine={myArmies}
          armies={armies.data ?? []}
          chiefs={chiefs}
          shown={shownReport}
          onShow={setShownReport}
        />
      )}
      <SightingsPanel
        sightings={sightings.data ?? []}
        armies={armies.data ?? []}
        turn={viewingTurn}
        manager={manager}
      />
      {manager && (
        <CouriersPanel
          campaignId={campaignId}
          couriers={couriers.data ?? []}
          armies={armies.data ?? []}
        />
      )}
      <DepotsPanel
        depots={depots.data ?? []}
        armies={armies.data ?? []}
        manager={manager}
        busy={depotChanges.busy}
        onAdd={() => {
          setDepotForm("new");
        }}
        onMove={(depot) => {
          setPlacingDepot({
            draft: { armyId: depot.armyId, kind: depot.kind, name: depot.name ?? "" },
            depot,
          });
          mapArea.current?.scrollIntoView({ block: "start" });
        }}
        onEdit={setDepotForm}
        onRemove={setRemovingDepot}
      />
      <MarkersPanel
        markers={markers.data ?? []}
        busy={markerChanges.busy}
        onEdit={editMarker}
        onRemove={setRemovingMarker}
      />
      <ScoreboardPanel scoreboard={scoreboard.data} armies={armies.data ?? []} />
    </>
  );
  const turnsList = turns.data && !setup && (
    <TurnList
      sighted={sightedTurns}
      turns={turns.data}
      viewing={past ?? turns.data.openTurn}
      onView={view}
      manager={manager}
      armyNames={new Map((armies.data ?? []).map((a) => [a.id, a.name]))}
    />
  );
  const legend = (
    <Section title="Legend">
      <MapLegend umpire={manager} warnings={manager || myArmies.length > 0} collapsible={desktop} />
    </Section>
  );
  const overlays = (
    <>
      {markerForm && (
        <MarkerFormModal
          title={markerForm.marker ? `Edit ${markerForm.marker.title}` : "Add a marker"}
          submitLabel={markerForm.marker ? "Save" : "Add marker"}
          hexName={hexName(markerForm.hex)}
          initial={{
            title: markerForm.title,
            description: markerForm.marker?.description ?? null,
          }}
          onSubmit={async (values) => {
            const data = { ...values, q: markerForm.hex.q, r: markerForm.hex.r };
            await (markerForm.marker
              ? markerChanges.update(markerForm.marker, data)
              : markerChanges.create(data));
          }}
          onClose={() => {
            setMarkerForm(null);
          }}
        />
      )}
      <ConfirmModal
        opened={removingMarker !== null}
        onClose={() => {
          setRemovingMarker(null);
        }}
        title={`Remove ${removingMarker?.title ?? "the marker"}?`}
        confirmLabel="Remove marker"
        loading={markerChanges.busy}
        onConfirm={() => {
          if (!removingMarker) return;
          void markerChanges.remove(removingMarker).then((removed) => {
            if (removed) setRemovingMarker(null);
          });
        }}
      >
        {removingMarker ? `${hexName(removingMarker)}. ` : ""}It can&apos;t be undone.
      </ConfirmModal>
      {depotForm && (
        <DepotFormModal
          title={depotForm === "new" ? "Add a depot" : `Edit ${depotName(depotForm)}`}
          submitLabel={depotForm === "new" ? "Place it on the map" : "Save"}
          armies={armies.data ?? []}
          chooseArmy={depotForm === "new"}
          initial={
            depotForm === "new"
              ? { armyId: armies.data?.[0]?.id ?? "", kind: "Main", name: "" }
              : { armyId: depotForm.armyId, kind: depotForm.kind, name: depotForm.name ?? "" }
          }
          onSubmit={(draft) => {
            if (depotForm === "new") {
              setDepotForm(null);
              setPlacingDepot({ draft });
              mapArea.current?.scrollIntoView({ block: "start" });
              return;
            }
            const data = {
              kind: draft.kind,
              name: draft.name || null,
              q: depotForm.q,
              r: depotForm.r,
            };
            void depotChanges.update(depotForm, data).then((saved) => {
              if (saved) setDepotForm(null);
            });
          }}
          onClose={() => {
            setDepotForm(null);
          }}
        />
      )}
      <ConfirmModal
        opened={removingDepot !== null}
        onClose={() => {
          setRemovingDepot(null);
        }}
        title={`Remove ${removingDepot ? depotName(removingDepot) : "the depot"}?`}
        confirmLabel="Remove depot"
        loading={depotChanges.busy}
        onConfirm={() => {
          if (!removingDepot) return;
          void depotChanges.remove(removingDepot).then((removed) => {
            if (removed) setRemovingDepot(null);
          });
        }}
      >
        It was captured, destroyed or given up: its army&apos;s units no longer draw supply from it.
      </ConfirmModal>
      <ConfirmModal
        opened={placingIn !== null}
        onClose={() => {
          setPlacingIn(null);
        }}
        title={`Place ${placingUnit?.unit.name ?? "the unit"} here?`}
        confirmLabel="Place unit"
        color="navy"
        loading={place.isPending}
        onConfirm={() => {
          if (placingIn) void placeIn(placingIn);
        }}
      >
        {placingIn ? `${hexName(placingIn)}. ` : ""}It joins its army where the open turn starts,
        and can&apos;t be moved again except by its orders.
      </ConfirmModal>
      <ConfirmModal
        opened={takingBack !== null}
        onClose={() => {
          setTakingBack(null);
        }}
        title={`Undo ${String(takingBack?.units.length ?? 0)} orders?`}
        confirmLabel="Undo orders"
        loading={orders.busy}
        onConfirm={() => void takeBack()}
      >
        {takingBack?.units.map((p) => p.unit.name).join(", ")} will have no orders this turn again,
        to be given afresh.
      </ConfirmModal>
      <HexDrawer
        hex={chosen && chosenCard ? { hex: chosen.hex, info: chosenCard.info } : null}
        units={chosenUnits}
        sightings={chosenCard?.sightings ?? []}
        concentration={chosenConcentration}
        selected={chosenUnits.find((p) => p.unit.id === selected) ?? null}
        onSelect={(unit) => {
          setSelected(unit?.unit.id ?? null);
        }}
        onClose={closeDrawer}
        focusRequest={drawerFocus}
        showsMarches={(unit) => manager || myArmies.some((a) => a.id === unit.army.id)}
        screeningOf={(unit) =>
          manager || myArmies.some((a) => a.id === unit.army.id)
            ? { canChange: past === null }
            : undefined
        }
        supplyOf={(unit) => {
          const found = supply.data?.units.find((s) => s.unitId === unit.unit.id);
          return found && past === null ? describeSupply(found, depots.data ?? []) : undefined;
        }}
        attritionOf={(unit) =>
          past === null && running && (manager || myArmies.some((a) => a.id === unit.army.id))
            ? {
                supply: supply.data?.units.find((s) => s.unitId === unit.unit.id),
                due: attrition.data?.find((d) => d.unitId === unit.unit.id),
              }
            : undefined
        }
        listActions={stackActions}
        markers={
          chosen && (
            <HexMarkers
              markers={(markers.data ?? []).filter((m) => hexKey(m) === hexKey(chosen.hex))}
              busy={markerChanges.busy}
              onAdd={() => {
                addMarker(chosen.hex);
              }}
              onEdit={editMarker}
              onRemove={setRemovingMarker}
            />
          )
        }
        actions={
          past !== null
            ? undefined
            : setup && manager
              ? (unit) => (
                  <Button
                    variant="light"
                    leftSection={<IconMapPin size={16} aria-hidden />}
                    onClick={() => {
                      setPlacing(unit.unit.id);
                      closeDrawer();
                    }}
                  >
                    Move on the map
                  </Button>
                )
              : (unit) => {
                  const turn = turnOf(unit.army.id);
                  return (
                    turn?.open && (
                      <OrderActions
                        placed={unit}
                        turn={turn}
                        // The Umpire can change a Submitted turn too (decision 0011).
                        editable={
                          turn.status === "Draft" || (manager && turn.status === "Submitted")
                        }
                        onUndo={() => {
                          void orders.undo(unit.army.id, turn.id, unit.unit).then((undone) => {
                            if (undone) closeDrawer();
                          });
                        }}
                        busy={orders.busy}
                        boats={boatOptions(unit, turn)}
                        offTheLand={
                          // Not on boats, unless landing from them, nor boarding them (step 51).
                          ((unit.boats?.length ?? 0) === 0 ||
                            turn.orders.find((o) => o.unitId === unit.unit.id)?.kind ===
                              "Disembark") &&
                          turn.orders.find((o) => o.unitId === unit.unit.id)?.kind !== "Embark" &&
                          supplySettings.data?.offTheLandNations.includes(unit.unit.nation)
                            ? {
                                on: livingOffTheLand(unit),
                                onChange: (on) => {
                                  // The order stays as it is, with or without living off the land.
                                  const given = turn.orders.find((o) => o.unitId === unit.unit.id);
                                  void orders.give(
                                    unit.army.id,
                                    turn.id,
                                    unit.unit,
                                    withLivingOffTheLand(given, on),
                                    on
                                      ? `${unit.unit.name} will live off the land.`
                                      : `${unit.unit.name} will draw on its supply.`,
                                  );
                                },
                              }
                            : undefined
                        }
                        onMove={() => {
                          // A move of its own: nothing carried over from another's.
                          setLanding(false);
                          setForceMarch(false);
                          setMoving(unit);
                          setTarget(null);
                          closeDrawer();
                        }}
                        onHold={() => {
                          void orders
                            .give(unit.army.id, turn.id, unit.unit, {
                              kind: "Hold",
                              path: null,
                              livesOffTheLand: livingOffTheLand(unit),
                            })
                            .then((saved) => {
                              if (saved) closeDrawer();
                            });
                        }}
                      />
                    )
                  );
                }
        }
      />
    </>
  );

  // On a computer: the map with the turn panel and legend beside it, and the rest in columns
  // beneath. On a phone or tablet: one column, the map first and the legend last.
  return (
    <ShowHexContext value={showHex}>
      {desktop ? (
        <>
          <Stack gap="xl">
            <Group align="flex-start" wrap="nowrap" gap="xl">
              <Box style={{ flex: 1, minWidth: 0 }}>{mapColumn}</Box>
              <Stack gap="xl" className={classes.side}>
                {turnPanel}
                {turnsList}
                {legend}
              </Stack>
            </Group>
            <div className={classes.panels}>{otherPanels}</div>
          </Stack>
          {overlays}
        </>
      ) : (
        <Grid gap="xl">
          <Grid.Col span={12}>{mapColumn}</Grid.Col>
          <Grid.Col span={12}>
            <Stack gap="xl">
              {turnPanel}
              {turnsList}
              {otherPanels}
              {legend}
            </Stack>
          </Grid.Col>
          {overlays}
        </Grid>
      )}
    </ShowHexContext>
  );
}
