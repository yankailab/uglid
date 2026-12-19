import * as T from "../vendor/three/three.module.min.js";
import { mount } from "./machines.js";

const yellow=0xffbe25, gold=0xe58a00, teal=0x148794, steel=0x455969;
const alloy=0xc6d6db, black=0x102033, rubber=0x182231, glass=0x063982, blue=0x22dfff;
const signs=[-1,1], armLength=1.82, basePin=.56, deckPin=-1.08;

function carriage({box,tube}) {
  box(0,.298,0,2.39,.379,.93,steel);
  box(0,.48,0,2.43,.09,1.32,teal);
  for(const s of signs) {
    box(0,.292,s*.546,1.336,.369,.264,teal);
    box(0,.125,s*.67,1.34,.056,.04,yellow);
    box(-.29,.318,s*.685,.585,.236,.022,steel);
    for(let i=-2;i<=2;i++) box(-.29,.318+i*.039,s*.7,.5,.016,.013,black);
    box(.326,.33,s*.688,.444,.196,.021,black);
    box(.326,.33,s*.701,.362,.054,.01,alloy);
    // Guide channel for the rolling end of the lower scissors.
    box(0,basePin,s*.597,2.242,.123,.06,alloy);
    box(0,basePin,s*.629,2.14,.065,.008,steel);
    box(s*1.21,.331,0,.066,.205,.78,teal);
    box(s*1.246,.334,0,.026,.092,.38,black);
    for(const side of signs) {
      box(s*1.247,.34,side*.292,.028,.072,.147,0xf9fdff);
      tube([s*.951,.21,side*.44],[s*.951,.21,side*.613],.074,black);
    }
  }
}

function axle({box,tube}) {
  for(const s of signs) {
    const ring=(r,a,b,c)=>tube([0,0,s*a],[0,0,s*b],r,c,20);
    ring(.21,.479,.687,rubber);
    ring(.166,.684,.7,black);
    ring(.126,.698,.713,alloy);
    ring(.088,.712,.722,steel);
    ring(.042,.72,.735,yellow);
    for(let i=0;i<6;i++) {
      const angle=i*Math.PI/3;
      box(.068*Math.sin(angle),.068*Math.cos(angle),s*.724,.016,.016,.01,alloy);
    }
  }
}

// Each transverse pair turns as a rigid assembly. The two pairs in a stage
// run in adjacent channels, joined by a centre shaft and end rollers.
function arms({box,tube},outer) {
  const z=outer ? .517 : .411, half=armLength/2;
  for(const s of signs) {
    box(0,0,z*s,armLength,.124,.092,outer?yellow:gold);
    if(!outer) continue;
    box(0,.03,s*.566,1.62,.019,.008,0xffe178);
    for(const x of [-half,0,half]) {
      tube([x,0,s*.355],[x,0,s*.572],.07,yellow);
      tube([x,0,s*.572],[x,0,s*.59],.046,steel);
      tube([x,0,s*.59],[x,0,s*.601],.022,alloy,6);
    }
  }
  if(outer) tube([0,0,-.41],[0,0,.41],.043,steel);
  else tube([half,0,-.41],[half,0,.41],.033,alloy);
}

function platform({box,tube}) {
  box(0,-.962,0,2.393,.104,1.361,yellow);
  box(0,-.905,0,2.285,.02,1.268,steel);
  for(const s of signs) {
    box(0,deckPin,s*.601,2.242,.135,.071,steel);
    box(0,-.868,s*.677,2.406,.142,.052,yellow);
    box(s*1.174,-.868,0,.062,.142,1.308,gold);
    for(const y of [-.48,-.084]) {
      box(0,y,s*.65,2.334,.052,.046,alloy);
      box(s*1.151,y,0,.046,.052,1.28,alloy);
    }
    for(const end of signs) {
      const x=end*1.15,z=s*.65;
      box(x,-.494,z,.062,.841,.057,alloy);
      box(end*.72,-.494,z,.046,.841,.045,alloy);
      for(let i=0;i<4;i++) box(end*(.69+i*.126),-.926,s*.706,.06,.132,.012,black,-.48);
      // Finned corner proximity sensors with outward-facing blue optics.
      box(x,-.066,z,.131,.139,.131,alloy);
      for(let i=-2;i<=2;i++) box(x+i*.026,-.066,z+s*.067,.012,.116,.016,steel);
      tube([end*1.21,-.066,z],[end*1.236,-.066,z],.059,black);
      tube([end*1.236,-.066,z],[end*1.266,-.066,z],.047,glass);
    }
    // Rail-mounted stereo cameras, looking up at the wing.
    const z=s*.648;
    box(0,-.146,z,.225,.208,.173,black);
    box(0,-.195,z,.234,.037,.181,alloy);
    for(const x of [-.051,.051]) {
      tube([x,-.05,z],[x,-.018,z],.043,steel);
      tube([x,-.018,z],[x,-.013,z],.034,glass);
      tube([x,-.013,z],[x,-.01,z],.017,blue);
    }
  }
  box(0,-.694,0,.539,.405,.527,teal);
  box(0,-.488,0,.569,.056,.554,alloy);
  tube([0,-.466,0],[0,-.217,0],.093,steel);
  tube([0,-.231,0],[0,-.148,0],.205,alloy,16);
  tube([0,-.148,0],[0,-.036,0],.177,black,16);
  tube([0,-.036,0],[0,-.008,0],.187,alloy,16);
}

export function createLift() {
  const group=new T.Group();
  group.name="Underwing scissor lift";
  mount(group,"lift chassis",carriage);
  const wheels=signs.map(s=>{
    const pair=mount(group,"lift axle",axle);
    pair.position.set(s*.951,.21,0);
    return pair;
  });
  const stages=[0,1].map(()=>[
    mount(group,"outer links",p=>arms(p,true)),
    mount(group,"inner links",p=>arms(p,false))
  ]);
  const deck=mount(group,"lift deck",platform);
  const scanner=mount(deck,"upward laser scanner",({box,tube})=>{
    tube([0,-.008,0],[0,0,0],.13,blue,16);
    box(0,-.093,0,.362,.043,.083,blue);
  },new T.MeshBasicMaterial({vertexColors:true}));
  function pose(base,head,time) {
    group.position.copy(base);
    deck.position.subVectors(head,base);
    scanner.rotation.y=time*4;
    for(const axle of wheels) axle.rotation.z=-base.x/.21;
    // The left pin is fixed. The right roller slides as the platform rises.
    const rise=(deck.position.y+deckPin-basePin)/2;
    const run=Math.sqrt(armLength**2-rise**2), angle=Math.atan2(rise,run);
    for(const [i,[outer,inner]] of stages.entries()) {
      outer.position.set(-.917+run/2,basePin+(i+.5)*rise,0);
      inner.position.copy(outer.position);
      outer.rotation.z=angle;
      inner.rotation.z=-angle;
    }
  }
  return {group,pose};
}
