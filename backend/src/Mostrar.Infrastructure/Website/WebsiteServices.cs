using System.Buffers.Text;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Numbering;
using Mostrar.Application.Records;
using Mostrar.Application.Website;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Records;
using Mostrar.Domain.Website;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Website;

/// <summary>Settings → Website, task 1.5 part: who gets website leads and the enquiry key.</summary>
internal sealed class WebsiteSettingsService(AppDbContext db) : IWebsiteSettingsService
{
    public async Task<WebsiteSettingsDto> GetAsync(CancellationToken cancellationToken)
    {
        var s = await db.WebsiteSettings.AsNoTracking().FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtoAsync(s, cancellationToken).ConfigureAwait(false);
    }

    public async Task<WebsiteSettingsDto> SaveAsync(SaveWebsiteSettingsRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var s = await RowAsync(cancellationToken).ConfigureAwait(false);
        if (s.Id != 0)
        {
            Concurrency.Expect(db, s, request.Version);
        }

        if (request.LeadsUserId is { } userId && userId != s.LeadsUserId
            && !await db.Users.AnyAsync(u => u.Id == userId && u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("leadsUserId", "Choose an active person.");
        }

        s.SetLeadsUser(request.LeadsUserId);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtoAsync(s, cancellationToken).ConfigureAwait(false);
    }

    public async Task<WebsiteSettingsDto> NewEnquiryKeyAsync(CancellationToken cancellationToken)
    {
        var s = await RowAsync(cancellationToken).ConfigureAwait(false);
        s.SetEnquiryKey(Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(24))); // 32 characters, 192 random bits
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtoAsync(s, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The company's row; made on the first save (task 1.12 adds more to it).</summary>
    private async Task<WebsiteSettings> RowAsync(CancellationToken cancellationToken)
    {
        var s = await db.WebsiteSettings.FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (s is null)
        {
            s = new WebsiteSettings(db.CurrentCompanyId ?? throw new InvalidOperationException("No company."));
            db.WebsiteSettings.Add(s);
        }

        return s;
    }

    private async Task<WebsiteSettingsDto> ToDtoAsync(WebsiteSettings? s, CancellationToken cancellationToken)
    {
        var chosenId = s?.LeadsUserId;
        var people = await db.Users.AsNoTracking()
            .Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && (u.IsActive || u.Id == chosenId))
            .OrderBy(u => u.FullName)
            .Select(u => new OptionDto(u.Id, u.FullName))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new WebsiteSettingsDto(s?.LeadsUserId, s?.EnquiryKey, people, s?.Version ?? 0);
    }
}

/// <summary>
/// Website enquiries → leads (task 1.5, decided 25 Nov 2026). Runs with no signed-in person: the enquiry key's company is
/// the current company (see the API's website-key sign-in), so the company filter and stamps work as usual, and
/// "created by" stays empty.
/// </summary>
internal sealed class WebsiteEnquiryService(AppDbContext db, INumberingService numbering, IActivityRecorder activity, IClock clock) : IWebsiteEnquiryService
{
    public const string SourceName = "Website";

    public async Task<long?> FindCompanyAsync(string key, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(key) || key.Length > WebsiteSettings.EnquiryKeyMaxLength)
        {
            return null;
        }

        var row = await db.WebsiteSettings.IgnoreQueryFilters([AppDbContext.CompanyFilter]).AsNoTracking()
            .Where(w => w.EnquiryKey == key)
            .Select(w => new { w.CompanyId, w.EnquiryKey })
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);

