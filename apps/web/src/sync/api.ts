import { applyServerChange, type EntityState, type IncomingEntity, type PhotoBlob } from '@kelid/core';
import { httpSyncApi, type LiveEvents, type SyncApi } from '@kelid/core/client';
import { API_URL } from '../auth/api';

// پیاده‌سازی واقعی در packages/core/src/client/syncApi.ts است تا اپ گوشی هم همان را داشته باشد.
export { httpSyncApi, type LiveEvents, type PhotoPart, type PullPage, type SyncApi } from '@kelid/core/client';

/** سرور خیالی پیش‌نمایش: همان ادغام سرور واقعی، در حافظهٔ همین صفحه. */
export function demoSyncApi(office = 'test'): SyncApi {
  type DemoRow = { kind: IncomingEntity['kind']; id: string; state: EntityState; version: number };
  // داده‌های سرور خیالی با تازه کردن صفحه نمی‌پرند؛ وگرنه ویرایش بعدی، فایل را تازه می‌دید و پلاکش را عوض می‌کرد.
  const KEY = `kelid.demo.sync.${office}`;
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null') as { rows: DemoRow[]; version: number } | null;
    } catch {
      return null;
    }
  })();
  const rows = new Map<string, DemoRow>((saved?.rows ?? []).map((r) => [`${r.kind}:${r.id}`, r]));
  let version = saved?.version ?? 0;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ rows: [...rows.values()], version }));
    } catch {
      /* جای localStorage پر است؛ پیش‌نمایش در حافظه ادامه می‌دهد */
    }
  };
  const photos = new Map<string, PhotoBlob>();
  const live = new Set<LiveEvents>();
  return {
    listen(_t, on, signal) {
      live.add(on);
      on.open();
      return new Promise((done) => signal.addEventListener('abort', () => done(void live.delete(on))));
    },
    async uploadPhoto(_t, p) {
      await new Promise((r) => setTimeout(r, 120));
      if (!photos.has(p.id)) photos.set(p.id, { ...p });
    },
    async downloadPhoto(_t, id, part) {
      await new Promise((r) => setTimeout(r, 120));
      const p = photos.get(id);
      return p ? { mime: p.mime, bytes: part === 'full' ? p.bytes : p.thumb } : null;
    },
    async push(_t, changes) {
      await new Promise((r) => setTimeout(r, 300));
      for (const c of changes) {
        const key = `${c.kind}:${c.id}`;
        const taken = new Set([...rows.values()].map((r) => r.state.fields.plaque).filter((p): p is number => typeof p === 'number'));
        const { state, changed } = applyServerChange(rows.get(key)?.state, c, (p) => (p !== null && !taken.has(p) ? p : Math.max(0, ...taken) + 1));
        if (changed) rows.set(key, { kind: c.kind, id: c.id, state, version: ++version });
      }
      save();
      for (const l of live) l.change();
      return { hlc: null };
    },
    async pull(_t, cursor, limit) {
      await new Promise((r) => setTimeout(r, 150));
      const list = [...rows.values()].filter((r) => r.version > Number(cursor)).sort((a, b) => a.version - b.version).slice(0, limit);
      return { entities: list.map((r) => ({ kind: r.kind, id: r.id, fields: r.state.fields })), cursor: String(list.at(-1)?.version ?? cursor), more: list.length === limit, hlc: null };
    },
  };
}

// در پیش‌نمایش هم داده و عکس‌های دو دفتر نباید از یک سرور ساختگی مشترک خوانده شوند.
const demos = new Map<string, SyncApi>();

export function syncApiFromEnv(office: string): SyncApi | null {
  if (!API_URL) return null;
  if (import.meta.env.DEV && API_URL === 'demo') {
    const api = demos.get(office) ?? demoSyncApi(office);
    demos.set(office, api);
    return api;
  }
  return httpSyncApi(API_URL);
}
