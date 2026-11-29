// Mechanical Lab M2.9 · geometry
import { rad, clamp, rotate, FACES, unit, dot3, cross3, axes, add } from "./math.mjs";
import { buildTimeline } from "./cube-core.mjs";

// Display colors only; logical sticker IDs remain unchanged.
const displayPalette=new Map([
  ["#cf302e","#ef2639"],["#f58b27","#ff791c"],["#f7f7f7","#fcfcf9"],
  ["#f4d331","#ffe32a"],["#24aa57","#17ce72"],["#2463cf","#2476ed"],
  ["#202124","#777b7a"]
]);
const hexRGB=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const rgbCache=new Map([...displayPalette].map(([id,color])=>[id,hexRGB(color)]));
// Each piece has six matching rounded plastic surface patches, not a black
// foundation with inset stickers. Adjacent colored patches meet at the bevel.
function plasticFace(h=.484,r=.087){
  const inner=h-r,g=[-h,-h+r*.25,-h+r*.6,-inner,0,inner,h-r*.6,h-r*.25,h];
  const out=[];
  const vertex=(u,v)=>{
    const raw=[u,v,h],base=raw.map(x=>clamp(x,-inner,inner));
    const d=raw.map((x,i)=>x-base[i]),len=Math.hypot(...d);
    const normal=d.map(x=>x/len);
    return [...base.map((x,i)=>x+r*normal[i]),...normal];
  };
  for(let i=0;i<g.length-1;i++)for(let j=0;j<g.length-1;j++){
    const a=vertex(g[i],g[j]),b=vertex(g[i+1],g[j]),c=vertex(g[i+1],g[j+1]),d=vertex(g[i],g[j+1]);
    out.push(...a,...b,...c,...a,...c,...d);
  }
  return new Float32Array(out);
}
const faceMesh=plasticFace();

// Procedural, independent approximation of 3x3 mechanical components.
// Meshes are visual, not imported manufacturer CAD or collision meshes.
function latheMesh(profile,segments=32){
 const out=[];
 const v=(j,k)=>{const [r,z]=profile[j],a=k*2*Math.PI/segments,prev=profile[Math.max(0,j-1)],next=profile[Math.min(profile.length-1,j+1)],dr=next[0]-prev[0],dz=next[1]-prev[1],l=Math.hypot(dr,dz)||1;return [r*Math.cos(a),r*Math.sin(a),z,dz*Math.cos(a)/l,dz*Math.sin(a)/l,-dr/l];};
 for(let j=0;j<profile.length-1;j++)for(let k=0;k<segments;k++){const a=v(j,k),b=v(j,k+1),c=v(j+1,k+1),d=v(j+1,k);out.push(...a,...b,...c,...a,...c,...d);}
 return new Float32Array(out);
}
function springMesh(){
 const out=[],loops=4,steps=96,sides=8,r=.115,tube=.014;
 const v=(i,j)=>{const a=i*2*Math.PI*loops/steps,b=j*2*Math.PI/sides,n=[Math.cos(a)*Math.cos(b),Math.sin(a)*Math.cos(b),Math.sin(b)];return [r*Math.cos(a)+tube*n[0],r*Math.sin(a)+tube*n[1],.46+.31*i/steps+tube*n[2],...n];};
 for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){const a=v(i,j),b=v(i,j+1),c=v(i+1,j+1),d=v(i+1,j);out.push(...a,...b,...c,...a,...c,...d);}
 return new Float32Array(out);
}
const mechanicalMeshes={
 shaft:latheMesh([[0,.26],[.081,.26],[.081,.84],[.132,.84],[.132,.88],[0,.88]]),
 spring:springMesh(),
 center:latheMesh([[0,.60],[.19,.60],[.19,.69],[.31,.78],[.34,.98],[.36,1.23],[0,1.23]]),
 edge:latheMesh([[0,.49],[.205,.49],[.29,.55],[.30,.65],[.16,.72],[.16,.91],[.27,1.06],[.34,1.27],[.32,1.39],[0,1.39]]),
 corner:latheMesh([[0,.53],[.18,.53],[.30,.62],[.33,.70],[.20,.82],[.20,1.07],[.27,1.19],[.36,1.49],[.34,1.62],[0,1.62]]),
 magnet:latheMesh([[0,0],[.085,0],[.085,.037],[0,.037]],20)
};
const mechWhite=hexRGB("#dedfd7"),mechCream=hexRGB("#f2eee0"),mechSteel=hexRGB("#b9c6d1"),mechGold=hexRGB("#caa24e");
function internalAssembly(frame,mode,explode=0){
 const parts={shaft:[],spring:[],center:[],edge:[],corner:[],magnet:[]};
 const push=(name,pos,normal,color)=>{
   const n=normal.map(v=>v/(Math.hypot(...normal)||1)),up=Math.abs(n[1])>.9?[1,0,0]:[0,1,0],u=cross3(up,n),len=Math.hypot(...u),x=u.map(v=>v/len),y=cross3(n,x);
   parts[name].push(...pos,...x,...y,...n,...color);
 };
 const cp=[];
 const whole=frame.active?.find(a=>a.move.whole)||(frame.move?.whole?{move:frame.move,angle:frame.angle}:null);
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){let n=[x,y,z].map(v=>v/Math.sqrt(3));if(whole)n=rotate(n,whole.move.axis,whole.angle);push("magnet",n.map(v=>v*.31),n,mechGold);}
 for(const c of frame.cubies){
   const moving=frame.move?.selected(c.p),turn=v=>moving?rotate(v,frame.move.axis,frame.angle):v;
   const p=turn(c.p.map(x=>x*.5)),count=c.colors.filter(x=>x!=="#202124").length,len=Math.hypot(...p);
   if(!len)continue;
   const n=p.map(v=>v/len),inContact=frame.active?.length===2&&frame.active.some(a=>Math.abs(n[a.move.axis])>.55&&Math.sign(n[a.move.axis])===a.move.side),give=inContact?Math.min(.10,frame.mechanicalDeflection||0)*.5:0,offset=n.map(v=>v*(explode+give));
   if(count===1){
     push("shaft",[0,0,0],n,mechSteel);push("spring",[0,0,0],n,mechSteel);push("center",offset,n,mechWhite);
   }else if(mode!=="core"){
     push(count===2?"edge":"corner",offset,n,count===2?mechWhite:mechCream);
     if(count===3)push("magnet",n.map((v,k)=>v*.50+offset[k]),n,mechGold);
     // A magnet on each side of a corner/edge's shared contact surface.
     const b=c.b.map(turn),outer=c.colors.map((col,j)=>col!=="#202124"?j:-1).filter(j=>j>=0);
     if(count===3)for(const j of outer){const [a,s]=FACES[j],dir=b[a].map(v=>-s*v);push("magnet",p.map((v,k)=>v+offset[k]+dir[k]*.44-n[k]*.16),dir,mechSteel);}
     if(count===2){const axis=[0,1,2].find(a=>c.colors[2*a]==="#202124"&&c.colors[2*a+1]==="#202124");for(const sign of [-1,1]){const dir=b[axis].map(v=>v*sign);push("magnet",p.map((v,k)=>v+offset[k]+dir[k]*.40-n[k]*.16),dir,mechSteel);}}
   }
   cp.push({...c,p:c.p.map((v,k)=>v+2*(moving?rotate(offset,frame.move.axis,-frame.angle):offset)[k])});
 }
 return {parts:Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,new Float32Array(v)])),frame:{...frame,cubies:cp}};
}


