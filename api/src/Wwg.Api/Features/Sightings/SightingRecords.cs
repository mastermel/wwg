using Wwg.Api.Data;
using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Intelligence;
using Wwg.Api.Features.Maps;
using Wwg.Api.Features.Turns;

namespace Wwg.Api.Features.Sightings;

/// <summary>What the Umpire lets a sighting show (decision 0020).</summary>
internal sealed record SightingShape(
    bool ShowsHex,
    bool ShowsArmies,
    bool ShowsTypes,
    SightingStrength Strength,
    ForceSize? Size,
    bool ShowsAfloat,
    bool CountsTypes = true
);

/// <summary>Keeping the sightings the Umpire shaped as a turn starts (step 49b, decision 0020).</summary>
internal static class SightingRecords
{
    /// <summary>
    /// Records each sighting the Umpire confirmed for the turn starting (not saved), with what was
    /// seen copied in from where the closing turn left the units, or says why one won't do. A
    /// sighting the app didn't find is the Umpire's own (spies, scouting parties).
    /// </summary>
    public static async Task<string?> ApplyAsync(
        WwgDbContext db,
        Guid campaignId,
        int turn,
        IReadOnlyList<SightingRequest> confirmed,
        CancellationToken cancellationToken
    )
    {
        if (confirmed.Count == 0)
        {
            return null;
        }

        var (_, next) = await Whereabouts.LoadAsync(db, campaignId, cancellationToken);
        var due = await SightingEndpoints.DueAsync(db, campaignId, cancellationToken);
        var found = due.Where(c => !c.Passing)
            .Select(c => (c.ObservingArmyId, c.At, c.Allied))
            .ToHashSet();
        var armies = await Allies.LoadAsync(db, campaignId, cancellationToken);
        foreach (
            var request in confirmed
                .GroupBy(r => (r.ObservingArmyId, r.Q, r.R, r.Allied, r.Passing))
                .Select(g => g.Last())
        )
        {
            if (!armies.TryGetValue(request.ObservingArmyId, out var army))
            {
                return "That army isn't in this campaign.";
            }
            if (
                !request.Allied
                && request.Strength == SightingStrength.Rough
                && request.Size is null
            )
            {
                return "Give a rough size, or show the strength another way.";
            }

            var (sighting, problem) = request.Passing
                ? Passed(db, request, turn, due, next)
                : Seen(db, request, turn, next, found, armies, army.SideId);
            if (sighting is null)
            {
                return problem;
            }

            db.Sightings.Add(sighting);
        }

        return null;
    }

    /// <summary>
    /// A sighting (not added) of the units where the turn leaves them, or why it won't do: none of
    /// the side the request names is there.
    /// </summary>
    private static (Sighting? Sighting, string? Problem) Seen(
        WwgDbContext db,
        SightingRequest request,
        int turn,
        List<UnitPlace> next,
        HashSet<(Guid, Hex, bool)> found,
        Dictionary<Guid, ArmyKin> armies,
        Guid side
    )
    {
        var hex = new Hex(request.Q, request.R);
        var there = next.Where(p =>
                p.At == hex
                && (
                    request.Allied
                        ? armies.AreAllies(request.ObservingArmyId, p.ArmyId)
                        : p.SideId != side
                )
            )
            .ToList();
        // Allies don't screen from friends (decision 0055): all of theirs there are seen.
        var seen = request.PastScreen || request.Allied ? there : Sight.Screen(there).Seen;
        if (seen.Count == 0)
        {
            return (
                null,
                request.Allied
                    ? $"Hex ({request.Q}, {request.R}) holds none of the army's allies."
                    : $"Hex ({request.Q}, {request.R}) holds none of the other side's units."
            );
        }

        return (Record(request, turn, hex, PointsNow(db, seen), next, found), null);
    }

