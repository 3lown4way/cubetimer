// Mechanical Lab M2.9 · app
import { rad, clamp, mul, qpose, HOME_Q, angularDistance } from "./math.mjs";
import { solved, referenceAlg, referenceSpan, referenceTPS, applyReferenceTiming, applyRhythmTiming, buildTimeline, cost, cutLimit, flowAngle, lookup, buildFlowTrack, chainRun, chainClock, chainDisplayTime, buildReactionTrack, reactionAt, flowFrameAt, contactCompliance, frameAt } from "./cube-core.mjs";
import { m04Probe, m04PairFrame, m09Measure } from "./geometry.mjs";
import { M10_MAG, m10Release } from "./magnetism.mjs";
import { M17_REF, m17FitTrack, m19Cut } from "./probes.mjs";
import { simulateMechanical } from "./solver.mjs";
import { observe, inspectionTimeline, inspectionFrameAt } from "./inspection.mjs";
import { m26SupportAt, m28StateAt, bodyPlan, continuousSearchFrameAt } from "./body-motion.mjs";
import { createRenderer } from "./renderer.mjs";

const $=id=>document.getElementById(id), canvases=[$("fixed"),$("natural")];
let tl,plan,timing,flowTrack,reactionTrack,continuous=true,time=0,playing=false,last=0,raf=0;
let fps=0,fpsStart=0,fpsFrames=0,lastStatus=-Infinity;
const canvasSizes=new Map();
let yaw=-34,pitch=33,goalYaw=yaw,goalPitch=pitch;
let pointer=null,lastX=0,lastY=0;
function schedule(){if(!raf){last=performance.now();raf=requestAnimationFrame(tick)}}
function playbackRate(){const speed=Number($("speed").value)||1;if(flowTrack?.videoFit)return Number($("fitRate").value)||.03125;if(flowTrack?.releaseDemo)return flowTrack.releaseComparison?Number($("releaseRate").value)||.25:1;if(flowTrack?.profile==="mechanical"&&$("clockMode").value==="model")return speed;return flowTrack?.profile==="mechanical"&&tl?.moves.length?speed*tl.total/tl.moves.length:speed;}
function tick(now){
  raf=0;const dt=Math.min(.25,Math.max(0,(now-last)/1000));last=now;
  if(playing){if(!fpsStart)fpsStart=now;fpsFrames++;if(now-fpsStart>=750){fps=fpsFrames*1000/(now-fpsStart);fpsFrames=0;fpsStart=now;}}
  if(playing){time=Math.min(timing.total,time+dt*playbackRate());if(time>=timing.total){playing=false;syncButton()}}
  const f=1-Math.exp(-dt/0.045);
  yaw+=(goalYaw-yaw)*f;pitch+=(goalPitch-pitch)*f;
  render(now);
  if(playing||Math.abs(yaw-goalYaw)+Math.abs(pitch-goalPitch)>.02)raf=requestAnimationFrame(tick);
}
const renderer=createRenderer({$,canvases,canvasSizes,getView:()=>qpose([pitch,yaw,0]),getSize:()=>tl.n,onRender:()=>render()});
const {draw,loadCAD,probeCAD}=renderer;
function sampled(t,strength=1){return continuous?continuousSearchFrameAt(tl,timing,t,strength):inspectionFrameAt(tl,timing,t,strength)}
function centerOffsetsAt(track,t){const xs=track.traceT,ys=track.traceCenter;if(t<=0)return ys[0];if(t>=xs.at(-1))return ys.at(-1);let lo=0,hi=xs.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(xs[mid]<=t)lo=mid;else hi=mid;}const u=(t-xs[lo])/(xs[hi]-xs[lo]);return ys[lo].map((v,i)=>v+(ys[hi][i]-v)*u);}
function pieceFlexAt(track,t){const xs=track.traceT,ys=track.traceFlex;if(t<=0)return ys[0];if(t>=xs.at(-1))return ys.at(-1);let lo=0,hi=xs.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(xs[mid]<=t)lo=mid;else hi=mid;}const u=(t-xs[lo])/(xs[hi]-xs[lo]);return ys[lo].map((f,i)=>f.map((v,k)=>v+(ys[hi][i][k]-v)*u));}
function render(now=Infinity){
  if(!tl)return;
  const rawStrength=Number($("strength").value);$("strengthVal").textContent=rawStrength.toFixed(2)+"×";
  const strength=$("bodyInspection").checked?rawStrength:0;
  const {frame}=sampled(time,strength);
  const flowOn=continuous&&$("flow").checked;
  const motionTime=flowOn?chainClock(flowTrack,time):time;
  const {pose,event,position=[0,0,0]}=sampled(motionTime,strength);
  const reaction=flowOn&&$("wrist").checked?reactionAt(reactionTrack,time):HOME_Q;
  const renderPose=mul(pose,reaction);
  const rawFrame=flowOn?flowFrameAt(tl,flowTrack,motionTime):frame;
  const centerOffsets=flowTrack.liveContact?centerOffsetsAt(flowTrack,motionTime):null,pieceFlex=flowTrack.maxMode?pieceFlexAt(flowTrack,motionTime):null;
  const modernFrame=flowOn&&flowTrack.profile==="mechanical"?{...rawFrame,mechanicalDeflection:lookup(flowTrack.traceT,flowTrack.traceD,motionTime),centerOffsets,pieceFlex}:flowOn&&(flowTrack.profile==="contact"||(flowTrack.profile==="handoff"&&tl.n<=4))?contactCompliance(tl,rawFrame):rawFrame;
  const ab=flowTrack.releaseComparison,videoFit=flowTrack.videoFit,bodyCompare=$("bodyOnlyCompare").checked&&!flowTrack.releaseDemo&&!$("shellCompare").checked,referenceFrame=ab?flowFrameAt(tl,flowTrack.offTrack,motionTime):$("shellCompare").checked||bodyCompare?modernFrame:frame;
  const gpuA=$("compareView").checked?draw(canvases[0],referenceFrame,ab||$("shellCompare").checked?renderPose:bodyCompare?reaction:HOME_Q,ab||$("shellCompare").checked?position:[0,0,0]):true,gpuB=draw(canvases[1],modernFrame,renderPose,position);
  if(Number.isFinite(now)&&playing&&now-lastStatus<100)return;
  lastStatus=Number.isFinite(now)?now:-Infinity;
  $("fpsStatus").textContent=fps?"최근 재생 프레임: "+fps.toFixed(0)+" FPS (브라우저 측정)":"재생 중 프레임 측정";
  $("referenceStatus").textContent=tl.reference?"실물 영상 기반 근사 리듬 · 24수 / 약 "+(referenceSpan/30).toFixed(2)+"초 · 원본 약 "+referenceTPS.toFixed(2)+" TPS · 현재 "+(tl.total/Number($("speed").value)).toFixed(2)+"초":"일반 알고리즘 재생";
  const taskEvent=plan.taskEvents?plan.events.find(e=>motionTime>=e.start&&motionTime<e.end):null;
  $("assemblyStatus").textContent=$("cadMode").value==="magnetic"?"신형 독자 형상 · Ball core · 삼엽형 코너 다리 · 타원형 엣지 슈 · 4날개 센터 · MagLev 링 (치수 추정)":renderer.hasCAD()&&$("cadMode").value==="cad"?"CAD 원형: 코어 1 · 센터 6 · 엣지 12 · 코너 8 (나사·스프링·자석 별도 미모델링)":"근사 구조: 코어 1 · 센터 6 · 엣지 12 · 코너 8 · 센터축/스프링 · 자석";
  $("mechanicalStatus").textContent=flowTrack.profile==="mechanical"?(flowTrack.liveContact?"현재 자세 접촉 근사 · 표본 침투 ":flowTrack.meshContact?"사전 계산 표 접촉 근사 · 현재 표본 침투 ":"캠 접촉 근사 · 현재 변위 ")+(lookup(flowTrack.traceT,flowTrack.traceD,time)*100).toFixed(2)+"% · 최대 "+(flowTrack.maxDeflection*100).toFixed(2)+"% · 접촉력 "+lookup(flowTrack.traceT,flowTrack.traceF,time).toFixed(2)+" (상대값) · 중첩 "+flowTrack.cuts.length+"회":"기존 운동학적 재생";
  $("livePhysicsStatus").textContent=flowTrack.liveContact?"실제 자세 메시 표본 계산 "+flowTrack.meshEvaluations+"회 · 접촉 표본 누적 "+flowTrack.contactSamples+"개 · 센터 현재 "+(Math.max(0,...centerOffsets)*18.5).toFixed(3)+" mm · 최대 "+(flowTrack.maxCenter*18.5).toFixed(3)+" mm (추정)"+(flowTrack.constrained?" · 구속 검사 "+flowTrack.projectionQueries+"회 / 제한 "+flowTrack.blockedSteps+"스텝 / 후행 후퇴 "+flowTrack.retreatSteps+"스텝 · 최대 승인 침투 "+(flowTrack.maxAcceptedDepth*18.5).toFixed(3)+" mm":""):"기존 물리 모델";
  $("cutVariationReport").textContent=flowTrack.maxMode&&flowTrack.inputs?tl.moves.slice(1).map((m,j)=>{const i=j+1,p=flowTrack.inputs[i],c=flowTrack.cuts.find(v=>v.i===i),eligible=cutLimit(tl.moves[j],m,tl.n,true)>0;if(!eligible)return `${i}. ${tl.moves[j].token} → ${m.token}: 코너커팅 대상 아님`;return `${i}. ${tl.moves[j].token} → ${m.token} · ${{early:"이른 입력",middle:"중간 입력",late:"늦은 입력",uniform:"균일 입력"}[p.style]}\n  요청 상한 ${p.requestCap.toFixed(1)}° / 실제 시작 ${c?c.requestRemaining.toFixed(1)+"°":"중첩 없음"} / 후행 1° 시 잔여각 ${c?.actualResidual!=null?c.actualResidual.toFixed(1)+"°":"중첩 없음"} / 선행 정렬 시 후행 ${c?c.advanceAtAlignment.toFixed(1):"0.0"}°`;}).join("\n"):"MAX 계산 시 표시";
  $("maxPhysicsStatus").textContent=flowTrack.maxMode?"MAX · 외피 접촉 표본 "+flowTrack.shellSamples+"개 · 중간 자세 포함 구속 검사 "+flowTrack.sweepTests+"회 · 최대 조각 이동 "+(flowTrack.maxShift*18.5).toFixed(3)+" mm · 기울기 "+(flowTrack.maxTilt*180/Math.PI).toFixed(3)+"° · 자기 쌍극자 근사":"MAX 꺼짐";
  $("magneticStatus").textContent=flowTrack.magneticCapture?"유한 자석 극 모델 · 자석 수 64개 (코너-엣지 / Ball Core) · 최대 계산 토크 "+(flowTrack.peakMagnetic*1000).toFixed(2)+" mN·m · 손가락 해제 "+flowTrack.releaseCount+"수 · 추가 손가락 보정 "+flowTrack.assistCount+"수"+(flowTrack.fingerTricks?" · M2.9 오버슈트 최대 "+flowTrack.maxOvershoot.toFixed(2)+"° ("+flowTrack.overshootCount+"수) / 더블플릭 "+flowTrack.doubleFlickCount+"수":"")+" · 입력 잔여각 "+flowTrack.cuts.map(c=>c.requestRemaining.toFixed(1)+"°").join(" / ")+" · 실제 후행 1° 시 선행 잔여각 "+flowTrack.cuts.map(c=>c.actualResidual==null?"중첩 없음":c.actualResidual.toFixed(1)+"°").join(" / ")+" · 최대 자기 하중 변화 "+(flowTrack.peakBodyLoad/(M10_MAG.length/(1.3e-5*36))).toFixed(3)+" N · 논리 확정 오차 "+Math.max(0,...flowTrack.turns.map(a=>a.captureResidual||0)).toFixed(3)+"°":flowTrack.releaseDemo?"자유 정렬 · 목표 각도 제어 없음 / 자석 강도 "+flowTrack.magneticStrength:"이전 자기 모델";
  if(flowTrack.releaseDemo){const p=flowTrack.result,deg=lookup(p.ts,p.angles,time)*180/Math.PI;if(videoFit){const ref=flowTrack.offTrack.result,observed=lookup(ref.ts,ref.angles,time)*180/Math.PI,body=lookup(ref.ts,M17_REF.body,time);$("releaseStatus").textContent="";$("videoFitStatus").textContent=`관측 구간 ${(time*1000).toFixed(2)} ms / 45.83 ms · 영상 추정 ${observed.toFixed(2)}° · 토크 적분 ${deg.toFixed(2)}° · 본체 자세 변화량 ${body.toFixed(2)}° · 가중 RMS ${p.rmse.toFixed(2)}° · 외부 입력 토크 ${(lookup(p.ts,p.forces,time)*1000).toFixed(2)} mN·m (역추정) · 자기 토크 ${(lookup(p.ts,p.magnetic,time)*1000).toFixed(2)} mN·m (모델)`;}else if(ab){const off=flowTrack.offTrack.result,offDeg=lookup(off.ts,off.angles,time)*180/Math.PI,onV=lookup(p.ts,p.velocities,time)*180/Math.PI,offV=lookup(off.ts,off.velocities,time)*180/Math.PI;$("releaseStatus").textContent=`계산 시간 ${time.toFixed(3)}초 | ON ${deg.toFixed(2)}° · ${onV.toFixed(1)}°/s | OFF ${offDeg.toFixed(2)}° · ${offV.toFixed(1)}°/s | 1초 후 ON ${p.final.toFixed(2)}° / OFF ${off.final.toFixed(2)}° · 강제 정렬 없음`;}else $("releaseStatus").textContent="현재 "+deg.toFixed(2)+"° · 1초 후 "+p.final.toFixed(3)+"° · 최대 토크 "+(p.peakTorque*1000).toFixed(2)+" mN·m · 최종 각도 스냅 없음";}
  $("taskStatus").textContent=plan.bodyTrace?"연속 자세 판단 "+plan.decisions.length+"회 · 자세 목표 변경 "+plan.events.length+"회 · 원위치 강제 복귀 없음":plan.taskEvents?(taskEvent?"목표 조각 확인 · "+taskEvent.angle.toFixed(0)+"° · "+(motionTime>=taskEvent.hold?(taskEvent.identified?"목표 색상 확인 완료":"후보 면 확인"):"면을 드러내는 중"):plan.events.length?"목표 탐색 "+plan.events.length+"회 · 추가 확인 "+plan.events.filter(e=>e.identified).length+"회":"추가 탐색 없음 (현재 조건에서 유효한 확인 경로 없음)"):"기존 탐색 방식";
  const group=tl.rhythm?.find(g=>g.first<=modernFrame.i&&g.last>=modernFrame.i);
  $("rhythmStatus").textContent=tl.reference?"영상 주석 타이밍 · 기존 v2.2 유지":group?"동작 단위: "+group.name+" · "+(group.first+1)+"–"+(group.last+1)+"수 (추정 프로필)":"일반 회전 타이밍";
  $("wristStatus").textContent=$("wrist").checked&&flowOn?"손목 반작용 · "+angularDistance(HOME_Q,reaction).toFixed(2)+"° (추정)":"손목 반작용 꺼짐";
  const contact=modernFrame.contact;
  $("contactStatus").textContent=contact?"접촉 근사 · "+contact.pairs+"쌍 · 최대 유격 "+(contact.maxShift*100).toFixed(2)+"% (조각 폭 기준)":"접촉 보정 미적용";
  const active=modernFrame.active||[];
  $("referenceClockStatus").textContent=flowTrack.profile==="mechanical"&&tl.moves.length?"실물 IMG_1896 (30fps, 24수) 약 "+(referenceSpan/30).toFixed(2)+"초 / "+referenceTPS.toFixed(2)+" TPS · 현재 모델 "+tl.moves.length+"수 / "+tl.total.toFixed(3)+" 모델초 · 재생 "+(tl.total/playbackRate()).toFixed(3)+"초 · 모델초는 실측 물리 시간이 아닙니다.":"";
  $("playbackPhysics").textContent=$("play").disabled?"새 물리 경로 계산 중 · 이전 경로 재생 잠금":flowTrack.releaseDemo?(videoFit?"영상 각도와 역추정 토크 계산 · 같은 시간축":flowTrack.releaseComparison?"자석 ON/OFF · 동일 시간축 · 손가락 힘 없음 · "+Number($("releaseRate").value)+"×":"자유 정렬 시험 · 실제 계산 시간 1초"):flowOn&&flowTrack.magneticCapture?"M1.4 자석 물리 경로 재생 중 · "+Number($("speed").value)+($("clockMode").value==="model"?"× (모델 시간)":" TPS (전체 평균)")+" · 총 "+(tl.total/playbackRate()).toFixed(2)+"초":flowOn&&flowTrack.profile==="mechanical"?"이전 물리 경로 · 자석 자율 정렬 비활성":"운동학적 재생 · M1.1 자석 물리 미적용";
  $("capturePhase").textContent=flowOn&&flowTrack.magneticCapture?(active.map(v=>{const a=flowTrack.turns[v.i],released=a.releaseAt!==undefined&&motionTime>=a.releaseAt,assisted=a.assistAt!==undefined&&motionTime>=a.assistAt,fadeSpan=flowTrack.fingerTricks?.045:.075,label=flowTrack.fingerTricks&&a.finger?.label?"["+a.finger.label+(a.move.amount===2&&a.finger.doubleBeat?"·더블":"")+"] ":"";return label+v.move.token+" "+(Math.abs(v.angle)*180/Math.PI).toFixed(1)+"° · "+(assisted?"추가 손가락 보정":released?(motionTime<a.releaseAt+fadeSpan?"손가락 힘 감소 중":"손가락 힘 0 · 자기력/접촉력으로 정렬"):"손가락 구동 + 자기력");}).join(" / ")||"정렬 완료")+" · 현재 자기 토크 "+(lookup(flowTrack.traceT.slice(0,flowTrack.traceMagnetic.length),flowTrack.traceMagnetic,motionTime)*1000).toFixed(2)+" mN·m":""; 
  const cut=flowOn?flowTrack.cuts.find(c=>motionTime>=c.start-1e-8&&motionTime<=c.end+1e-8):null;
  if(flowTrack.cuts.length===1&&flowOn){const c=flowTrack.cuts[0];$("cutSeek").value=100*clamp((motionTime-c.start)/(c.end-c.start),0,1);const a=flowTrack.turns[c.i-1],b=flowTrack.turns[c.i];$("cutPair").textContent=a.move.token+" "+(Math.abs(flowAngle(a,motionTime))*180/Math.PI).toFixed(2)+"° / "+b.move.token+" "+(Math.abs(flowAngle(b,motionTime))*180/Math.PI).toFixed(2)+"°";}else{$("cutPair").textContent="";}
  $("cutSeek").disabled=!(flowOn&&flowTrack.cuts.length===1);
  const run=flowOn?chainRun(flowTrack,time):null;
  $("chainStatus").textContent=flowOn&&["flick","rhythm"].includes(flowTrack.profile)?"빠른 정렬 · 중첩 "+flowTrack.cuts.length+"구간":run?"연속 체인: "+(run.first+1)+"–"+(run.last+1)+"수 · "+(run.last-run.first+1)+"수 연결":"개별 회전 타임라인";
  const angles=active.map(a=>a.move.token+" "+(Math.abs(a.angle)*180/Math.PI).toFixed(1)+"°").join(" / ");
  $("cutStatus").textContent=flowOn?(active.length>1?"코너커팅 중 · "+angles:"자동 정렬 · "+(angles||"정렬 완료"))+" · 중첩 구간 "+flowTrack.cuts.length+"개": "코너커팅 꺼짐";
  $("rendererStatus").textContent=gpuA&&gpuB?($("cubeModel").value==="classic"?"WebGL2 · 기존 외형":"WebGL2 · 신형 성형 캡 / 조각별 윤곽"):"WebGL2 미지원 · Canvas 대체 렌더링 (신형 외형 미적용)";
  $("poseDiff").textContent=($("bodyOnlyCompare").checked?"같은 물리 경로의 본체 자세 차이: ":"큐브 본체 탐색 자세: ")+angularDistance(HOME_Q,pose).toFixed(1)+"° · 탐색 "+plan.events.length+"회 · 본체 중심 이동 "+(Math.hypot(...position)/tl.n*100).toFixed(1)+"% (큐브 한 변 기준)";
  const engineNames={velocity:"M2.8.1 정보 확인 기반 운동",support:"M2.7 지지점 연계",video:"M2.5 편심",adaptive:"M2.4 연속",target:"연속 목표 탐색",legacy:"구형 Motion Lab",off:"OFF"};$("bodyEngineStatus").textContent=flowTrack.releaseDemo?"본체 탐색: 자유 정렬 시험에서는 제외":!$("bodyInspection").checked||strength===0?"본체 탐색 OFF (자세 강도 0 포함)":"실행 중인 본체 모델: "+(engineNames[plan.bodyEngine]||"기존")+(plan.bodyTrace?" · "+(plan.bodyHorizon==="long"?"확장":"짧은")+" 예측 · 자세 변경 "+plan.events.length+"회 · 최대 "+((plan.bodyMaxAngle||0)*strength).toFixed(1)+"° (명목 최대) · 현재 "+angularDistance(HOME_Q,pose).toFixed(1)+"°":" · 자세 변경 "+plan.events.length+"회");
  const motion=m28StateAt(plan.bodyTrace,motionTime);if(motion&&strength>0&&$("bodyInspection").checked)$("bodyEngineStatus").textContent+=" · "+({inspect:"탐색 중",recover:"지지 자세 회복",brake:"감속",idle:"자세 유지"}[motion.mode])+" · 적용 강도 "+strength.toFixed(2)+"× · 각속도 "+(motion.speed*tl.moves.length/Math.max(tl.total,1e-9)*playbackRate()*strength).toFixed(0)+"°/s (재생 시간 근사)";
  const support=m26SupportAt(plan.bodyTrace,motionTime);$("supportStatus").textContent=support?"가상 지지점 "+(support.keys.length?support.keys.map(k=>"조각 "+(Math.floor(k/6)+1)+" / 면 "+(k%6+1)).join(" · "):"이전 지지 근사")+" · 지지점 변경 "+Math.max(0,plan.bodyTrace.supports.length-1)+"회 (실제 손가락 추적 아님)":"";
  $("seek").value=timing.total?time/timing.total:0;
  $("inspectionStatus").textContent=plan.bodyTrace?(event?"최근 탐색 회전 "+event.angle.toFixed(1)+"° · 실제 확인 후보 "+event.observed+"개 · 현재 본체 "+angularDistance(HOME_Q,pose).toFixed(1)+"°":"추가 기울임 없이 현재 자세 유지"):event?(event.overlap?"회전과 탐색 동시 진행 · ":"확인 중 · ")+event.angle.toFixed(0)+"° · 새로 관찰할 후보 스티커 "+event.observed+"개":"탐색 동작 "+plan.events.length+"회 · "+plan.decisions.length+"개 판단 시점 · 추가 정지 "+Math.max(0,(timing.total-tl.total)/Number($("speed").value)).toFixed(2)+"초";
  $("pos").textContent=flowTrack.releaseDemo?time.toFixed(2)+" / 1.00 s":frame.i+"/"+tl.moves.length+(frame.move?" · "+frame.move.token:"");
  if(flowTrack.releaseDemo){$("cutStatus").textContent="자유 정렬 · "+(Math.abs(flowAngle(flowTrack.turns[0],time))*180/Math.PI).toFixed(2)+"°";$("mechanicalStatus").textContent="자유 정렬 시험: 손가락 토크 0, 목표 각도 없음";}
}
function syncButton(){$("play").textContent=playing?"Ⅱ 일시정지":"▶ 재생"}
let solveSerial=0,solveWorker=null,solveReject=null;
const maxPathCache=new Map();
function solveCached(t,settings){const key=JSON.stringify([t.n,$("setup").value.trim().replace(/\s+/g," "),t.moves.map(m=>m.token),settings]);if(maxPathCache.has(key)){const hit=maxPathCache.get(key);maxPathCache.delete(key);maxPathCache.set(key,hit);return Promise.resolve({...hit,cached:true});}return solveInWorker(t,settings).then(p=>{maxPathCache.set(key,p);while(maxPathCache.size>5)maxPathCache.delete(maxPathCache.keys().next().value);return p;});}
function solveInWorker(t,settings){
  if(typeof Worker==="undefined"||typeof Blob==="undefined"||typeof URL==="undefined")return Promise.resolve(simulateMechanical(t,settings));
  const url=new URL("./solver-worker.mjs",import.meta.url);
  return new Promise((resolve,reject)=>{let worker;try{worker=new Worker(url,{type:"module"});}catch(e){reject(e);return;}solveWorker=worker;solveReject=reject;
    worker.onmessage=e=>{if(e.data.progress!==undefined){if(solveWorker===worker)$("solverStatus").textContent="MAX 물리 계산 · "+e.data.progress+"/"+e.data.count+"수 정렬 완료";return;}worker.terminate();if(solveWorker===worker){solveWorker=null;solveReject=null;}const p=e.data;if(p.error)reject(Error(p.error));else{p.track.turns=p.track.turns.map(a=>({...a,move:t.moves[a.i]}));resolve({timeline:{...t,times:p.times,total:p.total,mechanical:true},track:p.track});}};
    worker.onerror=e=>{worker.terminate();if(solveWorker===worker){solveWorker=null;solveReject=null;}reject(Error(e.message||"물리 계산 작업 스레드 오류"));};
    worker.postMessage({n:t.n,setup:$("setup").value,alg:$("alg").value,settings});
  });
}
async function load(){
  const serial=++solveSerial;$("videoFitStatus").textContent="";if(flowTrack?.releaseDemo){$("compareView").checked=$("bodyOnlyCompare").checked;syncComparison();}$("releaseStatus").textContent=""; if(solveWorker){solveWorker.terminate();solveWorker=null;const reject=solveReject;solveReject=null;reject?.(Error("새 계산으로 교체"));}playing=false;syncButton();$("play").disabled=true;$("solverStatus").textContent="";$("playbackPhysics").textContent="새 경로 계산 중 · 이전 경로 재생 잠금";
  try{
    let t=buildTimeline(Number($("size").value),$("setup").value,$("alg").value);
    if($("referenceTiming").checked){if(t.n===3&&t.moves.map(m=>m.token).join(" ")===referenceAlg)t=applyReferenceTiming(t);else $("referenceTiming").checked=false;}
    if($("profile").value==="rhythm"&&!t.reference)t=applyRhythmTiming(t);
    const kind=$("kind").value,target=$("target").value.trim().toLowerCase().split(/\s+/);
    const raw=$("checks").value.trim();
    const checkpoints=raw?raw.split(",").map(v=>Number(v.trim())):null;
    if(checkpoints?.some(v=>!Number.isInteger(v)||v<0||v>=t.moves.length))throw Error("Invalid checkpoint");
    const nextContinuous=$("mode").value==="continuous";
    let nextTrack;
    if($("profile").value==="mechanical"){const settings={magnet:Number($("magnet").value),travel:Number($("travel").value),friction:Number($("friction").value),meshContact:$("cadMode").value==="magnetic",liveContact:$("cadMode").value==="magnetic"&&$("livePhysics").checked,constrained:$("hardContact").checked,maxMode:$("maxPhysics").checked,magneticCapture:$("magneticCapture").checked,fingerTricks:$("fingerTricks").checked,br:Number($("br").value),requestDelay:Number($("requestDelay").value),requestAngle:Number($("requestAngle").value),variation:Number($("inputVariation").value),seed:Math.round(clamp(Number($("inputSeed").value)||0,0,9999)),cutSpec:Number($("cutSpec").value),fastMax:$("maxQuality").value==="fast"};
      const max=settings.liveContact&&settings.constrained&&settings.maxMode;const start=performance.now();if(max)$("solverStatus").textContent="MAX 물리 경로 계산 중 · 재생은 계산 완료 후 가능 (다른 알고리즘을 적용하면 기존 계산 취소)";const p=max?await solveCached(t,settings):simulateMechanical(t,settings);if(serial!==solveSerial)return;t=p.timeline;nextTrack=p.track;if(max)$("solverStatus").textContent=(p.cached?"MAX 경로 캐시 재사용 · ":"MAX "+(settings.fastMax?"저빈도":"정밀")+" 계산 완료 · ")+((performance.now()-start)/1000).toFixed(2)+"초 · "+(p.track.kernel?.calls&&!p.track.kernel.fault?"WASM 검사 "+p.track.kernel.calls+"회 / JS 대조 "+p.track.kernel.verified+"회":"JS 검사"+(p.track.kernel?.fault?" (WASM 대조 실패: "+p.track.kernel.fault+")":""));}else nextTrack=buildFlowTrack(t,$("profile").value);
    const p=bodyPlan(t,nextTrack,{kind,target,checkpoints,view:qpose([pitch,yaw,0]),enabled:$("bodyInspection").checked,lookAhead:$("lookAhead").checked&&$("flow").checked,style:$("bodyStyle").value});
    continuous=true;tl=t;plan=p;flowTrack=nextTrack;reactionTrack=buildReactionTrack(t,flowTrack);timing=continuous?p:inspectionTimeline(t,p);time=0;playing=false;syncComparison();syncButton();$("message").textContent="";
    $("rhythmDetails").textContent=t.moves.map((m,i)=>`${i+1}. ${m.token} · ${((t.times[i+1]-t.times[i])*1000/playbackRate()).toFixed(0)} ms · ${t.rhythm?.find(g=>g.first<=i&&g.last>=i)?.name||(t.reference?"영상 주석":"일반")}`).join("\n");
    $("decisions").textContent=p.decisions.map(d=>d.i+"수 직전: "+({"target already identified":"목표 이미 확인","no eligible uncertain piece":"불확실한 후보 없음","no useful low-cost view":"유효한 저비용 자세 없음","future visibility considered":"자연 노출 예측 후 추가 확인 생략",inspect:"추가 확인"}[d.reason])+(d.angle?" · "+d.angle.toFixed(1)+"°":"")+(d.skipped?" · 이후 자연 노출 후보 "+d.skipped+"면":"")).join("\n");render();
  }catch(e){if(serial===solveSerial){$("message").textContent=e.message;$("solverStatus").textContent="계산 실패";}}finally{if(serial===solveSerial){$("play").disabled=!!$("message").textContent;if(!$("play").disabled)render();else $("playbackPhysics").textContent="계산 실패 · 재생 잠금 (다시 적용하세요)";}}
}
$("play").onclick=()=>{if($("play").disabled||!timing?.total)return;if(time>=timing.total)time=0;playing=!playing;syncButton();schedule()};
$("reset").onclick=()=>{playing=false;time=0;syncButton();render()};
$("prev").onclick=()=>{if(!timing||$("play").disabled)return;playing=false;syncButton();const f=sampled(time).frame;time=timing.stepTimes[Math.max(0,f.i-(Math.abs(time-timing.stepTimes[f.i])<1e-6?1:0))];render()};
$("next").onclick=()=>{if(!timing||$("play").disabled)return;playing=false;syncButton();time=timing.stepTimes[Math.min(tl.moves.length,sampled(time).frame.i+1)];render()};
$("seek").oninput=()=>{if(!timing||$("play").disabled)return;playing=false;syncButton();time=Number($("seek").value)*timing.total;render()};
$("flow").onchange=replanBody;
$("wrist").onchange=()=>render();
$("cubeModel").onchange=()=>render();
 $("cadMode").onchange=()=>{if($("cadMode").value!=="magnetic"&&$("shellCompare").checked){$("shellCompare").checked=false;$("compareView").checked=false;syncComparison();}if($("cadMode").value!=="magnetic"&&["feet","cornerPart","edgePart","centerPart"].includes($("assembly").value))$("assembly").value="full";$("cadCollision").textContent="";load();};
