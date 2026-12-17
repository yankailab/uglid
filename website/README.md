# UGLID portal

The [portal](https://yankailab.github.io/uglid/) runs in the browser. Drag Earth to rotate it. Use the mouse wheel or pinch with two fingers to zoom. Select a cube or its label to explore the cell hierarchy. **Browse cells** also lets you find a report by place, station, UGLID or hex key.

## Follow a report through the grid

Each wireframe is the actual bounding cube of a prefix of the selected Morton path. **L0** is the 134,217.728 km root cube, centred at Earth's centre. Each successive cube has half its parent's edge length. The labels show the nearest levels as the camera moves. The globe fades at close range so the wireframes remain visible. The dot marks the selected cell's most recent report.

The tour stops at the feed's indexed resolution. Pause it by dragging, scrolling or pinching. Use the slider or arrows to explore a particular level, or select **Root** and **Occupied cell** to jump to either end. **View report** shows the records and the exact 128-bit key. With reduced motion enabled, the tour waits at the root until you press **Play path**.

When the globe has keyboard focus, the arrow keys rotate it, **+** and **−** zoom, **Space** toggles playback and **Enter** selects the highlighted cell or opens its report. In the hierarchy, **Home** returns to the root, **End** goes to the occupied cell and **Escape** restores the previous globe view.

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

[Three.js 0.185.1](https://www.npmjs.com/package/three/v/0.185.1) renders the WGS 84 ellipsoid and wireframes in a shared ECEF coordinate system. The two minified ES modules are served locally under the [MIT license](assets/three/LICENSE), copyright © 2010–2026 three.js authors. Browsers without WebGL2 use a Canvas fallback with the same camera and cell bounds.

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
