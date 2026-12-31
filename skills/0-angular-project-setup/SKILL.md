---
name: 0-angular-project-setup
description: Scaffold a new Angular frontend with the house standard — standalone, zoneless + OnPush, signals, Signal Forms, @hey-api/openapi-ts types — plus a choice of Angular Material or CDK + Tailwind, NgRx SignalStore only where it pays off, and optional login wiring for a 0-dotnet-project-setup backend. Use it whenever the user wants to create, initialize or choose the tech stack for an Angular project, or needs a frontend skeleton in a repo whose docs say Angular, even if they only say "set up the frontend" (「建立 Angular 專案」「開新前端」「建前端骨架」「Angular 技術選型」). Only for new Angular codebases, not for feature work in an existing one or for Vue/React.
---

# Angular Project Setup

Talk to the user in Traditional Chinese; code comments and human-facing documents are also in Traditional Chinese. Agent-facing files (`AGENTS.md`, `docs/agents/`) are in English.

## Fixed Standard

Applied without asking; the user changes them only by saying so.

| Item | Choice |
| :--- | :--- |
| Angular | Latest stable major, 22 or newer. Angular uses "LTS" for older majors in maintenance, so the "latest LTS" rule applies to Node.js, not to Angular |
| Components | Standalone, zoneless + OnPush, signals |
| Forms | Signal Forms |
| API | `@hey-api/openapi-ts` generates types only; services are hand-written with `HttpClient`. It produces one readable file and leaves uploads (`FormData`) under our control |
| Tooling | pnpm, Vitest, angular-eslint + Prettier, packages at least 7 days old |

## Step 1: Inspect and Decide

Read the repo's docs (`README.md`, `AGENTS.md`, `docs/`) and the backend, then settle:

1. **Name, title, directory** — `frontend/`, unless the user named another directory. It must be new or empty.
2. **UI** — ask, unless the user or the docs already chose:

   | | Material, Tailwind for layout | CDK + Tailwind |
   | :--- | :--- | :--- |
   | Fits | Back offices: many forms, tables, date pickers; no design of its own | Sites with their own visual design (Figma) or few, custom components |
   | Cost | Hard to restyle away from Material Design | Every component is built and tested by hand |

   Recommend one for this project and say why.
3. **OpenAPI document** — the backend's URL (`launchSettings.json` http profile + `/openapi/v1.json`). With no backend yet, use the address it is planned to have and mark the types as pending.
4. **Login** — include it when the backend has `/api/auth/login`, `/refresh` and `/logout` with an `XSRF-TOKEN` cookie (a `0-dotnet-project-setup` backend, documented in `docs/frontend-integration.md`). For any other login scheme, scaffold without `--auth` and discuss the scheme with the user.
5. **SignalStore** — default no. Propose it only for a feature that meets the criteria in [references/angular-rules.md](references/angular-rules.md) → NgRx SignalStore, and name that feature.
6. **Backend settings** the frontend depends on. In the same repo, include the change in the plan; for a backend elsewhere, list them in the report for its team:
   - `Cors:AllowedOrigins` in `appsettings.Development.json` contains `http://localhost:4200`;
   - `Program.cs` calls `ConfigureHttpJsonOptions` with `NumberHandling = JsonNumberHandling.Strict`. The default describes every number as `number | string`. `Strict` also makes the API reject `"1"` for a number, so check for existing clients that rely on it.
7. **Pages** — only those the user asked for, plus the shell that holds them.

Present all of it as one table (item, choice, reason) with the open questions in the same message, and wait for the answer. When the user has already settled everything or told you to go ahead, state the choices and continue.

## Step 2: Scaffold

Run the script **from the root of the user's repo**, by its absolute path. It resolves versions, runs `ng new`, installs packages, and writes the configuration, `docs/agents/angular-rules.md` and a `README.md` in the new directory.

```bash
<skill directory>/scripts/scaffold.sh --name <kebab-case> --title <顯示名稱> --ui <material|cdk> \
  --openapi <URL or file> [--dir <directory>] [--auth]
```

It needs `pnpm`, network access and the latest LTS of Node.js, and stops with the reason when something is missing. On Windows, run it in Git Bash or WSL.

Done when `pnpm lint`, `pnpm test --watch=false` and `pnpm build` pass on the untouched scaffold, so later failures are known to come from your own changes. Two notices are expected and come from Angular's own build tools: unmet `@emnapi/*` peers and the deprecated `dts-resolver`.

