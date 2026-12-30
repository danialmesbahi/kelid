import { expect, it } from 'vitest';
import { cleanDoc, magPath, magSlug, suggestMagSlug, safeLink, storyHtml } from '../../../packages/core/src/mag';
import { magAccess, magRoles, validRoles } from '../../../packages/core/src/vendorAccess';
import { fillMagazine, type Story } from './mag';

it('uses a stable Persian URL, limits editor markup and escapes pasted content', () => {
  expect(magSlug('  یک خانه  خوب؟ ')).toBe('یک-خانه-خوب');
  expect(safeLink('javascript:alert(1)')).toBeUndefined();
  expect(safeLink('https://account:password@example.org')).toBeUndefined();
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '<script> متن', marks: [{ type: 'bold' }] }] }] };
  const data = cleanDoc(doc, () => '');
  expect(data.words).toBe(2);
  expect(storyHtml(data.doc)).toBe('<p><strong>&lt;script&gt; متن</strong></p>');
  expect(() => cleanDoc({ type: 'doc', content: [{ type: 'script' }] }, () => '')).toThrow();
  expect(() =>
    cleanDoc(
      { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'لینک', marks: [{ type: 'link', attrs: { href: 'data:x' } }] }] }] },
      () => '',
    ),
  ).toThrow();
});
it('preserves color with other formatting and only renders known color tokens', () => {
  const text = (color: unknown) => ({
    type: 'text',
    text: 'محله',
    marks: [{ type: 'bold' }, { type: 'ink', attrs: { color, style: 'display:none' } }],
  });
  const save = (color: unknown) =>
    cleanDoc({ type: 'doc', content: [{ type: 'paragraph', content: [text(color), { type: 'text', text: ' ما' }] }] }, () => '');
  const saved = save('blue');
  expect(saved.words).toBe(2);
  expect(storyHtml(saved.doc)).toBe('<p><span data-ink="blue"><strong>محله</strong></span> ما</p>');
  expect(saved.doc.content?.[0]?.content?.[0]?.marks?.[1]?.attrs).toEqual({ color: 'blue' });
  for (const bad of [null, '__proto__', 'green" style="display:none', 'var(--custom)', 'transparent']) {
    expect(() => save(bad)).toThrow('invalid');
    expect(storyHtml(text(bad))).toBe('<strong>محله</strong>');
  }
});

