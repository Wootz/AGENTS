---
name: 0-dotnet-project-setup
description: Scaffold a complete .NET backend project from scratch using the repository's .NET conventions for Clean Architecture, CQRS (with an Anemic or DDD Rich domain model), Central Package Management, package selection, testing, and validation. Use this skill whenever the user wants to create or initialize a new .NET solution, ASP.NET Core API, C# backend service, Web API, microservice, or backend project skeleton, even if they only say "new API", "set up backend", "create .NET project", "scaffold service" (「建立 .NET 專案」「開新後端」「建一個 Web API」), or similar. This skill is only for new .NET backend codebases, not routine feature work in an existing app.
---

# .NET Project Setup

This skill walks through scaffolding a production-ready .NET backend project following **Clean Architecture + mandatory CQRS + mandatory read/write split** (with an Anemic or DDD Rich domain model), complying with the conventions in `AGENTS.md` and `dotnet-rules.md`.

> **Language**: All questions asked to the user and all responses **must be in Traditional Chinese (正體中文)**, and so are the code comments and human-facing documents this skill generates (README, docs). Agent-facing files it generates (`AGENTS.md`, `CLAUDE.md`), code, file paths, and technical identifiers remain in English.

## Step 0: Inspect Local Context

Before asking questions or writing files:

1. Check whether the target directory already exists.
2. If it exists, scan local docs first (`docs/`, `doc/`, `architecture/`, `specs/`, `README.md`, `AGENTS.md`) and read any files that define architecture, API contracts, DB conventions, or UI/API naming.
3. If local documentation conflicts with this skill or `references/`, **the user decides — always ask.** Neither side wins by default: not the docs, not this skill. Report **all** conflicts at once as a table of *item / what the docs say / what this skill says / consequence*, then ask a single question and wait:

   > "本地文件與 skill 預設有 N 處衝突。以何者為準？"
   > (a) **以文件為準** — skill 只補不衝突的部分
   > (b) **以 skill 為準** — 先更新文件，再依 skill 建置
   > (c) **逐項裁示**

   Present the options neutrally — do not mark one as recommended or likely-correct. Do not resolve any conflict on your own judgement, and do not treat a documented architectural decision as a defect to correct. Ask once with everything in it rather than walking the user through conflicts one at a time across several turns; that is what makes this step expensive. **Write nothing until the answer arrives.**
4. If the target is a truly new empty directory with no local docs, proceed with the reference files in this skill.

## Step 1: Capture Intent

Before writing any files, collect the following. Ask all questions upfront in a single message — do not ask one at a time.

### Required Before Scaffolding

Do not run scaffold commands until these are confirmed:

**0. Project purpose & goals** — If the user has not already described the system's purpose, ask explicitly before proceeding:
   - *"What is this system for? Who are the users? What are the core business workflows?"*
   - This is essential for giving accurate architectural recommendations. Without it, defaulting to generic advice risks over- or under-engineering the solution.
   - Use the answer to calibrate recommendations for items 6–12 below.

1. **Project name / namespace root** — e.g. `MyApp`, `Acme.OrderService`
2. **Database provider** — **SQL Server (preferred default)**, then **PostgreSQL**. Ask before adding provider packages. Do not use SQLite (not used for development here).
3. **Database timezone** — ⚠️ **MANDATORY — ask in Step 1, not later.** Ask explicitly: *"What timezone should the database use? (e.g., UTC, Asia/Taipei)"* It is not only a schema concern: it fixes the API's time contract (what `createdAt` in a response means) and therefore belongs in the README before any endpoint or document is written. A project that writes docs first and code later will otherwise reach migrations with the question still open.
4. **Database topology** — **fixed, never asked, never offered as a choice.** CQRS and the read/write split are mandatory in every scaffolded project:
   - `ConnectionStrings:Write` + `ConnectionStrings:Read`, always both present.
   - Two contexts, always: `WriteDbContext` (bound to `Write`) and `ReadDbContext` (bound to `Read`), both deriving from a shared abstract `AppDbContext`. Write repositories and `IUnitOfWork` take `WriteDbContext`; read repositories take `ReadDbContext`.
   - Two repository families, always: `IXxxRepository` (CommandHandlers) and `IXxxReadRepository` (QueryHandlers). Neither handler type may inject the other's family, and no handler injects a `DbContext` — upheld by review and the `I*ReadRepository` naming convention.
   - Without a physical replica (local development, small deployments) both connection strings hold the **same value**; the split is then logical, and adding a real replica is a config change only.
   - State in the README that the read/write split is in force and whether `Read` currently points at a replica or at the same database as `Write`. Details in `references/dotnet-scaffold.md` → CQRS Pattern.
5. **Features / bounded contexts** — what domains does this service handle? (Helps decide initial module/aggregate names.)

5a. **Directory grouping** — derive it from the answer to item 5 and confirm; do not ask blind:
   - **By technical type** *(default)* — `Application/Commands/`, `Queries/`, `Domain/Entities/`… Right for one or a few feature areas.
   - **By module (vertical slice)** — `Application/Modules/{Module}/Commands/`… Right once the service has many distinct business modules (roughly 5+, or a requirements doc that already enumerates them). At that size a flat `Commands/` folder accumulates hundreds of files and every change means hopping between five technical folders.
   - Modules follow **aggregate boundaries**, not tables, or the module count explodes.
   - `Persistence` and `Infrastructure` are **never** split by module — see `references/dotnet-scaffold.md` → Directory Structure for the layout and why.

### Architecture Choices

Ask these in the same upfront message and include the recommended default. If the user says "use sensible defaults", apply the recommendations below and state them before scaffolding.

