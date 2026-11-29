// Mechanical Lab M2.9 · cube-core
import { rad, clamp, smooth, rotate, FACES, unit, qpose, dot3, cross3, HOME_Q, axes, add, scale } from "./math.mjs";

function solved(n) {
  const c=[],edge=n-1;
  for(let x=-edge;x<=edge;x+=2)for(let y=-edge;y<=edge;y+=2)for(let z=-edge;z<=edge;z+=2){
    const p=[x,y,z];
    if(!p.some(v=>Math.abs(v)===edge))continue;
    c.push({p,b:[unit(0,1),unit(1,1),unit(2,1)],
      colors:FACES.map(([a,s,color])=>p[a]===s*edge?color:"#202124")});
  }
  return c;
}
function parseAlg(text,n){
  return text.trim().split(/\s+/).filter(Boolean).map(token=>{
    const m=token.match(/^(\d+)?([RLUDFBrludfbxyzMES])(w)?(2'?|')?$/);
    if(!m)throw Error("Unsupported move: "+token);
    const [,prefix,letter,w,suffix]=m, f=letter.toUpperCase();
    const whole="xyz".includes(letter), slice="MES".includes(letter);
    const lower="rludfb".includes(letter);
    if((whole||slice)&&(prefix||w))throw Error("Invalid move: "+token);
    const axis=({R:0,L:0,U:1,D:1,F:2,B:2,X:0,Y:1,Z:2,M:0,E:1,S:2})[f];
    const side="LDBME".includes(f)?-1:1;
    const width=prefix?Number(prefix):w||lower?2:1;
    if(!whole&&!slice&&(width<1||width>n))throw Error("Invalid layer: "+token);
    if(slice&&n%2===0)throw Error("Use explicit inner-layer notation on even cubes: "+token);
    const selected=p=>whole|| (slice?p[axis]===0:(w||lower)?side*p[axis]>=n-1-2*(width-1):side*p[axis]===n-1-2*(width-1));
    const amount=suffix?.startsWith("2")?2:1;
    return {token,axis,side,whole,slice,width,amount,face:f,selected,
      angle:-side*amount*Math.PI/2*(suffix?.endsWith("'")?-1:1)};
  });
}
function apply(cubies,move){
  const r=v=>rotate(v,move.axis,move.angle).map(Math.round);
  return cubies.map(c=>move.selected(c.p)?{...c,p:r(c.p),b:c.b.map(r)}:c);
}
// Hand-annotated estimates from a 30-fps, 115-frame reference clip.
// These are approximate move boundaries, not measured angular trajectories.
const referenceBoundaries=[26.5,29.5,32.5,34.5,36.5,38.5,40.5,42.5,44.5,46.5,48.5,50.5,53.5,55.5,57.5,59.5,61.5,63.5,65.5,67.5,69.5,71.5,73.5,75.5,77];
const referenceAlg=Array(6).fill("R U R' U'").join(" ");
const referenceSpan=referenceBoundaries.at(-1)-referenceBoundaries[0];
const referenceTPS=24*30/referenceSpan;
function applyReferenceTiming(t){
  if(t.n!==3||t.moves.map(m=>m.token).join(" ")!==referenceAlg)throw Error("영상 타이밍은 3×3 R U R' U' 6회에만 사용할 수 있습니다.");
  const times=referenceBoundaries.map(x=>(x-referenceBoundaries[0])*24/referenceSpan);
  return {...t,times,total:times.at(-1),reference:true};
}

