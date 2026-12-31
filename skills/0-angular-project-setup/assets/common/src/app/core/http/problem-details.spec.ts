import { HttpErrorResponse } from '@angular/common/http';
import { toErrorMessage, toFieldErrors } from './problem-details';

const httpError = (status: number, error: unknown = null) =>
  new HttpErrorResponse({ status, error });

describe('toFieldErrors', () => {
  it('每則訊息一筆，欄位名稱轉成 camelCase', () => {
    const errors = { TaxId: ['甲', '乙'], 'Items[0].Name': ['丙'] };
    expect(toFieldErrors(httpError(400, { errors }))).toEqual([
      { name: 'taxId', message: '甲' },
      { name: 'taxId', message: '乙' },
      { name: 'items[0].name', message: '丙' },
    ]);
  });

  it('不是欄位錯誤時回傳空陣列', () => {
    expect(toFieldErrors(httpError(401, { detail: '帳號或密碼錯誤。' }))).toEqual([]);
    expect(toFieldErrors(new TypeError('Failed to fetch'))).toEqual([]);
  });
});

describe('toErrorMessage', () => {
  it('業務錯誤顯示 detail', () => {
    expect(toErrorMessage(httpError(401, { detail: '帳號或密碼錯誤。' }))).toBe('帳號或密碼錯誤。');
  });

  it('沒有 detail 時逐行列出欄位錯誤', () => {
    const errors = { TaxId: ['甲'], Account: ['乙'] };
    expect(toErrorMessage(httpError(400, { errors }))).toBe('甲\n乙');
  });

  it('伺服器錯誤顯示一般訊息與追蹤碼，不顯示 detail', () => {
    const message = toErrorMessage(httpError(500, { detail: 'internal', traceId: 'T-1' }));
    expect(message).toContain('T-1');
    expect(message).not.toContain('internal');
  });

  it('沒有 body 的 403 顯示權限不足', () => {
    expect(toErrorMessage(httpError(403))).toContain('沒有權限');
  });

  it.each([httpError(0, new ProgressEvent('error')), new TypeError('Failed to fetch')])(
    '斷線時提示確認網路',
    (error) => {
      expect(toErrorMessage(error)).toContain('無法連線');
    },
  );
});
