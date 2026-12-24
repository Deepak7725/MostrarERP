using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Setup;

/// <summary>
/// The saved database choice. First-time setup writes App_Data/setup.json with the connection string encrypted by
/// ASP.NET Data Protection (brief §7.4 step 6). Its existence locks setup for good.
///
/// When no file exists, the "Database" config section is used (for tests and special deployments only);
/// that also counts as configured. With neither, <see cref="Current"/> is null and setup is required.
/// </summary>
public sealed class SetupConfigStore : IDatabaseConfig
{
    private const string Purpose = "Mostrar.Setup.DatabaseConnection.v1";
    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true };

    private readonly string _filePath;
    private readonly IDataProtector _protector;
    private readonly ConfigurationDatabaseConfig _fromConfig;
    private readonly Lock _lock = new();
    private DatabaseSettings? _cached;

    public SetupConfigStore(SetupPaths paths, IDataProtectionProvider dataProtection, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(paths);
        ArgumentNullException.ThrowIfNull(dataProtection);
        _filePath = paths.ConfigFile;
        _protector = dataProtection.CreateProtector(Purpose);
        _fromConfig = new ConfigurationDatabaseConfig(configuration);
    }

    public DatabaseSettings? Current
    {
        get
        {
            lock (_lock)
            {
                if (_cached is not null)
                {
                    return _cached;
                }

                if (File.Exists(_filePath))
                {
                    _cached = Read();
                    return _cached;
                }

                return _fromConfig.Current;
            }
        }
    }

    /// <summary>True when setup is finished (saved file) or a database is configured another way.</summary>
    public bool IsLocked => Current is not null;

    /// <summary>Saves the database choice, encrypted, and locks setup. Written to a temp file first, then moved into place.</summary>
    public void Save(DatabaseSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        lock (_lock)
        {
            if (File.Exists(_filePath))
            {
                throw new InvalidOperationException("Setup is already complete.");
            }

            Directory.CreateDirectory(Path.GetDirectoryName(_filePath)!);
            var file = new SavedSetup(settings.Provider.ToString(), _protector.Protect(settings.ConnectionString), DateTime.UtcNow);
            var temp = _filePath + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(file, Json));
            File.Move(temp, _filePath);
            _cached = settings;
        }
    }

    private DatabaseSettings Read()
    {
        try
        {
            var file = JsonSerializer.Deserialize<SavedSetup>(File.ReadAllText(_filePath))
                ?? throw new InvalidOperationException("setup.json is empty.");
            var provider = Enum.Parse<DatabaseProvider>(file.Provider);
            return new DatabaseSettings(provider, _protector.Unprotect(file.ProtectedConnectionString));
        }
        catch (Exception ex) when (ex is JsonException or System.Security.Cryptography.CryptographicException or ArgumentException)
        {
            // Setup stays locked: never re-run setup over an existing database because a file could not be read.
            throw new InvalidOperationException(
                $"The saved setup in {_filePath} cannot be read. The App_Data/keys folder must be the one used during setup. " +
                "Restore it from backup; do not delete setup.json. On another server those keys never work: " +
                "see 'Moving to another server' in the installation guide.", ex);
        }
    }

    private sealed record SavedSetup(string Provider, string ProtectedConnectionString, DateTime CompletedAtUtc);
}

/// <summary>Where setup keeps its files: App_Data next to the API, or Setup:DataPath.</summary>
public sealed class SetupPaths(string dataPath)
{
    public string DataPath { get; } = dataPath;

    public string ConfigFile => Path.Combine(DataPath, "setup.json");

    public string KeyFile => Path.Combine(DataPath, "setup-key.txt");

    public string DataProtectionKeys => Path.Combine(DataPath, "keys");
}