// The only measured cadence is the user's reference sequence. Other patterns
// below are initial heuristic profiles, not claims about human measurements.
// Relative weights preserve the chosen average playback speed.
function rhythmGroups(moves){
  const groups=[],tokens=moves.map(m=>m.token);
  const templates=[
    {name:"T-perm",alg:"R U R' U' R' F R2 U' R' U' R U R' F'",w:[1.08,.84,.96,.88,1.10,1.18,1.38,.83,.98,.85,.98,.84,.98,1.18]},
    {name:"Sune",alg:"R U R' U R U2 R'",w:[1.04,.84,.98,.85,1.00,1.35,1.02]},
    {name:"Sexy move",alg:"R U R' U'",w:[1.08,.91,.98,.93]},
    {name:"Left trigger",alg:"L' U' L U",w:[1.08,.91,.98,.93]},
    {name:"Sledge",alg:"R' F R F'",w:[1.02,1.14,.93,1.10]},
    {name:"Hedge",alg:"F R' F' R",w:[1.13,.98,1.10,.96]},
    {name:"F2L right insert",alg:"U R U' R'",w:[.88,1.04,.88,1.04]},
    {name:"F2L left insert",alg:"U' L' U L",w:[.88,1.04,.88,1.04]},
    {name:"F2L right trigger",alg:"R U' R'",w:[1.04,.87,1.02]},
    {name:"F2L left trigger",alg:"L' U L",w:[1.04,.87,1.02]}
  ].map(p=>({...p,t:p.alg.split(" ")})).sort((a,b)=>b.t.length-a.t.length);
  const match=(i,p)=>p.t.every((x,j)=>tokens[i+j]===x);
  for(let i=0;i<moves.length;){
    const p=templates.find(p=>match(i,p));
    if(p){groups.push({first:i,last:i+p.t.length-1,name:p.name,weights:p.w.slice(),source:"heuristic"});i+=p.t.length;continue;}
    const m=moves[i],wide=m.width>1&&!m.slice&&!m.whole&&(/w|^[rludfb]/.test(m.token));
    if(wide){
      let j=i+1;
      while(j<moves.length&&j<i+4&&!moves[j].whole&&!moves[j].slice&&moves[j].axis!==moves[j-1].axis&&
        (moves[j].width===1||/w|^[rludfb]/.test(moves[j].token)))j++;
      groups.push({first:i,last:j-1,name:"Wide / outer connection",weights:moves.slice(i,j).map(x=>(x.width>1?1.22:1)*(x.amount===2?1.48:1)),source:"heuristic"});i=j;continue;
    }
    const w=(m.whole?1.48:m.slice||m.width>1?1.25:"UD".includes(m.face)?.86:"FB".includes(m.face)?1.15:1)*(m.amount===2?1.48:1);
    groups.push({first:i,last:i,name:m.whole?"Whole rotation":m.slice||m.width>1?"Inner / slice":"Single",weights:[w],source:"heuristic"});i++;
  }
  return groups;
}
function applyRhythmTiming(t){
  if(t.reference)return t;
  const groups=rhythmGroups(t.moves),weights=[];
  for(const g of groups){
    for(let j=0;j<g.weights.length;j++){
      let w=g.weights[j];
      // Anticipation/hand-off varies with the next move, not every token.
      const k=g.first+j,a=t.moves[k],b=t.moves[k+1];
      if(b&&a.axis===b.axis&&Math.sign(a.angle)!==Math.sign(b.angle))w*=1.10;
      if(j===g.weights.length-1&&g.weights.length>1&&b){
        const next=groups.find(x=>x.first===k+1);
        if(next?.name!==g.name)w*=1.09;
      }
      weights.push(w);
    }
  }
  const sum=weights.reduce((s,x)=>s+x,0),factor=sum?t.moves.length/sum:1,times=[0];
  for(const w of weights)times.push(times.at(-1)+w*factor);
  return {...t,times,total:times.at(-1),rhythm:groups};
}

