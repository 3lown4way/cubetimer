// Mechanical Lab M2.9 · renderer
import { rad, clamp, rotate, unit, qrotate, dot3, cross3, axes, add, scale } from "./math.mjs";
import { solved } from "./cube-core.mjs";
import { displayPalette, rgbCache, faceMesh, mechanicalMeshes, internalAssembly, modernPalette, chassisRGB, mouldedCap, modernInstances, coreMesh, cadTransform, cadInverse, M03, magneticMeshes, m03Plastic, magneticAssembly, sculptedPatch, ganShellPatch, coreRGB } from "./geometry.mjs";

function createRenderer({$,canvases,canvasSizes,getView,getSize,onRender}){
const gpuViews=new Map();
function drawFallback(canvas,frame,pose,position=[0,0,0]){
  const box=canvasSizes.get(canvas)||canvas.getBoundingClientRect(),dpr=Math.min(1.5,devicePixelRatio||1,640/Math.max(1,box.width,box.height));
  const w=Math.round(box.width*dpr),h=Math.round(box.height*dpr);
  if(!w||!h)return;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const ctx=canvas.getContext("2d");ctx.clearRect(0,0,w,h);
  const view=getView(), project=v=>qrotate(view,qrotate(pose,v));
  const displacement=qrotate(view,position),size=Math.min(w,h)*.48/getSize(), half=.489;
  const polys=[];
  for(const c of frame.cubies){
    const turning=frame.move?.selected(c.p), transform=v=>project(turning?rotate(v,frame.move.axis,frame.angle):v);
    const p=scale(c.p,.5);
    for(let i=0;i<6;i++){
      const [axis,side]=axes[i],n=scale(c.b[axis],side);
      const u=c.b[(axis+1)%3],v=c.b[(axis+2)%3];
      const normal=transform(n);if(normal[2]<.015)continue;
      const center=add(p,scale(n,half)),corner=(a,b,r)=>transform(add(center,add(scale(u,a*r),scale(v,b*r))));
      const pts=[corner(-1,-1,half),corner(1,-1,half),corner(1,1,half),corner(-1,1,half)];
      const col=c.colors[i], inner=half*.91;
      const sticker=[corner(-1,-1,inner),corner(1,-1,inner),corner(1,1,inner),corner(-1,1,inner)];
      polys.push({pts,sticker,col,depth:pts.reduce((a,b)=>a+b[2],0)/4,light:.88+.12*normal[2]});
    }
  }
  polys.sort((a,b)=>a.depth-b.depth);
  const drawPoly=(pts,color)=>{ctx.beginPath();pts.forEach((p,i)=>{const x=w/2+(p[0]+displacement[0])*size,y=h/2-(p[1]+displacement[1])*size;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath();ctx.fillStyle=color;ctx.fill()};
  for(const p of polys){drawPoly(p.pts,displayPalette.get(p.col)||"#c7c9c7");ctx.globalAlpha=1-p.light;drawPoly(p.pts,"#000");ctx.globalAlpha=1}
}

const VS="#version 300 es\n"+
"layout(location=0) in vec3 vert;layout(location=1) in vec3 normal;layout(location=2) in vec3 pos;layout(location=3) in vec3 bx;layout(location=4) in vec3 by;layout(location=5) in vec3 bz;layout(location=6) in vec3 rgb;uniform mat3 view;uniform mat3 modelPose;uniform vec3 modelPosition;uniform vec2 lens;uniform float distance;out vec3 N;out vec3 C;out vec3 P;void main(){mat3 basis=mat3(bx,by,bz);vec3 p=view*(modelPose*(pos+basis*vert)+modelPosition);N=view*modelPose*basis*normal;C=rgb;P=p-vec3(0.,0.,distance);float d=-P.z;float near=.1;float far=100.;gl_Position=vec4(P.x*lens.x,P.y*lens.y,((far+near)/(far-near))*d-2.*far*near/(far-near),d);}";
const FS="#version 300 es\nprecision highp float;\n"+
"in vec3 N;in vec3 C;in vec3 P;out vec4 color;void main(){vec3 n=normalize(N);float key=max(0.,dot(n,normalize(vec3(-.55,.85,1.4))));float fill=max(0.,dot(n,normalize(vec3(.8,-.3,.8))));vec3 eye=normalize(-P);vec3 halfv=normalize(eye+normalize(vec3(-.55,.85,1.4)));float spec=pow(max(0.,dot(n,halfv)),45.)*.14;float broad=pow(max(0.,dot(n,halfv)),9.)*.035;vec3 c=C*(.72+.25*key+.075*fill)+vec3(spec+broad);color=vec4(clamp(c,0.,1.),1.);}";
function compile(gl,kind,source){
  const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s)||"Shader compile failed");
  return s;
}
function createGPU(canvas){
  const gl=canvas.getContext("webgl2",{alpha:true,antialias:true,premultipliedAlpha:false,depth:true});
  if(!gl)return null;
  const program=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,VS),fs=compile(gl,gl.FRAGMENT_SHADER,FS);
  gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||"Shader link failed");
  gl.deleteShader(vs);gl.deleteShader(fs);
  function mesh(vertices){
    const vao=gl.createVertexArray(),vb=gl.createBuffer(),ib=gl.createBuffer();
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);}
    gl.bindBuffer(gl.ARRAY_BUFFER,ib);
    for(let i=2;i<=6;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,60,(i-2)*12);gl.vertexAttribDivisor(i,1);}
    gl.bindVertexArray(null);return {vao,ib,count:vertices.length/6};
  }
  const face=mesh(faceMesh),core=mesh(coreMesh);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);
  return {gl,program,face,core,mesh,capMeshes:new Map(),view:gl.getUniformLocation(program,"view"),modelPose:gl.getUniformLocation(program,"modelPose"),modelPosition:gl.getUniformLocation(program,"modelPosition"),lens:gl.getUniformLocation(program,"lens"),distance:gl.getUniformLocation(program,"distance")};
}
function cubeInstances(frame){
  const surfaces=[];
  for(const c of frame.cubies){
    const turning=frame.move?.selected(c.p);
    const turn=v=>turning?rotate(v,frame.move.axis,frame.angle):v;
    const p=turn(c.p.map(x=>x*.5)),b=c.b.map(turn);
    for(let j=0;j<6;j++){
      const color=rgbCache.get(c.colors[j]),[axis,side]=axes[j];
      const normal=b[axis].map(x=>x*side),u=b[(axis+1)%3],v=b[(axis+2)%3].map(x=>x*side);
      surfaces.push(...p,...u,...v,...normal,...color);
    }
  }
  return new Float32Array(surfaces);
}

