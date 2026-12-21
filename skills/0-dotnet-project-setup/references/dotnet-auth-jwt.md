# JWT Authentication Templates

Read in full when Auth = JWT (every website; the default). The normative rules are in `dotnet-rules.md` → Authentication (JWT); this file holds the verified implementation. Copy each file, replacing `<ProjectName>`. All of it was built and tested together (`dotnet build` 0 warnings, `dotnet test` green, and a smoke run against real SQL Server + db cache and PostgreSQL + Redis), so deviate only where a variant note says to.

## File map

The layout shown is Anemic + grouped by technical type. Variants:
- **Rich**: `IAuthSessionRepository` moves to `Domain/Interfaces/`; `AuthSession` becomes an aggregate with private setters, a `Start(...)` factory, `Rotate(...)` and `Revoke(...)` — the handlers below then call those methods instead of assigning fields. Everything else is unchanged.
- **Module-grouped**: the auth use cases form an `Auth` module (`Application/Modules/Auth/...`, `Api/Endpoints/Auth/` is already its own group folder).
- **PostgreSQL**: `AuthSessionConfiguration` uses `builder.HasKey(x => x.Id)` instead of `HasGuidKey`.

| Layer | Files |
|---|---|
| Domain | `Entities/AuthSession.cs` |
| Application | `Common/SecureToken.cs`, `Common/AuthSessionSettings.cs`; `Interfaces/IAuthSessionRepository.cs`, `IAuthSessionReadRepository.cs`, `IAuthSessionCache.cs`, `ITokenService.cs`, `IUserCredentialValidator.cs`; `Commands/Login*`, `RefreshToken*`, `Logout*`; `Queries/GetActiveAuthSession*`; `Validators/LoginCommandValidator.cs` |
| Infrastructure | `Auth/AuthSessionCache.cs`, `Auth/UserCredentialValidator.cs` (stub with `TODO: `) + registrations in `DependencyInjection.cs` |
| Persistence | `Configurations/AuthSessionConfiguration.cs`, `Repositories/AuthSessionRepository.cs`, `ReadRepositories/AuthSessionStrongReadRepository.cs` + `DbSet` and registrations; `AuthSessions` table in the `InitialCreate` migration |
| Api | `Auth/JwtOptions.cs`, `JwtAuthentication.cs`, `TokenService.cs`, `AuthCookies.cs`, `AuthTokenBody.cs`; `Middlewares/XsrfValidationMiddleware.cs`; `Endpoints/Auth/AuthGroup.cs`, `LoginEndpoint.cs`, `RefreshTokenEndpoint.cs`, `LogoutEndpoint.cs`; `Program.cs` and `appsettings*.json` additions |
| Tests | UnitTests `Auth/*`; IntegrationTests `Auth/*` |
| Docs | `docs/frontend-integration.md` from `frontend-integration-template.md` |

`ConcurrencyConflictException` and the `AppUnitOfWork` translation it relies on are part of the general UoW template (`dotnet-domain-template.cs`), not of this file.

## Known trade-offs

Record these in the README's authentication section so later readers know they were chosen deliberately:
- **Access token in the response body.** Bearer clients need it, which also means script injected by XSS can call refresh and carry the body token off-site. Damage is bounded by logout revoking the session and by the 2-hour idle timeout; CSP and output encoding are the real XSS defence.
- **No grace period on refresh reuse.** A lost refresh response or two tabs refreshing at once revokes the session; the frontend must keep refresh single-flight across tabs (see the frontend document).
- **db cache L2 with `DisableLocalCache`** costs one database round trip per authenticated request (plus one on a miss) — about the same as reading the session row directly. Switch the L2 to Redis when that load matters; it is a configuration change.

## Domain

`src/<ProjectName>.Domain/Entities/AuthSession.cs`:
```csharp
namespace <ProjectName>.Domain.Entities;

/// <summary>
/// 登入 session。access token 以 sid claim 指向它，每個 request 都會檢查它是否仍有效；
/// refresh token 與 XSRF token 只存 SHA-256 雜湊。
/// </summary>
public sealed class AuthSession
{
    /// <summary>sid：UUID V7，由應用程式指定。</summary>
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    /// <summary>目前這一代 refresh token 的雜湊；EF concurrency token，擋下併發的 refresh。</summary>
    public string RefreshTokenHash { get; set; } = string.Empty;

    /// <summary>上一代 refresh token 的雜湊；再次被使用即視為重複使用，撤銷整個 session。</summary>
    public string? PreviousRefreshTokenHash { get; set; }

    public string XsrfTokenHash { get; set; } = string.Empty;

    /// <summary>閒置到期時間；每次 refresh 重新起算。</summary>
    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
```

## Application

`src/<ProjectName>.Application/Common/SecureToken.cs`:
```csharp
using System.Security.Cryptography;
using System.Text;

namespace <ProjectName>.Application.Common;

/// <summary>refresh token 與 XSRF token 的產生、雜湊與比對。DB 只存雜湊，比對一律用固定時間比較。</summary>
public static class SecureToken
{
    /// <summary>產生 256 bits 的隨機值（base64url）。</summary>
    public static string Create() => Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    public static string Hash(string token)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public static bool Matches(string? token, string? expectedHash)
    {
        if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(expectedHash))
            return false;

        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(Hash(token)),
            Encoding.ASCII.GetBytes(expectedHash));
    }

    /// <summary>refresh token 格式為 {sid}.{隨機值}，用 sid 直接以主鍵找到 session。</summary>
    public static string CreateRefreshToken(Guid sessionId) => $"{sessionId:N}.{Create()}";

    public static bool TryReadSessionId(string? refreshToken, out Guid sessionId)
    {
        sessionId = Guid.Empty;
        var separator = refreshToken?.IndexOf('.') ?? -1;
        return separator > 0 && Guid.TryParseExact(refreshToken![..separator], "N", out sessionId);
    }

    private static string Base64UrlEncode(byte[] bytes)
        => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
```

`src/<ProjectName>.Application/Common/AuthSessionSettings.cs`:
```csharp
namespace <ProjectName>.Application.Common;

/// <summary>token 效期設定，由 Api 依 Jwt 設定區段建立後註冊為 singleton。</summary>
public sealed record AuthSessionSettings(TimeSpan AccessTokenLifetime, TimeSpan RefreshTokenIdleTimeout);
```

`src/<ProjectName>.Application/Interfaces/IAuthSessionRepository.cs`:
```csharp
using <ProjectName>.Domain.Entities;

namespace <ProjectName>.Application.Interfaces;

public interface IAuthSessionRepository
{
    Task<AuthSession?> GetByIdAsync(Guid id, CancellationToken cancellationToken);

    Task AddAsync(AuthSession session, CancellationToken cancellationToken);
}
```

`src/<ProjectName>.Application/Interfaces/IAuthSessionReadRepository.cs`:
```csharp
using <ProjectName>.Application.Queries;

namespace <ProjectName>.Application.Interfaces;

public interface IAuthSessionReadRepository
{
    Task<GetActiveAuthSessionResponse?> GetAsync(Guid sessionId, CancellationToken cancellationToken);
}
```

`src/<ProjectName>.Application/Interfaces/IAuthSessionCache.cs`:
```csharp
using <ProjectName>.Application.Queries;

namespace <ProjectName>.Application.Interfaces;

/// <summary>session 狀態的快取（HybridCache，只用 L2）。修改 session 的 command 在 commit 後必須呼叫 RemoveAsync。</summary>
public interface IAuthSessionCache
{
    ValueTask<GetActiveAuthSessionResponse?> GetOrCreateAsync(
        Guid sessionId,
        Func<CancellationToken, ValueTask<GetActiveAuthSessionResponse?>> factory,
        CancellationToken cancellationToken);

    ValueTask RemoveAsync(Guid sessionId, CancellationToken cancellationToken);
}
```

`src/<ProjectName>.Application/Interfaces/ITokenService.cs`:
```csharp
namespace <ProjectName>.Application.Interfaces;

public interface ITokenService
{
    /// <summary>簽發 access token（JWT，帶 sub 與 sid）。</summary>
    AccessToken IssueAccessToken(Guid userId, Guid sessionId);
}

public sealed record AccessToken(string Value, DateTimeOffset ExpiresAt);
```

`src/<ProjectName>.Application/Interfaces/IUserCredentialValidator.cs`:
```csharp
namespace <ProjectName>.Application.Interfaces;

public interface IUserCredentialValidator
{
    /// <summary>帳號密碼正確時回傳 userId，否則回傳 null。</summary>
    Task<Guid?> ValidateAsync(string account, string password, CancellationToken cancellationToken);
}
```

`src/<ProjectName>.Application/Commands/LoginCommand.cs`:
```csharp
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Domain.Common;

namespace <ProjectName>.Application.Commands;

public sealed record LoginCommand(string Account, string Password) : ICommand<Result<LoginResponse>>;

public sealed record LoginResponse(
    string AccessToken,
    DateTimeOffset AccessTokenExpiresAt,
    string RefreshToken,
    string XsrfToken,
    DateTimeOffset SessionExpiresAt);
```