6. **Domain model style** — ask which of the two to use. Both are established architectures with published reference implementations; state the recommendation and the reference so the user is choosing between known options, not a house style:
   - ✅ **Anemic Domain Model** *(Default — recommended unless the domain has invariants that are genuinely hard to keep correct)* — Entities are plain data holders. Business logic lives in Application handlers; genuinely shared domain logic moves to capability-named Domain Services. This is **Clean Architecture / Onion Architecture**, as in Microsoft's **eShopOnWeb**. Call it Clean Architecture + CQRS — **not DDD**; it uses DDD's layering and vocabulary without the Rich Domain Model.
   - **Rich Domain Model** *(Choose when the domain has complex invariants to enforce or multiple aggregates that interact)* — Entities encapsulate behaviour and enforce invariants (`Order.AddItem()`, `Order.Cancel()`). This is **DDD** proper, as in Microsoft's **eShopOnContainers** Ordering service. Keeps the Application layer thin, at the cost of modelling effort the team has to sustain.
   - ⚠️ **Do not mix them.** Rich-looking entities whose rules actually live in handlers is neither architecture and has no reference implementation to check against. Whichever is chosen, apply it consistently.
   - ⚠️ **Anemic's known failure mode is rule scatter.** With no entity to own an invariant, the same rule gets re-implemented in each handler that needs it, and they drift. Say this when recommending Anemic, along with the two countermeasures: (a) every state transition goes through **one** entry point — never let a second handler assign the status field directly; (b) the moment a rule is needed by a second handler, extract it to a capability-named Domain Service (item 6a) rather than copying it. Neither is enforced by the compiler, so they belong in the project's `AGENTS.md`/review checklist.
   - The choice drives concrete enforcement at scaffold time (Rich: private setters + factory methods, no public parameterless ctors; Anemic: POCOs, plus capability-named Domain Services **only where shared domain logic actually exists** — see item 6a). Those details are applied in **Step 3** and specified in `references/dotnet-rules.md` → **Domain Model Style / DDD Building Blocks**.

6a. **Domain Services (Anemic only)** — **do not scaffold one per entity.** A Domain Service is justified only when logic passes both tests: (1) it is a **business rule** — not HTTP, persistence, or formatting, which belong in Infrastructure or stay in the handler; and (2) it is **shared by more than one handler**. The main business logic lives directly in the Application handlers — **the handlers are the service layer**. Default to none and extract one when a second handler needs the same rule; the boundary is clearer then than it is up front.
   - **Name by capability, never by entity**: `PricingService`, `CreditCheckService` — not `OrderService`. Rationale and the full rule are in `references/dotnet-rules.md` → Domain Model Style.
   - **Handlers are the service layer**: a handler whose body is a single call into a Domain Service adds boilerplate without value — the logic belongs in the handler.
7. **Domain Events** — ask whether to enable Domain Events support. Applies to **both** domain model styles, but the dispatch mechanism differs:
   - ✅ **Recommended for Rich Domain Model** — aggregates queue events internally via `AddDomainEvent()`; `IUnitOfWork.CommitAsync()` commits persistence first, then dispatches domain events after the transaction succeeds. Side effects are fully decoupled from the command handler.
   - ✅ **Also supported for Anemic Domain Model** — the Application handler dispatches events explicitly after the use case commit succeeds. No `AggregateRoot` is needed. Recommended when the Anemic model still has meaningful state transitions that require decoupled in-process side effects (e.g. cache invalidation). Emails and other external calls stay out of these handlers, since a Unit of Work rollback cannot recall them (`references/dotnet-rules.md` → Event-Driven Design).
   - ⚠️ **Skip if the domain has no meaningful state transitions that trigger side effects** — unnecessary complexity for simple CRUD flows.
   - If enabled: see Step 3 for the full list of files to scaffold.
8. **Result Pattern** — **fixed; never asked, not optional.** Outward-facing results are `Result`; components may throw:
   - **Outward (fixed)**: every command/query handler returns `Result`/`Result<T>` — the contract `Application` exposes to `Api`. Expected business outcomes ("record not found", "email already taken", "insufficient stock") travel in it, under both domain models.
   - **Components (free)**: entities, value objects, Domain Services and Infrastructure may return `Result` or throw, whichever reads better. The handler owns the conversion: an expected outcome that a component signals by throwing is prevented by a check or caught in the handler and returned as a failed `Result`.
   - **Uncaught exceptions are 500**: infrastructure faults (DB unreachable, serialization errors) and bugs are never wrapped in `Result`.
   - A failure carries `Error(ErrorType, Message)`; `ErrorType` is `Validation` (400), `Unauthorized` (401), `Forbidden` (403), `NotFound` (404) — no 409/422, business-rule failures are `Validation`. The API layer maps it in one place, `Api/Endpoints/ErrorExtensions.cs`. Full table in `references/dotnet-rules.md` → Error Responses.
   - `Result<T>` lives in `Domain/Common/` under both models — it is a domain vocabulary type, not a persistence or transport concern. Scaffold it from `references/dotnet-domain-template.cs`.
9. **Event-Driven Design (EDD / Integration Events)** — ask whether the system needs event-driven communication between services or bounded contexts. Calibrate the recommendation based on the project nature described in item 0:
   - ✅ **Recommend enabling when**: microservices architecture; integration with external platforms (payment gateways, notification services, logistics); async workflows where services must react to each other's state changes; high-decoupling requirements between bounded contexts.
   - ❌ **Recommend skipping when**: simple monolith or internal tool with no inter-service communication; all business flows are synchronous and self-contained; team lacks message broker operational experience and the project doesn't justify the overhead.
   - Compatible with **both** Rich and Anemic Domain Models — Integration Events are an Application/Infrastructure concern, not a domain modelling concern.
   - If enabled: scaffold only the minimal event contracts needed by the confirmed use case, such as `Application/IntegrationEvents/` and `Application/Interfaces/IEventBus.cs`, plus a broker-specific implementation and `FakeEventBus` in `Infrastructure/`, selected by `EventBus:UseFake` (`references/dotnet-rules.md` → External Services). Ask which message broker to target (RabbitMQ, Azure Service Bus, Kafka, etc.).
