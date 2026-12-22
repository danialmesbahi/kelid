import type { PropertyKind } from './model';
import type { SpokenNumber } from './money';
import { cleanPropertyDetails, type PropertyDetails, type PropertyKey } from './propertyDetails';

// عبارت‌ها روی متن یکسان‌شده با norm اجرا می‌شوند. صفت‌هایی که چند معنی دارند به قرینه نیاز دارند.
type Choice = [PropertyKey, string, RegExp];
const choices: Choice[] = [
  ['condition', 'زمین خالی', /زمین(?:ش)? خالی|زمین بایر|بدون (?:بنا|ساختمان|اعیان)|(?:بنا|ساختمون|اعیانی?) ندار(?:ه|د)|فاقد بنا/],
  ['condition', 'کلنگی', /کلنگی|تخریبی|(?:بنا|ساختمان|ساختمون|ملک) (?:قدیمی و )?قابل تخریب|به درد تخریب می ?خوره|باید (?:کوبیدش|بکوبیش|خرابش کرد)/],
  ['condition', 'بنای قابل استفاده', /(?:بنا(?:ی|ش)?|ساختمان(?:ش)?) قابل (?:استفاده|سکونت)|قابل سکونت/],
  ['condition', 'نیمه‌کاره', /نیمه ?کاره|نیمه ?ساز|ناتمام|نصفه ?کاره/],
  ['boundary', 'داخل بافت', /(?:داخل|در|تو|توی|درون) (?:محدوده )?بافت|داخله بافت/],
  ['boundary', 'خارج بافت', /(?:خارج|بیرون) (?:از )?بافت/],
  ['boundary', 'چسبیده به بافت', /(?:چسبیده|چسب) (?:به )?بافت|لب بافت/],
  ['ownership', 'شش‌دانگ', /(?:شش|شیش|6) ?د[او]نگ/],
  ['ownership', 'مشاع', /مشاعی?/],
  ['ownership', 'اوقافی', /اوقافی?|وقفی/],
  ['ownership', 'تعاونی', /(?:سند|ملک|مالکیت|زمین) تعاونی/],
  ['deed', 'تک‌برگ', /تک ?برگ(?:ی)?|سند(?:ش)? یه برگ/],
  ['deed', 'دفترچه‌ای', /(?:سند(?:ش)? )?دفترچه ?ای|سند(?:ش)? (?:منگوله ?دار|دفترچه)/],
  ['deed', 'قولنامه‌ای', /قول ?نامه(?: ?ای)?|قول ?نامه ?س/],
  ['deed', 'بدون سند', /بدون سند|بی ?سند|فاقد سند|سند ندار(?:ه|د)/],
  ['villaStyle', 'فلت', /فلت|هم ?سطح/],
  ['villaStyle', 'نیم‌پیلوت', /نیم ?پیلوت/],
  ['villaStyle', 'دوبلکس', /دو ?بلکس|دو ?پلکس/],
  ['villaStyle', 'تریبلکس', /تری ?[پب]لکس/],
  ['villaStyle', 'چندطبقه', /چند ?طبقه/],
  ['villaSetting', 'شهرکی', /شهرکی|(?:توی?|داخل) شهرک/],
  ['villaSetting', 'مستقل', /(?:ویلا|خانه|ویلایی|بنا)(?:ی|ش)? (?:کاملا )?مستقل|حیاط دربست|ویلای دربست|مستقله/],
  ['flooring', 'سرامیک', /(?:کف(?:ش|پوش| پوش)? )?سرامیک(?:ی)?/],
  ['flooring', 'سنگ', /کف(?:ش| پوش|پوش)? (?:تمام )?سنگ(?:ی)?|سنگ فرش/],
  ['flooring', 'پارکت', /پارکت(?! لمینت)/],
  ['flooring', 'لمینت', /لمینت|لامینت/],
  ['flooring', 'موزاییک', /موزا[یئ]یک/],
  ['flooring', 'موکت', /موکت/],
  ['heating', 'پکیج', /پکیج|پکیچ/],
  ['heating', 'شوفاژ', /شوفاژ|شوفا[زج]|شوفاژخانه/],
  ['heating', 'بخاری', /بخاری(?: گازی)?/],
  ['heating', 'گرمایش از کف', /گرمایش (?:از |تو(?:ی)? )?کف|گرمای از کف|کف گرمایی/],
  ['cooling', 'کولر آبی', /کولر(?:ش)? [اآ]بی(?:م)?/],
  ['cooling', 'کولر گازی', /کولر(?:ش)? گازی/],
  ['cooling', 'اسپلیت', /(?<!داکت )[اآ]?سپلی[تط]/],
  ['cooling', 'چیلر', /چیلر/],
  ['restroom', 'ایرانی و فرنگی', /(?:سرویس(?: بهداشتی)?|توالت|دستشویی)(?:ش)? (?:(?:هم )?ایرانی(?:ه)? (?:و |هم )?فرنگی|(?:هم )?فرنگی(?:ه)? (?:و |هم )?ایرانی|هر دو مدل)/],
  ['restroom', 'ایرانی', /(?:سرویس(?: بهداشتی)?|توالت|دستشویی)(?:ش)? (?:فقط )?ایرانی(?! (?:و |هم )?فرنگی)/],
  ['restroom', 'فرنگی', /(?:سرویس(?: بهداشتی)?|توالت|دستشویی)(?:ش)? (?:فقط )?فرنگی(?! (?:و |هم )?ایرانی)/],
  ['shopRight', 'مالکیت و سرقفلی', /(?:هم )?مالکیت (?:با |و |هم )?سر ?قفلی|سر ?قفلی (?:با |و |هم )?مالکیت/],
  ['shopRight', 'فقط مالکیت', /فقط مالکیت(?:ش(?:و)?)?(?! و سر)|بدون سر ?قفلی|سر ?قفلی ندار(?:ه|د)/],
  ['shopRight', 'فقط سرقفلی', /فقط سر ?قفلی(?! و مالکیت)|واگذاری سر ?قفلی(?! و مالکیت)/],
  ['shopPosition', 'بر خیابان', /(?:بر|لب|سر) خیابان/],
  ['shopPosition', 'داخل پاساژ', /(?:تو(?:ی)?|داخل|در) (?:پاساژ|مجتمع تجاری)|پاساژی/],
  ['shopPosition', 'بازار', /(?:تو(?:ی)?|داخل|در) بازار/],
  ['shopPosition', 'داخل کوچه', /(?:تو(?:ی)?|داخل|در) کوچه/],
  ['officeType', 'سند اداری', /سند(?:ش)? اداری|اداری با سند(?! مسکونی)/],
  ['officeType', 'موقعیت اداری', /موقعیت(?:ش)? اداری|موقعیت اداری با سند مسکونی/],
];

