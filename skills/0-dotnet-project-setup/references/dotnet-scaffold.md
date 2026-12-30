# .NET Backend Project Scaffold Guide

> Referenced by `0-dotnet-project-setup` skill. Read this file in full before scaffolding a .NET project.

## Prerequisites

- .NET 10 SDK installed
- `dotnet` CLI available

---

## Architecture

This project follows **Clean Architecture + CQRS**. Call it DDD only when the Rich Domain Model is chosen; the default Anemic model is not DDD (see dotnet-rules.md -> *Domain Model Style*).

Dependency direction (outer → inner):

- `Api` (entry point) → `Application` → `Domain`
- `Infrastructure` → `Application`
- `Persistence` → `Application`
- `Persistence` → `Domain`

Key principles:

- **Domain** is the innermost layer: entities, aggregates, value objects, domain services, domain events. Under the Rich model it also defines the per-aggregate `IXxxRepository` interfaces and `IUnitOfWork`; under Anemic those live in `Application` (see dotnet-rules.md -> *Where repository interfaces live*). Zero framework references either way.
- **Application** orchestrates domain objects via command/query handlers. It owns `IXxxReadRepository` always, and — under the Anemic model — `IXxxRepository`, `IUnitOfWork`, and the domain-event interfaces as well. No direct DB or HTTP calls.
- **Persistence** implements the per-aggregate `IXxxRepository` interfaces, `IUnitOfWork`, and `IXxxReadRepository`, wherever each is declared. Owns the two EF Core contexts (`WriteDbContext`, `ReadDbContext`), Dapper/raw SQL access, migrations, repositories, Unit of Work. Do not create Persistence-local interfaces for internal plumbing.
- **Infrastructure** owns external service integrations (email, storage, queues, HTTP clients). It implements Domain-defined interfaces when the capability is required by Domain Services, and Application-defined interfaces only for application-only orchestration concerns.
- **Api** is the entry point: endpoints, middleware, DI wiring. Delegates all business decisions to Application through CQRS dispatchers.

---

## Directory Structure

```
<ProjectName>/
├── <ProjectName>.slnx                          # Modern solution format
├── global.json                                  # SDK 10.0.x, latest installed stable; test runner
├── Directory.Build.props                        # Shared MSBuild properties
├── Directory.Packages.props                     # Central Package Management (CPM)
├── BannedSymbols.txt                            # Banned APIs, every project (blocking on tasks)
├── BannedSymbols.Src.txt                        # Banned APIs, src/ only (system clock)
├── AGENTS.md                                    # Short AI instruction index; points to docs/agents/*.md
├── .gitignore
├── README.md
├── docs/
│   ├── agents/
│   │   └── dotnet-rules.md                      # Full .NET development rules copied from this skill
│   └── frontend-integration.md                  # Auth = JWT only: the frontend contract (dotnet-auth-jwt.md)
├── src/
│   ├── <ProjectName>.Domain/                   # Domain layer — zero framework dependencies
│   │   ├── Common/                             # Result<T>, Result, Error, ErrorType (domain operation outcomes)
│   │   ├── Entities/                           # Aggregate roots and entities
│   │   ├── ValueObjects/                       # Immutable value objects (record types)
│   │   ├── Enums/
│   │   ├── Events/                             # Domain events
│   │   ├── DomainServices/                     # Shared domain logic, capability-named (e.g. PricingService)
│   │   ├── Interfaces/                         # Rich only: IXxxRepository (one per aggregate), IUnitOfWork, IDomainEventDispatcher, IDomainEventHandler<TEvent>
│   │   │                                       # (Anemic: none — Domain holds no persistence interfaces; capability interfaces only if needed)
│   │   └── <ProjectName>.Domain.csproj
│   ├── <ProjectName>.Application/              # Use cases — commands, queries, handlers, validators, mappers
│   │   ├── Cqrs/
│   │   │   └── CQRS.cs                         # CQRS core — ICommand/IQuery/IHandler, dispatchers, AddCqrs (ns .Application.Cqrs)
│   │   ├── Common/                             # ConcurrencyConflictException; Auth = JWT: SecureToken, AuthSessionSettings
│   │   ├── Commands/
│   │   ├── Queries/
│   │   ├── EventHandlers/                      # Domain event handlers
│   │   ├── IntegrationEvents/                  # Optional: cross-service integration events (if EDD enabled)
│   │   ├── Interfaces/                         # IXxxReadRepository (always); Anemic also: IXxxRepository, IUnitOfWork, IDomainEventDispatcher, IDomainEventHandler<TEvent>; optional IEventBus / application-only ports
│   │   ├── Validators/                         # FluentValidation validators
│   │   ├── Mappers/                            # Mapperly mapper classes
│   │   └── <ProjectName>.Application.csproj
│   ├── <ProjectName>.Infrastructure/           # External integrations (email, storage, queues)
│   │   ├── DependencyInjection.cs              # AddInfrastructure(): TimeProvider, HybridCache + L2, integrations
│   │   ├── Auth/                               # Auth = JWT: AuthSessionCache, UserCredentialValidator
│   │   ├── Services/
│   │   └── <ProjectName>.Infrastructure.csproj
│   ├── <ProjectName>.Persistence/             # EF Core contexts, Repositories, Unit of Work
│   │   ├── AppDbContext.cs                     # Abstract base — shared model, never registered in DI
│   │   ├── WriteDbContext.cs                   # ConnectionStrings:Write — repositories + IUnitOfWork
│   │   ├── ReadDbContext.cs                    # ConnectionStrings:Read — read repositories; NoTracking, SaveChanges throws
│   │   ├── WriteDbContextFactory.cs            # Design-time factory — Write only
│   │   ├── Configurations/
│   │   ├── Migrations/
│   │   ├── Repositories/                       # Write side — implements IXxxRepository (Domain under Rich, Application under Anemic)
│   │   ├── ReadRepositories/                   # Read side — implements Application's IXxxReadRepository
│   │   ├── UnitOfWork/
│   │   └── <ProjectName>.Persistence.csproj
│   └── <ProjectName>.Api/                     # Entry point — routes, middleware
│       ├── Auth/                               # Auth = JWT: JwtOptions, JwtAuthentication, TokenService, AuthCookies, AuthTokenBody
│       ├── Endpoints/                          # IEndpoint.cs, ErrorExtensions.cs (the only ErrorType → HTTP status mapping)
│       │   └── {Group}/                        # {Group}Group.cs (Route Group) + one class per endpoint; Auth/ for JWT
│       ├── Middlewares/                        # Auth = JWT: XsrfValidationMiddleware
│       ├── Program.cs
│       ├── appsettings.json
│       ├── appsettings.Development.json
│       └── <ProjectName>.Api.csproj
└── tests/
    ├── <ProjectName>.UnitTests/
    │   └── <ProjectName>.UnitTests.csproj
    └── <ProjectName>.IntegrationTests/
        └── <ProjectName>.IntegrationTests.csproj
```

> **Entry-point project name**: always `<ProjectName>.Api` — this layer *is* the HTTP entry point, and gRPC/GraphQL endpoints would live in the same project.

> **DI registration files**: each layer that registers services owns one `DependencyInjection.cs` holding a `public static class DependencyInjection` with its `AddPersistence()` / `AddInfrastructure()` extension. Do not prefix the file or class with the layer name (`PersistenceDependencyInjection`) — the namespace already says which layer it is, and the call site reads the same either way.

### Module-grouped variant

When the service has many business modules (SKILL.md item 5a), `Application` and `Domain` group by module instead of by technical type. `Modules/` is a fixed level; `Common/` stays at the project root:

```
src/
├── <ProjectName>.Domain/
│   ├── Modules/
│   │   ├── {Module}/
│   │   │   ├── Entities/
│   │   │   ├── ValueObjects/          # Rich only
│   │   │   ├── Events/
│   │   │   └── Enums/
│   │   └── {Module}/…
│   └── Common/                        # Result<T>, Result, Error, ErrorType, domain event base
│                                      # (+ Entity/AggregateRoot bases, Rich only)
├── <ProjectName>.Application/
│   ├── Cqrs/CQRS.cs                   # core — belongs to no module
│   ├── Modules/
│   │   ├── {Module}/
│   │   │   ├── Commands/
│   │   │   ├── Queries/
│   │   │   ├── EventHandlers/
│   │   │   ├── Validators/
│   │   │   ├── Mappers/
│   │   │   └── Repositories/          # IXxxRepository / IXxxReadRepository (Anemic)
│   │   └── {Module}/…
│   └── Common/                        # IUnitOfWork, IDomainEventDispatcher,
│                                      # IDomainEventHandler<T> (Anemic; cross-module, so not under Modules/)
├── <ProjectName>.Persistence/         # NOT split by module
│   ├── DependencyInjection.cs
│   ├── Configurations/ Repositories/ ReadRepositories/ UnitOfWork/ Migrations/
├── <ProjectName>.Infrastructure/      # NOT split by module
│   ├── DependencyInjection.cs
│   └── …grouped by external resource kind (Mail/, Storage/, ExternalServices/)
└── <ProjectName>.Api/
    └── Endpoints/{Module}/{Group}/    # one folder per Route Group, nested under its module
```

**The asymmetry is deliberate.** `Persistence` shares one model (the two contexts inherit it from `AppDbContext`) and one migration history, and cross-module queries are normal — splitting it by module creates folders that cannot own their schema. `Infrastructure` groups by external resource (mail, storage, each integrated system), which does not map one-to-one onto business modules. Only `Domain`, `Application`, and the endpoint layer get `Modules/`.

