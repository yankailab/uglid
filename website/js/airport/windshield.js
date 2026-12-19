import * as T from "../vendor/three/three.module.min.js";

// Trim curves fitted to the A350F STEP cockpit, in the same coordinates
// as the fuselage loft (longitudinal station, arc on a 2.98 m barrel).
// Each row after the starting point describes one cubic Bézier segment.
// Both halves meet at arc zero. The final three curves bound the glass.
const mask = [
  [-31.798,0.0],
  [-31.798,0.337,-31.734,0.712,-31.641,1.036],
  [-31.544,1.375,-31.391,1.684,-31.243,2.002],
  [-31.037,2.443,-30.772,3.05,-30.406,3.378],
  [-30.295,3.477,-30.151,3.54,-30.006,3.569],
  [-29.864,3.598,-29.735,3.593,-29.653,3.454],
  [-29.605,3.372,-29.608,3.267,-29.612,3.176],
  [-29.635,2.674,-29.959,2.285,-30.235,1.894],
  [-30.372,1.7,-30.504,1.501,-30.615,1.29],
  [-30.822,0.897,-30.963,0.447,-30.963,0.0]
];
const forward = [
  [-31.195,0.193],
  [-31.158,0.191,-31.112,0.186,-31.089,0.221],
  [-31.013,0.333,-30.998,0.484,-30.964,0.611],
  [-30.942,0.692,-30.918,0.772,-30.892,0.851],
  [-30.849,0.978,-30.71,1.283,-30.701,1.387],
  [-30.697,1.43,-30.701,1.473,-30.714,1.514],
  [-30.748,1.62,-30.811,1.72,-30.857,1.821],
  [-30.892,1.902,-30.926,2.021,-30.971,2.091],
  [-30.98,2.104,-30.991,2.116,-31.008,2.118],
  [-31.15,2.133,-31.471,1.284,-31.512,1.152],
  [-31.57,0.968,-31.696,0.419,-31.547,0.271],
  [-31.474,0.2,-31.292,0.198,-31.195,0.193]
];
const sideWindow = [
  [-30.277,2.176],
  [-30.28,2.313,-30.287,3.159,-30.321,3.224],
  [-30.331,3.245,-30.362,3.256,-30.383,3.254],
  [-30.453,3.249,-30.563,3.101,-30.605,3.048],
  [-30.714,2.91,-30.883,2.665,-30.915,2.493],
  [-30.93,2.411,-30.917,2.325,-30.897,2.245],
  [-30.874,2.149,-30.699,1.688,-30.612,1.656],
  [-30.551,1.634,-30.481,1.714,-30.45,1.754],
  [-30.356,1.875,-30.273,2.019,-30.277,2.176]
];
const quarterlight = [
  [-29.96,3.476],
  [-30.04,3.465,-30.133,3.444,-30.184,3.377],
  [-30.219,3.331,-30.232,3.27,-30.239,3.215],
  [-30.254,3.095,-30.247,2.36,-30.217,2.268],
  [-30.21,2.247,-30.191,2.228,-30.169,2.224],
  [-30.006,2.197,-29.544,3.107,-29.745,3.397],
  [-29.798,3.473,-29.873,3.488,-29.96,3.476]
];

function outline([start,...spans]) {
  const path=new T.Path();
  path.moveTo(...start);
  for(const span of spans) path.bezierCurveTo(...span);
  return path.getPoints(12);
}

