using System.Globalization;
using System.Linq.Expressions;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Design;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Design;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Crm;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// Quotations (task 1.8, spec §5). Rules decided 25 Nov 2026: see <see cref="Quotation"/>. Catalogue lines take the
/// product's rate, unit, HSN and GST from the catalogue on every save of a Draft (the rate cannot be typed); typed lines
/// and charges carry their own. Totals come from <see cref="GstCalculator"/> and are stored.
/// </summary>
internal sealed partial class QuotationService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IQuotationService
{
    private static readonly Dictionary<string, Expression<Func<Quotation, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = q => q.Id, // numbers are given in order; text would sort "QT/0010" before "QT/9"
        ["quoteDate"] = q => q.QuoteDate,
        ["validTill"] = q => q.ValidTill,
        ["grandTotal"] = q => q.GrandTotal,
        ["status"] = q => q.Status,
    };

    private const string DefaultSort = "-number";

    /// <summary>Who does the next step of a quotation (same keys as the front end's quotationNext.ts, task G.3).</summary>
    private static readonly Dictionary<string, (string Screen, PermissionActions Action)> Steps = new(StringComparer.Ordinal)
    {
        ["edit"] = (Permissions.Quotations, PermissionActions.Edit),
        ["approve"] = (Permissions.Quotations, PermissionActions.Approve),
        ["order"] = (Permissions.Orders, PermissionActions.Create),
    };

    /// <summary>A line before it is stored: what the request (or a stored line) resolves to.</summary>
    private sealed record Draft(
        bool IsCharge, long? VariantId, string Description, long? FinishId, long? ColourId, long? UnitId, string? Hsn,
        decimal Quantity, decimal Rate, decimal DiscountPercent, long TaxRateId, decimal GstPercent, bool FromDesign = false,
        int? LengthMm = null, int? WidthMm = null, int? HeightMm = null)
    {
        public GstLineInput Input => new(Quantity, Rate, DiscountPercent, GstPercent);

        public static Draft Of(QuotationLine l) => new(l.IsCharge, l.ProductVariantId, l.Description, l.FinishId, l.ColourId, l.UnitId,
            l.HsnCode, l.Quantity, l.Rate, l.DiscountPercent, l.TaxRateId, l.GstPercent, l.FromDesign, l.LengthMm, l.WidthMm, l.HeightMm);
    }

    private sealed record Row(
        long Id, string Number, int VersionNumber, DateOnly QuoteDate, DateOnly ValidTill, string? CustomerName, string? LeadName,
        string? AssignedTo, decimal GrandTotal, QuotationStatus Status)
    {
        public QuotationListItemDto ToDto() => new(Id, Number, VersionNumber, QuoteDate, ValidTill, CustomerName ?? LeadName ?? string.Empty,
            CustomerName is null, AssignedTo, GrandTotal, Status.ToString());
    }

    public async Task<PagedResult<QuotationListItemDto>> ListAsync(PageRequest request, QuotationListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var page = await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<QuotationListItemDto>([.. page.Items.Select(r => r.ToDto())], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, QuotationListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(StatusRecord.Quotation, cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(QuotationExport.Columns(key => names.GetValueOrDefault(key, key)), columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Quotations", picked, [.. rows.Select(r => r.ToDto())]);
    }

    private IQueryable<Row> Rows(EffectivePermissions me, PageRequest request, QuotationListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();
        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var leads = db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);

        var status = string.IsNullOrWhiteSpace(filter.Status) ? QuotationListFilters.Current : filter.Status;
        if (string.Equals(status, QuotationListFilters.Current, StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(q => q.Status != QuotationStatus.Revised);
        }
        else if (!string.Equals(status, QuotationListFilters.All, StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<QuotationStatus>(status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(q => q.Status == wanted);
        }

        if (filter.AssignedToId is { } assignedToId)
        {
            query = query.Where(q => q.AssignedToId == assignedToId);
        }

        if (filter.CustomerId is { } customerId)
        {
            query = query.Where(q => q.CustomerId == customerId || leads.Any(l => l.Id == q.LeadId && l.CustomerId == customerId));
        }

        if (filter.LeadId is { } leadId)
        {
            query = query.Where(q => q.LeadId == leadId);
        }

        query = search.Apply(query, request.Search, q => q.Number,
                q => customers.Where(c => c.Id == q.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                q => leads.Where(l => l.Id == q.LeadId).Select(l => l.BusinessName).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, DefaultSort);

        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        return query.Select(q => new Row(
            q.Id,
            q.Number,
            q.VersionNumber,
            q.QuoteDate,
            q.ValidTill,
            customers.Where(c => c.Id == q.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
            leads.Where(l => l.Id == q.LeadId).Select(l => l.BusinessName).FirstOrDefault(),
            users.Where(u => u.Id == q.AssignedToId).Select(u => u.FullName).FirstOrDefault(),
            q.GrandTotal,
            q.Status));
    }

    public async Task<QuotationOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var people = CanAssign(me)
            ? await db.Users.AsNoTracking()
                .Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive)
                .OrderBy(u => u.FullName)
                .Select(u => new OptionDto(u.Id, u.FullName))
                .ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        var names = await StatusNamesAsync(StatusRecord.Quotation, cancellationToken).ConfigureAwait(false);
        var statuses = Enum.GetValues<QuotationStatus>()
            .Select(s => new StatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()), s != QuotationStatus.Revised, false))
            .ToList();
        var units = await db.MasterItems.AsNoTracking().Where(m => m.List == MasterList.Unit).OrderBy(m => m.SortOrder)
            .Select(m => new ListOptionDto(m.Id, m.Name, m.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var rates = await db.TaxRates.AsNoTracking().OrderBy(r => r.SortOrder).ThenBy(r => r.RatePercent)
            .Select(r => new TaxRateOptionDto(r.Id, r.Name, r.RatePercent, r.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var hsn = await db.HsnCodes.AsNoTracking().OrderBy(h => h.Code)
            .Select(h => new HsnOptionDto(h.Id, h.Code, h.Description, h.DefaultTaxRateId, h.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var terms = await db.PrintLayouts.AsNoTracking().Where(p => p.Document == PrintDocument.Quotation).Select(p => p.Terms)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return new QuotationOptionsDto(
            people,
            statuses,
            units,
            rates,
            hsn,
            CanAssign(me),
            me.Can(Permissions.Quotations, PermissionActions.Approve),
            Limit(me),
            await ValidityDaysAsync(cancellationToken).ConfigureAwait(false),
            terms,
            await CrmDefaults.StateCodeAsync(db, me, cancellationToken).ConfigureAwait(false),
            await ExtraChargeOptionsAsync(cancellationToken).ConfigureAwait(false),
            await StepDoers.NamesAsync(db, me, Steps, cancellationToken).ConfigureAwait(false));
    }

    /// <summary>The Design library's extra charges for "Add charge" (task D.1); older databases get the starting ones first.</summary>
    private async Task<IReadOnlyList<ExtraChargeOptionDto>> ExtraChargeOptionsAsync(CancellationToken cancellationToken)
    {
        await Design.DesignLibraryDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        return await db.ExtraCharges.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.Name)
            .Select(c => new ExtraChargeOptionDto(c.Id, c.Name, c.DefaultAmount, c.DefaultPercent, c.TaxRateId, c.HsnCodeId))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationPreviewDto> PreviewAsync(QuotationPreviewRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var drafts = await BuildAsync(request.Lines, request.Charges, [], cancellationToken).ConfigureAwait(false);
        var seller = await SellerStateAsync(currentUser.BranchId, cancellationToken).ConfigureAwait(false);
        var totals = await CalculateAsync(seller, request.PlaceOfSupply, drafts, cancellationToken).ConfigureAwait(false);
        var lines = await LineDtosAsync(drafts, totals.Lines.Concat(totals.Charges).ToList(), cancellationToken).ConfigureAwait(false);
        var highest = Highest(drafts);
        return new QuotationPreviewDto(
            [.. lines.Where(l => !l.IsCharge)],
            [.. lines.Where(l => l.IsCharge)],
            new QuotationTotalsDto(totals.IsInterState, totals.Lines.Concat(totals.Charges).Sum(l => l.Gross), totals.Discount, totals.Taxable,
                totals.Cgst, totals.Sgst, totals.Igst, totals.RoundOff, totals.GrandTotal, AmountInWords.Rupees(totals.GrandTotal), highest),
            Limit(me) is { } limit && highest > limit);
    }

    public async Task<QuotationDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await Visible(me).AsNoTracking().SingleOrDefaultAsync(q => q.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That quotation was not found.");
        return await ToDtoAsync(me, quotation, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDto> CreateAsync(SaveQuotationRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await PartyChecks.CheckPartyAsync(db, me, request.CustomerId, request.LeadId, "This lead is now a customer. Quote the customer instead.", cancellationToken).ConfigureAwait(false);

        // Task F.43: the same new quotation saved again because the first answer got lost: it is updated, not made twice.
        if (request.ClientKey is { } key
            && await db.Quotations.AsNoTracking().Where(q => q.ClientKey == key && q.CreatedById == me.UserId && q.CustomerId == request.CustomerId && q.LeadId == request.LeadId)
                .Select(q => new { q.Id, q.Version }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false) is { } made)
        {
            return await UpdateAsync(made.Id, request with { Version = made.Version }, cancellationToken).ConfigureAwait(false);
        }

        var id = await SaveNewAsync(me, request, null, cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Saves a new quotation with its number in one transaction (a failed save gives the number back: no gaps).
    /// <paramref name="inTransaction"/> adds more steps to the same transaction (Make quotation links the design).
    /// </summary>
    private async Task<long> SaveNewAsync(EffectivePermissions me, SaveQuotationRequest request, Func<Quotation, Task>? inTransaction, CancellationToken cancellationToken)
    {
        var assignedToId = CanAssign(me) ? request.AssignedToId ?? me.UserId!.Value : me.UserId!.Value;
        await PartyChecks.CheckPersonAsync(db, assignedToId, null, cancellationToken).ConfigureAwait(false);
        await PartyChecks.CheckShowroomAsync(db, request.CustomerId, request.ShowroomId, cancellationToken).ConfigureAwait(false);
        var drafts = await BuildAsync(request.Lines, request.Charges, [], cancellationToken).ConfigureAwait(false);
        var seller = await SellerStateAsync(currentUser.BranchId, cancellationToken).ConfigureAwait(false);
        var totals = await CalculateAsync(seller, request.PlaceOfSupply, drafts, cancellationToken).ConfigureAwait(false);

        var quotation = new Quotation(request.CustomerId, request.LeadId, Today(), request.ClientKey);
        DomainRules.Apply(() => quotation.Update(request.ValidTill, request.ShowroomId, request.PlaceOfSupply, assignedToId, request.Terms, request.Notes));
        quotation.SetTotals(seller, totals);

        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            db.Quotations.Add(quotation);
            quotation.SetNumber(await numbering.NextAsync(DocumentType.Quotation, currentUser.BranchId, cancellationToken).ConfigureAwait(false), 1);

            // Taking the number waits for a first save still on its way, so its quotation is seen here.
            if (request.ClientKey is { } key && await db.Quotations.AnyAsync(q => q.ClientKey == key && q.CreatedById == me.UserId, cancellationToken).ConfigureAwait(false))
            {
                throw new ConflictException("This quotation was just saved. Press Save again to keep your latest changes.");
            }

            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            SyncLines(quotation.Id, [], drafts, totals);
            if (inTransaction is not null)
            {
                await inTransaction(quotation).ConfigureAwait(false);
            }

            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return quotation.Id;
    }

    public async Task<QuotationDto> MakeFromDesignAsync(long shopDesignId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var design = await db.ShopDesigns.VisibleTo(me).SingleOrDefaultAsync(d => d.Id == shopDesignId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That shop design was not found.");
        if (design.IsShared)
        {
            throw new BusinessRuleException(ShopDesign.SharedHasNoCustomer); // task K.4
        }

        if (design.Status == ShopDesignStatus.Superseded)
        {
            throw new BusinessRuleException(design.LockedMessage);
        }

        // One quotation per design: a second tap, or Make quotation on a newer revision, opens the one already made
        // (which then offers Update quotation).
        var revisionIds = db.ShopDesigns.Where(x => x.Number == design.Number).Select(x => x.Id);
        var made = await db.Quotations.AsNoTracking()
            .Where(q => q.ShopDesignId != null && revisionIds.Contains(q.ShopDesignId.Value) && q.Status != QuotationStatus.Revised)
            .OrderByDescending(q => q.Id).Select(q => new { q.Id, q.Number, q.Status }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (made is not null)
        {
            if (!await Visible(me).AnyAsync(q => q.Id == made.Id, cancellationToken).ConfigureAwait(false))
            {
                throw new BusinessRuleException($"Quotation {made.Number} was already made from this design.");
            }

            var current = await GetAsync(made.Id, cancellationToken).ConfigureAwait(false);
            if (made.Status != QuotationStatus.Converted || !current.CanRevise)
            {
                return current;
            }

            // Task F.47: its order was cancelled, so Make quotation makes the next version.
            var next = new QuotationActionRequest(null, current.Version);
            return current.ShopDesign!.Changed
                ? await UpdateFromDesignAsync(made.Id, next, cancellationToken).ConfigureAwait(false)
                : await ReviseAsync(made.Id, next, cancellationToken).ConfigureAwait(false);
        }

        var (counted, fingerprint) = await DesignQuoteLines.CountAsync(db, design, cancellationToken).ConfigureAwait(false);
        if (counted.Count == 0)
        {
            throw new BusinessRuleException("This design has no props, bases or backdrops to price yet. Fill the units with props first.");
        }

        // A lead that became a customer since the design was made: quote the customer.
        long? customerId = design.CustomerId, leadId = design.LeadId, showroomId = design.ShowroomId;
        string? partyState = null;
        if (leadId is { } l)
        {
            var lead = await db.Leads.AsNoTracking().Where(x => x.Id == l).Select(x => new { x.CustomerId, x.StateCode }).FirstAsync(cancellationToken).ConfigureAwait(false);
            if (lead.CustomerId is { } converted)
            {
                (customerId, leadId, showroomId) = (converted, null, null);
            }

            partyState = lead.StateCode;
        }

        if (customerId is { } c)
        {
            partyState = (showroomId is { } s
                    ? await db.CustomerShowrooms.AsNoTracking().Where(x => x.Id == s).Select(x => x.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
                    : null)
                ?? await db.Customers.AsNoTracking().Where(x => x.Id == c).Select(x => x.StateCode).FirstAsync(cancellationToken).ConfigureAwait(false);
        }

        var placeOfSupply = IndianStates.IsValidCode(partyState ?? string.Empty)
            ? partyState!
            : await SellerStateAsync(currentUser.BranchId, cancellationToken).ConfigureAwait(false);
        var assignedToId = design.AssignedToId is { } a && await db.Users.AnyAsync(u => u.Id == a && u.IsActive, cancellationToken).ConfigureAwait(false)
            ? a
            : me.UserId!.Value;
        var terms = await db.PrintLayouts.AsNoTracking().Where(p => p.Document == PrintDocument.Quotation).Select(p => p.Terms)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var taxRateId = await BackdropTaxRateAsync(cancellationToken).ConfigureAwait(false);
        var request = new SaveQuotationRequest(customerId, leadId, showroomId, Today().AddDays(await ValidityDaysAsync(cancellationToken).ConfigureAwait(false)),
            placeOfSupply, assignedToId, terms, null, [.. counted.Select(d => LineRequest(d, 0m, taxRateId))], [], null);

        var id = await DesignStepAsync(async () =>
        {
            await PartyChecks.CheckPartyAsync(db, me, customerId, leadId, "This lead is now a customer. Quote the customer instead.", cancellationToken).ConfigureAwait(false);
            return await SaveNewAsync(me, request, async q =>
            {
                q.LinkDesign(design.Id, fingerprint);
                await MarkDesignQuotedAsync(design, q.Number, cancellationToken).ConfigureAwait(false);
                activity.Add(Quotation.RecordKey, q.Id, ActivityKind.Note, $"Made from shop design {design.Number} Rev {design.Revision}.");
            }, cancellationToken).ConfigureAwait(false);
        }).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDto> UpdateFromDesignAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (quotation.ShopDesignId is not { } linkedId)
        {
            throw new BusinessRuleException("This quotation was not made from a shop design.");
        }

        if (!quotation.IsEditable && !await CanReviseAsync(quotation, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException(quotation.Status switch
            {
                QuotationStatus.PendingApproval => "Approve or turn down the discount first.",
                QuotationStatus.Converted => OrderLives,
                _ => "This version can no longer change. Open the newest version.",
            });
        }

        var newest = await NewestRevisionAsync(linkedId, cancellationToken).ConfigureAwait(false);
        var (counted, fingerprint) = await DesignQuoteLines.CountAsync(db, newest, cancellationToken).ConfigureAwait(false);
        if (fingerprint == quotation.DesignFingerprint)
        {
            throw new BusinessRuleException("The design has not changed since this quotation was made.");
        }

        if (counted.Count == 0)
        {
            throw new BusinessRuleException($"Rev {newest.Revision} has no props, bases or backdrops to price yet.");
        }

        // What the linked revision suggested, to tell a rate typed by hand from one left as it was (task F.47).
        var linked = await db.ShopDesigns.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().FirstAsync(d => d.Id == linkedId, cancellationToken).ConfigureAwait(false);
        var (suggested, _) = await DesignQuoteLines.CountAsync(db, linked, cancellationToken).ConfigureAwait(false);
        var hsnCodes = await db.HsnCodes.AsNoTracking().ToDictionaryAsync(h => h.Id, h => h.Code, cancellationToken).ConfigureAwait(false);
        var taxRateId = await BackdropTaxRateAsync(cancellationToken).ConfigureAwait(false);
        List<string> notCarried = [];
        var targetId = await DesignStepAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
            var target = quotation;
            List<QuotationLine> existing;
            if (quotation.IsEditable)
            {
                existing = await db.QuotationLines.Where(l => l.QuotationId == id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
            }
            else
            {
                (target, existing) = await ReviseCoreAsync(quotation, cancellationToken).ConfigureAwait(false);
            }

            // Design lines keep what was typed on them; typed lines and charges stay as they are.
            var fresh = await BuildAsync([.. counted.Select(d => LineRequest(d, 0m, taxRateId))], [], existing, cancellationToken).ConfigureAwait(false);
            (var designDrafts, notCarried) = CarryOver([.. existing.Where(l => l.FromDesign)], suggested, hsnCodes, taxRateId, fresh);
            var drafts = designDrafts
                .Concat(existing.Where(l => !l.IsCharge && !l.FromDesign).Select(Draft.Of))
                .Concat(existing.Where(l => l.IsCharge).Select(Draft.Of))
                .ToList();
            var seller = await SellerStateAsync(target.BranchId, cancellationToken).ConfigureAwait(false);
            var totals = await CalculateAsync(seller, target.PlaceOfSupply, drafts, cancellationToken).ConfigureAwait(false);
            target.SetTotals(seller, totals);
            target.LinkDesign(newest.Id, fingerprint);
            AskAgainIfFurther(me, target, existing, drafts);
            SyncLines(target.Id, existing, drafts, totals);
            await MarkDesignQuotedAsync(newest, target.Number, cancellationToken).ConfigureAwait(false);
            var note = $"Design lines counted again from shop design {newest.Number} Rev {newest.Revision}."
                + (notCarried.Count == 0 ? string.Empty : $" Lines to check: {string.Join("; ", notCarried)}.");
            activity.Add(Quotation.RecordKey, target.Id, ActivityKind.Note, note.Length <= ActivityEntry.TextMaxLength ? note : note[..(ActivityEntry.TextMaxLength - 1)] + "…");
            db.Entry(target).Property(q => q.UpdatedAtUtc).IsModified = true;
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
            return target.Id;
        }).ConfigureAwait(false);
        var updated = await GetAsync(targetId, cancellationToken).ConfigureAwait(false);
        return notCarried.Count == 0 ? updated : updated with { NotCarried = notCarried };
    }

    /// <summary>
    /// Task F.47: puts what was typed on the old design lines (rate, discount, GST, HSN, finish, colour, size) on the same lines
    /// counted again. A rate left as the design suggested takes the design's new price. A product counted in another colour keeps
    /// its discount. Returns the lines, and a text for each old line to check: its typed values found no place, or it is a backdrop
    /// priced otherwise in the Design library (which holds today's price only, so a typed price and an old one look the same).
    /// </summary>
    private static (List<Draft> Drafts, List<string> NotCarried) CarryOver(List<QuotationLine> old, List<DesignLine> suggested,
        Dictionary<long, string> hsnCodes, long taxRateId, List<Draft> fresh)
    {
        var suggestions = suggested.ToLookup(d => DesignKey(d.VariantId, d.Description));
        var oldByKey = old.ToLookup(l => DesignKey(l.ProductVariantId, l.Description));
        var freshByKey = Enumerable.Range(0, fresh.Count).ToLookup(i => DesignKey(fresh[i].VariantId, fresh[i].Description));
        var drafts = fresh.ToList();
        var matched = new HashSet<int>();
        List<(QuotationLine Line, DesignLine? Suggestion)> left = [];
        List<string> kept = [];
        foreach (var group in oldByKey)
        {
            // Lines with the same text (bases that differ only in price) are told apart by the price the design gave them.
            var lines = group.ToList();
            var before = suggestions[group.Key].ToList();
            var now = freshByKey[group.Key].ToList();
            for (var n = 0; n < lines.Count; n++)
            {
                var line = lines[n];
                var suggestion = before.Count == lines.Count ? before[n] : before.Find(b => b.Rate == line.Rate);
                var at = lines.Count == 1 && now.Count == 1 ? 0 : now.FindIndex(i => !matched.Contains(i) && fresh[i].Rate == suggestion?.Rate);
                if (at < 0)
                {
                    left.Add((line, suggestion));
                    continue;
                }

                var index = now[at];
                var d = drafts[index];
                if (d.VariantId is null && d.Description.StartsWith("Backdrop: ", StringComparison.Ordinal) && line.Rate != d.Rate)
                {
                    kept.Add(string.Create(CultureInfo.InvariantCulture, $"{d.Description}: kept ₹{line.Rate:#,0.00}, the Design library says ₹{d.Rate:#,0.00}"));
                }

                drafts[index] = d.VariantId is not null
                    ? d with { DiscountPercent = line.DiscountPercent, FinishId = line.FinishId, ColourId = line.ColourId }
                    : d with
                    {
                        DiscountPercent = line.DiscountPercent, FinishId = line.FinishId, ColourId = line.ColourId,
                        Rate = line.Rate == suggestion?.Rate ? d.Rate : line.Rate, TaxRateId = line.TaxRateId, GstPercent = line.GstPercent,
                        Hsn = line.HsnCode ?? d.Hsn, LengthMm = line.LengthMm, WidthMm = line.WidthMm, HeightMm = line.HeightMm,
                    };
                matched.Add(index);
            }
        }

        foreach (var product in left.Where(x => x.Line.ProductVariantId is not null).ToLookup(x => x.Line.ProductVariantId))
        {
            var open = Enumerable.Range(0, drafts.Count).Where(i => !matched.Contains(i) && drafts[i].VariantId == product.Key).ToList();
            if (open.Count > 0 && product.Select(x => x.Line.DiscountPercent).Distinct().Count() == 1)
            {
                open.ForEach(i => drafts[i] = drafts[i] with { DiscountPercent = product.First().Line.DiscountPercent });
                left.RemoveAll(x => x.Line.ProductVariantId == product.Key && x.Line.FinishId is null && x.Line.ColourId is null);
            }
        }

        bool Typed(QuotationLine l, DesignLine? s) => l.DiscountPercent != 0 || l.FinishId is not null || l.ColourId is not null
            || (l.ProductVariantId is null && (l.Rate != s?.Rate || l.TaxRateId != taxRateId || (l.LengthMm ?? l.WidthMm ?? l.HeightMm) is not null
                || (l.HsnCode is not null && l.HsnCode != (s.HsnCodeId is { } h ? hsnCodes.GetValueOrDefault(h) : null))));
        return (drafts, [.. left.Where(x => Typed(x.Line, x.Suggestion)).Select(x => string.Create(CultureInfo.InvariantCulture,
            $"{x.Line.Description} (had ₹{x.Line.Rate:#,0.00}, discount {Percent(x.Line.DiscountPercent)}, GST {Percent(x.Line.GstPercent)}{(x.Line.HsnCode is { } code ? $", HSN {code}" : string.Empty)})")), .. kept]);
    }

    /// <summary>The same design line in two revisions: its size and text. A backdrop's "3 units, 2 shelves" counts, so it is left out.</summary>
    private static string DesignKey(long? variantId, string description) => $"{variantId}|{UnitCount().Replace(description, ")")}";

    [GeneratedRegex(@"(, \d+ (units?|shelf|shelves))+\)$", RegexOptions.CultureInvariant)]
    private static partial Regex UnitCount();

    /// <summary>
    /// Task F.47 (question 4): what the Owner allowed stays allowed until a discount above this person's limit is added or raised,
    /// or covers more pieces. The same goods are looked at together, so moving or splitting lines asks nothing. A higher discount
    /// typed by someone who may approve any discount is approved with it.
    /// </summary>
    private static void AskAgainIfFurther(EffectivePermissions me, Quotation quotation, List<QuotationLine> before, List<Draft> after)
    {
        if (quotation.ApprovedDiscountPercent is null)
        {
            return;
        }

        if (Limit(me) is not { } limit)
        {
            if (me.Can(Permissions.Quotations, PermissionActions.Approve))
            {
                quotation.RaiseApproval(after.Where(d => !d.IsCharge).Select(d => d.DiscountPercent).DefaultIfEmpty().Max(), me.UserId!.Value);
            }

            return;
        }

        static string Goods(long? variantId, string description) => variantId is { } v ? $"#{v}" : DesignKey(null, description);
        var old = before.Where(l => !l.IsCharge).ToLookup(l => Goods(l.ProductVariantId, l.Description));
        var lines = after.Where(d => !d.IsCharge).ToLookup(d => Goods(d.VariantId, d.Description));
        if (lines.Any(g => g.Any(d => d.DiscountPercent > limit
            && g.Where(x => x.DiscountPercent >= d.DiscountPercent).Sum(x => x.Quantity) > old[g.Key].Where(x => x.DiscountPercent >= d.DiscountPercent).Sum(x => x.Quantity))))
        {
            quotation.DropApproval();
        }
    }

    /// <summary>A counted line as an editor line: a prop size (rate from the catalogue) or a typed backdrop line.</summary>
    private static SaveQuotationLineRequest LineRequest(DesignLine d, decimal discountPercent, long taxRateId) => d.VariantId is { } v
        ? new SaveQuotationLineRequest(v, d.Description, null, null, d.Quantity, null, null, discountPercent, null, null, FromDesign: true)
        : new SaveQuotationLineRequest(null, d.Description, null, null, d.Quantity, d.UnitId, d.Rate, discountPercent, taxRateId, d.HsnCodeId, FromDesign: true);

    /// <summary>
    /// A line counted from the design fails the catalogue checks (a product size switched off, no unit in Settings…): tell
    /// the person what to fix instead of pointing at an editor field they cannot see.
    /// </summary>
    private static async Task<long> DesignStepAsync(Func<Task<long>> step)
    {
        try
        {
            return await step().ConfigureAwait(false);
        }
        catch (InputValidationException e)
        {
            var message = e.Errors.Values.SelectMany(m => m).FirstOrDefault() ?? "A line could not be made.";
            throw new BusinessRuleException($"The quotation could not be made from the design: {message}");
        }
    }

    /// <summary>Backdrop lines start at GST 18% (decided 27 Nov 2026), else the first active rate; editable on the line.</summary>
    private async Task<long> BackdropTaxRateAsync(CancellationToken cancellationToken) =>
        await db.TaxRates.AsNoTracking().Where(r => r.IsActive).OrderBy(r => r.RatePercent == 18m ? 0 : 1).ThenBy(r => r.SortOrder)
            .Select(r => (long?)r.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
        ?? throw new BusinessRuleException("Switch on a GST rate in Settings → Tax first.");

    /// <summary>The newest revision of the design a quotation points at (the one Update quotation counts from).</summary>
    private async Task<ShopDesign> NewestRevisionAsync(long shopDesignId, CancellationToken cancellationToken)
    {
        var number = await db.ShopDesigns.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(d => d.Id == shopDesignId)
            .Select(d => d.Number).FirstAsync(cancellationToken).ConfigureAwait(false);
        return await db.ShopDesigns.Where(d => d.Number == number).OrderByDescending(d => d.Id).FirstAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The revision a quotation was counted from becomes Quoted (task D.7) and is locked; an Activity line says so.</summary>
    private async Task MarkDesignQuotedAsync(ShopDesign design, string quotationNumber, CancellationToken cancellationToken)
    {
        if (design.Status == ShopDesignStatus.Quoted)
        {
            activity.Add(ShopDesign.RecordKey, design.Id, ActivityKind.Note, $"Quotation {quotationNumber} counted from this revision.");
            return;
        }

        var names = await StatusNamesAsync(StatusRecord.ShopDesign, cancellationToken).ConfigureAwait(false);
        var from = design.Status;
        DomainRules.Apply(() => design.MarkQuoted());
        activity.Add(ShopDesign.RecordKey, design.Id, ActivityKind.StatusChange,
            $"{names[from.ToString()]} → {names[nameof(ShopDesignStatus.Quoted)]} (quotation {quotationNumber})");
    }

    public async Task<QuotationDto> UpdateAsync(long id, SaveQuotationRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!quotation.IsEditable)
        {
            throw new BusinessRuleException("Only a Draft can be changed. Use Revise to make a new version.");
        }

        var assignedToId = CanAssign(me) ? request.AssignedToId ?? quotation.AssignedToId!.Value : quotation.AssignedToId!.Value;
        await PartyChecks.CheckPersonAsync(db, assignedToId, quotation.AssignedToId, cancellationToken).ConfigureAwait(false);
        await PartyChecks.CheckShowroomAsync(db, quotation.CustomerId, request.ShowroomId, cancellationToken).ConfigureAwait(false);
        var existing = await db.QuotationLines.Where(l => l.QuotationId == id).OrderBy(l => l.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var drafts = await BuildAsync(request.Lines, request.Charges, existing, cancellationToken).ConfigureAwait(false);
        var seller = await SellerStateAsync(quotation.BranchId, cancellationToken).ConfigureAwait(false);
        var totals = await CalculateAsync(seller, request.PlaceOfSupply, drafts, cancellationToken).ConfigureAwait(false);

        DomainRules.Apply(() => quotation.Update(request.ValidTill, request.ShowroomId, request.PlaceOfSupply, assignedToId, request.Terms, request.Notes));
        quotation.SetTotals(seller, totals);
        AskAgainIfFurther(me, quotation, existing, drafts);
        SyncLines(quotation.Id, existing, drafts, totals);

        // A change to lines only must still check and bump the quotation's version.
        db.Entry(quotation).Property(q => q.UpdatedAtUtc).IsModified = true;
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDto> SendAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        await SendStepAsync(me, quotation, mayAskOwner: true, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Task G.3, "Customer said yes": the sent and approved steps of today, on a quotation the caller loaded, locked and saves with
    /// its order. A Draft above the person's discount limit is refused, not sent to the Owner.
    /// </summary>
    internal async Task CustomerSaidYesAsync(EffectivePermissions me, Quotation quotation, CancellationToken cancellationToken)
    {
        if (!me.Can(Permissions.Quotations, PermissionActions.Edit))
        {
            throw new ForbiddenException("You may make an order from an approved quotation, but not record the customer's yes.");
        }

        if (quotation.Status == QuotationStatus.Draft)
        {
            await SendStepAsync(me, quotation, mayAskOwner: false, cancellationToken).ConfigureAwait(false);
        }

        await CustomerApprovedStepAsync(quotation, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Not saved here: the caller does.</summary>
    private async Task SendStepAsync(EffectivePermissions me, Quotation quotation, bool mayAskOwner, CancellationToken cancellationToken)
    {
        var lines = await db.QuotationLines.AsNoTracking().Where(l => l.QuotationId == quotation.Id && !l.IsCharge)
            .Select(l => l.DiscountPercent).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (lines.Count == 0)
        {
            throw new BusinessRuleException("Add at least one line before sending.");
        }

        var highest = lines.Max();
        var needsApproval = quotation.NeedsApproval(highest, Limit(me));
        if (needsApproval && !mayAskOwner)
        {
            throw new BusinessRuleException($"A discount of {Percent(highest)} is above your limit. Ask the Owner first.");
        }

        await ChangeAsync(quotation, q => q.Send(needsApproval, Today(), clock.UtcNow),
            needsApproval ? $"discount {Percent(highest)}" : null, cancellationToken).ConfigureAwait(false);

        if (quotation.Status == QuotationStatus.Sent && quotation.LeadId is { } leadId)
        {
            await MarkLeadQuotedAsync(leadId, quotation.Number, cancellationToken).ConfigureAwait(false);
        }
    }

    public async Task<QuotationDto> ApproveDiscountAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var highest = await db.QuotationLines.AsNoTracking().Where(l => l.QuotationId == id && !l.IsCharge)
            .MaxAsync(l => (decimal?)l.DiscountPercent, cancellationToken).ConfigureAwait(false) ?? 0m;
        await ChangeAsync(quotation, q => q.ApproveDiscount(highest, me.UserId!.Value), $"discount {Percent(highest)} approved", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDto> TurnDownAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var reason = RequiredReason(request.Reason, "Say why the discount is turned down.");
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        await ChangeAsync(quotation, q => q.TurnDown(reason), $"discount turned down: {reason}", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDto> CustomerApprovedAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        await CustomerApprovedStepAsync(quotation, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Not saved here: the caller does.</summary>
    private async Task CustomerApprovedStepAsync(Quotation quotation, CancellationToken cancellationToken)
    {
        var late = quotation.ValidTill < Today() ? $" after valid till {quotation.ValidTill.ToString("dd-MMM-yyyy", CultureInfo.InvariantCulture)}, old price kept" : string.Empty;
        await ChangeAsync(quotation, q => q.CustomerApproved(), $"customer approved{late}", cancellationToken).ConfigureAwait(false);
        if (quotation.ShopDesignId is { } designId)
        {
            // Task F.47 (question 8): the yes covers the 3D design it was counted from; that revision is locked already.
            activity.Add(ShopDesign.RecordKey, designId, ActivityKind.Note, $"Customer approved quotation {quotation.Number} v{quotation.VersionNumber}, so this revision is approved.");
        }
    }

    public async Task<QuotationDto> CustomerRejectedAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var reason = RequiredReason(request.Reason, "Say why the customer said no.");
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        await ChangeAsync(quotation, q => q.CustomerRejected(reason), reason, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDto> ReviseAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        Quotation next;
        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            (next, _) = await ReviseCoreAsync(quotation, cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(next.Id, cancellationToken).ConfigureAwait(false);
    }

    private const string OrderLives = "An order was made from this quotation. Cancel the order first.";

    /// <summary>Task F.47: a Converted quotation whose order was cancelled (cancelled is final) can get a new version.</summary>
    internal static async Task<bool> OrderCancelledAsync(AppDbContext db, long quotationId, QuotationStatus status, CancellationToken cancellationToken) =>
        status == QuotationStatus.Converted
        && !await db.SalesOrders.AnyAsync(o => o.QuotationId == quotationId && o.Status != SalesOrderStatus.Cancelled, cancellationToken).ConfigureAwait(false);

    private async Task<bool> CanReviseAsync(Quotation q, CancellationToken cancellationToken) =>
        Quotation.CanRevise(q.Status, await OrderCancelledAsync(db, q.Id, q.Status, cancellationToken).ConfigureAwait(false));

    /// <summary>Makes the next version with copies of the lines (saved; the caller owns the transaction). Returns it and its lines.</summary>
    private async Task<(Quotation Next, List<QuotationLine> Lines)> ReviseCoreAsync(Quotation quotation, CancellationToken cancellationToken)
    {
        var orderCancelled = await OrderCancelledAsync(db, quotation.Id, quotation.Status, cancellationToken).ConfigureAwait(false);
        if (quotation.Status == QuotationStatus.Converted && !orderCancelled)
        {
            throw new BusinessRuleException(OrderLives);
        }

        var days = await ValidityDaysAsync(cancellationToken).ConfigureAwait(false);
        var lines = await db.QuotationLines.AsNoTracking().Where(l => l.QuotationId == quotation.Id).OrderBy(l => l.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        Quotation next = null!;
        await ChangeAsync(quotation, q => next = q.Revise(Today(), days, orderCancelled), $"v{quotation.VersionNumber + 1} made", cancellationToken).ConfigureAwait(false);
        db.Quotations.Add(next);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        var copies = lines.Select(l => l.CopyTo(next.Id)).ToList();
        db.QuotationLines.AddRange(copies);
        activity.Add(Quotation.RecordKey, next.Id, ActivityKind.Note, $"Made from v{quotation.VersionNumber}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return (next, copies);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotation = await Visible(me).SingleOrDefaultAsync(q => q.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That quotation was not found.");
        if (quotation.Status != QuotationStatus.Draft || quotation.VersionNumber != 1)
        {
            throw new BusinessRuleException("Only a Draft that was never sent (version 1) can be deleted.");
        }

        if (await db.QuotationDesigns.AnyAsync(d => d.QuotationNumber == quotation.Number, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("Delete the design revisions first.");
        }

        db.QuotationLines.RemoveRange(await db.QuotationLines.Where(l => l.QuotationId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.Quotations.Remove(quotation); // soft delete: hidden, never erased; the number is not given again
        await ReopenDesignAsync(quotation, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Deleting the only quotation made from a revision makes it a Draft again (decided 3 Dec 2026); an Activity line says so.</summary>
    private async Task ReopenDesignAsync(Quotation quotation, CancellationToken cancellationToken)
    {
        if (quotation.ShopDesignId is not { } designId)
        {
            return;
        }

        var design = await db.ShopDesigns.FirstOrDefaultAsync(d => d.Id == designId, cancellationToken).ConfigureAwait(false);
        if (design?.Status != ShopDesignStatus.Quoted
            || await db.Quotations.AnyAsync(q => q.Id != quotation.Id && q.ShopDesignId == designId, cancellationToken).ConfigureAwait(false))
        {
            return;
        }

        var names = await StatusNamesAsync(StatusRecord.ShopDesign, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => design.BackToDraft());
        activity.Add(ShopDesign.RecordKey, design.Id, ActivityKind.StatusChange,
            $"{names[nameof(ShopDesignStatus.Quoted)]} → {names[nameof(ShopDesignStatus.Draft)]} (quotation {quotation.Number} deleted)");
    }

    public async Task<int> ExpireDueAsync(CancellationToken cancellationToken)
    {
        var today = Today();
        var due = await db.Quotations
            .Where(q => (q.Status == QuotationStatus.Draft || q.Status == QuotationStatus.PendingApproval || q.Status == QuotationStatus.Sent)
                && q.ValidTill < today)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        foreach (var quotation in due)
        {
            await ChangeAsync(quotation, q => q.Expire(today),
                $"valid till {quotation.ValidTill.ToString("dd-MMM-yyyy", CultureInfo.InvariantCulture)} passed", cancellationToken).ConfigureAwait(false);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return due.Count;
    }

    /// <summary>The one place a status changes here: applies the domain step and adds the Activity line ("Draft → Sent (…)").</summary>
    private async Task ChangeAsync(Quotation quotation, Action<Quotation> step, string? detail, CancellationToken cancellationToken)
    {
        var names = await StatusNamesAsync(StatusRecord.Quotation, cancellationToken).ConfigureAwait(false);
        var from = quotation.Status;
        DomainRules.Apply(() => step(quotation));
        var text = $"{names[from.ToString()]} → {names[quotation.Status.ToString()]}" + (detail is null ? string.Empty : $" ({detail})");
        activity.Add(Quotation.RecordKey, quotation.Id, ActivityKind.StatusChange, text);
    }

    /// <summary>Decided 25 Nov 2026: a lead's first sent quotation moves it to Quoted (unless it is Won, Lost or already Quoted).</summary>
    private async Task MarkLeadQuotedAsync(long leadId, string number, CancellationToken cancellationToken)
    {
        var lead = await db.Leads.SingleOrDefaultAsync(l => l.Id == leadId, cancellationToken).ConfigureAwait(false);
        if (lead is null || !lead.IsOpen || lead.Status == LeadStatus.Quoted)
        {
            return;
        }

        var names = await StatusNamesAsync(StatusRecord.Lead, cancellationToken).ConfigureAwait(false);
        var from = lead.Status;
        lead.ChangeStatus(LeadStatus.Quoted, null, null, clock.UtcNow);
        activity.Add(Lead.RecordKey, lead.Id, ActivityKind.StatusChange, $"{names[from.ToString()]} → {names[nameof(LeadStatus.Quoted)]} ({number} sent)");
    }

    /// <summary>Updates the stored lines by position (lines first, then charges); extra old rows are removed.</summary>
    private void SyncLines(long quotationId, List<QuotationLine> existing, List<Draft> drafts, GstTotals totals)
    {
        var results = totals.Lines.Concat(totals.Charges).ToList();
        for (var i = 0; i < drafts.Count; i++)
        {
            QuotationLine line;
            if (i < existing.Count)
            {
                line = existing[i];
            }
            else
            {
                line = new QuotationLine(quotationId, i);
                db.QuotationLines.Add(line);
            }

            var d = drafts[i];
            DomainRules.Apply(() => line.Set(d.IsCharge, d.VariantId, d.Description, d.FinishId, d.ColourId, d.UnitId, d.Hsn, d.Quantity, d.Rate,
                d.DiscountPercent, d.TaxRateId, d.GstPercent, d.FromDesign));
            DomainRules.Apply(() => line.SetSize(d.LengthMm, d.WidthMm, d.HeightMm));
            line.SetResult(results[i]);
        }

        db.QuotationLines.RemoveRange(existing.Skip(drafts.Count));
    }

    /// <summary>
    /// Resolves the editor's lines against the catalogue and the Settings lists. A switched-off product, size, unit, GST rate
    /// or HSN code may stay on a quotation that already has it, but is not offered for new lines.
    /// </summary>
    private async Task<List<Draft>> BuildAsync(IReadOnlyList<SaveQuotationLineRequest> lines, IReadOnlyList<SaveQuotationChargeRequest> charges,
        List<QuotationLine> existing, CancellationToken cancellationToken)
    {
        var keep = existing.SelectMany(l => new[] { l.ProductVariantId, l.UnitId, l.TaxRateId, l.FinishId, l.ColourId }).OfType<long>().ToHashSet();
        var keepHsn = existing.Select(l => l.HsnCode).OfType<string>().ToHashSet(StringComparer.Ordinal);
        var variantIds = lines.Select(l => l.ProductVariantId).OfType<long>().Distinct().ToList();
        var variants = await (
                from v in db.ProductVariants.AsNoTracking()
                join p in db.Products.AsNoTracking() on v.ProductId equals p.Id
                where variantIds.Contains(v.Id)
                select new { v.Id, v.SalePrice, Active = v.IsActive && p.IsActive, p.Name, v.Label, ProductId = p.Id, p.UnitId, p.HsnCodeId, p.TaxRateId })
            .ToDictionaryAsync(v => v.Id, cancellationToken).ConfigureAwait(false);
        var productIds = variants.Values.Select(v => v.ProductId).Distinct().ToList();
        var options = await (
                from o in db.ProductOptions.AsNoTracking()
                join m in db.MasterItems.AsNoTracking() on o.MasterItemId equals m.Id
                where productIds.Contains(o.ProductId)
                select new { o.ProductId, m.Id, m.List })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var rates = await db.TaxRates.AsNoTracking().ToDictionaryAsync(r => r.Id, r => new { r.RatePercent, r.IsActive }, cancellationToken).ConfigureAwait(false);
        var hsn = await db.HsnCodes.AsNoTracking().ToDictionaryAsync(h => h.Id, h => new { h.Code, h.IsActive }, cancellationToken).ConfigureAwait(false);
        var listItems = await db.MasterItems.AsNoTracking().Where(m => m.List == MasterList.Unit || m.List == MasterList.Finish || m.List == MasterList.Colour)
            .ToDictionaryAsync(m => m.Id, m => new { m.List, m.IsActive }, cancellationToken).ConfigureAwait(false);
        var units = listItems.Where(m => m.Value.List == MasterList.Unit).ToDictionary(m => m.Key, m => m.Value.IsActive);

        // Task E.11: a typed line may take any finish or colour from the Settings lists.
        void CheckListItem(long? itemId, MasterList list, string field, string message)
        {
            if (itemId is { } id && !(listItems.TryGetValue(id, out var item) && item.List == list && (item.IsActive || keep.Contains(id))))
            {
                throw new InputValidationException(field, message);
            }
        }

        decimal Rate(long? id, string field)
        {
            if (id is not { } rateId || !rates.TryGetValue(rateId, out var rate) || !(rate.IsActive || keep.Contains(rateId)))
            {
                throw new InputValidationException(field, "Choose the GST rate.");
            }

            return rate.RatePercent;
        }

        var drafts = new List<Draft>();
        for (var i = 0; i < lines.Count; i++)
        {
            var r = lines[i];
            var field = $"lines[{i}]";
            if (r.ProductVariantId is { } variantId)
            {
                if (!variants.TryGetValue(variantId, out var v) || !(v.Active || keep.Contains(variantId)))
                {
                    throw new InputValidationException($"{field}.productVariantId", "This product size is not available. Pick it again.");
                }

                CheckOption(r.FinishId, MasterList.Finish, $"{field}.finishId", "Pick a finish offered for this product.");
                CheckOption(r.ColourId, MasterList.Colour, $"{field}.colourId", "Pick a colour offered for this product.");
                var description = string.IsNullOrWhiteSpace(r.Description) ? $"{v.Name}, {v.Label}" : r.Description;
                drafts.Add(new Draft(false, variantId, description.Trim(), r.FinishId, r.ColourId, v.UnitId, hsn.GetValueOrDefault(v.HsnCodeId)?.Code,
                    r.Quantity, v.SalePrice, r.DiscountPercent, v.TaxRateId, Rate(v.TaxRateId, $"{field}.taxRateId"), r.FromDesign));

                void CheckOption(long? itemId, MasterList list, string optionField, string message)
                {
                    if (itemId is { } id && !options.Any(o => o.ProductId == v.ProductId && o.Id == id && o.List == list) && !keep.Contains(id))
                    {
                        throw new InputValidationException(optionField, message);
                    }
                }
            }
            else
            {
                if (r.UnitId is not { } unitId || !units.TryGetValue(unitId, out var unitActive) || !(unitActive || keep.Contains(unitId)))
                {
                    throw new InputValidationException($"{field}.unitId", "Choose the unit.");
                }

                string? code = null;
                if (r.HsnCodeId is { } hsnId)
                {
                    code = hsn.TryGetValue(hsnId, out var h) && (h.IsActive || keepHsn.Contains(h.Code))
                        ? h.Code
                        : throw new InputValidationException($"{field}.hsnCodeId", "Choose an HSN/SAC code from the list.");
                }

                CheckListItem(r.FinishId, MasterList.Finish, $"{field}.finishId", "Pick a finish from the list.");
                CheckListItem(r.ColourId, MasterList.Colour, $"{field}.colourId", "Pick a colour from the list.");
                foreach (var (size, name) in new[] { (r.LengthMm, "lengthMm"), (r.WidthMm, "widthMm"), (r.HeightMm, "heightMm") })
                {
                    if (size is < 1 or > ProductVariant.MaxSizeMm)
                    {
                        throw new InputValidationException($"{field}.{name}", $"Sizes are 1 to {ProductVariant.MaxSizeMm} mm.");
                    }
                }

                drafts.Add(new Draft(false, null, (r.Description ?? string.Empty).Trim(), r.FinishId, r.ColourId, unitId, code, r.Quantity, r.Rate ?? 0m,
                    r.DiscountPercent, r.TaxRateId!.Value, Rate(r.TaxRateId, $"{field}.taxRateId"), r.FromDesign, r.LengthMm, r.WidthMm, r.HeightMm));
            }
        }

        for (var i = 0; i < charges.Count; i++)
        {
            var c = charges[i];
            string? chargeCode = null;
            if (c.HsnCodeId is { } chargeHsn)
            {
                chargeCode = hsn.TryGetValue(chargeHsn, out var h) && (h.IsActive || keepHsn.Contains(h.Code))
                    ? h.Code
                    : throw new InputValidationException($"charges[{i}].hsnCodeId", "Choose an HSN/SAC code from the list.");
            }

            drafts.Add(new Draft(true, null, (c.Name ?? string.Empty).Trim(), null, null, null, chargeCode, 1, c.Amount, 0, c.TaxRateId!.Value,
                Rate(c.TaxRateId, $"charges[{i}].taxRateId")));
        }

        return drafts;
    }

    private async Task<GstTotals> CalculateAsync(string seller, string placeOfSupply, List<Draft> drafts, CancellationToken cancellationToken)
    {
        var roundOff = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.RoundOff)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        return GstCalculator.Calculate(seller, placeOfSupply, drafts.Where(d => !d.IsCharge).Select(d => d.Input),
            drafts.Where(d => d.IsCharge).Select(d => d.Input), roundOff);
    }

    /// <summary>The branch's state, else the company's (spec §5 "GST type").</summary>
    private async Task<string> SellerStateAsync(long? branchId, CancellationToken cancellationToken) =>
        (branchId is null
            ? null
            : await db.Branches.AsNoTracking().Where(b => b.Id == branchId).Select(b => b.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false))
        ?? await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.StateCode).FirstAsync(cancellationToken).ConfigureAwait(false);

    private async Task<Quotation> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var quotation = await Visible(me).SingleOrDefaultAsync(q => q.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That quotation was not found.");
        Concurrency.Expect(db, quotation, version);
        return quotation;
    }

    /// <summary>Quotations the person may see (company filter is automatic; data scope applied here).</summary>
    private IQueryable<Quotation> Visible(EffectivePermissions me) => db.Quotations.WithinScope(me, Permissions.Quotations);

    private static bool CanAssign(EffectivePermissions me) => me.ScopeFor(Permissions.Quotations) != DataScope.Own;

    /// <summary>The person's discount limit; null = no limit (the Owner, or a role with the limit left blank).</summary>
    private static decimal? Limit(EffectivePermissions me) => me.IsFullAccess ? null : me.MaxDiscountPercent;

    private static decimal Highest(IEnumerable<Draft> drafts) => drafts.Where(d => !d.IsCharge).Select(d => d.DiscountPercent).DefaultIfEmpty(0m).Max();

    private static string Percent(decimal value) => value.ToString("0.##", CultureInfo.InvariantCulture) + "%";

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);

    private static string RequiredReason(string? reason, string message) =>
        string.IsNullOrWhiteSpace(reason) ? throw new InputValidationException("reason", message) : reason.Trim();

    private async Task<int> ValidityDaysAsync(CancellationToken cancellationToken) =>
        await db.WorkflowSettings.AsNoTracking().Select(w => (int?)w.QuoteValidityDays).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
        ?? WorkflowSettings.DefaultQuoteValidityDays;

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> StatusNamesAsync(StatusRecord record, CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == record)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(record).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }

    /// <summary>Lines and charges with names, photos and amounts, for the page and the editor's live totals.</summary>
    private async Task<List<QuotationLineDto>> LineDtosAsync(List<Draft> drafts, List<GstLineResult> results, CancellationToken cancellationToken)
    {
        var variantIds = drafts.Select(d => d.VariantId).OfType<long>().Distinct().ToList();
        var files = db.Attachments.AsNoTracking();
        var variants = await (
                from v in db.ProductVariants.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                join p in db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking() on v.ProductId equals p.Id
                where variantIds.Contains(v.Id)
                select new
                {
                    v.Id,
                    ProductId = p.Id,
                    p.Code,
                    v.Label,
                    PhotoId = files.Where(a => a.RecordType == Product.RecordKey && a.RecordId == p.Id && a.ContentType.StartsWith("image/"))
                        .OrderBy(a => a.Id == p.MainPhotoId ? 0 : 1).ThenBy(a => a.Id).Select(a => (long?)a.Id).FirstOrDefault(),
                })
            .ToDictionaryAsync(v => v.Id, cancellationToken).ConfigureAwait(false);
        var itemIds = drafts.SelectMany(d => new[] { d.FinishId, d.ColourId, d.UnitId }).OfType<long>().Distinct().ToList();
        var items = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => itemIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);

        return
        [
            .. drafts.Select((d, i) =>
            {
                var r = results[i];
                var v = d.VariantId is { } id ? variants.GetValueOrDefault(id) : null;
                return new QuotationLineDto(d.IsCharge, d.VariantId, v?.ProductId, v?.Code, v?.Label, v?.PhotoId, d.Description,
                    d.FinishId, d.FinishId is { } f ? items.GetValueOrDefault(f) : null,
                    d.ColourId, d.ColourId is { } c ? items.GetValueOrDefault(c) : null,
                    d.UnitId, d.UnitId is { } u ? items.GetValueOrDefault(u) : null,
                    d.Hsn, d.Quantity, d.Rate, d.DiscountPercent, d.TaxRateId, d.GstPercent,
                    r.Gross, r.Discount, r.Taxable, r.Cgst, r.Sgst, r.Igst, r.Amount, d.FromDesign, d.LengthMm, d.WidthMm, d.HeightMm);
            }),
        ];
    }

    private async Task<QuotationDto> ToDtoAsync(EffectivePermissions me, Quotation q, CancellationToken cancellationToken)
    {
        var stored = await db.QuotationLines.AsNoTracking().Where(l => l.QuotationId == q.Id).OrderBy(l => l.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var results = stored.Select(l =>
        {
            var gross = Math.Round(l.Quantity * l.Rate, 2, MidpointRounding.AwayFromZero);
            return new GstLineResult(gross, gross - l.Taxable, l.Taxable, l.GstPercent, l.Cgst, l.Sgst, l.Igst);
        }).ToList();
        var drafts = stored.Select(Draft.Of).ToList();
        var lines = await LineDtosAsync(drafts, results, cancellationToken).ConfigureAwait(false);
        var highest = Highest(drafts);

        string partyName;
        string? partyCode, contactName, mobile, gstin = null;
        if (q.CustomerId is { } customerId)
        {
            var c = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == customerId)
                .Select(x => new
                {
                    x.Code,
                    x.BusinessName,
                    x.Gstin,
                    Contact = db.CustomerContacts.Where(k => k.CustomerId == x.Id).OrderByDescending(k => k.IsPrimary).ThenBy(k => k.Id)
                        .Select(k => new { k.Name, k.Mobile }).FirstOrDefault(),
                })
                .FirstAsync(cancellationToken).ConfigureAwait(false);
            (partyName, partyCode, contactName, mobile, gstin) = (c.BusinessName, c.Code, c.Contact?.Name, c.Contact?.Mobile, c.Gstin);
        }
        else
        {
            var l = await db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == q.LeadId)
                .Select(x => new { x.Number, x.BusinessName, x.ContactName, x.Mobile }).FirstAsync(cancellationToken).ConfigureAwait(false);
            (partyName, partyCode, contactName, mobile) = (l.BusinessName, l.Number, l.ContactName, l.Mobile);
        }

        var showroom = q.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => s.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var people = await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(u => u.Id == q.AssignedToId || u.Id == q.CreatedById || u.Id == q.DiscountApprovedById)
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);
        var versions = await Visible(me).AsNoTracking().Where(x => x.Number == q.Number).OrderBy(x => x.VersionNumber)
            .Select(x => new { x.Id, x.VersionNumber, x.Status, x.QuoteDate, x.GrandTotal })
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        var canEdit = me.Can(Permissions.Quotations, PermissionActions.Edit);
        var canRevise = await CanReviseAsync(q, cancellationToken).ConfigureAwait(false);
        return new QuotationDto(
            q.Id,
            q.Number,
            q.VersionNumber,
            q.QuoteDate,
            q.ValidTill,
            q.CustomerId,
            q.LeadId,
            partyName,
            partyCode,
            contactName,
            mobile,
            gstin,
            q.ShowroomId,
            showroom,
            q.PlaceOfSupply,
            q.SellerStateCode,
            q.AssignedToId!.Value,
            people.GetValueOrDefault(q.AssignedToId!.Value),
            q.Terms,
            q.Notes,
            q.Status.ToString(),
            q.Status == QuotationStatus.Draft ? q.TurnedDownReason : null,
            q.RejectedReason,
            q.ApprovedDiscountPercent,
            q.DiscountApprovedById is { } a ? people.GetValueOrDefault(a) : null,
            [.. lines.Where(l => !l.IsCharge)],
            [.. lines.Where(l => l.IsCharge)],
            new QuotationTotalsDto(q.PlaceOfSupply != q.SellerStateCode, q.Gross, q.Discount, q.Taxable, q.Cgst, q.Sgst, q.Igst, q.RoundOff, q.GrandTotal,
                AmountInWords.Rupees(q.GrandTotal), highest),
            [.. versions.Select(v => new QuotationVersionDto(v.Id, v.VersionNumber, v.Status.ToString(), v.QuoteDate, v.GrandTotal))],
            q.CreatedAtUtc,
            q.CreatedById is { } by ? people.GetValueOrDefault(by) : null,
            q.IsEditable && canEdit,
            q.Status == QuotationStatus.Draft && q.VersionNumber == 1 && me.Can(Permissions.Quotations, PermissionActions.Delete),
            q.IsEditable && q.NeedsApproval(highest, Limit(me)),
            q.IsEditable && canEdit && drafts.Any(d => !d.IsCharge),
            q.Status == QuotationStatus.PendingApproval && me.Can(Permissions.Quotations, PermissionActions.Approve),
            q.CanRecordAnswer && canEdit,
            canRevise && canEdit,
            canEdit && (q.IsEditable
                ? drafts.Any(d => !d.IsCharge) && !q.NeedsApproval(highest, Limit(me))
                : q.Status is QuotationStatus.Sent or QuotationStatus.Approved && q.LinkState(Today()) == QuotationLinkState.Open),
            await DesignLinkAsync(q, canEdit, canRevise, cancellationToken).ConfigureAwait(false),
            q.Version,
            OrderId: q.Status == QuotationStatus.Converted
                ? await db.SalesOrders.WithinScope(me, Permissions.Orders).Where(o => o.QuotationId == q.Id).Select(o => (long?)o.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
                : null);
    }

    /// <summary>
    /// The design revision the quotation was counted from, and whether the newest revision of that design counts other
    /// lines now (decided 27 Nov 2026: only a change in what is priced shows the banner). Not worked out for a replaced or
    /// converted version, which can no longer be updated.
    /// </summary>
    private async Task<QuotationDesignLinkDto?> DesignLinkAsync(Quotation q, bool canEdit, bool canRevise, CancellationToken cancellationToken)
    {
        if (q.ShopDesignId is not { } linkedId)
        {
            return null;
        }

        var linked = await db.ShopDesigns.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(d => d.Id == linkedId)
            .Select(d => new { d.Number, d.Revision }).FirstAsync(cancellationToken).ConfigureAwait(false);
        if (!q.IsEditable && !canRevise)
        {
            return new QuotationDesignLinkDto(linkedId, linked.Number, linked.Revision, linkedId, linked.Revision, false, false);
        }

        var newest = await NewestRevisionAsync(linkedId, cancellationToken).ConfigureAwait(false);
        var (_, fingerprint) = await DesignQuoteLines.CountAsync(db, newest, cancellationToken).ConfigureAwait(false);
        var changed = fingerprint != q.DesignFingerprint;
        return new QuotationDesignLinkDto(linkedId, linked.Number, linked.Revision, newest.Id, newest.Revision, changed, changed && canEdit);
    }
}

/// <summary>Quotations have Attachments and an Activity timeline (task 1.1 page kit).</summary>
internal sealed class QuotationRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => Quotation.RecordKey;

    public string ScreenKey => Permissions.Quotations;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.Quotations.WithinScope(me, Permissions.Quotations).AnyAsync(q => q.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: the newest version of quotations by number or customer/lead name (only those the person may see).</summary>
internal sealed class QuotationSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Quotations";

    public int Order => 40;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Quotations, PermissionActions.View))
        {
            return [];
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var leads = db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var query = db.Quotations.AsNoTracking().WithinScope(me, Permissions.Quotations).Where(q => q.Status != QuotationStatus.Revised);
        query = search.Apply(query, term, q => q.Number,
            q => customers.Where(c => c.Id == q.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
            q => leads.Where(l => l.Id == q.LeadId).Select(l => l.BusinessName).FirstOrDefault());
        var rows = await query.OrderByDescending(q => q.Id).Take(take)
            .Select(q => new
            {
                q.Id,
                q.Number,
                q.VersionNumber,
                Name = customers.Where(c => c.Id == q.CustomerId).Select(c => c.BusinessName).FirstOrDefault()
                    ?? leads.Where(l => l.Id == q.LeadId).Select(l => l.BusinessName).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name ?? r.Number, $"{r.Number} · v{r.VersionNumber}", $"/quotations/{r.Id}"))];
    }
}

/// <summary>A product size on any quotation (even a deleted one) cannot be removed from the product, only switched off.</summary>
internal sealed class QuotationsUseVariants(AppDbContext db) : IUsageCheck<ProductVariant>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        long?[] wanted = [.. ids.Select(id => (long?)id)];
        return (await db.QuotationLines.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(l => wanted.Contains(l.ProductVariantId)).Select(l => l.ProductVariantId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
    }
}

/// <summary>Units, finishes and colours on quotation lines cannot be deleted from Settings → Lists, only switched off.</summary>
internal sealed class QuotationsUseListItems(AppDbContext db) : IUsageCheck<MasterItem>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        long?[] wanted = [.. ids.Select(id => (long?)id)];
        var lines = db.QuotationLines.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking();
        var used = await lines.Where(l => wanted.Contains(l.UnitId)).Select(l => l.UnitId!.Value)
            .Concat(lines.Where(l => wanted.Contains(l.FinishId)).Select(l => l.FinishId!.Value))
            .Concat(lines.Where(l => wanted.Contains(l.ColourId)).Select(l => l.ColourId!.Value))
            .Distinct().ToListAsync(cancellationToken).ConfigureAwait(false);
        return used.ToHashSet();
    }
}

/// <summary>A GST rate on a quotation line keeps its % and cannot be deleted.</summary>
internal sealed class QuotationsUseTaxRates(AppDbContext db) : IUsageCheck<TaxRate>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await db.QuotationLines.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(l => ids.Contains(l.TaxRateId)).Select(l => l.TaxRateId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
}
