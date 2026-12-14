/**
 * خطای سرور بوملک. کدها را خود برنامه‌ها می‌شناسند (وب: ApiErrorCode در apps/web/src/auth/api.ts)؛
 * اینجا فقط رشته است تا همگام‌سازی و گوشی هم همین کلاس را بسازند و instanceof همه‌جا یکی باشد.
 */
export class ApiError<C extends string = string, L = unknown> extends Error {
  constructor(
    readonly code: C,
    readonly retryAfter?: number,
    readonly attemptsLeft?: number,
    readonly limit?: L,
  ) {
    super(code);
  }
}

/**
 * یک درخواست JSON به سرور؛ قطع اینترنت ApiError('offline') و ۴۰۱ ApiError('unauthorized') می‌شود.
 * کد خطای سرور همان‌طور که هست می‌آید؛ کدی که سرور نداد 'server' است.
 */
export async function apiRequest<T>(
  root: string,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: object,
  token?: string,
  timeoutMs = 12_000,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(root + path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('offline');
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    retryAfter?: number;
    attemptsLeft?: number;
    ticket?: string;
    seats?: number;
    devices?: unknown[];
  };
  if (res.ok) return data as T;
  if (res.status === 401) throw new ApiError('unauthorized');
  const code = typeof data.error === 'string' && /^[a-z_]{2,30}$/.test(data.error) ? data.error : 'server';
  const limit =
    code === 'device_limit' && data.ticket && Array.isArray(data.devices)
      ? { ticket: data.ticket, seats: data.seats ?? data.devices.length, devices: data.devices }
      : undefined;
  throw new ApiError(code, data.retryAfter, data.attemptsLeft, limit);
}
