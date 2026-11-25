using Mostrar.Domain.Common;

namespace Mostrar.Domain.Sales;

/// <summary>Design revision statuses (spec §5). Names match the keys in <c>Workflow.Statuses</c> (Design). Stored as a number.</summary>
public enum DesignStatus
{
    InDesign = 1,
    SentForApproval = 2,
    ChangesAsked = 3,
    Approved = 4,
}

/// <summary>
/// A design revision (A, B, C…) of a quotation (task 1.10, spec §5). Decided 25 Nov 2026 with the owner: it belongs to the
/// quotation <b>number</b> (v1, v2… share it); renders and PDFs are attachments; In design → Sent for approval →
/// Changes asked / Approved by hand; an Approved revision can go back to Sent for approval; only one revision is Approved
/// at a time; only a never-sent revision can be deleted.
/// </summary>
public class QuotationDesign : CompanyEntity
{
    public const string RecordKey = "quotation-design";
    public const int FeedbackMaxLength = 1000;
    public const int ApprovedByMaxLength = 150;
    public const int LetterMaxLength = 3;

    public string QuotationNumber { get; private set; } = string.Empty;

    /// <summary>A, B, C… Z, then AA, AB…</summary>
    public string Revision { get; private set; } = string.Empty;

    public DesignStatus Status { get; private set; } = DesignStatus.InDesign;

    public DateOnly? SentOn { get; private set; }

    public string? Feedback { get; private set; }

    public DateOnly? ApprovedOn { get; private set; }

    /// <summary>The customer's person who approved (a contact's name or typed).</summary>
    public string? ApprovedBy { get; private set; }

    /// <summary>True once it was sent for approval: from then on it cannot be deleted.</summary>
    public bool WasSent { get; private set; }

    private QuotationDesign()
    {
    }

    public QuotationDesign(string quotationNumber, string revision)
    {
        QuotationNumber = TextRules.Required(quotationNumber, Quotation.NumberMaxLength, nameof(quotationNumber));
        Revision = TextRules.Required(revision, LetterMaxLength, nameof(revision));
    }

    /// <summary>A, B, … Z, AA, AB… for the n-th revision (1 = A).</summary>
    public static string LetterFor(int n)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(n);
        var letters = string.Empty;
        while (n > 0)
        {
            n--;
            letters = (char)('A' + (n % 26)) + letters;
            n /= 26;
        }

        return letters;
    }

    /// <summary>The notes and dates a team member can fix at any time.</summary>
    public void Update(DateOnly? sentOn, string? feedback)
    {
        SentOn = sentOn;
        Feedback = TextRules.Optional(feedback, FeedbackMaxLength);
    }

    public void Send(DateOnly today)
    {
        if (Status is not (DesignStatus.InDesign or DesignStatus.ChangesAsked))
        {
            throw new ArgumentException("This design cannot be sent for approval now.", nameof(today));
        }

        Status = DesignStatus.SentForApproval;
        SentOn = today;
        WasSent = true;
    }

    public void AskChanges(string? feedback)
    {
        EnsureStatus("ask for changes", DesignStatus.SentForApproval);
        Feedback = TextRules.Optional(feedback, FeedbackMaxLength) ?? Feedback;
        Status = DesignStatus.ChangesAsked;
    }

    public void Approve(string approvedBy, DateOnly approvedOn)
    {
        EnsureStatus("be approved", DesignStatus.SentForApproval);
        ApprovedBy = TextRules.Required(approvedBy, ApprovedByMaxLength, nameof(approvedBy));
        ApprovedOn = approvedOn;
        Status = DesignStatus.Approved;
    }

    /// <summary>Takes an approval away (the customer changed their mind, or another revision was approved).</summary>
    public void Unapprove()
    {
        EnsureStatus("be changed back", DesignStatus.Approved);
        ClearApproval();
        Status = DesignStatus.SentForApproval;
    }

    private void ClearApproval()
    {
        ApprovedBy = null;
        ApprovedOn = null;
    }

    private void EnsureStatus(string action, DesignStatus expected)
    {
        if (Status != expected)
        {
            throw new ArgumentException($"This design can no longer {action} (it is not {expected}).", nameof(expected));
        }
    }
}
