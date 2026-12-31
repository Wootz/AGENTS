## 前端

### 安裝 fnm 與 pnpm

需要 Node.js __NODE__（版本寫在 `__FRONTEND__/.node-version`）與 pnpm（版本寫在 `__FRONTEND__/package.json` 的 `packageManager`）。每台電腦只需安裝一次，裝好後重開終端機。fnm 管理 Node.js 版本，進入 `__FRONTEND__/` 時自動切換；pnpm 執行時也會自動改用專案指定的版本。

Linux、WSL（以 bash 為例；fnm 的安裝程式需要 `curl` 與 `unzip`）：

```bash
curl -fsSL https://fnm.vercel.app/install | bash
echo 'eval "$(fnm env --use-on-cd --shell bash)"' >> ~/.bashrc
curl -fsSL https://get.pnpm.io/install.sh | sh -
```

Windows（PowerShell）：

```powershell
winget install Schniz.fnm
if (-not (Test-Path $profile)) { New-Item $profile -Force }
Add-Content $profile 'fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression'
```

重開 PowerShell 後安裝 Node.js 與 pnpm：

```powershell
fnm install __NODE__
fnm default __NODE__
npm install -g pnpm@latest
```

其他安裝方式見 [fnm](https://github.com/Schniz/fnm#installation) 與 [pnpm](https://pnpm.io/installation) 官方文件。

### 啟動

以下指令都在 `__FRONTEND__/` 執行。

```bash
fnm install     # 安裝 .node-version 指定的 Node.js，已安裝則略過
pnpm install
pnpm start      # http://localhost:4200
```

- 在 WSL 執行、但專案放在 Windows 磁碟（`/mnt/c/...`）時，收不到檔案變更通知，存檔後畫面不會更新，改用 `pnpm start --poll 2000`。
- `node_modules` 內含作業系統專用的執行檔，WSL 與 Windows 不能共用；換環境執行時要刪除後重新 `pnpm install`。
- `pnpm install` 只安裝發布滿 7 天的版本，套件的安裝腳本預設不執行；設定在 `pnpm-workspace.yaml`。

| 指令 | 用途 |
| :--- | :--- |
| `pnpm test --watch=false` | 單元測試；不加參數則持續監看 |
| `pnpm lint` | ESLint 與 Prettier 檢查 |
| `pnpm format` | 以 Prettier 排版 |
| `pnpm build` | 正式版建置，輸出到 `dist/` |
| `pnpm api:types` | 由後端的 OpenAPI 文件（`__OPENAPI__`）重新產生 API 型別；後端須在執行中 |

開發環境的 API 位址在 `src/environments/environment.development.ts`；正式環境預設與前端同網域。

### 前端架構

standalone 元件，Zoneless＋OnPush，畫面狀態一律放在 signal。

| 目錄（`src/app/`） | 內容 |
| :--- | :--- |
| `core/` | 全站共用的基礎：`api/` 產生的型別、`http/` 錯誤訊息 |
| `core/auth/` | 登入狀態、XSRF header、token 換發與路由守衛 | <!-- @auth -->
| `shared/` | 可重複使用的元件 |
| `layout/` | 主版面 |
| `features/{模組}/` | 功能頁與該模組的 API service（`*-api.ts`）；模組名稱與後端相同，寫成 kebab-case |

### 前端技術選擇

| 項目 | 選用 | 其他選項 | 取捨 |
| :--- | :--- | :--- | :--- |
| UI 元件 | Angular Material＋CDK，Tailwind 只管版面 | CDK＋Tailwind 自刻、NG-ZORRO、PrimeNG | 官方維護、與 Angular 同步發版、支援 Signal Forms，表單與表格不必自己做；代價是外觀受 Material Design 限制，大幅改外觀很費工。NG-ZORRO 元件較齊全，但偏桌面版設計；PrimeNG 22 起為商業授權，免費版有營收與人數限制 | <!-- @material -->
| UI 元件 | CDK＋Tailwind 自刻元件 | Angular Material、NG-ZORRO、PrimeNG | 外觀完全依設計稿，CDK 負責鍵盤操作與無障礙；代價是每個元件都要自己做與測試，初期較慢 | <!-- @cdk -->
| API 型別 | `@hey-api/openapi-ts`，只產生型別 | ng-openapi-gen、全部手寫 | 一個好讀的型別檔，後端改欄位時前端編譯會報錯；代價是仍為 0.x 版，因此鎖定確切版本 |
| API service | 手寫 | 由套件產生呼叫程式 | 好讀，上傳的 FormData 可完全控制；代價是網址與 HTTP 方法寫錯時編譯不會發現 |
| 表單 | Signal Forms | Reactive Forms | 型別安全、不需要 RxJS；代價是 Angular 22 才成為正式 API，範例較少 |
| 狀態 | Signals＋service | NgRx SignalStore | 沒有跨頁共享的複雜狀態，不必多一個套件 |
| 變更偵測 | Zoneless＋OnPush | zone.js、Eager | 只在 signal 或事件變動時更新畫面，也少一個相依；代價是直接改一般欄位不會更新畫面 |
| 單元測試 | Vitest＋jsdom | Karma | Angular CLI 的預設；代價是 jsdom 不是真實瀏覽器，cookie、版面與跨分頁行為要另外以瀏覽器驗證 |
| 程式檢查 | angular-eslint＋Prettier | Biome | 有 Angular 樣板與無障礙規則 |
| 字型與圖示 | 中文用系統字型，圖示自行託管 Material Symbols | Google Fonts CDN | 不連外部字型網站，CSP 可以更嚴；代價是圖示字型約 500KB | <!-- @material -->
| 字型 | 系統字型 | Google Fonts CDN | 不必下載中文字型，也不連外部字型網站；代價是各作業系統的字型外觀略有不同 | <!-- @cdk -->
