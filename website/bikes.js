// GBFS data from the operators, queried directly by the browser.
const ccBy = {
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
};

export const sources = [
  {
    city: "Toronto",
    provider: "Bike Share Toronto",
    url: "https://open.toronto.ca/dataset/bike-share-toronto/",
    license: "Contains information licensed under the Open Government Licence – Toronto.",
    licenseUrl: "https://open.toronto.ca/open-data-licence/",
    base: "https://tor.publicbikesystem.net/ube/gbfs/v1/en/",
    suffix: "",
  },
  {
    city: "Barcelona",
    provider: "AMBici",
    url: "https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_bs/gbfs.json",
    license: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    base: "https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_bs/en/",
  },
  {
    city: "Oslo",
    provider: "Oslo City Bike",
    url: "https://oslobysykkel.no/en/open-data",
    license: "Contains data under the Norwegian licence for Open Government data (NLOD) distributed by Oslo City Bike.",
    licenseUrl: "https://data.norge.no/nlod/en/2.0",
    base: "https://gbfs.urbansharing.com/oslobysykkel.no/",
  },
  {
    city: "Tokyo",
    provider: "DOCOMO Bike Share via ODPT",
    url: "https://api-public.odpt.org/api/v4/gbfs/docomo-cycle-tokyo/gbfs.json",
    ...ccBy,
    base: "https://api-public.odpt.org/api/v4/gbfs/docomo-cycle-tokyo/",
  },
  ...["Auckland", "Wellington"].map(city => {
    const base = `https://data.rideflamingo.com/gbfs/3/${city.toLowerCase()}/`;
    return { city, provider: "Flamingo", url: base + "gbfs.json", ...ccBy, base };
  }),
];

// GBFS 1 and 2 use epoch seconds. Version 3 uses ISO 8601.
function timestamp(value) {
  if (typeof value === "number") return value * 1000;
  return typeof value === "string" ? Date.parse(value) : NaN;
}

function fresh(time, now) {
  return time >= now - 5 * 60_000 && time <= now + 60_000;
}

// Share in-flight requests and respect each feed's TTL. Station locations
// change infrequently, so reuse them for at least an hour in this tab.
const cache = new Map();

async function getFeed(url, minimumSeconds) {
  const existing = cache.get(url);
  if (existing && Date.now() < existing.expires) return existing.promise;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  const entry = { expires: Infinity };
  entry.promise = fetch(url, { signal: controller.signal, credentials: "omit" })
    .then(response => {
      if (!response.ok) throw new Error(`GBFS request failed (HTTP ${response.status})`);
      return response.json();
    })
    .then(feed => {
      if (!Array.isArray(feed?.data?.stations) || !Number.isInteger(feed.ttl) || feed.ttl < 0) {
        throw new Error("Invalid GBFS station feed");
      }
      entry.expires = Date.now() + Math.max(minimumSeconds, feed.ttl) * 1000;
      return feed;
    })
    .catch(error => {
      cache.delete(url);
      throw error;
    })
    .finally(() => clearTimeout(timer));
  cache.set(url, entry);
  return entry.promise;
}

function enabled(flag) {
  return flag === true || flag === 1;
}

// Each city is independent. A rejected request means missing coverage,
// while a successful empty result means no fresh, rentable vehicles.
export async function loadCity(source) {
  const { base, suffix = ".json", city } = source;
  const [info, status] = await Promise.all([
    getFeed(base + "station_information" + suffix, 3600),
    getFeed(base + "station_status" + suffix, 0),
  ]);
  const now = Date.now();
  const time = timestamp(status.last_updated);
  if (!fresh(time, now)) throw new Error(`No current station status for ${city}`);

  const locations = new Map();
  for (const station of info.data.stations) {
    if (!station?.station_id) continue;
    const { lat, lon, name } = station;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 ||
        !Number.isFinite(lon) || Math.abs(lon) > 180) continue;
    const label = Array.isArray(name) ? name[0]?.text : name;
    locations.set(station.station_id, {
      lat, lon, name: typeof label === "string" && label.trim() ? label.trim() : city,
    });
  }

  const records = [];
  for (const station of status.data.stations) {
    const location = locations.get(station?.station_id);
    if (!location || !enabled(station.is_installed) || !enabled(station.is_renting)) continue;
    const count = station.num_vehicles_available ?? station.num_bikes_available;
    const reported = timestamp(station.last_reported);
    if (!Number.isSafeInteger(count) || count <= 0 || !fresh(reported, now)) continue;
    records.push({ ...location, count, time: reported });
    locations.delete(station.station_id);
  }
  return { time, records };
}
