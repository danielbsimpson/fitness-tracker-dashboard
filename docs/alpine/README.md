# Alpine · Mist blue and slate

Use this guide to implement the selected **A — Alpine** design in Dan’s Fitness. The goal is to keep the workout context and exercise list visible together on desktop, with one readable column on a phone. Mist blue identifies the next action, the selected destination and the numbers that matter during a set.

**Scope is visual.** The app determines which controls appear and how they work. Keep every existing menu, option, label, permission, shortcut, validation rule and state transition. Preserve the order of exercises, focus behavior, timers, persistence, sync and exports. The prototype selector belongs only to the design study.

![Alpine Today at 1440 × 960 with the workout and cardio on the left and seven collapsed exercises on the right](screenshots/today-desktop.png)

## Reference images

These are the original Chrome viewport captures. Open a link for the full resolution. The same session appears in both Today states. The date, seven lifts, targets, empty metrics and signed-out account are examples. Render live values and all conditional content, including content below the viewport.

| Screen and state | Desktop · 1440 × 960 | Phone · 390 × 844 | Inspect |
| --- | --- | --- | --- |
| Today, cardio expanded | [Desktop](screenshots/today-desktop.png) | [Phone](screenshots/today-mobile.png) | Mountain header, timer, inputs and numbered rows |
| Today, first exercise open | [Desktop](screenshots/sets-desktop.png) | [Phone](screenshots/sets-mobile.png) | Compact cardio, targets, rest timer and current set |
| Progress | [Desktop](screenshots/progress-desktop.png) | [Phone](screenshots/progress-mobile.png) | Phase controls, weekly metrics and goals |
| Program | [Desktop](screenshots/program-desktop.png) | [Phone](screenshots/program-mobile.png) | Weekly Plan, filters and session details |
| Recovery | [Desktop](screenshots/recovery-desktop.png) | [Phone](screenshots/recovery-mobile.png) | Garmin Daily, Quick Log and seven-day averages |
| More | [Desktop](screenshots/more-desktop.png) | [Phone](screenshots/more-mobile.png) | Collapsed settings groups and onboarding hint |

## Palette and surfaces

The values below reproduce the prototype. Use semantic custom properties in [src/index.css](../../src/index.css) and map the existing Tailwind theme roles to them. The names here are suggested implementation names. Avoid global replacements of white, cyan or slate utilities because those colors also appear in badges, forms and charts.

```css
:root {
  color-scheme: dark;
  --alpine-page: #101b2a;
  --alpine-sidebar: #142234;
  --alpine-card: #1b2b3e;
  --alpine-tint: #263e57;
  --alpine-line: #30475e;
  --alpine-text: #e2edfb;
  --alpine-muted: #acbfd6;
  --alpine-accent: #a3d1fa;
  --alpine-on-accent: #132b43;
  --alpine-input: color-mix(in srgb, var(--alpine-page) 72%, var(--alpine-card));
  --alpine-input-line: color-mix(in srgb, var(--alpine-muted) 32%, var(--alpine-card));
  --alpine-panel-radius: 22px;
  --alpine-control-radius: 13px;
}
```

| Element | Treatment |
| --- | --- |
| Page and shell | Solid page background. Use the darker sidebar surface for desktop navigation and the card surface for the mobile header and bottom bar. |
| Cards | Use the card fill, a 1px line where the screenshot shows an edge and a subtle `0 6px 20px #0000000c` shadow. Collapsed exercise rows have no border. |
| Selected navigation | Tint fill, accent text and icon, plus `inset 3px 0 var(--alpine-accent)`. Keep the current-page attribute. |
| Primary action | Solid accent background with on-accent text and icon. Reserve this treatment for actions such as Launch cardio timer and Start. Secondary actions use a dark fill and visible edge. |
| Fields | Inset fill approximately `#131f30`, border approximately `#495a6f`, primary text for values and muted text for placeholders. Use a visible 2px accent focus outline with 2px offset. |
| Status | Keep the existing meanings of green for completion, violet for records, amber for caution and rose for errors. The preview softens lime text to `#bddcac` or `#b3dca2` and amber text to `#eaca9f`. Preserve labels and icons alongside color. |

The field edge is subtle in the reference. Check contrast on each actual surface and strengthen the edge where it is needed to identify an input. Keep hover, focus, active, disabled and error states distinct. Test reduced motion and preserve timer cues.

### Type and spacing

Use `"Segoe UI", Arial, sans-serif` for the captured heading and body treatment, with `Consolas, monospace` for counts, timer values and compact numeric metadata. Use tabular figures. Platform font fallback changes line wrapping, so let titles and controls grow.

| Role | Size and weight |
| --- | --- |
| Today heading | `clamp(24px, 2.4vw, 38px)`, 700, line height 1.14, letter spacing −0.04em, balanced wrapping |
| Cardio title | 22px, 700, letter spacing −0.025em |
| Exercise name | 16px desktop, 14px at 600px and below, 700 |
| Exercise index and count | 14px, 600, monospace |
| Primary button and field | 14px bold button, 16px regular field. Keep 44px minimum touch targets. |
| Supporting information | 11px uppercase field labels, 12–14px metadata and helper text |

## Shell and Today layout

Match [NavShell](../../src/components/NavShell.tsx) and [TodayView](../../src/views/TodayView.tsx) with explicit component classes. Keep one set of workout controls in the DOM so resizing preserves edits and focus.

**Desktop at 1024px and above.** Use a 220px sticky full-height sidebar with internal scrolling when needed. Keep the brand, phase and optional block selector above the five tabs. Keep account, timers and Excel export at the bottom. Center the main area in the remaining width, capped at 1152px including 32px side padding, with 24px top padding.

