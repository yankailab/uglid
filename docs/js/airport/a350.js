import { bellyPaint, drawHull, finPaint, finU } from "../branding.js";
import * as T from "../vendor/three/three.module.min.js";
import { addWindshield } from "./windshield.js";
import {
  alloy, charcoal, createAirframe, cyan, finMap, loft, markings, navy, ocean,
  painted, patch, point, steel, white
} from "./airframe.js";

// A350-900 visual model in metres. Nose toward -X, +Y up, port wing toward +Z.
// The station tables describe the parked shape, including the unloaded winglets.
// Length 66.80 m, span 64.75 m, fin height 17.05 m.
const tau = 2*Math.PI;

// Sections sampled from the A350F Base v14 STEP assembly. Its axes are
// lateral, longitudinal, vertical. For this passenger variant the forward
// and aft sections retain their shapes, with the shorter constant-section
// barrel between them. The wing span is normalized to 64.75 m. The CAD
// model omits parked gear, so the fin tip sets our 6.253 m vertical datum.
//
// x, height of section centre, half-width, half-height
const body = [
  [-33.4,4.203,0,0],[-33.368,4.195,0.174,0.18],
  [-33.318,4.191,0.28,0.281],[-33.218,4.196,0.417,0.411],
  [-33.038,4.218,0.588,0.584],[-32.738,4.261,0.796,0.825],
  [-32.438,4.309,0.959,1.04],[-32.08,4.394,1.124,1.272],
  [-31.798,4.482,1.239,1.44],[-31.438,4.601,1.385,1.656],
  [-30.963,4.782,1.569,1.941],[-30.538,4.925,1.711,2.154],
  [-30.038,5.06,1.857,2.347],[-29.538,5.167,1.993,2.497],
  [-28.738,5.268,2.19,2.682],[-28.038,5.336,2.339,2.795],
  [-27.038,5.426,2.521,2.904],[-26.038,5.495,2.671,2.97],
  [-24.538,5.564,2.842,3.023],[-22.538,5.607,2.957,3.052],
  [-20.538,5.616,2.983,3.058],[-17.538,5.617,2.985,3.058],
  [7.042,5.617,2.985,3.058],[10.042,5.618,2.985,3.057],
  [12.042,5.64,2.985,3.035],[14.042,5.706,2.985,2.956],
  [16.042,5.806,2.984,2.822],[18.042,5.942,2.898,2.63],
  [20.042,6.095,2.614,2.354],[22.042,6.243,2.215,2.042],
  [24.042,6.383,1.768,1.733],[26.042,6.512,1.333,1.393],
  [28.042,6.631,1.083,1.042],[29.042,6.704,0.989,0.868],
  [30.042,6.794,0.843,0.69],[31.042,6.874,0.604,0.489],
  [31.316,6.885,0.521,0.421],[31.877,6.905,0.348,0.282]
];
// Half-span, leading and trailing x, leading height, section thickness,
// trailing-edge rise. The twist becomes pronounced in the curved winglet.
const wing = [
  [0,-14.25,1.99,3.7,2.05,-0.1],[2.9,-11.65,2.01,4.133,1.754,-0.075],
  [3.543,-11.06,2.019,4.224,1.697,-0.056],[4.99,-9.814,2.045,4.442,1.55,-0.069],
  [6.986,-8.23,2.054,4.723,1.314,-0.066],[8.982,-6.736,2.125,4.987,1.079,-0.045],
  [10.479,-5.653,2.404,5.165,0.923,-0.008],[11.976,-4.593,2.814,5.366,0.797,0.007],
  [13.972,-3.203,3.478,5.609,0.678,0.026],[15.968,-1.832,4.216,5.839,0.601,0.026],
  [17.964,-0.473,4.996,6.062,0.545,0.015],[19.96,0.88,5.803,6.277,0.495,-0.001],
  [23.952,3.583,7.471,6.672,0.387,-0.024],[27.944,6.298,9.193,7.037,0.284,-0.046],
  [29.231,7.172,9.756,7.153,0.269,-0.056],[29.541,7.423,9.895,7.182,0.26,-0.032],
  [29.94,7.747,10.085,7.233,0.255,0.004],[30.439,8.154,10.348,7.325,0.244,0.065],
  [30.938,8.584,10.656,7.484,0.239,0.131],[31.237,8.871,10.876,7.621,0.246,0.184],
  [31.437,9.087,11.046,7.735,0.255,0.231],[31.636,9.338,11.243,7.878,0.264,0.289],
  [31.836,9.643,11.479,8.063,0.272,0.353],[32.036,10.046,11.77,8.32,0.28,0.413],
  [32.185,10.477,12.044,8.616,0.25,0.416],[32.285,10.909,12.263,8.903,0.195,0.368],
  [32.335,11.237,12.387,9.112,0.129,0.293],[32.375,11.648,11.992,9.377,0.05,0.014]
];
// Half-span, leading and trailing x, section centre and thickness
const stabilizer = [
  [0,23.55,29.98,6.56,0.58],[1.1,24.4,30.375,6.687,0.532],
  [2,25.101,30.694,6.792,0.498],[4,26.659,31.402,7.025,0.422],
  [6,28.216,32.11,7.258,0.346],[8,29.774,32.818,7.492,0.27],
  [8.59,30.233,33.027,7.56,0.248],[9,30.755,33.172,7.607,0.204],
  [9.5,32.046,33.349,7.695,0.127],[9.6,32.644,33.384,7.703,0.082],
  [9.64,33.245,33.4,7.729,0.037]
];
// Height, leading and trailing x, lateral offset and thickness
const fin = [
  [6.75,21.3,28.8,0,1.025],[7.92,21.15,28.99,0,1],
  [8.503,21.349,29.248,0,0.951],[9.003,22.227,29.481,0,0.92],
  [9.753,23.056,29.831,0,0.905],[11.253,24.508,30.53,0,0.875],
  [13.253,26.439,31.463,0,0.752],[15.253,28.369,32.395,0,0.548],
  [16.753,29.791,33.095,0,0.376],[17.05,30.065,33.23,0,0.345]
];
// Upper, inboard lower and outboard lower ordinates in units of thickness.
// Cosine spacing puts more samples in the leading-edge radius.
const wingProfile = [
  [0,0,0],[.222,-.247,-.242],[.334,-.377,-.375],[.418,-.461,-.459],
  [.471,-.502,-.503],[.493,-.495,-.506],[.49,-.409,-.46],[.457,-.16,-.332],
  [.395,.054,-.073],[.3,.141,.087],[.174,.117,.112],[.061,.035,.037],[0,0,0]
];

