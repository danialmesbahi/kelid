import { describe, expect, it } from 'vitest';
import { onlyDecimal, phoneDigits, phoneText } from './Field';

describe('phone field', () => {
  it('keeps 11 digits and adds the missing leading zero', () => {
    expect(phoneDigits('۰۹۱۲۳۴۵۶۷۸۹')).toBe('09123456789');
    expect(phoneDigits('9123456789')).toBe('09123456789');
    expect(phoneDigits('2188776655')).toBe('02188776655');
    expect(phoneDigits('091234567890')).toBe('09123456789');
    expect(phoneDigits('')).toBe('');
  });

  it('turns +98 and 0098 into 09…', () => {
    expect(phoneDigits('+98 912 111 2233')).toBe('09121112233');
    expect(phoneDigits('00989121112233')).toBe('09121112233');
  });

  it('groups mobile and landline numbers the usual way', () => {
    expect(phoneText('09123456789')).toBe('0912 345 6789');
    expect(phoneText('02188776655')).toBe('021 8877 6655');
    expect(phoneText('0912')).toBe('0912');
    expect(phoneText('09123')).toBe('0912 3');
  });
});

describe('decimal field', () => {
  it('accepts Persian digits and every common decimal mark', () => {
    expect(onlyDecimal('۸۵٫۵')).toBe('85.5');
    expect(onlyDecimal('85/5')).toBe('85.5');
    expect(onlyDecimal('85,5')).toBe('85.5');
    expect(onlyDecimal('85.')).toBe('85.');
    expect(onlyDecimal('.5')).toBe('0.5');
  });

  it('keeps one mark, two decimals and drops letters', () => {
    expect(onlyDecimal('85.5.5')).toBe('85.55');
    expect(onlyDecimal('85.567')).toBe('85.56');
    expect(onlyDecimal('۱۲۰ متر')).toBe('120');
    expect(onlyDecimal('1234567')).toBe('123456');
  });
});
