# Orbit and model credits

Earth imagery comes from NASA Earth Observatory, [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) by Reto Stöckli, NASA / GSFC, and [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) by Joshua Stevens, Suomi NPP VIIRS.

[Three.js](../../js/vendor/three/LICENSE) renders an optimized [NASA / VTAD International Space Station model](https://science.nasa.gov/resource/international-space-station-3d-model/) in an illustrative attitude. The model represents an earlier configuration. It is enlarged at a distance for readability. Occupied cells are calculated at its actual scale. See the [meshoptimizer license](../../js/vendor/iss/meshoptimizer-LICENSE.txt).

The station centre is estimated using [CelesTrak orbital elements](https://celestrak.org/NORAD/documentation/gp-data-formats.php) and [satellite.js](https://github.com/shashwatak/satellite-js) ([MIT license](../../js/vendor/satellite/LICENSE)). The dashed line shows the previous half orbit, the solid line the predicted next half. If the most recent available elements are more than 72 hours old, the journey shows an orbital replay near their epoch. The airport operations and robot repair are illustrative. The size of a UGLID cell describes address precision. Actual positional accuracy can vary.

# Pearl River Delta backdrop

The four satellite mosaics use [EOxCloudless](https://cloudless.eox.at/) by [EOX IT Services GmbH](https://maps.eox.at/), containing modified Copernicus Sentinel data 2016. They are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The underlying imagery predates the airport’s third runway. The separately modelled present-day airfield is illustrative.

Each WebP combines six by six historical Sentinel-2 Cloudless tiles from the EOX WMTS layer `s2cloudless_3857`, with lossily compressed RGB. The renderer blends resolutions, adjusts colour and projects them onto the same curved relief mesh.

| File | Zoom | First X | First Y |
| --- | ---: | ---: | ---: |
| region.webp | 6 | 49 | 25 |
| delta.webp | 8 | 206 | 109 |
| hong-kong.webp | 11 | 1669 | 891 |
| lantau.webp | 13 | 6685 | 3572 |

[Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) provide the Terrarium elevation data at zooms 11 and 13. See [source attributions](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) including SRTM, GMTED and ETOPO1. The adapted relief grid uses filtered heights, levels the airport platform, removes submerged relief and tapers distant terrain to the ellipsoid. Elevations are illustrative.

`relief.bin` stores 257 rows, north to south, each containing 257 little-endian unsigned 16-bit heights in decimetres from west to east. The intervals increase with distance from the airport. A 16-sample border outside the relief grid follows the ellipsoid out to the regional mosaic’s perimeter. [terrain.js](../../js/journey/terrain.js) specifies the exact sampling positions and local reference frame.
