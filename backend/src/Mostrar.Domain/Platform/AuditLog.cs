namespace Mostrar.Domain.Platform;

public enum AuditAction
{
    Created = 1,
    Updated = 2,
    Deleted = 3,
}

/// <summary>
/// One create, edit or delete of an audited record, with old and new values (spec §0 "Audit").
/// Written only by the save pipeline. Kept forever (decided 18 Nov 2026).
/// </summary>
public class AuditLog
{
    public const int EntityTypeMaxLength = 100;
    public const int EntityIdMaxLength = 50;

    public long Id { get; private set; }

    public DateTime OccurredAtUtc { get; private set; }

    /// <summary>Who made the change (null = system, before login exists).</summary>
    public long? UserId { get; private set; }

    public long? CompanyId { get; private set; }

    /// <summary>For example "Branch".</summary>
    public string EntityType { get; private set; } = string.Empty;

    public string EntityId { get; private set; } = string.Empty;

    public AuditAction Action { get; private set; }

    /// <summary>JSON: { "Name": { "old": "A", "new": "B" } }.</summary>
    public string Changes { get; private set; } = "{}";

    private AuditLog()
    {
    }

    public AuditLog(DateTime occurredAtUtc, long? userId, long? companyId, string entityType, string entityId, AuditAction action, string changes)
    {
        OccurredAtUtc = occurredAtUtc;
        UserId = userId;
        CompanyId = companyId;
        EntityType = entityType;
        EntityId = entityId;
        Action = action;
        Changes = changes;
    }
}
