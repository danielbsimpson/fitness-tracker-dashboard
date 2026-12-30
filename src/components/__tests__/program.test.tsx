import { it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlanView } from '../../views/PlanView';
import { computeWorkbook } from '../../engine/calculations';
import { createDefaultTrainingState } from '../../data/templateData';
it('offers workout details and direct access to the selected session', () => {
  const computed = computeWorkbook(createDefaultTrainingState());
  const html = renderToStaticMarkup(
    <PlanView {...({ computed, selectedWeek: 2 } as React.ComponentProps<typeof PlanView>)} />
  );
  expect(html.includes('Workout details')).toBe(true);
  expect(html).toContain(computed.sessions[10].trainingFocus);
});