---

## Scaffold Commands

> **Primary path: run `scripts/scaffold.sh`** (see SKILL.md Step 3). It executes everything below in the correct order, keeps CPM correct by construction, and auto-pins vulnerable transitive packages. The command list here is the reference for *what* the script installs and a manual fallback if the script is unavailable — you normally do not hand-run these.
>
> **Vulnerable-transitive note (NU1903):** `TreatWarningsAsErrors=true` turns a transitive security advisory into a build failure. One is known on .NET 10: `Microsoft.AspNetCore.OpenApi` pulls a vulnerable `Microsoft.OpenApi 2.0.0` — pin to the **latest 2.x** (its 3.x breaks the ASP.NET Core source generator, so *not* latest overall). The script pins it automatically and self-heals any *new* NU1903 it sees at restore time.

```bash
# 1. Create solution
mkdir <ProjectName> && cd <ProjectName>
dotnet new globaljson --sdk-version 10.0.100 --roll-forward latestFeature   # then add "allowPrerelease": false under "sdk",
#   and "test": { "runner": "Microsoft.Testing.Platform" } at the top level (xunit.v3 does not run on VSTest)
dotnet new sln -n <ProjectName> --format slnx

# 1a. Set up local tool manifest and install dotnet-ef as a local tool
#     Commits .config/dotnet-tools.json to source control — no global install required.
#     Any team member can restore with: dotnet tool restore
dotnet new tool-manifest
dotnet tool install dotnet-ef

# 2. Create source projects
dotnet new classlib -n <ProjectName>.Domain         -o src/<ProjectName>.Domain
dotnet new classlib -n <ProjectName>.Application    -o src/<ProjectName>.Application
dotnet new classlib -n <ProjectName>.Infrastructure -o src/<ProjectName>.Infrastructure
dotnet new classlib -n <ProjectName>.Persistence    -o src/<ProjectName>.Persistence
dotnet new webapi   -n <ProjectName>.Api         -o src/<ProjectName>.Api

# 3. Create test projects
dotnet new xunit -n <ProjectName>.UnitTests        -o tests/<ProjectName>.UnitTests
dotnet new xunit -n <ProjectName>.IntegrationTests -o tests/<ProjectName>.IntegrationTests

# 3a. Configure IntegrationTests to use Microsoft.NET.Sdk.Web.
# ASP.NET Core integration tests use Microsoft.AspNetCore.Mvc.Testing /
# WebApplicationFactory and the integration test project must use the Web SDK.
# In tests/<ProjectName>.IntegrationTests/<ProjectName>.IntegrationTests.csproj,
# change the root project SDK to:
# <Project Sdk="Microsoft.NET.Sdk.Web">

# 3a-2. Switch both test projects from the template's xUnit v2 to xunit.v3, in each csproj:
#   - replace package xunit with xunit.v3; remove xunit.runner.visualstudio, Microsoft.NET.Test.Sdk, coverlet.collector
#   - add <OutputType>Exe</OutputType>
#   - add <DefineConstants>$(DefineConstants);XUNIT_GENERATED_DISABLE_WARNINGS</DefineConstants>
#     (xunit's generated entry point blocks on a task; without this it fails with RS0030)

# 3b. Remove template boilerplate generated by dotnet new
find src  -name "Class1.cs"    -delete   # classlib default stub
find tests -name "UnitTest1.cs" -delete  # xunit default stub
# Program.cs will be fully replaced with the canonical template in the next step.
# WeatherForecast content is embedded in Program.cs by dotnet new webapi;
# overwriting Program.cs (step 4) is sufficient — no separate file to delete.

# 3c. Central Package Management cleanup
# After Directory.Packages.props is created, remove Version attributes from all
# generated PackageReference entries. CPM requires versions to live only in
# Directory.Packages.props; project-level Version attributes will break restore.

# 3d. Banned APIs
# Copy BannedSymbols.txt and BannedSymbols.Src.txt from this directory to the solution root, and add
# the BannedApiAnalyzers GlobalPackageReference to Directory.Packages.props by hand (see CPM below).

# 4. Add all projects to solution
dotnet sln add src/**/*.csproj tests/**/*.csproj

# 5. Wire up project references
dotnet add src/<ProjectName>.Application/    reference src/<ProjectName>.Domain/
dotnet add src/<ProjectName>.Infrastructure/ reference src/<ProjectName>.Application/
dotnet add src/<ProjectName>.Persistence/    reference src/<ProjectName>.Application/
dotnet add src/<ProjectName>.Persistence/    reference src/<ProjectName>.Domain/
dotnet add src/<ProjectName>.Api/         reference src/<ProjectName>.Application/
dotnet add src/<ProjectName>.Api/         reference src/<ProjectName>.Infrastructure/
dotnet add src/<ProjectName>.Api/         reference src/<ProjectName>.Persistence/
dotnet add tests/<ProjectName>.UnitTests/         reference src/<ProjectName>.Domain/
dotnet add tests/<ProjectName>.UnitTests/         reference src/<ProjectName>.Application/
dotnet add tests/<ProjectName>.IntegrationTests/  reference src/<ProjectName>.Api/

# 5a. Add DI Abstractions to Application (Cqrs/CQRS.cs needs IServiceCollection / IServiceProvider for AddCqrs)
dotnet add src/<ProjectName>.Application/ package Microsoft.Extensions.DependencyInjection.Abstractions

# 6. Add EF Core to Persistence project, and EF Core Design to Api (required for dotnet-ef CLI)
dotnet add src/<ProjectName>.Persistence/ package Microsoft.EntityFrameworkCore
# Relational is REQUIRED in Persistence — ToTable/HasColumnName/HasDefaultValueSql/HasMaxLength
# and migrations live here, NOT in the base EntityFrameworkCore package.
dotnet add src/<ProjectName>.Persistence/ package Microsoft.EntityFrameworkCore.Relational
dotnet add src/<ProjectName>.Api/      package Microsoft.EntityFrameworkCore.Design

# 7. Add Dapper to Persistence project, plus configuration providers for WriteDbContextFactory (design-time)
dotnet add src/<ProjectName>.Persistence/ package Dapper
dotnet add src/<ProjectName>.Persistence/ package Microsoft.Extensions.Configuration.Json
dotnet add src/<ProjectName>.Persistence/ package Microsoft.Extensions.Configuration.EnvironmentVariables

# 7b. Add FluentValidation to Application (validators) and the entry-point project (DI registration)
dotnet add src/<ProjectName>.Application/ package FluentValidation
dotnet add src/<ProjectName>.Api/      package FluentValidation.DependencyInjectionExtensions

# 7c. Add Serilog to the entry-point project
dotnet add src/<ProjectName>.Api/ package Serilog.AspNetCore
dotnet add src/<ProjectName>.Api/ package Serilog.Settings.Configuration
dotnet add src/<ProjectName>.Api/ package Serilog.Sinks.Console
dotnet add src/<ProjectName>.Api/ package Serilog.Sinks.File
dotnet add src/<ProjectName>.Api/ package Serilog.Enrichers.Environment
dotnet add src/<ProjectName>.Api/ package Serilog.Enrichers.Process
dotnet add src/<ProjectName>.Api/ package Serilog.Enrichers.Thread

# 7d. Add API documentation packages to the entry-point project
dotnet add src/<ProjectName>.Api/ package Microsoft.AspNetCore.OpenApi
dotnet add src/<ProjectName>.Api/ package Scalar.AspNetCore

# 7e. Add test dependencies
dotnet add tests/<ProjectName>.UnitTests/ package NSubstitute
dotnet add tests/<ProjectName>.IntegrationTests/ package NSubstitute
dotnet add tests/<ProjectName>.IntegrationTests/ package Microsoft.AspNetCore.Mvc.Testing

# 8. Add HTTP Client Resilience to Infrastructure project
#    (Infrastructure owns the AddHttpClient + AddStandardResilienceHandler registrations)
dotnet add src/<ProjectName>.Infrastructure/ package Microsoft.Extensions.Http.Resilience

# 8a. HybridCache — standard in every project; Infrastructure registers it with exactly one L2
dotnet add src/<ProjectName>.Infrastructure/ package Microsoft.Extensions.Caching.Hybrid
#    L2, db cache (default) : SQL Server → Microsoft.Extensions.Caching.SqlServer
#                             PostgreSQL → Microsoft.Extensions.Caching.Postgres  (own 1.x line, not tied to the .NET major)
#    L2, --redis-cache      : Microsoft.Extensions.Caching.StackExchangeRedis

# 8b. Auth — --auth jwt (default) only; --auth external installs nothing here
dotnet add src/<ProjectName>.Api/ package Microsoft.AspNetCore.Authentication.JwtBearer

# 9. OpenTelemetry — only with --otel otlp (--otel none installs nothing here)
#    dotnet add src/<ProjectName>.Api/ package OpenTelemetry.Extensions.Hosting
#    dotnet add src/<ProjectName>.Api/ package OpenTelemetry.Instrumentation.AspNetCore
#    dotnet add src/<ProjectName>.Api/ package OpenTelemetry.Instrumentation.Http
#    dotnet add src/<ProjectName>.Api/ package OpenTelemetry.Exporter.OpenTelemetryProtocol

# 10. Add DB provider to BOTH Api (DI registration) and Persistence (migrations).
#     The provider MUST be in Persistence too: `dotnet ef` emits provider-specific
#     annotations into the Persistence project, so provider-in-Api-only fails CS0246.
#    SQL Server (default) : dotnet add src/<ProjectName>.Api/      package Microsoft.EntityFrameworkCore.SqlServer
#                           dotnet add src/<ProjectName>.Persistence/ package Microsoft.EntityFrameworkCore.SqlServer
#    PostgreSQL           : dotnet add src/<ProjectName>.Api/      package Npgsql.EntityFrameworkCore.PostgreSQL
#                           dotnet add src/<ProjectName>.Persistence/ package Npgsql.EntityFrameworkCore.PostgreSQL
```