function buildTimeline(n,setup,alg){
  let c=solved(n);
  for(const m of parseAlg(setup,n))c=apply(c,m);
  const moves=parseAlg(alg,n), frames=[c], times=[0];
  for(const m of moves){
    c=apply(c,m);frames.push(c);
    times.push(times.at(-1)+(m.whole?1.25:m.amount===2?1.48:1));
  }
  return {n,moves,frames,times,total:times.at(-1)};
}
// Hypothesized ergonomic grip states, not measured motion capture.
// Angles are pitch/yaw/roll relative to the user's camera.
const GRIPS=[
  {name:"home",pose:[0,0,0]},
  {name:"right access",pose:[-3,-12,-6]},
  {name:"left access",pose:[-3,12,6]},
  {name:"front access",pose:[-13,0,0]},
  {name:"lower access",pose:[15,0,0]},
  {name:"back access",pose:[-7,27,5]}
];
function cost(m,g){
  if(m.whole)return g===0?0:0.3;
  const face=m.face;
  if(face==="R"||face==="L"||face==="U")return g===0?0:g===1&&face==="R"||g===2&&face==="L"?0.08:0.7;
  if(face==="F"||face==="S")return g===3?0:g===0?1.05:1.2;
  if(face==="D"||face==="E")return g===4?0:g===0?1.25:1.3;
  if(face==="B")return g===5?0:g===0?1.9:1.7;
  return g===0?0:0.6;
}
function planGrip(moves){
  let scores=GRIPS.map((_,i)=>i===0?0:1.35), back=[];
  for(const m of moves){
    const prev=scores, row=[];
    scores=GRIPS.map((_,j)=>{
      let best=Infinity,idx=0;
      prev.forEach((v,i)=>{
        const z=v+(i===j?0:1.25)+cost(m,j);
        if(z<best){best=z;idx=i;}
      });row[j]=idx;return best;
    });back.push(row);
  }
  let best=scores.map((v,i)=>v+(i===0?0:0.4)), k=best.indexOf(Math.min(...best)), out=[];
  for(let i=moves.length-1;i>=0;i--){out.unshift(k);k=back[i][k];}
  return out;
}
// Unit quaternion [w,x,y,z]. Interpolate visual pose only.
// A grip change spans a short window around the move boundary.
// Keep a stable grip through ordinary finger flicks; only explicit whole
// rotations receive an extra small multi-axis wrist arc.
// Timing and angles are hypotheses, not motion-capture measurements.
function buildPoseTrack(timeline){
  const {moves,times,total}=timeline,grip=planGrip(moves);
  const keys=[{t:0,p:[0,0,0]}], accents=[];
  const push=(t,p)=>{
    t=clamp(t,0,total);
    const last=keys.at(-1);
    if(t<=last.t+1e-8)return;
    keys.push({t,p:p.slice()});
  };
  let current=0;
  for(let i=0;i<moves.length;i++){
    const m=moves[i],start=times[i],end=times[i+1],span=end-start;
    const next=grip[i];
    if(next!==current){
      // Anticipate a change during the tail of the previous move.
      const lead=i?Math.min(.42,(times[i]-times[i-1])*.32):0;
      push(start-lead,GRIPS[current].pose);
      push(start+span*.28,GRIPS[next].pose);
      current=next;
    }
    if(m.whole){
      const sign=Math.sign(m.angle);
      // Orthogonal wrist tilt, not an extra logical x/y/z turn.
      const p=m.axis===0?[0,sign*5,-sign*4]:
        m.axis===1?[sign*6,0,sign*3]:[sign*4,-sign*5,0];
      accents.push({start:Math.max(0,start-.16),end:Math.min(total,end+.18),p});
    }
  }
  // Preserve the ending grip; don't spring back to home after every sequence.
  push(total,GRIPS[current].pose);
  return {keys,grip,accents};
}
// Component-wise monotone cubic Hermite on small local pose offsets.
// This yields continuous velocity at keyframes without overshooting a
// chosen grip. Convert to a unit quaternion for rendering. Full x/y/z
// rotations remain on the separate logical rotation timeline.
function tangent(keys,i,axis){
  if(i===0||i===keys.length-1)return 0;
  const a=keys[i-1],b=keys[i],c=keys[i+1];
  const h0=b.t-a.t,h1=c.t-b.t;
  const d0=(b.p[axis]-a.p[axis])/h0,d1=(c.p[axis]-b.p[axis])/h1;
  if(d0*d1<=0)return 0;
  const w0=2*h1+h0,w1=h1+2*h0;
  return (w0+w1)/(w0/d0+w1/d1);
}
function poseAnglesAt(track,t){
  const keys=track.keys;
  let j=1;while(j<keys.length&&keys[j].t<t)j++;
  let p;
  if(j>=keys.length)p=keys.at(-1).p.slice();
  else{
    const a=keys[j-1],b=keys[j],h=b.t-a.t,u=clamp((t-a.t)/h,0,1);
    const u2=u*u,u3=u2*u;
    p=a.p.map((v,k)=>(2*u3-3*u2+1)*v+(u3-2*u2+u)*h*tangent(keys,j-1,k)+(-2*u3+3*u2)*b.p[k]+(u3-u2)*h*tangent(keys,j,k));
  }
  for(const a of track.accents||[]){
    if(t<=a.start||t>=a.end)continue;
    const u=(t-a.start)/(a.end-a.start);
    const envelope=Math.sin(Math.PI*u)**2; // zero velocity at entry/exit
    p=p.map((v,k)=>v+a.p[k]*envelope);
  }
  return p;
}
function poseAt(track,t,strength=1){
  return qpose(poseAnglesAt(track,t).map(v=>v*strength));
}

