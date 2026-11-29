using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Production;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>
/// Phase 4 exit check and task 5.1 "Done when", on both databases: one full cycle order → job cards → challans (part delivery) →
/// installation → invoice → payment. Dispatched → Delivered → Installed → Closed moves the order, the challan prints, and
/// Outstanding and the dashboard show the right figures at each money step.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class DispatchTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);
    private static readonly byte[] PngHead = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 1, 2, 3];

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Full_cycle_from_order_to_closed(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var customer = await SendAsync<CustomerDto>(owner, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest("Coimbatore Gold House", null, null, "Cross Cut Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
            new SaveContactRequest("Mr Ravi Kumar", "Proprietor", "98430" + Random.Shared.Next(10000, 99999), null, true, null),
            new SaveShowroomRequest("Main showroom", "Cross Cut Road", null, "Coimbatore", null, "33", null, null, null)));
        var showroom = (await owner.GetFromJsonAsync<CustomerDto>(Uri($"/api/customers/{customer.Id}")))!.Showrooms.Single().Id;
        var q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations", new SaveQuotationRequest(customer.Id, null, null, Today.AddDays(15), "33", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4, s.Nos, 10000m, 0m, s.Gst, s.Hsn)], [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null));
        q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        var order = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), true, null, q.Version));

        // Two job cards; only the first is packed.
        JobCardComponentRequest[] parts = [new("Base", "120 × 45 × 90", 1, "MDF 18 mm", "Navy velvet", null)];
        var job1 = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, "Counter 1", Today.AddDays(10), null, parts));
        var job2 = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, "Counter 2", Today.AddDays(10), null, parts));
        job1 = await PackAsync(owner, job1);
        Assert.Equal("InProduction", await OrderStatusAsync(owner, order.Id));

        var options = (await owner.GetFromJsonAsync<DispatchOptionsDto>(Uri($"/api/challans/order/{order.Id}")))!;
        Assert.Equal(job1.Id, Assert.Single(options.PackedJobs).JobCardId);
        Assert.True(options.CanNewChallan);
        Assert.False(options.CanPlanInstallation);
        Assert.Equal(2, options.JobsLeft);

        // Rights: the Salesperson only views their own; Accounts views all but cannot make one.
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job1.Id))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job2.Id))).StatusCode); // not packed
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job1.Id) with { DriverPhone = "123" })).StatusCode);

        var c1 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, showroom, job1.Id));
        Assert.StartsWith("DC/", c1.Number);
        Assert.Equal("Ready", c1.Status);
        Assert.Equal("9843012345", c1.DriverPhone);
        Assert.Equal([1, 2], c1.Packages.Select(p => p.BoxNumber));
        Assert.Equal("Main showroom", c1.DeliverTo);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job1.Id))).StatusCode); // already on c1
        Assert.Equal(0, (await sales.GetFromJsonAsync<PagedResult<ChallanListItemDto>>(Uri("/api/challans")))!.Total);
        Assert.Equal(1, (await accounts.GetFromJsonAsync<PagedResult<ChallanListItemDto>>(Uri("/api/challans")))!.Total);

        // The challan prints.
        var pdf = await owner.GetByteArrayAsync(Uri($"/api/challans/{c1.Id}/pdf"));
        Assert.Equal("%PDF"u8.ToArray(), pdf[..4]);

        // Part delivery: c1 goes, job 1 is Done, the order waits for job 2.
        c1 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{c1.Id}/dispatch", new ChallanActionRequest(c1.Version));
        Assert.Equal("Dispatched", c1.Status);
        Assert.Equal(Today, c1.DispatchedOn);
        Assert.Equal(nameof(JobCardStatus.Done), (await owner.GetFromJsonAsync<JobCardDto>(Uri($"/api/job-cards/{job1.Id}")))!.Status);
        Assert.Equal("InProduction", await OrderStatusAsync(owner, order.Id));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/challans/{c1.Id}"))).StatusCode);

        // Transport details still change after dispatch; the job cards and date do not.
        c1 = await SendAsync<ChallanDto>(owner, HttpMethod.Put, $"/api/challans/{c1.Id}", Challan(order.Id, null, job1.Id) with { VehicleNumber = "tn 38 cd 4321", Version = c1.Version });
        Assert.Equal("TN 38 CD 4321", c1.VehicleNumber);
        Assert.Equal(showroom, c1.ShowroomId);

        job2 = await PackAsync(owner, job2);
        Assert.Equal("Ready", await OrderStatusAsync(owner, order.Id));
        var c2 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, showroom, job2.Id));
        c2 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{c2.Id}/dispatch", new ChallanActionRequest(c2.Version));
        Assert.Equal("Dispatched", await OrderStatusAsync(owner, order.Id));

        // Delivered: date not in the future, receiver required; then nothing changes any more.
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/challans/{c2.Id}/deliver"), new DeliverChallanRequest(Today.AddDays(1), "Ravi", c2.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/challans/{c2.Id}/deliver"), new DeliverChallanRequest(Today, " ", c2.Version))).StatusCode);
        c2 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{c2.Id}/deliver", new DeliverChallanRequest(Today, "Mr Ravi Kumar", c2.Version));
        Assert.Equal("Delivered", c2.Status);
        Assert.False(c2.CanEditTransport);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PutAsJsonAsync(Uri($"/api/challans/{c2.Id}"), Challan(order.Id, showroom, job2.Id) with { Version = c2.Version })).StatusCode);
        Assert.Equal("Dispatched", await OrderStatusAsync(owner, order.Id));

        var message = await SendAsync<DispatchMessageDto>(owner, HttpMethod.Post, $"/api/challans/{c2.Id}/message", new { });
        Assert.NotNull(message.Mobile);
        Assert.Contains(order.Number, message.Text, StringComparison.Ordinal);
        Assert.Contains(c2.Number, message.Text, StringComparison.Ordinal);

        // Installation: needs a photo before Done; Done moves the order to Installed.
        Assert.True((await owner.GetFromJsonAsync<DispatchOptionsDto>(Uri($"/api/challans/order/{order.Id}")))!.CanPlanInstallation);
        var visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, "/api/installations", new SaveInstallationRequest(order.Id, Today, "Murugan", null, null));
        Assert.Equal("Planned", visit.Status);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Uri("/api/installations"), new SaveInstallationRequest(order.Id, Today, null, null, null))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/installations/{visit.Id}/done"),
            new InstallationDoneRequest(Today, "Murugan", "Mr Ravi Kumar", null, visit.Version))).StatusCode);
        await UploadAsync(owner, visit.Id);
        visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, $"/api/installations/{visit.Id}/done", new InstallationDoneRequest(Today, "Murugan", "Mr Ravi Kumar", "Fitted", visit.Version));
        Assert.Equal("Done", visit.Status);
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));

        // Money (Phase 4 exit check): the installed order waits to be invoiced; the invoice shows on Outstanding and the dashboard.
        Assert.Equal(1, (await DashboardAsync(accounts)).Orders!.NotInvoiced);
        var draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [.. draft.Lines.Select(l => new SaveInvoiceLineRequest(l.SalesOrderLineId, l.LeftToBill, l.HsnCode ?? "9965"))], draft.Version));
        var invoice = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
        Assert.Equal(48380m, invoice.Balance); // 4 × ₹10,000 + ₹1,000 transport, 18% GST
        var pdfInvoice = await accounts.GetByteArrayAsync(Uri($"/api/invoices/{invoice.Id}/pdf"));
        Assert.Equal("%PDF"u8.ToArray(), pdfInvoice[..4]);
        var d = await DashboardAsync(accounts);
        Assert.Equal(0, d.Orders!.NotInvoiced);
        Assert.Equal(48380m, d.Outstanding!.Total);
        Assert.Equal(48380m, (await accounts.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Totals.Total);
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));

        // Part payment keeps it open; the rest closes the order.
        await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, s.Cash, 20000m, invoice.Id));
        Assert.Equal(28380m, (await DashboardAsync(accounts)).Outstanding!.Total);
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));
        var last = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, s.Cash, 28380m, invoice.Id));
        d = await DashboardAsync(accounts);
        Assert.Equal(0m, d.Outstanding!.Total);
        Assert.Equal(48380m, d.Collections);
        Assert.Empty((await accounts.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Items);
        Assert.Equal("Paid", (await accounts.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!.Status);
        Assert.Equal("Closed", await OrderStatusAsync(owner, order.Id));
        Assert.Equal(0, d.Orders!.ByStatus.Sum(x => x.Count)); // a closed order is no longer going

        // The Owner cancels the last receipt: the money is owed again and the order reopens.
        var current = (await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{last.Id}")))!;
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, $"/api/receipts/{last.Id}/cancel", new CancelReceiptRequest("Cheque bounced", current.Version));
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));
        Assert.Equal(28380m, (await DashboardAsync(accounts)).Outstanding!.Total);
    }

    // ---- helpers ----

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Hsn, long Cash);

    private static SaveChallanRequest Challan(long orderId, long? showroomId, long jobId) =>
        new(orderId, Today, showroomId, [jobId], ["Counter top, wrapped", "Base and plinth"], "Sri Murugan Transport", "TN 38 AB 1234", "LR-552", "98430 12345", null);

    private static ReceivePaymentRequest Pay(long customerId, long mode, decimal amount, long invoiceId) =>
        new(customerId, Today, mode, null, null, amount, [new PaymentAllocationRequest(invoiceId, amount)]);

    private static async Task<JobCardDto> PackAsync(HttpClient client, JobCardDto card)
    {
        card = await SendAsync<JobCardDto>(client, HttpMethod.Post, $"/api/job-cards/{card.Id}/start", new JobCardMoveRequest(card.Version, null, null));
        card = await SendAsync<JobCardDto>(client, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        card = await SendAsync<JobCardDto>(client, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(nameof(JobCardStatus.Packed), card.Status);
        return card;
    }

    private static async Task<string> OrderStatusAsync(HttpClient client, long orderId) =>
        (await client.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{orderId}")))!.Status;

    private static async Task<DashboardDto> DashboardAsync(HttpClient client) => (await client.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!;

    private static async Task UploadAsync(HttpClient client, long installationId)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(PngHead);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", "after.png");
        using var response = await client.PostAsync(Uri($"/api/records/installation/{installationId}/attachments"), form);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object body)
    {
        using var message = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(message);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task<Setup> SetUpAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var rate = new TaxRate(company.CompanyId, 18m, 1, true);
        db.TaxRates.Add(rate);
        var hsn = new HsnCode(company.CompanyId, "4421", "Wooden displays", null);
        db.HsnCodes.Add(hsn);
        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Cutting", 1, 2m));
        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Packing", 2, 1m));
        await db.SaveChangesAsync();
        var items = db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId);
        var nos = await items.Where(m => m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        var cash = await items.Where(m => m.List == MasterList.PaymentMode && m.Name == "Cash").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id, hsn.Id, cash);
    }

    private async Task<WebApplicationFactory<Program>> StartApiAsync(DatabaseProvider provider)
    {
        var settings = await databases.GetAsync(provider);
        return new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
        });
    }

    private static async Task<HttpClient> SignInAsync(WebApplicationFactory<Program> api, User user)
    {
        var client = api.CreateClient();
        using var response = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(user.Email, TestCompany.Password, false));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return client;
    }

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}