`src/<ProjectName>.Application/Commands/LoginCommandHandler.cs`:
```csharp
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Common;
using <ProjectName>.Domain.Entities;

namespace <ProjectName>.Application.Commands;

public sealed class LoginCommandHandler(
    IUserCredentialValidator credentials,
    IAuthSessionRepository sessions,
    IUnitOfWork unitOfWork,
    ITokenService tokens,
    AuthSessionSettings settings,
    TimeProvider time)
    : ICommandHandler<LoginCommand, Result<LoginResponse>>
{
    public async Task<Result<LoginResponse>> HandleAsync(LoginCommand command, CancellationToken cancellationToken = default)
    {
        var userId = await credentials.ValidateAsync(command.Account, command.Password, cancellationToken);
        if (userId is null)
            return Result<LoginResponse>.Fail(ErrorType.Unauthorized, "帳號或密碼錯誤。");

        var now = time.GetUtcNow();
        var sessionId = Guid.CreateVersion7();
        var refreshToken = SecureToken.CreateRefreshToken(sessionId);
        var xsrfToken = SecureToken.Create();

        var session = new AuthSession
        {
            Id = sessionId,
            UserId = userId.Value,
            RefreshTokenHash = SecureToken.Hash(refreshToken),
            XsrfTokenHash = SecureToken.Hash(xsrfToken),
            ExpiresAt = now + settings.RefreshTokenIdleTimeout,
            CreatedAt = now,
        };
        await sessions.AddAsync(session, cancellationToken);
        await unitOfWork.CommitAsync(cancellationToken);

        var accessToken = tokens.IssueAccessToken(session.UserId, session.Id);
        return Result<LoginResponse>.Ok(new LoginResponse(
            accessToken.Value, accessToken.ExpiresAt, refreshToken, xsrfToken, session.ExpiresAt));
    }
}
```

`src/<ProjectName>.Application/Commands/RefreshTokenCommand.cs`:
```csharp
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Domain.Common;

namespace <ProjectName>.Application.Commands;

/// <param name="RefreshToken">refresh_token cookie 的值。</param>
/// <param name="XsrfToken">X-XSRF-TOKEN header 的值。</param>
public sealed record RefreshTokenCommand(string? RefreshToken, string? XsrfToken)
    : ICommand<Result<RefreshTokenResponse>>;

public sealed record RefreshTokenResponse(
    string AccessToken,
    DateTimeOffset AccessTokenExpiresAt,
    string RefreshToken,
    string XsrfToken,
    DateTimeOffset SessionExpiresAt);
```

`src/<ProjectName>.Application/Commands/RefreshTokenCommandHandler.cs`:
```csharp
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Common;

namespace <ProjectName>.Application.Commands;

/// <summary>
/// Refresh token rotation：每次 refresh 都換發新的 refresh token、access token 與 XSRF token。
/// 上一代 refresh token 再次出現即視為被盜用，撤銷整個 session（不設寬限期）。
/// </summary>
public sealed class RefreshTokenCommandHandler(
    IAuthSessionRepository sessions,
    IUnitOfWork unitOfWork,
    IAuthSessionCache sessionCache,
    ITokenService tokens,
    AuthSessionSettings settings,
    TimeProvider time)
    : ICommandHandler<RefreshTokenCommand, Result<RefreshTokenResponse>>
{
    private static readonly Result<RefreshTokenResponse> Rejected =
        Result<RefreshTokenResponse>.Fail(ErrorType.Unauthorized, "登入已失效，請重新登入。");

    public async Task<Result<RefreshTokenResponse>> HandleAsync(RefreshTokenCommand command, CancellationToken cancellationToken = default)
    {
        if (!SecureToken.TryReadSessionId(command.RefreshToken, out var sessionId))
            return Rejected;

        var session = await sessions.GetByIdAsync(sessionId, cancellationToken);
        var now = time.GetUtcNow();
        if (session is null || session.RevokedAt is not null || session.ExpiresAt <= now)
            return Rejected;

        // 重複使用偵測：瀏覽器手上只會有最新一代的 cookie，CSRF 無法送出舊 token，所以這裡不需要先驗 XSRF。
        if (SecureToken.Matches(command.RefreshToken, session.PreviousRefreshTokenHash))
        {
            session.RevokedAt = now;
            await CommitAndEvictAsync(session.Id, cancellationToken);
            return Rejected;
        }

        if (!SecureToken.Matches(command.RefreshToken, session.RefreshTokenHash)
            || !SecureToken.Matches(command.XsrfToken, session.XsrfTokenHash))
            return Rejected;

        var refreshToken = SecureToken.CreateRefreshToken(session.Id);
        var xsrfToken = SecureToken.Create();
        session.PreviousRefreshTokenHash = session.RefreshTokenHash;
        session.RefreshTokenHash = SecureToken.Hash(refreshToken);
        session.XsrfTokenHash = SecureToken.Hash(xsrfToken);
        session.ExpiresAt = now + settings.RefreshTokenIdleTimeout;

        try
        {
            await CommitAndEvictAsync(session.Id, cancellationToken);
        }
        catch (ConcurrencyConflictException)
        {
            // 另一個 request 已用同一代 token 完成 refresh。
            return Rejected;
        }

        var accessToken = tokens.IssueAccessToken(session.UserId, session.Id);
        return Result<RefreshTokenResponse>.Ok(new RefreshTokenResponse(
            accessToken.Value, accessToken.ExpiresAt, refreshToken, xsrfToken, session.ExpiresAt));
    }

    private async Task CommitAndEvictAsync(Guid sessionId, CancellationToken cancellationToken)
    {
        await unitOfWork.CommitAsync(cancellationToken);
        await sessionCache.RemoveAsync(sessionId, cancellationToken);
    }
}
```

`src/<ProjectName>.Application/Commands/LogoutCommand.cs`:
```csharp
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Domain.Common;

namespace <ProjectName>.Application.Commands;

/// <param name="RefreshToken">refresh_token cookie 的值。</param>
/// <param name="XsrfToken">X-XSRF-TOKEN header 的值。</param>
public sealed record LogoutCommand(string? RefreshToken, string? XsrfToken) : ICommand<Result>;
```

`src/<ProjectName>.Application/Commands/LogoutCommandHandler.cs`:
```csharp
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Common;

namespace <ProjectName>.Application.Commands;

/// <summary>撤銷 session：refresh token 與所有已簽發的 access token 立即失效。冪等。</summary>
public sealed class LogoutCommandHandler(
    IAuthSessionRepository sessions,
    IUnitOfWork unitOfWork,
    IAuthSessionCache sessionCache,
    TimeProvider time)
    : ICommandHandler<LogoutCommand, Result>
{
    public async Task<Result> HandleAsync(LogoutCommand command, CancellationToken cancellationToken = default)
    {
        if (!SecureToken.TryReadSessionId(command.RefreshToken, out var sessionId))
            return Result.Ok();

        var session = await sessions.GetByIdAsync(sessionId, cancellationToken);
        if (session is null || session.RevokedAt is not null
            || !SecureToken.Matches(command.RefreshToken, session.RefreshTokenHash))
            return Result.Ok();

        // 擋下跨站偽造的登出：沒有正確 XSRF token 就不撤銷，也不清除 cookie。
        if (!SecureToken.Matches(command.XsrfToken, session.XsrfTokenHash))
            return Result.Fail(ErrorType.Unauthorized, "XSRF token 驗證失敗。");

        session.RevokedAt = time.GetUtcNow();
        await unitOfWork.CommitAsync(cancellationToken);
        await sessionCache.RemoveAsync(session.Id, cancellationToken);
        return Result.Ok();
    }
}
```

`src/<ProjectName>.Application/Queries/GetActiveAuthSessionQuery.cs`:
```csharp
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Domain.Common;

namespace <ProjectName>.Application.Queries;

public sealed record GetActiveAuthSessionQuery(Guid SessionId) : IQuery<Result<GetActiveAuthSessionResponse>>;

public sealed record GetActiveAuthSessionResponse(
    Guid SessionId,
    Guid UserId,
    string XsrfTokenHash,
    DateTimeOffset ExpiresAt,
    DateTimeOffset? RevokedAt);
```

`src/<ProjectName>.Application/Queries/GetActiveAuthSessionQueryHandler.cs`:
```csharp
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Common;
using Microsoft.Extensions.DependencyInjection;

namespace <ProjectName>.Application.Queries;

/// <summary>每個帶 access token 的 request 都會呼叫，確認 token 所屬的 session 仍有效。</summary>
public sealed class GetActiveAuthSessionQueryHandler(
    IAuthSessionCache sessionCache,
    // Strong consistency, case (5)：讀取 session 的目前狀態；logout 後必須立即失效，不能讀落後的 replica。
    [FromKeyedServices("strong")] IAuthSessionReadRepository sessions,
    TimeProvider time)
    : IQueryHandler<GetActiveAuthSessionQuery, Result<GetActiveAuthSessionResponse>>
{
    public async Task<Result<GetActiveAuthSessionResponse>> HandleAsync(GetActiveAuthSessionQuery query, CancellationToken cancellationToken = default)
    {
        var session = await sessionCache.GetOrCreateAsync(
            query.SessionId,
            async ct => await sessions.GetAsync(query.SessionId, ct),
            cancellationToken);

        if (session is null || session.RevokedAt is not null || session.ExpiresAt <= time.GetUtcNow())
            return Result<GetActiveAuthSessionResponse>.Fail(ErrorType.Unauthorized, "登入已失效，請重新登入。");

        return Result<GetActiveAuthSessionResponse>.Ok(session);
    }
}
```