10. **Endpoints** — **one class per API endpoint, mounted through Route Groups; fixed, never asked.** An endpoint maps 1:1 to a command or query. Inline lambdas in `Program.cs`, several endpoints in one class, and MVC Controllers are never scaffolded. Only the implementation is a choice:

   | Option | When |
   |--------|------|
   | **Endpoint classes + Route Groups** *(default — no package)* | Normal case. Each endpoint is a class implementing `IEndpoint`; one group file per resource owns the route prefix and shared metadata, and lists its endpoints |
   | **FastEndpoints** | The user asks for it, or its extras (request binding and validation pipeline, pre/post processors) are worth the dependency. Same one-class-per-endpoint shape, grouped with `Group<T>` |

   Both follow `references/dotnet-scaffold.md` → Endpoint Pattern.
11. **Object mapper** — **fixed: always Mapperly; never ask and never offer an alternative.** Source generator: zero runtime overhead, compile-time type safety, mapping errors caught at build time.
   - 🚫 **AutoMapper is strictly forbidden** regardless of user preference.
12. **Logging, Tracing, Metrics** — **all three mandatory; never ask whether to include them.** Logging is Serilog; tracing and metrics use the built-in .NET APIs (`Activity`/`ActivitySource`, `Meter`) and need no package. Logs link to traces by `{TraceId}`/`{SpanId}` in the Serilog output templates (`references/dotnet-rules.md` → Logging, Tracing & Metrics).
   - **File and Console sinks are fixed; other destinations are not decided here.** File is mandatory under `--otel none`, Console in Development. Any further destination (ELK, a vendor backend) is added after scaffolding through `appsettings.json` `WriteTo` or OTLP (`references/dotnet-rules.md` → Connecting an external backend). Do not ask about it during setup.
   - **OpenTelemetry is optional and defaults to none** (`--otel none` installs no OTel package). `--otel otlp` exports logs, traces and metrics over OTLP; the backend (Azure, GCP, ELK …) is chosen by `OTEL_EXPORTER_OTLP_*` environment variables, never by code. Offer it **only** when the user has described an observability backend; otherwise leave it at none.
13. **Auth** — **fixed: JWT for every website; never asked.** Cookie + Bearer access token, session-backed refresh rotation with reuse detection, immediate logout, session-bound XSRF token (`references/dotnet-rules.md` → Authentication (JWT)). API Key and no-auth are not offered.
   - **The one exception is a site whose platform supplies the identity** — e.g. a LINE LIFF app verifying the LINE token. Raise it only when item 0 describes such a site, and confirm. Then scaffold with `--auth external`: no JWT package, components or frontend document; the README records that the project implements the platform verification itself.
14. **Cache** — **HybridCache is fixed in every project** (independent of Auth). Ask only: *"是否使用 Redis cache？"* Default **No** → the L2 is the db cache on the `Write` connection; **Yes** → `--redis-cache`, L2 on Redis (`ConnectionStrings:Redis`). Recommend Redis only when the user already runs Redis or expects several instances under real load — with JWT, the db cache costs one database round trip per authenticated request.

## Step 1.5: Confirm Before Scaffolding

⚠️ **Mandatory. Do not run `scripts/scaffold.sh` until the user has replied to this summary.**

Several items above are applied without being asked (Endpoint classes + Route Groups, OpenTelemetry none, JWT auth, HybridCache). Silent defaults are only acceptable if the user gets one clear chance to reverse them, so present everything that was decided — asked *and* defaulted — as a single compact summary and wait for confirmation.

Render it as a table with a **Source** column so defaults are visually distinct from the user's own answers:

```
| Setting            | Value                    | Source    |
|--------------------|--------------------------|-----------|
| Project name       | Acme.OrderService        | you       |
| DB provider        | SQL Server               | you       |
| DB timezone        | Asia/Taipei              | you       |
| DB topology        | CQRS + Write/Read split, two DbContexts | fixed |
| Domain model       | Anemic (Clean Arch + CQRS) | default |
| Domain Events      | Enabled                  | you       |
| Result Pattern     | Handlers return Result   | fixed     |
| EDD                | Skipped                  | you       |
| Endpoints          | Endpoint classes + Route Groups | default |
| Object mapper      | Mapperly                 | fixed     |
| Logging            | Serilog (File + Console) | fixed     |
| Tracing / Metrics  | Built-in (Activity / Meter) | fixed  |
| OpenTelemetry      | None                     | default   |
| Auth               | JWT                      | fixed     |
| HybridCache        | HybridCache + L2         | fixed     |
| Redis cache        | No (L2 = db cache)       | default   |
```

For a platform-token site the Auth row reads `external (LINE token, project-implemented) | you`.

Then ask plainly: *"Scaffold with these settings, or change any of them first?"*

- Anything marked `default` is changeable (rows marked `fixed` — CQRS and the read/write split, Result Pattern, one class per endpoint, Mapperly, Serilog, Tracing/Metrics, JWT auth, HybridCache — are not) — say so explicitly, and name the alternatives for the silent defaults (Rich Domain Model / DDD; FastEndpoints; OpenTelemetry via OTLP; Redis as the L2).
- If the user changes something, re-render the table with the change applied and confirm again.
- "Use sensible defaults" earlier in the conversation does **not** skip this step — it fills the table in, and the table is still shown.

---

## Defaults for "Use Sensible Defaults"

When the user explicitly authorizes defaults, use:

