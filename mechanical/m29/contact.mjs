// Mechanical Lab M2.9 · contact
import { dot3, cross3, add } from "./math.mjs";
import { cadTransform, norm3, m04Inside, m04Depth2, m09Parts } from "./geometry.mjs";
import { m07Jacobians, M09_LIMIT, m09Zero, m09Frame } from "./legacy-physics.mjs";

// Conservative OBB test: skip only pairs with a separating axis.
function m20Box(p){if(p.obb)return p.obb;const {min,max}=p.geo.root,h=min.map((v,k)=>(max[k]-v)*.5),c=cadTransform(p.basis,min.map((v,k)=>(max[k]+v)*.5)).map((v,k)=>v+p.offset[k]);return p.obb={h,c,b:p.basis};}
function m20Separated(a,b){
 const A=m20Box(a),B=m20Box(b),d=B.c.map((v,k)=>v-A.c[k]),t=A.b.map(v=>dot3(d,v)),R=A.b.map(v=>B.b.map(w=>dot3(v,w))),Q=R.map(v=>v.map(x=>Math.abs(x)+1e-10)),h=A.h,j=B.h;
 for(let i=0;i<3;i++)if(Math.abs(t[i])>h[i]+j[0]*Q[i][0]+j[1]*Q[i][1]+j[2]*Q[i][2])return true;
 for(let i=0;i<3;i++)if(Math.abs(t[0]*R[0][i]+t[1]*R[1][i]+t[2]*R[2][i])>j[i]+h[0]*Q[0][i]+h[1]*Q[1][i]+h[2]*Q[2][i])return true;
 for(let i=0;i<3;i++)for(let k=0;k<3;k++){const u=(i+1)%3,v=(i+2)%3,m=(k+1)%3,n=(k+2)%3;if(Math.abs(t[v]*R[u][k]-t[u]*R[v][k])>h[u]*Q[v][k]+h[v]*Q[u][k]+j[m]*Q[i][n]+j[n]*Q[i][m])return true;}return false;
}


// M2.1 bulk Float64 mesh scanner. The embedded module was compiled from
// physics/contact-kernel.c. Existing JS implementation remains the fallback.
// No reduction in sample count, integrator frequency or collision tolerance.
const M21_WASM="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";
let m21Enabled=true;
let m21Kernel=null,m21InitTried=false,m21Verified=0,m21HitVerified=false,m21Calls=0,m21Fault="";
function m21Init(){
 if(!m21Enabled)return null;
 if(m21InitTried)return m21Kernel;m21InitTried=true;
 try{
  if(typeof WebAssembly==="undefined"||typeof atob==="undefined")return null;
  const bytes=Uint8Array.from(atob(M21_WASM),c=>c.charCodeAt(0)),w=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const mem=new Float64Array(w.memory.buffer,w.buffer(),1048576),base=0,out=160*22,cap=16384,geos=new Map();let ptr=out+1+8*cap;
  function alloc(values){if(ptr+values.length>mem.length)throw Error("kernel memory capacity");const at=ptr;mem.set(values,at);ptr+=values.length;return at;}
  function geo(g){
   if(geos.has(g))return geos.get(g);
   if(g.sample.length>72)throw Error("kernel sample capacity");
   const nodes=[],tri=[];
   function walk(n){const id=nodes.length;nodes.push(null);if(n.children){const a=walk(n.children[0]),b=walk(n.children[1]);nodes[id]=[...n.min,...n.max,a,b,0,0];}else{nodes[id]=[...n.min,...n.max,-1,-1,tri.length,n.ts.length];tri.push(...n.ts);}return id;}
   walk(g.root);
   const sample=alloc(g.sample.flat()),node=alloc(nodes.flat()),ts=alloc(tri.flatMap(t=>[...t.a,...t.e,...t.g,...t.h,t.det])),addr=alloc([sample,g.sample.length,node,ts]);geos.set(g,addr);return addr;
  }
  m21Kernel={w,mem,base,out,cap,geo};return m21Kernel;
 }catch(e){m21Fault=String(e);return null;}
}
function* m21JSContacts(parts,groups,changed,stats){
 const world=p=>p.world??=p.geo.sample.map(v=>cadTransform(p.basis,v).map((x,k)=>x+p.offset[k]));
 for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
  const a=parts[i],b=parts[j];if(a.id===b.id||(groups[a.id]===groups[b.id]&&!changed[a.id]&&!changed[b.id])||a.min[0]>b.max[0]||a.max[0]<b.min[0]||a.min[1]>b.max[1]||a.max[1]<b.min[1]||a.min[2]>b.max[2]||a.max[2]<b.min[2]||m20Separated(a,b))continue;
  for(const [src,dst] of [[a,b],[b,a]])for(const p of world(src)){
   if(p[0]<=dst.min[0]+.00015||p[0]>=dst.max[0]-.00015||p[1]<=dst.min[1]+.00015||p[1]>=dst.max[1]-.00015||p[2]<=dst.min[2]+.00015||p[2]>=dst.max[2]-.00015)continue;
   const x=p[0]-dst.offset[0],y=p[1]-dst.offset[1],z=p[2]-dst.offset[2],b=dst.basis,local=[x*b[0][0]+y*b[0][1]+z*b[0][2],x*b[1][0]+y*b[1][1]+z*b[1][2],x*b[2][0]+y*b[2][1]+z*b[2][2]];stats.tests++;
   if(m04Inside(local,dst.geo))yield {src,dst,p,local};
  }
 }
}
function m21Contacts(parts,groups,changed,stats){
 const k=m21Init();if(!k)return m21JSContacts(parts,groups,changed,stats);
 try{
  const {w,mem,base,out,cap,geo}=k;
  if(parts.length>160)throw Error("kernel part capacity");
  for(let i=0;i<parts.length;i++){const p=parts[i];mem.set([p.id,groups[p.id],changed[p.id]?1:0,geo(p.geo),...p.offset,...p.basis.flat(),...p.min,...p.max],base+22*i);}
  const n=w.scan(parts.length,base,out,cap);if(n<0||n>cap)throw Error("kernel scan capacity");
  const result=[];for(let i=0;i<n;i++){const p=out+1+8*i;result.push({src:parts[mem[p]],dst:parts[mem[p+1]],p:Array.from(mem.subarray(p+2,p+5)),local:Array.from(mem.subarray(p+5,p+8))});}
  // Compare first poses plus first nonempty collision against full JS.
  if(m21Verified<4||(!m21HitVerified&&n>0)){
   const refStats={tests:0},ref=[...m21JSContacts(parts,groups,changed,refStats)];
   if(ref.length!==result.length||ref.some((r,i)=>r.src!==result[i].src||r.dst!==result[i].dst||r.p.some((v,j)=>Math.abs(v-result[i].p[j])>1e-10)||r.local.some((v,j)=>Math.abs(v-result[i].local[j])>1e-10)))throw Error("kernel/reference mismatch");
   m21Verified++;if(n)m21HitVerified=true;
  }
  m21Calls++;stats.tests=mem[out];return result;
 }catch(e){m21Fault=String(e);m21Kernel=null;stats.tests=0;return m21JSContacts(parts,groups,changed,stats);}
}

