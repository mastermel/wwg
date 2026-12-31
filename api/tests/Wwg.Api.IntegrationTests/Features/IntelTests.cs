using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Armies;
using Wwg.Api.Features.ArmyUnits;
using Wwg.Api.Features.Intelligence;
using Wwg.Api.Features.Maps;
using Wwg.Api.Features.Sightings;
using Wwg.Api.Features.Turns;
using Wwg.Api.IntegrationTests.Support;

namespace Wwg.Api.IntegrationTests.Features;

/// <summary>
/// Reports between allies, by courier (step 49c, decisions 0020 and 0033). The scenario's unit is
/// at (0, 0); an ally army of the same side, commanded by the scenario's Player, has a unit where
/// each test says, from the start. Unless a test says otherwise, each army's Commander in Chief is
/// in its unit's hex, and couriers ride at the rules' speed, as light cavalry.
/// </summary>
public sealed class IntelTests : ApiTest
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// Started, with the ally (and, if given, an enemy) placed; hexes of the size given. Each
    /// side's Commander in Chief is where given (by default, in its unit's hex), or there's none.
    /// Couriers ride at the speed given (by default, the rules': as light cavalry).
    /// </summary>
    private async Task<(CampaignScenario Scenario, Guid Ally)> StartedAsync(
        Hex allyAt,
        int hexSize = CampaignMap.DefaultHexSize,
        Hex? enemyAt = null,
        Hex? chiefAt = null,
        Hex? allyChiefAt = null,
        bool withChief = true,
        bool allyWithChief = true,
        double courierSpeed = CourierRules.RulesSpeed
    )
    {
        var scenario = await CreateCampaignScenarioAsync();
        using var speed = await SetSpeedAsync(scenario, courierSpeed);
        speed.EnsureSuccessStatusCode();
        await TurnSteps.SetCalendarAsync(scenario);
        await TurnSteps.SetAreaAsync(scenario, hexSize);
        using var placed = await TurnSteps.PlaceAsync(scenario, scenario.UnitId);
        if (withChief)
        {
            await ChiefAsync(scenario, scenario.ArmyId, "Marshal Ney", chiefAt ?? TurnSteps.Start);
        }
        var ally = await ArmyAsync(
            scenario,
            "Allies",
            scenario.SideId,
            scenario.PlayerMemberId,
            allyAt
        );
        if (allyWithChief)
        {
            await ChiefAsync(scenario, ally, "Marshal Grouchy", allyChiefAt ?? allyAt);
        }
        if (enemyAt is { } at)
        {
            await ArmyAsync(scenario, "Enemy", scenario.OtherSideId, null, at);
        }
        using var started = await TurnSteps.StartAsync(scenario);
        started.EnsureSuccessStatusCode();
        return (scenario, ally);
    }

    private static async Task<Guid> ArmyAsync(
        CampaignScenario scenario,
        string name,
        Guid side,
        Guid? commander,
        Hex at
    )
    {
        using var created = await scenario
            .As(Role.Umpire)
            .PostAsJsonAsync(
                new Uri($"/api/campaigns/{scenario.CampaignId}/armies", UriKind.Relative),
                new CreateArmyRequest(name, commander, side),
                Token
            );
        var army = (await created.Content.ReadAsAsync<ArmyResponse>())!.Id;
        var unit = await LibrarySteps.AddUnitAsync(scenario, $"{name} brigade", armyId: army);
        using var placed = await TurnSteps.PlaceAsync(scenario, unit, at);
        placed.EnsureSuccessStatusCode();
        return army;
    }

    /// <summary>A Commander unit for the army, placed, and made its Commander in Chief.</summary>
    private static async Task<Guid> ChiefAsync(
        CampaignScenario scenario,
        Guid army,
        string name,
        Hex at
    )
    {
        var unit = await LibrarySteps.AddUnitAsync(
            scenario,
            name,
            UnitType.Commander,
            armyId: army
        );
        using var placed = await TurnSteps.PlaceAsync(scenario, unit, at);
        placed.EnsureSuccessStatusCode();
        using var chosen = await ChooseChiefAsync(scenario, army, unit);
        chosen.EnsureSuccessStatusCode();
        return unit;
    }

    private static Task<HttpResponseMessage> ChooseChiefAsync(
        CampaignScenario scenario,
        Guid army,
        Guid? unit
    ) =>
        scenario
            .As(Role.Umpire)
            .PutAsJsonAsync(
                new Uri($"/api/armies/{army}/commander-in-chief", UriKind.Relative),
                new UpdateCommanderInChiefRequest(unit),
                Token
            );

    private static Task<HttpResponseMessage> SendAsync(
        CampaignScenario scenario,
        SendReportRequest request,
        Role role = Role.Commander
    ) =>
        scenario
            .As(role)
            .PostAsJsonAsync(
                new Uri($"/api/armies/{scenario.ArmyId}/reports", UriKind.Relative),
                request,
                Token
            );

    private static SendReportRequest Everything(Guid ally) =>
        new(ally, "Hold the bridge at Wavre.");

    /// <summary>
    /// Has the report sent carry every sighting the army has received so far, as reports could
    /// before decision 0037: one may still be on its way.
    /// </summary>
    private async Task CarrySightingsAsync(HttpResponseMessage sent, Guid army)
    {
        var id = await SentIdAsync(sent);
        await WithDbAsync(async db =>
        {
            var report = await db.IntelReports.SingleAsync(r => r.Id == id, Token);
            report.SightingIds = await db
                .Sightings.Where(s => s.ObservingArmyId == army)
                .Select(s => s.Id)
                .ToListAsync(Token);
            return await db.SaveChangesAsync(Token);
        });
    }

    /// <summary>Every army holds and is approved (the Umpire submitting for those with none), and the next turn starts.</summary>
    private static async Task NextTurnAsync(CampaignScenario scenario)
    {
        var umpire = scenario.As(Role.Umpire);
        var armies = await umpire.GetAsAsync<List<ArmySummary>>(
            $"/api/campaigns/{scenario.CampaignId}/armies"
        );
        var units = await umpire.GetAsAsync<List<ArmyUnitResponse>>(
            $"/api/campaigns/{scenario.CampaignId}/units"
        );
        foreach (var army in armies!)
        {
            var turn = (
                await umpire.GetAsAsync<List<ArmyTurnDetails>>($"/api/armies/{army.Id}/turns")
            )!.Single(t => t.Open);
            foreach (var unit in units!.Where(u => u.ArmyId == army.Id))
            {
                using var held = await TurnSteps.OrderAsync(
                    scenario,
                    turn.Id,
                    TurnSteps.Hold,
                    unit.Id,
                    Role.Umpire
                );
                held.EnsureSuccessStatusCode();
            }
            using var submitted = await TurnSteps.ActAsync(
                scenario,
                turn.Id,
                "submit",
                Role.Umpire
            );
            using var approved = await TurnSteps.ActAsync(
                scenario,
                turn.Id,
                "approve",
                Role.Umpire
            );
            approved.EnsureSuccessStatusCode();
        }
        using var next = await TurnSteps.StartNextTurnAsync(scenario, request: new([], []));
        next.EnsureSuccessStatusCode();
    }

    private static async Task<List<ReportResponse>> ReportsAsync(
        CampaignScenario scenario,
        Role role
    ) =>
        (
            await scenario
                .As(role)
                .GetAsAsync<List<ReportResponse>>($"/api/campaigns/{scenario.CampaignId}/reports")
        )!;

    private static async Task<List<CourierResponse>> CouriersAsync(CampaignScenario scenario) =>
        (
            await scenario
                .As(Role.Umpire)
                .GetAsAsync<List<CourierResponse>>($"/api/campaigns/{scenario.CampaignId}/couriers")
        )!;

    [Fact]
    public async Task SendReport_ToAnAllyCloseBy_ArrivesAsTheNextTurnStarts()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;

        using var sent = await SendAsync(scenario, Everything(ally));
        sent.EnsureSuccessStatusCode();
        var before = await ReportsAsync(scenario, Role.Player);
        await NextTurnAsync(scenario);
        var received = Assert.Single(await ReportsAsync(scenario, Role.Player));

        Assert.Empty(before);
        Assert.Equal(
            (1, 2, CourierStatus.Arrived),
            (received.SentTurn, received.ArrivedTurn, received.Status)
        );
        Assert.Equal(("Hold the bridge at Wavre.", 0), (received.Note, received.SightingCount));
        Assert.Null(received.Snapshot);
    }

    [Fact]
    public async Task StartNextTurn_AReportArriving_IsInTheAllysTurnEmail_WithItsMessage()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        sent.EnsureSuccessStatusCode();

        await NextTurnAsync(scenario);

        var email = await Emails.WaitForEmailToAsync("player@example.com", "turn 2 has started");
        Assert.Contains("Reports from allies", email.TextBody, StringComparison.Ordinal);
        Assert.Contains("From First Corps\n", email.TextBody, StringComparison.Ordinal);
        Assert.Contains("> Hold the bridge at Wavre.", email.TextBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task SendReport_ARiverBridgedFarOff_TheCourierRidesRoundByTheBridge()
    {
        // 1 km hexes: the river runs the area's whole height, between column 0 and column 1,
        // bridged only 10 hexes north, well beyond the courier and its ally.
        var (scenario, ally) = await StartedAsync(new Hex(6, 0), hexSize: 1000);
        using var _ = scenario;
        await RiverAsync(scenario, bridgedAt: -10);
        using var sent = await SendAsync(scenario, Everything(ally));
        sent.EnsureSuccessStatusCode();

        for (var turn = 0; turn < 8; turn++)
        {
            await NextTurnAsync(scenario);
        }

        Assert.Single(await ReportsAsync(scenario, Role.Player));
    }

    /// <summary>A river between column 0 and column 1, as far as the grid runs, bridged once.</summary>
    private static async Task RiverAsync(CampaignScenario scenario, int bridgedAt)
    {
        for (var r = -20; r <= 20; r++)
        {
            var river = new UpdateHexEdgeRequest(
                RoadQuality.None,
                true,
                r == bridgedAt,
                Waterway.None
            );
            foreach (var side in new[] { "NE", "SE" })
            {
                // Outside the grid is refused: the river runs as far as the grid does.
                using var edge = await scenario
                    .As(Role.Umpire)
                    .PutAsJsonAsync(
                        new Uri(
                            $"/api/campaigns/{scenario.CampaignId}/grid/edges/0/{r}/{side}",
                            UriKind.Relative
                        ),
                        river,
                        Token
                    );
            }
        }
    }

    [Fact]
    public async Task SendReport_ToAnAllyFarOff_RidesATurnAtATime()
    {
        // 1 km hexes: the ally 9 hexes away, more than two turns' ride for light cavalry (4 a turn).
        var (scenario, ally) = await StartedAsync(new Hex(9, -4), hexSize: 1000);
        using var _ = scenario;

        using var sent = await SendAsync(scenario, Everything(ally));
        var setOut = Assert.Single(await CouriersAsync(scenario));
        await NextTurnAsync(scenario);
        var riding = Assert.Single(await CouriersAsync(scenario));

        Assert.Equal((0, 0, false), (setOut.Q, setOut.R, setOut.ArrivesNext));
        Assert.Equal(5, new Hex(riding.Q, riding.R).Distance(new Hex(9, -4)));
        Assert.Empty(await ReportsAsync(scenario, Role.Player));
    }

    [Fact]
    public async Task SendReport_CouriersHalfAsFastAgain_RideSixHexesATurn()
    {
        // 1 km hexes: the ally 13 hexes away, more than two turns' ride at 6 a turn.
        var (scenario, ally) = await StartedAsync(
            new Hex(13, -6),
            hexSize: 1000,
            courierSpeed: 1.5
        );
        using var _ = scenario;

        using var sent = await SendAsync(scenario, Everything(ally));
        await NextTurnAsync(scenario);
        var riding = Assert.Single(await CouriersAsync(scenario));

        Assert.Equal(7, new Hex(riding.Q, riding.R).Distance(new Hex(13, -6)));
        Assert.Empty(await ReportsAsync(scenario, Role.Player));
    }

    [Fact]
    public async Task UpdateCourierSettings_ACourierOnItsWay_RidesAtTheNewSpeed()
    {
        // 1 km hexes: the ally 9 hexes away; at twice light cavalry's speed, 8 a turn.
        var (scenario, ally) = await StartedAsync(new Hex(9, -4), hexSize: 1000);
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        sent.EnsureSuccessStatusCode();

        using var faster = await SetSpeedAsync(scenario, 2);
        faster.EnsureSuccessStatusCode();
        await NextTurnAsync(scenario);

        var arrived = Assert.Single(await CouriersAsync(scenario));
        Assert.Equal(CourierStatus.Arrived, arrived.Status);
        Assert.Single(await ReportsAsync(scenario, Role.Player));
    }

    [Fact]
    public async Task ListCouriers_FasterCouriers_HaveFewerTurnsToRide()
    {
        // 1 km hexes: the ally 13 hexes away, a little over 3 turns' ride as light cavalry.
        var (scenario, ally) = await StartedAsync(new Hex(13, -6), hexSize: 1000);
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        var before = Assert.Single(await CouriersAsync(scenario)).TurnsToRide!.Value;

        using var faster = await SetSpeedAsync(scenario, 2);
        faster.EnsureSuccessStatusCode();

        var after = Assert.Single(await CouriersAsync(scenario)).TurnsToRide!.Value;
        Assert.Equal(before / 2, after, 6);
    }

    [Fact]
    public async Task GetCourierSettings_ANewCampaign_RidesHalfAsFastAgainAsLightCavalry()
    {
        using var scenario = await CreateCampaignScenarioAsync();

        var settings = await scenario
            .As(Role.Commander)
            .GetAsAsync<CourierSettingsResponse>(
                $"/api/campaigns/{scenario.CampaignId}/courier-settings"
            );

        Assert.Equal(1.5, settings!.Speed);
    }

    [Fact]
    public async Task UpdateCourierSettings_NoSpeed_IsAValidationError()
    {
        using var scenario = await CreateCampaignScenarioAsync();

        using var set = await SetSpeedAsync(scenario, 0);

        await set.AssertValidationProblemAsync("speed");
    }

    [Theory]
    [InlineData(Role.Admin, HttpStatusCode.OK)]
    [InlineData(Role.Umpire, HttpStatusCode.OK)]
    [InlineData(Role.Commander, HttpStatusCode.Forbidden)]
    [InlineData(Role.NonMember, HttpStatusCode.NotFound)]
    public async Task UpdateCourierSettings_ByRole_TheUmpire(Role role, HttpStatusCode expected)
    {
        using var scenario = await CreateCampaignScenarioAsync();

        using var set = await SetSpeedAsync(scenario, 2, role);

        Assert.Equal(expected, set.StatusCode);
    }

    private static Task<HttpResponseMessage> SetSpeedAsync(
        CampaignScenario scenario,
        double speed,
        Role role = Role.Umpire
    ) =>
        scenario
            .As(role)
            .PutAsJsonAsync(
                new Uri($"/api/campaigns/{scenario.CampaignId}/courier-settings", UriKind.Relative),
                new UpdateCourierSettingsRequest(speed),
                Token
            );

    [Fact]
    public async Task SendReport_ChiefsApartFromTheirArmies_RidesFromOneChiefToTheOther()
    {
        // 1 km hexes: the ally's unit next to ours, but the Commanders in Chief 9 hexes apart,
        // more than two turns' ride for light cavalry (4 a turn).
        var (scenario, ally) = await StartedAsync(
            new Hex(1, 0),
            hexSize: 1000,
            chiefAt: new Hex(-3, 0),
            allyChiefAt: new Hex(6, 0)
        );
        using var _ = scenario;

        using var sent = await SendAsync(scenario, Everything(ally));
        var setOut = Assert.Single(await CouriersAsync(scenario));
        await NextTurnAsync(scenario);
        var riding = Assert.Single(await CouriersAsync(scenario));

        Assert.Equal((-3, 0, false), (setOut.Q, setOut.R, setOut.ArrivesNext));
        Assert.Equal(5, new Hex(riding.Q, riding.R).Distance(new Hex(6, 0)));
    }

    [Fact]
    public async Task SendReport_WithoutOurCommanderInChief_IsAConflict()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0), withChief: false);
        using var _ = scenario;

        using var sent = await SendAsync(scenario, Everything(ally));

        await sent.AssertProblemAsync(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task SendReport_WithoutTheAllysCommanderInChief_IsAConflict()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0), allyWithChief: false);
        using var _ = scenario;

        using var sent = await SendAsync(scenario, Everything(ally));

        await sent.AssertProblemAsync(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task StartNextTurn_TheAllysCommanderInChiefGone_TheCourierWaits()
    {
        var (scenario, ally) = await StartedAsync(new Hex(9, -4), hexSize: 1000);
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        sent.EnsureSuccessStatusCode();
        using var cleared = await ChooseChiefAsync(scenario, ally, null);
        cleared.EnsureSuccessStatusCode();

        await NextTurnAsync(scenario);

        var waiting = Assert.Single(await CouriersAsync(scenario));
        Assert.Equal(
            (0, 0, CourierWaiting.NoCommanderInChief),
            (waiting.Q, waiting.R, waiting.Waiting)
        );
    }

    [Fact]
    public async Task StartNextTurn_CloseByButTheAllysCommanderInChiefGone_ItDoesntArrive()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        sent.EnsureSuccessStatusCode();
        using var cleared = await ChooseChiefAsync(scenario, ally, null);
        cleared.EnsureSuccessStatusCode();

        await NextTurnAsync(scenario);

        Assert.Empty(await ReportsAsync(scenario, Role.Player));
        Assert.Single(await CouriersAsync(scenario));
    }

    [Fact]
    public async Task StartNextTurn_AReportCarryingSightings_TheyBecomeTheAllysOnArrival()
    {
        var (scenario, ally) = await StartedAsync(new Hex(-1, 0), enemyAt: new Hex(1, 0));
        using var _ = scenario;
        var umpire = scenario.As(Role.Umpire);
        // Turn 2 starts with the scenario's army seeing the enemy next to it.
        var armies = await umpire.GetAsAsync<List<ArmySummary>>(
            $"/api/campaigns/{scenario.CampaignId}/armies"
        );
        await NextTurnWithSightingAsync(scenario, armies!);
        using var sent = await SendAsync(scenario, Everything(ally));
        await CarrySightingsAsync(sent, scenario.ArmyId);
        await NextTurnAsync(scenario);

        var theirs = await umpire.GetAsAsync<List<SightingResponse>>(
            $"/api/campaigns/{scenario.CampaignId}/sightings"
        );
        var shared = Assert.Single(theirs!, s => s.ObservingArmyId == ally);

        Assert.Equal((2, scenario.ArmyId), (shared.Turn, shared.SharedByArmyId));
    }

    [Fact]
    public async Task StartNextTurn_AReportCarryingASightingInPassing_TheAllysIsInPassingToo()
    {
        var (scenario, ally) = await StartedAsync(new Hex(-1, 0), enemyAt: new Hex(1, 0));
        using var _ = scenario;
        var umpire = scenario.As(Role.Umpire);
        var armies = await umpire.GetAsAsync<List<ArmySummary>>(
            $"/api/campaigns/{scenario.CampaignId}/armies"
        );
        await NextTurnWithSightingAsync(scenario, armies!);
        // Seen passing (decision 0057), as the march the scenario lacks would have given it.
        await WithDbAsync(db =>
            db.Sightings.Where(s => s.ObservingArmyId == scenario.ArmyId)
                .ExecuteUpdateAsync(u => u.SetProperty(s => s.Passing, true), Token)
        );
        using var sent = await SendAsync(scenario, Everything(ally));
        await CarrySightingsAsync(sent, scenario.ArmyId);
        await NextTurnAsync(scenario);

        var theirs = await umpire.GetAsAsync<List<SightingResponse>>(
            $"/api/campaigns/{scenario.CampaignId}/sightings"
        );

        Assert.True(Assert.Single(theirs!, s => s.ObservingArmyId == ally).Passing);
    }

    [Fact]
    public async Task StartNextTurn_SightingsCarriedBackByTheAlly_ArentHandedBackToTheirFirstObserver()
    {
        var (scenario, ally) = await StartedAsync(new Hex(-1, 0), enemyAt: new Hex(1, 0));
        using var _ = scenario;
        var umpire = scenario.As(Role.Umpire);
        var armies = await umpire.GetAsAsync<List<ArmySummary>>(
            $"/api/campaigns/{scenario.CampaignId}/armies"
        );
        await NextTurnWithSightingAsync(scenario, armies!);
        using var sent = await SendAsync(scenario, Everything(ally));
        sent.EnsureSuccessStatusCode();
        await CarrySightingsAsync(sent, scenario.ArmyId);
        await NextTurnAsync(scenario);

        // The ally sends everything it has back, the shared sighting among it.
        using var back = await scenario
            .As(Role.Player)
            .PostAsJsonAsync(
                new Uri($"/api/armies/{ally}/reports", UriKind.Relative),
                Everything(scenario.ArmyId),
                Token
            );
        back.EnsureSuccessStatusCode();
        await CarrySightingsAsync(back, ally);
        await NextTurnAsync(scenario);

        var sightings = await umpire.GetAsAsync<List<SightingResponse>>(
            $"/api/campaigns/{scenario.CampaignId}/sightings"
        );
        Assert.Single(sightings!, s => s.ObservingArmyId == scenario.ArmyId);
    }

    private static async Task NextTurnWithSightingAsync(
        CampaignScenario scenario,
        List<ArmySummary> armies
    )
    {
        var umpire = scenario.As(Role.Umpire);
        var units = await umpire.GetAsAsync<List<ArmyUnitResponse>>(
            $"/api/campaigns/{scenario.CampaignId}/units"
        );
        foreach (var army in armies)
        {
            var turn = (
                await umpire.GetAsAsync<List<ArmyTurnDetails>>($"/api/armies/{army.Id}/turns")
            )!.Single(t => t.Open);
            foreach (var unit in units!.Where(u => u.ArmyId == army.Id))
            {
                using var held = await TurnSteps.OrderAsync(
                    scenario,
                    turn.Id,
                    TurnSteps.Hold,
                    unit.Id,
                    Role.Umpire
                );
            }
            using var submitted = await TurnSteps.ActAsync(
                scenario,
                turn.Id,
                "submit",
                Role.Umpire
            );
            using var approved = await TurnSteps.ActAsync(
                scenario,
                turn.Id,
                "approve",
                Role.Umpire
            );
        }
        using var next = await TurnSteps.StartNextTurnAsync(
            scenario,
            request: new(
                [],
                [
                    new SightingRequest(
                        scenario.ArmyId,
                        1,
                        0,
                        true,
                        true,
                        true,
                        SightingStrength.Hidden
                    ),
                ]
            )
        );
        next.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task SendReport_ToTheOtherSide_IsAValidationError()
    {
        var (scenario, _) = await StartedAsync(new Hex(1, 0), enemyAt: new Hex(-1, 0));
        using var __ = scenario;
        var armies = await scenario
            .As(Role.Umpire)
            .GetAsAsync<List<ArmySummary>>($"/api/campaigns/{scenario.CampaignId}/armies");
        var enemy = armies!
            .Single(a => string.Equals(a.Name, "Enemy", StringComparison.Ordinal))
            .Id;

        using var sent = await SendAsync(scenario, Everything(enemy));

        await sent.AssertValidationProblemAsync("toArmyId");
    }

    [Theory]
    [InlineData(Role.Commander)]
    [InlineData(Role.Umpire)]
    public async Task SendReport_ToAnotherArmyOfTheSameCommander_IsAValidationError(Role role)
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var given = await scenario
            .As(Role.Umpire)
            .PutAsJsonAsync(
                new Uri($"/api/armies/{ally}/commander", UriKind.Relative),
                new AssignCommanderRequest(scenario.CommanderMemberId),
                Token
            );
        given.EnsureSuccessStatusCode();

        using var sent = await SendAsync(scenario, Everything(ally), role);

        await sent.AssertValidationProblemAsync("toArmyId");
    }

    [Fact]
    public async Task SendReport_WithoutAMessage_IsAValidationError()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;

        using var sent = await SendAsync(scenario, new SendReportRequest(ally, " "));

        await sent.AssertValidationProblemAsync("note");
    }

    private static async Task<HttpResponseMessage> StopAsync(
        CampaignScenario scenario,
        Guid report,
        string note = "Taken by Prussian hussars.",
        Role role = Role.Umpire
    ) =>
        await scenario
            .As(role)
            .PostAsJsonAsync(
                new Uri($"/api/reports/{report}/stop", UriKind.Relative),
                new StopCourierRequest(note),
                Token
            );

    private static async Task<Guid> SentIdAsync(HttpResponseMessage sent) =>
        (await sent.Content.ReadAsAsync<ReportResponse>())!.Id;

    [Fact]
    public async Task StopCourier_ItNeverArrives()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        var report = await SentIdAsync(sent);

        using var stopped = await StopAsync(scenario, report);
        await NextTurnAsync(scenario);

        Assert.Equal(HttpStatusCode.NoContent, stopped.StatusCode);
        Assert.Empty(await ReportsAsync(scenario, Role.Player));
        Assert.Equal(
            CourierStatus.Stopped,
            Assert.Single(await ReportsAsync(scenario, Role.Umpire)).Status
        );
    }

    [Fact]
    public async Task StopCourier_WithoutANote_IsAValidationError()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        var report = await SentIdAsync(sent);

        using var stopped = await StopAsync(scenario, report, note: " ");

        await stopped.AssertValidationProblemAsync("note");
    }

    [Fact]
    public async Task StopCourier_Twice_IsAConflict()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        var report = await SentIdAsync(sent);
        using var first = await StopAsync(scenario, report);

        using var again = await StopAsync(scenario, report);

        await again.AssertProblemAsync(HttpStatusCode.Conflict);
    }

    [Theory]
    [InlineData(Role.Umpire, HttpStatusCode.NoContent)]
    [InlineData(Role.Commander, HttpStatusCode.Forbidden)]
    [InlineData(Role.Player, HttpStatusCode.Forbidden)]
    [InlineData(Role.NonMember, HttpStatusCode.NotFound)]
    public async Task StopCourier_ByRole_TheUmpire(Role role, HttpStatusCode expected)
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        var report = await SentIdAsync(sent);

        using var stopped = await StopAsync(scenario, report, role: role);

        Assert.Equal(expected, stopped.StatusCode);
    }

    [Fact]
    public async Task ListCouriers_ACancelledCourier_IsKeptWithWhyWhenAndWho()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        var report = await SentIdAsync(sent);
        using var stopped = await StopAsync(scenario, report);
        await NextTurnAsync(scenario);

        var courier = Assert.Single(await CouriersAsync(scenario));

        Assert.Equal(
            (CourierStatus.Stopped, 1, "Taken by Prussian hussars.", (int?)null),
            (courier.Status, courier.StoppedTurn, courier.StoppedNote, courier.ArrivedTurn)
        );
        Assert.NotNull(courier.StoppedBy);
    }

    [Fact]
    public async Task ListCouriers_AnArrivedCourier_IsKeptWithItsTurn()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        await NextTurnAsync(scenario);

        var courier = Assert.Single(await CouriersAsync(scenario));

        Assert.Equal(
            (CourierStatus.Arrived, 2, false),
            (courier.Status, courier.ArrivedTurn, courier.ArrivesNext)
        );
    }

    [Fact]
    public async Task ListCouriers_OnItsWay_NamesBothChiefsWithItsRideAndWhatItCarries()
    {
        // 1 km hexes: the ally 9 hexes away, light cavalry riding 4 a turn.
        var (scenario, ally) = await StartedAsync(new Hex(9, -4), hexSize: 1000);
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));

        var courier = Assert.Single(await CouriersAsync(scenario));

        Assert.Equal(
            ("Marshal Ney", "Marshal Grouchy", CourierStatus.EnRoute, (CourierWaiting?)null),
            (
                courier.FromCommanderInChief,
                courier.ToCommanderInChief,
                courier.Status,
                courier.Waiting
            )
        );
        Assert.InRange(courier.TurnsToRide!.Value, 2, 3);
        Assert.Equal(
            ("Hold the bridge at Wavre.", false, 0),
            (courier.Note, courier.IncludesSnapshot, courier.SightingCount)
        );
    }

    [Fact]
    public async Task ListReports_TheSender_IsntToldWhetherItArrived()
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));
        await NextTurnAsync(scenario);

        var mine = Assert.Single(await ReportsAsync(scenario, Role.Commander));

        Assert.Equal(((CourierStatus?)null, (int?)null), (mine.Status, mine.ArrivedTurn));
    }

    [Fact]
    public async Task ListCouriers_AmongTheEnemy_IsFlagged()
    {
        // The enemy in the sender's own hex, where the courier sets out.
        var (scenario, ally) = await StartedAsync(new Hex(1, 0), enemyAt: new Hex(0, 0));
        using var _ = scenario;
        using var sent = await SendAsync(scenario, Everything(ally));

        Assert.True(Assert.Single(await CouriersAsync(scenario)).AmongTheEnemy);
    }

    [Theory]
    [InlineData(Role.Umpire, HttpStatusCode.Created)]
    [InlineData(Role.Commander, HttpStatusCode.Created)]
    [InlineData(Role.Player, HttpStatusCode.Forbidden)]
    [InlineData(Role.NonMember, HttpStatusCode.NotFound)]
    public async Task SendReport_ByRole_TheArmysCommanderOrTheUmpire(
        Role role,
        HttpStatusCode expected
    )
    {
        var (scenario, ally) = await StartedAsync(new Hex(1, 0));
        using var _ = scenario;

        using var sent = await SendAsync(scenario, Everything(ally), role);

        Assert.Equal(expected, sent.StatusCode);
    }

    [Theory]
    [InlineData(Role.Commander, HttpStatusCode.Forbidden)]
    [InlineData(Role.NonMember, HttpStatusCode.NotFound)]
    public async Task ListCouriers_ByRole_TheUmpire(Role role, HttpStatusCode expected)
    {
        var (scenario, _) = await StartedAsync(new Hex(1, 0));
        using var __ = scenario;

        using var response = await scenario
            .As(role)
            .GetAsync(
                new Uri($"/api/campaigns/{scenario.CampaignId}/couriers", UriKind.Relative),
                Token
            );

        Assert.Equal(expected, response.StatusCode);
    }
}
