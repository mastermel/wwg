using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Wwg.Api.Data;
using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Intelligence;
using Wwg.Api.Features.Maps;
using Wwg.Api.Features.Turns;
using Wwg.Api.Infrastructure.Auth;

namespace Wwg.Api.Features.Sightings;

/// <summary>Sightings (step 49, decision 0020).</summary>
internal static class SightingEndpoints
{
    public static IEndpointRouteBuilder MapSightingEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/campaigns/{id:guid}/sightings/due", ListSightingsDueAsync)
            .WithName("ListSightingsDue")
            .WithTags("Sightings")
            .RequireCampaignAccess(CampaignAccess.Umpire);
        app.MapGet("/api/campaigns/{id:guid}/sightings", ListSightingsAsync)
            .WithName("ListSightings")
            .WithTags("Sightings")
            .RequireCampaignAccess(CampaignAccess.Member);
        return app;
    }

    /// <summary>
    /// The sightings the open turn's orders give (Umpire or Admin): for each army, each hex of the
    /// other side's units, and of its allies' (decision 0055), its units would see where the
    /// orders leave them, by the map's terrain.
    /// What starting the next turn asks the Umpire to shape.
    /// </summary>
    internal static async Task<Ok<List<SightingDueResponse>>> ListSightingsDueAsync(
        Guid id,
        WwgDbContext db,
        CancellationToken cancellationToken
    ) =>
        TypedResults.Ok(
            (await DueAsync(db, id, cancellationToken))
                .Select(c => new SightingDueResponse(
                    c.ObservingArmyId,
                    c.At.Q,
                    c.At.R,
                    c.Whereabouts,
                    c.Screened,
                    Sighted(c.Units),
                    Sighted(c.Hidden),
                    c.Allied,
                    c.Passing
                ))
                .ToList()
        );

    private static List<SightedUnitResponse> Sighted(List<UnitPlace> units) =>
        [
            .. units
                .OrderBy(u => u.Name, StringComparer.Ordinal)
                .Select(u => new SightedUnitResponse(
                    u.UnitId,
                    u.ArmyId,
                    u.Name,
                    u.Type,
                    u.Points,
                    u.Afloat,
                    u.Screening
                )),
        ];

    /// <summary>
    /// The sightings the viewer may see, every turn's, oldest first: the Umpire's and Admins', every
    /// army's; a commander's, their own army's (its own and those its allies' reports brought);
    /// anyone else's, none. The hex is left out where its observers weren't told it.
    /// </summary>
    internal static async Task<Ok<List<SightingResponse>>> ListSightingsAsync(
        Guid id,
        WwgDbContext db,
        HttpContext httpContext,
        CancellationToken cancellationToken
    )
    {
        var context = httpContext.CampaignContext();
        var grid = await CampaignMaps.GridAsync(db, id, cancellationToken);
        var sightings = await db
            .Sightings.AsNoTracking()
            .Where(s =>
                s.ObservingArmy.CampaignId == id
                && (context.CanManage || s.ObservingArmy.CommanderId == context.MemberId)
            )
            .OrderBy(s => s.Turn)
            .ThenBy(s => s.CreatedAt)
            .ThenBy(s => s.Id)
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(
            sightings
                .Select(s =>
                {
                    var centre =
                        s.ShowsHex && grid is not null
                            ? grid.Centre(new Hex(s.Q, s.R))
                            : ((double, double)?)null;
                    return new SightingResponse(
                        s.Id,
                        s.ObservingArmyId,
                        s.Turn,
                        s.ShowsHex ? s.Q : null,
                        s.ShowsHex ? s.R : null,
                        centre?.Item1,
                        centre?.Item2,
                        s.Whereabouts,
                        s.ArmyIds,
                        s.UnitTypes,
                        s.Strength,
                        s.Size,
                        s.Points,
                        s.ByUmpire,
                        s.SharedByArmyId,
                        s.Afloat,
                        s.Allied,
                        s.Passing,
                        s.Units is null || grid is null
                            ? null
                            : Couriers.SnapshotResponses(grid, s.Units, fallbackArmyId: null),
                        s.TypesCounted
                    );
                })
                .ToList()
        );
    }

    /// <summary>
    /// The sightings where the open turn's orders as given leave the units, then those seen in
    /// passing on the way (decision 0057).
    /// </summary>
    public static async Task<List<SightCandidate>> DueAsync(
        WwgDbContext db,
        Guid campaignId,
        CancellationToken cancellationToken
    )
    {
        var (now, next) = await Whereabouts.LoadAsync(db, campaignId, cancellationToken);
        var routes = await Whereabouts.RoutesAsync(db, campaignId, now, cancellationToken);
        var ground = await GroundAsync(db, campaignId, cancellationToken);
        var terrain = (Hex hex) => ground.GetValueOrDefault(hex, Terrain.Flat);
        var armies = await Allies.LoadAsync(db, campaignId, cancellationToken);
        var atEnd = Sight.Candidates(next, terrain, armies);
        return [.. atEnd, .. Sight.Passing(next, routes, terrain, armies, atEnd)];
    }

    /// <summary>Each hex's ground on the map (Flat where nothing's stored).</summary>
    public static async Task<Dictionary<Hex, Terrain>> GroundAsync(
        WwgDbContext db,
        Guid campaignId,
        CancellationToken cancellationToken
    ) =>
        (
            await db
                .HexCells.AsNoTracking()
                .Where(c => c.CampaignId == campaignId)
                .Select(c => new
                {
                    c.Q,
                    c.R,
                    c.Terrain,
                })
                .ToListAsync(cancellationToken)
        ).ToDictionary(c => new Hex(c.Q, c.R), c => c.Terrain);
}
