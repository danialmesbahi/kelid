import { toEnDigits } from './persian';

export const topics = {
  market: 'بازار مسکن',
  law: 'حقوق ملکی',
  home: 'خرید، فروش و اجاره',
  agents: 'آموزش مشاوران',
  design: 'معماری و دکوراسیون',
  boomelk: 'آموزش بوملک',
};
export type Topic = keyof typeof topics;

// Named colors keep the editor, reader and saved document independent of the current theme.
export const magInks = {
  green: 'سبز',
  teal: 'فیروزه‌ای',
  blue: 'آبی',
  purple: 'بنفش',
  pink: 'صورتی',
  red: 'قرمز',
  orange: 'نارنجی',
  gold: 'طلایی',
} as const;
export type MagInk = keyof typeof magInks;
export function isMagInk(value: unknown): value is MagInk {
  return typeof value === 'string' && Object.hasOwn(magInks, value);
}

export interface MagNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: MagNode[];
}
export interface MagInput {
  title: string;
  summary: string;
  slug: string;
  category: Topic;
  cover: string;
  coverAlt: string;
  content: MagNode;
  seoTitle: string;
  seoDescription: string;
}
export interface MagPost extends MagInput {
  id: string;
  authorId: string;
  author: string;
  revision: string;
  createdAt: string;
  updatedAt: string;
  publishAt: string | null;
  minutes: number;
  views: number;
}
export type MagRow = Omit<MagPost, 'content'>;
export const magPageSize = 10;
export type MagStage = 'all' | 'live' | 'draft' | 'scheduled';
export type MagSort = 'newest' | 'oldest' | 'views';
export interface MagQuery {
  page: number;
  sort: MagSort;
  status: MagStage;
  q: string;
}
export interface MagPage {
  page: number;
  items: (Pick<MagRow, 'id' | 'authorId' | 'author' | 'slug' | 'title' | 'category' | 'cover' | 'updatedAt' | 'publishAt' | 'views'> & {
    stage: Exclude<MagStage, 'all'>;
  })[];
  counts: Record<MagStage, number>;
  totalViews: number;
}
export type MagCard = Pick<MagRow, 'title' | 'summary' | 'slug' | 'category' | 'cover' | 'coverAlt' | 'publishAt' | 'minutes'>;
export interface MagSave extends MagInput {
  thumbnail?: string;
  id?: string;
  revision?: string;
  action: 'draft' | 'publish' | 'schedule' | 'update';
  schedule?: string;
  rename?: boolean;
}
export const magPath = (slug: string) => '/mag/' + encodeURIComponent(slug) + '/';
export const magSlug = (s: string) =>
  s
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-z0-9آ-غف-ی۰-۹]+/gu, '-')
    .slice(0, 78)
    .replace(/^-+|-+$/g, '');
// Short suggestions are only used when the editor has not chosen an address.
// Keep magSlug stable for published URLs and hand-written slugs.
const filler = new Set('از که را در با و به تا برای چطور چگونه چرا آیا چه کنیم کنید قبل بعد یک های ها می است این آن'.split(' '));
export function suggestMagSlug(title: string) {
  const clean = toEnDigits(title.normalize('NFKC'))
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ً-ٰٟـ]/g, '');
  const words = magSlug(clean).split('-').filter(Boolean);
  const keywords = words.filter((w) => !filler.has(w));
  const parts: string[] = [];
  for (const word of keywords.length ? keywords : words) {
    if (parts.length && (parts.length === 5 || [...parts, word].join('-').length > 42)) break;
    parts.push(word);
  }
  return parts.join('-').slice(0, 42);
}
export const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
export function safeLink(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2000 || !/^https?:\/\//i.test(raw)) return;
  try {
    const url = new URL(raw);
    if (!url.username && !url.password) return url.href;
  } catch {
    return;
  }
}
export function magazineTime(iso: string, time = false) {
  return new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(time ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  }).format(new Date(iso));
}

