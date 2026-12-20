import assert from "node:assert/strict";
import test from "node:test";
import { fromECEF } from "../js/uglid.js";
import { orbitProvider } from "../js/orbit.js";

const hour = 3_600_000;
const sample = Date.parse("2026-12-18T08:00:00Z");
const record = {
  NORAD_CAT_ID:25544, OBJECT_ID:"1998-067A", EPOCH:"2026-12-18T06:00:00.123456",
  MEAN_MOTION:15.499, ECCENTRICITY:.00069, INCLINATION:51.63, RA_OF_ASC_NODE:110,
  ARG_OF_PERICENTER:139, MEAN_ANOMALY:220, BSTAR:.000073, MEAN_MOTION_DOT:.00004,
  MEAN_MOTION_DDOT:0
};
// Public Where the ISS at? response, epoch 2026-12-18 13:05:57.703200 UTC.
const fallback = "https://api.wheretheiss.at/v1/satellites/25544/tles";
const tle = {
  id:"25544", header:"ISS (ZARYA)", tle_timestamp:1797599158,
  line1:"1 25544U 98067A   26352.54580675  .00003744  00000+0  73773-4 0  9996",
  line2:"2 25544  51.6317 107.6396 0006943 142.0852 218.0627 15.49916203600339"
};
const tleSample = Date.parse("2026-12-19T00:00:00Z");

// Treat each module instance as a page load sharing the same browser storage.
let page = 0;
async function loadPage() {
  return (await import(`../js/orbit.js?page=${++page}`)).loadOrbit;
}

function browser(t, respond) {
  const clock = {now:sample};
  t.mock.method(Date, "now", () => clock.now);
  const fetch = t.mock.method(globalThis, "fetch", respond);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = new Map();
  Object.defineProperty(globalThis, "localStorage", {configurable:true, value:{
    getItem:key => storage.get(key) ?? null, setItem:(key,value) => storage.set(key,value)
  }});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  return {clock, fetch, storage};
}

test("SGP4 matches a reference ISS state in ECEF axes and selects the expected L20 voxel", async t => {
  browser(t, () => Promise.reject(new Error("offline")));
  const orbit = await (await loadPage())();
  assert.equal(orbit.source, "snapshot");
  assert.equal(orbit.epoch, Date.parse("2026-12-17T20:04:38.680Z") + .32);
  assert.equal(orbit.staleAt(sample), false);
  assert.equal(orbit.time(sample), sample);
  // Independent Python sgp4 (WGS72) plus Vallado GMST rotation of both vectors.
  const {xyz, velocity, speed} = orbit.at(sample);
  const expected = [-3746129.575,2445939.912,-5122856.991];
  const tangent = [-2358.970,-7083.513,-1664.452];
  assert.ok(xyz.every((x,i) => Math.abs(x - expected[i]) < .05));
  assert.ok(velocity.every((x,i) => Math.abs(x - tangent[i]) < .001));
  assert.ok(Math.abs(speed - 7.64926746) < .000001);
  assert.equal(fromECEF(...xyz,20).id, "UGLID1-L20-25554310643570705605");
  assert.throws(() => orbit.at(NaN), RangeError);
});

test("The open, Earth-fixed trajectory spans one orbit centred on the moving ISS", async t => {
  browser(t, () => Response.json([record]));
  const orbit = await (await loadPage())();
  const points = orbit.trajectory(sample);
  assert.equal(points.length, 361);
  assert.ok(orbit.period > 5500 && orbit.period < 5600);
  assert.deepEqual(points[180], orbit.at(sample).xyz);
  assert.deepEqual(points[0], orbit.at(sample - orbit.period*500).xyz);
  assert.deepEqual(points.at(-1), orbit.at(sample + orbit.period*500).xyz);
  assert.ok(Math.hypot(...points[0].map((x,i) => x - points.at(-1)[i])) > 1e6);
  for (const xyz of points) {
    const radius = Math.hypot(...xyz);
    assert.ok(radius > 6.7e6 && radius < 6.9e6);
  }
});

test("Concurrent requests share a fetch, and the two-hour cache survives a page reload", async t => {
  const {clock, fetch} = browser(t, () => Response.json([record]));
  const load = await loadPage();
  const [first, second] = await Promise.all([load(),load()]);
  assert.equal(first,second);
  assert.equal(first.source,"celestrak");
  assert.equal(orbitProvider(first),"CelesTrak");
  assert.equal(first.epoch, Date.parse("2026-12-18T06:00:00.123Z") + .456);
  const [url,options] = fetch.mock.calls[0].arguments;
  assert.equal(url,"https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON");
  assert.ok(options.signal instanceof AbortSignal);
  clock.now += 2*hour - 1;
  const next = await loadPage();
  const cached = await next();
  assert.equal(cached.source,"cache");
  assert.equal(fetch.mock.callCount(),1);
  assert.deepEqual(cached.at(clock.now), first.at(clock.now));
  clock.now++;
  assert.equal((await next()).source,"celestrak");
  assert.equal(fetch.mock.callCount(),2);
});