> **DB Provider Selection**: Ask the user which database they are targeting before step 10. Add the chosen provider to **both** the Api project (owns DI registration) and the Persistence project (needed by `dotnet ef` migrations). Record the choice in `Directory.Packages.props` under a `<!-- DB Provider -->` comment.

> **EF Core Migrations**: The DB provider lives in both Api and Persistence (see step 10). `dotnet-ef` is installed as a **local tool** (committed via `.config/dotnet-tools.json`); run `dotnet tool restore` to install on a fresh clone. Always specify the write context and both projects when running migrations:
> ```bash
> dotnet ef migrations add <MigrationName> \
>   --context WriteDbContext \
>   --project src/<ProjectName>.Persistence \
>   --startup-project src/<ProjectName>.Api
>
> dotnet ef database update \
>   --context WriteDbContext \
>   --project src/<ProjectName>.Persistence \
>   --startup-project src/<ProjectName>.Api
> ```

---

## Central Package Management (CPM)

### `Directory.Build.props`
```xml
<Project>
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <!-- 版號：預設為建置日期；部署腳本在 commit 有版號 tag 時以 -p:Version 覆寫。月、日不補零才符合 SemVer -->
    <Version>$([System.DateTime]::Now.ToString('yyyy.M.d'))</Version>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>
  </PropertyGroup>

  <!-- 禁用 API 清單（RS0030）：BannedSymbols.txt 適用所有專案，BannedSymbols.Src.txt 只適用 src/ -->
  <ItemGroup>
    <AdditionalFiles Include="$(MSBuildThisFileDirectory)BannedSymbols.txt" />
    <AdditionalFiles Include="$(MSBuildThisFileDirectory)BannedSymbols.Src.txt"
                     Condition="$(MSBuildProjectDirectory.StartsWith('$(MSBuildThisFileDirectory)src'))" />
  </ItemGroup>

  <!-- SDK 會在版號後附上 +commit（40 碼），截成 7 碼；部署腳本傳入的值（例如 6091d01.dirty）長度不同，保持原樣 -->
  <Target Name="ShortenSourceRevisionId" BeforeTargets="AddSourceRevisionToInformationalVersion">
    <PropertyGroup Condition="'$(SourceRevisionId.Length)' == '40'">
      <SourceRevisionId>$(SourceRevisionId.Substring(0, 7))</SourceRevisionId>
    </PropertyGroup>
  </Target>
</Project>
```

`BannedSymbols.txt` and `BannedSymbols.Src.txt` are copied verbatim from this directory to the solution root.

### `Directory.Packages.props`

> ⚠️ **Version Policy**: Do NOT hardcode version numbers here. At scaffold time, look up and use the **latest stable version the target framework can use** for every package — skip any version that only targets a newer .NET than `Directory.Build.props` sets. Framework-versioned packages (`Microsoft.Extensions.*`, `Microsoft.AspNetCore.*`, `Microsoft.EntityFrameworkCore*`, `Npgsql.EntityFrameworkCore.PostgreSQL`, `dotnet-ef`, `Serilog.AspNetCore`, `Serilog.Extensions.Hosting`, `Serilog.Extensions.Logging`, `Serilog.Settings.Configuration`) stay on the target framework's major. Never use preview, beta, or RC releases, or a version published less than 7 days ago.
> ⚠️ **CPM Policy**: Project `.csproj` files must not contain `Version="..."` on `<PackageReference>` entries. All package versions live only in this file.

```xml
<Project>
  <ItemGroup>
    <!-- 日誌 -->
    <PackageVersion Include="Serilog.AspNetCore"                             Version="LATEST_STABLE" />
    <PackageVersion Include="Serilog.Settings.Configuration"                 Version="LATEST_STABLE" />
    <PackageVersion Include="Serilog.Sinks.Console"                          Version="LATEST_STABLE" />
    <PackageVersion Include="Serilog.Sinks.File"                             Version="LATEST_STABLE" />
    <PackageVersion Include="Serilog.Enrichers.Environment"                  Version="LATEST_STABLE" />
    <PackageVersion Include="Serilog.Enrichers.Process"                      Version="LATEST_STABLE" />
    <PackageVersion Include="Serilog.Enrichers.Thread"                       Version="LATEST_STABLE" />

    <!-- HTTP Client Resilience：所有呼叫外部 API 的 HTTP 請求都必須使用 -->
    <PackageVersion Include="Microsoft.Extensions.Http.Resilience"           Version="LATEST_STABLE" />

    <!-- OpenTelemetry：僅在選擇 otlp 時加入（logs + traces + metrics 經 OTLP 輸出） -->
    <!-- <PackageVersion Include="OpenTelemetry.Extensions.Hosting"               Version="LATEST_STABLE" /> -->
    <!-- <PackageVersion Include="OpenTelemetry.Instrumentation.AspNetCore"       Version="LATEST_STABLE" /> -->
    <!-- <PackageVersion Include="OpenTelemetry.Instrumentation.Http"             Version="LATEST_STABLE" /> -->
    <!-- <PackageVersion Include="OpenTelemetry.Exporter.OpenTelemetryProtocol"   Version="LATEST_STABLE" /> -->

    <!-- API 文件：Microsoft OpenAPI + Scalar UI（不使用 Swashbuckle） -->
    <PackageVersion Include="Microsoft.AspNetCore.OpenApi"                   Version="LATEST_STABLE" />
    <PackageVersion Include="Scalar.AspNetCore"                              Version="LATEST_STABLE" />

    <!-- 驗證 -->
    <PackageVersion Include="FluentValidation"                               Version="LATEST_STABLE" />
    <PackageVersion Include="FluentValidation.DependencyInjectionExtensions" Version="LATEST_STABLE" />

    <!-- 快取：HybridCache 為標配（不在 shared framework 內），L2 擇一 -->
    <PackageVersion Include="Microsoft.Extensions.Caching.Hybrid"           Version="LATEST_STABLE" />
    <!-- L2 = db cache（預設）：SQL Server -->
    <!-- <PackageVersion Include="Microsoft.Extensions.Caching.SqlServer"         Version="LATEST_STABLE" /> -->
    <!-- L2 = db cache（預設）：PostgreSQL -->
    <!-- <PackageVersion Include="Microsoft.Extensions.Caching.Postgres"          Version="LATEST_STABLE" /> -->
    <!-- L2 = Redis -->
    <!-- <PackageVersion Include="Microsoft.Extensions.Caching.StackExchangeRedis" Version="LATEST_STABLE" /> -->

    <!-- 驗證：Auth = JWT（預設）時加入 -->
    <!-- <PackageVersion Include="Microsoft.AspNetCore.Authentication.JwtBearer"  Version="LATEST_STABLE" /> -->

    <!-- 資料存取：EF Core——Persistence 需要 base + Relational（設定 API + migrations） -->
    <PackageVersion Include="Microsoft.EntityFrameworkCore"                  Version="LATEST_STABLE" />
    <PackageVersion Include="Microsoft.EntityFrameworkCore.Relational"       Version="LATEST_STABLE" />
    <PackageVersion Include="Microsoft.EntityFrameworkCore.Design"           Version="LATEST_STABLE" />
    <!-- DB Provider：入口專案（負責 DI 註冊）與 Persistence 都要參考
         （dotnet ef 會在 Persistence 產生 provider 專屬的 annotation，缺少會出現 CS0246）。
         詢問使用者後加入選定的 provider： -->
    <!-- <PackageVersion Include="Microsoft.EntityFrameworkCore.SqlServer"    Version="LATEST_STABLE" /> -->
    <!-- <PackageVersion Include="Npgsql.EntityFrameworkCore.PostgreSQL"      Version="LATEST_STABLE" /> -->

    <!-- DI Abstractions：Application/Cqrs/CQRS.cs 需要（IServiceCollection、IServiceProvider） -->
    <PackageVersion Include="Microsoft.Extensions.DependencyInjection.Abstractions" Version="LATEST_STABLE" />

    <!-- 資料存取：Dapper——Persistence 專案中的複雜查詢與報表查詢 -->
    <PackageVersion Include="Dapper"                                         Version="LATEST_STABLE" />

    <!-- 物件對應：固定使用 Mapperly（禁止 AutoMapper）                                -->
    <!-- Mapper 放在 Application/Mappers/，只由 Application 參考                          -->
    <!-- 重要：Mapperly 是 source generator。加入 Application.csproj 時                    -->
    <!--   要設 PrivateAssets="all"，避免它成為傳遞的執行期相依：                          -->
    <!--   dotnet add src/<ProjectName>.Application/ package Riok.Mapperly                -->
    <!--   接著 Application.csproj 的 PackageReference 必須包含：                          -->
    <!--     <IncludeAssets>compile; runtime; build; native; contentfiles; analyzers</IncludeAssets> -->
    <!--     <PrivateAssets>all</PrivateAssets>                                           -->
    <PackageVersion Include="Riok.Mapperly"                                  Version="LATEST_STABLE" />

    <!-- 測試：xUnit v3（以 Microsoft.Testing.Platform 執行）+ NSubstitute -->
    <PackageVersion Include="xunit.v3"                                       Version="LATEST_STABLE" />
    <PackageVersion Include="NSubstitute"                                    Version="LATEST_STABLE" />
    <PackageVersion Include="Microsoft.AspNetCore.Mvc.Testing"               Version="LATEST_STABLE" />
  </ItemGroup>

  <!-- 禁用 API 分析器：GlobalPackageReference 自動套用到所有專案，csproj 不需參考 -->
  <ItemGroup>
    <GlobalPackageReference Include="Microsoft.CodeAnalysis.BannedApiAnalyzers" Version="LATEST_STABLE" />
  </ItemGroup>
</Project>
```

