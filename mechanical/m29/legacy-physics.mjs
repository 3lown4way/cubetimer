// Mechanical Lab M2.9 · legacy-physics
import { rad, clamp, smooth, rotate, unit, dot3, cross3, axes, scale } from "./math.mjs";
import { cutLimit, lookup } from "./cube-core.mjs";
import { cadTransform, cadInverse, norm3, m04Inside, m04Parts, m04Depth2, M04_CONTACT_TABLE } from "./geometry.mjs";

// Reduced generalized-coordinate model (dimensionless mechanical units).
// Not a full mesh-contact solver: spring contact uses a smooth cam proxy.

// Sampled contact potential from the internal mesh, not an analytic cam.
// Four canonical signed perpendicular pairs; rotational symmetry is assumed.
// Controller requests the next turn early; resistance follows this table.
function meshContactValue(a,b,x,y,depth=false){
 const key=(a.move.angle*a.move.side<0?"R":"R'")+" "+(b.move.angle*b.move.side<0?"U":"U'");
 const {residuals:xs,advances:ys,tables,depths}=M04_CONTACT_TABLE,grid=(depth?depths:tables)[key];
 const interval=(v,axis)=>{v=clamp(v,axis[0],axis.at(-1));let i=0;while(i<axis.length-2&&v>axis[i+1])i++;return [i,(v-axis[i])/(axis[i+1]-axis[i])];};
 const [i,u]=interval(Math.abs(x)*180/Math.PI,xs),[j,v]=interval(Math.abs(y)*180/Math.PI,ys);
 return (1-u)*((1-v)*grid[i][j]+v*grid[i][j+1])+u*((1-v)*grid[i+1][j]+v*grid[i+1][j+1]);
}
function meshContactResponse(a,b,travel){
 const x=a.goal-a.x,y=Math.max(0,b.x),eps=rad(1.5);
 const energy=meshContactValue(a,b,x,y),depth=meshContactValue(a,b,x,y,true);
 const scale=160*.065/Math.max(.015,travel);
 const gx=(meshContactValue(a,b,x+eps,y)-meshContactValue(a,b,x-eps,y))/(2*eps);
 const gy=(meshContactValue(a,b,x,y+eps)-meshContactValue(a,b,x,Math.max(0,y-eps)))/(y+eps-Math.max(0,y-eps));
 return {depth,force:scale*Math.sqrt(Math.max(0,energy)),a:clamp(scale*gx,-30,30),b:clamp(-scale*gy,-30,30)};
}