// Render-only flow track: exact cubie states are never modified.
// Selection for each turn comes from its discrete input state; visual
// transforms compose in notation order, even when their time windows overlap.
function cutLimit(a,b,n,allowDouble=false){
  if(!a||!b||a.whole||b.whole||a.slice||b.slice||a.axis===b.axis||(!allowDouble&&(a.amount!==1||b.amount!==1)))return 0;
  // A numbered inner layer (2R) is not an outer or wide move.
  const inner=m=>m.width>1&&!/w|^[rludfb]/.test(m.token);
  if(inner(a)||inner(b))return 0;
  const wide=a.width>1||b.width>1;
  return wide?(n<=4?5:3):(n<=3?10:n===4?7:5);
}
function overshootDegrees(m,n){
  if(m.whole||m.slice||m.amount!==1)return 0;
  if(m.width>1&&!/w|^[rludfb]/.test(m.token))return 0;
  return m.width>1?0.65:n<=3?2.2:n===4?1.3:.8;
}
function hermite01(a,b,ma,mb,u,h){
  const u2=u*u,u3=u2*u;
  return (2*u3-3*u2+1)*a+(u3-2*u2+u)*h*ma+(-2*u3+3*u2)*b+(u3-u2)*h*mb;
}
function turnFlowProgress(u,overshoot){
  u=clamp(u,0,1);
  // Fast finger-flick, gentle capture, small elastic-looking return.
  if(u<=.66)return hermite01(0,.83,0,1.05,u/.66,.66);
  if(u<=.86)return hermite01(.83,1+overshoot,1.05,0,(u-.66)/.20,.20);
  return hermite01(1+overshoot,1,0,0,(u-.86)/.14,.14);
}
function buildLegacyFlowTrack(timeline){
  const {moves,times,n}=timeline;
  const turns=moves.map((m,i)=>({i,move:m,start:times[i],end:times[i+1],over:overshootDegrees(m,n)/90}));
  const cuts=[];
  for(let i=1;i<turns.length;i++){
    const a=turns[i-1],b=turns[i],limit=cutLimit(a.move,b.move,n);
    if(!limit)continue;
    const boundary=times[i],span=Math.min(times[i]-times[i-1],times[i+1]-times[i]);
    // Allow the previous layer to settle a little after the logical boundary.
    a.end=boundary+span*.055;
    const threshold=1-limit/90;
    let lo=0,hi=.86;
    for(let j=0;j<30;j++){const mid=(lo+hi)/2;if(turnFlowProgress(mid,a.over)<threshold)lo=mid;else hi=mid;}
    b.start=Math.max(boundary-span*.22,a.start+hi*(a.end-a.start));
    if(b.start>=boundary){a.end=boundary;b.start=boundary;continue;}
    cuts.push({i,start:b.start,end:a.end,limit,previous:a.move.token,next:b.move.token});
  }
  return {turns,cuts,total:timeline.total};
}
// Velocity-integrated curve: short acceleration, sustained speed, smooth
// deceleration. Cosine ramps keep angular velocity continuous; no stop,
// reversal or magnetic bounce is inserted into every intermediate turn.
function fluidProgress(u,a=.14,d=.26){
  u=clamp(u,0,1);
  const v=1/(1-(a+d)/2);
  if(u<a)return v*.5*(u-a/Math.PI*Math.sin(Math.PI*u/a));
  if(u<=1-d)return v*(u-a/2);
  const x=1-u;
  return 1-v*.5*(x-d/Math.PI*Math.sin(Math.PI*x/d));
}
function buildBaseFlowTrack(timeline,profile="fluid",allowDouble=false){
  if(profile==="legacy")return buildLegacyFlowTrack(timeline);
  const {moves,times,n}=timeline;
  const turns=moves.map((move,i)=>({i,move,start:times[i],end:times[i+1],fluid:true,a:.14,d:.26,over:0}));
  const cuts=[];
  for(let i=1;i<turns.length;i++){
    const a=turns[i-1],b=turns[i],limit=cutLimit(a.move,b.move,n,allowDouble);
    if(!limit)continue;
    const boundary=times[i],span=Math.min(times[i]-times[i-1],times[i+1]-times[i]);
    // Decelerate the previous move while the next is already accelerating.
    // Longer hand-off than v0.7, within the same angular safety threshold.
    a.end=boundary+span*.11;a.d=.40;b.a=.085;
    let lo=0,hi=1;
    for(let j=0;j<36;j++){const mid=(lo+hi)/2;if(fluidProgress(mid,a.a,a.d)<1-limit/(90*a.move.amount))lo=mid;else hi=mid;}
    b.start=Math.max(boundary-span*.30,a.start+hi*(a.end-a.start));
    if(b.start>=boundary){a.end=boundary;a.d=.26;b.start=boundary;b.a=.14;continue;}
    cuts.push({i,start:b.start,end:a.end,limit,previous:a.move.token,next:b.move.token});
  }
  // No repeated overshoot on intermediate moves; settle at the end only.
  return {turns,cuts,total:timeline.total};
}
// Direct angular handoff. Both layers share a distance parameter. The
// next layer takes over angular travel gradually, without a per-move bounce.
function handoffIntegral(u){
  u=clamp(u,0,1);const r=.16,v=.5/(1-r);
  if(u<r)return v*u*u/(2*r);
  if(u<=1-r)return v*(u-r/2);
  const d=1-u;
  return .5-d+v*d*d/(2*r);
}
// Integral of a monotonic rate increasing from 0 to 1, with symmetry.
function handoffNext(u){
  u=clamp(u,0,1);const r=.16;
  if(u<r)return .5*u*u/(2*r);
  if(u<=1-r)return .5*(u-r/2);
  const d=1-u;
  return .5-d+.5*d*d/(2*r);
}
function buildHandoffBase(timeline){
  const {moves,times,n}=timeline,arc=[0];
  for(const m of moves)arc.push(arc.at(-1)+Math.abs(m.angle)*180/Math.PI);
  const angleAt=t=>lookup(times,arc,t),timeAt=s=>lookup(arc,times,s);
  const turns=moves.map((move,i)=>({i,move,start:times[i],end:times[i+1],handoff:true,arcStart:arc[i],arcEnd:arc[i+1],angleAt}));
  const cuts=[];
  for(let i=1;i<turns.length;i++){
    const a=turns[i-1],b=turns[i],old=cutLimit(a.move,b.move,n,true);
    if(!old)continue;
    const wide=a.move.width>1||b.move.width>1;
    const limit=wide?(n<=4?8:5):(n<=3?20:n===4?12:8);
    const mid=arc[i],start=timeAt(mid-limit),end=timeAt(mid+limit);
    a.end=end;b.start=start;a.outCut={mid,limit};b.inCut={mid,limit};
    cuts.push({i,start,end,limit,previous:a.move.token,next:b.move.token});
  }
  return {turns,cuts,total:timeline.total};
}