- Anemic Domain Model (Clean Architecture + CQRS, eShopOnWeb style) unless the user describes invariants complex enough to justify Rich.
- Domain Events enabled for Rich Domain Model; skipped for Anemic CRUD unless side effects exist.
- No Domain Services scaffolded up front under Anemic — added only when shared domain logic appears, named by capability.
- Result Pattern is fixed (item 8).
- EDD skipped unless there is cross-service or asynchronous integration.
- CQRS + read/write split is fixed (item 4): `WriteDbContext` on `ConnectionStrings:Write`, `ReadDbContext` on `ConnectionStrings:Read`, same value when no replica exists. CommandHandlers use `IXxxRepository`; QueryHandlers use `IXxxReadRepository`; neither ever injects a `DbContext` or the other family. Routing rules (Command ⇒ Write always; Query ⇒ Read by default; the closed list of five cases where a query must use Write) are in `references/dotnet-rules.md` → CQRS Implementation.
- Endpoint classes + Route Groups (item 10).
- Mapperly is fixed (item 11).
- Serilog, tracing and metrics are fixed (item 12); OpenTelemetry left as none unless the user names an observability backend.
- Auth is fixed to JWT (item 13); `external` only for a confirmed platform-token site.
- HybridCache is fixed (item 14); no Redis — the L2 is the db cache.

---

## Step 2: Read Reference Guides

Read these files **in full** before proceeding:

1. `references/dotnet-rules.md` — development & testing conventions to enforce throughout the project.
2. `references/dotnet-scaffold.md` — canonical directory structure, scaffold commands, CPM configuration, entry point template, CQRS conventions, and domain events dispatch flow.
3. `references/dotnet-domain-template.cs` — canonical implementations of `AggregateRoot<TId>`, `Entity<TId>`, `DomainEvent`, `IDomainEvent`, `IHasDomainEvents`, `Result<T>` (with `Error`/`ErrorType`), and `ValueObject`. Use verbatim — do not improvise these building blocks.
4. `references/dotnet-cqrs-template.cs` — canonical CQRS interfaces, dispatchers, and assembly scanning registration. Copy verbatim into `<ProjectName>.Application/Cqrs/CQRS.cs` (namespace `<ProjectName>.Application.Cqrs`).
5. Auth = JWT: `references/dotnet-auth-jwt.md` — the verified auth components, `Program.cs`/`appsettings` additions and tests. `references/frontend-integration-template.md` is read when writing the frontend document (Step 3).

Follow them exactly — do not improvise the structure.

---

## Step 3: Scaffold

⚠️ **Do not start until Step 1.5 has been confirmed by the user.**

Execute the scaffold in this order:

1. **Run `scripts/scaffold.sh` — it owns all the deterministic, error-prone mechanics** (solution + projects + references + CPM + package installation + Mapperly `PrivateAssets` + conditional DB provider/OTel/HybridCache L2/JWT + banned API lists + vulnerable-transitive pinning). Do not hand-run the `dotnet new`/`dotnet add` commands unless the script is unavailable.

   ```bash
   scripts/scaffold.sh --name <ProjectName> --db <sqlserver|postgres> \
     --otel <none|otlp> [--auth <jwt|external>] [--redis-cache] [--dir <parent>]
   ```

   Pass the Step 1 choices as flags. What the script guarantees so you don't have to manage it manually:
   - **CPM is correct by construction**: `Directory.Build.props`/`Directory.Packages.props` are written first, so every `dotnet add` records the version centrally and leaves the `.csproj` version-less. It also strips the inline versions the `dotnet new` templates emit. *You do not need to hand-remove any `Version="..."` attributes.*
   - **Versions are the latest stable that the target framework can use, never prerelease** — the target framework is fixed by `Directory.Build.props` (`net10.0`) and passed to every `dotnet new`; `global.json` keeps the build on the latest installed stable SDK of the same major (`10.0.x`), whatever newer SDK is installed. The script resolves every package (template-bundled ones included) and `dotnet-ef` at scaffold time from NuGet, skipping any `-suffix` release (rc, preview, beta), any version published less than 7 days ago, and any version that only targets a newer .NET (e.g. an `11.x` that ships `net11.0` only). Framework-versioned packages (`Microsoft.Extensions.*`, `Microsoft.AspNetCore.*`, `Microsoft.EntityFrameworkCore*`, `Npgsql.EntityFrameworkCore.PostgreSQL`, `dotnet-ef`, `Serilog.AspNetCore`, `Serilog.Extensions.Hosting`, `Serilog.Extensions.Logging`, `Serilog.Settings.Configuration`) are further restricted to the target framework's major (`10.x` on `net10.0`), even when a newer major still supports it. No remembered/hardcoded versions.
   - **Commercially usable licenses only** — MIT, Apache 2.0, BSD, ISC or other commercially usable licenses; GPL-like copyleft is prohibited; weak copyleft (LGPL, MPL 2.0) only as an unmodified, separately referenced DLL that is never merged into a single file (`PublishSingleFile`, Native AOT, ILMerge). A custom/proprietary license that permits commercial use requires asking the user first. This applies to every package, including one added later.
   - **Vulnerable transitive packages are auto-pinned** — because `TreatWarningsAsErrors=true` turns an `NU1901`–`NU1904` transitive advisory into a build failure, the script detects the named packages and pins each to its latest stable version. If it prints a `!!! WARNING` that it could not resolve a patch, resolve that package manually before continuing.
   - **Banned APIs fail the build (`RS0030`)** — the script copies `references/BannedSymbols.txt` (every project: blocking on tasks) and `references/BannedSymbols.Src.txt` (`src/` only: system clock) to the solution root and enables `Microsoft.CodeAnalysis.BannedApiAnalyzers` through a `GlobalPackageReference`. When generated code trips one, fix the code. *(rules.md → Banned APIs)*

   If network access is unavailable, the script's package resolution will fail — stop and report that, rather than guessing versions.
   The reference package list in `dotnet-scaffold.md` remains the source of truth for *what* gets installed; do not add packages outside it without asking.
