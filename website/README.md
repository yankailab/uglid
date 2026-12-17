# UGLID portal

The [UGLID homepage](https://yankailab.github.io/uglid/) opens the Three.js voxel explorer at L5 with a point near New York City selected. Click or tap Earth to pick a new point, or use **Edit coordinates** to enter latitude, longitude and ellipsoidal height. All calculations run in your browser.

## Explore a split

Drag to rotate. Scroll over the scene or pinch to move between octree levels. When the globe grows beyond the screen, an overview in the upper right shows the same orientation and point. Its rectangle tracks the visible area until that area becomes smaller than the marker. You can also pick a point on the overview. **Earth view** brings the selected point back into view at L5. Scroll below the explorer for the specifications and illustrated guide. Returning via **Voxel explorer** preserves your point and level.

- **Root split** shows all eight L1 children of the L0 root. The slider advances to L40, the deepest level in Draft 1.3.
- **Play splits** zooms continuously into the selected child. Pause and resume at any time. With reduced motion enabled, playback steps through the levels. The orange dot stays with the blue child. Each label is its XYZ Morton digit, from 0 to 7.
- **Separate** moves the eight cubes apart for inspection. **Join** restores their positions. The selected coordinates and address stay the same.
- **Edit XY & Z** lets you move the point within its 8 m L24 cube. Try the [guide example](https://yankailab.github.io/uglid/#guide-example) to follow children 3, 2 and 5.
- **Address & Morton path** shows the exact canonical address, hexadecimal wire ID, parent address, grid indices and the bits behind every digit.

With the scene focused, use the arrow keys to rotate, **+** or **−** to zoom, **Space** to toggle playback and **Enter** to open the address. **Home** frames the root split, **End** goes to L40 and **Escape** closes an open dialog or exits the expanded view.

## Geometry

[Point selection](pick.js) intersects an orthographic camera ray with the WGS 84 ellipsoid. Surface picks use zero ellipsoidal height. [The encoder](uglid.js) converts the point to ECEF metres and identifies the containing half-open cube. [The renderer](earth.js) subtracts the camera target before sending vertices to the GPU to retain precision down to L40. The surface shader uses the same ellipsoid intersection as point selection. It evaluates the visible portion of Earth in a screen-sized buffer. The deepest cell measures 0.1220703125 mm per side. The resolution of a screen pick depends on the zoom and display.

## Artwork

[Three.js 0.185.1](https://www.npmjs.com/package/three/v/0.185.1) renders the WGS 84 ellipsoid and wireframes in a shared ECEF coordinate system. The two minified ES modules are served locally under the [MIT license](assets/three/LICENSE), copyright © 2010–2026 three.js authors. Browsers without WebGL2 use a Canvas fallback with the same camera and cell bounds.

The primary colour is `#008BC8`. The globe combines NASA Earth Observatory [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) terrain by Reto Stöckli, NASA GSFC, with [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) lights by Joshua Stevens using Suomi NPP VIIRS data. The maps have a fixed resolution. At fine scales a single texture pixel can cover the view, so [latitude and longitude lines](graticule.js) provide surface references. The illumination is illustrative. [Space Grotesk](assets/Space-Grotesk-OFL.txt) is distributed under the SIL Open Font License.

## Build and test

From the repository root, run the following commands with Bash, Python 3 and Node.js 22.7 or later.

```sh
node --test website/tests.mjs website/pick.test.mjs
output=$(mktemp -d)
website/build.sh "$output/uglid"
python3 -m http.server 4173 --bind 127.0.0.1 --directory "$output"
```

Open [the local portal](http://127.0.0.1:4173/uglid/). GitHub Pages serves the contents of the generated `uglid/` directory at the root of the `gh-pages` branch. The build uses the repository PDFs and redirects older `/explorer/` bookmarks to the integrated explorer. The standalone HTML in `guide/` remains available for offline use.
