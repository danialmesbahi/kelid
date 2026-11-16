import { describe, expect, it } from 'vitest';
import { frameRatio } from './frame';

describe('frameRatio', () => {
  it('follows the cover photo inside the 4:5 to 16:9 range', () => {
    expect(frameRatio({ width: 1600, height: 1200 })).toBeCloseTo(4 / 3);
    expect(frameRatio({ width: 1080, height: 1080 })).toBe(1);
  });

  it('clamps very wide and very tall photos', () => {
    expect(frameRatio({ width: 4000, height: 1000 })).toBeCloseTo(16 / 9);
    expect(frameRatio({ width: 1000, height: 3000 })).toBeCloseTo(4 / 5);
  });

  it('falls back to 4:3 when the size is unknown', () => {
    expect(frameRatio(undefined)).toBeCloseTo(4 / 3);
    expect(frameRatio({ width: 0, height: 0 })).toBeCloseTo(4 / 3);
  });
});
