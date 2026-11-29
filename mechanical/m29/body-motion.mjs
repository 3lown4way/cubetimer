// Mechanical Lab M2.9 · body-motion
import { rad, clamp, smooth, FACES, mul, qpose, qrotate, slerp, dot3, HOME_Q, angularDistance, transitionAt, add } from "./math.mjs";
import { flowFrameAt, frameAt } from "./cube-core.mjs";
import { SEARCH_COLORS, SEARCH_VIEW, observe, isOuterSticker, planContinuousSearch, taskPoseAt, taskCandidates, planTaskInspection } from "./inspection.mjs";

// M2.4: information-driven body pose, integrated independently from
// the precomputed layer physics. Time is normalized by mean move duration.
// These wrist-control parameters are hypotheses, not measured hand forces.
function m24Inv(q){return [q[0],-q[1],-q[2],-q[3]];}
function m24Log(q){if(q[0]<0)q=q.map(x=>-x);const l=Math.hypot(q[1],q[2],q[3]);return l<1e-10?[0,0,0]:q.slice(1).map(x=>x*2*Math.atan2(l,q[0])/l);}
function m24Exp(v){const a=Math.hypot(...v);return a<1e-10?HOME_Q:[Math.cos(a/2),...v.map(x=>x*Math.sin(a/2)/a)];}
function m24Step(state,target,dt,video=false){
 const e=m24Log(mul(target,m24Inv(state.q))),w=state.w,acc=e.map((x,k)=>(video?80:24)*x-(video?14:9.8)*w[k]),a=Math.hypot(...acc),limit=rad(video?1000:360);
 const v=w.map((x,k)=>x+dt*acc[k]*Math.min(1,limit/Math.max(a,1e-9))),speed=Math.hypot(...v),next=v.map(x=>x*Math.min(1,rad(video?125:95)/Math.max(speed,1e-9)));
 const q=mul(m24Exp(next.map((x,k)=>(x+w[k])*.5*dt)),state.q),l=Math.hypot(...q);
 return {q:q.map(x=>x/l),w:next};
}
// M2.5 calibration: reference clip dltkk_video 2, frames 1126–1146.
// Six manually annotated top-face poses, 30fps encoded, assuming 8x slow.
// Approx. 27 degrees / 83ms at 6 TPS, with off-center body travel.
// Depth and hand contact are not calibrated. Pivot is a bounded hypothesis.
function m25Shift(state,next,goal,view,n,dt,pivot,offset){
 const e=m24Log(mul(goal,m24Inv(state.q))),v=qrotate(view,e);
 const side=Math.abs(v[2])>rad(1)?Math.tanh(v[2]/rad(6)):Math.tanh(-v[1]/rad(6));
 const desired=qrotate(m24Inv(view),[.48*n*side,.14*n,.18*n]),f=1-Math.exp(-dt/.16);
 const p=pivot.map((x,k)=>x+(desired[k]-x)*f);
 const dq=mul(next.q,m24Inv(state.q)),turned=qrotate(dq,p);
 const d=p.map((x,k)=>x-turned[k]);
 // Smoothly bound accumulating center drift; never reset position at a turn.
 const L=.28*n,dd=Math.hypot(...offset),outward=dd?dot3(d,offset)/dd:0;
 const factor=outward>0?Math.max(0,1-Math.pow(dd/L,4)):1;
 const o=offset.map((x,k)=>x+d[k]*factor);
 const length=Math.hypot(...o);return {pivot:p,offset:length>L?o.map(x=>x*L/length):o};
}
function m25Position(trace,t){if(!trace?.ps)return [0,0,0];const {ts,ps}=trace;if(t<=0)return ps[0];if(t>=ts.at(-1))return ps.at(-1);let lo=0,hi=ts.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(ts[m]<=t)lo=m;else hi=m;}const u=(t-ts[lo])/(ts[hi]-ts[lo]);return ps[lo].map((x,k)=>x+(ps[hi][k]-x)*u);}

