import { afterEach, expect, it, vi } from 'vitest';
import { setupAnalytics } from './analytics';

const origin = 'https://www.example.org';
const id = 'G-0000000000';
afterEach(() => vi.unstubAllGlobals());

function fixture(path = '/', saved = false) {
  const scripts: { src: string }[] = [];
  const change = new Map<string, () => void>();
  const input = { checked: false, addEventListener: (name: string, fn: () => void) => change.set(name, fn) };
  const target = { dataLayer: [] as IArguments[], addEventListener: vi.fn() };
  const footer = { append: vi.fn() };
  const reload = vi.fn();
  const url = new URL(path, origin);
  vi.stubGlobal('location', Object.assign(url, { reload }));
  vi.stubGlobal('window', target);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', { getItem: () => saved ? 'yes' : null, setItem: vi.fn(), removeItem: vi.fn() });
  vi.stubGlobal('document', {
    querySelector: () => footer,
    createElement: (name: string) => name === 'input' ? input : { append: vi.fn() },
    head: { append: (script: { src: string }) => scripts.push(script) },
    cookie: '',
  });
  return { scripts, target, footer, reload, toggle: (value: boolean) => { input.checked = value; change.get('change')!(); } };
}

it('only loads the public tag after opt-in and disables it when consent is withdrawn', () => {
  const { scripts, toggle, target, reload } = fixture();
  setupAnalytics(id, origin);
  expect(scripts).toHaveLength(0);
  toggle(true);
  expect(scripts).toEqual([expect.objectContaining({ src: 'https://www.googletagmanager.com/gtag/js?id=' + id })]);
  expect(Array.from(target.dataLayer[2]!)).toEqual(['config', id, expect.objectContaining({
    page_location: origin + '/', page_referrer: '', cookie_domain: 'none', allow_google_signals: false,
  })]);
  toggle(false);
  expect(target).toHaveProperty('ga-disable-' + id, true);
  expect(reload).toHaveBeenCalledOnce();
});

it.each(['/pricing?key=example', '/#private', '/admin', 'https://app.example.org/', 'https://admin.example.org/'])(
  'skips non-public locations and parameters even with saved consent: %s', (path) => {
    const { scripts } = fixture(path, true);
    setupAnalytics(id, origin);
    expect(scripts).toHaveLength(0);
  },
);

it('respects browser privacy settings', () => {
  const { scripts, footer } = fixture('/', true);
  vi.stubGlobal('navigator', { globalPrivacyControl: true });
  setupAnalytics(id, origin);
  expect(scripts).toHaveLength(0);
  expect(footer.append).not.toHaveBeenCalled();
});
