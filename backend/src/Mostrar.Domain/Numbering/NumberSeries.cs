using System.Globalization;
using System.Text.RegularExpressions;
using Mostrar.Domain.Common;

namespace Mostrar.Domain.Numbering;

/// <summary>The documents that get a number from Settings → Numbering (spec §2.5). The list is fixed.</summary>
public enum DocumentType
{
    Lead = 1,
    ShopDesign = 2,
    Quotation = 3,
    SalesOrder = 4,
    JobCard = 5,
    DeliveryChallan = 6,
    Invoice = 7,
    Receipt = 8,
    CreditNote = 9,
    PurchaseOrder = 10,
    GoodsReceipt = 11,
    SupplierPayment = 12,
    Customer = 13,
}

/// <summary>
/// How one document type is numbered (spec §2.5, task 0.9): its format and whether each branch counts on its own.
/// One row per document type per company. The counters themselves are <see cref="NumberCounter"/> rows.
/// </summary>
public class NumberSeries : CompanyEntity
{
    private NumberSeries()
    {
    }

    public NumberSeries(long companyId, DocumentType documentType, string format)
    {
        CompanyId = companyId;
        DocumentType = documentType;
        SetFormat(format, perBranch: false);
    }

    public DocumentType DocumentType { get; private set; }

    /// <summary>For example "QT/{SEQ:4}". Tokens: {BR} (branch code) and {SEQ:n} (the number, at least n digits).</summary>
    public string Format { get; private set; } = string.Empty;

    /// <summary>True: each branch has its own counter (the format must then contain {BR}). False: one counter for all branches.</summary>
    public bool PerBranch { get; private set; }

    /// <summary>Changes the format and the per-branch choice. Old documents keep their numbers; counting never goes back.</summary>
    public void SetFormat(string format, bool perBranch)
    {
        var error = NumberFormat.Check(format, perBranch);
        if (error is not null)
        {
            throw new ArgumentException(error, nameof(format));
        }

        Format = format.Trim();
        PerBranch = perBranch;
    }

    /// <summary>The starting formats (decided 19 Nov 2026, task 0.9): one series for all branches, 4 digits.</summary>
    public static IReadOnlyList<(DocumentType Type, string Format)> Defaults { get; } =
    [
        (DocumentType.Lead, "LD/{SEQ:4}"),
        (DocumentType.ShopDesign, "SD/{SEQ:4}"),
        (DocumentType.Quotation, "QT/{SEQ:4}"),
        (DocumentType.SalesOrder, "SO/{SEQ:4}"),
        (DocumentType.JobCard, "JC/{SEQ:4}"),
        (DocumentType.DeliveryChallan, "DC/{SEQ:4}"),
        (DocumentType.Invoice, "INV/{SEQ:4}"),
        (DocumentType.Receipt, "RC/{SEQ:4}"),
        (DocumentType.CreditNote, "CN/{SEQ:4}"),
        (DocumentType.PurchaseOrder, "PO/{SEQ:4}"),
        (DocumentType.GoodsReceipt, "GRN/{SEQ:4}"),
        (DocumentType.SupplierPayment, "SP/{SEQ:4}"),
        (DocumentType.Customer, "CU/{SEQ:4}"), // added in task 1.4 (25 Nov 2026)
    ];
}

/// <summary>
/// One counter: for a document type, either shared by all branches (<see cref="BranchId"/> = 0) or for one branch.
/// Raised only by INumberingService inside the document's save transaction; the Owner may move it forward.
/// </summary>
public class NumberCounter : CompanyEntity
{
    /// <summary>The value of <see cref="BranchId"/> for the counter shared by all branches.</summary>
    public const long AllBranches = 0;

    private NumberCounter()
    {
    }

    public NumberCounter(long companyId, DocumentType documentType, long branchId)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(branchId);
        CompanyId = companyId;
        DocumentType = documentType;
        BranchId = branchId;
    }

    public DocumentType DocumentType { get; private set; }

    /// <summary>The branch this counter is for, or 0 (<see cref="AllBranches"/>) for the shared counter. Not a foreign key.</summary>
    public long BranchId { get; private set; }

    /// <summary>The number the next document will get.</summary>
    public long NextNumber { get; private set; } = 1;

    /// <summary>The last number given to a document, or null when none has been given yet.</summary>
    public long? LastUsed { get; private set; }

    /// <summary>The Owner moves where counting continues (spec §2.5): never at or below the last number used.</summary>
    public void SetNextNumber(long next)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(next, 1);
        if (next > NumberFormat.MaxNumber)
        {
            throw new ArgumentException($"The next number can be at most {NumberFormat.MaxNumber.ToString(CultureInfo.InvariantCulture)}.", nameof(next));
        }

        if (LastUsed is { } last && next <= last)
        {
            throw new ArgumentException(
                $"The next number must be more than {last.ToString(CultureInfo.InvariantCulture)}, the last number already used.", nameof(next));
        }

        NextNumber = next;
    }

    /// <summary>Moves the counter up to at least <paramref name="next"/> (never down). Used when the per-branch switch flips.</summary>
    public void RaiseTo(long next) => NextNumber = Math.Max(NextNumber, next);
}

