import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthSession } from './auth-session';

const API_PREFIX = `${environment.apiBaseUrl}/api/`;
const AUTH_PREFIX = `${API_PREFIX}auth/`;
const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** 帶上 cookie 與 XSRF token；登入過期時換發後重送，換發失敗就導向登入頁。每個請求最多重送一次。 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_PREFIX)) return next(req);

  const session = inject(AuthSession);
  const sentToken = session.xsrfToken();
  const resend = () => next(withCredentials(req, session.xsrfToken()));

  return next(withCredentials(req, sentToken)).pipe(
    catchError((error: unknown) => {
      const status = error instanceof HttpErrorResponse ? error.status : undefined;
      if (req.url.startsWith(AUTH_PREFIX)) return throwError(() => error);

      // header 寫好後、送出前，其他分頁剛好完成換發：cookie 是新的，XSRF token 卻是舊的
      if (status === 403 && session.xsrfToken() !== sentToken) return resend();
      if (status !== 401) return throwError(() => error);

      return from(session.refresh(sentToken)).pipe(
        switchMap((signedIn) => {
          if (signedIn) return resend();
          session.redirectToLogin();
          return throwError(() => error);
        }),
      );
    }),
  );
};

function withCredentials(
  req: HttpRequest<unknown>,
  xsrfToken: string | undefined,
): HttpRequest<unknown> {
  const needsXsrf = !READ_METHODS.includes(req.method) && xsrfToken !== undefined;
  return req.clone({
    withCredentials: true,
    setHeaders: needsXsrf ? { 'X-XSRF-TOKEN': xsrfToken } : {},
  });
}
