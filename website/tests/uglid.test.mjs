import assert from "node:assert/strict";
import test from "node:test";
import {
  fromECEF, idFromECEF, fromWGS84, wgs84ToECEF, ecefToWGS84, cellHierarchy, childCells, cellSize,
} from "../js/uglid.js";

test("Draft 1.3 wire IDs and the illustrated guide example", () => {
  assert.equal(fromECEF(0,0,0,0).hex, "40000000000000000000000000000000");
  assert.equal(fromWGS84(0,0,0,27).hex, "7802400082080410090080000000001B");
  const example = fromECEF(6378137.25,6.5,5.75,27);
  assert.equal(example.id, "UGLID1-L27-700044000040404004040044325");
  assert.equal(example.hex, "7802400082080410091AA0000000001B");
  assert.equal(cellSize(18), 512);
  assert.equal(cellSize(14), 8192);
});

test("Frame labels match full wire addresses at every level", () => {
  for (const xyz of [[-Number.MIN_VALUE,0,0],[6378137.25,6.5,5.75],[-67108864,123,67108863.99999]]) {
    for (let level=0;level<=40;level++) {
      assert.equal(idFromECEF(...xyz,level),fromECEF(...xyz,level).id);
    }
  }
  assert.throws(() => idFromECEF(0,0,0,41), RangeError);
});

test("Half-open bounds, exact split planes and polar longitude", () => {
  const b = 2 ** 26;
  assert.throws(() => fromECEF(b,0,0,1), RangeError);
  assert.throws(() => fromWGS84(91,0,0,14), RangeError);
  assert.throws(() => cellSize(41), RangeError);
  assert.equal(fromECEF(-b,-b,-b,40).path, "0".repeat(40));
  assert.equal(fromECEF(-Number.MIN_VALUE,0,0,1).path, "3");
  assert.equal(fromECEF(0,0,0,1).path, "7");
  for (let level = 0; level <= 40; level++) {
    assert.deepEqual(fromWGS84(90,75,0,level), fromWGS84(90,-130,0,level));
    assert.deepEqual(fromWGS84(0,180,0,level), fromECEF(-6378137,0,0,level));
  }
});

test("ECEF metres, zero default height, cardinal meridians and poles", () => {
  assert.deepEqual(wgs84ToECEF(0,0), [6378137,0,0]);
  assert.deepEqual(wgs84ToECEF(0,90,250), [0,6378387,0]);
  assert.deepEqual(wgs84ToECEF(0,-540), [-6378137,0,0]);
  for (const pole of [-90,90]) {
    const xyz = wgs84ToECEF(pole,0);
    assert.deepEqual(xyz, wgs84ToECEF(pole,-125));
    assert.deepEqual(xyz.slice(0,2), [0,0]);
    assert.ok(Math.abs(xyz[2] - Math.sign(pole) * 6356752.314245) < 1e-6);
  }
  assert.throws(() => wgs84ToECEF(0,Infinity), RangeError);
  assert.throws(() => wgs84ToECEF(0,0,NaN), RangeError);
  assert.throws(() => fromWGS84(0,0,undefined,18), RangeError);
});

test("Inverse WGS 84 conversion at the guide point and after local movement", () => {
  const guide = [6378137.25, 6.5, 5.75];
  const marker = ecefToWGS84(...guide);
  assert.ok(Math.abs(marker.lat - 0.000052001242878357) < 1e-14);
  assert.ok(Math.abs(marker.lon - 0.000058390491179052) < 1e-14);
  assert.ok(Math.abs(marker.h - 0.250005921425) < 1e-8);
  for (const origin of [guide, wgs84ToECEF(89.99999,172), wgs84ToECEF(-35.4,-114.2)]) {
    for (const dx of [-8,0,8]) for (const dy of [-8,0,8]) for (const dz of [-8,0,8]) {
      const point = [origin[0] + dx, origin[1] + dy, origin[2] + dz];
      const {lat,lon,h} = ecefToWGS84(...point);
      const back = wgs84ToECEF(lat,lon,h);
      point.forEach((v, i) => assert.ok(Math.abs(v - back[i]) < 1e-8));
    }
  }
});

test("Globe markers recover latitude, normalized longitude and ellipsoidal height", () => {
  for (const lat of [-90,-89.999999,-32.5,0,56.7,89.999999,90]) {
    for (const lon of [-180,-95.3,0,74.1,180]) {
      for (const h of [-425,0,8850]) {
        const marker = ecefToWGS84(...wgs84ToECEF(lat,lon,h));
        const expectedLon = Math.abs(lat) === 90 ? 0 : lon === 180 ? -180 : lon;
        assert.ok(Math.abs(marker.lat - lat) < 1e-12);
        assert.ok(Math.abs(marker.lon - expectedLon) < 1e-12);
        assert.ok(Math.abs(marker.h - h) < 1e-8);
      }
    }
  }
  assert.throws(() => ecefToWGS84(0,0,0), RangeError);
  assert.throws(() => ecefToWGS84(0,NaN,6378137), RangeError);
});