// CAD assets generated from upstream OpenSCAD, in original assembly coordinates (mm).
let cadAsset=null,cadVersion=0,cadBaseline=null;
const cadNames=["core","center","edge","corner"];
const cadRefs={center:[0,0,-1],edge:[0,1,-1],corner:[1,1,-1]};
const cadPerms=[];
for(const a of [0,1,2])for(const b of [0,1,2])if(a!==b){
 const c=3-a-b;
 for(const s of [-1,1])for(const t of [-1,1]){
   const x=unit(a,s),y=unit(b,t),z=cross3(x,y);cadPerms.push([x,y,z]);
 }
}
function prepareCAD(data){
 if(data?.format!=="deckard-cad-v1"||data.widthMm!==57)throw Error("지원하지 않는 CAD 형식");
 const parts={};
 for(const name of cadNames){
   const p=data.parts?.[name],v=p?.vertices,f=p?.faces;
   if(!Array.isArray(v)||!Array.isArray(f)||v.length%3||f.length%3||v.length>300000||f.length>600000||!v.every(Number.isFinite)||!f.every(i=>Number.isInteger(i)&&i>=0&&i<v.length/3))throw Error("잘못된 CAD 메시: "+name);
   const vertices=Array.from({length:v.length/3},(_,i)=>v.slice(3*i,3*i+3).map(x=>x/19));
   const tri=[],groups=new Map(),ref=cadRefs[name]||[0,0,0];
   for(let i=0;i<f.length;i+=3){
      const a=vertices[f[i]],b=vertices[f[i+1]],c=vertices[f[i+2]],e=b.map((v,k)=>v-a[k]),g=c.map((v,k)=>v-a[k]),n0=cross3(e,g),l=Math.hypot(...n0);
      if(l<1e-10)continue;
      const n=n0.map(v=>v/l),mid=a.map((x,k)=>(x+b[k]+c[k])/3);
      // Assign colors only to exposed surfaces; the original CAD solid is unchanged.
      let face=-1,score=0;
      for(let k=0;k<3;k++)if(ref[k]&&mid[k]*ref[k]>1.26&&n[k]*ref[k]>.37&&n[k]*ref[k]>score){face=k*2+(ref[k]<0?1:0);score=n[k]*ref[k];}
      if(!groups.has(face))groups.set(face,[]);
      groups.get(face).push(...a,...n,...b,...n,...c,...n);
      tri.push({a,e,g});
   }
   parts[name]={vertices,tri,groups:[...groups].map(([face,v])=>({face,mesh:new Float32Array(v)})),min:[0,1,2].map(k=>Math.min(...vertices.map(v=>v[k]))),max:[0,1,2].map(k=>Math.max(...vertices.map(v=>v[k])))};
 }
 return parts;
}
function cadPieceInstances(frame,mode,explode){
 const instances=[];
 for(const c of frame.cubies){
   const count=c.colors.filter(v=>v!=="#202124").length,name=count===1?"center":count===2?"edge":"corner";
   if(mode==="core"&&count!==1)continue;
   const target=[0,1,2].map(a=>c.colors[2*a]!=="#202124"?1:c.colors[2*a+1]!=="#202124"?-1:0);
   const basis0=cadPerms.find(b=>cadTransform(b,cadRefs[name]).every((v,k)=>v===target[k]));
   if(!basis0)continue;
   const moving=frame.move?.selected(c.p),turn=v=>moving?rotate(v,frame.move.axis,frame.angle):v;
   const cb=c.b.map(turn),basis=basis0.map(v=>cadTransform(cb,v));
   const radial=turn(c.p);if(mode==="cutaway"&&radial[2]>1)continue;
   const len=Math.hypot(...radial)||1,offset=radial.map(v=>v/len*explode);
   instances.push({name,basis0,basis,offset,colors:c.colors});
 }
 return instances;
}
function drawCAD(gpu,frame,mode,explode,drawInstances){
 const core=cadAsset.core,whole=frame.active?.find(a=>a.move.whole)||(frame.move?.whole?{move:frame.move,angle:frame.angle}:null),basis=[0,1,2].map(i=>whole?rotate(unit(i,1),whole.move.axis,whole.angle):unit(i,1));
 for(const {face,mesh} of core.groups){const key="cad:"+cadVersion+":core:"+face;if(!gpu.capMeshes.has(key))gpu.capMeshes.set(key,gpu.mesh(mesh));drawInstances(gpu.capMeshes.get(key),new Float32Array([0,0,0,...basis.flat(),...coreRGB]));}
 const buckets=new Map();
 for(const p of cadPieceInstances(frame,mode,explode))for(const {face,mesh} of cadAsset[p.name].groups){
   const key="cad:"+cadVersion+":"+p.name+":"+face;
   if(!gpu.capMeshes.has(key))gpu.capMeshes.set(key,gpu.mesh(mesh));
   let color=chassisRGB;
   if(face>=0&&(mode==="full"||mode==="exploded")){
     const axis=face>>1,sign=face%2?-1:1,n=p.basis0[axis].map(v=>v*sign),a=n.findIndex(v=>v!==0),j=2*a+(n[a]<0?1:0);
     color=modernPalette.get(p.colors[j])||chassisRGB;
   }
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push(...p.offset,...p.basis.flat(),...color);
 }
 for(const [key,data] of buckets)drawInstances(gpu.capMeshes.get(key),new Float32Array(data));
}
// Point-in-solid ray parity test. Sampled intersection indicator only:
// small overlaps can be missed, surface tolerances can affect the result.
function cadInside(p,part){
 if(p.some((x,k)=>x<=part.min[k]+.0002||x>=part.max[k]-.0002))return false;
 const dir=[1,.371,.127];let count=0;
 for(const {a,e,g} of part.tri){
   const h=cross3(dir,g),det=dot3(e,h);if(Math.abs(det)<1e-10)continue;
   const s=p.map((x,k)=>x-a[k]),u=dot3(s,h)/det;if(u<=1e-7||u>=1-1e-7)continue;
   const q=cross3(s,e),v=dot3(dir,q)/det;if(v<=1e-7||u+v>=1-1e-7)continue;
   const t=dot3(g,q)/det;if(Math.abs(t)<.0003)return false;if(t>0)count++;
 }
 return count%2===1;
}
function probeCAD(frame){
 const ps=cadPieceInstances(frame,"full",0),all=ps.map(p=>({...p,part:cadAsset[p.name]}));
 let pairs=0,hits=0,tests=0;
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
   const a=all[i],b=all[j];let pairHit=0;
   for(const [src,dst] of [[a,b],[b,a]]){
     const vertices=src.part.vertices,stride=Math.max(1,Math.floor(vertices.length/110));
     for(let k=0;k<vertices.length;k+=stride){
       const p=cadInverse(dst.basis,cadTransform(src.basis,vertices[k]));
       tests++;if(cadInside(p,dst.part))pairHit++;
     }
   }
   if(pairHit){pairs++;hits+=pairHit;}
 }
 return {pairs,hits,tests};
}
async function loadCAD(data){
 cadAsset=prepareCAD(data);cadVersion++;cadBaseline=null;
 $("cadStatus").textContent="공개 CAD 메시 준비 완료 · "+cadNames.map(n=>n+" "+cadAsset[n].tri.length).join(" / ")+" 삼각형";
 onRender();
}


