import { pickSurface } from "./pick.js";
import { wgs84ToECEF } from "./uglid.js";

const radians = Math.PI/180;

// At scales finer than a map pixel, keep surface motion legible with faint
// meridians and parallels. Subdivide the angular spacing by powers of two,
// bringing in the intermediate lines gradually as the camera closes in.
export function graticule(ctx,view,right,up) {
  const {w,h,center,planetRadius:r,lat,lon,inset,detail} = view;
  if (!detail) return;
  const x = (w/2-center.x)/r, y = (center.y-h/2)/r;
  const mid = pickSurface(x,y,lat,lon,view.roll);
  if (!mid) return;
  const cosine = Math.cos(mid.lat*radians);
  const face = Math.sqrt(Math.max(0,1-x*x-y*y));
  // Avoid crowding at the limb and the convergence of the meridians.
  const farCorner = Math.hypot(Math.abs(x)+w/(2*r),Math.abs(y)+h/(2*r));
  const strength = detail*Math.min(1,(.996-farCorner)*10,(face-.4)*4,(cosine-.1)*5);
  if (strength<=0) return;
  const pixels = r*radians;
  const spacing = Math.max(46,Math.min(w,h)*.13);
  const span = Math.hypot(w,h)/pixels/face;
  const point = {x:0,y:0,z:0};
  const scale = r/6378137;
  ctx.save();
  if (inset) {
    ctx.beginPath();
    ctx.rect(0,0,w,h);
    ctx.arc(inset.x,inset.y,inset.r+1,0,Math.PI*2);
    ctx.clip("evenodd");
  }
  ctx.lineWidth = .85;
  ctx.strokeStyle = "#87d4ff";
  for (const parallel of [true,false]) {
    const unit = parallel ? 1 : cosine;
    const step = 2**Math.floor(Math.log2(spacing/(pixels*unit)));
    const ratio = step*pixels*unit/spacing;
    const start = parallel ? mid.lat : mid.lon;
    const lines = Math.min(55,Math.ceil(span/(unit*step)));
    for (let odd=0;odd<=1;odd++) {
      ctx.globalAlpha = strength*.16*(odd ? 2*ratio-1 : 1);
      ctx.beginPath();
      for (let i=-lines;i<=lines;i++) {
        const index = Math.round(start/step)+i;
        if ((index & 1)!==odd) continue;
        const angle = index*step;
        let started = false;
        for (let j=-4;j<=4;j++) {
          const a = parallel ? angle : mid.lat+j*span/4;
          if (Math.abs(a)>90) continue;
          const b = parallel ? mid.lon+j*span/(4*cosine) : angle;
          [point.x,point.y,point.z] = wgs84ToECEF(a,b);
          const sx = center.x+right.dot(point)*scale, sy = center.y-up.dot(point)*scale;
          if (started) ctx.lineTo(sx,sy);
          else ctx.moveTo(sx,sy);
          started = true;
        }
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
