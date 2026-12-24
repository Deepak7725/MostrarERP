using System.Net;
using Microsoft.AspNetCore.Hosting;

namespace Mostrar.Tests.Integration;

/// <summary>Split hosting: CORS for the app's own address only, and the Origin check against forged requests.</summary>
public class HostingTests(TestApiFactory factory) : IClassFixture<TestApiFactory>
{
    private const string App = "https://mostrar.example.com";
    private const string Sibling = "https://other.example.com";

    private HttpClient SplitClient() =>
        factory.WithWebHostBuilder(b => b.UseSetting("Hosting:AppUrl", App + "/")).CreateClient();

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method, string path, string? origin, Action<HttpRequestMessage>? more = null)
    {
        using var request = new HttpRequestMessage(method, new Uri(path, UriKind.Relative));
        if (origin is not null)
        {
            request.Headers.Add("Origin", origin);
        }

        more?.Invoke(request);
        return await client.SendAsync(request);
    }

    [Fact]
    public async Task Split_hosting_allows_the_app_with_cookies_and_nobody_else()
    {
        using var client = SplitClient();
        static void PreCheck(HttpRequestMessage r)
        {
            r.Headers.Add("Access-Control-Request-Method", "POST");
            r.Headers.Add("Access-Control-Request-Headers", "content-type");
        }

        using var ok = await SendAsync(client, HttpMethod.Options, "/api/auth/sign-in", App, PreCheck);
        Assert.Equal(App, ok.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Equal("true", ok.Headers.GetValues("Access-Control-Allow-Credentials").Single());

        using var other = await SendAsync(client, HttpMethod.Options, "/api/auth/sign-in", Sibling, PreCheck);
        Assert.False(other.Headers.Contains("Access-Control-Allow-Origin"));

        using var get = await SendAsync(client, HttpMethod.Get, "/health", App);
        Assert.Equal("Content-Disposition", get.Headers.GetValues("Access-Control-Expose-Headers").Single());
        using var plain = await SendAsync(client, HttpMethod.Get, "/health", null); // an <img> load: cached apart from CORS loads
        Assert.Contains("Origin", plain.Headers.Vary);

        // Change requests: the app passes (401 = not signed in), a sibling site is refused before anything runs.
        using var fromApp = await SendAsync(client, HttpMethod.Post, "/api/no-such-thing", App);
        Assert.Equal(HttpStatusCode.Unauthorized, fromApp.StatusCode);
        using var fromSibling = await SendAsync(client, HttpMethod.Post, "/api/no-such-thing", Sibling);
        Assert.Equal(HttpStatusCode.Forbidden, fromSibling.StatusCode);
        using var noOrigin = await SendAsync(client, HttpMethod.Post, "/api/no-such-thing", null);
        Assert.Equal(HttpStatusCode.Unauthorized, noOrigin.StatusCode);

        // The website's enquiry form posts from its own site (here refused only for the missing key).
        using var enquiry = await SendAsync(client, HttpMethod.Post, "/api/public/enquiries", "https://www.mostrarpack.com");
        Assert.Equal(HttpStatusCode.Unauthorized, enquiry.StatusCode);
    }

    /// <summary>Task F.50: data and screens travel compressed.</summary>
    [Fact]
    public async Task Text_answers_are_compressed()
    {
        using var client = factory.CreateClient();
        using var response = await SendAsync(client, HttpMethod.Get, "/openapi/v1.json", null, r => r.Headers.AcceptEncoding.ParseAdd("br"));
        Assert.Equal("br", Assert.Single(response.Content.Headers.ContentEncoding));
    }

    /// <summary>
    /// Task F.50: App_Data copied from another server holds a sign-in key this computer cannot read. The API makes a new one
    /// (everyone signs in again) instead of failing every request.
    /// </summary>
    [Fact]
    public async Task An_unreadable_sign_in_key_is_replaced()
    {
        await using var api = new TestApiFactory();
        var file = Path.Combine(api.DataPath, "auth-signing-key.txt");
        Directory.CreateDirectory(api.DataPath);
        await File.WriteAllTextAsync(file, "made-on-another-server");
        using var client = api.CreateClient();
        using var response = await SendAsync(client, HttpMethod.Get, "/api/auth/me", null);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.NotEqual("made-on-another-server", await File.ReadAllTextAsync(file));
    }

    [Fact]
    public async Task One_address_has_no_app_cors_and_still_checks_the_origin()
    {
        using var client = factory.CreateClient(); // Hosting:AppUrl empty: the API serves the app itself

        using var get = await SendAsync(client, HttpMethod.Get, "/health", App);
        Assert.False(get.Headers.Contains("Access-Control-Allow-Origin"));

        using var own = await SendAsync(client, HttpMethod.Post, "/api/no-such-thing", "http://localhost");
        Assert.Equal(HttpStatusCode.Unauthorized, own.StatusCode);
        using var foreign = await SendAsync(client, HttpMethod.Post, "/api/no-such-thing", App);
        Assert.Equal(HttpStatusCode.Forbidden, foreign.StatusCode);
    }
}
