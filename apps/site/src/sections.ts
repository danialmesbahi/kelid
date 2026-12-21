import { sectionPath, siteBookmark, sitePath } from './siteRoutes';

// Keep normal anchors for bookmarks, opening new tabs and browsers without JS.
export function linkSections(root: ParentNode) {
  root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
    const id = link.hash.slice(1);
    const path = sectionPath(id);
    if (path && document.getElementById(id)) link.href = path + location.search;
  });
}

const pageTags = [
  'title', 'link[rel="canonical"]', 'meta[name="description"]', 'meta[name="keywords"]', 'meta[name="enamad"]',
  'meta[property^="og:"]', 'script[type="application/ld+json"]', 'link[rel="preload"][as="image"]',
].join(',');

function readPage(doc: Document, path: string) {
  const main = doc.querySelector<HTMLElement>('main#main');
  const canonical = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!main || !canonical || new URL(canonical.href).pathname !== path || main.querySelector('script')) {
    throw new Error('Unexpected landing page');
  }
  return { main, tags: Array.from(doc.head.querySelectorAll(pageTags)) };
}

async function fetchPage(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal, mode: 'same-origin', headers: { Accept: 'text/html' } });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('Page unavailable');
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  return readPage(doc, path);
}

function showTarget(id: string, focus: boolean, smooth: boolean) {
  const target = document.getElementById(id) ?? document.getElementById('main')!;
  if (focus) {
    const element = target === document.body ? document.getElementById('main')! : target;
    element.tabIndex = -1;
    element.focus({ preventScroll: true });
  }
  target.scrollIntoView({ behavior: smooth ? 'auto' : 'instant' });
}

// The shared header, menu, footer and install popover stay mounted. Only the four
// pre-rendered pages linked in the footer are eligible for in-document navigation.
export function setupNavigation(mountHome: () => (() => void) | undefined) {
  const guides = new Set(Array.from(document.querySelectorAll<HTMLAnchorElement>('.ftr a[href^="/guides/"]'), (a) => a.pathname));
  const pagePath = (url: URL) => sitePath.test(url.pathname) ? '/' : url.pathname;
  let current = pagePath(new URL(location.href));
  let page = readPage(document, current);
  const pages = new Map([[current, page]]);
  let pending: AbortController | undefined;
  let unmountHome: (() => void) | undefined;

  function mount() {
    const home = current === '/';
    document.body.classList.toggle('guide', !home);
    document.body.id = home ? 'page' : 'top';
    document.querySelector('.ftr-up')?.setAttribute('href', '#top');
    document.querySelector('.skip')?.setAttribute('href', '#main');
    if (home) {
      linkSections(document);
      unmountHome = mountHome();
    }
  }

  async function navigate(url: URL, fromLink: boolean, skip = false) {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const path = pagePath(url);
    const changed = path !== current;
    const target = skip ? 'main' : path === '/' ? siteBookmark(url) : url.hash.slice(1) || 'top';
    const old = page.main;
    try {
      if (!pages.has(path)) {
        old.setAttribute('aria-busy', 'true');
        const next = await fetchPage(path, controller.signal);
        if (controller.signal.aborted) return;
        pages.set(path, next);
      }
      if (fromLink && url.href !== location.href) {
        history.replaceState({ ...history.state, scrollY: window.scrollY }, '');
        history.pushState(null, '', url);
      }
      if (changed) {
        unmountHome?.();
        unmountHome = undefined;
        old.querySelector('video')?.pause();
        page.tags.forEach((tag) => tag.remove());
        page = pages.get(path)!;
        document.head.append(...page.tags);
        old.replaceWith(page.main);
        current = path;
        mount();
      }
      if (!fromLink && typeof history.state?.scrollY === 'number') {
        window.scrollTo({ top: history.state.scrollY, behavior: 'instant' });
      } else {
        showTarget(target, fromLink, fromLink && !changed);
      }
    } catch {
      // A stale release or failed fetch must not leave the URL and the visible page out of sync.
      if (!controller.signal.aborted) location.assign(url.href);
    } finally {
      if (pending === controller) {
        old.removeAttribute('aria-busy');
        pending = undefined;
      }
    }
  }

  mount();
  history.scrollRestoration = 'manual';
  if (current === '/' && (location.pathname !== '/' || location.hash)) {
    const id = siteBookmark(location);
    history.replaceState(history.state, '', (sectionPath(id) ?? '/') + location.search);
    showTarget(id, false, false);
  }
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || (!sitePath.test(url.pathname) && !guides.has(url.pathname))) return;
    event.preventDefault();
    void navigate(url, true, link.classList.contains('skip'));
  });
  window.addEventListener('popstate', () => void navigate(new URL(location.href), false));
}
