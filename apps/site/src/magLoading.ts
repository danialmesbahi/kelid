const delay = 120;
const block = (part = '') => `<span class="skel ${part}"></span>`;

function skeleton(story: boolean) {
  const shell = document.createElement('div');
  shell.className = 'bm wrap bm-loading';
  shell.setAttribute('aria-busy', 'true');
  shell.setAttribute('role', 'status');
  shell.setAttribute('aria-label', story ? 'در حال دریافت مطلب' : 'در حال دریافت مطالب بومگ');

  const intro = `<div class="bm-intro">
    <div class="bm-intro-text">
      ${block('bm-sk-tag')}${block('bm-sk-heading')}${block('bm-sk-heading')}${block()}${block()}${block('bm-sk-action')}
    </div>
    ${block('bm-cover')}
  </div>`;
  if (story) {
    shell.dataset.story = '';
    shell.innerHTML = `<div class="bm-story-nav">${block()}${block()}</div>
      <div class="bm-story">${intro}<div class="bm-prose">${block('bm-sk-heading')}${block().repeat(5)}</div></div>`;
  } else {
    const topic = `<div>${block('bm-sk-art')}${block()}</div>`;
    const card = `<div>${block('bm-picture')}${block('bm-sk-heading')}${block()}${block()}</div>`;
    shell.innerHTML = `<div class="bm-brand">${block('bm-sk-brand')}${block('bm-sk-search')}</div>
      <div class="bm-topics">${topic.repeat(6)}</div>
      <div class="bm-spot">
        ${block('bm-picture')}
        <div class="bm-text">${block('bm-sk-tag')}${block('bm-sk-heading')}${block()}${block('bm-sk-action')}</div>
      </div>
      <div class="bm-list-head">${block('bm-sk-heading')}</div><div class="bm-grid">${card.repeat(3)}</div>`;
  }
  return shell;
}

// Only show a page placeholder on a slow navigation. The server renders direct
// visits with complete HTML. Keep the previous page intact for Back or cancellation.
export function waitForMagazine(main: HTMLElement, story: boolean, signal: AbortSignal) {
  let placeholder: HTMLElement | undefined;
  let scrollY: number;
  const timer = window.setTimeout(() => {
    scrollY = window.scrollY;
    placeholder = skeleton(story);
    main.before(placeholder);
    main.hidden = true;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, delay);
  function finish() {
    clearTimeout(timer);
    signal.removeEventListener('abort', finish);
    if (!placeholder) return;
    main.hidden = false;
    placeholder.remove();
    placeholder = undefined;
    window.scrollTo({ top: scrollY, behavior: 'instant' });
  }
  signal.addEventListener('abort', finish);
  return finish;
}

export function watchCovers(main: HTMLElement, signal: AbortSignal) {
  const timer = window.setTimeout(() => {
    for (const image of main.querySelectorAll<HTMLImageElement>('.bm-picture img, .bm-cover img, .bm-prose img')) {
      if (image.complete) continue;
      image.classList.add('skel');
      function done() {
        image.classList.remove('skel');
        if (!image.className) image.removeAttribute('class');
        image.removeEventListener('load', done);
        image.removeEventListener('error', done);
        signal.removeEventListener('abort', done);
      }
      image.addEventListener('load', done);
      image.addEventListener('error', done);
      signal.addEventListener('abort', done, { once: true });
    }
  }, delay);
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
}
