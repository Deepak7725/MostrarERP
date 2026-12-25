using Mostrar.Domain.Common;

namespace Mostrar.Domain.Workflow;

/// <summary>The company's workflow rules (spec §2.8). One row per company.</summary>
public class WorkflowSettings : CompanyEntity
{
    public const int DefaultQuoteValidityDays = 15;
    public const int MaxQuoteValidityDays = 365;
    public const int DefaultMaxAttachmentMb = 10;
    public const int MaxAttachmentMbLimit = 50;

    /// <summary>A new quotation is valid for this many days.</summary>
    public int QuoteValidityDays { get; private set; } = DefaultQuoteValidityDays;

    /// <summary>
    /// Share of the order value that must be paid before production starts. 0 = no rule (the default, decided
    /// 19 Nov 2026). Nobody can start production below it, not even the Owner.
    /// </summary>
    public decimal AdvancePercent { get; private set; }

    /// <summary>Whether stock may go below zero (default No).</summary>
    public bool AllowNegativeStock { get; private set; }

    /// <summary>An open lead must always have a next follow-up date (default Yes).</summary>
    public bool FollowUpRequired { get; private set; } = true;

    /// <summary>Largest file that can be attached to a record, in MB (spec §0 "Detail pages"; default 10, decided 19 Nov 2026).</summary>
    public int MaxAttachmentMb { get; private set; } = DefaultMaxAttachmentMb;

    public const int DefaultWalkEyeHeightMm = 1600;
    public const int MinWalkEyeHeightMm = 1000;
    public const int MaxWalkEyeHeightMm = 2000;

    /// <summary>Site designer walk mode: the camera's height above the floor (task D.6, docs/06 §10). Edited on the Design library page.</summary>
    public int WalkEyeHeightMm { get; private set; } = DefaultWalkEyeHeightMm;

    public void SetWalkEyeHeight(int mm)
    {
        if (mm is < MinWalkEyeHeightMm or > MaxWalkEyeHeightMm)
        {
            throw new ArgumentException($"Enter {MinWalkEyeHeightMm:N0} to {MaxWalkEyeHeightMm:N0} mm.", nameof(mm));
        }

        WalkEyeHeightMm = mm;
    }

    private WorkflowSettings()
    {
    }

    public WorkflowSettings(long companyId) => CompanyId = companyId;

    public void Update(int quoteValidityDays, decimal advancePercent, bool allowNegativeStock, bool followUpRequired, int maxAttachmentMb)
    {
        if (maxAttachmentMb is < 1 or > MaxAttachmentMbLimit)
        {
            throw new ArgumentException($"Enter 1 to {MaxAttachmentMbLimit} MB.", nameof(maxAttachmentMb));
        }

        if (quoteValidityDays is < 1 or > MaxQuoteValidityDays)
        {
            throw new ArgumentException($"Enter 1 to {MaxQuoteValidityDays} days.", nameof(quoteValidityDays));
        }

        if (advancePercent is < 0 or > 100)
        {
            throw new ArgumentException("Enter a % from 0 to 100.", nameof(advancePercent));
        }

        QuoteValidityDays = quoteValidityDays;
        AdvancePercent = advancePercent;
        AllowNegativeStock = allowNegativeStock;
        FollowUpRequired = followUpRequired;
        MaxAttachmentMb = maxAttachmentMb;
    }
}

/// <summary>The records whose status names can be renamed (process map §2).</summary>
public enum StatusRecord
{
    Lead = 1,
    Quotation = 2,
    Design = 3,
    SalesOrder = 4,
    JobCard = 5,
    PurchaseOrder = 6,
    Invoice = 7,
    ShopDesign = 8,
    Challan = 9,
    Installation = 10,
}

/// <summary>
/// The fixed statuses of each record (process map §2): the key never changes; only the name shown can be renamed in
/// Settings → Workflow. Later modules use these keys as their status values.
/// </summary>
public static class Statuses
{
    public sealed record Status(StatusRecord Record, string Key, string DefaultName);

    public static IReadOnlyList<(StatusRecord Record, string Name)> Records { get; } =
    [
        (StatusRecord.Lead, "Lead"),
        (StatusRecord.Quotation, "Quotation"),
        (StatusRecord.Design, "Design"),
        (StatusRecord.SalesOrder, "Sales order"),
        (StatusRecord.JobCard, "Job card"),
        (StatusRecord.PurchaseOrder, "Purchase order"),
        (StatusRecord.Invoice, "Invoice"),
        (StatusRecord.ShopDesign, "Shop design"),
        (StatusRecord.Challan, "Delivery challan"),
        (StatusRecord.Installation, "Installation"),
    ];