/// <summary>Reads and fills a number format such as "QT/{BR}/{SEQ:4}".</summary>
public static partial class NumberFormat
{
    public const int MaxLength = 30;
    public const long MaxNumber = 999_999_999;

    /// <summary>The longest number a format can produce (format text plus a long branch code and number).</summary>
    public const int NumberMaxLength = 60;

    /// <summary>GST (rule 46, rule 53): an invoice or credit note number has at most 16 characters (task H.1).</summary>
    public const int GstNumberMaxLength = 16;

    /// <summary>How many numbers ahead a GST format must stay within its limit when it is saved in Settings.</summary>
    public const int NumbersAhead = 1000;

    /// <summary>The longest number a document of this type may carry.</summary>
    public static int MaxLengthOf(DocumentType type) =>
        type is DocumentType.Invoice or DocumentType.CreditNote ? GstNumberMaxLength : NumberMaxLength;

    /// <summary>Why the format can't be used, or null when it is fine.</summary>
    public static string? Check(string? format, bool perBranch)
    {
        if (string.IsNullOrWhiteSpace(format))
        {
            return "Enter a format, for example QT/{SEQ:4}.";
        }

        format = format.Trim();
        if (format.Length > MaxLength)
        {
            return $"Keep the format to {MaxLength} characters or fewer.";
        }

        var seqCount = 0;
        foreach (Match token in Tokens().Matches(format))
        {
            var name = token.Groups["name"].Value;
            if (name == "SEQ")
            {
                seqCount++;
            }
            else if (name != "BR" || token.Groups["digits"].Success)
            {
                return $"{token.Value} is not a known token. Use {{BR}} and {{SEQ:4}}.";
            }
        }

        var plain = Tokens().Replace(format, string.Empty);
        if (plain.Contains('{', StringComparison.Ordinal) || plain.Contains('}', StringComparison.Ordinal))
        {
            return "Use { } only for the tokens {BR} and {SEQ:4}.";
        }

        if (!AllowedText().IsMatch(plain))
        {
            return "Use only letters, digits and / - _ . in the format.";
        }

        if (seqCount != 1)
        {
            return "The format needs the number token {SEQ:4} exactly once.";
        }

        if (perBranch && !format.Contains("{BR}", StringComparison.Ordinal))
        {
            return "With a separate number for each branch, add {BR} (the branch code) so numbers don't repeat.";
        }

        return null;
    }

    /// <summary>The document number for <paramref name="sequence"/>, for example QT/0001. A number past its digits grows (QT/10000).</summary>
    public static string Apply(string format, long sequence, string? branchCode)
    {
        ArgumentNullException.ThrowIfNull(format);
        return Tokens().Replace(format, token =>
        {
            if (token.Groups["name"].Value == "BR")
            {
                return string.IsNullOrWhiteSpace(branchCode)
                    ? throw new ArgumentException("This number format needs a branch ({BR}), but the document has none.", nameof(branchCode))
                    : branchCode.Trim().ToUpperInvariant();
            }

            var digits = token.Groups["digits"].Success ? int.Parse(token.Groups["digits"].Value, CultureInfo.InvariantCulture) : 1;
            return sequence.ToString(CultureInfo.InvariantCulture).PadLeft(digits, '0');
        });
    }

    /// <summary>True when the format contains {BR}.</summary>
    public static bool UsesBranch(string format) => format?.Contains("{BR}", StringComparison.Ordinal) == true;

    /// <summary>The format with the number part blanked, used to spot two document types that would give the same numbers.</summary>
    public static string Shape(string format)
    {
        ArgumentNullException.ThrowIfNull(format);
        return Tokens().Replace(format.Trim(), m => m.Groups["name"].Value == "SEQ" ? "#" : "{BR}").ToUpperInvariant();
    }

    [GeneratedRegex(@"\{(?<name>[A-Za-z]+)(?::(?<digits>[1-9]))?\}")]
    private static partial Regex Tokens();

    [GeneratedRegex(@"^[A-Za-z0-9/\-_.]*$")]
    private static partial Regex AllowedText();
}
