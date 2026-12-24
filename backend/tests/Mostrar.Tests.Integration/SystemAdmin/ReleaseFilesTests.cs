using Mostrar.Infrastructure.SystemAdmin;

namespace Mostrar.Tests.Integration.SystemAdmin;

/// <summary>Task F.50: the uploaded files are compared with the list publish.ps1 made (System → Info).</summary>
public sealed class ReleaseFilesTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("mostrar-release-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Fact]
    public async Task Missing_and_different_files_are_named()
    {
        Assert.Null(await ReleaseFiles.CheckAsync(_folder, CancellationToken.None)); // no list: not made with publish.ps1

        // SHA-256 of "abc"; upper case and Windows line ends as PowerShell writes them.
        const string abc = "BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD";
        Directory.CreateDirectory(Path.Combine(_folder, "cs"));
        await File.WriteAllTextAsync(Path.Combine(_folder, "good.dll"), "abc");
        await File.WriteAllTextAsync(Path.Combine(_folder, "cs", "old.dll"), "abd");
        await File.WriteAllTextAsync(Path.Combine(_folder, "extra.dll"), "not in the list, left alone");
        await File.WriteAllTextAsync(Path.Combine(_folder, ReleaseFiles.ListName), $"# 7d7673d\r\n{abc}  good.dll\r\n{abc}  cs/old.dll\r\n{abc}  gone.dll\r\n");

        var check = (await ReleaseFiles.CheckAsync(_folder, CancellationToken.None))!;
        Assert.Equal(("7d7673d", 3), (check.Version, check.Total));
        Assert.Equal(["gone.dll"], check.Missing);
        Assert.Equal(["cs/old.dll"], check.Different);
    }
}
