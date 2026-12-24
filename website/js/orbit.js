// ISS (ZARYA) orbital elements, propagated locally with SGP4.
import { json2satrec, sgp4, gstime, eciToEcf } from "./vendor/satellite/satellite.min.js";

const celestrak = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON";
const wheretheiss = "https://api.wheretheiss.at/v1/satellites/25544/tles";
const cacheKey = "uglid.iss.gp.v1";
const hour = 3_600_000;
const maxAge = 72 * hour;

export function orbitProvider(orbit) {
  return orbit.provider === "wheretheiss" ? "Where the ISS at?" : "CelesTrak";
}

// Offline fallback from the same CelesTrak endpoint, retrieved 2026-12-18 UTC.
const snapshot = {
  OBJECT_NAME:"ISS (ZARYA)", OBJECT_ID:"1998-067A", NORAD_CAT_ID:25544,
  EPOCH:"2026-12-17T20:04:38.680320", MEAN_MOTION:15.4991044,
  ECCENTRICITY:0.0006976, INCLINATION:51.6313, RA_OF_ASC_NODE:111.1537,
  ARG_OF_PERICENTER:139.6865, MEAN_ANOMALY:220.4642, BSTAR:7.3765e-05,
  MEAN_MOTION_DOT:3.743e-05, MEAN_MOTION_DDOT:0
};

// CelesTrak omits the UTC suffix. Retain the fractional millisecond rather than
// rounding the element epoch (the ISS travels about 7.7 m per millisecond).
function epochOf(record) {
  if (typeof record.EPOCH !== "string") return NaN;
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z?$/.exec(record.EPOCH);
  if (!match) return NaN;
  const whole = Date.parse(match[1] + "Z");
  if (!Number.isFinite(whole) || new Date(whole).toISOString().slice(0,19) !== match[1]) return NaN;
  return whole + Number("0." + (match[2] || "0")) * 1000;
}

// Where the ISS at? returns two fixed-width lines. Check both checksums and
// convert to the same orbital elements as the primary feed, keeping one SGP4 path.
// https://wheretheiss.at/w/developer · https://celestrak.org/NORAD/documentation/tle-fmt.php
function validLine(line, prefix) {
  if (typeof line !== "string" || line.length !== 69 || !line.startsWith(prefix)) return false;
  let sum = 0;
  for (const c of line.slice(0,68)) sum += c === "-" ? 1 : Number(c) || 0;
  return String(sum % 10) === line[68];
}

function fromTLE(data) {
  const {id, line1, line2} = data ?? {};
  if ((id !== "25544" && id !== 25544) || !validLine(line1,"1 25544U 98067A   ") ||
      !validLine(line2,"2 25544 ")) return null;
  const date = /^(\d{2})(\d{3})\.(\d{8})$/.exec(line1.slice(18,32));
  if (!date) return null;
  const year = Number(date[1]) + (Number(date[1]) < 57 ? 2000 : 1900);
  const micros = Number(date[3]) * 864; // Each unit is 10⁻⁸ of a UTC day.
  const epoch = new Date(Date.UTC(year,0,Number(date[2]),0,0,0,Math.floor(micros / 1000)));
  if (epoch.getUTCFullYear() !== year) return null;

  // TLE mantissas have an implied decimal point and signed one-digit exponent.
  const exponent = field => /^[ +-]\d{5}[+-]\d$/.test(field) ?
    Number(field[0] + "." + field.slice(1,6) + "e" + field.slice(6)) : NaN;
  const angle = field => /^ *\d{1,3}\.\d{4}$/.test(field) ? Number(field) : NaN;
  if (!/^[ +-]\.\d{8}$/.test(line1.slice(33,43)) || !/^\d{7}$/.test(line2.slice(26,33)) ||
      !/^\d{2}\.\d{8}$/.test(line2.slice(52,63))) return null;
  return {
    OBJECT_ID:"1998-067A", NORAD_CAT_ID:25544,
    EPOCH:epoch.toISOString().slice(0,-1) + String(micros % 1000).padStart(3,"0"),
    MEAN_MOTION_DOT:Number(line1.slice(33,43)), MEAN_MOTION_DDOT:exponent(line1.slice(44,52)),
    BSTAR:exponent(line1.slice(53,61)), INCLINATION:angle(line2.slice(8,16)),
    RA_OF_ASC_NODE:angle(line2.slice(17,25)), ECCENTRICITY:Number("0." + line2.slice(26,33)),
    ARG_OF_PERICENTER:angle(line2.slice(34,42)), MEAN_ANOMALY:angle(line2.slice(43,51)),
    MEAN_MOTION:Number(line2.slice(52,63))
  };
}

