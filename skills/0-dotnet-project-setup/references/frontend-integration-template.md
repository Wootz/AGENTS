<!--
範本使用方式（產出後刪除這段註解）：
- <ProjectName>：專案名稱
- <DevApiOrigin>：後端開發網址，取 Api 專案 launchSettings.json 的 http profile，例如 http://localhost:5080
- <DevFrontendOrigin>：前端開發網址，必須與 appsettings.Development.json 的 Cors:AllowedOrigins 一致，例如 http://localhost:5173
- 效期數字取 appsettings.json 的 Jwt:AccessTokenMinutes / Jwt:RefreshTokenIdleMinutes
-->

# <ProjectName> 前端串接說明（驗證）

## 1. 部署前提

- **正式環境前後端必須同 origin**（同 scheme、網域、port），例如前端 `https://app.example.com/`、API `https://app.example.com/api/`。可用 `0-dotnet-spa-single-site` 把前端合併進後端站台。
- 正式環境後端不開 CORS；前端放在其他網域不支援。
- 瀏覽器前端只靠 cookie 驗證：**不要把 `accessToken` 存進 localStorage / sessionStorage**。

## 2. 開發環境

| 項目 | 值 |
|---|---|
| 前端 | `<DevFrontendOrigin>` |
| 後端 | `<DevApiOrigin>` |

- 前後端都在 `localhost`、只有 port 不同：屬於**同 site、不同 origin**。cookie 照常送出（SameSite=Lax），跨 origin 由後端的開發環境 CORS 放行。
- 前端網址必須列在後端 `appsettings.Development.json` 的 `Cors:AllowedOrigins`，否則瀏覽器會擋下回應。
- **前後端 scheme 必須一致**（都用 `http` 或都用 `https`）。scheme 不同時瀏覽器視為不同 site，cookie 不會送出。
- cookie 不區分 port，所以前端的 `document.cookie` 讀得到後端設定的 `XSRF-TOKEN`。
- 開發環境走 HTTP 時 cookie 不帶 `Secure`；其他環境一律 `Secure`。

## 3. 端點

路由前綴 `/api/auth`，都不需要先登入。請求 body 只接受 `Content-Type: application/json`。

| 端點 | 請求 | 成功 | 失敗 |
|---|---|---|---|
| `POST /api/auth/login` | body `{ "account": "...", "password": "..." }` | 200，設定三個 cookie，body 見下方 | 400 欄位驗證失敗；401 帳號或密碼錯誤 |
| `POST /api/auth/refresh` | 無 body；cookie + `X-XSRF-TOKEN` | 200，三個 cookie 全部換新，body 同 login | 401，後端同時清除三個 cookie → 導向登入頁 |
| `POST /api/auth/logout` | 無 body；cookie + `X-XSRF-TOKEN` | 204，清除 cookie；沒登入或已登出也回 204 | 401 XSRF token 不符（不會登出） |

login / refresh 成功的 body（refresh token 永遠不在 body 裡）：

```json
{
  "accessToken": "eyJhbGciOi...",
  "accessTokenExpiresAt": "2026-12-07T05:54:03+00:00",
  "xsrfToken": "qiE56xVVFFeMBsV2Rmjf9c6KSa49Ymsjf_gWp3Oqpik"
}
```

瀏覽器前端不需要使用這個 body，cookie 已經設定好；body 是給非瀏覽器的 Bearer client 用（見第 8 節）。

## 4. Cookie

| 名稱 | JS 可讀 | Path | 效期 | 用途 |
|---|---|---|---|---|
| `access_token` | 否 | `/` | 15 分鐘 | 存取 API |
| `refresh_token` | 否 | `/api/auth` | 閒置 120 分鐘（每次 refresh 重新起算） | 換新 token |
| `XSRF-TOKEN` | **是** | `/` | 同 `refresh_token` | 前端讀出後放進 `X-XSRF-TOKEN` header |

- 連續使用中不會被要求重新登入；閒置超過 120 分鐘後 refresh 失敗，需要重新登入。
- 登出或 refresh token 被重複使用時，後端會立即撤銷整個登入狀態，舊的 access token 也馬上失效。

## 5. 送出請求

每個請求都要：
1. 帶上 cookie：fetch 用 `credentials: 'include'`；axios 用 `withCredentials: true`。
2. POST / PUT / PATCH / DELETE 讀 `XSRF-TOKEN` cookie，放進 `X-XSRF-TOKEN` header。缺少或不符時回 **403**（`detail`: `XSRF token 驗證失敗。`），不要拿去 refresh；唯一可以重送的情況見第 6 節。
3. GET 不需要 XSRF header。

### fetch

