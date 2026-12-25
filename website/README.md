<picture>
  <source media="(prefers-color-scheme: dark)" type="image/svg+xml" srcset="assets/logo/UGLID-logo-white.svg">
  <source type="image/svg+xml" srcset="assets/logo/UGLID-logo-black.svg">
  <img src="assets/logo/web/UGLID-logo-black.png" alt="UGLID" width="215">
</picture>

# Universal Geolocation ID portal

The [homepage](https://yankailab.github.io/uglid/) introduces the grid, links to the Draft 1.3 specifications and illustrated guide, and opens three [interactive explorers](https://yankailab.github.io/uglid/#explorers). Each explorer lets you change the cell size, show or hide the grid, reset the camera and open the selected UGLID.

## Camera journey

[City in the Mist](js/journey/timeline.js) opens in orbit above San Francisco. The camera holds for two seconds as Earth rotates. During the three-second descent, Earth becomes a faceted blue sphere and a fictional city comes into view. The [camera](js/journey/flight.js) follows the [QTX-3 drone](assets/journey/README.md) between buildings, across a garden and into the Steel Babel Tower. The drone climbs through the hollow shaft and emerges above the crown. The camera then pulls back to orbit to complete the 49-second loop.

The level, side length and address describe the cell in focus. Around the drone, the grid reaches L32 (31.25 mm). The [city grid](js/journey/grid.js) uses finer cells near the flight path and coarser ones in the distance, skipping tiles outside the camera view. Bold edges mark occupied cells along the route ahead of the QTX-3. They follow the bend into the tower and then climb the shaft. The highlight fades before the drone reaches each cell, while the address continues to track the drone itself.

The page scrolls independently of the camera. Rendering pauses offscreen and in hidden tabs. With reduced motion enabled, the opening globe stays still and the city and drone are skipped. If the browser cannot create a WebGL 2 context, the page shows a static Earth and stars without downloading Three.js, the night texture or the drone model. Direct links to the introduction, specifications and explorers defer the journey download until the hero enters view. A [worker](js/journey/grid-worker.js) builds the [city meshes](js/journey/city.js) and [occupied cells](js/journey/grid-build.js) in the background. If workers are unavailable, the browser runs the same calculation on the main thread.

## Explore a split

[Earth mode](https://yankailab.github.io/uglid/globe.html) opens at **UGLID1-L5-16667** in downtown Seattle (47.6062° N, 122.3321° W, zero ellipsoidal height). Click or tap the globe to select a new point. The selected child is blue and the pin is orange. Each number from 0 to 7 gives the XYZ Morton digit of a child.

- Drag to rotate at L1–L6 or pan from L7 onward. Shift-drag rotates at any level. The wheel zooms around the pointer and a pinch zooms around the midpoint of your fingers. Moving the camera preserves the selection. Picking a new point from L7 onward leaves the imagery stationary.
- Select the coordinates to centre the point, or **Reset camera** to return to that point at L5. The inset globe also accepts picks. Switching to ISS and back preserves the Earth selection and zoom.
- **Root split** shows all eight L1 children. Use the slider, the scale shortcuts or **Zoom** to follow the pin through L40. Zoom advances one level every two seconds. Pause and resume at any time. Reduced motion disables the initial rotation and steps between levels during playback.
- Open [street scale](https://yankailab.github.io/uglid/globe.html#street-scale) at L20 (128 m) or follow the [guide example](https://yankailab.github.io/uglid/globe.html#guide-example) from L25 to L27 through children 3, 2 and 5. Open **Address & Morton path** to see the canonical address, hexadecimal key, grid indices, parent and bits behind each digit.

With the scene focused, the arrow keys rotate or pan, **+** and **−** change levels, **Space** toggles playback and **Enter** opens the address. **Home** frames the root split, **End** goes to L40 and **Escape** closes the dialog or exits full screen.

## Track ISS

[ISS mode](https://yankailab.github.io/uglid/globe.html#iss) opens a close-up of the International Space Station, NORAD 25544, at L23. Earth turns counterclockwise around +Z. The dashed arc traces the previous half orbit and the solid arc predicts the next half. The path stays open because Earth rotates between samples. The far arc dims behind Earth. The station stays visible, even on the far side.

Drag to orbit. Right-drag, Shift-drag or move two fingers together to pan. Scroll, pinch or use **+** and **−** to move between L5 and L23. **Reset camera** or **Home** restores the L6 overview. **End** returns to L23. **Space** or the pause button freezes the orbit while you inspect the grid.

Select the UGLID or press **Enter** to capture the station’s estimated centre address, UTC time, orbital element epoch, 128-bit key and occupied cells. The dialog keeps the sample fixed even when tracking continues or the grid is hidden.

[The surface grid](js/surface-grid.js) traverses the Earth-fixed octree from the root, keeping cells that intersect the WGS 84 ellipsoid. It skips the back and offscreen cells, combines shared edges and uses coarser cells where finer ones would crowd the horizon. The station’s bright cells always use the level shown on the toolbar.

The browser checks for [CelesTrak GP data](https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON) when ISS mode opens. If the request fails, times out or returns unusable or older data, the browser requests [ISS two-line elements](https://api.wheretheiss.at/v1/satellites/25544/tles) from [Where the ISS at?](https://wheretheiss.at/w/developer). It checks the station identity, checksums and epoch before using the new orbit. The browser caches the latest valid elements and rechecks them after two hours in line with [CelesTrak’s guidance](https://celestrak.org/NORAD/documentation/gp-data-formats.php).

[The propagator](js/orbit.js) uses a local ESM bundle of [satellite.js 7.2.0](https://www.npmjs.com/package/satellite.js/v/7.2.0) ([MIT license](js/vendor/satellite/LICENSE)). SGP4 predicts a TEME position for each UTC timestamp. A Greenwich sidereal rotation gives approximate Earth-fixed coordinates, converted from kilometres to metres before UGLID encoding.

While the requests are pending or if both feeds fail, tracking uses cached elements or a bundled snapshot. Elements more than 72 hours from the current time produce a labelled **ISS replay** near their epoch. Estimates can drift, especially after manoeuvres. The grid resolution does not measure positional accuracy.

[The simplified NASA model](assets/iss/README.md) is 97,260 bytes. The truss spans 109 m across the direction of flight, with local vertical pointing away from Earth. This pose is illustrative and the model depicts an earlier configuration. [The occupancy calculation](js/occupancy.js) tests the true-size mesh against half-open Earth-fixed cells in that pose. The L23 limit (16 m per side) keeps the full station visible and bounds the cost of testing intersections on phones.

At a distance the station is enlarged for visibility. The [orbital renderer](js/flight-scene.js) calculates the trajectory and occupancy at physical scale. An orange dot marks the estimated centre when the model is offset. Close up the model appears at its calculated position and scale.

## Aircraft MRO

In the [maintenance explorer](https://yankailab.github.io/uglid/mro.html), switch between the A350 stand, the 787 hangar and an overview of both. Drag to orbit, scroll or pinch to zoom, and Shift-drag, right-drag or use two fingers to pan. Choose a machine label or select a unit in the equipment list to follow its sensor. **Space** pauses both areas. Once the camera settles, the paused view redraws only on input or resize.

**Replay near miss** shows crane C01 stopping short of the A350 fuselage or deck W01 stopping above the 787 wing. Only cells that would conflict on the proposed move turn red. The display spans L25–L29. Static surfaces reuse their L28 cells for coarser levels and cache the finer L29 surface. Adjacent cells share a single rendered edge. The simulation keeps checking occupancy at L28 (50 cm) even with the grid hidden. The geometry and movement are illustrative and unsuitable for operational clearance.

## Landscape

The [Cesium explorer](https://yankailab.github.io/uglid/landscape.html) covers the Eiffel Tower, Golden Gate Bridge, Sydney Opera House and Mount Fuji. Tap a surface to select a gold cell, then choose **Selected cell** for a close-up. Use **+** and **−** to change levels between L17 and L27. The mountain button toggles ground coverage at built landmarks.

Each destination’s elevation grid loads when you select it or a terrain tile needs it. Subsequent visits reuse the grid. Cyan cells intersect the models and blue cells sample nearby ground or water. At finer levels the grid covers a smaller area around the selection. The count includes only the displayed cells. See the [terrain, buildings and software credits](assets/landscape/README.md) for data sources and limitations.

## Earth grid geometry

[The grid](js/grid.js) uses the Earth-centred, Earth-fixed (ECEF) axis directions. The axes cross at ECEF (0, 0, 0). The eight children share 27 vertices and 54 edges. The renderer projects each vertex through the Three.js camera, then shades each edge from end to end according to its depth within the parent. Each edge gets a single gradient stroke.

[Earth occlusion](js/occlusion.js) tests each line of sight against the WGS 84 ellipsoid at zero height. It uses the same surface as the imagery and point selection. The Three.js shader checks each face pixel, and the wireframe uses the exact interval of each edge behind Earth. The renderer checks each number at the centre of its cell and clips the L0 axes to the visible area on both globes. Covered faces retain 18% of their usual opacity. Covered axes, edges and numbers retain 32%, or 40% for the selected cell’s edges and number. The Canvas fallback uses the same edge intersections to trace the covered parts of the selected faces.

[Point selection](js/pick.js) intersects an orthographic camera ray with the WGS 84 ellipsoid. Surface picks use zero ellipsoidal height. [The encoder](js/uglid.js) converts the point to ECEF metres and identifies the containing half-open cube. [The renderer](js/earth.js) subtracts the camera target before sending vertices to the GPU to retain precision down to L40. The surface shader uses the same ellipsoid intersection as point selection. It evaluates the visible portion of Earth in a screen-sized buffer. The deepest cell measures 0.1220703125 mm per side. The resolution of a screen pick depends on the zoom and display.

## Earth mode imagery

The map spans the full width of the page. The camera keeps the active split clear of the controls. [Tile selection](js/imagery.js) samples the visible ellipsoid, chooses a Web Mercator resolution and prioritizes the centre of the view. [Three.js](js/tile-mesh.js) projects subdivided tiles into the same Earth-centred frame as the cells. The Canvas fallback uses the same imagery and blends it per pixel.

| Area | Source |
| --- | --- |
| Global, within the Web Mercator latitude limit | [EOxCloudless 2016](https://cloudless.eox.at/) by [EOX IT Services GmbH](https://maps.eox.at/), modified Copernicus Sentinel data 2016, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), about 10 m per pixel |
| Contiguous United States | [USGS and USDA, The National Map](https://www.usgs.gov/programs/national-geospatial-program/national-map), including NAIP |
| New York State | [NYS ITS Geospatial Services](https://gis.ny.gov/orthoimagery) |
| Metropolitan France | [IGN France, BD ORTHO](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-ORTHO) |
| Netherlands | [Beeldmateriaal.nl](https://www.beeldmateriaal.nl/) via PDOK, CC BY 4.0 |
| Austria | Grundkarte: [basemap.at](https://basemap.at/), CC BY 4.0 |
| Japan | [国土地理院 (GSI Japan)](https://maps.gsi.go.jp/development/ichiran.html#seamlessphoto) |
| Taiwan | [內政部國土測繪中心 (NLSC)](https://maps.nlsc.gov.tw/S09SOA/), Taiwan e-Map orthophoto |

The browser requests visible tiles from these providers over HTTPS, which reveals the requested map area to them. The viewer reprojects the images and adjusts their colour. Third-party imagery remains subject to the provider's terms and is not bundled in this repository. The imagery is historical and has no elevation model. At survey edges, near the poles or when a service fails, the viewer can fall back to coarser imagery or the local NASA maps. Zooming beyond the resolution of the photos brings back the fine reference grid.

## Artwork

The site uses the original [SVG logos](assets/logo/) for the masthead and [3D decals](js/branding.js). The aircraft use black lettering on the light fuselage and the blue emblem on both sides of the tail. Hangar signs use white lettering. The [860 × 240 PNGs](assets/logo/web/) provide fallbacks without downloading the full-resolution artwork.

[Three.js 0.185.1](https://www.npmjs.com/package/three/v/0.185.1) renders the WGS 84 ellipsoid and wireframes in a shared ECEF coordinate system. The two minified ES modules are served locally under the [MIT license](js/vendor/three/LICENSE), copyright © 2010–2026 three.js authors. The globe explorer provides Canvas fallbacks for Earth and the ISS. The homepage journey, aircraft maintenance and landscape scenes require WebGL 2.

The primary colour is `#008BC8`. The globe combines NASA Earth Observatory [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) terrain by Reto Stöckli, NASA GSFC, with [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) lights by Joshua Stevens using Suomi NPP VIIRS data. The maps have a fixed resolution. At fine scales a single texture pixel can cover the view, so [latitude and longitude lines](js/graticule.js) provide surface references. The illumination is illustrative.

The portal self-hosts the Latin variable font for [Google Sans Flex](https://fonts.google.com/specimen/Google+Sans+Flex) under the [SIL Open Font License](assets/fonts/GoogleSansFlex-OFL.txt). Both voxel diagrams embed subsets of the same font. Section headings use weight 500. Hero and card titles use 550. The focus cell address, explorer addresses and Morton digits use tabular numerals.

## Website files

| Page | Entry module | Styles |
| --- | --- | --- |
| [Homepage](index.html) | [portal.js](js/portal.js), [journey/main.js](js/journey/main.js) | [home.css](css/home.css), [journey.css](css/journey.css) |
| [Earth and ISS](globe.html) | [explorer.js](js/explorer.js) | [globe.css](css/globe.css) |
| [Aircraft MRO](mro.html) | [mro/main.js](js/mro/main.js) | [mro.css](css/mro.css) |
| [Landscape](landscape.html) | [landscape.js](js/landscape.js) | [landscape.css](css/landscape.css) |

All four pages share the [theme](css/site.css) and [navigation and dialogs](js/ui.js). The three explorers share [explorers.css](css/explorers.css). The [airport](js/airport/) and [hangar](js/hangar/) modules supply the aircraft, equipment and structures for the MRO explorer. The [globe explorer](js/explorer.js) loads [Earth](js/globe.js) and [ISS tracking](js/iss.js) on first use and retains both cameras when switching modes. The two views share [one renderer and one set of Earth textures](js/planet-layer.js).

The [assets](assets/) directory holds the font, imagery, QTX-3 and ISS models and terrain data. Third-party libraries and their licenses live in [js/vendor/](js/vendor/). The [tests](tests/) check the application and verify that the four pages reach every first-party script and stylesheet, including dynamically loaded modules.

The city, aircraft and landscape use the same [triangle-to-cell calculation](js/voxel.js). It tests the mesh surface against grid cells and returns each occupied cell once. The city and landscape supply Earth-fixed coordinates. The MRO scene measures offsets from a nearby grid corner on the same axes to preserve precision.

## Automatic publishing

[Publish website](../.github/workflows/pages.yml) runs on every push to `main`. It runs the website tests, builds the site in a clean directory and commits changed output to `gh-pages`. GitHub Pages serves the root of that branch. The workflow uses an existing Pages build for the same commit when available, requests one when needed and waits for GitHub to confirm publication.

To retry a deployment, open [Publish website in Actions](https://github.com/yankailab/uglid/actions/workflows/pages.yml), choose **Run workflow** and select `main`. The workflow uses GitHub’s built-in token with write access to repository contents and Pages.

## Build and test

From the repository root, run the following commands with Bash, Python 3 and Node.js 22.7 or later.

```sh
node --test website/tests/*.test.mjs
output=$(mktemp -d)
website/build.sh "$output/uglid"
python3 -m http.server 4173 --bind 127.0.0.1 --directory "$output"
```

Open the local [homepage](http://127.0.0.1:4173/uglid/) or [explorer](http://127.0.0.1:4173/uglid/globe.html). The build publishes the three Draft 1.3 specifications, illustrated guide, overview diagram and runtime assets. It leaves the full-size and stacked source artwork in the repository. Use a separate output directory. Rebuilding there clears known retired paths and preserves unrelated files.

Older `explorer/` bookmarks and homepage links ending in `#explorer`, `#street-scale` or `#guide-example` redirect to the corresponding view on `globe.html`. The [standalone explorer](../guide/UGLID_Voxel_Explorer_Draft_1.3.html) remains available offline.