// Discard non-ISS records, error pages, corrupted storage and implausible elements.
function valid(record, now) {
  if (record?.NORAD_CAT_ID !== 25544 || record.OBJECT_ID !== "1998-067A") return false;
  if ((record.REF_FRAME ?? "TEME") !== "TEME" || (record.TIME_SYSTEM ?? "UTC") !== "UTC") return false;
  const epoch = epochOf(record);
  const { MEAN_MOTION:n, ECCENTRICITY:e, INCLINATION:i, BSTAR:b } = record;
  const angles = [record.RA_OF_ASC_NODE, record.ARG_OF_PERICENTER, record.MEAN_ANOMALY];
  return epoch > Date.UTC(1998,10,19) && epoch <= now + hour &&
    [n,e,i,b,record.MEAN_MOTION_DOT,record.MEAN_MOTION_DDOT].every(Number.isFinite) &&
    n > 15 && n < 15.9 && e >= 0 && e < .01 && i > 51 && i < 52 && Math.abs(b) < .02 &&
    angles.every(angle => Number.isFinite(angle) && angle >= 0 && angle < 360);
}

let pageCache;
function readCache() {
  try {
    const stored = JSON.parse(localStorage.getItem(cacheKey));
    return !pageCache || stored?.checked > pageCache.checked ? stored : pageCache;
  } catch { return pageCache }
}

function available(cache,now) {
  const record = cache?.record;
  if (valid(record,now) && (!valid(snapshot,now) || epochOf(record) >= epochOf(snapshot))) {
    const provider = cache.provider === "wheretheiss" ? "wheretheiss" : "celestrak";
    return {record, source:"cache", provider};
  }
  return {record:snapshot, source:"snapshot", provider:"celestrak"};
}

// Show the last valid orbit immediately, even while the network is pending.
export function initialOrbit(now = Date.now()) {
  return orbitFor(available(readCache(),now),now);
}

async function request(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(url, {signal:controller.signal, referrerPolicy:"no-referrer"});
    return response.ok ? await response.json() : null;
  } catch { return null }
  finally { clearTimeout(timer) }
}

async function elements(now) {
  const cache = readCache();
  let best = available(cache,now);
  const usable = record => valid(record,now) && now - epochOf(record) <= maxAge &&
    (!valid(best.record,now) || epochOf(record) >= epochOf(best.record));

  // Respect CelesTrak's two-hour interval even after a 403. A previous failure
  // or an expired cache can still try the second provider without hitting it again.
  const recent = ms => Number.isFinite(ms) && now >= ms && now - ms < 2 * hour;
  const checkPrimary = !recent(cache?.checked);
  if (!checkPrimary && (recent(cache.fallbackChecked) ||
      (best.source === "cache" && usable(best.record)))) return best;

  const gp = checkPrimary ? await request(celestrak) : null;
  if (Array.isArray(gp) && gp.length === 1 && usable(gp[0])) {
    best = {record:gp[0], source:"celestrak", provider:"celestrak"};
  } else {
    const record = fromTLE(await request(wheretheiss));
    if (usable(record)) best = {record, source:"wheretheiss", provider:"wheretheiss"};
  }
  pageCache = {
    checked:checkPrimary ? now : cache.checked,
    fallbackChecked:best.source === "celestrak" ? undefined : now,
    record:best.source === "snapshot" ? null : best.record, provider:best.provider
  };
  try { localStorage.setItem(cacheKey, JSON.stringify(pageCache)) }
  catch { /* Reuse pageCache when storage is blocked. */ }
  return best;
}

function orbitFor({record, source, provider}, now) {
  const sat = json2satrec(record);
  const epoch = epochOf(record);
  const period = 86400 / record.MEAN_MOTION; // seconds
  const staleAt = ms => Math.abs(ms - epoch) > maxAge;

  // Convert wall time once before calling at() or trajectory(). Old elements
  // animate a labelled example near their epoch, never a distant prediction.
  function time(wallMs) {
    return staleAt(wallMs) ? epoch + (wallMs - now) % (period * 1000) : wallMs;
  }

  // Only the station itself needs the inertial tangent and orbital speed.
  // Samples along the path use the identical position calculation.
  function propagate(ms,positionOnly) {
    if (!Number.isFinite(ms)) throw new RangeError("Expected a finite Unix time in milliseconds.");
    const state = sgp4(sat, (ms - epoch) / 60000);
    if (!state) throw new RangeError("Cannot propagate the ISS at this time.");
    const gmst = gstime(ms / 86400000 + 2440587.5);
    const metres = vector => {
      const {x,y,z} = eciToEcf(vector, gmst);
      return [x * 1000, y * 1000, z * 1000];
    };
    const xyz = metres(state.position);
    if (positionOnly) return xyz;
    // Rotate the inertial tangent into ECEF axes for model orientation. This is
    // orbital velocity in m/s, not the derivative of the ground-relative track.
    const velocity = metres(state.velocity);
    return {xyz, velocity, speed:Math.hypot(...velocity) / 1000};
  }

  const at = ms => propagate(ms,false);
  const positionAt = ms => propagate(ms,true);

  function trajectory(ms) {
    // Rotate each sample at its own time. The endpoints do not coincide because
    // Earth turns during an orbit, so the renderer must leave this curve open.
    const step = period * 1000 / 360;
    return Array.from({length:361}, (_,i) => positionAt(ms + (i - 180) * step));
  }

  return {epoch, source, provider, staleAt, period, time, at, positionAt, trajectory};
}

let pending;
export function loadOrbit() {
  if (!pending) {
    const now = Date.now();
    pending = elements(now).then(data => orbitFor(data,now)).finally(() => { pending = null });
  }
  return pending;
}
