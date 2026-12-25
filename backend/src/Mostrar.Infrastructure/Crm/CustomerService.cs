using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Design;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Production;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Crm;

/// <summary>
/// Customers (task 1.4, spec §3). Rules decided 25 Nov 2026: a Salesperson sees only their own customers (data scope);
/// only people who see more than their own can assign a customer to someone else; every customer has at least one
/// contact and exactly one primary contact; a matching mobile or GSTIN is a warning with the choice to link (see
/// <see cref="FindMatchesAsync"/>), never a block; converting a lead creates or links a customer and marks the lead Won
/// in one save; customers are switched off, never deleted.
/// </summary>
internal sealed class CustomerService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : ICustomerService
{
    private static readonly Dictionary<string, Expression<Func<Customer, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["code"] = c => c.Id, // numbers are given in order, and "CU/0010" vs "CU/9" would sort wrongly as text
        ["businessName"] = c => c.BusinessName,
        ["city"] = c => c.City,
        ["gstin"] = c => c.Gstin,
        ["isActive"] = c => c.IsActive,
    };

    private const string DefaultSort = "businessName";

    public async Task<PagedResult<CustomerListItemDto>> ListAsync(PageRequest request, CustomerListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, CustomerListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(CustomerExport.Columns, columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Customers", picked, rows);
    }

    /// <summary>The searched, filtered and sorted list, shared by the page and its export.</summary>
    private IQueryable<CustomerListItemDto> Rows(EffectivePermissions me, PageRequest request, CustomerListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();
        if (!filter.ShowInactive)
        {
            query = query.Where(c => c.IsActive);
        }

        if (filter.AssignedToId is { } assignedToId)
        {
            query = query.Where(c => c.AssignedToId == assignedToId);
        }

        var contacts = db.CustomerContacts.AsNoTracking();
        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);

        // shortcut: the search looks at the primary contact only (not every contact); the top-bar search finds any contact's mobile.
        query = search.Apply(query, request.Search, c => c.Code, c => c.BusinessName, c => c.City, c => c.Gstin,
                c => contacts.Where(k => k.CustomerId == c.Id && k.IsPrimary).Select(k => k.Name).FirstOrDefault(),
                c => contacts.Where(k => k.CustomerId == c.Id && k.IsPrimary).Select(k => k.Mobile).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, DefaultSort);

        return query.Select(c => new CustomerListItemDto(
            c.Id,
            c.Code,
            c.BusinessName,
            c.City,
            c.Gstin,
            contacts.Where(k => k.CustomerId == c.Id && k.IsPrimary).Select(k => k.Name).FirstOrDefault(),
            contacts.Where(k => k.CustomerId == c.Id && k.IsPrimary).Select(k => k.Mobile).FirstOrDefault(),
            users.Where(u => u.Id == c.AssignedToId).Select(u => u.FullName).FirstOrDefault(),
            c.IsActive));
    }

    public async Task<CustomerOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var people = await CrmPeople.HandlersAsync(db, cancellationToken).ConfigureAwait(false);
        return new CustomerOptionsDto(people, CanAssign(me), await CrmDefaults.StateCodeAsync(db, me, cancellationToken).ConfigureAwait(false));
    }

    public async Task<IReadOnlyList<CustomerMatchDto>> FindMatchesAsync(string? mobile, string? gstin, long? exceptId, CancellationToken cancellationToken)
    {
        var number = User.TryNormalizeMobile(mobile);
        var tax = string.IsNullOrWhiteSpace(gstin) ? null : gstin.Trim().ToUpperInvariant();
        if (tax is { Length: not 15 })
        {
            tax = null;
        }

        if (number is null && tax is null)
        {
            return [];
        }

        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var viaMobile = number is null
            ? []
            : await db.CustomerContacts.AsNoTracking().Where(k => k.Mobile == number).Select(k => k.CustomerId).Distinct()
                .ToListAsync(cancellationToken).ConfigureAwait(false);
        var matches = await db.Customers.AsNoTracking()
            .Where(c => c.Id != exceptId && (viaMobile.Contains(c.Id) || (tax != null && c.Gstin == tax)))
            .OrderByDescending(c => c.Id)
            .Take(5)
            .Select(c => new { c.Id, c.Code, c.BusinessName, c.AssignedToId, c.Gstin, c.IsActive })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        if (matches.Count == 0)
        {
            return [];
        }

        var ids = matches.Select(m => m.Id).ToList();
        var visible = await Visible(me).Where(c => ids.Contains(c.Id)).Select(c => c.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var people = await UserNamesAsync(matches.Select(m => m.AssignedToId), cancellationToken).ConfigureAwait(false);
        return
        [
            .. matches.Select(m =>
            {
                var onMobile = viaMobile.Contains(m.Id);
                var onGstin = tax is not null && m.Gstin == tax;
                return new CustomerMatchDto(
                    m.Id,
                    m.Code,
                    m.BusinessName,
                    m.AssignedToId is { } a ? people.GetValueOrDefault(a) : null,
                    onMobile && onGstin ? "Mobile and GSTIN" : onMobile ? "Mobile" : "GSTIN",
                    m.IsActive,
                    visible.Contains(m.Id));
            }),
        ];
    }

    public async Task<CustomerDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var customer = await Visible(me).AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That customer was not found.");
        return await ToDtoAsync(me, customer, cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<CustomerLeadDto>> LeadsAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!await Visible(me).AnyAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false))
        {
            throw new NotFoundException("That customer was not found.");
        }

        if (!me.Can(Permissions.Leads, PermissionActions.View))
        {
            return [];
        }

        var rows = await db.Leads.WithinScope(me, Permissions.Leads).AsNoTracking()
            .Where(l => l.CustomerId == id)
            .OrderByDescending(l => l.Id)
            .Take(100)
            .Select(l => new { l.Id, l.Number, l.CreatedAtUtc, l.ContactName, l.Status, l.AssignedToId })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await LeadStatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var people = await UserNamesAsync(rows.Select(r => r.AssignedToId), cancellationToken).ConfigureAwait(false);
        return
        [
            .. rows.Select(r => new CustomerLeadDto(
                r.Id, r.Number, r.CreatedAtUtc, r.ContactName, r.Status.ToString(), names.GetValueOrDefault(r.Status.ToString(), r.Status.ToString()),
                r.AssignedToId is { } a ? people.GetValueOrDefault(a) : null)),
        ];
    }

    public async Task<CustomerDto> CreateAsync(NewCustomerRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var customer = await AddNewAsync(me, request, null, cancellationToken).ConfigureAwait(false);
        return await GetAsync(customer.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Creates the customer, its primary contact and first showroom in one transaction (the code is taken inside it, so a
    /// failed save gives it back). <paramref name="whileSaving"/> runs once the customer has its id, before the final save.
    /// </summary>
    private async Task<Customer> AddNewAsync(EffectivePermissions me, NewCustomerRequest request, Action<Customer>? whileSaving, CancellationToken cancellationToken)
    {
        var details = request.Customer;
        var assignedToId = CanAssign(me) ? details.AssignedToId ?? me.UserId!.Value : me.UserId!.Value;
        await CheckPersonAsync(assignedToId, null, cancellationToken).ConfigureAwait(false);

        var customer = DomainRules.Apply(() => new Customer(details.BusinessName, details.Gstin, details.Pan,
            new PostalAddress(details.AddressLine1, details.AddressLine2, details.City, details.PinCode), details.StateCode,
            assignedToId, details.PaymentTermDays, details.Notes));
        var contact = request.Contact;
        var showroom = request.Showroom;

        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        db.Customers.Add(customer);
        customer.SetNumber(await numbering.NextAsync(DocumentType.Customer, currentUser.BranchId, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        db.CustomerContacts.Add(DomainRules.Apply(() => new CustomerContact(customer.Id, contact.Name, contact.Role, contact.Mobile, contact.Email, isPrimary: true)));
        if (showroom is not null)
        {
            db.CustomerShowrooms.Add(DomainRules.Apply(() => new CustomerShowroom(customer.Id, showroom.Name,
                new PostalAddress(showroom.AddressLine1, showroom.AddressLine2, showroom.City, showroom.PinCode), showroom.StateCode,
                showroom.ContactName, showroom.ContactMobile)));
        }

        whileSaving?.Invoke(customer);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return customer;
    }

    public async Task<CustomerDto> UpdateAsync(long id, SaveCustomerRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // Handing over moves the open work, so it takes turns with invoices, dispatch and job cards of this customer (task J.2).
        await using var tx = await MoneyLock.BeginAsync(db, Visible(me).Where(c => c.Id == id).Select(c => c.Id), cancellationToken).ConfigureAwait(false);
        var customer = await FindAsync(me, id, cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, customer, request.Version);

        // People who see only their own customers cannot hand one to someone else.
        var assignedToId = CanAssign(me) ? request.AssignedToId ?? customer.AssignedToId!.Value : customer.AssignedToId!.Value;
        await CheckPersonAsync(assignedToId, customer.AssignedToId, cancellationToken).ConfigureAwait(false);
        if (assignedToId != customer.AssignedToId)
        {
            await HandOverAsync(id, customer.AssignedToId!.Value, assignedToId, cancellationToken).ConfigureAwait(false);
        }

        DomainRules.Apply(() => customer.Update(request.BusinessName, request.Gstin, request.Pan,
            new PostalAddress(request.AddressLine1, request.AddressLine2, request.City, request.PinCode), request.StateCode,
            assignedToId, request.PaymentTermDays, request.Notes, request.IsActive));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Task J.2 (owner, 25 Dec 2026): the customer's open work goes to the new salesperson; raised invoices, receipts and credit notes stay
    /// the old one's. All of it moves, also what the person handing over may not open. Work given to another active person stays with them,
    /// and what belongs to their order (job cards, challans, visits, draft invoice) goes with that order.
    /// </summary>
    private async Task HandOverAsync(long customerId, long fromId, long toId, CancellationToken cancellationToken)
    {
        var moved = new List<string>();

        var colleagues = await db.SalesOrders.Where(o => o.CustomerId == customerId && o.AssignedToId != fromId && db.Users.Any(u => u.Id == o.AssignedToId && u.IsActive))
            .ToDictionaryAsync(o => o.Id, o => o.AssignedToId!.Value, cancellationToken).ConfigureAwait(false);

        async Task MoveAsync<T>(IQueryable<T> open, string one, string many, Func<T, long>? orderOf = null)
            where T : class, IAssignable
        {
            // Tracked rows, so each gets its audit row and a new Version. Set through EF: an order's Update refuses once it is finished with.
            var rows = await open.Where(x => EF.Property<long?>(x, nameof(IAssignable.AssignedToId)) == fromId
                    || !db.Users.Any(u => u.Id == EF.Property<long?>(x, nameof(IAssignable.AssignedToId)) && u.IsActive))
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            var count = 0;
            foreach (var row in rows)
            {
                var person = orderOf is null ? toId : colleagues.GetValueOrDefault(orderOf(row), toId);
                db.Entry(row).Property(nameof(IAssignable.AssignedToId)).CurrentValue = person;
                count += person == toId ? 1 : 0;
            }

            if (count > 0)
            {
                moved.Add($"{count} {(count == 1 ? one : many)}");
            }
        }

        await MoveAsync(db.ShopDesigns.Where(d => d.CustomerId == customerId && d.Status != ShopDesignStatus.Superseded), "shop design", "shop designs").ConfigureAwait(false);
        await MoveAsync(db.Quotations.Where(q => q.CustomerId == customerId && (q.Status == QuotationStatus.Draft || q.Status == QuotationStatus.PendingApproval
            || q.Status == QuotationStatus.Sent || q.Status == QuotationStatus.Approved || q.Status == QuotationStatus.Expired)), "quotation", "quotations").ConfigureAwait(false);
        await MoveAsync(db.SalesOrders.Where(o => o.CustomerId == customerId && o.Status != SalesOrderStatus.Closed && o.Status != SalesOrderStatus.Cancelled), "order", "orders").ConfigureAwait(false);
        await MoveAsync(db.JobCards.Where(j => db.SalesOrders.Any(o => o.Id == j.SalesOrderId && o.CustomerId == customerId)
            && j.Status != JobCardStatus.Done && j.Status != JobCardStatus.Cancelled), "job card", "job cards", j => j.SalesOrderId).ConfigureAwait(false);
        await MoveAsync(db.DeliveryChallans.Where(c => c.CustomerId == customerId && (c.Status == ChallanStatus.Ready || c.Status == ChallanStatus.Dispatched)),
            "delivery challan", "delivery challans", c => c.SalesOrderId).ConfigureAwait(false);
        await MoveAsync(db.Installations.Where(i => i.CustomerId == customerId && i.Status == InstallationStatus.Planned), "planned installation", "planned installations", i => i.SalesOrderId).ConfigureAwait(false);
        await MoveAsync(db.Invoices.Where(i => i.CustomerId == customerId && i.Status == InvoiceStatus.Draft), "draft invoice", "draft invoices", i => i.SalesOrderId).ConfigureAwait(false);

        var names = await UserNamesAsync([fromId, toId], cancellationToken).ConfigureAwait(false);
        activity.Add(Customer.RecordKey, customerId, ActivityKind.Note, $"Handed over from {names.GetValueOrDefault(fromId, "—")} to {names.GetValueOrDefault(toId, "—")}. "
            + (moved.Count == 0 ? "No open work to move." : $"Moved: {string.Join(", ", moved)}."));
    }

    public async Task<CustomerDto> AddContactAsync(long id, SaveContactRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await FindAsync(me, id, cancellationToken).ConfigureAwait(false);
        var contacts = await db.CustomerContacts.Where(k => k.CustomerId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var primary = request.IsPrimary || contacts.Count == 0;
        if (primary)
        {
            contacts.ForEach(k => k.SetPrimary(false));
        }

        db.CustomerContacts.Add(DomainRules.Apply(() => new CustomerContact(id, request.Name, request.Role, request.Mobile, request.Email, primary)));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CustomerDto> UpdateContactAsync(long id, long contactId, SaveContactRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await FindAsync(me, id, cancellationToken).ConfigureAwait(false);
        var contacts = await db.CustomerContacts.Where(k => k.CustomerId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var contact = contacts.SingleOrDefault(k => k.Id == contactId) ?? throw new NotFoundException("That contact was not found.");
        Concurrency.Expect(db, contact, request.Version);

        DomainRules.Apply(() => contact.Update(request.Name, request.Role, request.Mobile, request.Email));
        if (request.IsPrimary && !contact.IsPrimary)
        {
            contacts.ForEach(k => k.SetPrimary(false));
            contact.SetPrimary(true);
        }

        // The primary contact is changed by choosing another one as primary, so a customer always has one.
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CustomerDto> DeleteContactAsync(long id, long contactId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await FindAsync(me, id, cancellationToken).ConfigureAwait(false);
        var contacts = await db.CustomerContacts.Where(k => k.CustomerId == id).OrderBy(k => k.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var contact = contacts.SingleOrDefault(k => k.Id == contactId) ?? throw new NotFoundException("That contact was not found.");
        if (contacts.Count == 1)
        {
            throw new BusinessRuleException("A customer needs at least one contact. Add another contact first.");
        }

        db.CustomerContacts.Remove(contact); // soft delete: hidden, never erased
        if (contact.IsPrimary)
        {
            contacts.First(k => k.Id != contactId).SetPrimary(true);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CustomerDto> AddShowroomAsync(long id, SaveShowroomRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await FindAsync(me, id, cancellationToken).ConfigureAwait(false);
        db.CustomerShowrooms.Add(DomainRules.Apply(() => new CustomerShowroom(id, request.Name,
            new PostalAddress(request.AddressLine1, request.AddressLine2, request.City, request.PinCode), request.StateCode,
            request.ContactName, request.ContactMobile)));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CustomerDto> UpdateShowroomAsync(long id, long showroomId, SaveShowroomRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await FindAsync(me, id, cancellationToken).ConfigureAwait(false);
        var showroom = await db.CustomerShowrooms.SingleOrDefaultAsync(s => s.Id == showroomId && s.CustomerId == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That showroom was not found.");
        Concurrency.Expect(db, showroom, request.Version);
        DomainRules.Apply(() => showroom.Update(request.Name,
            new PostalAddress(request.AddressLine1, request.AddressLine2, request.City, request.PinCode), request.StateCode,
            request.ContactName, request.ContactMobile));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CustomerDto> DeleteShowroomAsync(long id, long showroomId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await FindAsync(me, id, cancellationToken).ConfigureAwait(false);
        var showroom = await db.CustomerShowrooms.SingleOrDefaultAsync(s => s.Id == showroomId && s.CustomerId == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That showroom was not found.");
        db.CustomerShowrooms.Remove(showroom); // soft delete: hidden, never erased
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ConvertLeadResultDto> ConvertLeadAsync(long leadId, ConvertLeadRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Leads, PermissionActions.Edit))
        {
            throw new ForbiddenException("You can't change leads.");
        }

        var lead = await db.Leads.WithinScope(me, Permissions.Leads).SingleOrDefaultAsync(l => l.Id == leadId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That lead was not found.");
        Concurrency.Expect(db, lead, request.Version);
        if (lead.Status == LeadStatus.Won)
        {
            throw new BusinessRuleException("This lead is already converted to a customer.");
        }

        var names = await LeadStatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var from = names.GetValueOrDefault(lead.Status.ToString(), lead.Status.ToString());
        var won = names.GetValueOrDefault(nameof(LeadStatus.Won), nameof(LeadStatus.Won));

        // F.1: the lead's quotations and shop designs go to the customer too, so an Approved one can become an order.
        var quotations = await db.Quotations.Where(q => q.LeadId == lead.Id && q.CustomerId == null).ToListAsync(cancellationToken).ConfigureAwait(false);
        var designs = await db.ShopDesigns.Where(d => d.LeadId == lead.Id && d.CustomerId == null).ToListAsync(cancellationToken).ConfigureAwait(false);

        void LinkLead(Customer customer)
        {
            DomainRules.Apply(() => lead.ConvertTo(customer.Id, clock.UtcNow));
            quotations.ForEach(q => q.LinkCustomer(customer.Id));
            designs.ForEach(d => d.LinkCustomer(customer.Id));
            activity.Add(Lead.RecordKey, lead.Id, ActivityKind.StatusChange, $"{from} → {won} (customer {customer.Code}, {customer.BusinessName})");
            activity.Add(Customer.RecordKey, customer.Id, ActivityKind.StatusChange, $"Lead {lead.Number} converted to this customer");
        }

        if (request.ExistingCustomerId is { } existingId)
        {
            var existing = await Visible(me).SingleOrDefaultAsync(c => c.Id == existingId, cancellationToken).ConfigureAwait(false)
                ?? throw new NotFoundException("That customer was not found.");
            LinkLead(existing);
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return new ConvertLeadResultDto(existing.Id, existing.Code);
        }

        var created = await AddNewAsync(me, request.NewCustomer!, LinkLead, cancellationToken).ConfigureAwait(false);
        return new ConvertLeadResultDto(created.Id, created.Code);
    }

    /// <summary>Customers the person may see (company filter is automatic; data scope applied here).</summary>
    private IQueryable<Customer> Visible(EffectivePermissions me) => db.Customers.WithinScope(me, Permissions.Customers);

    private async Task<Customer> FindAsync(EffectivePermissions me, long id, CancellationToken cancellationToken) =>
        await Visible(me).SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false)
        ?? throw new NotFoundException("That customer was not found.");

    private static bool CanAssign(EffectivePermissions me) => me.ScopeFor(Permissions.Customers) != DataScope.Own;

    /// <summary>An active person of this company. A switched-off person may stay on a customer that already has them.</summary>
    private async Task CheckPersonAsync(long userId, long? currentId, CancellationToken cancellationToken)
    {
        if (!await db.Users.AnyAsync(u => u.Id == userId && u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && (u.IsActive || u.Id == currentId), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("customer.assignedToId", "Choose who looks after this customer.");
        }
    }

    /// <summary>Status key → the name shown for leads (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> LeadStatusNamesAsync(CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == StatusRecord.Lead)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(StatusRecord.Lead).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }

    private async Task<Dictionary<long, string>> UserNamesAsync(IEnumerable<long?> ids, CancellationToken cancellationToken)
    {
        var wanted = ids.OfType<long>().Distinct().ToList();
        return wanted.Count == 0
            ? []
            : await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                .Where(u => wanted.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);
    }

    private async Task<CustomerDto> ToDtoAsync(EffectivePermissions me, Customer c, CancellationToken cancellationToken)
    {
        var people = await UserNamesAsync([c.AssignedToId, c.CreatedById], cancellationToken).ConfigureAwait(false);
        var contacts = await db.CustomerContacts.AsNoTracking().Where(k => k.CustomerId == c.Id)
            .OrderByDescending(k => k.IsPrimary).ThenBy(k => k.Id)
            .Select(k => new ContactDto(k.Id, k.Name, k.Role, k.Mobile, k.Email, k.IsPrimary, k.Version))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var showrooms = await db.CustomerShowrooms.AsNoTracking().Where(s => s.CustomerId == c.Id)
            .OrderBy(s => s.Id)
            .Select(s => new ShowroomDto(s.Id, s.Name, s.AddressLine1, s.AddressLine2, s.City, s.PinCode, s.StateCode, s.ContactName, s.ContactMobile, s.Version))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new CustomerDto(
            c.Id,
            c.Code,
            c.BusinessName,
            c.Gstin,
            c.Pan,
            c.AddressLine1,
            c.AddressLine2,
            c.City,
            c.PinCode,
            c.StateCode,
            c.AssignedToId!.Value,
            people.GetValueOrDefault(c.AssignedToId!.Value),
            c.PaymentTermDays,
            c.Notes,
            c.IsActive,
            c.CreatedAtUtc,
            c.CreatedById is { } by ? people.GetValueOrDefault(by) : null,
            me.Can(Permissions.Customers, PermissionActions.Edit),
            c.Version,
            contacts,
            showrooms);
    }
}

/// <summary>The start state of a new lead or customer: the person's branch state, else the company's.</summary>
internal static class CrmDefaults
{
    public static async Task<string?> StateCodeAsync(AppDbContext db, EffectivePermissions me, CancellationToken cancellationToken)
    {
        var branchId = me.UserId is { } userId
            ? await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.DefaultBranchId).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var branchState = branchId is null
            ? null
            : await db.Branches.AsNoTracking().Where(b => b.Id == branchId).Select(b => b.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return branchState
            ?? await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Customers have Attachments and an Activity timeline (task 1.1 page kit).</summary>
internal sealed class CustomerRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => Customer.RecordKey;

    public string ScreenKey => Permissions.Customers;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.Customers.WithinScope(me, Permissions.Customers).AnyAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: customers by code, name, GSTIN, city or any contact's mobile (only customers the person may see).</summary>
internal sealed class CustomerSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Customers";

    public int Order => 10;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Customers, PermissionActions.View))
        {
            return [];
        }

        var digits = User.TryNormalizeMobile(term);
        var query = db.Customers.AsNoTracking().WithinScope(me, Permissions.Customers);
        if (digits is not null)
        {
            var ids = await db.CustomerContacts.AsNoTracking().Where(k => k.Mobile == digits).Select(k => k.CustomerId).Distinct()
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            query = query.Where(c => ids.Contains(c.Id));
        }
        else
        {
            query = search.Apply(query, term, c => c.Code, c => c.BusinessName, c => c.Gstin, c => c.City);
        }

        var rows = await query.OrderByDescending(c => c.Id).Take(take)
            .Select(c => new { c.Id, c.Code, c.BusinessName, c.City })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.BusinessName, $"{r.Code} · {r.City}", $"/customers/{r.Id}"))];
    }
}