test("Canonical root, signed octants and significant zero digits", () => {
  const root = {level:0, id:"UGLID1-L0", center:[0,0,0], size:2 ** 27};
  assert.deepEqual(cellHierarchy(root.id), [root]);
  const d = 2 ** 25;
  const centers = [
    [-d,-d,-d], [-d,-d,d], [-d,d,-d], [-d,d,d],
    [ d,-d,-d], [ d,-d,d], [ d,d,-d], [ d,d,d],
  ];
  const children = childCells(root);
  assert.equal(children.length, 8);
  centers.forEach((center, digit) => {
    const id = `UGLID1-L1-${digit}`;
    const cell = {level:1,id,center,size:2 ** 26};
    assert.deepEqual(cellHierarchy(id), [root,cell]);
    assert.deepEqual(children[digit], {...cell, octant:digit});
  });
  const chain = cellHierarchy("UGLID1-L3-070");
  assert.equal(chain[2].id, "UGLID1-L2-07");
  assert.deepEqual(chain[3].center, Array(3).fill(-3 * 2 ** 23));
  for (const id of [null, "", "UGLID2-L0", "UGLID1-L0-0", "UGLID1-L01-0",
    "UGLID1-L3-12", "UGLID1-L1-8", "UGLID1-L1-0 ", "UGLID1-L41-" + "0".repeat(41)]) {
    assert.throws(() => cellHierarchy(id), RangeError);
  }
});

test("Every ancestor contains the selected point and maps back to its own ID", () => {
  const b = 2 ** 26;
  const cases = [
    [wgs84ToECEF(-35.4,174.2), 14, 8192],
    [wgs84ToECEF(43.65,-79.38), 18, 512],
    [[6378137.25,6.5,5.75], 27, 1],
    [[-b,0,b - 2 ** -27], 40, 2 ** -13],
  ];
  for (const [point,depth,side] of cases) {
    const cell = fromECEF(...point, depth);
    const chain = cellHierarchy(cell.id);
    assert.equal(chain.length, depth + 1);
    assert.equal(chain.at(-1).size, side);
    chain.forEach(({level,id,center,size}, index) => {
      assert.equal(level, index);
      assert.equal(id, fromECEF(...point, level).id);
      assert.equal(id, fromECEF(...center, level).id);
      assert.equal(size, 2 ** (27 - index));
      center.forEach((c, axis) => {
        assert.ok(c - size/2 <= point[axis] && point[axis] < c + size/2);
        if (level) assert.equal(Math.abs(c - chain[level-1].center[axis]), size/2);
      });
    });
  }
});

test("The guide point follows octants 3, 2, 5 and then 3 on the Y split", () => {
  const point = [6378137.25, 6.5, 5.75];
  const chain = cellHierarchy(fromECEF(...point, 28).id);
  let parent = chain[24];
  for (const digit of [3, 2, 5, 3]) {
    const inside = childCells(parent).filter(({center, size}) =>
      center.every((c, axis) => c - size/2 <= point[axis] && point[axis] < c + size/2)
    );
    assert.deepEqual(inside, [{...chain[parent.level + 1], octant:digit}]);
    parent = inside[0];
  }
  assert.deepEqual(parent.center, [6378137.25, 6.75, 5.75]);
});

test("Eight children tile each parent exactly through L40, including split planes", () => {
  for (const path of ["0".repeat(40), "7".repeat(40), "01234567".repeat(5)]) {
    const chain = cellHierarchy("UGLID1-L40-" + path);
    for (const parent of chain.slice(0, -1)) {
      const children = childCells(parent);
      assert.equal(children.length, 8);
      assert.equal(fromECEF(...parent.center, parent.level + 1).id, children[7].id);
      children.forEach(({id, level, size, center, octant}, digit) => {
        assert.equal(octant, digit);
        assert.equal(level, parent.level + 1);
        assert.equal(size, parent.size / 2);
        assert.equal(id, fromECEF(...center, level).id);
        assert.equal(fromECEF(...center, parent.level).id, parent.id);
        const lower = center.map((c, axis) => {
          const mid = parent.center[axis];
          const upperHalf = digit & (4 >> axis);
          assert.equal(c - size/2, upperHalf ? mid : mid - parent.size/2);
          assert.equal(c + size/2, upperHalf ? mid + parent.size/2 : mid);
          return c - size/2;
        });
        assert.equal(fromECEF(...lower, level).id, id);
      });
    }
    assert.throws(() => childCells(chain.at(-1)), RangeError);
  }
});
