import { create } from 'zustand';
import { HOME_CONTROL } from '../lib/apartment';

/**
 * The real ceiling lights, as the lights service (HOME_CONTROL) last said: on/off, brightness and colour per bulb.
 * Read with the visitor's login cookie like the sensors; someone who isn't signed in gets nothing, and every bulb is
 * drawn off. A planner without the service draws them off too.
 */
const LIVE_URL = `${HOME_CONTROL}/api/planner/lights/live`;

export type HouseLight = {
  room: string;
  name: string;
  on: boolean;
  /** 1-254, as Zigbee has it. */
  brightness: number;
  /** The colour the bulb is showing now, white or not, as #rrggbb. */
  shade: string;
  online: boolean;
};

type HouseLightsState = {
  /** By bulb name ("Kitchen 1"), or empty while nothing has been heard. */
  lights: Record<string, HouseLight>;
  connect: () => void;
  disconnect: () => void;
};

let source: EventSource | null = null;

export const useHouseLights = create<HouseLightsState>((set) => ({
  lights: {},
  connect: () => {
    if (source || !HOME_CONTROL) return;
    const es = new EventSource(LIVE_URL, { withCredentials: true });
    source = es;
    // Sent on connect and again a moment after any bulb changes, so a scene picked there shows here at once.
    es.addEventListener('lights', (e) => {
      try {
        const { lights } = JSON.parse((e as MessageEvent).data) as { lights: HouseLight[] };
        set({ lights: Object.fromEntries(lights.map((l) => [l.name, l])) });
      } catch {
        /* garbled: the next change sends the lot again */
      }
    });
    // A refused stream (signed out) closes for good; then nothing is known and the bulbs are drawn off.
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) set({ lights: {} });
    };
  },
  disconnect: () => {
    source?.close();
    source = null;
    set({ lights: {} });
  },
}));
