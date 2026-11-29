// Mechanical Lab M2.9 · solver
import { rad, clamp, smooth } from "./math.mjs";
import { cutLimit, flowAngle } from "./cube-core.mjs";
import { meshContactResponse, m07Forces, m08Restore, simulateConstrained, M09_LIMIT, m09Zero, M09_SHIFT, M09_TILT } from "./legacy-physics.mjs";
import { m09Query, kernelStatus } from "./contact.mjs";
import { m09Magnetic, m10Magnetic, m10BodyLoads } from "./magnetism.mjs";
import { m18Input, m29FingerProfile, m29DesiredSpeed } from "./fingertricks.mjs";

function m13CanStart(t,a,next,offsets,flex,friction,input,clock,fingerTricks=true){
 const nextMove=t.moves[next],nextFinger=m29FingerProfile(nextMove);
 const b={i:next,move:nextMove,finger:nextFinger,x:0,v:0,goal:Math.abs(nextMove.angle),inertia:1,start:clock,entryRamp:input.ramp*(fingerTricks?nextFinger.rampScale:1),entryFloor:input.entryFloor,gain:input.gain},p={...a},dt=1/120;
 for(let k=1;k<=(input.ramp?60:36);k++){
  for(const q of [p,b]){
   const desired=m29DesiredSpeed(q,clock+k*dt,fingerTricks);
   q.v=clamp(q.v+(clamp((input.ramp?60:24)*(desired-q.v),-35,35)-friction*(2.05*q.v+.075*Math.tanh(q.v/.02)))*dt,-.8,3.8);
   q.x=Math.min(q.goal+(fingerTricks&&q===p?p.finger?.overshoot||0:0),q.x+q.v*dt*(q===p?.90:1.04));
  }
  if(Math.abs(p.goal-p.x)<=1e-5||(p.x>=p.goal-1e-5&&p.v<=0))return true;
  if(k%3===0&&m09Query(t,[p,b],offsets,flex,{limit:.0012}).depth>.0012)return false;
 }
 return true;
}
function simulateMax(t,{magnet=1,travel=.065,friction=1,requestAngle=40,progress=null,magneticCapture=false,fingerTricks=true,requestDelay=.48,br=1.25,variation=1,seed=42,cutSpec=55,fastMax=true}={}){
 if(t.n!==3||t.moves.some(m=>m.slice||m.width!==1))throw Error("MAX는 3×3 외층과 x/y/z 회전만 지원합니다.");
 const dt=1/120,turns=[],cuts=[],times=[],active=[],traceT=[0],traceD=[0],traceF=[0],offsets=t.frames[0].map(()=>0),offsetV=offsets.slice(),traceCenter=[offsets.slice()],flex=offsets.map(m09Zero),vel=offsets.map(m09Zero),traceFlex=[flex.map(f=>f.slice())];
 let launchChecks=0,launchWait=0,clearStreak=0;
 let clock=0,next=0,maxDeflection=0,maxForce=0,maxCenter=0,maxShift=0,maxTilt=0,meshEvaluations=0,contactSamples=0,projectionQueries=0,blockedSteps=0,retreatSteps=0,shellSamples=0,sweepTests=0,last=null,stalls=0,releaseCount=0,assistCount=0,peakMagnetic=0,traceMagnetic=[0],peakBodyLoad=0,doubleFlickCount=0,overshootCount=0,maxOvershoot=0;
 const magneticRest=new Map(),actuatorScale=magneticCapture?Math.max(1,magnet*(br/1.25)**2):1;
 const launchAngle=rad(clamp(requestAngle,20,50)),centers=t.frames[0].map(c=>c.colors.filter(x=>x!=="#202124").length===1);
 const inputs=t.moves.map((_,i)=>m18Input(i,seed,variation,requestDelay,cutSpec));
 const start=()=>{const move=t.moves[next],input=inputs[next],finger=m29FingerProfile(move),a={i:next,move,finger,start:clock,end:clock,physical:true,x:0,v:0,peakX:0,overshot:false,goal:Math.abs(move.angle),inertia:move.whole?2.1:1,entryRamp:active.length?input.ramp*(fingerTricks?finger.rampScale:1):(fingerTricks?.025*finger.rampScale:0),entryFloor:input.entryFloor,gain:input.gain,ts:[clock],angles:[0]};if(fingerTricks&&move.amount===2&&!move.whole&&finger.doubleBeat)doubleFlickCount++;if(active.length)cuts.push({i:next,start:clock,end:clock,limit:magneticCapture?cutSpec:launchAngle*180/Math.PI,requestRemaining:(active[0].goal-active[0].x)*180/Math.PI,previous:active[0].move.token,next:move.token});times.push(clock);turns.push(a);active.push(a);next++;stalls=0;clearStreak=0;};
 const mix=(a,b,u)=>a.map((x,k)=>x+(b[k]-x)*u),mixF=(a,b,u)=>a.map((x,k)=>mix(x,b[k],u));
 if(t.moves.length)start();
 const limitSteps=Math.ceil(Math.max(2,t.moves.length*8)/dt);
 for(let step=0;active.length&&step<limitSteps;step++){
  const oldX=active.map(a=>a.x),oldO=offsets.slice(),oldF=flex.map(f=>f.slice()),ids=active.map(a=>a.i).join(",");
  const needs=active.length===2||offsets.some(x=>x>1e-6)||flex.some(f=>f.some(x=>Math.abs(x)>1e-6));
  if(!last||last.ids!==ids||step%2===0){
   const mag=magneticCapture?m10BodyLoads(t,active,offsets,flex,magnet,br,magneticRest):m09Magnetic(t,active,offsets,flex,magnet);
   const c=needs&&(!fastMax||active.length===2||step%6===0||last?.depth>M09_LIMIT*.5)?m09Query(t,active,offsets,flex,{forces:true,friction,travel}):{torques:active.map(()=>0),axial:offsets.map(()=>0),loads:offsets.map(m09Zero),hits:0,shellHits:0,depth:0,force:0};
   const magnetic=mag.torques.map(v=>magneticCapture?v/(1.3e-5*9):v);peakMagnetic=Math.max(peakMagnetic,...mag.torques.map(v=>Math.abs(v)));if(magneticCapture)peakBodyLoad=Math.max(peakBodyLoad,...mag.loads.map(v=>Math.hypot(...v.slice(0,3))));last={...c,ids,magnetic,rawMagnetic:mag.torques,loads:magneticCapture?c.loads.map((v,id)=>v.map((x,k)=>x+mag.loads[id][k])):c.loads,torques:c.torques.map((v,i)=>v+magnetic[i])};meshEvaluations++;contactSamples+=c.hits;shellSamples+=c.shellHits;
  }
  if(magneticCapture&&step%2!==0){const m=m10Magnetic(t,active,offsets,flex,magnet,br);last.torques=last.torques.map((v,i)=>v-last.magnetic[i]+m.torques[i]/(1.3e-5*9));last.rawMagnetic=m.torques;last.magnetic=m.torques.map(v=>v/(1.3e-5*9));}
  const torques=active.map((a,i)=>{const err=a.goal-a.x,desired=m29DesiredSpeed(a,clock,fingerTricks);
    const relErr=fingerTricks?a.finger.releaseErr:Math.PI/4,relMinMag=fingerTricks?.00035:.00045;
    if(magneticCapture&&magnet>0&&!a.move.whole&&!a.released&&!a.assisted&&err>0&&err<relErr&&last.rawMagnetic[i]>relMinMag&&a.v>0){a.released=true;a.releaseAt=clock;a.releaseAngle=a.x;releaseCount++;}
    if(a.released&&!a.assisted&&clock-a.releaseAt>2.5&&(Math.abs(err)>.002||Math.abs(a.v)>.06)){a.assisted=true;a.assistAt=clock;assistCount++;}
    const passive=a.released&&!a.assisted,fadeSpan=fingerTricks?.045:.075,drive=passive?(1-smooth(clamp((clock-a.releaseAt)/fadeSpan,0,1)))*clamp(60*actuatorScale*(desired-a.v),-100*actuatorScale,100*actuatorScale):clamp(60*actuatorScale*(desired-a.v),-100*actuatorScale,100*actuatorScale);
    const detentGain=fingerTricks?(a.overshot||a.v<0?22.0:9.0):77.95;
    const settleDamp=passive?2.05+Math.min(100/Math.max(.3,friction),detentGain*Math.sqrt(Math.max(.15,magnet)*(br/1.25)**2))*smooth(clamp(1-Math.abs(err)/rad(5),0,1)):2.05;
    return drive+clamp(last.torques[i],-100*actuatorScale,100*actuatorScale)-friction*(magneticCapture?(settleDamp*a.v+.075*Math.tanh(a.v/.02)):(.65*a.v+.21*Math.tanh(a.v/.045)));});
  const targetO=oldO.map((x,i)=>clamp(x+(offsetV[i]+(last.axial[i]-m08Restore(x,travel)-9*offsetV[i])/.10*dt)*dt,0,travel));
  const targetF=oldF.map((f,i)=>{if(centers[i])return m09Zero();const out=f.map((x,k)=>x+(vel[i][k]+(last.loads[i][k]-(magneticCapture?(k<3?1800:280):(k<3?130:75))*x-(magneticCapture?(k<3?15:6):(k<3?7:3))*vel[i][k])/(k<3?.22:.08)*dt)*dt);for(const [start,end,lim] of [[0,3,M09_SHIFT],[3,6,M09_TILT]]){const l=Math.hypot(...out.slice(start,end));if(l>lim)for(let k=start;k<end;k++)out[k]*=lim/l;}return out;});
  const targetX=active.map((a,i)=>{const passive=a.released&&!a.assisted,overCap=passive&&magnet>0?(fingerTricks?a.finger.overshoot:rad(2)):0;return clamp(a.x+clamp(a.v+torques[i]/a.inertia*dt,passive?(fingerTricks?-1.8:-.35):(fingerTricks?-.45:-.12),passive?(fingerTricks?6.5:5.5):(fingerTricks?3.8:2.7))*dt,0,a.goal+overCap);});
  const test=(x,o,f)=>{for(let k=0;k<active.length;k++)active[k].x=x[k];projectionQueries++;return m09Query(t,active,o,f).depth;};
  const sweep=(x,o,f)=>{let d=0;for(const u of [.5,1]){sweepTests++;d=Math.max(d,test(mix(oldX,x,u),mix(oldO,o,u),mixF(oldF,f,u)));if(d>M09_LIMIT)break;}return d;};
  let x=targetX,o=targetO,f=targetF,depth=0;
  // Isolated ordinary turns have been geometry-checked separately. Check
  // the full assembly during all simultaneous motion and residual flex.
  if(needs&&(!fastMax||active.length===2||step%6===0||last.depth>M09_LIMIT*.5)){
   depth=sweep(x,o,f);
   if(depth>M09_LIMIT){
    blockedSteps++;let best=null;
    const candidate=(x,o,f)=>{const d=sweep(x,o,f);if(d<=M09_LIMIT){best={x,o,f,d};return true;}return false;};
    if(active.length===2){
     const first=[targetX[0],oldX[1]],back=[targetX[0],Math.max(0,oldX[1]-.002)];
     candidate(first,targetO,targetF)||candidate(first,oldO,oldF)||candidate(back,oldO,oldF)||candidate([oldX[0],Math.max(0,oldX[1]-.002)],oldO,oldF);
    }
    if(!best)candidate(oldX,targetO,targetF)||candidate(oldX,oldO,oldF);
    if(!best)throw Error("MAX 이전 자세 구속 실패");
    let lo=0,hi=1,base=best;
    for(let j=0;j<4;j++){const u=(lo+hi)/2,cx=mix(base.x,targetX,u),co=mix(base.o,targetO,u),cf=mixF(base.f,targetF,u);if(candidate(cx,co,cf))lo=u;else hi=u;}
    ({x,o,f,d:depth}=best);
   }
   if(active.length===2){if(x[0]-oldX[0]<1e-6&&active[0].goal-oldX[0]>.001)stalls++;else stalls=0;
    if(stalls>3&&oldX[1]>0){const back=[oldX[0],Math.max(0,oldX[1]-.002)],d=sweep(back,oldO,oldF);if(d<=M09_LIMIT){x=back;o=oldO;f=oldF;depth=d;}}
    if(x[1]<oldX[1]-1e-8)retreatSteps++;
   }
  }
  for(let i=0;i<offsets.length;i++){offsets[i]=o[i];offsetV[i]=(o[i]-oldO[i])/dt;flex[i]=f[i].slice();vel[i]=f[i].map((v,k)=>(v-oldF[i][k])/dt);maxCenter=Math.max(maxCenter,o[i]);maxShift=Math.max(maxShift,Math.hypot(...f[i].slice(0,3)));maxTilt=Math.max(maxTilt,Math.hypot(...f[i].slice(3,6)));}
  clock+=dt;for(let k=0;k<active.length;k++){const a=active[k];a.x=x[k];a.v=(x[k]-oldX[k])/dt;a.peakX=Math.max(a.peakX,a.x);if(a.x>a.goal+1e-4)a.overshot=true;a.ts.push(clock);a.angles.push(Math.sign(a.move.angle)*a.x);}
  maxDeflection=Math.max(maxDeflection,depth);maxForce=Math.max(maxForce,last.force);traceT.push(clock);traceD.push(depth);traceF.push(last.force);traceCenter.push(offsets.slice());traceFlex.push(flex.map(f=>f.slice()));traceMagnetic.push(Math.max(0,...last.rawMagnetic.map(Math.abs)));
  const a=active[0],passive=a.released&&!a.assisted;if(passive?Math.abs(a.goal-a.x)<.0015&&Math.abs(a.v)<.06:Math.abs(a.goal-a.x)<1e-8){const over=Math.max(0,a.peakX-a.goal)*180/Math.PI;a.overshootDeg=over;if(over>.05){overshootCount++;maxOvershoot=Math.max(maxOvershoot,over);}a.captureResidual=Math.abs(a.goal-a.x)*180/Math.PI;a.x=a.goal;a.angles[a.angles.length-1]=a.move.angle;a.v=0;a.end=clock;const cut=cuts.find(c=>c.i===a.i+1);if(cut)cut.end=clock;active.shift();stalls=0;progress?.(a.i+1,t.moves.length);}
  if(next<t.moves.length){if(!active.length)start();else if(active.length===1){const a=active[0],b=t.moves[next];const strokeScale=(a.move.amount===2?1.45:1)*(a.move.axis===1?.86:a.move.axis===2?1.12:1);const requested=magneticCapture?clock-a.start>=inputs[next].delay*strokeScale&&a.goal-a.x<=rad(inputs[next].requestCap):a.goal-a.x<=launchAngle&&a.v>0;if(a.i===next-1&&cutLimit(a.move,b,3,true)>0&&requested){if(!magneticCapture)start();else if(step%3===0){launchChecks++;if(m13CanStart(t,a,next,offsets,flex,friction,inputs[next],clock,fingerTricks))clearStreak++;else clearStreak=0;if(clearStreak>=inputs[next].confirm)start();else launchWait++;}}}}
 }
 if(active.length||next!==t.moves.length)throw Error("MAX 회전 정렬 수렴 실패: "+active.map(a=>a.move.token+":"+a.x.toFixed(3)).join(","));
 // At the final logical alignment the small elastic offsets relax to zero.
 const o0=offsets.slice(),f0=flex.map(f=>f.slice());if(o0.some(x=>x>1e-6)||f0.some(f=>f.some(x=>Math.abs(x)>1e-6))){for(let j=1;j<=24;j++){const a=1-smooth(j/24);clock+=dt;traceT.push(clock);traceD.push(0);traceF.push(0);traceCenter.push(o0.map(x=>x*a));traceFlex.push(f0.map(f=>f.map(x=>x*a)));}}
 traceCenter[traceCenter.length-1]=offsets.map(()=>0);traceFlex[traceFlex.length-1]=offsets.map(m09Zero);times.push(clock);
 for(const c of cuts){const a=turns[c.i-1],b=turns[c.i],i=b.angles.findIndex(v=>Math.abs(v)>=rad(1));c.actualResidual=i>=0&&b.ts[i]<a.end?(a.goal-Math.abs(flowAngle(a,b.ts[i])))*180/Math.PI:null;c.advanceAtAlignment=Math.abs(flowAngle(b,a.end))*180/Math.PI;}
 return {timeline:{...t,times,total:clock,mechanical:true},track:{turns,cuts,kernel:kernelStatus(),fastMax,inputs,variation,seed,cutSpec,launchChecks,launchWait,total:clock,profile:"mechanical",meshContact:true,liveContact:true,constrained:true,maxMode:true,fingerTricks,doubleFlickCount,overshootCount,maxOvershoot,traceT,traceD,traceF,traceCenter,traceFlex,magneticCapture,releaseCount,assistCount,peakMagnetic,peakBodyLoad,traceMagnetic,maxDeflection,maxForce,maxCenter,maxShift,maxTilt,meshEvaluations,contactSamples,shellSamples,projectionQueries,sweepTests,blockedSteps,retreatSteps,maxAcceptedDepth:maxDeflection,launchAngle}};
}