// M0.7 reduced-coordinate dynamics: use current part transforms and
// sampled triangle contacts at solver substeps, not the M0.4 lookup table.
// Six centers can move along their axes; other parts follow layer joints.
function m07Frame(t,active,offsets){
 const first=active[0].i,turns=active.map(a=>({i:a.i,move:a.move,angle:Math.sign(a.move.angle)*a.x}));
 const cubies=t.frames[first].map((c,id)=>{let p=c.p,b=c.b;for(const a of turns){if(!a.move.selected(t.frames[a.i][id].p))continue;const f=v=>rotate(v,a.move.axis,a.angle);p=f(p);b=b.map(f);}return {...c,p,b};});
 return {cubies,active:turns,centerOffsets:offsets};
}
function m07Jacobians(t,active,id,point){
 const out=active.map(()=>[0,0,0]);
 // Reverse subsequent rotations to differentiate the composed joint transform.
 let p=point;
 for(let k=active.length-1;k>=0;k--){
  const a=active[k];if(!a.move.selected(t.frames[a.i][id].p))continue;
  let v=cross3(unit(a.move.axis,Math.sign(a.move.angle)),p);
  for(let j=k+1;j<active.length;j++){const b=active[j];if(b.move.selected(t.frames[b.i][id].p))v=rotate(v,b.move.axis,Math.sign(b.move.angle)*b.x);}
  out[k]=v;p=rotate(p,a.move.axis,-Math.sign(a.move.angle)*a.x);
 }
 return out;
}
function m07Forces(t,active,offsets,travel,magnet,friction,contact=true){
 const frame=m07Frame(t,active,offsets),torques=active.map(()=>0),axial=offsets.map(()=>0),centerIDs=frame.cubies.map(c=>c.colors.filter(x=>x!=="#202124").length===1);
 const addForce=(id,p,f)=>{
  const jac=m07Jacobians(t,active,id,p);for(let k=0;k<jac.length;k++)torques[k]+=dot3(jac[k],f);
  if(centerIDs[id])axial[id]+=dot3(norm3(frame.cubies[id].p),f);
 };
 let depth=0,force=0,hits=0;
 if(contact&&active.length===2){
  const parts=m04Parts(frame),groups=frame.cubies.map((_,id)=>active.reduce((s,a,k)=>s|(a.move.selected(t.frames[a.i][id].p)?1<<k:0),0));
  for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
   const a=parts[i],b=parts[j];if(a.id===b.id||groups[a.id]===groups[b.id]||a.min.some((v,k)=>v>b.max[k]||a.max[k]<b.min[k]))continue;
   for(const [src,dst] of [[a,b],[b,a]])for(const sample of src.geo.sample){
    const p=cadTransform(src.basis,sample).map((x,k)=>x+src.offset[k]),local=cadInverse(dst.basis,p.map((x,k)=>x-dst.offset[k]));
    if(!m04Inside(local,dst.geo))continue;
    const d=Math.sqrt(m04Depth2(local,dst.geo));if(d<.0004)continue;
    const eps=.0006,grad=[0,1,2].map(k=>{const lo=local.slice(),hi=local.slice();lo[k]-=eps;hi[k]+=eps;return (m04Depth2(hi,dst.geo)-m04Depth2(lo,dst.geo))/(2*eps);});
    const len=Math.hypot(...grad);if(len<1e-8)continue;
    const n=cadTransform(dst.basis,grad.map(v=>-v/len));
    const magnitude=Math.min(30,4500*.065/Math.max(.015,travel)*d/src.geo.sample.length);
    const jacA=m07Jacobians(t,active,src.id,p),jacB=m07Jacobians(t,active,dst.id,p);
    const vel=[0,1,2].map(k=>active.reduce((s,a,i)=>s+(jacA[i][k]-jacB[i][k])*a.v,0));
    const vn=dot3(vel,n),tan=vel.map((v,k)=>v-vn*n[k]),speed=Math.hypot(...tan),drag=Math.min(.24*friction*magnitude, speed*.12);
    const f=n.map((v,k)=>v*magnitude-(speed>1e-8?tan[k]/speed*drag:0));
    addForce(src.id,p,f);addForce(dst.id,p,f.map(v=>-v));depth=Math.max(depth,d);force+=magnitude;hits++;
   }
  }
 }
 // Attraction is evaluated at the rendered magnet positions. Softened
 // inverse-square proxy, not calibrated magnetic dipole/material physics.
 if(magnet>0&&!active.some(a=>a.move.whole)){
  const corner=[],edge=[];
  for(let id=0;id<frame.cubies.length;id++){
   const c=frame.cubies[id],p=c.p.map(v=>v*.5),z=norm3(p),outer=[0,1,2].map(k=>c.colors[2*k]!=="#202124"?1:c.colors[2*k+1]!=="#202124"?-1:0),count=outer.filter(Boolean).length;
   if(count===3){
    const pos=z.map(v=>v*.63);
    for(const x of [-1,1])for(const y of [-1,1])for(const zz of [-1,1]){
     const d=norm3([x,y,zz]).map((v,k)=>v*.375-pos[k]),r2=dot3(d,d)+.045*.045;
     addForce(id,pos,d.map(v=>v*.085*magnet/r2**1.5));
    }
   }
   if(count!==2&&count!==3)continue;
   const dirs=count===3?outer.flatMap((s,k)=>s?[c.b[k].map(v=>-s*v)]:[]):[c.b[outer.indexOf(0)],c.b[outer.indexOf(0)].map(v=>-v)];
   for(const n of dirs)(count===3?corner:edge).push({id,n,p:p.map((v,k)=>v+n[k]*.42-z[k]*.19)});
  }
  for(const a of corner)for(const b of edge){
   const d=b.p.map((v,k)=>v-a.p[k]),l2=dot3(d,d);if(l2>.25*.25||dot3(a.n,b.n)>-.5)continue;
   const gain=.0025*magnet*(1-l2/.0625)**2/(l2+.035*.035)**1.5,f=d.map(v=>v*gain);
   addForce(a.id,a.p,f);addForce(b.id,b.p,f.map(v=>-v));
  }
 }
 return {torques,axial,depth,force,hits};
}