For a regular workout, group the heading and cardio into the left column. Place the ordered exercise list on the right, aligned with the top of the heading. A suitable grid for these two groups is shown below. Keep the onboarding hint and session-wide content outside the grid. Allow conditional panels and days without exercises to use the available width.

```css
.alpine-workout,
.alpine-context {
  display: grid;
  align-items: start;
  gap: 12px;
}
.alpine-workout > * { min-width: 0; }

@media (min-width: 1024px) {
  .alpine-workout {
    grid-template-columns: minmax(325px, 38%) minmax(0, 1fr);
    gap: 20px;
  }
  .alpine-context { gap: 20px; }
}
```

At 1440px the inner content runs from x=286 to x=1374. The left column measures about 413px, followed by a 20px gap and a 655px exercise column. Treat those measurements as a check on the fluid layout.

**Below 1024px.** Retain the sticky header with account and timer controls, optional block selector and fixed five-item bottom navigation. Stack heading, cardio and exercises in that order. At 390px use 16px side and top padding, leaving 358px for cards. The captured header is 61px and bottom bar is 68px before device safe-area adjustments. Preserve safe-area padding and enough scroll clearance to bring the last control and focused inputs above the bar. Keep the existing intermediate padding at tablet widths.

### Workout details

1. **Session header.** Use 22px padding on desktop and 16px on small phones. Keep gym selection, Break Day and Details in their existing order. Use the [original mountain SVG](alpine-mountains.svg) as a decorative background. The CSS below assumes the SVG sits beside the stylesheet. Resolve the asset through the build when moving it into the app.
2. **Cardio.** Use `linear-gradient(155deg, #21374e, #1a2a3d)` with a line border and 20px desktop or 16px phone padding. At the reference widths, place the timer and collapse controls below the target, followed by two columns of fields with 10px gaps and a full-width notes field. Retain the condensed summary when closed.
3. **Exercises.** Use a 14px vertical gap, 13px corners and 20px vertical by 18px horizontal desktop padding. At phone width, use 14px names and 5px gaps between items inside the row. Keep the entire row clickable. Put the zero-padded list position in a tint badge with 12px corners and 8px by 10px padding. Align the completed/total count and chevron to the right. Derive the index from the ordered exercise list so opening a row never renumbers its neighbors. Hide decorative numbering and chevrons from assistive technology.
4. **Open exercise.** Expand in place. Keep the phase, goals, comparison history, Adjust, Exercise options, rest controls, current target, all set inputs, effort choices, add-set and notes actions. Preserve the existing logic for which panel opens. Check [SetRow](../../src/components/SetRow.tsx) and [InlineRestTimer](../../src/components/InlineRestTimer.tsx) at the narrowest column width.

```css
.alpine-session {
  background:
    linear-gradient(95deg, #203853 4%, #213b56bb 45%, transparent 100%),
    url("./alpine-mountains.svg") right bottom / cover no-repeat,
    linear-gradient(150deg, #2b425d, #709cc6);
}
.alpine-session:has(details[open]) {
  background: var(--alpine-card);
}
```

| Cardio selected | Exercise selected |
| --- | --- |
| ![Mobile Today showing cardio fields](screenshots/today-mobile.png) | ![Mobile Today showing the exercise summary and rest timer](screenshots/sets-mobile.png) |

## Remaining screens

- [Progress](../../src/views/DashboardView.tsx) keeps the phase picker, Roadmap, Block Review and Sample Data. Let the picker wrap. Use two metric columns on the reference phone. Preserve chart legends, record markers, missing readings and zero values as distinct states.
- [Program](../../src/views/PlanView.tsx) keeps Weekly Plan, Exercise Plan and Set Log. Keep the desktop table and phone session cards with expandable details. Let filters wrap without losing counts or edit controls.
- [Recovery](../../src/views/TrackView.tsx) keeps Garmin Daily, Treadmill Tests and Weekly Metrics. On the phone, pair Quick Log fields and group the averages below. Retain units, trend direction, import and sync controls.
- [More](../../src/views/MoreView.tsx) keeps every existing disclosure and nested option. Use full-width rounded groups with accent summaries and consistent spacing.
- **Other states** inherit the same surfaces, type and action colors. The captures do not specify every modal, timer drawer, signed-in state, history block, vacation, reassessment or error. Use the existing component behavior and information order for those states. Keep tab order, dialog focus management and dismissal behavior intact.

## Implementation and review

1. Start with the shared tokens, controls and shell. Next implement the Today split and mountain header. Then check the remaining views, dialogs and charts for hard-coded navy and cyan styles. Keep application logic separate from these style changes.
2. Run `npm run dev`. For a close visual comparison, use a separate local browser profile with the default warm-up block, Wednesday pull session and no logged sets. Capture cardio open, then open Conventional deadlift. Compare the top of each tab against the linked references at both viewport sizes. Ignore differences in live dates and data.
3. Check 320px, 390px, 768px, 1023px, 1024px and 1440px widths. Test long names, open Details, keyboard focus, zoom, sticky controls, short screens and the final field in each form. The page should never require horizontal scrolling. Wide tables may scroll inside their own containers.
4. Compare each workflow to the existing app in the same state. Verify navigation, block switching, exercise swaps, set logging, timers, recap, filters, account access and backup controls. Confirm that no action disappeared or moved behind an extra step. Use disposable test data.
5. Run `npm test` and `npm run build` after implementing. Review screenshots alongside the originals before accepting the visual changes.
