# UGLID portal

The [portal](https://yankailab.github.io/uglid/) runs in the browser. Drag Earth to rotate it, select a cube to inspect its address, or use **Browse cells** to find a report by place, station, UGLID or hex key. The arrow keys rotate the focused globe, **+** and **−** zoom, **Space** toggles rotation and **Enter** opens the highlighted cell.

## How the globe measures occupancy

Each source position is projected to WGS 84 ellipsoidal height zero. [uglid.js](uglid.js) converts it to ECEF and encodes a Draft 1.3 voxel. [data.js](data.js) groups the reports by that UGLID in memory. Counts beside the layer buttons are distinct occupied cells. For a selected cell, the globe shows the latest report's position and the total number of vehicles or events in the cell.

| Layer | Cell edge | What gets counted | Refresh |
| --- | --- | --- | --- |
| Shared vehicles | L18 · 512 m | Rentable vehicles reported available at stations and virtual parking zones within five minutes | Every two minutes |
| Earthquakes | L14 · 8.192 km | [USGS earthquake](https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson) epicentres in the preceding 24 hours | Every minute |

Only places covered by the feeds have reports. An empty area can mean missing coverage. Cubes are enlarged for visibility and nearby markers can overlap. The cell list retains every occupied address in the selected layers.

[The vehicle feeds](bikes.js) use public GBFS station information and status data. Their reported counts are aggregated by cell. Station totals do not identify individual vehicles.

- [Bike Share Toronto](https://open.toronto.ca/dataset/bike-share-toronto/) · Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).
- [AMBici in metropolitan Barcelona](https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_bs/gbfs.json) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- [Oslo City Bike](https://oslobysykkel.no/en/open-data) · Contains data under the [Norwegian licence for Open Government data (NLOD)](https://data.norge.no/nlod/en/2.0) distributed by Oslo City Bike.
- [DOCOMO Bike Share in Tokyo via ODPT](https://api-public.odpt.org/api/v4/gbfs/docomo-cycle-tokyo/gbfs.json) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Flamingo in [Auckland](https://data.rideflamingo.com/gbfs/3/auckland/gbfs.json) and [Wellington](https://data.rideflamingo.com/gbfs/3/wellington/gbfs.json) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The **Data sources & credits** panel shows each feed's status and UTC timestamp. A failed or stale vehicle feed is omitted. If the USGS feed is unavailable, the earthquake layer is labelled **Snapshot** and displays a [saved USGS sample](snapshot.json) with its original timestamp and 24-hour window.

## Artwork

The primary colour is `#008BC8`. The globe combines NASA Earth Observatory [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) terrain by Reto Stöckli, NASA GSFC, with [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) lights by Joshua Stevens using Suomi NPP VIIRS data. Both images are static. The illumination is illustrative. [Space Grotesk](assets/Space-Grotesk-OFL.txt) is distributed under the SIL Open Font License.

## Build and test

From the repository root, run the following commands with Bash, Python 3 and Node.js 22.7 or later.

```sh
node --test website/tests.mjs
output=$(mktemp -d)
website/build.sh "$output/uglid"
python3 -m http.server 4173 --bind 127.0.0.1 --directory "$output"
```

Open [the local portal](http://127.0.0.1:4173/uglid/). GitHub Pages serves the contents of the generated `uglid/` directory at the root of the `gh-pages` branch. The build uses the repository PDFs and copies the standalone explorer to `explorer/index.html`.
