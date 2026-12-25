using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace Mostrar.Tests.Integration;

/// <summary>The words of a PDF made by QuestPDF, one string per piece drawn: text broken over two lines is two strings. Only for our own files.</summary>
internal static partial class PdfText
{
    public static List<string> Of(byte[] pdf)
    {
        var file = Encoding.Latin1.GetString(pdf);
        var objects = Objects().Matches(file).ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value);
        var fonts = FontNames().Matches(file).DistinctBy(m => m.Groups[1].Value).ToDictionary(m => m.Groups[1].Value, m => Letters(objects, m.Groups[2].Value));
        var found = new List<string>();
        foreach (var page in objects.Values.Select(Stream).Where(s => s.Contains(" Tf", StringComparison.Ordinal)))
        {
            Dictionary<string, string> font = [];
            foreach (Match m in Drawn().Matches(page))
            {
                if (m.Groups[1].Success)
                {
                    font = fonts[m.Groups[1].Value];
                    continue;
                }

                var codes = string.Concat(Hex().Matches(m.Value).Select(h => h.Groups[1].Value));
                found.Add(string.Concat(codes.Chunk(4).Select(c => font.GetValueOrDefault(new string(c), "?"))).Trim());
            }
        }

        return found;
    }

    private static Dictionary<string, string> Letters(Dictionary<string, string> objects, string font)
    {
        var letters = new Dictionary<string, string>();
        var map = Stream(objects[Unicode().Match(objects[font]).Groups[1].Value]);
        foreach (Match m in Range().Matches(map))
        {
            var (from, to, letter) = (Number(m.Groups[1].Value), Number(m.Groups[2].Value), Number(m.Groups[3].Value));
            for (var i = from; i <= to; i++)
            {
                letters[i.ToString("X4", CultureInfo.InvariantCulture)] = ((char)(letter + i - from)).ToString();
            }
        }

        foreach (Match m in Single().Matches(Range().Replace(map, string.Empty)))
        {
            letters[m.Groups[1].Value] = Encoding.BigEndianUnicode.GetString(Convert.FromHexString(m.Groups[2].Value));
        }

        return letters;
    }

    private static int Number(string hex) => int.Parse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture);

    private static string Stream(string body)
    {
        var at = body.IndexOf("stream", StringComparison.Ordinal);
        if (at < 0 || !body[..at].Contains("/FlateDecode", StringComparison.Ordinal))
        {
            return string.Empty;
        }

        var data = Encoding.Latin1.GetBytes(body[(at + 6)..].TrimStart('\r').TrimStart('\n'));
        using var zip = new ZLibStream(new MemoryStream(data), CompressionMode.Decompress);
        using var text = new StreamReader(zip, Encoding.Latin1);
        return text.ReadToEnd();
    }

    [GeneratedRegex(@"(\d+) 0 obj(.*?)endobj", RegexOptions.Singleline)]
    private static partial Regex Objects();

    [GeneratedRegex(@"/F(\d+) (\d+) 0 R")]
    private static partial Regex FontNames();

    [GeneratedRegex(@"/ToUnicode (\d+) 0 R")]
    private static partial Regex Unicode();

    [GeneratedRegex(@"<(\w{4})> <(\w{4})> <(\w{4})>")]
    private static partial Regex Range();

    [GeneratedRegex(@"<(\w{4})> <(\w{4,})>")]
    private static partial Regex Single();

    [GeneratedRegex(@"/F(\d+) [\d.]+ Tf|<\w+> Tj|\[[^\]]*\] TJ")]
    private static partial Regex Drawn();

    [GeneratedRegex(@"<(\w+)>")]
    private static partial Regex Hex();
}
