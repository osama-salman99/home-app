import { useEffect, useRef, useState } from 'react';

/** How long a leaving thing stays drawn: --t-out in styles.css. */
export const LEAVE_MS = 200;

/**
 * Keeps what a chip or menu was showing for the moment it takes to leave, so it fades out the way it came in
 * instead of vanishing in one frame. Give it the thing to show, or null once there is nothing: it hands back the
 * last thing with `leaving` true (the .leaving class in styles.css), then null.
 */
export function useLinger<T>(value: T | null): { shown: T | null; leaving: boolean } {
  const last = useRef<T | null>(value);
  const [, settle] = useState(0);
  if (value !== null) last.current = value;
  const leaving = value === null && last.current !== null;
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => {
      last.current = null;
      settle((n) => n + 1);
    }, LEAVE_MS);
    return () => window.clearTimeout(t);
  }, [leaving]);
  return { shown: value ?? last.current, leaving };
}