---

## Api Entry Point (`Program.cs`)

The template below is the `--otel none` version. With `--otel otlp`, apply the replacement in **OpenTelemetry (`--otel otlp`)** below. With Auth = JWT, apply `dotnet-auth-jwt.md` → `Program.cs` additions. In all cases, replace `<ProjectName>` with the real project name.

```csharp
using System.Diagnostics;
using System.Reflection;
using Serilog;
using Serilog.Events;
using Scalar.AspNetCore;

// 版號 {tag 或建置日期}+{commit 7 碼}：每筆日誌都帶著，查問題時才能對回當時的程式碼
var version = typeof(Program).Assembly
    .GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion;

// Bootstrap logger：在完整 Serilog 設定載入前捕捉啟動錯誤。
// host 建立後由 ReadFrom.Configuration() 取代。
Log.Logger = new LoggerConfiguration()
    .MinimumLevel.Override("Microsoft", LogEventLevel.Information)
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Version", version)
    .WriteTo.Console(outputTemplate: "[{Timestamp:HH:mm:ss} {Level:u3}] {TraceId} {SpanId} {Message:lj} {Properties:j}{NewLine}{Exception}")
    .CreateBootstrapLogger();

try
{
    var builder = WebApplication.CreateBuilder(args);

    // 日誌——完整設定（sinks、enrichers、levels）讀取自 appsettings.json
    builder.Host.UseSerilog((ctx, services, lc) => lc
        .ReadFrom.Configuration(ctx.Configuration)
        .ReadFrom.Services(services)  // 允許使用由 DI 解析的 ILogger sink
        .Enrich.WithProperty("Version", version));

    // 未啟用 OpenTelemetry 時的追蹤：讓專案自己的 ActivitySource 能建立 activity，
    // 背景工作才會帶有 TraceId。加入 OpenTelemetry 後移除。
    using var activityListener = new ActivityListener
    {
        ShouldListenTo = source => source.Name.StartsWith("<ProjectName>.", StringComparison.Ordinal),
        Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.PropagationData
    };
    ActivitySource.AddActivityListener(activityListener);

    // OpenAPI（Microsoft.AspNetCore.OpenApi + Scalar UI）
    builder.Services.AddOpenApi();

    // 驗證（FluentValidation——validator 定義於 Application 專案）
    // builder.Services.AddValidatorsFromAssembly(typeof(SomeValidator).Assembly);
    // 注意：endpoint 以 IValidator<T>.ValidateAsync() 手動驗證，失敗時回傳 Results.ValidationProblem(...)。

    // 錯誤回應：未預期例外（500）與 middleware 回傳的空白錯誤（401／403／404）一律轉成 RFC 7807 Problem Details
    builder.Services.AddProblemDetails();

    // TODO: builder.Services.AddCqrs(typeof(SomeHandler).Assembly);
    // TODO: builder.Services.AddPersistence(builder.Configuration); // 註冊 WriteDbContext（寫入）+ ReadDbContext（讀取）
    builder.Services.AddInfrastructure(builder.Configuration); // TimeProvider、HybridCache + L2 等

    var app = builder.Build();

    app.UseExceptionHandler();   // 未預期例外 → 500 Problem Details，不帶 stack trace
    app.UseStatusCodePages();    // 沒有 body 的錯誤回應（例如驗證 middleware 的 401／403）補上 Problem Details

    if (app.Environment.IsDevelopment())
    {
        app.MapOpenApi();
        app.MapScalarApiReference(); // Scalar UI 預設路徑：/scalar/v1
    }

    // Serilog request logging——以每個 request 一筆結構化日誌（含狀態碼、耗時 ms）
    // 取代 ASP.NET Core 預設的 request 日誌。
    app.UseSerilogRequestLogging(options =>
    {
        options.MessageTemplate = "HTTP {RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0.0000} ms";
    });

    app.UseHttpsRedirection();

    // TODO: 在此掛載各資源的 Route Group，例如 app.MapArticlesGroup();

    app.Run();
}
catch (Exception ex) when (ex is not HostAbortedException)
{
    Log.Fatal(ex, "Host terminated unexpectedly");
}
finally
{
    Log.CloseAndFlush();
}

/// <summary>
/// 將 top-level statement 的進入點公開給整合測試專案。
/// 必要：否則 `WebApplicationFactory<Program>` 看不到編譯器產生的 `Program` 類別——
/// 它是 `internal`，所有整合測試都會編譯失敗。請勿刪除。
/// </summary>
public partial class Program;
```

### OpenTelemetry (`--otel otlp`)

Replace the `UseSerilog(...)` call and the whole `ActivityListener` block of the template above with the block below — the listener must go, because sampling takes the most permissive listener and it would override the OTel sampler. Add `using OpenTelemetry;` (for `UseOtlpExporter()`), `using OpenTelemetry.Metrics;`, `using OpenTelemetry.Resources;`, `using OpenTelemetry.Trace;` and drop `using System.Diagnostics;`.

```csharp
    // 日誌——Serilog 仍是唯一入口（Console/File sink 不變）；
    // writeToProviders 會把事件轉送給 OTel logger provider。
    // ClearProviders 避免預設的 Console provider 讓每行輸出兩次。
    builder.Logging.ClearProviders();
    builder.Host.UseSerilog((ctx, services, lc) => lc
        .ReadFrom.Configuration(ctx.Configuration)
        .ReadFrom.Services(services)
        .Enrich.WithProperty("Version", version),
        writeToProviders: true);

    // OpenTelemetry——logs + traces + metrics 經 OTLP 輸出。
    // 後端由 OTEL_EXPORTER_OTLP_ENDPOINT / _HEADERS / _PROTOCOL 決定，不寫在程式碼裡。
    builder.Services.AddOpenTelemetry()
        .ConfigureResource(resource => resource.AddService(builder.Environment.ApplicationName, serviceVersion: version))
        .WithTracing(tracing => tracing
            .AddSource("<ProjectName>.*")
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation())
        .WithMetrics(metrics => metrics
            .AddMeter("<ProjectName>.*")
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation())
        .WithLogging()
        .UseOtlpExporter();
```

---

## Endpoint Pattern

One class per API endpoint, mounted through a Route Group. An endpoint maps 1:1 to a command or query, so each file changes for one reason and the `Endpoints/` tree mirrors `Commands/` and `Queries/`.

```
Api/Endpoints/
├── IEndpoint.cs                    # IEndpoint + MapEndpoint<T>()
├── ErrorExtensions.cs
└── Articles/
    ├── ArticlesGroup.cs            # Route Group: prefix, tags, group-wide auth; lists its endpoints
    ├── ListArticlesEndpoint.cs
    └── CreateArticleEndpoint.cs    # + its request record
```

**Rules:**
- **One folder per Route Group**: `Endpoints/<Feature>/` holds that group's `<Feature>Group.cs` and all of its endpoint files, and nothing from another group. In the module-grouped layout the group folder nests under its module: `Endpoints/<Module>/<Feature>/`. Only the shared files (`IEndpoint.cs`, `ErrorExtensions.cs`) sit directly under `Endpoints/` — never an endpoint
- Endpoint class: `<Verb><Feature>Endpoint`, `internal sealed`, implements `IEndpoint`. `Map` holds exactly one `Map*` call pointing at a named `private static async Task<IResult> HandleAsync` (no inline lambdas)
- The route is relative to the group; every `Map*` call **must chain** `.WithName()`, `.WithSummary()`, `.WithDescription()`
- A request record lives in its endpoint's file; the response is the command/query's own `XxxResponse`
- `HandleAsync` validates, dispatches and unwraps — success returns `result.Value`, failure returns `result.Error!.ToProblem()` from `Endpoints/ErrorExtensions.cs` (below), the only place that maps `ErrorType` to a status code
- Group file: `<Feature>Group` with a `Map<Feature>Group` extension. It calls `MapGroup` once — route prefix, `.WithTags()`, group-wide auth and filters — and lists every endpoint with `MapEndpoint<T>()`. The list is explicit (no assembly scanning): the group file shows the resource's whole API surface, and an endpoint left off it returns 404, which its integration test catches
- `Program.cs` only calls `app.Map<Feature>Group()` — no API routes and no handler logic inside (serving `wwwroot` is exempt); `Testing Setup` → Endpoint location guard enforces it
- Keep each endpoint file small: one endpoint and its request record. Shared helpers go to their own file under `Endpoints/`, never into an endpoint or group file

