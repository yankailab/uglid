import assert from "node:assert/strict";
import test from "node:test";
import { pickSurface } from "../js/pick.js";
import { wgs84ToECEF } from "../js/uglid.js";

const rad = Math.PI / 180;
const a = 6378137;
const b = 1 - 1 / 298.257223563;

test("The near intersection follows cardinal axes and wraps longitude", () => {
  assert.deepEqual(pickSurface(0, 0, 0, 0), { lat: 0, lon: 0 });
  assert.deepEqual(pickSurface(0, 0, 0, Math.PI), { lat: 0, lon: -180 });
  for (const sign of [-1, 1]) {
    assert.deepEqual(pickSurface(sign, 0, 0, 0), { lat: 0, lon: 90 * sign });
    assert.deepEqual(pickSurface(0, 0, 0, sign * Math.PI / 2), { lat: 0, lon: 90 * sign });
    const result = pickSurface(sign * .5, 0, 0, sign * 530 * rad);
    assert.ok(Math.abs(result.lon + sign * 160) < 1e-12);
  }
});

test("Polar views, equatorial tangencies and canonical longitude at the poles", () => {
  for (const sign of [-1, 1]) {
    const pole = { lat: sign * 90, lon: 0 };
    assert.deepEqual(pickSurface(0, 0, sign * Math.PI / 2, 1), pole);
    assert.deepEqual(pickSurface(0, sign * b, 0, 2), pole);
    assert.deepEqual(pickSurface(0, sign * b * Math.cos(.7), sign * .7, 2), pole);
    assert.deepEqual(pickSurface(0, -sign, sign * Math.PI / 2, 0), { lat: 0, lon: 0 });
    assert.deepEqual(pickSurface(0, sign, sign * Math.PI / 2, 0), { lat: 0, lon: -180 });
  }
});

test("Reject off-globe corners, pixels above the oblate limb and nonfinite inputs", () => {
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) assert.equal(pickSurface(x, y, .6, 2), null);
  }
  assert.equal(pickSurface(1.000001, 0, 0, 0), null);
  assert.equal(pickSurface(0, b + 1e-7, 0, 0), null);
  assert.equal(pickSurface(.6, .8, 0, 0), null);
  assert.ok(pickSurface(.6, .8 * b - 1e-9, 0, 0));
  assert.equal(pickSurface(NaN, 0, 0, 0), null);
  assert.equal(pickSurface(0, Infinity, 0, 0), null);
  assert.equal(pickSurface(0, 0, 0, NaN), null);
});

test("Geocentric camera latitude differs from geodetic surface latitude", () => {
  const { lat } = pickSurface(0, 0, Math.PI / 4, 0);
  assert.ok(Math.abs(lat - 45.19242321598) < 1e-10);
});

test("Random visible WGS 84 points round trip through orthographic projection", () => {
  let state = 85461;
  const random = () => (state = Math.imul(1664525, state) + 1013904223 >>> 0) / 2 ** 32;
  let checked = 0;
  for (let i = 0; i < 5000; i++) {
    const lat = (random() - .5) * Math.PI;
    const lon = (random() - .5) * 2 * Math.PI;
    const phi = random() * 180 - 90;
    const lambda = random() * 360 - 180;
    // A point is visible when its outward normal faces the camera.
    const facing = Math.cos(phi * rad) * Math.cos(lat) * Math.cos(lambda * rad - lon)
      + Math.sin(phi * rad) * Math.sin(lat);
    if (facing < 1e-6) continue;
    const [X, Y, Z] = wgs84ToECEF(phi, lambda);
    const x = (-X * Math.sin(lon) + Y * Math.cos(lon)) / a;
    const y = (Z * Math.cos(lat) - (X * Math.cos(lon) + Y * Math.sin(lon)) * Math.sin(lat)) / a;
    const point = pickSurface(x, y, lat, lon);
    assert.ok(point && point.lon >= -180 && point.lon < 180);
    const [u, v, w] = wgs84ToECEF(point.lat, point.lon);
    assert.ok(Math.hypot(u - X, v - Y, w - Z) < .0001);
    checked++;
  }
  assert.ok(checked > 2000);
});
