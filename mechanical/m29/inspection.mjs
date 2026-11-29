// Mechanical Lab M2.9 · inspection
import { clamp, smooth, rotate, FACES, mul, qpose, qrotate, slerp, dot3, HOME_Q, angularDistance, transitionAt, add } from "./math.mjs";
import { cost, flowFrameAt, frameAt } from "./cube-core.mjs";

// Visual-search experiment. The solver's full sticker state is never used to
// choose a pose: only geometry, move cues and already observed sticker colors.
// Piece/sticker identity tracking is idealized and memory has a finite lifetime.
const SEARCH_COLORS={white:"#f7f7f7",yellow:"#f4d331",green:"#24aa57",blue:"#2463cf",red:"#cf302e",orange:"#f58b27"};
const SEARCH_VIEW=qpose([33,-34,0]);
const VISIBILITY=.18;
const MEMORY_MOVES=12;
const searchAngles=[
  [-22,0,0],[22,0,0],[0,-22,0],[0,22,0],
  [-40,0,0],[40,0,0],[0,-40,0],[0,40,0],
  [-32,-32,0],[-32,32,0],[32,-32,0],[32,32,0],
  [-60,0,0],[60,0,0],[0,-65,0],[0,65,0],
  [-48,-48,0],[-48,48,0],[48,-48,0],[48,48,0]
];
function stickerVisible(c,j,pose,view=SEARCH_VIEW){
  const [axis,side]=FACES[j];
  const n=c.b[axis].map(v=>v*side);
  return qrotate(view,qrotate(pose,n))[2]>=VISIBILITY;
}
function memoryColor(memory,id,j,i){
  const seen=memory.get(id*6+j);
  return seen&&i-seen.i<=MEMORY_MOVES?seen.color:null;
}
function observe(cubies,pose,memory,i,view){
  for(let id=0;id<cubies.length;id++){
    const c=cubies[id];
    // Color is read only after the geometry passes the visibility test.
    for(let j=0;j<6;j++)if(stickerVisible(c,j,pose,view)&&c.colors[j]!=="#202124"){
      memory.set(id*6+j,{color:c.colors[j],i});
    }
  }
}
function isOuterSticker(c,j,n){
  const [a,s]=FACES[j],normal=c.b[a].map(v=>v*s);
  return normal.some((v,k)=>v!==0&&c.p[k]*v===n-1);
}
function searchCandidates(timeline,i,memory,colors,kind){
  const c=timeline.frames[i],n=timeline.n,moves=timeline.moves.slice(i,i+3);
  const candidates=[];
  for(let id=0;id<c.length;id++){
    const piece=c[id];
    const stickers=[0,1,2,3,4,5].filter(j=>isOuterSticker(piece,j,n));
    if(stickers.length!==(kind==="center"?1:2))continue;
    // Future move participation is a rough proxy for solver target metadata.
    // No inference about the actual solver's goal is claimed here.
    if(!moves.some(m=>!m.whole&&m.selected(piece.p)))continue;
    const known=stickers.map(j=>memoryColor(memory,id,j,i)).filter(Boolean);
    if(known.some(color=>!colors.includes(color)))continue;
    if(known.length===stickers.length&&colors.every(color=>known.includes(color))){
      return {candidates:[],knownTarget:true};
    }
    const unknown=stickers.filter(j=>!memoryColor(memory,id,j,i));
    if(unknown.length)candidates.push({id,unknown,weight:known.length?2:0.65});
  }
  return {candidates,knownTarget:false};
}
function planVisualSearch(timeline,{target=["white","green"],kind="edge",checkpoints=null,interval=4,view=SEARCH_VIEW}={}){
  if(kind!=="edge"&&kind!=="center")throw Error("Unknown search target type");
  const colors=target.map(c=>SEARCH_COLORS[c]);
  if(colors.length!==(kind==="center"?1:2)||colors.some(c=>!c)||new Set(colors).size!==colors.length)throw Error("Invalid target colors");
  const memory=new Map(),events=[],decisions=[];
  const checks=checkpoints===null?null:new Set(checkpoints);
  const home=[1,0,0,0];
  for(let i=0;i<timeline.moves.length;i++){
    const cubies=timeline.frames[i];
    observe(cubies,home,memory,i,view);
    if(!(checks?checks.has(i):i%Math.max(1,interval)===0))continue;
    const {candidates,knownTarget}=searchCandidates(timeline,i,memory,colors,kind);
    if(knownTarget||!candidates.length){
      decisions.push({i,reason:knownTarget?"target already identified":"no eligible uncertain piece"});continue;
    }
    let best=null;
    for(const p of searchAngles){
      const q=qpose(p);
      // Gain is computed on unknown slots, never on their hidden colors.
      const newlyVisible=candidates.flatMap(c=>c.unknown.filter(j=>stickerVisible(cubies[c.id],j,q,view)).map(j=>({id:c.id,j,weight:c.weight})));
      const gain=newlyVisible.reduce((s,v)=>s+v.weight,0);
      const angle=2*Math.acos(clamp(Math.abs(q[0]),0,1))*180/Math.PI;
      const score=gain-.023*angle-.45;
      if(gain>0&&score>0&&(!best||score>best.score))best={p,angle,gain,score,newlyVisible};
    }
    if(!best){decisions.push({i,reason:"no useful low-cost view"});continue;}
    // Observe only what was exposed by the selected physical pose.
    observe(cubies,qpose(best.p),memory,i,view);
    const duration=.48+best.angle/95; // units of nominal quarter-turn duration
    events.push({i,p:best.p,duration,angle:best.angle,gain:best.gain,observed:best.newlyVisible.length});
    decisions.push({i,reason:"inspect",angle:best.angle,gain:best.gain});
  }
  return {events,decisions};
}
// Extra search time is explicit and does not change the puzzle or add a move.
// Both comparison views use the same schedule, allowing a fair pose comparison.
function inspectionTimeline(timeline,plan){
  const segments=[],stepTimes=[],byIndex=new Map(plan.events.map(e=>[e.i,e]));
  let t=0;
  for(let i=0;i<timeline.moves.length;i++){
    stepTimes.push(t);
    const event=byIndex.get(i);
    if(event){segments.push({start:t,end:t+event.duration,i,event});t+=event.duration;}
    const dt=timeline.times[i+1]-timeline.times[i];
    segments.push({start:t,end:t+dt,i,move:true});t+=dt;
  }
  stepTimes.push(t);
  return {segments,stepTimes,total:t};
}
function inspectionFrameAt(timeline,schedule,time,strength=1){
  const t=clamp(time,0,schedule.total);
  const seg=schedule.segments.find(s=>t<s.end);
  if(!seg)return {frame:frameAt(timeline,timeline.total),pose:[1,0,0,0],event:null};
  const u=clamp((t-seg.start)/(seg.end-seg.start),0,1);
  if(seg.event){
    // Fast tilt, brief observation, smooth return. No logical cube rotation.
    const f=u<.4?smooth(u/.4):u<.6?1:smooth((1-u)/.4);
    return {frame:{i:seg.i,cubies:timeline.frames[seg.i],move:null,angle:0},
      pose:qpose(seg.event.p.map(v=>v*f*strength)),event:seg.event};
  }
  return {frame:frameAt(timeline,timeline.times[seg.i]+u*(timeline.times[seg.i+1]-timeline.times[seg.i])),
    pose:[1,0,0,0],event:null};
}