// Moulded colour caps: the radius of each corner depends on whether
// the adjacent sides are exposed exterior faces. On a 3x3 this gives
// circular-ish centres, inner-rounded edges and square outer corners.
// Larger puzzles use smaller radii so the face grid stays readable.
const modernPalette=new Map([
  ["#cf302e","#ed3037"],["#f58b27","#ff821b"],["#f7f7f7","#fcfcf7"],
  ["#f4d331","#f5eb25"],["#24aa57","#22d056"],["#2463cf","#2467dd"]
].map(([k,v])=>[k,hexRGB(v)]));
const chassisRGB=hexRGB("#d6d7cc"),coreRGB=hexRGB("#c4c6bd");
const capMeshCache=new Map();
function capRadii(mask,n){
  const size=n===2?0:n===3?1:n===4?.58:.42;
  return [[1,1],[-1,1],[-1,-1],[1,-1]].map(([x,y])=>{
    const count=Number(!!(mask&(x>0?1:2)))+Number(!!(mask&(y>0?4:8)));
    if(count===2)return .035;
    if(count===1)return .044+.030*size;
    return .065+(mask===0?.180:.135)*size;
  });
}
function mouldedCap(mask,n){
  const key=n+":"+mask;if(capMeshCache.has(key))return capMeshCache.get(key);
  const radii=capRadii(mask,n),out=[],directions=[[1,1],[-1,1],[-1,-1],[1,-1]];
  const rings=[
    {half:.465,z:.495,shrink:.018,side:0,up:1},
    {half:.481,z:.489,shrink:.004,side:.48,up:.88},
    {half:.489,z:.473,shrink:0,side:.92,up:.39},
    {half:.489,z:.445,shrink:0,side:1,up:0},
    {half:.456,z:.320,shrink:.020,side:.97,up:-.26},
    {half:.385,z:.200,shrink:.040,side:.86,up:-.51}
  ];
  const points=rings.map(r=>directions.flatMap(([sx,sy],k)=>{
    const radius=Math.max(.014,radii[k]-r.shrink),a0=k*Math.PI/2;
    return Array.from({length:7},(_,j)=>{
      const a=a0+j*Math.PI/12,nx=Math.cos(a),ny=Math.sin(a);
      const l=Math.hypot(r.side,r.up);
      return [sx*(r.half-radius)+nx*radius,sy*(r.half-radius)+ny*radius,r.z,nx*r.side/l,ny*r.side/l,r.up/l];
    });
  }));
  const count=points[0].length,center=[0,0,.495,0,0,1];
  for(let i=0;i<count;i++)out.push(...center,...points[0][i],...points[0][(i+1)%count]);
  for(let j=0;j<points.length-1;j++)for(let i=0;i<count;i++){
    const k=(i+1)%count,a=points[j][i],b=points[j][k],c=points[j+1][k],d=points[j+1][i];
    out.push(...a,...b,...c,...a,...c,...d);
  }
  const back=points.at(-1).map(p=>[p[0],p[1],p[2],0,0,-1]),bc=[0,0,.200,0,0,-1];
  for(let i=0;i<count;i++)out.push(...bc,...back[(i+1)%count],...back[i]);
  const mesh=new Float32Array(out);capMeshCache.set(key,mesh);return mesh;
}
function modernInstances(frame,n){
  const caps=new Map(),body=[];
  for(const c of frame.cubies){
    const turning=frame.move?.selected(c.p),turn=v=>turning?rotate(v,frame.move.axis,frame.angle):v;
    const p=turn(c.p.map(x=>x*.5)),b=c.b.map(turn);
    const colored=(axis,side)=>c.colors[axis*2+(side<0?1:0)]!=="#202124";
    // Neutral, recessed chassis, rather than an entire grey cube. Offset
    // towards the uncoloured sides to mimic the inward piece structure.
    const inward=[0,1,2].map(a=>colored(a,1)?-.056:colored(a,-1)?.056:0);
    const base=p.map((x,k)=>x+inward.reduce((s,v,i)=>s+v*b[i][k],0));
    for(let j=0;j<6;j++){
      const [axis,side]=axes[j],u=b[(axis+1)%3],v=b[(axis+2)%3].map(x=>x*side),normal=b[axis].map(x=>x*side);
      const small=x=>x.map(v=>v*.84);
      body.push(...base,...small(u),...small(v),...small(normal),...chassisRGB);
      if(!colored(axis,side))continue;
      const a=(axis+1)%3,d=(axis+2)%3;
      const mask=(colored(a,1)?1:0)|(colored(a,-1)?2:0)|(colored(d,side)?4:0)|(colored(d,-side)?8:0);
      if(!caps.has(mask))caps.set(mask,[]);
      caps.get(mask).push(...p,...u,...v,...normal,...modernPalette.get(c.colors[j]));
    }
  }
  return {body:new Float32Array(body),caps:[...caps].map(([mask,data])=>({mask,data:new Float32Array(data)}))};
}

