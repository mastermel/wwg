using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Wwg.Api.Data.Entities;
using Wwg.Api.Features.Intelligence;

namespace Wwg.Api.Features.Sightings;

/// <summary>A unit in a hex another army can see (decision 0020), for the Umpire.</summary>
/// <param name="UnitId">The unit.</param>
/// <param name="ArmyId">Its army.</param>
/// <param name="Name">Its name.</param>
/// <param name="Type">Its type.</param>
/// <param name="Points">Its points.</param>
/// <param name="Afloat">Whether it's on boats, or a boat tied to a unit on them (decision 0022).</param>
/// <param name="Screening">Whether it's screening (decision 0026).</param>
public sealed record SightedUnitResponse(
    Guid UnitId,
    Guid ArmyId,
    string Name,
    UnitType Type,
    int Points,
    bool Afloat,
    bool Screening
);

/// <summary>
/// A sighting the closing turn gives (decision 0020): another side's hex an army can see, or its
/// allies' (decision 0055), for the Umpire to shape when starting the next turn.
/// </summary>
/// <param name="ObservingArmyId">The army that sees it.</param>
/// <param name="Q">The hex (axial q).</param>
/// <param name="R">The hex (axial r).</param>
/// <param name="Whereabouts">Where it is, roughly, from the army's nearest unit.</param>
/// <param name="Screened">The enemy's screening units stand in the way: perhaps a screen.</param>
/// <param name="Units">
/// The units seen there: of the enemy, only the screening ones, where some are (decision 0026);
/// of allies, all of them.
/// </param>
/// <param name="ScreenedUnits">The enemy's units there that the screen hides; none of allies.</param>
/// <param name="Allied">Whether the units are allies' (decision 0055) rather than the enemy's.</param>
/// <param name="Passing">
/// Seen during the turn but out of sight where it leaves them (decision 0057): the hex is where
/// they were last seen.
/// </param>
public sealed record SightingDueResponse(
    Guid ObservingArmyId,
    int Q,
    int R,
    string Whereabouts,
    bool Screened,
    IReadOnlyList<SightedUnitResponse> Units,
    IReadOnlyList<SightedUnitResponse> ScreenedUnits,
    bool Allied,
    bool Passing
);

/// <summary>The Umpire's shaping of one sighting, when starting the next turn (decision 0020).</summary>
/// <param name="ObservingArmyId">The army that sees it.</param>
/// <param name="Q">The hex of the other side's units, or of allies' (axial q).</param>
/// <param name="R">The hex (axial r).</param>
/// <param name="ShowsHex">Whether its observers learn the hex, or only roughly where.</param>
/// <param name="ShowsArmies">Whether they learn whose troops (army and nation).</param>
/// <param name="ShowsTypes">Whether they learn each unit's type.</param>
/// <param name="Strength">Hidden, a rough size, or their points.</param>
/// <param name="Size">The rough size, when that's what's shown.</param>
/// <param name="ShowsAfloat">Whether they learn if the force is on boats (decision 0022).</param>
/// <param name="CountsTypes">
/// Whether, shown the types, they learn how many of each (decision 0061), or only which types.
/// </param>
/// <param name="PastScreen">
/// Whether it gets past a screen in the hex (decision 0026), seeing the units it hides too.
/// </param>
/// <param name="Allied">
/// Whether it's of the army's allies in the hex (decision 0055) rather than of the enemy.
/// </param>
/// <param name="Passing">
/// Whether it's of units seen in passing (decision 0057), last seen in the hex: one of the
/// sightings due, never added by hand.
/// </param>
public sealed record SightingRequest(
    [property: JsonRequired] Guid ObservingArmyId,
    [property: JsonRequired] int Q,
    [property: JsonRequired] int R,
    [property: JsonRequired] bool ShowsHex,
    [property: JsonRequired] bool ShowsArmies,
    [property: JsonRequired] bool ShowsTypes,
    [property: JsonRequired, EnumDataType(typeof(SightingStrength))] SightingStrength Strength,
    [property: EnumDataType(typeof(ForceSize))] ForceSize? Size = null,
    bool ShowsAfloat = false,
    bool PastScreen = false,
    bool Allied = false,
    bool Passing = false,
    bool CountsTypes = true
);

/// <summary>
/// What an army saw of a hex of the other side's units, or of its allies' (decision 0055), on a
/// turn (decision 0020).
/// </summary>
/// <param name="Id">The sighting.</param>
/// <param name="ObservingArmyId">The army that saw it.</param>
/// <param name="Turn">The turn it was made for, and seen on.</param>
/// <param name="Q">The hex, if shown (axial q).</param>
/// <param name="R">The hex, if shown (axial r).</param>
/// <param name="Latitude">The hex's centre, if shown.</param>
/// <param name="Longitude">The hex's centre, if shown.</param>
/// <param name="Whereabouts">Where it was, roughly, from the army's nearest unit.</param>
/// <param name="ArmyIds">The armies seen, if shown.</param>
/// <param name="UnitTypes">
/// Each unit's type, if shown; each type once where <paramref name="TypesCounted"/> is false.
/// </param>
/// <param name="Strength">Hidden, rough or exact.</param>
/// <param name="Size">The rough size, if shown.</param>
/// <param name="Points">The points, if shown exactly.</param>
/// <param name="ByUmpire">Added by the Umpire (spies, scouting parties).</param>
/// <param name="SharedByArmyId">The ally whose report brought it, if one did.</param>
/// <param name="Afloat">Whether the force was on boats, if shown.</param>
/// <param name="Allied">Whether it was of the army's allies rather than of the enemy.</param>
/// <param name="Passing">Whether they were seen in passing, last in the hex (decision 0057).</param>
/// <param name="Units">
/// An allied sighting's units, exactly (decision 0058); null for the enemy's, and allied ones made
/// before.
/// </param>
/// <param name="TypesCounted">
/// Whether <paramref name="UnitTypes"/> has each unit's type, so counts them, or only which types
/// were there, one or more of each (decision 0061).
/// </param>
public sealed record SightingResponse(
    Guid Id,
    Guid ObservingArmyId,
    int Turn,
    int? Q,
    int? R,
    double? Latitude,
    double? Longitude,
    string Whereabouts,
    IReadOnlyList<Guid>? ArmyIds,
    IReadOnlyList<UnitType>? UnitTypes,
    SightingStrength Strength,
    ForceSize? Size,
    int? Points,
    bool ByUmpire,
    Guid? SharedByArmyId,
    bool? Afloat,
    bool Allied,
    bool Passing,
    IReadOnlyList<SnapshotUnitResponse>? Units,
    bool TypesCounted
);
