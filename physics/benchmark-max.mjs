import fs from "node:fs";
import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {buildTimeline,flowFrameAt} from "../mechanical/m29/cube-core.mjs";
import {simulateMechanical} from "../mechanical/m29/solver.mjs";
import {setContactKernelEnabled} from "../mechanical/m29/contact.mjs";
import {bodyPlan} from "../mechanical/m29/body-motion.mjs";
const settings={"meshContact":true,"liveContact":true,"constrained":true,"maxMode":true,"magneticCapture":true,"fastMax":false,"seed":42};
const legacy=fs.readFileSync(new URL("../mechanical-lab-m29-legacy.html",import.meta.url),"utf8").match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const reference=new Function("WebAssembly","atob",legacy.split("const $=id")[0]+"\nconst axes=FACES.map(([a,s])=>[a,s]);\n"+legacy.slice(legacy.indexOf("const gpuViews"),legacy.indexOf("function drawGPU"))+"\nreturn {buildTimeline,simulateMechanical,bodyPlan};")(undefined,undefined);
function calc(enabled,alg,fingerTricks=true){setContactKernelEnabled(enabled);const t=buildTimeline(3,"",alg),start=performance.now(),p=simulateMechanical(t,{...settings,fingerTricks}),ms=performance.now()-start;assert.deepEqual(flowFrameAt(p.timeline,p.track,p.timeline.total).cubies,t.frames.at(-1));if(enabled){assert.ok(p.track.kernel.calls>0,"WASM did not execute");assert.ok(!p.track.kernel.fault,p.track.kernel.fault);}return {ms,p};}
function compare(a,b){if(Array.isArray(a)){assert.equal(a.length,b.length);a.forEach((v,i)=>compare(v,b[i]));}else if(typeof a==="number")assert.ok(Math.abs(a-b)<1e-9,"numeric discrepancy "+a+" / "+b);else assert.equal(a,b);}
const fields=["total","projectionQueries","sweepTests","releaseCount","assistCount","maxAcceptedDepth","traceT","traceD","traceF","traceCenter","traceFlex","traceMagnetic","maxOvershoot","doubleFlickCount"];
function parity(a,b){for(const k of fields)compare(a.track[k],b.track[k]);compare(a.track.turns.map(x=>x.angles),b.track.turns.map(x=>x.angles));}
const results=[];
for(const [alg,on] of [["R U",true],["R U R' U'",true],["U2",true],["R U",false]]){
 const js=calc(false,alg,on),wasm=calc(true,alg,on),original=reference.simulateMechanical(reference.buildTimeline(3,"",alg),{...settings,fingerTricks:on});
 parity(js.p,wasm.p);parity(original,js.p);
 const options={target:["white","green"],style:"velocity",lookAhead:false};
 assert.deepEqual(reference.bodyPlan(original.timeline,original.track,options).bodyTrace,bodyPlan(js.p.timeline,js.p.track,options).bodyTrace);
 results.push({alg,on,jsMs:js.ms,wasmMs:wasm.ms,checks:wasm.p.track.projectionQueries,kernel:wasm.p.track.kernel});
}
console.log(JSON.stringify(results,null,2));fs.writeFileSync("mechanical-bench-status.txt","Modular parity passed; RU "+results[0].wasmMs.toFixed(0)+"ms; 4 cases");
