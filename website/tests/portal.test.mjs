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

test("The ISS and the point explorer have separate pages with matching menus",()=>{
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
  for (const page of ["index.html","globe.html","explorer.html","airport.html"]) {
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
