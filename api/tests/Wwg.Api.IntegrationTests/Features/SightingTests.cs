using System.Net;
using System.Net.Http.Json;
using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Armies;
using Wwg.Api.Features.Maps;
using Wwg.Api.Features.Screening;
using Wwg.Api.Features.Sightings;
using Wwg.Api.Features.Turns;
using Wwg.Api.IntegrationTests.Support;

namespace Wwg.Api.IntegrationTests.Features;

/// <summary>
/// The sightings the Umpire shapes as each turn starts (step 49b, decision 0020). The scenario's
/// unit is at (0, 0); an army of the other side, with a brigade at (1, 0), from the start; and, if
/// wanted, an allied army (decision 0055), commanded by the scenario's Player, at (-1, 0).
/// </summary>
public sealed class SightingTests : ApiTest
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly Hex Brigade = new(1, 0);

    private static readonly Hex Allies = new(-1, 0);

    /// <summary>
    /// Started; with screening hussars beside the brigade (decision 0026), an ally, and a second
    /// brigade beside the first, if wanted.
    /// </summary>
    private async Task<(CampaignScenario Scenario, Guid Enemy)> StartedAsync(
        bool screen = false,
        bool ally = false,
        bool second = false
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
        await PlaceAsync(scenario, enemy, "Brigade", UnitType.LineInfantry, 30, Brigade);
        if (second)
        {
            await PlaceAsync(scenario, enemy, "2nd Brigade", UnitType.LineInfantry, 20, Brigade);
        }
        if (screen)
        {
            var hussars = await PlaceAsync(
                scenario,
                enemy,
                "Hussars",
                UnitType.LightCavalry,
                10,
                Brigade
            );
            using var screening = await scenario
                .As(Role.Umpire)
                .PutAsJsonAsync(
                    new Uri($"/api/army-units/{hussars}/screening", UriKind.Relative),
                    new UpdateScreeningRequest(true),
                    Token
                );
            screening.EnsureSuccessStatusCode();
        }
        if (ally)
        {
            using var allied = await scenario
                .As(Role.Umpire)
                .PostAsJsonAsync(
                    new Uri($"/api/campaigns/{scenario.CampaignId}/armies", UriKind.Relative),
                    new CreateArmyRequest("Austrians", scenario.PlayerMemberId, scenario.SideId),
                    Token
                );
            var army = (await allied.Content.ReadAsAsync<ArmyResponse>())!.Id;
            await PlaceAsync(scenario, army, "Allied brigade", UnitType.LineInfantry, 25, Allies);
        }
        using var started = await TurnSteps.StartAsync(scenario);
        started.EnsureSuccessStatusCode();
        return (scenario, enemy);
    }

    /// <summary>A unit of the army's, from the library, placed in the hex.</summary>
    private static async Task<Guid> PlaceAsync(
        CampaignScenario scenario,
        Guid army,
        string name,
        UnitType type,
        int points,
        Hex at
    )
    {
        var unit = await LibrarySteps.AddUnitAsync(
            scenario,
            name,
            type,
            points: points,
            armyId: army
        );
        using var placed = await TurnSteps.PlaceAsync(scenario, unit, at);
        placed.EnsureSuccessStatusCode();
        return unit;
    }

    /// <summary>
    /// Every army but the scenario's holds and is approved; the next turn starts with these
    /// sightings.
    /// </summary>
    private static async Task<HttpResponseMessage> NextTurnAsync(
        CampaignScenario scenario,
        params SightingRequest[] sightings
    )
    {
        await TurnSteps.CompletedAsync(scenario);
        var umpire = scenario.As(Role.Umpire);
        var units = await umpire.GetAsAsync<List<Wwg.Api.Features.ArmyUnits.ArmyUnitResponse>>(
            $"/api/campaigns/{scenario.CampaignId}/units"
        );
        foreach (var army in units!.Where(u => u.ArmyId != scenario.ArmyId).GroupBy(u => u.ArmyId))
        {
            var turns = await umpire.GetAsAsync<List<ArmyTurnDetails>>(
                $"/api/armies/{army.Key}/turns"
            );
            var turn = turns!.Single(t => t.Open);
            foreach (var unit in army)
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
        return await TurnSteps.StartNextTurnAsync(scenario, request: new([], sightings));
    }

    private static SightingRequest Everything(CampaignScenario scenario, Hex? at = null) =>
        new(
            scenario.ArmyId,
            (at ?? Brigade).Q,
            (at ?? Brigade).R,
            true,
            true,
            true,
            SightingStrength.Rough,
            ForceSize.Medium
        );

    private static async Task<List<SightingResponse>> SightingsAsync(
        CampaignScenario scenario,
        Role role = Role.Commander
    ) =>
        (
            await scenario
                .As(role)
                .GetAsAsync<List<SightingResponse>>(
                    $"/api/campaigns/{scenario.CampaignId}/sightings"
                )
        )!;

    [Fact]
    public async Task StartNextTurn_AConfirmedSighting_IsTheArmysForTheTurn()
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario));
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal((2, 1, 0), (seen.Turn, seen.Q, seen.R));
        Assert.Equal([enemy], seen.ArmyIds);
        Assert.Equal([UnitType.LineInfantry], seen.UnitTypes);
        Assert.Equal(
            (SightingStrength.Rough, ForceSize.Medium, (int?)null),
            (seen.Strength, seen.Size, seen.Points)
        );
        Assert.False(seen.ByUmpire);
    }

    [Fact]
    public async Task StartNextTurn_AConfirmedSighting_IsInTheCommandersTurnEmail()
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario));
        next.EnsureSuccessStatusCode();

        var email = await Emails.WaitForEmailToAsync("commander@example.com", "turn 2 has started");
        Assert.Contains("Enemy sightings", email.TextBody, StringComparison.Ordinal);
        Assert.Contains(
            "- Hex (1, 0): Prussians: 1 line infantry, a medium force.",
            email.TextBody,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task StartNextTurn_TypesCounted_GivesEachUnitsType()
    {
        var (scenario, _) = await StartedAsync(second: true);
        using var __ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario));
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal([UnitType.LineInfantry, UnitType.LineInfantry], seen.UnitTypes);
        Assert.True(seen.TypesCounted);
    }

    [Fact]
    public async Task StartNextTurn_TypesNotCounted_GivesEachTypeOnce()
    {
        var (scenario, _) = await StartedAsync(screen: true, second: true);
        using var __ = scenario;

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario) with
            {
                PastScreen = true,
                CountsTypes = false,
            }
        );
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal([UnitType.LineInfantry, UnitType.LightCavalry], seen.UnitTypes);
        Assert.False(seen.TypesCounted);
    }

    [Fact]
    public async Task StartNextTurn_TypesNotCounted_SaysOneOrMoreInTheCommandersTurnEmail()
    {
        var (scenario, _) = await StartedAsync(screen: true, second: true);
        using var __ = scenario;

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario) with
            {
                PastScreen = true,
                CountsTypes = false,
            }
        );
        next.EnsureSuccessStatusCode();

        var email = await Emails.WaitForEmailToAsync("commander@example.com", "turn 2 has started");
        Assert.Contains(
            "- Hex (1, 0): Prussians: line infantry and light cavalry (one or more of each), a medium force.",
            email.TextBody,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task StartNextTurn_TheHexKeptBack_GivesOnlyRoughlyWhere()
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario) with
            {
                ShowsHex = false,
                ShowsArmies = false,
                ShowsTypes = false,
                Strength = SightingStrength.Exact,
            }
        );
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal(((int?)null, (double?)null), (seen.Q, seen.Latitude));
        Assert.Equal("1 hex south-east of 1st Division", seen.Whereabouts);
        Assert.Null(seen.ArmyIds);
        Assert.Null(seen.UnitTypes);
        Assert.Equal(30, seen.Points);
    }

    [Fact]
    public async Task StartNextTurn_ASightingLeftOut_IsntSeen()
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;

        using var next = await NextTurnAsync(scenario);
        next.EnsureSuccessStatusCode();

        Assert.Empty(await SightingsAsync(scenario));
    }

    [Fact]
    public async Task StartNextTurn_ASightingTheAppDidntFind_IsTheUmpiresOwn()
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;
        // A second brigade, far out of sight: a spy reports it.
        var far = await LibrarySteps.AddUnitAsync(scenario, "Far brigade", armyId: enemy);
        using var placed = await TurnSteps.PlaceAsync(scenario, far, new Hex(3, -1));

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario),
            Everything(scenario, new Hex(3, -1))
        );
        next.EnsureSuccessStatusCode();
        var seen = await SightingsAsync(scenario);

        Assert.Equal([false, true], seen.OrderBy(s => s.Q).Select(s => s.ByUmpire));
    }

    [Fact]
    public async Task StartNextTurn_AHexWithNoEnemyThere_IsAValidationError()
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario, new Hex(2, -1)));

        await next.AssertValidationProblemAsync("sightings");
    }

    [Fact]
    public async Task StartNextTurn_ARoughStrengthWithoutASize_IsAValidationError()
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario) with { Size = null });

        await next.AssertValidationProblemAsync("sightings");
    }

    [Theory]
    [InlineData(Role.Umpire, 1)]
    [InlineData(Role.Commander, 1)]
    [InlineData(Role.Player, 0)]
    public async Task ListSightings_ByRole_TheObservingArmysCommanderAndTheUmpire(
        Role role,
        int seen
    )
    {
        var (scenario, enemy) = await StartedAsync();
        using var _ = scenario;
        using var next = await NextTurnAsync(scenario, Everything(scenario));

        Assert.Equal(seen, (await SightingsAsync(scenario, role)).Count);
    }

    [Fact]
    public async Task ListSightings_ByANonMember_Returns404()
    {
        var (scenario, _) = await StartedAsync();
        using var __ = scenario;

        using var response = await scenario
            .As(Role.NonMember)
            .GetAsync(
                new Uri($"/api/campaigns/{scenario.CampaignId}/sightings", UriKind.Relative),
                Token
            );

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task StartNextTurn_AScreenedHex_ShowsOnlyTheScreen()
    {
        var (scenario, enemy) = await StartedAsync(screen: true);
        using var _ = scenario;

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario) with
            {
                Strength = SightingStrength.Exact,
            }
        );
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal([UnitType.LightCavalry], seen.UnitTypes);
        Assert.Equal(10, seen.Points);
    }

    [Fact]
    public async Task StartNextTurn_PastTheScreen_ShowsWhatItHides()
    {
        var (scenario, enemy) = await StartedAsync(screen: true);
        using var _ = scenario;

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario) with
            {
                Strength = SightingStrength.Exact,
                PastScreen = true,
            }
        );
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal([UnitType.LineInfantry, UnitType.LightCavalry], seen.UnitTypes);
        Assert.Equal(40, seen.Points);
    }

    [Fact]
    public async Task StartNextTurn_AnAlliedSighting_IsKeptAsAllied()
    {
        var (scenario, _) = await StartedAsync(ally: true);
        using var __ = scenario;
        var due = await scenario
            .As(Role.Umpire)
            .GetAsAsync<List<SightingDueResponse>>(
                $"/api/campaigns/{scenario.CampaignId}/sightings/due"
            );
        var allies = due!.Single(s => s.ObservingArmyId == scenario.ArmyId && s.Allied);

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario, Allies) with
            {
                Strength = SightingStrength.Exact,
                Allied = true,
            }
        );
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal((Allies.Q, Allies.R), (allies.Q, allies.R));
        Assert.Equal((true, 25, false), (seen.Allied, seen.Points, seen.ByUmpire));
        Assert.Equal([allies.Units[0].ArmyId], seen.ArmyIds);
    }

    [Fact]
    public async Task StartNextTurn_AnAlliedSightingOfTheEnemysHex_IsAValidationError()
    {
        var (scenario, _) = await StartedAsync(ally: true);
        using var __ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario) with { Allied = true });

        await next.AssertValidationProblemAsync("sightings");
    }

    [Fact]
    public async Task StartNextTurn_AnEnemySightingOfTheAlliesHex_IsAValidationError()
    {
        var (scenario, _) = await StartedAsync(ally: true);
        using var __ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario, Allies));

        await next.AssertValidationProblemAsync("sightings");
    }

    [Fact]
    public async Task StartNextTurn_AnAlliedSighting_IsApartInTheCommandersTurnEmail()
    {
        var (scenario, _) = await StartedAsync(ally: true);
        using var __ = scenario;

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario, Allies) with
            {
                ShowsArmies = false,
                Allied = true,
            }
        );
        next.EnsureSuccessStatusCode();

        var email = await Emails.WaitForEmailToAsync("commander@example.com", "turn 2 has started");
        Assert.Contains("Allied sightings", email.TextBody, StringComparison.Ordinal);
        Assert.DoesNotContain("Enemy sightings", email.TextBody, StringComparison.Ordinal);
        // Allies are told in full (decision 0058): the armies hidden above are shown all the same.
        Assert.Contains(
            "- Hex (−1, 0): Austrians: 1 line infantry, 25 points.",
            email.TextBody,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task StartNextTurn_AnAlliedSighting_KeepsEachUnit()
    {
        var (scenario, _) = await StartedAsync(ally: true);
        using var __ = scenario;
        var due = await scenario
            .As(Role.Umpire)
            .GetAsAsync<List<SightingDueResponse>>(
                $"/api/campaigns/{scenario.CampaignId}/sightings/due"
            );
        var allies = due!.Single(s => s.ObservingArmyId == scenario.ArmyId && s.Allied);

        using var next = await NextTurnAsync(
            scenario,
            Everything(scenario, Allies) with
            {
                Allied = true,
            }
        );
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        var unit = Assert.Single(seen.Units!);
        Assert.Equal(
            (
                "Allied brigade",
                UnitType.LineInfantry,
                Allies.Q,
                Allies.R,
                25,
                allies.Units[0].ArmyId
            ),
            (unit.Name, unit.Type, unit.Q, unit.R, unit.Points, unit.ArmyId)
        );
        Assert.Equal((seen.Latitude, seen.Longitude), (unit.Latitude, unit.Longitude));
    }

    [Fact]
    public async Task StartNextTurn_AnAlliedSightingShapedDown_ShowsEverything()
    {
        var (scenario, _) = await StartedAsync(ally: true);
        using var __ = scenario;

        using var next = await NextTurnAsync(
            scenario,
            new SightingRequest(
                scenario.ArmyId,
                Allies.Q,
                Allies.R,
                ShowsHex: false,
                ShowsArmies: false,
                ShowsTypes: false,
                SightingStrength.Rough,
                Size: null,
                Allied: true
            )
        );
        next.EnsureSuccessStatusCode();
        var seen = Assert.Single(await SightingsAsync(scenario));

        Assert.Equal((Allies.Q, Allies.R), (seen.Q, seen.R));
        Assert.NotNull(seen.ArmyIds);
        Assert.Equal([UnitType.LineInfantry], seen.UnitTypes);
        Assert.Equal((SightingStrength.Exact, 25), (seen.Strength, seen.Points));
    }

    [Fact]
    public async Task StartNextTurn_AnEnemySighting_HasNoUnits()
    {
        var (scenario, _) = await StartedAsync();
        using var __ = scenario;

        using var next = await NextTurnAsync(scenario, Everything(scenario));
        next.EnsureSuccessStatusCode();

        Assert.Null(Assert.Single(await SightingsAsync(scenario)).Units);
    }
}
