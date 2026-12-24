using Mostrar.Domain.Common;
using Mostrar.Domain.Tax;

namespace Mostrar.Domain.Sales;

/// <summary>Quotation statuses (spec §5, process map §2). Names match the keys in <c>Workflow.Statuses</c>. Stored as a number.</summary>
public enum QuotationStatus
{
    Draft = 1,
    PendingApproval = 2,
    Sent = 3,
    Approved = 4,
    Converted = 5,
    Revised = 6,
    Expired = 7,
    Rejected = 8,
}

/// <summary>What the customer's PDF link shows (task 1.9).</summary>
public enum QuotationLinkState
{
    /// <summary>Draft or Pending approval: the link is not live yet.</summary>
    NotSent = 1,
    Open = 2,
    /// <summary>Past the end of Valid till, or Expired.</summary>
    Expired = 3,
    /// <summary>Revised: a newer version replaced it.</summary>
    Replaced = 4,
}

/// <summary>
/// A quotation (spec §5, task 1.8). Decided 25 Nov 2026 with the owner: for a lead or a customer; discount % per line,
/// checked against the sender's limit when it is sent (above it = Pending approval; the Owner approves, or turns it down
/// back to Draft with a reason); only a Draft can be edited; Revise (from Sent, Approved, Rejected or Expired, and from Converted
/// once its order is cancelled, task F.47) makes the
/// next version with the same number and marks this one Revised; only a Draft v1 can be deleted.
/// Totals are worked out by <see cref="GstCalculator"/> on every save and stored, so a later change in Settings never
/// changes a quotation already made.
/// </summary>
public class Quotation : BranchEntity, IAssignable
{
    public const string RecordKey = "quotation";
    public const int NumberMaxLength = 30;
    public const int TermsMaxLength = 4000;
    public const int NotesMaxLength = 2000;
    public const int ReasonMaxLength = 500;
    public const int MaxLines = 200;

    /// <summary>From Settings → Numbering (for example QT/0001). Every version of a quotation keeps the same number.</summary>
    public string Number { get; private set; } = string.Empty;

    /// <summary>1, 2, 3… (the record's own concurrency token is <see cref="AuditableEntity.Version"/>).</summary>
    public int VersionNumber { get; private set; } = 1;

    public DateOnly QuoteDate { get; private set; }

    public DateOnly ValidTill { get; private set; }

    /// <summary>Made for a customer (<see cref="LeadId"/> null) or a lead; once that lead becomes a customer both are set (<see cref="LinkCustomer"/>).</summary>
    public long? CustomerId { get; private set; }

    public long? LeadId { get; private set; }

    /// <summary>The customer's showroom the goods go to (customers only).</summary>
    public long? ShowroomId { get; private set; }

    /// <summary>GST state code of the place of supply.</summary>
    public string PlaceOfSupply { get; private set; } = string.Empty;

    /// <summary>The branch's (else the company's) state when the totals were last worked out.</summary>
    public string SellerStateCode { get; private set; } = string.Empty;

    /// <summary>The salesperson. The Own data scope uses it.</summary>
    public long? AssignedToId { get; private set; }

    public string? Terms { get; private set; }

    public string? Notes { get; private set; }

    public QuotationStatus Status { get; private set; } = QuotationStatus.Draft;

    /// <summary>The highest line discount the Owner approved; a higher one needs approval again.</summary>
    public decimal? ApprovedDiscountPercent { get; private set; }

    public long? DiscountApprovedById { get; private set; }

    /// <summary>Why the Owner turned the discount down (shown on the Draft until it is sent for approval again).</summary>
    public string? TurnedDownReason { get; private set; }

    /// <summary>Why the customer said no.</summary>
    public string? RejectedReason { get; private set; }

    public DateTime? SentAtUtc { get; private set; }

    public decimal Gross { get; private set; }