const uses: Array<[string, RegExp]> = [
  ['مسکونی', /مسکونی(?! (?:و )?تجاری)/], ['تجاری', /تجاری(?! (?:و )?مسکونی)/],
  ['اداری', /اداری/], ['صنعتی', /صنعتی/], ['کشاورزی', /کشاورزی|زراعی|مزروعی/],
  ['باغ', /باغی?/], ['مختلط', /مختلط|تجاری (?:و )?مسکونی|مسکونی (?:و )?تجاری/],
];
for (const [value, pattern] of uses) {
  choices.push(['landUse', value, new RegExp('(?:کاربری(?:ش| اش)?|زمین(?:ی|ش)?|کاربری زمین(?:ش)?)[: ]+(?:برای )?(?:' + pattern.source + ')')]);
}
for (const direction of ['شمالی جنوبی', 'شرقی غربی', 'شمالی', 'جنوبی', 'شرقی', 'غربی']) {
  const pair = direction.split(' ');
  const name = pair.length === 2 ? pair.join(' (?:و )?') : direction + '(?! (?:و )?(?:جنوبی|غربی))';
  choices.push(['direction', direction, new RegExp('(?:ملک|واحد|ساختمان|ساختمون|آپارتمان|زمین|بنا|ویلا|جهت(?: ملک)?|خانه)(?:ش| ی|ش هم)? (?:رو به )?' + name)]);
}
for (const [value, pattern] of [['داکت اسپلیت', 'داکت ?ا?سپلی[تط]'], ['فن‌کویل', 'فن ?کو[یئ]ل']] as const) {
  choices.push(['heating', value, new RegExp('(?:گرمایش|گرمایشش|گرمایش و سرمایش|سرمایش و گرمایش) ' + pattern)]);
  choices.push(['cooling', value, new RegExp('(?<!گرمایش )(?<!گرمایشش )' + pattern + '|سرمایش و گرمایش ' + pattern)]);
}

