# AI Agent 全域規範與規格庫 (`~/.agents`)

這個專案用來集中管理我所有電腦上的 AI Agent（包含 Antigravity CLI、Codex 和 Claude Code）的最高全域架構規範、多語言技術棧要求、以及 UI/UX 一致性紀律。

## 自建 Skill

自建 skill 一律以 `0-` 開頭（`.gitignore` 只納管 `skills/0-*`）；同一系列加上系列名與順序編號。

### 開發前：專案管理（`0-pm-*`，依編號順序使用）

文件存放於專案的 `docs/` 下；紅綠燈判定與防禦話術共用 `0-pm-06-validate-requirement-scope/references/scope-defense.md`。

| Skill | 用途 | 產出 |
| :--- | :--- | :--- |
| `0-pm-01-generate-sow` | 工作說明書：編號的交付項目與排除項目、依賴、客戶配合事項、里程碑 | `docs/sow/` |
| `0-pm-02-generate-risk-assessment` | 專案風險評估：機率 × 衝擊、緩解與應變、負責人、監控觸發條件 | `docs/risks/` |
| `0-pm-03-generate-interview-outline` | 需求訪談大綱：對照 SOW 的深水區問題與現場應對話術 | `docs/interviews/` |
| `0-pm-04-generate-mom` | 會議紀錄：每項需求做 🟢🟡🔴 範疇判定，整理待辦與待追問 | `docs/meetings/` |
| `0-pm-05-generate-srs` | 給客戶簽核的需求規格書：每條需求追溯至 SOW 或 CR，驗收標準可判定 Pass／Fail | `docs/srs/` |
| `0-pm-06-validate-requirement-scope` | 客戶臨時提出需求時即時判定範圍，附回覆客戶話術 | 對話輸出 |
| `0-pm-07-generate-change-request` | 變更請求單：落差分析、人天與時程影響、三個處理選項 | `docs/change-requests/` |

### 開發：SRS → Spec → Plan → Code → Verify

| Skill | 用途 | 產出 |
| :--- | :--- | :--- |
| `0-doc-00-requirements` | 把原始需求（Word、PDF、筆記、POC）整理成系統說明與功能清單，標出建議值與待釐清問題；內部使用，不需要 SOW | `ref/`、`docs/系統說明.md`、`docs/功能清單.md` |
| `0-doc-01-spec` | 依 SRS 寫功能規格（Spec Kit 格式），只寫 WHAT／WHY | `docs/specs/` |
| `0-doc-02-plan` | 依已核准的 Spec 寫實作計畫與任務清單 | `docs/plans/` |
| `0-doc-03-system-design` | 系統設計規格書（arc42 精簡版）與已知問題清單，結案或功能完成後同步 | `docs/architecture/`、`docs/已知問題.md` |

### 專案建置與工具

| Skill | 用途 |
| :--- | :--- |
| `0-project-agent-setup` | 建立或更新專案 `AGENTS.md` 與 `.agents/skills/` 實體副本；依專案選擇當下來源，匯出名稱移除 `0-`。專案規格使用 `doc-01-spec`，`to-spec` 留供本機個人使用 |
| `0-dotnet-project-setup` | 從零建立 .NET 後端專案（Clean Architecture、CQRS、CPM） |
| `0-angular-project-setup` | 從零建立 Angular 前端專案（Zoneless＋OnPush、Signal Forms、hey-api 型別；UI 選 Material 或 CDK＋Tailwind） |
| `0-dotnet-vscode-debug-setup` | 設定 ASP.NET Core + SPA 的 VS Code 偵錯（F5 啟動、中斷點） |
| `0-dotnet-spa-single-site` | 前端 SPA 併入 ASP.NET Core，單一站台部署 |
| `0-dotnet-azure-deploy-script` | 以發行設定檔產生一鍵部署到 Azure App Service 的腳本 |
| `0-release-version` | 前後端發行版號：設定版號顯示，發行時建議號碼並在確認後打 git tag |
| `0-qa-figma-alignment` | 畫面對齊 Figma 設計稿，並留下比對證據 |
| `0-qa-package-compliance` | 檢查套件授權、版本、發布天數與維護狀態是否符合 AGENTS.md |
| `0-agy-delegate` | 手動觸發：用 Antigravity CLI（agy）讀大量文件或程式；Claude 負責審查與查證決策事實 |

## 非自建 Skill

### [anthropics/skills](https://github.com/anthropics/skills)

| Skill | 用途 |
| :--- | :--- |
| `algorithmic-art` | 以 p5.js 製作演算法藝術 |
| `brand-guidelines` | 套用 Anthropic 品牌色彩與字體 |
| `canvas-design` | 製作海報等平面視覺設計（PNG、PDF） |
| `doc-coauthoring` | 分階段與使用者共同撰寫文件 |
| `docx` | 建立、讀取、編輯 Word 文件 |
| `frontend-design` | 前端視覺設計指引，避免制式外觀 |
| `mcp-builder` | 開發 MCP Server（Python、TypeScript） |
| `pdf` | 讀取、合併、分割、建立 PDF 與填寫表單 |
| `pptx` | 建立、讀取、編輯 PowerPoint 簡報 |
| `skill-creator` | 建立、改進 skill 並評測效果 |
| `template-skill` | 撰寫 skill 用的空白範本 |
| `theme-factory` | 為簡報、文件、網頁套用配色與字體主題 |
| `web-artifacts-builder` | 以 React、Tailwind CSS、shadcn/ui 製作 claude.ai 的 HTML artifact |
| `webapp-testing` | 以 Playwright 操作與測試本機網頁 |
| `xlsx` | 建立、讀取、編輯試算表（Excel、CSV） |

