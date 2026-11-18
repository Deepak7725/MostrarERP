namespace Mostrar.Application.Errors;

/// <summary>
/// 401: not signed in, or the sign-in was refused. <paramref name="code"/> lets the UI tell cases apart without
/// reading the message: "wrong-login", "locked", "inactive", "session-ended".
/// </summary>
public sealed class UnauthorizedException(string message, string code) : Exception(message)
{
    public string Code { get; } = code;
}
