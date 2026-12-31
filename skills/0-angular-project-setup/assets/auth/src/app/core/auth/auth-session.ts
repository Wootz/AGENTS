import { DOCUMENT, Service, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

const XSRF_COOKIE = 'XSRF-TOKEN';
const REFRESH_LOCK = '__PROJECT_NAME__-auth-refresh';

/** 瀏覽器端的登入狀態。token 都在 HttpOnly cookie，前端只讀得到 XSRF token。 */
@Service()
export class AuthSession {
  private readonly document = inject(DOCUMENT);
  private refreshing: Promise<boolean> | null = null;

  /** 尚未登出或閒置逾時時，XSRF cookie 會存在。登入是否有效仍以後端的判斷為準。 */
  hasSession(): boolean {
    return this.xsrfToken() !== undefined;
  }

  xsrfToken(): string | undefined {
    const value = this.document.cookie
      .split('; ')
      .find((row) => row.startsWith(`${XSRF_COOKIE}=`))
      ?.slice(XSRF_COOKIE.length + 1);
    return value ? decodeURIComponent(value) : undefined;
  }

  /**
   * 換發 token，回傳是否仍在登入狀態。
   * 同一時間只能有一個換發請求，跨分頁也一樣：同一個 refresh token 送出兩次，後端會視為盜用並撤銷登入。
   * @param sentToken 收到 401 的請求送出時的 XSRF token；與目前的不同，代表送出後已經換發過，不必再換。
   */
  refresh(sentToken: string | undefined): Promise<boolean> {
    this.refreshing ??= this.refreshOnce(sentToken).finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  /** 重新載入整個網頁，清掉記憶體中前一位使用者的資料。 */
  redirectToLogin(): void {
    this.document.location.assign('/login');
  }

  private refreshOnce(sentToken: string | undefined): Promise<boolean> {
    return navigator.locks.request(REFRESH_LOCK, async () => {
      const current = this.xsrfToken();
      if (current !== sentToken) return current !== undefined; // 已經換發過；cookie 消失則代表已登出

      // 不用 HttpClient：換發請求不能再經過 authInterceptor
      const response = await fetch(`${environment.apiBaseUrl}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: current ? { 'X-XSRF-TOKEN': current } : {},
      });
      return response.ok;
    });
  }
}