    public static IReadOnlyList<Status> All { get; } =
    [
        new(StatusRecord.Lead, "New", "New"),
        new(StatusRecord.Lead, "Contacted", "Contacted"),
        new(StatusRecord.Lead, "RequirementTaken", "Requirement taken"),
        new(StatusRecord.Lead, "Quoted", "Quoted"),
        new(StatusRecord.Lead, "Won", "Won"),
        new(StatusRecord.Lead, "Lost", "Lost"),
        new(StatusRecord.Lead, "OnHold", "On hold"),
        new(StatusRecord.Quotation, "Draft", "Draft"),
        new(StatusRecord.Quotation, "PendingApproval", "Pending approval"),
        new(StatusRecord.Quotation, "Sent", "Sent"),
        new(StatusRecord.Quotation, "Approved", "Approved"),
        new(StatusRecord.Quotation, "Converted", "Converted to order"),
        new(StatusRecord.Quotation, "Revised", "Revised"),
        new(StatusRecord.Quotation, "Expired", "Expired"),
        new(StatusRecord.Quotation, "Rejected", "Rejected"),
        new(StatusRecord.Design, "InDesign", "In design"),
        new(StatusRecord.Design, "SentForApproval", "Sent for approval"),
        new(StatusRecord.Design, "Approved", "Approved"),
        new(StatusRecord.Design, "ChangesAsked", "Changes asked"),
        new(StatusRecord.SalesOrder, "Confirmed", "Confirmed"),
        new(StatusRecord.SalesOrder, "InProduction", "In production"),
        new(StatusRecord.SalesOrder, "Ready", "Ready"),
        new(StatusRecord.SalesOrder, "Dispatched", "Dispatched"),
        new(StatusRecord.SalesOrder, "Installed", "Installed"),
        new(StatusRecord.SalesOrder, "Closed", "Closed"),
        new(StatusRecord.SalesOrder, "OnHold", "On hold"),
        new(StatusRecord.SalesOrder, "Cancelled", "Cancelled"),
        new(StatusRecord.JobCard, "Open", "Open"),
        new(StatusRecord.JobCard, "InProduction", "In production"),
        new(StatusRecord.JobCard, "QC", "QC"),
        new(StatusRecord.JobCard, "Packed", "Packed"),
        new(StatusRecord.JobCard, "Done", "Done"),
        new(StatusRecord.JobCard, "Rework", "Rework"),
        new(StatusRecord.JobCard, "OnHold", "On hold"),
        new(StatusRecord.JobCard, "Cancelled", "Cancelled"), // task H.3
        new(StatusRecord.PurchaseOrder, "Draft", "Draft"),
        new(StatusRecord.PurchaseOrder, "PendingApproval", "Pending approval"), // task 3.2
        new(StatusRecord.PurchaseOrder, "Approved", "Approved"),
        new(StatusRecord.PurchaseOrder, "Sent", "Sent"),
        new(StatusRecord.PurchaseOrder, "PartReceived", "Part received"),
        new(StatusRecord.PurchaseOrder, "Received", "Received"),
        new(StatusRecord.PurchaseOrder, "Closed", "Closed"),
        new(StatusRecord.PurchaseOrder, "Cancelled", "Cancelled"),
        new(StatusRecord.Invoice, "Draft", "Draft"),
        new(StatusRecord.Invoice, "Raised", "Raised"),
        new(StatusRecord.Invoice, "PartPaid", "Part paid"),
        new(StatusRecord.Invoice, "Paid", "Paid"),
        new(StatusRecord.Invoice, "Cancelled", "Cancelled"),
        new(StatusRecord.ShopDesign, "Draft", "Draft"), // task D.2
        new(StatusRecord.ShopDesign, "Superseded", "Superseded"),
        new(StatusRecord.ShopDesign, "ShownToCustomer", "Shown to customer"), // task D.6
        new(StatusRecord.ShopDesign, "Quoted", "Quoted"), // task D.7
        new(StatusRecord.Challan, "Ready", "Ready"), // task 5.1
        new(StatusRecord.Challan, "Dispatched", "Dispatched"),
        new(StatusRecord.Challan, "Delivered", "Delivered"),
        new(StatusRecord.Installation, "Planned", "Planned"),
        new(StatusRecord.Installation, "Done", "Done"),
    ];

    public static IEnumerable<Status> Of(StatusRecord record) => All.Where(s => s.Record == record);
}

/// <summary>A renamed status. No row = the standard name is shown.</summary>
public class StatusLabel : CompanyEntity
{
    public const int KeyMaxLength = 40;
    public const int NameMaxLength = 40;

    public StatusRecord Record { get; private set; }

    public string StatusKey { get; private set; } = string.Empty;

    public string DisplayName { get; private set; } = string.Empty;

    private StatusLabel()
    {
    }

    public StatusLabel(long companyId, StatusRecord record, string statusKey, string displayName)
    {
        if (!Statuses.Of(record).Any(s => s.Key == statusKey))
        {
            throw new ArgumentException("That status does not exist.", nameof(statusKey));
        }

        CompanyId = companyId;
        Record = record;
        StatusKey = statusKey;
        Rename(displayName);
    }

    public void Rename(string displayName) => DisplayName = TextRules.Required(displayName, NameMaxLength, nameof(displayName));
}
