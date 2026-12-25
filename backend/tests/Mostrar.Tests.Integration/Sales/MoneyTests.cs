using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Records;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>What the money tests share: a company with an order of 4 counter sets at ₹10,000 plus 18% GST, the steps of a sale, and the check that every rupee adds up.</summary>
public abstract class MoneyTests(DatabasesFixture databases)
{
    protected DatabasesFixture Databases { get; } = databases;

    protected static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    /// <summary>
    /// Every rupee of the customer once. In (valid receipts, and credit notes beyond their own invoice) = on invoices + kept on orders +
    /// free credit + paid back + to refund or refunded. And as a ledger: billed − credited − received + given back = owed − held.
    /// </summary>
    protected async Task AddsUpAsync(Setup s, long customerId, decimal? free = null, decimal onOrders = -1m, decimal used = -1m, decimal back = -1m)
    {
        await using var db = await Databases.CreateContextAsync(s.Provider);
        var receipts = await db.Receipts.IgnoreQueryFilters().Where(r => r.CustomerId == customerId && !r.IsDeleted && r.Status == ReceiptStatus.Received).ToListAsync();
        var notes = await db.CreditNotes.IgnoreQueryFilters().Where(n => n.CustomerId == customerId && n.Status == CreditNoteStatus.Issued).ToListAsync();
        var invoices = (await db.Invoices.IgnoreQueryFilters().Where(i => i.CustomerId == customerId && !i.IsDeleted).ToListAsync()).Where(i => i.IsLive).ToList();
        var invoiceIds = invoices.Select(i => i.Id).ToList();
        var advances = await db.InvoiceAdvances.IgnoreQueryFilters().Where(a => !a.IsDeleted && invoiceIds.Contains(a.InvoiceId)).ToListAsync();
        var payments = await db.InvoicePayments.IgnoreQueryFilters().Where(p => !p.IsDeleted && invoiceIds.Contains(p.InvoiceId)).ToListAsync();
        var credits = await db.OrderCredits.IgnoreQueryFilters().Where(c => !c.IsDeleted && db.SalesOrders.IgnoreQueryFilters().Any(o => o.Id == c.SalesOrderId && o.CustomerId == customerId)).ToListAsync();
        var refunds = await db.CreditRefunds.IgnoreQueryFilters().Where(r => r.CustomerId == customerId && r.Status == CreditRefundStatus.Paid).ToListAsync();
        var refundIds = refunds.Select(r => r.Id).ToList();
        Assert.Equal(refunds.Sum(r => r.Amount), await db.CreditRefundParts.IgnoreQueryFilters().Where(p => refundIds.Contains(p.CreditRefundId)).SumAsync(p => p.Amount));
        foreach (var invoice in invoices)
        {
            Assert.Equal((advances.Where(a => a.InvoiceId == invoice.Id).Sum(a => a.Amount), payments.Where(p => p.InvoiceId == invoice.Id).Sum(p => p.Amount)), (invoice.AdvanceAdjusted, invoice.AmountPaid));
            Assert.True(invoice.Balance >= 0m);
        }

        var onInvoices = advances.Sum(a => a.Amount) + payments.Sum(p => p.Amount);
        var ownLeft = receipts.Where(r => r.SalesOrderId != null && r.OrderCancelOutcome == null).Select(r => r.Amount - r.Released - advances.Where(a => a.ReceiptId == r.Id).Sum(a => a.Amount)).ToList();
        var creditLeft = credits.Select(c => c.Amount - advances.Where(a => a.OrderCreditId == c.Id).Sum(a => a.Amount)).ToList();
        Assert.All(ownLeft.Concat(creditLeft), left => Assert.True(left >= 0m));
        var kept = ownLeft.Sum() + creditLeft.Sum();
        var paidBack = refunds.Sum(r => r.Amount);
        var toRefund = receipts.Where(r => r.OrderCancelOutcome == ReceiptOutcome.Refund).Sum(r => r.Amount);
        var credit = await FreeAsync(s.Owner, customerId);
        Assert.Equal(receipts.Sum(r => r.Amount) + notes.Sum(n => n.GrandTotal - n.Applied), onInvoices + kept + credit + paidBack + toRefund);
        Assert.Equal(invoices.Sum(i => i.GrandTotal) - notes.Sum(n => n.GrandTotal) - receipts.Sum(r => r.Amount) + paidBack, invoices.Sum(i => i.Balance) - kept - credit - toRefund);

        void Expect(decimal? wanted, decimal actual)
        {
            if (wanted is { } amount && amount >= 0m)
            {
                Assert.Equal(amount, actual);
            }
        }

        Expect(free, credit);
        Expect(onOrders, kept);
        Expect(used, onInvoices);
        Expect(back, paidBack);
    }

