# UGLID portal

The [portal](https://yankailab.github.io/uglid/) and [voxel explorer](https://yankailab.github.io/uglid/#explorer) share one Three.js scene. Click or tap Earth to select a point. You can also enter latitude, longitude and ellipsoidal height. The initial point is near New York City. All calculations run in the browser.

## Explore a split

Drag to rotate. On Earth, scroll or pinch to zoom around the pointer or pinch midpoint. In the explorer, the same gestures move between octree levels. The explorer starts at L5 so the grid and Earth are visible together. The globe fades at close range to keep the smaller cells visible.

- **Root split** shows all eight L1 children of the L0 root. The slider advances to L40, the deepest level in Draft 1.3.
- **Play splits** follows the selected point from the current level. The orange dot stays with the blue child. Each label is its XYZ Morton digit, from 0 to 7.
- **Separate** moves the eight cubes apart for inspection. **Join** restores their positions. The selected coordinates and address stay the same.
- **Edit XY & Z** lets you move the point within its 8 m L24 cube. Try the [guide example](https://yankailab.github.io/uglid/#guide-example) to follow children 3, 2 and 5.
- **Address & Morton path** shows the exact canonical address, hexadecimal wire ID, parent address, grid indices and the bits behind every digit.

With the globe focused, use the arrow keys to rotate, **+** or **−** to zoom, **Space** to toggle playback and **Enter** to choose the centre point or open the address. In the explorer, **Home** frames the root split, **End** goes to L40 and **Escape** returns to Earth.

## Geometry

[Point selection](pick.js) intersects an orthographic camera ray with the WGS 84 ellipsoid. Surface picks use zero ellipsoidal height. [The encoder](uglid.js) converts the point to ECEF metres and identifies the containing half-open cube. [The renderer](earth.js) subtracts the parent centre before sending vertices to the GPU to retain precision down to L40. The deepest cell measures 0.1220703125 mm per side. The resolution of a screen pick depends on the zoom and display.

## Artwork

[Three.js 0.185.1](https://www.npmjs.com/package/three/v/0.185.1) renders the WGS 84 ellipsoid and wireframes in a shared ECEF coordinate system. The two minified ES modules are served locally under the [MIT license](assets/three/LICENSE), copyright © 2010–2026 three.js authors. Browsers without WebGL2 use a Canvas fallback with the same camera and cell bounds.

The primary colour is `#008BC8`. The globe combines NASA Earth Observatory [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) terrain by Reto Stöckli, NASA GSFC, with [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) lights by Joshua Stevens using Suomi NPP VIIRS data. Both images are static. The illumination is illustrative. [Space Grotesk](assets/Space-Grotesk-OFL.txt) is distributed under the SIL Open Font License.

## Build and test

From the repository root, run the following commands with Bash, Python 3 and Node.js 22.7 or later.

```sh
node --test website/tests.mjs website/pick.test.mjs
output=$(mktemp -d)
website/build.sh "$output/uglid"
python3 -m http.server 4173 --bind 127.0.0.1 --directory "$output"
```

Open [the local portal](http://127.0.0.1:4173/uglid/). GitHub Pages serves the contents of the generated `uglid/` directory at the root of the `gh-pages` branch. The build uses the repository PDFs and redirects older `/explorer/` bookmarks to the integrated explorer. The standalone HTML in `guide/` remains available for offline use.