    public decimal Discount { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    public decimal RoundOff { get; private set; }

    public decimal GrandTotal { get; private set; }

    /// <summary>
    /// The random key in the customer's PDF link (task 1.9). Each version gets its own, so a revised version's link stops.
    /// Kept out of the audit log: anyone holding it can open the PDF.
    /// </summary>
    [NotAudited]
    public string ShareToken { get; private set; } = NewShareToken();

    public const int FingerprintLength = 64;

    /// <summary>The shop design revision the design lines were counted from (task D.7, Make quotation); null = typed by hand.</summary>
    public long? ShopDesignId { get; private set; }

    /// <summary>
    /// What the design lines were counted from (a hash of prop sizes, colours, backdrops and counts). When the newest revision
    /// of the design gives another one, the quotation shows "Design changed after this quotation" (decided 27 Nov 2026).
    /// </summary>
    public string? DesignFingerprint { get; private set; }

    /// <summary>A key the editor picks for a new quotation (task F.43), so saving it again after a lost answer never makes a second one.</summary>
    public Guid? ClientKey { get; private set; }

    private Quotation()
    {
    }

    public Quotation(long? customerId, long? leadId, DateOnly quoteDate, Guid? clientKey = null)
    {
        if ((customerId is > 0) == (leadId is > 0))
        {
            throw new ArgumentException("Choose a customer or a lead.", nameof(customerId));
        }

        CustomerId = customerId;
        LeadId = leadId;
        ClientKey = clientKey;
        QuoteDate = quoteDate;
        ValidTill = quoteDate;
    }

    public bool IsEditable => Status == QuotationStatus.Draft;

    /// <summary>Statuses an expired check may close (spec §5: not Approved or Converted).</summary>
    public static bool CanExpire(QuotationStatus status) =>
        status is QuotationStatus.Draft or QuotationStatus.PendingApproval or QuotationStatus.Sent;

    /// <summary>
    /// Decided 25 Nov 2026 (task 1.9): the link works once sent, until the end of the Valid till day (India time); after a
    /// revise it says a newer version replaced it.
    /// </summary>
    public QuotationLinkState LinkState(DateOnly today) => Status switch
    {
        QuotationStatus.Draft or QuotationStatus.PendingApproval => QuotationLinkState.NotSent,
        QuotationStatus.Revised => QuotationLinkState.Replaced,
        QuotationStatus.Expired => QuotationLinkState.Expired,
        _ => ValidTill < today ? QuotationLinkState.Expired : QuotationLinkState.Open,
    };

    public const int ShareTokenLength = 43;

    /// <summary>32 random bytes as URL-safe Base64 (43 characters).</summary>
    public static string NewShareToken() =>
        Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    /// <param name="orderCancelled">Task F.47: the order made from a Converted quotation was cancelled.</param>
    public static bool CanRevise(QuotationStatus status, bool orderCancelled = false) =>
        status is QuotationStatus.Sent or QuotationStatus.Approved or QuotationStatus.Rejected or QuotationStatus.Expired
        || (status == QuotationStatus.Converted && orderCancelled);

    /// <summary>
    /// The customer's yes or no can be recorded: once sent, also after Valid till (task F.47: the old price is kept). One that
    /// expired before it was sent has no answer: its discount may never have been approved.
    /// </summary>
    public bool CanRecordAnswer => Status == QuotationStatus.Sent || (Status == QuotationStatus.Expired && SentAtUtc is not null);

    public void SetNumber(string number, int versionNumber)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The quotation already has a number.");
        }

        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(versionNumber);
        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
        VersionNumber = versionNumber;
    }

    /// <summary>The header of a Draft. <paramref name="showroomId"/> only for a customer's quotation.</summary>
    public void Update(DateOnly validTill, long? showroomId, string placeOfSupply, long assignedToId, string? terms, string? notes)
    {
        EnsureEditable();
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(assignedToId);
        if (validTill < QuoteDate)
        {
            throw new ArgumentException("Valid till cannot be before the quotation date.", nameof(validTill));
        }

        if (showroomId is not null && CustomerId is null)
        {
            throw new ArgumentException("Only a customer's quotation has a showroom.", nameof(showroomId));
        }

        if (!IndianStates.IsValidCode(placeOfSupply))
        {
            throw new ArgumentException("Choose the place of supply.", nameof(placeOfSupply));
        }

        ValidTill = validTill;
        ShowroomId = showroomId;
        PlaceOfSupply = placeOfSupply;
        AssignedToId = assignedToId;
        Terms = TextRules.Optional(terms, TermsMaxLength);
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }

    /// <summary>Links a Draft to the shop design revision its design lines were counted from.</summary>
    /// <summary>Task F.1: the lead it was made for became this customer; the lead link stays as history. Any status.</summary>
    public void LinkCustomer(long customerId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(customerId);
        if (LeadId is null || CustomerId is not null)
        {
            throw new InvalidOperationException("Only a lead's record without a customer is linked.");
        }

        CustomerId = customerId;
    }

    public void LinkDesign(long shopDesignId, string fingerprint)
    {
        EnsureEditable();
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopDesignId);
        ShopDesignId = shopDesignId;
        DesignFingerprint = TextRules.Required(fingerprint, FingerprintLength, nameof(fingerprint));
    }

    /// <summary>Stores the worked-out totals (the lines store their own).</summary>
    public void SetTotals(string sellerStateCode, GstTotals totals)
    {
        ArgumentNullException.ThrowIfNull(totals);
        EnsureEditable();
        SellerStateCode = sellerStateCode;
        Gross = totals.Lines.Concat(totals.Charges).Sum(l => l.Gross);
        Discount = totals.Discount;
        Taxable = totals.Taxable;
        Cgst = totals.Cgst;
        Sgst = totals.Sgst;
        Igst = totals.Igst;
        RoundOff = totals.RoundOff;
        GrandTotal = totals.GrandTotal;
    }

    /// <summary>
    /// True when a line discount is above what this person may give: their role limit (null = no limit) or what the Owner
    /// already approved on this quotation.
    /// </summary>
    public bool NeedsApproval(decimal highestLineDiscount, decimal? personLimit) =>
        personLimit is { } limit && highestLineDiscount > limit && !(highestLineDiscount <= ApprovedDiscountPercent);

    /// <summary>Draft → Sent, or Draft → Pending approval when the discount needs the Owner (spec §5 rules).</summary>
    public void Send(bool needsApproval, DateOnly today, DateTime utcNow)
    {
        EnsureStatus("send", QuotationStatus.Draft);
        if (ValidTill < today)
        {
            throw new ArgumentException("Valid till has passed. Change the date before sending.", nameof(today));
        }

        if (needsApproval)
        {
            Status = QuotationStatus.PendingApproval;
            TurnedDownReason = null;
            return;
        }

        Status = QuotationStatus.Sent;
        SentAtUtc = utcNow;
    }

    /// <summary>The Owner allows the discount: back to Draft, ready to send.</summary>
    public void ApproveDiscount(decimal highestLineDiscount, long approvedById)
    {
        EnsureStatus("approve", QuotationStatus.PendingApproval);
        ApprovedDiscountPercent = highestLineDiscount;
        DiscountApprovedById = approvedById;
        Status = QuotationStatus.Draft;
    }

    /// <summary>Task F.47: the Owner typed a higher discount on an approved quotation themself, which is their approval.</summary>
    public void RaiseApproval(decimal highestLineDiscount, long approvedById)
    {
        EnsureEditable();
        if (highestLineDiscount > ApprovedDiscountPercent)
        {
            ApprovedDiscountPercent = highestLineDiscount;
            DiscountApprovedById = approvedById;
        }
    }

    /// <summary>Task F.47: a discount above the limit now goes further than what the Owner allowed, so they are asked again.</summary>
    public void DropApproval()
    {
        EnsureEditable();
        ApprovedDiscountPercent = null;
        DiscountApprovedById = null;
    }

    /// <summary>The Owner turns the discount down: back to Draft with the reason.</summary>
    public void TurnDown(string reason)
    {
        EnsureStatus("turn down", QuotationStatus.PendingApproval);
        TurnedDownReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = QuotationStatus.Draft;
    }

    public void CustomerApproved()
    {
        EnsureCanRecordAnswer("be marked approved");
        Status = QuotationStatus.Approved;
    }

    /// <summary>Approved → Converted, when a sales order is made from it (task 2.2).</summary>
    public void MarkConverted()
    {
        EnsureStatus("be converted to an order", QuotationStatus.Approved);
        Status = QuotationStatus.Converted;
    }

    public void CustomerRejected(string reason)
    {
        EnsureCanRecordAnswer("be marked rejected");
        RejectedReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = QuotationStatus.Rejected;
    }

    public void Expire(DateOnly today)
    {
        if (!CanExpire(Status) || ValidTill >= today)
        {
            throw new ArgumentException("This quotation is not past its valid-till date.", nameof(today));
        }

        Status = QuotationStatus.Expired;
    }

    /// <summary>A copy of this quotation as the next version (a Draft dated today); this one becomes Revised.</summary>
    public Quotation Revise(DateOnly today, int validityDays, bool orderCancelled = false)
    {
        if (!CanRevise(Status, orderCancelled))
        {
            throw new ArgumentException("Only a sent, approved, rejected or expired quotation can be revised.", nameof(today));
        }

        // A lead that became a customer has both; a new record takes one, and the lead link stays as history.
        var next = new Quotation(CustomerId, CustomerId is null ? LeadId : null, today)
        {
            LeadId = LeadId,
            BranchId = BranchId,
            Number = Number,
            VersionNumber = VersionNumber + 1,
            ValidTill = today.AddDays(validityDays),
            ShowroomId = ShowroomId,
            PlaceOfSupply = PlaceOfSupply,
            SellerStateCode = SellerStateCode,
            AssignedToId = AssignedToId,
            Terms = Terms,
            Notes = Notes,
            ApprovedDiscountPercent = ApprovedDiscountPercent, // the copy keeps what the Owner already allowed
            DiscountApprovedById = DiscountApprovedById,
            Gross = Gross,
            Discount = Discount,
            Taxable = Taxable,
            Cgst = Cgst,
            Sgst = Sgst,
            Igst = Igst,
            RoundOff = RoundOff,
            GrandTotal = GrandTotal,
            ShopDesignId = ShopDesignId,
            DesignFingerprint = DesignFingerprint,
        };
        Status = QuotationStatus.Revised;
        return next;
    }

    private void EnsureEditable()
    {
        if (!IsEditable)
        {
            throw new InvalidOperationException("Only a Draft can be changed. Use Revise to make a new version.");
        }
    }

    private void EnsureCanRecordAnswer(string action)
    {
        if (!CanRecordAnswer)
        {
            throw new ArgumentException($"This quotation cannot {action}: it was not sent, or it already has an answer.", nameof(action));
        }
    }

    private void EnsureStatus(string action, QuotationStatus expected)
    {
        if (Status != expected)
        {
            throw new ArgumentException($"This quotation can no longer {action} (it is not {expected}).", nameof(expected));
        }
    }
}

