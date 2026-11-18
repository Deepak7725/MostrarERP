namespace Mostrar.Tests.Unit;

public class ArchitectureTests
{
    // CLAUDE.md: Domain holds entities and rules only, with no EF and no HTTP.
    [Theory]
    [InlineData("Microsoft.EntityFrameworkCore")]
    [InlineData("Microsoft.AspNetCore")]
    public void Domain_does_not_reference(string forbiddenPrefix)
    {
        var references = typeof(Mostrar.Domain.AssemblyMarker).Assembly.GetReferencedAssemblies();

        Assert.DoesNotContain(references, r => r.Name!.StartsWith(forbiddenPrefix, StringComparison.Ordinal));
    }

    [Fact]
    public void Application_does_not_reference_AspNetCore()
    {
        var references = typeof(Mostrar.Application.AssemblyMarker).Assembly.GetReferencedAssemblies();

        Assert.DoesNotContain(references, r => r.Name!.StartsWith("Microsoft.AspNetCore", StringComparison.Ordinal));
    }
}