        // SQL Server compares text without case; the key must match exactly.
        return row is not null && string.Equals(row.EnquiryKey, key, StringComparison.Ordinal) ? row.CompanyId : null;
    }

    public async Task ReceiveAsync(WebsiteEnquiryRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var mobile = User.NormalizeMobile(request.Phone!); // checked by the validator
        var name = request.Name!.Trim();
        var today = IndiaTime.DateOf(clock.UtcNow);
        var details = Details(request);

        // Same mobile on an open lead: a note on that lead instead of a second lead; it becomes due today (an overdue date stays).
        var existing = await db.Leads
            .Where(l => l.Mobile == mobile && l.Status != LeadStatus.Won && l.Status != LeadStatus.Lost)
            .OrderByDescending(l => l.Id)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (existing is not null)
        {
            activity.Add(Lead.RecordKey, existing.Id, ActivityKind.Note, Clip($"Website enquiry again from {name}.\n{details}", ActivityEntry.TextMaxLength));
            if (existing.NextFollowUpDate is null || existing.NextFollowUpDate > today)
            {
                existing.SetNextFollowUp(today);
            }

            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return;
        }

        var person = await PersonAsync(cancellationToken).ConfigureAwait(false);
        var stateCode = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.StateCode)
            .SingleAsync(cancellationToken).ConfigureAwait(false);
        var customer = await (
                from c in db.CustomerContacts
                join cu in db.Customers on c.CustomerId equals cu.Id
                where c.Mobile == mobile
                orderby cu.Id
                select new { cu.Code, cu.BusinessName })
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var notes = customer is null ? details : $"Existing customer {customer.Code} – {customer.BusinessName}\n{details}";

        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        var sourceId = await SourceAsync(cancellationToken).ConfigureAwait(false);
        var lead = DomainRules.Apply(() => new Lead(sourceId, string.IsNullOrWhiteSpace(request.Shop) ? name : request.Shop, name, mobile,
            null, null, stateCode, person.Id, Clip(notes, Lead.NotesMaxLength), today));
        db.Leads.Add(lead);

        // The person's branch, so people who see their branch's leads see it too (there is no signed-in person to take it from).
        db.Entry(lead).Property(l => l.BranchId).CurrentValue = person.BranchId;
        lead.SetNumber(await numbering.NextAsync(DocumentType.Lead, person.BranchId, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        activity.Add(Lead.RecordKey, lead.Id, ActivityKind.Note, "Website enquiry");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The person chosen in Settings → Website; if none or switched off, the first active Owner.</summary>
    private async Task<(long Id, long? BranchId)> PersonAsync(CancellationToken cancellationToken)
    {
        var people = db.Users.Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive);
        var chosenId = await db.WebsiteSettings.Select(w => w.LeadsUserId).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var person = chosenId is { } id
            ? await people.Where(u => u.Id == id).Select(u => new { u.Id, u.DefaultBranchId }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        person ??= await people
            .Where(u => u.Roles.Any(ur => db.Roles.Any(r => r.Id == ur.RoleId && r.IsFullAccess)))
            .OrderBy(u => u.Id)
            .Select(u => new { u.Id, u.DefaultBranchId })
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new BusinessRuleException("There is no active Owner to give the website lead to.");
        return (person.Id, person.DefaultBranchId);
    }

    /// <summary>The "Website" lead source; switched on again, or added back, if someone switched it off or deleted it.</summary>
    private async Task<long> SourceAsync(CancellationToken cancellationToken)
    {
        // A short list: compared here, so the name matches without case on both databases.
        var items = await db.MasterItems.Where(m => m.List == MasterList.LeadSource).ToListAsync(cancellationToken).ConfigureAwait(false);
        var source = items.Where(m => string.Equals(m.Name, SourceName, StringComparison.OrdinalIgnoreCase)).OrderByDescending(m => m.IsActive).FirstOrDefault();
        if (source is null)
        {
            source = new MasterItem(db.CurrentCompanyId!.Value, MasterList.LeadSource, SourceName, null, items.Select(m => m.SortOrder).DefaultIfEmpty().Max() + 1);
            db.MasterItems.Add(source);
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }
        else if (!source.IsActive)
        {
            source.SetActive(true);
        }

        return source.Id;
    }

    private static string Details(WebsiteEnquiryRequest r)
    {
        var lines = new List<string> { "Website enquiry" };
        if (!string.IsNullOrWhiteSpace(r.Type))
        {
            lines.Add($"Project: {r.Type.Trim()}");
        }

        if (r.Want is { Count: > 0 } want)
        {
            lines.Add($"Interested in: {string.Join(", ", want.Select(w => w.Trim()))}");
        }

        if (!string.IsNullOrWhiteSpace(r.Msg))
        {
            lines.Add(r.Msg.Trim());
        }

        return string.Join('\n', lines);
    }

    private static string Clip(string text, int max) => text.Length <= max ? text : text[..max];
}
