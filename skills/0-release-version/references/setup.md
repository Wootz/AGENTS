# Set Up Version Reporting

Apply only the parts the project is missing, and match its existing style. The code comments below are copied into the project.

## Frontend (Vite: Vue / React)

### 1. Resolve the version at build time

In `vite.config.ts`, add the function and the `define` entry, keeping the rest of the config:

```ts
import { execFileSync } from 'node:child_process'

/** 版號 {tag 或建置日期}+{commit 7 碼}；用部署腳本發行時，直接採用它傳入的 APP_VERSION，與後端一致。 */
function resolveAppVersion(): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION

  const now = new Date()
  const date = `${now.getFullYear()}.${now.getMonth() + 1}.${now.getDate()}`
  const git = (...args: string[]) =>
    execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

  try {
    const commit = git('rev-parse', 'HEAD').slice(0, 7)
    // 有未提交的變更時，內容與 tag 不符，所以不採用 tag
    if (git('status', '--porcelain')) return `${date}+${commit}.dirty`

    const tag = git('tag', '--points-at', 'HEAD', '--sort=-v:refname')
      .split('\n')
      .find((name) => /^v\d+\.\d+\.\d+$/.test(name))
    return `${tag ? tag.slice(1) : date}+${commit}`
  } catch {
    return date // 不在 git repo 內，或建置環境沒有 git
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(resolveAppVersion()),
  },
})
```

- `process` and `node:child_process` need `@types/node`. When the project lacks it, add it as a dev dependency on the major of the project's Node.js version, then run `0-qa-package-compliance`.
- The build never stops on uncommitted changes, because local debugging runs it too. Stopping is the deploy script's job.
- A build without the `.git` directory (e.g. a Docker build stage) shows only the date; pass `APP_VERSION` into it.

### 2. Declare the constant

Create `src/app-version.d.ts`, and confirm a `tsconfig` includes it:

```ts
/** 建置時由 vite.config.ts 寫入的版號 */
declare const __APP_VERSION__: string
```

Keep it in its own file: in a declaration file that has a top-level `import` or `export`, the constant would be visible only inside that file.

### 3. Show it

In the entry file (`src/main.ts` / `src/main.tsx`):

```ts
console.info(`版號：${__APP_VERSION__}`)
```

Users report problems with screenshots, so the version also belongs on screen. Follow the design spec when it gives a place; otherwise ask the user where, recommending the footer, or the settings page when there is no footer. In a Vue template, expose it through a `<script setup>` constant first: templates cannot see `__APP_VERSION__`.

## Backend (.NET)

The snippets live in `0-dotnet-project-setup` → `references/dotnet-scaffold.md`; take them from there:

| Part | Section | Existing project |
|---|---|---|
| `<Version>` build date | `Directory.Build.props` | Add only when neither `Directory.Build.props` nor the `.csproj` sets `<Version>`; an existing value stays |
| `ShortenSourceRevisionId` target | `Directory.Build.props` | Without a `Directory.Build.props`, put both in the entry-point `.csproj` |
| `version` variable and `.Enrich.WithProperty("Version", version)` | Api Entry Point (`Program.cs`) | Both the bootstrap and the host logger; every sink's `outputTemplate` needs `{Properties:j}` or `{Version}` |
| `serviceVersion: version` | OpenTelemetry | Only when the project uses OpenTelemetry |

The .NET SDK 8 or later appends the commit by itself. When the project does not log through Serilog, attach the version with that logger's own global property; if it has none, log it once at startup and tell the user that other entries do not carry it.

## Deployment

`deploy-azure.sh` from `0-dotnet-azure-deploy-script` reads the tag and passes the version to both sides. When the project has an older copy without `APP_VERSION`, tell the user and offer to update it from the current template. For any other deploy script or CI job, offer to pass the same values: `-p:Version` and `-p:SourceRevisionId` to `dotnet publish`, `APP_VERSION` to the frontend build.