// A small dark rounded inner core makes exposed turning gaps less hollow.
function coreGeometry(){const out=[];const p=(a,b)=>{const v=[Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)];return [...v,...v];};for(let i=0;i<12;i++)for(let j=0;j<24;j++){let a=i*Math.PI/12,b=j*Math.PI/12,c=(i+1)*Math.PI/12,d=(j+1)*Math.PI/12;out.push(...p(a,b),...p(c,b),...p(c,d),...p(a,b),...p(c,d),...p(a,d));}return new Float32Array(out);}
const coreMesh=coreGeometry();
const cadTransform=(b,v)=>[0,1,2].map(k=>b[0][k]*v[0]+b[1][k]*v[1]+b[2][k]*v[2]);
const cadInverse=(b,v)=>b.map(a=>dot3(a,v));
// M0.3: original dimensionless magnetic mechanism (one unit = 18.5 mm).
// The shell and track profiles are distinct meshes, not collision-tested
// manufacturer parts. All components retain the corresponding cubie's basis.
const M03={core:.40,cornerTrack:[.67,.77],edgeTrack:[.79,.89],centerTrack:[.91,1.02]};
const norm3=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
function meshTriangles(out,a,b,c,reverse=false){
 const e=b.map((x,i)=>x-a[i]),f=c.map((x,i)=>x-a[i]),raw=cross3(e,f),l=Math.hypot(...raw);
 if(l<1e-9)return;
 const n=raw.map(x=>x/l*(reverse?-1:1));
 if(reverse)out.push(...a,...n,...c,...n,...b,...n);else out.push(...a,...n,...b,...n,...c,...n);
}
// A closed curved foot: two concentric spherical surfaces with a peripheral
// wall. Variable polar angle yields a triangular corner shoe / oblong edge.
function sphericalShoe(r0,r1,outline,segments=48,rings=5){
 const out=[];
 const point=(r,j,k)=>{const a=2*Math.PI*k/segments,p=outline(a)*j/rings;return [r*Math.sin(p)*Math.cos(a),r*Math.sin(p)*Math.sin(a),r*Math.cos(p)];};
 for(const [r,rev] of [[r1,false],[r0,true]])for(let j=0;j<rings;j++)for(let k=0;k<segments;k++){
  const a=point(r,j,k),b=point(r,j+1,k),c=point(r,j+1,k+1),d=point(r,j,k+1);
  meshTriangles(out,a,b,c,rev);meshTriangles(out,a,c,d,rev);
 }
 for(let k=0;k<segments;k++){
  const a=point(r0,rings,k),b=point(r0,rings,k+1),c=point(r1,rings,k+1),d=point(r1,rings,k);
  meshTriangles(out,a,b,c);meshTriangles(out,a,c,d);
 }
 return new Float32Array(out);
}
// Polygonal closed carrier: cross-sections varying along the radial axis.
function sculptedCarrier(sections,lobes=3,segments=48){
 const out=[],point=(j,k)=>{const [z,rx,ry,bump]=sections[j],a=2*Math.PI*k/segments,f=1+bump*Math.cos(lobes*a);return [rx*f*Math.cos(a),ry*f*Math.sin(a),z];};
 for(let j=0;j<sections.length-1;j++)for(let k=0;k<segments;k++){
   const a=point(j,k),b=point(j,k+1),c=point(j+1,k+1),d=point(j+1,k);meshTriangles(out,a,b,c);meshTriangles(out,a,c,d);
 }
 for(let k=0;k<segments;k++){meshTriangles(out,[0,0,sections[0][0]],point(0,k+1),point(0,k));const j=sections.length-1;meshTriangles(out,[0,0,sections[j][0]],point(j,k),point(j,k+1));}
 return new Float32Array(out);
}
// Closed annular ring with a central bore. Wavy outside creates four center
// wings; no disk is placed across the axle hole.
function boredRing(z0,z1,inner,outer,wing=0,segments=48){
 const out=[],pt=(r,z,k,w=0)=>{const a=k*2*Math.PI/segments,rr=r*(1+w*Math.cos(4*a));return [rr*Math.cos(a),rr*Math.sin(a),z];};
 for(let k=0;k<segments;k++){
  const a=pt(inner,z0,k),b=pt(inner,z0,k+1),c=pt(inner,z1,k+1),d=pt(inner,z1,k);
  const A=pt(outer,z0,k,wing),B=pt(outer,z0,k+1,wing),C=pt(outer,z1,k+1,wing),D=pt(outer,z1,k,wing);
  for(const [p,q,r,s] of [[A,B,C,D],[b,a,d,c],[a,b,B,A],[d,D,C,c]]){meshTriangles(out,p,q,r);meshTriangles(out,p,r,s);}
 }
 return new Float32Array(out);
}
const magneticMeshes={
 cornerFoot:sphericalShoe(...M03.cornerTrack,a=>rad(21+3.5*Math.cos(3*a))),
 edgeFoot:sphericalShoe(...M03.edgeTrack,a=>rad(20+5*Math.cos(2*a))),
 cornerStem:sculptedCarrier([[.74,.12,.12,.14],[.90,.13,.13,.15],[1.05,.16,.16,.20],[1.29,.29,.29,.16],[1.55,.34,.34,.11],[1.73,.27,.27,.08]],3),
 edgeStem:sculptedCarrier([[.86,.19,.11,.04],[.98,.22,.13,.05],[1.12,.31,.21,.04],[1.32,.38,.26,.02],[1.43,.32,.23,.02]],2),
 centerWing:boredRing(.87,.97,.17,.32,.12),
 centerHub:boredRing(.96,1.31,.16,.34,.04),
 maglevLower:boredRing(.49,.55,.095,.17),
 maglevUpper:boredRing(.67,.73,.095,.17),
 adjuster:boredRing(.75,.82,.09,.205,.10),
 axle:latheMesh([[0,.30],[.075,.30],[.075,1.05],[.115,1.05],[.115,1.10],[0,1.10]],32),
 magnet:latheMesh([[0,0],[.073,0],[.073,.037],[0,.037]],24),
 coreMagnet:latheMesh([[0,0],[.088,0],[.088,.037],[0,.037]],24)
};
const m03Plastic=hexRGB("#eee9da"),m03Track=hexRGB("#d4d8d0"),m03Stem=hexRGB("#e3e6df"),m03Blue=hexRGB("#5b89a9"),m03Metal=hexRGB("#bcc5cc"),m03Gold=hexRGB("#cda24d");
function radialBasis(z,preferred){
 z=norm3(z);let x=preferred.map((v,k)=>v-dot3(preferred,z)*z[k]);
 if(Math.hypot(...x)<.01)x=cross3(Math.abs(z[1])>.9?[1,0,0]:[0,1,0],z);
 x=norm3(x);return [x,cross3(z,x),z];
}
function magneticAssembly(frame,mode="full",explode=0){
 const parts=Object.fromEntries(Object.keys(magneticMeshes).map(k=>[k,[]])),caps=[],selected=new Set();
 let tr=null;const push=(name,p,b,color)=>{if(tr){p=tr.point(p);b=b.map(tr.rot);}parts[name].push(...p,...b.flat(),...color);};
 const single={cornerPart:3,edgePart:2,centerPart:1}[mode]||0;
 const whole=frame.active?.find(a=>a.move.whole)||(frame.move?.whole?{move:frame.move,angle:frame.angle}:null);
 if(!single)for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
   let d=norm3([x,y,z]);if(whole)d=rotate(d,whole.move.axis,whole.angle);push("coreMagnet",d.map(v=>v*.375),radialBasis(d,[0,1,0]),m03Gold);
 }
 for(const c of frame.cubies){
  const moving=frame.move?.selected(c.p),turn=v=>moving?rotate(v,frame.move.axis,frame.angle):v;
  const p=turn(c.p.map(x=>x*.5)),b=c.b.map(turn),outer=[0,1,2].map(a=>c.colors[2*a]!=="#202124"?1:c.colors[2*a+1]!=="#202124"?-1:0),count=outer.filter(Boolean).length;
  if(mode==="core"&&count!==1||mode==="cutaway"&&p[2]>.50||single&&count!==single)continue;
  if(single&&selected.size)continue;
  selected.add(c);tr=frame.pieceFlex&&!single?m09FlexTransform(c,frame.pieceFlex[frame.cubies.indexOf(c)]):null;
  const axes=outer.flatMap((s,k)=>s?[b[k].map(x=>x*s)]:[]),z=norm3(p),missing=outer.findIndex(v=>v===0);
  const basis=radialBasis(z,count===2?b[missing]:axes[0]);
  const contact=frame.active?.length===2&&frame.active.some(a=>Math.sign(z[a.move.axis])===a.move.side&&Math.abs(z[a.move.axis])>.55);
  const give=frame.centerOffsets?frame.centerOffsets[frame.cubies.indexOf(c)]||0:contact?Math.min(.09,frame.mechanicalDeflection||0)*.5:0;
  // Isolated component is centered on screen instead of left at its assembled radius.
  const offset=z.map(v=>v*(single?-1.05:explode+give));
  if(count===1){
   if(!single)push("axle",[0,0,0],basis,m03Metal);else push("axle",offset,basis,m03Metal);
   for(const [name,color] of [["centerWing",m03Track],["centerHub",m03Plastic],["maglevLower",m03Blue],["maglevUpper",m03Blue],["adjuster",m03Gold]])push(name,name==="maglevLower"&&!single?[0,0,0]:offset,basis,color);
  }else{
   push(count===2?"edgeFoot":"cornerFoot",offset,basis,m03Track);
   if(mode!=="feet")push(count===2?"edgeStem":"cornerStem",offset,basis,m03Stem);
   if(count===3)push("coreMagnet",z.map((v,k)=>v*.63+offset[k]),radialBasis(z.map(v=>-v),basis[0]),m03Gold);
   const dirs=count===3?axes.map(a=>a.map(v=>-v)):[b[missing],b[missing].map(v=>-v)];
   for(const dir of dirs){
    const pos=p.map((v,k)=>v+offset[k]+dir[k]*.3665-z[k]*.19);
    push("magnet",pos,radialBasis(dir,z),m03Metal);
   }
  }
  const localOffset=moving?rotate(offset,frame.move.axis,-frame.angle):offset;
  if(tr)caps.push({...c,p:tr.point(p.map((v,k)=>v+offset[k])).map(v=>v*2),b:b.map(tr.rot)});else caps.push({...c,p:c.p.map((v,k)=>v+2*localOffset[k])});
 }
 return {parts:Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,new Float32Array(v)])),frame:{...frame,cubies:caps}};
}