// Finger-flick timing: a short acceleration/capture, a long constant-speed
// drive, and true simultaneous turns during permitted handoffs. Unlike v2.0
// we do not force the sum of both layer velocities to remain constant.
function buildFlickTrack(timeline,adaptive=false){
  const {moves,times,n}=timeline;
  const turns=moves.map((move,i)=>({i,move,start:times[i],end:times[i+1],flick:true}));
  const cuts=[];
  for(let i=1;i<turns.length;i++){
    const a=turns[i-1],b=turns[i],base=cutLimit(a.move,b.move,n,true);
    if(!base)continue;
    const wide=a.move.width>1||b.move.width>1;
    const limit=wide?(n<=4?8:5):(n<=3?20:n===4?12:8);
    // Limit overlap by the faster of the two nominal angular rates.
    const span=Math.min(times[i]-times[i-1],times[i+1]-times[i]);
    const vmax=Math.max(Math.abs(a.move.angle)*180/Math.PI/(times[i]-times[i-1]),Math.abs(b.move.angle)*180/Math.PI/(times[i+1]-times[i]));
    const g=adaptive?timeline.rhythm?.find(g=>g.first<=i-1&&g.last>=i):null;
    const overlap=Math.min(span*(adaptive?(g?.name==="Wide / outer connection"?.21:g?.name==="Sexy move"||g?.name==="Left trigger"?.31:g?.name==="T-perm"||g?.name==="Sune"?.27:g?.name?.includes("F2L")?.27:.20):.24),limit/vmax*.94);
    a.end=times[i]+overlap*.28;b.start=times[i]-overlap*.72;
    cuts.push({i,start:b.start,end:a.end,limit,previous:a.move.token,next:b.move.token});
  }
  for(const t of turns){
    const duration=t.end-t.start;
    // About 4 degrees of final capture at nominal speed, rather than 20.
    // Shorter on an outgoing handoff, a little longer at a genuine stop.
    const incoming=cuts.some(c=>c.i===t.i),outgoing=cuts.some(c=>c.i===t.i+1);
    t.a=Math.min(.13,(incoming?.047:.075)/duration);
    t.d=Math.min(.13,(outgoing?.032:.065)/duration);
  }
  return {turns,cuts,total:timeline.total,profile:adaptive?"rhythm":"flick"};
}


function flowAngle(turn,t){
  if(turn.physical)return lookup(turn.ts,turn.angles,t);
  if(turn.flick)return turn.move.angle*fluidProgress((t-turn.start)/(turn.end-turn.start),turn.a,turn.d);
  if(turn.handoff){
    const s=turn.angleAt(t),length=turn.arcEnd-turn.arcStart;
    let x=clamp(s-turn.arcStart,0,length);
    if(turn.inCut&&s<turn.inCut.mid+turn.inCut.limit){
      const {mid,limit}=turn.inCut,u=clamp((s-mid+limit)/(2*limit),0,1);
      x=2*limit*handoffNext(u);
    }
    if(turn.outCut&&s>turn.outCut.mid-turn.outCut.limit){
      const {mid,limit}=turn.outCut,u=clamp((s-mid+limit)/(2*limit),0,1);
      x=length-limit+2*limit*(u-handoffNext(u));
    }
    return Math.sign(turn.move.angle)*rad(clamp(x,0,length));
  }
  const u=(t-turn.start)/(turn.end-turn.start);
  let progress=turn.fluid?fluidProgress(u,turn.a,turn.d):turnFlowProgress(u,turn.over);
  if(turn.capture){const c=turn.capture,v=clamp((t-c.start)/(c.end-c.start),0,1);progress+=(1-progress)*c.gain*smooth(v);}
  return turn.move.angle*progress;
}

