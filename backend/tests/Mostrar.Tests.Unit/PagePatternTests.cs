using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Records;
using Mostrar.Domain.Records;

namespace Mostrar.Tests.Unit;

/// <summary>Task 1.1: file type detection, file name cleaning, export column picking, activity rules.</summary>
public class PagePatternTests
{
    [Theory]
    [InlineData(new byte[] { 0xFF, 0xD8, 0xFF, 0xE0 }, "image/jpeg")]
    [InlineData(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }, "image/png")]
    [InlineData(new byte[] { 0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50 }, "image/webp")]
    [InlineData(new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31 }, "application/pdf")]
    [InlineData(new byte[] { 0x50, 0x4B, 0x03, 0x04 }, null)] // a .docx / .xlsx (zip)
    [InlineData(new byte[] { 0x3C, 0x73, 0x76, 0x67 }, null)] // "<svg"
    [InlineData(new byte[0], null)]
    public void File_type_comes_from_the_first_bytes(byte[] head, string? expected) =>
        Assert.Equal(expected, AttachmentTypes.Detect(head));

    [Theory]
    [InlineData(@"C:\Users\raju\Desktop\Shop plan.pdf", "Shop plan.pdf")]
    [InlineData("../../etc/passwd", "passwd")]
    [InlineData("quote\"<1>.pdf", "quote1.pdf")]
    [InlineData("", "file")]
    [InlineData(null, "file")]
    public void File_names_lose_folders_and_odd_characters(string? name, string expected) =>
        Assert.Equal(expected, AttachmentTypes.CleanName(name));

    [Fact]
    public void Long_file_names_keep_their_end_and_extension()
    {
        var cleaned = AttachmentTypes.CleanName(new string('a', 300) + ".pdf");
        Assert.Equal(Attachment.FileNameMaxLength, cleaned.Length);
        Assert.EndsWith(".pdf", cleaned, StringComparison.Ordinal);
    }

    private static readonly IReadOnlyList<ExportColumn<string>> Columns =
    [
        new("name", "Name", s => s),
        new("length", "Length", s => s.Length, ExportFormat.Number),
        new("upper", "Upper", s => s.ToUpperInvariant()),
    ];

    [Fact]
    public void Export_takes_the_named_columns_in_the_order_given()
    {
        Assert.Equal(["Upper", "Name"], ExportRules.Pick(Columns, "upper, NAME ,upper").Select(c => c.Header));
        Assert.Equal(3, ExportRules.Pick(Columns, null).Count);
        Assert.Equal(3, ExportRules.Pick(Columns, " , ").Count);
    }

    [Fact]
    public void Export_refuses_an_unknown_column()
    {
        var error = Assert.Throws<InputValidationException>(() => ExportRules.Pick(Columns, "name,cost"));
        Assert.Contains("columns", error.Errors.Keys);
    }

    [Theory]
    [InlineData(ActivityKind.Note, true)]
    [InlineData(ActivityKind.Call, true)]
    [InlineData(ActivityKind.StatusChange, false)]
    [InlineData(ActivityKind.FileAdded, false)]
    public void Only_notes_and_calls_are_typed_by_people(ActivityKind kind, bool typed) =>
        Assert.Equal(typed, ActivityEntry.IsTyped(kind));

    [Fact]
    public void Activity_needs_text() =>
        Assert.ThrowsAny<ArgumentException>(() => new ActivityEntry("lead", 1, ActivityKind.Note, "  "));
}
