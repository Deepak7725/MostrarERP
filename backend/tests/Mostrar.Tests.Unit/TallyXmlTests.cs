using System.Globalization;
using System.Xml.Linq;
using Mostrar.Application.Errors;
using Mostrar.Application.Sales;

namespace Mostrar.Tests.Unit;

public class TallyXmlTests
{
    private static readonly TallyExportRequest Names = new(new(2026, 11, 1), new(2026, 11, 30), "Sales", "Output CGST", "Output SGST", "Output IGST", "Round Off", "Cash");

    private static decimal Sum(XElement voucher) =>
        voucher.Elements("ALLLEDGERENTRIES.LIST").Sum(e => decimal.Parse(e.Element("AMOUNT")!.Value, CultureInfo.InvariantCulture));

    [Fact]
    public void Vouchers_balance_and_debits_are_negative()
    {
        var sale = TallyXml.Sale("Sales", new(2026, 11, 5), "INV/0001", "A & B <Jewels>", "n", 1000m, 90m, 90m, 0m, 0.40m, 1180.40m, Names);
        var note = TallyXml.Sale("Credit Note", new(2026, 11, 6), "CN/0001", "A & B <Jewels>", "n", 100m, 0m, 0m, 18m, -0.20m, 117.80m, Names);
        var receipt = TallyXml.Receipt(new(2026, 11, 7), "RC/0001", "A & B <Jewels>", "n", "Cash", 500m);

        var bytes = TallyXml.Build([sale, note, receipt], ["A & B <Jewels>"]);
        var doc = XDocument.Parse(System.Text.Encoding.UTF8.GetString(bytes));
        var vouchers = doc.Descendants("VOUCHER").ToList();

        Assert.Equal(["Sales", "Credit Note", "Receipt"], vouchers.Select(v => (string)v.Attribute("VCHTYPE")!));
        Assert.All(vouchers, v => Assert.Equal(0m, Sum(v)));
        Assert.Equal("20261105", vouchers[0].Element("DATE")!.Value);
        var party = vouchers[0].Elements("ALLLEDGERENTRIES.LIST").First();
        Assert.Equal("-1180.40", party.Element("AMOUNT")!.Value);
        Assert.Equal("Yes", party.Element("ISDEEMEDPOSITIVE")!.Value);
        Assert.Equal("A & B <Jewels>", vouchers[0].Element("PARTYLEDGERNAME")!.Value);
        Assert.DoesNotContain(vouchers[0].Elements("ALLLEDGERENTRIES.LIST"), e => e.Element("LEDGERNAME")!.Value == "Output IGST"); // zero lines left out
        Assert.Single(doc.Descendants("LEDGER"));
    }

    [Fact]
    public void Customers_of_the_same_name_or_a_ledger_name_get_their_code()
    {
        var names = TallyXml.PartyLedgers([(3, "C3", "ABC"), (1, "C1", "ABC"), (2, "C2", " abc "), (4, "C4", "cash"), (5, "C5", "HDFC Bank"), (6, "C6", "Ruby"), (7, "C7", "ABC (C3)")], [" Cash", "HDFC Bank"]);
        Assert.Equal(["ABC", "abc (C2)", "ABC (C3)", "cash (C4)", "HDFC Bank (C5)", "Ruby", "ABC (C3) (C7)"], names.OrderBy(n => n.Key).Select(n => n.Value));
    }

    [Fact]
    public void Dates_and_names_are_checked()
    {
        Assert.Throws<InputValidationException>(() => TallyXml.Check(Names with { To = new(2026, 10, 1) }));
        Assert.Throws<InputValidationException>(() => TallyXml.Check(Names with { To = new(2028, 1, 1) }));
        Assert.Throws<InputValidationException>(() => TallyXml.Check(Names with { SalesLedger = " " }));
        TallyXml.Check(Names);
    }
}