// M2.6: infer a virtual two-contact support from stationary surface patches.
// This is a geometric grip proxy, not reconstructed fingers or hand forces.
// Contact choices use the actual layer path, and avoid covering current
// inspection candidates when possible. No extra move symbols are generated.
function m26Support(t,track,f,time,mean,state,goal,view,outer,prior,inspection){
 const n=t.n,half=n*.5,blocked=new Set(),soon=new Map(),next=track.turns.find(a=>a.start>time+1e-8);
 for(const a of f.active||[])for(let id=0;id<f.cubies.length;id++)if(a.move.selected(t.frames[a.i][id].p))blocked.add(id);
 if(next&&next.start-time<mean*.32){const w=1-clamp((next.start-time)/(mean*.32),0,1);for(let id=0;id<f.cubies.length;id++)if(next.move.selected(t.frames[next.i][id].p))soon.set(id,w);}
 const camera=mul(view,state.q),desired=mul(view,goal),candidates=[];
 for(const k of outer){
  const id=Math.floor(k/6);if(blocked.has(id))continue;
  const c=f.cubies[id],[a,b]=FACES[k%6],normal=c.b[a].map(x=>x*b),point=c.p.map((v,j)=>v*.5+.49*normal[j]),p=qrotate(camera,point),u=qrotate(camera,normal),future=qrotate(desired,normal),hidden=inspection?.keys?.has(k)?1:0;
  const stable=prior?.keys?.includes(k)?.28:0;
  const base=-.7*(soon.get(id)||0)-.55*hidden+stable-.28*Math.abs(p[1]/half+.28);
  candidates.push({k,point,p,u,future,base,side:Math.sign(u[2])});
 }
 // Opposing thumb and finger contact: favor opposite surface normals,
 // lower-half support, separation and minimal future obstruction.
 let best=null;
 for(const a of candidates)for(const b of candidates){
  if(a.k===b.k||a.u[2]<.22||b.u[2]>-.22||dot3(a.u,b.u)>-.45)continue;
  const spread=Math.hypot(...a.point.map((x,k)=>x-b.point[k]))/n;
  const score=a.base+b.base+.38*(a.u[2]-b.u[2])+.24*(a.future[2]-b.future[2])+.20*spread-.12*Math.abs((a.p[0]+b.p[0])/n);
  if(!best||score>best.score)best={keys:[a.k,b.k],local:a.point.map((x,k)=>.65*x+.35*b.point[k]),normals:[qrotate(m24Inv(camera),a.u),qrotate(m24Inv(camera),b.u)],score,held:false};
 }
 // During a whole-cube rotation or severe overlap retain the previous
 // virtual support, rather than invent a point on a moving layer.
 return best||{keys:[],local:prior?.local||[0,-.15*n,.15*n],normals:[],score:0,held:true};
}
function m26GripCost(support,current,target,view,n){
 // Favor poses that keep the currently supporting faces accessible and
 // do not demand a large displacement of their virtual center of pressure.
 const a=mul(view,current),b=mul(view,target);
 const from=support.normals.map(v=>qrotate(a,v)[2]),to=support.normals.map(v=>qrotate(b,v)[2]);
 const loss=Math.max(0,from[0]-to[0]-.10)+Math.max(0,to[1]-from[1]-.10);
 const p=qrotate(current,support.local),q=qrotate(target,support.local),travel=Math.hypot(...p.map((x,k)=>x-q[k]))/n;
 return .70*loss+.45*travel;
}
function m26Shift(state,next,view,n,dt,pivot,offset,support){
 const desired=qrotate(state.q,support.local),f=1-Math.exp(-dt/.18),p=pivot.map((x,k)=>x+(desired[k]-x)*f);
 const dq=mul(next.q,m24Inv(state.q)),turned=qrotate(dq,p),d=p.map((x,k)=>x-turned[k]),L=.28*n,dd=Math.hypot(...offset),outward=dd?dot3(d,offset)/dd:0;
 const factor=outward>0?Math.max(0,1-Math.pow(dd/L,4)):1,o=offset.map((x,k)=>x+d[k]*factor),len=Math.hypot(...o);
 return {pivot:p,offset:len>L?o.map(x=>x*L/len):o};
}
function m26SupportAt(trace,t){if(!trace?.supports?.length)return null;let lo=0,hi=trace.supports.length;while(lo+1<hi){const m=(lo+hi)>>1;if(trace.supports[m].time<=t)lo=m;else hi=m;}return trace.supports[lo];}