`Endpoints/IEndpoint.cs`:
```csharp
internal interface IEndpoint
{
    static abstract void Map(IEndpointRouteBuilder group);
}

internal static class EndpointExtensions
{
    internal static IEndpointRouteBuilder MapEndpoint<TEndpoint>(this IEndpointRouteBuilder group)
        where TEndpoint : IEndpoint
    {
        TEndpoint.Map(group);
        return group;
    }
}
```

`Endpoints/Articles/ArticlesGroup.cs`:
```csharp
internal static class ArticlesGroup
{
    internal static void MapArticlesGroup(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/articles").WithTags("Articles");

        group.MapEndpoint<ListArticlesEndpoint>()
             .MapEndpoint<CreateArticleEndpoint>();
    }
}
```

`Endpoints/Articles/ListArticlesEndpoint.cs`:
```csharp
internal sealed class ListArticlesEndpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder group) => group
        .MapGet("/", HandleAsync)
        .WithName("ListArticles")
        .WithSummary("List articles")
        .WithDescription("Returns all articles.");

    private static async Task<IResult> HandleAsync(
        IQueryDispatcher queries,
        CancellationToken ct)
    {
        var result = await queries.DispatchAsync(new ListArticlesQuery(), ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : result.Error!.ToProblem();
    }
}
```

`Endpoints/Articles/CreateArticleEndpoint.cs`:
```csharp
internal sealed class CreateArticleEndpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder group) => group
        .MapPost("/", HandleAsync)
        .WithName("CreateArticle")
        .WithSummary("Create an article")
        .WithDescription("Creates an article and returns it.");

    private static async Task<IResult> HandleAsync(
        CreateArticleRequest req,
        IValidator<CreateArticleCommand> validator,
        ICommandDispatcher commands,
        CancellationToken ct)
    {
        var command = new CreateArticleCommand(req.Title, req.Content);

        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
            return Results.ValidationProblem(validation.ToDictionary());

        var result = await commands.DispatchAsync(command, ct);
        return result.IsSuccess
            ? Results.Created($"/api/articles/{result.Value!.Id}", result.Value)
            : result.Error!.ToProblem();
    }
}

internal sealed record CreateArticleRequest(string Title, string Content);
```

`Endpoints/ErrorExtensions.cs` — the mapping table from `dotnet-rules.md` → Error Responses, written once:
```csharp
internal static class ErrorExtensions
{
    internal static int ToStatusCode(this Error error) => error.Type switch
    {
        ErrorType.Validation => StatusCodes.Status400BadRequest,
        ErrorType.Unauthorized => StatusCodes.Status401Unauthorized,
        ErrorType.Forbidden => StatusCodes.Status403Forbidden,
        ErrorType.NotFound => StatusCodes.Status404NotFound,
        _ => throw new ArgumentOutOfRangeException(nameof(error), error.Type, "未對應的 ErrorType"),
    };

    internal static IResult ToProblem(this Error error)
        => Results.Problem(detail: error.Message, statusCode: error.ToStatusCode());
}
```

Route mounting section in `Program.cs`:
```csharp
// 掛載 Route Group（每個資源一個）
app.MapArticlesGroup();
```

### FastEndpoints variant

When FastEndpoints is chosen (SKILL.md item 10), these conventions replace the ones above. Everything else — CQRS dispatch, validators living in `Application`, the layer boundaries — is unchanged.

**Rules:**
- One endpoint per class, named `<Verb><Feature>Endpoint` (`CreateSupplierEndpoint`), under `Endpoints/{Group}/`
- Every endpoint joins its Route Group with `Group<TGroup>()` in `Configure()`; the `Group` subclass owns the route prefix, tags and group-wide auth, so `Post("/")` is relative to it
- Derive from `Endpoint<TRequest, TResponse>`, or `EndpointWithoutRequest<TResponse>` when there is no request body
- `Configure()` declares the route, auth, and OpenAPI metadata; `ExecuteAsync()` dispatches to CQRS and does nothing else
- **`ExecuteAsync` returns `Task<TResponse>`** in FastEndpoints 8.x — return the response object directly. The older `Task` + `await SendOkAsync(...)` pattern found in many online samples does **not** compile against these generic base classes (CS0508)
- Request/response records may co-locate in the endpoint file

`Endpoints/Suppliers/SuppliersGroup.cs`:
```csharp
internal sealed class SuppliersGroup : Group
{
    public SuppliersGroup()
    {
        Configure("api/suppliers", ep => ep.Description(b => b.WithTags("Suppliers")));
    }
}
```

`Endpoints/Suppliers/CreateSupplierEndpoint.cs`:
```csharp
internal sealed class CreateSupplierEndpoint(ICommandDispatcher commands)
    : Endpoint<CreateSupplierRequest, CreateSupplierResponse>
{
    public override void Configure()
    {
        Post("/");
        Group<SuppliersGroup>();
        Description(b => b
            .WithName("CreateSupplier")
            .WithSummary("Create a supplier")
            .WithDescription("Registers a supplier and returns its identifier."));
    }

    public override async Task<CreateSupplierResponse> ExecuteAsync(
        CreateSupplierRequest req, CancellationToken ct)
    {
        var result = await commands.DispatchAsync(new CreateSupplierCommand(req.TaxId, req.Name), ct);
        if (result.IsFailure)
            ThrowError(result.Error!.Message, result.Error.ToStatusCode()); // 中止 endpoint，回傳 Problem Details

        return new CreateSupplierResponse(result.Value);
    }
}

internal sealed record CreateSupplierRequest(string TaxId, string Name);
internal sealed record CreateSupplierResponse(Guid Id);
```

A `Result` failure goes through `ThrowError(result.Error!.Message, result.Error.ToStatusCode())`: it stops the endpoint and sends the mapped status, and with `c.Errors.UseProblemDetails()` (below) the body is RFC 7807 Problem Details. `ToStatusCode()` comes from the same `Endpoints/ErrorExtensions.cs` as the default variant (`ToProblem()` is unused here).

**Wiring in `Program.cs`:** `builder.Services.AddFastEndpoints();` and `app.UseFastEndpoints(c => c.Errors.UseProblemDetails());` — endpoints are discovered by assembly scan, so there is no per-feature `Map*` call.

**Validation:** FastEndpoints auto-runs a `Validator<TRequest>` found in the *endpoint's own* assembly. Validators for commands/queries stay in `Application` per the standard rule; a request-shape validator may sit beside its endpoint. When `ExecuteAsync` runs an `Application` validator, report its failures with `ValidationFailures.AddRange(validation.Errors); ThrowIfAnyErrors();` — 400 with per-field errors, never `ValidateAndThrowAsync`. Do not duplicate the same rule in both places.

**Two things to get right:**

1. **Zero endpoints is a startup failure.** `AddFastEndpoints()` throws `InvalidOperationException: FastEndpoints was unable to find any endpoint declarations!` when the assembly declares none — the host never builds and every integration test fails with a misleading error. The default variant has no such constraint. If the first scaffold has no business endpoints yet, ship a `/health` endpoint (which a K8s/Cloud Run deployment needs regardless) so the assembly is never empty.
2. **OpenAPI metadata comes from `Description(b => ...)`**, not from `.WithName()` chained on a `Map*` call. FastEndpoints also ships its own NSwag-based generator; do **not** enable it alongside `Microsoft.AspNetCore.OpenApi` — pick one document source. `AddOpenApi()` + `MapOpenApi()` with the metadata above is verified working (`/openapi/v1.json` serves correctly); richer cases (multiple response types, `ProducesProblem`, file upload) have not been verified and should be checked before relying on them.

---

## AI Guidance Files

Create AI guidance as two layers:

1. Root `AGENTS.md` — short index and mandatory reading policy.
2. `docs/agents/dotnet-rules.md` — full .NET development and testing rules.

Root `AGENTS.md` should stay concise. Do not paste the entire global `~/.agents/AGENTS.md` or the full `.NET` rules into it. Include only:

- Language rule: all AI responses, documents and code comments use Traditional Chinese; agent-facing files (`AGENTS.md`, skills) stay in English.
- Security and documentation alignment reminders.
- Brownfield safety: scan before editing; no unsolicited refactors.
- Package manager rule: `dotnet` for .NET, `pnpm` for frontend assets.
- Git safety: never run `git commit` without explicit user approval.
- Required references: before .NET/backend/API/database/test changes, read `docs/agents/dotnet-rules.md`.

Recommended root `AGENTS.md` shape:

```markdown
# Project Agent Instructions

All AI responses, documents and code comments must be in Traditional Chinese (正體中文). Agent-facing files (`AGENTS.md`, skills) are in English.

## Required References

Before .NET/backend/API/database/test changes, read:

- docs/agents/dotnet-rules.md

Also read local docs/specs before changing contracts:

- docs/
- README.md

## Operating Rules

- Follow existing project patterns before introducing new structure.
- Do not change API contracts without updating documentation first.
- Do not hardcode secrets.
- Use `dotnet` for .NET packages and `pnpm` for frontend assets.
- Never run `git commit` without explicit user approval.
- Before completion, run `dotnet build` and `dotnet test`.
```

Copy the full contents of `references/dotnet-rules.md` into `docs/agents/dotnet-rules.md`. The rules file must be self-contained and must not reference `~/.agents/` or this skill path.

