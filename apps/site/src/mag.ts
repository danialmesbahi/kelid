import { watchCovers } from './magLoading';
import { archivePath, archiveTitle, compactSize, desktopSize, pageLinks, pageNumber, pageRange } from './magPages';
import { normalizeForSearch, toFaDigits } from '../../../packages/core/src/persian';

export function mountMagazine(main: HTMLElement, refreshed = false) {
  const active = main.classList.contains('bm');
  document.querySelectorAll('.ftr-mag').forEach((link) => {
    if (active && !main.dataset.story) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (!active) return;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  watchCovers(main, signal);
  if (main.dataset.story) {
    if (!refreshed) void fetch(main.dataset.story + 'view', { method: 'POST', credentials: 'omit', keepalive: true }).catch(() => {});
    const unmountReader = mountReader(main);
    return () => {
      lifetime.abort();
      unmountReader();
    };
  }
  // The search controls stay mounted while the results below them change.
  const form = main.querySelector<HTMLFormElement>('.bm-search')!;
  const input = form.querySelector('input')!;
  const clear = form.querySelector<HTMLButtonElement>('.bm-clear')!;
  const results = main.querySelector<HTMLElement>('#bm-results')!;
  const reset = results.querySelector<HTMLButtonElement>('.bm-reset')!;
  const heading = results.querySelector<HTMLElement>('.bm-list-head')!;
  const grid = results.querySelector<HTMLElement>('.bm-grid')!;
  const pager = results.querySelector<HTMLElement>('.bm-pages')!;
  const compact = matchMedia('(max-width: 980px)');
  const spot = results.querySelector<HTMLElement>('.bm-spot');
  const latest = spot?.querySelector<HTMLElement>('.bm-post');
  const filters = Array.from(main.querySelectorAll<HTMLButtonElement>('[data-filter]'));
  const cards = Array.from(results.querySelectorAll<HTMLElement>('[data-topic]'), (card) => ({
    card,
    keywords: normalizeForSearch(Array.from(card.querySelectorAll('.bm-category,h2,p'), (node) => node.textContent).join(' ')),
  }));

  // The newest post lives above the archive unless it participates in a search.
  const archive = latest ? cards.slice(1) : cards;
  let matching = archive;

  const saved = history.state?.magazine;
  const params = new URL(location.href).searchParams;
  let page = pageNumber(params.get('page'));
  const topic = params.get('topic') ?? saved?.topic;
  let selected = filters.find((b) => b.dataset.filter === topic);
  if (!refreshed) input.value = saved?.query ?? '';
  // WebKit limits history writes. Coalesce keystrokes, but always
  // save the final state before following a link or changing archive pages.
  let pendingSave: number | undefined;
  function cancelSave() {
    clearTimeout(pendingSave);
    pendingSave = undefined;
  }
  function flushSave() {
    if (pendingSave !== undefined) remember();
  }
  window.addEventListener('popstate', cancelSave, { signal });
  window.addEventListener('pagehide', flushSave, { signal });
  signal.addEventListener('abort', cancelSave, { once: true });
  document.addEventListener(
    'click',
    (event) => {
      if (event.target instanceof Element && event.target.closest('a[href]:not([data-page])')) flushSave();
    },
    { signal, capture: true },
  );
  function remember(action: 'push' | 'replace' | 'defer' = 'replace') {
    cancelSave();
    const magazine = { topic: selected?.dataset.filter, query: input.value };
    const url = new URL(location.href);
    if (magazine.topic) url.searchParams.set('topic', magazine.topic);
    else url.searchParams.delete('topic');
    if (page > 1) url.searchParams.set('page', String(page));
    else url.searchParams.delete('page');
    if (action === 'defer' && url.href === location.href) {
      pendingSave = window.setTimeout(flushSave, 200);
    } else if (action === 'push') {
      history.replaceState({ ...history.state, magazine, scrollY: window.scrollY }, '');
      history.pushState({ magazine }, '', url);
    } else history.replaceState({ ...history.state, magazine }, '', url);
  }
  function paginate() {
    const range = pageRange(matching.length, page, compact.matches ? compactSize : desktopSize);
    page = range.page;
    matching.forEach(({ card }, i) => {
      const hide = i < range.start || i >= range.end;
      if (card.hidden !== hide) card.hidden = hide;
    });
    pager.hidden = range.total === 1;
    pager.innerHTML = pageLinks(page, range.total, selected?.dataset.filter, !!input.value.trim());

    // Topic filters and private searches stay on the archive canonical.
    const number = selected || input.value.trim() ? 1 : page;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!;
    const url = new URL(archivePath(number), canonical.href).href;
    if (canonical.href !== url) {
      canonical.href = url;
      document.title = archiveTitle(number);
      document.querySelector<HTMLMetaElement>('meta[property="og:title"]')!.content = document.title;
      document.querySelector<HTMLMetaElement>('meta[property="og:url"]')!.content = url;
    }
  }
  function filter() {
    const terms = input.value.split(/\s+/).map(normalizeForSearch).filter(Boolean);
    const filtered = !!selected || !!terms.length;
    clear.hidden = !input.value;
    for (const button of filters) button.setAttribute('aria-pressed', String(button === selected));
    if (spot && latest && spot.hidden !== filtered) {
      spot.hidden = filtered;
      if (filtered) grid.prepend(latest);
      else {
        latest.hidden = false;
        spot.append(latest);
      }
    }
    matching = filtered
      ? cards.filter(({ card, keywords }) => {
          const keep = (!selected || card.dataset.topic === selected.dataset.filter) && terms.every((term) => keywords.includes(term));
          if (!keep) card.hidden = true;
          return keep;
        })
      : archive;
    paginate();
    const count = filtered ? matching.length : cards.length;
    reset.hidden = !filtered;
    heading.hidden = !filtered && cards.length < 2;
    const label = selected?.getAttribute('aria-label') || 'نتایج جستجو';
    heading.querySelector('h2')!.textContent = filtered ? label + ' (' + toFaDigits(count) + ')' : 'مطالب بیشتر';
    results.querySelector<HTMLElement>('.bm-empty')!.hidden = !!count;
  }
  pager.addEventListener(
    'click',
    (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest<HTMLElement>('[data-page]');
      if (!link) return;
      event.preventDefault();
      const next = pageNumber(link.dataset.page);
      turnPage(pager, grid, next, signal, () => {
        page = next;
        remember('push');
        paginate();
        const title = heading.querySelector('h2')!;
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
        heading.scrollIntoView({ behavior: 'instant' });
      });
    },
    { signal },
  );
  compact.addEventListener(
    'change',
    () => {
      paginate();
      remember();
    },
    { signal },
  );
  function apply() {
    page = 1;
    filter();
    remember('defer');
  }
  input.addEventListener('input', apply, { signal });
  form.addEventListener(
    'submit',
    (e) => {
      e.preventDefault();
      if (!input.value.trim()) {
        input.focus();
        return;
      }
      input.blur();
      results.scrollIntoView({ block: 'start' });
    },
    { signal },
  );
  clear.addEventListener(
    'click',
    () => {
      input.value = '';
      apply();
      input.focus();
    },
    { signal },
  );
  reset.addEventListener('click', () => {
    const focus = selected || form.querySelector<HTMLButtonElement>('.bm-submit')!;
    selected = undefined;
    input.value = '';
    apply();
    focus.focus({ preventScroll: true });
    main.scrollIntoView({ block: 'start' });
  });
  filters.forEach((button) =>
    button.addEventListener(
      'click',
      () => {
        selected = selected === button ? undefined : button;
        apply();
      },
      { signal },
    ),
  );
  filter();
  if (params.has('page') && params.get('page') !== (page > 1 ? String(page) : null)) remember();
  return () => lifetime.abort();
}

// Slide the marker while the old cards leave. Change the layout only after
// that exit so a short last page can't move the control mid-gesture.
function turnPage(pager: HTMLElement, grid: HTMLElement, next: number, signal: AbortSignal, commit: () => void) {
  const current = pager.querySelector<HTMLElement>('[aria-current="page"]')!;
  if (current.classList.contains('bm-from')) return;
  const target = pager.querySelector<HTMLElement>(`.bm-numbers [data-page="${next}"]`)!;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !grid.animate) {
    commit();
    return;
  }
  const travel = target.offsetLeft - current.offsetLeft;
  const direction = Math.sign(travel);
  current.style.setProperty('--travel', travel + 'px');
  current.classList.add('bm-from');
  target.classList.add('bm-to');
  const exit = grid.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${-direction * 14}px)` }], {
    duration: 220,
    easing: 'ease-in',
    fill: 'forwards',
  });
  exit.onfinish = () => {
    exit.cancel();
    // A topic change, a resize or a new publication can supersede this turn.
    if (signal.aborted || !current.isConnected) return;
    commit();
    grid.querySelectorAll<HTMLElement>('.bm-post:not([hidden])').forEach((card, i) => {
      card.animate(
        [
          { opacity: 0, transform: `translate(${direction * 18}px, 8px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 360, delay: i * 26, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
      );
    });
  };
}