/// <summary>
/// One line of a quotation: a product size, a typed line (custom part), or, with <see cref="IsCharge"/>, an other charge
/// (transport, installation, packing: a lump sum with its own GST %, never discounted). Lines are kept in
/// <see cref="SortOrder"/>; a save updates them by position.
/// </summary>
public class QuotationLine : CompanyEntity
{
    public const int DescriptionMaxLength = 500;
    public const int HsnMaxLength = 8;
    public const decimal MaxQuantity = 9_999_999m;
    public const decimal MaxRate = 99_999_999m;

    public long QuotationId { get; private set; }

    public int SortOrder { get; private set; }

    public bool IsCharge { get; private set; }

    /// <summary>Counted from the shop design (task D.7): "Update quotation" replaces these lines and keeps the others.</summary>
    public bool FromDesign { get; private set; }

    /// <summary>Null for a typed line or a charge.</summary>
    public long? ProductVariantId { get; private set; }

    /// <summary>Item description, or the charge's name.</summary>
    public string Description { get; private set; } = string.Empty;

    /// <summary>"Finishes" list item (catalogue and typed lines; task E.11).</summary>
    public long? FinishId { get; private set; }

    /// <summary>"Colours" list item (catalogue and typed lines; task E.11).</summary>
    public long? ColourId { get; private set; }