function hullMap(side) {
  return painted(4096,512,[-33.4,0,66.8,Math.PI*2.98],c=>{
    drawHull(c);
    for (const station of [-31.85,-26.32,-18.2,-10.1,6.82,16.3,22.25,28]) {
      c.fillStyle="#24384d30";
      c.fillRect(station,0,.021,10);
    }
    const doors = [-25,-12.6,8.35,20.1];
    for (let i=0;i<84;i++) {
      const x=-23.91+i*.522;
      if (doors.some(d=>Math.abs(x-d)<.89)) continue;
      c.beginPath();
      c.roundRect(x-.15,4.08,.30,.435,.143);
      c.lineWidth=.053;
      c.strokeStyle="#97a9bb";
      c.stroke();
      c.fillStyle="#12293f";
      c.fill();
      c.fillStyle="#93c6e3";
      c.fillRect(x-.07,4.11,.14,.028);
    }
    for (const x of doors) {
      c.beginPath();
      c.roundRect(x-.565,3.52,1.13,2.15,.22);
      c.lineWidth=.041;
      c.strokeStyle="#6f8395";
      c.stroke();
      c.fillStyle="#142739";
      c.beginPath();
      c.ellipse(x,4.27,.103,.145,0,0,tau);
      c.fill();
      c.fillStyle="#7f95ac";
      c.fillRect(x-.34,4.75,.22,.054);
      c.fillStyle="#e07335";
      c.fillRect(x+.15,4.63,.2,.042);
    }
    markings(c,side,-19.16,1.56,[
      [-28.34,4.96,.53,1.8,"A350"],[22.39,4.1,.54,3.15,"A350-900"]
    ]);
    c.fillStyle="#637081";
    c.fillRect(-27.1,8.7,2.5,.036);
    c.fillRect(-27.1,8.7,.03,.74);
  });
}