`src/<ProjectName>.Application/Validators/LoginCommandValidator.cs`:
```csharp
using <ProjectName>.Application.Commands;
using FluentValidation;

namespace <ProjectName>.Application.Validators;

public sealed class LoginCommandValidator : AbstractValidator<LoginCommand>
{
    public LoginCommandValidator()
    {
        RuleFor(x => x.Account).NotEmpty().MaximumLength(256);
        RuleFor(x => x.Password).NotEmpty().MaximumLength(256);
    }
}
```

## Infrastructure

`src/<ProjectName>.Infrastructure/Auth/AuthSessionCache.cs`:
```csharp
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Application.Queries;
using Microsoft.Extensions.Caching.Hybrid;

namespace <ProjectName>.Infrastructure.Auth;

public sealed class AuthSessionCache(HybridCache cache, AuthSessionSettings settings) : IAuthSessionCache
{
    public ValueTask<GetActiveAuthSessionResponse?> GetOrCreateAsync(
        Guid sessionId,
        Func<CancellationToken, ValueTask<GetActiveAuthSessionResponse?>> factory,
        CancellationToken cancellationToken)
        => cache.GetOrCreateAsync(
            Key(sessionId),
            factory,
            new HybridCacheEntryOptions
            {
                // 只用 L2：HybridCache 沒有 backplane，L1 不會跨機器失效，logout 就無法立即生效。
                Flags = HybridCacheEntryFlags.DisableLocalCache,
                // 刪除 cache 失敗時，過期資料最多殘留一個 access token 效期。
                Expiration = settings.AccessTokenLifetime,
            },
            cancellationToken: cancellationToken);

    public ValueTask RemoveAsync(Guid sessionId, CancellationToken cancellationToken)
        => cache.RemoveAsync(Key(sessionId), cancellationToken);

    private static string Key(Guid sessionId) => $"auth:session:{sessionId:N}";
}
```

`src/<ProjectName>.Infrastructure/Auth/UserCredentialValidator.cs`:
```csharp
using <ProjectName>.Application.Interfaces;

namespace <ProjectName>.Infrastructure.Auth;

public sealed class UserCredentialValidator : IUserCredentialValidator
{
    public Task<Guid?> ValidateAsync(string account, string password, CancellationToken cancellationToken)
        // TODO: 依專案的使用者模型驗證帳號密碼，正確時回傳 userId，錯誤時回傳 null
        => throw new NotImplementedException("尚未實作帳號密碼驗證。");
}
```

Add to `AddInfrastructure()` (after the HybridCache registration from `dotnet-scaffold.md` → HybridCache):
```csharp
        // 驗證（JWT）
        services.AddSingleton<IAuthSessionCache, AuthSessionCache>();
        services.AddScoped<IUserCredentialValidator, UserCredentialValidator>();
```

## Persistence

Add to `AppDbContext`:
```csharp
    public DbSet<AuthSession> AuthSessions => Set<AuthSession>();
```

`src/<ProjectName>.Persistence/Configurations/AuthSessionConfiguration.cs`:
```csharp
using <ProjectName>.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace <ProjectName>.Persistence.Configurations;

internal sealed class AuthSessionConfiguration : IEntityTypeConfiguration<AuthSession>
{
    public void Configure(EntityTypeBuilder<AuthSession> builder)
    {
        builder.ToTable("AuthSessions");
        builder.HasGuidKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever(); // sid 由應用程式以 Guid.CreateVersion7() 指定

        // SHA-256 hex = 64 字元
        builder.Property(x => x.RefreshTokenHash).HasMaxLength(64).IsRequired()
            .IsConcurrencyToken(); // 併發的 refresh 只有一個能 commit
        builder.Property(x => x.PreviousRefreshTokenHash).HasMaxLength(64);
        builder.Property(x => x.XsrfTokenHash).HasMaxLength(64).IsRequired();
        builder.HasIndex(x => x.UserId);
    }
}
```

`src/<ProjectName>.Persistence/Repositories/AuthSessionRepository.cs`:
```csharp
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Entities;

namespace <ProjectName>.Persistence.Repositories;

public sealed class AuthSessionRepository(WriteDbContext db) : IAuthSessionRepository
{
    public async Task<AuthSession?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
        => await db.AuthSessions.FindAsync([id], cancellationToken);

    public async Task AddAsync(AuthSession session, CancellationToken cancellationToken)
        => await db.AuthSessions.AddAsync(session, cancellationToken);
}
```

`src/<ProjectName>.Persistence/ReadRepositories/AuthSessionStrongReadRepository.cs`:
```csharp
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Application.Queries;
using Microsoft.EntityFrameworkCore;

namespace <ProjectName>.Persistence.ReadRepositories;

/// <summary>
/// 綁 Write 連線的讀取實作（strong consistency, case 5：session 的目前狀態）。
/// session 只有這一個讀取需求，所以沒有 ReadDbContext 版本，只以 keyed service "strong" 註冊。
/// </summary>
public sealed class AuthSessionStrongReadRepository(WriteDbContext db) : IAuthSessionReadRepository
{
    public Task<GetActiveAuthSessionResponse?> GetAsync(Guid sessionId, CancellationToken cancellationToken)
        => db.AuthSessions.AsNoTracking()
            .Where(x => x.Id == sessionId)
            .Select(x => new GetActiveAuthSessionResponse(x.Id, x.UserId, x.XsrfTokenHash, x.ExpiresAt, x.RevokedAt))
            .SingleOrDefaultAsync(cancellationToken);
}
```

Add to `AddPersistence()`:
```csharp
        services.AddScoped<IAuthSessionRepository, AuthSessionRepository>();
        services.AddKeyedScoped<IAuthSessionReadRepository, AuthSessionStrongReadRepository>("strong");
```

The `AuthSessions` table goes into the `InitialCreate` migration (`dotnet-scaffold.md` → HybridCache → Cache table and first migration).

## Api

`src/<ProjectName>.Api/Auth/JwtOptions.cs`:
```csharp
namespace <ProjectName>.Api.Auth;

/// <summary>appsettings 的 Jwt 區段。</summary>
internal sealed class JwtOptions
{
    internal const string SectionName = "Jwt";

    /// <summary>appsettings.Development.json 裡的開發用假金鑰；非 Development 環境使用它會啟動失敗。</summary>
    internal const string DevelopmentSigningKey = "dev-only-signing-key-DO-NOT-USE-IN-PRODUCTION-0123456789";

    public string Issuer { get; set; } = string.Empty;
    public string Audience { get; set; } = string.Empty;

    /// <summary>HS256 金鑰，至少 32 bytes。正式環境只能由環境變數 Jwt__SigningKey 或 secret manager 注入。</summary>
    public string SigningKey { get; set; } = string.Empty;

    public int AccessTokenMinutes { get; set; } = 15;

    /// <summary>refresh token 閒置效期；每次 refresh 重新起算，不設絕對效期。</summary>
    public int RefreshTokenIdleMinutes { get; set; } = 120;
}
```

