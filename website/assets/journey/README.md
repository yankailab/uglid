# City in the Mist

The homepage animation opens above San Francisco. The [city](../../js/journey/metropolis.js), [garden](../../js/journey/park.js) and [Steel Babel Tower](../../js/journey/tower.js) are fictional. The flight illustrates how a moving object occupies cells in the same Earth-fixed grid as its surroundings.

## QTX-3

The [QTX-3 drone model](QTX-3.glb) comes from OpenKAI. The [flight renderer](../../js/journey/flight.js) animates the four propellers and adds navigation lights. The [livery](../../js/journey/livery.js) makes the guards white and the fuselage plates black at runtime, leaving the GLB unchanged.

The model loads through the portal’s [Three.js and meshoptimizer loader](../iss/README.md#local-loader-dependencies).

## Earth imagery

NASA Earth Observatory supplies [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) by Reto Stöckli, NASA / GSFC, and [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) by Joshua Stevens using Suomi NPP VIIRS data. The [faceted globe](../../js/journey/planet.js) is a stylised transition to the city.

## Occupied cells

The [renderer](../../js/journey/grid.js) varies cell size with distance from the camera. The finest cells near the flight path are shown below.

| Surface | Level | Cell side |
| --- | --- | --- |
| Pavement | L24 | 8 m |
| Building façades | L26 | 2 m |
| Steel frame | L27 | 1 m |
| Tree crowns | L28 | 0.5 m |
| QTX-3 | L32 | 31.25 mm |

The address in the corner follows the focus cell. Cell size describes grid resolution. Actual positioning accuracy and safe flight clearances depend on the equipment and environment.
