import { dayDiff, localDayKey } from './dates';

export type Streak = {
  count: number;
  freezes: number;
  lastReadDate?: string;
  history: Record<string, number>;
};

/**
 * Apply a reading session on `day` to the streak. Reading on consecutive days extends
 * it; each missed day uses one freeze, and if there aren't enough the streak restarts.
 */
export function applyRead(s: Streak, day: string, words: number): Streak {
  const history = { ...s.history, [day]: (s.history[day] ?? 0) + words };
  let { count, freezes } = s;
  const last = s.lastReadDate;
  if (last !== day) {
    if (!last) {
      count = 1;
    } else {
      const diff = dayDiff(last, day);
      if (diff === 1) count += 1;
      else if (diff > 1) {
        const missed = diff - 1;
        if (freezes >= missed) { freezes -= missed; count += 1; }
        else count = 1;
      }
      // diff < 0 (clock moved back): leave the streak alone.
    }
  }
  return {
    count,
    freezes,
    lastReadDate: last && dayDiff(last, day) < 0 ? last : day,
    history,
  };
}

/** The streak as it stands today: 0 if it has lapsed (more missed days than freezes). */
export function currentStreak(s: Streak, today: string = localDayKey()): number {
  if (!s.lastReadDate || s.count <= 0) return 0;
  const diff = dayDiff(s.lastReadDate, today);
  if (diff <= 1) return s.count;
  return s.freezes >= diff - 1 ? s.count : 0;
}

/** True if reading today would extend (or start) the streak rather than repeat today. */
export function hasReadToday(s: Streak, today: string = localDayKey()): boolean {
  return s.lastReadDate === today;
}