// Mesh-space internal interference diagnostics. Surface samples are actual
// mesh vertices, tested against the closed triangular solid of another piece.
// Not a complete triangle-triangle collision solver. Measurements use the
// same part transforms as the renderer; intentional overlaps within one
// molded assembly are excluded.
const m04Names=["cornerFoot","edgeFoot","cornerStem","edgeStem","centerWing","centerHub"];
const m04Cache=new Map();
function m04Geometry(name){
 if(m04Cache.has(name))return m04Cache.get(name);
 const m=name==="housing"?m09Housing():name.startsWith("shell:")?ganShellPatch(Number(name.split(":")[1])):magneticMeshes[name],tri=[],vertices=new Map();
 for(let i=0;i<m.length;i+=18){
  const a=Array.from(m.slice(i,i+3)),b=Array.from(m.slice(i+6,i+9)),c=Array.from(m.slice(i+12,i+15));
  const e=b.map((x,k)=>x-a[k]),g=c.map((x,k)=>x-a[k]);
  const min=a.map((x,k)=>Math.min(x,b[k],c[k])),max=a.map((x,k)=>Math.max(x,b[k],c[k]));
  const h=cross3(m04Ray,g),det=dot3(e,h);tri.push({a,e,g,min,max,h,det,mid:min.map((x,k)=>(x+max[k])*.5)});
  for(const v of [a,b,c])vertices.set(v.map(x=>x.toFixed(5)).join(","),v);
 }
 function tree(ts){
  const min=[0,1,2].map(k=>Math.min(...ts.map(t=>t.min[k]))),max=[0,1,2].map(k=>Math.max(...ts.map(t=>t.max[k])));
  if(ts.length<=12)return {min,max,ts};
  const spans=max.map((x,k)=>x-min[k]),axis=spans.indexOf(Math.max(...spans)),sorted=ts.slice().sort((a,b)=>a.mid[axis]-b.mid[axis]),half=sorted.length>>1;
  return {min,max,children:[tree(sorted.slice(0,half)),tree(sorted.slice(half))]};
 }
 const root=tree(tri),vs=[...vertices.values()];
 // Deterministic evenly distributed sampling of mesh vertex order.
 const count=Math.min(72,vs.length),sample=Array.from({length:count},(_,i)=>vs[Math.floor(i*vs.length/count)]);
 const result={root,sample,vertexCount:vs.length,triCount:tri.length};
 m04Cache.set(name,result);return result;
}
const m04Ray=[1,.371,.127];
function m04RayBox(p,node){
 let lo=0,hi=Infinity;
 for(let k=0;k<3;k++){lo=Math.max(lo,(node.min[k]-p[k])/m04Ray[k]);hi=Math.min(hi,(node.max[k]-p[k])/m04Ray[k]);if(lo>hi)return false;}
 return hi>=0;
}
function m04Inside(p,geo){
 const x=p[0],y=p[1],z=p[2],min=geo.root.min,max=geo.root.max;
 if(x<=min[0]+.0002||x>=max[0]-.0002||y<=min[1]+.0002||y>=max[1]-.0002||z<=min[2]+.0002||z>=max[2]-.0002)return false;
 const hits=[],stack=[geo.root];
 while(stack.length){
  const n=stack.pop();if(!m04RayBox(p,n))continue;
  if(n.children){stack.push(n.children[0],n.children[1]);continue;}
  for(const {a,e,g,h,det} of n.ts){
    if(Math.abs(det)<1e-10)continue;
    const sx=x-a[0],sy=y-a[1],sz=z-a[2],u=(sx*h[0]+sy*h[1]+sz*h[2])/det;if(u<0||u>1)continue;
    const qx=sy*e[2]-sz*e[1],qy=sz*e[0]-sx*e[2],qz=sx*e[1]-sy*e[0],v=(m04Ray[0]*qx+m04Ray[1]*qy+m04Ray[2]*qz)/det;if(v<0||u+v>1)continue;
    const t=(g[0]*qx+g[1]*qy+g[2]*qz)/det;if(Math.abs(t)<.0005)return false;if(t>0)hits.push(t);
  }
 }
 hits.sort((a,b)=>a-b);let count=0;for(let i=0;i<hits.length;i++)if(!i||hits[i]-hits[i-1]>.00001)count++;return count%2===1;
}

