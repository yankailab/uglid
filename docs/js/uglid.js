// UGLID Draft 1.3. Distances are in metres and geodetic angles are in degrees.
const HALF_RANGE = 2 ** 26;
const MAX_LEVEL = 40;
const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

function checkLevel(level) {
  if (!Number.isInteger(level) || level < 0 || level > MAX_LEVEL) {
    throw new RangeError("UGLID level must be an integer from 0 to 40.");
  }
}

export function cellSize(level) {
  checkLevel(level);
  return 2 ** (27 - level);
}

function textId(path) {
  return path ? `UGLID1-L${path.length}-${path}` : "UGLID1-L0";
}

function pathOf(id) {
  const match = typeof id === "string" && /^UGLID1-L\d{1,2}(?:-([0-7]{1,40}))?$/.exec(id);
  const path = match?.[1] ?? "";
  if (id !== textId(path)) {
    throw new RangeError("Expected a canonical UGLID Version 1 identifier.");
  }
  return path;
}

// Shift by a quarter of the parent's side on each axis. The three bits
// of the octant select the upper or lower halves in X, Y, Z order.
function childCell(parent, path, octant) {
  const size = parent.size / 2;
  const center = parent.center.map((value, axis) => {
    const upper = octant & (4 >> axis);
    return value + (upper ? size / 2 : -size / 2);
  });
  return { level: parent.level + 1, id: textId(path + octant), center, size };
}

export function cellHierarchy(id) {
  const path = pathOf(id);
  const cells = [{ level: 0, id: textId(""), center: [0, 0, 0], size: cellSize(0) }];
  for (let level = 0; level < path.length; level++) {
    cells.push(childCell(cells[level], path.slice(0, level), Number(path[level])));
  }
  return cells;
}

export function childCells(parent) {
  const path = pathOf(parent.id);
  if (path.length !== parent.level || parent.size !== cellSize(parent.level)) {
    throw new RangeError("The parent level and size must match its identifier.");
  }
  if (parent.level === MAX_LEVEL) {
    throw new RangeError("Level 40 cells cannot be subdivided.");
  }
  return Array.from({ length: 8 }, (_, octant) => ({
    ...childCell(parent, path, octant), octant,
  }));
}

function locate(x, y, z, level) {
  checkLevel(level);
  for (const value of [x, y, z]) {
    if (!Number.isFinite(value) || value < -HALF_RANGE || value >= HALF_RANGE) {
      throw new RangeError("ECEF coordinates must be within [-67108864, 67108864) metres.");
    }
  }

  // Compare against exact split planes. Adding HALF_RANGE to a coordinate
  // before quantization could round a point just below a plane onto it.
  let i = 0, j = 0, k = 0;
  let path = "";
  let side = HALF_RANGE;
  for (let depth = 1; depth <= level; depth++) {
    const bx = Number(x >= (2 * i + 1) * side - HALF_RANGE);
    const by = Number(y >= (2 * j + 1) * side - HALF_RANGE);
    const bz = Number(z >= (2 * k + 1) * side - HALF_RANGE);
    path += 4 * bx + 2 * by + bz;
    i = 2 * i + bx;
    j = 2 * j + by;
    k = 2 * k + bz;
    side /= 2;
  }

  return {path, i, j, k};
}

// Animation labels only need the Morton path. Encode the 128-bit wire
// value separately when a caller needs the complete address.
export function idFromECEF(x, y, z, level) {
  return textId(locate(x, y, z, level).path);
}

export function fromECEF(x, y, z, level) {
  const {path, i, j, k} = locate(x, y, z, level);
  // Version 01, forty octal slots and a six-bit depth, in wire order.
  const payload = BigInt("0o" + path.padEnd(MAX_LEVEL, "0"));
  const wire = (1n << 126n) | (payload << 6n) | BigInt(level);
  const hex = wire.toString(16).toUpperCase();
  return { id: textId(path), hex, path, level, i, j, k };
}

export function wgs84ToECEF(lat, lon, h = 0) {
  if (![lat, lon, h].every(Number.isFinite) || Math.abs(lat) > 90) {
    throw new RangeError("Use finite coordinates and a latitude from -90 to 90 degrees.");
  }
  lon %= 360;
  if (lon >= 180) lon -= 360;
  if (lon < -180) lon += 360;

  const phi = lat * Math.PI / 180;
  const lambda = lon * Math.PI / 180;
  const sinPhi = Math.sin(phi);
  const n = A / Math.sqrt(1 - E2 * sinPhi ** 2);
  const radius = Math.abs(lat) === 90 ? 0 : (n + h) * Math.cos(phi);
  // At cardinal meridians, trig roundoff must not change a split decision.
  const x = Math.abs(lon) === 90 ? 0 : radius * Math.cos(lambda);
  const y = lon === -180 ? 0 : radius * Math.sin(lambda);
  const z = (n * (1 - E2) + h) * sinPhi;
  // Normalize signed zero so every longitude gives the same polar coordinates.
  return [x + 0, y + 0, z + 0];
}

// Geodetic coordinates for globe markers. Keep the original ECEF point for
// voxel selection, since round trips can perturb points on split planes.
export function ecefToWGS84(x, y, z) {
  if (![x, y, z].every(Number.isFinite)) {
    throw new RangeError("ECEF coordinates must be finite.");
  }
  const p = Math.hypot(x, y);
  if (p === 0) {
    if (z === 0) throw new RangeError("Geodetic coordinates are undefined at Earth's centre.");
    return { lat: Math.sign(z) * 90, lon: 0, h: Math.abs(z) - A * (1 - F) };
  }

  // Refine latitude using the WGS 84 ellipsoid's radius of curvature.
  let phi = Math.atan2(z, p * (1 - E2));
  for (let i = 0; i < 8; i++) {
    const sinPhi = Math.sin(phi);
    const n = A / Math.sqrt(1 - E2 * sinPhi ** 2);
    const next = Math.atan2(z + E2 * n * sinPhi, p);
    if (next === phi) break;
    phi = next;
  }
  // Project onto the ellipsoid normal to avoid dividing by cos(phi) near poles.
  const s = Math.sin(phi);
  const h = p * Math.cos(phi) + z * s - A * Math.sqrt(1 - E2 * s ** 2);
  const lon = Math.atan2(y, x) * 180 / Math.PI;
  return { lat: phi * 180 / Math.PI, lon: lon === 180 ? -180 : lon, h };
}

export function fromWGS84(lat, lon, h, level) {
  if (h === undefined) throw new RangeError("Specify the ellipsoidal height in metres.");
  return fromECEF(...wgs84ToECEF(lat, lon, h), level);
}