2. Wire up the entry point (`Program.cs`) with the minimum viable setup — **overwrite** the `dotnet new webapi` generated content entirely using the canonical template.
3. Copy `references/dotnet-cqrs-template.cs` verbatim into a single `Cqrs/CQRS.cs` file inside the `Application` project, replacing `YourProject` with the project namespace (namespace becomes `<ProjectName>.Application.Cqrs`). This file holds only the CQRS core (interfaces, dispatchers, `AddCqrs`); business commands/queries/handlers live in the `Commands/`, `Queries/`, and `EventHandlers/` folders of the same project. Declare every command, query and domain event handler `public`: assembly scanning uses `GetExportedTypes()`, so an `internal` handler is never registered and only fails at dispatch time.
4. Create the layer stubs and domain building blocks — what to scaffold differs by domain model style:

   **Rich Domain Model:**
   - Copy `AggregateRoot<TId>`, `Entity<TId>`, `IDomainEvent`, `DomainEvent`, `IHasDomainEvents` from `dotnet-domain-template.cs` into the `Domain` project.
   - Copy `ValueObject` abstract base class into `Domain/ValueObjects/` (for cases requiring custom validation logic; prefer `record` types otherwise).
   - Scaffold **one named repository interface per aggregate** in `Domain/Interfaces/` (e.g. `IOrderRepository.cs`), following the `IOrderRepository` example in `dotnet-domain-template.cs`. Declare only the operations that aggregate's CommandHandlers actually call; methods return tracked aggregate roots.
   - Scaffold `Domain/Interfaces/IUnitOfWork.cs` using the persistence-agnostic `CommitAsync(CancellationToken)` contract from `dotnet-domain-template.cs`.
   - If Domain Events were enabled (Step 1 item 7): scaffold the following files — use the reference implementations in `dotnet-domain-template.cs` verbatim:

     | File | Project | Description |
     |------|------|------|
     | `Domain/Interfaces/IDomainEventDispatcher.cs` | `<ProjectName>.Domain` | Interface that dispatches domain events; `AppUnitOfWork` calls it after commit |
     | `Domain/Interfaces/IDomainEventHandler.cs` | `<ProjectName>.Domain` | Generic handler interface `IDomainEventHandler<TEvent>`; Application EventHandlers implement it |
     | `Infrastructure/DomainEventDispatcher.cs` | `<ProjectName>.Infrastructure` | In-process implementation of `IDomainEventDispatcher`; resolves and calls every `IDomainEventHandler<TEvent>` through DI |

     DI registration uses assembly scanning (see the DI registration example in `dotnet-domain-template.cs`). Application-layer event handlers live in `<ProjectName>.Application/EventHandlers/` and implement the matching `IDomainEventHandler<TEvent>`.
   - Copy `Result<T>`, `Result`, `Error` and `ErrorType` from `dotnet-domain-template.cs` into `Domain/Common/` (Step 1 item 8).

   **Anemic Domain Model:**
   - **Do NOT** scaffold `AggregateRoot<TId>`, `Entity<TId>`, or `ValueObject` — these building blocks are not used in the Anemic model.
   - Scaffold **one named repository interface per entity** in `Application/Interfaces/` (e.g. `IOrderRepository.cs`; `Domain` holds no persistence interfaces), following the `IOrderRepository` example in `dotnet-domain-template.cs` with the plain POCO entity type in place of the aggregate root and the namespace changed to `<ProjectName>.Application.Interfaces`.
   - Scaffold `Application/Interfaces/IUnitOfWork.cs` using the same persistence-agnostic `CommitAsync(CancellationToken)` contract from `dotnet-domain-template.cs`.
   - Add concrete POCO entity classes directly in `Domain/Entities/` — no base class required.
   - Do **not** create Domain Service stubs up front. Add a capability-named Domain Service in `Domain/DomainServices/` (e.g. `PricingService`) only for **cross-entity operations** or **high-complexity pure business calculations** that are shared by more than one handler — simple CRUD and single-use logic belong in Application handlers. They are pure logic: no repository and no `IDomainEventDispatcher` injection (both live in `Application`), and never Infrastructure/Persistence types — handlers load the data and pass it in; see the naming rule and dependency rules in `references/dotnet-rules.md` → **Domain Model Style / Domain Services**.
   - If Domain Events were enabled (Step 1 item 7): scaffold the following files — use the reference implementations in `dotnet-domain-template.cs` verbatim:

     | File | Project | Description |
     |------|------|------|
     | `Domain/Events/IDomainEvent.cs` | `<ProjectName>.Domain` | Domain event marker interface |
     | `Domain/Events/DomainEvent.cs` | `<ProjectName>.Domain` | Domain event base record |
     | `Application/Interfaces/IDomainEventDispatcher.cs` | `<ProjectName>.Application` | Interface that dispatches domain events |
     | `Application/Interfaces/IDomainEventHandler.cs` | `<ProjectName>.Application` | Generic handler interface `IDomainEventHandler<TEvent>` |
     | `Infrastructure/DomainEventDispatcher.cs` | `<ProjectName>.Infrastructure` | In-process implementation; resolves and calls every `IDomainEventHandler<TEvent>` through DI |

     Application handlers call `DispatchAsync()` manually after the repository operations finish and the use case commits successfully (Domain Services never dispatch events). DI registration uses assembly scanning. Application-layer event handlers live in `<ProjectName>.Application/EventHandlers/` and implement `IDomainEventHandler<TEvent>`.
   - Copy `Result<T>`, `Result`, `Error` and `ErrorType` from `dotnet-domain-template.cs` into `Domain/Common/` (Step 1 item 8).

   **Both models:**
   - Scaffold `Persistence/AppDbContext.cs`, `WriteDbContext.cs`, `ReadDbContext.cs`, and `WriteDbContextFactory.cs` verbatim from `references/dotnet-scaffold.md` → CQRS Pattern, plus `DependencyInjection.cs` (`AddPersistence()`) registering both contexts, `AppUnitOfWork` (scoped, `IUnitOfWork` mapped to it), and every repository/read repository. Never register `AppDbContext` itself.
   - Scaffold `Infrastructure/DependencyInjection.cs` (`AddInfrastructure()`: `TimeProvider`, `HybridCache` and the chosen L2) from `references/dotnet-scaffold.md` → HybridCache, and `Application/Common/ConcurrencyConflictException.cs` with the translating `AppUnitOfWork` from `dotnet-domain-template.cs`.
   - **Auth = JWT**: add every component in `references/dotnet-auth-jwt.md` — Domain → Api, the `Program.cs` and `appsettings` additions, and its tests — and write `docs/frontend-integration.md` from `references/frontend-integration-template.md` with every placeholder filled. `UserCredentialValidator` stays a `TODO: ` stub until the project's user model exists.
   - Create the `InitialCreate` migration when `references/dotnet-scaffold.md` → Cache table and first migration calls for one (SQL Server db cache table; `AuthSessions`), adding the cache-table SQL by hand.
   - Create remaining empty stub classes in all layers so the project compiles cleanly.