function m04Parts(frame,skipBounds=false){
 const arr=[];
 for(let id=0;id<frame.cubies.length;id++){
  const c=frame.cubies[id],moving=frame.move?.selected(c.p),turn=v=>moving?rotate(v,frame.move.axis,frame.angle):v;
  const p=turn(c.p.map(x=>x*.5)),b=c.b.map(turn),outer=[0,1,2].map(a=>c.colors[2*a]!=="#202124"?1:c.colors[2*a+1]!=="#202124"?-1:0),count=outer.filter(Boolean).length;
  const axes=outer.flatMap((s,k)=>s?[b[k].map(x=>x*s)]:[]),z=norm3(p),missing=outer.findIndex(v=>v===0);
  const basis=radialBasis(z,count===2?b[missing]:axes[0]);
  const contact=frame.active?.length===2&&frame.active.some(a=>Math.sign(z[a.move.axis])===a.move.side&&Math.abs(z[a.move.axis])>.55);
  const give=frame.centerOffsets?frame.centerOffsets[id]||0:contact?Math.min(.09,frame.mechanicalDeflection||0)*.5:0,offset=z.map(v=>v*give);
  const names=count===1?["centerWing","centerHub"]:count===2?["edgeFoot","edgeStem"]:["cornerFoot","cornerStem"];
  for(const name of names){
    const geo=m04Geometry(name),corners=[];if(skipBounds){arr.push({id,name,geo,basis,offset});continue;}
    for(const x of [geo.root.min[0],geo.root.max[0]])for(const y of [geo.root.min[1],geo.root.max[1]])for(const z of [geo.root.min[2],geo.root.max[2]])corners.push(cadTransform(basis,[x,y,z]).map((v,k)=>v+offset[k]));
    const min=[0,1,2].map(k=>Math.min(...corners.map(v=>v[k]))),max=[0,1,2].map(k=>Math.max(...corners.map(v=>v[k])));
    arr.push({id,name,geo,basis,offset,min,max});
  }
 }
 return arr;
}

// Distance from an internal sample to the nearest triangle surface, using
// the same mesh BVH. Units: one cubie width; no fitted cam geometry.
function m04TriangleDistance2(p,t){
 const a=t.a,b=a.map((v,k)=>v+t.e[k]),c=a.map((v,k)=>v+t.g[k]),ab=t.e,ac=t.g;
 const sub=(x,y)=>x.map((v,k)=>v-y[k]),d2=(x,y)=>dot3(sub(x,y),sub(x,y));
 const ap=sub(p,a),d1=dot3(ab,ap),d2a=dot3(ac,ap);if(d1<=0&&d2a<=0)return d2(p,a);
 const bp=sub(p,b),d3=dot3(ab,bp),d4=dot3(ac,bp);if(d3>=0&&d4<=d3)return d2(p,b);
 const vc=d1*d4-d3*d2a;if(vc<=0&&d1>=0&&d3<=0){const v=d1/(d1-d3);return d2(p,a.map((x,k)=>x+v*ab[k]));}
 const cp=sub(p,c),d5=dot3(ab,cp),d6=dot3(ac,cp);if(d6>=0&&d5<=d6)return d2(p,c);
 const vb=d5*d2a-d1*d6;if(vb<=0&&d2a>=0&&d6<=0){const w=d2a/(d2a-d6);return d2(p,a.map((x,k)=>x+w*ac[k]));}
 const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/((d4-d3)+(d5-d6));return d2(p,b.map((x,k)=>x+w*(c[k]-x)));}
 const n=cross3(ab,ac),nn=dot3(n,n);return nn>1e-18?dot3(ap,n)**2/nn:Math.min(d2(p,a),d2(p,b),d2(p,c));
}
function m04BoxDistance2(p,n){return p.reduce((s,x,k)=>s+Math.max(n.min[k]-x,x-n.max[k],0)**2,0);}
function m04Depth2(p,geo){
 let best=Infinity,stack=[geo.root];
 while(stack.length){
  const n=stack.pop();if(m04BoxDistance2(p,n)>=best)continue;
  if(n.children){const [a,b]=n.children;if(m04BoxDistance2(p,a)<m04BoxDistance2(p,b))stack.push(b,a);else stack.push(a,b);}
  else for(const t of n.ts)best=Math.min(best,m04TriangleDistance2(p,t));
 }
 return best;
}

