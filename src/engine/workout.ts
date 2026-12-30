import type { ComputedSession, SessionLogInput } from './types';

type Timing = { startedAt?: number; finishedAt?: number };

export function elapsedSeconds(session: Timing, now: number) {
  const end = session.finishedAt ?? now;
  return session.startedAt && end >= session.startedAt
    ? Math.floor((end - session.startedAt) / 1000)
    : null;
}

export function updateSession(
  previous: SessionLogInput | undefined,
  patch: Partial<SessionLogInput>,
  now: number
): SessionLogInput {
  const next: SessionLogInput = {
    actualMode: '',
    actualMin: null,
    hardMin: null,
    avgHr: null,
    notes: '',
    status: '',
    ...previous,
    ...patch,
  };
  if (!next.status && (patch.actualMin ?? 0) > 0) next.status = 'In progress';
  if (next.status === 'In progress' && previous?.status !== next.status) {
    next.startedAt ??= now;
    delete next.finishedAt;
  }
  if (next.status === 'Done' && previous?.status !== 'Done') next.finishedAt = now;
  if (patch.status === '') {
    delete next.startedAt;
    delete next.finishedAt;
  }
  return next;
}

export function nextSession(sessions: ComputedSession[], current: ComputedSession) {
  return sessions.find(
    (s) =>
      s.calendarDay && s.dateIso > current.dateIso && s.status !== 'Done' && s.status !== 'Skipped'
  );
}
