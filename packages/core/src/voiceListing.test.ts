import { describe, expect, it } from 'vitest';
import { KIND_FEATURES } from './format';
import type { PropertyKind } from './model';
import { mergeDrafts, ruleDraft } from './voiceRules';
import { voiceSchema } from './voice';

const draft = (text: string) => ruleDraft('listing', text, ['تجریش', 'نارمک', 'فرمانیه', 'ایران', 'بازار'], 1405);
const kinds: Record<PropertyKind, string> = {
  apartment: 'آپارتمان', villa: 'ویلا', shop: 'مغازه', land: 'زمین', office: 'دفتر کار',
};
const forms: Record<string, [string, string]> = {
  'دوبر': ['دو بره', 'دو بر نیست'],
  'بازسازی‌شده': ['بازسازی شده', 'بازسازی نشده'],
  'نبش': ['نبشه', 'نبش نیست'],
};

describe('spoken listing amenities', () => {
  for (const kind of Object.keys(kinds) as PropertyKind[]) {
    it.each([...KIND_FEATURES[kind]])(kinds[kind] + ' • %s', (feature) => {
      const [yes, no] = forms[feature] ?? [feature + ' داره', feature + ' نداره'];
      expect(draft(kinds[kind] + '، ' + yes)).toMatchObject({ kind, features: [feature] });
      expect(draft(kinds[kind] + '، ' + no).features ?? []).toEqual([]);
    });
  }

  it('binds negation to the coordinated features, even after a positive clause', () => {
    expect(draft('آپارتمان آسانسور داره ولی پارکینگ نه').features).toEqual(['آسانسور']);
    expect(draft('زمین آب داره ولی برق و گاز نداره').features).toEqual(['آب']);
    expect(draft('مغازه ویترین و بالابر داره، برق سه فاز نداره').features).toEqual(['ویترین', 'بالابر']);
    expect(draft('دفتر کار با آبدارخونه، اتاق جلسه و سالن انتظار نداره').features).toEqual(['آبدارخانه']);
    expect(draft('آپارتمان فول امکانات ولی انباری نداره').features).toEqual(['پارکینگ', 'آسانسور']);
  });

  it('recognizes a transcribed pause inside بالابر only in the amenity context', () => {
    expect(draft('مغازه بالا، بر داره').features).toEqual(['بالابر']);
    const t = 'مغازه، ویترین داره، بالا، بر نداره';
    expect(mergeDrafts('listing', { features: ['بالابر'] }, draft(t), t).features).toEqual(['ویترین']);
    expect(draft('مغازه طبقه بالا، بر خیابانه').features).toBeUndefined();
  });

  it('does not confuse an unknown yard size with the built area, or nine with negation', () => {
    const d = draft('ویلا حیاط داره، متراژ حیاط رو نمی‌دونم، شاید چهل متر باشه');
    expect(d.area).toBeUndefined();
    expect(d.propertyDetails?.yardArea).toBeUndefined();
    expect(d.features).toContain('حیاط');
    expect(draft('آپارتمان واحد نه پارکینگ داره').features).toContain('پارکینگ');
  });

  it('keeps decimal measurements and uses the corrected value in the notes', () => {
    expect(voiceSchema('listing')).toMatchObject({ properties: { area: { type: ['number', 'null'] } } });
    expect(draft('آپارتمان هشتاد و پنج متر و نیم، دو خوابه')).toMatchObject({ area: 85.5, bedrooms: 2 });
    expect(draft('آپارتمان ۸۵٫۲۵ متر، طبقه دوم')).toMatchObject({ area: 85.25, floor: 2 });
    const shop = draft('یه مغازه‌ست دهنه‌ش سه متر و نیم، ارتفاع سقف چهار متر و نیمه');
    expect(shop.propertyDetails).toMatchObject({ frontage: 3.5, height: 4.5 });
    expect(shop.area).toBeUndefined();
    const land = draft('زمین مسکونی هزار متری، دو بره، برش ده متر، ببخشید برش دوازده و نیم متر');
    expect(land).toMatchObject({ kind: 'land', area: 1000, propertyDetails: { frontage: 12.5 }, features: ['دوبر'] });
    expect(land.description).not.toContain('۱۰ متر');
    expect(draft('زمین دو بره').propertyDetails).toBeUndefined();
    expect(draft('زمین، دو متر بر').propertyDetails).toEqual({ frontage: 2 });
  });

  it('keeps private visibility separate from private facilities', () => {
    expect(draft('زمین، فایل خصوصیه').private).toBe(true);
    expect(draft('ویلا ورودی خصوصی داره').private).toBeUndefined();
    expect(draft('ویلا حیاط خصوصیه').private).toBeUndefined();
    expect(draft('این فایل خصوصی نیست').private).toBeUndefined();
  });

  it('keeps spoken addresses separate from contact details and generic shop locations', () => {
    const home = draft('آپارتمان تو شهرک غرب، خیابون ایران زمین، کوچه لاله، پلاک بیست و یک، واحد چهار، مالک خانم کریمیه');
    expect(home).toMatchObject({
      street: 'خیابان ایران زمین', neighborhood: 'شهرک غرب', ownerName: 'خانم کریمی',
      address: 'خیابان ایران زمین، کوچه لاله، پلاک ۲۱، واحد ۴',
    });
    expect(draft('یه آپارتمان تو محله نارمکه').neighborhood).toBe('نارمک');
    expect(draft('یه آپارتمان تو محله فرمانیه').neighborhood).toBe('فرمانیه');
    expect(draft('مغازه تو پاساژه').neighborhood).toBeUndefined();
    expect(draft('یه مغازه تو کوچه، فقط سرقفلی').street).toBeUndefined();
    expect(draft('زمین پلاک ثبتی دویست').address).toBeUndefined();
  });

  it('matches everyday speech while preserving distinct measurements', () => {
    const villa = draft('ویلای دوبلکس، زمینش پونصد متره، صد و سی متر بنا، هشتاد متر هم حیاط داره، شهرکی نیست، مستقله');
    expect(villa).toMatchObject({ kind: 'villa', area: 130, propertyDetails: { villaStyle: 'دوبلکس', villaSetting: 'مستقل', plotArea: 500, yardArea: 80 } });
    const office = draft('دفتر کار، سه تا اتاق کار، یه اتاق جلسه داره و آبدارخونه، سرویسش هم ایرانیه هم فرنگی');
    expect(office).toMatchObject({ propertyDetails: { rooms: 3, restroom: 'ایرانی و فرنگی' } });
    expect(office.features).toContain('اتاق جلسه');
    expect(office.features).not.toContain('آشپزخانه');
  });

  it('respects the transcript when combining structured predictions and rules', () => {
    const t = 'ویلا، متراژ حیاط رو مطمئن نیستم شاید شصت متر باشه، پارکینگ و انباری نداره، فایل خصوصیه';
    const merged = mergeDrafts('listing', { area: 60, propertyDetails: { yardArea: 60 }, features: ['پارکینگ', 'انباری'], private: false }, draft(t), t);
    expect(merged).toEqual({ kind: 'villa', private: true });
    const office = 'دفتر کار، صد و پنج و نیم متر، آبدارخونه داره';
    expect(mergeDrafts('listing', { area: 106, features: ['آشپزخانه'] }, draft(office), office))
      .toMatchObject({ kind: 'office', area: 105.5, features: ['آبدارخانه'] });
  });
});
