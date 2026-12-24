using System.Text.RegularExpressions;
using Mostrar.Domain.Common;

namespace Mostrar.Domain.Workflow;

/// <summary>
/// The printed documents that have their own print options (spec §2.9). 2 was the sales order, which is never printed
/// (removed in task F.51): never reuse it; old rows with it are ignored.
/// </summary>
public enum PrintDocument
{
    Quotation = 1,
    TaxInvoice = 3,
    DeliveryChallan = 4,
    Receipt = 5,
    CreditNote = 6,
    PurchaseOrder = 7,
    JobCard = 8,
}

/// <summary>The print options a document really uses; the others are not shown (task F.51). Every document has a footer.</summary>
[Flags]
public enum PrintOptions
{
    None = 0,
    Logo = 1,
    Signature = 2,
    BankDetails = 4,
    Terms = 8,
}

public enum LogoPosition
{
    Left = 1,
    Centre = 2,
    Right = 3,
}

/// <summary>Print options of one document type.</summary>
public class PrintLayout : CompanyEntity
{
    public const int TermsMaxLength = 4000;
    public const int FooterMaxLength = 500;

    public static IReadOnlyList<(PrintDocument Document, string Name, PrintOptions Uses)> Documents { get; } =
    [
        (PrintDocument.Quotation, "Quotation", PrintOptions.Logo | PrintOptions.Signature | PrintOptions.BankDetails | PrintOptions.Terms),
        (PrintDocument.TaxInvoice, "Tax invoice", PrintOptions.Signature | PrintOptions.BankDetails),
        (PrintDocument.DeliveryChallan, "Delivery challan", PrintOptions.Signature | PrintOptions.Terms),
        (PrintDocument.Receipt, "Receipt", PrintOptions.Signature),
        (PrintDocument.CreditNote, "Credit note", PrintOptions.Signature),
        (PrintDocument.PurchaseOrder, "Purchase order", PrintOptions.Logo | PrintOptions.Signature | PrintOptions.Terms),
        (PrintDocument.JobCard, "Job card", PrintOptions.None),
    ];

    /// <summary>
    /// Starting quotation terms: the lines of our sample quotation without the "50% advance" line, since there is no
    /// advance rule by default (decided 19 Nov 2026).
    /// </summary>
    public const string StartingQuotationTerms =
        "Production starts after design approval: 10 to 15 working days.\n"
        + "Prices include packing. Transport is charged at actuals.\n"
        + "Colours may vary slightly from screen renders.\n"
        + "This quotation is valid until the date shown above.";

    public PrintDocument Document { get; private set; }

    public LogoPosition Logo { get; private set; } = LogoPosition.Left;

    public bool ShowSignature { get; private set; }

    public bool ShowBankDetails { get; private set; }

    public string? Terms { get; private set; }

    public string? Footer { get; private set; }

    private PrintLayout()
    {
    }

    public PrintLayout(long companyId, PrintDocument document)
    {
        CompanyId = companyId;
        Document = document;

        // Starting options: bank details where the customer pays; signature on everything except the job card.
        ShowBankDetails = document is PrintDocument.Quotation or PrintDocument.TaxInvoice;
        ShowSignature = document != PrintDocument.JobCard;
        Terms = document == PrintDocument.Quotation ? StartingQuotationTerms : null;
    }

    public void Update(LogoPosition logo, bool showSignature, bool showBankDetails, string? terms, string? footer)
    {
        if (!Enum.IsDefined(logo))
        {
            throw new ArgumentException("Choose where the logo goes.", nameof(logo));
        }

        Logo = logo;
        ShowSignature = showSignature;
        ShowBankDetails = showBankDetails;
        Terms = TextRules.Optional(NormaliseLines(terms), TermsMaxLength);
        Footer = TextRules.Optional(NormaliseLines(footer), FooterMaxLength);
    }

    internal static string? NormaliseLines(string? text) => text?.Replace("\r\n", "\n", StringComparison.Ordinal);
}

/// <summary>
/// The customer messages that have a ready-made text (spec §2.9). 2 was "order confirmed", which nothing sent (removed in
/// task F.51): never reuse it; old rows with it are ignored.
/// </summary>
public enum MessageKind
{
    QuotationSent = 1,
    Dispatch = 3,
    PaymentReminder = 4,
}

/// <summary>The WhatsApp text and the email (subject and body) of one customer message.</summary>
public class MessageTemplate : CompanyEntity
{
    public const int WhatsAppMaxLength = 1000;
    public const int SubjectMaxLength = 200;
    public const int BodyMaxLength = 4000;

    public MessageKind Kind { get; private set; }