## Step 3: Read the Project Rules

Read `docs/agents/angular-rules.md` in full: it governs all the code in the next step, and it stays in the repo so later work follows it without this skill. Where the project needs an exception, change it there.

Merge into the root `AGENTS.md` (create a short one if missing): before any frontend change, read `docs/agents/angular-rules.md`; run `pnpm` commands in the frontend directory. Replace statements the new frontend makes untrue.

## Step 4: Connect and Build the Pages

1. **Backend settings** agreed in Step 1.
2. **Types**: start the backend and run `pnpm api:types`. The OpenAPI document needs no database; a dummy connection string is enough to start.
3. **Error format**: compare `core/http/problem-details.ts` with a real 400 response. The template expects ASP.NET's `{ "errors": { "TaxId": ["…"] } }`. FastEndpoints returns `{ "errors": [{ "name": "taxId", "reason": "…" }] }` and puts errors that belong to no field under the name `generalErrors`; adapt `ProblemDetails`, `toFieldErrors()` (leaving `generalErrors` out) and their tests.
4. **Theme**: set the project's colours in `src/material-theme.scss` (a `mat.$<name>-palette`) or in the `@theme` block of `src/styles.css`. Without a design, keep the defaults. Report provisional colours and Angular's default `public/favicon.ico` as open items.
5. **Shell, routes and pages** from the docs or design. With nothing specified, the shell is a title bar and a `<router-outlet />` whose route has `children: []`; menu entries appear when their pages exist.
6. **Login** (`--auth` only): keep `core/auth/` as scaffolded, since its timing was verified in real browsers. Add:
   - routes: `/login`, and the shell route with `canActivate: [authGuard]` that holds every protected page;
   - `features/auth/auth-api.ts`: `login()` returning `Observable<void>` (drops the access token) and `logout()`;
   - the login page, with the backend's fields, rules and messages, going to `/` on success;
   - logout calls `AuthSession.redirectToLogin()`, whose full page load clears the previous user's data from memory;
   - `docs/frontend-integration.md`: where it carries its own refresh code, point to `core/auth/` instead, and align its rules with the Auth section of the project rules.
7. **CAPTCHA**, when the login requires one: a control implementing `FormValueControl<string>` whose value is the token.
   - The site key is public and differs per environment, so it belongs in `src/environments/`; production stays empty with a `TODO: ` until the user supplies it.
   - Only the login page loads the script. Show a message when loading fails, and clear the value when the token expires.
   - A token works once: after every failed login call `field().reset('')`, with the widget reset in the control's `reset()`.
   - The reCAPTCHA v2 checkbox is 304px wide; leave room for it at 360px.

**No backend yet**: items 2 and 3 wait. Keep the sample data and hand-written types inside `*-api.ts`, behind the signatures the real calls will have (`resource()` in place of `httpResource()`, an `Observable` for writes), each marked `TODO: `, so connecting the backend later touches only that file. A write that saves nothing still looks successful to a visitor: say at the top of the report that the site must not go live.

Write tests for the behaviour you add: validation, error display, and what happens on success and failure.

## Step 5: README

The script wrote `README.md` in the frontend directory: installing fnm and pnpm, commands, architecture and the technology comparison. When the repo has its own README, move the content there as its frontend section and delete the file, so there is one place to read. Adjust the comparison table to the project's actual reasons, and add a row for every choice the script does not know about, such as SignalStore.

## Step 6: Verify

1. `pnpm lint`, `pnpm test --watch=false`, `pnpm build`; after backend changes also its build and tests.
2. In a real browser against `pnpm start` (add `--poll 2000` for a project under `/mnt/` in WSL): every page at 360px and at desktop width, without console errors or horizontal scrolling. With login: the redirect when signed out, field errors, a rejected login, sign-in and sign-out. A new `0-dotnet-project-setup` backend cannot check credentials yet; run a copy of it outside the repo with its tests' in-memory session store and a stub credential check, and say in the report that sign-in was tested that way.
3. Run `0-qa-package-compliance` on the frontend directory and report its findings. A finding that enters only through `@angular/build` waits for Angular; say so in one line.

Stop the servers you started. Report in Traditional Chinese: what was built, the choices made without asking, what was verified and what could not be, and the open `TODO: ` items. Leave committing to the user.
