import type { Catalog } from '../../../packages/core/src/plans';
import { toFaDigits } from '../../../packages/core/src/persian';
import { sectionPath } from '../src/siteRoutes';
import { androidDownload } from './android';
import type { Guide } from './guides';
import { guideContent, guideHead } from './guide';
import { homeContent, platformScript } from './home';
import { installGuide, navigationScript, siteFooter, siteHeader } from './navigation';
import { notFoundContent, notFoundHead } from './notFound';
import { heroPreload, jsonLd, type SiteConfig } from './render';
import { pageMeta } from './seo';

export type SiteCatalog = Catalog & { trialDays: number };
export type SitePage = 'home' | '404' | Guide;
export interface SiteProps {
  cfg: SiteConfig;
  catalog: SiteCatalog;
  trial: string;
  android: ReturnType<typeof androidDownload>;
  link: (id: string) => string;
  backToTop: string;
}

// Every route renders the same components from source before Vite processes its assets.
export function renderPage(shell: string, page: SitePage, cfg: SiteConfig, catalog: SiteCatalog, indexable: boolean, apk: boolean) {
  const props: SiteProps = {
    cfg, catalog, trial: toFaDigits(catalog.trialDays), android: androidDownload(cfg.app, apk),
    link: (id) => page === 'home' ? '#' + id : sectionPath(id) ?? '/',
    backToTop: page === '404' ? '/' : '#top',
  };
  const head = page === 'home'
    ? [heroPreload(), pageMeta(cfg.site, indexable), jsonLd(cfg, catalog, props.trial), platformScript].join('\n')
    : page === '404' ? notFoundHead : guideHead(page, cfg.site, indexable) + '\n' + platformScript;

  const slots: Record<string, string> = {
    head,
    skip: page === '404' ? '' : '<a class="skip" href="#main">رفتن به محتوای اصلی</a>',
    header: siteHeader(props),
    content: page === 'home' ? homeContent(props) : page === '404' ? notFoundContent() : guideContent(page),
    footer: siteFooter(props),
    controls: page === '404' ? '' : [installGuide(cfg), navigationScript, '<script type="module" src="/src/live.ts"></script>'].join('\n'),
  };
  return shell
    .replace('{{pageClass}}', page === 'home' ? 'landing' : page === '404' ? 'not-found' : 'landing guide')
    .replace('{{pageId}}', typeof page === 'object' ? 'top' : 'page')
    .replace(/<!--@(\w+)-->/g, (_, key: string) => {
      if (!(key in slots)) throw new Error('Unknown site slot ' + key);
      return slots[key]!;
    });
}
