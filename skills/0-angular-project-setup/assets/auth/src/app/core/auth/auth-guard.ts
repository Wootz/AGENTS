import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthSession } from './auth-session';

/** 只避免未登入時閃過畫面；真正的權限由後端判斷。 */
export const authGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(AuthSession).hasSession() || router.parseUrl('/login');
};
