import { APARTMENT } from './apartment';

// Where the flat is and which way it faces (degrees from north), from the apartment file. The scene looks out
// of the windows toward −Z, and the outside (aerial and buildings) is turned by the same angle, so the sun and
// the surroundings always agree.
export const SITE = { lat: APARTMENT.site.lat, lng: APARTMENT.site.lng };
export const FACING_DEG = APARTMENT.site.facingDeg;

export interface SunPosition {
  bearingDeg: number; // compass direction the sun is IN (0 = north, 90 = east)
  elevationDeg: number; // above the horizon; negative once it has set
}

export const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;

// The usual low-precision solar formulas (as in suncalc): good to a fraction of a degree, which is
// far finer than anything a shadow on the floor can show.
export function sunPosition(date: Date, lat = SITE.lat, lng = SITE.lng): SunPosition {
  const d = date.getTime() / DAY_MS - 0.5 + 2440588 - 2451545; // days since J2000
  const M = RAD * (357.5291 + 0.98560028 * d); // mean anomaly
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI; // ecliptic longitude
  const e = RAD * 23.4397; // obliquity of the earth
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
  const H = RAD * (280.16 + 360.9856235 * d) + RAD * lng - ra; // hour angle
  const phi = RAD * lat;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const azFromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return {
    bearingDeg: (azFromSouth / RAD + 180 + 360) % 360,
    elevationDeg: alt / RAD,
  };
}

export function compassLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}
