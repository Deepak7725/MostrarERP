using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Mostrar.Tests.Integration;

/// <summary>
/// Starts the API in memory in the "Testing" environment with its own empty App_Data folder and a known setup key,
/// so the developer's own setup (App_Data, appsettings.Development.json) is never read or changed.
/// </summary>
public class TestApiFactory : WebApplicationFactory<Program>
{
    public const string SetupKeyValue = "TEST-KEY1-TEST-KEY2-TEST-KEY3";

    public string DataPath { get; } = Path.Combine(Path.GetTempPath(), "mostrar-tests", Guid.NewGuid().ToString("N"));

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Setup:DataPath", DataPath);
        builder.UseSetting("Setup:Key", SetupKeyValue);
        builder.UseSetting("Jobs:Enabled", "false"); // tests run the hourly work directly
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && Directory.Exists(DataPath))
        {
            Directory.Delete(DataPath, recursive: true);
        }
    }
}
