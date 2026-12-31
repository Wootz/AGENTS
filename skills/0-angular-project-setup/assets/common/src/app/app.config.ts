import { DATE_PIPE_DEFAULT_OPTIONS, registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http'; // @auth
import localeZhHant from '@angular/common/locales/zh-Hant';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { MAT_ICON_DEFAULT_OPTIONS } from '@angular/material/icon'; // @material
import { provideRouter } from '@angular/router'; // @material
import { provideRouter, withInMemoryScrolling } from '@angular/router'; // @cdk
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth-interceptor'; // @auth

registerLocaleData(localeZhHant);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes), // @material
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })), // @cdk
    provideHttpClient(withInterceptors([authInterceptor])), // @auth
    { provide: LOCALE_ID, useValue: 'zh-Hant' },
    // 固定以台灣時區顯示，不受使用者電腦的時區影響
    { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: '+0800' } },
    { provide: MAT_ICON_DEFAULT_OPTIONS, useValue: { fontSet: 'material-symbols-outlined' } }, // @material
  ],
};
