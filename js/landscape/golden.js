// Golden Gate Bridge, San Francisco. Span, tower and rope dimensions from
// https://www.goldengate.org/bridge/history-research/statistics-data/design-construction-stats/
// Datum at midspan, sea level. Bridge north is 5.37° west of true north.
// Approximate profiles, shortened approaches and illustrative traffic.
export function golden(m) {
  const angle = 5.37 * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const at = ([x,y,z]) => [x*c-y*s, y*c+x*s, z];
  const iron = "#da452b", sun = "#f25b32", oxide = "#ab3424", dark = "#802921";
  const stone = "#b9aca0", asphalt = "#41454c", ivory = "#fff8d8";
  const box = (p, size, color=iron) => m.box(at(p), size, color, angle);
  const beam = (a,b,w,color=iron,d=w) => m.beam(at(a), at(b), w, color, d);
  const sides = [-1,1];
  const bay = 15.24, tower = 42*bay, end = tower+22.5*bay;
  const road = y => 76.2 - 4.6*(y/end)**2;
  const cable = y => {
    const a = Math.abs(y);
    if (a <= tower) return 82 + 140*(a/tower)**2;
    const t = (a-tower)/(end-tower);
    return 222 - 165*t + 23*t*t;
  };

  for (const dir of sides) {
    const y = tower*dir;
    // The south pier has an oval concrete fender enclosing the base.
    if (dir < 0) {
      for (let i=0; i<36; i++) {
        const p = j => [41*Math.cos(j*Math.PI/18),y+22*Math.sin(j*Math.PI/18),1.1];
        beam(p(i),p(i+1),2.5,"#dacebd",3.4);
      }
    }
    box([0,y,3],[52,26,8],"#958881");
    box([0,y,8],[49,23,2],stone);
    for (const side of sides) {
      const x = side*15;
      box([x,y,11],[13,19,5],"#c4b7a6");
      // Stepped legs with deep channels and projecting outer ribs.
      const stops = [13,67,116,157,192,221];
      for (let j=0;j<5;j++) {
        const height = stops[j+1]-stops[j], z = stops[j]+height/2;
        const w = 10-j*.85, d = 16-j*1.75;
        box([x,y,z],[w,d,height],iron);
        for (const k of sides) {
          box([x+k*(w/2+.09),y,z],[.2,d*.38,height],oxide);
          box([x,y+k*(d/2+.09),z],[w*.44,.2,height],oxide);
          for (const l of sides) {
            box([x+l*(w/2-.52),y+k*(d/2-.34),z],[1.5,1.4,height],sun);
            box([x+l*w*.255,y+k*(d/2+.15),z],[.35,.58,height],iron);
          }
        }
      }
      box([x,y,221],[7.2,10,3.5],sun);
      box([x,y,223.6],[5.7,8.5,2.2],iron);
      box([x,y,225.4],[4.9,5.7,1.5],oxide);
      box([x,y,226.6],[1.4,1.4,.9],"#ffaf55");
      for (const dy of sides) {
        beam([x,y+dy*20,1],[x,y+dy*20,5],.45,stone);
        box([x,y+dy*20,5],[1.3,1.3,1.3],ivory);
      }
    }

    // Below-deck cross bracing and the progressively shorter portals.
    for (const dirX of sides) {
      beam([10*dirX,y,13],[-10*dirX,y,38],2.9,iron,5);
      beam([10*dirX,y,38],[-10*dirX,y,63],2.9,iron,5);
    }
    for (const z of [38,63,116,157,192,219]) {
      const h = z > 180 ? 5.3 : 6.8;
      box([0,y,z],[26,6.5,h],iron);
      for (const k of sides) {
        box([0,y,z+k*h*.44],[26,7.1,.65],sun);
        box([0,y+k*3.27,z],[21,.12,h*.46],oxide);
        for (const dz of sides) {
          box([k*9.8,y,z+dz*h*.62],[5.4,6.4,2.4],iron);
          box([k*10.7,y,z+dz*h*.94],[4.5,6.2,2.2],oxide);
        }
      }
    }
  }

  const intervals = [-end];
  for (let i=-64;i<=64;i++) intervals.push(i*bay);
  intervals.push(end);

  // The outer ironwork uses a Warren truss, one V per suspender bay.
  function deck(a,b,span) {
    const za=road(a), zb=road(b);
    // Extrude the deck and stringers through adjacent bays without
    // duplicating internal faces or leaving seams at gradient changes.
    const rail = (x,z,w,h,col) => {
      const ring = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j]) => {
        const dx=x+i*w/2, dz=z+j*h/2;
        return [at([dx,a,za+dz]),at([dx,b,zb+dz])];
      });
      for (let i=0;i<4;i++) {
        const [p,q]=ring[i], [u,v]=ring[(i+1)%4];
        if (a<b) m.quad(p,q,v,u,col);
        else m.quad(p,u,v,q,col);
      }
      if (Math.abs(b)===end+12*bay) {
        const cap=ring.map(pair=>pair[1]);
        if (b>0) cap.reverse();
        m.quad(...cap,col);
      }
    };
    rail(0,-.48,19,.96,asphalt);
    rail(0,.32,.32,.64,"#d0c7b7");
    for (const k of sides) {
      rail(k*11.35,-.28,3.7,1,"#aba498");
      rail(k*13,.98,.26,1.55,oxide);
      rail(k*9.6,.56,.24,.75,sun);
      const x = k*11.4;
      rail(x,-1.1,.92,1.22,sun);
      rail(x,-8,.88,.84,oxide);
      beam([x,a,za-8],[x,a,za-1],.49,iron);
      const apex = [x,(a+b)/2,(za+zb)/2-1];
      beam([x,a,za-8],apex,.5,iron);
      beam([x,b,zb-8],apex,.5,iron);
      if (!span) continue;
      const xc = k*13.63, ca = cable(a), cb = cable(b);
      m.cylinder(at([xc,a,ca]),at([xc,b,cb]),.46,sun,10);
      if (Math.abs(a)===tower || a===-end) continue;
      beam([xc,a-.45,ca],[xc,a+.45,ca+(cb-ca)*.9/(b-a)],1.2,oxide);
      for (const dy of [-.36,.36]) {
        // Slightly wider than scale so both ropes survive a distant view.
        beam([xc,a+dy,za-.6],[xc,a+dy,ca],.14,iron);
      }
      beam([x,a,za-1],[xc,a,za-.6],.72,iron);
    }
    beam([-11.5,a,za-7.95],[11.5,a,za-7.95],.62,oxide);
  }

  for (let i=1;i<intervals.length;i++) deck(intervals[i-1],intervals[i],true);
  // Concrete anchorages and approach viaducts, including the Fort Point arch.
  for (const k of sides) {
    const a = end*k;
    box([0,a,32],[35,22,69],stone);
    box([0,a,61],[38,25,4],"#d6c9b9");
    for (const v of sides) {
      box([v*14,a,72],[6.9,22,19],stone);
      box([v*14,a,82],[7.5,23,1.4],"#d4c7b6");
      box([v*14,a,84],[5.4,12,3.2],stone);
      beam([v*13.63,a,80],[v*13.63,a+27*k,62],1.2,sun);
    }
    for (let i=0;i<12;i++) {
      const ya = a+k*i*bay, yb=ya+k*bay;
      deck(ya,yb,false);
      if (i===10 || (i===5 && k>0)) box([0,ya,31],[32,11,66],stone);
      if (i===11) box([0,yb-k*4,31],[28,8,66],stone);
      if (k>0 || i>=10) continue;
      const arch = j => 24+36*(1-((j-5)/5)**2);
      for (const side of sides) {
        const x=side*10;
        beam([x,ya,arch(i)],[x,yb,arch(i+1)],1.6,iron);
        beam([x,ya,arch(i)],[x,ya,road(ya)-8],.83,oxide);
        beam([x,ya,arch(i)],[x,yb,road(yb)-8],.64,iron);
      }
    }
  }

  for (let j=-94;j<=94;j++) {
    const y=j*12.2, z=road(y);
    for (const lane of [-2,-1,1,2]) {
      const x=lane*3.14;
      m.quad(at([x-.095,y-1.6,z+.07]),at([x+.095,y-1.6,z+.07]),
             at([x+.095,y+1.6,z+.07]),at([x-.095,y+1.6,z+.07]),ivory);
    }
    if (j%4===0) for (const side of sides) {
      const x=side*9.7;
      beam([x,y,z],[x,y,z+8],.16,iron);
      beam([x,y,z+8],[x*.79,y,z+8.9],.12,iron);
      box([x*.79,y,z+8.92],[1.18,.4,.25],ivory);
    }
  }

  // A reproducible traffic pattern keeps cell occupancy stable.
  const finishes = ["#e7e6df","#556579","#232a36","#ddd6cb","#b6472b","#758290","#f4bc54"];
  for (let j=0;j<113;j++) {
    const x=(j%2===0?1:-1)*(1.64+(j*17%3)*3.08);
    const y=(j-56)*20+6*Math.sin(j*13), z=road(y);
    const paint=finishes[j*3%finishes.length];
    box([x,y,z+.54],[1.88,4.7,.95],paint);
    box([x,y,z+1.22],[1.67,2.73,.51],"#243848");
    box([x,y,z+1.52],[1.59,2.52,.16],paint);
  }
}
