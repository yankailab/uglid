import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(),"uglid-portal-"));
const site = join(root,"uglid");
const read = file => readFileSync(join(site,file),"utf8");

const build = () => execFileSync("bash",[fileURLToPath(new URL("../build.sh",import.meta.url)),site]);
before(build);
after(() => rmSync(root,{recursive:true,force:true}));

const pages = ["index.html","globe.html","landscape.html","mro.html"];

test("Fresh and incremental builds exclude the retired standalone pages",()=>{
  const retired=["airport.html","hangar.html","explorer.html","hero.html"];
  for(const page of retired) {
    assert.ok(!existsSync(join(site,page)),page);
    writeFileSync(join(site,page),"stale");
  }
  build();
  for(const page of retired) assert.ok(!existsSync(join(site,page)),page);
});

test("The MRO explorer includes both the airport stand and hangar controls",()=>{
  const mro=read("mro.html");
  for(const view of ["stand","hangar","overview"]) assert.ok(mro.includes('data-view="'+view+'"'),view);
  for(const id of ["play","overhead","replay"]) assert.ok(mro.includes('id="'+id+'"'),id);
  assert.match(mro,/src="js\/mro\/main\.js"/);
  assert.match(mro,/href="css\/airport\.css"/);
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

test("Earth and ISS share one globe and bookmarked guide examples survive the move",()=>{
  const home=read("index.html"), globe=read("globe.html");
  assert.match(home,/href="globe\.html#guide-example"/);
  assert.match(globe,/data-site="earth"/);
  assert.match(globe,/data-site="iss"/);
  assert.match(globe,/id="markers"/);
  assert.match(globe,/id="depth"/);
  assert.match(globe,/id="hero-overlay"/);
  assert.match(globe,/js\/explorer\.js/);
  assert.match(read("explorer/index.html"),/globe\.html" \+ location.search \+ location.hash/);
});

test("All pages resolve their local links and assets under the GitHub Pages project path",()=>{
  for (const page of pages) {
    const html = read(page);
    assert.match(html,/href="css\/site\.css"/);
    for (const [,link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const url = new URL(link,"https://example.org/uglid/"+page);
      if (url.hostname!=="example.org") continue;
      assert.ok(url.pathname.startsWith("/uglid/"),page+" links outside the project at "+link);
      assert.ok(existsSync(join(root,url.pathname)),page+" has a missing link to "+link);
    }
  }
  assert.ok(!existsSync(join(site,"tests")));
});

test("The portal reuses the journey and links all three explorers with local scene previews",()=>{
  const home=read("index.html");
  assert.match(home,/id="hero-scene"/);
  assert.equal([...home.matchAll(/class="chapter[ "]/g)].length,5);
  assert.match(home,/Submillimetre.*L40.*0\.122 mm/s);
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
