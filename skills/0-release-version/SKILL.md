---
name: 0-release-version
description: Release versioning for a repo's backend and frontend. Set up — make .NET logs and a Vite (Vue/React) frontend carry `{version}+{commit}`; release — suggest the next version from the changes since the last tag and create the git tag once the user confirms. Use it when the user wants to release a new version or decide its number, or to show or log which version is running (「發行新版」「打版號」「版號要多少」「打 tag」「顯示版號」「log 要有版號」).
---

# Release Version

Every running site reports `{version}+{7-character commit}`, so a log line or a screenshot leads back to the exact code.

- HEAD has a `vMAJOR.MINOR.PATCH` tag → the tag: `1.5.0+6091d01`
- otherwise → the build date: `2026.12.21+6091d01`

The git tag is the only place a release version is written. `<Version>` and the `version` in `package.json` are never edited to release. One repo has one version: a backend and frontend in the same repo share the tag, and separate repos are tagged separately.

Tagging is optional. A small project that never tags is complete once it is set up; do not push it toward releases.

All questions, reports and tag messages are in Traditional Chinese (正體中文).

Two branches: **Set up** when the project does not report its version yet, **Release** when the user wants a new version number.

## Set up

1. Find every backend and frontend in the repo and what each already has:

   ```bash
   git grep --no-index --exclude-standard -nE "<Version>|ShortenSourceRevisionId|AssemblyInformationalVersionAttribute|serviceVersion" -- '*.props' '*.csproj' '*.cs'
   git grep --no-index --exclude-standard -nE "APP_VERSION" -- '*.ts' '*.js' '*.vue' '*.tsx' '*.jsx' '*.sh'
   ```

2. Add what is missing, following `references/setup.md`.
3. Build and run each part. Done when every backend log line and the frontend's console and screen all show the version in the format above.

## Release

### 1. Check the starting point

```bash
git status --porcelain
git fetch --tags            # only when a remote exists
git tag --points-at HEAD
git tag --list --merged HEAD --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -n 1   # last release
```

Stop and report instead of continuing when:
- there are uncommitted changes — the tag would not contain them;
- HEAD already has a version tag — it is already released;
- `git fetch` fails — the last release may be unknown; let the user decide whether to go on.

If HEAD is not on the branch the project releases from, say so and let the user decide.

### 2. Read the changes

```bash
git log --no-merges --format='%h %s%n%b' <last tag>..HEAD
git diff --stat <last tag>..HEAD
```

Account for every commit, sorted into backend, frontend or both. Read the diff of any commit whose message does not say what it changed.

With no earlier version tag, suggest `v1.0.0` and skip step 3.

### 3. Suggest the number

Take the highest level any backend or frontend change reaches:

| Change | Level | From 1.4.2 |
|---|---|---|
| **Breaking**: something outside this repo that uses the system has to change | major | 2.0.0 |
| New feature (`feat`) | minor | 1.5.0 |
| Fix or performance only (`fix`, `perf`) | patch | 1.4.3 |
| Only docs, tests, refactoring, tooling | none | tell the user no release is needed |

Judge **breaking** from the diff, not from the commit message. Compare routes, request and response models, validation, authentication and required settings: removed, renamed, retyped, or newly required. An API change whose only caller is the frontend in this repo, updated in the same range, is not breaking. When you cannot tell whether an external caller exists, ask.

### 4. Confirm

Show the suggested version, the commit it will tag, the change that decided the level, and a summary of the changes grouped as 新功能／修正／其他. Then wait: **create the tag only after the user confirms the number.** The user may choose a different one; it must match `vMAJOR.MINOR.PATCH`, not already exist, and be higher than the last release.

### 5. Tag

```bash
git tag -a v1.5.0 -m "v1.5.0" -m "<confirmed summary>"
```

Never push. Give the user the command `git push origin v1.5.0`, and remind them to deploy from this commit: a later commit has no tag and deploys as a date version.

A tag that was already pushed is never moved or deleted; release the next patch version instead.
