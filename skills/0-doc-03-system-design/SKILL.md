---
name: 0-doc-03-system-design
description: >-
  Write or update the project's system design specification (系統設計規格書) — an arc42-lite Markdown document at docs/architecture/ describing how the system is built now (context, building blocks, data, APIs, deployment, cross-cutting concepts, decisions), plus docs/已知問題.md listing every unresolved defect, limitation and technical debt. Use it at project closing to produce the deliverable (「結案」「產出系統設計規格書」「系統設計文件」), or mid-project to sync the document after a feature lands (「更新設計文件」「更新架構文件」「補設計文件」). Optional: it works with or without docs/specs, plans or ADRs.
---

# Produce the System Design Specification

The system design specification (系統設計規格書) is the closing deliverable that tells a reader who never opens the code how the system is built and why. Its structure follows **arc42**, keeping only the chapters this project needs.

It sits beside the other documents:

| Document | Answers | Lifetime |
| :--- | :--- | :--- |
| `docs/specs/` | What the system does and why (behavior) | Current state |
| `docs/architecture/` | How the system is built and why (structure) | Current state |
| `docs/plans/` | What this change will do | Disposable |
| `docs/adr/` | Why one decision was made | Append-only |

Every input except the code is optional. Small projects may have nothing but code and git history; the skill still runs, and asks the user more questions.

## Two kinds of content

The document's correctness depends on telling these apart:

- **Derived** — anything the code and config can show: modules, tables and columns, routes, deployment targets, environment variable names, packages. Write it from the code as it stands at this run. The code is the truth; never copy it from a plan or an older version of this document without checking.
- **Recorded** — anything the code is silent on: why a technology or design won and what was rejected, agreements with clients or external systems, constraints, quality targets, deliberate exceptions. Write it only from a **source**: an ADR, a spec, a plan, a commit message, this conversation, or the user's answer. Each recorded item cites its source. With no source, it becomes a question for the user (step 3), and an unanswered question becomes a `TODO:`.

Recorded content is what a later run cannot recover, so it is the reason to run this skill mid-project: decisions are still in the conversation and the plan.

## Output location

```
docs/
├── 已知問題.md               # open known issues, produced on every run
└── architecture/
    ├── 系統設計規格書.md     # the document
    └── modules/             # only when split (see below)
        └── {module}.md
```

`docs/design/` belongs to `0-qa-figma-alignment` (UI design evidence); keep this document out of it.

**Split rule**: one file by default. When the project has roughly 5+ business modules (the same threshold `0-dotnet-project-setup` uses for `Modules/`), move each module's part of chapter 5 into `modules/{module}.md` (kebab-case of the module name) and leave a linking table in chapter 5. All other chapters stay in the main file. `已知問題.md` is never split.

## Known issues

`docs/已知問題.md` keeps an unresolved problem alive past the conversation that found it. It lists every **known issue** open at this run: a defect, a limitation, a planned item not built, a spec-versus-code contradiction, or technical debt. It holds the current state: an issue leaves the list once the code no longer has it. Chapter 11 of the main document carries the risks plus a one-line summary of each open issue (ID, severity, type, problem) that links here; every other detail lives only in this file.

Every run, full or incremental, reconciles the **whole** list, whatever the scope from step 1:

- **Harvest** issues from:
  - code markers (`TODO:`, `FIXME`, `HACK`, `XXX`) and skipped tests, searched across all source and test code (not dependencies, build output or `docs/`);
  - spec-versus-code contradictions and pending plan items (step 2);
  - the user's answers (step 3);
  - commit messages and this conversation, where they name a workaround or an unfixed problem.
- **Re-check** each listed issue against the current code. A fixed issue is removed and its ID logged as resolved in the file's 異動紀錄. IDs are never reused.
- Markers that describe one problem share one row, which lists every location.

## Steps

### 1. Choose the mode and scope

- **Full** — the document does not exist yet, or the user is closing the project. Scope: the whole codebase and every chapter. At closing, always run full, even if the document exists: it is the final reconciliation.
- **Incremental** — the document exists and the user wants it synced mid-project. Scope: changes since the baseline (`git diff <baseline> HEAD` plus uncommitted and untracked changes), mapped to the chapters they touch.

**Finding the baseline.** The baseline is the commit at which the document was last synced. Find it from `git log` on every run; the document stores no commit hash, because squash merges, rebases and deleted branches make a stored hash unreachable.