    public string WhatsAppText { get; private set; } = string.Empty;

    public string EmailSubject { get; private set; } = string.Empty;

    public string EmailBody { get; private set; } = string.Empty;

    private MessageTemplate()
    {
    }

    public MessageTemplate(long companyId, MessageKind kind)
    {
        CompanyId = companyId;
        Kind = kind;
        var start = MessageTexts.Starting(kind);
        Update(start.WhatsApp, start.Subject, start.Body);
    }

    public void Update(string whatsAppText, string emailSubject, string emailBody)
    {
        WhatsAppText = Checked(whatsAppText, WhatsAppMaxLength, nameof(whatsAppText));
        EmailSubject = Checked(emailSubject, SubjectMaxLength, nameof(emailSubject));
        EmailBody = Checked(emailBody, BodyMaxLength, nameof(emailBody));
    }

    private string Checked(string text, int maxLength, string paramName)
    {
        var value = TextRules.Required(PrintLayout.NormaliseLines(text), maxLength, paramName);
        var unknown = MessageTexts.UnknownPlaceholders(Kind, value);
        return unknown.Count == 0
            ? value
            : throw new ArgumentException($"{string.Join(", ", unknown)} cannot be used in this message.", paramName);
    }
}

/// <summary>Names, placeholders and starting texts of the customer messages.</summary>
public static partial class MessageTexts
{
    public sealed record StartingText(string WhatsApp, string Subject, string Body);

    public static IReadOnlyList<(MessageKind Kind, string Name)> Kinds { get; } =
    [
        (MessageKind.QuotationSent, "Quotation sent"),
        (MessageKind.Dispatch, "Dispatch"),
        (MessageKind.PaymentReminder, "Payment reminder"),
    ];

    /// <summary>Only the quotation is sent by email; the others open in WhatsApp, so their email texts are not shown (task F.51).</summary>
    public static bool UsesEmail(MessageKind kind) => kind == MessageKind.QuotationSent;

    private static readonly string[] Common = ["{CustomerName}", "{DocNo}", "{Amount}", "{Link}", "{CompanyName}"];

    /// <summary>The blanks a message may use; they are filled in when the message is sent.</summary>
    public static IReadOnlyList<string> Placeholders(MessageKind kind) => kind switch
    {
        MessageKind.QuotationSent => [.. Common, "{ValidUntil}"],
        MessageKind.PaymentReminder => [.. Common, "{DueDate}"],
        _ => Common,
    };

    /// <summary>The {Words} in <paramref name="text"/> that this message does not know (case matters).</summary>
    public static IReadOnlyList<string> UnknownPlaceholders(MessageKind kind, string text)
    {
        var allowed = Placeholders(kind);
        return [.. PlaceholderPattern().Matches(text).Select(m => m.Value).Where(p => !allowed.Contains(p)).Distinct()];
    }

    public static StartingText Starting(MessageKind kind) => kind switch
    {
        MessageKind.QuotationSent => new(
            "Dear {CustomerName}, thank you for your enquiry. Our quotation {DocNo} for {Amount} is ready, valid until {ValidUntil}: {Link}\n- {CompanyName}",
            "Quotation {DocNo} from {CompanyName}",
            "Dear {CustomerName},\n\nThank you for your enquiry. Please find our quotation {DocNo} for {Amount} at the link below. It is valid until {ValidUntil}.\n\n{Link}\n\nFor any changes, just reply to this email.\n\nRegards,\n{CompanyName}"),
        MessageKind.Dispatch => new(
            "Dear {CustomerName}, your order {DocNo} has been dispatched. Details: {Link}\n- {CompanyName}",
            "Order {DocNo} dispatched",
            "Dear {CustomerName},\n\nYour order {DocNo} has been dispatched. The delivery details are at the link below.\n\n{Link}\n\nRegards,\n{CompanyName}"),
        MessageKind.PaymentReminder => new(
            "Dear {CustomerName}, a gentle reminder that {Amount} against invoice {DocNo} was due on {DueDate}.\nPlease ignore this if already paid.\n- {CompanyName}",
            "Payment reminder: invoice {DocNo}",
            "Dear {CustomerName},\n\nThis is a gentle reminder that {Amount} against invoice {DocNo} was due on {DueDate}. The invoice is at the link below.\n\n{Link}\n\nPlease ignore this email if you have already paid.\n\nRegards,\n{CompanyName}"),
        _ => throw new ArgumentOutOfRangeException(nameof(kind)),
    };

    [GeneratedRegex(@"\{[^{}\s]*\}")]
    private static partial Regex PlaceholderPattern();
}