// A thin curved strip between each pair of contour intersections keeps
// the glass and frame flush with the nose, even at the tight corner panes.
function surface(contour,project,depth,rows,columns,side) {
  const p=[],indices=[],bounds=new T.Box2().setFromPoints(contour);
  for(let row=0;row<=rows;row++) {
    const t=.5-.5*Math.cos(Math.PI*row/rows);
    const arc=T.MathUtils.lerp(bounds.min.y,bounds.max.y,t);
    let lo=Infinity,hi=-Infinity;
    for(let i=1;i<contour.length;i++) {
      const a=contour[i-1],b=contour[i];
      if(arc<Math.min(a.y,b.y)||arc>Math.max(a.y,b.y)||a.y===b.y) continue;
      const x=T.MathUtils.lerp(a.x,b.x,(arc-a.y)/(b.y-a.y));
      lo=Math.min(lo,x);
      hi=Math.max(hi,x);
    }
    for(let j=0;j<=columns;j++) {
      const k=p.length/3;
      project(T.MathUtils.lerp(lo,hi,j/columns),arc,depth).toArray(p,p.length);
      if(!row||!j) continue;
      const a=k-columns-2,b=k-columns-1;
      if(side>0) indices.push(a,k-1,b,b,k-1,k);
      else indices.push(a,b,k-1,b,k,k-1);
    }
  }
  const mesh=new T.BufferGeometry();
  mesh.setAttribute("position",new T.Float32BufferAttribute(p,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

export function addWindshield(profile,add) {
  const frame=outline(mask);
  const panes=[forward,sideWindow,quarterlight].map(outline);
  for(const side of [-1,1]) {
    function project(x,arc,depth) {
      const i=profile.findIndex(row=>row[0]>=x);
      const a=profile[i-1],b=profile[i];
      const k=(x-a[0])/(b[0]-a[0]);
      const value=j=>T.MathUtils.lerp(a[j],b[j],k);
      const angle=arc/2.98;
      return new T.Vector3(x,value(1)+(value(3)+depth)*Math.cos(angle),
        side*(value(2)+depth)*Math.sin(angle));
    }
    add(surface(frame,project,.005,48,9,side),0x0b121b,"Cockpit mask");
    for(const contour of panes) {
      add(surface(contour,project,.011,28,7,side),0xffffff,"Cockpit glass");
      const seal=contour.slice(0,-1).map(p=>project(p.x,p.y,.012));
      const rim=new T.CatmullRomCurve3(seal,true);
      add(new T.TubeGeometry(rim,60,.007,5,true),0x5e7380,"metal");
    }
    // Parked wipers follow the curved inner edges of the front panes.
    const blade=[[-31.68,.085],[-31.49,.124],[-31.27,.134],[-31.072,.123]];
    const arm=[[-31.782,.24],[-31.739,.171],[-31.66,.105],[-31.39,.129]];
    for(const [path,depth,r] of [[blade,.027,.013],[arm,.043,.016]]) {
      const curve=new T.CatmullRomCurve3(path.map(([x,s])=>project(x,s,depth)));
      add(new T.TubeGeometry(curve,16,r,6),0x1a2430,"metal");
    }
    const pivot=project(-31.782,.24,.046);
    add(new T.SphereGeometry(.034,10,6).translate(...pivot),0x334252,"metal");
  }
}

// Reflect the sky and apron in tinted glass. Analytic lighting avoids a
// second scene render or a downloaded environment map for six small panes.
export function glazing() {
  return new T.ShaderMaterial({
    fog:true,uniforms:T.UniformsUtils.clone(T.UniformsLib.fog),
    vertexShader:`
      varying vec3 eye, surfaceNormal;
      #include <fog_pars_vertex>
      void main(){
        eye=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
        surfaceNormal=mat3(modelMatrix)*normal;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      varying vec3 eye, surfaceNormal;
      #include <fog_pars_fragment>
      void main(){
        vec3 n=normalize(surfaceNormal), v=normalize(eye);
        vec3 r=reflect(-v,n);
        float fresnel=pow(1.-clamp(dot(v,n),0.,1.),4.);
        vec3 sky=mix(vec3(.04,.082,.13),vec3(.005,.024,.049),smoothstep(0.,1.,r.y));
        vec3 tint=mix(vec3(.007,.014,.023),sky,smoothstep(-.16,.1,r.y));
        tint+=fresnel*vec3(.17,.29,.37);
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
}