    /// <summary>Typed lines only (task E.11): a catalogue line takes its size from the product size. Whole mm.</summary>
    public int? LengthMm { get; private set; }

    public int? WidthMm { get; private set; }

    public int? HeightMm { get; private set; }

    /// <summary>"Units" list item; null for a charge.</summary>
    public long? UnitId { get; private set; }

    public string? HsnCode { get; private set; }

    public decimal Quantity { get; private set; }

    public decimal Rate { get; private set; }

    public decimal DiscountPercent { get; private set; }

    public long TaxRateId { get; private set; }

    public decimal GstPercent { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    private QuotationLine()
    {
    }

    public QuotationLine(long quotationId, int sortOrder)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(quotationId);
        QuotationId = quotationId;
        SortOrder = sortOrder;
    }

    public GstLineInput ToGstInput() => new(Quantity, Rate, DiscountPercent, GstPercent);

    public void Set(bool isCharge, long? productVariantId, string description, long? finishId, long? colourId, long? unitId,
        string? hsnCode, decimal quantity, decimal rate, decimal discountPercent, long taxRateId, decimal gstPercent, bool fromDesign = false)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(taxRateId);
        if (quantity <= 0 || quantity > MaxQuantity || decimal.Round(quantity, 3) != quantity)
        {
            throw new ArgumentException("Enter a quantity above 0 with at most three decimals.", nameof(quantity));
        }

