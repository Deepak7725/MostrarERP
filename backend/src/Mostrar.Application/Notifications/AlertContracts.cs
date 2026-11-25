namespace Mostrar.Application.Notifications;

/// <summary>One line in the bell. <c>Path</c> is the front-end address of the record.</summary>
public sealed record AlertDto(long Id, string Kind, string Text, string Path, DateTime CreatedAtUtc, bool IsRead);

/// <summary>The signed-in person's open alerts, newest first (at most 50), and how many are unread.</summary>
public sealed record MyAlertsDto(int Unread, IReadOnlyList<AlertDto> Items);

public interface IAlertService
{
    Task<MyAlertsDto> MineAsync(CancellationToken cancellationToken);

    /// <summary>Marks one alert of the signed-in person read (404 if it is not theirs).</summary>
    Task MarkReadAsync(long id, CancellationToken cancellationToken);

    Task MarkAllReadAsync(CancellationToken cancellationToken);

    /// <summary>The hourly check for the current company: makes, updates and clears alerts. Returns how many are open.</summary>
    Task<int> RefreshAsync(CancellationToken cancellationToken);
}