// M0.8: discrete, sampled internal geometry constraints. No claim of
// continuous collision detection or exact rigid-body contact.
const M08_LIMIT=.005; // nominal 0.0925 mm sampled penetration
function m08Depth(t,active,offsets,limit=M08_LIMIT){
 if(active.length<2)return 0;
 const frame=m07Frame(t,active,offsets),parts=m04Parts(frame),groups=frame.cubies.map((_,id)=>active.reduce((s,a,k)=>s|(a.move.selected(t.frames[a.i][id].p)?1<<k:0),0));
 let worst=0;
 for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
  const a=parts[i],b=parts[j];
  if(a.id===b.id||(groups[a.id]===groups[b.id]&&Math.hypot(...a.offset,...b.offset)<1e-8)||a.min.some((v,k)=>v>b.max[k]||a.max[k]<b.min[k]))continue;
  for(const [src,dst] of [[a,b],[b,a]])for(const sample of src.geo.sample){
   const local=cadInverse(dst.basis,cadTransform(src.basis,sample).map((x,k)=>x+src.offset[k]-dst.offset[k]));
   if(!m04Inside(local,dst.geo))continue;
   worst=Math.max(worst,Math.sqrt(m04Depth2(local,dst.geo)));
   if(worst>limit)return worst;
  }
 }
 return worst;
}
function m08Restore(x,travel){
 const gap=.12,preload=6*(.065/Math.max(.015,travel));
 return 35*x+preload*(1-(gap/(gap+Math.max(0,x)))**3);
}
function simulateConstrained(t,{magnet=1,travel=.065,friction=1,requestAngle=40}={}){
 if(t.n!==3||t.moves.some(m=>m.slice||m.width!==1))throw Error("기구 실험판은 3×3 외층과 x/y/z 회전만 지원합니다.");
 const dt=1/120,turns=[],cuts=[],times=[],active=[],traceT=[0],traceD=[0],traceF=[0],offsets=t.frames[0].map(()=>0),offsetV=offsets.slice(),traceCenter=[offsets.slice()];
 let clock=0,next=0,maxDeflection=0,maxForce=0,maxCenter=0,meshEvaluations=0,contactSamples=0,projectionQueries=0,blockedSteps=0,retreatSteps=0,stalls=0,last=null;
 const launchAngle=rad(clamp(requestAngle,20,50));
 const start=()=>{const move=t.moves[next],a={i:next,move,start:clock,end:clock,physical:true,x:0,v:0,goal:Math.abs(move.angle),inertia:move.whole?2.1:1,ts:[clock],angles:[0]};if(active.length)cuts.push({i:next,start:clock,end:clock,limit:launchAngle*180/Math.PI,previous:active[0].move.token,next:move.token});times.push(clock);turns.push(a);active.push(a);next++;stalls=0;};
 if(t.moves.length)start();
 const limitSteps=Math.ceil(Math.max(2,t.moves.length*6)/dt);
 for(let step=0;active.length&&step<limitSteps;step++){
  const oldX=active.map(a=>a.x),oldO=offsets.slice(),ids=active.map(a=>a.i).join(",");
  if(!last||last.ids!==ids||step%2===0){last={...m07Forces(t,active,offsets,travel,magnet,friction),ids};meshEvaluations++;contactSamples+=last.hits;}
  const torques=active.map((a,i)=>{
    const err=a.goal-a.x,desired=Math.min(2.3,Math.sqrt(28*Math.max(0,err)),24*Math.max(0,err));
    return clamp(24*(desired-a.v),-35,35)+clamp(last.torques[i],-22,22)-friction*(.65*a.v+.21*Math.tanh(a.v/.045));
  });
  for(let i=0;i<offsets.length;i++){offsetV[i]+=(last.axial[i]-m08Restore(offsets[i],travel)-9*offsetV[i])/.10*dt;offsets[i]=clamp(offsets[i]+offsetV[i]*dt,0,travel);}
  const targetO=offsets.slice();
  const targetX=active.map((a,i)=>clamp(a.x+clamp(a.v+torques[i]/a.inertia*dt,-1.1,2.7)*dt,0,a.goal));
  // Do not permit controller overshoot: exact turn endpoints are constraints.
  const test=(x,o)=>{for(let k=0;k<active.length;k++)active[k].x=x[k];projectionQueries++;return m08Depth(t,active,o);};
  let acceptedX=targetX,acceptedO=targetO,depth=0,blocked=false;
  if(active.length===2){
   depth=test(targetX,targetO);
   if(depth>M08_LIMIT){
    blocked=true;blockedSteps++;
    // First try full earlier-turn progress with the following angle held.
    // If jammed, release the later turn in bounded steps. No teleporting.
    let base=null;
    for(const o of [targetO,oldO]){
     const x=[targetX[0],oldX[1]],d=test(x,o);
     if(d<=M08_LIMIT){base={x,o,d};break;}
    }
    if(!base){
     const x=[targetX[0],Math.max(0,oldX[1]-.018)],d=test(x,oldO);
     if(d<=M08_LIMIT)base={x,o:oldO,d};
    }
    if(!base){
     const x=[oldX[0],Math.max(0,oldX[1]-.018)],d=test(x,oldO);
     if(d<=M08_LIMIT)base={x,o:oldO,d};
    }
    if(!base){const d=test(oldX,oldO);if(d>M08_LIMIT+1e-7)throw Error("이전 자세의 내부 간섭이 허용 범위를 초과");base={x:oldX,o:oldO,d};}
    // On a valid segment search for the furthest admissible proposed state.
    let lo=0,hi=1,best=base;
    for(let j=0;j<5;j++){const f=(lo+hi)/2,x=base.x.map((v,k)=>v+(targetX[k]-v)*f),o=base.o.map((v,k)=>v+(targetO[k]-v)*f),d=test(x,o);if(d<=M08_LIMIT){best={x,o,d};lo=f;}else hi=f;}
    acceptedX=best.x;acceptedO=best.o;depth=best.d;
   }
   if(acceptedX[0]-oldX[0]<1e-6&&active[0].goal-oldX[0]>.001)stalls++;else stalls=0;
   // Escape a local contact trap: temporarily release the following finger.
   if(stalls>3&&oldX[1]>0){
    for(const scale of [1,.5,.25]){const x=[oldX[0],Math.max(0,oldX[1]-.022*scale)],d=test(x,oldO);if(d<=M08_LIMIT){acceptedX=x;acceptedO=oldO;depth=d;break;}}
   }
   if(acceptedX[1]<oldX[1]-1e-8)retreatSteps++;
  }
  for(let i=0;i<offsets.length;i++){offsets[i]=acceptedO[i];offsetV[i]=(offsets[i]-oldO[i])/dt;}
  clock+=dt;
  for(let k=0;k<active.length;k++){const a=active[k];a.x=acceptedX[k];a.v=(a.x-oldX[k])/dt;a.ts.push(clock);a.angles.push(Math.sign(a.move.angle)*a.x);}
  maxDeflection=Math.max(maxDeflection,depth);maxForce=Math.max(maxForce,last.force);maxCenter=Math.max(maxCenter,...offsets);
  traceT.push(clock);traceD.push(depth);traceF.push(last.force);traceCenter.push(offsets.slice());
  // Only finish the earliest joint; the exact endpoint was already tested.
  const a=active[0];
  if(a.goal-a.x<1e-8){a.x=a.goal;a.angles[a.angles.length-1]=a.move.angle;a.v=0;a.end=clock;const cut=cuts.find(c=>c.i===a.i+1);if(cut)cut.end=clock;active.shift();stalls=0;}
  if(next<t.moves.length){if(!active.length)start();else if(active.length===1){const a=active[0],b=t.moves[next];if(a.i===next-1&&cutLimit(a.move,b,3,true)>0&&a.goal-a.x<=launchAngle&&a.v>0)start();}}
 }
 if(active.length||next!==t.moves.length)throw Error("구속 회전 정렬 수렴 실패: "+active.map(a=>a.move.token+":"+a.x.toFixed(4)).join(","));
 for(let i=0;i<120&&offsets.some(v=>v>1e-6);i++){clock+=dt;for(let j=0;j<offsets.length;j++){offsetV[j]+=(-m08Restore(offsets[j],travel)-9*offsetV[j])/.10*dt;offsets[j]=Math.max(0,offsets[j]+offsetV[j]*dt);if(offsets[j]===0)offsetV[j]=0;}traceT.push(clock);traceD.push(0);traceF.push(0);traceCenter.push(offsets.slice());}
 traceCenter[traceCenter.length-1]=offsets.map(()=>0);times.push(clock);
 return {timeline:{...t,times,total:clock,mechanical:true},track:{turns,cuts,total:clock,profile:"mechanical",meshContact:true,liveContact:true,constrained:true,traceT,traceD,traceF,traceCenter,maxDeflection,maxForce,maxCenter,meshEvaluations,contactSamples,projectionQueries,blockedSteps,retreatSteps,maxAcceptedDepth:maxDeflection,launchAngle}};
}


// M0.9: actual internal/outer triangle surfaces, small compliant piece
// translations and tilts, bounded swept substep tests. Not exact CCD.
const M09_LIMIT=.0035, M09_SHIFT=.025, M09_TILT=rad(2.2);
const m09Zero=()=>[0,0,0,0,0,0];
function m09Frame(t,active,offsets,flex){return {...m07Frame(t,active,offsets),pieceFlex:flex};}


export { meshContactValue, meshContactResponse, m07Frame, m07Jacobians, m07Forces, M08_LIMIT, m08Depth, m08Restore, simulateConstrained, M09_LIMIT, m09Zero, m09Frame, M09_SHIFT, M09_TILT };
