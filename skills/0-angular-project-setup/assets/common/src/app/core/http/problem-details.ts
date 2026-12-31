import { HttpErrorResponse } from '@angular/common/http';

/** 後端所有錯誤的格式（RFC 9457 Problem Details）。errors 的 key 是欄位名稱。 */
export interface ProblemDetails {
  detail?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
}

export interface FieldError {
  /** 與前端 model 相同的 camelCase 路徑，例如 taxId、items[0].name。 */
  name: string;
  message: string;
}

const CONNECTION_ERROR = '無法連線到伺服器，請確認網路後再試一次。';
const UNEXPECTED_ERROR = '系統發生錯誤，請稍後再試。';

/** 不是後端回傳的錯誤（例如斷線）時回傳空物件。 */
export function toProblemDetails(error: unknown): ProblemDetails {
  const body: unknown = error instanceof HttpErrorResponse ? error.error : null;
  return typeof body === 'object' && body !== null ? (body as ProblemDetails) : {};
}

/** 取出欄位錯誤，用來顯示在表單欄位下方。後端的欄位名稱是 PascalCase，在這裡轉成 camelCase。 */
export function toFieldErrors(error: unknown): FieldError[] {
  return Object.entries(toProblemDetails(error).errors ?? {}).flatMap(([key, messages]) => {
    const name = key.replace(/(^|\.)[A-Z]/g, (start) => start.toLowerCase());
    return messages.map((message) => ({ name, message }));
  });
}

/** 轉成可以直接顯示給使用者的訊息。 */
export function toErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse) || error.status === 0) return CONNECTION_ERROR;

  const { detail, traceId } = toProblemDetails(error);
  if (error.status >= 500) {
    return traceId ? `${UNEXPECTED_ERROR}（追蹤碼：${traceId}）` : UNEXPECTED_ERROR;
  }
  if (detail) return detail;
  const fieldErrors = toFieldErrors(error);
  if (fieldErrors.length) return fieldErrors.map((e) => e.message).join('\n');
  if (error.status === 403) return '您沒有權限執行這項操作。';
  return UNEXPECTED_ERROR;
}
