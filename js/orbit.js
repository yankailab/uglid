// CelesTrak GP data for the ISS (ZARYA), propagated locally with SGP4.
// https://celestrak.org/NORAD/documentation/gp-data-formats.php
import { json2satrec, sgp4, gstime, eciToEcf } from "./vendor/satellite/satellite.min.js";

const url = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON";
const cacheKey = "uglid.iss.gp.v1";
const hour = 3_600_000;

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

function available(cached,now) {
  let best = {record:snapshot, source:"snapshot"};
  if (cached && (!valid(snapshot,now) || epochOf(cached) >= epochOf(snapshot))) {
    best = {record:cached, source:"cache"};
  }
  return best;
}

// Show the last valid orbit immediately, even while the network is pending.
export function initialOrbit(now = Date.now()) {
  const record = readCache()?.record;
  return orbitFor(available(valid(record,now) ? record : null,now),now);
}

async function elements(now) {
  const cache = readCache();
  const cached = valid(cache?.record, now) ? cache.record : null;
  let best = available(cached,now);
  // CelesTrak asks clients to fetch at most once per two hours. Cache the
  // elements and the time of the last response, including rate-limit replies.
  if ((cached || cache?.record === null) && Number.isFinite(cache.checked)) {
    const age = now - cache.checked;
    if (age >= 0 && age < 2 * hour) return best;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, {signal:controller.signal, referrerPolicy:"no-referrer"});
    const data = response.ok ? await response.json().catch(() => null) : null;
    if (Array.isArray(data) && data.length === 1 && valid(data[0], now) &&
        (!valid(best.record, now) || epochOf(data[0]) >= epochOf(best.record))) {
      best = {record:data[0], source:"celestrak"};
    }
    pageCache = {checked:now, record:best.source === "snapshot" ? null : best.record};
    localStorage.setItem(cacheKey, JSON.stringify(pageCache));
  } catch { /* An outage or timeout should not disable the globe. */ }
  finally { clearTimeout(timer) }
  return best;
}

function orbitFor({record, source}, now) {
  const sat = json2satrec(record);
  const epoch = epochOf(record);
  const period = 86400 / record.MEAN_MOTION; // seconds
  const staleAt = ms => Math.abs(ms - epoch) > 72 * hour;

  // Convert wall time once before calling at() or trajectory(). Old elements
  // animate a labelled example near their epoch, never a distant prediction.
  function time(wallMs) {
    return staleAt(wallMs) ? epoch + (wallMs - now) % (period * 1000) : wallMs;
  }

  function at(ms) {
    if (!Number.isFinite(ms)) throw new RangeError("Expected a finite Unix time in milliseconds.");
    const state = sgp4(sat, (ms - epoch) / 60000);
    if (!state) throw new RangeError("Cannot propagate the ISS at this time.");
    const gmst = gstime(ms / 86400000 + 2440587.5);
    const metres = vector => {
      const {x,y,z} = eciToEcf(vector, gmst);
      return [x * 1000, y * 1000, z * 1000];
    };
    const xyz = metres(state.position);
    // Rotate the inertial tangent into ECEF axes for model orientation. This is
    // orbital velocity in m/s, not the derivative of the ground-relative track.
    const velocity = metres(state.velocity);
    return {xyz, velocity, speed:Math.hypot(...velocity) / 1000};
  }

  function trajectory(ms) {
    // Rotate each sample at its own time. The endpoints do not coincide because
    // Earth turns during an orbit, so the renderer must leave this curve open.
    const step = period * 1000 / 360;
    return Array.from({length:361}, (_,i) => at(ms + (i - 180) * step).xyz);
  }

  return {epoch, source, staleAt, period, time, at, trajectory};
}

let pending;
export function loadOrbit() {
  if (!pending) {
    const now = Date.now();
    pending = elements(now).then(data => orbitFor(data,now)).finally(() => { pending = null });
  }
  return pending;
}