1. Take the date of the last 異動紀錄 row, then list the document's history: `git log --format='%H %cs %s' -- docs/architecture/`.
2. The baseline is the newest commit in that list whose diff adds an 異動紀錄 row (`git show <hash> -- docs/architecture/`). Skip newer commits that only touch wording: they synced nothing.
3. If the last row is not committed yet (the document is untracked, or the row shows up in `git diff`), the last sync is newer than any commit. Use the last commit before that row's date instead: `git rev-list -1 --before='<row date> 00:00' HEAD`.
4. If neither yields a commit, run Full.

When unsure between two candidates, take the older one. A baseline that is too old only widens the scope, and derived content is rewritten from the current code anyway; a baseline that is too new silently skips changes.

**Done when** the scope is written down as a list of chapters (and modules, if split) to write, or the run concludes there is no structural change (pure refactor, bug fix that restores documented behavior). In that case, reconcile `已知問題.md` and the chapter 11 summary alone (steps 2–6 for those), then report.

### 2. Gather sources

Read, for the scope:

1. **Code and config** — project files, entry points, persistence configuration, endpoint definitions, deployment scripts, `appsettings*.json` / `.env.example` / CI files. Read config for **names and shapes only**; secrets and connection strings never enter the document.
2. **Known issues** — the existing `已知問題.md` and the marker search (see Known issues).
3. **Existing records**, whichever exist: `docs/specs/`, `docs/plans/`, `docs/adr/`, `GLOSSARY.md`, SRS or requirement files (including `docs/sow/`, `docs/srs/`, `docs/change-requests/` when the project has them), `README.md`, the existing system design document, `git log` messages, this conversation.

Where a plan disagrees with the code, the code wins for structure; note each gap for the delivery report. A planned item missing from the code becomes a step-3 question: was it dropped, or is it still pending?

When the code's behavior contradicts `docs/specs/`, that is a defect or an outdated spec, not a design question. The user decides which to fix (AGENTS.md → Docs-First Alignment). Record it in `已知問題.md` as 規格不符 with status `待決定`, and keep it out of the system design document.

**Done when** every chapter in scope has its derived sources read and its recorded sources found or confirmed absent, and every known-issue source above has been searched.

### 3. Ask once

Collect every recorded item in scope that has no source: missing rationale, unknown external agreements, unstated constraints or quality targets. Ask them in **one batch**, each as a concrete question, with your best guess when the code suggests one ("Was PostgreSQL chosen over SQL Server for licensing cost?"). A guess is a question, not an answer: it enters the document only once the user confirms it.

In the same batch, ask about known issues the code cannot show: production incidents, client complaints, workarounds in use.

Whatever the user cannot or does not answer becomes `TODO: <the specific question> — <who decides>` in the document. An unanswered question about a pending plan item becomes a 未實作 known issue with status `待決定`.

### 4. Write

Follow [`references/template.md`](references/template.md) for both files. New file: create it from the template. Existing file: edit it in place.

- Describe the current state only. Delete what no longer holds; changes go only in 異動紀錄 (AGENTS.md → Documentation Style).
- Technology choices show candidates, criteria and the winner (AGENTS.md → Documentation Style). When an ADR holds the comparison, summarize in one line and link it.
- A chapter with no content in this project stays as its heading plus `本系統不適用：<理由>`, so a reviewer sees it was considered, not forgotten.
- Diagrams are Mermaid.
- Add one 異動紀錄 row: date, mode, sources used, chapters changed. Record no commit hash anywhere in the document; the next incremental run finds its baseline from `git log` (step 1).
- In `已知問題.md`, add a row for each new issue and remove each fixed one. Add one 異動紀錄 row there too, listing new and resolved IDs. Bring the chapter 11 summary in step with it, whatever the scope.

**Done when** every chapter and module in the scope from step 1 is written or marked 不適用, every recorded item from steps 2–3 sits in a chapter or a `TODO:`, every harvested issue has a row in `已知問題.md`, and every fixed issue is removed.

### 5. Verify against the code

Before delivering, check every derived fact you wrote in this run against the code once more: each table, column, route, module, environment variable and deployment target named in the document exists under that name. Check that every recorded item cites a source and that no secret value appears. In `已知問題.md`, check that every location still exists and still shows the issue, and that every marker from the search maps to a row. Check that the chapter 11 summary lists exactly the open IDs, with the same severity, type and problem.

**Done when** each check passes or its fix is applied.

### 6. Deliver

Tell the user:

- The files written and the chapters changed
- Every `TODO:` added, listed for answering
- Every plan-versus-code gap found
- Known issues: the IDs added and resolved in this run, the open count by severity, and every open 高 issue and every `待決定` issue (spec-versus-code contradictions included), each by ID and one line

Do not commit.
