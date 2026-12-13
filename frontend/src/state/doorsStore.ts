import { create } from 'zustand';
import { ALL_SHUT } from '../lib/doorSwing';

interface DoorsState {
  /** How far each door was opened, degrees; furniture put in its way can hold it at less (three/HingedDoors.tsx). */
  angles: number[];
  setAngles: (angles: number[]) => void;
}

/** For this visit only: which doors stand open is not part of a design. */
export const useDoorsStore = create<DoorsState>((set) => ({
  angles: ALL_SHUT,
  setAngles: (angles) => set({ angles }),
}));
