using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Configuration;

namespace Mostrar.Infrastructure.Setup;

/// <summary>
/// The secret that proves whoever runs setup has access to the server (brief §7.4 step 2).
/// Setup:Key from config wins; otherwise a random key is made once, saved in App_Data/setup-key.txt and printed in the log.
/// The file is deleted when setup finishes.
/// </summary>
public sealed class SetupKey(SetupPaths paths, IConfiguration configuration)
{
    // No 0/O or 1/I, so the key is easy to read off a screen.
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly Lock _lock = new();
    private string? _value;

    /// <summary>The key in its display form, for example "K7Q2-XM9P-4RTW-H8EN-3BCD-6FGJ".</summary>
    public string Value
    {
        get
        {
            lock (_lock)
            {
                return _value ??= configuration["Setup:Key"] is { Length: > 0 } fromConfig ? fromConfig : ReadOrCreate();
            }
        }
    }

    /// <summary>Constant-time comparison that ignores case, spaces and dashes.</summary>
    public bool Matches(string? input)
    {
        if (string.IsNullOrWhiteSpace(input))
        {
            return false;
        }

        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(Normalize(input)),
            Encoding.UTF8.GetBytes(Normalize(Value)));
    }

    public void DeleteKeyFile()
    {
        lock (_lock)
        {
            if (File.Exists(paths.KeyFile))
            {
                File.Delete(paths.KeyFile);
            }
        }
    }

    private string ReadOrCreate()
    {
        if (File.Exists(paths.KeyFile))
        {
            return File.ReadAllText(paths.KeyFile).Trim();
        }

        var chars = new char[24];
        for (var i = 0; i < chars.Length; i++)
        {
            chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        }

        var key = string.Join('-', Enumerable.Range(0, 6).Select(g => new string(chars, g * 4, 4)));
        Directory.CreateDirectory(paths.DataPath);
        File.WriteAllText(paths.KeyFile, key);
        return key;
    }

    private static string Normalize(string key) =>
        new(key.Where(c => c is not ('-' or ' ')).Select(char.ToUpperInvariant).ToArray());
}
