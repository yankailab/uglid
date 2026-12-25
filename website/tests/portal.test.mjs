import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(),"uglid-portal-"));
const site = join(root,"uglid");
const read = file => readFileSync(join(site,file),"utf8");

const build = () => execFileSync("bash",[fileURLToPath(new URL("../build.sh",import.meta.url)),site]);
before(build);
after(() => rmSync(root,{recursive:true,force:true}));

const pages = ["index.html","globe.html","landscape.html","mro.html"];

test("Fresh and incremental builds exclude retired pages, scripts, styles, fonts and logos",()=>{
  const retired=[
    "js/journey/airfield.js","js/journey/flyby.js","js/journey/ground.js",
    "js/journey/maintenance.js","js/journey/repair.js","js/journey/route.js",
    "js/journey/space.js","js/journey/stud.js","js/journey/terrain-cells.js",
    "js/journey/terrain.js","js/journey/warp.js","assets/journey/delta.webp",
    "assets/journey/hong-kong.webp","assets/journey/lantau.webp","assets/journey/region.webp",
    "assets/journey/relief.bin",
    "airport.html","hangar.html","explorer.html","hero.html",
    "assets/fonts/geist-sans.woff2","assets/fonts/Geist-OFL.txt",
    "js/airport.js","js/hangar.js","js/hero.js","js/home.js","js/landscape/voxel.js",
    "css/airport.css","css/portal.css","css/explorer.css",
    "assets/images/mark.svg","assets/logo/UGLID-logo-white.png","assets/logo/favicon.png",
    "assets/logo/stacked/UGLID-stacked-black.svg","assets/logo/favicon-sizes/favicon-192x192.png",
  ];
  for(const file of retired) {
    assert.ok(!existsSync(join(site,file)),file);
    mkdirSync(dirname(join(site,file)),{recursive:true});
    writeFileSync(join(site,file),"stale");
  }
  writeFileSync(join(site,"js/local.js"),"unrelated");
  build();
  assert.equal(read("js/local.js"),"unrelated");
  assert.ok(!existsSync(join(site,"assets/logo/stacked")));
  rmSync(join(site,"js/local.js"));
  for(const file of retired) assert.ok(!existsSync(join(site,file)),file);
});

test("Pages share a local Google Sans Flex font and standalone diagrams embed it",()=>{
  const font="assets/fonts/google-sans-flex.woff2";
  assert.equal(readFileSync(join(site,font)).toString("ascii",0,4),"wOF2");
  assert.ok(read("css/site.css").includes("../"+font));
  for (const page of pages) {
    assert.ok(read(page).includes('as="font" href="'+font+'"'),page);
  }
  for (const diagram of ["assets/images/voxel-path.svg","guide/uglid-overview.svg"]) {
    const svg=read(diagram);
    assert.match(svg,/font-family:\s*"Google Sans Flex"/);
    assert.match(svg,/data:font\/woff2;base64,d09GM/);
  }
});

test("Shared brand, browser icons and PNG fallbacks are available on every page",()=>{
  for (const file of [...pages,"explorer/index.html"]) {
    const html=read(file);
    assert.match(html,/<title>[^<]*Universal Geolocation ID[^<]*<\/title>/);
    for (const [rel,asset] of [["icon","favicon.svg"],["icon","favicon-sizes/favicon-32x32.png"],["apple-touch-icon","favicon-sizes/favicon-180x180.png"]]) {
      const link="assets/logo/"+asset;
      const path=file.startsWith("explorer/")?"../"+link:link;
      assert.ok(html.includes('rel="'+rel+'"') && html.includes('href="'+path+'"'),file+" needs "+path);
      assert.ok(existsSync(join(site,link)),link);
    }
    if (file==="explorer/index.html") continue;
    const logos=html.match(/<picture class="wordmark">[\s\S]*?<\/picture>/g)??[];
    assert.equal(logos.length,file==="index.html"?2:1,file);
    for (const logo of logos) {
      assert.match(logo,/srcset="assets\/logo\/UGLID-logo-white\.svg"/);
      assert.match(logo,/src="assets\/logo\/web\/UGLID-logo-white\.png"/);
    }
  }
  assert.ok(existsSync(join(site,"assets/logo/favicon-sizes/favicon-256x256.png")));
  for (const shade of ["black","white"]) {
    assert.ok(existsSync(join(site,"assets/logo/UGLID-logo-"+shade+".svg")));
    const png=readFileSync(join(site,"assets/logo/web/UGLID-logo-"+shade+".png"));
    assert.equal(png.readUInt32BE(16),860);
    assert.equal(png.readUInt32BE(20),240);
  }
});