function m24BodyPlan(t,track,{target=["white","green"],kind="edge",checkpoints=null,view=SEARCH_VIEW,lookAhead=true,adaptive=true,video=false,supportMotion=false}={}){
 const colors=target.map(x=>SEARCH_COLORS[x]);if(!["edge","center"].includes(kind)||colors.length!==(kind==="center"?1:2)||colors.some(x=>!x)||new Set(colors).size!==colors.length)throw Error("Invalid target colors");
 const memory=new Map(),events=[],decisions=[],ts=[0],qs=[HOME_Q],ws=[[0,0,0]],checks=checkpoints===null?null:new Set(checkpoints),mean=t.total/Math.max(1,t.moves.length);
 if(!mean)return {events,decisions,taskEvents:true,stepTimes:t.times,total:t.total,endPose:HOME_Q,bodyTrace:{ts,qs,ws}};
 const outer=t.frames[0].flatMap((c,id)=>FACES.map((_,j)=>isOuterSticker(c,j,t.n)?id*6+j:null).filter(k=>k!==null));
 let state={q:HOME_Q,w:[0,0,0]},goal=HOME_Q,prevSeen=new Set(),active=null,pivot=qrotate(m24Inv(view),[0,.14*t.n,.18*t.n]),offset=[0,0,0];const ps=[offset],supports=[];let support=null;
 const frameAtTime=x=>flowFrameAt(t,track,x),direction=q=>qrotate(m24Inv(mul(view,q)),[0,0,1]);
 const normal=(f,k)=>{const [a,b]=FACES[k%6];return f.cubies[Math.floor(k/6)].b[a].map(x=>x*b);};
 const observeFrame=(f,i,time)=>{const d=direction(state.q),seen=new Set();for(const k of outer){const z=dot3(normal(f,k),d);if(z>=.28){seen.add(k);if(prevSeen.has(k)||z>=.5){const c=f.cubies[Math.floor(k/6)].colors[k%6];if(c!=="#202124"){if(active&&active.keys.has(k)&&!active.seen.has(k)){active.seen.add(k);active.observed=active.seen.size;}memory.set(k,{color:c,i,time});}}}}prevSeen=seen;};
 const decide=(i,start)=>{
  if(i>=t.moves.length||t.moves[i].whole||(checks&&!checks.has(i)))return;
  const targetInfo=taskCandidates(t,i,memory,colors,kind),keys=new Map(targetInfo.keys);
  // Next-turn participation and last visual confirmation are proxies for
  // attention, not an inference of the actual solver's thoughts or gaze.
  if(adaptive){for(const k of outer){const id=Math.floor(k/6),m=memory.get(k),age=m?(start-m.time)/mean:Infinity;let relevant=0;for(let j=i;j<Math.min(i+2,t.moves.length);j++)if(!t.moves[j].whole&&t.moves[j].selected(t.frames[j][id].p))relevant+=j===i?1:.7;if(!relevant)continue;const w=(m?Math.min(.65,Math.max(0,age-.7)*.22):.85)*relevant;if(w>.12)keys.set(k,(keys.get(k)||0)+w);}}
  if(!keys.size)return;
  const horizon=Math.min(t.total,start+mean*(lookAhead?1.2:.7));if(horizon-start<mean*.25)return;
  const frames=Array.from({length:10},(_,j)=>{const time=start+(horizon-start)*(j+1)/10,f=frameAtTime(time);return {time,slots:[...keys.keys()].map(k=>({k,n:normal(f,k)}))};});
  const exposure=q=>{let a=state,last=start,seen=new Set(),previous=new Set();for(const f of frames){const dt=(f.time-last)/mean,steps=Math.max(1,Math.ceil(dt/(video?1/120:.04)));for(let k=0;k<steps;k++)a=m24Step(a,q,dt/steps,video);last=f.time;const dir=direction(a.q),current=new Set();for(const s of f.slots){const z=dot3(s.n,dir);if(z>=.32){current.add(s.k);if(previous.has(s.k)||z>=.52)seen.add(s.k);}}previous=current;}return seen;};
  const base=exposure(goal);let best=null;
  const evaluate=q=>{const angle=angularDistance(state.q,q),distance=angularDistance(HOME_Q,q);if(angle<5||angle>(adaptive?36:68)||distance>65||qrotate(view,qrotate(q,[0,1,0]))[2]<.20)return;const seen=exposure(q),gain=[...seen].reduce((v,k)=>v+(base.has(k)?0:keys.get(k)),0),loss=[...base].reduce((v,k)=>v+(seen.has(k)?0:keys.get(k)),0),gripCost=supportMotion&&support?.normals?.length?m26GripCost(support,state.q,q,view,t.n):0,score=gain-.65*loss-.040*angle-.012*distance-.25-gripCost;if(score>0&&(!best||score>best.score))best={q,angle,seen,gain,score};};
  for(const x of [-24,-12,0,12,24])for(const y of [-30,-18,-8,0,8,18,30])for(const z of [-10,0,10])evaluate(mul(qpose([x,y,z]),state.q));
  if(!adaptive)for(const x of [-24,-12,0,12,24])for(const y of [-64,-48,-32,0,32,48,64])evaluate(qpose([x,y,0]));
  if(best){if(active)active.end=start;goal=best.q;active={i,start,arrive:Math.min(t.total,start+mean*.8),hold:Math.min(t.total,start+mean),end:t.total,q:goal,angle:best.angle,overlap:true,observed:0,identified:false,expected:best.seen.size,keys:new Set([...best.seen].filter(k=>!base.has(k))),seen:new Set()};events.push(active);decisions.push({i,reason:"inspect",angle:best.angle,gain:best.gain,skipped:base.size});}
  else decisions.push({i,reason:"future visibility considered",skipped:base.size});
 };
 const count=Math.max(1,Math.ceil(t.total/mean*(video?120:60))),dt=t.total/count/mean;let nextDecision=0,i=0;
 for(let j=0;j<count;j++){const x=j*t.total/count;while(i<t.moves.length-1&&t.times[i+1]<=x)i++;if(j%(video?8:4)===0){const f=frameAtTime(x);observeFrame(f,i,x);if(supportMotion){const prior=support;support=m26Support(t,track,f,x,mean,state,goal,view,outer,prior,active);if(!prior||support.keys.join(",")!==prior.keys.join(","))supports.push({time:x,keys:support.keys,local:support.local,held:support.held});}}if(x+1e-9>=nextDecision){decide(i,x);nextDecision=x+mean*.55;}const next=m24Step(state,goal,dt,video);if(video){const shift=supportMotion&&support?m26Shift(state,next,view,t.n,dt,pivot,offset,support):m25Shift(state,next,goal,view,t.n,dt,pivot,offset);pivot=shift.pivot;offset=shift.offset;}state=next;ts.push((j+1)*t.total/count);qs.push(state.q);ws.push(state.w);ps.push(offset);}
 observeFrame(frameAtTime(t.total),t.moves.length-1,t.total);
 for(const e of events){delete e.keys;delete e.seen;e.arrive=Math.min(e.arrive,e.end);e.hold=Math.min(e.hold,e.end);}
 return {events,decisions,taskEvents:true,stepTimes:t.times,total:t.total,endPose:state.q,bodyTrace:{ts,qs,ws,ps:video?ps:null,supports:supportMotion?supports:null}};
}
function m24At(trace,t){const {ts,qs}=trace;if(t<=0)return qs[0];if(t>=ts.at(-1))return qs.at(-1);let lo=0,hi=ts.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(ts[m]<=t)lo=m;else hi=m;}return slerp(qs[lo],qs[hi],(t-ts[lo])/(ts[hi]-ts[lo]));}


