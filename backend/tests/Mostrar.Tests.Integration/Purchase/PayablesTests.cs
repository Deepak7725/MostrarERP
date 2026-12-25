using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Purchase;

/// <summary>
/// Task 4.3 "Done when": bills link to goods receipts and the payables ageing is correct. Also: one live bill per receipt and per
/// supplier bill number, payments split over bills (never above a balance, always the whole amount), only the Owner cancels a
/// payment (the bills go back), a bill with a payment cannot be changed or cancelled, and expenses with their head list.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class PayablesTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Bills_link_to_receipts_payments_split_and_ageing_is_right(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long board, nos;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            board = items.Single(m => m.List == MasterList.MaterialCategory && m.Name == "Board").Id;
            nos = items.Single(m => m.List == MasterList.Unit && m.Name == "Nos").Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var accounts = await SignInAsync(api, company.Accounts);
        using var sales = await SignInAsync(api, company.Salesperson);
        var cash = (await accounts.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/supplier-payments/options")))!.Modes.Single(m => m.Name == "Cash").Id;

        var mdf = await PostAsync<MaterialDto>(owner, "/api/materials",
            new SaveMaterialRequest("MDF-18", "MDF board 18 mm", board, nos, null, null, null, null, true, null, null, null, null));
        var supplier = await PostAsync<SupplierDto>(owner, "/api/suppliers", new SaveSupplierRequest("Sri Board Traders", null, null, null, null, null, null, null, null, "33", 30, null, true, null));
        var grn = await PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts",
            new SaveGoodsReceiptRequest(null, supplier.Id, null, "SB-1", null, null, [new(mdf.Id, null, 10m, 10m, 100m, null)], null));

        // Only a posted receipt can be billed; its lines come from the accepted quantities.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.GetAsync(Uri($"/api/supplier-bills/from-receipt/{grn.Id}"))).StatusCode);
        await PostAsync<GoodsReceiptDto>(owner, $"/api/goods-receipts/{grn.Id}/post", new GoodsReceiptActionRequest(grn.Version));
        var start = (await accounts.GetFromJsonAsync<BillFromReceiptDto>(Uri($"/api/supplier-bills/from-receipt/{grn.Id}")))!;
        Assert.Equal(supplier.Id, start.SupplierId);
        var line = Assert.Single(start.Lines);
        Assert.Equal((10m, 100m), (line.Quantity, line.Rate));
        Assert.Contains(grn.Id, (await accounts.GetFromJsonAsync<SupplierBillOptionsDto>(Uri("/api/supplier-bills/options")))!.Receipts.Select(r => r.Id));

        // Bill 1: from the receipt, 10 × 100 + 18% = ₹1,180, due in 30 days (the supplier's terms).
        var bill1 = await PostAsync<SupplierBillDto>(accounts, "/api/supplier-bills", Bill(supplier.Id, "SB-101", Today, null, grn.Id, 10m, 100m));
        Assert.Equal((1180m, 1180m, Today.AddDays(30), "Open"), (bill1.Totals.GrandTotal, bill1.Balance, bill1.DueDate, bill1.Status));
        Assert.Equal(grn.Number, bill1.GoodsReceiptNumber);

        // Task G.6: the receipt names its live bill; someone who may not see bills only learns that it is billed.
        async Task<(bool, long?, string?)> BilledAsync(HttpClient who) =>
            (await who.GetFromJsonAsync<GoodsReceiptDto>(Uri($"/api/goods-receipts/{grn.Id}"))) is { } g ? (g.IsBilled, g.BillId, g.BillNo) : default;
        Assert.Equal((true, bill1.Id, "SB-101"), await BilledAsync(accounts));
        await using (var db = await databases.CreateContextAsync(provider))
        {
            var role = await db.Roles.IgnoreQueryFilters().Where(r => r.CompanyId == company.CompanyId && r.Name == Role.Salesperson).Select(r => r.Id).SingleAsync();
            db.RolePermissions.Add(new RolePermission(company.CompanyId, role, Permissions.GoodsReceipts, PermissionActions.View, DataScope.All));
            await db.SaveChangesAsync();
        }

        Assert.Equal((true, null, null), await BilledAsync(sales));
        Assert.DoesNotContain(grn.Id, (await accounts.GetFromJsonAsync<SupplierBillOptionsDto>(Uri("/api/supplier-bills/options")))!.Receipts.Select(r => r.Id));

        // One live bill per receipt and per supplier bill number; no future dates; the Salesperson has no access.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.PostAsJsonAsync(Uri("/api/supplier-bills"), Bill(supplier.Id, "SB-102", Today, null, grn.Id, 1m, 1m))).StatusCode);
        await ExpectFieldErrorAsync(accounts.PostAsJsonAsync(Uri("/api/supplier-bills"), Bill(supplier.Id, "sb-101", Today, null, null, 1m, 1m)), "billNo");
        await ExpectFieldErrorAsync(accounts.PostAsJsonAsync(Uri("/api/supplier-bills"), Bill(supplier.Id, "SB-103", Today.AddDays(2), null, null, 1m, 1m)), "billDate");
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/supplier-bills"))).StatusCode);

        // Bill 2 ₹590 due 40 days ago (31-60), bill 3 ₹1,180 due 70 days ago (61-90).
        var bill2 = await PostAsync<SupplierBillDto>(accounts, "/api/supplier-bills", Bill(supplier.Id, "SB-201", Today.AddDays(-70), Today.AddDays(-40), null, 1m, 500m));
        var bill3 = await PostAsync<SupplierBillDto>(accounts, "/api/supplier-bills", Bill(supplier.Id, "SB-301", Today.AddDays(-100), Today.AddDays(-70), null, 10m, 100m));

        // Task F.46: only the description changes; another phone's old page is refused all the same.
        var edit = Bill(supplier.Id, "SB-301", Today.AddDays(-100), Today.AddDays(-70), null, 10m, 100m) with { Version = bill3.Version };
        await SendAsync<SupplierBillDto>(accounts, HttpMethod.Put, $"/api/supplier-bills/{bill3.Id}", edit with { Lines = [edit.Lines[0] with { Description = "MDF board, pre-laminated" }] });
        Assert.Equal(HttpStatusCode.Conflict, (await accounts.PutAsJsonAsync(Uri($"/api/supplier-bills/{bill3.Id}"), edit)).StatusCode);

        var payables = (await accounts.GetFromJsonAsync<PayablesPageDto>(Uri("/api/payables")))!;
        var row = Assert.Single(payables.Items);
        Assert.Equal((1180m, 0m, 590m, 1180m, 0m, 2950m), (row.NotDue, row.Days1To30, row.Days31To60, row.Days61To90, row.Over90, row.Total));
        Assert.Equal(2950m, payables.Totals.Total);
        Assert.Equal(1, (await accounts.GetFromJsonAsync<PayablesPageDto>(Uri("/api/payables?overdueOnly=true")))!.Total);
        var account = (await accounts.GetFromJsonAsync<SupplierAccountDto>(Uri($"/api/payables/suppliers/{supplier.Id}")))!;
        Assert.Equal([bill3.Id, bill2.Id, bill1.Id], account.OpenBills.Select(b => b.Id)); // oldest due first
        Assert.Equal((2950m, 1770m), (account.Owed, account.Overdue));

        // Payments: never above a bill's balance, the amount must equal the split, the Salesperson cannot pay.
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri("/api/supplier-payments"), Pay(supplier.Id, cash, 1500m, (bill3.Id, 1180.01m), (bill2.Id, 319.99m)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri("/api/supplier-payments"), Pay(supplier.Id, cash, 2000m, (bill3.Id, 1180m)))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/supplier-payments"), Pay(supplier.Id, cash, 100m, (bill3.Id, 100m)))).StatusCode);

        // ₹1,500: 1,180 clears bill 3 and 320 goes on bill 2.
        var payment = await PostAsync<SupplierPaymentDto>(accounts, "/api/supplier-payments", Pay(supplier.Id, cash, 1500m, (bill3.Id, 1180m), (bill2.Id, 320m)));
        Assert.StartsWith("SP/", payment.Number, StringComparison.Ordinal);
        Assert.Equal(2, payment.Bills.Count);
        bill3 = await BillAsync(accounts, bill3.Id);
        bill2 = await BillAsync(accounts, bill2.Id);
        Assert.Equal(("Paid", "PartPaid", 270m), (bill3.Status, bill2.Status, bill2.Balance));

        // Paid or cancelled since the box was opened (F.48): the answer names the bill.
        var late = await accounts.PostAsJsonAsync(Uri("/api/supplier-payments"), Pay(supplier.Id, cash, 10m, (bill3.Id, 10m)));
        Assert.Contains($"Bill {bill3.BillNo} is no longer open.", await late.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Equal(1450m, (await accounts.GetFromJsonAsync<PayablesPageDto>(Uri("/api/payables")))!.Totals.Total);

        // A bill with a payment on it cannot be changed or cancelled.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.PutAsJsonAsync(Uri($"/api/supplier-bills/{bill2.Id}"),
            Bill(supplier.Id, "SB-201", Today.AddDays(-70), Today.AddDays(-40), null, 2m, 500m) with { Version = bill2.Version })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.PostAsJsonAsync(Uri($"/api/supplier-bills/{bill2.Id}/cancel"), new CancelSupplierBillRequest("Wrong bill", bill2.Version))).StatusCode);

        // Only the Owner cancels a payment; the bills go back.
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"/api/supplier-payments/{payment.Id}/cancel"), new CancelSupplierPaymentRequest("Entered twice", payment.Version))).StatusCode);
        var cancelled = await PostAsync<SupplierPaymentDto>(owner, $"/api/supplier-payments/{payment.Id}/cancel", new CancelSupplierPaymentRequest("Entered twice", payment.Version));
        Assert.Equal("Cancelled", cancelled.Status);
        Assert.Equal(("Open", "Open", 590m), ((await BillAsync(owner, bill3.Id)).Status, (await BillAsync(owner, bill2.Id)).Status, (await BillAsync(owner, bill2.Id)).Balance));
        Assert.Equal(2950m, (await accounts.GetFromJsonAsync<PayablesPageDto>(Uri("/api/payables")))!.Totals.Total);

        // A bill with nothing paid can be edited and cancelled; its receipt can then be billed again.
        bill1 = await PostAsync<SupplierBillDto>(accounts, $"/api/supplier-bills/{bill1.Id}/cancel", new CancelSupplierBillRequest("Duplicate entry", bill1.Version));
        Assert.Equal("Cancelled", bill1.Status);
        Assert.Equal((false, null, null), await BilledAsync(accounts));
        Assert.Contains(grn.Id, (await accounts.GetFromJsonAsync<SupplierBillOptionsDto>(Uri("/api/supplier-bills/options")))!.Receipts.Select(r => r.Id));
        Assert.Equal(1770m, (await accounts.GetFromJsonAsync<PayablesPageDto>(Uri("/api/payables")))!.Totals.Total);
        var list = (await accounts.GetFromJsonAsync<PagedResult<SupplierBillListItemDto>>(Uri("/api/supplier-bills?status=unpaid")))!;
        Assert.Equal(2, list.Total);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Expenses_use_the_head_list_and_keep_gst_inside_the_amount(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long head;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var item = new MasterItem(company.CompanyId, MasterList.ExpenseHead, "Electricity", null, 1);
            db.MasterItems.Add(item);
            await db.SaveChangesAsync();
            head = item.Id;
        }

        await using var api = await StartApiAsync(provider);
        using var accounts = await SignInAsync(api, company.Accounts);
        using var sales = await SignInAsync(api, company.Salesperson);

        var options = (await accounts.GetFromJsonAsync<ExpenseOptionsDto>(Uri("/api/expenses/options")))!;
        Assert.Equal(head, Assert.Single(options.Heads).Id);
        var cash = options.Modes.Single(m => m.Name == "Cash").Id;

        await ExpectFieldErrorAsync(accounts.PostAsJsonAsync(Uri("/api/expenses"), new SaveExpenseRequest(Today, 999999L, 100m, null, null, null, null, null)), "expenseHeadId");
        await ExpectFieldErrorAsync(accounts.PostAsJsonAsync(Uri("/api/expenses"), new SaveExpenseRequest(Today, head, 100m, 150m, null, null, null, null)), "gstAmount");
        await ExpectFieldErrorAsync(accounts.PostAsJsonAsync(Uri("/api/expenses"), new SaveExpenseRequest(Today.AddDays(1), head, 100m, null, null, null, null, null)), "expenseDate");
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/expenses"))).StatusCode);

        var expense = await PostAsync<ExpenseDto>(accounts, "/api/expenses", new SaveExpenseRequest(Today, head, 5900m, 900m, cash, "TNEB", "October bill", null));
        Assert.Equal(("Electricity", 5900m, 900m), (expense.Head, expense.Amount, expense.GstAmount));
        expense = await SendAsync<ExpenseDto>(accounts, HttpMethod.Put, $"/api/expenses/{expense.Id}", new SaveExpenseRequest(Today, head, 6490m, 990m, cash, "TNEB", "October bill", expense.Version));
        Assert.Equal(6490m, expense.Amount);
        Assert.Equal(1, (await accounts.GetFromJsonAsync<PagedResult<ExpenseListItemDto>>(Uri($"/api/expenses?headId={head}")))!.Total);

        using (var deleted = await accounts.DeleteAsync(Uri($"/api/expenses/{expense.Id}")))
        {
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        }

        Assert.Equal(0, (await accounts.GetFromJsonAsync<PagedResult<ExpenseListItemDto>>(Uri("/api/expenses")))!.Total);
    }

    /// <summary>Task F.45: the answer got lost, so the same payment or expense is sent again: there is one, never two.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_same_supplier_payment_or_expense_sent_again_is_recorded_once(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long head;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            var item = new MasterItem(company.CompanyId, MasterList.ExpenseHead, "Electricity", null, 1);
            db.MasterItems.Add(item);
            await db.SaveChangesAsync();
            head = item.Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var accounts = await SignInAsync(api, company.Accounts);
        using var sales = await SignInAsync(api, company.Salesperson);
        var cash = (await accounts.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/supplier-payments/options")))!.Modes.Single(m => m.Name == "Cash").Id;
        var supplier = await PostAsync<SupplierDto>(owner, "/api/suppliers", new SaveSupplierRequest("Sri Board Traders", null, null, null, null, null, null, null, null, "33", 30, null, true, null));
        var one = await PostAsync<SupplierBillDto>(accounts, "/api/supplier-bills", Bill(supplier.Id, "SB-1", Today, null, null, 10m, 100m)); // ₹1,180
        var two = await PostAsync<SupplierBillDto>(accounts, "/api/supplier-bills", Bill(supplier.Id, "SB-2", Today, null, null, 10m, 100m));

        // A part payment, five times at once and once more; then the full balance, repeated when nothing is owed.
        const string payments = "/api/supplier-payments";
        var part = Pay(supplier.Id, cash, 200m, (one.Id, 200m)) with { ClientKey = Guid.NewGuid() };
        var first = await OnceAsync<SupplierPaymentDto>(payments, part, p => p.Id);
        Assert.Equal(980m, (await BillAsync(accounts, one.Id)).Balance);
        Assert.Contains(first.Number, await RefusedAsync(payments, part with { Allocations = [new(two.Id, 200m)] }), StringComparison.Ordinal);
        Assert.Contains(first.Number, await RefusedAsync(payments, part with { Amount = 300m, Allocations = [new(one.Id, 300m)] }), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri(payments), part)).StatusCode);
        Assert.NotEqual(first.Id, (await PostAsync<SupplierPaymentDto>(owner, payments, part)).Id); // another person's key
        Assert.NotEqual(first.Id, (await PostAsync<SupplierPaymentDto>(accounts, payments, part with { ClientKey = Guid.NewGuid() })).Id);
        var rest = Pay(supplier.Id, cash, 1760m, (one.Id, 580m), (two.Id, 1180m)) with { ClientKey = Guid.NewGuid() };
        var last = await OnceAsync<SupplierPaymentDto>(payments, rest, p => p.Id);
        await PostAsync<SupplierPaymentDto>(owner, $"{payments}/{last.Id}/cancel", new CancelSupplierPaymentRequest("Wrong", last.Version));
        Assert.Contains("cancelled", await RefusedAsync(payments, rest), StringComparison.Ordinal);

        const string expenses = "/api/expenses";
        var bill = new SaveExpenseRequest(Today, head, 5900m, 900m, cash, "TNEB", "October bill", null, Guid.NewGuid());
        var expense = await OnceAsync<ExpenseDto>(expenses, bill, e => e.Id);
        Assert.Equal(1, await CountAsync());
        Assert.Contains("5,900.00", await RefusedAsync(expenses, bill with { Amount = 6000m }), StringComparison.Ordinal);
        await RefusedAsync(expenses, bill with { PaidTo = "Someone else" });
        await PostAsync<ExpenseDto>(owner, expenses, bill);
        await PostAsync<ExpenseDto>(accounts, expenses, bill with { ClientKey = Guid.NewGuid() });
        Assert.Equal(3, await CountAsync());

        // Deleted since: the repeat does not bring it back.
        (await accounts.DeleteAsync(Uri($"{expenses}/{expense.Id}"))).EnsureSuccessStatusCode();
        Assert.Contains("deleted", await RefusedAsync(expenses, bill), StringComparison.Ordinal);
        Assert.Equal(2, await CountAsync());

        async Task<int> CountAsync() => (await accounts.GetFromJsonAsync<PagedResult<ExpenseListItemDto>>(Uri(expenses)))!.Total;

        async Task<T> OnceAsync<T>(string path, object request, Func<T, long> id)
        {
            var answers = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => PostAsync<T>(accounts, path, request)));
            Assert.Single(answers.Append(await PostAsync<T>(accounts, path, request)).Select(id).Distinct());
            return answers[0];
        }

        async Task<string> RefusedAsync(string path, object request)
        {
            using var response = await accounts.PostAsync(Uri(path), JsonContent.Create(request, request.GetType()));
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == HttpStatusCode.UnprocessableEntity, body);
            return body;
        }
    }

    /// <summary>Task H.1: one goods receipt gives one bill, also when two people save at the same moment, or move another bill onto it.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_goods_receipt_is_billed_once_when_saved_twice_at_once(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long board, nos;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            board = items.Single(m => m.List == MasterList.MaterialCategory && m.Name == "Board").Id;
            nos = items.Single(m => m.List == MasterList.Unit && m.Name == "Nos").Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var accounts = await SignInAsync(api, company.Accounts);
        const string bills = "/api/supplier-bills";
        var mdf = await PostAsync<MaterialDto>(owner, "/api/materials", new SaveMaterialRequest("MDF-18", "MDF board 18 mm", board, nos, null, null, null, null, true, null, null, null, null));
        Task<SupplierDto> SupplierAsync(string name) => PostAsync<SupplierDto>(owner, "/api/suppliers", new SaveSupplierRequest(name, null, null, null, null, null, null, null, null, "33", 30, null, true, null));
        var supplier = await SupplierAsync("Sri Board Traders");
        var other = await SupplierAsync("Kovai Boards");
        async Task<long> ReceiptAsync()
        {
            var grn = await PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts", new SaveGoodsReceiptRequest(null, supplier.Id, null, null, null, null, [new(mdf.Id, null, 10m, 10m, 100m, null)], null));
            return (await PostAsync<GoodsReceiptDto>(owner, $"/api/goods-receipts/{grn.Id}/post", new GoodsReceiptActionRequest(grn.Version))).Id;
        }

        Task HoldAsync(AppDbContext db) => db.Suppliers.IgnoreQueryFilters().Where(x => x.Id == supplier.Id).ExecuteUpdateAsync(x => x.SetProperty(r => r.Version, r => r.Version));
        async Task<int> LiveBillsAsync(long grnId)
        {
            await using var db = await databases.CreateContextAsync(provider);
            return await db.SupplierBills.IgnoreQueryFilters().CountAsync(b => b.GoodsReceiptId == grnId);
        }

        // Two new bills of one receipt.
        var first = await ReceiptAsync();
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], await databases.AtOnceAsync(provider, HoldAsync,
            () => owner.PostAsJsonAsync(Uri(bills), Bill(supplier.Id, "A-1", Today, null, first, 10m, 100m)),
            () => accounts.PostAsJsonAsync(Uri(bills), Bill(supplier.Id, "A-2", Today, null, first, 10m, 100m))));
        Assert.Equal(1, await LiveBillsAsync(first));

        // Two saved bills, one of them of another supplier, moved onto one receipt.
        var second = await ReceiptAsync();
        var mine = await PostAsync<SupplierBillDto>(owner, bills, Bill(supplier.Id, "B-1", Today, null, null, 10m, 100m));
        var moved = await PostAsync<SupplierBillDto>(owner, bills, Bill(other.Id, "B-2", Today, null, null, 10m, 100m));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], await databases.AtOnceAsync(provider, HoldAsync,
            () => owner.PutAsJsonAsync(Uri($"{bills}/{mine.Id}"), Bill(supplier.Id, "B-1", Today, null, second, 10m, 100m) with { Version = mine.Version }),
            () => accounts.PutAsJsonAsync(Uri($"{bills}/{moved.Id}"), Bill(supplier.Id, "B-2", Today, null, second, 10m, 100m) with { Version = moved.Version })));
        Assert.Equal(1, await LiveBillsAsync(second));

        // The same bill number typed by two people.
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await databases.AtOnceAsync(provider, HoldAsync,
            () => owner.PostAsJsonAsync(Uri(bills), Bill(supplier.Id, "C-1", Today, null, null, 1m, 100m)),
            () => accounts.PostAsJsonAsync(Uri(bills), Bill(supplier.Id, "c-1", Today, null, null, 1m, 100m))));
    }

    private static SaveSupplierBillRequest Bill(long supplierId, string no, DateOnly date, DateOnly? due, long? grnId, decimal qty, decimal rate) =>
        new(supplierId, no, date, due, grnId, null, [new SaveSupplierBillLineRequest("MDF board 18 mm", "4421", qty, rate, 18m)], null);

    private static PaySupplierRequest Pay(long supplierId, long mode, decimal amount, params (long BillId, decimal Amount)[] split) =>
        new(supplierId, Today, mode, null, null, amount, [.. split.Select(s => new BillAllocationRequest(s.BillId, s.Amount))]);

    private static Task<SupplierBillDto> BillAsync(HttpClient client, long id) => client.GetFromJsonAsync<SupplierBillDto>(Uri($"/api/supplier-bills/{id}"))!;

    private static Task<T> PostAsync<T>(HttpClient client, string path, object body) => SendAsync<T>(client, HttpMethod.Post, path, body);

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object body)
    {
        using var request = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(request);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, body);
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys, StringComparer.OrdinalIgnoreCase);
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
