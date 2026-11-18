namespace Mostrar.Application.Abstractions;

/// <summary>Turns passwords into one-way hashes (PBKDF2). Passwords are never stored or logged.</summary>
public interface IPasswordHasher
{
    string Hash(string password);

    bool Verify(string hash, string password);
}