$("cadFile").onchange=async()=>{try{const f=$("cadFile").files[0];if(!f)return;if(f.size>5000000)throw Error("파일이 너무 큽니다");await loadCAD(JSON.parse(await f.text()));$("cadMode").value="cad";render();}catch(e){$("cadStatus").textContent="CAD 가져오기 실패: "+e.message;}};
$("cadProbe").onclick=()=>{if($("cadMode").value==="magnetic"){playing=false;syncButton();if(!tl)return;const raw=$("flow").checked?flowFrameAt(tl,flowTrack,chainClock(flowTrack,time)):frameAt(tl,time),f={...raw,centerOffsets:flowTrack.liveContact?centerOffsetsAt(flowTrack,time):null,pieceFlex:flowTrack.maxMode?pieceFlexAt(flowTrack,time):null};if(flowTrack.maxMode){const p=m09Measure(f);$("cadCollision").textContent="MAX 전체 형상 간섭: "+p.hits+" 표본점 / 최대 "+(p.depth*18.5).toFixed(3)+" mm";$("meshContactResult").textContent=Object.entries(p.types).map(([k,v])=>k+": "+v).join("\n")||"검출 없음";return;}const p=m04Probe(f,true),base=m04Probe({cubies:solved(3)},true);$("cadCollision").textContent=`내부 메시 간섭: ${p.piecePairs} 조각 쌍 / ${p.hits} 표본점 · 최대 침투 ${(p.maxDepth*18.5).toFixed(2)} mm · 정렬 기준 ${base.piecePairs}쌍 / ${base.hits}점`;$("meshContactResult").textContent=Object.entries(p.byType).map(([k,v])=>k+": "+v).join("\n")||"검출 없음";return;}if($("cadMode").value!=="cad"){$("cadCollision").textContent="신형 또는 구형 CAD를 선택하세요.";return;}if(!renderer.hasCAD()){$("cadCollision").textContent="CAD JSON을 먼저 불러오세요.";return;}playing=false;syncButton();const f=$("flow").checked?flowFrameAt(tl,flowTrack,chainClock(flowTrack,time)):frameAt(tl,time);const p=probeCAD(f);const cadBaseline=renderer.baseline();$("cadCollision").textContent="현재 자세: "+p.pairs+"쌍 / "+p.hits+" 내부점 · 정렬 기준: "+cadBaseline.pairs+"쌍 / "+cadBaseline.hits+" 내부점 · 검사점 "+p.tests+"개 (샘플 근사, 공차 검증 전, 코어 제외)";};
$("shellStyle").onchange=()=>render();
$("shellCompare").onchange=()=>{const changed=$("cadMode").value!=="magnetic";$("cadMode").value="magnetic";$("compareView").checked=$("shellCompare").checked;syncComparison();document.querySelectorAll(".compare figcaption").forEach((el,i)=>el.textContent=$("shellCompare").checked?(i?"M0.6 비대칭 곡면":"M0.5 이전 외피"):(i?"신형 자석식 큐브":"기호 회전만 · 기준"));if(changed)load();else render();};
$("assembly").onchange=()=>render();$("explode").oninput=()=>render();
for(const id of ["magnet","travel","friction"])$(id).oninput=()=>$(id+"Val").textContent=Number($(id).value).toFixed(id==="travel"?3:1);
$("mechanicalApply").onclick=load;
$("livePhysics").onchange=load;
$("hardContact").onchange=load;
$("maxPhysics").onchange=load;
$("maxQuality").onchange=load;
$("magneticCapture").onchange=load;
$("fingerTricks").onchange=load;
$("br").oninput=()=>{$("brVal").textContent=Number($("br").value).toFixed(2)+" T";};
$("requestDelay").oninput=()=>{$("requestDelayVal").textContent=Math.round(Number($("requestDelay").value)*1000)+" ms";};
$("inputVariation").oninput=()=>{$("inputVariationVal").textContent=Number($("inputVariation").value).toFixed(1);};$("cutSpec").oninput=()=>{$("cutSpecVal").textContent=$("cutSpec").value+"°";};$("newInputSeed").onclick=()=>{$("inputSeed").value=(Math.round(Number($("inputSeed").value)||0)+1)%10000;load();};
$("cutVariationDemo").onclick=()=>{$("cadMode").value="magnetic";$("profile").value="mechanical";$("livePhysics").checked=true;$("hardContact").checked=true;$("maxPhysics").checked=true;$("magneticCapture").checked=true;$("maxQuality").value="full";$("flow").checked=true;$("size").value="3";$("setup").value="";$("alg").value="R U R' U'";$("inputVariation").value="1";$("inputVariationVal").textContent="1.0";$("inputSeed").value="42";$("cutSpec").value="55";$("cutSpecVal").textContent="55°";$("requestDelay").value=".48";$("requestDelayVal").textContent="480 ms";$("magnet").value="1";$("br").value="1.25";$("travel").value=".065";$("friction").value="1";$("speed").value="1";$("clockMode").value="tps";$("speed").oninput();load();};
$("fullCutTest").onclick=()=>{playing=false;syncButton();const [first,second]=$("probePair").value.split(" "),rows=[10,20,30,35,40,45,50,55,60].map(r=>{const ds=[1,3,5].map(a=>(m09Measure(m04PairFrame(first,second,r,a)).depth*18.5).toFixed(3));return r+"°  | "+ds.join(" / ")+" mm";});$("meshContactResult").textContent="M1.9 "+first+" → "+second+" / 선행 잔여각 | 후행 1° / 3° / 5° 표본 침투\n"+rows.join("\n")+"\n고정 자세 간섭 시험입니다. 실제 자가 정렬이나 55° 코너커팅 성공을 보장하지 않습니다.";};
$("passiveCutTest").onclick=()=>{playing=false;syncButton();const alg=$("probePair").value,residual=Number($("probeResidual").value),p=m19Cut(buildTimeline(3,"",alg),residual);$("meshContactResult").textContent="M1.9 접촉 토크 방향 준정적 시험 "+alg+"\n시작 선행 잔여각 "+residual+"° / 선행 각도 "+(90-residual)+"°\n종료 선행 "+p.x.toFixed(2)+"° / 후행 "+p.y.toFixed(2)+"°\n"+(p.blocked?"접촉 걸림: 시험 중단":p.y>=89.99?"후행 90° 도달 (선행 정렬 오차 "+(90-p.x).toFixed(2)+"°)":"시험 미완료")+"\n접촉 보정 "+p.contact+"회 / 최대 승인 표본 침투 "+p.maxD.toFixed(3)+" mm\n선행 구동 없음, 자기력·탄성 유격은 이 별도 준정적 시험에서 제외. 실제 동역학 및 제조사 사양 인증 아님.";};
$("releaseAngle").oninput=()=>{$("releaseAngleVal").textContent=$("releaseAngle").value+"°";};
function showFreeRelease(on,compare=false){
  $("videoFitStatus").textContent="";
  ++solveSerial;if(solveWorker){solveWorker.terminate();solveWorker=null;const reject=solveReject;solveReject=null;reject?.(Error("자유 정렬 시험으로 교체"));}
  playing=false;$("play").disabled=false;$("message").textContent="";$("solverStatus").textContent="";$("cadMode").value="magnetic";$("shellStyle").value="gan";$("shellCompare").checked=false;$("compareView").checked=false;syncComparison();$("flow").checked=true;$("assembly").value="full";
  const start=Number($("releaseAngle").value),strength=on?Number($("magnet").value):0,br=Number($("br").value),velocity=compare?Number($("releaseVelocity").value):0,p=m10Release(start,velocity,strength,br,Number($("friction").value)),t=buildTimeline(3,"","R"),move=t.moves[0],total=p.ts.at(-1);
  tl={...t,times:[0,total],total};flowTrack={turns:[{i:0,move,start:0,end:total+1,physical:true,ts:p.ts,angles:p.angles.map(v=>Math.sign(move.angle)*v)}],cuts:[],total,profile:"release",releaseDemo:true,result:p,magneticStrength:strength,releaseStart:start};
  if(compare){const off=m10Release(start,velocity,0,br,Number($("friction").value));flowTrack.releaseComparison=true;flowTrack.offTrack={...flowTrack,result:off,releaseComparison:false,turns:[{...flowTrack.turns[0],ts:off.ts,angles:off.angles.map(v=>Math.sign(move.angle)*v)}]};$("compareView").checked=true;syncComparison();}document.querySelectorAll(".compare figcaption").forEach((el,i)=>el.textContent=compare?(i?"자석 ON":"자석 OFF"):(i?"기호 회전만 · 기준":"자석 자유 정렬 시험"));
  plan={events:[],decisions:[],taskEvents:true,stepTimes:tl.times,total,endPose:HOME_Q};timing=plan;continuous=true;time=0;reactionTrack=null;syncButton();render();
}
 $("releaseOn").onclick=()=>showFreeRelease(true);$("releaseOff").onclick=()=>showFreeRelease(false);$("releaseCompare").onclick=()=>showFreeRelease(true,true);
