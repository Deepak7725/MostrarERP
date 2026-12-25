using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Design;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Notifications;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Production;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Jobs;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;
using Mostrar.Tests.Integration.Sales;

namespace Mostrar.Tests.Integration.Crm;

/// <summary>Task J.2 on both databases: Ravi's customer goes to Priya. The open work goes along; the raised sales stay Ravi's, but Priya chases the money.</summary>
[Collection(DatabasesGroup.Name)]
public class HandOverTests(DatabasesFixture databases) : MoneyTests(databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_debt_and_its_alert_go_to_the_new_salesperson_and_the_sale_stays(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        await using var other = await StartAsync(provider);
        var ravi = s.Company.Salesperson;
        var (priyaId, priya) = await PersonAsync(s, "Priya");
        using var _ = priya;
        var customer = await CustomerAsync(s, ravi.Id);
        var order = await OrderAsync(s, customerId: customer.Id, rate: 50000m, person: ravi.Id); // ₹2,36,000
        var invoice = await RaiseAsync(s.Accounts, order.Id);
        await SendAsync<ReceiptDto>(s.Accounts, "/api/receipts/payments", new ReceivePaymentRequest(customer.Id, Today, s.Cash, null, null, 36000m, [new(invoice.Id, 36000m)]));
        await using (var db = await Databases.CreateContextAsync(provider))
        {
            await db.Invoices.IgnoreQueryFilters().Where(i => i.Id == invoice.Id).ExecuteUpdateAsync(x => x.SetProperty(i => i.DueDate, Today.AddDays(-5)));
        }

        var elsewhere = await OrderAsync(other, person: other.Company.Salesperson.Id);
        var sold = await RowAsync(s, ravi.FullName);
        Assert.Equal((200000m, 36000m), (sold[7].GetDecimal(), sold[8].GetDecimal()));
        Assert.Equal([(ravi.Id, $"/invoices/{invoice.Id}")], await BellAsync(s, ravi.Id, priyaId));
        Assert.Empty((await priya.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Items);
        Assert.Equal(HttpStatusCode.NotFound, (await priya.GetAsync(Uri($"/api/outstanding/customers/{customer.Id}"))).StatusCode);
        Assert.True(Assert.Single((await AccountAsync(s.Sales, customer.Id)).OpenInvoices).CanOpen);

        Assert.Equal(HttpStatusCode.NotFound, (await other.Owner.PutAsJsonAsync(Uri($"/api/customers/{customer.Id}"), Save(customer, other.Company.Salesperson.Id))).StatusCode);
        customer = await PutAsync(s.Owner, customer, priyaId);

        // Priya, on Own, sees the ₹2 lakh everywhere the Outstanding screen's numbers show, and can remind; the invoice itself stays closed to her.
        var row = Assert.Single((await priya.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding?overdueOnly=true")))!.Items);
        Assert.Equal((customer.Id, "Priya", 200000m), (row.CustomerId, row.Salesperson, row.Total));
        Assert.Equal(200000m, Assert.Single((await s.Owner.GetFromJsonAsync<OutstandingPageDto>(Uri($"/api/outstanding?salespersonId={priyaId}")))!.Items).Total);
        Assert.Empty((await s.Owner.GetFromJsonAsync<OutstandingPageDto>(Uri($"/api/outstanding?salespersonId={ravi.Id}")))!.Items);
        var account = await AccountAsync(priya, customer.Id);
        Assert.Equal((200000m, 200000m), (account.Owed, account.Overdue));
        Assert.False(Assert.Single(account.OpenInvoices).CanOpen);
        Assert.Equal(HttpStatusCode.NotFound, (await priya.GetAsync(Uri($"/api/invoices/{invoice.Id}"))).StatusCode);
        var reminder = await SendAsync<PaymentReminderDto>(priya, $"/api/outstanding/customers/{customer.Id}/reminder", new { });
        Assert.Contains("₹2,00,000.00", reminder.Text, StringComparison.Ordinal);
        var money = (await priya.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!.Outstanding!;
        Assert.Equal((200000m, 200000m, 1), (money.Total, money.Overdue, money.OverdueInvoices));
        Assert.Equal([order.Id], (await priya.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders")))!.Items.Select(o => o.Id));

        // Her order opens; the quotation it came from stays Ravi's, so it is no link for her.
        Assert.False((await GetOrderAsync(priya, order.Id)).CanOpenQuotation);
        Assert.True((await GetOrderAsync(s.Owner, order.Id)).CanOpenQuotation);

        // The raised sale and the money received stay Ravi's; the open order counts for Priya.
        var after = await RowAsync(s, ravi.FullName);
        Assert.Equal((200000m, 36000m, 0), (after[7].GetDecimal(), after[8].GetDecimal(), after[5].GetInt32()));
        Assert.Equal((0m, 1), ((await RowAsync(s, "Priya"))[7].GetDecimal(), (await RowAsync(s, "Priya"))[5].GetInt32()));

        // The bell: Ravi's alert is cleared, Priya gets one, once, that opens what she may see.
        Assert.Equal([(priyaId, $"/customers/{customer.Id}")], await BellAsync(s, ravi.Id, priyaId));
        Assert.Equal([(priyaId, $"/customers/{customer.Id}")], await BellAsync(s, ravi.Id, priyaId));

        // What Priya bills from now on is hers. The other company's people see and lose nothing.
        Assert.Equal(other.Company.Salesperson.Id, (await GetOrderAsync(other.Owner, elsewhere.Id)).AssignedToId);
        Assert.Empty((await other.Owner.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Items);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task All_open_work_moves_even_what_the_mover_cannot_see_and_a_colleagues_stays(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var ravi = s.Company.Salesperson.Id;
        var colleague = s.Company.SalesAndAccounts.Id;
        var (priyaId, priya) = await PersonAsync(s, "Priya");
        using var _ = priya;
        var (goneId, gone) = await PersonAsync(s, "Left Long Ago");
        gone.Dispose();
        var customer = await CustomerAsync(s, ravi);

        // Ravi's order with a finished and an open job card, a challan, a planned visit and a draft invoice.
        var order = await OrderAsync(s, customerId: customer.Id, install: true, person: ravi);
        var (doneJob, openJob) = await JobsAsync(s, order);
        await SendOutAsync(s, order.Id, await PackAsync(s.Owner, doneJob));
        var visit = await SendAsync<InstallationDto>(s.Owner, "/api/installations", new SaveInstallationRequest(order.Id, Today, null, null, null));
        var draft = await SendAsync<InvoiceDto>(s.Owner, "/api/invoices", new CreateInvoiceRequest(order.Id));
        var closed = await OrderAsync(s, customerId: customer.Id, person: ravi);
        closed = await SendAsync<SalesOrderDto>(s.Owner, $"/api/orders/{closed.Id}/cancel", new SalesOrderActionRequest("Not now", closed.Version));
        var theirs = await OrderAsync(s, customerId: customer.Id, person: colleague);
        var (_, theirJob) = await JobsAsync(s, theirs);
        var left = await OrderAsync(s, customerId: customer.Id, person: goneId);
        var elsewhere = await OrderAsync(s, person: ravi); // Ravi's order of another customer

        // A design with its quotation.
        var options = (await s.Owner.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var type = options.UnitTypes.Single(t => t.Name == "Wall showcase");
        var unit = new SaveShopUnitRequest(null, type.Id, type.Name, "W1", 1200, type.HeightMm, type.DepthMm, type.BaseHeightMm, type.GlassHeightMm, type.ShelfHeights, 0, 0, 0, 0, 0, 0, null, null)
        {
            Trays = [new SaveShopTrayRequest(null, 1, 1, "RingSlot", 350, 250, 40, 4, 5, Rate: 50m)],
        };
        var design = await SendAsync<ShopDesignDto>(s.Owner, "/api/site-designs", new SaveShopDesignRequest(customer.Id, null, null, "Ground floor", ravi, null,
            [new SaveShopWallRequest(null, "A", 4000, 3000, 90, []) { Units = [unit] }], null));
        var quote = await SendAsync<QuotationDto>(s.Owner, $"/api/quotations/from-design/{design.Id}", new { });
        await using (var db = await Databases.CreateContextAsync(provider, new TestUser(s.Company.Owner.Id, s.Company.CompanyId)))
        {
            // The order was given to the colleague after its job card was made, so the card still says Ravi.
            await db.JobCards.Where(j => j.Id == theirJob.Id).ExecuteUpdateAsync(x => x.SetProperty(j => j.AssignedToId, ravi));
            await db.Users.Where(u => u.Id == goneId).ExecuteUpdateAsync(x => x.SetProperty(u => u.IsActive, false));
            // The mover: may hand over every customer, but sees only their own orders and no job cards.
            var role = await db.Roles.SingleAsync(r => r.Name == Role.Accounts);
            var rows = await db.RolePermissions.Where(p => p.RoleId == role.Id && (p.ScreenKey == Permissions.Customers || p.ScreenKey == Permissions.Orders)).ToListAsync();
            rows.Single(p => p.ScreenKey == Permissions.Customers).Change(PermissionActions.View | PermissionActions.Edit, DataScope.All);
            rows.Single(p => p.ScreenKey == Permissions.Orders).Change(PermissionActions.View, DataScope.Own);
            await db.SaveChangesAsync();
        }

        // The same person saved again: nothing moves, not even the work of the person who left.
        order = await GetOrderAsync(s.Owner, order.Id);
        left = await GetOrderAsync(s.Owner, left.Id);
        customer = await PutAsync(s.Accounts, customer, ravi);
        Assert.Equal((order.Version, goneId), ((await GetOrderAsync(s.Owner, order.Id)).Version, (await GetOrderAsync(s.Owner, left.Id)).AssignedToId));
        Assert.DoesNotContain(await ActivityAsync(s, customer.Id), t => t.StartsWith("Handed over", StringComparison.Ordinal));

        customer = await PutAsync(s.Accounts, customer, priyaId);
        Assert.Contains($"Handed over from {s.Company.Salesperson.FullName} to Priya. Moved: 1 shop design, 1 quotation, 2 orders, 1 job card, 1 delivery challan, 1 planned installation, 1 draft invoice.", await ActivityAsync(s, customer.Id));
        await using (var db = await Databases.CreateContextAsync(provider))
        {
            Assert.Equal(priyaId, (await db.ShopDesigns.IgnoreQueryFilters().SingleAsync(d => d.Id == design.Id)).AssignedToId);
            var orders = await db.SalesOrders.IgnoreQueryFilters().Where(o => o.CompanyId == s.Company.CompanyId).ToDictionaryAsync(o => o.Id, o => o.AssignedToId);
            Assert.Equal((priyaId, ravi, colleague, priyaId, ravi), (orders[order.Id], orders[closed.Id], orders[theirs.Id], orders[left.Id], orders[elsewhere.Id]));
            var jobs = await db.JobCards.IgnoreQueryFilters().Where(j => j.SalesOrderId == order.Id).ToDictionaryAsync(j => j.Id, j => j.AssignedToId);
            Assert.Equal((ravi, priyaId), (jobs[doneJob.Id], jobs[openJob.Id]));
            Assert.Equal(colleague, (await db.JobCards.IgnoreQueryFilters().SingleAsync(j => j.Id == theirJob.Id)).AssignedToId);
            Assert.Equal(priyaId, (await db.DeliveryChallans.IgnoreQueryFilters().SingleAsync(c => c.SalesOrderId == order.Id)).AssignedToId);
            Assert.Equal(priyaId, (await db.Installations.IgnoreQueryFilters().SingleAsync(i => i.Id == visit.Id)).AssignedToId);
            Assert.Equal(priyaId, (await db.Invoices.IgnoreQueryFilters().SingleAsync(i => i.Id == draft.Id)).AssignedToId);
            var key = order.Id.ToString(System.Globalization.CultureInfo.InvariantCulture);
            Assert.Contains(await db.AuditLogs.Where(a => a.EntityType == nameof(SalesOrder) && a.EntityId == key).Select(a => a.Changes).ToListAsync(), c => c.Contains("AssignedToId", StringComparison.Ordinal) && c.Contains($"\"old\":{ravi}", StringComparison.Ordinal));
        }

        // The quotation is Priya's now and still matches its design; someone with the old order open is told to load it again.
        var seen = (await priya.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!;
        Assert.Equal((priyaId, false), (seen.AssignedToId, seen.ShopDesign!.Changed));
        Assert.Equal(HttpStatusCode.Conflict, (await s.Owner.PutAsJsonAsync(Uri($"/api/orders/{left.Id}"),
            new SaveSalesOrderRequest(left.PromisedDate, false, ravi, null, left.Version))).StatusCode);
        Assert.Equal(new[] { order.Id, left.Id }.Order(), (await priya.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?status=all")))!.Items.Select(o => o.Id).Order());

        // A switched-off person cannot be given the customer.
        Assert.Equal(HttpStatusCode.BadRequest, (await s.Owner.PutAsJsonAsync(Uri($"/api/customers/{customer.Id}"), Save(customer, goneId))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_old_salesperson_does_not_see_the_new_ones_sales_and_the_new_one_may_receive_on_the_old_invoice(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var ravi = s.Company.Salesperson.Id;
        var (priyaId, priya) = await PersonAsync(s, "Priya");
        using var _ = priya;
        await using (var db = await Databases.CreateContextAsync(provider, new TestUser(s.Company.Owner.Id, s.Company.CompanyId)))
        {
            var row = await db.RolePermissions.SingleAsync(p => p.RoleId == s.Company.SalespersonRoleId && p.ScreenKey == Permissions.Receipts);
            row.Change(PermissionActions.View | PermissionActions.Create, DataScope.Own);
            await db.SaveChangesAsync();
        }

        var customer = await CustomerAsync(s, ravi, s.Sales); // Ravi added the customer himself
        var old = await RaiseAsync(s.Accounts, (await OrderAsync(s, customerId: customer.Id, person: ravi)).Id);
        customer = await PutAsync(s.Owner, customer, priyaId);
        var hers = await RaiseAsync(s.Accounts, (await OrderAsync(s, customerId: customer.Id, person: priyaId)).Id);

        Assert.Equal([old.Id], (await AccountAsync(s.Sales, customer.Id)).OpenInvoices.Select(i => i.Id));
        Assert.Equal(new[] { old.Id, hers.Id }.Order(), (await AccountAsync(priya, customer.Id)).OpenInvoices.Select(i => i.Id).Order());

        var paid = new ReceivePaymentRequest(customer.Id, Today, s.Cash, null, null, 100m, [new(old.Id, 100m)]);
        await SendAsync<ReceiptDto>(priya, "/api/receipts/payments", paid);
        Assert.Equal(HttpStatusCode.BadRequest, (await s.Sales.PostAsJsonAsync(Uri("/api/receipts/payments"), paid with { Allocations = [new(hers.Id, 100m)] })).StatusCode);
    }

    private static async Task<CustomerDto> CustomerAsync(Setup s, long person, HttpClient? by = null) => await SendAsync<CustomerDto>(by ?? s.Owner, "/api/customers", new NewCustomerRequest(
        new SaveCustomerRequest("Hand Over Gold", null, null, "Cross Cut Road", null, "Coimbatore", null, "33", person, 30, null, true, null),
        new SaveContactRequest("Mr Kumar", null, "98" + Random.Shared.Next(10000000, 99999999), null, true, null),
        new SaveShowroomRequest("Main showroom", "Cross Cut Road", null, "Coimbatore", null, "33", null, null, null)));

    private static SaveCustomerRequest Save(CustomerDto c, long person) =>
        new(c.BusinessName, c.Gstin, c.Pan, c.AddressLine1, c.AddressLine2, c.City, c.PinCode, c.StateCode, person, c.PaymentTermDays, c.Notes, c.IsActive, c.Version);

    private static async Task<CustomerDto> PutAsync(HttpClient client, CustomerDto c, long person)
    {
        using var response = await client.PutAsJsonAsync(Uri($"/api/customers/{c.Id}"), Save(c, person));
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<CustomerDto>())!;
    }

    private static async Task<CustomerAccountDto> AccountAsync(HttpClient client, long id) => (await client.GetFromJsonAsync<CustomerAccountDto>(Uri($"/api/outstanding/customers/{id}")))!;

    private static async Task<List<string>> ActivityAsync(Setup s, long id) =>
        [.. (await s.Owner.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/customer/{id}/activity")))!.Items.Select(a => a.Text)];

    /// <summary>The person's line of Salesperson performance: 5 orders, 7 sales, 8 collected.</summary>
    private static async Task<List<JsonElement>> RowAsync(Setup s, string name)
    {
        var report = (await s.Owner.GetFromJsonAsync<ReportResultDto>(Uri("/api/reports/salesperson-performance")))!;
        return [.. report.Rows.Select(r => r.Select(v => v is JsonElement e ? e : default).ToList()).Single(r => r[0].GetString() == name)];
    }

    /// <summary>Builds the alerts and gives the open Payment overdue ones of these people.</summary>
    private async Task<List<(long, string)>> BellAsync(Setup s, params long[] people)
    {
        await using (var scope = s.Api.Services.CreateAsyncScope())
        {
            scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = s.Company.CompanyId;
            await scope.ServiceProvider.GetRequiredService<IAlertService>().RefreshAsync(CancellationToken.None);
        }

        await using var db = await Databases.CreateContextAsync(s.Provider);
        return [.. (await db.Alerts.IgnoreQueryFilters().Where(a => a.Kind == AlertKind.PaymentOverdue && a.ClearedAtUtc == null && people.Contains(a.UserId)).ToListAsync()).Select(a => (a.UserId, a.Path))];
    }

    private async Task<(long Id, HttpClient Client)> PersonAsync(Setup s, string name)
    {
        await using var db = await Databases.CreateContextAsync(s.Provider);
        var user = User.ForCompany(s.Company.CompanyId, s.Company.Salesperson.DefaultBranchId!.Value, name, $"person-{Guid.NewGuid():N}@example.com", null, new PasswordHasher().Hash(TestCompany.Password), mustChangePassword: false);
        user.AddRole(s.Company.SalespersonRoleId);
        db.Users.Add(user);
        await db.SaveChangesAsync();
        var client = s.Api.CreateClient();
        using var response = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(user.Email, TestCompany.Password, false));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (user.Id, client);
    }
}
