# Landscape data

The [landscape explorer](../../landscape.html) uses local elevation and building data alongside streamed aerial imagery. The modelled areas cover four sites. Heights and building dimensions are estimates for visualization.

## Relief

The four binary height grids derive from [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) in Terrarium format, with [source credits and terms](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Sources include USGS 3DEP, SRTM, GMTED and ETOPO1. The files contain signed little-endian 16-bit ellipsoid heights at ⅛ m per unit. This encoding precision does not imply survey accuracy.

| File | Samples per side | Width | Source zoom | Approximate EGM96 offset |
| --- | ---: | ---: | ---: | ---: |
| paris.bin | 385 | 13 km | 12 | +44.55 m |
| golden.bin | 385 | 15.2 km | 12 | −32.29 m |
| sydney.bin | 385 | 11.6 km | 12 | +22.50 m |
| fuji.bin | 513 | 34 km | 11 | +41.30 m |

Rows run north to south and columns west to east around the anchors in [places.js](../../js/landscape/places.js). Terrarium heights were resampled onto a local geographic grid and smoothed. The model adjusts the Eiffel Tower esplanade, sets coastal water to mean sea level, fits the summit to 3,776 m above sea level and fades the outer margins to the ellipsoid.

## Paris buildings

[paris.json](paris.json) is an adapted database under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), derived from [Volumes bâtis](https://opendata.paris.fr/explore/dataset/volumesbatisparis/), © Direction de l’Urbanisme, Ville de Paris. The 5,621 records contain a height followed by successive east and north coordinates in metres from 48.85826° N, 2.2945° E. The outlines omit small structures and interior rings. Heights use the reported floor counts and estimated storey heights.

## Software

The included [CesiumJS 1.132.0](https://www.npmjs.com/package/cesium/v/1.132.0) browser build uses its bundled workers, widget stylesheet, attribution image and the terrain and celestial reference files required by this scene. See the [Cesium license](../../js/vendor/cesium/LICENSE.md). The page uses no Cesium ion credentials.