function m09Query(t,active,offsets,flex,{forces=false,limit=M09_LIMIT,friction=1,travel=.065}={}){
 const frame=m09Frame(t,active,offsets,flex),parts=m09Parts(frame),groups=frame.cubies.map((_,id)=>active.reduce((s,a,k)=>s|(a.move.selected(t.frames[a.i][id].p)?1<<k:0),0)),torques=active.map(()=>0),axial=offsets.map(()=>0),loads=offsets.map(m09Zero);
 const centers=frame.cubies.map(c=>c.colors.filter(x=>x!=="#202124").length===1);
 const changed=flex.map((f,i)=>offsets[i]>1e-8||f.some(x=>Math.abs(x)>1e-8));
 const add=(id,p,f)=>{
  const jac=m07Jacobians(t,active,id,p);for(let k=0;k<active.length;k++)torques[k]+=dot3(jac[k],f);
  const pivot=frame.cubies[id].p.map(v=>v*.5);
  if(centers[id])axial[id]+=dot3(norm3(pivot),f);
  else {const moment=cross3(p.map((x,k)=>x-pivot[k]),f);for(let k=0;k<3;k++){loads[id][k]+=f[k];loads[id][k+3]+=moment[k];}}
 };
 let depth=0,hits=0,force=0,shellHits=0,tests=0;
 const stats={tests:0};
 for(const {src,dst,p,local} of m21Contacts(parts,groups,changed,stats)){
   const d=Math.sqrt(m04Depth2(local,dst.geo));if(d<.0004)continue;
   depth=Math.max(depth,d);hits++;if(src.name.startsWith("shell:")||dst.name.startsWith("shell:"))shellHits++;
   if(!forces&&depth>limit)return {depth,hits,shellHits,tests:stats.tests};
   if(forces){
    const eps=.0007,grad=[0,1,2].map(k=>{const lo=local.slice(),hi=local.slice();lo[k]-=eps;hi[k]+=eps;return (m04Depth2(hi,dst.geo)-m04Depth2(lo,dst.geo))/(2*eps);});
    const len=Math.hypot(...grad);if(len<1e-9)continue;
    const n=cadTransform(dst.basis,grad.map(v=>-v/len)),mag=Math.min(8,2600*.065/Math.max(.015,travel)*d/src.geo.sample.length);
    const j1=m07Jacobians(t,active,src.id,p),j2=m07Jacobians(t,active,dst.id,p),vel=n.map((_,k)=>active.reduce((v,a,i)=>v+(j1[i][k]-j2[i][k])*a.v,0)),vn=dot3(vel,n),tan=vel.map((v,k)=>v-vn*n[k]),speed=Math.hypot(...tan),drag=Math.min(.24*friction*mag,.12*speed);
    const f=n.map((v,k)=>v*mag-(speed>1e-8?tan[k]/speed*drag:0));add(src.id,p,f);add(dst.id,p,f.map(v=>-v));force+=mag;
   }
 }
 return {depth,hits,shellHits,tests:stats.tests,torques,axial,loads,force};
}

function kernelStatus(){return {calls:m21Calls,verified:m21Verified,hitVerified:m21HitVerified,fault:m21Fault};}
function setContactKernelEnabled(enabled){m21Enabled=!!enabled;m21Kernel=null;m21InitTried=false;m21Verified=0;m21HitVerified=false;m21Calls=0;m21Fault="";}

export { m09Query, kernelStatus, setContactKernelEnabled };