`src/<ProjectName>.Api/Auth/JwtAuthentication.cs`:
```csharp
using System.Text;
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Cqrs;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Application.Queries;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Microsoft.Net.Http.Headers;

namespace <ProjectName>.Api.Auth;

internal static class JwtAuthentication
{
    /// <summary>HttpContext.Items 的 key：本次 request 是用 access_token cookie 驗證的。</summary>
    internal const string CookieAuthenticatedItem = "auth.cookie";

    /// <summary>HttpContext.Items 的 key：本次 request 的 session（GetActiveAuthSessionResponse）。</summary>
    internal const string SessionItem = "auth.session";

    private const int MinimumSigningKeyBytes = 32;

    internal static IServiceCollection AddJwtAuthentication(this IServiceCollection services)
    {
        // 設定一律延遲讀取（IOptions），整合測試以 UseSetting 注入的值才會生效。
        services.AddOptions<JwtOptions>()
            .BindConfiguration(JwtOptions.SectionName)
            .Validate<IHostEnvironment>(IsSigningKeyAllowed,
                $"Jwt:SigningKey 必須至少 {MinimumSigningKeyBytes} bytes，且非 Development 環境不得使用開發用假金鑰。")
            .ValidateOnStart();

        services.AddSingleton(sp =>
        {
            var jwt = sp.GetRequiredService<IOptions<JwtOptions>>().Value;
            return new AuthSessionSettings(
                TimeSpan.FromMinutes(jwt.AccessTokenMinutes),
                TimeSpan.FromMinutes(jwt.RefreshTokenIdleMinutes));
        });
        services.AddSingleton<ITokenService, TokenService>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<IOptions<JwtOptions>>((options, jwtOptions) =>
            {
                var jwt = jwtOptions.Value;
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidIssuer = jwt.Issuer,
                    ValidAudience = jwt.Audience,
                    IssuerSigningKey = CreateSigningKey(jwt.SigningKey),
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
                    ClockSkew = TimeSpan.FromSeconds(30),
                    NameClaimType = JwtRegisteredClaimNames.Sub,
                };
                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = ReadTokenAsync,
                    OnTokenValidated = ValidateSessionAsync,
                };
            });

        // 所有端點預設都要登入；公開端點必須明確標示 AllowAnonymous。
        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

        return services;
    }

    internal static SymmetricSecurityKey CreateSigningKey(string signingKey)
        => new(Encoding.UTF8.GetBytes(signingKey));

    private static bool IsSigningKeyAllowed(JwtOptions options, IHostEnvironment environment)
        => Encoding.UTF8.GetByteCount(options.SigningKey) >= MinimumSigningKeyBytes
            && (environment.IsDevelopment() || options.SigningKey != JwtOptions.DevelopmentSigningKey);

    /// <summary>先看 Authorization header；沒有才讀 access_token cookie，並標記為 cookie 驗證（之後要檢查 XSRF）。</summary>
    private static Task ReadTokenAsync(MessageReceivedContext context)
    {
        var request = context.Request;
        if (!request.Headers.ContainsKey(HeaderNames.Authorization)
            && request.Cookies.TryGetValue(AuthCookies.AccessToken, out var token)
            && !string.IsNullOrEmpty(token))
        {
            context.Token = token;
            context.HttpContext.Items[CookieAuthenticatedItem] = true;
        }

        return Task.CompletedTask;
    }

    /// <summary>JWT 簽章與效期通過後，再確認 sid 指向的 session 仍有效（logout 後立即失效）。</summary>
    private static async Task ValidateSessionAsync(TokenValidatedContext context)
    {
        var principal = context.Principal!;
        if (!Guid.TryParse(principal.FindFirst(JwtRegisteredClaimNames.Sid)?.Value, out var sessionId)
            || !Guid.TryParse(principal.FindFirst(JwtRegisteredClaimNames.Sub)?.Value, out var userId))
        {
            context.Fail("access token 缺少 sid 或 sub。");
            return;
        }

        var queries = context.HttpContext.RequestServices.GetRequiredService<IQueryDispatcher>();
        var result = await queries.DispatchAsync(new GetActiveAuthSessionQuery(sessionId), context.HttpContext.RequestAborted);
        if (result.IsFailure || result.Value!.UserId != userId)
        {
            context.Fail("session 已失效。");
            return;
        }

        context.HttpContext.Items[SessionItem] = result.Value;
    }
}
```

`src/<ProjectName>.Api/Auth/TokenService.cs`:
```csharp
using System.Security.Claims;
using System.Text;
using <ProjectName>.Application.Interfaces;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace <ProjectName>.Api.Auth;

internal sealed class TokenService(IOptions<JwtOptions> options, TimeProvider time) : ITokenService
{
    private static readonly JsonWebTokenHandler Handler = new();

    public AccessToken IssueAccessToken(Guid userId, Guid sessionId)
    {
        var jwt = options.Value;
        var now = time.GetUtcNow();
        var expiresAt = now.AddMinutes(jwt.AccessTokenMinutes);

        var token = Handler.CreateToken(new SecurityTokenDescriptor
        {
            Issuer = jwt.Issuer,
            Audience = jwt.Audience,
            IssuedAt = now.UtcDateTime,
            NotBefore = now.UtcDateTime,
            Expires = expiresAt.UtcDateTime,
            Subject = new ClaimsIdentity(
            [
                new Claim(JwtRegisteredClaimNames.Sub, userId.ToString()),
                new Claim(JwtRegisteredClaimNames.Sid, sessionId.ToString()),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.CreateVersion7().ToString()), // 每次簽發的 token 都不同
            ]),
            SigningCredentials = new SigningCredentials(
                JwtAuthentication.CreateSigningKey(jwt.SigningKey), SecurityAlgorithms.HmacSha256),
        });

        return new AccessToken(token, expiresAt);
    }
}
```

`src/<ProjectName>.Api/Auth/AuthCookies.cs`:
```csharp
using <ProjectName>.Api.Endpoints.Auth;

namespace <ProjectName>.Api.Auth;

/// <summary>
/// 驗證相關 cookie 的唯一寫入／刪除點。
/// 一律 SameSite=Lax；HttpOnly 只有 XSRF-TOKEN 例外（前端 JS 必須讀得到它）；
/// Secure 只有 Development 走 HTTP 時為 false。
/// </summary>
internal static class AuthCookies
{
    internal const string AccessToken = "access_token";
    internal const string RefreshToken = "refresh_token";
    internal const string XsrfToken = "XSRF-TOKEN";
    internal const string XsrfHeader = "X-XSRF-TOKEN";

    internal static void Append(
        HttpContext http,
        string accessToken,
        DateTimeOffset accessTokenExpiresAt,
        string refreshToken,
        string xsrfToken,
        DateTimeOffset sessionExpiresAt)
    {
        var cookies = http.Response.Cookies;
        cookies.Append(AccessToken, accessToken, Options(http, "/", httpOnly: true, accessTokenExpiresAt));
        // refresh token 只送往 refresh／logout 端點
        cookies.Append(RefreshToken, refreshToken, Options(http, AuthGroup.RoutePrefix, httpOnly: true, sessionExpiresAt));
        // refresh 時一定要帶 XSRF token，所以效期跟 refresh token 一樣
        cookies.Append(XsrfToken, xsrfToken, Options(http, "/", httpOnly: false, sessionExpiresAt));
    }

    /// <summary>刪除時 Path 必須和寫入時相同，否則刪不掉。</summary>
    internal static void Delete(HttpContext http)
    {
        var cookies = http.Response.Cookies;
        cookies.Delete(AccessToken, Options(http, "/", httpOnly: true, expires: null));
        cookies.Delete(RefreshToken, Options(http, AuthGroup.RoutePrefix, httpOnly: true, expires: null));
        cookies.Delete(XsrfToken, Options(http, "/", httpOnly: false, expires: null));
    }

    /// <summary>只有 Development 允許走 HTTP；其他環境一律 Secure。</summary>
    internal static bool UseSecure(HttpContext http)
        => http.RequestServices.GetRequiredService<IWebHostEnvironment>().IsDevelopment()
            ? http.Request.IsHttps
            : true;

    private static CookieOptions Options(HttpContext http, string path, bool httpOnly, DateTimeOffset? expires) => new()
    {
        HttpOnly = httpOnly,
        Secure = UseSecure(http),
        SameSite = SameSiteMode.Lax,
        Path = path,
        Expires = expires,
        IsEssential = true,
    };
}
```

`src/<ProjectName>.Api/Auth/AuthTokenBody.cs`:
```csharp
namespace <ProjectName>.Api.Auth;

/// <summary>login／refresh 的回應 body，給 Bearer client 使用。refresh token 只放在 cookie，永遠不放進 body。</summary>
internal sealed record AuthTokenBody(string AccessToken, DateTimeOffset AccessTokenExpiresAt, string XsrfToken);
```

`src/<ProjectName>.Api/Middlewares/XsrfValidationMiddleware.cs`:
```csharp
using <ProjectName>.Api.Auth;
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Queries;

namespace <ProjectName>.Api.Middlewares;

/// <summary>
/// 以 access_token cookie 驗證的 POST／PUT／PATCH／DELETE，必須帶 X-XSRF-TOKEN header，
/// 且雜湊等於 session 的 XsrfTokenHash；否則回 403。以 Bearer header 驗證的 request 不檢查。
/// 必須放在 UseAuthentication 之後、UseAuthorization 之前。
/// </summary>
internal sealed class XsrfValidationMiddleware(RequestDelegate next, IProblemDetailsService problemDetails)
{
    public async Task InvokeAsync(HttpContext http)
    {
        if (RequiresXsrfToken(http) && !HasValidXsrfToken(http))
        {
            http.Response.StatusCode = StatusCodes.Status403Forbidden;
            await problemDetails.WriteAsync(new ProblemDetailsContext
            {
                HttpContext = http,
                ProblemDetails =
                {
                    Status = StatusCodes.Status403Forbidden,
                    Title = "Forbidden",
                    Detail = "XSRF token 驗證失敗。",
                },
            });
            return;
        }

        await next(http);
    }

    private static bool RequiresXsrfToken(HttpContext http)
        => !(HttpMethods.IsGet(http.Request.Method)
                || HttpMethods.IsHead(http.Request.Method)
                || HttpMethods.IsOptions(http.Request.Method)
                || HttpMethods.IsTrace(http.Request.Method))
            && http.Items.ContainsKey(JwtAuthentication.CookieAuthenticatedItem)
            && http.User.Identity?.IsAuthenticated == true;

    private static bool HasValidXsrfToken(HttpContext http)
        => http.Items[JwtAuthentication.SessionItem] is GetActiveAuthSessionResponse session
            && SecureToken.Matches(http.Request.Headers[AuthCookies.XsrfHeader].ToString(), session.XsrfTokenHash);
}
```

