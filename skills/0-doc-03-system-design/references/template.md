# System design specification template

The document is written in Traditional Chinese (正體中文). Keep the arc42 chapter numbers fixed, even for chapters marked 不適用, so readers familiar with arc42 can navigate it.

Bracketed text is guidance for the writer; replace it. Tags after a heading:

- *(推導)* — derived: write from the code and config.
- *(紀錄)* — recorded: write only from a cited source, or as a `TODO:`.

Cite a recorded item's source inline in parentheses, e.g. `（來源：ADR-0003）`, `（來源：使用者確認，2026-11-09）`, `（來源：docs/specs/訂單管理/訂單建立.md）`.

```markdown
# [系統名稱] 系統設計規格書

**版本日期**：[YYYY-MM-DD]

> 功能規格：`docs/specs/`（有才寫）
> 已知問題：[已知問題.md](../已知問題.md)

---

## 1. 簡介與目標 *(紀錄)*

[一段話：系統的目的與服務對象]

### 1.1 主要功能

[條列；有 docs/specs/ 時每項連結到對應規格]

### 1.2 利害關係人

| 角色 | 關注重點 |
| :--- | :--- |

## 2. 限制條件 *(紀錄)*

[必須遵守、無法自行選擇的條件：指定技術、既有系統、法規、預算、時程]

| 類型 | 限制 | 來源 |
| :--- | :--- | :--- |

## 3. 系統範圍與外部介接

### 3.1 系統脈絡圖 *(推導)*

[Mermaid：本系統、使用者角色、外部系統，與彼此的資料流向]

### 3.2 外部介接 *(對象與協定為推導；約定為紀錄)*

| 對象 | 方向 | 協定／格式 | 頻率 | 失敗與重試 | 約定來源 |
| :--- | :--- | :--- | :--- | :--- | :--- |

[欄位對照、認證方式等細節依介接逐一說明]

## 4. 解決方案策略 *(技術清單為推導；選擇理由為紀錄)*

| 面向 | 採用 | 候選方案 | 評估準則 | 選擇理由 |
| :--- | :--- | :--- | :--- | :--- |
| 後端框架 | | | | |
| 資料庫 | | | | |
| 前端框架 | | | | |
| 架構風格 | [例：Clean Architecture + CQRS] | | | |

## 5. 建構區塊 *(推導)*

### 5.1 系統組成

[Mermaid：C4 Container 層級——前端、後端、資料庫、背景工作、外部服務]

### 5.2 模組

| 模組 | 職責 | 主要相依 |
| :--- | :--- | :--- |

[拆檔時：本表加一欄連結到 `modules/{module}.md`，5.3、5.4 移入各模組檔]

### 5.3 資料設計

[Mermaid ER 圖]

#### 5.3.1 `[資料表名稱]`

[用途；程式看不出的語意（來源、約定值、單位）標註來源]

| 欄位 | 型別 | 必填 | 說明 |
| :--- | :--- | :--- | :--- |

### 5.4 API

| 方法 | 路由 | 用途 | 權限 |
| :--- | :--- | :--- | :--- |

[有 OpenAPI 時，request／response 欄位指向它（附產生方式或路徑）；沒有時逐一列出。OpenAPI 表達不了的規則（整組取代、冪等、驗證規則）寫在此，標註來源]

## 6. 執行流程 *(推導)*

[挑選關鍵或跨模組的情境，每個一張 Mermaid 循序圖；狀態機以狀態圖呈現並列出轉換條件]

## 7. 部署架構 *(推導)*

### 7.1 環境

| 環境 | 主機／服務 | 網址 | 部署方式 |
| :--- | :--- | :--- | :--- |

### 7.2 設定項目

| 名稱 | 用途 | 來源（環境變數／金鑰庫） |
| :--- | :--- | :--- |

[只列名稱與用途，不列任何值]

## 8. 跨切面概念

[有才寫的小節；做法為推導，理由為紀錄]

### 8.1 認證與授權

[認證方式；角色與權限對照表]

### 8.2 日誌與稽核

### 8.3 錯誤處理

### 8.4 交易與一致性

## 9. 架構決策 *(紀錄)*

| 編號 | 決策 | 理由摘要 | 來源 |
| :--- | :--- | :--- | :--- |

[有 ADR 時連結過去，不重寫內容]

## 10. 品質需求 *(紀錄)*

| 項目 | 目標 | 來源 |
| :--- | :--- | :--- |

[例：效能、可用性、安全性；有 docs/specs/ 的 Success Criteria 時引用]

## 11. 風險與技術債

| 項目 | 影響 | 建議處理 |
| :--- | :--- | :--- |

[尚未發生、但可能影響系統的架構風險]

### 11.1 已知問題摘要

影響、位置、暫行做法等細節見 [已知問題.md](../已知問題.md)。

| 編號 | 嚴重度 | 類型 | 問題 |
| :--- | :--- | :--- | :--- |

[與已知問題.md 一致，逐筆列出所有未解決問題（含程式碼中的 `TODO:` 標記、已知限制、技術債），每筆一句。沒有時寫「目前無已知問題」]

## 12. 名詞表

[有 GLOSSARY.md 時連結過去；沒有時列出領域名詞]

| 名詞 | 定義 |
| :--- | :--- |

---

## 異動紀錄

| 日期 | 模式 | 來源 | 變更章節 |
| :--- | :--- | :--- | :--- |
```

## Split module file (`modules/{module}.md`)

```markdown
# [模組名稱]

[一段話：本模組的職責]

> 返回：[系統設計規格書](../系統設計規格書.md)

## 資料設計

[同主檔 5.3 格式]

## API

[同主檔 5.4 格式]

## 狀態與流程

[本模組專屬的狀態機與循序圖]
```

## Known issues file (`docs/已知問題.md`)

Columns:

- **編號** — `KI-001`, `KI-002`, … in order of first entry; a resolved ID is never reused.
- **嚴重度** — `高`: wrong data, a security hole, or a main function unusable with no workaround. `中`: a function limited or needing a workaround. `低`: user experience or internal quality only. Sort rows 高 → 低, then by 編號.
- **類型** — `缺陷`, `限制`, `未實作`, `規格不符`, `技術債`.
- **位置** — `path:line`, module or route; several when markers share a row.
- **暫行做法** — the workaround in use, or `無`.
- **狀態** — `待處理`, or `待決定：<誰決定>` when a decision is pending.
- **來源** — the code marker's path, or the cited source as in the main document.

```markdown
# [系統名稱] 已知問題

**版本日期**：[YYYY-MM-DD]

> 系統設計規格書：[系統設計規格書.md](architecture/系統設計規格書.md)

[只列目前仍存在的問題；沒有時寫「目前無已知問題」]

| 編號 | 嚴重度 | 類型 | 問題 | 影響 | 位置 | 暫行做法 | 狀態 | 來源 | 登錄日期 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |

---

## 異動紀錄

| 日期 | 新增 | 已解決 | 來源 |
| :--- | :--- | :--- | :--- |
```
