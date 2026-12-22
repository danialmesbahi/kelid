import { dealLabel, formatPlaque, formatToman, listingFacts, listingTitle, toFaDigits, type KelidStore, type Listing } from '@kelid/core';
import { coverArtUrl, logoSrc } from '@kelid/ui';

/** کارت تصویری فایل برای مشتری: عکس کاور، مشخصات اصلی و نشان بوملک. همیشه با رنگ‌های روشن، هر پوسته‌ای که برنامه داشته باشد. */
export type ShareImage = { jpeg: Blob; png: Blob; url: string; name: string };

const W = 1080;
const PAD = 48;
const FONT = "'Vazirmatn', system-ui, sans-serif";

type Tokens = Record<'paper' | 'sunk' | 'line' | 'ink' | 'ink2' | 'mute' | 'faint' | 'deal' | 'pri-tint' | 'pri-text' | 'deep', string>;

/** رنگ‌ها از توکن‌های پوستهٔ روشن خوانده می‌شوند (یک `.app` موقت و بی‌dark)، نه رنگ دست‌نوشته. */
function readTokens(l: Listing): Tokens {
  const probe = document.createElement('div');
  probe.className = 'app';
  probe.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;visibility:hidden';
  document.body.append(probe);
  const cs = getComputedStyle(probe);
  const v = (n: string) => cs.getPropertyValue(`--${n}`).trim();
  const t: Tokens = {
    paper: v('paper'),
    sunk: v('sunk'),
    line: v('line'),
    ink: v('ink'),
    ink2: v('ink2'),
    mute: v('mute'),
    faint: v('faint'),
    deal: v(l.deal === 'sale' ? 'sale' : l.deal === 'rent' ? 'rent' : 'full'),
    'pri-tint': v('pri-tint'),
    'pri-text': v('pri-text'),
    deep: v('deep'),
  };
  probe.remove();
  return t;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  await img.decode();
  return img;
}