---

## Domain Templates

Refer to `references/dotnet-domain-template.cs` (same directory as this file) for canonical implementations. **Which building blocks to scaffold depends on the chosen domain model style.**

**Rich Domain Model** — scaffold all of the following:
- One named `IXxxRepository` per aggregate in `Domain/Interfaces/` (see the `IOrderRepository` example)
- `IUnitOfWork` — persistence-agnostic `CommitAsync(CancellationToken)` contract in `Domain/Interfaces/`
- `IDomainEventDispatcher` in `Domain/Interfaces/` (if Domain Events enabled)
- `IDomainEventHandler<TEvent>` in `Domain/Interfaces/` (if Domain Events enabled)
- `IDomainEvent` / `DomainEvent` base record and `IHasDomainEvents` (`Domain/Events/`)
- `AggregateRoot<TId>` implementing `IHasDomainEvents` — `DomainEvents` collection and `ClearDomainEvents()` (`Domain/Entities/`)
- `Entity<TId>` for non-root child entities (`Domain/Entities/`)
- `ValueObject` abstract base — prefer `record` types for simple value objects (`Domain/ValueObjects/`)
- `Result<T>`, `Result`, `Error` and `ErrorType` for domain operation outcomes (`Domain/Common/`)
- Example Aggregate Root with factory method, behaviour methods, and domain events
- Rich Domain Services, if scaffolded, are pure domain logic and do not inject repositories. Application handlers load required aggregates and pass them into domain methods/services.

**Anemic Domain Model** — scaffold only:
- One named `IXxxRepository` per entity in **`Application/Interfaces/`**, typed against the plain POCO. `Domain` holds no persistence interfaces.
- `IUnitOfWork` — same persistence-agnostic `CommitAsync(CancellationToken)` contract in `Application/Interfaces/`
- Concrete POCO entities in `Domain/Entities/` with no base class
- Capability-named Domain Services in `Domain/DomainServices/` (only where shared logic exists) — pure logic; they inject **no repositories and no dispatcher**, only custom domain capability interfaces if genuinely needed. Handlers load the data and pass it in.
- `Result<T>`, `Result`, `Error` and `ErrorType` in `Domain/Common/`
- If Domain Events enabled: also scaffold `IDomainEvent`, `DomainEvent` (`Domain/Events/`), `IDomainEventDispatcher`, `IDomainEventHandler<TEvent>` (`Application/Interfaces/`), and `DomainEventDispatcher` in `Infrastructure/`
- **Do NOT** scaffold `AggregateRoot<TId>`, `Entity<TId>`, or `ValueObject`

**Domain Events dispatch flow — Rich Domain Model (automatic):**
1. Aggregate raises event via `AddDomainEvent(new SomethingHappenedEvent(...))` inside a behaviour method.
2. Command handler calls `await unitOfWork.CommitAsync(ct)` to commit the use case.
3. `IUnitOfWork` implementation collects pending `DomainEvents`, commits persistence first, then calls `IDomainEventDispatcher.DispatchAsync(events, ct)` after the transaction succeeds.
4. `DomainEventDispatcher` (Infrastructure) resolves `IDomainEventHandler<TEvent>` instances from DI and calls `HandleAsync` for each.
5. `IUnitOfWork` clears event queues after successful dispatch.
6. Application-layer event handlers in `Application/EventHandlers/` implement `IDomainEventHandler<TEvent>` and execute only local in-process side effects.

In-process domain event handlers must not perform irreversible or reliability-critical side effects directly. For simple workflows, perform external calls through explicit Application orchestration. If asynchronous processing is required, use retryable background work with idempotency.

**Domain Events dispatch flow — Anemic Domain Model (manual):**
1. The Application handler injects `IDomainEventDispatcher` via primary constructor (Domain Services never do — the interface lives in `Application`).
2. After completing repository operations and after the use case commit succeeds, the handler explicitly calls `await dispatcher.DispatchAsync(new[] { new SomethingHappenedEvent(...) }, ct)` for in-process side effects only.
3. `DomainEventDispatcher` (Infrastructure) resolves and invokes `IDomainEventHandler<TEvent>` instances from DI.
4. Application-layer event handlers execute side effects.

`IDomainEventDispatcher` and `IDomainEventHandler<TEvent>` interfaces live in `Domain/Interfaces/` (Rich) or `Application/Interfaces/` (Anemic). The `DomainEventDispatcher` implementation lives in `Infrastructure/`. Register via assembly scanning (see `references/dotnet-domain-template.cs`).

---

## CQRS Pattern

Follow the template in `references/dotnet-cqrs-template.cs` (same directory as this file). Place the generated code in `src/<ProjectName>.Application/Cqrs/CQRS.cs` (namespace `<ProjectName>.Application.Cqrs`) — a single file inside the Application project, not a standalone project. Business commands/queries/handlers go in Application's `Commands/`/`Queries/`/`EventHandlers/` folders (namespace `<ProjectName>.Application.*`).

> **The normative CQRS rules — command/query DB routing, the persistence-agnostic `IUnitOfWork` contract, EF+Dapper transaction sharing, and the `AppUnitOfWork` scoping rule — live in `dotnet-rules.md` → CQRS Implementation & Data Access. Do not restate them; this section only covers the mechanical wiring.**

Mechanics specific to scaffolding:

- Register handlers with `services.AddCqrs(typeof(SomeHandler).Assembly)` — assembly scanning only, never line-by-line. No MediatR, no in-memory event buses.
- All DI classes use **.NET 10 Primary Constructors** — no manual `private readonly` fields.
- `IUnitOfWork` and the per-aggregate `IXxxRepository` interfaces are defined in `Domain/Interfaces/` (Rich) or `Application/Interfaces/` (Anemic) and implemented in `Persistence/UnitOfWork/` and `Persistence/Repositories/`. `IXxxReadRepository` is defined in `Application/Interfaces/` and implemented in `Persistence/ReadRepositories/`.
- **The read/write split is mandatory and identical in every deployment.** Handlers never inject a `DbContext` — `Application` cannot reference EF Core, so a concrete context is not even reachable from a handler. Two abstractions always exist:
  - `IXxxRepository` — **write side**, one named interface per aggregate/entity, returns tracked aggregates/entities, used by CommandHandlers only.
  - `IXxxReadRepository` — **read side**, defined in `Application/Interfaces/`, returns query `Response` types, used by QueryHandlers only. It lives in `Application` rather than `Domain` because it returns query `Response` types, which are an Application concept; `Domain` must not know about them.

  Both are implemented in `Persistence` (`Repositories/` and `ReadRepositories/`), the first on `WriteDbContext`, the second on `ReadDbContext`. Whether a replica physically exists is a deployment fact: with none, `ConnectionStrings:Write` and `:Read` hold the same value and the split is logical; adding a replica changes `appsettings` only — no handler, interface, or query body changes.

