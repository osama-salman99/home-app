import { useMemo } from 'react';
import { create } from 'zustand';
import { useLayoutStore } from './layoutStore';
import { sunPosition, type SunPosition } from '../lib/sun';

// The scene's clock. It follows real time, ticking once a minute (the sun moves ~0.25° a minute,
// so nothing finer shows). `?at=YYYY-MM-DDTHH:MM` freezes it at another moment, local time, to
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

/** Which light the flat is shown in: as it is outside right now, or always day, or always night. */
export type LightMode = 'now' | 'day' | 'night';

export const useSunClock = create<{ now: number; lightMode: LightMode; setLightMode: (v: LightMode) => void }>(
  (set) => ({
    now: pin ?? Date.now(),
    lightMode: 'now',
    setLightMode: (v) => set({ lightMode: v }),
  }),
);

if (pin === null) window.setInterval(() => useSunClock.setState({ now: Date.now() }), 60_000);

export function useSolar(): SunPosition & { now: number } {
  const now = useSunClock((s) => s.now);
  return useMemo(() => ({ ...sunPosition(new Date(now)), now }), [now]);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// How bright the flat's sky-lit surroundings are: the "Darkest" level at night, rising with `day` to the
// "Brightest" level in full daylight (both from the Light tab). Drives the sky fill, the reflections,
// the outdoor ground and the haze; the direct sun is scaled by Brightest only, since it is gone at night.
export const NIGHT_DEFAULT = 0.12;
export function useLightLevel(): { level: number; brightest: number } {
  const day = useSceneSun().day;
  const darkest = useLayoutStore((s) => s.sun.darkest ?? NIGHT_DEFAULT);
  const brightest = useLayoutStore((s) => s.sun.brightest ?? 1);
  return { level: darkest + (brightest - darkest) * day, brightest };
}

// The sun the scene is lit by. `day` runs from 0 (night: the sun 6° or more below the horizon, the
// end of civil twilight) to 1 (the sun 4° up), so dusk fades instead of switching. "Day" swaps a sun
// that is not fully up for today's 13:00 sun, roughly solar noon here in either season; "Night" swaps
// a sun that is not fully down for the sun at 01:00, roughly solar midnight, 14° or more below even in June.
export function useSceneSun(): SunPosition & { now: number; day: number; forced: boolean } {
  const solar = useSolar();
  const mode = useSunClock((s) => s.lightMode);
  return useMemo(() => {
    let pos: SunPosition = solar;
    let forced = false;
    if (mode === 'day' && solar.elevationDeg < 4) {
      const noon = new Date(solar.now);
      noon.setHours(13, 0, 0, 0);
      pos = sunPosition(noon);
      forced = true;
    } else if (mode === 'night' && solar.elevationDeg > -6) {
      const midnight = new Date(solar.now);
      midnight.setHours(1, 0, 0, 0);
      pos = sunPosition(midnight);
    }
    return { ...pos, now: solar.now, day: smooth(-6, 4, pos.elevationDeg), forced };
  }, [solar, mode]);
}
