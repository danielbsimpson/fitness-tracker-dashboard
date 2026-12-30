import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecoverySummary } from '../../views/TrackView';
import { computeWorkbook } from '../../engine/calculations';
import { createDefaultTrainingState } from '../../data/templateData';
it('shows seven-day direction using recorded values, including zero, and neutral gaps', () => {
  const days = computeWorkbook(createDefaultTrainingState()).garminDays.slice(0, 8);
  days[0].sleepH = 20;
  days[1].sleepH = 0;
  days[7].sleepH = 6;
  const html = renderToStaticMarkup(<RecoverySummary days={days} />);
  expect(html).toContain('↑ Up');
  expect(html).toContain('3 h');
  expect(html).toContain('—');
});