- **Two contexts sharing one model by inheritance**, registered against different connections. This is scaffolded from day one, never as a later upgrade.

  Derive both from a common abstract base so `OnModelCreating` and the entity configurations are written **once** — two independently configured contexts over the same tables drift, and a missed change on one side produces behaviour differences that are hard to trace.

  ```csharp
  // Persistence/AppDbContext.cs — shared model, never registered in DI directly.
  public abstract class AppDbContext(DbContextOptions options) : DbContext(options)
  {
      protected override void OnModelCreating(ModelBuilder modelBuilder)
          => modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
  }

  // Persistence/WriteDbContext.cs — the only context that may write.
  public sealed class WriteDbContext(DbContextOptions<WriteDbContext> options)
      : AppDbContext(options);

  // Persistence/ReadDbContext.cs — read-only by construction, not by convention.
  public sealed class ReadDbContext : AppDbContext
  {
      public ReadDbContext(DbContextOptions<ReadDbContext> options) : base(options)
          => ChangeTracker.QueryTrackingBehavior = QueryTrackingBehavior.NoTracking;

      public override int SaveChanges()
          => throw new InvalidOperationException("ReadDbContext is read-only.");

      public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
          => throw new InvalidOperationException("ReadDbContext is read-only.");
  }
  ```

  The base **must** take the non-generic `DbContextOptions`. `DbContextOptions<T>` is invariant, so a derived context declaring `DbContextOptions<ReadDbContext>` cannot pass it to a base expecting `DbContextOptions<WriteDbContext>` — that is a compile error, not a runtime one. Each concrete context keeps its own generic options type so DI can bind them to different connections.

  `ReadDbContext` defaults to `NoTracking`, so a forgotten `AsNoTracking()` is not a bug, and `SaveChanges` on the read side throws instead of silently attempting a write against a replica.

  ```csharp
  builder.Services.AddDbContext<WriteDbContext>(options =>
      options.UseSqlServer(builder.Configuration.GetConnectionString("Write")));

  builder.Services.AddDbContext<ReadDbContext>(options =>
      options.UseSqlServer(builder.Configuration.GetConnectionString("Read")));
  ```
  Replace `UseSqlServer` with the chosen provider (`UseNpgsql` for PostgreSQL).

  **Do not add `DbSet`s to `ReadDbContext` or override its `OnModelCreating`.** Both contexts must expose exactly the same model; once they diverge EF treats them as different schemas and migration comparison breaks. Shape query results with `.Select()` projections or keyless entity types instead of altering the inherited model.

  **Which connection a handler uses** is normative and lives in `dotnet-rules.md` → CQRS Implementation → *Write vs Read routing*. Scaffold only the mechanism it depends on:

  - Read-side implementations always take `ReadDbContext`; write-side implementations always take `WriteDbContext`:
    ```csharp
    // Persistence/ReadRepositories/OrderReadRepository.cs
    public sealed class OrderReadRepository(ReadDbContext db) : IOrderReadRepository
    {
        public async Task<GetOrdersResponse> GetPagedAsync(int page, int pageSize, CancellationToken cancellationToken)
        {
            var query = db.Orders.AsNoTracking();
            var items = await query
                .OrderBy(o => o.Code)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .Select(o => new GetOrdersResponse.Item(o.Id, o.Code, o.Total))
                .ToListAsync(cancellationToken);
            return new GetOrdersResponse(items, await query.CountAsync(cancellationToken));
        }
    }
    ```
  - **Strong-consistency queries** (the five cases in `dotnet-rules.md`) must not reach for `WriteDbContext` from the handler — `Application` cannot see it. Register a second implementation of the same read interface bound to the write context and resolve it by key, so the choice stays in `Persistence` and the handler still depends only on an Application-layer abstraction:
    ```csharp
    // Persistence — same query code, write connection.
    public sealed class OrderStrongReadRepository(WriteDbContext db) : IOrderReadRepository { /* ... */ }

    services.AddScoped<IOrderReadRepository, OrderReadRepository>();
    services.AddKeyedScoped<IOrderReadRepository, OrderStrongReadRepository>("strong");

    // Application — the case is named at the injection point.
    // Strong consistency, case (1): backs the detail page the user is redirected
    // to immediately after CreateOrderCommand — must not read a lagging replica.
    public sealed class GetOrderByIdQueryHandler(
        [FromKeyedServices("strong")] IOrderReadRepository orders)
        : IQueryHandler<GetOrderByIdQuery, Result<GetOrderByIdResponse>> { /* ... */ }
    ```
    When no replica exists both connection strings are identical, so the keyed and default implementations read the same database and the handler behaves the same either way.
  - EF Core migrations and the design-time factory bind to the **Write** connection explicitly, so `dotnet ef` never issues DDL against a replica. With two contexts present `dotnet ef` cannot infer which one to use, so migration commands must name it — `dotnet ef migrations add <Name> --context WriteDbContext` — and only `WriteDbContext` gets a design-time factory:
    ```csharp
    public sealed class WriteDbContextFactory : IDesignTimeDbContextFactory<WriteDbContext>
    {
        public WriteDbContext CreateDbContext(string[] args)
        {
            var configuration = new ConfigurationBuilder()
                .SetBasePath(Directory.GetCurrentDirectory())
                .AddJsonFile("appsettings.json")
                .AddJsonFile("appsettings.Development.json", optional: true)
                .AddEnvironmentVariables()
                .Build();

            var options = new DbContextOptionsBuilder<WriteDbContext>()
                .UseSqlServer(configuration.GetConnectionString("Write"))
                .Options;

            return new WriteDbContext(options);
        }
    }
    ```
  - Health checks probe **both** connections separately; a healthy write connection says nothing about the replica.
  - `IUnitOfWork` and every write-side repository take `WriteDbContext`; `ReadDbContext` is taken only by read-side repository implementations. Both stay inside `Persistence`.
  - A transaction never spans `WriteDbContext` and `ReadDbContext`. `IUnitOfWork` owns the write context only.
  - `AddPersistence()` registers `WriteDbContext`, `ReadDbContext`, `AppUnitOfWork` (scoped, then `IUnitOfWork` mapped to it), and every repository/read repository. `AppDbContext` is never registered.

---

## GUID Keys

IDs are UUID V7 assigned in application code (`dotnet-rules.md` → GUID/UUID Strategy). The mapping differs by provider.

**SQL Server** — add `Persistence/Configurations/GuidKeyExtensions.cs` and call `HasGuidKey()` in every entity configuration with a GUID key:

```csharp
internal static class GuidKeyExtensions
{
    /// <summary>
    /// Guid 主鍵設為非叢集，另以 IDENTITY 的 shadow 欄位 ClusterKey 作為叢集索引。
    /// SQL Server 的 uniqueidentifier 排序與 UUID V7 的時間順序不一致，直接叢集會造成索引碎裂。
    /// </summary>
    internal static void HasGuidKey<T>(this EntityTypeBuilder<T> builder, Expression<Func<T, object?>> key)
        where T : class
    {
        builder.HasKey(key).IsClustered(false);
        builder.Property<long>("ClusterKey").UseIdentityColumn();
        builder.HasIndex("ClusterKey").IsUnique().IsClustered();
    }
}
```

```csharp
internal sealed class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> builder)
    {
        builder.HasGuidKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever(); // ID 由應用程式以 Guid.CreateVersion7() 指定
    }
}
```

The generated table has `PRIMARY KEY NONCLUSTERED ([Id])` and a unique clustered index on `[ClusterKey] bigint IDENTITY`.

**PostgreSQL** — no extension: `builder.HasKey(x => x.Id);` plus the same `ValueGeneratedNever()`.

---

## HybridCache

Standard in every project (`dotnet-rules.md` → Caching). `AddInfrastructure()` registers `TimeProvider`, `HybridCache` and exactly one L2:

```csharp
public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.TryAddSingleton(TimeProvider.System);

        // HybridCache（標配）：L1 為記憶體，L2 為 db cache（Write 連線上的 dbo.DistributedCache 資料表）
        services.AddHybridCache();
        services.AddDistributedSqlServerCache(options =>
        {
            options.ConnectionString = configuration.GetConnectionString("Write");
            options.SchemaName = "dbo";
            options.TableName = "DistributedCache";
        });

        return services;
    }
}
```

Replace the `AddDistributedSqlServerCache` call for the other L2s:

```csharp
        // PostgreSQL db cache：資料表 public.distributed_cache 由套件在第一次使用時建立（連線帳號需要建表權限）
        services.AddDistributedPostgresCache(options =>
        {
            options.ConnectionString = configuration.GetConnectionString("Write");
            options.SchemaName = "public";
            options.TableName = "distributed_cache";
            options.CreateIfNotExists = true;
        });

        // Redis（--redis-cache）：連線字串 ConnectionStrings:Redis
        services.AddStackExchangeRedisCache(options =>
            options.Configuration = configuration.GetConnectionString("Redis"));
```

### Cache table and first migration

Create the first migration during scaffolding whenever the model or the cache needs a table — SQL Server with db cache, or Auth = JWT (`AuthSessions`). PostgreSQL db cache creates its own table; Redis needs none; with neither JWT nor a SQL Server cache there is nothing to migrate yet.

```bash
dotnet ef migrations add InitialCreate --context WriteDbContext \
  --project src/<ProjectName>.Persistence --startup-project src/<ProjectName>.Api
```

`dotnet ef migrations add` does not connect to the database, so the empty committed connection string is enough. For SQL Server db cache, add the cache table to that migration by hand — it is not part of the EF model. The schema is the one `dotnet sql-cache create` produces:

```csharp
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // HybridCache 的 L2（db cache）：Microsoft.Extensions.Caching.SqlServer 使用的資料表，
            // 結構與 `dotnet sql-cache create` 產生的相同；不在 EF model 裡，所以手寫 SQL。
            migrationBuilder.Sql("""
                CREATE TABLE [dbo].[DistributedCache] (
                    [Id] nvarchar(449) COLLATE SQL_Latin1_General_CP1_CS_AS NOT NULL,
                    [Value] varbinary(max) NOT NULL,
                    [ExpiresAtTime] datetimeoffset NOT NULL,
                    [SlidingExpirationInSeconds] bigint NULL,
                    [AbsoluteExpiration] datetimeoffset NULL,
                    CONSTRAINT [PK_DistributedCache] PRIMARY KEY ([Id])
                );
                CREATE NONCLUSTERED INDEX [Index_ExpiresAtTime] ON [dbo].[DistributedCache] ([ExpiresAtTime]);
                """);

            // …EF 產生的 CreateTable（例如 AuthSessions）
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP TABLE [dbo].[DistributedCache];");

            // …EF 產生的 DropTable
        }
```

---

## Environment & Configuration

`appsettings.json` (production defaults):

```json
{
  "Serilog": {
    "Using": [
      "Serilog.Sinks.Console",
      "Serilog.Sinks.File"
    ],
    "MinimumLevel": {
      "Default": "Information",
      "Override": {
        "Microsoft": "Warning",
        "Microsoft.Hosting.Lifetime": "Information",
        "System": "Warning"
      }
    },
    "WriteTo": {
      "Console": {
        "Name": "Console",
        "Args": {
          "outputTemplate": "[{Timestamp:HH:mm:ss} {Level:u3}] {TraceId} {SpanId} {Message:lj} {Properties:j}{NewLine}{Exception}"
        }
      },
      "File": {
        "Name": "File",
        "Args": {
          "path": "logs/app-.log",
          "rollingInterval": "Day",
          "retainedFileCountLimit": 30,
          "outputTemplate": "{Timestamp:yyyy-MM-dd HH:mm:ss.fff zzz} [{Level:u3}] {TraceId} {SpanId} {Message:lj} {Properties:j}{NewLine}{Exception}"
        }
      }
    },
    "Enrich": [ "FromLogContext", "WithMachineName", "WithProcessId", "WithThreadId" ]
  },
  "ConnectionStrings": {
    "Write": "",
    "Read": ""
  }
}
```

