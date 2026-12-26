import { useLayoutStore } from '../state/layoutStore';
import { NIGHT_DEFAULT, useSolar } from '../state/sunClock';
import { compassLabel } from '../lib/sun';
import { APARTMENT } from '../lib/apartment';

export function LightPanel() {
  const sun = useLayoutStore((s) => s.sun);
  const setSun = useLayoutStore((s) => s.setSun);
  const solar = useSolar();
  const clock = new Date(solar.now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const up = solar.elevationDeg > 0;

  return (
    <>
      <p className="panel-hint">
        The sun follows the real sky {APARTMENT.name ? `over ${APARTMENT.name}` : 'here'}, moving with the clock.
      </p>
      <div className="panel-section">
        <div className="slider-row">
          <div className="slider-label">
            <span>Sun at {clock}</span>
            <span>
              {up
                ? `${Math.round(solar.elevationDeg)}° up, ${compassLabel(solar.bearingDeg)}`
                : 'below the horizon'}
            </span>
          </div>
        </div>

        <div className="slider-row">
          <div className="slider-label">
            <span>Cloud cover</span>
            <span>{Math.round(sun.cloudiness * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={sun.cloudiness}
            onChange={(e) => setSun({ cloudiness: +e.target.value })}
          />
        </div>

        <div className="slider-row">
          <div className="slider-label">
            <span>Darkest, at night</span>
            <span>{Math.round((sun.darkest ?? NIGHT_DEFAULT) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.6}
            step={0.01}
            value={sun.darkest ?? NIGHT_DEFAULT}
            onChange={(e) => setSun({ darkest: +e.target.value })}
          />
        </div>

        <div className="slider-row">
          <div className="slider-label">
            <span>Brightest, in daylight</span>
            <span>{Math.round((sun.brightest ?? 1) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={sun.brightest ?? 1}
            onChange={(e) => setSun({ brightest: +e.target.value })}
          />
        </div>
      </div>
    </>
  );
}