// v0.4: inspection during a real layer turn. The old pause-based planner
// remains available as a baseline. All time values are nominal turn units.
function movingVisibility(c,j,move,u,pose,view){
  const [axis,side]=FACES[j];
  let n=c.b[axis].map(v=>v*side);
  if(move.selected(c.p))n=rotate(n,move.axis,move.angle*smooth(u));
  return qrotate(view,qrotate(pose,n))[2]>=VISIBILITY;
}
const sampleProgress=[0,.2,.4,.6,.8,1];
function observedSlots(cubies,move,from,to,view){
  const slots=new Set();
  for(const u of sampleProgress){
    const q=transitionAt(from,to,u);
    for(let id=0;id<cubies.length;id++){
      const c=cubies[id];
      for(let j=0;j<6;j++)if(movingVisibility(c,j,move,u,q,view))slots.add(id*6+j);
    }
  }
  return slots;
}
function observeMoving(cubies,slots,memory,i,n){
  for(const key of slots){
    const id=Math.floor(key/6),j=key%6,c=cubies[id];
    if(isOuterSticker(c,j,n)&&c.colors[j]!=="#202124")memory.set(key,{color:c.colors[j],i});
  }
}
function continuousCandidates(timeline,i,memory,colors,kind){
  const {frames,moves,n}=timeline,cubies=frames[i],candidates=[];
  for(let id=0;id<cubies.length;id++){
    const c=cubies[id],stickers=[0,1,2,3,4,5].filter(j=>isOuterSticker(c,j,n));
    if(stickers.length!==(kind==="center"?1:2))continue;
    let relevant=false;
    for(let k=i;k<Math.min(i+3,moves.length);k++){
      if(!moves[k].whole&&moves[k].selected(frames[k][id].p)){relevant=true;break;}
    }
    if(!relevant)continue;
    const known=stickers.map(j=>memoryColor(memory,id,j,i)).filter(Boolean);
    if(known.some(color=>!colors.includes(color)))continue;
    if(known.length===stickers.length&&colors.every(color=>known.includes(color)))return {candidates:[],knownTarget:true};
    const unknown=stickers.filter(j=>!memoryColor(memory,id,j,i));
    if(unknown.length)candidates.push({id,unknown,weight:known.length?2:0.65});
  }
  return {candidates,knownTarget:false};
}
// Gain from a candidate pose in addition to what the layer itself reveals.
// Search candidate geometry only; hidden sticker colors are never consulted.
function extraGain(cubies,move,from,to,view,candidates,baseline){
  let gain=0,count=0;
  for(const c of candidates)for(const j of c.unknown){
    if(baseline.has(c.id*6+j))continue;
    if(sampleProgress.some(u=>movingVisibility(cubies[c.id],j,move,u,transitionAt(from,to,u),view))){
      gain+=c.weight;count++;
    }
  }
  return {gain,count};
}
// Geometry-only prediction from actual turn transforms. Never read future colors.
function upcomingVisible(timeline,track,i,pose,view,keys){
  const result=new Set(),previous=new Set();
  for(let k=i;k<=Math.min(i+2,timeline.moves.length-1);k++)for(const u of [0,.2,.4,.6,.8,1]){
    const f=flowFrameAt(timeline,track,timeline.times[k]+u*(timeline.times[k+1]-timeline.times[k]));
    const current=new Set();
    for(const key of keys){
      const id=Math.floor(key/6),j=key%6;
      const [a,s]=FACES[j],normal=f.cubies[id].b[a].map(v=>v*s);
      const z=qrotate(view,qrotate(pose,normal))[2];
      if(z>=.20){current.add(key);if(previous.has(key)||z>=.38)result.add(key);}
    }
    previous.clear();for(const key of current)previous.add(key);
  }
  return result;
}
function planContinuousSearch(timeline,{target=["white","green"],kind="edge",checkpoints=null,view=SEARCH_VIEW,lookAheadTrack=null}={}){
  if(kind!=="edge"&&kind!=="center")throw Error("Unknown search target type");
  const colors=target.map(c=>SEARCH_COLORS[c]);
  if(colors.length!==(kind==="center"?1:2)||colors.some(c=>!c)||new Set(colors).size!==colors.length)throw Error("Invalid target colors");
  const memory=new Map(),events=[],decisions=[],segments=[],checks=checkpoints===null?null:new Set(checkpoints);
  let pose=HOME_Q,lastSearch=-Infinity;
  for(let i=0;i<timeline.moves.length;i++){
    const cubies=timeline.frames[i],move=timeline.moves[i];
    observe(cubies,pose,memory,i,view);
    // Stay at the acquired pose for one more turn; return only when no
    // immediate information-seeking move is needed. No per-turn bounce.
    let to=i-lastSearch<=2?pose:angularDistance(pose,HOME_Q)<2?HOME_Q:slerp(pose,HOME_Q,.34),event=null;
    const baseline=observedSlots(cubies,move,pose,to,view);
    if((checks?checks.has(i):i-lastSearch>=2)&&!move.whole){
      const {candidates,knownTarget}=continuousCandidates(timeline,i,memory,colors,kind);
      if(knownTarget||!candidates.length)decisions.push({i,reason:knownTarget?"target already identified":"no eligible uncertain piece"});
      else{
        let best=null,skipped=0;
        if(lookAheadTrack){const keys=candidates.flatMap(c=>c.unknown.map(j=>c.id*6+j));for(const key of upcomingVisible(timeline,lookAheadTrack,i,to,view,keys)){if(!baseline.has(key))skipped++;baseline.add(key);}}
        const evaluate=p=>{
          const q=qpose(p),angle=angularDistance(pose,q);
          const maxAngle=lookAheadTrack?42:30;
          if(angle>maxAngle||angularDistance(HOME_Q,q)>maxAngle)return;
          // Preserve a readable three-quarter view. If the requested hidden
          // sticker needs a larger turn, do not invent a tiny fake inspection.
          if(qrotate(view,qrotate(q,[0,1,0]))[2]<.28)return;
          const {gain,count}=extraGain(cubies,move,pose,q,view,candidates,baseline);
          const score=gain-.036*angle-.35;
          if(gain>0&&score>0&&(!best||score>best.score+1e-8))best={p,q,angle,gain,count,score};
        };
        for(const p of [...searchAngles,...[10,16,24,30,36,40].flatMap(a=>[[a,0,0],[-a,0,0],[0,a,0],[0,-a,0],[a*.7,a*.7,0],[-a*.7,a*.7,0],[a*.7,-a*.7,0],[-a*.7,-a*.7,0]])])evaluate(p);
        // Refine around the best coarse direction, including non-grid angles.
        if(best)for(const delta of [10,4,1]){
          const center=best.p.slice();
          for(const x of [-delta,0,delta])for(const y of [-delta,0,delta])if(x||y)evaluate([center[0]+x,center[1]+y,0]);
        }
        if(best){
          to=best.q;lastSearch=i;
          event={i,p:best.p,angle:best.angle,gain:best.gain,observed:best.count,overlap:true};
          events.push(event);decisions.push({i,reason:"inspect",angle:best.angle,gain:best.gain,skipped});
        }else decisions.push({i,reason:skipped?"future visibility considered":"no useful low-cost view",skipped});
      }
    }
    const slots=observedSlots(cubies,move,pose,to,view);
    observeMoving(cubies,slots,memory,i,timeline.n);
    segments.push({start:timeline.times[i],end:timeline.times[i+1],i,from:pose,to,event});
    pose=to;
  }
  return {events,decisions,segments,stepTimes:timeline.times,total:timeline.total,endPose:pose};
}