With `--redis-cache`, `ConnectionStrings` also holds `"Redis": ""`. With Auth = JWT, both files gain the `Jwt` section (and Development the `Cors` section) from `dotnet-auth-jwt.md` → `appsettings` additions. Each external service adds its own section to both files, with `UseFake` `false` in `appsettings.json` and `true` in `appsettings.Development.json` (`dotnet-rules.md` → External Services).

`Write` and `Read` are always both present and both consumed — `WriteDbContext` binds to `Write`, `ReadDbContext` to `Read` (SKILL.md item 4). With no replica they hold the same value, so adding a replica later is a config change rather than a rename across every environment and secret store.

`appsettings.Development.json` (full file — overrides production defaults):

```json
{
  "Serilog": {
    "MinimumLevel": {
      "Default": "Debug",
      "Override": {
        "Microsoft.EntityFrameworkCore.Database.Command": "Information"
      }
    },
    "WriteTo": {
      "Console": {
        "Name": "Console",
        "Args": {
          "outputTemplate": "[{Timestamp:HH:mm:ss} {Level:u3}] {TraceId} {SpanId} {Message:lj} {Properties:j}{NewLine}{Exception}"
        }
      }
    }
  },
  "ConnectionStrings": {
    "Write": "",
    "Read": ""
  }
}
```

In CI/production, inject `ConnectionStrings__Write` and `ConnectionStrings__Read` as environment variables — both are required, and without a replica they carry the same value. Never commit real connection strings.

Logging and telemetry settings that vary per deployment are also environment variables (rules: `dotnet-rules.md` → Logging, Connecting an external backend):

- `Serilog__WriteTo__File__Args__path` — points the log file at persistent storage; works because `WriteTo` uses named keys.
- `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_PROTOCOL` — `--otel otlp` only; select the backend.
- `ConnectionStrings__Redis` — `--redis-cache` only.
- `Jwt__SigningKey` — Auth = JWT; random, at least 32 bytes. Committed files leave every secret empty with one exception: `appsettings.Development.json` carries the placeholder signing key so a fresh clone runs, and outside Development that placeholder fails startup.

If automated auth tests require test backdoors, add a non-production-only `Testing` config section (for example `FixedOtp` or `EnableTestUserHeader`) and middleware that rejects those bypasses outside Development/Test environments. Do not scaffold this by default.

---

## Testing Setup

> Full testing policy (frameworks, coverage standard, excluded projects) lives in `dotnet-rules.md` → Testing Guidelines. Scaffold-specific wiring only:

- Two projects only: `tests/<ProjectName>.UnitTests/` and `tests/<ProjectName>.IntegrationTests/`.
- The **IntegrationTests** project file must use `Microsoft.NET.Sdk.Web` (`<Project Sdk="Microsoft.NET.Sdk.Web">`) so `WebApplicationFactory` resolves the ASP.NET Core host — this is the one setup detail that is easy to miss.
- Packages per the scaffold command list above (`xunit.v3` + NSubstitute; IntegrationTests also gets `Microsoft.AspNetCore.Mvc.Testing`).
- Pass `TestContext.Current.CancellationToken` to every call in a test that accepts a `CancellationToken`; omitting it fails the build (`xUnit1051`).
- `Program.cs` must end with `public partial class Program;` (see the entry point template) or `WebApplicationFactory<Program>` will not compile.

### Endpoint location guard

Add `tests/<ProjectName>.IntegrationTests/EndpointLocationTests.cs` in the first scaffold (default endpoint variant). It fails when any route in the `Api` assembly is mapped outside an `Endpoints` class — a lambda in `Program.cs`, a second handler in a group file, a lambda inside an endpoint:

```csharp
public sealed class EndpointLocationTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public void 所有路由都定義在_Endpoints_目錄下的_Endpoint_類別()
    {
        using var client = factory.CreateClient(); // 啟動 host，路由才會註冊完成
        var apiAssembly = typeof(Program).Assembly;

        var offenders = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Where(endpoint => endpoint is not RouteEndpoint { Order: int.MaxValue }) // MapFallback：提供 wwwroot 的前端頁面，不是 API
            .Select(endpoint => endpoint.Metadata.GetMetadata<MethodInfo>())
            .Where(method => method?.DeclaringType?.Assembly == apiAssembly)
            .Where(method => method!.DeclaringType!.IsNested // lambda 會編譯成巢狀類別
                || method.DeclaringType.Namespace?.StartsWith("<ProjectName>.Api.Endpoints", StringComparison.Ordinal) != true
                || !method.DeclaringType.Name.EndsWith("Endpoint", StringComparison.Ordinal))
            .Select(method => $"{method!.DeclaringType!.FullName}.{method.Name}")
            .ToList();

        Assert.Empty(offenders);
    }
}
```

Framework routes (OpenAPI, Scalar) belong to other assemblies and are ignored; so is the SPA fallback that serves `wwwroot`, which `MapFallback` registers with order `int.MaxValue`. Under the FastEndpoints variant this test is not needed: the framework only discovers `Endpoint<>` classes.

### WebApplicationFactory — three traps that cost real debugging time

**1. Inject test configuration with `UseSetting`, not `ConfigureAppConfiguration`.**

Secrets are empty strings in the committed `appsettings.*.json` by policy (the Development JWT placeholder aside), and `ConfigureAppConfiguration` sources are overridden by the application's own `appsettings.{Environment}.json` — so the app reads the empty value back. Nothing fails at startup: DI resolves, the host builds, and every DI-level test passes. Only actual HTTP requests return 500, from deep inside a component that received an empty key (for example `IDX10703: ... key length is zero` from JWT). The symptom is far from the cause.

`UseSetting` takes precedence over file-based sources:

```csharp
public class ApiFactory : WebApplicationFactory<Program>
{
    internal const string TestSigningKey = "integration-test-signing-key-value-at-least-32-chars";
    private const string TestConnectionString = "Host=localhost;Database=app_test;Username=postgres;Password=postgres";

    protected virtual string EnvironmentName => Environments.Development;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(EnvironmentName);

        // 不要用 ConfigureAppConfiguration——appsettings.Development.json 會覆蓋這些值。
        builder.UseSetting("ConnectionStrings:Write", TestConnectionString);
        builder.UseSetting("ConnectionStrings:Read", TestConnectionString);
        builder.UseSetting("Jwt:SigningKey", TestSigningKey); // Auth = JWT 才需要

        builder.ConfigureTestServices(services =>
        {
            // HybridCache 的 L2 換成記憶體版，測試不必連 DB 或 Redis。
            // AddDistributedMemoryCache 用 TryAdd 註冊，必須先移除既有的 L2。
            services.RemoveAll<IDistributedCache>();
            services.AddDistributedMemoryCache();
        });
    }
}

/// <summary>驗證只在非 Development 環境成立的行為（Secure cookie、不開 CORS、金鑰檢查）。</summary>
public sealed class ProductionApiFactory : ApiFactory
{
    protected override string EnvironmentName => Environments.Production;
}
```

`HybridCacheRegistrationTests` belongs in the first scaffold — it proves `HybridCache` and an L2 are registered:

```csharp
public sealed class HybridCacheRegistrationTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task HybridCache_與_L2_都已註冊且可讀寫()
    {
        var cache = factory.Services.GetRequiredService<HybridCache>();
        Assert.NotNull(factory.Services.GetRequiredService<IDistributedCache>());

        var value = await cache.GetOrCreateAsync("test:key", _ => ValueTask.FromResult("cached"),
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal("cached", value);
    }
}
```

EF Core does not connect at startup, so a syntactically valid connection string is enough for host-composition tests; tests that actually read or write need a real database (Testcontainers or a local instance).

**2. Resolving `IUnitOfWork` in a test requires `CreateAsyncScope()`.**

`AppUnitOfWork` implements only `IAsyncDisposable` (the `IUnitOfWork` interface itself is not disposable — the scope owns it), and disposing a *synchronous* scope that holds an `IAsyncDisposable`-only service throws:

> `InvalidOperationException: '...UnitOfWork' type only implements IAsyncDisposable. Use DisposeAsync to dispose the container.`

In production the container handles scope disposal, so this only surfaces where scopes are created by hand — integration tests and background/batch work:

```csharp
await using var scope = factory.Services.CreateAsyncScope();   // 不是 CreateScope()
var uow = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
```

The test method must then be `async Task`, not `void`.

**3. Run integration tests sequentially.**

Every `WebApplicationFactory` runs `Program` once, and the Serilog bootstrap logger is the process-wide `Log.Logger`. Two factories starting in parallel (xUnit runs test classes in parallel, and each fixture type is its own host) freeze each other's logger; the losing host's `Program` throws inside its `try`, the `catch` logs and returns, and the test sees only *"The entry point exited without ever building an IHost"*. A single test class passes on its own, so it looks flaky. Add `tests/<ProjectName>.IntegrationTests/AssemblyInfo.cs`:

```csharp
using Xunit.Sdk;
using Xunit.v3;

// 每個 WebApplicationFactory 都會執行一次 Program：Serilog 的 bootstrap logger 是全域的 Log.Logger，
// 多個 host 平行啟動會互相凍結（"The logger is already frozen"），所以整合測試依序執行。
[assembly: Parallelization(Mode = ParallelMode.None)]
```
