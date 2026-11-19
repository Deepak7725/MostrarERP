using Mostrar.Domain.Common;

namespace Mostrar.Domain.Workflow;

/// <summary>The alerts of process map §8, plus a failed website publish.</summary>
public enum AlertKind
{
    FollowUpDue = 1,
    QuoteExpiring = 2,
    DesignWaiting = 3,
    JobLate = 4,
    DeliveryAtRisk = 5,
    LowStock = 6,
    PaymentOverdue = 7,
    WebsitePublishFailed = 8,
}

/// <summary>Whether an alert has a number of days, and whether they count before or after the date.</summary>
public enum AlertTiming
{
    None = 0,
    DaysBefore = 1,
    DaysAfter = 2,
}

/// <summary>What each alert is, and how it starts on a new install (decided 19 Nov 2026: all on, in the app only, set A).</summary>
public static class Alerts
{
    public const int MaxDays = 90;

    /// <param name="When">Plain words for the screen; "{days}" is replaced by the number of days.</param>
    /// <param name="Responsible">The record has a person responsible who can be told (no for stock and the website).</param>
    /// <param name="StartingRoles">System role names that receive it at the start.</param>
    public sealed record Definition(
        AlertKind Kind,
        string Name,
        string When,
        AlertTiming Timing,
        int? StartingDays,
        bool Responsible,
        bool StartingResponsible,
        IReadOnlyList<string> StartingRoles);

    public static IReadOnlyList<Definition> All { get; } =
    [
        new(AlertKind.FollowUpDue, "Follow-up due", "On the follow-up date, then daily while overdue", AlertTiming.None, null, true, true, []),
        new(AlertKind.QuoteExpiring, "Quote expiring", "{days} days before the quotation's validity ends", AlertTiming.DaysBefore, 2, true, true, []),
        new(AlertKind.DesignWaiting, "Design waiting for approval", "After {days} days without an answer", AlertTiming.DaysAfter, 3, true, true, [Identity.Role.Owner]),
        new(AlertKind.JobLate, "Job late", "When a stage takes longer than its standard days", AlertTiming.None, null, true, false, [Identity.Role.Owner]),
        new(AlertKind.DeliveryAtRisk, "Delivery date at risk", "{days} days before the promised date, if stages remain", AlertTiming.DaysBefore, 3, true, true, [Identity.Role.Owner]),
        new(AlertKind.LowStock, "Low stock", "When stock falls below the minimum", AlertTiming.None, null, false, false, [Identity.Role.Owner]),
        new(AlertKind.PaymentOverdue, "Payment overdue", "{days} days after the invoice's due date", AlertTiming.DaysAfter, 1, true, true, [Identity.Role.Accounts]),
        new(AlertKind.WebsitePublishFailed, "Website publish failed", "When publishing to the website fails", AlertTiming.None, null, false, false, [Identity.Role.Owner]),
    ];

    public static Definition Of(AlertKind kind) => All.Single(a => a.Kind == kind);
}

/// <summary>Settings of one alert: on/off, who receives it, the copies by email or WhatsApp, and the days.</summary>
public class AlertRule : CompanyEntity
{
    public AlertKind Kind { get; private set; }

    public bool IsOn { get; private set; } = true;

    /// <summary>The person responsible for the record (for example the lead's salesperson) receives it.</summary>
    public bool NotifyResponsible { get; private set; }

    public bool EmailCopy { get; private set; }

    public bool WhatsAppCopy { get; private set; }

    /// <summary>Only for alerts with a timing (see <see cref="Alerts.Definition.Timing"/>).</summary>
    public int? Days { get; private set; }

    public ICollection<AlertRecipient> Recipients { get; private set; } = [];

    private AlertRule()
    {
    }

    public AlertRule(long companyId, AlertKind kind)
    {
        var definition = Alerts.Of(kind);
        CompanyId = companyId;
        Kind = kind;
        NotifyResponsible = definition.StartingResponsible;
        Days = definition.StartingDays;
    }

    /// <param name="hasOtherRecipients">Whether at least one role or user is chosen.</param>
    public void Update(bool isOn, bool notifyResponsible, bool emailCopy, bool whatsAppCopy, int? days, bool hasOtherRecipients)
    {
        var definition = Alerts.Of(Kind);
        if (notifyResponsible && !definition.Responsible)
        {
            throw new ArgumentException("This alert has no person responsible.", nameof(notifyResponsible));
        }

        if (definition.Timing == AlertTiming.None)
        {
            days = null;
        }
        else if (days is null or < 0 or > Alerts.MaxDays)
        {
            throw new ArgumentException($"Enter 0 to {Alerts.MaxDays} days.", nameof(days));
        }

        if (isOn && !notifyResponsible && !hasOtherRecipients)
        {
            throw new ArgumentException("Choose who receives this alert, or switch it off.", nameof(isOn));
        }

        IsOn = isOn;
        NotifyResponsible = notifyResponsible;
        EmailCopy = emailCopy;
        WhatsAppCopy = whatsAppCopy;
        Days = days;
    }
}

/// <summary>A role or a named user who receives an alert (exactly one of the two is set).</summary>
public class AlertRecipient : CompanyEntity
{
    public long AlertRuleId { get; private set; }

    public long? RoleId { get; private set; }

    public long? UserId { get; private set; }

    private AlertRecipient()
    {
    }

    public static AlertRecipient ForRole(long companyId, long roleId) => new() { CompanyId = companyId, RoleId = roleId };

    public static AlertRecipient ForUser(long companyId, long userId) => new() { CompanyId = companyId, UserId = userId };
}
