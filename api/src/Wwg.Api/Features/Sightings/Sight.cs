using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Maps;
using Wwg.Api.Features.Turns;

namespace Wwg.Api.Features.Sightings;

/// <summary>
/// A hex of the other side's units, or of its allies' (decision 0055), that an army can see, where
/// a turn leaves the units.
/// </summary>
/// <param name="ObservingArmyId">The army that sees it.</param>
/// <param name="At">The hex.</param>
/// <param name="Observer">Its unit nearest the hex, for where it is roughly.</param>
/// <param name="Screened">The enemy's screening units stand in the way: perhaps a screen.</param>
/// <param name="Units">
/// The units seen there: of the enemy, only those screening, where some are (decision 0026); of
/// allies, all of them.
/// </param>
/// <param name="Hidden">The enemy's units there that the screen hides; none of allies.</param>
/// <param name="Allied">Whether the units are allies' rather than the enemy's.</param>
/// <param name="Passing">
/// Seen during the turn but not where it leaves them (decision 0057): <paramref name="At"/> is
/// where they were last seen, and <paramref name="Observer"/> where its unit was then.
/// </param>
internal sealed record SightCandidate(
    Guid ObservingArmyId,
    Hex At,
    UnitPlace Observer,
    bool Screened,
    List<UnitPlace> Units,
    List<UnitPlace> Hidden,
    bool Allied = false,
    bool Passing = false
)
{
    /// <summary>Where it is roughly, from the observer, as its observers are told.</summary>
    public string Whereabouts
    {
        get
        {
            var roughly = Sight.Roughly(At, Observer);
            return Passing
                ? $"Seen passing, {char.ToLowerInvariant(roughly[0])}{roughly[1..]}"
                : roughly;
        }
    }
}

/// <summary>When a unit was last seen in passing, in what, and whether hidden (decision 0057).</summary>
internal sealed record LastSight(double When, SightCandidate Seen, bool Hidden);

/// <summary>
/// What units can see (the rules, §K.1; decision 0020), by the map's terrain only: from flat ground
/// the next hex, from a low hill 2, a high hill 3, a mountain 4; a hill hex blocks the view beyond
/// it unless the observer stands higher.
/// </summary>
internal static class Sight
{
    public static int Elevation(Terrain terrain) =>
        terrain switch
        {
            Terrain.LowHill => 1,
            Terrain.HighHill => 2,
            Terrain.Mountain => 3,
            _ => 0,
        };

    /// <summary>Whether a unit in one hex can see into another.</summary>
    public static bool Sees(Func<Hex, Terrain> ground, Hex from, Hex to) =>
        Between(ground, from, to) is not null;

    /// <summary>
    /// The hexes between two (neither end), if the view from one reaches the other; else null.
    /// </summary>
    private static List<Hex>? Between(Func<Hex, Terrain> ground, Hex from, Hex to)
    {
        var eye = Elevation(ground(from));
        var distance = from.Distance(to);
        if (distance > eye + 1)
        {
            return null;
        }

        var between = Line(from, to).Skip(1).SkipLast(1).ToList();
        // Only an observer above flat ground sees past the next hex: a hill as high blocks it.
        return between.Any(hex => Elevation(ground(hex)) >= eye) ? null : between;
    }

    /// <summary>The hexes on the straight line from one hex to another, both ends included.</summary>
    public static IEnumerable<Hex> Line(Hex from, Hex to)
    {
        var steps = from.Distance(to);
        for (var i = 0; i <= steps; i++)
        {
            // Nudged off the corners, so a line along hex edges always picks the same side.
            var t = steps == 0 ? 0 : (double)i / steps;
            var q = from.Q + ((to.Q - from.Q) * t) + 1e-6;
            var r = from.R + ((to.R - from.R) * t) + 1e-6;
            yield return Round(q, r);
        }
    }

    private static Hex Round(double q, double r)
    {
        var s = -q - r;
        var (rq, rr, rs) = (Math.Round(q), Math.Round(r), Math.Round(s));
        var (dq, dr, ds) = (Math.Abs(rq - q), Math.Abs(rr - r), Math.Abs(rs - s));
        if (dq > dr && dq > ds)
        {
            rq = -rr - rs;
        }
        else if (dr > ds)
        {
            rr = -rq - rs;
        }

        return new Hex((int)rq, (int)rr);
    }