// M2.8: velocity-directed inspection. Direction probes evaluate the
// prospective visibility benefit, not a destination angle. Evidence
// is accumulated from the current physical layer pose. Grip recovery
// is optional and can be interrupted by a new inspection.
function m28Limit(v,max){const l=Math.hypot(...v);return v.map(x=>x*Math.min(1,max/Math.max(l,1e-12)));}
function m28Velocity(state,desired,dt){
 const w=state.w,acc=m28Limit(desired.map((y,j)=>(y-w[j])*20),rad(1300)),v=w.map((x,k)=>x+acc[k]*dt);
 const q=mul(m24Exp(v.map((x,k)=>(x+w[k])*dt*.5)),state.q),l=Math.hypot(...q);
 return {q:q.map(x=>x/l),w:v};
}
function m28BodyPlan(t,track,{target=["white","green"],kind="edge",checkpoints=null,view=SEARCH_VIEW,lookAhead=true}={}){
 const colors=target.map(x=>SEARCH_COLORS[x]);if(!["edge","center"].includes(kind)||colors.length!==(kind==="center"?1:2)||colors.some(x=>!x)||new Set(colors).size!==colors.length)throw Error("Invalid target colors");
 const N=t.moves.length,mean=t.total/Math.max(1,N),ts=[0],qs=[HOME_Q],ws=[[0,0,0]],ps=[[0,0,0]],supports=[],events=[],decisions=[],checks=checkpoints===null?null:new Set(checkpoints),memory=new Map(),seenTime=new Map(),retry=new Map(),modes=["idle"];
 const outer=t.frames[0].flatMap((c,id)=>FACES.map((_,j)=>isOuterSticker(c,j,t.n)?id*6+j:null).filter(k=>k!==null));
 if(!mean)return {events,decisions,taskEvents:true,stepTimes:t.times,total:t.total,endPose:HOME_Q,bodyTrace:{ts,qs,ws,ps,supports,modes}};
 let state={q:HOME_Q,w:[0,0,0]},offset=[0,0,0],pivot=[0,0,0],support=null,desired=[0,0,0],active=null,returning=null,cool=0,i=0;
 const count=Math.ceil(N*120),dt=t.total/count/mean,normal=(f,k)=>{const [a,b]=FACES[k%6];return f.cubies[Math.floor(k/6)].b[a].map(x=>x*b);},world=(f,k,q)=>qrotate(q,normal(f,k)),eye=qrotate(m24Inv(view),[0,0,1]),quality=z=>smooth(clamp((z-.12)/.48,0,1));
 const directions=[];for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1])if(x||y||z){const l=Math.hypot(x,y,z);directions.push(qrotate(m24Inv(view),[x/l,y/l,z/l]));}
 function observe(f,x){
  for(const k of outer){const z=dot3(world(f,k,state.q),eye),d=z>.32?(seenTime.get(k)||0)+dt:0;seenTime.set(k,d);
   if(d>=.055||z>.70){const color=f.cubies[Math.floor(k/6)].colors[k%6];if(color!=="#202124")memory.set(k,{color,i,time:x});if(active&&active.keys.has(k)&&d>=.055)active.seen.add(k);}
  }
 }
 function close(x,reason){if(!active)return;active.end=x;active.arrive=x;active.hold=x;active.observed=active.seen.size;active.identified=reason==="information acquired";active.angle=active.peak;active.stopReason=reason;decisions.push({i,reason,angle:active.peak});const anchor=active.anchor,duration=(x-active.start)/mean;
  // Only short, successful peeks request a release back toward the prior
  // grip. All other stops preserve the acquired orientation.
  if(reason==="information acquired"&&active.peak<29&&active.peak>5&&duration<.65)returning={anchor,start:x};
  for(const k of active.keys.keys())if(!active.seen.has(k))retry.set(k,x+mean*.85);
  delete active.keys;delete active.seen;delete active.anchor;active=null;desired=[0,0,0];cool=x+mean*.23;
 }
 function decide(f,x){
  if(t.moves[i].whole||checks&&!checks.has(i)||x>=t.total-mean*.18){close(x,"motion ended");returning=null;desired=[0,0,0];return;}
  if(active){active.peak=Math.max(active.peak,angularDistance(active.anchor,state.q));let seen=0,total=0;for(const [k,w] of active.keys){total+=w;if(active.seen.has(k))seen+=w;}if(seen>=total*.56&&active.seen.size){close(x,"information acquired");}else if((x-active.start)/mean>.65||active.peak>34)close(x,"inspection limit");}
  if(returning){const e=m24Log(mul(returning.anchor,m24Inv(state.q)));if(Math.hypot(...e)<rad(2)||(x-returning.start)/mean>.40){returning=null;desired=[0,0,0];}else desired=m28Limit(e.map(v=>v*10),rad(120));}
  if(!active&&x<cool)return;
  const keys=new Map(taskCandidates(t,i,memory,colors,kind).keys);
  for(const k of outer){const id=Math.floor(k/6),m=memory.get(k),age=m?(x-m.time)/mean:Infinity;let relevant=0;for(let j=i;j<Math.min(N,i+2);j++)if(!t.moves[j].whole&&t.moves[j].selected(t.frames[j][id].p))relevant+=j===i?1:.6;const w=relevant*(m?clamp((age-.8)*.40,0,.50):.75);if(w>.15)keys.set(k,(keys.get(k)||0)+w);}
  for(const k of keys.keys())if((retry.get(k)||0)>x)keys.delete(k);
  if(active)for(const [k,w] of active.keys)if(!active.seen.has(k))keys.set(k,Math.max(keys.get(k)||0,w));
  if(!keys.size){if(active)close(x,"visibility no longer improves");if(!returning)desired=[0,0,0];return;}
  const horizon=Math.min(t.total,x+mean*(lookAhead?.48:.26)),frames=[f,flowFrameAt(t,track,(x+horizon)/2),flowFrameAt(t,track,horizon)],slots=[...keys].map(([k,w])=>({k,w,n:frames.map(a=>world(a,k,state.q))}));
  const base=slots.map(s=>Math.max(...s.n.map(v=>quality(dot3(v,eye)))));let best=null;
  for(const axis of directions){
   const d=m24Exp(axis.map(v=>v*rad(22))),q=mul(d,state.q);if(angularDistance(HOME_Q,q)>62||qrotate(view,qrotate(q,[0,1,0]))[2]<.14)continue;
   let gain=0,loss=0;const needed=new Map();slots.forEach((s,j)=>{const z=Math.max(...s.n.map(v=>quality(dot3(qrotate(d,v),eye)))),delta=z-base[j];if(delta>0&&base[j]<.70){gain+=s.w*delta;if(delta>.20&&z>.48)needed.set(s.k,s.w);}else if(delta<0)loss-=s.w*delta;});
   const drift=angularDistance(HOME_Q,q)-angularDistance(HOME_Q,state.q),grip=support?.normals?.length?m26GripCost(support,state.q,q,view,t.n):0;
   const score=gain-.40*loss-.014*Math.max(0,drift)-.45*grip-.15;
   if(needed.size&&(!best||score>best.score))best={axis,score,needed};
  }
  if(!best||best.score<(active?.12:.42)){if(active)close(x,"visibility no longer improves");if(!returning)desired=[0,0,0];return;}
  if(!active&&returning&&best.score<1.15)return;
  if(!active){returning=null;active={i,start:x,arrive:x,hold:x,end:t.total,q:state.q,angle:0,peak:0,anchor:state.q,overlap:!!f.active?.length,observed:0,identified:false,expected:best.needed.size,keys:best.needed,seen:new Set(),axis:best.axis};events.push(active);decisions.push({i,reason:"start information-driven motion",angle:0});}
  else if(dot3(active.axis,best.axis)<.35){decisions.push({i,reason:"redirect during inspection",angle:active.peak});active.axis=best.axis;}
  desired=best.axis.map(v=>v*rad(clamp(48+best.score*38,60,150)));
 }
 for(let j=0;j<count;j++){
  const x=j*t.total/count;while(i<N-1&&t.times[i+1]<=x)i++;
  const f=flowFrameAt(t,track,x);observe(f,x);
  if(j%8===0){const prior=support;support=m26Support(t,track,f,x,mean,state,state.q,view,outer,prior,active);if(!prior||support.keys.join(",")!==prior.keys.join(","))supports.push({time:x,keys:support.keys,local:support.local,held:support.held});}
  if(j%6===0)decide(f,x);
  if(active)active.peak=Math.max(active.peak,angularDistance(active.anchor,state.q));
  const next=m28Velocity(state,desired,dt),shift=m26Shift(state,next,view,t.n,dt,pivot,offset,support||{local:[0,0,0]});pivot=shift.pivot;offset=shift.offset;state=next;ts.push((j+1)*t.total/count);qs.push(state.q);ws.push(state.w);ps.push(offset);modes.push(active?"inspect":returning?"recover":Math.hypot(...state.w)>rad(2)?"brake":"idle");
 }
 close(t.total,"algorithm ended");
 return {events,decisions,taskEvents:true,stepTimes:t.times,total:t.total,endPose:state.q,bodyTrace:{ts,qs,ws,ps,supports,modes}};
}
function m28StateAt(trace,t){if(!trace?.modes)return null;let lo=0,hi=trace.ts.length;while(lo+1<hi){const m=(lo+hi)>>1;if(trace.ts[m]<=t)lo=m;else hi=m;}return {mode:trace.modes[lo],speed:Math.hypot(...trace.ws[lo])*180/Math.PI};}