// Task-based inspection. A target is supplied by the user/solver, not
// inferred from future move membership. All candidate scores use known
// colors and geometry only. Actual colors are read after exposure.
function taskPoseAt(e,t){
  if(!e||t<=e.start||t>=e.end)return HOME_Q;
  if(t<e.arrive)return transitionAt(HOME_Q,e.q,(t-e.start)/(e.arrive-e.start));
  if(t<=e.hold)return e.q;
  return transitionAt(e.q,HOME_Q,(t-e.hold)/(e.end-e.hold));
}
function taskCandidates(t,i,memory,colors,kind){
  const keys=new Map(),ids=[];
  for(let id=0;id<t.frames[i].length;id++){
    const c=t.frames[i][id],slots=[0,1,2,3,4,5].filter(j=>isOuterSticker(c,j,t.n));
    if(slots.length!==(kind==="center"?1:2))continue;
    const seen=slots.filter(j=>memory.has(id*6+j));
    if(seen.some(j=>!colors.includes(memory.get(id*6+j).color)))continue;
    if(seen.length===slots.length)return {known:true,keys,ids:[id]};
    ids.push(id);
    for(const j of slots)if(!memory.has(id*6+j))keys.set(id*6+j,seen.length?3:kind==="center"?1.1:.35);
  }
  return {known:false,keys,ids};
}

