import { TestBed } from '@angular/core/testing';
import { AuthSession } from './auth-session';

const setXsrfCookie = (value: string) => (document.cookie = `XSRF-TOKEN=${value}`);
const clearXsrfCookie = () => (document.cookie = 'XSRF-TOKEN=; max-age=0');

describe('AuthSession', () => {
  let session: AuthSession;
  let whileWaitingForLock: () => void;
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    whileWaitingForLock = () => undefined;
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    // jsdom 沒有 Web Locks；在取得鎖之前先執行「其他分頁」的動作
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: async (_name: string, callback: () => Promise<boolean>) => {
          whileWaitingForLock();
          return callback();
        },
      },
    });
    session = TestBed.inject(AuthSession);
  });

  afterEach(() => {
    clearXsrfCookie();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('以 XSRF cookie 判斷是否可能在登入狀態', () => {
    expect(session.hasSession()).toBe(false);
    setXsrfCookie('abc');
    expect(session.hasSession()).toBe(true);
  });

  it('換發時帶上解碼後的 XSRF token', async () => {
    setXsrfCookie('a%2Bb');

    expect(await session.refresh('a+b')).toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/auth\/refresh$/);
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: { 'X-XSRF-TOKEN': 'a+b' },
    });
  });

  it('後端拒絕換發時回傳 false', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    setXsrfCookie('old');

    expect(await session.refresh('old')).toBe(false);
  });

  it('等待鎖的期間其他分頁已換發，就不再送出請求', async () => {
    setXsrfCookie('old');
    whileWaitingForLock = () => setXsrfCookie('new');

    expect(await session.refresh('old')).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('等待鎖的期間其他分頁已登出，視為未登入', async () => {
    setXsrfCookie('old');
    whileWaitingForLock = clearXsrfCookie;

    expect(await session.refresh('old')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('換發結束後可以再次換發', async () => {
    setXsrfCookie('old');

    await session.refresh('old');
    await session.refresh('old');

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
