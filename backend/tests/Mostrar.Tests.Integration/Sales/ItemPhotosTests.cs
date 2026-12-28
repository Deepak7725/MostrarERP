using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Inventory;
using Mostrar.Application.Production;
using Mostrar.Application.Purchase;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>Task J.8: every PDF that lists items shows the item's photo; the design sheet is checked with the other printed sheets.</summary>
[Collection(DatabasesGroup.Name)]
public class ItemPhotosTests(DatabasesFixture databases) : MoneyTests(databases)
{
    private const string Jpeg = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAABP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AI//Z";

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Every_pdf_that_lists_items_shows_their_photos(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        long category;
        await using (var db = await Databases.CreateContextAsync(provider))
        {
            category = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == s.Company.CompanyId && m.List == MasterList.ProductCategory).Select(m => m.Id).FirstAsync();
        }

        var bust = await SendAsync<ProductDto>(s.Owner, "/api/products", new SaveProductRequest("BUST-1", "Necklace bust with a long name", category, null, s.Nos, s.Hsn, s.Gst, null, null, null, true,
            [new SaveVariantRequest(null, "Standard", 200, 120, 300, 3200m, null, true)], null));
        var customer = (await OrderAsync(s)).CustomerId;
        var quote = await SendAsync<QuotationDto>(s.Owner, "/api/quotations", new SaveQuotationRequest(customer, null, null, Today.AddDays(15), "33", null, "Terms", null,
            [new SaveQuotationLineRequest(bust.Variants[0].Id, null, null, null, 4m, null, null, 0m, null, null), new SaveQuotationLineRequest(null, "Counter set", null, null, 1m, s.Nos, 10000m, 0m, s.Gst, s.Hsn)],
            [new SaveQuotationChargeRequest("Transport", 500m, s.Gst, s.Hsn)], null));
        var order = await ConvertAsync(s, quote, 0m);
        var card = await SendAsync<JobCardDto>(s.Owner, "/api/job-cards", new CreateJobCardRequest(order.Id, "Busts", Today.AddDays(10), null,
            [new(order.Lines[0].Description, null, 4, null, null, null, order.Lines[0].Id), new("Typed part", null, 1, null, null, null)]));
        card = await PackAsync(s.Owner, card);
        var challan = await SendAsync<ChallanDto>(s.Owner, "/api/challans", new SaveChallanRequest(order.Id, Today, null, [card.Id], ["Busts"], null, null, null, null, null));
        var invoice = await RaiseAsync(s.Owner, order.Id);
        var note = await CreditAsync(s.Owner, invoice, 1m, again: false);

        var board = await SendAsync<MaterialDto>(s.Owner, "/api/materials", new SaveMaterialRequest("MDF-18", "MDF board 18 mm", s.Category, s.Nos, null, null, null, null, true, null, null, null, null));
        var supplier = await SendAsync<SupplierDto>(s.Owner, "/api/suppliers", new SaveSupplierRequest("Sri Board Traders", null, null, null, null, null, null, null, null, "33", 30, null, true, null));
        var po = await SendAsync<PurchaseOrderDto>(s.Owner, "/api/purchase-orders", new SavePurchaseOrderRequest(supplier.Id, null, null, null, [new SavePurchaseOrderLineRequest(board.Id, 10m, 100m, s.Gst)], null));

        (string Name, string Path)[] prints =
        [
            ("quotation", $"/api/quotations/{quote.Id}/pdf"), ("job-card", $"/api/job-cards/{card.Id}/pdf"), ("challan", $"/api/challans/{challan.Id}/pdf"),
            ("invoice", $"/api/invoices/{invoice.Id}/pdf"), ("credit-note", $"/api/credit-notes/{note.Id}/pdf"), ("purchase-order", $"/api/purchase-orders/{po.Id}/pdf"),
        ];
        async Task<int[]> PicturesAsync(bool keep = false)
        {
            List<int> counts = [];
            foreach (var (name, path) in prints)
            {
                var pdf = await s.Owner.GetByteArrayAsync(Uri(path));
                if (keep && Environment.GetEnvironmentVariable("MOSTRAR_SHEETS_DIR") is { } folder)
                {
                    await File.WriteAllBytesAsync(Path.Combine(folder, $"{provider}-photo-{name}.pdf"), pdf);
                }

                counts.Add(System.Text.RegularExpressions.Regex.Count(System.Text.Encoding.Latin1.GetString(pdf), @"/Subtype\s*/Image"));
            }

            return [.. counts];
        }

        async Task<AttachmentDto[]> UploadAsync(byte[] content)
        {
            List<AttachmentDto> added = [];
            foreach (var record in new[] { $"product/{bust.Id}", $"material/{board.Id}" })
            {
                using var form = new MultipartFormDataContent();
                form.Add(new ByteArrayContent(content), "file", "photo.jpg");
                using var response = await s.Owner.PostAsync(Uri($"/api/records/{record}/attachments"), form);
                Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
                added.Add((await response.Content.ReadFromJsonAsync<AttachmentDto>())!);
            }

            return [.. added];
        }

        async Task DeleteAsync(AttachmentDto[] files)
        {
            foreach (var file in files)
            {
                using var response = await s.Owner.DeleteAsync(Uri($"/api/attachments/{file.Id}"));
                Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
            }
        }

        var before = await PicturesAsync();

        // A damaged photo (JPEG head only): every PDF still prints, without a picture.
        var damaged = await UploadAsync([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 0x4A, 0x46, 0x49, 0x46, 0, 1]);
        Assert.Equal(before, await PicturesAsync());
        await DeleteAsync(damaged);

        // One picture more on each: the typed line, the typed part and the transport have none.
        var photos = await UploadAsync(Convert.FromBase64String(Jpeg));
        Assert.Equal(before.Select(n => n + 1), await PicturesAsync(keep: true));

        // A card made before the order line was kept: the part still has the order item's name, so its photo prints; a renamed one has none.
        await using (var db = await Databases.CreateContextAsync(provider))
        {
            await db.JobCardComponents.IgnoreQueryFilters().Where(c => c.JobCardId == card.Id).ExecuteUpdateAsync(x => x.SetProperty(c => c.SalesOrderLineId, (long?)null));
            Assert.Equal(before.Select(n => n + 1), await PicturesAsync());
            await db.JobCardComponents.IgnoreQueryFilters().Where(c => c.JobCardId == card.Id && c.SortOrder == 0).ExecuteUpdateAsync(x => x.SetProperty(c => c.Name, "Bust"));
        }

        Assert.Equal(before.Select((n, i) => i is 1 or 2 ? n : n + 1), await PicturesAsync()); // 1 = job card, 2 = challan

        // A deleted photo is gone from the PDFs too.
        await DeleteAsync(photos);
        Assert.Equal(before, await PicturesAsync());
    }
}