`src/<ProjectName>.Api/Endpoints/Auth/AuthGroup.cs`:
```csharp
namespace <ProjectName>.Api.Endpoints.Auth;

internal static class AuthGroup
{
    /// <summary>也是 refresh_token cookie 的 Path：refresh token 只會送往這個前綴底下的端點。</summary>
    internal const string RoutePrefix = "/api/auth";

    internal static void MapAuthGroup(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup(RoutePrefix).WithTags("Auth").AllowAnonymous();

        group.MapEndpoint<LoginEndpoint>()
             .MapEndpoint<RefreshTokenEndpoint>()
             .MapEndpoint<LogoutEndpoint>();
    }
}
```

`src/<ProjectName>.Api/Endpoints/Auth/LoginEndpoint.cs`:
```csharp
using <ProjectName>.Api.Auth;
using <ProjectName>.Application.Commands;
using <ProjectName>.Application.Cqrs;
using FluentValidation;

namespace <ProjectName>.Api.Endpoints.Auth;

internal sealed class LoginEndpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder group) => group
        .MapPost("/login", HandleAsync)
        .WithName("Login")
        .WithSummary("登入")
        .WithDescription("驗證帳號密碼，建立 session，並以 cookie 發放 access token、refresh token 與 XSRF token。body 只接受 application/json。");

    private static async Task<IResult> HandleAsync(
        LoginRequest req,
        IValidator<LoginCommand> validator,
        ICommandDispatcher commands,
        HttpContext http,
        CancellationToken ct)
    {
        var command = new LoginCommand(req.Account, req.Password);

        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
            return Results.ValidationProblem(validation.ToDictionary());

        var result = await commands.DispatchAsync(command, ct);
        if (result.IsFailure)
            return result.Error!.ToProblem();

        var tokens = result.Value!;
        AuthCookies.Append(http, tokens.AccessToken, tokens.AccessTokenExpiresAt,
            tokens.RefreshToken, tokens.XsrfToken, tokens.SessionExpiresAt);
        return Results.Ok(new AuthTokenBody(tokens.AccessToken, tokens.AccessTokenExpiresAt, tokens.XsrfToken));
    }
}

internal sealed record LoginRequest(string Account, string Password);
```

`src/<ProjectName>.Api/Endpoints/Auth/RefreshTokenEndpoint.cs`:
```csharp
using <ProjectName>.Api.Auth;
using <ProjectName>.Application.Commands;
using <ProjectName>.Application.Cqrs;

namespace <ProjectName>.Api.Endpoints.Auth;

internal sealed class RefreshTokenEndpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder group) => group
        .MapPost("/refresh", HandleAsync)
        .WithName("RefreshToken")
        .WithSummary("換發 token")
        .WithDescription("以 refresh_token cookie 與 X-XSRF-TOKEN header 換發新的 access token、refresh token 與 XSRF token。失敗時回 401 並清除驗證 cookie。");

    private static async Task<IResult> HandleAsync(
        HttpContext http,
        ICommandDispatcher commands,
        CancellationToken ct)
    {
        var command = new RefreshTokenCommand(
            http.Request.Cookies[AuthCookies.RefreshToken],
            http.Request.Headers[AuthCookies.XsrfHeader].ToString());

        var result = await commands.DispatchAsync(command, ct);
        if (result.IsFailure)
        {
            AuthCookies.Delete(http);
            return result.Error!.ToProblem();
        }

        var tokens = result.Value!;
        AuthCookies.Append(http, tokens.AccessToken, tokens.AccessTokenExpiresAt,
            tokens.RefreshToken, tokens.XsrfToken, tokens.SessionExpiresAt);
        return Results.Ok(new AuthTokenBody(tokens.AccessToken, tokens.AccessTokenExpiresAt, tokens.XsrfToken));
    }
}
```

`src/<ProjectName>.Api/Endpoints/Auth/LogoutEndpoint.cs`:
```csharp
using <ProjectName>.Api.Auth;
using <ProjectName>.Application.Commands;
using <ProjectName>.Application.Cqrs;

namespace <ProjectName>.Api.Endpoints.Auth;

internal sealed class LogoutEndpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder group) => group
        .MapPost("/logout", HandleAsync)
        .WithName("Logout")
        .WithSummary("登出")
        .WithDescription("撤銷 session，refresh token 與已簽發的 access token 立即失效，並清除驗證 cookie。冪等。");

    private static async Task<IResult> HandleAsync(
        HttpContext http,
        ICommandDispatcher commands,
        CancellationToken ct)
    {
        var command = new LogoutCommand(
            http.Request.Cookies[AuthCookies.RefreshToken],
            http.Request.Headers[AuthCookies.XsrfHeader].ToString());

        var result = await commands.DispatchAsync(command, ct);
        if (result.IsFailure)
            return result.Error!.ToProblem();

        AuthCookies.Delete(http);
        return Results.NoContent();
    }
}
```

### `Program.cs` additions

Apply to the template in `dotnet-scaffold.md` → Api Entry Point. Usings: `<ProjectName>.Api.Auth`, `<ProjectName>.Api.Endpoints.Auth`, `<ProjectName>.Api.Middlewares`, `Microsoft.AspNetCore.Cors.Infrastructure`, plus the validator/handler namespaces used below.

Services, after `AddInfrastructure(...)`:
```csharp
    builder.Services.AddValidatorsFromAssembly(typeof(LoginCommandValidator).Assembly);
    builder.Services.AddCqrs(typeof(LoginCommandHandler).Assembly);

    // 驗證（JWT）：先看 Authorization header，沒有才讀 access_token cookie；所有端點預設都要登入
    builder.Services.AddJwtAuthentication();

    // 開發環境 CORS：前後端都在 localhost、port 不同時屬於跨 origin。
    // 只允許 Cors:AllowedOrigins（只寫在 appsettings.Development.json）明確列出的前端網址；正式環境不註冊 CORS。
    if (builder.Environment.IsDevelopment())
    {
        builder.Services.AddCors();
        builder.Services.AddOptions<CorsOptions>()
            .Configure<IConfiguration>((options, configuration) => options.AddDefaultPolicy(policy => policy
                .WithOrigins(configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
                .AllowCredentials()
                .WithMethods("GET", "POST", "PUT", "PATCH", "DELETE")
                .WithHeaders("Content-Type", "Authorization", AuthCookies.XsrfHeader)));
    }
```

Pipeline — replace the template's block from `if (app.Environment.IsDevelopment())` through the Route Group comment with:
```csharp
    if (app.Environment.IsDevelopment())
    {
        app.MapOpenApi().AllowAnonymous();
        app.MapScalarApiReference().AllowAnonymous(); // Scalar UI 預設路徑：/scalar/v1
    }
    else
    {
        app.UseHsts(); // 只有 Development 允許 HTTP
    }

    app.UseSerilogRequestLogging(options =>
    {
        options.MessageTemplate = "HTTP {RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0.0000} ms";
    });

    app.UseHttpsRedirection();

    if (app.Environment.IsDevelopment())
    {
        app.UseCors(); // 必須在 UseAuthentication 之前：preflight 先由 CORS 處理，不會被 fallback policy 擋下
    }

    app.UseAuthentication();
    app.UseMiddleware<XsrfValidationMiddleware>(); // 以 cookie 驗證的寫入請求必須帶 X-XSRF-TOKEN
    app.UseAuthorization();

    app.MapAuthGroup();
    // TODO: 在此掛載各資源的 Route Group，例如 app.MapArticlesGroup();
```

### `appsettings` additions

`appsettings.json`:
```json
  "Jwt": {
    "Issuer": "<ProjectName>",
    "Audience": "<ProjectName>",
    "SigningKey": "",
    "AccessTokenMinutes": 15,
    "RefreshTokenIdleMinutes": 120
  }
```

`appsettings.Development.json` — the signing key is a committed placeholder so a fresh clone runs without setup; it must equal `JwtOptions.DevelopmentSigningKey`, which outside Development fails startup:
```json
  "Jwt": {
    "SigningKey": "dev-only-signing-key-DO-NOT-USE-IN-PRODUCTION-0123456789"
  },
  "Cors": {
    "AllowedOrigins": [ "http://localhost:5173" ]
  }
```

Production injects `Jwt__SigningKey` (≥ 32 bytes, random) from an environment variable or secret manager.

## Tests

### UnitTests

`tests/<ProjectName>.UnitTests/Auth/ManualTimeProvider.cs`:
```csharp
namespace <ProjectName>.UnitTests.Auth;

/// <summary>測試用時鐘：時間只在呼叫 Advance 時前進。</summary>
public sealed class ManualTimeProvider(DateTimeOffset start) : TimeProvider
{
    private DateTimeOffset _now = start;

    public override DateTimeOffset GetUtcNow() => _now;

    public void Advance(TimeSpan delta) => _now += delta;
}
```

