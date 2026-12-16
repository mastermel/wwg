using System.Net;
using System.Net.Http.Json;
using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Armies;
using Wwg.Api.Features.Maps;
using Wwg.Api.Features.Sightings;
using Wwg.Api.Features.Turns;
using Wwg.Api.IntegrationTests.Support;

namespace Wwg.Api.IntegrationTests.Features;

/// <summary>
/// Units seen in passing (decision 0057): in sight during the turn, out of it by its end. The
/// scenario's unit holds at (0, 0), on flat ground, seeing the next hex; the enemy's hussars start
/// two hexes off, at (2, -1), and move as each test says.
/// </summary>
public sealed class PassingSightingTests : ApiTest
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly Hex Far = new(2, -1);

    /// <summary>
    /// Started, with the enemy's hussars (or a scout, decision 0028) placed before the start, so
    /// they have a route.
    /// </summary>
    private async Task<(CampaignScenario Scenario, Guid Enemy, Guid Hussars)> StartedAsync(
        bool scout = false
    )
    {
        var scenario = await CreateCampaignScenarioAsync();
        await TurnSteps.SetCalendarAsync(scenario);
        await TurnSteps.ReadyAsync(scenario);
        using var created = await scenario
            .As(Role.Umpire)
            .PostAsJsonAsync(
                new Uri($"/api/campaigns/{scenario.CampaignId}/armies", UriKind.Relative),
                new CreateArmyRequest("Prussians", null, scenario.OtherSideId),
                Token
            );
        var enemy = (await created.Content.ReadAsAsync<ArmyResponse>())!.Id;
        var hussars = scout
            ? await LibrarySteps.AddScoutAsync(scenario, armyId: enemy)
            : await LibrarySteps.AddUnitAsync(
                scenario,
                "Hussars",
                UnitType.LightCavalry,
                points: 30,
                armyId: enemy
            );
        using var placed = await TurnSteps.PlaceAsync(scenario, hussars, Far);
        placed.EnsureSuccessStatusCode();
        using var started = await TurnSteps.StartAsync(scenario);
        started.EnsureSuccessStatusCode();
        return (scenario, enemy, hussars);
    }

    /// <summary>The hussars' order for the open turn, given by the Umpire.</summary>
    private static async Task MoveAsync(
        CampaignScenario scenario,
        Guid enemy,
        Guid hussars,
        params Hex[] path
    )
    {
        var turns = await scenario
            .As(Role.Umpire)
            .GetAsAsync<List<ArmyTurnDetails>>($"/api/armies/{enemy}/turns");
        using var moved = await TurnSteps.OrderAsync(
            scenario,
            turns!.Single(t => t.Open).Id,
            TurnSteps.Move(path),
            hussars,
            Role.Umpire
        );
        moved.EnsureSuccessStatusCode();
    }

    private static async Task<List<SightingDueResponse>> SeenAsync(CampaignScenario scenario) =>
        [
            .. (
                await scenario
                    .As(Role.Umpire)
                    .GetAsAsync<List<SightingDueResponse>>(
                        $"/api/campaigns/{scenario.CampaignId}/sightings/due"
                    )
            )!.Where(s => s.ObservingArmyId == scenario.ArmyId),
        ];

    private static SightingRequest Passing(CampaignScenario scenario, Hex at) =>
        new(
            scenario.ArmyId,
            at.Q,
            at.R,
            true,
            true,
            true,
            SightingStrength.Rough,
            ForceSize.Small,
            Passing: true
        );

    /// <summary>Every army's turn completed; the next turn starts with these sightings.</summary>
    private static async Task<HttpResponseMessage> NextTurnAsync(
        CampaignScenario scenario,
        Guid enemy,
        params SightingRequest[] sightings
    )
    {
        await TurnSteps.CompletedAsync(scenario);
        var turns = await scenario
            .As(Role.Umpire)
            .GetAsAsync<List<ArmyTurnDetails>>($"/api/armies/{enemy}/turns");
        var turn = turns!.Single(t => t.Open);
        using var submitted = await TurnSteps.ActAsync(scenario, turn.Id, "submit", Role.Umpire);
        using var approved = await TurnSteps.ActAsync(scenario, turn.Id, "approve", Role.Umpire);
        approved.EnsureSuccessStatusCode();
        return await TurnSteps.StartNextTurnAsync(scenario, request: new([], sightings));
    }

    [Fact]
    public async Task ListSightingsDue_TheEnemyMarchesPastInSight_SeenPassingWhereLastSeen()
    {
        var (scenario, enemy, hussars) = await StartedAsync();
        using var _ = scenario;
        await MoveAsync(scenario, enemy, hussars, new Hex(1, 0), new Hex(1, 1));

        var seen = Assert.Single(await SeenAsync(scenario));

        Assert.Equal((1, 0, true), (seen.Q, seen.R, seen.Passing));
        Assert.Equal("Seen passing, 1 hex south-east of 1st Division", seen.Whereabouts);
        Assert.Equal("Hussars", Assert.Single(seen.Units).Name);
    }

    [Fact]
    public async Task ListSightingsDue_TheEnemyEndsInSight_NotAlsoInPassing()
    {
        var (scenario, enemy, hussars) = await StartedAsync();
        using var _ = scenario;
        await MoveAsync(scenario, enemy, hussars, new Hex(1, 0));

        var seen = Assert.Single(await SeenAsync(scenario));

        Assert.Equal((1, 0, false), (seen.Q, seen.R, seen.Passing));
    }

    [Fact]
    public async Task ListSightingsDue_TheEnemyNeverInSight_NoneInPassing()
    {
        var (scenario, enemy, hussars) = await StartedAsync();
        using var _ = scenario;
        await MoveAsync(scenario, enemy, hussars, new Hex(3, -1));

        Assert.Empty(await SeenAsync(scenario));
    }

    [Fact]
    public async Task ListSightingsDue_InSightAtTheStartAndMovingAway_NoneInPassing()
    {
        var (scenario, enemy, hussars) = await StartedAsync();
        using var _ = scenario;
        // In sight as the last turn ended, so already prompted for; gone at its first step.
        await MoveAsync(scenario, enemy, hussars, new Hex(1, 0));
        using var next = await NextTurnAsync(scenario, enemy);
        next.EnsureSuccessStatusCode();
        await MoveAsync(scenario, enemy, hussars, Far);

        Assert.Empty(await SeenAsync(scenario));
    }

    [Fact]
    public async Task StartNextTurn_APassingSighting_IsKeptAsSeenPassing()
    {
        var (scenario, enemy, hussars) = await StartedAsync();
        using var _ = scenario;
        await MoveAsync(scenario, enemy, hussars, new Hex(1, 0), new Hex(1, 1));

        using var next = await NextTurnAsync(scenario, enemy, Passing(scenario, new Hex(1, 0)));
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(
            (
                await scenario
                    .As(Role.Commander)
                    .GetAsAsync<List<SightingResponse>>(
                        $"/api/campaigns/{scenario.CampaignId}/sightings"
                    )
            )!
        );

        Assert.Equal((1, 0, true, false), (seen.Q, seen.R, seen.Passing, seen.ByUmpire));
        Assert.Equal("Seen passing, 1 hex south-east of 1st Division", seen.Whereabouts);
        Assert.Equal([UnitType.LightCavalry], seen.UnitTypes);
    }

    [Fact]
    public async Task StartNextTurn_APassingSighting_IsInTheCommandersTurnEmail()
    {
        var (scenario, enemy, hussars) = await StartedAsync();
        using var _ = scenario;
        await MoveAsync(scenario, enemy, hussars, new Hex(1, 0), new Hex(1, 1));

        using var next = await NextTurnAsync(scenario, enemy, Passing(scenario, new Hex(1, 0)));
        next.EnsureSuccessStatusCode();

        var email = await Emails.WaitForEmailToAsync("commander@example.com", "turn 2 has started");
        Assert.Contains(
            "- Hex (1, 0): Prussians: 1 light cavalry, a small force, seen passing.",
            email.TextBody,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task StartNextTurn_PassingWhereNothingPassed_IsRefused()
    {
        var (scenario, enemy, hussars) = await StartedAsync();
        using var _ = scenario;
        await MoveAsync(scenario, enemy, hussars, new Hex(1, 0), new Hex(1, 1));

        using var next = await NextTurnAsync(scenario, enemy, Passing(scenario, new Hex(1, 1)));

        await next.AssertProblemAsync(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task StartNextTurn_AScoutSeenPassing_IsNoFightingForceInTheEmail()
    {
        var (scenario, enemy, scout) = await StartedAsync(scout: true);
        using var _ = scenario;
        await MoveAsync(scenario, enemy, scout, new Hex(1, 0), new Hex(1, 1));

        using var next = await NextTurnAsync(scenario, enemy, Passing(scenario, new Hex(1, 0)));
        next.EnsureSuccessStatusCode();

        var email = await Emails.WaitForEmailToAsync("commander@example.com", "turn 2 has started");
        Assert.Contains(
            "- Hex (1, 0): A scout of Prussians, seen passing: not a fighting force.",
            email.TextBody,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task StartNextTurn_AScoutInSightWithItsArmyHidden_IsAnEnemyScout()
    {
        var (scenario, enemy, scout) = await StartedAsync(scout: true);
        using var _ = scenario;
        await MoveAsync(scenario, enemy, scout, new Hex(1, 0));

        using var next = await NextTurnAsync(
            scenario,
            enemy,
            Passing(scenario, new Hex(1, 0)) with
            {
                ShowsArmies = false,
                Passing = false,
            }
        );
        next.EnsureSuccessStatusCode();

        var email = await Emails.WaitForEmailToAsync("commander@example.com", "turn 2 has started");
        Assert.Contains(
            "- Hex (1, 0): An enemy scout, passing through: not a fighting force.",
            email.TextBody,
            StringComparison.Ordinal
        );
    }
}