test("All application scripts and styles are reachable from the four pages",()=>{
  const used=new Set();
  // All local imports, including lazy modules and workers, use relative JS URLs.
  const dependency=/["'](\.{1,2}\/[^"'\s]+\.js)["']/g;
  const entry=/<(?:script[^>]+src|link rel="stylesheet" href)="((?:js|css)\/[^"]+)"/g;
  function visit(file) {
    if (used.has(file)) return;
    used.add(file);
    assert.ok(existsSync(join(site,file)),file);
    if (file.startsWith("js/vendor/") || !file.endsWith(".js")) return;
    for (const [,source] of read(file).matchAll(dependency)) {
      visit(posix.join(posix.dirname(file),source));
    }
  }
  for (const page of pages) {
    for (const [,file] of read(page).matchAll(entry)) visit(file);
  }
  for (const dir of ["css","js"]) {
    for (const file of readdirSync(join(site,dir),{recursive:true})) {
      const path=dir+"/"+file.replaceAll("\\","/");
      if (path.startsWith("js/vendor/") || !file.endsWith("."+dir)) continue;
      assert.ok(used.has(path),path+" is unreachable");
    }
  }
});

test("The MRO explorer includes both the airport stand and hangar controls",()=>{
  const mro=read("mro.html");
  for(const view of ["stand","hangar","overview"]) assert.ok(mro.includes('data-view="'+view+'"'),view);
  for(const id of ["play","overhead","replay"]) assert.ok(mro.includes('id="'+id+'"'),id);
  assert.match(mro,/src="js\/mro\/main\.js"/);
  assert.match(mro,/href="css\/mro\.css"/);
});

test("Every page links to the three homepage sections in order and the GitHub repository",()=>{
  const home=read("index.html");
  const menu=html=>html.match(/<nav .*?<\/nav>/s)[0].replace(/\s+/g," ");
  const anchors=["what-is-uglid","specifications","explorers"];
  let previous=-1;
  for (const anchor of anchors) {
    const index=home.indexOf('id="'+anchor+'"');
    assert.ok(index>previous);
    previous=index;
  }
  assert.deepEqual([...menu(home).matchAll(/<a href="([^"]+)"/g)].map(m=>m[1]),
    [...anchors.map(x=>"./#"+x),"https://github.com/yankailab/uglid"]);
  for (const page of pages) assert.equal(menu(read(page)),menu(home));
  assert.doesNotMatch(home,/class="eyebrow"/);
  assert.match(home,/assets\/images\/voxel-path\.svg/);
});

test("The homepage can load its sections without preloading the 3D scene",()=>{
  const home=read("index.html");
  const assets=home.match(/<template id="journey-assets">.*?<\/template>/s)?.[0];
  assert.ok(assets);
  for (const file of ["earth.jpg","lights.jpg","QTX-3.glb","three.module.min.js","journey/main.js"]) {
    assert.ok(assets.includes(file),file);
    assert.ok(!home.replace(assets,"").includes(file),file+" loads outside the deferred template");
  }
  assert.match(home,/<link rel="preload" as="font"/);
});

test("The static homepage can draw stars without importing a 3D renderer",()=>{
  // Follow only static imports. The WebGL journey is a separate dynamic import.
  const seen=new Set();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    assert.ok(!file.startsWith("js/vendor/") && !file.startsWith("js/journey/"),file);
    for (const [,path] of read(file).matchAll(/^import .*? from ["']([^"']+)["']/gm)) {
      visit(posix.join(posix.dirname(file),path));
    }
  }
  visit("js/portal.js");
  assert.ok(seen.has("js/canvas.js"));
  const home=read("index.html").replace(/<template id="journey-assets">.*?<\/template>/s,"");
  for (const [,file] of home.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)) {
    assert.ok(seen.has(file),file+" is preloaded on the static path");
  }
});