    protected sealed record Setup(DatabaseProvider Provider, WebApplicationFactory<Program> Api, TestCompany Company, HttpClient Owner, HttpClient Accounts, HttpClient Sales,
        long Nos, long Gst, long Hsn, long Cash, long Upi, long Category) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            Owner.Dispose();
            Accounts.Dispose();
            Sales.Dispose();
            await Api.DisposeAsync();
        }
    }

    protected static Func<AppDbContext, Task> HoldCustomer(long id) =>
        db => db.Customers.IgnoreQueryFilters().Where(c => c.Id == id).ExecuteUpdateAsync(x => x.SetProperty(c => c.Version, c => c.Version));

    protected static CreateCreditRefundRequest Back(Setup s, long customerId, decimal amount) => new(customerId, Today, s.Cash, null, null, amount);

    protected static async Task<decimal> FreeAsync(HttpClient client, long customerId) =>
        (await client.GetFromJsonAsync<CustomerAccountDto>(Uri($"/api/outstanding/customers/{customerId}")))!.Credit;

    /// <summary>Free credit the way it comes today: an order cancelled with its advance kept as credit.</summary>
    protected async Task<long> CustomerWithCreditAsync(Setup s, decimal amount)
    {
        var order = await OrderAsync(s);
        await ReceiveAsync(s, order.Id, amount);
        order = await GetOrderAsync(s.Owner, order.Id);
        await SendAsync<SalesOrderDto>(s.Owner, $"/api/orders/{order.Id}/cancel", new SalesOrderActionRequest("Not now", order.Version, "Credit"));
        return order.CustomerId;
    }

    protected async Task<SalesOrderDto> OrderAsync(Setup s, decimal advance = 0m, long? customerId = null, decimal transport = 0m, decimal quantity = 4m, decimal rate = 10000m, decimal discount = 0m, bool install = false, long? person = null)
    {
        customerId ??= (await SendAsync<CustomerDto>(s.Owner, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest("Gold House " + Random.Shared.Next(100000, 999999), null, null, "Cross Cut Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
            new SaveContactRequest("Mr Ravi Kumar", "Proprietor", "98" + Random.Shared.Next(10000000, 99999999), null, true, null),
            new SaveShowroomRequest("Main showroom", "Cross Cut Road", null, "Coimbatore", null, "33", null, null, null)))).Id;
        var quote = await SendAsync<QuotationDto>(s.Owner, "/api/quotations", new SaveQuotationRequest(customerId, null, null, Today.AddDays(15), "33", person, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, quantity, s.Nos, rate, discount, s.Gst, s.Hsn)], transport > 0 ? [new SaveQuotationChargeRequest("Transport", transport, s.Gst, s.Hsn)] : [], null));
        return await ConvertAsync(s, quote, advance, install);
    }

    /// <summary>Customer said yes to the draft, with this advance asked.</summary>
    protected async Task<SalesOrderDto> ConvertAsync(Setup s, QuotationDto quote, decimal advance, bool install = false)
    {
        var order = await SendAsync<SalesOrderDto>(s.Owner, $"/api/orders/from-quotation/{quote.Id}", new ConvertToOrderRequest(Today.AddDays(30), install, null, quote.Version, GiveFree: true));
        await using var db = await Databases.CreateContextAsync(s.Provider);
        await db.SalesOrders.IgnoreQueryFilters().Where(o => o.Id == order.Id).ExecuteUpdateAsync(x => x.SetProperty(o => o.AdvanceRequired, advance));
        return await GetOrderAsync(s.Owner, order.Id);
    }

    /// <summary>Two job cards, two counter sets of the order's first line on each.</summary>
    protected static async Task<(JobCardDto A, JobCardDto B)> JobsAsync(Setup s, SalesOrderDto order)
    {
        Task<JobCardDto> Card(string title) => SendAsync<JobCardDto>(s.Owner, "/api/job-cards",
            new CreateJobCardRequest(order.Id, title, Today.AddDays(10), null, [new("Counter set", null, 2, null, null, null, order.Lines[0].Id)]));
        return (await Card("Counters 1 and 2"), await Card("Counters 3 and 4"));
    }

    protected static async Task<JobCardDto> PackAsync(HttpClient client, JobCardDto card)
    {
        foreach (var step in new[] { "start", "finish-stage", "finish-stage" })
        {
            card = await SendAsync<JobCardDto>(client, $"/api/job-cards/{card.Id}/{step}", new JobCardMoveRequest(card.Version, null, null));
        }

        return card;
    }

    protected static async Task SendOutAsync(Setup s, long orderId, JobCardDto job)
    {
        var challan = await SendAsync<ChallanDto>(s.Owner, "/api/challans", new SaveChallanRequest(orderId, Today, null, [job.Id], ["Counters"], null, null, null, null, null));
        await SendAsync<ChallanDto>(s.Owner, $"/api/challans/{challan.Id}/dispatch", new ChallanActionRequest(challan.Version));
    }

    protected static Task<ReceiptDto> ReceiveAsync(Setup s, long orderId, decimal amount) =>
        SendAsync<ReceiptDto>(s.Owner, "/api/receipts", new CreateReceiptRequest(orderId, Today, s.Cash, null, null, amount));

    protected static async Task<InvoiceDto> RaiseAsync(HttpClient client, long orderId)
    {
        var draft = await SendAsync<InvoiceDto>(client, "/api/invoices", new CreateInvoiceRequest(orderId));
        return await SendAsync<InvoiceDto>(client, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
    }

    protected static async Task<CreditNoteDto> CreditAsync(HttpClient client, InvoiceDto invoice, decimal quantity, bool again)
    {
        var line = (await client.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{invoice.Id}")))![0];
        return await SendAsync<CreditNoteDto>(client, "/api/credit-notes", new CreateCreditNoteRequest(invoice.Id, Today, "Wrong details", [new CreditNoteLineRequest(line.InvoiceLineId, quantity)], Guid.NewGuid(), again));
    }

    protected static Task<SalesOrderDto> UseAsync(HttpClient client, SalesOrderDto order, decimal amount) =>
        SendAsync<SalesOrderDto>(client, $"/api/orders/{order.Id}/use-credit", new OrderCreditRequest(amount, order.Version));

    protected static async Task<SalesOrderDto> GetOrderAsync(HttpClient client, long id) => (await client.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{id}")))!;

    protected static Task RefusedAsync(HttpClient client, string path, object body, HttpStatusCode status, string says) =>
        RefusedAsync(client, HttpMethod.Post, path, body, status, says);

    protected static async Task RefusedAsync(HttpClient client, HttpMethod method, string path, object body, HttpStatusCode status, string says)
    {
        using var request = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(request);
        var text = System.Text.RegularExpressions.Regex.Unescape(await response.Content.ReadAsStringAsync());
        Assert.True(response.StatusCode == status, text);
        Assert.Contains(says, text, StringComparison.Ordinal);
    }

    protected static Task<HttpResponseMessage> PostAsync(HttpClient client, string path, object body) =>
        client.PostAsync(Uri(path), JsonContent.Create(body, body.GetType()));

    protected static async Task<T> SendAsync<T>(HttpClient client, string path, object body)
    {
        using var response = await PostAsync(client, path, body);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    protected async Task<Setup> StartAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(Databases, provider);
        await using var db = await Databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var rate = new TaxRate(company.CompanyId, 18m, 1, true);
        var hsn = new HsnCode(company.CompanyId, "4421", "Wooden displays", null);
        db.TaxRates.Add(rate);
        db.HsnCodes.Add(hsn);
        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Cutting", 1, 2m));
        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Packing", 2, 1m));
        await db.SaveChangesAsync();
        var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
        long Item(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;

        var settings = await Databases.GetAsync(provider);
        var api = new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
        });
        async Task<HttpClient> SignInAsync(User user)
        {
            var client = api.CreateClient();
            using var response = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(user.Email, TestCompany.Password, false));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return client;
        }

        return new Setup(provider, api, company, await SignInAsync(company.Owner), await SignInAsync(company.Accounts), await SignInAsync(company.Salesperson),
            Item(MasterList.Unit, "Nos"), rate.Id, hsn.Id, Item(MasterList.PaymentMode, "Cash"), Item(MasterList.PaymentMode, "UPI"), items.First(m => m.List == MasterList.MaterialCategory).Id);
    }

    protected static Uri Uri(string path) => new(path, UriKind.Relative);
}
