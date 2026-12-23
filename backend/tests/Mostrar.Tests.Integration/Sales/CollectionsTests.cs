using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Notifications;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Jobs;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>
/// Task 4.2 "Done when": ageing buckets are correct; over-allocation is blocked; a credit note reduces the balance. Plus: a
/// payment split over invoices with the rest kept as customer credit, Use credit, a credit note on a paid invoice becomes
/// credit, cancelling a receipt or credit note takes its money back, the reminder text, the overdue bell alert. Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class CollectionsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Payments_credit_and_credit_notes_keep_the_balances_right(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var cash = (await accounts.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!.Modes.Single(m => m.Name == "Cash").Id;

        // Tamil Nadu customer, two orders of ₹48,380 each (4 × 10,000 + transport 1,000, 18% GST). The first has ₹8,380 advance.
        var customer = await CustomerAsync(owner, "Coimbatore Gold House");
        var order1 = await OrderAsync(owner, s, customer.Id);
        await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order1.Id, Today, cash, null, null, 8380m));
        var inv1 = await RaiseAsync(accounts, order1.Id);
        Assert.Equal(40000m, inv1.Balance);
        var order2 = await OrderAsync(owner, s, customer.Id);
        var inv2 = await RaiseAsync(accounts, order2.Id);
        Assert.Equal("Raised", inv2.Status);
        Assert.True(inv2.CanReceivePayment);
        Assert.False(inv2.CanUseCredit);

        var account = await AccountAsync(accounts, customer.Id);
        Assert.Equal(88380m, account.Owed);
        Assert.Equal(0m, account.Credit);
        Assert.Equal([inv1.Id, inv2.Id], account.OpenInvoices.Select(i => i.Id));

        // Over-allocation is blocked: more than an invoice's balance, or more than the amount received.
        Assert.Equal(HttpStatusCode.BadRequest, await PayStatusAsync(accounts, Pay(customer.Id, cash, 50000m, (inv1.Id, 40000.01m))));
        Assert.Equal(HttpStatusCode.BadRequest, await PayStatusAsync(accounts, Pay(customer.Id, cash, 1000m, (inv1.Id, 2000m))));
        // No overpayment: more than the ₹88,380 owed is refused, even with nothing set against an invoice.
        Assert.Equal(HttpStatusCode.BadRequest, await PayStatusAsync(accounts, Pay(customer.Id, cash, 88380.01m)));
        Assert.Equal(HttpStatusCode.Forbidden, await PayStatusAsync(sales, Pay(customer.Id, cash, 1000m, (inv1.Id, 1000m))));

        // ₹50,000: 40,000 clears invoice 1, 5,000 on invoice 2, the rest 5,000 is customer credit.
        var receipt = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, cash, 50000m, (inv1.Id, 40000m), (inv2.Id, 5000m)));
        Assert.Null(receipt.OrderId);
        Assert.Equal(5000m, receipt.Credit);
        Assert.Equal($"{inv1.Number}, {inv2.Number}", receipt.Invoices);
        Assert.Equal("Paid", (await InvoiceAsync(accounts, inv1.Id)).Status);
        inv2 = await InvoiceAsync(accounts, inv2.Id);
        Assert.Equal("PartPaid", inv2.Status);
        Assert.Equal(43380m, inv2.Balance);
        Assert.Equal(5000m, inv2.CreditAvailable);
        Assert.True(inv2.CanUseCredit);
        Assert.Equal("Payment", Assert.Single(inv2.Payments).Kind);

        // F.38: money that came in on the invoices is not asked for again on the orders.
        Assert.Equal(0m, await LeftOnOrderAsync(order1.Id));
        Assert.Equal(43380m, await LeftOnOrderAsync(order2.Id));
        Assert.Equal(HttpStatusCode.BadRequest, await ReceiveOnOrderAsync(order1.Id, 1m));
        Assert.Equal(HttpStatusCode.BadRequest, await ReceiveOnOrderAsync(order2.Id, 43380.01m));

        // Use credit: never more than there is.
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri($"/api/invoices/{inv2.Id}/use-credit"), new UseCreditRequest(5000.01m, inv2.Version))).StatusCode);
        inv2 = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{inv2.Id}/use-credit", new UseCreditRequest(3000m, inv2.Version));
        Assert.Equal(8000m, inv2.AmountPaid);
        Assert.Equal(40380m, inv2.Balance);
        Assert.Equal(2000m, (await AccountAsync(accounts, customer.Id)).Credit);

        // A credit note reduces the balance: 1 counter set back = ₹11,800 (CGST + SGST like the invoice).
        var creditable = (await accounts.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{inv2.Id}")))!;
        var counter = creditable.Single(l => l.Description == "Counter set");
        Assert.Equal(4m, counter.Left);
        var cn = await SendAsync<CreditNoteDto>(accounts, HttpMethod.Post, "/api/credit-notes",
            new CreateCreditNoteRequest(inv2.Id, Today, "One set returned damaged", [new CreditNoteLineRequest(counter.InvoiceLineId, 1m)]));
        Assert.Equal("CN/0001", cn.Number);
        Assert.Equal(11800m, cn.Totals.GrandTotal);
        Assert.Equal(900m, cn.Totals.Cgst);
        Assert.Equal(0m, cn.Totals.Igst);
        Assert.Equal(11800m, cn.Applied);
        inv2 = await InvoiceAsync(accounts, inv2.Id);
        Assert.Equal(28580m, inv2.Balance);
        Assert.Equal(28580m, await LeftOnOrderAsync(order2.Id)); // credit used and the credit note count too
        Assert.Equal(11800m, inv2.Credited);
        Assert.False(inv2.CanCancel);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/invoices/{inv2.Id}/cancel"), new CancelInvoiceRequest("Wrong", inv2.Version))).StatusCode);
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(await accounts.GetByteArrayAsync(Uri($"/api/credit-notes/{cn.Id}/pdf")), 0, 4));

        // Not more than is left on the line; a credit note on a paid invoice becomes customer credit.
        var inv1Counter = (await accounts.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{inv1.Id}")))!.Single(l => l.Description == "Counter set");
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri("/api/credit-notes"),
            new CreateCreditNoteRequest(inv1.Id, Today, "Too many", [new CreditNoteLineRequest(inv1Counter.InvoiceLineId, 5m)]))).StatusCode);
        var cn2 = await SendAsync<CreditNoteDto>(accounts, HttpMethod.Post, "/api/credit-notes",
            new CreateCreditNoteRequest(inv1.Id, Today, "Rate reduced", [new CreditNoteLineRequest(inv1Counter.InvoiceLineId, 1m)]));
        Assert.Equal(0m, cn2.Applied);
        Assert.Equal(13800m, (await AccountAsync(accounts, customer.Id)).Credit);

        // Cancelling the receipt (Owner only) takes back all it paid, its credit used included.
        var current = (await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{receipt.Id}")))!;
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"/api/receipts/{receipt.Id}/cancel"), new CancelReceiptRequest("Bounced", current.Version))).StatusCode);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, $"/api/receipts/{receipt.Id}/cancel", new CancelReceiptRequest("Cheque bounced", current.Version));
        inv1 = await InvoiceAsync(accounts, inv1.Id);
        Assert.Equal("PartPaid", inv1.Status); // the order advance still counts
        Assert.Equal(40000m, inv1.Balance);
        inv2 = await InvoiceAsync(accounts, inv2.Id);
        Assert.Equal(0m, inv2.AmountPaid);
        Assert.Equal(36580m, inv2.Balance);
        Assert.Equal(40000m, await LeftOnOrderAsync(order1.Id));
        Assert.Equal(36580m, await LeftOnOrderAsync(order2.Id));
        Assert.Equal(11800m, (await AccountAsync(accounts, customer.Id)).Credit); // only the second credit note is left

        // Cancelling a credit note (Owner only) removes its credit.
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"/api/credit-notes/{cn2.Id}/cancel"), new CancelCreditNoteRequest("Wrong", cn2.Version))).StatusCode);
        cn2 = await SendAsync<CreditNoteDto>(owner, HttpMethod.Post, $"/api/credit-notes/{cn2.Id}/cancel", new CancelCreditNoteRequest("Made by mistake", cn2.Version));
        Assert.Equal("Cancelled", cn2.Status);
        Assert.Equal(0m, (await AccountAsync(accounts, customer.Id)).Credit);
        Assert.Equal(2, (await accounts.GetFromJsonAsync<PagedResult<CreditNoteListItemDto>>(Uri($"/api/credit-notes?customerId={customer.Id}")))!.Total);
        Assert.Equal(HttpStatusCode.OK, (await accounts.GetAsync(Uri("/api/credit-notes/export"))).StatusCode);

        // Task 4.5: the Tally file has the two invoices, the issued credit note (not the cancelled one) and the valid receipts, all balanced.
        var tallyUrl = $"/api/tally/export?from={Today.AddDays(-1):yyyy-MM-dd}&to={Today:yyyy-MM-dd}&salesLedger=Sales&cgstLedger=CGST&sgstLedger=SGST&igstLedger=IGST&roundOffLedger=Round%20Off&cashLedger=Cash";
        var tally = System.Xml.Linq.XDocument.Parse(await accounts.GetStringAsync(Uri(tallyUrl)));
        var types = tally.Descendants("VOUCHER").Select(v => (string)v.Attribute("VCHTYPE")!).ToList();
        Assert.Equal(2, types.Count(t => t == "Sales"));
        Assert.Equal(1, types.Count(t => t == "Credit Note"));
        Assert.Contains("Receipt", types);
        Assert.All(tally.Descendants("VOUCHER"), v => Assert.Equal(0m, v.Elements("ALLLEDGERENTRIES.LIST").Sum(e => decimal.Parse(e.Element("AMOUNT")!.Value, System.Globalization.CultureInfo.InvariantCulture))));
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri(tallyUrl))).StatusCode);

        // Ageing: invoice 1 is made 45 days overdue → 31-60; invoice 2 is not due yet.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Invoices.IgnoreQueryFilters().Where(i => i.Id == inv1.Id).ExecuteUpdateAsync(x => x.SetProperty(i => i.DueDate, Today.AddDays(-45)));
        }

        var page = (await accounts.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!;
        var row = Assert.Single(page.Items);
        Assert.Equal(customer.Id, row.CustomerId);
        Assert.Equal(36580m, row.NotDue);
        Assert.Equal(0m, row.Days1To30);
        Assert.Equal(40000m, row.Days31To60);
        Assert.Equal(76580m, row.Total);
        Assert.Equal(Today.AddDays(-45), row.OldestDue);
        Assert.Equal(76580m, page.Totals.Total);
        Assert.Single((await accounts.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding?overdueOnly=true")))!.Items);
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.GetAsync(Uri("/api/outstanding?sort=nope"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await accounts.GetAsync(Uri("/api/outstanding/export"))).StatusCode);
        Assert.Empty((await sales.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Items); // Own scope: not their customer

        // The reminder chases the overdue invoice only.
        var reminder = await SendAsync<PaymentReminderDto>(accounts, HttpMethod.Post, $"/api/outstanding/customers/{customer.Id}/reminder", new { });
        Assert.Contains(inv1.Number!, reminder.Text, StringComparison.Ordinal);
        Assert.DoesNotContain(inv2.Number!, reminder.Text, StringComparison.Ordinal);
        Assert.Contains("₹40,000.00", reminder.Text, StringComparison.Ordinal);
        Assert.NotNull(reminder.Mobile);

        // The Payment overdue alert goes to Accounts (starting rule: 1 day after the due date).
        await using (var scope = api.Services.CreateAsyncScope())
        {
            scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = s.Company.CompanyId;
            await scope.ServiceProvider.GetRequiredService<IAlertService>().RefreshAsync(CancellationToken.None);
        }

        var bell = (await accounts.GetFromJsonAsync<MyAlertsDto>(Uri("/api/alerts")))!;
        Assert.Contains(bell.Items, a => a.Kind == "PaymentOverdue" && a.Path == $"/invoices/{inv1.Id}");
        Assert.DoesNotContain(bell.Items, a => a.Kind == "PaymentOverdue" && a.Path == $"/invoices/{inv2.Id}");

        async Task<decimal> LeftOnOrderAsync(long orderId) => (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{orderId}")))!.LeftToReceive;

        async Task<HttpStatusCode> ReceiveOnOrderAsync(long orderId, decimal amount) =>
            (await accounts.PostAsJsonAsync(Uri("/api/receipts"), new CreateReceiptRequest(orderId, Today, cash, null, null, amount))).StatusCode;
    }

    /// <summary>Two people saving at the same moment: an advance, a quantity or an order total is never counted twice.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Two_saves_at_once_never_count_order_money_twice(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var cash = (await owner.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!.Modes.Single(m => m.Name == "Cash").Id;
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/settings/numbering"))).StatusCode); // makes the counters held below
        var customer = await CustomerAsync(owner, "Coimbatore Gold House");
        Task<HttpResponseMessage> Receive(long orderId, decimal amount) =>
            owner.PostAsJsonAsync(Uri("/api/receipts"), new CreateReceiptRequest(orderId, Today, cash, null, null, amount));
        Task<HttpResponseMessage> Raise(InvoiceDto draft) =>
            owner.PostAsJsonAsync(Uri($"/api/invoices/{draft.Id}/raise"), new InvoiceActionRequest(draft.Version));

        // One advance of ₹8,380, two part invoices raised at once: both are raised, the advance comes off only once.
        var order = await OrderAsync(owner, s, customer.Id);
        (await Receive(order.Id, 8380m)).EnsureSuccessStatusCode();
        var a = await DraftAsync(owner, order.Id, 2m);
        var b = await DraftAsync(owner, order.Id, 2m);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.OK], await AtOnceAsync(provider, HoldNumbers, () => Raise(a), () => Raise(b)));
        Assert.Equal(8380m, (await InvoiceAsync(owner, a.Id)).AdvanceAdjusted + (await InvoiceAsync(owner, b.Id)).AdvanceAdjusted);

        // Two invoices of the same 4 sets: only one is raised.
        order = await OrderAsync(owner, s, customer.Id);
        a = await DraftAsync(owner, order.Id, 4m);
        b = await DraftAsync(owner, order.Id, 4m);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], await AtOnceAsync(provider, HoldNumbers, () => Raise(a), () => Raise(b)));

        // Two receipts of ₹30,000 on an order of ₹48,380: only one is saved.
        order = await OrderAsync(owner, s, customer.Id);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await AtOnceAsync(provider, HoldNumbers, () => Receive(order.Id, 30000m), () => Receive(order.Id, 30000m)));
        Assert.Equal(18380m, (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{order.Id}")))!.LeftToReceive);

        // A receipt while the order is cancelled: one of the two is refused, so no money is left on a cancelled order unsettled.
        order = await OrderAsync(owner, s, customer.Id);
        var results = await AtOnceAsync(provider, HoldNumbers, () => Receive(order.Id, 1000m),
            () => owner.PostAsJsonAsync(Uri($"/api/orders/{order.Id}/cancel"), new SalesOrderActionRequest("Gone", order.Version, null)));
        Assert.Equal(HttpStatusCode.OK, results[0]);
        Assert.Contains(results[1], new[] { HttpStatusCode.BadRequest, HttpStatusCode.UnprocessableEntity });

        Task HoldNumbers(AppDbContext db) => db.NumberCounters.IgnoreQueryFilters().Where(c => c.CompanyId == s.Company.CompanyId)
            .ExecuteUpdateAsync(x => x.SetProperty(c => c.Version, c => c.Version));
    }

    /// <summary>Two people saving at the same moment: a customer's credit and credited quantities are never counted twice.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Two_saves_at_once_never_count_customer_money_twice(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var cash = (await owner.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!.Modes.Single(m => m.Name == "Cash").Id;
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/settings/numbering"))).StatusCode); // makes the counters held below
        var customer = await CustomerAsync(owner, "Coimbatore Gold House");
        var one = await RaiseAsync(owner, (await OrderAsync(owner, s, customer.Id)).Id);
        var two = await RaiseAsync(owner, (await OrderAsync(owner, s, customer.Id)).Id);
        Task<HttpResponseMessage> UseCredit(InvoiceDto invoice, decimal amount) =>
            owner.PostAsJsonAsync(Uri($"/api/invoices/{invoice.Id}/use-credit"), new UseCreditRequest(amount, invoice.Version));

        // One credit of ₹5,000 used on two invoices: only one gets it.
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, cash, 5000m));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await AtOnceAsync(provider, HoldInvoices, () => UseCredit(one, 5000m), () => UseCredit(two, 5000m)));
        one = await InvoiceAsync(owner, one.Id);
        two = await InvoiceAsync(owner, two.Id);
        Assert.Equal(5000m, one.AmountPaid + two.AmountPaid);
        Assert.Equal(0m, (await AccountAsync(owner, customer.Id)).Credit);

        // A receipt cancelled while its credit is used: whoever is first, no invoice stays paid by a cancelled receipt.
        var bounced = await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, cash, 7000m));
        await AtOnceAsync(provider, HoldInvoices, () => UseCredit(one, 7000m),
            () => owner.PostAsJsonAsync(Uri($"/api/receipts/{bounced.Id}/cancel"), new CancelReceiptRequest("Cheque bounced", bounced.Version)));
        Assert.Equal("Cancelled", (await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{bounced.Id}")))!.Status);
        one = await InvoiceAsync(owner, one.Id);
        Assert.Equal(5000m, one.AmountPaid + two.AmountPaid);

        // Two credit notes of 3 sets on a paid invoice of 4: only one is issued.
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, cash, one.Balance, (one.Id, one.Balance)));
        var line = (await owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{one.Id}")))!.Single(l => l.Description == "Counter set");
        Task<HttpResponseMessage> Credit() => owner.PostAsJsonAsync(Uri("/api/credit-notes"),
            new CreateCreditNoteRequest(one.Id, Today, "Returned", [new CreditNoteLineRequest(line.InvoiceLineId, 3m)]));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await AtOnceAsync(provider, HoldNumbers, Credit, Credit));

        Task HoldNumbers(AppDbContext db) => db.NumberCounters.IgnoreQueryFilters().Where(c => c.CompanyId == s.Company.CompanyId)
            .ExecuteUpdateAsync(x => x.SetProperty(c => c.Version, c => c.Version));

        Task HoldInvoices(AppDbContext db) => db.Invoices.IgnoreQueryFilters().Where(i => i.CompanyId == s.Company.CompanyId)
            .ExecuteUpdateAsync(x => x.SetProperty(i => i.Version, i => i.Version));
    }

    // ---- helpers ----

    /// <summary>
    /// Runs two saves at the same moment: rows both write near the end are held until each save has gone as far as it can, so
    /// without a lock both have already passed their checks. Answers with 200 first when only one of them succeeded.
    /// </summary>
    private async Task<HttpStatusCode[]> AtOnceAsync(DatabaseProvider provider, Func<AppDbContext, Task> hold, params Func<Task<HttpResponseMessage>>[] saves)
    {
        await using var db = await databases.CreateContextAsync(provider);
        await using var tx = await db.Database.BeginTransactionAsync();
        await hold(db);
        var running = saves.Select(save => Task.Run(save)).ToList();
        await Task.Delay(TimeSpan.FromSeconds(2));
        await tx.CommitAsync();
        var responses = await Task.WhenAll(running);
        return [.. responses.Select(r => r.StatusCode).Order()];
    }

    /// <summary>A Draft for part of the order's counter sets (without the transport charge, which has no HSN).</summary>
    private static async Task<InvoiceDto> DraftAsync(HttpClient client, long orderId, decimal sets)
    {
        var draft = await SendAsync<InvoiceDto>(client, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(orderId));
        return await SendAsync<InvoiceDto>(client, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [new SaveInvoiceLineRequest(draft.Lines.Single(l => !l.IsCharge).SalesOrderLineId, sets, null)], draft.Version));
    }

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Hsn);

    private static ReceivePaymentRequest Pay(long customerId, long mode, decimal amount, params (long InvoiceId, decimal Amount)[] split) =>
        new(customerId, Today, mode, null, null, amount, [.. split.Select(x => new PaymentAllocationRequest(x.InvoiceId, x.Amount))]);

    private static async Task<HttpStatusCode> PayStatusAsync(HttpClient client, ReceivePaymentRequest request)
    {
        using var response = await client.PostAsJsonAsync(Uri("/api/receipts/payments"), request);
        return response.StatusCode;
    }

    private static async Task<InvoiceDto> RaiseAsync(HttpClient client, long orderId)
    {
        var draft = await SendAsync<InvoiceDto>(client, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(orderId));
        draft = await SendAsync<InvoiceDto>(client, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [.. draft.Lines.Select(l => new SaveInvoiceLineRequest(l.SalesOrderLineId, l.LeftToBill, l.HsnCode ?? "9965"))], draft.Version));
        return await SendAsync<InvoiceDto>(client, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
    }

    private static Task<InvoiceDto> InvoiceAsync(HttpClient client, long id) => client.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{id}"))!;

    private static Task<CustomerAccountDto> AccountAsync(HttpClient client, long customerId) =>
        client.GetFromJsonAsync<CustomerAccountDto>(Uri($"/api/outstanding/customers/{customerId}"))!;

    private static async Task<SalesOrderDto> OrderAsync(HttpClient client, Setup s, long customerId)
    {
        var request = new SaveQuotationRequest(customerId, null, null, Today.AddDays(15), "33", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4, s.Nos, 10000m, 0m, s.Gst, s.Hsn)],
            [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null);
        var q = await SendAsync<QuotationDto>(client, HttpMethod.Post, "/api/quotations", request);
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        return await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version));
    }

    private static Task<CustomerDto> CustomerAsync(HttpClient client, string name) =>
        SendAsync<CustomerDto>(client, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest(name, null, null, "Cross Cut Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
            new SaveContactRequest("Mr Ravi Kumar", "Proprietor", "98430" + Random.Shared.Next(10000, 99999), null, true, null),
            new SaveShowroomRequest("Main showroom", "Cross Cut Road", null, "Coimbatore", null, "33", null, null, null)));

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
        await db.SaveChangesAsync();
        var nos = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId && m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id, hsn.Id);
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