export const magVideoLimit = 40 * 1024 * 1024;
export const mediaId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const caption = (s: unknown) => (typeof s === 'string' ? s.slice(0, 180) : '');
export function videoNames(doc: MagNode) {
  const names = new Set<string>();
  function visit(node: MagNode) {
    if (node.type === 'video' && typeof node.attrs?.name === 'string') names.add(node.attrs.name);
    node.content?.forEach(visit);
  }
  visit(doc);
  return names;
}
// Neither pasted markup nor arbitrary editor attributes become HTML. Use the same
// restricted document for the editor, the preview and the publicly rendered story.
export function cleanDoc(raw: unknown, image: (src: string) => string, postId?: string) {
  let left = 4000,
    words = 0;
  function walk(value: unknown, depth: number, allowed: string[]): MagNode {
    const n = value as MagNode;
    if (!n?.type || !allowed.includes(n.type) || --left < 0 || depth > 12) throw Error('invalid');
    const type = n.type;
    if (type === 'text') {
      if (typeof n.text !== 'string' || !n.text || n.text.length > 240000) throw Error('invalid');
      if (n.marks != null && (!Array.isArray(n.marks) || n.marks.length > 6)) throw Error('invalid');
      words += n.text.trim().split(/\s+/).filter(Boolean).length;
      const marks = (n.marks ?? []).map((mark) => {
        if (mark.type === 'ink') {
          const color = mark.attrs?.color;
          if (!isMagInk(color)) throw Error('invalid');
          return { type: 'ink', attrs: { color } };
        }
        if (mark.type === 'link') {
          const href = safeLink(mark.attrs?.href);
          if (!href) throw Error('invalid');
          return { type: 'link', attrs: { href } };
        }
        if (!['bold', 'italic', 'underline', 'strike'].includes(mark.type)) throw Error('invalid');
        return { type: mark.type };
      });
      if (new Set(marks.map((mark) => mark.type)).size !== marks.length) throw Error('invalid');
      return { type, text: n.text, marks };
    }
    if (type === 'image') {
      const { src, alt, title } = n.attrs ?? {};
      if (typeof src !== 'string') throw Error('invalid');
      return { type, attrs: { src: image(src), alt: caption(alt), title: caption(title) } };
    }
    if (type === 'video') {
      const { name, title } = n.attrs ?? {};
      if (typeof name !== 'string' || !mediaId.test(name)) throw Error('bad_file');
      return { type, attrs: { name, title: caption(title), src: postId ? '/mag/video/' + postId + '/' + name : '' } };
    }
    if (type === 'table' || type === 'tableRow' || type === 'tableHeader' || type === 'tableCell') {
      const allowedChildren =
        type === 'table'
          ? ['tableRow']
          : type === 'tableRow'
            ? ['tableHeader', 'tableCell']
            : ['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList'];
      const content = (n.content ?? []).map((child) => walk(child, depth + 1, allowedChildren));
      if (!content.length) throw Error('invalid');
      if (type === 'tableRow' && content.length > 24) throw Error('too_big');
      if (type === 'table' && content.some((row) => row.content?.length !== content[0]!.content?.length)) throw Error('invalid');
      if ((type === 'tableHeader' || type === 'tableCell') && ((n.attrs?.colspan ?? 1) !== 1 || (n.attrs?.rowspan ?? 1) !== 1)) throw Error('invalid');
      return { type, content };
    }
    if (type === 'hardBreak' || type === 'horizontalRule') return { type };
    const children =
      type === 'paragraph' || type === 'heading'
        ? ['text', 'hardBreak']
        : type === 'orderedList' || type === 'bulletList'
          ? ['listItem']
          : ['paragraph', 'heading', 'blockquote', 'orderedList', 'bulletList', 'horizontalRule', 'image', 'video', 'table'];
    const content = (n.content ?? []).map((c) => walk(c, depth + 1, children));
    if (!content.length && !['paragraph', 'heading'].includes(type)) throw Error('invalid');
    if (type === 'listItem' && content[0]?.type !== 'paragraph') throw Error('invalid');
    return type === 'heading' ? { type, attrs: { level: n.attrs?.level === 3 ? 3 : 2 }, content } : { type, content };
  }
  const doc = walk(raw, 0, ['doc']);
  return { doc, words, minutes: Math.max(1, Math.ceil(words / 190)) };
}

const blocks: Record<string, string> = {
  tableRow: 'tr',
  tableHeader: 'th',
  tableCell: 'td',
  paragraph: 'p',
  bulletList: 'ul',
  orderedList: 'ol',
  listItem: 'li',
  blockquote: 'blockquote',
};
const inline: Record<string, string> = { bold: 'strong', italic: 'em', underline: 'u', strike: 's' };
function figure(media: string, title: unknown) {
  const text = caption(title);
  return '<figure>' + media + (text ? '<figcaption>' + esc(text) + '</figcaption>' : '') + '</figure>';
}
export function storyHtml(n: MagNode, headingId?: (node: MagNode) => string | undefined): string {
  const type = n.type ?? '';
  if (type === 'text') {
    return (n.marks ?? []).reduce(
      (text, m) => {
        if (m.type === 'ink' && isMagInk(m.attrs?.color)) return `<span data-ink="${m.attrs.color}">${text}</span>`;
        const href = m.type === 'link' && safeLink(m.attrs?.href);
        if (href) return `<a href="${esc(href)}" rel="noopener noreferrer">${text}</a>`;
        const tag = Object.hasOwn(inline, m.type) && inline[m.type];
        return tag ? `<${tag}>${text}</${tag}>` : text;
      },
      esc(n.text ?? ''),
    );
  }
  if (type === 'hardBreak') return '<br>';
  if (type === 'horizontalRule') return '<hr>';
  if (type === 'image') {
    const src = String(n.attrs?.src ?? '');
    if (!/^\/mag\/media\/[\da-f-]+\/[\da-f]+\.webp$/.test(src) && !/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(src)) return '';
    return figure(`<img loading="lazy" src="${esc(src)}" alt="${esc(String(n.attrs?.alt ?? ''))}">`, n.attrs?.title);
  }
  if (type === 'video') {
    const src = String(n.attrs?.src ?? '');
    if (!/^\/mag\/video\/[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(src) && !/^blob:https?:\/\/[\w.:-]+\/[a-f0-9-]{36}$/i.test(src)) return '';
    return figure(
      `<video controls playsinline preload="metadata" src="${esc(src)}" aria-label="${esc(caption(n.attrs?.title) || 'ویدیوی مطلب')}"></video>`,
      n.attrs?.title,
    );
  }
  const id = type === 'heading' && headingId?.(n);
  const body = (n.content ?? []).map((child) => storyHtml(child, headingId)).join('');
  if (type === 'table') return '<div class="tableWrapper" tabindex="0" role="region" aria-label="جدول مطلب"><table><tbody>' + body + '</tbody></table></div>';
  const tag = type === 'heading' ? (n.attrs?.level === 3 ? 'h3' : 'h2') : Object.hasOwn(blocks, type) && blocks[type];
  return tag ? `<${tag}${id ? ` id="${esc(id)}"` : ''}>${id ? `<span>${body}</span>` : body}</${tag}>` : body;
}
