import { buildTimeline } from "./cube-core.mjs";
import { simulateMechanical } from "./solver.mjs";
self.onmessage=e=>{try{const {n,setup,alg,settings}=e.data,t=buildTimeline(n,setup,alg),p=simulateMechanical(t,{...settings,progress:(done,total)=>self.postMessage({progress:done,count:total})}),track={...p.track,turns:p.track.turns.map(({move,...a})=>a)};self.postMessage({times:p.timeline.times,total:p.timeline.total,track});}catch(e){self.postMessage({error:e.message});}};
