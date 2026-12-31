using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Wwg.Api.Data.Entities;
using Wwg.Api.Infrastructure;

namespace Wwg.Api.Features.Intelligence;

/// <summary>
/// A commander's report to an ally (decision 0020), carried by courier: a hand-written message only
/// (decision 0037).
/// </summary>
/// <param name="ToArmyId">The ally: another army of the same side.</param>
/// <param name="Note">The message.</param>
public sealed record SendReportRequest(
    [property: JsonRequired] Guid ToArmyId,
    [property: Trimmed, Required, StringLength(1000)] string Note
);

/// <summary>A unit as a report's snapshot has it.</summary>
/// <param name="Name">Its name.</param>
/// <param name="Type">Its type.</param>
/// <param name="Q">Its hex (axial q).</param>
/// <param name="R">Its hex (axial r).</param>
/// <param name="Latitude">The hex's centre.</param>
/// <param name="Longitude">The hex's centre.</param>
/// <param name="Points">Its points.</param>
/// <param name="ArmyId">Its army (which may since have left the campaign).</param>
public sealed record SnapshotUnitResponse(
    string Name,
    UnitType Type,
    int Q,
    int R,
    double Latitude,
    double Longitude,
    int Points,
    Guid ArmyId
);

/// <summary>
/// A report between allies, or from the Umpire (decision 0035), as its sender, its recipient or the
/// Umpire sees it.
/// </summary>
/// <param name="Id">The report.</param>
/// <param name="FromArmyId">The sender's army; null for the Umpire's.</param>
/// <param name="FromUmpire">The Umpire's own report: no courier, it arrived at once.</param>
/// <param name="ToArmyId">The recipient's army.</param>
/// <param name="SentTurn">The turn it was sent in.</param>
/// <param name="ArrivedTurn">The turn it arrived for, once it has.</param>
/// <param name="Status">On its way, arrived, or stopped (a sender isn't told which).</param>
/// <param name="Note">Its note, if any.</param>
/// <param name="Snapshot">The units as they were, if sent: the sender's, or those the Umpire chose.</param>
/// <param name="SightingCount">How many sightings it carries.</param>
public sealed record ReportResponse(
    Guid Id,
    Guid? FromArmyId,
    bool FromUmpire,
    Guid ToArmyId,
    int SentTurn,
    int? ArrivedTurn,
    CourierStatus? Status,
    string? Note,
    IReadOnlyList<SnapshotUnitResponse>? Snapshot,
    int SightingCount
);

/// <summary>Why a courier on its way doesn't ride on (decision 0033).</summary>
public enum CourierWaiting
{
    /// <summary>The recipient's army has no Commander in Chief on the map.</summary>
    NoCommanderInChief,

    /// <summary>No way the courier can ride gets to the recipient's Commander in Chief.</summary>
    NoWay,
}

/// <summary>The Umpire cancelling a courier (decision 0033).</summary>
/// <param name="Note">Why: captured, lost, killed. Only the Umpire and Admins see it.</param>
public sealed record StopCourierRequest(
    [property: Trimmed, Required, StringLength(500)] string Note
);

