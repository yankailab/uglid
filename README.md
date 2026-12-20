# UGLID

**Uniform GeoLocation ID** gives each cubic cell (voxel) in a global 3D grid a 128-bit address. The same 16 bytes identify the cell on the wire and serve as its database key. An occupancy map can store point counts, timestamps and other observations separately under that key.

**[Camera journey](https://yankailab.github.io/uglid/)** · **[Explorers](https://yankailab.github.io/uglid/#explorers)** · [Illustrated guide (PDF)](guide/UGLID_Illustrated_Guide_Draft_1.3.pdf) · [Draft 1.3 specifications](#draft-13-specifications)

The homepage follows the grid from the International Space Station to a robotic repair at Hong Kong International Airport. Explore the [aircraft maintenance scene](https://yankailab.github.io/uglid/mro.html) or [landmarks and terrain](https://yankailab.github.io/uglid/landscape.html) at your own pace.

Open [ISS mode](https://yankailab.github.io/uglid/globe.html#iss) to see which cells touch the station. Select the ISS address to inspect the 128-bit key and occupied cells at that instant. The globe uses satellite.js to estimate the station’s position from CelesTrak orbital elements, with [Where the ISS at?](https://wheretheiss.at/w/developer) as a fallback. The simplified NASA model shows an earlier configuration. [How tracking works](website/README.md#track-iss)

[Earth mode](https://yankailab.github.io/uglid/globe.html) opens at **UGLID1-L5-16667** with a point in downtown Seattle selected. The globe rotates until you pause it or interact with the map. Click or tap Earth to select a point. At every split, the eight children fit together inside their parent cube. The blue cube contains the orange point. Near edges appear brighter than distant edges. Where Earth blocks the view, cells, numbers and axes fade. The orange point stays highlighted. The X, Y and Z axes span the L0 root and meet at Earth’s centre at every zoom level.

Drag to rotate the globe or pan the map when zoomed in. Scroll or pinch to move through the levels. **Reset camera** returns to L5 with your point selected.

Try **[L20 · 128 m](https://yankailab.github.io/uglid/globe.html#street-scale)** to see streets and rooftops beneath the cells in Seattle. Drag the map to explore nearby blocks. To zoom in on a building, place the pointer over its roof and scroll, or spread two fingers with the roof between them. Click or tap a new point to update the grid while the map stays still. Selecting the coordinates centres the view on your selection. The explorer loads satellite imagery as you zoom and uses [regional aerial surveys](website/README.md#satellite-and-aerial-imagery) where available.

Select the UGLID to open **Address & Morton path**. It shows the XYZ bits, grid indices and copyable 128-bit key.

[![Three octree splits follow a fixed point from an 8 m cube to a 1 m voxel. The selected children are 3, 2 and 5, giving the Morton path suffix 325.](guide/uglid-overview.svg)](https://yankailab.github.io/uglid/globe.html#guide-example)

## From a point to a voxel

UGLID uses WGS 84 Earth-centred, Earth-fixed (ECEF) coordinates. The root cube spans 2²⁷ metres on each axis. Each octree split halves the side length along X, Y and Z, creating eight children. A level-`L` voxel measures 2<sup>27 − L</sup> metres per side.

Open the [guide example](https://yankailab.github.io/uglid/globe.html#guide-example), step back to **L24**, then advance through **L25**, **L26** and **L27**. Watch the blue cube shrink from 8 m to 1 m as the Morton path gains the digits `3`, `2` and `5`.

Each digit combines three bits in X, Y, Z order. A lower half contributes `0` and an upper half contributes `1`. The last split selects upper X, lower Y and upper Z, so its bits are `101` (octant `5`).

| Address of the example voxel | Value |
| --- | --- |
| Canonical text | `UGLID1-L27-700044000040404004040044325` |
| Wire ID and row key in hexadecimal | `7802400082080410091AA0000000001B` |

## How the 128 bits fit together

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

For offline use, download the [standalone explorer](guide/UGLID_Voxel_Explorer_Draft_1.3.html) and open it in a browser.

## License

[MIT](LICENSE)