test("Earth and ISS share one globe and bookmarked guide examples survive the move",()=>{
  const home=read("index.html"), globe=read("globe.html");
  assert.match(home,/href="globe\.html#guide-example"/);
  assert.match(globe,/data-site="earth"/);
  assert.match(globe,/data-site="iss"/);
  const canvases=[...globe.matchAll(/<canvas id="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(canvases,["stars","hero-planet","markers","hero-overlay"]);
  assert.ok(globe.indexOf('id="hero-planet"')<globe.indexOf('id="map"'));
  assert.match(globe,/id="depth"/);
  assert.match(globe,/js\/explorer\.js/);
  assert.match(read("explorer/index.html"),/globe\.html" \+ location.search \+ location.hash/);
});

test("All pages resolve their local links and assets under the GitHub Pages project path",()=>{
  for (const page of pages) {
    const html = read(page);
    assert.match(html,/href="css\/site\.css"/);
    for (const [,link] of html.matchAll(/(?:href|src|srcset)="([^"]+)"/g)) {
      const url = new URL(link,"https://example.org/uglid/"+page);
      if (url.hostname!=="example.org") continue;
      assert.ok(url.pathname.startsWith("/uglid/"),page+" links outside the project at "+link);
      assert.ok(existsSync(join(root,url.pathname)),page+" has a missing link to "+link);
    }
  }
  assert.ok(!existsSync(join(site,"tests")));
});

test("Documentation and published credit files link to existing local resources",()=>{
  const files = ["../../README.md","../README.md"].map(path=>fileURLToPath(new URL(path,import.meta.url)));
  for (const dir of ["iss","journey","landscape"]) files.push(join(site,"assets",dir,"README.md"));
  for (const file of files) {
    const markdown = readFileSync(file,"utf8");
    const links = [
      ...markdown.matchAll(/\]\(([^)\s]+)\)/g),
      ...markdown.matchAll(/(?:src|srcset|href)="([^"]+)"/g)
    ];
    for (const [,link] of links) {
      if (/^(?:https?:|#)/.test(link)) continue;
      const target = join(dirname(file),link.split("#")[0]);
      assert.ok(existsSync(target),file+" has a missing link to "+link);
    }
  }
});

test("The portal shows City in the Mist without preview controls and links all three explorers with local scene previews",()=>{
  const home=read("index.html");
  assert.match(home,/id="hero-scene"/);
  assert.match(home,/<h1><span>UGLID:<\/span> Universal Geolocation ID<\/h1>/);
  assert.equal([...home.matchAll(/class="chapter[ "]/g)].length,6);
  assert.match(home,/QTX-3.*31\.25 millimetres.*steel tower/s);
  const hero=home.match(/<main id="hero">.*?<\/main>/s)[0];
  assert.doesNotMatch(hero,/<(?:button|input|dialog)\b/);
  assert.doesNotMatch(home,/station\.glb|preview\.css/);
  assert.ok(existsSync(join(site,"assets/journey/QTX-3.glb")));
  assert.match(home,/js\/portal\.js/);
  assert.match(read("js/portal.js"),/journey\/main\.js/);
  assert.doesNotMatch(home,/id="hero-tools"|js\/home\.js/);
  const cards=home.match(/<section [^>]*id="explorers".*?<\/section>/s)[0];
  assert.equal((cards.match(/<a href=/g)??[]).length,3);
  for(const name of ["globe","mro","landscape"]) {
    assert.ok(cards.includes('href="'+name+'.html"'));
    assert.ok(cards.includes('src="assets/images/explorer-'+name+'.webp"'));
    const explorer=read(name+".html");
    assert.match(explorer,/css\/explorers\.css/);
    assert.match(explorer,/class="destinations"/);
    for(const id of ["address","selected","controls","resolution","finer","coarser","layers","full","reset"]) {
      assert.ok(explorer.includes('id="'+id+'"'),name+" needs "+id);
    }
    const ids=[...explorer.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(ids.length,new Set(ids).size);
  }
});