// Shared chain clock. Reparameterize the complete angular travel of a
// compatible run, rather than selecting a new easing curve for every move.
// This preserves the exact existing layer path and cut limits.
function chainProgress(u,ramp){
  return fluidProgress(u,ramp,ramp);
}
function lookup(xs,ys,x){
  if(x<=xs[0])return ys[0];
  if(x>=xs.at(-1))return ys.at(-1);
  let lo=0,hi=xs.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(xs[m]<x)lo=m;else hi=m;}
  const d=xs[hi]-xs[lo];
  return d>1e-12?ys[lo]+(ys[hi]-ys[lo])*(x-xs[lo])/d:ys[hi];
}
function buildFlowTrack(timeline,profile="rhythm"){
  if(profile==="rhythm")return buildFlickTrack(timeline,!timeline.reference);
  if(profile==="flick")return buildFlickTrack(timeline);
  const track=profile==="handoff"?buildHandoffBase(timeline):buildBaseFlowTrack(timeline,profile==="legacy"?"legacy":"fluid",["natural","contact"].includes(profile));
  if(!["chain","natural","contact","handoff"].includes(profile)||!track.turns.length)return track;
  if(profile==="contact")for(const c of track.cuts){const a=track.turns[c.i-1];a.capture={start:c.start,end:c.end,gain:timeline.n<=3?.38:timeline.n===4?.27:.20};}
  const {turns,cuts}=track,{times}=timeline;
  const joins=new Set(cuts.map(c=>c.i));
  // Consecutive same-layer turns in the same direction may carry momentum
  // through the boundary without requiring a perpendicular cut.
  for(let i=1;i<turns.length;i++){
    const a=turns[i-1].move,b=turns[i].move;
    if(a.axis===b.axis&&a.side===b.side&&a.width===b.width&&a.whole===b.whole&&a.slice===b.slice&&
       Math.sign(a.angle)===Math.sign(b.angle)&&
       timeline.frames[i].every(c=>a.selected(c.p)===b.selected(c.p)))joins.add(i);
  }
  const runs=[];
  for(let first=0;first<turns.length;){
    let last=first;
    while(last+1<turns.length&&joins.has(last+1))last++;
    const start=times[first],end=times[last+1],span=end-start;
    // Use each turn's exact path to integrate accumulated angular travel.
    const count=Math.max(128,Math.ceil(span*192)),ts=[],arc=[];
    let done=0,k=first;
    for(let j=0;j<=count;j++){
      const t=start+span*j/count;
      while(k<=last&&turns[k].end<=t){done+=Math.abs(turns[k].move.angle);k++;}
      let s=done;
      for(let p=k;p<=last&&turns[p].start<t;p++)s+=Math.abs(flowAngle(turns[p],t));
      ts.push(t);arc.push(s);
    }
    const total=arc.at(-1);
    // Single turns retain their ordinary feel. Multi-turn runs have a
    // single start/end speed ramp, not one ramp per notation token.
    runs.push({first,last,start,end,span,ts,arc,total,ramp:Math.min(.2,.16/span)});
    first=last+1;
  }
  return {...track,runs,profile};
}
function chainRun(track,t){
  if(!track.runs)return null;
  let lo=0,hi=track.runs.length-1;
  while(lo<hi){const m=(lo+hi)>>1;if(t>=track.runs[m].end)lo=m+1;else hi=m;}
  return track.runs[lo];
}
function chainClock(track,t){
  const r=chainRun(track,t);
  if(!r||(r.first===r.last&&track.profile!=="handoff")||t<=r.start||t>=r.end)return t;
  const x=(t-r.start)/r.span;
  return lookup(r.arc,r.ts,r.total*chainProgress(x,r.ramp));
}
function chainDisplayTime(track,t){
  const r=chainRun(track,t);
  if(!r||(r.first===r.last&&track.profile!=="handoff")||t<=r.start||t>=r.end)return t;
  const fraction=lookup(r.ts,r.arc,t)/r.total;
  let lo=0,hi=1;
  for(let i=0;i<32;i++){const m=(lo+hi)/2;if(chainProgress(m,r.ramp)<fraction)lo=m;else hi=m;}
  return r.start+(lo+hi)*.5*r.span;
}

