<picture>
  <source media="(prefers-color-scheme: dark)" type="image/svg+xml" srcset="assets/logo/UGLID-logo-white.svg">
  <source type="image/svg+xml" srcset="assets/logo/UGLID-logo-black.svg">
  <img src="assets/logo/web/UGLID-logo-black.png" alt="UGLID" width="215">
</picture>

# Universal Geolocation ID portal

The [homepage](https://yankailab.github.io/uglid/) follows a continuous camera journey from the International Space Station to an engine fastener at Hong Kong International Airport. The camera runs independently of scrolling. The [Explorers section](https://yankailab.github.io/uglid/#explorers) links to the [globe](globe.html), [aircraft maintenance](mro.html) and [landscape](landscape.html) scenes.

## Camera journey

The [flyby](js/journey/flyby.js) reaches L23 at the station. As the ISS recedes, Hong Kong fills the frame. The two views meet at L15. A [background worker](js/journey/terrain-cells.js) calculates terrain cells in advance while the browser prepares the airport textures. If workers are unavailable, the renderer calculates cells from the same triangles on demand.

The [route](js/journey/route.js) follows the departing A350, then an inspection scanner. A drone crosses one wing and flies along the fuselage into the 787 hangar. The view widens during the flight while the grid stays at L28 (50 cm). After the robot seats a [flush nacelle panel stud](assets/journey/README.md#nacelle-panel-fastener) and retracts the driver, the camera zooms in on an inner corner of the hex socket at L40 (about 0.122 mm per side), then pulls straight back and returns to orbit.

## Explore a split

Select **Earth** in the [globe explorer](globe.html) to pick a point. The initial view opens at **UGLID1-L5-16667**, with the pin in downtown Seattle (47.6062° N, 122.3321° W) at zero ellipsoidal height. Click or tap Earth to pick a new point.

The point explorer starts rotating automatically. Use the pause button to stop it and the rotation button to start again. Picking a point, dragging or zooming stops rotation. The street and guide examples open still, as does the point explorer when your device requests reduced motion.

Drag to rotate the globe at L1–L6. From L7 onward, drag with a mouse or one finger to pan. The grid and orange dot move with the imagery.

Use the mouse wheel to zoom around the location under the pointer. On a touchscreen, spread or pinch two fingers around the location you want to inspect. It follows the midpoint between your fingers as they move. When you lift them, the view settles at the nearest octree level.

Panning and zooming preserve the selected coordinates. From L7 onward, clicking or tapping the map updates the pin and grid while the imagery stays in place. Use the coordinates button to centre the selected cell at the current level.

The X, Y and Z axes span the L0 root cube at every level. They meet at Earth’s centre and extend 67,108,864 m in each direction. The main view clips the axes at the edges of the viewing area. When the origin is offscreen, the small globe shows the axis directions. The arrows point along positive X (red), Y (green) and Z (blue), with dashed lines in the negative directions. Near edges are brighter than distant ones. The selected child has a cyan outline and blue faces. Cell faces, edges, numbers and axes fade where Earth blocks them. The orange pin stays highlighted even when it moves behind the globe.

When the globe grows beyond the screen, an overview in the upper right shows the same orientation and point. Its rectangle tracks the visible area until that area becomes smaller than the marker. You can also pick a point on the overview. **Reset camera** returns to the selected point at L5. Switching to ISS and back preserves the Earth selection and zoom.

- **Root split** shows all eight L1 children of the L0 root. The slider advances to L40, the deepest level in Draft 1.3.
- **[L20 · 128 m](https://yankailab.github.io/uglid/globe.html#street-scale)** jumps to street scale. Try L20 through L22 to inspect city blocks and buildings where detailed surveys are available.
- **Zoom** follows the selected point through the octree at two seconds per level. Pause and resume at any time. With reduced motion enabled, playback steps through the levels. The orange dot stays with the blue child. Each label is its XYZ Morton digit, from 0 to 7.
- The [guide example](https://yankailab.github.io/uglid/globe.html#guide-example) starts at L25. Follow children 3, 2 and 5 as you zoom to L27.
- Select the UGLID to open **Address & Morton path**. This shows the exact canonical address, hexadecimal wire ID, parent address, grid indices and the bits behind every digit.

With the scene focused, use the arrow keys to rotate or pan, **+** or **−** to zoom, **Space** to toggle playback and **Enter** to open the address. Hold **Shift** while dragging or using the arrow keys to rotate the globe at any level. **Home** frames the root split, **End** goes to L40 and **Escape** closes an open dialog or exits the expanded view.

## Track ISS

[ISS mode](https://yankailab.github.io/uglid/globe.html#iss) opens a close-up of the International Space Station, NORAD 25544, at L23. Earth turns counterclockwise around +Z. The dashed arc traces the previous half orbit and the solid arc predicts the next half. The path stays open because Earth rotates between samples. The far arc dims behind Earth. The station stays visible, even on the far side.

- Drag to orbit the globe. Use the right mouse button, Shift-drag or move two fingers together to pan. Scroll, pinch or use **+** and **−** to follow the ISS from L5 to L23. The toolbar shows the level and cell width in metres. At high zoom the small globe keeps the full orbit in view.
- Select the UGLID to capture its estimated centre address, UTC time, orbital element epoch, 128-bit key and occupied cells. The station keeps moving while the address panel shows that sample.
- Select **Reset camera** beside the full-screen button to centre Earth and restore the opening angle and zoom at L6. The ISS keeps moving. With the scene focused, **Home** does the same.
- Use the arrow keys to rotate or **Shift** and the arrow keys to pan. **End** zooms to L23. **Enter** opens the address. **Escape** closes the dialog or exits full screen.

[The surface grid](js/surface-grid.js) traverses the Earth-fixed octree from the root, keeping cells that intersect the WGS 84 ellipsoid. It skips the back and offscreen cells, combines shared edges and uses coarser cells where finer ones would crowd the horizon. The station’s bright cells always use the level shown on the toolbar.

The browser checks for [CelesTrak GP data](https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON) when the journey or ISS mode opens. If the request fails, times out or returns unusable or older data, the browser requests [ISS two-line elements](https://api.wheretheiss.at/v1/satellites/25544/tles) from [Where the ISS at?](https://wheretheiss.at/w/developer). It checks the station identity, checksums and epoch before using the new orbit. Both pages share the latest valid elements in a browser cache, rechecked after two hours in line with [CelesTrak’s guidance](https://celestrak.org/NORAD/documentation/gp-data-formats.php).

[The propagator](js/orbit.js) uses a local ESM bundle of [satellite.js 7.2.0](https://www.npmjs.com/package/satellite.js/v/7.2.0) ([MIT license](js/vendor/satellite/LICENSE)). SGP4 predicts a TEME position for each UTC timestamp. A Greenwich sidereal rotation gives approximate Earth-fixed coordinates, converted from kilometres to metres before UGLID encoding.

While the requests are pending or if both feeds fail, tracking uses cached elements or a bundled snapshot. Elements more than 72 hours from the current time produce a labelled **ISS replay** near their epoch. Estimates can drift, especially after manoeuvres. The grid resolution does not measure positional accuracy.

[The simplified NASA model](assets/iss/README.md) is 97,260 bytes. The truss spans 109 m across the direction of flight, with local vertical pointing away from Earth. This pose is illustrative and the model depicts an earlier configuration. [The occupancy calculation](js/occupancy.js) tests the true-size mesh against half-open Earth-fixed cells in that pose. The L23 limit (16 m per side) keeps the full station visible and bounds the cost of testing intersections on phones.

At a distance, a magnified version of the station fits inside its centre cell. Near a cell boundary it may shift slightly within that cell, with an orange dot marking the estimated centre if needed. The display adjustment never changes the trajectory, UGLID or occupied cells. Close up, the model appears at the calculated position and physical scale. Browsers without WebGL2 use a fixed rendering of the same model with the moving grid over it.

## Geometry

[The grid](js/grid.js) uses the Earth-centred, Earth-fixed (ECEF) axis directions. The axes cross at ECEF (0, 0, 0). The eight children share 27 vertices and 54 edges. The renderer projects each vertex through the Three.js camera, then shades each edge from end to end according to its depth within the parent. Each edge gets a single gradient stroke.

[Earth occlusion](js/occlusion.js) tests each line of sight against the WGS 84 ellipsoid at zero height. It uses the same surface as the imagery and point selection. The Three.js shader checks each face pixel, and the wireframe uses the exact interval of each edge behind Earth. The renderer checks each number at the centre of its cell and clips the L0 axes to the visible area on both globes. Covered faces retain 18% of their usual opacity. Covered axes, edges and numbers retain 32%, or 40% for the selected cell’s edges and number. The Canvas fallback uses the same edge intersections to trace the covered parts of the selected faces.

[Point selection](js/pick.js) intersects an orthographic camera ray with the WGS 84 ellipsoid. Surface picks use zero ellipsoidal height. [The encoder](js/uglid.js) converts the point to ECEF metres and identifies the containing half-open cube. [The renderer](js/earth.js) subtracts the camera target before sending vertices to the GPU to retain precision down to L40. The surface shader uses the same ellipsoid intersection as point selection. It evaluates the visible portion of Earth in a screen-sized buffer. The deepest cell measures 0.1220703125 mm per side. The resolution of a screen pick depends on the zoom and display.

## Satellite and aerial imagery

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

[Three.js 0.185.1](https://www.npmjs.com/package/three/v/0.185.1) renders the WGS 84 ellipsoid and wireframes in a shared ECEF coordinate system. The two minified ES modules are served locally under the [MIT license](js/vendor/three/LICENSE), copyright © 2010–2026 three.js authors. Browsers without WebGL2 use a Canvas fallback with the same camera and cell bounds.

The primary colour is `#008BC8`. The globe combines NASA Earth Observatory [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) terrain by Reto Stöckli, NASA GSFC, with [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) lights by Joshua Stevens using Suomi NPP VIIRS data. The maps have a fixed resolution. At fine scales a single texture pixel can cover the view, so [latitude and longitude lines](js/graticule.js) provide surface references. The illumination is illustrative.

The portal self-hosts [Geist Sans](https://www.npmjs.com/package/geist/v/1.10.0) under the [SIL Open Font License](assets/fonts/Geist-OFL.txt). The overview diagram and offline explorer embed subsets of the same variable font. Coordinates, addresses and Morton bits use a system monospace font.

## Website files

| Page | Entry module | Styles |
| --- | --- | --- |
| [Homepage](index.html) | [portal.js](js/portal.js), [journey/main.js](js/journey/main.js) | [home.css](css/home.css), [journey.css](css/journey.css), [portal.css](css/portal.css) |
| [Earth and ISS](globe.html) | [explorer.js](js/explorer.js) | [globe.css](css/globe.css), [explorer.css](css/explorer.css) |
| [Aircraft MRO](mro.html) | [mro/main.js](js/mro/main.js) | [mro.css](css/mro.css) |
| [Landscape](landscape.html) | [landscape.js](js/landscape.js) | [landscape.css](css/landscape.css) |

All four pages share the [theme](css/site.css) and [navigation and dialogs](js/ui.js). The three explorers share [explorers.css](css/explorers.css). The [airport](js/airport/) and [hangar](js/hangar/) modules supply the aircraft, equipment and structures for both the homepage journey and MRO. The [Earth controls](js/globe.js) and [ISS controls](js/hero.js) run inside [the globe explorer](js/explorer.js).

The [assets](assets/) directory holds the font, imagery, ISS model and terrain data. Third-party libraries and their licenses live in [js/vendor/](js/vendor/). The [tests](tests/) check the application and verify that the four pages reach every first-party script and stylesheet, including dynamically loaded modules and the terrain worker.

## Build and test

From the repository root, run the following commands with Bash, Python 3 and Node.js 22.7 or later.

```sh
node --test website/tests/*.test.mjs
output=$(mktemp -d)
website/build.sh "$output/uglid"
python3 -m http.server 4173 --bind 127.0.0.1 --directory "$output"
```

Open the local [homepage](http://127.0.0.1:4173/uglid/) or [explorer](http://127.0.0.1:4173/uglid/globe.html). GitHub Pages serves the contents of the generated `uglid/` directory at the root of the `gh-pages` branch. The build includes the repository PDFs. Older `explorer/` bookmarks and homepage links ending in `#explorer`, `#street-scale` or `#guide-example` redirect to the corresponding view on `globe.html`. The [standalone explorer](../guide/UGLID_Voxel_Explorer_Draft_1.3.html) remains available offline.
