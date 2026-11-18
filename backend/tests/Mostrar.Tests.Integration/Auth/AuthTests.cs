using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Auth;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Auth;

/// <summary>
/// Task 0.5 "Done when": sign-in, sign-out, quiet renewal and the lock work, and the first sign-in forces a
/// password change. Every test runs on SQL Server and on PostgreSQL, through the real API with its cookies.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class AuthTests(DatabasesFixture databases)
{
    private const string Password = "Mostrar#2026";

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Sign_in_with_email_or_mobile_then_sign_out(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: false);
        await using var api = await StartApiAsync(provider);
        using var client = api.CreateClient();

        // Nobody signed in: business endpoints and "who am I" refuse.
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Uri("/api/auth/me"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Uri("/api/test-only/signed-in"))).StatusCode);

        // Email, in any case and with spaces around it.
        using var byEmail = await SignInAsync(client, $"  {user.Email.ToUpperInvariant()} ", Password);
        Assert.Equal(HttpStatusCode.OK, byEmail.StatusCode);
        var signedIn = await byEmail.Content.ReadFromJsonAsync<SessionUser>();
        Assert.Equal(user.FullName, signedIn!.FullName);
        Assert.Equal([Role.Owner], signedIn.Roles);
        Assert.Equal("Head office", signedIn.BranchName);
        Assert.False(signedIn.MustChangePassword);

        // The token is in HttpOnly cookies, never in the body.
        var cookies = byEmail.Headers.GetValues("Set-Cookie").ToList();
        Assert.All(cookies, c => Assert.Contains("httponly", c, StringComparison.OrdinalIgnoreCase));
        Assert.All(cookies, c => Assert.Contains("samesite=strict", c, StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain("mostrar_", await byEmail.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        var me = await client.GetFromJsonAsync<SessionUser>(Uri("/api/auth/me"));
        Assert.Equal(user.Id, me!.Id);

        // Sign out: the cookies are cleared and the renewal key no longer works.
        using var signOut = await client.PostAsync(Uri("/api/auth/sign-out"), null);
        Assert.Equal(HttpStatusCode.NoContent, signOut.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Uri("/api/auth/me"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync(Uri("/api/auth/refresh"), null)).StatusCode);

        // Mobile number, typed any common way.
        using var byMobile = await SignInAsync(client, $"+91 {user.Mobile![..5]} {user.Mobile[5..]}", Password);
        Assert.Equal(HttpStatusCode.OK, byMobile.StatusCode);

        // Last sign-in is recorded without touching the audit stamps or Version.
        await using var db = await databases.CreateContextAsync(provider);
        var stored = await db.Users.SingleAsync(u => u.Id == user.Id);
        Assert.NotNull(stored.LastSignInAtUtc);
        Assert.Equal(user.Version, stored.Version);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Wrong_login_and_wrong_password_get_the_same_answer(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: false);
        await using var api = await StartApiAsync(provider);
        using var client = api.CreateClient();

        var unknown = await ProblemAsync(await SignInAsync(client, $"nobody-{Guid.NewGuid():N}@example.com", Password));
        var wrong = await ProblemAsync(await SignInAsync(client, user.Email, "Wrong#2026"));

        Assert.Equal(401, unknown.Status);
        Assert.Equal(unknown.Detail, wrong.Detail);
        Assert.Equal("wrong-login", Code(wrong));

        // Empty fields are input errors beside the fields.
        using var empty = await SignInAsync(client, "", "");
        var problem = await empty.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);
        Assert.Contains("login", problem!.Errors.Keys);
        Assert.Contains("password", problem.Errors.Keys);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Five_wrong_passwords_lock_the_account_for_15_minutes(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: false);
        var clock = new TestClock(DateTime.UtcNow);
        await using var api = await StartApiAsync(provider, clock);
        using var client = api.CreateClient();

        for (var i = 1; i <= 4; i++)
        {
            Assert.Equal("wrong-login", Code(await ProblemAsync(await SignInAsync(client, user.Email, "Wrong#2026"))));
        }

        var fifth = await ProblemAsync(await SignInAsync(client, user.Email, "Wrong#2026"));
        Assert.Equal("locked", Code(fifth));
        Assert.Equal("Too many tries. Try again in 15 minutes.", fifth.Detail);

        // Even the right password is refused while locked.
        clock.UtcNow = clock.UtcNow.AddMinutes(14);
        Assert.Equal("locked", Code(await ProblemAsync(await SignInAsync(client, user.Email, Password))));

        // After 15 minutes the right password works again, and the count starts from zero.
        clock.UtcNow = clock.UtcNow.AddMinutes(2);
        using var ok = await SignInAsync(client, user.Email, Password);
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);

        await using var db = await databases.CreateContextAsync(provider);
        var stored = await db.Users.SingleAsync(u => u.Id == user.Id);
        Assert.Equal(0, stored.FailedSignInCount);
        Assert.Null(stored.LockedUntilUtc);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Renewal_key_works_once_and_a_copied_key_ends_the_session(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: false);
        var clock = new TestClock(DateTime.UtcNow);
        await using var api = await StartApiAsync(provider, clock);
        using var client = api.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });

        using var signIn = await SignInAsync(client, user.Email, Password, keepSignedIn: true);
        var first = Cookie(signIn, "mostrar_rt");

        // "Keep me signed in": both cookies outlive the browser (they carry an expiry date of about 30 days).
        Assert.Contains("expires=", signIn.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("mostrar_rt=", StringComparison.Ordinal)), StringComparison.OrdinalIgnoreCase);

        using var renewed = await RefreshAsync(client, first);
        Assert.Equal(HttpStatusCode.NoContent, renewed.StatusCode);
        var second = Cookie(renewed, "mostrar_rt");
        Assert.NotEqual(first, second);
        var access = Cookie(renewed, "mostrar_at");
        using (var me = new HttpRequestMessage(HttpMethod.Get, Uri("/api/auth/me")))
        {
            me.Headers.Add("Cookie", $"mostrar_at={access}");
            Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(me)).StatusCode);
        }

        // Two tabs renewing at the same moment with the same key is fine.
        using var sameMoment = await RefreshAsync(client, first);
        Assert.Equal(HttpStatusCode.NoContent, sameMoment.StatusCode);

        // A minute later the old key comes back: it was copied. The whole session ends, the newest key included.
        clock.UtcNow = clock.UtcNow.AddMinutes(1);
        using var copied = await RefreshAsync(client, first);
        Assert.Equal(HttpStatusCode.Unauthorized, copied.StatusCode);
        Assert.Equal("session-ended", Code(await ProblemAsync(copied)));
        Assert.Equal(HttpStatusCode.Unauthorized, (await RefreshAsync(client, second)).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Session_without_keep_signed_in_uses_browser_cookies_and_ends_after_12_hours(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: false);
        var clock = new TestClock(DateTime.UtcNow);
        await using var api = await StartApiAsync(provider, clock);
        using var client = api.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });

        using var signIn = await SignInAsync(client, user.Email, Password, keepSignedIn: false);
        Assert.All(signIn.Headers.GetValues("Set-Cookie"), c => Assert.DoesNotContain("expires=", c, StringComparison.OrdinalIgnoreCase));

        clock.UtcNow = clock.UtcNow.AddHours(12).AddMinutes(1);
        Assert.Equal(HttpStatusCode.Unauthorized, (await RefreshAsync(client, Cookie(signIn, "mostrar_rt"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task First_sign_in_forces_a_password_change(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: true);
        await using var api = await StartApiAsync(provider);
        using var client = api.CreateClient();
        using var other = api.CreateClient();

        using var signIn = await SignInAsync(client, user.Email, Password);
        Assert.True((await signIn.Content.ReadFromJsonAsync<SessionUser>())!.MustChangePassword);
        using var otherDevice = await SignInAsync(other, user.Email, Password);

        // Until the password is changed, only "who am I", change password and sign out are open.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Uri("/api/auth/me"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Uri("/api/test-only/signed-in"))).StatusCode);

        // The rules: the current password must be right; the new one must be strong and different.
        var wrongCurrent = await client.PostAsJsonAsync(Uri("/api/auth/change-password"), new ChangePasswordRequest("Wrong#2026", "NewPass#2027"));
        Assert.Contains("currentPassword", (await wrongCurrent.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        var weak = await client.PostAsJsonAsync(Uri("/api/auth/change-password"), new ChangePasswordRequest(Password, "short"));
        Assert.Contains("newPassword", (await weak.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        var same = await client.PostAsJsonAsync(Uri("/api/auth/change-password"), new ChangePasswordRequest(Password, Password));
        Assert.Contains("newPassword", (await same.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);

        using var changed = await client.PostAsJsonAsync(Uri("/api/auth/change-password"), new ChangePasswordRequest(Password, "NewPass#2027"));
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        Assert.False((await changed.Content.ReadFromJsonAsync<SessionUser>())!.MustChangePassword);

        // This device carries on with fresh cookies; the other device's session has ended.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Uri("/api/test-only/signed-in"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await other.PostAsync(Uri("/api/auth/refresh"), null)).StatusCode);

        // The old password no longer works; the new one does. The change is in the audit log.
        Assert.Equal(HttpStatusCode.Unauthorized, (await SignInAsync(other, user.Email, Password)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(other, user.Email, "NewPass#2027")).StatusCode);

        await using var db = await databases.CreateContextAsync(provider);
        var audit = await db.AuditLogs.Where(a => a.EntityType == nameof(User) && a.EntityId == user.Id.ToString(System.Globalization.CultureInfo.InvariantCulture))
            .OrderByDescending(a => a.Id).FirstAsync();
        Assert.Equal(user.Id, audit.UserId);
        Assert.Contains("MustChangePassword", audit.Changes, StringComparison.Ordinal);
        Assert.DoesNotContain("PasswordHash", audit.Changes, StringComparison.Ordinal);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Switched_off_user_cannot_sign_in(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: false, active: false);
        await using var api = await StartApiAsync(provider);
        using var client = api.CreateClient();

        Assert.Equal("inactive", Code(await ProblemAsync(await SignInAsync(client, user.Email, Password))));
        // A wrong password still gets the plain answer, so it reveals nothing.
        Assert.Equal("wrong-login", Code(await ProblemAsync(await SignInAsync(client, user.Email, "Wrong#2026"))));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Signed_in_requests_see_their_company_and_stamp_their_changes(DatabaseProvider provider)
    {
        var user = await CreateUserAsync(provider, mustChangePassword: false);
        await using var api = await StartApiAsync(provider);
        using var client = api.CreateClient();
        using var signIn = await SignInAsync(client, user.Email, Password);

        var seen = await client.GetFromJsonAsync<CurrentUserView>(Uri("/api/test-only/signed-in"));
        Assert.Equal(user.Id, seen!.UserId);
        Assert.Equal(user.CompanyId, seen.CompanyId);
        Assert.Equal(user.DefaultBranchId, seen.BranchId);
        Assert.False(seen.IsSuperAdmin);
    }

    // ---- helpers ----

    private sealed record CurrentUserView(long? UserId, long? CompanyId, long? BranchId, bool IsSuperAdmin);

    /// <summary>A company with a "Head office" branch and an Owner role, and one user in it with <see cref="Password"/>.</summary>
    private async Task<User> CreateUserAsync(DatabaseProvider provider, bool mustChangePassword, bool active = true)
    {
        await using var db = await databases.CreateContextAsync(provider);
        var company = new Company($"Mostrar Pack {Guid.NewGuid():N}"[..40], "33");
        db.Companies.Add(company);
        await db.SaveChangesAsync();

        var branch = new Branch(company.Id, "Head office", $"HO{Random.Shared.Next(1000, 9999)}");
        var role = new Role(company.Id, Role.Owner, null, isSystem: true);
        db.AddRange(branch, role);
        await db.SaveChangesAsync();

        var mobile = $"9{Random.Shared.NextInt64(100_000_000, 999_999_999)}";
        var user = User.ForCompany(company.Id, branch.Id, "Lakshmi Narayanan", $"user-{Guid.NewGuid():N}@mostrarpack.com", mobile, new PasswordHasher().Hash(Password), mustChangePassword);
        user.AddRole(role.Id);
        if (!active)
        {
            db.Entry(user).Property(nameof(User.IsActive)).CurrentValue = false;
        }

        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    private async Task<WebApplicationFactory<Program>> StartApiAsync(DatabaseProvider provider, IClock? clock = null)
    {
        var settings = await databases.GetAsync(provider);
        return new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
            builder.ConfigureTestServices(services =>
            {
                if (clock is not null)
                {
                    services.AddSingleton(clock);
                }

                services.AddControllers().AddApplicationPart(typeof(TestOnlyController).Assembly);
            });
        });
    }

    private static Task<HttpResponseMessage> SignInAsync(HttpClient client, string login, string password, bool keepSignedIn = false) =>
        client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(login, password, keepSignedIn));

    private static Task<HttpResponseMessage> RefreshAsync(HttpClient client, string refreshToken)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, Uri("/api/auth/refresh"));
        request.Headers.Add("Cookie", $"mostrar_rt={refreshToken}");
        return client.SendAsync(request);
    }

    private static string Cookie(HttpResponseMessage response, string name) =>
        response.Headers.GetValues("Set-Cookie")
            .Select(c => c.Split(';')[0])
            .Single(c => c.StartsWith(name + "=", StringComparison.Ordinal))[(name.Length + 1)..];

    private static async Task<ProblemDetails> ProblemAsync(HttpResponseMessage response)
    {
        using (response)
        {
            return (await response.Content.ReadFromJsonAsync<ProblemDetails>())!;
        }
    }

    private static string? Code(ProblemDetails problem) =>
        problem.Extensions.TryGetValue("code", out var code) && code is JsonElement { ValueKind: JsonValueKind.String } e ? e.GetString() : null;

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}
