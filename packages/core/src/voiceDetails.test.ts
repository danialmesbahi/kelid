import { describe, expect, it } from 'vitest';
import { mergeDrafts, ruleDraft } from './voiceRules';
import { cleanVoiceDraft, voiceSchema } from './voice';
import { PROPERTY_FIELDS, fillDetailInputs, propertyDraftChips } from './propertyDetails';

const listing = (text: string) => ruleDraft('listing', text, [], 1405);
describe('property-specific speech', () => {
  it('covers all form keys in the strict schema and filters invalid keys and wrong kinds', () => {
    expect(voiceSchema('listing')).toMatchObject({ properties: { propertyDetails: { additionalProperties: false, required: Object.keys(PROPERTY_FIELDS) } } });
    expect(voiceSchema('client')).not.toHaveProperty('properties.propertyDetails');
    expect(cleanVoiceDraft('listing', { kind: 'shop', propertyDetails: { rooms: 3, height: 3.5, bad: true, frontage: -2, deed: 'حدس' } }))
      .toEqual({ kind: 'shop', propertyDetails: { height: 3.5 } });
    expect(fillDetailInputs({ heating: 'پکیج' }, 'office', { cooling: 'چیلر', rooms: 2, frontage: 3 })).toEqual({ heating: 'پکیج', cooling: 'چیلر', rooms: '2' });
    expect(propertyDraftChips({ height: 3.5 })).toEqual(['ارتفاع سقف ۳٫۵ متر']);
  });

  it('separates plot, yard and built area in different orders', () => {
    for (const text of [
      'ویلای دوبلکس شهرکی، زمینش سیصد متر، زیربنا صد و بیست متر، حیاطش هشتاد متر',
      'ویلا شهرکی دوپلکس ۳۰۰ متر زمین ۱۲۰ متر بنا ۸۰ متر حیاط',
      'ویلا دوبلکس شهرکی عرصه ۳۰۰ متر زیربنا ۱۲۰ متر حیاط ۸۰ متر',
    ]) {
      expect(listing(text), text).toMatchObject({ kind: 'villa', area: 120, propertyDetails: { plotArea: 300, yardArea: 80, villaStyle: 'دوبلکس', villaSetting: 'شهرکی' } });
    }
    expect(listing('ویلا دویست متر زمین')).not.toHaveProperty('area');
  });

  it('separates consecutive spoken measurements when punctuation is missing', () => {
    const villa = listing('یه ویلای دوبلکس زمینش سیصد متره زیربنا یکصد و بیست متر، حیاطش هشتاد متره پارکینگ و انباری داره.');
    expect(villa).toMatchObject({ kind: 'villa', area: 120, propertyDetails: { plotArea: 300, yardArea: 80, villaStyle: 'دوبلکس' } });
    expect(listing('ویلا حیاطش ۵۰ متره زیربنا ۱۴۰ متره')).toMatchObject({ area: 140, propertyDetails: { yardArea: 50 } });
    expect(listing('ویلا زمینش سیصد متره زیربناش صد و بیست متره حیاطش هشتاد متره'))
      .toMatchObject({ area: 120, propertyDetails: { plotArea: 300, yardArea: 80 } });
  });

  it('keeps the half in spoken shop dimensions even when the speaker omits metres', () => {
    const shop = listing('مغازه تو پاساژه چهل متره، دهنه چهار متره، سقفش سه و نیمه ویترین و برق سه فاز داره، بالا، بر نداره');
    expect(shop).toMatchObject({ kind: 'shop', area: 40, propertyDetails: { frontage: 4, height: 3.5, shopPosition: 'داخل پاساژ' } });
    expect(shop.features).toEqual(['ویترین', 'برق سه‌فاز']);
    expect(listing('مغازه، دهنه ۴ و نیمه.').propertyDetails).toEqual({ frontage: 4.5 });
    expect(listing('زمین با جواز سه طبقه و نیمه‌کاره').propertyDetails).toMatchObject({ permittedFloors: 3, condition: 'نیمه‌کاره' });
  });

  it('distinguishes permit and dimensions from floor and land area', () => {
    const d = listing('زمین کلنگی سیصد متر، کاربریش مسکونیه، تو بافته، شیش دانگ، برش دوازده و نیم متر، عرض گذر هشت متر، جواز چهار طبقه');
    expect(d).toMatchObject({ kind: 'land', area: 300, propertyDetails: { condition: 'کلنگی', landUse: 'مسکونی', boundary: 'داخل بافت', ownership: 'شش‌دانگ', frontage: 12.5, passage: 8, permittedFloors: 4 } });
    expect(d.floorsTotal).toBeUndefined();
    expect(listing('زمین با کاربری تجاری، معبر شش متر، ده متر بر').propertyDetails).toEqual({ landUse: 'تجاری', passage: 6, frontage: 10 });
  });

  it('understands amenities, unit count and direction', () => {
    const d = listing('آپارتمان، هر طبقه دو تا واحد، ملک شمالی جنوبیه، سند تک برگ، کفش پارکته، گرمایش از کف، داکت اسپلیت، سرویس ایرانی و فرنگی');
    expect(d.propertyDetails).toEqual({ unitsPerFloor: 2, direction: 'شمالی جنوبی', deed: 'تک‌برگ', flooring: 'پارکت', heating: 'گرمایش از کف', cooling: 'داکت اسپلیت', restroom: 'ایرانی و فرنگی' });
    expect(d.floor).toBeUndefined();
    expect(d.unit).toBeUndefined();
  });

  it('distinguishes a shop mezzanine and an office room from the main area and bedrooms', () => {
    const shop = listing('مغازه تو پاساژ، فقط سرقفلی، دهنه چهار متر، ارتفاع سقف سه و نیم متر، نیم طبقه بیست متر');
    expect(shop.propertyDetails).toEqual({ shopPosition: 'داخل پاساژ', shopRight: 'فقط سرقفلی', height: 3.5, frontage: 4, mezzanine: 20 });
    expect(shop.area).toBeUndefined();
    expect(shop.floor).toBeUndefined();
    const office = listing('دفتر کار با سند اداری، سه تا اتاق کار، هر طبقه چهار واحد');
    expect(office.propertyDetails).toEqual({ officeType: 'سند اداری', rooms: 3, unitsPerFloor: 4 });
    expect(office.bedrooms).toBeUndefined();
  });

  it('does not fill negated, disputed, unrelated or guessed measurements', () => {
    const t = 'آپارتمان، پکیج نداره، کف پارکت یا سرامیک، کولر گازی نیست، خیابون شمالی، سند تک برگ نیست';
    expect(listing(t).propertyDetails).toBeUndefined();
    expect(mergeDrafts('listing', { propertyDetails: { heating: 'پکیج', unitsPerFloor: 20, flooring: 'سرامیک', deed: 'تک‌برگ' } }, listing(t), t).propertyDetails).toBeUndefined();
    expect(listing('مغازه، دهنه سه متر، دهنه چهار متر').propertyDetails).toBeUndefined();
    expect(listing('مغازه، دهنه سه متر، ببخشید دهنه چهار متر').propertyDetails).toEqual({ frontage: 4 });
    expect(listing('مغازه، دهنه سه تا چهار متر').propertyDetails).toBeUndefined();
    expect(listing('مغازه، دهنه سه تا چهار متر').area).toBeUndefined();
    expect(listing('ویلا، شاید حیاط سی متر باشه، پکیج هم نداره').propertyDetails).toBeUndefined();
    const villa = 'ویلا، ۳۰۰ متر زمین، ۱۲۰ متر بنا';
    expect(mergeDrafts('listing', { area: 300, propertyDetails: { deed: 'تک‌برگ', yardArea: 120 } }, listing(villa), villa))
      .toMatchObject({ area: 120, propertyDetails: { plotArea: 300 } });
    expect(mergeDrafts('listing', { propertyDetails: { deed: 'تک‌برگ', yardArea: 120 } }, listing(villa), villa).propertyDetails)
      .toEqual({ plotArea: 300 });
    expect(listing('زمین روبرویی کلنگی، این زمین خالیه').propertyDetails).toEqual({ condition: 'زمین خالی' });
  });

  it.each(['خدا', 'خداست', 'مالک خدا', 'مالِک: خُدا', 'خداوند متعال', 'خدا است'])('ignores %s in owner data', (ownerName) => {
    expect(cleanVoiceDraft('listing', { ownerName })).toEqual({});
    expect(listing('آپارتمان فروشی، مالک ' + ownerName).ownerName).toBeUndefined();
  });
  it.each(['آقای خدایی', 'خدادادی', 'خداوردی'])('keeps actual family name %s', (ownerName) => {
    expect(cleanVoiceDraft('listing', { ownerName }).ownerName).toBe(ownerName);
  });
});
