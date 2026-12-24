using System.Reflection;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Mostrar.Application.Abstractions;
using Mostrar.Domain.Common;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Platform;

namespace Mostrar.Infrastructure.Persistence.Auditing;

/// <summary>
/// The save pipeline's rules for audited records (spec §0 "Audit" and "Delete"):
/// fills created/updated stamps, company and branch defaults, bumps Version, turns deletes into soft deletes,
/// and records old and new values for the audit log.
/// </summary>
internal static class AuditTrail
{
    /// <summary>Stamps that change on every save; they would only be noise in the audit log.</summary>
    private static readonly HashSet<string> NotLogged =
    [
        nameof(IAuditable.CreatedAtUtc), nameof(IAuditable.CreatedById),
        nameof(IAuditable.UpdatedAtUtc), nameof(IAuditable.UpdatedById),
        nameof(ISoftDeletable.DeletedAtUtc), nameof(ISoftDeletable.DeletedById),
        nameof(IVersioned.Version),
    ];

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = false };

    internal sealed record PendingAudit(EntityEntry Entry, AuditAction Action, Dictionary<string, (object? Old, object? New)> Changes);

    /// <summary>Run before saving. Returns what to write to the audit log once the rows have their ids.</summary>
    public static List<PendingAudit> StampAndCapture(ChangeTracker tracker, ICurrentUser user, DateTime now)
    {
        var pending = new List<PendingAudit>();

        var entries = tracker.Entries().Where(e => e.Entity is IAuditable).ToList();
        foreach (var entry in entries)
        {
            switch (entry.State)
            {
                case EntityState.Added:
                    Set(entry, nameof(IAuditable.CreatedAtUtc), now);
                    Set(entry, nameof(IAuditable.CreatedById), user.UserId);
                    Set(entry, nameof(IAuditable.UpdatedAtUtc), now);
                    Set(entry, nameof(IAuditable.UpdatedById), user.UserId);
                    if (entry.Entity is IVersioned)
                    {
                        Set(entry, nameof(IVersioned.Version), 1);
                    }

                    if (entry.Entity is ICompanyOwned { CompanyId: 0 })
                    {
                        Set(entry, nameof(ICompanyOwned.CompanyId), user.CompanyId
                            ?? throw new InvalidOperationException($"Cannot create {entry.Metadata.ClrType.Name}: no company. Set CompanyId or sign in."));
                    }

                    if (entry.Entity is IBranchOwned { BranchId: null } && user.BranchId is not null)
                    {
                        Set(entry, nameof(IBranchOwned.BranchId), user.BranchId);
                    }

                    pending.Add(new PendingAudit(entry, AuditAction.Created, []));
                    break;

                case EntityState.Modified:
                    var changes = ChangedValues(entry);
                    Touch(entry, user, now);
                    if (changes.Count > 0)
                    {
                        pending.Add(new PendingAudit(entry, AuditAction.Updated, changes));
                    }

                    break;

                case EntityState.Deleted when entry.Entity is ISoftDeletable:
                    // Never erase: hide the row instead.
                    entry.State = EntityState.Modified;
                    foreach (var p in entry.Properties)
                    {
                        p.IsModified = false;
                    }

                    Set(entry, nameof(ISoftDeletable.IsDeleted), true);
                    Set(entry, nameof(ISoftDeletable.DeletedAtUtc), now);
                    Set(entry, nameof(ISoftDeletable.DeletedById), user.UserId);
                    Touch(entry, user, now);
                    pending.Add(new PendingAudit(entry, AuditAction.Deleted, new() { [nameof(ISoftDeletable.IsDeleted)] = (false, true) }));
                    break;

                case EntityState.Deleted:
                    pending.Add(new PendingAudit(entry, AuditAction.Deleted, []));
                    break;
            }
        }

        // Task F.46: a changed row raises its document's Version too, once however many rows changed (after the loop: deletes are updates by now).
        foreach (var (type, id) in entries.Where(e => e.State is EntityState.Added or EntityState.Modified)
            .Select(e => e.Entity).OfType<IDocumentPart>().Select(p => p.Document).Distinct().ToList())
        {
            var document = entries.SingleOrDefault(e => e.Metadata.ClrType == type && ((AuditableEntity)e.Entity).Id == id)
                ?? throw new InvalidOperationException($"Load the {type.Name} before saving its rows.");
            if (document.State != EntityState.Added)
            {
                Touch(document, user, now);
            }
        }

        return pending;
    }

    /// <summary>Run after the first save, when new rows have their database ids.</summary>
    public static IEnumerable<AuditLog> BuildRows(IEnumerable<PendingAudit> pending, ICurrentUser user, DateTime now)
    {
        foreach (var p in pending)
        {
            var changes = p.Action == AuditAction.Created ? CreatedValues(p.Entry) : p.Changes;
            var payload = changes.ToDictionary(
                c => c.Key,
                c => p.Action == AuditAction.Created ? new { @new = c.Value.New } : (object)new { old = c.Value.Old, @new = c.Value.New });

            var companyId = p.Entry.Entity switch
            {
                ICompanyOwned owned => owned.CompanyId,
                Company company => company.Id,
                _ => user.CompanyId,
            };

            yield return new AuditLog(
                now,
                user.UserId,
                companyId,
                p.Entry.Metadata.ClrType.Name,
                Convert.ToString(p.Entry.Property("Id").CurrentValue, System.Globalization.CultureInfo.InvariantCulture) ?? string.Empty,
                p.Action,
                JsonSerializer.Serialize(payload, Json));
        }
    }

    private static Dictionary<string, (object? Old, object? New)> ChangedValues(EntityEntry entry) =>
        entry.Properties
            .Where(p => p.IsModified && IsLogged(p) && !Equals(p.OriginalValue, p.CurrentValue))
            .ToDictionary(p => p.Metadata.Name, p => (p.OriginalValue, p.CurrentValue));

    private static Dictionary<string, (object? Old, object? New)> CreatedValues(EntityEntry entry) =>
        entry.Properties
            .Where(p => IsLogged(p) && p.Metadata.Name != "Id")
            .ToDictionary(p => p.Metadata.Name, p => ((object?)null, p.CurrentValue));

    private static bool IsLogged(PropertyEntry p) =>
        !NotLogged.Contains(p.Metadata.Name)
        && p.Metadata.PropertyInfo?.GetCustomAttribute<NotAuditedAttribute>() is null;

    private static void Touch(EntityEntry entry, ICurrentUser user, DateTime now)
    {
        Set(entry, nameof(IAuditable.UpdatedAtUtc), now);
        Set(entry, nameof(IAuditable.UpdatedById), user.UserId);
        if (entry.Entity is IVersioned)
        {
            // Original + 1, so a retry never double-counts. The original value is what EF checks in the WHERE clause.
            var version = entry.Property(nameof(IVersioned.Version));
            version.CurrentValue = (int)version.OriginalValue! + 1;
        }
    }

    private static void Set(EntityEntry entry, string property, object? value) => entry.Property(property).CurrentValue = value;
}
