---
name: 0-doc-00-requirements
description: >-
  Turn raw requirement material (Word, PDF, notes, emails, a prototype) into the internal documents development starts from: 系統說明 (what the system does, for whom, how it flows, with flowcharts) and 功能清單 (every feature that must be built with its rules, what is left out, open questions). Use it whenever requirement material arrives and nobody has yet written down what to build — 「從需求產生文件」「整理需求」「列出必須開發的功能」「功能清單」「系統說明」「需求文件轉 md」 — and to re-review or update those two documents (「重審功能清單」「還漏了什麼」). Internal clarification only: a document the client signs is `0-pm-01-generate-sow` or `0-pm-05-generate-srs`; the detailed spec of one feature is `0-doc-01-spec`.
---

# Turn Requirements into Working Documents

Three files, each with one job:

| File | Holds | Changes when |
| :--- | :--- | :--- |
| `ref/{原檔名}.md` | The source, verbatim | Never |
| `docs/功能清單.md` | Every feature, its rules, what is left out, open questions | A rule changes |
| `docs/系統說明.md` | What the system does, for whom, how it flows | A flow or a role changes |

Rules live only in 功能清單; 系統說明 points at them by ID, so one change is one edit. When the source covers a single phase, put the phase in the name (`第一階段功能清單.md`). Match the project's existing folders if it already keeps such files elsewhere.

> **Language**: the documents are in Traditional Chinese (正體中文). IDs (`F-01`, `C-01`, `Q1`) stay in English.

## Provenance

The reader must be able to tell what the client asked for from what we filled in, because only the second kind is open to change. Every statement in 功能清單 is one of:

- **Source** — written in the material, or decided by the user. No mark.
- **Proposal** — our answer to something the material leaves open. Marked `※`.
- **Question** — only the client can answer it. Numbered `Q1`, `Q2`, …, listed once, cited from the features it affects.

Tightening the source is also a proposal: 「目前預設只有一筆」 rewritten as 「僅一筆」 needs a `※`.

## Steps

### 1. Capture the source

Convert the material to Markdown at `ref/`, wording untouched, typos included. For Word files:

```bash
python3 -I <skill>/scripts/docx_source.py dump <file.docx>            # text, tables, strikethrough, comments, images
python3 -I <skill>/scripts/docx_source.py check <file.docx> <file.md> # every paragraph present in the Markdown?
```

Keep struck-through text as `~~…~~`, comments as quoted lines, and each image as a one-line description: they often carry the latest decision. The original stays where it is; delete it only when the user asks, and only after `check` passes. Tell the user when the source contains passwords or keys.

A linked prototype or POC is evidence for proposals, never a source of scope: read it, and treat a feature that appears only there as left out until the user says otherwise.

**Done when** `check` reports 0 missing, or, for other formats, every paragraph has been compared.

### 2. Take the inventory

Read the whole source before interpreting any sentence of it. A line that looks like a contradiction usually resolves against another section (a function table, a role definition); call it a contradiction only when it survives that comparison.

List every feature the source names, then the **uncounted work** it implies but does not count: login, password reset, permissions and data isolation, schedules behind phrases like 「前一天寄送」, background jobs, file storage, API authentication, mobile support, environments. This is the part that breaks schedule estimates, so it gets its own section and `C-` IDs.

**Done when** every statement in the source maps to an ID, to 不做的項目, or to a question.

### 3. Settle the gaps

For each thing the source leaves open:

| The gap | Do |
| :--- | :--- |
| Has a customary answer (lockout minutes, file size, browser versions, password rule) | Write a `※` proposal. Look for evidence in the source, then the prototype, then common practice |
| Only the client knows (retention period, a bank API's behaviour, required accuracy) | Write a question |
| Adds or removes a feature | Propose it to the user with your recommendation |
| Is about the contract or logistics (fees, warranty, sign-off, who opens an account, who sends a file) | Leave it out; it does not change what gets built |

Asking the user a question that has a customary answer pushes your work onto them. Put proposals that need approval in one table with their reasons and ask once.

### 4. Write the documents

Use [`references/template.md`](references/template.md). 功能清單 first, 系統說明 second.

Draw one Mermaid flowchart per main flow, including the failure branches. Render each one and look at it when a browser is available (headless Chrome or Edge, screenshot); otherwise tell the user they are unrendered.

A problem statement the source does not contain (「現況是人工登打」) is your inference: say so at delivery.

### 5. Walk the flows

Follow every flow from first actor to last with the 功能清單 open, and test each ID against:

- **States** — each has an event that enters it and one that leaves it; a change driven by time has a schedule that performs it.
- **Schedules** — an item that arrives after the run still gets handled.
- **Ways out** — failure, wrong input and duplicates each have something the user can do.
- **Data origin** — every piece of data a feature reads has a feature that maintains it.
- **Counts** — every number on a dashboard or report comes from a state, and something sets that state.
- **Matching** — every comparison names its keys and its no-match result.
- **Messages** — every email a feature triggers is listed under the notification service.
- **Secrets** — keys and passwords have a protection rule.
- **Terms** — one word per concept across both files.
- **Coverage** — compare the source with the finished files again, line by line. Details drop out while rewriting (the purpose of a feature, a trailing 「…」, module names).

**Done when** every check has been applied to every ID, and each finding is fixed with a `※`, or raised.

### 6. Deliver

Tell the user, briefly:

- The files, and the number of features and uncounted items
- Every place you departed from the literal source, with the reason
- The open questions, most blocking first
- Next step: `0-dotnet-project-setup` when the backend does not exist yet; otherwise `0-doc-01-spec`, starting with a feature the questions do not block

## Reviewing and updating

- **「重審」 / 「還漏了什麼」**: run step 5 on the existing files. Report the findings in a table (位置、問題、建議) and change the files once the user agrees.
- **The user answers a question or corrects a fact**: edit in place, remove the question, drop the `※` if the client confirmed it. Update 系統說明 and its flowcharts when a flow changed.
- IDs stay fixed once issued; new items take the next number, wherever they sit.
- The files state the current result. How it got there stays in the conversation.
