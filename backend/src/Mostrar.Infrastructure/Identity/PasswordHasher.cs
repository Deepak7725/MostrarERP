using Microsoft.AspNetCore.Identity;
using Mostrar.Domain.Identity;

namespace Mostrar.Infrastructure.Identity;

/// <summary>ASP.NET Core Identity's PBKDF2 hasher (salted, 100,000+ iterations), without the rest of Identity.</summary>
public sealed class PasswordHasher : Application.Abstractions.IPasswordHasher
{
    private static readonly PasswordHasher<User> Hasher = new();

    public string Hash(string password) => Hasher.HashPassword(null!, password);

    public bool Verify(string hash, string password) =>
        Hasher.VerifyHashedPassword(null!, hash, password) is PasswordVerificationResult.Success or PasswordVerificationResult.SuccessRehashNeeded;
}
