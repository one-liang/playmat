import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from './index';

describe('table-core', () => {
  it('提供正整數的協定版本', () => {
    expect(Number.isInteger(PROTOCOL_VERSION)).toBe(true);
    expect(PROTOCOL_VERSION).toBeGreaterThan(0);
  });
});
