// Mechanical Lab M2.9 · magnetism
import { rad, rotate, unit, dot3, cross3, add, scale } from "./math.mjs";
import { apply, buildTimeline } from "./cube-core.mjs";
import { cadTransform, cadInverse, norm3, m09FlexTransform } from "./geometry.mjs";
import { m07Jacobians, m09Zero, m09Frame } from "./legacy-physics.mjs";

// Softened point-dipole model: vector force and magnetic couple.
// All strengths and inertia remain uncalibrated relative units.
function m09Magnetic(t,active,offsets,flex,strength){
 const torques=active.map(()=>0);if(!strength||active.some(a=>a.move.whole))return {torques};
 const frame=m09Frame(t,active,offsets,flex),corner=[],edge=[],core=[],inner=[];
 const add=(m,F,T)=>{
  if(m.id<0)return;
  const jac=m07Jacobians(t,active,m.id,m.p);
  for(let k=0;k<active.length;k++){
   const a=active[k];if(!a.move.selected(t.frames[a.i][m.id].p))continue;
   let axis=unit(a.move.axis,Math.sign(a.move.angle));
   for(let j=k+1;j<active.length;j++){const b=active[j];if(b.move.selected(t.frames[b.i][m.id].p))axis=rotate(axis,b.move.axis,Math.sign(b.move.angle)*b.x);}
   torques[k]+=dot3(jac[k],F)+dot3(axis,T);
  }
 };
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){const n=norm3([x,y,z]);core.push({id:-1,p:n.map(v=>v*.394),m:n});}
 for(let id=0;id<frame.cubies.length;id++){
  const c=frame.cubies[id],p=c.p.map(v=>v*.5),z=norm3(p),outer=[0,1,2].map(k=>c.colors[2*k]!=="#202124"?1:c.colors[2*k+1]!=="#202124"?-1:0),count=outer.filter(Boolean).length,tr=m09FlexTransform(c,flex[id]);
  if(count===3)inner.push({id,p:tr.point(z.map(v=>v*.6115)),m:tr.rot(z)});
  if(count!==2&&count!==3)continue;
  const dirs=count===3?outer.flatMap((s,k)=>s?[c.b[k].map(v=>-s*v)]:[]):[c.b[outer.indexOf(0)],c.b[outer.indexOf(0)].map(v=>-v)];
  for(const n of dirs)(count===3?corner:edge).push({id,p:tr.point(p.map((v,k)=>v+n[k]*.385-z[k]*.19)),m:tr.rot(n.map(v=>v*(count===3?1:-1)))});
 }
 function pair(a,b,k,cut=Infinity){
  const d=b.p.map((v,i)=>v-a.p[i]),dist=Math.hypot(...d);if(dist>=cut||dist<1e-8)return;
  const r=Math.sqrt(dist*dist+.045*.045),n=d.map(v=>v/r),aN=dot3(a.m,n),bN=dot3(b.m,n),ab=dot3(a.m,b.m),fade=Number.isFinite(cut)?(1-(dist/cut)**2)**2:1,K=k*strength*fade;
  let F=n.map((v,i)=>3*K/r**4*(aN*b.m[i]+bN*a.m[i]+(ab-5*aN*bN)*v));
  const fieldA=n.map((v,i)=>K/r**3*(3*bN*v-b.m[i])),fieldB=n.map((v,i)=>K/r**3*(3*aN*v-a.m[i]));
  const mag=Math.hypot(...F);if(mag>1.5)F=F.map(v=>v*1.5/mag);
  add(a,F.map(v=>-v),cross3(a.m,fieldA));add(b,F,cross3(b.m,fieldB));
 }
 for(const a of core)for(const b of inner)pair(a,b,.00055);
 for(const a of corner)for(const b of edge)pair(a,b,.000018,.30);
 return {torques};
}


