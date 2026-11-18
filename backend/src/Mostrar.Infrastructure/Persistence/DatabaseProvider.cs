namespace Mostrar.Infrastructure.Persistence;

/// <summary>The two databases the API supports (chosen at first-time setup, docs/01 §7.3).</summary>
public enum DatabaseProvider
{
    SqlServer = 1,
    PostgreSql = 2,
}

/// <summary>Which database to use and how to reach it.</summary>
public sealed record DatabaseSettings(DatabaseProvider Provider, string ConnectionString)
{
    /// <summary>Hides the password so settings can be logged safely.</summary>
    public override string ToString() => $"{Provider} (connection string hidden)";
}
