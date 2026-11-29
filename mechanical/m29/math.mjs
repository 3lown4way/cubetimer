// Mechanical Lab M2.9 · math


// Independent NxN state + experimental grip-pose planner. No cubing.js dependency.
const rad = d => d*Math.PI/180;
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const smooth = t => t*t*(3-2*t);
const rotate = (v,a,t) => {
  const [x,y,z]=v,c=Math.cos(t),s=Math.sin(t);
  return a===0?[x,c*y-s*z,s*y+c*z]:a===1?[c*x+s*z,y,c*z-s*x]:[c*x-s*y,s*x+c*y,z];
};
const FACES=[[0,1,"#cf302e"],[0,-1,"#f58b27"],[1,1,"#f7f7f7"],[1,-1,"#f4d331"],[2,1,"#24aa57"],[2,-1,"#2463cf"]];
const unit=(a,s)=>[0,1,2].map(i=>i===a?s:0);
const mul=(a,b)=>[a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],
a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],
a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],
a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
const qaxis=(a,t)=>[Math.cos(t/2),...unit(a,Math.sin(t/2))];
const qpose=([x,y,z])=>mul(qaxis(2,rad(z)),mul(qaxis(1,rad(y)),qaxis(0,rad(x))));
function qrotate(q,v){return mul(mul(q,[0,...v]),[q[0],-q[1],-q[2],-q[3]]).slice(1);}
function slerp(a,b,t){
  let dot=a.reduce((s,v,i)=>s+v*b[i],0);
  if(dot<0){b=b.map(v=>-v);dot=-dot;}
  if(dot>0.9995){const q=a.map((v,i)=>v+(b[i]-v)*t),l=Math.hypot(...q);return q.map(v=>v/l);}
  const theta=Math.acos(clamp(dot,-1,1)),s=Math.sin(theta);
  return a.map((v,i)=>(v*Math.sin((1-t)*theta)+b[i]*Math.sin(t*theta))/s);
}
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const HOME_Q=[1,0,0,0];
const angularDistance=(a,b)=>2*Math.acos(clamp(Math.abs(a.reduce((v,x,i)=>v+x*b[i],0)),0,1))*180/Math.PI;
const easePose=u=>{u=clamp(u,0,1);return u*u*u*(10+u*(-15+6*u));};
const transitionAt=(from,to,u)=>slerp(from,to,easePose(u));
const axes=FACES.map(([a,s])=>[a,s]);
const add=(a,b)=>a.map((v,i)=>v+b[i]),scale=(a,s)=>a.map(v=>v*s);

export { rad, clamp, smooth, rotate, FACES, unit, mul, qaxis, qpose, qrotate, slerp, dot3, cross3, HOME_Q, angularDistance, easePose, transitionAt, axes, add, scale };
