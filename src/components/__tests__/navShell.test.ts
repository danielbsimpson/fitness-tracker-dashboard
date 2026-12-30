import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SyncStatus } from '../../hooks/useCloudSync';
import { NAV_ITEMS, NavShell, parseNavTabFromHash } from '../NavShell';
import { ActionBadge, PhaseBadge } from '../ui';

const baseProps = {
  activeTab: 'today' as const,
  onTabChange: () => {},
  activeMacroPhase: 1,
  activeWeekLabel: 'W1',
  activePhase: 'Introduce',
  isDemoMode: false,
  onExitDemo: () => {},
  onOpenTimer: () => {},
  onExportXlsx: () => {},
  timerBadgeText: null,
  timerActive: false,
  timerRemainingSec: null,
  syncStatus: 'signed-out' as SyncStatus,
  userEmail: null,
  onOpenAuth: () => {},
  showSignInHint: false,
  onDismissSignInHint: () => {},
  children: createElement('div', null, 'Page body'),
};

describe('plain-language navigation and accessible shell', () => {
  it('maps existing internal hash routes cleanly and falls back to today', () => {
    expect(parseNavTabFromHash('#today')).toBe('today');
    expect(parseNavTabFromHash('#dashboard')).toBe('dashboard');
    expect(parseNavTabFromHash('#plan')).toBe('plan');
    expect(parseNavTabFromHash('#track')).toBe('track');
    expect(parseNavTabFromHash('#more')).toBe('more');
    expect(parseNavTabFromHash('dashboard')).toBe('dashboard');
    expect(parseNavTabFromHash('')).toBe('today');
    expect(parseNavTabFromHash('#unknown')).toBe('today');
  });

  it('exposes plain-language labels paired with existing internal tab IDs', () => {
    expect(NAV_ITEMS.map((item) => item.id)).toEqual([
      'today',
      'dashboard',
      'plan',
      'track',
      'more',
    ]);
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      'Today',
      'Progress',
      'Program',
      'Recovery',
      'More',
    ]);
  });

  it('renders plain-language nav items in both sidebar and bottom bar with aria-current', () => {
    const html = renderToStaticMarkup(
      createElement(NavShell, { ...baseProps, activeTab: 'dashboard' })
    );

    for (const label of ['Today', 'Progress', 'Program', 'Recovery', 'More']) {
      const matches = html.match(new RegExp(`>${label}<`, 'g')) ?? [];
      expect(matches.length).toBe(2);
    }
    expect(html).not.toMatch(/>Dashboard</);
    expect(html).not.toMatch(/>Plan</);
    expect(html).not.toMatch(/>Track</);

    const currentMatches = html.match(/aria-current="page"/g) ?? [];
    expect(currentMatches.length).toBe(2);
    expect(html).toContain('aria-label="Sidebar navigation"');
    expect(html).toContain('aria-label="Primary navigation"');
    expect(html).toContain('safe-main-pb lg:pb-12');
  });

  it('renders >= 44px touch target classes and accessible names on shell controls', () => {
    const html = renderToStaticMarkup(
      createElement(NavShell, {
        ...baseProps,
        isDemoMode: true,
        showSignInHint: false,
        blocks: [
          { id: 'b1', name: 'Block 1' },
          { id: 'b2', name: 'Block 2' },
        ],
        activeBlockId: 'b2',
        viewedBlockId: 'b1',
        onSelectViewedBlock: () => {},
      })
    );

    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('min-h-[48px]');
    expect(html).toContain('aria-label="Switch viewed training block"');
    expect(html).toContain('aria-label="Switch viewed training block (mobile)"');
    expect(html).toContain('Exit Preview');
    expect(html).toContain('Return to Active Block');

    const hintHtml = renderToStaticMarkup(
      createElement(NavShell, { ...baseProps, showSignInHint: true })
    );
    expect(hintHtml).toContain('aria-label="Dismiss sign-in hint"');
    expect(hintHtml).toContain('min-w-[44px]');
  });

  it('renders the mobile safe-area header before top banners so they stay below the status bar', () => {
    const hintHtml = renderToStaticMarkup(
      createElement(NavShell, { ...baseProps, showSignInHint: true })
    );
    const hintHeaderIdx = hintHtml.indexOf('<header');
    expect(hintHeaderIdx).toBeGreaterThan(-1);
    expect(hintHtml.slice(hintHeaderIdx)).toContain('safe-pt');
    expect(hintHeaderIdx).toBeLessThan(hintHtml.indexOf('aria-label="Dismiss sign-in hint"'));

    const demoHtml = renderToStaticMarkup(
      createElement(NavShell, { ...baseProps, isDemoMode: true })
    );
    const demoHeaderIdx = demoHtml.indexOf('<header');
    expect(demoHeaderIdx).toBeGreaterThan(-1);
    expect(demoHtml.slice(demoHeaderIdx)).toContain('safe-pt');
    expect(demoHeaderIdx).toBeLessThan(demoHtml.indexOf('Exit Preview'));
  });

  it('pairs icon and text label for every sync status state', () => {
    const statuses: Array<{ status: SyncStatus; text: string }> = [
      { status: 'synced', text: 'Synced' },
      { status: 'syncing', text: 'Syncing' },
      { status: 'connecting', text: 'Connecting' },
      { status: 'offline', text: 'Offline' },
      { status: 'error', text: 'Sync err' },
      { status: 'signed-out', text: 'Sign in' },
    ];

    for (const { status, text } of statuses) {
      const html = renderToStaticMarkup(
        createElement(NavShell, { ...baseProps, syncStatus: status })
      );
      expect(html).toContain(text);
      expect(html).toContain('<svg');
    }
  });

  it('renders PhaseBadge and ActionBadge with readable semantic text labels', () => {
    const phaseHtml = renderToStaticMarkup(createElement(PhaseBadge, { phase: 'Build' }));
    expect(phaseHtml).toContain('Build');
    expect(phaseHtml).toContain('text-xs');

    const maintainHtml = renderToStaticMarkup(
      createElement(ActionBadge, { action: 'Maintain' })
    );
    expect(maintainHtml).toContain('Maintain');
    expect(maintainHtml).toContain('<svg');

    const incHtml = renderToStaticMarkup(
      createElement(ActionBadge, { action: 'Increase', incrementLb: 2.5 })
    );
    expect(incHtml).toContain('+2.5 lb');

    const intIncHtml = renderToStaticMarkup(
      createElement(ActionBadge, { action: 'Increase', incrementLb: 5.0 })
    );
    expect(intIncHtml).toContain('+5 lb');
    expect(intIncHtml).not.toContain('+5.0 lb');
  });
});
