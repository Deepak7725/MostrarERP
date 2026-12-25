using System.Globalization;
using System.Text;
using System.Xml;
using Mostrar.Application.Errors;

namespace Mostrar.Application.Sales;

// Export for Tally (task 4.5, spec §10). Decided 29 Nov 2026 with the owner (all the recommended answers): Tally XML (vouchers
// import) of raised/part paid/paid invoices (Sales), valid receipts (Receipt) and issued credit notes (Credit Note) in a date
// range; ledger-only vouchers (no stock items); ledger names typed on the dialog. Nothing is marked as exported.

/// <summary>The date range and the ledger names the accountant's Tally uses.</summary>
public sealed record TallyExportRequest(
    DateOnly From,
    DateOnly To,
    string SalesLedger,
    string CgstLedger,
    string SgstLedger,
    string IgstLedger,
    string RoundOffLedger,
    string CashLedger);

/// <summary>
/// One voucher. <see cref="Entries"/> carry the amount as credit (+) or debit (−); they add up to 0.
/// <see cref="Type"/> is the Tally voucher type: Sales, Receipt, Credit Note or Payment.
/// </summary>
public sealed record TallyVoucher(string Type, DateOnly Date, string Number, string Party, string Narration, IReadOnlyList<TallyEntry> Entries);

public sealed record TallyEntry(string Ledger, decimal Amount);

public sealed record TallyFile(string FileName, byte[] Content)
{
    public const string ContentType = "application/xml";
}

public interface ITallyExportService
{
    Task<TallyFile> ExportAsync(TallyExportRequest request, CancellationToken cancellationToken);
}

public static class TallyXml
{
    public const int MaxDays = 366;

    public static void Check(TallyExportRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.To < request.From)
        {
            throw new InputValidationException("to", "The end date cannot be before the start date.");
        }

        if (request.To.DayNumber - request.From.DayNumber >= MaxDays)
        {
            throw new InputValidationException("to", "Choose up to one year at a time.");
        }

