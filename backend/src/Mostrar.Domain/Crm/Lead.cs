using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;

namespace Mostrar.Domain.Crm;

/// <summary>
/// Lead statuses (process map §2). The names match the keys in <c>Workflow.Statuses</c>, so Settings → Workflow can
/// rename what is shown. Stored as a number; the order of the main steps is fixed here.
/// </summary>
public enum LeadStatus
{
    New = 1,
    Contacted = 2,
    RequirementTaken = 3,
    Quoted = 4,
    Won = 5,
    Lost = 6,
    OnHold = 7,
}

/// <summary>
/// An enquiry (spec §3, task 1.2). Decided 20 Nov 2026, from the owner's scenario: the salesperson saves only what an
/// enquiry gives them, the usual CRM lead fields (source, showroom, contact, mobile, email, place, follow-up date, a note);
/// the date added is the created date. Sizes and counters come from
/// the shop design and values from the quotation, so the lead does not repeat them.
/// </summary>
public class Lead : BranchEntity, IAssignable
{
    public const string RecordKey = "lead";
    public const int NumberMaxLength = 30;
    public const int BusinessNameMaxLength = 150;
    public const int ContactNameMaxLength = 100;
    public const int CityMaxLength = 100;
    public const int EmailMaxLength = 200;
    public const int NotesMaxLength = 2000;

    /// <summary>From Settings → Numbering (for example LD/0001). Set once, inside the save transaction.</summary>
    public string Number { get; private set; } = string.Empty;

    /// <summary>An item of the "Lead sources" list.</summary>
    public long SourceId { get; private set; }

    /// <summary>Showroom or company name.</summary>
    public string BusinessName { get; private set; } = string.Empty;

    public string ContactName { get; private set; } = string.Empty;

    /// <summary>10 digits (same rule as a user's mobile). Checked for duplicates with a warning only.</summary>
    public string Mobile { get; private set; } = string.Empty;

    /// <summary>Optional, stored lower-case.</summary>
    public string? Email { get; private set; }

    public string? City { get; private set; }

    /// <summary>GST state code (decides GST type later).</summary>
    public string StateCode { get; private set; } = string.Empty;

    /// <summary>The salesperson responsible. Required; the Own data scope uses it.</summary>
    public long? AssignedToId { get; private set; }

    public string? Notes { get; private set; }

    public LeadStatus Status { get; private set; } = LeadStatus.New;

    /// <summary>An item of the "Lost reasons" list; set only while the status is Lost.</summary>
    public long? LostReasonId { get; private set; }

    /// <summary>Required while the lead is open when Settings → Workflow says so (spec §2.8). Cleared when closed.</summary>
    public DateOnly? NextFollowUpDate { get; private set; }

    /// <summary>When the lead was last Won or Lost (for reports); null while open.</summary>
    public DateTime? ClosedAtUtc { get; private set; }

    /// <summary>The customer this lead was converted to (task 1.4); set together with the Won status.</summary>
    public long? CustomerId { get; private set; }

    private Lead()
    {
    }

    public Lead(long sourceId, string businessName, string contactName, string mobile, string? email,
        string? city, string stateCode, long assignedToId, string? notes, DateOnly? nextFollowUpDate)
    {
        Update(sourceId, businessName, contactName, mobile, email, city, stateCode, assignedToId, notes, nextFollowUpDate);
    }

    public bool IsOpen => IsOpenStatus(Status);

    public static bool IsOpenStatus(LeadStatus status) => status is not (LeadStatus.Won or LeadStatus.Lost);

    /// <summary>Statuses a person may pick by hand (decided 20 Nov 2026). Won comes only from converting the lead (task 1.4).</summary>
    public static bool CanSetByHand(LeadStatus status) => Enum.IsDefined(status) && status != LeadStatus.Won;

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The lead already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    public void Update(long sourceId, string businessName, string contactName, string mobile, string? email,
        string? city, string stateCode, long assignedToId, string? notes, DateOnly? nextFollowUpDate)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sourceId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(assignedToId);
        if (!Tax.IndianStates.IsValidCode(stateCode))
        {
            throw new ArgumentException("Choose the state.", nameof(stateCode));
        }

        SourceId = sourceId;
        BusinessName = TextRules.Required(businessName, BusinessNameMaxLength, nameof(businessName));
        ContactName = TextRules.Required(contactName, ContactNameMaxLength, nameof(contactName));
        Mobile = User.TryNormalizeMobile(mobile) ?? throw new ArgumentException("Enter a 10-digit mobile number.", nameof(mobile));
        Email = TextRules.Optional(email, EmailMaxLength)?.ToLowerInvariant();
        City = TextRules.Optional(city, CityMaxLength);
        StateCode = stateCode;
        AssignedToId = assignedToId;
        Notes = TextRules.Optional(notes, NotesMaxLength);
        NextFollowUpDate = IsOpen ? nextFollowUpDate : null;
    }

    /// <summary>Converting to a customer (task 1.4): the only way a lead becomes Won. A Won lead cannot be converted again.</summary>
    public void ConvertTo(long customerId, DateTime utcNow)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(customerId);
        if (Status == LeadStatus.Won)
        {
            throw new ArgumentException("This lead is already converted to a customer.", nameof(customerId));
        }

        CustomerId = customerId;
        Status = LeadStatus.Won;
        LostReasonId = null;
        NextFollowUpDate = null;
        ClosedAtUtc = utcNow;
    }

    /// <summary>A follow-up was done (task 1.3): the open lead gets its next date (or none, when Settings allows).</summary>
    public void SetNextFollowUp(DateOnly? date)
    {
        if (!IsOpen)
        {
            throw new ArgumentException("This lead is closed; it has no follow-ups.", nameof(date));
        }

        NextFollowUpDate = date;
    }

    /// <summary>
    /// The one place a lead's status changes (CLAUDE.md "Status changes"). Lost needs a reason; a Won lead stays Won;
    /// closing clears the follow-up date, reopening sets it.
    /// </summary>
    public void ChangeStatus(LeadStatus to, long? lostReasonId, DateOnly? nextFollowUpDate, DateTime utcNow)
    {
        if (!Enum.IsDefined(to))
        {
            throw new ArgumentException("Unknown status.", nameof(to));
        }

        if (Status == LeadStatus.Won)
        {
            throw new ArgumentException("This lead is Won; its status can no longer change.", nameof(to));
        }

        if (to == LeadStatus.Lost && lostReasonId is not > 0)
        {
            throw new ArgumentException("Choose why the lead was lost.", nameof(lostReasonId));
        }

        Status = to;
        LostReasonId = to == LeadStatus.Lost ? lostReasonId : null;
        if (IsOpenStatus(to))
        {
            NextFollowUpDate = nextFollowUpDate ?? NextFollowUpDate;
            ClosedAtUtc = null;
        }
        else
        {
            NextFollowUpDate = null;
            ClosedAtUtc = utcNow;
        }
    }
}
