import { fileURLToPath } from 'node:url';
import releaseConfig from '../../scripts/releaseConfig.cjs';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { pageRoutes } from '../../scripts/pageRoutes.mts';
import { adminPath } from './src/adminRoutes.ts';
import { demoCodeHash, SHARED_CODE, type DemoCodes } from './src/demoCatalog.ts';
import { forSale, DEFAULT_CATALOG, TRIAL_DAYS, type Catalog } from '../../packages/core/src/plans.ts';

// در توسعه، پنل نمایشی سرور پرداخت ندارد. فقط فهرست عمومی را با همان قرارداد GET /plans می‌دهد.
const demoPlans: Plugin = {
  name: 'boomelk-demo-plans',
  configureServer(server) {
    if (server.config.env.VITE_ADMIN_API_URL !== 'demo') return;
    let catalog = DEFAULT_CATALOG;
    let codes: DemoCodes = {};
    server.ws.on('boomelk:plans', (data: Catalog & { codes?: DemoCodes }) => {
      if (Array.isArray(data?.plans) && data.plans.length && Array.isArray(data.terms) && data.terms.length) {
        codes = data.codes ?? {};
        catalog = { plans: data.plans, terms: data.terms };
      }
    });
    server.middlewares.use(async (req, res, next) => {
      const path = req.url?.split('?')[0];
      const verify = path === '/__demo/billing/discount' && req.method === 'POST';
      if (!verify && (path !== '/__demo/plans' || req.method !== 'GET')) return next();
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (verify) {
        try {
          let body = '';
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 1024) break;
          }
          const { plan, code } = JSON.parse(body);
          if (catalog.plans.some((p) => p.id === plan)) {
            const keys = [SHARED_CODE, plan].filter((key) => codes[key] && Date.parse(codes[key].until) > Date.now());
            keys.sort((a, b) => codes[b]!.off - codes[a]!.off || Date.parse(codes[b]!.until) - Date.parse(codes[a]!.until));
            for (const key of keys) {
              const rule = codes[key]!;
              if (rule.hash === await demoCodeHash(key, code)) {
                res.end(JSON.stringify({ discount: rule.off, until: rule.until, shared: key === SHARED_CODE, perPhone: rule.perPhone ?? null, campaign: rule.campaign }));
                return;
              }
            }
          }
        } catch {
          // درخواست نامعتبر هم مثل کد نادرست است.
        }
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'bad_code' }));
        return;
      }
      res.end(JSON.stringify({ ...forSale(catalog), trialDays: TRIAL_DAYS }));
    });
  },
};

// پنل فروشنده جدا از برنامهٔ دفترها ساخته و منتشر می‌شود (نشانی خودش، مثلاً admin.boomelk.example) تا هیچ‌چیزش در برنامهٔ مشتری نباشد.
export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_');
    releaseConfig.client('admin', { ...env, NODE_ENV: process.env.NODE_ENV }, mode);
  }
  return {
    appType: 'mpa' as const,
    plugins: [react(), pageRoutes(adminPath), ...(command === 'serve' ? [demoPlans] : [])],
    base: '/',
    server: { port: 5174, strictPort: true },
    preview: { port: 4174, strictPort: true },
    build: { outDir: 'dist', emptyOutDir: true },
  };
});
