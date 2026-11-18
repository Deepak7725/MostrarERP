namespace Mostrar.Application.Errors;

/// <summary>403: the caller is not allowed to do this (for example a wrong setup key).</summary>
public sealed class ForbiddenException(string message) : Exception(message);