5. Fill in the testing projects (the script already created `UnitTests` and `IntegrationTests` with the right SDK and packages):
   - `UnitTests` — isolated tests of domain logic, validators, mappers, and application handlers.
   - `IntegrationTests` — ASP.NET Core request pipeline, DI, persistence, and infrastructure tests via `Microsoft.AspNetCore.Mvc.Testing` / `WebApplicationFactory` (already on the Web SDK).
   - The scaffold is not complete with placeholder tests only. Add meaningful tests that cover the generated feature skeletons and any user-confirmed workflows.
6. Create AI guidance files without bloating the root `AGENTS.md`:
   - Create `AGENTS.md` at the **workspace root** — the root directory of the generated solution. **Do NOT place it inside `src/`, `backend/`, or any project subdirectory.**
   - Keep root `AGENTS.md` short. It is an index and mandatory reading policy, not the full rule body.
   - Create `docs/agents/dotnet-rules.md` and write the full content of `references/dotnet-rules.md` into it (Auth = external: omit the Authentication (JWT) section).
   - If `~/.agents/AGENTS.md` exists, copy only the globally applicable essentials into root `AGENTS.md`: language, security, documentation alignment, brownfield safety, package manager, Tailwind/frontend rules if applicable, and git commit confirmation. Do not paste the entire global file verbatim.
   - Root `AGENTS.md` must explicitly say that before .NET/backend/API/database/test changes, agents must read `docs/agents/dotnet-rules.md`.
   - If a root `AGENTS.md` already exists, do not overwrite it. Append or merge a concise `Required References` section pointing to `docs/agents/dotnet-rules.md`.
7. **Compile & validate — mandatory final step.** After all files are written, run the following commands in order and confirm each succeeds before declaring the scaffold complete:
   ```bash
   dotnet build          # must produce 0 errors, 0 warnings
   dotnet test           # all tests must pass (green)
   ```
   If either command fails, fix all errors before proceeding. Do NOT report the scaffold as complete while build or test failures remain.

After each major step, confirm success before continuing to the next.

---

## Step 4: Post-Scaffold Checklist

Before declaring the scaffold complete, verify:

