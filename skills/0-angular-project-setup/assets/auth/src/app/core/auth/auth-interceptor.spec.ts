import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { authInterceptor } from './auth-interceptor';
import { AuthSession } from './auth-session';

const API_URL = `${environment.apiBaseUrl}/api/checks`;
const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let xsrfToken: string | undefined;
  const refresh = vi.fn<(sentToken: string | undefined) => Promise<boolean>>();
  const redirectToLogin = vi.fn();

  beforeEach(() => {
    xsrfToken = 'old-token';
    refresh.mockReset().mockImplementation(async () => {
      xsrfToken = 'new-token';
      return true;
    });
    redirectToLogin.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthSession,
          useValue: { xsrfToken: () => xsrfToken, refresh, redirectToLogin },
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  /** 讓換發的 Promise 完成，重送的請求才會出現。 */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('讀取請求帶 cookie，不帶 XSRF token', () => {
    http.get(API_URL).subscribe();

    const { request } = backend.expectOne(API_URL);
    expect(request.withCredentials).toBe(true);
    expect(request.headers.has('X-XSRF-TOKEN')).toBe(false);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s 請求帶 cookie 與 XSRF token', (method) => {
    http.request(method, API_URL).subscribe();

    const { request } = backend.expectOne(API_URL);
    expect(request.withCredentials).toBe(true);
    expect(request.headers.get('X-XSRF-TOKEN')).toBe('old-token');
  });

  it('不處理其他網站的請求，避免把 XSRF token 送出去', () => {
    http.post('https://example.com/api/checks', null).subscribe();

    const { request } = backend.expectOne('https://example.com/api/checks');
    expect(request.withCredentials).toBe(false);
    expect(request.headers.has('X-XSRF-TOKEN')).toBe(false);
  });

  it('401 時換發，並以新的 XSRF token 重送原請求', async () => {
    const result = firstValueFrom(http.post(API_URL, { amount: 1 }));
    backend.expectOne(API_URL).flush(null, UNAUTHORIZED);
    await settle();

    const resent = backend.expectOne(API_URL);
    expect(resent.request.headers.get('X-XSRF-TOKEN')).toBe('new-token');
    expect(resent.request.body).toEqual({ amount: 1 });
    resent.flush({ ok: true });
    expect(await result).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledWith('old-token');
  });

  it('重送後仍是 401 就回報錯誤，不再換發', async () => {
    const result = firstValueFrom(http.get(API_URL));
    backend.expectOne(API_URL).flush(null, UNAUTHORIZED);
    await settle();
    backend.expectOne(API_URL).flush(null, UNAUTHORIZED);

    await expect(result).rejects.toMatchObject({ status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('換發失敗時導向登入頁', async () => {
    refresh.mockResolvedValue(false);
    const result = firstValueFrom(http.get(API_URL));
    backend.expectOne(API_URL).flush(null, UNAUTHORIZED);

    await expect(result).rejects.toMatchObject({ status: 401 });
    expect(redirectToLogin).toHaveBeenCalledTimes(1);
  });

  it('403 不換發', async () => {
    const result = firstValueFrom(http.post(API_URL, null));
    backend.expectOne(API_URL).flush(null, { status: 403, statusText: 'Forbidden' });

    await expect(result).rejects.toMatchObject({ status: 403 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('送出途中 XSRF token 被其他分頁換掉而收到 403 時，以新的 token 重送一次', async () => {
    const result = firstValueFrom(http.post(API_URL, null));
    xsrfToken = 'new-token';
    backend.expectOne(API_URL).flush(null, { status: 403, statusText: 'Forbidden' });

    const resent = backend.expectOne(API_URL);
    expect(resent.request.headers.get('X-XSRF-TOKEN')).toBe('new-token');
    resent.flush(null, { status: 403, statusText: 'Forbidden' });

    await expect(result).rejects.toMatchObject({ status: 403 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('登入失敗的 401 不換發', async () => {
    const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
    const result = firstValueFrom(http.post(loginUrl, {}));
    backend.expectOne(loginUrl).flush(null, UNAUTHORIZED);

    await expect(result).rejects.toMatchObject({ status: 401 });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('authInterceptor 與 AuthSession', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let finishRefresh: () => void;
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    document.cookie = 'XSRF-TOKEN=old';
    fetchMock.mockReset().mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRefresh = () => {
            document.cookie = 'XSRF-TOKEN=new';
            resolve(new Response(null, { status: 200 }));
          };
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: (_name: string, callback: () => Promise<boolean>) => callback() },
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    document.cookie = 'XSRF-TOKEN=; max-age=0';
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'locks');
  });

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('同時多個 401 只送出一次換發，每個請求都重送', async () => {
    const results = Promise.all([1, 2].map((id) => firstValueFrom(http.get(`${API_URL}/${id}`))));
    [1, 2].forEach((id) => backend.expectOne(`${API_URL}/${id}`).flush(null, UNAUTHORIZED));
    finishRefresh();
    await settle();
    [1, 2].forEach((id) => backend.expectOne(`${API_URL}/${id}`).flush(id));

    expect(await results).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('換發完成後才收到的 401 直接重送，不再換發', async () => {
    const results = Promise.all(
      [1, 2].map((id) => firstValueFrom(http.post(`${API_URL}/${id}`, null))),
    );
    const late = backend.expectOne(`${API_URL}/2`);
    backend.expectOne(`${API_URL}/1`).flush(null, UNAUTHORIZED);
    finishRefresh();
    await settle();
    late.flush(null, UNAUTHORIZED);
    await settle();

    // 再換發一次會讓第一個請求手上的 XSRF token 失效而收到 403
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const id of [1, 2]) {
      const resent = backend.expectOne(`${API_URL}/${id}`);
      expect(resent.request.headers.get('X-XSRF-TOKEN')).toBe('new');
      resent.flush(id);
    }
    expect(await results).toEqual([1, 2]);
  });
});