function m04Probe(frame,depths=false){
 const parts=m04Parts(frame),pairs=[],byType={},piecePairs=new Set();let hits=0,tests=0,depthEnergy=0,maxDepth=0;
 for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
  const a=parts[i],b=parts[j];if(a.id===b.id||a.min.some((v,k)=>v>b.max[k]||a.max[k]<b.min[k]))continue;
  let count=0;
  for(const [src,dst] of [[a,b],[b,a]])for(const sample of src.geo.sample){
   const p=cadTransform(src.basis,sample).map((x,k)=>x+src.offset[k]-dst.offset[k]),local=cadInverse(dst.basis,p);
   tests++;if(m04Inside(local,dst.geo)){count++;if(depths){const d=m04Depth2(local,dst.geo);depthEnergy+=d;maxDepth=Math.max(maxDepth,Math.sqrt(d));}}
  }
  if(count){const key=[a.name,b.name].sort().join(" ↔ ");byType[key]=(byType[key]||0)+count;hits+=count;piecePairs.add([a.id,b.id].sort((x,y)=>x-y).join(":"));pairs.push({a:a.id,b:b.id,type:key,count});}
 }
 return {partPairs:pairs.length,piecePairs:piecePairs.size,hits,tests,byType,pairs,depthEnergy,maxDepth};
}
const M04_CONTACT_TABLE={"residuals":[0,5,10,15,20,25,30,35],"advances":[0,5,10,15,20,25,30,35,45,60,75,90],"tables":{"R U":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0.0000489,0.0007132,0.0001601,0,0,0.0003489],[0,0,0,0,0,0.0003197,0.0057637,0.0134041,0.0089764,1e-7,0,0.0086202],[0,0,0,0,0.0004959,0.0088089,0.0273458,0.040261,0.0338301,0.0000016,0.0206247,0.0342001],[0,0,0,0.0002217,0.0188734,0.0428025,0.0616666,0.0846374,0.0855676,0.0003942,0.1106758,0.1967807],[0,0,0.0008341,0.0159638,0.0668627,0.1028968,0.1071065,0.1269583,0.1444865,0.0072404,0.228753,0.44051],[0,0.0002856,0.0087678,0.0562204,0.1265402,0.1862514,0.2289519,0.2668976,0.2405305,0.0309436,0.3739167,0.5523336],[0,0.003481,0.0324875,0.1104938,0.1768767,0.243832,0.2995771,0.3735955,0.3014493,0.1000639,0.4376696,0.6276479]],"R U'":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0.0001601,0.000049,0,0.0056418],[0,0,0,0,0,0,0,0.0011949,0.0089765,0.0057635,0.0024052,0.128083],[0,0,0,0,0,0,0.0000012,0.0036388,0.033829,0.0273468,0.0338004,0.506139],[0,0,0,0,0,6e-7,0.0003924,0.0153334,0.0856219,0.0635778,0.068467,0.3522835],[0,0,0.0000049,0,0,8e-7,0.0053304,0.0495362,0.1452884,0.1538984,0.1044048,0.3046015],[0,0,0.0001494,0.0000108,0,0.0014353,0.0243462,0.0984201,0.239713,0.3490467,0.2101645,0.4023154],[0,0,0.0004887,0.000395,0,0.0071367,0.0531873,0.1156431,0.2872956,0.5058942,0.2857178,0.2864018]],"R' U":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0.0002398,0,0.0000077,0],[0,0,0,0,0,0,0,0.0016376,0.0111376,0.0046879,0.0065669,0.102882],[0,0,0,0,0,0,0.0000018,0.0020263,0.0363604,0.0293376,0.0346371,0.4460123],[0,0,0,0,0,0,0.0002819,0.0159309,0.0772035,0.0773582,0.067877,0.3397501],[0,0,0,0,0,2e-7,0.0057198,0.0533748,0.1113811,0.1934338,0.1137324,0.3003919],[0,0,0,0,0,0.0012256,0.0271016,0.0930259,0.2008232,0.3688394,0.1843951,0.3881703],[0,0,0,0,0.0000038,0.0086444,0.0566569,0.1284789,0.3184244,0.4746728,0.274963,0.2935846]],"R' U'":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0.0007235,0.0002398,0,0,0.0001681],[0,0,0,0,0,0.0007191,0.0046877,0.0124851,0.0111378,0,0.000768,0.0030809],[0,0,0,1e-7,0.000646,0.0076469,0.0293263,0.0356047,0.0363596,0.000003,0.0305944,0.0227614],[0,0,1e-7,0.0001853,0.0199642,0.0540717,0.075795,0.0779714,0.0771714,0.0002835,0.1230312,0.1748905],[0,0,0.0005019,0.0167652,0.0663454,0.1162726,0.1507929,0.1574977,0.1113499,0.0068997,0.235022,0.4337306],[0,0.0000398,0.0115256,0.0512388,0.1307521,0.1823265,0.2578856,0.3143485,0.2027871,0.0343097,0.3523263,0.5510987],[0,0.0025776,0.0220496,0.0813361,0.1632767,0.2628217,0.276502,0.34997,0.333109,0.098497,0.439038,0.6298155]]},"depths":{"R U":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0.006994,0.026689,0.012653,0,0,0.013049],[0,0,0,0,0,0.017877,0.07168,0.099418,0.078258,0.00036,0,0.057486],[0,0,0,0,0.020232,0.055514,0.09133,0.097521,0.113483,0.000919,0.078101,0.080585],[0,0,0,0.012686,0.072379,0.102852,0.108851,0.16118,0.122723,0.015502,0.166086,0.139503],[0,0,0.025428,0.060701,0.112934,0.168717,0.126548,0.215775,0.185807,0.03999,0.204766,0.208063],[0,0.016154,0.060696,0.096732,0.156862,0.199101,0.209067,0.218367,0.227752,0.081552,0.242696,0.214867],[0,0.039471,0.10339,0.136302,0.210514,0.236267,0.199543,0.223139,0.228932,0.106786,0.232684,0.218632]],"R U'":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0.012653,0.006994,0,0.057129],[0,0,0,0,0,0,0,0.034564,0.078258,0.07168,0.033742,0.143796],[0,0,0,0,0,0,0.000929,0.052492,0.113483,0.09133,0.115622,0.232017],[0,0,0,0,0,0.000635,0.015502,0.080598,0.122723,0.108851,0.108571,0.197329],[0,0,0.002213,0,0,0.000689,0.03999,0.089389,0.185807,0.126548,0.10583,0.220122],[0,0,0.012221,0.003284,0,0.033094,0.081552,0.12479,0.227752,0.209067,0.163943,0.268304],[0,0,0.022106,0.019875,0,0.06723,0.096477,0.16853,0.228932,0.199543,0.167765,0.194121]],"R' U":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0.012598,0,0.00277,0],[0,0,0,0,0,0,0,0.040461,0.077983,0.064799,0.053085,0.144077],[0,0,0,0,0,0,0.001203,0.032927,0.109561,0.121967,0.115622,0.241188],[0,0,0,0,0,0,0.01528,0.070684,0.120047,0.149377,0.111705,0.198628],[0,0,0,0,0,0.000491,0.038459,0.09713,0.148917,0.196654,0.106165,0.179163],[0,0,0,0,0,0.030349,0.078556,0.120393,0.226527,0.234338,0.153873,0.238065],[0,0,0,0,0.001917,0.064729,0.11275,0.146936,0.206508,0.171034,0.180482,0.194217]],"R' U'":[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0.026899,0.012598,0,0,0.012966],[0,0,0,0,0,0.026808,0.064799,0.099269,0.077983,0,0.027697,0.047273],[0,0,0,0.000293,0.023532,0.05476,0.121967,0.106821,0.109561,0.001203,0.086492,0.057765],[0,0,0.000361,0.010171,0.063888,0.116435,0.149377,0.160566,0.120047,0.01528,0.165109,0.13542],[0,0,0.020043,0.07092,0.11694,0.171134,0.196654,0.215882,0.148917,0.038459,0.204845,0.208063],[0,0.00629,0.075423,0.097677,0.177917,0.211703,0.234338,0.218064,0.226527,0.078556,0.206313,0.214867],[0,0.050094,0.094554,0.121201,0.180457,0.229192,0.171034,0.223016,0.206508,0.11275,0.247075,0.218632]]}};
function m04PairFrame(first="R",next="U",residual=15,advance=8){
 const t=buildTimeline(3,"",first+" "+next),a=t.moves[0],b=t.moves[1],active=[{i:0,move:a,angle:a.angle-Math.sign(a.angle)*rad(residual)},{i:1,move:b,angle:Math.sign(b.angle)*rad(advance)}];
 const cubies=t.frames[0].map((c,id)=>{let p=c.p,bs=c.b;for(const turn of active){if(!turn.move.selected(t.frames[turn.i][id].p))continue;const fn=v=>rotate(v,turn.move.axis,turn.angle);p=fn(p);bs=bs.map(fn);}return {...c,p,b:bs};});
 return {cubies,active};
}


