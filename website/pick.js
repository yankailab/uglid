// WGS 84 in units of the equatorial radius. The polar radius is 1 - f.
const B = 1 - 1 / 298.257223563;
const B2 = B * B;
const DEG = 180 / Math.PI;

// Screen x points right and y points up. Camera angles are geocentric
// radians. The returned surface location is in geodetic degrees.
export function pickSurface(x, y, lat, lon, roll = 0) {
  if (![x, y, lat, lon, roll].every(Number.isFinite) || Math.abs(lat)>Math.PI/2) return null;
  if (roll) {
    const c = Math.cos(roll), s = Math.sin(roll);
    [x,y] = [c*x-s*y,s*x+c*y];
  }
  if (Math.abs(x)>1) return null;

  const s = Math.sin(lat);
  const c = Math.abs(lat) === Math.PI / 2 ? 0 : Math.cos(lat);

  // In the camera meridian frame the orthographic ray is
  // (c*t - s*y, x, s*t + c*y), with t increasing towards the camera.
  // Substitution in X² + Y² + Z²/B² = 1 gives the projected ellipse
  // and the larger root of the ray intersection quadratic.
  const height2 = B2 + (1 - B2) * s * s;
  const limit = Math.sqrt(height2 * ((1 - x) * (1 + x)));
  if (Math.abs(y) > limit) return null;
  const root = B * Math.sqrt((limit - y) * (limit + y));
  const t = (root - (1 - B2) * c * s * y) / height2;
  const radial = c * t - s * y;
  const z = s * t + c * y;

  // Geodetic latitude follows the ellipsoid normal (X, Y, Z/B²).
  const horizontal = Math.hypot(radial, x);
  if (horizontal <= 4 * Number.EPSILON) return { lat: Math.sign(z) * 90, lon: 0 };
  const latitude = Math.atan2(z, B2 * horizontal) * DEG;
  let longitude = (lon % (2 * Math.PI) + Math.atan2(x, radial)) * DEG % 360;
  if (longitude >= 180) longitude -= 360;
  if (longitude < -180) longitude += 360;
  return { lat: latitude + 0, lon: longitude + 0 };
}
