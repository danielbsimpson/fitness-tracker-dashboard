import { expect, it } from 'vitest';
import { trendWindow } from '../TrendCharts';
it('ranges end at the last observation and retain gaps, deloads and milestones', () => {
  const data = [10, null, 12, 15, null, 20, null].map((value, i) => ({
    name: 'W' + i,
    values: [value],
    target: 20,
    deload: i === 4,
  }));
  const result = trendWindow(data, '4w', 'up');
  expect(result.map((p) => p.values[0])).toEqual([12, 15, null, 20]);
  expect(result[2].deload).toBe(true);
  expect(result[3].achieved).toBe(true);
  expect(trendWindow(data, 'Recorded', 'up')).toHaveLength(6);
  expect(trendWindow(data, 'All', 'up')).toHaveLength(7);
  expect(trendWindow(data.slice(1, 2), 'Recorded', 'up')).toEqual([]);
  expect(trendWindow(data.slice(0, 2), 'Recorded', 'up')).toHaveLength(1);
});
