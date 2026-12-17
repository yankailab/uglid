import assert from "node:assert/strict";
import test from "node:test";
import { fromECEF, fromWGS84, wgs84ToECEF, cellHierarchy, cellSize } from "./uglid.js";
import { startFeeds } from "./data.js";

test("Draft 1.3 wire IDs and the illustrated guide example", () => {
  assert.equal(fromECEF(0,0,0,0).hex, "40000000000000000000000000000000");
  assert.equal(fromWGS84(0,0,0,27).hex, "7802400082080410090080000000001B");
  const example = fromECEF(6378137.25,6.5,5.75,27);
  assert.equal(example.id, "UGLID1-L27-700044000040404004040044325");
  assert.equal(example.hex, "7802400082080410091AA0000000001B");
  assert.equal(cellSize(18), 512);
  assert.equal(cellSize(14), 8192);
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

test("Canonical root, signed octants and significant zero digits", () => {
  const root = {level:0, id:"UGLID1-L0", center:[0,0,0], size:2 ** 27};
  assert.deepEqual(cellHierarchy(root.id), [root]);
  const d = 2 ** 25;
  const centers = [
    [-d,-d,-d], [-d,-d,d], [-d,d,-d], [-d,d,d],
    [ d,-d,-d], [ d,-d,d], [ d,d,-d], [ d,d,d],
  ];
  centers.forEach((center, digit) => {
    const id = `UGLID1-L1-${digit}`;
    assert.deepEqual(cellHierarchy(id), [root,{level:1,id,center,size:2 ** 26}]);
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

test("Group reports, reject stale feeds and flag the original snapshot window", async t => {
  const now = Date.now();
  const archive = now - 7 * 86400000;
  let offline = false;
  const event = (name,time) => ({
    geometry: {type:"Point", coordinates:[2,1]},
    properties: {place:name, type:"earthquake", time},
  });
  const json = value => new Response(JSON.stringify(value));
  t.mock.method(globalThis,"fetch", async input => {
    const url = String(input);
    if (url.endsWith("snapshot.json")) {
      return json({metadata:{generated:archive}, features:[event("historic",archive-100)]});
    }
    if (url.includes("usgs.gov")) {
      if (offline) throw new Error("offline");
      return json({metadata:{generated:now}, features:[
        event("first",now-5000), event("latest",now-1000), event("old",now-90000000),
      ]});
    }
    if (!url.includes("tor.publicbikesystem.net")) return new Response(null,{status:503});
    const station = url.includes("information") ?
      {station_id:"a",name:"Test",lat:1,lon:2} :
      {station_id:"a",is_installed:1,is_renting:1,num_bikes_available:7,last_reported:now/1000};
    return json({last_updated:now/1000,ttl:30,data:{stations:[station]}});
  });
  let tick;
  t.mock.method(globalThis,"setInterval",(fn,ms) => {
    if (ms === 60_000) tick = fn;
    return undefined;
  });
  let result;
  const stop = startFeeds(data => { result = data });
  t.after(stop);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.snapshot,false);
  assert.equal(result.cells.length,2);
  const quake = result.cells.find(c => c.kind === "quake");
  assert.equal(quake.count,2);
  assert.equal(quake.title,"latest");
  const bike = result.cells.find(c => c.kind === "bike");
  assert.equal(bike.id,fromWGS84(1,2,0,18).id);
  assert.equal(bike.count,7);
  offline = true;
  await tick();
  assert.equal(result.snapshot,true);
  assert.equal(result.cells.find(c => c.kind === "quake").snapshotTime,archive);
  offline = false;
  await tick();
  assert.equal(result.snapshot,false);
});