function simulateMechanical(t,{magnet=1,travel=.065,friction=1,meshContact=false,liveContact=false,requestAngle=40,constrained=false,maxMode=false,progress=null,magneticCapture=false,fingerTricks=true,requestDelay=.48,br=1.25,variation=1,seed=42,cutSpec=55,fastMax=true}={}){
  if(liveContact&&constrained&&maxMode)return simulateMax(t,{magnet,travel,friction,requestAngle,progress,magneticCapture,fingerTricks,requestDelay,br,variation,seed,cutSpec,fastMax});
  if(liveContact&&constrained)return simulateConstrained(t,{magnet,travel,friction,requestAngle});
  if(t.n!==3||t.moves.some(m=>m.slice||m.width!==1))throw Error("기구 실험판은 3×3 외층과 x/y/z 회전만 지원합니다.");
  const dt=1/480,turns=[],cuts=[],times=[],active=[],traceT=[0],traceD=[0],traceF=[0];
  let clock=0,next=0,maxDeflection=0,maxForce=0,maxCenter=0,meshEvaluations=0,contactSamples=0;
  const offsets=t.frames[0].map(()=>0),offsetV=offsets.slice(),traceCenter=[offsets.slice()];let lastForces=null;
  const cam=.42,clearance=.006,k=950;
  const launchAngle=liveContact?rad(clamp(requestAngle,20,50)):meshContact?rad(30):Math.min(rad(28),Math.asin(clamp((clearance+travel)/cam,0,.99)));
  const start=()=>{
    const m=t.moves[next],a={i:next,move:m,start:clock,end:clock,physical:true,x:0,v:0,goal:Math.abs(m.angle),ts:[clock],angles:[0],inertia:m.whole?2.1:1,steps:0};
    if(active.length)cuts.push({i:next,start:clock,end:clock,limit:launchAngle*180/Math.PI,previous:active[0].move.token,next:m.token});
    times.push(clock);turns.push(a);active.push(a);next++;
  };
  if(t.moves.length)start();
  const limitSteps=480*Math.max(2,t.moves.length*5);
  for(let step=0;active.length&&step<limitSteps;step++){
    const torque=active.map(a=>{
      const error=a.goal-a.x;
      // Velocity command under bounded actuator torque, not a prescribed angle curve.
      const desired=Math.sign(error)*Math.min(2.30,Math.sqrt(2*14*Math.abs(error)),24*Math.abs(error));
      const drive=clamp(24*(desired-a.v),-35,35);
      const magnetic=a.move.whole||liveContact?0:-magnet*2.8*Math.sin(4*a.x);
      return drive+magnetic-friction*(.65*a.v+.21*Math.tanh(a.v/.045));
    });
    let deflection=0,force=0;
    if(liveContact){
      if(step%8===0||!lastForces||lastForces.ids!==active.map(a=>a.i).join(',')){lastForces={...m07Forces(t,active,offsets,travel,magnet,friction),ids:active.map(a=>a.i).join(',')};meshEvaluations++;contactSamples+=lastForces.hits;}
      deflection=lastForces.depth;force=lastForces.force;for(let i=0;i<torque.length;i++)torque[i]+=clamp(lastForces.torques[i],-35,35);
      for(let i=0;i<offsets.length;i++){offsetV[i]+=(lastForces.axial[i]-90*offsets[i]-9*offsetV[i])/.10*dt;offsets[i]=clamp(offsets[i]+offsetV[i]*dt,0,travel);if(offsets[i]===0&&offsetV[i]<0||offsets[i]===travel&&offsetV[i]>0)offsetV[i]=0;maxCenter=Math.max(maxCenter,offsets[i]);}
    }else if(active.length===2&&meshContact){
      const p=meshContactResponse(active[0],active[1],travel);deflection=p.depth;force=p.force;torque[0]+=p.a;torque[1]+=p.b;
    }else if(active.length===2){
      const [a,b]=active,rem=Math.max(0,a.goal-a.x),advance=clamp(b.x,0,Math.PI/2);
      const camAngle=Math.min(advance*6,Math.PI/2),camDerivative=advance*6<Math.PI/2?6:0;
      const demand=cam*Math.sin(Math.min(rem,Math.PI/2))*Math.sin(camAngle);
      deflection=Math.max(0,demand-clearance);
      const stiffness=k*(.065/Math.max(.015,travel));
      force=stiffness*deflection;
      // Gradient of .5*k*deflection^2 transfers torque into alignment
      // while resisting the following layer. Forces share one potential.
      if(deflection>0){
        torque[0]+=force*cam*Math.cos(rem)*Math.sin(camAngle);
        torque[1]-=force*cam*Math.sin(rem)*Math.cos(camAngle)*camDerivative;
      }
    }
    maxDeflection=Math.max(maxDeflection,deflection);maxForce=Math.max(maxForce,force);
    clock+=dt;traceT.push(clock);traceD.push(deflection);traceF.push(force);traceCenter.push(offsets.slice());
    for(let i=0;i<active.length;i++){
      const a=active[i];a.v+=torque[i]/a.inertia*dt;a.x+=a.v*dt;a.steps++;
      if(!Number.isFinite(a.x)||a.x<-.1||a.x>a.goal+.2)throw Error("unstable physical turn");
      a.ts.push(clock);a.angles.push(Math.sign(a.move.angle)*a.x);
    }
    for(let i=active.length-1;i>=0;i--){
      const a=active[i];
      if(Math.abs(a.goal-a.x)<.0007&&Math.abs(a.v)<.015&&(i===0||active.length===1)){
        a.x=a.goal;a.v=0;a.angles[a.angles.length-1]=a.move.angle;a.end=clock;
        if(cuts.some(c=>c.i===a.i+1))cuts.find(c=>c.i===a.i+1).end=clock;
        active.splice(i,1);
      }
    }
    if(next<t.moves.length){
      if(!active.length)start();
      else if(active.length===1){
        const a=active[0],b=t.moves[next];
        if(a.i===next-1&&cutLimit(a.move,b,3,true)>0&&a.goal-a.x<=launchAngle&&a.v>0)start();
      }
    }
  }
  if(active.length||next!==t.moves.length)throw Error("회전 정렬 수렴 실패");
  // Allow elastic center displacement to settle before the final exact logical state.
  if(liveContact&&offsets.some(x=>x>1e-6)){for(let j=0;j<120&&offsets.some(x=>x>1e-6);j++){for(let i=0;i<offsets.length;i++){offsetV[i]+=(-90*offsets[i]-9*offsetV[i])/.10*dt;offsets[i]=Math.max(0,offsets[i]+offsetV[i]*dt);if(offsets[i]===0)offsetV[i]=0;}clock+=dt;traceT.push(clock);traceD.push(0);traceF.push(0);traceCenter.push(offsets.slice());}}
  traceCenter[traceCenter.length-1]=offsets.map(()=>0);
  times.push(clock);
  const timeline={...t,times,total:clock,mechanical:true};
  return {timeline,track:{turns,cuts,total:clock,profile:"mechanical",meshContact,liveContact,traceT,traceD,traceF,traceCenter,maxDeflection,maxForce,maxCenter,meshEvaluations,contactSamples,launchAngle}};
}


export { m13CanStart, simulateMax, simulateMechanical };