function planTaskInspection(t,track,{target=["white","green"],kind="edge",checkpoints=null,view=SEARCH_VIEW}={}){
  const colors=target.map(x=>SEARCH_COLORS[x]);
  if(!["edge","center"].includes(kind)||colors.length!==(kind==="center"?1:2)||colors.some(x=>!x)||new Set(colors).size!==colors.length)throw Error("Invalid target colors");
  const events=[],decisions=[],memory=new Map(),checks=new Set(checkpoints??[0]);
  let blockedUntil=0;
  for(let i=0;i<t.moves.length;i++){
    const active=events.find(e=>t.times[i]>=e.start&&t.times[i]<e.end);
    observe(t.frames[i],taskPoseAt(active,t.times[i]),memory,i,view);
    if(!checks.has(i)||i<blockedUntil)continue;
    const {known,keys,ids}=taskCandidates(t,i,memory,colors,kind);
    if(known){decisions.push({i,reason:"target already identified"});continue;}
    const naturally=upcomingVisible(t,track,i,HOME_Q,view,[...keys.keys()]);
    for(const k of naturally)keys.delete(k);
    if(!keys.size){decisions.push({i,reason:"future visibility considered",skipped:naturally.size});continue;}
    const start=t.times[i],arrive=t.times[i+1],hold=t.times[Math.min(i+2,t.moves.length)],end=t.times[Math.min(i+4,t.moves.length)];
    if(end<=hold){decisions.push({i,reason:"no useful low-cost view"});continue;}
    const frames=[];
    for(let j=0;j<=20;j++){
      const time=start+(hold-start)*j/20,frame=flowFrameAt(t,track,time);
      frames.push({time,slots:[...keys.keys()].map(k=>{const c=frame.cubies[Math.floor(k/6)],[a,b]=FACES[k%6];return {k,n:c.b[a].map(v=>v*b)};})});
    }
    const exposure=e=>{
      const visible=new Set();
      for(const f of frames){
        const q=mul(view,taskPoseAt(e,f.time)),dir=qrotate([q[0],-q[1],-q[2],-q[3]],[0,0,1]);
        for(const s of f.slots)if(dot3(s.n,dir)>=.32)visible.add(s.k);
      }
      return visible;
    };
    let best=null;
    for(const pitch of [-22,-12,0,12,22])for(const yaw of [-66,-60,-54,-48,-42,-36,-30,0,30,36,42,48,54,60,66]){
      const p=[pitch,yaw,0],q=qpose(p),angle=angularDistance(HOME_Q,q);
      if(angle>68||angle<5||qrotate(view,qrotate(q,[0,1,0]))[2]<.20)continue;
      const e={i,start,arrive,hold,end,p,q,angle,overlap:true};
      const seen=exposure(e),gain=[...seen].reduce((v,k)=>v+keys.get(k),0),score=gain-.025*angle;
      if(score>0&&(!best||score>best.score+1e-8))best={...e,seen,gain,score};
    }
    if(!best){decisions.push({i,reason:"no useful low-cost view",skipped:naturally.size});continue;}
    // These colors are accessed only after the selected pose exposes them.
    const after=new Map(memory);
    for(const k of best.seen){const id=Math.floor(k/6),j=k%6;after.set(k,{color:t.frames[i][id].colors[j],i});}
    const identified=taskCandidates(t,i,after,colors,kind).known;
    for(const [k,v] of after)memory.set(k,v);
    const e={...best,observed:best.seen.size,identified};
    events.push(e);blockedUntil=Math.min(i+4,t.moves.length);
    decisions.push({i,reason:"inspect",angle:e.angle,gain:e.gain,skipped:naturally.size,identified});
  }
  return {events,decisions,taskEvents:true,stepTimes:t.times,total:t.total,endPose:HOME_Q};
}


export { SEARCH_COLORS, SEARCH_VIEW, VISIBILITY, MEMORY_MOVES, searchAngles, stickerVisible, memoryColor, observe, isOuterSticker, searchCandidates, planVisualSearch, inspectionTimeline, inspectionFrameAt, movingVisibility, sampleProgress, observedSlots, observeMoving, continuousCandidates, extraGain, upcomingVisible, planContinuousSearch, taskPoseAt, taskCandidates, planTaskInspection };
