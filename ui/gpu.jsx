import React,{useLayoutEffect,useRef,useState} from 'react'

// One strip per cubic curve, one quad per disk. Coordinates are CSS pixels.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 ab;
layout(location=1) in vec4 controls;
layout(location=2) in vec4 tint;
layout(location=3) in vec4 style;
uniform vec2 viewport;
uniform vec3 camera;
uniform int steps;
out vec4 color;
out vec2 uv;
flat out vec4 params;
void main(){
  vec2 a=ab.xy,b=ab.zw;
  float side=float(gl_VertexID%2)*2.-1.;
  vec2 pos;
  color=tint;
  params=style;
  if(steps==0){
    vec2 corner=vec2(float(gl_VertexID/2)*2.-1.,side);
    float radius=style.x*min(1.25,sqrt(camera.z));
    uv=corner*(radius+1.);
    params.x=radius;
    pos=a*camera.z+camera.xy+uv;
  }else{
    float t=float(gl_VertexID/2)/float(steps);
    vec2 p=mix(a,controls.xy,t), q=mix(controls.xy,controls.zw,t), r=mix(controls.zw,b,t);
    vec2 l=mix(p,q,t), h=mix(q,r,t);
    vec2 normal=vec2(l.y-h.y,h.x-l.x)/max(length(h-l),0.0001);
    uv=vec2(side*(style.x+1.),length(b-a)*camera.z*t);
    pos=mix(l,h,t)*camera.z+camera.xy+normal*uv.x;
  }
  gl_Position=vec4(pos/viewport*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`
const fragment = `#version 300 es
precision highp float;
in vec4 color;
in vec2 uv;
flat in vec4 params;
out vec4 result;
void main(){
  float d=params.y>0.?length(uv):abs(uv.x);
  float aa=max(fwidth(d)*.55,.24);
  float alpha=1.-smoothstep(params.x-aa,params.x+aa,d);
  if(params.z>0.) alpha*=1.-smoothstep(1.25,2.25,abs(mod(uv.y,7.)-3.5));
  if(params.w>0.) alpha*=1.-smoothstep(.05,1.,d/params.x);
  result=vec4(color.rgb,color.a*alpha);
}`
function setup(gl){
 const program=gl.createProgram()
 for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(kind)
  gl.shaderSource(shader,src);gl.compileShader(shader)
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
  gl.attachShader(program,shader);gl.deleteShader(shader)
 }
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const loc=n=>gl.getUniformLocation(program,n)
 const view=loc('viewport'),camera=loc('camera'),steps=loc('steps')
 gl.enable(gl.BLEND)
 gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
 const batches=[0,20,0].map(segments=>{
  const vao=gl.createVertexArray(),buffer=gl.createBuffer()
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  for(let i=0;i<4;i++){
   gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,64,i*16);gl.vertexAttribDivisor(i,1)
  }
  return {vao,buffer,segments,count:0}
 })
 let last,theme
 return {
  draw({width,height,scene,cam=[0,0,1]}){
   if(!width||!height)return
   const c=gl.canvas, ratio=Math.min(devicePixelRatio,2,4096/Math.max(width,height),Math.sqrt(5200000/(width*height)))
   const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio))
   if(c.width!==w||c.height!==h){c.width=w;c.height=h}
   gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT)
   gl.uniform2f(view,width,height)
   gl.uniform3f(camera,cam[0]+width*(1-cam[2])/2,cam[1]+height*(1-cam[2])/2,cam[2])
   if(last!==scene||theme!==document.documentElement.dataset.theme){
    theme=document.documentElement.dataset.theme;last=scene
    const css=getComputedStyle(c),colors=new Map()
    function rgb(key){
     if(!colors.has(key)){
      const m=/var\((--[\w-]+)(?:,\s*(#[\da-f]+))?\)/i.exec(key)
      const s=m?css.getPropertyValue(m[1]).trim()||m[2]:key
      const n=parseInt(s.slice(1),16)
      colors.set(key,[(n>>16)/255,((n>>8)&255)/255,(n&255)/255])
     }
     return colors.get(key)
    }
    const data=[[],[],[]]
    scene({
     disk:(p,r,color,alpha=1,halo=false)=>data[halo?0:2].push(p.x,p.y,0,0,0,0,0,0,...rgb(color),alpha,r,1,0,+halo),
     curve:(a,b,color,width,opacity,dash=false,bend=0,tree=false)=>{
      const x=b.x-a.x,y=b.y-a.y
      const mid=tree?[a.x+.55*x,a.y,b.x-.55*x,b.y]:
        [a.x+(x+2*y*bend)/3,a.y+(y-2*x*bend)/3,b.x+(-x+2*y*bend)/3,b.y+(-y-2*x*bend)/3]
      data[1].push(a.x,a.y,b.x,b.y,...mid,...rgb(color),opacity,width*.5,0,+dash,0)
     }
    })
    batches.forEach(({buffer},i)=>{
     gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
     gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data[i]),gl.DYNAMIC_DRAW)
     batches[i].count=data[i].length/16
    })
   }
   for(const {vao,segments,count} of batches)if(count){
    gl.bindVertexArray(vao);gl.uniform1i(steps,segments)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,segments?2*(segments+1):4,count)
   }
  },
  dispose(){for(const b of batches){gl.deleteVertexArray(b.vao);gl.deleteBuffer(b.buffer)}gl.useProgram(null);gl.deleteProgram(program)}
 }
}
export function GPU({fallback,panRef,...props}){
 const ref=useRef(),engine=useRef(),latest=useRef(props)
 const [failed,fail]=useState(()=>typeof location!=='undefined'&&new URLSearchParams(location.search).get('renderer')==='svg')
 useLayoutEffect(()=>{
  const canvas=ref.current
  if(!canvas)return
  const lost=e=>{e.preventDefault();fail(true)}
  canvas.addEventListener('webglcontextlost',lost)
  const observer=new MutationObserver(()=>engine.current?.draw(latest.current))
  try{
   const gl=canvas.getContext('webgl2',{alpha:true,depth:false,antialias:false})
   if(!gl)throw Error('WebGL 2 unavailable')
   engine.current=setup(gl)
   observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
  }catch(e){console.warn(e);fail(true)}
  return ()=>{observer.disconnect();canvas.removeEventListener('webglcontextlost',lost);engine.current?.dispose();engine.current=null}
 },[failed])
 useLayoutEffect(()=>{
  if(!panRef)return
  panRef.current=cam=>engine.current?.draw({...latest.current,cam})
  return ()=>{panRef.current=null}
 },[panRef])
 useLayoutEffect(()=>{
  latest.current=props
  engine.current?.draw(props)
 },[props.width,props.height,props.scene,props.cam,failed])
 return failed?fallback():<canvas ref={ref} className="gpu" aria-hidden="true" style={{width:props.width,height:props.height}}/>
}
export function graphScene(layout,lines,hover,edge,active,linking,aim){
 return ({curve,disk})=>{
  const dense=layout.paths.length>100,atlas=layout.hubs.length>8
  if(lines)for(const [p,q] of layout.paths){
   const cross=p.c!==q.c,lit=hover===p.id||hover===q.id||edge?.a===p.id&&edge?.b===q.id
   const faded=hover||edge
   const normal=faded ? .045 : atlas ? (p.hub===q.hub ? .24 : .028) : dense ? .19 : cross ? .43 : .36
   const past=faded ? .025 : atlas&&p.hub!==q.hub ? .012 : dense ? .055 : .15
   const opacity=lit ? .96 : p.past||q.past ? past : normal
   curve(p,q,cross?'var(--cross-edge,#7e9281)':p.c,lit?2.5:atlas?1:cross?1.5:1.2,opacity,!p.n,dense?.045:.095)
  }
  for(const p of layout.pts){
   const alpha=!linking&&hover&&!active.has(p.id)?.28:1
   const r=p.r*(hover===p.id?1.16:1)
   if(p.past){
    const opacity=hover===p.id?1:alpha*.72
    disk(p,r+.65,p.c,opacity)
    disk(p,Math.max(1,r-1),'var(--paper)',alpha)
    if(p.n.decisionState==='cancelled')disk(p,r*.5,p.c,opacity*.8)
    continue
   }
   if(active.has(p.id)||p.i<4)disk(p,r+12,p.c,active.has(p.id)?.46:.22*alpha,true)
   if(aim.has(p.id))disk(p,r+4,'var(--green)',1)
   disk(p,r+1.1,'var(--paper)',alpha)
   disk(p,r,p.c,alpha)
  }
  for(const p of layout.hubs){
   const alpha=hover&&!active.has(p.id)?.6:1
   disk(p,p.r*5,p.c,.16*alpha,true)
   disk(p,p.r+6,p.c,.45*alpha)
   disk(p,p.r+5,'var(--paper)')
   disk(p,p.r,p.c,alpha)
  }
 }
}
export function pickEdge(paths,x,y,z){
 const dense=paths.length>100,k=dense?.045:.095
 let hit,best=((dense?4:6.5)/z)**2
 for(const [a,b] of paths){
  if(!a.n)continue
  const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy
  if(!l)continue
  const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/l)),f=2*t*(1-t)*k
  const d=(x-a.x-t*dx-f*dy)**2+(y-a.y-t*dy+f*dx)**2
  if(d<best){best=d;hit=[a,b]}
 }
 return hit
}