export function createA350() {
  const {add,strut,ellipsoid,ring,wheel,wings,tail,assemble}=createAirframe("UGLID • Airbus A350-900");
  const profile=loft(body,3);
  const rudder=finMap(28.13,6.44,3.3,32.5);
  for (const side of [-1,1]) {
    const hull=patch(profile,48,([x,y,a,b],t)=>
      [x,y+b*Math.cos(t*Math.PI),side*a*Math.sin(t*Math.PI),(x+33.4)/66.8,1-t],side<0);
    add(hull,0xffffff,"Fuselage "+side,hullMap(side));
  }
  addWindshield(profile,add);
  // Belly fairing, APU tail nozzle, and upper/lower aerials.
  ellipsoid(-3.129,3.545,0,11.76,1.64,3.514,bellyPaint);
  ring([[31.82,.35],[31.99,.319],[31.99,.245],[31.78,.245],[31.78,0]],6.905,0,charcoal,"metal",18);
  for (const x of [-20,5,10.6]) {
    ellipsoid(x,8.65,0,.46,.185,.104,white);
  }
  ellipsoid(-1.8,8.68,0,.129,.091,.094,0xff3011,"lamp");
  ellipsoid(-3.8,1.90,0,.14,.10,.10,0xff3011,"lamp");

  // Closed, cambered airfoils, with cosine sample spacing at the leading edge.
  const section=loft(wingProfile.map((r,i)=>[i,...r]),2);
  function foil(stations,side,finish,map,vertical=false) {
    const rows=loft(stations,stations===wing?2:4);
    const sample=([span,front,back,offset,h,rise],v)=>{
      const u=.5-.5*Math.cos(tau*v);
      const x=front+u*(back-front);
      if(stations===wing) {
        const [,upper,root,outer]=section[Math.round(48*Math.min(v,1-v))];
        const blend=T.MathUtils.smoothstep(span,4,14);
        const ordinate=v>.5?root+(outer-root)*blend:upper;
        return [x,offset+rise*u+h*ordinate,span*side,u,1-span/stations.at(-1)[0]];
      }
      const half=5*h*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4);
      const value=offset+(v>.5?-half:half);
      if (vertical) return [x,span,value,finU(x,v),span/18];
      return [x,value+1.1*h*(u-.5)**2,span*side,u,1-span/stations.at(-1)[0]];
    };
    add(patch(rows,48,sample,!vertical && side===1),0xffffff,finish,map);
    const tip=stations.at(-1);
    const ends=Array.from({length:25},(_,i)=>i/48);
    add(patch(ends,1,(t,v)=>sample(tip,v ? 1-t : t)),vertical?finPaint:steel);
  }
  foil(fin,1,"Fin",rudder,true);
  for (const side of [-1,1]) {
    foil(wing,side,"Wings",wings);
    foil(stabilizer,side,"Tailplanes",tail);
    // Flap-track canoe fairings. They project just beyond the trailing edge.
    for (const [x,y,z,l] of [[.53,4.37,7.828,2.43],[1.74,5.05,12.65,2.14],[3.29,5.58,17.05,2.20]]) {
      ellipsoid(x,y,side*z,l,.44,.40,0xb8c9d4);
    }
    ellipsoid(9.85,8.14,side*31.82,.18,.077,.11,side>0?0xff2f22:0x19ff92,"lamp");

    // Trent XWB. Rolled metal lip and inner acoustic liner surround 22 swept
    // fan blades. Three nested nozzles leave a dark annular bypass opening.
    const z=side*10.42, y=2.848;
    ring([[-12.09,1.638],[-12.00,1.734],[-11.89,1.811],[-11.75,1.866],[-11.45,1.926]],y,z,steel,"metal");
    ring([[-11.45,1.926],[-11.2,1.96],[-10.75,2.002],[-10.35,2.014],[-9.75,1.998],[-9.25,1.971]],y,z,navy);
    ring([[-9.25,1.971],[-9.08,1.959]],y,z,cyan);
    ring([[-9.08,1.959],[-8.75,1.934],[-8.25,1.889],[-7.75,1.834],[-7.25,1.77],
      [-6.75,1.696],[-6.35,1.626],[-6.1,1.574]],y,z,ocean);
    ring([[-6.1,1.574],[-5.95,1.539],[-5.95,1.48],[-6.25,1.46]],y,z,alloy,"metal");
    ring([[-6.25,1.46],[-6.84,1.44],[-6.84,.88]],y,z,charcoal,"metal");
    ring([[-6.93,1.23],[-6.16,.96],[-5.52,.81],[-5.306,.68],[-5.306,.61],
      [-5.65,.58],[-5.65,0]],y,z,0x697481,"metal");
    ring([[-5.65,.56],[-5.32,.52],[-4.66,.36],[-3.92,.074],[-3.848,0]],y,z,0x454c56,"metal");
    ring([[-11.77,1.549],[-12.03,1.567],[-12.09,1.638]],y,z,white,"metal");
    ring([[-9.93,1.558],[-11.77,1.549]],y,z,0x5c7186,"metal");
    ring([[-9.58,0],[-9.58,1.56],[-9.93,1.558]],y,z,0x0b1016,"rubber");
    for (let i=0;i<22;i++) {
      const span=[0,.125,.25,.375,.5,.625,.75,.875,1];
      const blade=(u,v)=>{
        const r=.28+1.273*u, a=i*tau/22+.48*u-.30*u*u-.19*u**3+(.28-.067*u)*v;
        return [-9.94+.16*v*v-.08*u,y+r*Math.cos(a),z+r*Math.sin(a)];
      };
      add(patch(span,1,(u,v)=>blade(u,v*.079)),0xc2cfdb,"metal");
      add(patch(span,3,(u,v)=>blade(u,.079+v*.921)),0x495f72,"metal");
    }
    ring([[-10.35,0],[-10.32,.087],[-10.22,.195],[-9.99,.294],[-9.72,.40]],y,z,0x243243,"rubber",24);
    add(patch(Array.from({length:23},(_,i)=>i/22),1,(u,v)=>{
      const r=u*.215+v*.041, a=6.6*u;
      return [-10.362+3.1*r*r,y+r*Math.cos(a),z+r*Math.sin(a)];
    }),white);
    // Pylon continuous with the underside of the wing.
    add(patch([[-10.46,4.845,.08,.03],[-9.7,4.83,.28,.22],[-8.42,4.68,.42,.54],
      [-6.51,4.32,.53,.89],[-5.99,4.28,.55,.937],[-4.33,4.21,.49,.815],
      [-3.37,4.25,.38,.853],[-1.21,4.73,.2,.48],[.59,5.04,.035,.148]],20,([x,h,a,b],v)=>
        [x,h+b*Math.cos(v*tau),z+a*Math.sin(v*tau)]),white);
    ellipsoid(-9.2,4.48,z+side*.87,.98,.18,.036,alloy);
  }

  for (const side of [-1,1]) {
    const z=5.32*side;
    const base=point(1.16,.76,z);
    strut(base,point(1.16,4.6,z),.18,steel);
    strut(point(1.16,1.78,z),point(1.16,3.75,z),.235,alloy);
    strut(point(.17,.73,z),point(2.15,.73,z),.185,alloy);
    strut(point(1.16,1.38,z),point(-.47,3.43,z),.108,steel);
    strut(base,point(1.76,4.36,side*3.37),.12,steel);
    add(new T.BoxGeometry(1.34,1.57,.10).translate(1.15,2.84,z+side*.42),white);
    for (const x of [.21,2.11]) {
      strut(point(x,.73,z-.58),point(x,.73,z+.58),.14,alloy);
      for (const dz of [-.48,.48]) wheel(x,.73,z+dz,.73,.51);
    }
    wheel(-27.26,.53,side*.255,.53,.335);
    strut(point(-27.26,.55,side*.1),point(-26.98,2.91,side*.1),.077,steel);
    add(new T.BoxGeometry(.97,.86,.052).translate(-27.06,2.28,side*.35),white);
  }
  strut(point(-27.26,.53,0),point(-26.98,2.92,0),.13,alloy);
  strut(point(-27.21,1.32,0),point(-25.68,2.46,0),.102,steel);

  return assemble();
}