// Finite axial two-pole approximation of a magnetized cylinder.
// Pole strength q = Br*A/mu0. Forces in N, energies in J, torques in N*m.
// Actual dimensions match the displayed magnets; Br is an assumed grade.
const M10_MAG={length:.0185,mu0:4*Math.PI*1e-7,Br:1.25,thickness:.037,sideRadius:.073,coreRadius:.088};
function m10Magnetic(t,active,offsets,flex,strength,br=M10_MAG.Br,bodyLoads=false){
 const torques=active.map(()=>0),loads=offsets.map(m09Zero);let energy=0,pairs=0,absForce=0;
 if(!strength||active.some(a=>a.move.whole))return {torques,energy,pairs,absForce,loads};
 const frame=m09Frame(t,active,offsets,flex),corner=[],edge=[],core=[],inner=[],L=M10_MAG.length,mu=M10_MAG.mu0;
 const magnet=(id,p,n,radius)=>{
  // Center of each pole is the actual cylinder end face. Softening
  // approximates finite pole-face extent, not a fitted detent-angle curve.
  const q=br*Math.PI*(radius*L)**2/mu,half=M10_MAG.thickness*.5;
  return {id,q,radius,poles:[{p:p.map((v,k)=>v+n[k]*half),q},{p:p.map((v,k)=>v-n[k]*half),q:-q}]};
 };
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){const n=norm3([x,y,z]);core.push(magnet(-1,n.map(v=>v*.3935),n,M10_MAG.coreRadius));}
 for(let id=0;id<frame.cubies.length;id++){
  const c=frame.cubies[id],p=c.p.map(v=>v*.5),z=norm3(p),outer=[0,1,2].map(k=>c.colors[2*k]!=="#202124"?1:c.colors[2*k+1]!=="#202124"?-1:0),count=outer.filter(Boolean).length,tr=m09FlexTransform(c,flex[id]);
  if(count===3)inner.push(magnet(id,tr.point(z.map(v=>v*.6115)),tr.rot(z),M10_MAG.coreRadius));
  if(count!==2&&count!==3)continue;
  const dirs=count===3?outer.flatMap((s,k)=>s?[c.b[k].map(v=>-s*v)]:[]):[c.b[outer.indexOf(0)],c.b[outer.indexOf(0)].map(v=>-v)];
  for(const n of dirs)(count===3?corner:edge).push(magnet(id,tr.point(p.map((v,k)=>v+n[k]*.385-z[k]*.19)),tr.rot(n.map(v=>v*(count===3?1:-1))),M10_MAG.sideRadius));
 }
 for(const m of [...core,...inner,...corner,...edge])for(const pole of m.poles)pole.force=[0,0,0];
 const groups=frame.cubies.map((_,id)=>active.reduce((s,a,k)=>s|(a.move.selected(t.frames[a.i][id].p)?1<<k:0),0));
 const pivots=bodyLoads?frame.cubies.map((c,id)=>m09FlexTransform(c,flex[id]).point(c.p.map(v=>v*.5))):null;
 const add=(id,p,f)=>{if(id<0)return;if(bodyLoads){const pivot=pivots[id],moment=cross3(p.map((x,k)=>(x-pivot[k])*L),f);for(let k=0;k<3;k++){loads[id][k]+=f[k];loads[id][k+3]+=moment[k];}}if(!groups[id])return;const jac=m07Jacobians(t,active,id,p);for(let k=0;k<active.length;k++)torques[k]+=L*dot3(jac[k],f);};
 function pair(a,b){
  if(!bodyLoads&&(a.id<0?0:groups[a.id])===(b.id<0?0:groups[b.id])&&a.id!==b.id)return;
  const soft=(a.radius+b.radius)*.28;
  for(const A of a.poles)for(const B of b.poles){
   const d=B.p.map((v,k)=>v-A.p[k]),r2=dot3(d,d)+soft*soft,r=Math.sqrt(r2),K=1e-7*A.q*B.q*strength;
   const f=d.map(v=>K*v/(L*L*r2*r));energy+=K/(L*r);
   for(let k=0;k<3;k++){A.force[k]-=f[k];B.force[k]+=f[k];}absForce+=Math.hypot(...f);pairs++;
  }
 }
 for(const a of core)for(const b of inner)pair(a,b);
 for(const a of corner)for(const b of edge)pair(a,b);
 for(const m of [...inner,...corner,...edge])for(const pole of m.poles)add(m.id,pole.p,pole.force);
 return {torques,energy,pairs,absForce,loads};
}



// Treat the nominal assembled pose as the preloaded mechanical equilibrium.
// Compute deviations in magnetic force and moment from that equilibrium,
// and apply them to the same compliant piece DOFs as contact loads.
// Stiffnesses remain assumed; absolute assembled strain is unknown.
function m10BodyLoads(t,active,offsets,flex,strength,br,cache){
 const current=m10Magnetic(t,active,offsets,flex,strength,br,true),first=active[0],ref=t.frames[first.i],zero=offsets.map(()=>0),zf=zero.map(m09Zero);
 if(!cache.has(first.i)){
  const rest=m10Magnetic(t,[{...first,x:0,v:0}],zero,zf,strength,br,true);
  cache.set(first.i,rest.loads.map((v,id)=>[...cadInverse(ref[id].b,v.slice(0,3)),...cadInverse(ref[id].b,v.slice(3,6))]));
 }
 const frame=m09Frame(t,active,offsets,flex),base=cache.get(first.i),scale=1/(1.3e-5*36);
 const loads=current.loads.map((v,id)=>{
  const b=frame.cubies[id].b.map(m09FlexTransform(frame.cubies[id],flex[id]).rot),F=cadTransform(b,base[id].slice(0,3)),T=cadTransform(b,base[id].slice(3,6));
  return [...v.slice(0,3).map((x,k)=>(x-F[k])*M10_MAG.length*scale),...v.slice(3,6).map((x,k)=>(x-T[k])*scale)];
 });
 return {...current,loads};
}

function m10Release(angle=80,initialVelocity=0,strength=1,br=1.25,friction=1){
 const t=buildTimeline(3,"","R"),move=t.moves[0],z=t.frames[0].map(()=>0),flex=z.map(m09Zero),dt=1/480,I=1.3e-5;
 let x=rad(angle),v=rad(initialVelocity),ts=[0],angles=[x],velocities=[v],energies=[],torques=[];
 const evaluate=x=>m10Magnetic(t,[{i:0,move,x,v:0}],z,flex,strength,br);
 for(let i=0;i<=480;i++){
  const p=evaluate(x);energies.push(p.energy);torques.push(p.torques[0]);
  if(i===480)break;
  const drag=friction*(.00016*v+.000035*Math.tanh(v/.08));
  v+=(p.torques[0]-drag)/I*dt;x+=v*dt;
  ts.push((i+1)*dt);angles.push(x);velocities.push(v);
 }
 return {ts,angles,velocities,energies,torques,final:x*180/Math.PI,peakTorque:Math.max(...torques.map(Math.abs)),maxAngle:Math.max(...angles)*180/Math.PI};
}



export { m09Magnetic, M10_MAG, m10Magnetic, m10BodyLoads, m10Release };
