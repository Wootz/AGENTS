---
name: 0-dotnet-azure-deploy-script
description: Create a one-click bash script that deploys a .NET project to Azure App Service — it parses credentials from the publish profile (.publishsettings) downloaded from the Azure Portal and uploads through the Kudu zipdeploy API. Use it whenever the user mentions deploy-azure.sh, deploying to Azure, an App Service deploy script, publish-profile deployment, one-click deploy or zipdeploy (「部署到 Azure」「App Service 部署腳本」「一鍵部署」「加一個部署腳本」「弄個上 Azure 的 sh」), or wants to deploy without installing the Azure CLI.
---

# Azure App Service One-Click Deploy Script

Generate `deploy-azure.sh`: parse credentials from `.publishsettings` → `dotnet publish` → zip → upload through the Kudu `zipdeploy` API. No Azure CLI install or login is needed, so it runs locally or in CI as is.

Deployment always uses the publish profile. Do not switch the script to the Azure CLI, a service principal / OIDC, or any other authentication method, and do not offer them as alternatives.

The generated script's comments and messages are in Traditional Chinese (正體中文), as in the template.

## Usage

`assets/deploy-azure.sh.template` is the complete script with three placeholders. Read it, replace the placeholders, write it to `deploy-azure.sh` in the project root, then `chmod +x`.

| Placeholder | Replace with |
|---|---|
| `{{PROJECT_PATH}}` | Relative path of the WebApi `.csproj`, e.g. `backend/src/Acme.WebApi/Acme.WebApi.csproj` |
| `{{APP_DISPLAY_NAME}}` | Project name shown in the title banner |
| `{{REMINDERS}}` | Closing reminders (see below) |

Find the real project path rather than guessing:

```bash
find . -name "*.csproj" -path "*WebApi*" -not -path "*/obj/*"
```

Then check that the project carries a version: `<Version>` set in `Directory.Build.props` or the `.csproj`, and `APP_VERSION` read in the frontend's `vite.config.ts`. When either is missing, tell the user and offer `0-release-version` → Set up; the script still runs, but without `<Version>` an untagged deployment reports `1.0.0+<commit>` instead of the date, and without `APP_VERSION` the frontend reports nothing.

## What goes into `{{REMINDERS}}`

These are the reminders printed to the user after deployment. Their content depends on the project's actual setup — **tailor them to the project and ask the user when unsure**. Each line has the form `echo "   - ..."`.

Decide from:

- **Database**: with SQLite, the local database is not uploaded; remind that App Service creates it on first start. With SQL Server, remind to confirm the connection string is configured.
- **Settings**: `appsettings.Development.json` is not uploaded, so list the environment variables the live site needs. ASP.NET Core nested keys use a **double underscore** in environment variables — `AI:ApiKey` becomes `AI__ApiKey`; a single underscore or a colon is the common mistake.

Local-only files (development settings, local databases, logs) must be excluded from publish in the `.csproj` before this script is used — `0-dotnet-spa-single-site` → Step 5 has the block. If the project still publishes any of them, tell the user and offer to add the exclusion.

Example (SQLite + environment-variable settings):

```bash
echo "   - 本專案使用 SQLite，資料庫不隨部署上傳，App Service 首次啟動會自動建立。"
echo "   - appsettings.Development.json 不會被打包上傳，請於 App Service 的"
echo "     「環境變數 / 應用程式設定」設定以下項目（巢狀 key 以雙底線分隔）："
echo "       AI__Endpoint       例: https://<資源名>.openai.azure.com/openai/v1/"
echo "       AI__ApiKey         金鑰"
```

## Deliberate design points

Keep these intact when editing the script:

**`set -euo pipefail`** — stricter than `set -e`: undefined variables and failures mid-pipe abort too. A deploy script that keeps going after a failure is the worst outcome.

**`cd "$(dirname "$0")"`** — the script's own directory is the working root, so relative paths resolve from wherever it is called.

**`trap cleanup EXIT`** — `publish_output/` and `deploy.zip` are removed whenever the script ends: success, a failed step under `set -e`, or Ctrl-C. The publish output carries the app's settings files, so it must never be left behind. Step 5 also calls `cleanup` first, for leftovers from a run that was force-killed before the trap could fire.

**One version for backend and frontend** — `{version}+{7-character commit}`, so any log line or screen leads back to the deployed code. A `vMAJOR.MINOR.PATCH` tag on HEAD gives the version; without one, the project's own `<Version>` does (the build date in projects set up by these skills).
- Uncommitted changes on a tagged commit **stop the deployment**: the site would claim to be a release it is not. Without a tag the script warns and appends `.dirty`.
- `-p:SourceRevisionId` replaces the commit the SDK would append, so the 7-character form and `.dirty` also work in projects that never set up versioning.
- `APP_VERSION` is exported because `dotnet publish` runs the frontend build as a child process.
- The script only reads tags. Choosing and creating them belongs to `0-release-version`.

**`${VAR}` with braces before Chinese text** — macOS ships bash 3.2, which reads the bytes of a following `，` or `。` as part of the variable name; under `set -u` the script then dies there, without the message and with exit code 0.

**`curl --fail-with-body`** — without it, curl returns 0 on HTTP errors (401 bad credentials, 413 payload too large) and the script prints "deploy succeeded" while nothing was uploaded — a false success that is hard to notice.

**Check `wwwroot/index.html` after publish** — in a single-site frontend + backend project, a failed frontend build deploys an empty site. Aborting early beats discovering it after deployment. Remove the check for a pure API with no frontend.

**`zip -r -q`** — `-q` keeps thousands of file names from burying the messages that matter.

**Strip `:443` from `publishUrl`** — the profile value carries the port; building `https://host:443/api/zipdeploy` from it mostly works but occasionally fails, so strip it.

**Site URL from `destinationAppUrl`** — printed after deployment so the user can open it to verify. Not every profile has this attribute (it depends on the version Azure generated), so fall back to `https://<app>.azurewebsites.net` derived from `profileName`. `publishUrl` is the Kudu management endpoint (`<app>.scm.azurewebsites.net`), not the site.

## Wrap-up

`.publishsettings` holds the App Service deployment password and must stay out of version control. Add to `.gitignore`:

```
publish_profiles/
*.publishsettings
publish_output/
deploy.zip
```

Tell the user how to get the profile: Azure Portal → App Service page top bar → "Get publish profile"（下載發行設定檔）→ place it in `publish_profiles/` under the project root.

New App Services have SCM basic auth publishing turned off by default; the download button is then disabled and the profile's credentials are rejected (401). Tell the user to turn on **Settings → Configuration → General settings → SCM Basic Auth Publishing Credentials** first. The script prints the same hint when no profile is found.

The script creates `publish_profiles/` itself and falls back to the project root, so either location works.

## Verification

`bash -n deploy-azure.sh` checks syntax. Run it once without a profile: it should stop at the first step and print how to get the profile — this confirms the guard works.

Never test a full deployment against production. If the user has already validated this script on another project, the deployment itself needs no retest.