    /// <summary>
    /// Every army's sightings where the units are: each hex of the other side's units, and each
    /// hex of its allies' (decision 0055), that one of its units can see, with its nearest
    /// observer, by army, then the enemy's before allies', then hex.
    /// </summary>
    public static List<SightCandidate> Candidates(
        IReadOnlyList<UnitPlace> places,
        Func<Hex, Terrain> ground,
        IReadOnlyDictionary<Guid, ArmyKin> armies
    )
    {
        var candidates = new List<SightCandidate>();
        foreach (var army in places.GroupBy(p => p.ArmyId))
        {
            var side = army.First().SideId;
            var enemy = places.Where(p => p.SideId != side).GroupBy(p => p.At);
            var allied = places.Where(p => armies.AreAllies(army.Key, p.ArmyId)).GroupBy(p => p.At);
            foreach (
                var (hex, isAllied) in enemy
                    .Select(h => (h, false))
                    .Concat(allied.Select(h => (h, true)))
            )
            {
                var seeing = army.Select(o =>
                        (Observer: o, Between: Between(ground, o.At, hex.Key))
                    )
                    .Where(x => x.Between is not null)
                    .OrderBy(x => x.Observer.At.Distance(hex.Key))
                    .ToList();
                if (seeing.Count == 0)
                {
                    continue;
                }

                // The enemy's screen stands in the way of either; allies don't screen from friends.
                var screened = seeing.All(x =>
                    x.Between!.Any(h =>
                        places.Any(p => p.At == h && p.SideId != side && p.Screening)
                    )
                );
                var (seen, hidden) = isAllied
                    ? (hex.ToList(), new List<UnitPlace>())
                    : Screen([.. hex]);
                candidates.Add(
                    new(
                        army.Key,
                        hex.Key,
                        seeing[0].Observer,
                        screened && seeing[0].Between!.Count > 0,
                        seen,
                        hidden,
                        isAllied
                    )
                );
            }
        }

        return
        [
            .. candidates
                .OrderBy(c => c.ObservingArmyId)
                .ThenBy(c => c.Allied)
                .ThenBy(c => c.At.R)
                .ThenBy(c => c.At.Q),
        ];
    }

    /// <summary>
    /// The units seen in passing (decision 0057): those of the other side, or of the army's allies,
    /// that an army's units see at some moment of the turn, while they or the observer are on the
    /// move, but don't see where the turn leaves them (<paramref name="atEnd"/>). Each unit goes
    /// along its route (its hex as the turn began, then each step) at an even pace over the whole
    /// turn, crossing into each hex halfway through its step. One per army, hex where last seen,
    /// and side, ordered as <see cref="Candidates"/>.
    /// </summary>
    public static List<SightCandidate> Passing(
        IReadOnlyList<UnitPlace> places,
        IReadOnlyDictionary<Guid, List<Hex>> routes,
        Func<Hex, Terrain> ground,
        IReadOnlyDictionary<Guid, ArmyKin> armies,
        IReadOnlyList<SightCandidate> atEnd
    )
    {
        var route = places.ToDictionary(
            p => p.UnitId,
            p => routes.TryGetValue(p.UnitId, out var r) && r.Count > 1 ? r : [p.At]
        );
        var covered = atEnd
            .SelectMany(c =>
                c.Units.Concat(c.Hidden).Select(u => (c.ObservingArmyId, c.Allied, u.UnitId))
            )
            .ToHashSet();
        // Each unit's last sight by each army.
        var last = new Dictionary<(Guid Army, bool Allied, Guid Unit), LastSight>();
        foreach (var t in Moments(route.Values))
        {
            var moved = route.Where(r => Step(r.Value, t) > 0).Select(r => r.Key).ToHashSet();
            if (moved.Count == 0)
            {
                continue;
            }

            var then = places
                .Select(p => p with { At = route[p.UnitId][Step(route[p.UnitId], t)] })
                .ToList();
            foreach (var seen in Candidates(then, ground, armies))
            {
                var observerMoved = moved.Contains(seen.Observer.UnitId);
                foreach (
                    var (unit, hidden) in seen
                        .Units.Select(u => (u, false))
                        .Concat(seen.Hidden.Select(u => (u, true)))
                )
                {
                    var key = (seen.ObservingArmyId, seen.Allied, unit.UnitId);
                    if (
                        (observerMoved || moved.Contains(unit.UnitId))
                        && !covered.Contains(key)
                        // Seen outright earlier beats hidden later.
                        && !(hidden && last.TryGetValue(key, out var was) && !was.Hidden)
                    )
                    {
                        last[key] = new(t, seen, hidden);
                    }
                }
            }
        }

        return Merged(last);
    }