$("videoFit").onclick=()=>{
 ++solveSerial;if(solveWorker){solveWorker.terminate();solveWorker=null;const reject=solveReject;solveReject=null;reject?.(Error("영상 비교로 교체"));}
 playing=false;$("play").disabled=false;$("message").textContent="";$("solverStatus").textContent="";$("cadMode").value="magnetic";$("shellStyle").value="gan";$("shellCompare").checked=false;$("flow").checked=true;$("wrist").checked=false;$("assembly").value="full";
 const p=m17FitTrack(Number($("magnet").value),Number($("br").value),Number($("friction").value)),t=buildTimeline(3,"","R"),move=t.moves[0],total=p.ts.at(-1),ref={ts:M17_REF.angles.map((_,i)=>i*M17_REF.dt),angles:M17_REF.angles.map(rad)};
 tl={...t,times:[0,total],total};const turn=(p)=>({i:0,move,start:0,end:total+1,physical:true,ts:p.ts,angles:p.angles.map(x=>Math.sign(move.angle)*x)});
 flowTrack={turns:[turn(p)],cuts:[],total,profile:"release",releaseDemo:true,releaseComparison:true,videoFit:true,result:p,offTrack:{turns:[turn(ref)],result:ref}};
 plan={events:[],decisions:[],taskEvents:true,stepTimes:tl.times,total,endPose:HOME_Q};timing=plan;continuous=true;time=0;reactionTrack=null;$("compareView").checked=true;syncComparison();document.querySelectorAll(".compare figcaption").forEach((el,i)=>el.textContent=i?"물리 토크 적분 (가정)":"영상 3D 추정 각도");syncButton();render();
};
$("fitRate").onchange=()=>render();$("releaseVelocity").oninput=()=>{$("releaseVelocityVal").textContent=$("releaseVelocity").value+"°/s";};$("releaseExit").onclick=load;
$("requestAngle").oninput=()=>{$("requestAngleVal").textContent=$("requestAngle").value+"°";};
$("stressTest").onclick=()=>{$("cadMode").value="magnetic";$("profile").value="mechanical";$("livePhysics").checked=true;$("hardContact").checked=true;$("maxPhysics").checked=true;$("magneticCapture").checked=true;$("requestDelay").value=".36";$("requestDelayVal").textContent="360 ms";$("flow").checked=true;$("size").value="3";$("setup").value="";$("alg").value="R U";$("requestAngle").value="48";$("requestAngleVal").textContent="48°";$("speed").value="2";$("speedVal").textContent="2 TPS";$("assembly").value="cutaway";load();};
$("contactSweep").onclick=()=>{playing=false;syncButton();const rows=[[0,0],[0,15],[5,5],[10,10],[15,15],[25,15],[30,25]].map(([a,b])=>{const p=m04Probe(m04PairFrame("R","U",a,b),true);return `${String(a).padStart(2)}° / ${String(b).padStart(2)}° · ${p.piecePairs}쌍 · ${p.hits}점 · 최대 ${(p.maxDepth*18.5).toFixed(2)} mm`;});$("meshContactResult").textContent="R 남은 각도 / U 진행 각도 · 내부 조각 쌍 · 내부 표본점\n"+rows.join("\n")+"\n표본점에서 가장 가까운 메시 표면까지의 거리이며 전체 최대 침투량을 보장하지 않습니다.";};
function replanBody(){if(!tl||flowTrack?.releaseDemo||$("play").disabled)return;try{const raw=$("checks").value.trim(),checkpoints=raw?raw.split(",").map(v=>Number(v.trim())):null;if(checkpoints?.some(v=>!Number.isInteger(v)||v<0||v>=tl.moves.length))throw Error("Invalid checkpoint");plan=bodyPlan(tl,flowTrack,{kind:$("kind").value,target:$("target").value.trim().toLowerCase().split(/\s+/),checkpoints,view:qpose([pitch,yaw,0]),enabled:$("bodyInspection").checked,lookAhead:$("lookAhead").checked&&$("flow").checked,style:$("bodyStyle").value});timing=plan;$("message").textContent="";$("decisions").textContent=plan.decisions.map(d=>`${d.i}수 직전 · ${d.reason}${d.angle?" · "+d.angle.toFixed(1)+"°":""}`).join("\n");render();}catch(e){$("message").textContent=e.message;}}
$("bodyInspection").onchange=replanBody;$("bodyStyle").onchange=replanBody;$("lookAhead").onchange=replanBody;$("target").onchange=replanBody;$("checks").onchange=replanBody;
$("bodyCurrentCompare").onclick=()=>{if(!tl||flowTrack?.releaseDemo||$("play").disabled)return;playing=false;syncButton();$("bodyInspection").checked=true;$("bodyStyle").value="velocity";$("bodyOnlyCompare").checked=true;$("wrist").checked=false;if(Number($("strength").value)===0){$("strength").value="1";$("strengthVal").textContent="1.00×";}time=0;$("bodyOnlyCompare").onchange();replanBody();};
$("bodyOnlyCompare").onchange=()=>{if($("bodyOnlyCompare").checked){$("compareView").checked=true;$("shellCompare").checked=false;}syncComparison();render();};
$("bodyInspectionDemo").onclick=()=>{const ready=physicalPreset(3,"R U F2 L D B R2","R U R' U'",{body:true});return ready;};
$("profile").onchange=load;
function syncComparison(){
  const compare=$("compareView").checked;
  if(!flowTrack?.releaseDemo)document.querySelectorAll(".compare figcaption").forEach((el,i)=>el.textContent=$("bodyOnlyCompare").checked?(i?"동일 물리 경로 · 본체 탐색 ON":"동일 물리 경로 · 본체 탐색 OFF"):(i?"신형 자석식 큐브":"기호 회전만 · 기준"));
  canvases[0].parentElement.hidden=!compare;
  canvases[1].parentElement.parentElement.style.gridTemplateColumns=compare?"1fr 1fr":"minmax(0, 520px)";
  canvasSizes.clear();
}
$("compareView").onchange=()=>{syncComparison();render();};
$("strength").oninput=()=>{$("strengthVal").textContent=Number($("strength").value).toFixed(2)+"×";render()};
$("speed").oninput=()=>{$("speedVal").textContent=$("speed").value+($("clockMode").value==="model"&&flowTrack?.profile==="mechanical"?"×":" TPS");if(tl){render();$("rhythmDetails").textContent=tl.moves.map((m,i)=>`${i+1}. ${m.token} · ${((tl.times[i+1]-tl.times[i])*1000/playbackRate()).toFixed(0)} ms · ${tl.rhythm?.find(g=>g.first<=i&&g.last>=i)?.name||(tl.reference?"영상 주석":"일반")}`).join("\n");}};
$("clockMode").onchange=()=>{$("speed").oninput();};
$("referenceTiming").onchange=load;
$("load").onclick=load;$("size").onchange=load;$("mode").onchange=load;
$("kind").onchange=()=>{$("target").value=$("kind").value==="center"?"white":"white green";replanBody()};
function sample(setup,target="yellow orange"){return physicalPreset(3,setup,"R U R' U' F R U R' U' F' R U2 R'");}
$("caseA").onclick=()=>sample("");$("caseB").onclick=()=>sample("R U F2 L D B R2");$("caseC").onclick=()=>sample("R U F2 L D B R2","white green");
$("case4").onclick=()=>{$("size").value="4";$("kind").value="edge";$("target").value="yellow orange";$("checks").value="";$("setup").value="Rw U2 Fw D Lw B";$("alg").value="Rw U Rw' U' Fw D Rw2 x U2 y' 2R 2R'";load()};
$("taskDemo").onclick=()=>{
  $("size").value="3";$("setup").value="R U F2 L D B R2";$("alg").value="R U R' U' F R U R' U' F' R U2 R'";
  $("referenceTiming").checked=false;$("mode").value="continuous";$("flow").checked=true;$("profile").value="rhythm";$("lookAhead").checked=true;
  $("kind").value="edge";$("target").value="white green";$("checks").value="";$("strength").value="1";$("strengthVal").textContent="1.00×";
  $("speed").value="6";$("speedVal").textContent="6 TPS";yaw=goalYaw=-34;pitch=goalPitch=33;load();
};
function physicalPreset(n,setup,alg,{body=false}={}){
  if(n!==3){$("message").textContent="이 기구 실험판은 3×3 전용입니다.";return Promise.resolve(false);}
  $("size").value="3";$("setup").value=setup;$("alg").value=alg;$("referenceTiming").checked=false;
  $("mode").value="continuous";$("flow").checked=true;$("profile").value="mechanical";$("cadMode").value="magnetic";
  $("livePhysics").checked=true;$("hardContact").checked=true;$("maxPhysics").checked=true;$("magneticCapture").checked=true;
  $("kind").value="edge";$("target").value="white green";$("checks").value="";$("wrist").checked=false;
  if(body){$("target").value="white red";$("bodyStyle").value="velocity";$("bodyInspection").checked=true;$("lookAhead").checked=true;$("strength").value="1";$("strengthVal").textContent="1.00×";$("bodyOnlyCompare").checked=true;$("maxQuality").value="full";$("speed").value="1";$("clockMode").value="tps";$("speedVal").textContent="1 TPS";yaw=goalYaw=-34;pitch=goalPitch=33;} $("shellStyle").value="gan";$("assembly").value="full";
  $("shellCompare").checked=false;$("compareView").checked=body;syncComparison();
  return load();
}
function rhythmDemo(n,setup,alg){return physicalPreset(n,setup,alg);}
$("f2lDemo").onclick=()=>rhythmDemo(3,"R U R' U'","U R U' R' U' L' U L R' F R F'");
$("pllDemo").onclick=()=>rhythmDemo(3,"","R U R' U' R' F R2 U' R' U' R U R' F'");
$("wideDemo").onclick=()=>rhythmDemo(4,"Rw U2 Fw D Lw B","Rw U Rw' U' Fw D Rw2 U2 Rw' U");
function referenceDemo(slow=false){
  $("wrist").checked=false; // preserve the already approved reference motion
  $("compareView").checked=false;syncComparison();
  $("size").value="3";$("kind").value="edge";$("target").value="white green";$("checks").value="";
  $("setup").value="x' z";$("alg").value=referenceAlg;$("referenceTiming").checked=true;
  $("mode").value="continuous";$("flow").checked=true;$("profile").value="flick";
  $("strength").value="0";$("strengthVal").textContent="0.00×";
  $("speed").value=slow?"3.5":"14.25";$("speedVal").textContent=$("speed").value+" TPS";
  yaw=goalYaw=-27;pitch=goalPitch=6;load();
}
$("referenceDemo").onclick=()=>referenceDemo(false);
$("referenceSlow").onclick=()=>referenceDemo(true);
async function pairDemo(n,alg){
  await physicalPreset(n,"",alg);
  // Begin at the first frame, not midway through a stale path.
}
$("pair3").onclick=()=>pairDemo(3,"R U");
$("pair4").onclick=()=>pairDemo(4,"Rw U");
$("cutSeek").oninput=()=>{if(!continuous||!$("flow").checked||flowTrack.cuts.length!==1)return;playing=false;syncButton();const c=flowTrack.cuts[0];time=chainDisplayTime(flowTrack,c.start+(c.end-c.start)*Number($("cutSeek").value)/100);render();};
$("cutDemo").onclick=()=>{
  $("wrist").checked=false;
  $("compareView").checked=true;syncComparison();
  $("size").value="3";$("kind").value="edge";$("target").value="white green";$("checks").value="";
  $("setup").value="";$("alg").value="R U R' U' R U R' U'";$("mode").value="continuous";
  $("flow").checked=true;$("profile").value="flick";$("strength").value="0";$("strengthVal").textContent="0.00×";
  $("speed").value="4";$("speedVal").textContent="4 TPS";load();
};
$("jumpCut").onclick=()=>{
  if(!continuous||!flowTrack?.cuts.length){$("message").textContent="현재 알고리즘에는 허용된 코너커팅 구간이 없습니다.";return;}
  $("flow").checked=true;playing=false;syncButton();
  const cuts=flowTrack.cuts;
  const c=cuts.find(x=>x.start>time+.001)||cuts[0];
  time=chainDisplayTime(flowTrack,c.start+(c.end-c.start)*.52);render();
};
$("jumpInspection").onclick=()=>{
  if(!plan?.events.length){$("message").textContent="현재 조건에서는 추가 탐색이 필요하지 않습니다.";return;}
  playing=false;syncButton();
  const starts=plan.events.map(e=>plan.bodyTrace?e.start:timing.stepTimes[e.i]);
  const next=starts.findIndex(t=>t>time+.03);
  const i=next<0?0:next;
  const start=starts[i],end=plan.bodyTrace?plan.events[i].arrive:timing.stepTimes[plan.events[i].i+1];
  time=continuous&&$("flow").checked?chainDisplayTime(flowTrack,start+(end-start)*.8):start+(end-start)*.8;render();
};
$("resetView").onclick=()=>{goalYaw=-34;goalPitch=33;schedule()};
document.querySelectorAll("[data-alg]").forEach(b=>b.onclick=()=>physicalPreset(b.textContent==="4×4 wide"?4:3,"",b.dataset.alg));
for(const c of canvases){
  c.addEventListener("pointerdown",e=>{if(pointer!==null||e.button!==0)return;pointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;c.setPointerCapture(pointer)});
  c.addEventListener("pointermove",e=>{if(e.pointerId!==pointer)return;goalYaw+=(e.clientX-lastX)*.4;goalPitch=clamp(goalPitch+(e.clientY-lastY)*.4,-80,80);lastX=e.clientX;lastY=e.clientY;schedule()});
  for(const event of ["pointerup","pointercancel","lostpointercapture"])c.addEventListener(event,e=>{if(e.pointerId===pointer)pointer=null});
}
const sizeObserver=new ResizeObserver(entries=>{for(const e of entries||[])canvasSizes.set(e.target,e.contentRect);render();});
for(const c of canvases)sizeObserver.observe(c);
document.addEventListener("visibilitychange",()=>{last=performance.now();fpsStart=0;fpsFrames=0;});
// Initialize the normal playback explicitly, even if the browser restores form values.
$("mode").value="continuous";$("flow").checked=true;$("profile").value="mechanical";$("livePhysics").checked=true;$("hardContact").checked=true;$("wrist").checked=false;$("lookAhead").checked=false;$("bodyInspection").checked=true;$("bodyStyle").value="velocity";$("strength").value="1";$("strengthVal").textContent="1.00×";$("cubeModel").value="modern"; $("cadMode").value="magnetic";$("maxPhysics").checked=true;$("magneticCapture").checked=true;$("fingerTricks").checked=true;$("shellStyle").value="gan";$("shellCompare").checked=false;$("compareView").checked=false;syncComparison();load();
fetch("./cad/deckard/meshes.json").then(r=>{if(!r.ok)throw Error("아직 CAD 자동 빌드 미완료");return r.json()}).then(loadCAD).catch(e=>{$("cadStatus").textContent="CAD 자동 로딩 미완료 · JSON 파일을 직접 불러올 수 있습니다. ("+e.message+")";});


