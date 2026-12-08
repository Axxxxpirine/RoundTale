import { createElement, memo, useEffect, useState } from 'react';
import { Text, type TextProps } from 'react-native';

import { formatDuration, getElapsedMs } from '@/domain/gameMath';
import type { Game } from '@/domain/types';

type Timing = Pick<Game, 'status' | 'accumulatedDurationMs' | 'activeSegmentStartedAt'>;

/**
 * The game clock. It depends on the timing fields only, so counter taps (which replace the
 * game object) neither restart the interval nor freeze the seconds.
 */
export function useElapsed(game: Timing | undefined) {
  const status = game?.status;
  const accumulatedDurationMs = game?.accumulatedDurationMs ?? 0;
  const activeSegmentStartedAt = game?.activeSegmentStartedAt ?? null;
  const [elapsed, setElapsed] = useState(() => game ? getElapsedMs(game as Game) : 0);
  useEffect(() => {
    if (!status) return;
    const timing = { status, accumulatedDurationMs, activeSegmentStartedAt } as Game;
    setElapsed(getElapsedMs(timing));
    if (status !== 'live') return;
    const interval = setInterval(() => setElapsed(getElapsedMs(timing)), 1000);
    return () => clearInterval(interval);
  }, [accumulatedDurationMs, activeSegmentStartedAt, status]);
  return elapsed;
}

/**
 * Only this text re-renders every second, not the whole tracker or table around it.
 */
export const ElapsedText = memo(function ElapsedText({ status, accumulatedDurationMs, activeSegmentStartedAt, ...textProps }: Timing & TextProps) {
  const elapsed = useElapsed({ status, accumulatedDurationMs, activeSegmentStartedAt });
  return createElement(Text, textProps, formatDuration(elapsed));
});