const terms = choices.map(([key, value, pattern]) => ({
  key, value, re: new RegExp('(?:^|[\\s،,؛.:])(?:' + pattern.source + ')(?:ه|هست|هستش|س|یه|ست)?(?=$|[\\s،,؛.!؟])', 'g'),
}));

// برچسب می‌تواند قبل یا بعد عدد بیاید. «کوچه هشت» به تنهایی شماره کوچه است.
const metric: Array<[PropertyKey, RegExp, RegExp]> = [
  ['unitsPerFloor', /(?:هر طبقه(?:ش)?|طبقه ?ای|توی? هر طبقه|تعداد واحد در (?:هر )?طبقه)$/, /^(?:تا ?)?واحد(?:ی)? (?:تو|توی|در) هر طبقه/],
  ['rooms', /(?:تعداد )?اتاق(?:ای| های)? (?:کار|اداری)$/, /^(?:تا ?)?(?:اتاق|اطاق)(?! خواب)/],
  ['permittedFloors', /(?:تعداد طبقات مجاز|طبقات مجاز|جواز(?: ساخت)?|پروانه(?: ساخت)?|تراکم|مجوز(?: ساخت)?)$/, /^طبقه (?:مجاز|جواز|مجوز|پروانه|تراکم|می ?دن)/],
  ['frontage', /(?:طول بر|عرض دهنه|بر ملک|بر زمین|دهنه|دهانه|دهن|بر)$/, /^(?:بر|دهانه|دهنه)(?! خیابان)/],
  ['passage', /(?:عرض )?(?:گذر|معبر|کوچه|خیابان)$/, /^(?:عرض (?:گذر|کوچه|معبر)|گذر|معبر)/],
  ['height', /(?:ارتفاع(?: سقف| مغازه)?|بلندی سقف|سقف)$/, /^(?:ارتفاع|بلندی)(?: سقف)?/],
  ['mezzanine', /(?:مساحت )?نیم ?طبقه$|بالکن تجاری$/, /^نیم ?طبقه/],
  ['yardArea', /(?:مساحت |متراژ )?(?:حیاط|حیات)$/, /^حیاط/],
  ['plotArea', /(?:مساحت |متراژ )?(?:زمین|عرصه)$/, /^(?:زمین|عرصه)/],
];

const measures = metric.map(([key, before, after]) => ({
  key, before: new RegExp('(?:^| )(?:' + before.source + ')'),
  after: new RegExp('(?:' + after.source + ')(?:ش|ه|شون|یه)?(?=$|[ ،,؛.])'),
}));

const denied = /^(?:(?:هم|اصلا|هنوز|دیگه|فعلا) )?(?:نیست|نیس|ندار[هدنم]|نمی ?خوام|نمی ?دونم|نشد|نمی ?باشد|نباشه|نبوده|نیستن|یا|شاید|احتمالا)(?:[ ،,؛.]|$)/;
const unsure = /(?:^| )(?:شاید|احتمالا|بدون|فاقد|نه|یا|به جای|کاش|می ?خوام|همسایه|بغلی|کناری|روبرویی)$/;
const correction = /(?:^|[ ،,؛])(?:اصلاح می ?کنم|ببخشید|منظورم|اشتباه گفتم|یعنی|نه)(?: |$)/;

