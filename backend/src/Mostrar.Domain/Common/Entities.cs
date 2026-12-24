namespace Mostrar.Domain.Common;

/// <summary>Created/updated stamps. Filled automatically on save (never by hand).</summary>
public interface IAuditable
{
    DateTime CreatedAtUtc { get; }
    long? CreatedById { get; }
    DateTime UpdatedAtUtc { get; }
    long? UpdatedById { get; }
}

/// <summary>Deleting only hides the row (spec §0 "Delete"). Queries hide deleted rows automatically.</summary>
public interface ISoftDeletable
{
    bool IsDeleted { get; }
    DateTime? DeletedAtUtc { get; }
    long? DeletedById { get; }
}

/// <summary>App-managed concurrency token (CLAUDE.md rule 7): a save fails if someone else saved first.</summary>
public interface IVersioned
{
    int Version { get; }
}

/// <summary>
/// A row of a document (task F.46): adding, changing or removing it also raises the document's own Version, so a phone that still
/// shows the old rows is refused. Implement it explicitly, so EF does not map it. Load the document before saving its rows.
/// </summary>
public interface IDocumentPart
{
    (Type Type, long Id) Document { get; }
}

/// <summary>Belongs to one company. Queries only ever see the current user's company.</summary>
public interface ICompanyOwned
{
    long CompanyId { get; }
}

/// <summary>Business documents also carry a branch (spec §0 "Branch").</summary>
public interface IBranchOwned
{
    long? BranchId { get; }
}

/// <summary>
/// A record with a person responsible for it (for example the salesperson on a lead). "Own" data scope shows
/// records the user created or that are assigned to them.
/// </summary>
public interface IAssignable
{
    long? AssignedToId { get; }
}

/// <summary>Leave a property out of the audit log (for example a password hash).</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class NotAuditedAttribute : Attribute;

/// <summary>
/// Base for every stored record that is audited, soft-deleted and versioned.
/// The stamps have private setters: only the save pipeline (Infrastructure) sets them, through EF.
/// </summary>
public abstract class AuditableEntity : IAuditable, ISoftDeletable, IVersioned
{
    public long Id { get; protected set; }

    public DateTime CreatedAtUtc { get; private set; }

    public long? CreatedById { get; private set; }

    public DateTime UpdatedAtUtc { get; private set; }

    public long? UpdatedById { get; private set; }

    public bool IsDeleted { get; private set; }

    public DateTime? DeletedAtUtc { get; private set; }

    public long? DeletedById { get; private set; }

    public int Version { get; private set; }
}

/// <summary>Base for business records: audited, soft-deleted, versioned and owned by a company.</summary>
public abstract class CompanyEntity : AuditableEntity, ICompanyOwned
{
    /// <summary>Set from the current user's company on create when left at 0.</summary>
    public long CompanyId { get; protected set; }
}

/// <summary>Base for business documents: also carries the branch (default: the user's branch).</summary>
public abstract class BranchEntity : CompanyEntity, IBranchOwned
{
    public long? BranchId { get; protected set; }
}
