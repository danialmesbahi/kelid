import type { SqlDriver, SqlParams, SqlStatement } from '@kelid/core';
import type { UpdateBridge } from '../updates';

interface DesktopBridge {
  platform: 'desktop';
  db: {
    all(sql: string, params?: SqlParams): Promise<unknown[]>;
    transaction(statements: SqlStatement[]): Promise<void>;
    execScript(sql: string): Promise<void>;
  };
  /** نشست ورود، رمزشده با DPAPI ویندوز. */
  session?: {
    get(): Promise<string | null>;
    set(value: string): Promise<void>;
    clear(): Promise<void>;
  };
  /** به‌روزرسانی خودکار برنامهٔ ویندوز. */
  updates?: UpdateBridge;
}

declare global {
  interface Window {
    kelid?: DesktopBridge;
  }
}

export interface OpenedDriver {
  driver: SqlDriver;
  /** آیا داده بعد از بستن برنامه می‌ماند؟ */
  persistent: boolean;
  where: 'desktop' | 'browser' | 'memory' | 'locked';
}

/** ویندوز: دیتابیس رمزگذاری‌شده در پروسهٔ اصلی Electron، از طریق پل امن. */
function desktopDriver(bridge: DesktopBridge): SqlDriver {
  return {
    all: async <T>(sql: string, params?: SqlParams) => (await bridge.db.all(sql, params)) as T[],
    transaction: (st) => bridge.db.transaction(st),
    execScript: (sql) => bridge.db.execScript(sql),
  };
}

/** وب و گوشی: SQLite WASM در Worker. */
async function workerDriver(requirePersistent: boolean): Promise<OpenedDriver> {
  const worker = new Worker(new URL('./sqlite.worker.ts', import.meta.url), { type: 'module' });
  let seq = 0;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    worker.terminate();
    for (const p of pending.values()) p.reject(new Error('دریافت اطلاعات متوقف شد'));
    pending.clear();
    opening = null;
  };
  worker.onerror = stop;
  worker.onmessageerror = stop;
  worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data.result);
    else p.reject(new Error(e.data.error));
  };
  const call = (msg: Record<string, unknown>) =>
    new Promise<unknown>((resolve, reject) => {
      if (stopped) return reject(new Error('دریافت اطلاعات متوقف شد'));
      const id = ++seq;
      pending.set(id, { resolve, reject });
      try {
        worker.postMessage({ ...msg, id });
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });

  // در توسعه، با هر ذخیرهٔ کد Worker قبلی بسته می‌شود تا دیتابیس قفل نماند.
  import.meta.hot?.dispose(stop);

  const info = (await call({ op: 'init' }).catch((error) => {
    stop();
    throw error;
  })) as { persistent: boolean; reason: string };
  // پس از قطع ارتباط فقط درخواست‌های تازه به همان حافظهٔ ماندگار می‌روند؛ ثبت قبلی تکرار نمی‌شود.
  if (requirePersistent && !info.persistent) {
    stop();
    throw new Error('حافظه ماندگار در دسترس نیست');
  }
  const reconnect = async () => {
    if (!info.persistent) throw new Error('حافظه موقت در دسترس نیست');
    return (await openDriver(true)).driver;
  };
  const driver: SqlDriver = {
    all: async <T>(sql: string, params?: SqlParams) => stopped ? (await reconnect()).all<T>(sql, params) : (await call({ op: 'all', sql, params })) as T[],
    transaction: async (statements) => {
      if (stopped) return (await reconnect()).transaction(statements);
      await call({ op: 'tx', statements });
    },
    execScript: async (sql) => {
      if (stopped) return (await reconnect()).execScript(sql);
      await call({ op: 'exec', sql });
    },
  };
  return { driver, persistent: info.persistent, where: info.persistent ? 'browser' : info.reason === 'locked' ? 'locked' : 'memory' };
}

let opening: Promise<OpenedDriver> | null = null;

/** دیتابیس در هر صفحه فقط یک بار باز می‌شود (حتی اگر React دوبار mount کند). */
export function openDriver(requirePersistent = false): Promise<OpenedDriver> {
  if (!opening) {
    opening = window.kelid?.platform === 'desktop'
      ? Promise.resolve({ driver: desktopDriver(window.kelid), persistent: true, where: 'desktop' as const })
      : workerDriver(requirePersistent).catch((error) => {
          opening = null;
          throw error;
        });
  }
  return opening;
}
