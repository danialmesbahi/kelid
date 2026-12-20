/** Let the browser select and stream one of the existing <source> variants on demand. */
export function setupFilm() {
  const video = document.querySelector<HTMLVideoElement>('.ai-video');
  const button = document.querySelector<HTMLButtonElement>('.ai-pp');
  if (!video || !button) return;

  const mobile = matchMedia('(max-width: 760px)');
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  let manual = matchMedia('(prefers-reduced-motion: reduce)').matches ||
    !!connection?.saveData || /2g/.test(connection?.effectiveType ?? '');
  let visible = 0;

  const updateButton = () => {
    button.setAttribute('aria-pressed', String(video.paused));
    button.setAttribute('aria-label', video.paused ? 'پخش فیلم' : 'توقف فیلم');
  };
  const play = () => { void video.play().catch(updateButton); };
  const sync = () => {
    if (document.hidden || visible < 0.1) video.pause();
    else if (visible >= 0.3 && !manual && video.paused) play();
  };
  const poster = () => { video.poster = mobile.matches ? '/ai/start-m.jpg' : '/ai/start.jpg'; };
  poster();
  mobile.addEventListener('change', () => {
    poster();
    video.load();
    sync();
  });
  video.addEventListener('play', updateButton);
  video.addEventListener('pause', updateButton);
  button.addEventListener('click', () => {
    manual = !video.paused;
    if (manual) video.pause();
    else play();
  });
  document.addEventListener('visibilitychange', sync);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry?.intersectionRatio ?? 0;
      sync();
    }, { threshold: [0, 0.1, 0.3] }).observe(video);
  }
}

export function setupHighlights() {
  const ai = document.querySelector('.ai');
  if (!ai || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  ai.classList.add('ai-js');
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.add('in');
      observer.unobserve(target);
      if (!target.matches('.ai-stats')) continue;
      const start = performance.now();
      const numbers = Array.from(target.querySelectorAll<HTMLElement>('b[data-n]'), (el) => ({ el, value: Number(el.dataset.n) }));
      function count(now: number) {
        const progress = Math.min(1, Math.max(0, (now - start) / 1600));
        for (const { el, value } of numbers) el.textContent = Math.round(value * (1 - (1 - progress) ** 4)).toLocaleString('fa-IR');
        if (progress < 1) requestAnimationFrame(count);
      }
      requestAnimationFrame(count);
    }
  }, { threshold: 0.3 });
  ai.querySelectorAll('.ai-intro, .ai-hl, .ai-stats').forEach((el) => observer.observe(el));
}
