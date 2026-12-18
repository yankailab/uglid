# UGLID portal

The [UGLID homepage](https://yankailab.github.io/uglid/) opens the Three.js voxel explorer at **UGLID1-L5-16667**, with the pin in downtown Seattle (47.6062° N, 122.3321° W) at zero ellipsoidal height. Click or tap Earth to pick a new point. All calculations run in your browser.

## Explore a split

The globe starts rotating on the homepage. Use the pause button to stop it and the rotation button to start again. Picking a point, dragging or zooming stops rotation. The street and guide examples open still, as does the homepage when your device requests reduced motion.

Drag to rotate the globe at L1–L6. From L7 onward, drag with a mouse or one finger to pan. The grid and orange dot move with the imagery.

Use the mouse wheel to zoom around the location under the pointer. On a touchscreen, spread or pinch two fingers around the location you want to inspect. It follows the midpoint between your fingers as they move. When you lift them, the view settles at the nearest octree level.

Panning and zooming preserve the selected coordinates. From L7 onward, clicking or tapping the map updates the pin and grid while the imagery stays in place. Use **Back to point** to centre the selected cell at the current level.

The X, Y and Z axes span the L0 root cube at every level. They meet at Earth’s centre and extend 67,108,864 m in each direction. The main view clips the axes at the edges of the viewing area. When the origin is offscreen, the small globe shows the axis directions. The arrows point along positive X (red), Y (green) and Z (blue), with dashed lines in the negative directions. Near edges are brighter than distant ones. The selected child has a cyan outline and blue faces. Cell faces, edges, numbers and axes fade where Earth blocks them. The orange pin stays highlighted even when it moves behind the globe.

When the globe grows beyond the screen, an overview in the upper right shows the same orientation and point. Its rectangle tracks the visible area until that area becomes smaller than the marker. You can also pick a point on the overview. **Earth view** returns to the selected point at L5. Scroll below the explorer for the specifications and illustrated guide. Returning via **Voxel explorer** preserves your point and level.

- **Root split** shows all eight L1 children of the L0 root. The slider advances to L40, the deepest level in Draft 1.3.
- **[L20 · 128 m](https://yankailab.github.io/uglid/#street-scale)** jumps to street scale. Try L20 through L22 to inspect city blocks and buildings where detailed surveys are available.
- **Zoom** follows the selected point through the octree at two seconds per level. Pause and resume at any time. With reduced motion enabled, playback steps through the levels. The orange dot stays with the blue child. Each label is its XYZ Morton digit, from 0 to 7.
- The [guide example](https://yankailab.github.io/uglid/#guide-example) starts at L25. Follow children 3, 2 and 5 as you zoom to L27.
- Select the UGLID box to copy the current address. **Address & Morton path** shows the exact canonical address, hexadecimal wire ID, parent address, grid indices and the bits behind every digit.

With the scene focused, use the arrow keys to rotate or pan, **+** or **−** to zoom, **Space** to toggle playback and **Enter** to open the address. Hold **Shift** while dragging or using the arrow keys to rotate the globe at any level. **Home** frames the root split, **End** goes to L40 and **Escape** closes an open dialog or exits the expanded view.

## Track ISS

[Track ISS](https://yankailab.github.io/uglid/#iss) follows the International Space Station, NORAD 25544. The dashed arc traces the previous half orbit. The solid arc predicts the next half. Earth rotates during each orbit, so the Earth-fixed path stays open.

- Select the orange marker or **Station view** to fly to the model. Use the slider, mouse wheel, pinch or **Zoom** to follow it from L5 through L23 (16 m cells). Drag to change the viewing angle. **Orbit view** returns to L5 and **Exit ISS** restores the previous Earth selection.
- The pause button on the globe freezes orbital time. With the globe focused, **P** does the same. Resuming returns to the current estimate. **Pause zoom** stops only the camera. The eye beside the cell count toggles the grid.
- The displayed UGLID identifies the cell containing the estimated station centre. **Address & Morton path** captures that instant, with UTC time, the epoch of the orbital elements, the 128-bit ID and a list of cells intersecting the model. The station can span cells in several octree branches.

The browser requests [CelesTrak GP data](https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON) only when tracking is requested. It caches the elements and rechecks after two hours in line with [CelesTrak’s guidance](https://celestrak.org/NORAD/documentation/gp-data-formats.php). [The propagator](orbit.js) uses a local ESM bundle of [satellite.js 7.2.0](https://www.npmjs.com/package/satellite.js/v/7.2.0) ([MIT license](assets/satellite/LICENSE)). SGP4 predicts a TEME position for each UTC timestamp. A Greenwich sidereal rotation gives approximate Earth-fixed coordinates, converted from kilometres to metres before UGLID encoding.

If CelesTrak is unreachable, tracking can use cached elements or a bundled snapshot. Elements more than 72 hours from the current time produce a labelled **Orbit replay** near their epoch. Estimates can drift, especially after manoeuvres. The grid resolution does not measure positional accuracy.

[NASA’s historical ISS model](assets/iss/README.md) is centred on the estimated position, with the truss across the flight direction and the local vertical pointing away from Earth. This illustrative attitude and module layout do not track current onboard conditions. [The occupancy calculation](occupancy.js) tests the optimized model’s triangles against half-open Earth-fixed cells. It uses the same pose as the renderer. The L23 limit keeps the full station visible and bounds the cost of this calculation on phones. Browsers without WebGL2 show a fixed view of the model with the moving cells projected over it.

## Geometry

[The grid](grid.js) uses the Earth-centred, Earth-fixed (ECEF) axis directions. The axes cross at ECEF (0, 0, 0). The eight children share 27 vertices and 54 edges. The renderer projects each vertex through the Three.js camera, then shades each edge from end to end according to its depth within the parent. Each edge gets a single gradient stroke.

[Earth occlusion](occlusion.js) tests each line of sight against the WGS 84 ellipsoid at zero height. It uses the same surface as the imagery and point selection. The Three.js shader checks each face pixel, and the wireframe uses the exact interval of each edge behind Earth. The renderer checks each number at the centre of its cell and clips the L0 axes to the visible area on both globes. Covered faces retain 18% of their usual opacity. Covered axes, edges and numbers retain 32%, or 40% for the selected cell’s edges and number. The Canvas fallback uses the same edge intersections to trace the covered parts of the selected faces.

[Point selection](pick.js) intersects an orthographic camera ray with the WGS 84 ellipsoid. Surface picks use zero ellipsoidal height. [The encoder](uglid.js) converts the point to ECEF metres and identifies the containing half-open cube. [The renderer](earth.js) subtracts the camera target before sending vertices to the GPU to retain precision down to L40. The surface shader uses the same ellipsoid intersection as point selection. It evaluates the visible portion of Earth in a screen-sized buffer. The deepest cell measures 0.1220703125 mm per side. The resolution of a screen pick depends on the zoom and display.

## Satellite and aerial imagery

The map spans the full width of the page. The camera keeps the active split clear of the controls. [Tile selection](imagery.js) samples the visible ellipsoid, chooses a Web Mercator resolution and prioritizes the centre of the view. [Three.js](tile-mesh.js) projects subdivided tiles into the same Earth-centred frame as the cells. The Canvas fallback uses the same imagery and blends it per pixel.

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

[Three.js 0.185.1](https://www.npmjs.com/package/three/v/0.185.1) renders the WGS 84 ellipsoid and wireframes in a shared ECEF coordinate system. The two minified ES modules are served locally under the [MIT license](assets/three/LICENSE), copyright © 2010–2026 three.js authors. Browsers without WebGL2 use a Canvas fallback with the same camera and cell bounds.

The primary colour is `#008BC8`. The globe combines NASA Earth Observatory [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) terrain by Reto Stöckli, NASA GSFC, with [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) lights by Joshua Stevens using Suomi NPP VIIRS data. The maps have a fixed resolution. At fine scales a single texture pixel can cover the view, so [latitude and longitude lines](graticule.js) provide surface references. The illumination is illustrative.

The portal self-hosts [Geist Sans](https://www.npmjs.com/package/geist/v/1.10.0) under the [SIL Open Font License](assets/Geist-OFL.txt). The overview diagram and offline explorer embed subsets of the same variable font. Coordinates, addresses and Morton bits use a system monospace font.

## Build and test

From the repository root, run the following commands with Bash, Python 3 and Node.js 22.7 or later.

```sh
node --test website/tests.mjs website/*.test.mjs
output=$(mktemp -d)
website/build.sh "$output/uglid"
python3 -m http.server 4173 --bind 127.0.0.1 --directory "$output"
```

Open [the local portal](http://127.0.0.1:4173/uglid/). GitHub Pages serves the contents of the generated `uglid/` directory at the root of the `gh-pages` branch. The build uses the repository PDFs and redirects older `/explorer/` bookmarks to the integrated explorer. The standalone HTML in `guide/` remains available for offline use.
