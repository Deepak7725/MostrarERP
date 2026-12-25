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

/// <summary>
/// Tasks H.3 and H.4 on both databases: customer credit on an order, paid back, an order closed with what was sent, and goods credited
/// to be billed again. After every step <see cref="AddsUpAsync"/> checks that no rupee of the customer is lost or counted twice.
/// An order here is 4 counter sets at ₹10,000 with 18% GST: ₹47,200 (₹11,800 each).
/// </summary>
[Collection(DatabasesGroup.Name)]
public class MoneyFollowsCustomerTests(DatabasesFixture databases) : MoneyTests(databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Cancel_keep_as_credit_revise_and_start_the_new_order_without_new_money(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var (owner, sales) = (s.Owner, s.Sales);
        var order = await OrderAsync(s, advance: 23600m);
        await ReceiveAsync(s, order.Id, 23600m);
        await AddsUpAsync(s, order.CustomerId, free: 0m, onOrders: 23600m);
        order = await GetOrderAsync(owner, order.Id);
        Assert.Equal(23600m, order.OwnReceived);
        order = await SendAsync<SalesOrderDto>(owner, $"/api/orders/{order.Id}/cancel", new SalesOrderActionRequest("Other colours", order.Version, "Credit"));
        await AddsUpAsync(s, order.CustomerId, free: 23600m);

        // Revised and converted again: the new order waits for its advance, and the money is already here.
        var quote = (await owner.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{order.QuotationId}")))!;
        quote = await SendAsync<QuotationDto>(owner, $"/api/quotations/{quote.Id}/revise", new QuotationActionRequest(null, quote.Version));
        var again = await ConvertAsync(s, quote, advance: 23600m);
        Assert.Equal((23600m, true, false, 0m), (again.CreditAvailable, again.CanUseCredit, again.CanTakeOffCredit, again.AdvanceReceived));
        var (job, _) = await JobsAsync(s, again);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await PostAsync(owner, $"/api/job-cards/{job.Id}/start", new JobCardMoveRequest(job.Version, null, null))).StatusCode);
        Assert.Equal((1, 23600m), await WaitingAsync(owner));

        // Never more than is free, never a guess about the version, and not without the right to receive money.
        await RefusedAsync(owner, $"/api/orders/{again.Id}/use-credit", new OrderCreditRequest(23600.01m, again.Version), HttpStatusCode.BadRequest, "You can use up to ₹23,600.00.");
        await RefusedAsync(owner, $"/api/orders/{again.Id}/use-credit", new OrderCreditRequest(0m, again.Version), HttpStatusCode.BadRequest, "Enter the amount.");
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(sales, $"/api/orders/{again.Id}/use-credit", new OrderCreditRequest(1m, again.Version))).StatusCode);
        var part = await UseAsync(owner, again, 20000m);
        Assert.Equal((20000m, 27200m, 3600m), (part.AdvanceReceived, part.LeftToReceive, part.CreditAvailable));
        Assert.Equal((1, 3600m), await WaitingAsync(owner));
        Assert.Equal(HttpStatusCode.Conflict, (await PostAsync(owner, $"/api/orders/{again.Id}/use-credit", new OrderCreditRequest(3600m, again.Version))).StatusCode); // the same page twice
        await AddsUpAsync(s, order.CustomerId, free: 3600m, onOrders: 20000m);
        var full = await UseAsync(owner, part, 3600m);
        Assert.Equal(0m, full.OwnReceived); // all of it is customer credit: cancelling asks nothing
        Assert.Equal((23600m, 0m, false, true), (full.AdvanceReceived, full.CreditAvailable, full.CanUseCredit, full.CanTakeOffCredit));
        Assert.Equal((0, 0m), await WaitingAsync(owner));
        var source = Assert.Single((await owner.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri($"/api/receipts?customerId={order.CustomerId}")))!.Items); // no new receipt
        Assert.Equal((23600m, 0m, again.Number, 0m), (source.Amount, source.Credit, source.CreditOnOrders, source.PaidBack));
        Assert.All(full.Credits, c => Assert.Equal(("Receipt", source.Id, source.Number, 0m), (c.Kind, c.SourceId, c.Number, c.Used)));

        // Off again: production is blocked again, and the credit is back.
        var off = await SendAsync<SalesOrderDto>(owner, $"/api/orders/{again.Id}/take-off-credit", new OrderVersionRequest(full.Version));
        Assert.Equal((0m, 23600m, false), (off.AdvanceReceived, off.CreditAvailable, off.CanTakeOffCredit));
        await AddsUpAsync(s, order.CustomerId, free: 23600m);
        await RefusedAsync(owner, $"/api/orders/{again.Id}/take-off-credit", new OrderVersionRequest(off.Version), HttpStatusCode.UnprocessableEntity, "No unused customer credit");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await PostAsync(owner, $"/api/job-cards/{job.Id}/start", new JobCardMoveRequest(job.Version, null, null))).StatusCode);

        full = await UseAsync(owner, off, 23600m);
        await SendAsync<JobCardDto>(owner, $"/api/job-cards/{job.Id}/start", new JobCardMoveRequest(job.Version, null, null));

        // The invoice takes it like any advance; a cancelled invoice gives it back to the order, a cancelled order to the customer.
        var invoice = await RaiseAsync(owner, again.Id);
        Assert.Equal((23600m, 23600m), (invoice.AdvanceAdjusted, invoice.Balance));
        var used = Assert.Single(invoice.Advances);
        Assert.Equal((source.Id, source.Number, 23600m, true, null), (used.ReceiptId, used.ReceiptNumber, used.Amount, used.IsCredit, used.CreditNoteId));
        Assert.Equal("%PDF"u8.ToArray(), (await owner.GetByteArrayAsync(Uri($"/api/invoices/{invoice.Id}/pdf")))[..4]);
        full = await GetOrderAsync(owner, again.Id);
        Assert.Equal((23600m, 23600m, false), (full.AdvanceReceived, full.LeftToReceive, full.CanTakeOffCredit));
        await AddsUpAsync(s, order.CustomerId, free: 0m, used: 23600m);
        await SendAsync<InvoiceDto>(owner, $"/api/invoices/{invoice.Id}/cancel", new CancelInvoiceRequest("Wrong date", invoice.Version));
        await AddsUpAsync(s, order.CustomerId, free: 0m, onOrders: 23600m);
        full = await GetOrderAsync(owner, again.Id);
        full = await SendAsync<SalesOrderDto>(owner, $"/api/orders/{again.Id}/cancel", new SalesOrderActionRequest("Given up", full.Version)); // no own receipt, so no question
        Assert.Empty(full.Credits);
        await AddsUpAsync(s, order.CustomerId, free: 23600m);
        Assert.Contains((await ActivityAsync(owner, again.Id)), t => t.Contains("₹23,600.00 of customer credit is free again", StringComparison.Ordinal));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_same_credit_is_used_once_by_two_people_at_once(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var owner = s.Owner;
        var customer = await CustomerWithCreditAsync(s, 11800m);
        var a = await OrderAsync(s, customerId: customer);
        var b = await OrderAsync(s, customerId: customer);

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await Databases.AtOnceAsync(provider, HoldCustomer(customer),
            () => PostAsync(owner, $"/api/orders/{a.Id}/use-credit", new OrderCreditRequest(11800m, a.Version)),
            () => PostAsync(owner, $"/api/orders/{b.Id}/use-credit", new OrderCreditRequest(11800m, b.Version))));
        await AddsUpAsync(s, customer, free: 0m, onOrders: 11800m);

        // One uses it on an order while the other pays it back.
        var c = await GetOrderAsync(owner, (await GetOrderAsync(owner, a.Id)).Credits.Count > 0 ? a.Id : b.Id);
        c = await SendAsync<SalesOrderDto>(owner, $"/api/orders/{c.Id}/take-off-credit", new OrderVersionRequest(c.Version));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await Databases.AtOnceAsync(provider, HoldCustomer(customer),
            () => PostAsync(owner, $"/api/orders/{c.Id}/use-credit", new OrderCreditRequest(11800m, c.Version)),
            () => PostAsync(owner, "/api/credit-refunds", Back(s, customer, 11800m))));
        Assert.Equal(0m, await FreeAsync(owner, customer));
        await AddsUpAsync(s, customer);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Credit_paid_back_is_gone_until_the_entry_is_cancelled(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var (owner, accounts) = (s.Owner, s.Accounts);
        var customer = await CustomerWithCreditAsync(s, 5000m);
        await RaiseAsync(owner, (await OrderAsync(s, customerId: customer)).Id); // owed, so a payment can be taken; it is kept as credit
        await SendAsync<ReceiptDto>(owner, "/api/receipts/payments", new ReceivePaymentRequest(customer, Today, s.Cash, null, null, 3000m, []));
        var receivedBefore = (await owner.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!.Collections;

        // Up to the free credit, not in the future, not before the money came in, with a bank account unless Cash, by those who may take money.
        await RefusedAsync(owner, "/api/credit-refunds", Back(s, customer, 8000.01m), HttpStatusCode.BadRequest, "You can use up to ₹8,000.00.");
        await RefusedAsync(owner, "/api/credit-refunds", Back(s, customer, 100m) with { RefundDate = Today.AddDays(1) }, HttpStatusCode.BadRequest, "cannot be in the future");
        await RefusedAsync(owner, "/api/credit-refunds", Back(s, customer, 100m) with { RefundDate = Today.AddDays(-1) }, HttpStatusCode.BadRequest, "cannot be paid back before that");
        await RefusedAsync(owner, "/api/credit-refunds", Back(s, customer, 100m) with { PaymentModeId = s.Upi }, HttpStatusCode.BadRequest, "Choose the bank account the money came from.");
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(s.Sales, "/api/credit-refunds", Back(s, customer, 100m))).StatusCode);

        // Oldest first: all of the first receipt, 1,000 of the second. The same save again makes no second one.
        var wanted = Back(s, customer, 6000m) with { ClientKey = Guid.NewGuid(), Reference = "UTR-77" };
        var back = await SendAsync<CreditRefundDto>(accounts, "/api/credit-refunds", wanted);
        Assert.Equal(back.Id, (await SendAsync<CreditRefundDto>(accounts, "/api/credit-refunds", wanted)).Id);
        await RefusedAsync(accounts, "/api/credit-refunds", wanted with { Amount = 1m }, HttpStatusCode.UnprocessableEntity, "Already saved as credit paid back: ₹6,000.00");
        Assert.Equal((6000m, "Paid", "Cash", "UTR-77"), (back.Amount, back.Status, back.Mode, back.Reference));
        var receipts = (await owner.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri($"/api/receipts?customerId={customer}&sort=number")))!.Items.Where(r => r.PaidBack > 0).ToList();
        Assert.Equal([(5000m, 0m, false), (1000m, 2000m, false)], receipts.Select(r => (r.PaidBack, r.Credit, r.CanCancel)));
        Assert.Equal($"{receipts[0].Number}, {receipts[1].Number}", back.Sources);
        await AddsUpAsync(s, customer, free: 2000m, back: 6000m);

        // It cannot be spent afterwards, nor can its receipts be cancelled under it.
        var order = await OrderAsync(s, customerId: customer);
        await RefusedAsync(owner, $"/api/orders/{order.Id}/use-credit", new OrderCreditRequest(2000.01m, order.Version), HttpStatusCode.BadRequest, "You can use up to ₹2,000.00.");
        order = await UseAsync(owner, order, 2000m);
        Assert.False(order.CanUseCredit);
        await RefusedAsync(owner, $"/api/receipts/{receipts[1].Id}/cancel", new CancelReceiptRequest("Typing mistake", receipts[1].Version), HttpStatusCode.UnprocessableEntity, "₹1,000.00 of receipt");
        await AddsUpAsync(s, customer, free: 0m, onOrders: 2000m, back: 6000m);

        // Dashboard, Collections and Tally show the money going out.
        Assert.Equal(receivedBefore - 6000m, (await owner.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!.Collections);
        var collections = (await owner.GetFromJsonAsync<ReportResultDto>(Uri($"/api/reports/collections?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}")))!;
        Assert.Contains(collections.Rows, r => r[0]?.ToString() == "Credit paid back" && r[^1]?.ToString() == "-6000.00");
        var tally = System.Xml.Linq.XDocument.Parse(await owner.GetStringAsync(Uri($"/api/tally/export?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}"
            + "&salesLedger=Sales&cgstLedger=CGST&sgstLedger=SGST&igstLedger=IGST&roundOffLedger=Round%20Off&cashLedger=Cash")));
        var voucher = Assert.Single(tally.Descendants("VOUCHER"), v => (string)v.Attribute("VCHTYPE")! == "Payment");
        Assert.Equal($"CREDIT-BACK-{back.Id}", voucher.Element("VOUCHERNUMBER")!.Value);
        Assert.Equal(["-6000.00", "6000.00"], voucher.Elements("ALLLEDGERENTRIES.LIST").Select(e => e.Element("AMOUNT")!.Value)); // the customer is debited, cash credited
        Assert.Equal("Cash", voucher.Elements("ALLLEDGERENTRIES.LIST").Last().Element("LEDGERNAME")!.Value);

        // A mistake: cancelled with a reason by those who may cancel receipts, once, and the money is free again.
        await RefusedAsync(owner, $"/api/credit-refunds/{back.Id}/cancel", new CancelCreditRefundRequest(" ", back.Version), HttpStatusCode.BadRequest, "Say why");
        back = await SendAsync<CreditRefundDto>(owner, $"/api/credit-refunds/{back.Id}/cancel", new CancelCreditRefundRequest("Wrong customer", back.Version));
        Assert.Equal(("Cancelled", "Wrong customer", false), (back.Status, back.CancelReason, back.CanCancel));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await PostAsync(owner, $"/api/credit-refunds/{back.Id}/cancel", new CancelCreditRefundRequest("Again", back.Version))).StatusCode);
        await AddsUpAsync(s, customer, free: 6000m, onOrders: 2000m);
        Assert.Equal(back.Id, Assert.Single((await owner.GetFromJsonAsync<List<CreditRefundDto>>(Uri($"/api/credit-refunds?customerId={customer}")))!).Id);

        // Now the receipt can go; its credit comes off the order too.
        var second = (await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{receipts[1].Id}")))!;
        Assert.True(second.CanCancel);
        await SendAsync<ReceiptDto>(owner, $"/api/receipts/{second.Id}/cancel", new CancelReceiptRequest("Bounced", second.Version));
        Assert.Empty((await GetOrderAsync(owner, order.Id)).Credits);
        await AddsUpAsync(s, customer, free: 5000m);
    }

    /// <summary>The Refund lane of a cancelled order is not customer credit, so its money can go back one way only.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Money_to_be_refunded_is_never_credit(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s);
        await ReceiveAsync(s, order.Id, 10000m);
        order = await GetOrderAsync(s.Owner, order.Id);
        await SendAsync<SalesOrderDto>(s.Owner, $"/api/orders/{order.Id}/cancel", new SalesOrderActionRequest("Closed shop", order.Version, "Refund"));
        await RefusedAsync(s.Owner, "/api/credit-refunds", Back(s, order.CustomerId, 1m), HttpStatusCode.BadRequest, "This customer has no credit.");
        var receipt = Assert.Single((await s.Owner.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri($"/api/receipts?orderId={order.Id}")))!.Items);
        Assert.True(receipt.CanMarkRefunded);
        await SendAsync<ReceiptDto>(s.Owner, $"/api/receipts/{receipt.Id}/refunded", new MarkRefundedRequest(Today, s.Cash, null, receipt.Version));
        await AddsUpAsync(s, order.CustomerId, free: 0m);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_part_sent_order_is_closed_with_what_was_sent(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var (owner, sales) = (s.Owner, s.Sales);
        var customer = await CustomerWithCreditAsync(s, 5000m);
        var order = await OrderAsync(s, customerId: customer, transport: 1000m, person: s.Company.Salesperson.Id); // 47,200 + 1,180
        Assert.Equal(48380m, order.Totals.GrandTotal);
        await ReceiveAsync(s, order.Id, 40000m);
        order = await UseAsync(owner, await GetOrderAsync(owner, order.Id), 5000m);
        var (line, transport) = (order.Lines[0].Id, order.Charges[0].Id);
        var (a, b) = await JobsAsync(s, order); // 2 counters each
        CloseShortRequest Close(SalesOrderDto o, decimal counters, decimal charge = 1m, string? reason = "Shop is smaller") =>
            new(reason, [new(line, counters), new(transport, charge)], o.Version);
        var path = $"/api/orders/{order.Id}/close-short";

        // Nothing sent yet: cancel instead. A challan being prepared: finish that first. Only the Owner, by full access.
        a = await PackAsync(owner, a);
        b = await SendAsync<JobCardDto>(owner, $"/api/job-cards/{b.Id}/start", new JobCardMoveRequest(b.Version, null, null));
        var mdf = await SendAsync<MaterialDto>(owner, "/api/materials", new SaveMaterialRequest("MDF", "MDF board", s.Category, s.Nos, null, null, null, null, true, 10m, 100m, Today, null));
        var move = new JobStockMoveRequest([new(mdf.Id, 2m)], null);
        await SendAsync<JobMaterialsDto>(owner, $"/api/job-cards/{b.Id}/materials/issue", move);
        order = await GetOrderAsync(owner, order.Id);
        Assert.False(order.CanCloseShort);
        await RefusedAsync(owner, path, Close(order, 2m), HttpStatusCode.UnprocessableEntity, "Nothing of this order was sent yet");
        var challan = await SendAsync<ChallanDto>(owner, "/api/challans", new SaveChallanRequest(order.Id, Today, null, [a.Id], ["Counters"], null, null, null, null, null));
        await RefusedAsync(owner, path, Close(order, 2m), HttpStatusCode.UnprocessableEntity, "is still being prepared");
        await SendAsync<ChallanDto>(owner, $"/api/challans/{challan.Id}/dispatch", new ChallanActionRequest(challan.Version));
        order = await GetOrderAsync(owner, order.Id);
        Assert.Equal(("InProduction", true), (order.Status, order.CanCloseShort));
        Assert.False((await GetOrderAsync(sales, order.Id)).CanCloseShort);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri(path))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(sales, path, Close(order, 2m))).StatusCode);

        // Prefilled with what was sent; the charge stays in full unless the Owner lowers it.
        var ask = (await owner.GetFromJsonAsync<CloseShortOptionsDto>(Uri(path)))!;
        Assert.Equal([(line, false, 4m, 0m, (decimal?)2m, 2m, (decimal?)2m), (transport, true, 1m, 0m, null, 0m, 1m)],
            ask.Lines.Select(l => (l.OrderLineId, l.IsCharge, l.Ordered, l.Billed, l.Sent, l.Least, l.Suggested)));
        Assert.Equal((b.Id, "In production"), (Assert.Single(ask.Jobs).Id, ask.Jobs[0].Status));

        await RefusedAsync(owner, path, Close(order, 1m), HttpStatusCode.BadRequest, "2 were sent already.");
        await RefusedAsync(owner, path, Close(order, 5m), HttpStatusCode.BadRequest, "Only 4 were ordered.");
        await RefusedAsync(owner, path, Close(order, 4m), HttpStatusCode.BadRequest, "Nothing is dropped");
        await RefusedAsync(owner, path, Close(order, 2m, reason: ""), HttpStatusCode.BadRequest, "Say why");
        await RefusedAsync(owner, path, Close(order, 2m) with { Lines = [new(line, 2m)] }, HttpStatusCode.BadRequest, "every line and charge");

        // 2 counters 23,600 + transport 1,180 = 24,780 of the 45,000 that came in: the 5,000 credit goes back first, then 15,220 of the receipt.
        var closed = await SendAsync<SalesOrderDto>(owner, path, Close(order, 2m));
        Assert.Equal(("Dispatched", 24780m, 24780m, 0m, "Shop is smaller", false),
            (closed.Status, closed.Totals.GrandTotal, closed.AdvanceReceived, closed.LeftToReceive, closed.ShortCloseReason, closed.CanCloseShort));
        Assert.Equal((21000m, 1890m, 1890m, 2m, 23600m), (closed.Totals.Taxable, closed.Totals.Cgst, closed.Totals.Sgst, closed.Lines[0].Quantity, closed.Lines[0].Amount));
        Assert.Empty(closed.Credits);
        await AddsUpAsync(s, customer, free: 20220m, onOrders: 24780m);
        Assert.Equal(HttpStatusCode.Conflict, (await PostAsync(owner, path, Close(order, 2m))).StatusCode); // the same save again

        // What it was stays readable, and the card that was never sent is stopped, off the reports, but can give its material back.
        Assert.Contains(await ActivityAsync(owner, order.Id), t => t.Contains("Counter set: 4 → 2", StringComparison.Ordinal) && t.Contains("₹48,380.00 → ₹24,780.00", StringComparison.Ordinal)
            && t.Contains(b.Number, StringComparison.Ordinal) && t.Contains("₹20,220.00 received is now customer credit", StringComparison.Ordinal));
        b = (await owner.GetFromJsonAsync<JobCardDto>(Uri($"/api/job-cards/{b.Id}")))!;
        Assert.Equal("Cancelled", b.Status);
        Assert.Equal((1, 0), (closed.Progress.Jobs, closed.Progress.JobsLeft));
        var materials = (await owner.GetFromJsonAsync<JobMaterialsDto>(Uri($"/api/job-cards/{b.Id}/materials")))!;
        Assert.Equal((false, true), (materials.CanIssue, materials.CanReturn));
        await SendAsync<JobMaterialsDto>(owner, $"/api/job-cards/{b.Id}/materials/return", move);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await PostAsync(owner, $"/api/job-cards/{b.Id}/finish-stage", new JobCardMoveRequest(b.Version, null, null))).StatusCode);
        Assert.Empty((await owner.GetFromJsonAsync<ReportResultDto>(Uri("/api/reports/jobs-by-stage")))!.Rows);

        // The normal path to Closed: the invoice bills what was sent, and the advance left on the order pays it.
        var invoice = await RaiseAsync(owner, order.Id);
        Assert.Equal((24780m, 0m, "Paid"), (invoice.Totals.GrandTotal, invoice.Balance, invoice.Status));
        Assert.Equal("Closed", (await GetOrderAsync(owner, order.Id)).Status);
        await AddsUpAsync(s, customer, free: 20220m, used: 24780m);

        // The freed money can pay for something else, and a wrong receipt still takes all of it back.
        var other = await UseAsync(owner, await OrderAsync(s, customerId: customer), 20220m);
        await AddsUpAsync(s, customer, free: 0m, onOrders: 20220m, used: 24780m);
        var receipt = Assert.Single((await owner.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri($"/api/receipts?orderId={order.Id}")))!.Items);
        await SendAsync<ReceiptDto>(owner, $"/api/receipts/{receipt.Id}/cancel", new CancelReceiptRequest("Cheque returned", receipt.Version));
        Assert.Equal((5000m, "Dispatched"), ((await GetOrderAsync(owner, other.Id)).AdvanceReceived, (await GetOrderAsync(owner, order.Id)).Status));
        await AddsUpAsync(s, customer, free: 0m, onOrders: 5000m);
    }

    /// <summary>Goods billed beyond what was sent: first credited to be billed again, then the order can be closed lower. Part billed keeps its money.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task An_order_billed_in_full_is_credited_and_then_closed_with_what_was_sent(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var owner = s.Owner;
        var order = await OrderAsync(s);
        await ReceiveAsync(s, order.Id, 20000m);
        var (a, _) = await JobsAsync(s, order);
        await SendOutAsync(s, order.Id, await PackAsync(owner, a));
        var invoice = await RaiseAsync(owner, order.Id); // all 4: 47,200, 20,000 paid by the advance
        order = await GetOrderAsync(owner, order.Id);
        Assert.False(order.CanCloseShort);
        var path = $"/api/orders/{order.Id}/close-short";
        CloseShortRequest Close(SalesOrderDto o) => new("Rest not wanted", [new(o.Lines[0].Id, 2m)], o.Version);
        await RefusedAsync(owner, path, Close(order), HttpStatusCode.BadRequest, "4 are on an invoice already");

        var note = await CreditAsync(owner, invoice, 2m, again: true); // 23,600 off the 27,200 still owed
        Assert.Equal((23600m, 0m, true), (note.Applied, note.CreditLeft, note.BillAgain));
        order = await GetOrderAsync(owner, order.Id);
        Assert.Equal((true, 27200m), (order.CanCloseShort, order.LeftToReceive)); // 3,600 on the invoice, 23,600 to bill again
        order = await SendAsync<SalesOrderDto>(owner, path, Close(order));
        Assert.Equal(("Dispatched", 23600m, 3600m, false), (order.Status, order.Totals.GrandTotal, order.LeftToReceive, order.CanInvoice));
        await AddsUpAsync(s, order.CustomerId, free: 0m, used: 20000m);
        await SendAsync<ReceiptDto>(owner, "/api/receipts/payments", new ReceivePaymentRequest(order.CustomerId, Today, s.Cash, null, null, 3600m, [new PaymentAllocationRequest(invoice.Id, 3600m)]));
        Assert.Equal("Closed", (await GetOrderAsync(owner, order.Id)).Status);

        // Cancelling the note now would bill more than the order holds.
        await RefusedAsync(owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Undo", note.Version), HttpStatusCode.UnprocessableEntity, "closed with what was sent");
        await AddsUpAsync(s, order.CustomerId, free: 0m, used: 23600m);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_wrong_paid_invoice_is_credited_billed_again_and_settled_with_the_credit(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var owner = s.Owner;
        var order = await OrderAsync(s);
        await ReceiveAsync(s, order.Id, 47200m);
        var (a, b) = await JobsAsync(s, order);
        await SendOutAsync(s, order.Id, await PackAsync(owner, a));
        await SendOutAsync(s, order.Id, await PackAsync(owner, b));
        var wrong = await RaiseAsync(owner, order.Id);
        Assert.Equal(("Paid", "Closed"), (wrong.Status, (await GetOrderAsync(owner, order.Id)).Status));
        await AddsUpAsync(s, order.CustomerId, free: 0m, used: 47200m);

        // Without the tick: credited goods still count as billed and the order stays Closed. The invoice can then not be cancelled
        // under its note (it was paid by the advance only, so Credited is 0), or the money would count twice.
        var plain = await CreditAsync(owner, wrong, 1m, again: false);
        Assert.Equal((0m, 11800m), (plain.Applied, plain.CreditLeft));
        order = await GetOrderAsync(owner, order.Id);
        Assert.Equal(("Closed", false, 0m), (order.Status, order.CanInvoice, order.LeftToReceive));
        wrong = (await owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{wrong.Id}")))!;
        Assert.False(wrong.CanCancel);
        await RefusedAsync(owner, $"/api/invoices/{wrong.Id}/cancel", new CancelInvoiceRequest("Wrong GSTIN", wrong.Version), HttpStatusCode.UnprocessableEntity, $"Credit note {plain.Number} is made against this invoice");
        await AddsUpAsync(s, order.CustomerId, free: 11800m, used: 47200m);
        await SendAsync<CreditNoteDto>(owner, $"/api/credit-notes/{plain.Id}/cancel", new CancelCreditNoteRequest("Not needed", plain.Version));

        // With the tick: the order is open again and everything can be billed once more.
        var note = await CreditAsync(owner, wrong, 4m, again: true);
        order = await GetOrderAsync(owner, order.Id);
        Assert.Equal(("Dispatched", true, 47200m, 47200m, 47200m), (order.Status, order.CanInvoice, order.LeftToReceive, order.CreditAvailable, order.AdvanceReceived));
        Assert.Equal([order.Id], (await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?status=ToBill")))!.Items.Select(o => o.Id));
        await AddsUpAsync(s, order.CustomerId, free: 47200m, used: 47200m);
        Assert.True((await owner.GetFromJsonAsync<CreditNoteDto>(Uri($"/api/credit-notes/{note.Id}")))!.CanCancel);

        // Part of its credit on the order, the rest on the new invoice.
        order = await UseAsync(owner, order, 20000m);
        Assert.Equal((27200m, 47200m), (order.LeftToReceive, order.AdvanceReceived)); // money of this order again, not new money
        Assert.Equal(("CreditNote", note.Id), (order.Credits[0].Kind, order.Credits[0].SourceId));
        var right = await RaiseAsync(owner, order.Id);
        Assert.Equal((47200m, 20000m, 27200m, note.Id), (right.Totals.GrandTotal, right.AdvanceAdjusted, right.Balance, right.Advances[0].CreditNoteId));
        right = await SendAsync<InvoiceDto>(owner, $"/api/invoices/{right.Id}/use-credit", new UseCreditRequest(27200m, right.Version));
        order = await GetOrderAsync(owner, order.Id);
        Assert.Equal(("Paid", "Closed", 0m, false), (right.Status, order.Status, order.LeftToReceive, order.CanInvoice));
        await AddsUpAsync(s, order.CustomerId, free: 0m, used: 94400m);

        // Billed again: the note stays.
        note = (await owner.GetFromJsonAsync<CreditNoteDto>(Uri($"/api/credit-notes/{note.Id}")))!;
        Assert.False(note.CanCancel);
        await RefusedAsync(owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Undo", note.Version), HttpStatusCode.UnprocessableEntity, $"billed again on invoice {right.Number}");

        // GST: the two invoices and the note leave one sale.
        var register = (await owner.GetFromJsonAsync<PagedResult<InvoiceListItemDto>>(Uri($"/api/invoices?customerId={order.CustomerId}")))!.Items;
        Assert.Equal(47200m, register.Sum(i => i.GrandTotal) - note.Totals.GrandTotal);
    }

    /// <summary>A paid invoice says where to go, and a credit note whose credit pays another order's invoice takes it back when cancelled.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_cancelled_credit_note_takes_its_credit_off_other_orders(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var owner = s.Owner;
        var first = await OrderAsync(s);
        var invoice = await RaiseAsync(owner, first.Id);
        await SendAsync<ReceiptDto>(owner, "/api/receipts/payments", new ReceivePaymentRequest(first.CustomerId, Today, s.Cash, null, null, 47200m, [new PaymentAllocationRequest(invoice.Id, 47200m)]));
        invoice = (await owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!;
        await RefusedAsync(owner, $"/api/invoices/{invoice.Id}/cancel", new CancelInvoiceRequest("Wrong", invoice.Version), HttpStatusCode.UnprocessableEntity, "tick Bill these goods again");
        var note = await CreditAsync(owner, invoice, 1m, again: false);

        // On another order this credit is money received; its raised invoice takes it at once.
        var second = await OrderAsync(s, customerId: first.CustomerId);
        var other = await RaiseAsync(owner, second.Id);
        second = await UseAsync(owner, await GetOrderAsync(owner, second.Id), 11800m);
        Assert.Equal((11800m, 35400m), (second.AdvanceReceived, second.LeftToReceive));
        Assert.Equal((11800m, 11800m, false), (second.Credits[0].Amount, second.Credits[0].Used, second.CanTakeOffCredit));
        Assert.Equal(35400m, (await owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{other.Id}")))!.Balance);
        await AddsUpAsync(s, first.CustomerId, free: 0m, used: 59000m);

        note = (await owner.GetFromJsonAsync<CreditNoteDto>(Uri($"/api/credit-notes/{note.Id}")))!;
        await SendAsync<CreditNoteDto>(owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Goods were fine", note.Version));
        Assert.Equal(47200m, (await owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{other.Id}")))!.Balance);
        Assert.Empty((await GetOrderAsync(owner, second.Id)).Credits);
        await AddsUpAsync(s, first.CustomerId, free: 0m, used: 47200m);

        // Paid back: that note cannot be cancelled any more.
        note = await CreditAsync(owner, invoice, 1m, again: false);
        await SendAsync<CreditRefundDto>(owner, "/api/credit-refunds", Back(s, first.CustomerId, 800m));
        note = (await owner.GetFromJsonAsync<CreditNoteDto>(Uri($"/api/credit-notes/{note.Id}")))!;
        Assert.Equal((11000m, 800m, false), (note.CreditLeft, note.PaidBack, note.CanCancel));
        await RefusedAsync(owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Undo", note.Version), HttpStatusCode.UnprocessableEntity, "₹800.00 of credit note");
        await AddsUpAsync(s, first.CustomerId, free: 11000m, used: 47200m, back: 800m);
    }

    private static async Task<(int, decimal)> WaitingAsync(HttpClient client)
    {
        var tile = (await client.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!.Orders!;
        return (tile.WaitingAdvance, tile.AdvanceDue);
    }

    private static async Task<List<string>> ActivityAsync(HttpClient client, long orderId) =>
        [.. (await client.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/sales-order/{orderId}/activity")))!.Items.Select(a => a.Text)];
}
