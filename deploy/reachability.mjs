import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

// فقط HEAD روی صفحهٔ عمومی بوملک. گزارش شبکهٔ عمومی شامل هیچ دادهٔ کاربری نیست.
const target = 'boomelk.ir';
const regionOrder = ['AS', 'EU', 'NA', 'AF', 'SA', 'OC'];
export function countries(probes) {
  const groups = regionOrder.map((c) =>
    [
      ...new Set(
        probes
          .filter((p) => p.location?.continent === c)
          .map((p) => p.location.country)
          .filter((k) => /^[A-Z]{2}$/.test(k)),
      ),
    ].sort(),
  );
  const selected = new Set(probes.some((p) => p.location?.country === 'IR') ? ['IR'] : []);
  while (selected.size < 80 && groups.some((g) => g.length)) {
    for (const g of groups) if (g.length && selected.size < 80) selected.add(g.shift());
  }
  return [...selected];
}
export async function inspectPublic(request = fetch) {
  for (const path of ['/', '/robots.txt', '/sitemap.xml']) {
    const response = await request('https://' + target + path, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    const body = await response.text();
    if (
      response.status !== 200 ||
      /noindex/i.test(response.headers.get('x-robots-tag') ?? '') ||
      (path === '/' && (!body.includes('بوملک') || !body.includes('https://boomelk.ir/') || /<meta[^>]+noindex/i.test(body))) ||
      (path === '/robots.txt' && (!body.includes('Allow: /') || /^Disallow:\s*\//im.test(body))) ||
      (path === '/sitemap.xml' && !body.includes('<loc>https://boomelk.ir/</loc>'))
    )
      throw Error('لندینگ یا راهنمای خزنده‌ها آماده نیست.');
  }
}
export async function measure(request = fetch) {
  await inspectPublic(request);
  async function api(path, job) {
    const r = await request('https://api.globalping.io/v1/' + path, {
      method: job ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'user-agent': 'Boomelk availability check' },
      body: job ? JSON.stringify(job) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw Error('Globalping HTTP ' + r.status);
    return r.json();
  }
  const locations = countries(await api('probes'));
  const rows = new Map(locations.map((c) => [c, 'unavailable']));
  for (let i = 0; i < locations.length; i += 40) {
    const { id } = await api('measurements', {
      type: 'http',
      target,
      locations: locations.slice(i, i + 40).map((country) => ({ country, limit: 1 })),
      measurementOptions: { protocol: 'HTTPS', request: { method: 'HEAD', path: '/' } },
    });
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw Error();
    for (let j = 0; j < 20; j++) {
      await wait(2000);
      const job = await api('measurements/' + id);
      for (const row of job.results ?? []) if (rows.has(row.probe?.country)) rows.set(row.probe.country, row.result?.statusCode ?? 'unavailable');
      if (job.status === 'finished') break;
    }
  }
  return [...rows].map(([country, status]) => ({ country, status }));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv[2] === '--public') {
      const rows = await measure();
      console.table(rows);
      if (rows.length < 80 || rows.some((r) => r.status !== 200)) process.exitCode = 1;
    } else {
      await inspectPublic();
      console.log('دسترسی محلی به صفحات عمومی تأیید شد.');
    }
  } catch (e) {
    console.error('بررسی متوقف شد.', e.cause?.code || e.name);
    process.exitCode = 1;
  }
}
