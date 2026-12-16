using Microsoft.EntityFrameworkCore;
using Wwg.Api.Data;
using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Boats;
using Wwg.Api.Features.Maps;

namespace Wwg.Api.Features.Turns;

/// <summary>
/// A unit where a turn leaves it, with what the rules on it need: whether it's afloat, too (on
/// boats, or a boat tied to a unit on them; decision 0022), and whether it's screening (decision
/// 0026; as it is now, whichever turn), and whether it's its army's Commander in Chief (decision
/// 0032; as it is now).
/// </summary>
internal sealed record UnitPlace(
    Guid UnitId,
    Guid ArmyId,
    Guid SideId,
    string Name,
    UnitType Type,
    int Points,
    Hex At,
    bool LivesOffTheLand,
    bool Afloat = false,
    bool Screening = false,
    bool IsCommanderInChief = false
);

/// <summary>
/// Where a campaign's units are (supply, sight): where they ended the last closed turn (now), and
/// where the open turn's orders as given leave them (next). A unit not yet placed is in neither.
/// </summary>
internal static class Whereabouts
{
    private sealed record OrderRow(
        Guid UnitId,
        int Number,
        bool Closed,
        int Q,
        int R,
        bool LivesOffTheLand
    );

    public static async Task<(List<UnitPlace> Now, List<UnitPlace> Next)> LoadAsync(
        WwgDbContext db,
        Guid campaignId,
        CancellationToken cancellationToken
    )
    {
        // Each unit as it is, placed by its order below.
        var units = await db
            .ArmyUnits.AsNoTracking()
            .Where(u => u.CampaignId == campaignId)
            .Select(u => new UnitPlace(
                u.Id,
                u.ArmyId,
                u.Army.SideId,
                u.Name,
                u.Type,
                u.Points,
                new Hex(0, 0),
                false,
                false,
                u.Screening,
                u.IsCommanderInChief
            ))
            .ToListAsync(cancellationToken);
        var orders = await db
            .UnitOrders.AsNoTracking()
            .Where(o => o.ArmyUnit.CampaignId == campaignId)
            .Select(o => new OrderRow(
                o.UnitId,
                o.ArmyTurn.CampaignTurn.Number,
                o.ArmyTurn.CampaignTurn.ClosedAt != null,
                o.Q,
                o.R,
                o.LivesOffTheLand
            ))
            .ToListAsync(cancellationToken);
        var latest = orders
            .Where(o => o.Closed)
            .GroupBy(o => o.UnitId)
            .ToDictionary(g => g.Key, g => g.MaxBy(o => o.Number));
        var open = orders.Where(o => !o.Closed).ToDictionary(o => o.UnitId);
        var embarked = await Embarkation.LoadAsync(db, campaignId, cancellationToken);
        List<UnitPlace> At(Func<Guid, OrderRow?> orderOf, Func<Guid, bool> afloat) =>
            [
                .. units.SelectMany(u =>
                    orderOf(u.UnitId) is { } order
                        ?
                        [
                            u with
                            {
                                At = new Hex(order.Q, order.R),
                                LivesOffTheLand = order.LivesOffTheLand,
                                Afloat = afloat(u.UnitId),
                            },
                        ]
                        : Array.Empty<UnitPlace>()
                ),
            ];
        return (
            At(id => latest.GetValueOrDefault(id), embarked.AfloatNow),
            At(
                id => open.GetValueOrDefault(id) ?? latest.GetValueOrDefault(id),
                embarked.AfloatNext
            )
        );
    }

    /// <summary>
    /// The route each unit moving in the open turn takes (decision 0057): its hex as the turn began
    /// (<paramref name="now"/>), then each hex its order's path enters; not the hex it only gets
    /// part of the way into.
    /// </summary>
    public static async Task<Dictionary<Guid, List<Hex>>> RoutesAsync(
        WwgDbContext db,
        Guid campaignId,
        IReadOnlyList<UnitPlace> now,
        CancellationToken cancellationToken
    )
    {
        var moves = await db
            .UnitOrders.AsNoTracking()
            .Where(o =>
                o.ArmyUnit.CampaignId == campaignId
                && o.ArmyTurn.CampaignTurn.ClosedAt == null
                && o.Kind == OrderKind.Move
            )
            .Select(o => new
            {
                o.UnitId,
                o.Path,
                o.Progress,
            })
            .ToListAsync(cancellationToken);
        var start = now.ToDictionary(p => p.UnitId, p => p.At);
        return moves
            .Where(m => m.Path.Count > 0 && start.ContainsKey(m.UnitId))
            .ToDictionary(
                m => m.UnitId,
                m =>
                    (List<Hex>)
                        [start[m.UnitId], .. m.Progress is null ? m.Path : m.Path.SkipLast(1)]
            );
    }
}