function drawGPU(canvas,frame,pose,position=[0,0,0]){
  let gpu=gpuViews.get(canvas);
  if(gpu===undefined){gpu=createGPU(canvas);gpuViews.set(canvas,gpu);}
  if(!gpu)return false;
  const {gl,program,face,core}=gpu;
  if(gl.isContextLost())return true;
  const box=canvasSizes.get(canvas)||canvas.getBoundingClientRect(),dpr=Math.min(1.5,devicePixelRatio||1,640/Math.max(1,box.width,box.height));
  const w=Math.round(box.width*dpr),h=Math.round(box.height*dpr);
  if(!w||!h)return true;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
  const q=getView(),basis=[0,1,2].flatMap(i=>qrotate(q,unit(i,1))),modelBasis=[0,1,2].flatMap(i=>qrotate(pose,unit(i,1)));
  const f=1/Math.tan(rad(23)/2),mode=$("assembly").value||"full",explode=mode==="exploded"?Number($("explode").value):0;
  gl.uniformMatrix3fv(gpu.view,false,new Float32Array(basis));gl.uniformMatrix3fv(gpu.modelPose,false,new Float32Array(modelBasis));gl.uniform3fv(gpu.modelPosition,new Float32Array(position));gl.uniform2f(gpu.lens,f*h/w,f);gl.uniform1f(gpu.distance,getSize()*4.65+explode*8);
  const modern=$("cubeModel").value!=="classic";
  const drawInstances=(mesh,data)=>{if(!data.length)return;gl.bindVertexArray(mesh.vao);gl.bindBuffer(gl.ARRAY_BUFFER,mesh.ib);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);gl.drawArraysInstanced(gl.TRIANGLES,0,mesh.count,data.length/15);};
  if(cadAsset&&$("cadMode").value==="cad"){drawCAD(gpu,frame,mode,explode,drawInstances);gl.bindVertexArray(null);return true;}
  if($("cadMode").value==="magnetic"){
    const single=["cornerPart","edgePart","centerPart"].includes(mode),assembly=magneticAssembly(frame,mode,explode);
    if(single)gl.uniform1f(gpu.distance,6.8);
    if(!single){const r=M03.core;drawInstances(core,new Float32Array([0,0,0,r,0,0,0,r,0,0,0,r,...m03Plastic]));}
    for(const [name,instances] of Object.entries(assembly.parts)){const key="m03:"+name;if(!gpu.capMeshes.has(key))gpu.capMeshes.set(key,gpu.mesh(magneticMeshes[name]));drawInstances(gpu.capMeshes.get(key),instances);}
    if(mode==="full"||mode==="exploded"||mode==="cutaway"||single){
      const data=modernInstances(assembly.frame,getSize()),style=$("shellCompare").checked?(canvas===canvases[0]?"sculpted":"gan"):$("shellStyle").value,oldShell=style==="old";
      if(!oldShell){
        // Recessed body: keep neutral plastic away from exposed shell gaps.
        for(let i=0;i<data.body.length;i+=15){
          for(let k=3;k<12;k++)data.body[i+k]*=style==="gan"?.38/.84:.91;
          data.body[i+12]=.37;data.body[i+13]=.39;data.body[i+14]=.37;
        }
      }
      drawInstances(face,data.body);
      for(const {mask,data:instances} of data.caps){
        const key=style+":"+getSize()+":"+mask;
        if(!gpu.capMeshes.has(key))gpu.capMeshes.set(key,gpu.mesh(oldShell?mouldedCap(mask,getSize()):style==="gan"?ganShellPatch(mask):sculptedPatch(mask)));
        drawInstances(gpu.capMeshes.get(key),instances);
      }
    }
    gl.bindVertexArray(null);return true;
  }
  const r=.34,color=coreRGB;
  drawInstances(core,new Float32Array([0,0,0,r,0,0,0,r,0,0,0,r,...color]));
  if(modern){
    const assembly=internalAssembly(frame,mode,explode);
    for(const [name,instances] of Object.entries(assembly.parts)){const key="internal:"+name;if(!gpu.capMeshes.has(key))gpu.capMeshes.set(key,gpu.mesh(mechanicalMeshes[name]));drawInstances(gpu.capMeshes.get(key),instances);}
    const data=modernInstances(assembly.frame,getSize());
    if(mode==="full"||mode==="exploded")for(const {mask,data:instances} of data.caps){
      const key=getSize()+":"+mask;
      if(!gpu.capMeshes.has(key))gpu.capMeshes.set(key,gpu.mesh(mouldedCap(mask,getSize())));
      drawInstances(gpu.capMeshes.get(key),instances);
    }
  }else drawInstances(face,cubeInstances(frame));
  
  gl.bindVertexArray(null);return true;
}
function draw(canvas,frame,pose,position=[0,0,0]){
  if(drawGPU(canvas,frame,pose,position))return true;
  drawFallback(canvas,frame,pose,position);return false;
}


return {draw,loadCAD,probeCAD,hasCAD:()=>!!cadAsset,baseline:()=>cadBaseline??=(probeCAD({cubies:solved(3)}))};
}

export { createRenderer };