`tests/<ProjectName>.UnitTests/Auth/LoginCommandHandlerTests.cs`:
```csharp
using <ProjectName>.Application.Commands;
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Common;
using <ProjectName>.Domain.Entities;
using NSubstitute;

namespace <ProjectName>.UnitTests.Auth;

public sealed class LoginCommandHandlerTests
{
    private static readonly AuthSessionSettings Settings = new(TimeSpan.FromMinutes(15), TimeSpan.FromMinutes(120));

    private readonly ManualTimeProvider _time = new(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));
    private readonly IUserCredentialValidator _credentials = Substitute.For<IUserCredentialValidator>();
    private readonly IAuthSessionRepository _sessions = Substitute.For<IAuthSessionRepository>();
    private readonly IUnitOfWork _unitOfWork = Substitute.For<IUnitOfWork>();
    private readonly ITokenService _tokens = Substitute.For<ITokenService>();

    private LoginCommandHandler CreateHandler() => new(_credentials, _sessions, _unitOfWork, _tokens, Settings, _time);

    [Fact]
    public async Task 帳密正確時建立只存雜湊的_session()
    {
        var userId = Guid.CreateVersion7();
        _credentials.ValidateAsync("user", "pass", Arg.Any<CancellationToken>()).Returns(userId);
        _tokens.IssueAccessToken(userId, Arg.Any<Guid>()).Returns(new AccessToken("access", _time.GetUtcNow().AddMinutes(15)));
        AuthSession? added = null;
        await _sessions.AddAsync(Arg.Do<AuthSession>(s => added = s), Arg.Any<CancellationToken>());

        var result = await CreateHandler().HandleAsync(new LoginCommand("user", "pass"), TestContext.Current.CancellationToken);

        Assert.True(result.IsSuccess);
        Assert.NotNull(added);
        Assert.Equal(userId, added.UserId);
        Assert.True(SecureToken.TryReadSessionId(result.Value!.RefreshToken, out var sessionId));
        Assert.Equal(added.Id, sessionId);
        Assert.Equal(SecureToken.Hash(result.Value.RefreshToken), added.RefreshTokenHash);
        Assert.Equal(SecureToken.Hash(result.Value.XsrfToken), added.XsrfTokenHash);
        Assert.Equal(_time.GetUtcNow() + Settings.RefreshTokenIdleTimeout, added.ExpiresAt);
        await _unitOfWork.Received(1).CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task 帳密錯誤時回傳_Unauthorized_且不建立_session()
    {
        _credentials.ValidateAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns((Guid?)null);

        var result = await CreateHandler().HandleAsync(new LoginCommand("user", "wrong"), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, result.Error!.Type);
        await _sessions.DidNotReceive().AddAsync(Arg.Any<AuthSession>(), Arg.Any<CancellationToken>());
    }
}
```

`tests/<ProjectName>.UnitTests/Auth/RefreshTokenCommandHandlerTests.cs`:
```csharp
using <ProjectName>.Application.Commands;
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Common;
using <ProjectName>.Domain.Entities;
using NSubstitute;
using NSubstitute.ExceptionExtensions;

namespace <ProjectName>.UnitTests.Auth;

public sealed class RefreshTokenCommandHandlerTests
{
    private static readonly AuthSessionSettings Settings = new(TimeSpan.FromMinutes(15), TimeSpan.FromMinutes(120));

    private readonly ManualTimeProvider _time = new(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));
    private readonly IAuthSessionRepository _sessions = Substitute.For<IAuthSessionRepository>();
    private readonly IUnitOfWork _unitOfWork = Substitute.For<IUnitOfWork>();
    private readonly IAuthSessionCache _cache = Substitute.For<IAuthSessionCache>();
    private readonly ITokenService _tokens = Substitute.For<ITokenService>();

    private readonly AuthSession _session;
    private readonly string _refreshToken;
    private readonly string _xsrfToken;

    public RefreshTokenCommandHandlerTests()
    {
        var sessionId = Guid.CreateVersion7();
        _refreshToken = SecureToken.CreateRefreshToken(sessionId);
        _xsrfToken = SecureToken.Create();
        _session = new AuthSession
        {
            Id = sessionId,
            UserId = Guid.CreateVersion7(),
            RefreshTokenHash = SecureToken.Hash(_refreshToken),
            XsrfTokenHash = SecureToken.Hash(_xsrfToken),
            ExpiresAt = _time.GetUtcNow() + Settings.RefreshTokenIdleTimeout,
            CreatedAt = _time.GetUtcNow(),
        };
        _sessions.GetByIdAsync(sessionId, Arg.Any<CancellationToken>()).Returns(_session);
        _tokens.IssueAccessToken(Arg.Any<Guid>(), Arg.Any<Guid>())
            .Returns(new AccessToken("access", _time.GetUtcNow() + Settings.AccessTokenLifetime));
    }

    private RefreshTokenCommandHandler CreateHandler() => new(_sessions, _unitOfWork, _cache, _tokens, Settings, _time);

    [Fact]
    public async Task 有效的_refresh_token_會換發新的_refresh_token_與_XSRF_token_並延長閒置效期()
    {
        _time.Advance(TimeSpan.FromMinutes(30));

        var result = await CreateHandler().HandleAsync(new RefreshTokenCommand(_refreshToken, _xsrfToken), TestContext.Current.CancellationToken);

        Assert.True(result.IsSuccess);
        Assert.NotEqual(_refreshToken, result.Value!.RefreshToken);
        Assert.NotEqual(_xsrfToken, result.Value.XsrfToken);
        Assert.Equal(SecureToken.Hash(result.Value.RefreshToken), _session.RefreshTokenHash);
        Assert.Equal(SecureToken.Hash(_refreshToken), _session.PreviousRefreshTokenHash);
        Assert.Equal(SecureToken.Hash(result.Value.XsrfToken), _session.XsrfTokenHash);
        Assert.Equal(_time.GetUtcNow() + Settings.RefreshTokenIdleTimeout, _session.ExpiresAt);
        await _unitOfWork.Received(1).CommitAsync(Arg.Any<CancellationToken>());
        await _cache.Received(1).RemoveAsync(_session.Id, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task 上一代_refresh_token_再被使用時撤銷整個_session()
    {
        var rotated = await CreateHandler().HandleAsync(new RefreshTokenCommand(_refreshToken, _xsrfToken), TestContext.Current.CancellationToken);
        Assert.True(rotated.IsSuccess);

        var reused = await CreateHandler().HandleAsync(new RefreshTokenCommand(_refreshToken, _xsrfToken), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, reused.Error!.Type);
        Assert.NotNull(_session.RevokedAt);
        await _cache.Received(2).RemoveAsync(_session.Id, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task XSRF_token_不符時拒絕且不更換_token()
    {
        var result = await CreateHandler().HandleAsync(new RefreshTokenCommand(_refreshToken, SecureToken.Create()), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, result.Error!.Type);
        Assert.Equal(SecureToken.Hash(_refreshToken), _session.RefreshTokenHash);
        await _unitOfWork.DidNotReceive().CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task 閒置逾時的_session_無法_refresh()
    {
        _time.Advance(Settings.RefreshTokenIdleTimeout);

        var result = await CreateHandler().HandleAsync(new RefreshTokenCommand(_refreshToken, _xsrfToken), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, result.Error!.Type);
    }

    [Fact]
    public async Task 已撤銷的_session_無法_refresh()
    {
        _session.RevokedAt = _time.GetUtcNow();

        var result = await CreateHandler().HandleAsync(new RefreshTokenCommand(_refreshToken, _xsrfToken), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, result.Error!.Type);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not-a-token")]
    public async Task 格式錯誤的_refresh_token_直接拒絕(string? refreshToken)
    {
        var result = await CreateHandler().HandleAsync(new RefreshTokenCommand(refreshToken, _xsrfToken), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, result.Error!.Type);
        await _sessions.DidNotReceive().GetByIdAsync(Arg.Any<Guid>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task 併發_refresh_的_commit_衝突時拒絕()
    {
        _unitOfWork.CommitAsync(Arg.Any<CancellationToken>())
            .ThrowsAsync(new ConcurrencyConflictException("conflict", new Exception()));

        var result = await CreateHandler().HandleAsync(new RefreshTokenCommand(_refreshToken, _xsrfToken), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, result.Error!.Type);
    }
}
```