function mountReader(main: HTMLElement) {
  const prose = main.querySelector<HTMLElement>('.bm-prose')!;
  const progress = main.querySelector<HTMLElement>('.bm-progress')!;
  const copy = main.querySelector<HTMLButtonElement>('.bm-copy')!;
  copy.hidden = false;
  let timer: number | undefined;
  async function copyLink() {
    const text = location.origin + decodeURI(main.dataset.story!);
    const status = copy.querySelector('span')!;
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'کپی شد';
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        status.textContent = 'کپی لینک';
      }, 2000);
    } catch {
      window.prompt('لینک مطلب را کپی کنید', text);
    }
  }
  copy.addEventListener('click', copyLink);

  let frame = 0;
  function paint() {
    frame = 0;
    const rect = prose.getBoundingClientRect();
    const start = progress.getBoundingClientRect().bottom + 44;
    const ratio = window.scrollY / Math.max(1, window.scrollY + rect.bottom - start);
    progress.style.transform = 'scaleX(' + Math.max(0, Math.min(1, ratio)) + ')';
  }
  function refresh() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  const observer = new ResizeObserver(refresh);
  observer.observe(main);
  window.addEventListener('scroll', refresh, { passive: true });
  window.addEventListener('resize', refresh);
  refresh();
  return () => {
    clearTimeout(timer);
    copy.removeEventListener('click', copyLink);
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('scroll', refresh);
    window.removeEventListener('resize', refresh);
  };
}
