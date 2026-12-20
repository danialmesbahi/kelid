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
