import { describe, expect, it } from 'vitest';
import { NORMAL_MAPS, getWorldNumber, isExtraOperation } from './index';

describe('Normal Maps catalog (Worlds 1-7)', () => {
  it('covers all 36 normal maps across Worlds 1 to 7', () => {
    expect(NORMAL_MAPS).toHaveLength(36);
    expect(getWorldNumber('1-1')).toBe(1);
    expect(getWorldNumber('7-5')).toBe(7);
  });

  it('correctly identifies Extra Operation maps', () => {
    expect(isExtraOperation('1-5')).toBe(true);
    expect(isExtraOperation('1-6')).toBe(true);
    expect(isExtraOperation('5-5')).toBe(true);
    expect(isExtraOperation('2-4')).toBe(false);
  });
});
