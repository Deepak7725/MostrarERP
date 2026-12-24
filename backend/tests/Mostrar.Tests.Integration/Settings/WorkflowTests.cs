using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Mostrar.Application.Auth;
using Mostrar.Application.Settings;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Settings;

/// <summary>
/// Task 0.11 "Done when": production stages can be reordered; the advance % and quote validity are saved; message texts
/// with placeholders are saved. Also status names, print options and alert rules. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class WorkflowTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Workflow_rules_start_with_the_defaults_and_are_saved(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        // A company made before task 0.11 gets the starting values the first time the page opens.
        var rules = (await owner.GetFromJsonAsync<WorkflowRulesDto>(Uri("/api/settings/workflow/rules")))!;
        Assert.Equal(15, rules.QuoteValidityDays);
        Assert.Equal(10, rules.MaxAttachmentMb);
        Assert.Equal(0m, rules.AdvancePercent);
        Assert.False(rules.AllowNegativeStock);
        Assert.True(rules.FollowUpRequired);

        var saved = await PutAsync<WorkflowRulesDto>(owner, "/api/settings/workflow/rules", new SaveWorkflowRulesRequest(30, 50m, true, false, 20, rules.Version));
        Assert.Equal(30, saved.QuoteValidityDays);
        Assert.Equal(50m, saved.AdvancePercent);
        Assert.Equal(20, saved.MaxAttachmentMb);
        var again = (await owner.GetFromJsonAsync<WorkflowRulesDto>(Uri("/api/settings/workflow/rules")))!;
        Assert.Equal((30, 50m, true, false), (again.QuoteValidityDays, again.AdvancePercent, again.AllowNegativeStock, again.FollowUpRequired));

        Assert.Equal(HttpStatusCode.Conflict,
            (await owner.PutAsJsonAsync(Uri("/api/settings/workflow/rules"), new SaveWorkflowRulesRequest(10, 0m, false, true, 10, rules.Version))).StatusCode);
        using (var bad = await owner.PutAsJsonAsync(Uri("/api/settings/workflow/rules"), new SaveWorkflowRulesRequest(0, 101m, false, true, 0, again.Version)))
        {
            var errors = (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors;
            Assert.Contains("quoteValidityDays", errors.Keys);
            Assert.Contains("advancePercent", errors.Keys);
            Assert.Contains("maxAttachmentMb", errors.Keys);
        }

        // Only roles with the Workflow right reach these pages.
        using var sales = await SignInAsync(api, company.Salesperson);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/workflow/rules"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/templates/messages"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/notifications"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Production_stages_are_added_edited_reordered_and_deleted(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var cutting = await PostAsync<ProductionStageDto>(owner, "/api/settings/workflow/stages", new SaveProductionStageRequest("Cutting", 2m, true, null));
        var assembly = await PostAsync<ProductionStageDto>(owner, "/api/settings/workflow/stages", new SaveProductionStageRequest("Assembly", 1.5m, true, null));
        var qc = await PostAsync<ProductionStageDto>(owner, "/api/settings/workflow/stages", new SaveProductionStageRequest("QC", 0.5m, true, null));
        Assert.Equal(["Cutting", "Assembly", "QC"], (await StagesAsync(owner)).Select(s => s.Name));

        // Half-day steps only; names unique (any case).
        using (var bad = await owner.PostAsJsonAsync(Uri("/api/settings/workflow/stages"), new SaveProductionStageRequest("Wrapping", 1.25m, true, null)))
        {
            Assert.Contains("standardDays", (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        using (var twice = await owner.PostAsJsonAsync(Uri("/api/settings/workflow/stages"), new SaveProductionStageRequest("qc", 1m, true, null)))
        {
            Assert.Contains("name", (await twice.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        // Reorder with up/down: QC up, then Cutting down.
        var moved = await PostAsync<List<ProductionStageDto>>(owner, $"/api/settings/workflow/stages/{qc.Id}/move", new MoveProductionStageRequest("up"));
        Assert.Equal(["Cutting", "QC", "Assembly"], moved.Select(s => s.Name));
        moved = await PostAsync<List<ProductionStageDto>>(owner, $"/api/settings/workflow/stages/{cutting.Id}/move", new MoveProductionStageRequest("down"));
        Assert.Equal(["QC", "Cutting", "Assembly"], moved.Select(s => s.Name));
        Assert.Equal([1, 2, 3], moved.Select(s => s.SortOrder));
        Assert.Equal(["QC", "Cutting", "Assembly"], (await StagesAsync(owner)).Select(s => s.Name));

        // Rename and switch off; the last stage that is on must stay on.
        var current = (await StagesAsync(owner)).ToDictionary(s => s.Name);
        var edited = await PutAsync<ProductionStageDto>(owner, $"/api/settings/workflow/stages/{cutting.Id}",
            new SaveProductionStageRequest("Cutting / CNC", 2.5m, false, current["Cutting"].Version));
        Assert.Equal(("Cutting / CNC", 2.5m, false), (edited.Name, edited.StandardDays, edited.IsActive));
        await PutAsync<ProductionStageDto>(owner, $"/api/settings/workflow/stages/{qc.Id}", new SaveProductionStageRequest("QC", 0.5m, false, current["QC"].Version));
        var lastOn = (await StagesAsync(owner)).Single(s => s.Id == assembly.Id);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await owner.PutAsJsonAsync(Uri($"/api/settings/workflow/stages/{assembly.Id}"), new SaveProductionStageRequest("Assembly", 1.5m, false, lastOn.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/settings/workflow/stages/{assembly.Id}"))).StatusCode);

        // An unused stage can be deleted, and the name can be used again.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/settings/workflow/stages/{qc.Id}"))).StatusCode);
        Assert.Equal(["Cutting / CNC", "Assembly"], (await StagesAsync(owner)).Select(s => s.Name));
        await PostAsync<ProductionStageDto>(owner, "/api/settings/workflow/stages", new SaveProductionStageRequest("QC", 1m, true, null));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Status_names_can_be_renamed_and_reset(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var records = (await owner.GetFromJsonAsync<List<StatusRecordDto>>(Uri("/api/settings/workflow/statuses")))!;
        Assert.Equal(10, records.Count); // Challan and Installation joined in task 5.1
        var order = records.Single(r => r.Key == "SalesOrder");
        Assert.Equal(8, order.Statuses.Count);
        Assert.All(order.Statuses, s => Assert.Null(s.CustomName));

        var saved = await PutAsync<StatusRecordDto>(owner, "/api/settings/workflow/statuses/salesorder",
            new SaveStatusNamesRequest([new("Ready", "Ready to dispatch"), new("Closed", "  ")]));
        Assert.Equal("Ready to dispatch", saved.Statuses.Single(s => s.Key == "Ready").CustomName);

        // A name already used by another status of the same record is refused beside its field.
        using (var clash = await owner.PutAsJsonAsync(Uri("/api/settings/workflow/statuses/SalesOrder"), new SaveStatusNamesRequest([new("Installed", "ready to DISPATCH")])))
        {
            Assert.Contains("names[0].customName", (await clash.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        Assert.Equal(HttpStatusCode.BadRequest,
            (await owner.PutAsJsonAsync(Uri("/api/settings/workflow/statuses/SalesOrder"), new SaveStatusNamesRequest([new("Nothing", "X")]))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await owner.PutAsJsonAsync(Uri("/api/settings/workflow/statuses/Truck"), new SaveStatusNamesRequest([]))).StatusCode);

        // Blank = back to the standard name; renaming again after a reset works (soft-deleted rows do not block it).
        saved = await PutAsync<StatusRecordDto>(owner, "/api/settings/workflow/statuses/SalesOrder", new SaveStatusNamesRequest([new("Ready", null)]));
        Assert.Null(saved.Statuses.Single(s => s.Key == "Ready").CustomName);
        saved = await PutAsync<StatusRecordDto>(owner, "/api/settings/workflow/statuses/SalesOrder", new SaveStatusNamesRequest([new("Ready", "Packed and ready")]));
        records = (await owner.GetFromJsonAsync<List<StatusRecordDto>>(Uri("/api/settings/workflow/statuses")))!;
        Assert.Equal("Packed and ready", records.Single(r => r.Key == "SalesOrder").Statuses.Single(s => s.Key == "Ready").CustomName);
        Assert.Null(records.Single(r => r.Key == "Lead").Statuses.Single(s => s.Key == "Won").CustomName);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Print_options_and_message_texts_with_placeholders_are_saved(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        // A row kept from before task F.51 (the sales order layout, number 2) is ignored.
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            db.PrintLayouts.Add(new PrintLayout(company.CompanyId, (PrintDocument)2));
            await db.SaveChangesAsync();
        }

        var layouts = (await owner.GetFromJsonAsync<List<PrintLayoutDto>>(Uri("/api/settings/templates/print")))!;
        Assert.Equal(["Quotation", "TaxInvoice", "DeliveryChallan", "Receipt", "CreditNote", "PurchaseOrder", "JobCard"], layouts.Select(l => l.Document));
        Assert.Equal(["logo", "signature", "bankDetails", "terms"], layouts[0].Uses);
        Assert.Equal(["signature", "bankDetails"], layouts[1].Uses);
        Assert.Equal(["signature"], layouts[3].Uses); // a receipt always has its logo on the left
        Assert.Empty(layouts[^1].Uses);
        Assert.Equal(HttpStatusCode.NotFound,
            (await owner.PutAsJsonAsync(Uri("/api/settings/templates/print/SalesOrder"), new SavePrintLayoutRequest("Left", true, true, null, null, 1))).StatusCode);
        var quotation = layouts.Single(l => l.Document == "Quotation");
        Assert.Contains("10 to 15 working days", quotation.Terms, StringComparison.Ordinal);
        Assert.DoesNotContain("advance", quotation.Terms, StringComparison.OrdinalIgnoreCase);
        Assert.False(layouts.Single(l => l.Document == "JobCard").ShowSignature);

        var saved = await PutAsync<PrintLayoutDto>(owner, "/api/settings/templates/print/TaxInvoice",
            new SavePrintLayoutRequest("Centre", true, false, "Goods once sold\r\nwill not be taken back.", "Thank you", layouts.Single(l => l.Document == "TaxInvoice").Version));
        Assert.Equal(("Centre", false, "Goods once sold\nwill not be taken back."), (saved.Logo, saved.ShowBankDetails, saved.Terms));
        Assert.Equal(HttpStatusCode.BadRequest,
            (await owner.PutAsJsonAsync(Uri("/api/settings/templates/print/TaxInvoice"), new SavePrintLayoutRequest("Top", true, true, null, null, saved.Version))).StatusCode);

        var messages = (await owner.GetFromJsonAsync<List<MessageTemplateDto>>(Uri("/api/settings/templates/messages")))!;
        Assert.Equal(["QuotationSent", "Dispatch", "PaymentReminder"], messages.Select(m => m.Kind));
        Assert.Equal([true, false, false], messages.Select(m => m.UsesEmail));
        var sent = messages[0];
        Assert.Contains("{ValidUntil}", sent.Placeholders);
        Assert.Contains("{CustomerName}", sent.WhatsAppText, StringComparison.Ordinal);

        var text = "Hi {CustomerName}, quotation {DocNo} for {Amount}: {Link}";
        var savedMessage = await PutAsync<MessageTemplateDto>(owner, "/api/settings/templates/messages/QuotationSent",
            new SaveMessageTemplateRequest(text, "Quote {DocNo}", "Dear {CustomerName},\n{Link}", sent.Version));
        Assert.Equal(text, savedMessage.WhatsAppText);
        Assert.Equal(text, (await owner.GetFromJsonAsync<List<MessageTemplateDto>>(Uri("/api/settings/templates/messages")))![0].WhatsAppText);

        // A blank the message does not know is refused beside its field ({DueDate} belongs to the payment reminder).
        using (var bad = await owner.PutAsJsonAsync(Uri("/api/settings/templates/messages/QuotationSent"),
            new SaveMessageTemplateRequest("Hi {Custmer}", "Quote", "Due {DueDate}", savedMessage.Version)))
        {
            var errors = (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors;
            Assert.Contains("whatsAppText", errors.Keys);
        }

        using (var bad = await owner.PutAsJsonAsync(Uri("/api/settings/templates/messages/QuotationSent"),
            new SaveMessageTemplateRequest("Hi", "Quote", "Due {DueDate}", savedMessage.Version)))
        {
            Assert.Contains("emailBody", (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        await PutAsync<MessageTemplateDto>(owner, "/api/settings/templates/messages/PaymentReminder",
            new SaveMessageTemplateRequest("Due {DueDate}", "Reminder", "Due {DueDate}", messages[2].Version));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Alert_rules_start_on_and_keep_their_recipients(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var settings = (await owner.GetFromJsonAsync<NotificationSettingsDto>(Uri("/api/settings/notifications")))!;
        Assert.Equal(7, settings.Alerts.Count);
        Assert.All(settings.Alerts, a => Assert.True(a.IsOn));
        var ownerRole = settings.Roles.Single(r => r.Name == Role.Owner).Id;
        var accountsRole = settings.Roles.Single(r => r.Name == Role.Accounts).Id;

        var byKind = settings.Alerts.ToDictionary(a => a.Kind);
        Assert.Equal(2, byKind["QuoteExpiring"].Days);
        Assert.Equal(3, byKind["DesignWaiting"].Days);
        Assert.Equal(3, byKind["DeliveryAtRisk"].Days);
        Assert.Equal(1, byKind["PaymentOverdue"].Days);
        Assert.Null(byKind["JobLate"].Days);
        Assert.True(byKind["FollowUpDue"].NotifyResponsible);
        Assert.Equal([accountsRole], byKind["PaymentOverdue"].RoleIds);
        Assert.Equal([ownerRole], byKind["LowStock"].RoleIds);
        Assert.False(byKind["LowStock"].CanNotifyResponsible);
        Assert.Contains(settings.Users, u => u.Id == company.Accounts.Id);
        Assert.DoesNotContain(settings.Users, u => u.Id == company.SuperAdmin.Id);

        // Change days and recipients (a role and a named user).
        var overdue = byKind["PaymentOverdue"];
        var saved = await PutAsync<AlertRuleDto>(owner, "/api/settings/notifications/PaymentOverdue",
            new SaveAlertRuleRequest(true, false, 5, [ownerRole], [company.Accounts.Id], overdue.Version));
        Assert.Equal((5, false), (saved.Days, saved.NotifyResponsible));
        var reread = (await owner.GetFromJsonAsync<NotificationSettingsDto>(Uri("/api/settings/notifications")))!.Alerts.Single(a => a.Kind == "PaymentOverdue");
        Assert.Equal([ownerRole], reread.RoleIds);
        Assert.Equal([company.Accounts.Id], reread.UserIds);

        // On with nobody to receive it is refused; off with nobody is fine. Unknown roles are refused.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PutAsJsonAsync(Uri("/api/settings/notifications/PaymentOverdue"),
            new SaveAlertRuleRequest(true, false, 5, [], [], reread.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync(Uri("/api/settings/notifications/PaymentOverdue"),
            new SaveAlertRuleRequest(true, false, 5, [999999], [], reread.Version))).StatusCode);
        var off = await PutAsync<AlertRuleDto>(owner, "/api/settings/notifications/PaymentOverdue",
            new SaveAlertRuleRequest(false, false, 5, [], [], reread.Version));
        Assert.False(off.IsOn);
        Assert.Empty((await owner.GetFromJsonAsync<NotificationSettingsDto>(Uri("/api/settings/notifications")))!.Alerts.Single(a => a.Kind == "PaymentOverdue").RoleIds);

        // Stock alerts have no person responsible; days are ignored for alerts without timing.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PutAsJsonAsync(Uri("/api/settings/notifications/LowStock"),
            new SaveAlertRuleRequest(true, true, null, [], [], byKind["LowStock"].Version))).StatusCode);
        var jobLate = await PutAsync<AlertRuleDto>(owner, "/api/settings/notifications/joblate",
            new SaveAlertRuleRequest(true, false, 7, [ownerRole], [], byKind["JobLate"].Version));
        Assert.Null(jobLate.Days);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.PutAsJsonAsync(Uri("/api/settings/notifications/Rain"),
            new SaveAlertRuleRequest(false, false, null, [], [], 1))).StatusCode);
    }

    private static async Task<List<ProductionStageDto>> StagesAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<ProductionStageDto>>(Uri("/api/settings/workflow/stages")))!;

    private static async Task<T> PostAsync<T>(HttpClient client, string path, object request)
    {
        using var response = await client.PostAsJsonAsync(Uri(path), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task<T> PutAsync<T>(HttpClient client, string path, object request)
    {
        using var response = await client.PutAsJsonAsync(Uri(path), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>())!;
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
