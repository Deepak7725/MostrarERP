using System.Globalization;
using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Infrastructure;

namespace Mostrar.Infrastructure.Documents;

/// <summary>
/// Shared PDF set-up (task 1.9): QuestPDF's free Community licence (Mostrar's yearly revenue is under US$1 million, owner's
/// answer 25 Nov 2026), the app's fonts embedded in this assembly (no system fonts, so every server prints the same), and
/// the colours of docs/samples/doc.css. Later documents (order, invoice, job card) reuse it.
/// </summary>
internal static class Pdf
{
    public const string Sans = "IBM Plex Sans";
    public const string Mono = "IBM Plex Mono";
    public const string Display = "Marcellus";

    public const string Ink = "#1a2130";
    public const string Ink2 = "#525a68";
    public const string Ink3 = "#6b7280";
    public const string Gold = "#85600f";
    public const string GoldLine = "#c9a24a";
    public const string GoldSoft = "#f5ecd6";
    public const string Line = "#e3ddd2";
    public const string LineStrong = "#c5bdae";
    public const string Sunken = "#f7f4ee";

    private static readonly Lazy<bool> Ready = new(() =>
    {
        QuestPDF.Settings.License = LicenseType.Community;
        QuestPDF.Settings.UseSystemFonts = false;
        QuestPDF.Settings.ThrowOnMissingTextGlyphs = false; // a typed Tamil or Hindi word prints as boxes instead of failing the PDF
        var assembly = typeof(Pdf).Assembly;
        foreach (var name in assembly.GetManifestResourceNames().Where(n => n.StartsWith("Mostrar.Fonts.", StringComparison.Ordinal)))
        {
            using var stream = assembly.GetManifestResourceStream(name)!;
            FontManager.RegisterFontFromStream(stream);
        }

        return true;
    });

    public static void EnsureReady() => _ = Ready.Value;

    /// <summary>Reads a saved picture for a PDF; a missing or damaged file gives null, so the PDF still prints without it.</summary>
    public static async Task<byte[]?> ImageAsync(Application.Files.IFileStore files, string key, CancellationToken cancellationToken)
    {
        try
        {
            await using var stream = files.OpenRead(key);
            using var copy = new MemoryStream();
            await stream.CopyToAsync(copy, cancellationToken).ConfigureAwait(false);
            var bytes = copy.ToArray();
            EnsureReady();
            QuestPDF.Infrastructure.Image.FromBinaryData(bytes).Dispose();
            return bytes;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or Application.Errors.NotFoundException or QuestPDF.Drawing.Exceptions.DocumentComposeException)
        {
            return null;
        }
    }

    /// <summary>An item's photo, put left of its name in the same row; none = no picture and no gap.</summary>
    public static void Photo(RowDescriptor row, byte[]? photo, float mm = 12)
    {
        if (photo is not null)
        {
            row.ConstantItem(mm, Unit.Millimetre).Height(mm, Unit.Millimetre).AlignCenter().AlignMiddle().Image(photo).FitArea();
            row.ConstantItem(mm < 12 ? 2 : 2.5f, Unit.Millimetre);
        }
    }

    /// <summary>
    /// Ends a document (task 5.6): the closing block (totals, amount in words, terms…) and the signatures stay on one page,
    /// with the signatures at the bottom of the last page, so they never start a page on their own.
    /// </summary>
    public static void Closing(ColumnDescriptor col, Action<IContainer> closing, float gapMm, Action<IContainer> signatures) =>
        col.Item().ShowEntire().ExtendVertical().Column(end =>
        {
            end.Item().Element(closing);
            end.Item().ExtendVertical().AlignBottom().PaddingTop(gapMm, Unit.Millimetre).Element(signatures);
        });

    private static readonly NumberFormatInfo Indian = new()
    {
        NumberGroupSizes = [3, 2],
        NumberGroupSeparator = ",",
        NumberDecimalSeparator = ".",
        NegativeSign = "-",
    };

    /// <summary>1,21,422.00 (Indian grouping, 2 decimals).</summary>
    public static string Money(decimal value) => value.ToString("N2", Indian);

    /// <summary>4, 2.5, 1.125 (no trailing zeros).</summary>
    public static string Quantity(decimal value) => value.ToString("#,##0.###", Indian);

    public static string Percent(decimal value) => value.ToString("0.##", CultureInfo.InvariantCulture) + "%";

    public static string Date(DateOnly date) => date.ToString("dd-MMM-yyyy", CultureInfo.InvariantCulture);

    /// <summary>+91 98470 12345 for a 10-digit Indian mobile; anything else as typed.</summary>
    public static string Phone(string? number) =>
        number is { Length: 10 } n && n.All(char.IsAsciiDigit) ? $"+91 {n[..5]} {n[5..]}" : number ?? string.Empty;
}
