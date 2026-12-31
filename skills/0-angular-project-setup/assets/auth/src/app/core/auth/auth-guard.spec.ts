import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { authGuard } from './auth-guard';
import { AuthSession } from './auth-session';

function runGuard(hasSession: boolean) {
  TestBed.configureTestingModule({
    providers: [{ provide: AuthSession, useValue: { hasSession: () => hasSession } }],
  });
  return TestBed.runInInjectionContext(() =>
    authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );
}

describe('authGuard', () => {
  it('登入狀態可以進入', () => {
    expect(runGuard(true)).toBe(true);
  });

  it('未登入時導向登入頁', () => {
    expect(runGuard(false)).toEqual(TestBed.inject(Router).parseUrl('/login'));
  });
});
