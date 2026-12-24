using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Notifications;
using Mostrar.Application.Paging;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Application.Settings;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Sales;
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

        // Cancelled since the box was opened (F.48): the answer names the invoice.
        var gone = await RaiseAsync(accounts, (await OrderAsync(owner, s, customer.Id)).Id);
        await SendAsync<InvoiceDto>(owner, HttpMethod.Post, $"/api/invoices/{gone.Id}/cancel", new CancelInvoiceRequest("Wrong", gone.Version));
        var late = await accounts.PostAsJsonAsync(Uri("/api/receipts/payments"), Pay(customer.Id, cash, 10m, (gone.Id, 10m)));
        Assert.Contains($"{gone.Number} is no longer open.", await late.Content.ReadAsStringAsync(), StringComparison.Ordinal);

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

        // Task F.50: nor by typing the address (404, like a customer that does not exist); nothing is noted on the customer either.
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/outstanding/customers/{customer.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.PostAsJsonAsync(Uri($"/api/outstanding/customers/{customer.Id}/reminder"), new { })).StatusCode);
        var own = await CustomerAsync(sales, "Salem Silver House");
        Assert.Equal(0m, (await AccountAsync(sales, own.Id)).Owed);
        await using (var db = await databases.CreateContextAsync(provider)) // one invoice is theirs: they see that one, as in the list
        {
            await db.Invoices.IgnoreQueryFilters().Where(i => i.Id == inv2.Id).ExecuteUpdateAsync(x => x.SetProperty(i => i.AssignedToId, s.Company.Salesperson.Id));
        }

        Assert.Equal([inv2.Id], (await AccountAsync(sales, customer.Id)).OpenInvoices.Select(i => i.Id));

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

    /// <summary>Task F.46: a removed bank account or payment mode keeps its name in the Tally file, and nobody exports what they may not open.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_tally_file_keeps_removed_banks_and_respects_the_view_right(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var bank = await SendAsync<BankAccountDto>(owner, HttpMethod.Post, "/api/settings/company/bank-accounts", new SaveBankAccountRequest("Old City Bank", "50100123456789", "HDFC0000123", null, null, null));
        var mode = (await owner.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!.Modes.First(m => m.Name != "Cash");
        var customer = await CustomerAsync(owner, "Tally Jewellers");
        var invoice = await RaiseAsync(owner, (await OrderAsync(owner, s, customer.Id)).Id);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, mode.Id, 5000m, (invoice.Id, 5000m)) with { BankAccountId = bank.Id, Reference = "REF-1" });
        var line = (await owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{invoice.Id}")))!.Single(l => l.Description == "Counter set");
        await SendAsync<CreditNoteDto>(owner, HttpMethod.Post, "/api/credit-notes", new CreateCreditNoteRequest(invoice.Id, Today, "Returned", [new CreditNoteLineRequest(line.InvoiceLineId, 1m)]));

        (await owner.DeleteAsync(Uri($"/api/settings/company/bank-accounts/{bank.Id}"))).EnsureSuccessStatusCode();
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(s.Company.Owner.Id, s.Company.CompanyId)))
        {
            db.MasterItems.Remove(await db.MasterItems.SingleAsync(m => m.Id == mode.Id));
            var role = await db.Roles.SingleAsync(r => r.Name == Role.Accounts);
            foreach (var row in await db.RolePermissions.Where(p => p.RoleId == role.Id && (p.ScreenKey == Permissions.Receipts || p.ScreenKey == Permissions.CreditNotes)).ToListAsync())
            {
                row.Change(PermissionActions.None, DataScope.All);
            }

            await db.SaveChangesAsync();
        }

        var url = $"/api/tally/export?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}&salesLedger=Sales&cgstLedger=CGST&sgstLedger=SGST&igstLedger=IGST&roundOffLedger=Round%20Off&cashLedger=Cash";
        async Task<List<System.Xml.Linq.XElement>> Vouchers(HttpClient client) => [.. System.Xml.Linq.XDocument.Parse(await client.GetStringAsync(Uri(url))).Descendants("VOUCHER")];
        var all = await Vouchers(owner);
        Assert.Equal(["Credit Note", "Receipt", "Sales"], all.Select(v => (string)v.Attribute("VCHTYPE")!).Order());
        var receipt = all.Single(v => (string)v.Attribute("VCHTYPE")! == "Receipt");
        Assert.Contains("Old City Bank", receipt.Descendants("LEDGERNAME").Select(e => e.Value));
        Assert.Contains(mode.Name, receipt.Element("NARRATION")!.Value, StringComparison.Ordinal);
        Assert.Equal(["Sales"], (await Vouchers(accounts)).Select(v => (string)v.Attribute("VCHTYPE")!));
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
        var b = await SecondDraftAsync(a, 2m);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.OK], await databases.AtOnceAsync(provider, HoldNumbers, () => Raise(a), () => Raise(b)));
        Assert.Equal(8380m, (await InvoiceAsync(owner, a.Id)).AdvanceAdjusted + (await InvoiceAsync(owner, b.Id)).AdvanceAdjusted);

        // Two invoices of the same 4 sets: only one is raised.
        order = await OrderAsync(owner, s, customer.Id);
        a = await DraftAsync(owner, order.Id, 4m);
        b = await SecondDraftAsync(a, 4m);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], await databases.AtOnceAsync(provider, HoldNumbers, () => Raise(a), () => Raise(b)));

        // Two receipts of ₹30,000 on an order of ₹48,380: only one is saved.
        order = await OrderAsync(owner, s, customer.Id);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await databases.AtOnceAsync(provider, HoldNumbers, () => Receive(order.Id, 30000m), () => Receive(order.Id, 30000m)));
        Assert.Equal(18380m, (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{order.Id}")))!.LeftToReceive);

        // A receipt while the order is cancelled: one of the two is refused, so no money is left on a cancelled order unsettled.
        order = await OrderAsync(owner, s, customer.Id);
        var results = await databases.AtOnceAsync(provider, HoldNumbers, () => Receive(order.Id, 1000m),
            () => owner.PostAsJsonAsync(Uri($"/api/orders/{order.Id}/cancel"), new SalesOrderActionRequest("Gone", order.Version, null)));
        Assert.Equal(HttpStatusCode.OK, results[0]);
        Assert.Contains(results[1], new[] { HttpStatusCode.BadRequest, HttpStatusCode.UnprocessableEntity });

        // Make invoice opens the draft there is (task G.1), but orders from before that can still have two: the first is put aside for a moment.
        async Task<InvoiceDto> SecondDraftAsync(InvoiceDto first, decimal quantity)
        {
            async Task StatusAsync(InvoiceStatus status)
            {
                await using var db = await databases.CreateContextAsync(provider);
                await db.Invoices.IgnoreQueryFilters().Where(i => i.Id == first.Id).ExecuteUpdateAsync(x => x.SetProperty(i => i.Status, status));
            }

            await StatusAsync(InvoiceStatus.Cancelled);
            var second = await DraftAsync(owner, first.OrderId, quantity);
            await StatusAsync(InvoiceStatus.Draft);
            Assert.NotEqual(first.Id, second.Id);
            return second;
        }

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
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await databases.AtOnceAsync(provider, HoldInvoices, () => UseCredit(one, 5000m), () => UseCredit(two, 5000m)));
        one = await InvoiceAsync(owner, one.Id);
        two = await InvoiceAsync(owner, two.Id);
        Assert.Equal(5000m, one.AmountPaid + two.AmountPaid);
        Assert.Equal(0m, (await AccountAsync(owner, customer.Id)).Credit);

        // A receipt cancelled while its credit is used: whoever is first, no invoice stays paid by a cancelled receipt.
        var bounced = await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, cash, 7000m));
        await databases.AtOnceAsync(provider, HoldInvoices, () => UseCredit(one, 7000m),
            () => owner.PostAsJsonAsync(Uri($"/api/receipts/{bounced.Id}/cancel"), new CancelReceiptRequest("Cheque bounced", bounced.Version)));
        Assert.Equal("Cancelled", (await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{bounced.Id}")))!.Status);
        one = await InvoiceAsync(owner, one.Id);
        Assert.Equal(5000m, one.AmountPaid + two.AmountPaid);

        // Two credit notes of 3 sets on a paid invoice of 4: only one is issued.
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, cash, one.Balance, (one.Id, one.Balance)));
        var line = (await owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{one.Id}")))!.Single(l => l.Description == "Counter set");
        Task<HttpResponseMessage> Credit() => owner.PostAsJsonAsync(Uri("/api/credit-notes"),
            new CreateCreditNoteRequest(one.Id, Today, "Returned", [new CreditNoteLineRequest(line.InvoiceLineId, 3m)]));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await databases.AtOnceAsync(provider, HoldNumbers, Credit, Credit));

        Task HoldNumbers(AppDbContext db) => db.NumberCounters.IgnoreQueryFilters().Where(c => c.CompanyId == s.Company.CompanyId)
            .ExecuteUpdateAsync(x => x.SetProperty(c => c.Version, c => c.Version));

        Task HoldInvoices(AppDbContext db) => db.Invoices.IgnoreQueryFilters().Where(i => i.CompanyId == s.Company.CompanyId)
            .ExecuteUpdateAsync(x => x.SetProperty(i => i.Version, i => i.Version));
    }

    /// <summary>Task F.45: the answer got lost, so the same receipt or credit note is sent again: there is one, never two.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_same_receipt_or_credit_note_sent_again_is_recorded_once(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var cash = (await accounts.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!.Modes.Single(m => m.Name == "Cash").Id;
        var customer = await CustomerAsync(owner, "Coimbatore Gold House");

        // On an order (₹48,380): a part, then the rest. The repeat works although nothing is left to receive.
        var order = await OrderAsync(owner, s, customer.Id);
        var part = new CreateReceiptRequest(order.Id, Today, cash, "UTR1", null, 8380m, Guid.NewGuid());
        var first = await ReceiveAsync(accounts, part);
        Assert.Equal((first.Id, first.Number), Same(await ReceiveAsync(accounts, part)));
        Assert.Equal((first.Id, first.Number), Same(await ReceiveAsync(accounts, part with { Reference = " UTR1 " })));
        Assert.Equal(40000m, await LeftAsync(order.Id));
        Assert.Contains(first.Number, await RefusedAsync(accounts, "/api/receipts", part with { Amount = 9000m }), StringComparison.Ordinal);
        Assert.Contains(first.Number, await RefusedAsync(accounts, "/api/receipts", part with { ReceiptDate = Today.AddDays(-1) }), StringComparison.Ordinal);
        Assert.Contains(first.Number, await RefusedAsync(accounts, "/api/receipts/payments", Pay(customer.Id, cash, 8380m) with { ClientKey = part.ClientKey }), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/receipts"), part)).StatusCode);

        // Another person's key, or a new key, is another payment; no key works as before.
        var others = await ReceiveAsync(owner, part);
        Assert.NotEqual(first.Id, others.Id);
        Assert.NotEqual(first.Id, (await ReceiveAsync(accounts, part with { ClientKey = Guid.NewGuid() })).Id);
        Assert.NotEqual((await ReceiveAsync(accounts, part with { ClientKey = null, Amount = 100m })).Id, (await ReceiveAsync(accounts, part with { ClientKey = null, Amount = 100m })).Id);
        var rest = part with { ClientKey = Guid.NewGuid(), Amount = await LeftAsync(order.Id) };
        var last = await ReceiveAsync(accounts, rest);
        Assert.Equal((last.Id, last.Number), Same(await ReceiveAsync(accounts, rest)));

        // Cancelled since: the repeat does not bring it back and does not make another.
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, $"/api/receipts/{last.Id}/cancel", new CancelReceiptRequest("Cheque bounced", last.Version));
        Assert.Contains("cancelled", await RefusedAsync(accounts, "/api/receipts", rest), StringComparison.Ordinal);

        // Five at the very same moment.
        order = await OrderAsync(owner, s, customer.Id);
        var burst = part with { OrderId = order.Id, ClientKey = Guid.NewGuid(), Amount = 1000m };
        await AssertOnceAsync<ReceiptDto>(accounts, "/api/receipts", burst, r => r.Id);
        Assert.Equal(47380m, await LeftAsync(order.Id));

        // Against invoices: a part, then the full balance.
        var one = await RaiseAsync(owner, (await OrderAsync(owner, s, customer.Id)).Id);
        var two = await RaiseAsync(owner, (await OrderAsync(owner, s, customer.Id)).Id);
        var pay = Pay(customer.Id, cash, 10000m, (one.Id, 6000m), (two.Id, 3000m)) with { ClientKey = Guid.NewGuid() };
        var paid = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts/payments", pay);
        Assert.Equal(paid.Id, (await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts/payments", pay)).Id);
        Assert.Contains(paid.Number, await RefusedAsync(accounts, "/api/receipts/payments", pay with { Allocations = [new(one.Id, 10000m)] }), StringComparison.Ordinal);
        Assert.Equal((42380m, 45380m, 1000m), ((await InvoiceAsync(owner, one.Id)).Balance, (await InvoiceAsync(owner, two.Id)).Balance, (await AccountAsync(owner, customer.Id)).Credit));

        var all = Pay(customer.Id, cash, 87760m, (one.Id, 42380m), (two.Id, 45380m)) with { ClientKey = Guid.NewGuid() };
        await AssertOnceAsync<ReceiptDto>(accounts, "/api/receipts/payments", all, r => r.Id);
        Assert.Equal(0m, (await AccountAsync(owner, customer.Id)).Owed);

        // A credit note for one of the four sets.
        var line = (await owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{one.Id}")))!.Single(l => l.Description == "Counter set");
        var credit = new CreateCreditNoteRequest(one.Id, Today, "Returned", [new CreditNoteLineRequest(line.InvoiceLineId, 1m)], Guid.NewGuid());
        await AssertOnceAsync<CreditNoteDto>(owner, "/api/credit-notes", credit, n => n.Id);
        Assert.Equal(3m, (await owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{one.Id}")))!.Single(l => l.Description == "Counter set").Left);
        await RefusedAsync(owner, "/api/credit-notes", credit with { Lines = [new CreditNoteLineRequest(line.InvoiceLineId, 2m)] });
        await RefusedAsync(owner, "/api/credit-notes", credit with { Reason = "Damaged" });

        static (long, string) Same(ReceiptDto r) => (r.Id, r.Number);

        Task<ReceiptDto> ReceiveAsync(HttpClient client, CreateReceiptRequest request) => SendAsync<ReceiptDto>(client, HttpMethod.Post, "/api/receipts", request);

        async Task<decimal> LeftAsync(long orderId) => (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{orderId}")))!.LeftToReceive;
    }

    /// <summary>
    /// Task F.45: an invoice or credit note keeps the seller and buyer of the day it was raised, on the page, in the stored print
    /// blocks and in the GST reports. One raised without a GSTIN stays B2C; one from before F.45 follows the customer, as before.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Raised_documents_keep_the_seller_and_buyer_of_that_day(DatabaseProvider provider)
    {
        const string gstin = "33ABCDE1234F1Z7";
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);

        var small = await CustomerAsync(owner, "Small Gold House");
        var big = await CustomerAsync(owner, "Big Gold House");
        big = await RenameAsync(big, "Big\nGold House", gstin, "Cross Cut Road"); // a line break, as an Excel cell can have
        await SetBranchGstinAsync("33AAAAA0000A1Z5");
        var b2c = await RaiseAsync(owner, (await OrderAsync(owner, s, small.Id)).Id);
        var b2b = await RaiseAsync(owner, (await OrderAsync(owner, s, big.Id, big.Showrooms[0].Id)).Id);
        var old = await RaiseAsync(owner, (await OrderAsync(owner, s, small.Id)).Id);
        var draft = await DraftAsync(owner, (await OrderAsync(owner, s, small.Id)).Id, 1m);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Invoices.IgnoreQueryFilters().Where(i => i.Id == old.Id).ExecuteUpdateAsync(x => x
                .SetProperty(i => i.SellerBlock, (string?)null).SetProperty(i => i.BuyerBlock, (string?)null).SetProperty(i => i.BuyerGstin, (string?)null));
        }

        var printed = await PdfSizeAsync(b2c.Id);
        Assert.Equal(printed, await PdfSizeAsync(b2c.Id)); // the same print has the same size, so a size shows a changed print
        var oldPrinted = await PdfSizeAsync(old.Id);

        await SetBranchGstinAsync("33BBBBB0000B1Z5");
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.CustomerShowrooms.IgnoreQueryFilters().Where(x => x.CustomerId == big.Id).ExecuteUpdateAsync(x => x.SetProperty(y => y.Name, "Other showroom"));
        }

        // The small customer gets a new name and a GSTIN; the big one loses its GSTIN; the company moves.
        await RenameAsync(big, "Big Jewels", null, "New Street");
        await RenameAsync(small, "Small Jewels", gstin, "New Street");
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Companies.IgnoreQueryFilters().Where(c => c.Id == s.Company.CompanyId).ExecuteUpdateAsync(x => x.SetProperty(c => c.Name, "Moved Company"));
        }

        Assert.Equal(("Small Gold House", null), Buyer(await InvoiceAsync(owner, b2c.Id)));
        Assert.Equal(("Big Gold House", gstin), Buyer(await InvoiceAsync(owner, b2b.Id)));
        Assert.Equal(("Small Jewels", gstin), Buyer(await InvoiceAsync(owner, old.Id)));
        Assert.Equal(("Small Jewels", gstin), Buyer(await InvoiceAsync(owner, draft.Id)));

        Assert.Equal(printed, await PdfSizeAsync(b2c.Id));
        Assert.NotEqual(oldPrinted, await PdfSizeAsync(old.Id));
        Assert.Equal("Main showroom", (await InvoiceAsync(owner, b2b.Id)).ShipTo);

        // Credit notes take the buyer of their invoice; for an invoice without stored details, today's customer.
        var backB2c = await CreditAsync(b2c);
        var backB2b = await CreditAsync(b2b);
        var backOld = await CreditAsync(old);
        Assert.Equal(("Small Gold House", "Big Gold House", "Small Jewels"), (backB2c.CustomerName, backB2b.CustomerName, backOld.CustomerName));

        // Cancelling changes nothing in the stored details.
        var gone = await RaiseAsync(owner, (await OrderAsync(owner, s, small.Id)).Id);
        await SendAsync<InvoiceDto>(owner, HttpMethod.Post, $"/api/invoices/{gone.Id}/cancel", new CancelInvoiceRequest("Wrong", gone.Version));

        await using (var db = await databases.CreateContextAsync(provider))
        {
            var rows = await db.Invoices.IgnoreQueryFilters().AsNoTracking().Where(i => i.CompanyId == s.Company.CompanyId).ToDictionaryAsync(i => i.Id);
            Assert.Null(rows[draft.Id].BuyerBlock);
            Assert.Null(rows[draft.Id].SellerBlock);
            Assert.Equal("Small Gold House\nCross Cut Road\nCoimbatore, Tamil Nadu (33)", rows[b2c.Id].BuyerBlock);
            Assert.EndsWith("\nGSTIN\u00A0" + gstin, rows[b2b.Id].BuyerBlock, StringComparison.Ordinal);
            Assert.StartsWith("Main showroom\nCross Cut Road\n", rows[b2b.Id].ShipToBlock, StringComparison.Ordinal);
            Assert.Contains("33AAAAA0000A1Z5", rows[b2b.Id].SellerBlock!, StringComparison.Ordinal);
            Assert.StartsWith("Small Jewels\nNew Street\n", rows[gone.Id].BuyerBlock, StringComparison.Ordinal);
            Assert.DoesNotContain("Moved Company", rows[b2c.Id].SellerBlock!, StringComparison.Ordinal);
            Assert.StartsWith("Moved Company\n", rows[gone.Id].SellerBlock, StringComparison.Ordinal);
            var note = await db.CreditNotes.IgnoreQueryFilters().AsNoTracking().SingleAsync(n => n.Id == backB2c.Id);
            Assert.Equal((rows[b2c.Id].BuyerBlock, null), (note.BuyerBlock, note.BuyerGstin));
            Assert.StartsWith("Moved Company\n", note.SellerBlock, StringComparison.Ordinal);
        }

        foreach (var path in new[] { $"/api/invoices/{b2c.Id}/pdf", $"/api/invoices/{old.Id}/pdf", $"/api/invoices/{draft.Id}/pdf", $"/api/credit-notes/{backB2c.Id}/pdf" })
        {
            Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri(path))).StatusCode);
        }

        // Sales register and the B2B / B2C summary.
        var register = (await owner.GetFromJsonAsync<ReportResultDto>(Uri("/api/reports/sales-register")))!.Rows.ToDictionary(r => $"{r[1]}", r => ($"{r[3]}", $"{r[4]}", $"{r[5]}"));
        Assert.Equal(("Small Gold House", "", "B2C"), register[b2c.Number!]);
        Assert.Equal(("Small Gold House", "", "B2C"), register[backB2c.Number]);
        Assert.Equal(("Big Gold House", gstin, "B2B"), register[b2b.Number!]);
        Assert.Equal(("Big Gold House", gstin, "B2B"), register[backB2b.Number]);
        Assert.Equal(("Small Jewels", gstin, "B2B"), register[old.Number!]);
        Assert.Equal(("Small Jewels", gstin, "B2B"), register[backOld.Number]);
        var summary = (await owner.GetFromJsonAsync<ReportResultDto>(Uri("/api/reports/gst-b2b-b2c")))!.Rows.Select(r => ($"{r[0]}", $"{r[1]}"));
        Assert.Equal([("B2B", "4"), ("B2C", "2")], summary);

        static (string, string?) Buyer(InvoiceDto i) => (i.CustomerName, i.CustomerGstin);

        Task<CustomerDto> RenameAsync(CustomerDto c, string name, string? newGstin, string street) => SendAsync<CustomerDto>(owner, HttpMethod.Put, $"/api/customers/{c.Id}",
            new SaveCustomerRequest(name, newGstin, null, street, null, "Coimbatore", null, "33", c.AssignedToId, 30, null, true, c.Version));

        async Task<int> PdfSizeAsync(long id) => (await owner.GetByteArrayAsync(Uri($"/api/invoices/{id}/pdf"))).Length;

        async Task SetBranchGstinAsync(string value)
        {
            await using var db = await databases.CreateContextAsync(provider);
            await db.Branches.IgnoreQueryFilters().Where(b => b.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(x => x.SetProperty(b => b.Gstin, value));
        }

        async Task<CreditNoteDto> CreditAsync(InvoiceDto invoice)
        {
            var line = (await owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{invoice.Id}")))!.Single(l => l.Description == "Counter set");
            return await SendAsync<CreditNoteDto>(owner, HttpMethod.Post, "/api/credit-notes", new CreateCreditNoteRequest(invoice.Id, Today, "Returned", [new CreditNoteLineRequest(line.InvoiceLineId, 1m)]));
        }
    }

    // ---- helpers ----

    /// <summary>Five times at the very same moment, then once more: every answer is the same record.</summary>
    private static async Task AssertOnceAsync<T>(HttpClient client, string path, object request, Func<T, long> id)
    {
        var answers = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => SendAsync<T>(client, HttpMethod.Post, path, request)));
        Assert.Single(answers.Append(await SendAsync<T>(client, HttpMethod.Post, path, request)).Select(id).Distinct());
    }

    /// <summary>The save is refused (422); returns the message.</summary>
    private static async Task<string> RefusedAsync(HttpClient client, string path, object request)
    {
        using var response = await client.PostAsync(Uri(path), JsonContent.Create(request, request.GetType()));
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.UnprocessableEntity, body);
        return body;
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

    private static async Task<SalesOrderDto> OrderAsync(HttpClient client, Setup s, long customerId, long? showroomId = null)
    {
        var request = new SaveQuotationRequest(customerId, null, showroomId, Today.AddDays(15), "33", null, "Terms", null,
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