test("A 403 uses the ISS TLE, preserves its precise epoch and shares the result across pages", async t => {
  const {clock,fetch} = browser(t, url => url === fallback
    ? Response.json(tle) : new Response("Forbidden", {status:403}));
  clock.now = tleSample;
  const load = await loadPage();
  const [orbit,other] = await Promise.all([load(),load()]);
  assert.equal(orbit,other);
  assert.equal(fetch.mock.callCount(),2);
  assert.equal(fetch.mock.calls[1].arguments[0],fallback);
  assert.equal(orbit.source,"wheretheiss");
  assert.equal(orbitProvider(orbit),"Where the ISS at?");
  assert.equal(orbit.epoch,Date.parse("2026-12-18T13:05:57.703Z") + .2);
  assert.equal(orbit.time(clock.now),clock.now);
  // Independent Python sgp4.twoline2rv (WGS72) plus Vallado GMST rotation.
  const {xyz,velocity} = orbit.at(clock.now);
  const expected = [5869882.827,3099086.165,1462482.805];
  const tangent = [-3407.946,3704.302,5774.089];
  assert.ok(xyz.every((x,i) => Math.abs(x - expected[i]) < .05));
  assert.ok(velocity.every((x,i) => Math.abs(x - tangent[i]) < .001));
  const {initialOrbit,loadOrbit} = await import(`../js/orbit.js?page=${++page}`);
  for (const cached of [initialOrbit(),await loadOrbit()]) {
    assert.equal(cached.source,"cache");
    assert.equal(orbitProvider(cached),orbitProvider(orbit));
    assert.deepEqual(cached.at(clock.now),orbit.at(clock.now));
  }
  assert.equal(fetch.mock.callCount(),2);
  clock.now += 2*hour;
  fetch.mock.mockImplementationOnce(() => Response.json([{...record,EPOCH:"2026-12-19T01:00:00Z"}]));
  assert.equal((await loadOrbit()).source,"celestrak");
  assert.equal(fetch.mock.callCount(),3);
});

test("Network errors, bad primary data and expired primary elements all trigger failover", async t => {
  const {clock,fetch,storage} = browser(t, () => Response.json(tle));
  clock.now = Date.parse("2026-12-21T08:00:00Z");
  for (const failure of [
    () => Promise.reject(new Error("CORS")),
    () => new Response("not JSON"),
    () => Response.json([{...record,NORAD_CAT_ID:25545}]),
    () => Response.json([record]) // 74 hours old, TLE still under 72 hours
  ]) {
    storage.clear();
    fetch.mock.mockImplementationOnce(failure);
    const orbit = await (await loadPage())();
    assert.equal(orbit.source,"wheretheiss");
    assert.equal(orbit.staleAt(clock.now),false);
  }
});

test("Rejects wrong ISS identity, bad checksums, malformed fields, future and stale fallback elements", async t => {
  let payload;
  const {clock,storage} = browser(t, url => url === fallback
    ? Response.json(payload) : new Response("Forbidden", {status:403}));
  for (const [change,now] of [
    [{id:"25545"}], [{line1:tle.line1.replace("98067A","98067B")}],
    [{line2:tle.line2.replace("25544","25553")}],
    [{line1:tle.line1.slice(0,-1)+"7"}], [{line2:tle.line2.slice(0,-1)+"0"}],
    [{line2:tle.line2.replace("107.6396","1x7.6396")}],
    [{line1:tle.line1.replace("26352","26343")}], // same checksum, older than the snapshot
    [{},sample], [{},tleSample + 72*hour]
  ]) {
    storage.clear();
    clock.now = now ?? tleSample;
    payload = {...tle,...change};
    const orbit = await (await loadPage())();
    assert.equal(orbit.source,"snapshot");
    assert.equal(orbit.staleAt(clock.now),clock.now > tleSample);
  }
});