function bodyPlan(t,track,{enabled=true,lookAhead=true,style="velocity",...options}={}){
 if(!enabled)return {events:[],decisions:[],taskEvents:true,stepTimes:t.times,total:t.total,endPose:HOME_Q,bodyEngine:"off"};
 if(style==="legacy")return {...(lookAhead?planTaskInspection(t,track,options):planContinuousSearch(t,options)),bodyEngine:"legacy"};
 // Look-ahead changes the prediction horizon only; never silently select a different engine.
 const p=style==="velocity"?m28BodyPlan(t,track,{...options,lookAhead}):m24BodyPlan(t,track,{...options,lookAhead,adaptive:style!=="target",video:style==="video"||style==="support",supportMotion:style==="support"});
 return {...p,bodyEngine:style,bodyHorizon:lookAhead?"long":"short",bodyMaxAngle:p.bodyTrace.qs.reduce((v,q)=>Math.max(v,angularDistance(HOME_Q,q)),0)};
}
function continuousSearchFrameAt(timeline,plan,time,strength=1){
  const t=clamp(time,0,plan.total),frame=frameAt(timeline,t);
  const task=plan.taskEvents?plan.events.find(e=>t>=e.start&&t<e.end):null;
  if(plan.bodyTrace){const q=m24At(plan.bodyTrace,t);return {frame,pose:slerp(HOME_Q,q,Math.max(0,strength)),position:m25Position(plan.bodyTrace,t).map(x=>x*Math.max(0,strength)),event:task||null};}
  if(plan.taskEvents){const q=taskPoseAt(task,t);return {frame,pose:slerp(HOME_Q,q,Math.max(0,strength)),event:task||null};}
  const seg=plan.segments[frame.i];
  const pose=seg?transitionAt(seg.from,seg.to,(t-seg.start)/(seg.end-seg.start)):plan.endPose;
  // Strength is a display-only comparison adjustment; perception always
  // uses the nominal planned pose.
  const q=strength<=1?slerp(HOME_Q,pose,clamp(strength,0,1)):slerp(HOME_Q,pose,strength);
  return {frame,pose:q,event:seg?.event||null};
}


export { m24Inv, m24Log, m24Exp, m24Step, m25Shift, m25Position, m26Support, m26GripCost, m26Shift, m26SupportAt, m24BodyPlan, m24At, m28Limit, m28Velocity, m28BodyPlan, m28StateAt, bodyPlan, continuousSearchFrameAt };