`tests/<ProjectName>.UnitTests/Auth/LogoutCommandHandlerTests.cs`:
```csharp
using <ProjectName>.Application.Commands;
using <ProjectName>.Application.Common;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Domain.Common;
using <ProjectName>.Domain.Entities;
using NSubstitute;

namespace <ProjectName>.UnitTests.Auth;

public sealed class LogoutCommandHandlerTests
{
    private readonly ManualTimeProvider _time = new(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));
    private readonly IAuthSessionRepository _sessions = Substitute.For<IAuthSessionRepository>();
    private readonly IUnitOfWork _unitOfWork = Substitute.For<IUnitOfWork>();
    private readonly IAuthSessionCache _cache = Substitute.For<IAuthSessionCache>();

    private LogoutCommandHandler CreateHandler() => new(_sessions, _unitOfWork, _cache, _time);

    private (AuthSession Session, string RefreshToken, string XsrfToken) CreateSession()
    {
        var sessionId = Guid.CreateVersion7();
        var refreshToken = SecureToken.CreateRefreshToken(sessionId);
        var xsrfToken = SecureToken.Create();
        var session = new AuthSession
        {
            Id = sessionId,
            UserId = Guid.CreateVersion7(),
            RefreshTokenHash = SecureToken.Hash(refreshToken),
            XsrfTokenHash = SecureToken.Hash(xsrfToken),
            ExpiresAt = _time.GetUtcNow().AddHours(2),
        };
        _sessions.GetByIdAsync(sessionId, Arg.Any<CancellationToken>()).Returns(session);
        return (session, refreshToken, xsrfToken);
    }

    [Fact]
    public async Task 撤銷_session_並清除快取()
    {
        var (session, refreshToken, xsrfToken) = CreateSession();

        var result = await CreateHandler().HandleAsync(new LogoutCommand(refreshToken, xsrfToken), TestContext.Current.CancellationToken);

        Assert.True(result.IsSuccess);
        Assert.Equal(_time.GetUtcNow(), session.RevokedAt);
        await _unitOfWork.Received(1).CommitAsync(Arg.Any<CancellationToken>());
        await _cache.Received(1).RemoveAsync(session.Id, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task 沒有_refresh_token_時視為已登出()
    {
        var result = await CreateHandler().HandleAsync(new LogoutCommand(null, null), TestContext.Current.CancellationToken);

        Assert.True(result.IsSuccess);
        await _unitOfWork.DidNotReceive().CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task 重複登出仍回成功且不再寫入()
    {
        var (session, refreshToken, xsrfToken) = CreateSession();
        session.RevokedAt = _time.GetUtcNow();

        var result = await CreateHandler().HandleAsync(new LogoutCommand(refreshToken, xsrfToken), TestContext.Current.CancellationToken);

        Assert.True(result.IsSuccess);
        await _unitOfWork.DidNotReceive().CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task XSRF_token_不符時拒絕且不撤銷()
    {
        var (session, refreshToken, _) = CreateSession();

        var result = await CreateHandler().HandleAsync(new LogoutCommand(refreshToken, SecureToken.Create()), TestContext.Current.CancellationToken);

        Assert.Equal(ErrorType.Unauthorized, result.Error!.Type);
        Assert.Null(session.RevokedAt);
    }
}
```

### IntegrationTests

These build on `ApiFactory` from `dotnet-scaffold.md` → Testing Setup. `AuthApiFactory` swaps the session store and the credential check for in-memory doubles, so the whole HTTP flow runs without a database, and appends two protected test endpoints behind the application's pipeline.

`tests/<ProjectName>.IntegrationTests/Auth/InMemoryAuthStore.cs`:
```csharp
using System.Collections.Concurrent;
using <ProjectName>.Application.Interfaces;
using <ProjectName>.Application.Queries;
using <ProjectName>.Domain.Entities;

namespace <ProjectName>.IntegrationTests.Auth;

/// <summary>以記憶體取代 DB 的 session 儲存，讓整個 HTTP 流程不需要資料庫就能跑。</summary>
public sealed class InMemoryAuthStore : IAuthSessionRepository, IAuthSessionReadRepository, IUnitOfWork, IAuthSessionCache
{
    private readonly ConcurrentDictionary<Guid, AuthSession> _sessions = new();

    public Task<AuthSession?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
        => Task.FromResult(_sessions.GetValueOrDefault(id));

    public Task AddAsync(AuthSession session, CancellationToken cancellationToken)
    {
        _sessions[session.Id] = session;
        return Task.CompletedTask;
    }

    public Task<GetActiveAuthSessionResponse?> GetAsync(Guid sessionId, CancellationToken cancellationToken)
        => Task.FromResult(_sessions.TryGetValue(sessionId, out var s)
            ? new GetActiveAuthSessionResponse(s.Id, s.UserId, s.XsrfTokenHash, s.ExpiresAt, s.RevokedAt)
            : null);

    public Task CommitAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;

    // 不快取，直接讀：測試只驗流程，HybridCache 本身另有測試
    public ValueTask<GetActiveAuthSessionResponse?> GetOrCreateAsync(
        Guid sessionId, Func<CancellationToken, ValueTask<GetActiveAuthSessionResponse?>> factory, CancellationToken cancellationToken)
        => factory(cancellationToken);

    public ValueTask RemoveAsync(Guid sessionId, CancellationToken cancellationToken) => ValueTask.CompletedTask;
}
```

`tests/<ProjectName>.IntegrationTests/Auth/AuthApiFactory.cs`:
```csharp
using <ProjectName>.Application.Interfaces;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using NSubstitute;

namespace <ProjectName>.IntegrationTests.Auth;

/// <summary>session 儲存與帳密驗證換成替身，並掛上兩個需要登入的測試端點。</summary>
public class AuthApiFactory : ApiFactory
{
    internal static readonly Guid UserId = Guid.CreateVersion7();
    internal const string Account = "user@example.com";
    internal const string Password = "correct-password";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            var store = new InMemoryAuthStore();
            services.RemoveAll<IAuthSessionRepository>();
            services.RemoveAll<IUnitOfWork>();
            services.RemoveAll<IAuthSessionCache>();
            services.AddSingleton<IAuthSessionRepository>(store);
            services.AddSingleton<IUnitOfWork>(store);
            services.AddSingleton<IAuthSessionCache>(store);
            services.AddKeyedSingleton<IAuthSessionReadRepository>("strong", store);

            var credentials = Substitute.For<IUserCredentialValidator>();
            credentials.ValidateAsync(Account, Password, Arg.Any<CancellationToken>()).Returns(UserId);
            services.RemoveAll<IUserCredentialValidator>();
            services.AddSingleton(credentials);

            services.AddSingleton<IStartupFilter, ProtectedTestEndpoints>();
        });
    }

    /// <summary>接在應用程式 pipeline 之後：沒有命中正式路由的 request 才會走到這裡。</summary>
    private sealed class ProtectedTestEndpoints : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            next(app);
            app.UseRouting();
            app.UseAuthorization();
            app.UseEndpoints(endpoints =>
            {
                endpoints.MapGet("/test/protected", () => Results.Ok()).RequireAuthorization();
                endpoints.MapPost("/test/protected", () => Results.Ok()).RequireAuthorization();
            });
        };
    }
}

public sealed class ProductionAuthApiFactory : AuthApiFactory
{
    protected override string EnvironmentName => Microsoft.Extensions.Hosting.Environments.Production;
}
```

`tests/<ProjectName>.IntegrationTests/Auth/AuthClient.cs`:
```csharp
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Net.Http.Headers;

namespace <ProjectName>.IntegrationTests.Auth;

/// <summary>
/// 模擬瀏覽器：自行保存 Set-Cookie，依 Path 送出 cookie，並在需要時帶上 X-XSRF-TOKEN。
/// 不用 HttpClient 內建的 cookie 處理，才能逐一檢查 cookie 屬性。
/// </summary>
public sealed class AuthClient(HttpClient http)
{
    private readonly Dictionary<string, SetCookieHeaderValue> _cookies = new();

    public SetCookieHeaderValue? Cookie(string name) => _cookies.GetValueOrDefault(name);

    /// <summary>模擬 cookie 到期，瀏覽器不再送出。</summary>
    public void Expire(string name) => _cookies.Remove(name);

    public async Task<HttpResponseMessage> LoginAsync(string account = AuthApiFactory.Account, string password = AuthApiFactory.Password)
        => await SendAsync(HttpMethod.Post, "/api/auth/login",
            JsonContent.Create(new { account, password }));

    public Task<HttpResponseMessage> SendAsync(
        HttpMethod method, string path, HttpContent? content = null, bool withXsrf = true, string? bearer = null)
    {
        var request = new HttpRequestMessage(method, path) { Content = content };
        var cookies = _cookies.Values
            .Where(c => path.StartsWith(c.Path.Value ?? "/", StringComparison.Ordinal))
            .Select(c => $"{c.Name}={c.Value}")
            .ToList();
        if (cookies.Count > 0)
            request.Headers.Add("Cookie", string.Join("; ", cookies));
        if (withXsrf && _cookies.TryGetValue("XSRF-TOKEN", out var xsrf))
            request.Headers.Add("X-XSRF-TOKEN", xsrf.Value.Value);
        if (bearer is not null)
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        return SendAndStoreAsync(request);
    }

    private async Task<HttpResponseMessage> SendAndStoreAsync(HttpRequestMessage request)
    {
        var response = await http.SendAsync(request);
        if (response.Headers.TryGetValues("Set-Cookie", out var values))
        {
            foreach (var cookie in SetCookieHeaderValue.ParseList(values.ToList()))
            {
                if (cookie.Expires is { } expires && expires <= DateTimeOffset.UtcNow)
                    _cookies.Remove(cookie.Name.Value!);
                else
                    _cookies[cookie.Name.Value!] = cookie;
            }
        }

        return response;
    }
}
```