// مدل می‌تواند عبارت تازه‌ای را بفهمد، ولی باید در متن نشانه‌ای از همان موضوع باشد.
const cues: Record<PropertyKey, RegExp> = {
  condition: /کلنگ|تخریب|کوبید|خراب|نیمه|بنا|خالی|اعیان|سکونت|ساخت/,
  landUse: /کاربری|زراع|کشت|کشاورز|باغ|صنعتی|مسکونی|تجاری|اداری/,
  boundary: /بافت|محدوده طرح|طرح هادی/,
  ownership: /مالکیت|دانگ|دونگ|مشاع|وقف|اوقاف|تعاونی/,
  deed: /سند|برگ|قول ?نامه|منگوله|مبایعه/,
  direction: /شمال|جنوب|شرق|غرب/,
  villaStyle: /پلکس|بلکس|طبقه|پیلوت|فلت|هم ?کف|هم ?سطح/,
  villaSetting: /شهرک|مستقل|دربست|اختصاصی/,
  flooring: /کف|سنگ|سرامیک|پارکت|لمین|موکت|موزا/,
  heating: /گرما|گرم کن|بخاری|پکی|شوفا|رادیاتور|فن ?کو/,
  cooling: /سرما|خنک|کولر|اسپ|سپلیت|چیلر|فن ?کو/,
  restroom: /سرویس|توالت|دستشویی|بهداشتی/,
  shopRight: /مالکیت|سر ?قفلی|حق کسب/,
  shopPosition: /پاساژ|بازار|خیابان|کوچه|مجتمع تجاری/,
  officeType: /سند|موقعیت اداری|کاربری اداری/,
  plotArea: /زمین|عرصه|قطعه/,
  yardArea: /حیاط|حیات/,
  unitsPerFloor: /هر طبقه|طبقه ?ای|واحد در طبقه/,
  rooms: /اتاق|اطاق/,
  permittedFloors: /مجاز|جواز|مجوز|تراکم|پروانه/,
  frontage: /(?:^| )بر(?: |ش)|دهن|دهان/,
  passage: /معبر|گذر|عرض کوچه|عرض خیابان/,
  height: /ارتفاع|بلندی|سقف/,
  mezzanine: /نیم ?طبقه|بالکن تجاری/,
};

export function hasDetailCue(key: PropertyKey, text: string) {
  return cues[key].test(text);
}

const uncertainty = /(?:^|[\s،,؛])(?:شاید|احتمالا|مطمئن نیستم|نمی ?دونم)(?: [^ ،,؛.]+){0,3}$/;

export function uncertainNumber(text: string, n: SpokenNumber): boolean {
  return uncertainty.test(text.slice(Math.max(0, n.start - 48), n.start).trimEnd());
}

// «حیاطش» پیش از یک عدد به همان عدد مربوط است، حتی اگر بلافاصله بعد از متراژ دیگری بیاید.
function beforeMeasure(text: string): string {
  return text.trim().replace(/[: ]+$/, '').replace(/(?:ش هم|ش میشه| اش|ش حدود| حدود| برابر با| به طول| به عرض|ش)$/, '');
}

