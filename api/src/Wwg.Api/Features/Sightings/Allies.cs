using Microsoft.EntityFrameworkCore;
using Wwg.Api.Data;

namespace Wwg.Api.Features.Sightings;

/// <summary>An army's side and commander, which say who its allies are.</summary>
internal sealed record ArmyKin(Guid SideId, Guid? CommanderId);

/// <summary>
/// Who an army sights as allies (decision 0055): the armies of its side, but not its own, nor its
/// commander's other armies, which the commander already sees (decision 0040).
/// </summary>
internal static class Allies
{
    /// <summary>The campaign's armies, by ID.</summary>
    public static async Task<Dictionary<Guid, ArmyKin>> LoadAsync(
        WwgDbContext db,
        Guid campaignId,
        CancellationToken cancellationToken
    ) =>
        await db
            .Armies.AsNoTracking()
            .Where(a => a.CampaignId == campaignId)
            .ToDictionaryAsync(
                a => a.Id,
                a => new ArmyKin(a.SideId, a.CommanderId),
                cancellationToken
            );

    /// <summary>Whether <paramref name="army"/> sights <paramref name="other"/> as an ally.</summary>
    public static bool AreAllies(
        this IReadOnlyDictionary<Guid, ArmyKin> armies,
        Guid army,
        Guid other
    )
    {
        if (
            army == other
            || !armies.TryGetValue(army, out var one)
            || !armies.TryGetValue(other, out var two)
        )
        {
            return false;
        }

        return one.SideId == two.SideId
            && (one.CommanderId is null || one.CommanderId != two.CommanderId);
    }
}