// Small filtered grip reaction to layer angular velocity. No extra cube
// rotations, no changes to the layer trajectory, no random shake.
// The gains and time constants are visual hypotheses, not motion capture.
function buildReactionTrack(timeline,track){
  const total=timeline.total,count=Math.max(1,Math.ceil(total*48)),dt=total/count;
  const ts=[0],angles=[[0,0,0]],a=[0,0,0],b=[0,0,0];let first=0;
  if(!total)return {ts,angles,total};
  const f=1-Math.exp(-dt/.19),g=1-Math.exp(-dt/.14);
  for(let j=1;j<=count;j++){
    const t=j*dt,eps=.003,lo=Math.max(0,t-eps),hi=Math.min(total,t+eps);
    const l=chainClock(track,lo),h=chainClock(track,hi);
    while(first<track.turns.length&&track.turns[first].end<l)first++;
    const drive=[0,0,0];
    for(let k=first;k<track.turns.length&&track.turns[k].start<=h;k++){
      const turn=track.turns[k],m=turn.move;
      if(m.whole)continue;
      const v=(flowAngle(turn,h)-flowAngle(turn,l))/(hi-lo)*180/Math.PI;
      const gain=m.slice||m.width>1?.85:1.10;
      drive[m.axis]-=clamp(v/90,-1.5,1.5)*gain;
    }
    for(let k=0;k<3;k++){a[k]+=f*(drive[k]-a[k]);b[k]+=g*(a[k]-b[k]);}
    const fade=smooth(clamp(t/.20,0,1))*smooth(clamp((total-t)/.26,0,1));
    const norm=Math.hypot(...b),scale=norm>1.8?1.8/norm:1;
    ts.push(t);angles.push(b.map(x=>x*scale*fade));
  }
  return {ts,angles,total};
}
function reactionAt(track,t){
  if(!track||!track.total||t<=0||t>=track.total)return HOME_Q;
  let lo=0,hi=track.ts.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(track.ts[m]<=t)lo=m;else hi=m;}
  const u=(t-track.ts[lo])/(track.ts[hi]-track.ts[lo]);
  return qpose(track.angles[lo].map((x,k)=>x+(track.angles[hi][k]-x)*u));
}

function flowFrameAt(timeline,track,t){
  t=clamp(t,0,timeline.total);
  const logical=frameAt(timeline,t);
  // At most two active turns; their selected piece IDs are stable across
  // all snapshots. Begin from the exact frame preceding the earliest turn.
  let i=logical.i;
  if(i>0&&track.turns[i-1].end>t)i--;
  const active=[];
  for(let k=i;k<track.turns.length&&track.turns[k].start<=t;k++){
    const turn=track.turns[k];
    if(t<turn.end)active.push({i:k,move:turn.move,angle:flowAngle(turn,t)});
  }
  if(!active.length){if(track.liveContact&&track.turns.length&&t>=track.turns.at(-1).end)return {...logical,i:timeline.moves.length,cubies:timeline.frames.at(-1),move:null,angle:0,flow:true,active:[]};return {...logical,move:null,angle:0,flow:true,active:[]};}
  const base=timeline.frames[active[0].i];
  const cubies=base.map((c,id)=>{
    let p=c.p,b=c.b;
    for(const a of active){
      if(!a.move.selected(timeline.frames[a.i][id].p))continue;
      const r=v=>rotate(v,a.move.axis,a.angle);
      p=r(p);b=b.map(r);
    }
    return {...c,p,b};
  });
  return {...logical,cubies,move:null,angle:0,flow:true,active};
}