    /// <summary>Which hex of its route a unit is in at a moment of the turn (0–1).</summary>
    private static int Step(List<Hex> route, double t) =>
        Math.Min(route.Count - 1, (int)Math.Floor((t * (route.Count - 1)) + 0.5));

    /// <summary>
    /// A moment between each two where anyone crosses into a hex: between two, nothing changes.
    /// </summary>
    private static List<double> Moments(IEnumerable<List<Hex>> routes)
    {
        var crossings = routes
            .SelectMany(r =>
                Enumerable.Range(1, r.Count - 1).Select(k => (k - 0.5) / (r.Count - 1))
            )
            .Append(0)
            .Append(1)
            .Distinct()
            .Order()
            .ToList();
        return [.. crossings.Zip(crossings.Skip(1), (a, b) => (a + b) / 2)];
    }

    /// <summary>
    /// The units last seen in passing, one sighting per army, hex and side, ordered as
    /// <see cref="Candidates"/>.
    /// </summary>
    private static List<SightCandidate> Merged(
        Dictionary<(Guid Army, bool Allied, Guid Unit), LastSight> last
    ) =>
        [
            .. last.GroupBy(l => (l.Key.Army, l.Value.Seen.At, l.Key.Allied))
                .Select(g =>
                {
                    var latest = g.MaxBy(l => l.Value.When).Value.Seen;
                    var units = g.Select(l => l.Key.Unit).ToHashSet();
                    var hidden = g.Where(l => l.Value.Hidden).Select(l => l.Key.Unit).ToHashSet();
                    var inHex = g.Select(l => l.Value.Seen)
                        .SelectMany(s => s.Units.Concat(s.Hidden))
                        .Where(u => units.Contains(u.UnitId))
                        .DistinctBy(u => u.UnitId)
                        .ToList();
                    return new SightCandidate(
                        g.Key.Army,
                        g.Key.At,
                        latest.Observer,
                        g.Any(l => l.Value.Seen.Screened),
                        [.. inHex.Where(u => !hidden.Contains(u.UnitId))],
                        [.. inHex.Where(u => hidden.Contains(u.UnitId))],
                        g.Key.Allied,
                        Passing: true
                    );
                })
                // Hidden in passing alone: nothing was seen to prompt a sighting.
                .Where(c => c.Units.Count > 0)
                .OrderBy(c => c.ObservingArmyId)
                .ThenBy(c => c.Allied)
                .ThenBy(c => c.At.R)
                .ThenBy(c => c.At.Q),
        ];

    /// <summary>
    /// What a hex's units show the enemy (decision 0026): where some are screening, only they're
    /// seen, and the rest are hidden behind them.
    /// </summary>
    public static (List<UnitPlace> Seen, List<UnitPlace> Hidden) Screen(List<UnitPlace> units) =>
        units.Any(u => u.Screening)
            ? ([.. units.Where(u => u.Screening)], [.. units.Where(u => !u.Screening)])
            : (units, []);

    /// <summary>Where a hex is from a unit, roughly: "2 hexes north-east of Imperial Guard".</summary>
    public static string Roughly(Hex at, UnitPlace from)
    {
        var distance = from.At.Distance(at);
        if (distance == 0)
        {
            return $"In {from.Name}'s hex";
        }

        // Flat-topped hexes: x east, y south, in hex widths.
        var x = 1.5 * (at.Q - from.At.Q);
        var y = Math.Sqrt(3) * (at.R - from.At.R + ((at.Q - from.At.Q) / 2.0));
        var bearing = (Math.Atan2(x, -y) * 180 / Math.PI + 360) % 360;
        string[] compass =
        [
            "north",
            "north-east",
            "east",
            "south-east",
            "south",
            "south-west",
            "west",
            "north-west",
        ];
        var direction = compass[(int)Math.Round(bearing / 45) % 8];
        return $"{distance} {(distance == 1 ? "hex" : "hexes")} {direction} of {from.Name}";
    }
}
