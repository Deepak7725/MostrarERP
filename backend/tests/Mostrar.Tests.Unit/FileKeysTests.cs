using Mostrar.Application.Files;

namespace Mostrar.Tests.Unit;

/// <summary>Task 5.6: readable folder and file names, and the financial year folder for invoices.</summary>
public class FileKeysTests
{
    [Theory]
    [InlineData("QT/0002 v2", "QT-0002-v2")]
    [InlineData("  Shop drawing (final).pdf ", "Shop-drawing-final-.pdf")]
    [InlineData("../../Windows", "Windows")]
    [InlineData("C:\\temp\\x", "C-temp-x")]
    [InlineData("", "file")]
    [InlineData("தமிழ்", "file")]
    public void Segment_keeps_only_safe_characters(string text, string expected) => Assert.Equal(expected, FileKeys.Segment(text));

    [Fact]
    public void Long_names_are_cut_to_forty_characters() => Assert.Equal(FileKeys.MaxSegment, FileKeys.Segment(new string('a', 90)).Length);

    [Fact]
    public void Key_and_folder_join_cleaned_parts() =>
        Assert.Equal("site-designs/SD-0002/Rev-C/Snapshot-1-3f2a1b9c4d2e.png",
            FileKeys.Key(FileKeys.Folder("site-designs", "SD/0002", "Rev-C"), "Snapshot 1", "3f2a1b9c4d2e", ".PNG"));

    [Theory]
    [InlineData(2026, 11, 30, "2026-27")]
    [InlineData(2027, 3, 31, "2026-27")]
    [InlineData(2027, 4, 1, "2027-28")]
    [InlineData(2099, 6, 1, "2099-00")]
    public void Financial_year_runs_April_to_March(int y, int m, int d, string expected) =>
        Assert.Equal(expected, FileKeys.FinancialYear(new DateOnly(y, m, d)));
}