// Approximate rounded-box contact using support distances on 15 SAT axes.
// This is a conservative proxy, not exact rounded-surface collision detection.
// Friction and internal locking are not represented; render positions only.
function contactDepth(a,b,half=.484,radius=.087){
  const d=b.p.map((x,i)=>(x-a.p[i])*.5);
  if(dot3(d,d)>12*half*half)return null;
  const axes=[...a.b,...b.b];
  for(const x of a.b)for(const y of b.b)axes.push(cross3(x,y));
  let depth=Infinity,normal=null;
  for(const v of axes){
    const l=Math.hypot(...v);if(l<1e-7)continue;
    const u=v.map(x=>x/l),signed=dot3(d,u);
    const ra=(half-radius)*a.b.reduce((s,x)=>s+Math.abs(dot3(x,u)),0)+radius;
    const rb=(half-radius)*b.b.reduce((s,x)=>s+Math.abs(dot3(x,u)),0)+radius;
    const overlap=ra+rb-Math.abs(signed);
    if(overlap<=0)return null;
    if(overlap<depth){depth=overlap;normal=u.map(x=>x*(signed<0?-1:1));}
  }
  return {depth,normal};
}
function contactPairs(timeline,frame){
  if(frame.active?.length!==2)return [];
  const [a,b]=frame.active;if(a.move.axis===b.move.axis)return [];
  const groups=frame.cubies.map((_,id)=>(a.move.selected(timeline.frames[a.i][id].p)?1:0)|(b.move.selected(timeline.frames[b.i][id].p)?2:0));
  const pairs=[];
  for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
    if(groups[i]===groups[j])continue;
    const p=frame.cubies[i].p,q=frame.cubies[j].p;
    if(Math.abs(p[0]-q[0])>3.1||Math.abs(p[1]-q[1])>3.1||Math.abs(p[2]-q[2])>3.1)continue;
    pairs.push([i,j]);
  }
  return pairs;
}
function contactCompliance(timeline,frame){
  const active=frame.active||[];
  if(active.length!==2)return {...frame,contact:{pairs:0,maxShift:0,before:0,after:0}};
  const [a,b]=active;
  const residual=Math.abs(a.move.angle-a.angle)*180/Math.PI;
  const next=Math.abs(b.angle)*180/Math.PI;
  const limit=timeline.n<=3?.055:timeline.n===4?.038:.026;
  const envelope=smooth(clamp(residual/4,0,1))*smooth(clamp(next/5,0,1));
  if(envelope<1e-6)return {...frame,contact:{pairs:0,maxShift:0,before:0,after:0}};
  const pairs=contactPairs(timeline,frame),base=frame.cubies;
  const cubies=base.map(c=>({...c,p:c.p.slice()}));
  const totalDepth=cs=>pairs.reduce((s,[i,j])=>s+(contactDepth(cs[i],cs[j])?.depth||0),0);
  const before=totalDepth(cubies);
  let hits=0;
  // Jacobi corrections avoid order-dependent sequential piece pushes.
  for(let it=0;it<3;it++){
    const shift=cubies.map(()=>[0,0,0]);
    let count=0;
    for(const [i,j] of pairs){
      const hit=contactDepth(cubies[i],cubies[j]);if(!hit)continue;
      count++;
      const delta=Math.min(.040,hit.depth*.38)*envelope;
      for(let k=0;k<3;k++){shift[i][k]-=2*delta*hit.normal[k];shift[j][k]+=2*delta*hit.normal[k];}
    }
    hits=Math.max(hits,count);if(!count)break;
    for(let i=0;i<cubies.length;i++){
      const d=cubies[i].p.map((x,k)=>x+shift[i][k]-base[i].p[k]);
      const mag=Math.hypot(...d),factor=mag>2*limit*envelope?2*limit*envelope/mag:1;
      cubies[i].p=base[i].p.map((x,k)=>x+d[k]*factor);
    }
  }
  const after=totalDepth(cubies);
  // Do not accept a correction which increases the global overlap proxy.
  if(after>before+1e-9)return {...frame,contact:{pairs:hits,maxShift:0,before,after:before}};
  const maxShift=cubies.reduce((m,c,i)=>Math.max(m,Math.hypot(...c.p.map((x,k)=>(x-base[i].p[k])*.5))),0);
  return {...frame,cubies,contact:{pairs:hits,maxShift,before,after}};
}

function frameAt(timeline,t){
  const {times,frames,moves,total}=timeline;t=clamp(t,0,total);
  let lo=0,hi=times.length-1;
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(times[mid]<=t)lo=mid;else hi=mid-1;}
  const i=lo,move=moves[i];
  const f=move?clamp((t-times[i])/(times[i+1]-times[i]),0,1):0;
  return {i,cubies:frames[i],move,angle:move?move.angle*smooth(f):0};
}


export { solved, parseAlg, apply, referenceBoundaries, referenceAlg, referenceSpan, referenceTPS, applyReferenceTiming, rhythmGroups, applyRhythmTiming, buildTimeline, GRIPS, cost, planGrip, buildPoseTrack, tangent, poseAnglesAt, poseAt, cutLimit, overshootDegrees, hermite01, turnFlowProgress, buildLegacyFlowTrack, fluidProgress, buildBaseFlowTrack, handoffIntegral, handoffNext, buildHandoffBase, buildFlickTrack, flowAngle, chainProgress, lookup, buildFlowTrack, chainRun, chainClock, chainDisplayTime, buildReactionTrack, reactionAt, flowFrameAt, contactDepth, contactPairs, contactCompliance, frameAt };