`tests/<ProjectName>.IntegrationTests/Auth/AuthFlowTests.cs`:
```csharp
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Net.Http.Headers;

namespace <ProjectName>.IntegrationTests.Auth;

public sealed class AuthFlowTests(AuthApiFactory factory) : IClassFixture<AuthApiFactory>
{
    private AuthClient CreateClient()
        => new(factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));

    [Fact]
    public async Task 登入後發放三個_cookie_且屬性正確()
    {
        var client = CreateClient();

        var response = await client.LoginAsync();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        AssertCookie(client.Cookie("access_token"), httpOnly: true, path: "/");
        AssertCookie(client.Cookie("refresh_token"), httpOnly: true, path: "/api/auth");
        AssertCookie(client.Cookie("XSRF-TOKEN"), httpOnly: false, path: "/");

        var body = await response.Content.ReadFromJsonAsync<TokenBody>(TestContext.Current.CancellationToken);
        Assert.False(string.IsNullOrEmpty(body!.AccessToken));
        Assert.Equal(client.Cookie("XSRF-TOKEN")!.Value.Value, body.XsrfToken);
        Assert.DoesNotContain("refresh", await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task 帳密錯誤回_401_且不發放_cookie()
    {
        var client = CreateClient();

        var response = await client.LoginAsync(password: "wrong");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Null(client.Cookie("access_token"));
    }

    [Fact]
    public async Task 未登入存取受保護端點回_401()
    {
        var response = await CreateClient().SendAsync(HttpMethod.Get, "/test/protected");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task cookie_驗證的_GET_不需要_XSRF_token()
    {
        var client = CreateClient();
        await client.LoginAsync();

        var response = await client.SendAsync(HttpMethod.Get, "/test/protected", withXsrf: false);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task cookie_驗證的_POST_沒帶_XSRF_token_回_403_帶了才成功()
    {
        var client = CreateClient();
        await client.LoginAsync();

        var withoutXsrf = await client.SendAsync(HttpMethod.Post, "/test/protected", withXsrf: false);
        var withXsrf = await client.SendAsync(HttpMethod.Post, "/test/protected");

        Assert.Equal(HttpStatusCode.Forbidden, withoutXsrf.StatusCode);
        Assert.Equal(HttpStatusCode.OK, withXsrf.StatusCode);
    }

    [Fact]
    public async Task Bearer_驗證的_POST_不需要_XSRF_token()
    {
        var login = await CreateClient().LoginAsync();
        var body = await login.Content.ReadFromJsonAsync<TokenBody>(TestContext.Current.CancellationToken);

        var response = await CreateClient().SendAsync(HttpMethod.Post, "/test/protected", withXsrf: false, bearer: body!.AccessToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Authorization_header_優先於_cookie()
    {
        var client = CreateClient();
        await client.LoginAsync();

        var response = await client.SendAsync(HttpMethod.Get, "/test/protected", bearer: "invalid-token");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task refresh_換發全部_token_舊的_refresh_token_重複使用會撤銷_session()
    {
        var client = CreateClient();
        await client.LoginAsync();
        var oldRefresh = client.Cookie("refresh_token")!.Value.Value;
        var oldXsrf = client.Cookie("XSRF-TOKEN")!.Value.Value;
        var oldAccess = client.Cookie("access_token")!.Value.Value;

        var refreshed = await client.SendAsync(HttpMethod.Post, "/api/auth/refresh");

        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        Assert.NotEqual(oldRefresh, client.Cookie("refresh_token")!.Value.Value);
        Assert.NotEqual(oldXsrf, client.Cookie("XSRF-TOKEN")!.Value.Value);
        Assert.NotEqual(oldAccess, client.Cookie("access_token")!.Value.Value);

        // 偷到舊 refresh token 的人拿去用：session 被撤銷，連新的 access token 也一起失效
        var replay = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        replay.Headers.Add("Cookie", $"refresh_token={oldRefresh}");
        replay.Headers.Add("X-XSRF-TOKEN", oldXsrf);
        var replayed = await factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false })
            .SendAsync(replay, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, replayed.StatusCode);

        var afterRevoke = await client.SendAsync(HttpMethod.Get, "/test/protected");
        Assert.Equal(HttpStatusCode.Unauthorized, afterRevoke.StatusCode);
    }

    [Fact]
    public async Task refresh_失敗時清除驗證_cookie()
    {
        var client = CreateClient();
        await client.LoginAsync();
        client.Expire("access_token"); // access token 已過期，瀏覽器不再送出

        var response = await client.SendAsync(HttpMethod.Post, "/api/auth/refresh", withXsrf: false);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Null(client.Cookie("access_token"));
        Assert.Null(client.Cookie("refresh_token"));
        Assert.Null(client.Cookie("XSRF-TOKEN"));
    }

    [Fact]
    public async Task 登出後_access_token_立即失效()
    {
        var client = CreateClient();
        var login = await client.LoginAsync();
        var bearer = (await login.Content.ReadFromJsonAsync<TokenBody>(TestContext.Current.CancellationToken))!.AccessToken;

        var logout = await client.SendAsync(HttpMethod.Post, "/api/auth/logout");

        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Null(client.Cookie("access_token"));
        var response = await CreateClient().SendAsync(HttpMethod.Get, "/test/protected", bearer: bearer);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task login_不處理表單送出的請求()
    {
        var response = await CreateClient().SendAsync(HttpMethod.Post, "/api/auth/login",
            new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["account"] = AuthApiFactory.Account,
                ["password"] = AuthApiFactory.Password,
            }));

        // 路由層先以 415 拒絕；415 的拒絕端點不在 AllowAnonymous 的 group 內，fallback policy 會讓匿名請求得到 401。
        // 不論哪個狀態碼，重點是表單送出的登入不會被處理：跨站 HTML form 無法完成 login CSRF。
        Assert.NotEqual(HttpStatusCode.OK, response.StatusCode);
        Assert.False(response.Headers.Contains("Set-Cookie"));
    }

    private static void AssertCookie(SetCookieHeaderValue? cookie, bool httpOnly, string path)
    {
        Assert.NotNull(cookie);
        Assert.Equal(httpOnly, cookie.HttpOnly);
        Assert.Equal(path, cookie.Path.Value);
        Assert.Equal(Microsoft.Net.Http.Headers.SameSiteMode.Lax, cookie.SameSite);
        Assert.False(cookie.Secure); // Development + HTTP：只有這個情況允許 Secure=false
    }

    private sealed record TokenBody(string AccessToken, DateTimeOffset AccessTokenExpiresAt, string XsrfToken);
}
```

`tests/<ProjectName>.IntegrationTests/Auth/ProductionCookieTests.cs`:
```csharp
using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;

namespace <ProjectName>.IntegrationTests.Auth;

public sealed class ProductionCookieTests(ProductionAuthApiFactory factory) : IClassFixture<ProductionAuthApiFactory>
{
    [Fact]
    public async Task 非_Development_環境的_cookie_一律_Secure()
    {
        var client = new AuthClient(factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));

        var response = await client.LoginAsync();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(client.Cookie("access_token")!.Secure);
        Assert.True(client.Cookie("refresh_token")!.Secure);
        Assert.True(client.Cookie("XSRF-TOKEN")!.Secure);
    }
}
```

`tests/<ProjectName>.IntegrationTests/Auth/CorsTests.cs`:
```csharp
using System.Net;

namespace <ProjectName>.IntegrationTests.Auth;

public sealed class CorsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Development_允許設定中的前端網址帶_cookie()
    {
        var response = await SendPreflightAsync(factory, "http://localhost:5173");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("http://localhost:5173", Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.Equal("true", Assert.Single(response.Headers.GetValues("Access-Control-Allow-Credentials")));
    }

    [Fact]
    public async Task 未列入設定的網址沒有_CORS_header()
    {
        var response = await SendPreflightAsync(factory, "http://evil.example");

        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    internal static Task<HttpResponseMessage> SendPreflightAsync(ApiFactory factory, string origin)
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/auth/refresh");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "x-xsrf-token");
        return factory.CreateClient().SendAsync(request);
    }
}

public sealed class ProductionCorsTests(ProductionApiFactory factory) : IClassFixture<ProductionApiFactory>
{
    [Fact]
    public async Task 非_Development_環境不開放_CORS()
    {
        var response = await CorsTests.SendPreflightAsync(factory, "http://localhost:5173");

        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
    }
}
```

`tests/<ProjectName>.IntegrationTests/Auth/SigningKeyTests.cs`:
```csharp
using Microsoft.AspNetCore.Hosting;

namespace <ProjectName>.IntegrationTests.Auth;

public sealed class SigningKeyTests
{
    [Theory]
    [InlineData("")]
    [InlineData("too-short")]
    [InlineData("dev-only-signing-key-DO-NOT-USE-IN-PRODUCTION-0123456789")]
    public void 非_Development_環境的金鑰不合格時啟動失敗(string signingKey)
    {
        using var factory = new ProductionApiFactory().WithWebHostBuilder(builder =>
            builder.UseSetting("Jwt:SigningKey", signingKey));

        // ValidateOnStart 的 OptionsValidationException 會被 Program 的 catch 記錄後結束，
        // 測試端看到的是 host 啟動失敗。合格金鑰可以啟動的情況由 ProductionCookieTests 驗證。
        Assert.ThrowsAny<Exception>(() => factory.CreateClient());
    }
}
```

## Frontend integration document

Write `docs/frontend-integration.md` from `frontend-integration-template.md`: replace the placeholders it lists and keep every section. It is the contract the frontend team builds against, so it ships with the scaffold.