- [ ] Project builds / runs without errors
- [ ] Layer separation is correct — `Domain` project has **zero** `<PackageReference>` entries
- [ ] `Application/Cqrs/CQRS.cs` (namespace `<ProjectName>.Application.Cqrs`) contains only CQRS interfaces, dispatchers, and DI registration from `dotnet-cqrs-template.cs`; business commands/queries/handlers live in Application's `Commands/`/`Queries/`/`EventHandlers/`, not in this file
- [ ] Each command/query shares its file with its response, and its handler lives in a separate file (`ApproveSupplierCommand.cs` holds `ApproveSupplierCommand` + `ApproveSupplierResponse`; `ApproveSupplierCommandHandler.cs`); responses are named `<Message without Command/Query>Response`, inner types are nested records (`GetOrdersResponse.Item`); no `Dto`-suffixed type, no `Dtos/` folder, and no file holds two unrelated commands
- [ ] DDD directory structure in place — Rich model: `Events/`, `DomainServices/`, `ValueObjects/`, `Entities/` (with AggregateRoot base) in Domain, `EventHandlers/` in Application; Anemic model: `Entities/` (plain POCOs) in Domain, `Events/` and `ValueObjects/` folders omitted
- [ ] Domain model style consistently applied (Rich: private setters + factory methods; Anemic: public setters only)
- [ ] If Domain Events enabled: Rich model dispatches collected aggregate events after `IUnitOfWork.CommitAsync()` commits successfully; Anemic model dispatches explicit events only after the use case commit succeeds
- [ ] In-process domain event handlers do not perform irreversible/reliability-critical side effects directly; external side effects use explicit Application orchestration or retryable background work only when needed
- [ ] `Result<T>` in `Domain/Common/`; every command/query handler returns `Result`/`Result<T>`, and no expected business outcome reaches an endpoint as an exception
- [ ] One class per API endpoint, filed in its Route Group's folder `Api/Endpoints/{Group}/` (no endpoint directly under `Endpoints/`), each listed in that folder's Route Group file; `Program.cs` calls only the group `Map*Group()` methods; no Controllers, no inline lambdas
- [ ] Every GUID ID is assigned in application code with `Guid.CreateVersion7()`; keys are `ValueGeneratedNever()`; no `Guid.NewGuid()` and no database-generated ID; on SQL Server every GUID-keyed table uses `HasGuidKey()` (nonclustered PK + `ClusterKey` clustered index)
- [ ] `EndpointLocationTests` exists and passes (default endpoint variant)
- [ ] Errors are RFC 7807 Problem Details end to end: `Api/Endpoints/ErrorExtensions.cs` is the only `ErrorType` → status mapping (400/401/403/404, no 409); endpoints validate with `ValidateAsync` + `Results.ValidationProblem(...)`, never `ValidateAndThrowAsync`; `Program.cs` registers `AddProblemDetails()`, `UseExceptionHandler()` and `UseStatusCodePages()`
- [ ] If Event-Driven Design enabled: `Application/IntegrationEvents/` scaffolded, `IEventBus` defined in `Application/Interfaces/`, broker implementation and `FakeEventBus` in `Infrastructure/`
- [ ] Every external service has an interface, a `FakeXxx` in `Infrastructure`, and a `UseFake` key in its `appsettings` section — `false` in `appsettings.json`, `true` in `appsettings.Development.json` — that `AddInfrastructure()` uses to register exactly one implementation
- [ ] Exactly one DB provider package is added in `Api`, matching the user-selected database
- [ ] `appsettings` declares `ConnectionStrings:Write` **and** `ConnectionStrings:Read`; both are consumed — `WriteDbContext` binds to `Write`, `ReadDbContext` to `Read` — and without a replica both hold the same value
- [ ] Each aggregate has its own named `IXxxRepository` declaring only the operations its callers use, with no shared base interface
- [ ] Repository interfaces sit in the project the chosen domain model dictates — **Anemic**: `IXxxRepository`, `IXxxReadRepository`, `IUnitOfWork` and the domain-event interfaces all in `Application`, with `Domain` holding **no** persistence interfaces at all; **Rich**: `IXxxRepository`/`IUnitOfWork`/domain-event interfaces in `Domain/Interfaces/`, `IXxxReadRepository` in `Application/Interfaces/`. The layout in force is recorded in the README
- [ ] Write/read repository split is present: write side returns entities/aggregates, read side returns query `Response` types, both implemented in `Persistence`; no handler injects a `DbContext`, no CommandHandler injects a read repository, no QueryHandler injects a write repository or `IUnitOfWork`
- [ ] `WriteDbContext` and `ReadDbContext` both derive from a shared abstract `AppDbContext` (never registered in DI; model configured once); write repositories and `IUnitOfWork` take `WriteDbContext`, read repositories take `ReadDbContext`; `ReadDbContext` is `NoTracking` and its `SaveChanges` throws, with no extra `DbSet`s or `OnModelCreating` override; a strong-consistency query is served by a second read-repository implementation on the write context resolved via a keyed service, never by injecting a `DbContext` into the handler, and the case is named in a comment; migrations and the design-time factory bind to `Write`; health checks probe both connections
- [ ] `Program.cs` ends with `public partial class Program;` so `WebApplicationFactory<Program>` compiles
- [ ] Integration-test config is injected with `UseSetting`, not `ConfigureAppConfiguration` (the app's own `appsettings.{Env}.json` overrides the latter and its secret fields are empty by policy); scopes resolving `IUnitOfWork` use `CreateAsyncScope()`; `IDistributedCache` is replaced with `AddDistributedMemoryCache()`; test parallelization is disabled (`AssemblyInfo.cs`)
- [ ] `AddInfrastructure()` registers `HybridCache` and exactly one L2 (db cache on `Write`, or Redis on `ConnectionStrings:Redis`); `HybridCacheRegistrationTests` passes; SQL Server db cache: the `InitialCreate` migration creates `dbo.DistributedCache`
- [ ] Auth = JWT: every component in `dotnet-auth-jwt.md` is present; `FallbackPolicy` requires authentication and only `/api/auth` + Development OpenAPI/Scalar are anonymous; cookies are written only by `AuthCookies`; `XsrfValidationMiddleware` runs between `UseAuthentication` and `UseAuthorization`; CORS is Development-only and before `UseAuthentication`; non-Development calls `UseHsts()`; `Jwt:SigningKey` is empty in `appsettings.json` and the placeholder only in `appsettings.Development.json`; `docs/frontend-integration.md` exists with no placeholder left; the README records the auth trade-offs
- [ ] Auth = external: no JwtBearer package and no JWT components; the README names the platform and that its verification is project-implemented
- [ ] `Directory.Packages.props` contains verified latest stable versions, no `LATEST_STABLE` placeholders, no preview/beta/RC packages
- [ ] `global.json` is at the solution root and `dotnet --version` there prints a stable `10.0.x`
- [ ] `BannedSymbols.txt` and `BannedSymbols.Src.txt` are at the solution root, `Directory.Packages.props` holds the `BannedApiAnalyzers` `GlobalPackageReference`, and no `RS0030` is suppressed
- [ ] Serilog bootstrap logger in `Program.cs`; `UseSerilogRequestLogging` registered; enrichers installed and registered only in the `appsettings.json` `Enrich` array (no `.Enrich.WithXxx()` in `Program.cs` except the `Version` property)
- [ ] Every log line of a running API, bootstrap logger included, carries `"Version":"<build date>+<7-character commit>"` (the date alone before the first commit); `Directory.Build.props` holds the `<Version>` date and the `ShortenSourceRevisionId` target
- [ ] `appsettings.json` has full Serilog config (sinks, enrichers, level overrides); every sink `outputTemplate` includes `{TraceId}` and `{SpanId}`; no hard-coded sink setup in `Program.cs`
- [ ] `WriteTo` is a named-key object, not an array; it contains `File` under `--otel none`; `appsettings.Development.json` declares `WriteTo:Console`
- [ ] Environment variables used for all secrets — nothing hardcoded
- [ ] `.gitignore` includes secrets, build output, and local env files
- [ ] `.config/dotnet-tools.json` exists and is committed (contains `dotnet-ef` local tool)
- [ ] Root `AGENTS.md` created as a short index/policy file, not a full rules dump; `docs/agents/dotnet-rules.md` contains the complete .NET rules and is referenced from `AGENTS.md`
- [ ] README created with: project purpose, how to run, how to test
- [ ] Unit and integration test projects scaffolded; meaningful tests cover generated feature skeletons and user-confirmed workflows
- [ ] `--otel none`: no OpenTelemetry package; `Program.cs` registers the `ActivityListener` for sources prefixed `<ProjectName>.`
- [ ] `--otel otlp`: `Program.cs` uses the OTLP block — `ClearProviders()`, `UseSerilog(..., writeToProviders: true)`, `AddOpenTelemetry()` with `ConfigureResource(AddService(..., serviceVersion: version))`, AspNetCore + HttpClient instrumentation, `AddSource`/`AddMeter("<ProjectName>.*")`, `WithLogging()` and `UseOtlpExporter()`; no `ActivityListener`

---

## Key Constraints (always enforce)

The full normative detail for every rule below lives in `references/dotnet-rules.md` — that file is the single source of truth. This list is a quick index of the non-negotiables so you can catch violations without re-reading the spec. When a rule needs nuance (exact wording, edge cases, examples), consult the named section in `dotnet-rules.md`.

These hold regardless of what the user asks:

- **Package manager**: `dotnet` CLI for .NET packages; `pnpm` for frontend assets. Never `npm`/`yarn`.
- **Package policy**: latest stable only (no preview/beta/RC) of actively maintained packages, looked up at scaffold time; framework-versioned packages stay on the target framework's major; commercially usable licences only (no GPL; LGPL/MPL 2.0 only unmodified, as a separate DLL, never single-file; ask the user before any custom licence). *(rules.md → Environment & Architecture)*
- **Domain purity**: `Domain` project has **zero** `<PackageReference>` entries. *(rules.md → Backend Core Isolation)*
- **Aggregate boundary**: no cross-aggregate references to non-root entities; communicate via repository interfaces or domain events. *(rules.md → DDD Building Blocks)*
- **Release version**: git tag or build date, plus the 7-character commit, on every log entry; never edit `<Version>` by hand. *(rules.md → Release Version)*
- **External services**: interface + `FakeXxx` + a `UseFake` key per service (`false` in `appsettings.json`, `true` in `appsettings.Development.json`). *(rules.md → External Services)*
- **Secrets**: env vars / secret managers only — nothing hardcoded; `.gitignore` excludes secrets, env files, build output.
- **Persistence & UoW**: EF Core default for aggregate/transactional writes; Dapper/raw SQL for reporting/perf. Everything commits through `IUnitOfWork.CommitAsync()` — handlers never call `SaveChangesAsync()` or manage transactions. No Persistence-local plumbing interfaces. *(rules.md → Data Access)*
- **CQRS + read/write split (mandatory, never a user choice)**: two contexts (`WriteDbContext`/`ReadDbContext`) and two repository families always exist. CommandHandlers (incl. their reads) use the write side; simple QueryHandlers use EF + `AsNoTracking()` on the read side; complex/reporting queries use Dapper on the read connection unless read-your-writes is required and documented. *(rules.md → CQRS Implementation)*
- **Domain services**: pure logic under both models — no repository, dispatcher, or transaction; capability-named, live in Domain, never inject Infrastructure/Persistence types. Handlers load data and pass it in. *(rules.md → DDD Building Blocks)*
- **Domain-event side effects**: in-process handlers do no irreversible/reliability-critical work directly; use Application orchestration or idempotent retryable background work. *(rules.md → Event-Driven Design)*
- **Testing**: only `UnitTests` (`xunit.v3` + NSubstitute) and `IntegrationTests` (`WebApplicationFactory`, Web SDK). Assert **only with xUnit's built-in `Assert`** — no third-party assertion library; **FluentAssertions forbidden in every version**, older releases included (commercial license). Meaningful tests required — placeholders don't count. *(rules.md → Testing Guidelines)*
- **Timezone confirmed before any DB schema/migration** — never assume UTC. *(rules.md → Timezone & Time Abstraction)*
- **Endpoints**: one class per API endpoint, one file each under `Api/Endpoints/`, mounted through Route Groups; `Program.cs` maps no route; no Controllers, no inline lambdas. *(rules.md → Web Framework)*
- **Result Pattern**: every command/query handler returns `Result`/`Result<T>`; components beneath may throw, and the handler converts expected outcomes. *(rules.md → Error Responses)*
- **IDs**: UUID V7 assigned in application code (`Guid.CreateVersion7()`), never generated by the database; on SQL Server the GUID primary key is nonclustered with a `ClusterKey` identity clustered index. *(rules.md → GUID/UUID Strategy)*
- **Async and time**: `await` every task, read the clock through `TimeProvider`; `BannedSymbols*.txt` fails the build otherwise. *(rules.md → Async All the Way, Banned APIs)*
- **API docs**: `Microsoft.AspNetCore.OpenApi` + **Scalar** only — no Swashbuckle/Swagger. *(rules.md → API Documentation)*
- **Validation**: **FluentValidation** only; no DataAnnotations for business rules. *(rules.md → Validation)*
- **Object mapping**: **AutoMapper forbidden** — Mapperly only (fixed). *(rules.md → Object Mapping)*
- **Caching**: **HybridCache** in every project with one L2 (db cache or Redis); application code never uses `IDistributedCache`/`IMemoryCache` directly; affected keys are removed after commit. *(rules.md → Caching)*
- **Auth**: JWT for every website (`external` only for a platform-token site) — header before cookie, session check on every request, refresh rotation with reuse detection, revoking logout, session-bound XSRF for cookie writes. *(rules.md → Authentication (JWT))*
- **Asking questions**: always pair a technology choice with a clear recommendation — never ask blind.
- **Conflicts with existing project docs are the user's call**: when local documentation and this skill disagree, surface every conflict and let the user decide. Never silently follow either side, and never treat a documented architectural decision as a defect to be corrected. *(Step 0)*
- **Mandatory build verification**: the session is not complete until `dotnet build` (0 errors) and `dotnet test` (all green) both pass. Never skip.
