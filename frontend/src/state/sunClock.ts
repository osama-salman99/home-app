import { useMemo } from 'react';
import { create } from 'zustand';
import { sunPosition, type SunPosition } from '../lib/sun';

// The scene's clock. It follows real time, ticking once a minute (the sun moves ~0.25° a minute,
// so nothing finer shows). `?at=2026-12-21T15:30` freezes it at another moment, local time, to
// check how the flat looks then.
function pinned(): number | null {
  try {
    const at = new URLSearchParams(window.location.search).get('at');
    const t = at ? new Date(at).getTime() : NaN;
    return Number.isFinite(t) ? t : null;
  } catch {
    return null;
  }
}

const pin = pinned();

export const useSunClock = create<{ now: number }>(() => ({ now: pin ?? Date.now() }));

if (pin === null) window.setInterval(() => useSunClock.setState({ now: Date.now() }), 60_000);

export function useSolar(): SunPosition & { now: number } {
  const now = useSunClock((s) => s.now);
  return useMemo(() => ({ ...sunPosition(new Date(now)), now }), [now]);
}