```ts
const API_BASE = import.meta.env.VITE_API_BASE ?? ''; // 開發：<DevApiOrigin>；正式：''（同 origin）

function readCookie(name: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function send(path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const xsrf = readCookie('XSRF-TOKEN');
    if (xsrf) headers.set('X-XSRF-TOKEN', decodeURIComponent(xsrf));
  }
  return fetch(`${API_BASE}${path}`, { ...init, method, headers, credentials: 'include' });
}
```

### axios

```ts
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE ?? '',
  withCredentials: true,           // 帶 cookie
  withXSRFToken: true,             // 跨 origin（開發環境）也送 XSRF header；axios 1.6 以上
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
});
```

## 6. 收到 401：refresh 後重送

- 一般 API 回 401 時呼叫一次 `POST /api/auth/refresh`，成功就**重送原請求一次**；refresh 失敗就導向登入頁。
- **同一時間只能有一個 refresh 請求，跨分頁也一樣。** 後端沒有寬限期：同一個 refresh token 被送兩次，後端會判定為被盜用並撤銷登入，使用者會被強制登出。
- 同一分頁內共用同一個 Promise；跨分頁用 Web Locks（`navigator.locks`）排隊。
- 拿到鎖後，比對目前的 `XSRF-TOKEN` 與**該請求送出時**的值：
  - 不同：送出後已經換發過，直接重送，不再 refresh。不可以改用「收到 401 時」的值比對，否則較晚到的 401 會多換發一次，使其他重送中的請求收到 403。
  - cookie 已消失：其他分頁已登出，導向登入頁。
- 收到 403，且 `XSRF-TOKEN` 在請求送出後變過：header 是舊的 token、cookie 卻是新的，以新的 token 重送一次。後端在執行任何動作前就已拒絕，重送不會重複執行。

```ts
let refreshing: Promise<boolean> | null = null;

/** sentToken 是收到 401 的請求送出時的 XSRF token；回傳是否仍在登入狀態。 */
function refreshOnce(sentToken: string | undefined): Promise<boolean> {
  refreshing ??= navigator.locks
    .request('<ProjectName>-auth-refresh', async () => {
      const current = readCookie('XSRF-TOKEN');
      if (current !== sentToken) return current !== undefined; // 已經換發過；cookie 消失則代表已登出
      const res = await send('/api/auth/refresh', { method: 'POST' });
      return res.ok;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const sentToken = readCookie('XSRF-TOKEN');
  const res = await send(path, init);
  if (path.startsWith('/api/auth/')) return res;
  if (res.status === 403 && readCookie('XSRF-TOKEN') !== sentToken) return send(path, init);
  if (res.status !== 401) return res;

  if (!(await refreshOnce(sentToken))) {
    window.location.assign('/login');
    return res;
  }
  return send(path, init); // 只重送一次
}
```

axios 的做法相同：在 request interceptor 把當下的 `XSRF-TOKEN` 記在 `config`，response interceptor 遇到 401 或 403 時依上述規則處理，`refreshOnce()` 內部改用 `api.post('/api/auth/refresh')`，以 `api.request(error.config)` 重送一次，並用旗標避免重送的請求再次觸發 refresh。

Angular 的實作可用 `0-angular-project-setup` 產生（`core/auth/`）。

## 7. 登出

```ts
await send('/api/auth/logout', { method: 'POST' });
window.location.assign('/login');
```

後端撤銷登入狀態並清除 cookie；之後所有分頁的請求都會收到 401，refresh 也會失敗而導向登入頁。

## 8. Bearer client（非瀏覽器，例如 App、整合測試、腳本）

- API 請求帶 `Authorization: Bearer {accessToken}`；有 Authorization header 時後端不看 `access_token` cookie，也不檢查 XSRF。
- refresh 與 logout 仍以 cookie 為準：client 需要保存 cookie（cookie jar），並送出 `X-XSRF-TOKEN: {xsrfToken}`（取自上次 login / refresh 的 body 或 `XSRF-TOKEN` cookie）。
- 每次 refresh 後，`accessToken`、`xsrfToken` 和 refresh token cookie 全部換新，舊值立即作廢。

## 9. 錯誤格式

所有錯誤都是 RFC 7807 Problem Details（`application/problem+json`）：

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.2",
  "title": "Unauthorized",
  "status": 401,
  "detail": "帳號或密碼錯誤。"
}
```

| 狀態碼 | 意義 | 前端處理 |
|---|---|---|
| 400 | 欄位驗證失敗，`errors` 為各欄位的錯誤訊息 | 顯示在表單欄位 |
| 401 | 未登入、access token 過期或登入已被撤銷 | 依第 6 節 refresh；login / refresh 本身的 401 → 顯示訊息或導向登入頁 |
| 403 | XSRF token 不符，或沒有權限 | 不 refresh；token 在送出後變過才重送一次（第 6 節），其餘顯示訊息 |
| 404 | 資源不存在 | — |
| 500 | 伺服器錯誤 | 顯示一般錯誤訊息 |
