import { describe, expect, it } from 'vitest';
import { phoneDigits, phoneText } from './Field';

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
