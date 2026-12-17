import { sources, loadCity } from "./bikes.js";
import { fromWGS84 } from "./uglid.js";

const USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";
const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

async function earthquakes(snapshot = false) {
  const url = snapshot ? new URL("./snapshot.json", import.meta.url) : USGS;
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`USGS request failed (HTTP ${response.status})`);
  const data = await response.json();
  const time = data?.metadata?.generated;
  const now = Date.now();
  if (!Array.isArray(data?.features) || !Number.isSafeInteger(time) || time <= 0 ||
      (!snapshot && (time < now - 5 * MINUTE || time > now + MINUTE))) {
    throw new Error("Missing or stale USGS data");
  }

  // A dated example keeps its original 24-hour window even when viewed later.
  const end = snapshot ? time : now;
  const records = [];
  for (const feature of data.features) {
    const p = feature?.properties;
    const point = feature?.geometry;
    if (p?.type !== "earthquake" || point?.type !== "Point" ||
        !Array.isArray(point.coordinates)) continue;
    const [lon, lat] = point.coordinates;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 ||
        !Number.isFinite(lon) || Math.abs(lon) > 180 ||
        !Number.isSafeInteger(p.time) || p.time <= end - DAY || p.time > end) continue;
    const name = typeof p.place === "string" && p.place.trim() ? p.place.trim() : "Epicentre";
    const record = { lat, lon, name, count: 1, time: p.time };
    if (Number.isFinite(p.mag)) record.mag = p.mag;
    records.push(record);
  }
  return { time, records, snapshot };
}

function groupCells(streams) {
  const now = Date.now();
  const cells = new Map();
  for (const { name, kind, level, rows, status, time } of streams) {
    const end = status === "snapshot" ? time : now;
    const cutoff = end - (kind === "quake" ? DAY : 5 * MINUTE);
    for (const { id, hex, record } of rows) {
      if (record.time <= cutoff) continue;
      let cell = cells.get(id);
      if (!cell) {
        cell = { kind, id, hex, level, count: 0, time: 0, records: [] };
        if (status === "snapshot") cell.snapshotTime = time;
        cells.set(id, cell);
      }
      if (record.time > cell.time) {
        cell.lat = record.lat;
        cell.lon = record.lon;
        cell.time = record.time;
        cell.title = kind === "quake" ? record.name : name;
      }
      cell.count += record.count;
      cell.records.push(record);
    }
  }
  for (const cell of cells.values()) cell.records.sort((a, b) => b.time - a.time);
  return Array.from(cells.values());
}

export function startFeeds(callback) {
  let stopped = false;
  let example;
  const streams = [
    {
      name: "USGS", kind: "quake", level: 14,
      async load() {
        try {
          return await earthquakes();
        } catch {
          example ??= await earthquakes(true);
          return example;
        }
      },
    },
    ...sources.map(source => ({
      name: source.city, kind: "bike", level: 18, load: () => loadCity(source),
    })),
  ].map(stream => ({ ...stream, time: null, status: "loading", rows: [] }));

  function publish() {
    if (stopped) return;
    const feeds = streams.map(({ name, time, status }) => ({ name, time, status }));
    callback({ cells: groupCells(streams), feeds, snapshot: streams[0].status === "snapshot" });
  }

  async function refresh(stream) {
    if (stream.pending) return;
    stream.pending = true;
    try {
      const { time, records, snapshot } = await stream.load();
      // Compute addresses only for the feed that changed. Both layers use
      // surface positions, including the epicentre of each earthquake.
      stream.rows = records.map(record => {
        const { id, hex } = fromWGS84(record.lat, record.lon, 0, stream.level);
        return { id, hex, record };
      });
      stream.time = time;
      stream.status = snapshot ? "snapshot" : "ok";
    } catch {
      stream.rows = [];
      stream.time = null;
      stream.status = "failed";
    }
    stream.pending = false;
    publish();
  }

  publish();
  const timers = streams.map(stream => {
    refresh(stream);
    return setInterval(() => refresh(stream), stream.kind === "quake" ? MINUTE : 2 * MINUTE);
  });
  return () => {
    stopped = true;
    timers.forEach(clearInterval);
  };
}
