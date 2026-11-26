using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Domain.Crm;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Checks shared by documents made for a lead or a customer (quotations, shop designs).</summary>
internal static class PartyChecks
{
    /// <summary>A customer or an open lead the person may see (one of the two).</summary>
    public static async Task CheckPartyAsync(AppDbContext db, EffectivePermissions me, long? customerId, long? leadId, string wonMessage, CancellationToken cancellationToken)
    {
        if ((customerId is > 0) == (leadId is > 0))
        {
            throw new InputValidationException("customerId", "Choose a customer or a lead.");
        }

        if (customerId is { } c)
        {
            if (!await db.Customers.WithinScope(me, Permissions.Customers).AnyAsync(x => x.Id == c && x.IsActive, cancellationToken).ConfigureAwait(false))
            {
                throw new InputValidationException("customerId", "Choose a customer.");
            }

            return;
        }

        var lead = await db.Leads.WithinScope(me, Permissions.Leads).AsNoTracking().Where(x => x.Id == leadId)
            .Select(x => new { x.Status }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new InputValidationException("leadId", "Choose a lead.");
        if (lead.Status == LeadStatus.Won)
        {
            throw new InputValidationException("leadId", wonMessage);
        }

        if (lead.Status == LeadStatus.Lost)
        {
            throw new InputValidationException("leadId", "This lead is Lost. Open it again first.");
        }
    }

    public static async Task CheckShowroomAsync(AppDbContext db, long? customerId, long? showroomId, CancellationToken cancellationToken)
    {
        if (showroomId is { } id && !await db.CustomerShowrooms.AnyAsync(s => s.Id == id && s.CustomerId == customerId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("showroomId", "Choose one of the customer's showrooms.");
        }
    }

    /// <summary>An active person of this company. A switched-off person may stay on a document that already has them.</summary>
    public static async Task CheckPersonAsync(AppDbContext db, long userId, long? currentId, CancellationToken cancellationToken)
    {
        if (!await db.Users.AnyAsync(u => u.Id == userId && u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && (u.IsActive || u.Id == currentId), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("assignedToId", "Choose the salesperson.");
        }
    }
}
