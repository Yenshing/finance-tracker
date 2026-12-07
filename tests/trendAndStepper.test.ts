import { describe, expect, it } from 'vitest';
import { seriesChange } from '../src/lib/seriesChange';
import { stepQuantity } from '../src/lib/stepQuantity';

describe('seriesChange', () => {
  it('uses the first and last values, skipping gaps', () => {
    const rows = [{ v: undefined }, { v: 100 }, { v: null }, { v: 90 }, { v: 110 }];
    expect(seriesChange(rows, 'v')).toEqual({ from: 100, to: 110, delta: 10, pct: 10 });
  });

  it('needs two values', () => {
    expect(seriesChange([{ v: 5 }, { v: undefined }], 'v')).toBeNull();
  });

  it('has no percentage from zero', () => {
    expect(seriesChange([{ v: 0 }, { v: 5 }], 'v')?.pct).toBeNull();
  });
});

describe('stepQuantity', () => {
  it('steps up and down', () => {
    expect(stepQuantity('2000', 1000)).toBe('3000');
    expect(stepQuantity('2000', -1)).toBe('1999');
  });

  it('treats empty as zero and never goes negative', () => {
    expect(stepQuantity('', 1000)).toBe('1000');
    expect(stepQuantity('300', -1000)).toBe('0');
  });

  it('keeps fractional shares clean', () => {
    expect(stepQuantity('0.1', 0.2)).toBe('0.3');
    expect(stepQuantity('1.5', 1)).toBe('2.5');
  });

  it('evaluates expressions and refuses garbage', () => {
    expect(stepQuantity('1000+500', 1)).toBe('1501');
    expect(stepQuantity('abc', 1)).toBeNull();
  });
});
