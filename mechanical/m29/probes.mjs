// Mechanical Lab M2.9 · probes
import { rad, clamp } from "./math.mjs";
import { buildTimeline } from "./cube-core.mjs";
import { M09_LIMIT, m09Zero } from "./legacy-physics.mjs";
import { m09Query } from "./contact.mjs";
import { m10Magnetic } from "./magnetism.mjs";

// M1.7: single observed 12-frame segment from dltkk_video 2.mp4,
// frames 1077..1088, 30 fps file, assumed 8x slow motion.
// Values are relative pose estimates, not direct measurements of torque.
const M17_REF={angles:[0,-1.5992729056864392,2.374461488787728,8.364426555858111,13.879035819901171,15.649136989290131,25.055431273401563,42.979001935556205,51.65047253754415,60.775102272109535,71.98324371161846,81.56066151438613],body:[0,5.967640348064814,11.279066062147153,12.994061070124193,14.320679113089838,17.382581656049634,17.50592577296073,15.969309261055608,16.699520066333985,16.728732873845807,16.58406664700748,16.43021469961033],weights:[0,1,1,1,1,.15,.3,1,1,1,1,1],dt:1/240,torque:[.0366243443407131,.02541252975348297],I:1.3e-5};
let m17TorqueGrid=null;
function m17FitTrack(strength=1,br=1.25,friction=1){
 const t=buildTimeline(3,"","R"),move=t.moves[0],z=t.frames[0].map(()=>0),flex=z.map(m09Zero),dt=1/1920,I=M17_REF.I,ts=[0],angles=[0],velocities=[0],forces=[0],magnetic=[0];
 // The fit is at default settings; changes to sliders are sensitivity
 // experiments using exactly the same fitted external input, not a refit.
 const key=strength+":"+br;
 if(!m17TorqueGrid||m17TorqueGrid.key!==key)m17TorqueGrid={key,values:Array.from({length:481},(_,i)=>m10Magnetic(t,[{i:0,move,x:rad(i/4-10),v:0}],z,flex,strength,br).torques[0])};
 const grid=m17TorqueGrid.values,mag=x=>{const u=clamp((x*180/Math.PI+10)*4,0,479.999),k=Math.floor(u);return grid[k]+(grid[k+1]-grid[k])*(u-k)};
 let x=0,v=0;
 for(let i=0;i<88;i++){const time=(i+.5)*dt,drive=M17_REF.torque[0]*Math.exp(-.5*((time-.009)/.006)**2)+M17_REF.torque[1]*Math.exp(-.5*((time-.024)/.0045)**2),m=mag(x);v+=(drive+m-friction*(.00016*v+.000035*Math.tanh(v/.08)))/I*dt;x+=v*dt;ts.push((i+1)*dt);angles.push(x);velocities.push(v);forces.push(drive);magnetic.push(m);}
 const errors=M17_REF.angles.map((y,i)=>angles[i*8]*180/Math.PI-y),rmse=Math.sqrt(errors.reduce((s,v,i)=>s+M17_REF.weights[i]*v*v,0)/M17_REF.weights.reduce((s,v)=>s+v,0));
 return {ts,angles,velocities,forces,magnetic,rmse,final:x*180/Math.PI,peakTorque:Math.max(...magnetic.map(Math.abs)),maxAngle:Math.max(...angles)*180/Math.PI};
}


// Seeded finger-input variation, never a random displacement of cube geometry.
// 55 degrees is an input ceiling, not certified corner-cutting capacity.

// Quasi-static, geometry-based contact probe. The first layer is not driven.
// Contact torque sign selects the permitted local correction; this is not
// a time-accurate dynamic test or a certification of corner-cutting capacity.
function m19Cut(t,residual){
 const z=t.frames[0].map(()=>0),f=z.map(m09Zero),a=t.moves.map((move,i)=>({i,move,x:rad(i?0:90-residual),v:0,goal:Math.PI/2})),ts=[0],xs=[[a[0].x,0]],dt=1/120;
 let maxD=0,contact=0,blocked=0;
 const query=(x,y,forces=false)=>{a[0].x=x;a[1].x=y;return m09Query(t,a,z,f,{forces,limit:M09_LIMIT});};
 let x=a[0].x,y=0;
 for(let k=0;k<720&&y<Math.PI/2-1e-7;k++){
  let target=Math.min(Math.PI/2,y+rad(.5)),q=query(x,target,true),nx=x,ny=target;
  if(q.depth>M09_LIMIT){
   contact++;const sign=Math.sign(q.torques[0]);let ok=false;
   for(const dy of [.5,.25,.125,.0625]){
    ny=Math.min(Math.PI/2,y+rad(dy));const p=query(x,ny,true);
    if(p.depth<=M09_LIMIT){nx=x;q=p;ok=true;break;}
    const dir=Math.sign(p.torques[0])||sign;
    for(const dx of [.25,.5,1,1.5,2]){
     nx=clamp(x+dir*rad(dx),0,Math.PI/2);
     if(nx===x)continue;
     if(query((x+nx)/2,(y+ny)/2).depth>M09_LIMIT)continue;
     const v=query(nx,ny);if(v.depth<=M09_LIMIT){q=v;ok=true;break;}
    }
    if(ok)break;
   }
   if(!ok){blocked++;break;}
  }
  maxD=Math.max(maxD,q.depth);x=nx;y=ny;ts.push(ts.at(-1)+dt);xs.push([x,y]);
 }
 return {x:x*180/Math.PI,y:y*180/Math.PI,maxD:maxD*18.5,contact,blocked,ts,xs};
}


export { M17_REF, m17TorqueGrid, m17FitTrack, m19Cut };
