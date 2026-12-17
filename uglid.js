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

export function fromECEF(x, y, z, level) {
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

  // Version 01, forty octal slots and a six-bit depth, in wire order.
  const payload = BigInt("0o" + path.padEnd(MAX_LEVEL, "0"));
  const wire = (1n << 126n) | (payload << 6n) | BigInt(level);
  const hex = wire.toString(16).toUpperCase();
  const id = level === 0 ? "UGLID1-L0" : `UGLID1-L${level}-${path}`;
  return { id, hex, path, level, i, j, k };
}

export function fromWGS84(lat, lon, h, level) {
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
  return fromECEF(x, y, z, level);
}
