import { describe, expect, it } from 'vitest';
import { withGaps } from './stats.js';
import { niceEnd } from './views/stats.js';

const groups = (rows: { group?: unknown }[]) => rows.map((row) => row.group);

describe('the figures', () => {
  it('fills the periods without records', () => {
    expect(withGaps([{ group: '2026-11', count: 1 }, { group: '2027-02', count: 5 }, { group: null, count: 2 }], 'month')).toEqual([
      { group: '2026-11', count: 1 }, { group: '2026-12', count: 0 }, { group: '2027-01', count: 0 }, { group: '2027-02', count: 5 },
      { group: null, count: 2 },
    ]);
    expect(groups(withGaps([{ group: '2028-02-28', count: 1 }, { group: '2028-03-01', count: 1 }], 'day'))).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
    expect(groups(withGaps([{ group: '2024', count: 1 }, { group: '2026', count: 1 }], 'year'))).toEqual(['2024', '2025', '2026']);
  });

  it('leaves alone what is too far apart, or alone', () => {
    const far = [{ group: '1990-01-01', count: 1 }, { group: '2026-01-01', count: 1 }];
    expect(withGaps(far, 'day')).toBe(far);
    const one = [{ group: '2026-01-01', count: 1 }];
    expect(withGaps(one, 'day')).toBe(one);
  });

  it('ends its scale on a round number', () => {
    expect([0, 1, 3, 17, 40, 57, 0.3, 1000, 1001, -12].map(niceEnd)).toEqual([0, 1, 5, 20, 50, 100, 0.5, 1000, 2000, -20]);
  });
});
