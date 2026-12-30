---
name: 0-agy-delegate
description: 用 Antigravity CLI（agy）讀大量文件或程式，由 Claude 審查結果。
disable-model-invocation: true
---

# Delegate bulk reading to agy

**agy is the worker; you are the manager.** You write the brief, review every result, and verify any fact a decision rests on. agy only executes.

If you are Antigravity (agy) yourself, stop here and do the task directly: this skill would make you call yourself.

The user starts this skill by hand and names what to read: documents or source code, local or at URLs, at any size. Delegate that reading only; every other part of the request (web search, drafting, writing code) is yours. Nothing named → ask what to read and what they want to know.

## Step 1: Preflight (once per conversation)

1. `command -v agy`: not installed → ask the user to choose:
   - Install it: point them to <https://antigravity.google/docs/getting-started/?tab=cli>; they install and sign in, then you rerun the preflight.
   - Go without agy: do the task yourself.
2. `agy login --status`: exit 1 → do the task yourself and ask the user to run `! agy login` (sign-in needs a browser).
3. `agy usage`: the pool of the model in agy's `settings.json` must be above 0% on both the weekly and the five-hour row; at 0% → do the task yourself.
4. `agy mcp list`: a server named `playwright` must be listed as `enabled`. Missing or disabled → ask the user to choose:
   - Install it: once they agree, run `agy mcp add playwright npx @playwright/mcp@latest`. `@latest` is the user's standard setup for this server, exempt from the 7-day release-age rule. Disabled → `agy mcp enable playwright`.
   - Use agy without it: read URLs yourself; local files still go to agy.
   - Go without agy: do the task yourself.

Ask each question once per conversation and keep to the answer.

The installed version stays as it is: updates are the user's call, since `agy update` takes no version and would bypass the 7-day release-age rule.

Done when: all four checks have passed, or every failed one has been settled by the user's choice or the fallback stated above.

## Step 2: Brief and run

Every call:

```bash
out=$(mktemp)
PLAYWRIGHT_MCP_HEADLESS=true agy -p "<brief>" --mode plan --sandbox --output-format json --print-timeout 600s --json-schema <this skill's folder>/answer.schema.json > "$out"
```

Run it in the background where your harness supports it.

Before each call, tell the user in one line which model agy will use: `grep '"model"' ~/.gemini/antigravity-cli/settings.json`. Model and effort follow that setting; pass neither.

`PLAYWRIGHT_MCP_HEADLESS=true` keeps the browser headless for this call only; the user's MCP config stays headed for their own sessions.

Write the brief in English and open it with this guardrail:

`Read-only task. Answer directly: no plan, no waiting for approval, no file writes, no shell commands. Use only your file-reading tools and the tools granted for this call. Put anything you cannot find or confirm in "unresolved" instead of guessing. Answer in Traditional Chinese. Keep "answer" to the conclusion in at most five sentences; put each supporting detail once in "key_points".`

The guardrail is load-bearing: in `-p` mode a single denied action makes the whole response empty, and agy reaches for `curl` unless told otherwise. Write the rest of the brief as a self-contained hand-off, since agy sees nothing of this conversation:

- What you need from the material, with any version that matters (e.g. ".NET 8, FastEndpoints 7.x").
- Absolute paths or URLs of everything to read; files outside the working directory are readable. For source code, name the folders and file types, and ask for `path:line` on every point.
- Only what the task needs: leave out `.env` contents, connection strings, keys and passwords. When you name a folder, tell agy to skip files that hold them (`.env*`, `appsettings*.json`, key and certificate files, `.git`, dependency and build folders).

### URLs

To read a URL, grant exactly its domain and the three browser tools for this call:

```bash
--settings '{"permissions":{"allow":["execute_url(<domain>)","read_url(<domain>)","mcp(playwright/browser_navigate)","mcp(playwright/browser_snapshot)","mcp(playwright/browser_close)"]}}'
```

and name those Playwright tools in the brief. agy has no built-in page fetcher; Playwright is the only route.

Done when: `$out` holds agy's JSON result.

## Step 3: Check completion

Extract only the fields you need from `$out`, and treat the call as incomplete when any of these holds:

- `status` is not `SUCCESS`.
- `denied_actions` is present and non-empty.
- `structured_output` is empty or misses the question.

On an incomplete call, resume it once with the same flags plus `--conversation <conversation_id>`, and a brief naming what was missing or denied. Still incomplete → do the task yourself.

Done when: you hold a complete answer, or you have fallen back to doing the task yourself.

## Step 4: Review as the manager

Use `answer`, `key_points` and `sources`, and carry `unresolved` into your reply. A fact a decision rests on (package version, license, release date) is verified at its primary source (the registry API, or `0-qa-package-compliance`) before you act on it. Before you edit code based on agy's answer, read the cited lines yourself. Usage and concepts can be taken from agy's answer as they stand.

Done when: every result you pass on has been reviewed, and every decision fact has been verified at its source.

## Reporting

Whenever agy did not do the work, say so in your reply, with the reason: not installed, not signed in, quota exhausted, no Playwright MCP, or incomplete after resuming. The user expects agy to take this work and needs to know when it did not.
