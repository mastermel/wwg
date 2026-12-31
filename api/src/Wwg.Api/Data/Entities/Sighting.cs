namespace Wwg.Api.Data.Entities;

/// <summary>How much of a sighted force's strength its observers learn (decision 0020).</summary>
public enum SightingStrength
{
    Hidden,

    /// <summary>A rough size, as the Umpire judged it.</summary>
    Rough,

    /// <summary>Its points.</summary>
    Exact,
}

/// <summary>A sighted force's rough size, as the Umpire judges it.</summary>
public enum ForceSize
{
    Small,
    Medium,
    Large,
}

/// <summary>
/// What an army saw of a hex of the other side's units, or of its allies' (decision 0055), for a
/// turn (decision 0020), as the Umpire
/// shaped it when that turn started: kept, drawn in full on its turn and faded for the 3 after.
/// What was seen is copied in, as it was then.
/// </summary>
internal sealed class Sighting : Entity
{
    public Guid ObservingArmyId { get; set; }

    public Army ObservingArmy { get; set; } = null!; // Set by EF Core when loaded.

    /// <summary>The turn it was made for, and seen on.</summary>
    public int Turn { get; set; }

    /// <summary>The hex; told to its observers only if <see cref="ShowsHex"/>.</summary>
    public int Q { get; set; }

    public int R { get; set; }

    public bool ShowsHex { get; set; }

    /// <summary>Where it was, roughly, from the observing army's nearest unit.</summary>
    public required string Whereabouts { get; set; }

    /// <summary>The armies seen there, if shown.</summary>
    public List<Guid>? ArmyIds { get; set; }

    /// <summary>Each unit's type, if shown; each type once if not <see cref="TypesCounted"/>.</summary>
    public List<UnitType>? UnitTypes { get; set; }

    /// <summary>
    /// Whether <see cref="UnitTypes"/> has each unit's type, counting them, or only which types
    /// were there, one or more of each (decision 0061).
    /// </summary>
    public bool TypesCounted { get; set; } = true;

    public SightingStrength Strength { get; set; }

    public ForceSize? Size { get; set; }

    /// <summary>Their points, if the strength shown is exact.</summary>
    public int? Points { get; set; }

    /// <summary>Whether they were on boats (decision 0022), if the Umpire showed it.</summary>
    public bool? Afloat { get; set; }

    /// <summary>Added by the Umpire (spies, scouting parties) rather than found by sight.</summary>
    public bool ByUmpire { get; set; }

    /// <summary>The ally whose report brought it (step 49c), or null for the army's own.</summary>
    public Guid? SharedByArmyId { get; set; }

    /// <summary>Of the army's allies rather than of the enemy (decision 0055).</summary>
    public bool Allied { get; set; }

    /// <summary>
    /// Seen during the turn but out of sight by its end (decision 0057), last in the hex.
    /// </summary>
    public bool Passing { get; set; }

    /// <summary>
    /// An allied sighting's units exactly (decision 0058), as a report's snapshot is kept (JSON of
    /// <c>SnapshotUnit</c>s, in the sighting's hex); null for the enemy's, and allied ones before.
    /// </summary>
    public string? Units { get; set; }
}