        if (rate < 0 || rate > MaxRate || decimal.Round(rate, 2) != rate)
        {
            throw new ArgumentException("Enter a rate from 0 to 9,99,99,999 with at most two decimals.", nameof(rate));
        }

        if (discountPercent is < 0 or > 100 || decimal.Round(discountPercent, 2) != discountPercent)
        {
            throw new ArgumentException("Enter a discount from 0 to 100% with at most two decimals.", nameof(discountPercent));
        }

        if (isCharge && (productVariantId is not null || discountPercent != 0 || quantity != 1))
        {
            throw new ArgumentException("A charge is one amount with no discount.", nameof(isCharge));
        }

        if (!isCharge && unitId is null)
        {
            throw new ArgumentException("Choose the unit.", nameof(unitId));
        }

        if (isCharge && fromDesign)
        {
            throw new ArgumentException("A charge is never counted from the design.", nameof(fromDesign));
        }

        IsCharge = isCharge;
        FromDesign = fromDesign;
        ProductVariantId = productVariantId;
        Description = TextRules.Required(description, DescriptionMaxLength, nameof(description));
        FinishId = finishId;
        ColourId = colourId;
        UnitId = unitId;
        HsnCode = TextRules.Optional(hsnCode, HsnMaxLength);
        Quantity = quantity;
        Rate = rate;
        DiscountPercent = discountPercent;
        TaxRateId = taxRateId;
        GstPercent = gstPercent;
    }

    /// <summary>Task E.11: L × W × H of a typed line (1 to 100,000 mm each, all optional). Call after <see cref="Set"/>.</summary>
    public void SetSize(int? lengthMm, int? widthMm, int? heightMm)
    {
        if ((IsCharge || ProductVariantId is not null) && (lengthMm ?? widthMm ?? heightMm) is not null)
        {
            throw new ArgumentException("Only a typed line has its own size.", nameof(lengthMm));
        }

        foreach (var size in new[] { lengthMm, widthMm, heightMm })
        {
            if (size is < 1 or > Catalogue.ProductVariant.MaxSizeMm)
            {
                throw new ArgumentException($"Sizes are 1 to {Catalogue.ProductVariant.MaxSizeMm} mm.", nameof(lengthMm));
            }
        }

        LengthMm = lengthMm;
        WidthMm = widthMm;
        HeightMm = heightMm;
    }

    public void SetResult(GstLineResult result)
    {
        ArgumentNullException.ThrowIfNull(result);
        Taxable = result.Taxable;
        Cgst = result.Cgst;
        Sgst = result.Sgst;
        Igst = result.Igst;
    }

    /// <summary>A copy for the next version of the quotation.</summary>
    public QuotationLine CopyTo(long quotationId)
    {
        var copy = new QuotationLine(quotationId, SortOrder);
        copy.Set(IsCharge, ProductVariantId, Description, FinishId, ColourId, UnitId, HsnCode, Quantity, Rate, DiscountPercent, TaxRateId, GstPercent, FromDesign);
        copy.SetSize(LengthMm, WidthMm, HeightMm);
        copy.Taxable = Taxable;
        copy.Cgst = Cgst;
        copy.Sgst = Sgst;
        copy.Igst = Igst;
        return copy;
    }
}