/// <summary>A courier, on its way or done, for the Umpire (decisions 0020 and 0033).</summary>
/// <param name="ReportId">The report it carries.</param>
/// <param name="FromArmyId">The sender's army.</param>
/// <param name="ToArmyId">The recipient's army.</param>
/// <param name="FromCommanderInChief">The sender's Commander in Chief now, by name, if any.</param>
/// <param name="ToCommanderInChief">The recipient's Commander in Chief now, by name, if any.</param>
/// <param name="SentTurn">The turn it was sent in.</param>
/// <param name="Status">On its way, arrived, or cancelled.</param>
/// <param name="Q">Its hex (axial q): where it is, or where it arrived or was cancelled.</param>
/// <param name="R">Its hex (axial r).</param>
/// <param name="Latitude">The hex's centre.</param>
/// <param name="Longitude">The hex's centre.</param>
/// <param name="ArrivesNext">On its way, it arrives as the next turn starts.</param>
/// <param name="AmongTheEnemy">On its way, units of the other side are in its hex: the Umpire's to cancel or let through.</param>
/// <param name="TurnsToRide">On its way, how many turns' ride it has left to where the recipient's Commander in Chief is now (null if it's waiting).</param>
/// <param name="Waiting">On its way, why it doesn't ride on, if it doesn't.</param>
/// <param name="ArrivedTurn">The turn it arrived for, if it has.</param>
/// <param name="StoppedTurn">The turn it was cancelled in, if it was.</param>
/// <param name="StoppedNote">Why it was cancelled, if it was.</param>
/// <param name="StoppedBy">Who cancelled it, by name (null once their account is deleted).</param>
/// <param name="Note">The report's note, if any.</param>
/// <param name="IncludesSnapshot">Whether the report carries the sender's units.</param>
/// <param name="SightingCount">How many sightings the report carries.</param>
public sealed record CourierResponse(
    Guid ReportId,
    Guid FromArmyId,
    Guid ToArmyId,
    string? FromCommanderInChief,
    string? ToCommanderInChief,
    int SentTurn,
    CourierStatus Status,
    int Q,
    int R,
    double Latitude,
    double Longitude,
    bool ArrivesNext,
    bool AmongTheEnemy,
    double? TurnsToRide,
    CourierWaiting? Waiting,
    int? ArrivedTurn,
    int? StoppedTurn,
    string? StoppedNote,
    string? StoppedBy,
    string? Note,
    bool IncludesSnapshot,
    int SightingCount
);

/// <summary>
/// The Umpire's report to an army (decision 0035), arriving at once: a note, where some of its
/// side's units are, and sightings of some of the other side's or of its allies' (decision 0055).
/// Each as the open turn started.
/// </summary>
/// <param name="Note">A note, if any.</param>
/// <param name="Positions">Units of the recipient's side, whose hexes it learns exactly.</param>
/// <param name="Sightings">
/// Sightings of the other side's units or of its allies', one per hex, shaped as the Umpire
/// chooses.
/// </param>
public sealed record SendUmpireReportRequest(
    [property: Trimmed, StringLength(1000)] string? Note,
    [property: JsonRequired] IReadOnlyList<Guid> Positions,
    [property: JsonRequired] IReadOnlyList<UmpireSightingRequest> Sightings
);

/// <summary>
/// A sighting in the Umpire's report (decision 0035): of the chosen units of the other side, or of
/// the recipient's allies (decision 0055), all in one hex, shaped as the Umpire's sightings are as
/// a turn starts (decision 0020).
/// </summary>
/// <param name="UnitIds">The units it's of, in one hex (not the rest of the hex).</param>
/// <param name="ShowsHex">Whether the recipient learns the hex, or only roughly where.</param>
/// <param name="ShowsArmies">Whether they learn whose troops (army and nation).</param>
/// <param name="ShowsTypes">Whether they learn each unit's type.</param>
/// <param name="Strength">Hidden, a rough size, or their points.</param>
/// <param name="Size">The rough size, when that's what's shown.</param>
/// <param name="ShowsAfloat">Whether they learn if the force is on boats.</param>
/// <param name="Allied">Whether it's of the recipient's allies rather than of the enemy.</param>
/// <param name="CountsTypes">
/// Whether, shown the types, they learn how many of each (decision 0061), or only which types.
/// </param>
public sealed record UmpireSightingRequest(
    [property: JsonRequired] IReadOnlyList<Guid> UnitIds,
    [property: JsonRequired] bool ShowsHex,
    [property: JsonRequired] bool ShowsArmies,
    [property: JsonRequired] bool ShowsTypes,
    [property: JsonRequired, EnumDataType(typeof(SightingStrength))] SightingStrength Strength,
    [property: EnumDataType(typeof(ForceSize))] ForceSize? Size = null,
    bool ShowsAfloat = false,
    bool Allied = false,
    bool CountsTypes = true
);