// A sculpted outer shell patch. Exposed neighbouring faces share an exact
// rounded-box boundary; only inward corners are cut back to clear turns.
// Width and fillet differ at exposed and inter-piece sides. This is an
// original visual shell design, not a measured commercial CAD.
const sculptedCache=new Map();
function sculptedPatch(mask){
 if(sculptedCache.has(mask))return sculptedCache.get(mask);
 const ext=(axis,sign)=>!!(mask&(axis===0?(sign>0?1:2):(sign>0?4:8)));
 const half=(axis,sign)=>ext(axis,sign)?.495:.487;
 const fillet=(axis,sign)=>ext(axis,sign)?.112:.032;
 const outline=(s,t)=>{
   const sx=s<0?-1:1,sy=t<0?-1:1,hx=half(0,sx),hy=half(1,sy);
   let x=s*hx,y=t*hy;
   // Preserve the common edge of adjacent coloured panels. Deep relief
   // only at corners between distinct cubies.
   if(!ext(0,sx)&&!ext(1,sy)){
     const r=mask===0?.235:.185,dx=Math.max(0,Math.abs(x)-hx+r),dy=Math.max(0,Math.abs(y)-hy+r),l=Math.hypot(dx,dy);
     if(l>r){x=sx*(hx-r+dx*r/l);y=sy*(hy-r+dy*r/l);}
   }
   return [x,y];
 };
 function vertex(s,t){
   const [x,y]=outline(s,t),p=[x,y,.495],hs=[half(0,x<0?-1:1),half(1,y<0?-1:1),.495],rs=[fillet(0,x<0?-1:1),fillet(1,y<0?-1:1),.112];
   const b=p.map((v,k)=>clamp(v,-hs[k]+rs[k],hs[k]-rs[k])),d=p.map((v,k)=>(v-b[k])/rs[k]),len=Math.hypot(...d)||1,n0=d.map((v,k)=>v/(len*rs[k])),nl=Math.hypot(...n0)||1;
   return [...b.map((v,k)=>v+rs[k]*d[k]/len),...n0.map(v=>v/nl)];
 }
 const coords=[-1,-.97,-.92,-.85,-.76,-.65,-.48,-.25,0,.25,.48,.65,.76,.85,.92,.97,1],out=[];
 const tri=(a,b,c)=>{const ab=b.slice(0,3).map((v,k)=>v-a[k]),ac=c.slice(0,3).map((v,k)=>v-a[k]);if(Math.hypot(...cross3(ab,ac))>1e-9)out.push(...a,...b,...c);};
 for(let i=0;i<coords.length-1;i++)for(let j=0;j<coords.length-1;j++){
   const a=vertex(coords[i],coords[j]),b=vertex(coords[i+1],coords[j]),c=vertex(coords[i+1],coords[j+1]),d=vertex(coords[i],coords[j+1]);tri(a,b,c);tri(a,c,d);
 }
 // Side skirts extend only between separate cubies. On the exposed outer
 // ridges two coloured surfaces meet, instead of stacked flat tiles.
 for(const axis of [0,1])for(const side of [-1,1]){
   if(ext(axis,side))continue;
   const point=t=>axis===0?vertex(side,t):vertex(t,side);
   for(let i=0;i<coords.length-1;i++){
     const a=point(coords[i]),b=point(coords[i+1]);
     const n=norm3(axis===0?[side,0,-.10]:[0,side,-.10]);
     const top=v=>[...v.slice(0,3),...n],bottom=v=>[v[0]*.91,v[1]*.91,.24,...n];
     tri(top(a),top(b),bottom(b));tri(top(a),bottom(b),bottom(a));
   }
 }
 const mesh=new Float32Array(out);sculptedCache.set(mask,mesh);return mesh;
}


