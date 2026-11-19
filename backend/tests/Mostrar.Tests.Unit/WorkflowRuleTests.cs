using Mostrar.Domain.Masters;
using Mostrar.Domain.Workflow;

namespace Mostrar.Tests.Unit;

/// <summary>Task 0.11 rules: message blanks, stage days, starting texts.</summary>
public class WorkflowRuleTests
{
    [Theory]
    [InlineData("Hi {CustomerName}, {DocNo} {Amount} {Link} {CompanyName} {ValidUntil}", "")]
    [InlineData("Hi {Custmer}", "{Custmer}")]
    [InlineData("Due {DueDate} and {customername}", "{DueDate},{customername}")]
    [InlineData("A brace { alone } is fine", "")]
    public void Unknown_blanks_are_found(string text, string expected)
    {
        Assert.Equal(expected, string.Join(",", MessageTexts.UnknownPlaceholders(MessageKind.QuotationSent, text)));
    }

    [Fact]
    public void Starting_texts_use_only_their_own_blanks()
    {
        foreach (var (kind, _) in MessageTexts.Kinds)
        {
            var text = MessageTexts.Starting(kind);
            Assert.Empty(MessageTexts.UnknownPlaceholders(kind, text.WhatsApp + text.Subject + text.Body));
            Assert.True(text.WhatsApp.Length <= MessageTemplate.WhatsAppMaxLength);
        }
    }

    [Theory]
    [InlineData(0.5, true)]
    [InlineData(2, true)]
    [InlineData(365, true)]
    [InlineData(0, false)]
    [InlineData(1.25, false)]
    [InlineData(365.5, false)]
    public void Stage_days_go_in_half_day_steps(decimal days, bool ok) => Assert.Equal(ok, ProductionStage.IsValidDays(days));

    [Fact]
    public void Every_alert_has_one_definition_and_timed_alerts_have_starting_days()
    {
        Assert.Equal(Enum.GetValues<AlertKind>().Length, Alerts.All.Select(a => a.Kind).Distinct().Count());
        Assert.All(Alerts.All, a => Assert.Equal(a.Timing != AlertTiming.None, a.StartingDays is not null));
    }
}