it('suggests short addresses without rewriting existing Persian or custom slugs', () => {
  expect(suggestMagSlug('  چرا قيمت یک خانه در منطقه ۲ تهران با همسایه فرق دارد؟ ')).toBe('قیمت-خانه-منطقه-2-تهران');
  expect(suggestMagSlug('ثبت صوتی فایل در بوملک، از گفتن تا بازبینی')).toBe('ثبت-صوتی-فایل-بوملک-گفتن');
  expect(suggestMagSlug('۴ نکته برای خريد مِلك')).toBe('4-نکته-خرید-ملک');
  expect(suggestMagSlug('...')).toBe('');
  expect(suggestMagSlug('راهنمای خرید آپارتمان تراس‌دار در شهر تهران').length).toBeLessThanOrEqual(42);
  expect(magSlug('خانه-در-منطقه-۲')).toBe('خانه-در-منطقه-۲');
  expect(magSlug('Neighborhood Check')).toBe('neighborhood-check');
});
it('renders articles in the shared site template with canonical and structured data, without admin details', () => {
  const story: Story = {
    title: 'مطلب </script>',
    slug: 'بازدید-خانه',
    summary: 'یک "خلاصه"',
    seoTitle: 'عنوان گوگل',
    seoDescription: 'معرفی',
    category: 'home',
    cover: '/mag/media/abc/123.webp',
    coverAlt: 'عکس',
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'نمونه' }] }] },
    updatedAt: '2026-02-01T04:05:06Z',
    publishAt: '2026-01-03T10:00:00Z',
    minutes: 1,
  };
  const template =
    '<html><head><!--mag-head--><link rel="canonical" href="https://boomelk.ir/mag/"><meta name="robots" content="index, follow"><!--/mag-head--></head><body><header>سایت</header><!--mag-body--><!--/mag-body--><footer>پایان</footer></body></html>';
  expect(fillMagazine(template, [])).not.toContain('جدیدترین مطلب');
  const list = fillMagazine(template, [story]);
  expect(list).toContain('جدیدترین مطلب');
  expect(list).toContain('fetchpriority="high"');
  expect(list).not.toContain('data-step=');
  expect(list).toContain('href="' + magPath(story.slug) + '"');
  const cards = Array.from({ length: 19 }, (_, i) => ({ ...story, slug: 'post-' + i }));
  const second = fillMagazine(template, cards, undefined, 'edition', 2);
  expect(second).toContain('rel="canonical" href="https://boomelk.ir/mag/?page=2"');
  expect(second).toContain('صفحه ۲</title>');
  expect(second).toContain('href="/mag/" data-page="1"');
  expect(second).toContain('href="/mag/?page=3" data-page="3"');
  expect(second).toContain('aria-current="page">۲</span>');
  expect(second.match(/class="bm-post" data-topic="home">/g)).toHaveLength(9); // Latest article plus eight cards before JS.
  expect(second).toMatch(/data-topic="home">\s*<a href="\/mag\/post-9\/"/);
  expect(second.match(/href="\/mag\/post-0\/"/g)).toHaveLength(1);
  expect(second).not.toContain('bm-controls');
  const html = fillMagazine(template, [], story);
  expect(html).toContain('rel="canonical" href="https://boomelk.ir' + magPath(story.slug) + '"');
  expect(html).toContain('<title>عنوان گوگل | بومگ</title>');
  expect(html).toContain('<p>نمونه</p>');
  expect(html).not.toContain('class="bm-index"');
  expect(html).toContain('href="/mag/?topic=home"');
  const heading = { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'نور <اتاق>', marks: [{ type: 'bold' }] }] };
  const sections = fillMagazine(template, [], {
    ...story,
    content: { type: 'doc', content: [heading, { type: 'heading' }, { ...heading, attrs: { level: 3 } }] },
  });
  expect(sections).not.toContain('class="bm-tools"');
  expect(sections).toContain('<h2 id="section-1"><span><strong>نور &lt;اتاق&gt;</strong></span></h2>');
  expect(sections).toContain('<h3 id="section-2">');
  expect(sections).not.toContain('اندازه متن');
  expect(sections).not.toContain('section-3');
  expect(html).toContain('<header>سایت</header>');
  expect(html).toContain('<footer>پایان</footer>');
  expect(html).not.toContain('مطلب </script>');
  expect(html).toMatch(/class="bm-credits">[^]*?<strong>بومگ<\/strong>/);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1] ?? "null");
  expect(schema['@graph']).toContainEqual(
    expect.objectContaining({ '@type': 'BlogPosting', author: { '@type': 'Organization', name: 'بومگ', url: 'https://boomelk.ir/mag/' } }),
  );
  expect(html).toContain(story.publishAt);
  expect(html).toContain(story.updatedAt);
  expect(html).not.toContain('noindex');
});
it('allows exactly one editorial role alongside office permissions', () => {
  expect(validRoles(['offices', 'magWriter'])).toBe(true);
  expect(validRoles(['magManager'])).toBe(true);
  expect(validRoles(['magWriter', 'magManager'])).toBe(false);
  expect(magRoles).toEqual(['magWriter', 'magManager']);
  expect(magAccess({ roles: ['magWriter'] })).toBe('magWriter');
  expect(magAccess({ roles: ['magManager'] })).toBe('magManager');
  expect(magAccess({ roles: ['all'] })).toBe('magManager');
  expect(magAccess({ roles: ['offices'] })).toBeUndefined();
});

it('renders a scrollable table and local media without embedding external video URLs or caption HTML', () => {
  const id = '87654321-4321-4321-4321-123456789012';
  const name = '12345678-1234-1234-1234-abcdefab1234';
  const cell = (type: string, text: string) => ({ type, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const row = (type: string) => ({ type: 'tableRow', content: [cell(type, 'خانه'), cell(type, '<متن>')] });
  const table = { type: 'table', content: [row('tableHeader'), row('tableCell')] };
  const video = { type: 'video', attrs: { name, src: 'https://example.org/video', title: 'فیلم <b>خانه' } };
  const photo = { type: 'image', attrs: { src: 'test', title: 'عکس <b>خانه' } };
  const article = { type: 'doc', content: [table, video, photo] };
  const html = storyHtml(cleanDoc(article, () => '/mag/media/' + id + '/abcdef.webp', id).doc);
  expect(html).toContain('class="tableWrapper"');
  expect(html).toContain('<th><p>خانه</p></th>');
  expect(html).toContain('<td><p>&lt;متن&gt;</p></td>');
  expect(html).toContain('/mag/video/' + id + '/' + name);
  expect(html).toContain('<figcaption>فیلم &lt;b&gt;خانه</figcaption>');
  expect(html).toContain('<figcaption>عکس &lt;b&gt;خانه</figcaption>');
  expect(html).not.toContain('example.org');
  expect(() => cleanDoc({ type: 'doc', content: [{ type: 'video', attrs: { name: '../x' } }] }, () => '', id)).toThrow();
  expect(() =>
    cleanDoc({ type: 'doc', content: [{ ...table, content: [row('tableHeader'), { type: 'tableRow', content: [cell('tableCell', 'x')] }] }] }, () => '', id),
  ).toThrow();
});
