import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MoreView } from '../../views/MoreView';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook } from '../../engine/calculations';
import { normalizePreferences } from '../../engine/storage';
it('names seven groups and provides setup help', () => {
  const state = createDefaultTrainingState();
  const html = renderToStaticMarkup(
    <MoreView
      {...({
        state,
        computed: computeWorkbook(state),
        blocks: [],
        prefs: normalizePreferences({}),
      } as unknown as React.ComponentProps<typeof MoreView>)}
    />
  );
  for (const label of [
    'Training settings',
    'Goals and progression',
    'Equipment and gyms',
    'Timers and notifications',
    'Integrations',
    'Backup and export',
    'Help and onboarding',
    'Show setup guide',
  ])
    expect(html.includes(label)).toBe(true);
});
