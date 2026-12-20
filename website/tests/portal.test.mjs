import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(),"uglid-portal-"));
const site = join(root,"uglid");
const read = file => readFileSync(join(site,file),"utf8");

before(() => execFileSync("bash",[fileURLToPath(new URL("../build.sh",import.meta.url)),site]));
after(() => rmSync(root,{recursive:true,force:true}));

test("The camera journey and the point explorer have separate pages with matching menus",()=>{
  const home = read("index.html"), explorer = read("explorer.html");
  const header = html => html.match(/<header>.*?<\/header>/s)[0].replace(' aria-current="page"','');
  assert.equal(header(home),header(explorer));
  assert.match(header(home),/href="explorer\.html"/);
  assert.match(home,/<footer>.*?href="explorer\.html"/s);
  assert.match(home,/href="explorer\.html#guide-example"/);
  assert.match(home,/id="hero-scene"/);
  assert.doesNotMatch(home,/id="markers"|js\/explorer\.js/);
  assert.match(explorer,/id="markers"/);
  assert.doesNotMatch(explorer,/id="hero-scene"|js\/home\.js|http-equiv="refresh"/);
  assert.match(read("explorer/index.html"),/\.\.\/explorer\.html/);
});

test("All pages resolve their local links and assets under the GitHub Pages project path",()=>{
  for (const page of ["index.html","globe.html","explorer.html","airport.html","hangar.html","hero.html","landscape.html","mro.html"]) {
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
  const hero=html=>html.match(/<main id="hero">.*?<\/main>/s)[0];
  assert.equal(hero(home),hero(read("hero.html")));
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