### [mattpocock/skills](https://github.com/mattpocock/skills)

| Skill | 用途 |
| :--- | :--- |
| `ask-matt` | 依情況推薦這個來源中適合的 skill 或流程 |
| `code-review` | 從「專案規範」與「規格」兩個面向審查變更 |
| `codebase-design` | 設計模組介面與切分位置的共用詞彙 |
| `diagnosing-bugs` | 診斷難解的 bug 與效能退化 |
| `domain-modeling` | 釐清領域用語，維護 `GLOSSARY.md` 與 ADR |
| `grill-me` | 以連續提問檢驗計畫或設計 |
| `grill-with-docs` | 同 `grill-me`，過程中同步產出 ADR 與詞彙表 |
| `grilling` | 連續提問的方法本身，供其他 skill 引用 |
| `handoff` | 將目前對話整理成交接文件，讓另一個 agent 接手 |
| `implement` | 依規格或 ticket 實作 |
| `improve-codebase-architecture` | 找出架構可改善之處，產出 HTML 報告並逐項討論 |
| `prototype` | 製作用完即丟的原型，驗證設計問題 |
| `research` | 查證第一手資料，整理成 Markdown 存入 repo |
| `setup-matt-pocock-skills` | 設定 issue tracker、標籤與文件位置，使用這個來源的開發類 skill 前執行一次 |
| `tdd` | 測試驅動開發 |
| `teach` | 在目前的工作區教學新技能或概念 |
| `to-questionnaire` | 將無法自行決定的事項整理成問卷，交給他人填寫 |
| `to-spec` | 將目前對話整理成規格，發佈到 issue tracker |
| `to-tickets` | 將計畫或規格拆成有先後相依關係的 ticket |
| `triage` | 分類、查證 issue 與外部 PR，並寫成 agent 可執行的說明 |
| `wait-what` | 要求重新說明上一則沒看懂的訊息 |
| `wayfinder` | 將大型工作拆成決策 ticket，逐一解決 |
| `wizard` | 產生互動式 bash 精靈，引導完成只能由人操作的步驟 |
| `writing-for-agents` | 撰寫 skill、`AGENTS.md` 等給 agent 閱讀的文件 |

### 其他來源

| Skill | 用途 | 來源 |
| :--- | :--- | :--- |
| `security-audit` | 安全問題諮詢、弱點審查與完整稽核 | [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) |

## 安裝非自建的 Skill

`skills/` 目錄下除了少數自建的 skill 之外，其餘皆透過 `.skill-lock.json` 記錄的來源安裝。在新電腦上 clone 此 repo 後，執行以下指令即可依照 `.skill-lock.json` 安裝所有非自建的 skill：

```bash
npx skills update --global
```

## 新增 Skill

指定全域安裝與實際使用的 agent（`antigravity-cli`、`codex`、`claude-code`），安裝時就不會詢問：

```bash
npx skills add <package> -g -a antigravity-cli codex claude-code -y
```

- `-y` 會安裝套件內的所有 skill；只裝特定 skill 時加 `-s <skill 名稱>`，可用 `-l` 列出套件內的 skill。

## 建立 Claude Code 與 Codex 的 Symlink

讓 Claude Code 與 Codex 讀取此 repo 的全域規範與 skill：

```bash
mkdir -p ~/.claude ~/.codex
ln -s ~/.agents/AGENTS.md ~/.claude/CLAUDE.md
ln -s ~/.agents/skills ~/.claude/skills
ln -s ~/.agents/AGENTS.md ~/.codex/AGENTS.md
ln -s ~/.agents/skills ~/.codex/skills
```

## CodeGraph（選用）

[CodeGraph](https://github.com/colbymchenry/codegraph) 為專案建立程式碼索引，讓 agent 更快找到相關程式碼。不安裝也能正常使用此 repo，agent 會改用一般搜尋。

要安裝時，先完成上方的 symlink，再安裝最新版：

```bash
# macOS / WSL
curl -fsSL https://raw.githubusercontent.com/colbymchenry/codegraph/main/install.sh | sh

# Windows（PowerShell）
irm https://raw.githubusercontent.com/colbymchenry/codegraph/main/install.ps1 | iex
```

重新開啟終端機，再設定 agent（`--target` 只留下實際使用的 agent）：

```bash
codegraph install --target claude,codex,antigravity --location global --no-permissions --yes
```

- 安裝會在各 agent 的全域設定加入 MCP，並為 Claude Code 與 Codex 加入 prompt hook；完成後需重新啟動 agent，Codex 另需以 `/hooks` 信任該 hook。
- 在要使用的專案目錄執行 `codegraph init` 建立索引。
- CodeGraph 會收集匿名使用統計，可用 `codegraph telemetry off` 關閉。
- 移除時執行 `codegraph uninstall`，會清除 agent 設定並刪除 CLI；`AGENTS.md` 的 CodeGraph 區塊也會被刪除，請以 `git restore AGENTS.md` 還原。

## Claude Code 狀態列

1. 安裝 `jq`：

   ```bash
   # macOS
   brew install jq

   # WSL
   sudo apt install jq

   # Windows（Git Bash）：在 PowerShell 執行，完成後重新開啟終端機
   winget install jqlang.jq
   ```

2. 在 `~/.claude/settings.json` 加入：

   ```json
   "statusLine": {
     "type": "command",
     "command": "bash ~/.agents/claude-code/statusline-command.sh"
   }
   ```