        foreach (var (field, value) in new[]
        {
            ("salesLedger", request.SalesLedger), ("cgstLedger", request.CgstLedger), ("sgstLedger", request.SgstLedger),
            ("igstLedger", request.IgstLedger), ("roundOffLedger", request.RoundOffLedger), ("cashLedger", request.CashLedger),
        })
        {
            if (string.IsNullOrWhiteSpace(value) || value.Trim().Length > 100)
            {
                throw new InputValidationException(field, "Enter the ledger name (up to 100 letters).");
            }
        }
    }

    /// <summary>
    /// One ledger name for each customer (task J.3): the oldest keeps the plain name; a name already taken, by another customer or by one
    /// of the <paramref name="otherLedgers"/>, gets the customer's code. Give it ALL customers, so a name does not depend on the dates.
    /// </summary>
    // shortcut: renaming a customer can change a ledger name; store the ledger name when that happens
    public static Dictionary<long, string> PartyLedgers(IEnumerable<(long Id, string Code, string Name)> customers, IEnumerable<string> otherLedgers)
    {
        var taken = otherLedgers.Select(l => l.Trim()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return customers.OrderBy(c => c.Id).ToDictionary(c => c.Id, c =>
        {
            var name = c.Name.Trim();
            if (!taken.Add(name))
            {
                name = $"{name} ({c.Code})";
                taken.Add(name);
            }

            return name;
        });
    }

    /// <summary>Tally "Import Data" file: the customers' ledgers (so the import does not stop on a new name) and the vouchers.</summary>
    public static byte[] Build(IReadOnlyList<TallyVoucher> vouchers, IReadOnlyCollection<string> partyLedgers)
    {
        ArgumentNullException.ThrowIfNull(vouchers);
        ArgumentNullException.ThrowIfNull(partyLedgers);
        using var stream = new MemoryStream();
        using (var w = XmlWriter.Create(stream, new XmlWriterSettings { Encoding = new UTF8Encoding(false), Indent = true }))
        {
            w.WriteStartElement("ENVELOPE");
            w.WriteStartElement("HEADER");
            w.WriteElementString("TALLYREQUEST", "Import Data");
            w.WriteEndElement();
            w.WriteStartElement("BODY");
            w.WriteStartElement("IMPORTDATA");
            w.WriteStartElement("REQUESTDESC");
            w.WriteElementString("REPORTNAME", "All Masters");
            w.WriteEndElement();
            w.WriteStartElement("REQUESTDATA");
            foreach (var name in partyLedgers.Order(StringComparer.OrdinalIgnoreCase))
            {
                w.WriteStartElement("TALLYMESSAGE");
                w.WriteAttributeString("xmlns", "UDF", null, "TallyUDF");
                w.WriteStartElement("LEDGER");
                w.WriteAttributeString("NAME", name);
                w.WriteAttributeString("ACTION", "Create");
                w.WriteElementString("PARENT", "Sundry Debtors");
                w.WriteEndElement();
                w.WriteEndElement();
            }

            foreach (var v in vouchers)
            {
                WriteVoucher(w, v);
            }

            w.WriteEndElement(); // REQUESTDATA
            w.WriteEndElement(); // IMPORTDATA
            w.WriteEndElement(); // BODY
            w.WriteEndElement(); // ENVELOPE
        }

        return stream.ToArray();
    }

    private static void WriteVoucher(XmlWriter w, TallyVoucher v)
    {
        w.WriteStartElement("TALLYMESSAGE");
        w.WriteAttributeString("xmlns", "UDF", null, "TallyUDF");
        w.WriteStartElement("VOUCHER");
        w.WriteAttributeString("VCHTYPE", v.Type);
        w.WriteAttributeString("ACTION", "Create");
        w.WriteAttributeString("OBJVIEW", "Accounting Voucher View");
        w.WriteElementString("DATE", v.Date.ToString("yyyyMMdd", CultureInfo.InvariantCulture));
        w.WriteElementString("VOUCHERTYPENAME", v.Type);
        w.WriteElementString("VOUCHERNUMBER", v.Number);
        w.WriteElementString("PARTYLEDGERNAME", v.Party);
        w.WriteElementString("NARRATION", v.Narration);
        foreach (var e in v.Entries.Where(e => e.Amount != 0))
        {
            // Tally: a debit is a negative amount with ISDEEMEDPOSITIVE Yes; a credit is positive with No.
            w.WriteStartElement("ALLLEDGERENTRIES.LIST");
            w.WriteElementString("LEDGERNAME", e.Ledger);
            w.WriteElementString("ISDEEMEDPOSITIVE", e.Amount < 0 ? "Yes" : "No");
            w.WriteElementString("AMOUNT", e.Amount.ToString("0.00", CultureInfo.InvariantCulture));
            w.WriteEndElement();
        }

        w.WriteEndElement(); // VOUCHER
        w.WriteEndElement(); // TALLYMESSAGE
    }

    /// <summary>Sales voucher: the customer owes the total; sales and the taxes are credited. A credit note is the same turned round.</summary>
    public static TallyVoucher Sale(string type, DateOnly date, string number, string party, string narration, decimal taxable, decimal cgst, decimal sgst, decimal igst, decimal roundOff,
        decimal grandTotal, TallyExportRequest names)
    {
        ArgumentNullException.ThrowIfNull(names);
        var sign = type == "Credit Note" ? -1m : 1m;
        return new TallyVoucher(type, date, number, party, narration,
        [
            new(party, -sign * grandTotal),
            new(names.SalesLedger.Trim(), sign * taxable),
            new(names.CgstLedger.Trim(), sign * cgst),
            new(names.SgstLedger.Trim(), sign * sgst),
            new(names.IgstLedger.Trim(), sign * igst),
            new(names.RoundOffLedger.Trim(), sign * roundOff),
        ]);
    }

    /// <summary>Receipt voucher: the bank or cash is debited, the customer is credited.</summary>
    public static TallyVoucher Receipt(DateOnly date, string number, string party, string narration, string bankLedger, decimal amount) =>
        new("Receipt", date, number, party, narration, [new(bankLedger, -amount), new(party, amount)]);

    /// <summary>Payment voucher (task H.3): customer credit paid back. The customer is debited, the bank or cash is credited.</summary>
    public static TallyVoucher Payment(DateOnly date, string number, string party, string narration, string bankLedger, decimal amount) =>
        new("Payment", date, number, party, narration, [new(party, -amount), new(bankLedger, amount)]);
}
