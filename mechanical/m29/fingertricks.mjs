// Mechanical Lab M2.9 · fingertricks
import { rad, clamp, smooth } from "./math.mjs";

// Vary the requested finger action, never the rendered geometry.
// Early, middle and late are input intentions, not guaranteed cutting angles.
function m18Input(i,seed,variation,delay,cutSpec=55){
 const rand=k=>{let x=(Math.imul(i+1,0x9e3779b1)^Math.imul(seed+1,0x85ebca6b)^Math.imul(k+1,0xc2b2ae35))>>>0;x^=x>>>16;x=Math.imul(x,0x7feb352d);x^=x>>>15;x=Math.imul(x,0x846ca68b);x^=x>>>16;return (x>>>0)/4294967296;};
 const u=rand(4),style=u<.33?"early":u<.67?"middle":"late",v=clamp(variation,0,1.5),mix=(a,b)=>a+(b-a)*Math.min(1,v);
 if(!v)return {delay,ramp:0,gain:1,confirm:3,requestCap:cutSpec,entryFloor:1,style:"uniform"};
 const cap=style==="early"?cutSpec*(.80+.20*rand(5)):style==="middle"?Math.min(cutSpec,16+12*rand(5)):Math.min(cutSpec,2+9*rand(5));
 return {style,delay:Math.max(.10,delay*mix(1,style==="early"?.55:style==="middle"?.85:1.08)),requestCap:clamp(mix(cutSpec,cap),0,cutSpec),ramp:mix(0,style==="early"?.14+.13*rand(1):style==="middle"?.045+.065*rand(1):.02+.045*rand(1)),entryFloor:mix(1,style==="early"?.13+.10*rand(2):.35+.25*rand(2)),gain:1+v*(rand(2)-.5)*.14,confirm:style==="early"?2:1};
}
function m18Entry(a,clock){const f=a.entryFloor??.35;return a.entryRamp?(f+(1-f)*smooth(clamp((clock-a.start)/a.entryRamp,0,1))):1;}
// M2.9: face-specific fingertrick profiles, 180-degree double-flick modulation,
// and natural magnetic detent overshoot/snap-back. Uncalibrated relative parameters.
const M29_PROFILES={
 U:{label:"검지 플릭",peak:3.20,accel:38,rampScale:.72,releaseErr:rad(42),overshoot:rad(6.0),doubleBeat:true,dipFloor:.44,primeBias:.97,baseBias:1.03},
 D:{label:"약지 플릭",peak:2.85,accel:33,rampScale:.84,releaseErr:rad(38),overshoot:rad(5.0),doubleBeat:true,dipFloor:.48,primeBias:1.04,baseBias:.96},
 R:{label:"손목 회전",peak:2.65,accel:30,rampScale:.92,releaseErr:rad(34),overshoot:rad(4.5),doubleBeat:false,dipFloor:.72,primeBias:1.01,baseBias:1.03},
 L:{label:"왼손 손목",peak:2.48,accel:28,rampScale:.98,releaseErr:rad(32),overshoot:rad(4.0),doubleBeat:false,dipFloor:.72,primeBias:.96,baseBias:1.00},
 F:{label:"전면 푸시",peak:2.35,accel:25,rampScale:1.10,releaseErr:rad(28),overshoot:rad(3.5),doubleBeat:false,dipFloor:.68,primeBias:.97,baseBias:1.02},
 B:{label:"후면 플릭",peak:2.18,accel:22,rampScale:1.22,releaseErr:rad(26),overshoot:rad(2.8),doubleBeat:true,dipFloor:.54,primeBias:.98,baseBias:.96}
};
function m29FingerProfile(move){
 if(move.whole)return {label:"전체 회전",peak:2.05,accel:18,rampScale:1.15,releaseErr:0,overshoot:0,doubleBeat:false,dipFloor:1,bias:1};
 const p=M29_PROFILES[move.face]||M29_PROFILES.R,prime=move.token.includes("'");
 return {...p,bias:prime?p.primeBias:p.baseBias};
}
function m29DesiredSpeed(a,clock,fingerTricks=true){
 const err=a.goal-a.x;
 if(!fingerTricks)return Math.sign(err)*Math.min(2.3,Math.sqrt(28*Math.abs(err)),24*Math.abs(err))*(a.gain||1)*m18Entry(a,clock);
 const p=a.finger||m29FingerProfile(a.move);
 let mod=p.bias;
 if(a.move.amount===2&&!a.move.whole){
  const deg=a.x*180/Math.PI;
  const dip=1-(1-p.dipFloor)*Math.exp(-(((deg-88)/(p.doubleBeat?12:15))**2));
  const beatGain=p.doubleBeat?(deg<88?1.04:1.10):1.08;
  mod*=dip*beatGain;
 }
 return Math.sign(err)*Math.min(p.peak*mod,Math.sqrt(p.accel*mod*Math.abs(err)),24*Math.abs(err))*(a.gain||1)*m18Entry(a,clock);
}

export { m18Input, m18Entry, M29_PROFILES, m29FingerProfile, m29DesiredSpeed };