/** نشان SVG اندازهٔ ذاتی ندارد و بعضی مرورگرها آن را روی بوم نمی‌کشند؛ اندازه به خودش داده می‌شود. */
async function loadLogo(): Promise<HTMLImageElement | undefined> {
  try {
    const svg = await (await fetch(logoSrc)).text();
    const sized = svg.replace('<svg ', '<svg width="256" height="256" ');
    const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
    try {
      return await loadImage(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return undefined;
  }
}

/** عکس کاور: عکس اول فایل (برای ویدیو بندانگشتی‌اش)، وگرنه عکس پیش‌فرض نوع ملک. */
async function loadCover(store: KelidStore, l: Listing): Promise<CanvasImageSource | undefined> {
  try {
    const first = (await store.listPhotos(l.id)).sort((a, b) => a.ord - b.ord)[0];
    if (first) {
      const video = first.mime.startsWith('video/');
      const full = video ? undefined : await store.getPhoto(first.id);
      const bytes = full?.bytes ?? first.thumb;
      const mime = full?.mime ?? (video ? 'image/webp' : first.mime);
      return await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
    }
  } catch {
    /* می‌رویم سراغ عکس پیش‌فرض */
  }
  const art = coverArtUrl(l.kind);
  return art ? loadImage(art).catch(() => undefined) : undefined;
}

function font(ctx: CanvasRenderingContext2D, size: number, weight = 400) {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

/** متن بلند با «…» کوتاه می‌شود تا از کادر بیرون نزند. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const iw = (img as { width: number }).width;
  const ih = (img as { height: number }).height;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

export async function renderShareImage(store: KelidStore, l: Listing, office: string, officeCity: string): Promise<ShareImage> {
  await Promise.all([400, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px Vazirmatn`).catch(() => undefined)));
  const [cover, logo] = await Promise.all([loadCover(store, l), loadLogo()]);
  const t = readTokens(l);

  // خانهٔ «—» روی کارت مشتری فقط جای خالی است
  const facts = listingFacts(l).filter(([, v]) => v !== '—');
  const right = W - PAD;
  const inner = W - PAD * 2;
  const photoH = 700;

  // ارتفاع کارت به محتوا بستگی دارد (امکانات یا نام دفتر ممکن است نباشند)
  const featuresH = l.features.length ? 84 : 0;
  const rowH = 132;
  const rows = Math.ceil(facts.length / 4);
  const columns = Math.ceil(facts.length / rows);
  const H = PAD + photoH + 538 + featuresH + (rows - 1) * rowH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = t.paper;
  ctx.fillRect(0, 0, W, H);

  // ── عکس کاور با گوشهٔ گرد
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(PAD, PAD, inner, photoH, 36);
  ctx.clip();
  ctx.fillStyle = t.sunk;
  ctx.fillRect(PAD, PAD, inner, photoH);
  if (cover) drawCover(ctx, cover, PAD, PAD, inner, photoH);
  // سایهٔ نرم پایین عکس تا نشان بوملک روی هر عکسی خوانا بماند
  const g = ctx.createLinearGradient(0, PAD + photoH - 220, 0, PAD + photoH);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(PAD, PAD + photoH - 220, inner, 220);
  ctx.restore();

  // ── پلاک و نوع معامله، بالا راست عکس (رنگ پلاک تنها رمز رنگی برنامه است)
  font(ctx, 34, 800);
  const plq = formatPlaque(l.plaque);
  const plqW = Math.max(96, ctx.measureText(plq).width + 40);
  const top = PAD + 32;
  ctx.fillStyle = t.deal;
  ctx.beginPath();
  ctx.roundRect(right - 32 - plqW, top, plqW, 64, 16);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(plq, right - 32 - plqW / 2, top + 45);

  font(ctx, 30, 700);
  const deal = dealLabel[l.deal];
  const dealW = ctx.measureText(deal).width + 44;
  const dealX = right - 32 - plqW - 12 - dealW;
  ctx.fillStyle = t.paper;
  ctx.beginPath();
  ctx.roundRect(dealX, top, dealW, 64, 32);
  ctx.fill();
  ctx.fillStyle = t.deal;
  ctx.fillText(deal, dealX + dealW / 2, top + 43);

  // ── واترمارک بوملک، پایین چپ عکس
  const wmY = PAD + photoH - 36;
  ctx.globalAlpha = 0.95;
  if (logo) ctx.drawImage(logo, PAD + 32, wmY - 64, 64, 64);
  font(ctx, 36, 800);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 12;
  ctx.fillText('بوملک', PAD + 32 + (logo ? 80 : 0), wmY - 18);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.globalAlpha = 1;

  // ── تیتر و محل
  let y = PAD + photoH + 84;
  ctx.textAlign = 'right';
  font(ctx, 58, 800);
  ctx.fillStyle = t.ink;
  ctx.fillText(fit(ctx, listingTitle(l), inner), right, y);

  y += 58;
  font(ctx, 32, 500);
  ctx.fillStyle = t.mute;
  const city = (l.city ?? officeCity).trim();
  const place = [l.neighborhood, l.street, city && city !== officeCity.trim() ? city : ''].map((x) => x.trim()).filter(Boolean).join('، ');
  ctx.fillText(fit(ctx, place, inner), right, y);

  // ── قیمت: درشت به رنگ پلاک؛ خط دوم کنارش
  y += 92;
  font(ctx, 60, 800);
  ctx.fillStyle = t.deal;
  const head = l.deal === 'sale' ? formatToman(l.price.total ?? 0) : l.deal === 'rent' ? `ودیعه ${formatToman(l.price.deposit ?? 0)}` : `رهن ${formatToman(l.price.deposit ?? 0)}`;
  ctx.fillText(head, right, y);
  const headW = ctx.measureText(head).width;
  font(ctx, 30, 600);
  ctx.fillStyle = t.ink2;
  ctx.fillText('تومان', right - headW - 14, y);
  const second = [
    l.deal === 'sale' && l.price.total && l.area ? `متری ${formatToman(Math.round(l.price.total / l.area))}` : l.deal === 'rent' ? `اجاره ${formatToman(l.price.monthlyRent ?? 0)}` : '',
    l.negotiable ? 'قابل مذاکره' : '',
  ].filter(Boolean).join(' · ');
  if (second) {
    font(ctx, 30, 500);
    ctx.fillStyle = t.mute;
    ctx.textAlign = 'left';
    ctx.fillText(second, PAD, y);
    ctx.textAlign = 'right';
  }

  // ── مشخصات در خانه‌های کنار هم، مثل جدول «مشخصات» صفحهٔ فایل
  y += 40;
  const boxH = rows * rowH;
  ctx.fillStyle = t.sunk;
  ctx.beginPath();
  ctx.roundRect(PAD, y, inner, boxH, 26);
  ctx.fill();
  facts.forEach(([k, v], i) => {
    const row = Math.floor(i / columns);
    const col = i % columns;
    const top = y + row * rowH;
    const colW = inner / Math.min(columns, facts.length - row * columns);
    const cx = right - colW * (col + 0.5);
    ctx.textAlign = 'center';
    font(ctx, 26, 500);
    ctx.fillStyle = t.mute;
    ctx.fillText(k, cx, top + 50, colW - 24);
    font(ctx, 36, 800);
    ctx.fillStyle = t.ink;
    ctx.fillText(v, cx, top + 100, colW - 24);
    ctx.fillStyle = t.line;
    if (col > 0) ctx.fillRect(right - colW * col - 1, top + 28, 2, rowH - 56);
    else if (row > 0) ctx.fillRect(PAD + 28, top - 1, inner - 56, 2);
  });
  y += boxH;

  // ── امکانات: تراشه‌ها در یک ردیف؛ آنچه جا نشد «+n» می‌شود
  if (l.features.length) {
    y += 24;
    font(ctx, 28, 600);
    let x = right;
    const chipH = 60;
    for (let i = 0; i < l.features.length; i++) {
      const f = l.features[i]!;
      const w = ctx.measureText(f).width + 40;
      const restW = i < l.features.length - 1 ? 96 : 0;
      if (x - w - restW < PAD) {
        const more = `+${toFaDigits(l.features.length - i)}`;
        const mw = ctx.measureText(more).width + 40;
        ctx.fillStyle = t.sunk;
        ctx.beginPath();
        ctx.roundRect(x - mw, y, mw, chipH, 30);
        ctx.fill();
        ctx.fillStyle = t.mute;
        ctx.textAlign = 'center';
        ctx.fillText(more, x - mw / 2, y + 40);
        break;
      }
      ctx.fillStyle = t['pri-tint'];
      ctx.beginPath();
      ctx.roundRect(x - w, y, w, chipH, 30);
      ctx.fill();
      ctx.fillStyle = t['pri-text'];
      ctx.textAlign = 'center';
      ctx.fillText(f, x - w / 2, y + 40);
      x -= w + 12;
    }
    y += chipH;
  }

  // ── پایین کارت: نام دفتر راست، نشان کوچک بوملک چپ
  y += 34;
  ctx.fillStyle = t.line;
  ctx.fillRect(PAD, y, inner, 2);
  const fy = y + 58;
  ctx.textAlign = 'right';
  font(ctx, 30, 700);
  ctx.fillStyle = t.ink2;
  ctx.fillText(fit(ctx, office.trim() || `کد فایل ${plq}`, inner - 260), right, fy);
  ctx.textAlign = 'left';
  font(ctx, 26, 600);
  ctx.fillStyle = t.faint;
  if (logo) ctx.drawImage(logo, PAD, fy - 34, 40, 40);
  ctx.fillText('بوملک', PAD + (logo ? 52 : 0), fy - 4);

  const out = (type: string, q?: number) => new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, q));
  const [jpeg, png] = await Promise.all([out('image/jpeg', 0.9), out('image/png')]);
  return { jpeg, png, url: URL.createObjectURL(jpeg), name: `boomelk-${l.plaque ?? 'file'}.jpg` };
}
