<picture>
  <source media="(prefers-color-scheme: dark)" type="image/svg+xml" srcset="website/assets/logo/UGLID-logo-white.svg">
  <source type="image/svg+xml" srcset="website/assets/logo/UGLID-logo-black.svg">
  <img src="website/assets/logo/web/UGLID-logo-black.png" alt="UGLID" width="258">
</picture>

# Universal Geolocation ID

UGLID gives each cubic cell, or *voxel*, in a global 3D grid a unique 128-bit address. Machines can share the addresses of the cells they occupy to plan routes and avoid collisions in real time.

<a href="https://yankailab.github.io/uglid/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="guide/city-in-the-mist-still.webp">
    <img src="guide/city-in-the-mist.webp" width="100%" alt="City in the Mist. From orbit above San Francisco, the view descends into a fictional city. Bold cyan cells trace the QTX-3’s route past buildings and trees and up a hollow steel tower.">
  </picture>
</a>

[**City in the Mist · Watch the full 49-second flight**](https://yankailab.github.io/uglid/)

Follow the QTX-3 from the rooftops to the garden and up the steel tower. **Bold cyan edges** mark occupied cells ahead of the drone. The **focus cell** tracks the drone itself. The same grid spans cells over 2,000 km wide in orbit and just 31.25 mm wide around the drone.

[Illustrated guide (PDF)](guide/UGLID_Illustrated_Guide_Draft_1.3.pdf) · [Draft 1.3 specifications](#draft-13-specifications) · [Website documentation](website/README.md)

## Explorers

<table>
  <tr>
    <td width="33.33%" valign="top">
      <a href="https://yankailab.github.io/uglid/globe.html">
        <img src="website/assets/images/explorer-globe.webp" alt="Eight numbered cells around a selected point on Earth" width="100%"><br>
        <strong>Globe</strong>
      </a><br>
      Pick a point on Earth to explore its cells or follow the ISS in orbit.
    </td>
    <td width="33.33%" valign="top">
      <a href="https://yankailab.github.io/uglid/mro.html">
        <img src="website/assets/images/explorer-mro.webp" alt="An A350 on the apron in front of the 787 maintenance hangar" width="100%"><br>
        <strong>Aircraft MRO</strong>
      </a><br>
      Move between the A350 stand and the 787 hangar to see how robots avoid collisions.
    </td>
    <td width="33.33%" valign="top">
      <a href="https://yankailab.github.io/uglid/landscape.html">
        <img src="website/assets/images/explorer-landscape.webp" alt="Cyan cells tracing the Eiffel Tower above Paris" width="100%"><br>
        <strong>Landscape</strong>
      </a><br>
      Explore landmarks from the Eiffel Tower to Mount Fuji, one cell at a time.
    </td>
  </tr>
</table>

- **Inspect a rooftop.** Select a building in [Seattle at street scale](https://yankailab.github.io/uglid/globe.html#street-scale), then open **Address & Morton path** to see its cell’s 128-bit key.
- **Track the ISS.** Switch to [ISS mode](https://yankailab.github.io/uglid/globe.html#iss) and select the station’s address to see which cells it occupies at its [estimated position](website/README.md#track-iss).
- **Replay a near miss.** In the aircraft maintenance simulation, choose **Replay near miss** to see a crane stop short of the A350 fuselage or a docking deck stop above the 787 wing. The predicted collision cells turn red.
- **Change the scale.** Select a surface on the [Golden Gate Bridge](https://yankailab.github.io/uglid/landscape.html#golden) or [Mount Fuji](https://yankailab.github.io/uglid/landscape.html#fuji). Use **+** to halve the cell width and **−** to double it.

## From a point to a voxel

UGLID uses WGS 84 Earth-centred, Earth-fixed (ECEF) coordinates. The root cube spans 2²⁷ metres on each axis. Each octree split halves the side length along X, Y and Z, creating eight children. A level-`L` voxel measures 2<sup>27 − L</sup> metres per side.

[![Three octree splits follow a fixed point from an 8 m cube to a 1 m voxel. The selected children are 3, 2 and 5, giving the Morton path suffix 325.](guide/uglid-overview.svg)](https://yankailab.github.io/uglid/globe.html#guide-example)

Open the [guide example](https://yankailab.github.io/uglid/globe.html#guide-example), step back to **L24**, then advance through **L25**, **L26** and **L27**. The point stays fixed as the cell width falls from 8 m to 1 m and the Morton path gains the digits `3`, `2` and `5`.

Each digit combines three bits in X, Y, Z order. A lower half contributes `0` and an upper half contributes `1`. The last split selects upper X, lower Y and upper Z, so its bits are `101` (octant `5`).

| Address of the example voxel | Value |
| --- | --- |
| Canonical text | `UGLID1-L27-700044000040404004040044325` |
| Wire ID and row key in hexadecimal | `7802400082080410091AA0000000001B` |

For offline use, download the [standalone L24–L27 example](guide/UGLID_Voxel_Explorer_Draft_1.3.html) and open it in a browser.

## How the 128 bits fit together

The same 16 bytes identify a cell on the wire and serve as its database key. An occupancy map can store timestamps, point counts and other observations under that key.

| Version · 2 bits | Morton path · 120 bits | Max Validity · 6 bits |
| --- | --- | --- |
| `01` for Version 1 | Up to 40 octant digits, left-aligned and padded with zeros | Cell depth `L` from 0 to 40 |

With big-endian keys, Bigtable can read a cell and all its descendants in a single range scan. To find every overlapping cell, also check the ancestors. A coarser occupied voxel may cover the entire query cell.

## Draft 1.3 specifications

| Specification | What it covers |
| --- | --- |
| [Coordinate System (PDF)](specifications/UGLID_Coordinate_System_Specification_Draft_1.3.pdf) | Convert WGS 84 positions to grid indices and voxel bounds. |
| [Protocol, Encoding and API (PDF)](specifications/UGLID_Protocol_Encoding_API_Specification_Draft_1.3.pdf) | Encode, validate and compare identifiers using the reference test vectors. |
| [Spatial Topology and Query (PDF)](specifications/UGLID_Spatial_Topology_Query_Specification_Draft_1.3.pdf) | Combine regions, find neighbours and calculate exact scan bounds. |

## License

[MIT](LICENSE)