test("Neither feed can roll back a more recent cached orbit", async t => {
  const {clock,fetch,storage} = browser(t, url => Response.json(url === fallback ? tle : [record]));
  clock.now = tleSample;
  const fresh = {...record,EPOCH:"2026-12-18T21:00:00Z"};
  storage.set("uglid.iss.gp.v1",JSON.stringify({checked:clock.now-2*hour,record:fresh}));
  const orbit = await (await loadPage())();
  assert.equal(fetch.mock.callCount(),2);
  assert.equal(orbit.source,"cache");
  assert.equal(orbit.epoch,Date.parse(fresh.EPOCH));
});

test("A cached CelesTrak failure still permits a first request to the second provider", async t => {
  const {clock,fetch,storage} = browser(t, () => Response.json(tle));
  clock.now = tleSample;
  storage.set("uglid.iss.gp.v1",JSON.stringify({checked:clock.now - hour,record:null}));
  const orbit = await (await loadPage())();
  assert.equal(orbit.source,"wheretheiss");
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(fetch.mock.calls[0].arguments[0],fallback);
});

test("Invalid or stale responses do not replace a newer ISS record", async t => {
  const {clock, fetch} = browser(t, () => Response.json([record]));
  const load = await loadPage();
  const first = await load();
  for (const data of [
    new Response("blocked", {status:429}), new Response("not JSON"), Response.json([]),
    Response.json([record,record]), ...[
      {NORAD_CAT_ID:25545}, {INCLINATION:null}, {ECCENTRICITY:.5}, {MEAN_MOTION:1},
      {EPOCH:"2026-02-31T00:00:00"}, {EPOCH:"2026-12-17T00:00:00"}, {REF_FRAME:"ITRF"}
    ].map(change => Response.json([{...record,...change}]))
  ]) {
    clock.now += 2*hour;
    fetch.mock.mockImplementationOnce(() => data);
    const orbit = await load();
    assert.equal(orbit.source,"cache");
    assert.equal(orbit.epoch,first.epoch);
  }
});

test("Blocked storage still permits propagation and reuse on the current page", async t => {
  const {fetch} = browser(t, () => Response.json([record]));
  Object.defineProperty(globalThis,"localStorage", {
    configurable:true, get() { throw new Error("storage unavailable") }
  });
  const load = await loadPage();
  assert.equal((await load()).source, "celestrak");
  assert.equal((await load()).source, "cache");
  assert.equal(fetch.mock.callCount(), 1);
});

test("Rate limiting by both sources uses the snapshot without repeatedly hitting either server", async t => {
  const {fetch} = browser(t, () => new Response("rate limited", {status:429}));
  const first = await loadPage();
  assert.equal((await first()).source, "snapshot");
  const next = await loadPage();
  assert.equal((await next()).source, "snapshot");
  assert.equal(fetch.mock.callCount(), 2);
});

test("Old elements run a labelled moving demo near their own epoch after a timeout", async t => {
  const {clock, storage} = browser(t, (_url,{signal}) => new Promise((_resolve,reject) => {
    signal.addEventListener("abort",() => reject(signal.reason),{once:true});
  }));
  clock.now += 30*24*hour;
  storage.set("uglid.iss.gp.v1", "{broken");
  const load = await loadPage();
  t.mock.method(globalThis, "setTimeout", callback => { queueMicrotask(callback) });
  const orbit = await load();
  assert.equal(orbit.source,"snapshot");
  assert.equal(orbit.staleAt(clock.now),true);
  assert.equal(orbit.time(clock.now),orbit.epoch);
  assert.equal(orbit.time(clock.now+1000),orbit.epoch+1000);
  assert.notDeepEqual(orbit.at(orbit.time(clock.now)),orbit.at(orbit.time(clock.now+1000)));
});

test("A suspended tab switches to replay when its elements age past 72 hours", async t => {
  browser(t, () => Response.json([record]));
  const orbit = await (await loadPage())();
  const cutoff = orbit.epoch + 72*hour;
  assert.equal(orbit.time(cutoff),cutoff);
  assert.equal(orbit.staleAt(cutoff+1),true);
  assert.ok(Math.abs(orbit.time(cutoff+1)-orbit.epoch)<orbit.period*1000);
});

test("Page load has an orbit before the network completes and uses the freshest local epoch", async t=>{
  const {fetch} = browser(t,()=>Response.json([record]));
  const {initialOrbit,loadOrbit} = await import(`../js/orbit.js?page=${++page}`);
  const first = initialOrbit();
  assert.equal(first.source,"snapshot");
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(first.trajectory(sample).length,361);
  const updated = await loadOrbit();
  const local = initialOrbit();
  assert.equal(local.source,"cache");
  assert.deepEqual(local.at(sample),updated.at(sample));
  assert.equal(fetch.mock.callCount(),1);
});