// Photo-referenced original shell outline. Large inner radii on center
// and edge, small radii on corners. Not manufacturer CAD measurements.
const ganShellCache=new Map();
function ganShellPatch(mask){
 if(ganShellCache.has(mask))return ganShellCache.get(mask);
 const ext=(x,y)=>Number(!!(mask&(x>0?1:2)))+Number(!!(mask&(y>0?4:8)));
 const sides=[[1,1],[-1,1],[-1,-1],[1,-1]],count=sides.length*17;
 const kind=mask===0?'center':(mask&(mask-1))===0?'edge':'corner';
 const radius=(x,y)=>kind==='center'?.365:kind==='edge'?(ext(x,y)? .048:.36):ext(x,y)===2?.047:ext(x,y)===1?.055:.14;
 const profile=[{half:.466,z:.497,inset:.026,nr:0,nz:1},{half:.479,z:.494,inset:.013,nr:.38,nz:.925},{half:.489,z:.486,inset:.003,nr:.707,nz:.707},{half:.493,z:.474,inset:0,nr:.94,nz:.342},{half:.494,z:.455,inset:0,nr:1,nz:0},{half:.459,z:.410,inset:.013,nr:1,nz:0},{half:.36,z:.245,inset:.035,nr:.94,nz:-.34}];
 const rings=profile.map(r=>sides.flatMap(([sx,sy],k)=>Array.from({length:17},(_,j)=>{
  const a=k*Math.PI/2+j*Math.PI/32,dx=Math.cos(a),dy=Math.sin(a),rr=Math.max(.018,radius(sx,sy)-r.inset);
  const hx=r.half-(mask&(sx>0?1:2)?0:.009),hy=r.half-(mask&(sy>0?4:8)?0:.009);
  return [sx*(hx-rr)+dx*rr,sy*(hy-rr)+dy*rr,r.z,dx*r.nr,dy*r.nr,r.nz];
 })));
 const out=[],center=[0,0,.497,0,0,1];
 for(let i=0;i<count;i++)out.push(...center,...rings[0][i],...rings[0][(i+1)%count]);
 for(let k=0;k<rings.length-1;k++)for(let i=0;i<count;i++){const j=(i+1)%count,a=rings[k][i],b=rings[k][j],c=rings[k+1][j],d=rings[k+1][i];out.push(...a,...b,...c,...a,...c,...d);}
 const back=rings.at(-1).map(v=>[v[0],v[1],v[2],0,0,-1]);for(let i=0;i<count;i++)out.push(0,0,.245,0,0,-1,...back[(i+1)%count],...back[i]);
 const mesh=new Float32Array(out);ganShellCache.set(mask,mesh);return mesh;
}


function m09Housing(){
 const out=[];
 for(const [axis,side] of FACES){const basis=[unit((axis+1)%3,1),unit((axis+2)%3,side),unit(axis,side)];for(let i=0;i<faceMesh.length;i+=6)out.push(...cadTransform(basis,Array.from(faceMesh.slice(i,i+3))).map(x=>x*.38),...cadTransform(basis,Array.from(faceMesh.slice(i+3,i+6))));}
 return new Float32Array(out);
}
function m09FlexTransform(c,flex){
 const pivot=c.p.map(v=>v*.5),shift=flex.slice(0,3),angle=flex.slice(3,6);
 const rot=v=>{for(let k=0;k<3;k++)if(angle[k])v=rotate(v,k,angle[k]);return v;};
 const point=v=>rot(v.map((x,k)=>x-pivot[k])).map((x,k)=>x+pivot[k]+shift[k]);
 return {rot,point};
}
function m09Parts(frame){
 const flex=frame.pieceFlex,parts=m04Parts(frame,!!flex);
 function setBounds(p){
  const root=p.geo.root,{min,max}=root;const mid=root.midpoint??=min.map((x,k)=>(x+max[k])*.5),half=root.half??=max.map((x,k)=>(x-min[k])*.5),center=cadTransform(p.basis,mid).map((v,k)=>v+p.offset[k]),rad=center.map((_,k)=>Math.abs(p.basis[0][k])*half[0]+Math.abs(p.basis[1][k])*half[1]+Math.abs(p.basis[2][k])*half[2]);
  p.min=center.map((v,k)=>v-rad[k]);p.max=center.map((v,k)=>v+rad[k]);return p;
 }
 const transforms=flex?frame.cubies.map((c,id)=>m09FlexTransform(c,flex[id])):null;
 if(flex)for(const p of parts){const f=transforms[p.id];p.offset=f.point(p.offset);p.basis=p.basis.map(f.rot);setBounds(p);}
 for(let id=0;id<frame.cubies.length;id++){
  const c=frame.cubies[id],p=c.p.map(x=>x*.5),b=c.b,outer=[0,1,2].map(k=>c.colors[2*k]!=="#202124"?1:c.colors[2*k+1]!=="#202124"?-1:0),radial=norm3(p),give=frame.centerOffsets?.[id]||0;
  const tr=flex?transforms[id]:{rot:v=>v,point:v=>v};
  const origin=p.map((v,k)=>v+radial[k]*give);
  const add=(name,basis,offset)=>parts.push(setBounds({id,name,geo:m04Geometry(name),basis:basis.map(tr.rot),offset:tr.point(offset)}));
  add("housing",b,origin.map((v,k)=>v+b.reduce((s,a,i)=>s-.056*outer[i]*a[k],0)));
  for(let axis=0;axis<3;axis++){const side=outer[axis];if(!side)continue;const u=(axis+1)%3,v=(axis+2)%3,mask=(outer[u]===1?1:outer[u]===-1?2:0)|(outer[v]===side?4:outer[v]===-side?8:0);add("shell:"+mask,[b[u],b[v].map(x=>x*side),b[axis].map(x=>x*side)],origin);}
 }
 return parts;
}
function m09Measure(frame,limit=Infinity){
 const parts=m09Parts(frame);let depth=0,hits=0,types={};
 for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
  const a=parts[i],b=parts[j];if(a.id===b.id||a.min.some((v,k)=>v>b.max[k]||a.max[k]<b.min[k]))continue;
  for(const [src,dst] of [[a,b],[b,a]])for(const sample of src.geo.sample){
   const local=cadInverse(dst.basis,cadTransform(src.basis,sample).map((x,k)=>x+src.offset[k]-dst.offset[k]));
   if(!m04Inside(local,dst.geo))continue;
   const d=Math.sqrt(m04Depth2(local,dst.geo));if(d<.0004)continue;hits++;depth=Math.max(depth,d);const key=[a.name,b.name].sort().join(" ↔ ");types[key]=(types[key]||0)+1;
   if(depth>limit)return {depth,hits,types};
  }
 }
 return {depth,hits,types};
}


export { displayPalette, hexRGB, rgbCache, plasticFace, faceMesh, latheMesh, springMesh, mechanicalMeshes, mechWhite, internalAssembly, modernPalette, chassisRGB, capMeshCache, capRadii, mouldedCap, modernInstances, coreGeometry, coreMesh, cadTransform, cadInverse, M03, norm3, meshTriangles, sphericalShoe, sculptedCarrier, boredRing, magneticMeshes, m03Plastic, radialBasis, magneticAssembly, m04Names, m04Cache, m04Geometry, m04Ray, m04RayBox, m04Inside, m04Parts, m04TriangleDistance2, m04BoxDistance2, m04Depth2, m04Probe, M04_CONTACT_TABLE, m04PairFrame, sculptedCache, sculptedPatch, ganShellCache, ganShellPatch, m09Housing, m09FlexTransform, m09Parts, m09Measure, mechCream, mechSteel, mechGold, coreRGB, m03Track, m03Stem, m03Blue, m03Metal, m03Gold };