export function spokenDetails(t: string, nums: SpokenNumber[], kind?: PropertyKind) {
  const candidates = new Map<PropertyKey, { at: number; end: number; value: string | number }[]>();
  const mentioned = new Set<PropertyKey>();
  const used = new Set<SpokenNumber>();
  const add = (key: PropertyKey, value: string | number, at: number, end: number) => {
    mentioned.add(key);
    const left = t.slice(Math.max(0, at - 36), at).trim();
    const right = t.slice(end, end + 35).trim();
    if ((key === 'flooring' && /(?:نما|دیوار|آشپزخانه|حمام|سرویس)(?:ش)?$/.test(left))
      || uncertainty.test(left)
      || unsure.test(left) || denied.test(right) || /(?:همسایه|بغلی|کناری)(?: [^ ،,]+){0,2}$/.test(left)) return;
    const list = candidates.get(key) ?? [];
    list.push({ at, end, value });
    candidates.set(key, list);
  };
  for (const { key, value, re } of terms) {
    for (const m of t.matchAll(re)) add(key, value, m.index, m.index + m[0].length);
  }
  let consumedThrough = 0;
  for (const [index, n] of nums.entries()) {
    if (n.money) continue;
    const left = beforeMeasure(t.slice(Math.max(consumedThrough, n.start - 48), n.start));
    const right = t.slice(n.end, n.end + 50).trim();
    const meter = /^متر(?:ی|مربع| مربع)?(?:ه|هست|ی)?(?=$|[ ،,؛.])/.exec(right);
    const unitEnd = meter ? t.indexOf(meter[0], n.end) + meter[0].length : n.end;
    const tail = right.slice(meter?.[0].length ?? 0).trim().replace(/^هم (?=حیاط|زمین|عرصه|زیربنا|بنا)/, '');
    const next = nums[index + 1];
    // در «زمینش سیصد متره زیربنا صد متر» هم مثل «سیصد متر» کل واحد را کنار بگذار.
    const between = next ? beforeMeasure(t.slice(unitEnd, next.start)) : '';
    // «۳۰۰ متر زمین ۱۲۰ متر بنا» در برابر «زمین ۳۰۰ متر زیربنا ۱۲۰ متر».
    const nextHasLabel = !!next && /^\s*متر(?:ی|مربع| مربع)? (?:بنا|زیربنا|حیاط|زمین|عرصه|دهنه|بر|ارتفاع|گذر)(?=$|[ ،,؛.])/.test(t.slice(next.end));
    for (const { key, before, after } of measures) {
      if (key === 'plotArea' && kind !== 'villa' && (kind || !/ویلا|عرصه|حیاط/.test(t))) continue;
      if (key === 'rooms' && kind !== 'office' && !/^اتاق کار/.test(right)) continue;
      if (key === 'unitsPerFloor' && !/^(?:تا ?)?واحد/.test(right) && !/تعداد واحد/.test(left)) continue;
      if (key === 'passage' && /(?:کوچه|خیابان)$/.test(left) && !meter && !/عرض (?:کوچه|خیابان)$/.test(left)) continue;
      const preceding = before.test(left);
      if (!preceding && (!after.test(tail) || (next && before.test(between) && !nextHasLabel))) continue;
      if (key === 'frontage' && /^(?:خیابان|بلوار|میدان)(?: |$)/.test(tail)) continue;
      if (key === 'passage' && /^متری (?:اول|دوم|سوم|چهارم|پنجم)/.test(right)) continue;
      if (key === 'permittedFloors' && !/^طبقه/.test(right) && !/طبقات مجاز$/.test(left)) continue;
      if (key === 'mezzanine' && !meter && !/مساحت/.test(left)) continue;
      if (key === 'rooms' && /^(?:تا )?(?:اتاق|اطاق) (?:خواب|جلسه|جلسات|کنفرانس|انتظار)/.test(right)) continue;
      if (key === 'frontage' && !meter && !preceding && n.value === 2 && /^بر(?:ه|ی)?(?=$|[ ،,؛.])/.test(tail)) continue;
      if (preceding && /^(?:بنا|زیربنا|مفید)(?: |$)/.test(tail) && !/^(?:بنا|زیربنا)$/.test(between)) continue;
      if (/^(?:خواب|سال|طبقه|واحد|اتاق)/.test(right) && !['unitsPerFloor', 'rooms', 'permittedFloors'].includes(key)) continue;
      if (key === 'plotArea' && /^(?:حیاط|بر)(?:$| )/.test(tail) && !next) continue;
      if (key === 'frontage' && /(?:برابر|خبر|معبر|قبر|ساعت|طبقه)$/.test(left)) continue;
      mentioned.add(key);
      used.add(n);
      const label = preceding ? '' : after.exec(tail)?.[0] ?? '';
      const end = label ? t.indexOf(label, unitEnd) + label.length : unitEnd;
      consumedThrough = end;
      const count = /^(?:تا ?)?(?:واحد|اتاق|اطاق)/.test(tail);
      const uncertain = !count && /^(?:تا|الی|یا)(?: |$)/.test(tail);
      if (uncertain && next && /^(?:تا|الی|یا)$/.test(between)) used.add(next);
      if (!uncertain && !/(?:^| )(تا|الی|یا)$/.test(left)) add(key, n.value, n.start, end);
      break;
    }
  }
  const details: PropertyDetails = {};
  for (const [key, hits] of candidates) {
    hits.sort((a, b) => a.at - b.at);
    let previous = hits[0]!;
    let value: string | number | undefined = previous.value;
    for (const hit of hits.slice(1)) {
      if (correction.test(t.slice(previous.end, hit.at))) value = hit.value;
      else if (hit.value !== value) value = undefined;
      previous = hit;
    }
    if (value !== undefined) details[key] = value;
  }
  return { details: cleanPropertyDetails(details, kind), used, mentioned };
}