    /// <summary>
    /// A sighting (not added) of units seen in passing (decision 0057), as one of the sightings
    /// due, or why it won't do: the app found it, so it's never the Umpire's own.
    /// </summary>
    private static (Sighting? Sighting, string? Problem) Passed(
        WwgDbContext db,
        SightingRequest request,
        int turn,
        List<SightCandidate> due,
        List<UnitPlace> places
    )
    {
        var hex = new Hex(request.Q, request.R);
        var passed = due.SingleOrDefault(c =>
            c.Passing
            && c.ObservingArmyId == request.ObservingArmyId
            && c.At == hex
            && c.Allied == request.Allied
        );
        if (passed is null)
        {
            return (null, $"The army saw nothing pass by hex ({request.Q}, {request.R}).");
        }

        var units = request.PastScreen ? [.. passed.Units, .. passed.Hidden] : passed.Units;
        var sighting = Record(
            request,
            turn,
            hex,
            PointsNow(db, units),
            places,
            [(request.ObservingArmyId, hex, request.Allied)]
        );
        sighting.Whereabouts = passed.Whereabouts;
        sighting.Passing = true;
        return (sighting, null);
    }

    /// <summary>
    /// The seen units with the points this close leaves them: attrition has just changed the
    /// tracked units, not yet saved, which the positions (read from the database) don't show.
    /// </summary>
    private static List<UnitPlace> PointsNow(WwgDbContext db, List<UnitPlace> seen)
    {
        var points = db.ArmyUnits.Local.ToDictionary(u => u.Id, u => u.Points);
        return
        [
            .. seen.Select(p =>
                points.TryGetValue(p.UnitId, out var now) ? p with { Points = now } : p
            ),
        ];
    }

    private static Sighting Record(
        SightingRequest request,
        int turn,
        Hex hex,
        List<UnitPlace> seen,
        List<UnitPlace> places,
        HashSet<(Guid, Hex, bool)> found
    ) =>
        New(
            request.ObservingArmyId,
            turn,
            hex,
            new SightingShape(
                request.ShowsHex,
                request.ShowsArmies,
                request.ShowsTypes,
                request.Strength,
                request.Size,
                request.ShowsAfloat,
                request.CountsTypes
            ),
            seen,
            places,
            byUmpire: !found.Contains((request.ObservingArmyId, hex, request.Allied)),
            allied: request.Allied
        );

    /// <summary>Everything shown: what an allied sighting tells (decision 0058).</summary>
    private static readonly SightingShape Everything = new(
        ShowsHex: true,
        ShowsArmies: true,
        ShowsTypes: true,
        SightingStrength.Exact,
        Size: null,
        ShowsAfloat: true
    );

    /// <summary>
    /// A sighting (not added) of the units seen in a hex, the enemy's shaped as the Umpire chose,
    /// allies' in full with each unit (decision 0058): where it was roughly, from the observing
    /// army's nearest unit in <paramref name="places"/>.
    /// </summary>
    public static Sighting New(
        Guid observingArmyId,
        int turn,
        Hex hex,
        SightingShape shape,
        List<UnitPlace> seen,
        List<UnitPlace> places,
        bool byUmpire,
        bool allied
    )
    {
        var observer = places
            .Where(p => p.ArmyId == observingArmyId)
            .MinBy(p => p.At.Distance(hex));
        if (allied)
        {
            shape = Everything;
        }
        return new Sighting
        {
            ObservingArmyId = observingArmyId,
            Turn = turn,
            Q = hex.Q,
            R = hex.R,
            ShowsHex = shape.ShowsHex,
            Whereabouts = observer is null ? "Reported to the army" : Sight.Roughly(hex, observer),
            ArmyIds = shape.ShowsArmies ? [.. seen.Select(p => p.ArmyId).Distinct()] : null,
            // Uncounted (decision 0061), each type once, so the numbers can't be read from them.
            UnitTypes =
                !shape.ShowsTypes ? null
                : shape.CountsTypes ? [.. seen.Select(p => p.Type).Order()]
                : [.. seen.Select(p => p.Type).Distinct().Order()],
            TypesCounted = !shape.ShowsTypes || shape.CountsTypes,
            Strength = shape.Strength,
            Size = shape.Strength == SightingStrength.Rough ? shape.Size : null,
            Points = shape.Strength == SightingStrength.Exact ? seen.Sum(p => p.Points) : null,
            Afloat = shape.ShowsAfloat ? seen.Any(p => p.Afloat) : null,
            ByUmpire = byUmpire,
            Allied = allied,
            // In the sighting's hex: one in passing (decision 0057) is of where they were last seen.
            Units = allied ? Couriers.SnapshotOf(seen.Select(p => p with { At = hex })) : null,
        };
    }
}
