import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { WEATHER, HOURS, createSky, updateSky, lightAt } from './sky.js';
import { TowerPhysics } from './physics.js';
import { WeatherFX } from './weather.js';
import { SoundScape } from './audio.js';

// Every construction transform is evaluated from t, including the crane and hoist.
export const STAGES = [
  { start: 0, end: .13, title: '整地與基樁', caption: '基樁深入地層，筏式基礎漸次成形。', label: '基樁', note: '地之始' },
  { start: .13, end: .25, title: '巨柱與裙樓', caption: '八根巨柱向上伸展，裙樓在地面鋪開。', label: '裙樓', note: '立其骨' },
  { start: .25, end: .70, title: '塔身八節', caption: '八節塔身，每節八層。樓板與帷幕逐層成形。', label: '塔身', note: '節節生長' },
  { start: .70, end: .84, title: '風阻尼球吊裝', caption: '球體緩緩吊入塔內，懸吊纜索承接它的重量。', label: '阻尼球', note: '靜中有衡' },
  { start: .84, end: 1, title: '塔尖安裝', caption: '塔尖逐節升起，城市的輪廓在雲霧間浮現。', label: '塔尖', note: '與天相接' },
];
const $ = id => document.getElementById(id);
const setText = (id, value) => { if($(id).textContent!==value)$(id).textContent=value; };
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const state = { t: 0, playing: !reducedMotion, rotating: !reducedMotion, lastInteraction: -Infinity, startDelay: 1.6 };
const stageNumbers = ['〇一', '〇二', '〇三', '〇四', '〇五'];
let stageIndex = -1;
let width = innerWidth, height = innerHeight;
let mobile = width <= 600;
let safeTopShift=0, safeBottomShift=0;
function readLayoutInsets() {
  safeTopShift=0;safeBottomShift=0;
  if(mobile&&typeof getComputedStyle==='function') {
    safeTopShift=Math.max(0,parseFloat(getComputedStyle(document.querySelector('.masthead')).top)-29);
    safeBottomShift=Math.max(0,parseFloat(getComputedStyle(document.querySelector('.timeline')).bottom)-51);
  }
}
readLayoutInsets();
let seeded = 21901;
function rand() { seeded = (seeded * 1664525 + 1013904223) >>> 0; return seeded / 4294967296; }

// The night sheet follows indigo sutra paper: the same basin, moonlit, drawn to be read in gold.
const SHEETS={
  day:{base:[241,239,229],ridge:['74,87,76','102,112,97','124,138,115'],lift:1,fibre:'113,113,88'},
  night:{base:[31,41,54],ridge:['122,142,160','84,104,124','50,66,84'],lift:1.25,fibre:'150,160,170'},
};
function paintSheets() { paintPaper('paper',SHEETS.day);paintPaper('paper-night',SHEETS.night);paintStorm(); }
function paintPaper(id, sheet) {
  const canvas = $(id);
  const w = canvas.width = Math.min(width, 1800);
  const h = canvas.height = Math.round(height * w / width);
  const ctx = canvas.getContext('2d');
  seeded = 21901;
  const pixels = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const grain = (rand() - .5) * 11;
    const vignette = Math.pow(Math.hypot((x / w - .5) * 1.15, (y / h - .43)), 1.8) * 10;
    pixels.data[i] = sheet.base[0] + grain - vignette;
    pixels.data[i + 1] = sheet.base[1] + grain - vignette;
    pixels.data[i + 2] = sheet.base[2] + grain - vignette;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  // Quiet, layered basin silhouettes painted directly into the paper.
  for (let layer = 0; layer < 4; layer++) {
    const horizon = h * (.57 + layer * .045);
    const amp = h * (.07 - layer * .009);
    const peaks = [];
    for (let x = -8; x <= w + 8; x += 4) {
      const u = x / w;
      const ridge = Math.sin(u * 14 + layer * 2.2) * .3 + Math.sin(u * 31 + layer * 3) * .18 + Math.sin(u * 61 + layer) * .06;
      const basin = 1 - .55 * Math.exp(-Math.pow((u - .53) * 4, 2));
      peaks.push([x, horizon - amp * (ridge + .6) * basin + rand() * 1.6]);
    }
    const gradient = ctx.createLinearGradient(0, horizon - amp, 0, horizon + h * .12);
    gradient.addColorStop(0, `rgba(${sheet.ridge[0]},${(.13 + layer * .022) * sheet.lift})`);
    gradient.addColorStop(.65, `rgba(${sheet.ridge[1]},0.055)`);
    gradient.addColorStop(1, `rgba(${sheet.ridge[2]},0)`);
    ctx.beginPath(); ctx.moveTo(peaks[0][0], peaks[0][1]);
    for (const p of peaks) ctx.lineTo(...p);
    ctx.lineTo(w + 8, horizon + h * .13); ctx.lineTo(-8, horizon + h * .13); ctx.closePath();
    ctx.save(); ctx.filter='blur(1.3px)'; ctx.fillStyle = gradient; ctx.fill(); ctx.restore();
  }
  if (sheet === SHEETS.night) for (let i = 0; i < 420; i++) {
    // Basin lights gather toward the foot of the nearest hills.
    const y = h * (.655 + Math.pow(rand(), 1.6) * .12), size = .5 + rand() * 1.1;
    ctx.fillStyle = `rgba(${rand() > .25 ? '243,196,120' : '205,216,222'},${.16 + rand() * .5})`;
    ctx.beginPath(); ctx.arc(rand() * w, y, size, 0, 7); ctx.fill();
  }
  for (let i = 0; i < w * h / 110; i++) {
    const x = rand() * w, y = rand() * h;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 1, y + 2, x + (rand() - .5) * 3, y + rand() * 8);
    ctx.lineWidth = .3 + rand() * .4;
    ctx.strokeStyle = `rgba(${sheet.fibre},${.015 + rand() * .035})`; ctx.stroke();
  }
}
// Storm cloud is layered value noise at low resolution; upscaling supplies the wet bleed.
function paintStorm() {
  const canvas=$('paper-storm'),w=canvas.width=220,h=canvas.height=Math.max(80,Math.round(220*height/width));
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(w,h);seeded=733;
  const size=64,lattice=Array.from({length:size*size},rand);
  const value=(x,y)=>{
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
    const at=(m,n)=>lattice[((n%size)+size)%size*size+((m%size)+size)%size];
    return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b;
  };
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const px=x/w*(width/height)*3.2,py=y/h*6.4,warp=value(px*.8+9,py*.8)*1.6;
    const n=value(px+warp,py+warp)*.52+value(px*2.3+warp,py*2.3)*.28+value(px*5,py*5)*.13+value(px*11,py*11)*.07;
    const top=1-smooth(.22,.72,y/h),i=(y*w+x)*4;
    const a=(.16+.84*smooth(.28,.80,n))*top*.56+.15;
    image.data[i]=52;image.data[i+1]=60;image.data[i+2]=62;image.data[i+3]=255*a;
  }
  ctx.putImageData(image,0,0);
}
paintSheets();

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  $('fallback').hidden = false;
  throw error;
}
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
renderer.setSize(width, height);
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('scene').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, width / height, .1, 1200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = .065;
controls.enablePan = false;
controls.minPolarAngle = .24;
controls.maxPolarAngle = Math.PI / 2 - .045;
controls.minDistance = 38;
controls.maxDistance = 650;
controls.rotateSpeed = .55;
controls.zoomSpeed = .65;
controls.autoRotate = state.rotating;
controls.autoRotateSpeed = .24;
controls.addEventListener('start', () => { state.lastInteraction = performance.now(); });
controls.addEventListener('end', () => { state.lastInteraction = performance.now(); });

// CSS pixel widths keep the ink legible at both phone and desktop distances.
const inkResolution={ value:new THREE.Vector2(width,height) };
const inkAtmosphere={ value:.08 };
// One set of light uniforms is shared by every ink material.
const SHADOW_SIZE=mobile?1024:2048;
const shadowTarget=new THREE.WebGLRenderTarget(SHADOW_SIZE,SHADOW_SIZE,{depthTexture:new THREE.DepthTexture(SHADOW_SIZE,SHADOW_SIZE,THREE.UnsignedIntType)});
const light={
  uLightDir:{value:new THREE.Vector3(0,1,0)},uSun:{value:1},uSunTint:{value:new THREE.Color(1,1,1)},
  uNight:{value:0},uLamp:{value:0},uGloom:{value:0},uWet:{value:0},uFlash:{value:0},
  uPaper:{value:new THREE.Color()},uInk:{value:new THREE.Color()},uCrown:{value:new THREE.Color()},
  uShadowMap:{value:shadowTarget.depthTexture},uShadowMatrix:{value:new THREE.Matrix4()},
};
const swayUniform={value:new THREE.Vector2()};
const SWAY_TOP=112;
// Bending grows with height like a cantilever; it is applied after lighting is evaluated.
const swayChunk=`uniform vec2 uSway;
  vec3 swayOffset(float y){float h=max(y,0.0)/${SWAY_TOP}.0;return vec3(uSway.x,0.0,uSway.y)*pow(h,1.6);}`;
const shadowChunk=`
  uniform sampler2D uShadowMap; uniform mat4 uShadowMatrix; uniform float uSun;
  float shadowHash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*27183.5453);}
  // Rotated nine-tap disc: the noisy rim reads as ink soaking into fibre.
  float shadowVisibility(vec3 world,float spread,float bias){
    if(uSun<.01)return 1.0;
    vec3 q=(uShadowMatrix*vec4(world,1.0)).xyz;
    if(q.x<.002||q.y<.002||q.x>.998||q.y>.998)return 1.0;
    float turn=shadowHash(gl_FragCoord.xy)*6.2832,lit=0.0;
    for(int i=0;i<9;i++){
      float r=sqrt((float(i)+.5)/9.0)*spread,a=float(i)*2.39996+turn;
      lit+=step(min(q.z,.9999)-bias,texture2D(uShadowMap,q.xy+vec2(cos(a),sin(a))*r).r);
    }
    return lit/9.0;
  }`;
const inkVertex = `
  varying vec3 vWorld; varying vec3 vNormal; varying vec3 vLocal;
  uniform float uOutline; uniform vec2 uResolution;
  ${swayChunk}
  void main() {
    vLocal=position;
    vec4 world=vec4(position,1.0);
    vec3 n=normal;
    float instanceVisible=1.0;
    #ifdef USE_INSTANCING
      world=instanceMatrix*world;
      n=normalize(mat3(instanceMatrix)*n);
      instanceVisible=step(.001,length(instanceMatrix[0].xyz))*step(.001,length(instanceMatrix[2].xyz));
    #endif
    world=modelMatrix*world;
    vWorld=world.xyz;
    vNormal=normalize(mat3(modelMatrix)*n);
    vec4 clip=projectionMatrix*viewMatrix*(world+vec4(swayOffset(world.y),0.0));
    if(uOutline>0.0) {
      vec3 viewNormal=mat3(viewMatrix)*vNormal;
      vec2 direction=normalize(viewNormal.xy+vec2(.0001));
      float wobble=.88+.18*sin(vWorld.y*2.7+vWorld.x*4.1)+.12*sin(vWorld.z*6.8+vWorld.y*.83);
      clip.xy+=direction*uOutline*wobble*2.0/uResolution*clip.w;
    }
    gl_Position=instanceVisible>.5?clip:vec4(2.0,2.0,2.0,1.0);
  }
`;
const inkFragment = `
  precision highp float;
  varying vec3 vWorld; varying vec3 vNormal; varying vec3 vLocal;
  uniform vec3 uColor;
  uniform float uOpacity; uniform float uWash; uniform float uGrid; uniform float uMist;
  uniform float uCutaway; uniform float uCutY; uniform float uDark; uniform float uOutline;
  uniform float uRounded; uniform float uTint; uniform float uPour; uniform float uSolid;
  uniform vec3 uLightDir,uSunTint,uPaper,uInk,uCrown;
  uniform float uNight,uLamp,uGloom,uWet,uFlash;
  ${shadowChunk}
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  void main() {
    vec3 paper=uPaper;
    vec3 n=normalize(vNormal);
    float light=dot(n,uLightDir);
    float visible=uOutline>0.0?1.0:shadowVisibility(vWorld+n*.22,.0016,.0012);
    // Three ink tiers in direct light; anything shadowed falls to the darkest wash.
    float direct=.35*smoothstep(.02,.08,light)+.34*smoothstep(.58,.66,light);
    direct=mix(direct,.76*max(0.0,light),uRounded)*visible;
    float sky=.50+.12*n.y+.05*n.x;
    float bands=mix(sky,.27+direct,uSun);
    float grain=hash(gl_FragCoord.xy*.73);
    float wash=noise(vWorld.xz*.39+vWorld.y*.065);
    float brush=noise(vec2(vWorld.x*5.1+vWorld.z*3.7,vWorld.y*.25));
    float fibre=noise(vec2(vWorld.x*17.0+vWorld.z*11.0,vWorld.y*1.8));
    vec3 pigment=uColor*bands;
    pigment=mix(vec3(dot(pigment,vec3(.3,.59,.11))),pigment,uTint);
    vec3 color=pigment+(wash-.5)*.105+(brush-.5)*.06+(grain-.5)*.018;
    color*=mix(vec3(1.0),uSunTint,uSun*(.35+.65*clamp(direct*1.5,0.0,1.0)));
    color*=1.0-uGloom*.34;
    // Rain darkens the wash and leaves thin vertical runs.
    float run=noise(vec2(vWorld.x*3.1+vWorld.z*2.7,vWorld.y*.10));
    color*=1.0-uWet*(.13+.20*smoothstep(.52,.72,run));
    vec3 moonlit=vec3(dot(color,vec3(.33)))*vec3(.20,.27,.38)*(.30+direct*1.5*uSun)+vec3(.006,.009,.015);
    color=mix(color,moonlit,uNight);
    // Sparse broken, pale fibres leave the darker strokes looking like dry brush.
    float dry=smoothstep(.65,.89,fibre)*smoothstep(.48,.80,grain);
    color=mix(color,paper,dry*.16);
    float axis=abs(n.z)>.5?vLocal.x:vLocal.z;
    float vertical=1.0-smoothstep(.023,.07,abs(fract(axis*1.15+.5)-.5));
    float horizontal=1.0-smoothstep(.018,.045,abs(fract(vWorld.y/1.2)-.5));
    float ghost=uCutaway*smoothstep(uCutY-7.0,uCutY-4.5,vWorld.y);
    color-=uGrid*(1.0-ghost)*(vertical*.085+horizontal*.045);
    color=mix(color,paper,(1.0-uWash)*.75);
    color=mix(color,mix(vec3(.025,.035,.029),vec3(.010,.014,.022),uNight),uDark);
    if(uOutline>0.0)color=uInk*mix(.85,.5,uNight)+(grain-.5)*.008;
    else {
      // Lit rooms: each window cell has its own threshold, so lamps come on a few at a time.
      vec2 cell=vec2(axis*1.15,vWorld.y/1.2);
      vec2 id=floor(cell)+vec2(abs(n.z)>.5?17.0:53.0,sign(n.x+n.z)*9.0),f=fract(cell);
      float chance=hash(id);
      float room=smoothstep(.10,.17,f.x)*smoothstep(.90,.83,f.x)*smoothstep(.55,.60,f.y)*smoothstep(.97,.92,f.y);
      float facade=step(.1,uGrid)*(1.0-step(.5,abs(n.y)))*(1.0-ghost);
      float on=facade*room*smoothstep(chance,chance+.06,uLamp*.66);
      color=mix(color,mix(vec3(1.0,.52,.17),vec3(1.0,.78,.44),hash(id+3.7))*(.55+.45*hash(id+9.1)),on*.92);
      // The real tower lights its crown in a colour for each weekday.
      float crown=smoothstep(82.0,86.0,vWorld.y)*(1.0-.5*smoothstep(86.0,112.0,vWorld.y))*(1.0-uRounded);
      color+=uCrown*crown*uLamp*uNight*(.06+.13*(1.0-abs(n.y)));
      color+=vec3(.42,.47,.56)*uFlash*(.25+.75*max(0.0,dot(n,normalize(vec3(-.3,.9,.2)))));
    }
    float baseMist=(1.0-smoothstep(-2.0,16.0,vWorld.y))*uMist;
    color=mix(color,paper,baseMist*(uOutline>0.0?.35:1.0));
    color=mix(color,paper,ghost*.74);
    float alpha=mix(uOpacity*(.98-(grain*.035)),1.0,uSolid);
    if(uOutline==0.0)alpha*=1.0-ghost*.988;
    if(uPour<1.01) {
      float edge=uPour*1.52-length(vLocal.xz)/17.0;
      float wet=smoothstep(-.1,.09,edge);
      color*=.75+.25*smoothstep(.0,.22,edge);
      alpha*=wet;
    }
    if(alpha<.008)discard;
    gl_FragColor=vec4(max(color,vec3(.006)),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
function ink(color='#a5aba2',options={}) {
  return new THREE.ShaderMaterial({
    vertexShader:inkVertex,fragmentShader:inkFragment,
    uniforms:{
      uColor:{value:new THREE.Color(color)},uOpacity:{value:options.opacity??1},
      uWash:{value:1},uGrid:{value:options.grid??0},uCutaway:{value:0},uCutY:{value:0},
      uDark:{value:options.dark??0},uOutline:{value:options.outline??0},
      uRounded:{value:options.rounded??0},uTint:{value:options.tint??.32},uPour:{value:2},
      uSolid:{value:options.solid?1:0},
      uResolution:inkResolution,uMist:options.mist===undefined?inkAtmosphere:{value:options.mist},
      uSway:swayUniform,...light,
    },
    transparent:!options.solid,depthWrite:options.depthWrite??true,
    side:options.outline?THREE.BackSide:THREE.FrontSide,
  });
}
const outlineMat=ink('#27352d',{outline:.95});
const stoneMat=ink('#a4a99d');
const metalMat=ink('#727d71',{dark:.13});
const columnMat=ink('#687364',{dark:.12});
const coreMat=ink('#9ba292');
const darkMat=ink('#596259',{dark:.25});
const floorMat=ink('#929c8e');
const podiumMat=ink('#929c8e',{grid:.16,mist:.18,solid:true});
const pitMat=ink('#49524a',{mist:.025,dark:.12});
const pileMat=ink('#7a8377',{mist:.045});
const raftMat=ink('#727c6e',{mist:.075});

// Geometry edges are narrow camera-facing ribbons, with no WebGL line-width dependency.
const strokeVertex=`
  attribute vec3 aOther; attribute float aSide; attribute float aReverse;
  varying vec3 vWorld; varying float vSide;
  uniform vec2 uResolution; uniform float uWidth;
  ${swayChunk}
  void main(){
    vec4 p=vec4(position,1.0),q=vec4(aOther,1.0);
    #ifdef USE_INSTANCING
      p=instanceMatrix*p;q=instanceMatrix*q;
    #endif
    p=modelMatrix*p;q=modelMatrix*q;vWorld=p.xyz;vSide=aSide;
    p.xyz+=swayOffset(p.y);q.xyz+=swayOffset(q.y);
    vec4 clip=projectionMatrix*viewMatrix*p;
    vec4 other=projectionMatrix*viewMatrix*q;
    vec2 d=(other.xy/other.w-clip.xy/clip.w)*uResolution;
    vec2 perpendicular=normalize(vec2(-d.y,d.x)+vec2(.00001))*aReverse;
    float weight=.82+.18*sin(vWorld.y*2.7+vWorld.x*3.3)+.1*sin(vWorld.z*7.0);
    float wobble=.18*sin(vWorld.y*3.9+vWorld.x*5.7+vWorld.z);
    clip.xy+=(perpendicular*aSide*uWidth*weight+vec2(wobble,.13*sin(vWorld.y*4.7+vWorld.z*2.0)))*2.0/uResolution*clip.w;
    // A small world-scale bias prevents rear contours from showing through solid faces.
    clip.z-=.004/max(clip.w,.1);
    gl_Position=clip;
  }
`;
const strokeFragment=`
  varying vec3 vWorld; varying float vSide;
  uniform float uOpacity; uniform float uBaseFade; uniform vec3 uInk;
  void main(){
    float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
    float feather=1.0-smoothstep(.58,1.0,abs(vSide));
    float dry=.82+.18*step(.16,grain);
    float mist=(1.0-smoothstep(-2.0,13.0,vWorld.y))*uBaseFade;
    gl_FragColor=vec4(uInk,uOpacity*feather*dry*(1.0-mist));
    #include <colorspace_fragment>
  }
`;
function strokeMaterial(width=.72,opacity=.88){
  return new THREE.ShaderMaterial({vertexShader:strokeVertex,fragmentShader:strokeFragment,
    uniforms:{uResolution:inkResolution,uWidth:{value:width},uOpacity:{value:opacity},uBaseFade:inkAtmosphere,uSway:swayUniform,uInk:light.uInk},
    transparent:true,depthWrite:false,side:THREE.DoubleSide});
}
const architecturalStroke=strokeMaterial();
const strokeCache=new WeakMap();
function strokeGeometry(geo){
  if(strokeCache.has(geo))return strokeCache.get(geo);
  const edges=new THREE.EdgesGeometry(geo,28),a=edges.attributes.position.array;
  const pos=[],other=[],sides=[],reverse=[];
  for(let i=0;i<a.length;i+=6){
    const start=new THREE.Vector3(a[i],a[i+1],a[i+2]),end=new THREE.Vector3(a[i+3],a[i+4],a[i+5]);
    const steps=Math.max(1,Math.min(8,Math.ceil(start.distanceTo(end)/2.2)));
    for(let j=0;j<steps;j++){
      const p=start.clone().lerp(end,j/steps),q=start.clone().lerp(end,(j+1)/steps);
      for(const [point,opposite,side,direction] of [[p,q,-1,1],[p,q,1,1],[q,p,-1,-1],[q,p,-1,-1],[p,q,1,1],[q,p,1,-1]]){
        pos.push(...point.toArray());other.push(...opposite.toArray());sides.push(side);reverse.push(direction);
      }
    }
  }
  edges.dispose();
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('aOther',new THREE.Float32BufferAttribute(other,3));
  g.setAttribute('aSide',new THREE.Float32BufferAttribute(sides,1));
  g.setAttribute('aReverse',new THREE.Float32BufferAttribute(reverse,1));
  strokeCache.set(geo,g);return g;
}
const dummy = new THREE.Object3D();
function setInstance(mesh, index, x,y,z, sx,sy,sz, rz = 0) {
  dummy.position.set(x,y,z); dummy.scale.set(Math.max(.00001,sx), Math.max(.00001,sy), Math.max(.00001,sz)); dummy.rotation.set(0,0,rz);
  dummy.updateMatrix(); mesh.setMatrixAt(index,dummy.matrix);
}
function instances(geo, mat, count) {
  const mesh = new THREE.InstancedMesh(geo,mat,count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; scene.add(mesh); return mesh;
}
function polygon(w, chamfer = .13) {
  const a = w / 2, c = w * chamfer;
  return [[-a+c,-a],[a-c,-a],[a,-a+c],[a,a-c],[a-c,a],[-a+c,a],[-a,a-c],[-a,-a+c]];
}
function prism(bottom, top, h, chamfer = .13, ring = false, ringRatio = .68) {
  const b = polygon(bottom,chamfer), t = polygon(top,chamfer), pos = [];
  const tri = (a,b,c) => pos.push(...a,...b,...c);
  for(let i=0;i<8;i++) {
    const j=(i+1)%8;
    const a=[b[i][0],0,b[i][1]], bb=[b[j][0],0,b[j][1]], c=[t[j][0],h,t[j][1]], d=[t[i][0],h,t[i][1]];
    tri(a,c,bb);tri(a,d,c);
    if(ring) {
      const ratio=ringRatio;
      const ai=[a[0]*ratio,0,a[2]*ratio], bi=[bb[0]*ratio,0,bb[2]*ratio], ci=[c[0]*ratio,h,c[2]*ratio], di=[d[0]*ratio,h,d[2]*ratio];
      tri(d,di,ci);tri(d,ci,c);tri(a,bb,bi);tri(a,bi,ai);tri(ai,bi,ci);tri(ai,ci,di);
    } else {
      tri([0,0,0],a,bb);tri([0,h,0],c,d);
    }
  }
  const g = new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g;
}
function outlined(geo, mat, parent=scene) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, mat));
  const edge = new THREE.Mesh(geo,outlineMat);edge.renderOrder = -1;group.add(edge);
  const contour=new THREE.Mesh(strokeGeometry(geo),architecturalStroke);contour.renderOrder=2;group.add(contour);
  parent.add(group);return group;
}
const boxGeo = new THREE.BoxGeometry(1,1,1);
const cube = (x,y,z,sx,sy,sz,mat=stoneMat,parent=scene) => { const m = new THREE.Mesh(boxGeo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m; };

// Excavation, piles, and the thick raft are all retained under the finished podium.
const site = new THREE.Group();scene.add(site);
const groundGeo = new THREE.PlaneGeometry(320,320);
const groundMat = new THREE.ShaderMaterial({ transparent:true, depthWrite:false, uniforms:{...light},
  vertexShader:`varying vec3 vWorld;void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`varying vec3 vWorld;uniform vec3 uInk;uniform float uNight,uLamp,uWet;${shadowChunk}
    void main(){
      float d=length(vWorld.xz);
      float base=(1.-smoothstep(7.5,40.,d))*.13*(1.+uWet*.8);
      float shade=(1.-shadowVisibility(vWorld,.0016+.00007*d,.0015))*uSun*.40*(1.-smoothstep(45.,135.,d));
      vec3 color=mix(vec3(.38,.43,.34),vec3(.05,.07,.06),clamp(shade*3.,0.,1.));
      color=mix(color,vec3(.006,.009,.016),uNight);
      // Lamplight pools around the podium after dark, wider on wet ground.
      float pool=exp(-max(0.,d-11.)/(7.+uWet*6.))*uLamp*uNight*.34;
      float a=max(base,shade);
      gl_FragColor=vec4(mix(color,vec3(.95,.55,.22),pool/(pool+a+.001)),a+pool*(1.-a));
      #include <colorspace_fragment>
    }` });
const ground = new THREE.Mesh(groundGeo,groundMat);ground.rotation.x=-Math.PI/2;ground.position.y=-2.1;scene.add(ground);
const pit=outlined(boxGeo,pitMat,site);pit.position.set(0,-1.8,0);pit.scale.set(23,.4,21);
const pitWalls=[];
for(const [x,z,sx,sz] of [[0,-10.5,23,.6],[0,10.5,23,.6],[-11.5,0,.6,21],[11.5,0,.6,21]]) {
  const wall=outlined(boxGeo,stoneMat,site);wall.position.set(x,-.9,z);wall.scale.set(sx,2,sz);pitWalls.push(wall);
}
const piles=instances(new THREE.CylinderGeometry(.52,.61,1,9),pileMat,49);
const pileContours=instances(piles.geometry,outlineMat,49);
pileContours.instanceMatrix=piles.instanceMatrix;pileContours.renderOrder=-1;
const pileHeads = instances(new THREE.CylinderGeometry(.57,.57,.12,9),darkMat,49);
const raft = outlined(prism(24,24,2.3),raftMat);raft.position.y=-.8;
const siteLinePos=[];
for(const z of [-13,13]) siteLinePos.push(-16,-1.4,z,16,-1.4,z);
for(const x of [-14,14]) siteLinePos.push(x,-1.4,-15,x,-1.4,15);
for(let i=-3;i<=3;i++) { siteLinePos.push(i*4,-1.45,-15,i*4,-1.45,-13.6);siteLinePos.push(-16,-1.45,i*4,-14.5,-1.45,i*4); }
const siteLines=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(siteLinePos,3)),new THREE.LineBasicMaterial({color:'#76816c',transparent:true,opacity:.35}));scene.add(siteLines);
const podium = new THREE.Group();scene.add(podium);
const podiumParts = [[25,2.4,1.4],[20.5,1.9,3.8],[15.7,2,5.7]].map(([w,h,y])=> {
  const p=outlined(prism(w,w*.98,h,.12),podiumMat,podium);p.position.y=y;return {p,h};
});
const podiumBands = instances(prism(1,1,.12,.12,true),metalMat,8);
const columns=instances(boxGeo,columnMat,8);
const columnContours=instances(boxGeo,outlineMat,8);columnContours.instanceMatrix=columns.instanceMatrix;columnContours.renderOrder=-1;
const core=cube(0,0,0,2.4,1,2.4,coreMat);

// Sixty four ring plates leave a genuine opening for the damper in the upper tower.
const floorPlates = instances(prism(1,1,.13,.13,true),floorMat,64);
const floorEdges = instances(prism(1,1,.055,.13,true),darkMat,64);
const segments = [];
const towerBase=8.2,segmentHeight=9.6;
const towerTop=towerBase+segmentHeight*8;
const damperLevel=towerTop-4.7,damperAnchor=towerTop+1.2;
// The inspection bay keeps only two slender perimeter rims, leaving the sphere unobstructed.
const cutawayRims=instances(prism(1,1,.065,.13,true,.94),metalMat,2);
for(let i=0;i<2;i++){
  const level=i===0?0:7,w=10+4.4*(level+.45)/8;
  setInstance(cutawayRims,i,0,towerBase+7*segmentHeight+(level+.45)*segmentHeight/8,0,w,1,w);
}
cutawayRims.instanceMatrix.needsUpdate=true;
for(let i=0;i<8;i++) {
  const group = new THREE.Group();group.position.y=towerBase+i*segmentHeight;scene.add(group);
  const mat=ink(i%2?'#a5aea3':'#abb1a7',{grid:.72,depthWrite:i<6});
  mat.uniforms.uCutY.value=damperLevel;
  const skin = outlined(prism(10.0,14.4,9.18),mat,group);
  const lip = outlined(prism(14.45,14.65,.30),metalMat,group);lip.position.y=9.18;
  const upperLip = new THREE.Mesh(prism(14.65,13.9,.18),stoneMat);upperLip.position.y=9.48;group.add(upperLip);
  // Small ruyi medallions and corner brackets make the repeated bamboo sections legible.
  const emblems = new THREE.Group();group.add(emblems);
  for(let side=0;side<4;side++) {
    const m=new THREE.Mesh(new THREE.TorusGeometry(.47,.095,5,16),metalMat);
    m.position.set(Math.sin(side*Math.PI/2)*5.62,2.65,Math.cos(side*Math.PI/2)*5.62);m.rotation.y=side*Math.PI/2;emblems.add(m);
    const bar=cube(0,0,0,1.5,.14,.16,metalMat,emblems);bar.position.copy(m.position);bar.position.y-=.68;bar.rotation.y=side*Math.PI/2;
  }
  segments.push({group,skin,lip,upperLip,emblems,mat});
}
const crown = new THREE.Group();scene.add(crown);crown.position.y=towerBase+segmentHeight*8;
const crownParts=[[10.6,9.5,4.1,0],[8.4,7.1,3.6,4.2],[6.1,4.3,3.5,7.9]].map(([b,t,h,y],i)=>{
  const mat=ink('#a4ada0',{grid:.55,depthWrite:i!==0});mat.uniforms.uCutY.value=damperLevel;
  const g=outlined(prism(b,t,h),mat,crown);g.position.y=y;g.userData.height=h;g.userData.ink=mat;return g;
});
const crownRings = [];
for(let i=0;i<3;i++) { const ring = outlined(prism(10.2-i*2.1,10.2-i*2.1,.22),metalMat,crown);ring.position.y=3.8+i*3.7;crownRings.push(ring); }
const spire = new THREE.Group();scene.add(spire);spire.position.y=towerBase+segmentHeight*8+11.5;
const spireParts = [[2.5,1.7,4],[1.65,1.05,4.1],[.95,.36,5.4],[.32,.06,3.1]].map(([b,t,h],i)=> {
  const g=outlined(new THREE.CylinderGeometry(t/2,b/2,h,8),metalMat,spire);const base=[0,4,8.1,13.5][i];g.position.y=base+h/2;return {g,base,h};
});

// The sphere occupies an open, ghosted bay rather than sitting on the facade.
const damper=new THREE.Group();scene.add(damper);
const sphereRadius=3.05;
const sphereMat=ink('#bdb7a3',{rounded:1,tint:.45,mist:0,solid:true});
const sphere=outlined(new THREE.SphereGeometry(sphereRadius,32,24),sphereMat,damper);
sphere.children[0].renderOrder=1;
sphere.children[1].material=ink('#202a23',{outline:1.8,mist:0});
sphere.children[1].renderOrder=.9;
const sphereBands=new THREE.Group();damper.add(sphereBands);
const sphereBandMat=ink('#827d66',{mist:0,tint:.5});
for(let i=-1;i<=1;i++){
  const y=i*.69,r=Math.sqrt(sphereRadius*sphereRadius-y*y);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(r,.025,4,48),sphereBandMat);
  ring.rotation.x=Math.PI/2;ring.position.y=y;ring.renderOrder=1.2;sphereBands.add(ring);
}
const cableGeo=new THREE.BufferGeometry();
cableGeo.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(8*2*3),3));
// Plain line materials bend with the tower and change ink at night through this helper.
const inkLines=[];
function inkLine(material,night) {
  inkLines.push({material,day:material.color.clone(),night:new THREE.Color(night)});
  material.onBeforeCompile=shader=>{
    shader.uniforms.uSway=swayUniform;
    shader.vertexShader=shader.vertexShader.replace('void main() {',swayChunk+'\nvoid main() {').replace('#include <project_vertex>',`
      vec4 swayed=modelMatrix*vec4(transformed,1.0);swayed.xyz+=swayOffset(swayed.y);
      vec4 mvPosition=viewMatrix*swayed;gl_Position=projectionMatrix*mvPosition;`);
  };
  return material;
}
const cables=new THREE.LineSegments(cableGeo,inkLine(new THREE.LineBasicMaterial({color:'#303d32',transparent:true,opacity:.9,depthWrite:false}),'#c9b27a'));
cables.renderOrder=2;scene.add(cables);
const damperFrame=new THREE.Group();scene.add(damperFrame);damperFrame.position.set(0,damperAnchor,.8);
const suspensionRing=outlined(new THREE.TorusGeometry(3.75,.14,6,40),metalMat,damperFrame);
suspensionRing.rotation.x=Math.PI/2;
cube(0,.2,0,8,.25,.30,metalMat,damperFrame);cube(0,.2,0,.30,.25,8,metalMat,damperFrame);
for(let i=0;i<4;i++){
  const angle=i*Math.PI/2+Math.PI/4;
  cube(Math.cos(angle)*3.3,1.45,Math.sin(angle)*3.3,.20,2.9,.20,metalMat,damperFrame);
}
const supportRing=outlined(new THREE.TorusGeometry(3.5,.13,6,40),metalMat);
supportRing.rotation.x=Math.PI/2;supportRing.position.set(0,damperLevel-3.15,.8);

// Trussed climbing crane, drawn as fine ink linework rather than a solid block.
const crane=new THREE.Group();scene.add(crane);
const cranePlatform=outlined(prism(3.5,3.5,.22),metalMat);
const craneLines=[];
function craneLine(a,b){craneLines.push(...a,...b);}
for(let y=0;y<9;y+=1.5) {
  for(const z of [-.4,.4]) {craneLine([-.4,y,z],[.4,y+1.5,z]);craneLine([.4,y,z],[-.4,y+1.5,z]);}
}
for(const x of [-.4,.4])for(const z of [-.4,.4])craneLine([x,0,z],[x,9,z]);
for(let x=-7;x<14;x+=1.5) {
  craneLine([x,8.8,0],[x+1.5,8.8,0]);craneLine([x,9.6,0],[x+1.5,9.6,0]);craneLine([x,8.8,0],[x+1.5,9.6,0]);craneLine([x,9.6,0],[x+1.5,8.8,0]);
}
craneLine([0,12,0],[-7,9.6,0]);craneLine([0,12,0],[14,9.6,0]);craneLine([0,9,0],[0,12,0]);
const craneMaterial=inkLine(new THREE.LineBasicMaterial({color:'#4c594a',transparent:true,opacity:.8}),'#b7a67c');
crane.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(craneLines,3)),craneMaterial));
cube(-5.6,8.5,0,2.3,.9,1.4,darkMat,crane);cube(0,8.1,.9,1.7,1.3,1.4,stoneMat,crane);
const trolley=cube(12,8.75,0,.65,.35,.65,darkMat,crane);
const hoistGeo=new THREE.BufferGeometry();hoistGeo.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(12),3));
const hoistCable=new THREE.LineSegments(hoistGeo,inkLine(new THREE.LineBasicMaterial({color:'#344136',transparent:true,opacity:.85}),'#b7a67c'));
scene.add(hoistCable);

// Five soft wash bands use a tiny shared noise texture and one transparent draw each.
seeded=518;
const noisePixels=new Uint8Array(64*64*4);
for(let i=0;i<noisePixels.length;i+=4){const n=Math.floor(rand()*255);noisePixels[i]=n;noisePixels[i+1]=n;noisePixels[i+2]=n;noisePixels[i+3]=255;}
const mistNoise=new THREE.DataTexture(noisePixels,64,64,THREE.RGBAFormat);
mistNoise.wrapS=mistNoise.wrapT=THREE.RepeatWrapping;
mistNoise.minFilter=mistNoise.magFilter=THREE.LinearFilter;mistNoise.needsUpdate=true;
const mistProgress={value:0};
const mistVertex=`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const mistFragment=`
  varying vec2 vUv;uniform sampler2D uNoise;
  uniform float uTime;uniform float uOpacity;uniform float uProgress;uniform float uPhase;uniform vec3 uTone;uniform float uThick;
  void main(){
    float n=texture2D(uNoise,vec2(vUv.x*.42+uTime*.013+uPhase,vUv.y*.17)).r;
    float detail=texture2D(uNoise,vec2(vUv.x*1.3-uTime*.019,vUv.y*.34+uPhase)).r;
    float centre=.48+.075*sin(vUv.x*12.0+uTime*.12+uPhase*8.0)+(n-.5)*.14;
    float soft=exp(-pow((vUv.y-centre)/(.22+n*.1),2.0)*2.8);
    float edges=smoothstep(0.0,.19,vUv.x)*(1.0-smoothstep(.80,1.0,vUv.x));
    float grain=.82+.18*detail;
    float reveal=1.0-.70*smoothstep(.92,1.0,uProgress);
    float early=mix(.16,1.0,smoothstep(.12,.32,uProgress));
    vec3 wash=mix(vec3(.46,.49,.44),vec3(.87,.88,.83),n*.65+.30);
    gl_FragColor=vec4(wash*uTone,min(.8,soft*edges*grain*uOpacity*reveal*early*uThick));
    #include <colorspace_fragment>
  }
`;
const mistTone={value:new THREE.Color(1,1,1)},mistThick={value:1};
const mistGeometry=new THREE.PlaneGeometry(1,1);
const mistBands=[
  {x:-18,y:2,z:24,w:102,h:13,opacity:.40,speed:.46,front:true},
  {x:25,y:24,z:32,w:108,h:16,opacity:.34,speed:-.31,front:true},
  {x:-30,y:32,z:-30,w:160,h:21,opacity:.34,speed:.20,front:false},
  {x:23,y:59,z:-42,w:145,h:15,opacity:.20,speed:-.14,front:false},
  {x:8,y:-2,z:-18,w:180,h:21,opacity:.37,speed:.12,front:false},
].map((band,i)=>{
  const mat=new THREE.ShaderMaterial({vertexShader:mistVertex,fragmentShader:mistFragment,
    uniforms:{uNoise:{value:mistNoise},uTime:{value:0},uProgress:mistProgress,uTone:mistTone,uThick:mistThick,uOpacity:{value:band.opacity},uPhase:{value:i*.173}},
    transparent:true,depthWrite:false,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(mistGeometry,mat);mesh.position.set(band.x,band.y,band.z);mesh.scale.set(band.w,band.h,1);
  mesh.renderOrder=band.front?4:-2;scene.add(mesh);return {...band,mesh};
});

// Shadow casters: every solid ink body, without contours, linework, mist or ground.
const CASTER=1;
scene.traverse(o=>{
  const u=o.isMesh&&o.material.uniforms;
  if(u?.uOutline?.value===0&&o.material!==raftMat&&o.parent!==crane)o.layers.enable(CASTER);
});
const towerPhysics=new TowerPhysics();
const suspension={base:new THREE.Vector3(),craneRoof:0,lifting:false,dismantle:1};
let shadowDirty=true;

let frontier=2;
function updateConstruction(t) {
  shadowDirty=true;
  inkAtmosphere.value=.07+.33*smooth(.20,.75,t);
  mistProgress.value=t;
  const pilePhase=clamp(t/.085,0,1);
  for(let i=0;i<49;i++){
    const p=smooth(i/49*.72,i/49*.72+.28,pilePhase);
    const x=(i%7-3)*2.75,z=(Math.floor(i/7)-3)*2.55;
    const visible=p>0&&t<.17,head=4.8-5.2*p;
    setInstance(piles,i,x,head-2.7,z,visible?1:0,5.4,visible?1:0);
    setInstance(pileHeads,i,x,head+.05,z,visible?1:0,1,visible?1:0);
  }
  piles.instanceMatrix.needsUpdate=true;pileHeads.instanceMatrix.needsUpdate=true;
  const r=smooth(.063,.13,t),spread=.25+.75*Math.sqrt(r);
  raft.visible=r>0;raft.scale.set(spread,Math.max(.001,r),spread);
  raftMat.uniforms.uPour.value=r;
  raftMat.transparent=r<1;raftMat.uniforms.uSolid.value=r===1?1:0;
  raft.children[1].visible=r>.63;raft.children[2].visible=r>.63;

  // All eight columns appear before the first low podium terrace is laid in.
  let podiumRoof=1.4;
  podiumParts.forEach(({p:part,h},i)=>{
    const v=smooth(.193+i*.021,.214+i*.021,t);
    part.visible=v>0;part.scale.y=Math.max(.001,v);
    if(v>0)podiumRoof=Math.max(podiumRoof,part.position.y+h*v);
  });
  podium.visible=t>.193;
  for(let i=0;i<8;i++){
    const y=1.9+i*.75,w=y<3.8?25:y<5.7?20.5:15.7;
    const a=smooth(y-.12,y+.10,podiumRoof);
    setInstance(podiumBands,i,0,y,0,w*a,1,w*a);
  }
  podiumBands.instanceMatrix.needsUpdate=true;
  const towerPhase=clamp((t-.25)/.45,0,1)*8;
  const structuralTop=t<.25?1.5+9.7*smooth(.13,.19,t):Math.max(11.2,towerBase+segmentHeight*towerPhase);
  const columnHeight=Math.max(0,structuralTop-1.5);
  for(let i=0;i<8;i++){
    const face=Math.floor(i/2)*Math.PI/2,side=i%2===0?-2.9:2.9;
    const x=Math.cos(face)*side+Math.sin(face)*4.5,z=-Math.sin(face)*side+Math.cos(face)*4.5;
    setInstance(columns,i,x,1.5+columnHeight/2,z,.72,columnHeight,.72);
  }
  columns.instanceMatrix.needsUpdate=true;
  const structureOpacity=1-smooth(.57,.70,t);
  columns.visible=columnHeight>.001&&structureOpacity>0;columnContours.visible=columns.visible;
  columnMat.uniforms.uOpacity.value=structureOpacity;
  core.visible=t>.163&&structureOpacity>0;coreMat.uniforms.uOpacity.value=structureOpacity;
  core.position.y=1.5+columnHeight/2;core.scale.y=Math.max(.001,columnHeight);
  const cutaway=smooth(.702,.724,t)*(1-smooth(.817,.875,t));
  cutawayRims.visible=cutaway>.08;
  segments.forEach((s,i)=>{
    const v=clamp(towerPhase-i,0,1),grow=smooth(0,.89,v),wash=smooth(.38,1,v);
    const openBay=i===7&&cutaway>.08;
    s.group.visible=v>0;s.skin.scale.y=Math.max(.0001,grow);
    s.mat.uniforms.uOpacity.value=wash*.97;
    s.mat.uniforms.uWash.value=smooth(.45,1,v);
    s.skin.children[1].visible=wash>.3&&!(i>=6&&cutaway>.08);
    s.skin.children[2].visible=wash>.16;
    s.lip.visible=v>.76;s.lip.scale.y=Math.max(.001,smooth(.76,.98,v));
    s.lip.children[0].visible=!openBay;s.lip.children[1].visible=!openBay;
    s.upperLip.visible=v>.91&&!openBay;s.emblems.visible=v>.88&&!openBay;
    if(i>=6)s.mat.uniforms.uCutaway.value=cutaway;
    if(i===7)s.skin.children[0].layers[cutaway>.3?'disable':'enable'](CASTER);
  });
  for(let i=0;i<64;i++){
    const seg=Math.floor(i/8),level=i%8;
    const g=seg===7&&cutaway>.08?0:smooth(level/8*.68,level/8*.68+.14,clamp(towerPhase-seg,0,1));
    const y=towerBase+seg*segmentHeight+(level+.45)*(segmentHeight/8);
    const w=10+4.4*(level+.45)/8;
    setInstance(floorPlates,i,0,y,0,w*g,1,w*g);
    setInstance(floorEdges,i,0,y-.03,0,w*g,1,w*g);
  }
  floorPlates.instanceMatrix.needsUpdate=true;floorEdges.instanceMatrix.needsUpdate=true;
  frontier=Math.max(4,structuralTop);
  crownParts.forEach((g,i)=>{
    const c=smooth(.695+i*.018,.713+i*.018,t);
    g.visible=c>0;g.scale.y=Math.max(.001,c);
    if(i===0){g.userData.ink.uniforms.uCutaway.value=cutaway;g.children[0].layers[cutaway>.3?'disable':'enable'](CASTER);g.children[1].visible=cutaway<.08;}
    if(c>0)frontier=Math.max(frontier,crown.position.y+g.position.y+g.userData.height*c);
  });
  crownRings.forEach((g,i)=>{g.visible=t>.712+i*.018;});

  const lift=smooth(.710,.751,t),entry=smooth(.710,.758,t);
  const ballFade=smooth(.710,.720,t)*(1-smooth(.843,.876,t));
  damper.visible=t>.710&&t<.876;
  suspension.base.set(8*(1-entry),damperLevel-2.2*(1-lift),.8);suspension.entry=entry;
  sphereMat.uniforms.uOpacity.value=ballFade;
  sphere.children[1].material.uniforms.uOpacity.value=ballFade;
  sphereBandMat.uniforms.uOpacity.value=ballFade;
  damperFrame.visible=t>.751&&cutaway>.12;
  supportRing.visible=t>.758&&cutaway>.12;
  cables.visible=t>.765&&t<.876;
  cables.material.opacity=smooth(.765,.779,t)*(1-smooth(.843,.876,t))*.95;

  // The crane is centered on a visible roof plate, including during crown assembly.
  const craneRoof=frontier,dismantle=1-smooth(.807,.834,t);
  crane.visible=t>.183&&dismantle>0;cranePlatform.visible=crane.visible;
  crane.position.set(0,craneRoof+.22*dismantle,0);crane.scale.y=Math.max(.001,dismantle);
  crane.rotation.y=-.28*(1-smooth(.695,.714,t));
  craneMaterial.opacity=dismantle*.95;
  cranePlatform.position.y=craneRoof;
  cranePlatform.scale.y=Math.max(.001,dismantle);
  hoistCable.visible=crane.visible&&t<.784;
  const lifting=t>.710&&t<.784;
  Object.assign(suspension,{craneRoof,lifting});
  hoistCable.material.opacity=dismantle*(lifting?1-smooth(.778,.784,t):1)*.9;
  if(crane.visible)frontier=Math.max(frontier,craneRoof);
  spireParts.forEach(({g,base,h},i)=>{
    const s=smooth(.84+i*.022,.885+i*.023,t);
    g.visible=s>0;g.scale.y=Math.max(.001,s);
    g.position.y=base+h*s/2+4*Math.sin(s*Math.PI)*(1-s);
    if(s>0)frontier=Math.max(frontier,spire.position.y+g.position.y+h*s/2);
  });
  poseSuspension();
  const stamp=smooth(.945,.985,t);
  $('seal').classList.toggle('complete',t>.968);
  $('seal').style.transform=`rotate(-4deg) scale(${1+.22*Math.sin(stamp*Math.PI)})`;
  $('seal').style.opacity=stamp*.9;
}

// Ball, cables and hoist take their offsets from the physics, every frame.
function poseSuspension() {
  const [ax,az]=towerPhysics.axes,{base,lifting,entry}=suspension;
  const hung=towerPhysics.engaged,free=1-entry*.85;
  const dx=hung?ax.ball:ax.hook*free,dz=hung?az.ball:az.hook*free;
  damper.position.set(base.x+dx,base.y+(dx*dx+dz*dz)*.03,base.z+dz);
  damper.rotation.set(dz*.065,0,-dx*.065);
  const arr=cableGeo.attributes.position.array;
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4,j=i*6;
    arr[j]=Math.cos(angle)*3.55;arr[j+1]=damperAnchor;arr[j+2]=.8+Math.sin(angle)*3.55;
    const attachment=new THREE.Vector3(Math.cos(angle)*1.5,2.65,Math.sin(angle)*1.5).applyEuler(damper.rotation).add(damper.position);
    arr[j+3]=attachment.x;arr[j+4]=attachment.y;arr[j+5]=attachment.z;
  }
  cableGeo.attributes.position.needsUpdate=true;cableGeo.computeBoundingSphere();
  trolley.position.x=lifting?base.x:12;
  crane.updateMatrixWorld(true);
  const hookTop=new THREE.Vector3(trolley.position.x,8.6,0).applyMatrix4(crane.matrixWorld);
  const hookBottom=lifting?damper.position.clone().add(new THREE.Vector3(0,sphereRadius,0)):
    new THREE.Vector3(12,1.2,0).applyMatrix4(crane.matrixWorld).add(new THREE.Vector3(ax.hook,(ax.hook**2+az.hook**2)*.06,az.hook));
  suspension.rope=Math.max(2,hookTop.y-hookBottom.y);
  const rope=hoistGeo.attributes.position.array;
  rope.set([...hookTop.toArray(),...hookBottom.toArray(),...hookBottom.toArray(),hookBottom.x-.25,hookBottom.y-.35,hookBottom.z]);
  hoistGeo.attributes.position.needsUpdate=true;hoistGeo.computeBoundingSphere();
}

const ticks=$('stage-ticks');
STAGES.forEach((s,i)=>{
  const b=document.createElement('button');b.textContent=s.label;b.title=s.title;b.setAttribute('aria-label',`前往${s.title}`);
  b.style.left=`${s.start*100}%`;
  b.addEventListener('click',()=>setProgress(s.start+.001,false));ticks.appendChild(b);
});
function updateUI() {
  const t=state.t;
  const index=Math.min(4,STAGES.findIndex(s=>t<s.end)===-1?4:STAGES.findIndex(s=>t<s.end));
  if(index!==stageIndex) {
    stageIndex=index;const s=STAGES[index];
    $('stage-number').textContent=stageNumbers[index];$('stage-title').textContent=s.title;$('stage-caption').textContent=s.caption;$('scene-note').textContent=s.note;
    [...ticks.children].forEach((b,i)=>{b.classList.toggle('current',i===index);if(i===index)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
  }
  if(index===4){setText('stage-title',t>.975?'水墨成塔':'塔尖安裝');setText('stage-caption',t>.975?'雲霧散開，台北的天際線在紙上留下一筆。':STAGES[4].caption);}
  const pct=Math.round(t*100);
  $('progress').value=t;
  $('track-fill').style.width=`${t*100}%`;
  setText('progress-readout',index===2?`第 ${Math.min(8,Math.floor((t-.25)/.45*8)+1)} 節 / 8`:`${pct}％`);
  $('progress').setAttribute('aria-valuetext',`${STAGES[index].title}，百分之${pct}`);
}
function updatePlayButton() {
  const label=state.playing?'暫停播放':state.t>=1?'重新播放':'開始播放';
  $('play').setAttribute('aria-label',label);$('play').title=label;
  $('play-icon').setAttribute('d',state.playing?'M8 6v12M16 6v12':'M8 5l11 7-11 7z');
  $('play-icon').style.fill=state.playing?'none':'currentColor';
}
function toggleRotation(value=!state.rotating) {
  state.rotating=value;controls.autoRotate=value;$('rotate').classList.toggle('active',value);$('rotate').setAttribute('aria-pressed',String(value));$('rotate').setAttribute('aria-label',value?'關閉自動環繞':'開啟自動環繞');
}
function frameCamera(immediate=false) {
  const visibleTop=Math.max(frontier,crane.visible?crane.position.y+12*crane.scale.y:0);
  const framingHeight=Math.max(34,visibleTop+6);
  const fill=mobile?Math.max(.35,.55-(safeTopShift+safeBottomShift)/height):.63;
  const frustum=2*Math.tan(THREE.MathUtils.degToRad(camera.fov)/2);
  const focus=smooth(.704,.734,state.t)*(1-smooth(.806,.84,state.t));
  const normalDistance=Math.max(framingHeight/(frustum*fill),34/(frustum*(width/height)*.84));
  const dist=normalDistance*THREE.MathUtils.lerp(1,mobile?.65:.62,focus);
  const targetY=THREE.MathUtils.lerp(Math.max(3,visibleTop*.46),damperLevel-4,focus);
  const direction=new THREE.Vector3(1.12,THREE.MathUtils.lerp(1.3,.45,smooth(.1,.35,state.t)),1.8).normalize();
  const following=immediate||performance.now()-state.lastInteraction>9000;
  if(immediate) {
    controls.target.set(0,targetY,0);camera.position.copy(direction).multiplyScalar(dist).add(controls.target);
  } else if(following) {
    const diff=targetY-controls.target.y;controls.target.y+=diff*.028;camera.position.y+=diff*.028;
    const offset=camera.position.clone().sub(controls.target);const current=offset.length();
    const nextDistance=THREE.MathUtils.lerp(current,dist,.018);
    const elevation=THREE.MathUtils.lerp(offset.y/current,direction.y,.018);
    const horizontal=Math.hypot(offset.x,offset.z);
    const nextHorizontal=nextDistance*Math.sqrt(1-elevation*elevation);
    offset.x*=nextHorizontal/Math.max(.001,horizontal);offset.z*=nextHorizontal/Math.max(.001,horizontal);offset.y=nextDistance*elevation;
    camera.position.copy(controls.target).add(offset);
  }
  const viewOffset=mobile?.075-(safeTopShift-safeBottomShift)/(2*height):.09;
  camera.setViewOffset(width,height,0,height*viewOffset,width,height);
  camera.updateProjectionMatrix();
  if(following){
    camera.lookAt(controls.target);camera.updateMatrixWorld();
    // Screen-space framing reserves the panel area without changing its layout.
    const frontierY=(1-new THREE.Vector3(0,frontier,0).project(camera).y)/2;
    const heroY=damper.visible?(1-damper.position.clone().project(camera).y)/2:.38;
    const correction=Math.max((heroY-.38)*focus,frontierY-(mobile?.63:.67));
    camera.setViewOffset(width,height,0,height*(viewOffset+correction),width,height);
    camera.updateProjectionMatrix();
  }
}
function restoreCamera() {
  controls.autoRotate=false;controls.enableDamping=false;
  controls.update(0); // Consume pending orbit motion before placing the camera.
  frameCamera(true);camera.lookAt(controls.target);controls.update(0);
  controls.enableDamping=true;controls.autoRotate=state.rotating;
}
function setProgress(value, resetView=true) {
  state.playing=false;state.t=clamp(Number.isFinite(Number(value))?Number(value):0,0,1);
  updateConstruction(state.t);updateUI();updatePlayButton();
  // The debug hook uses a known camera pose; touch scrubbing preserves the user's view.
  if(resetView)restoreCamera();
  else frameCamera();
  if(resetView){towerPhysics.reset();fx.clear();swayUniform.value.set(0,0);applySky(0,true);updateMist(0);poseSuspension();}
  else applySky(0);
  draw();
}
window.__setProgress=setProgress;
$('progress').addEventListener('input',event=>setProgress(event.target.value,false));
$('progress').addEventListener('pointerdown',()=>{state.playing=false;updatePlayButton();});
$('play').addEventListener('click',()=>{if(state.t>=1)state.t=0;state.playing=!state.playing;state.startDelay=0;updatePlayButton();});
$('rotate').addEventListener('click',()=>toggleRotation());
$('reset').addEventListener('click',()=>{state.lastInteraction=-Infinity;restoreCamera();draw();});
function updateMist(time) {
  mistThick.value=(1+sky.rain*.9+sky.cloud*.25)*(1-sky.wind*.25);
  const part=smooth(.92,1,state.t);
  for(let i=0;i<mistBands.length;i++){
    const b=mistBands[i];
    b.mesh.position.x=b.x+Math.sin(time*.045*b.speed+i*1.7)*10+(i%2?1:-1)*part*42;
    b.mesh.position.y=b.y+Math.sin(time*.035+i)*.8;
    b.mesh.quaternion.copy(camera.quaternion);
    b.mesh.material.uniforms.uTime.value=time*b.speed;
  }
}
window.addEventListener('resize',()=>{
  width=innerWidth;height=innerHeight;mobile=width<=600;
  readLayoutInsets();inkResolution.value.set(width,height);
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.5:2));renderer.setSize(width,height);
  camera.aspect=width/height;paintSheets();restoreCamera();draw();
});

// ---------- Light, weather, physics and sound share the frame clock below ----------
const sky=createSky();
const fx=new WeatherFX(scene,{mobile,resolution:inkResolution,ink:{value:new THREE.Color()}});
const fxInk=fx.rainUniforms.uInk.value;
const DAY={paper:new THREE.Color().setRGB(.936,.931,.889),ink:new THREE.Color().setRGB(.016,.025,.020)};
const NIGHT={paper:new THREE.Color('#26313f'),ink:new THREE.Color('#b89a5c'),rain:new THREE.Color(.45,.55,.66),mist:new THREE.Color(.10,.14,.20)};
const DUSK=new THREE.Color().setRGB(1.22,.90,.66),WHITE=new THREE.Color(1,1,1);
const CROWN=['#a06be0','#ff4a3a','#ff8a2a','#ffd23a','#3fd07a','#3f8cff','#5a55e8']; // Sunday first
const crownColor=new THREE.Color(CROWN[new Date().getDay()]);
let daylight=lightAt(sky.hour),dark=null,nextBolt=3,quakeShift=0;
const shadowCamera=new THREE.OrthographicCamera(-66,66,66,-66,1,330);shadowCamera.layers.set(CASTER);
const shadowBias=new THREE.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
const depthOnly=new THREE.ShaderMaterial({side:THREE.DoubleSide,
  vertexShader:`void main(){vec4 p=vec4(position,1.);
    #ifdef USE_INSTANCING
      p=instanceMatrix*p;
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*p;}`,
  fragmentShader:'void main(){gl_FragColor=vec4(1.);}'});
const shadowDir=new THREE.Vector3();

function applySky(dt,immediate=false) {
  updateSky(sky,state.t,dt,immediate);
  daylight=lightAt(sky.hour,sky.cloud);
  const {dir,night,strength,warm,lamps}=daylight,u=light;
  u.uLightDir.value.set(...dir);u.uSun.value=strength;u.uNight.value=night;u.uLamp.value=lamps;
  u.uSunTint.value.copy(WHITE).lerp(DUSK,warm*(1-night));
  u.uGloom.value=sky.cloud*(1-night);u.uWet.value=immediate?sky.rain:u.uWet.value+(sky.rain-u.uWet.value)*Math.min(1,dt*.5);
  u.uPaper.value.copy(DAY.paper).multiplyScalar(1-sky.cloud*.42).lerp(NIGHT.paper,night);
  u.uInk.value.copy(DAY.ink).lerp(NIGHT.ink,smooth(.25,.85,night));
  mistTone.value.setRGB(1,1,1).multiplyScalar(1-sky.cloud*.36).lerp(NIGHT.mist,night);
  u.uCrown.value.copy(crownColor).multiplyScalar(smooth(.89,.97,state.t));
  fxInk.copy(DAY.ink).lerp(NIGHT.rain,night);
  for(const line of inkLines)line.material.color.copy(line.day).lerp(line.night,night);
  // Paper layers are ordinary DOM canvases, blended by the compositor.
  $('paper-night').style.opacity=night.toFixed(3);
  $('paper-storm').style.opacity=(sky.cloud*(.86-night*.30)).toFixed(3);
  $('dusk').style.opacity=(warm*(1-night*.75)*.95).toFixed(3);
  placeDisc();
  const isDark=night>.5;
  if(isDark!==dark){dark=isDark;document.body.classList.toggle('dark',dark);document.querySelector('meta[name=theme-color]').content=dark?'#1f2936':'#eeece3';}
  document.body.classList.toggle('gloom',sky.cloud>.45&&!dark);
}
// Sun and moon are painted on the paper, but keep to the side the light comes from.
function placeDisc() {
  const disc=$('disc'),[x,y,z]=daylight.dir,len=Math.hypot(x,z)||1;
  const e=camera.matrixWorld.elements,fl=Math.hypot(e[8],e[10])||1;
  const right=(x*e[0]+z*e[2])/len,ahead=-(x*e[8]+z*e[10])/len/fl;
  const show=smooth(-.15,.3,ahead)*(1-sky.cloud*.95)*smooth(0,.07,Math.abs(daylight.height));
  disc.style.opacity=(show*(daylight.isSun?.85:.92)).toFixed(3);
  disc.style.transform=`translate(${(.5+(mobile?.30:.27)*right)*width}px,${(mobile?.62-.27*y:.60-.40*y)*height}px) translate(-50%,-50%)`;
  disc.classList.toggle('moon',!daylight.isSun);
}
function renderShadow() {
  const dir=light.uLightDir.value;
  if(light.uSun.value<.01||(!shadowDirty&&shadowDir.distanceToSquared(dir)<2e-7))return;
  shadowDirty=false;shadowDir.copy(dir);
  shadowCamera.position.set(0,50,0).addScaledVector(dir,160);shadowCamera.lookAt(0,50,0);shadowCamera.updateMatrixWorld();
  light.uShadowMatrix.value.multiplyMatrices(shadowBias,shadowCamera.projectionMatrix).multiply(shadowCamera.matrixWorldInverse);
  // The map must not be bound as an input while it is being written.
  scene.overrideMaterial=depthOnly;renderer.setRenderTarget(shadowTarget);renderer.clear();renderer.render(scene,shadowCamera);
  renderer.setRenderTarget(null);scene.overrideMaterial=null;
}
function draw() { renderShadow();renderer.render(scene,camera); }

// Height of whatever is standing at (x,z): splashes land on terraces and on the rising roof.
const surfaces=[[12.3,2.4,1.4],[10.1,1.9,3.8],[7.7,2,5.7]];
function surfaceAt(x,z) {
  const r=Math.max(Math.abs(x),Math.abs(z));let y=-2;
  if(state.t>.10&&r<12)y=1.5;
  surfaces.forEach(([half,h,base],i)=>{if(r<half&&state.t>.214+i*.021)y=base+h;});
  if(r<5&&state.t>.26)y=Math.max(y,frontier);
  return y;
}
function updateWeather(dt) {
  const gust=towerPhysics.gustiness,swing=Math.sin(elapsed*.07)*.35;
  const wx=gust*Math.cos(swing),wz=gust*Math.sin(swing);
  nextBolt-=dt*sky.bolt;
  if(nextBolt<=0&&sky.bolt>.15) {
    const near=Math.random()<.3&&state.t>.3,distance=near?.05:.2+Math.random()*.7;
    if(!reducedMotion)fx.strike(camera,controls.target,frontier,near,width/height);
    sound?.thunder(distance);nextBolt=5+Math.random()*6;
  }
  fx.update(dt,{rain:sky.rain,windX:wx,windZ:wz,surface:surfaceAt});
  light.uFlash.value=fx.flash*.6;$('flash').style.opacity=(fx.flash*.34).toFixed(3);
}
function updatePhysics(dt) {
  towerPhysics.advance(dt,{wind:sky.wind,damper:state.t>=.765,rope:suspension.rope});
  const [ax,az]=towerPhysics.axes,calm=reducedMotion?.25:1;
  // Taller structures have a longer arm; the pits of stage one barely move.
  const reach=Math.pow(clamp(frontier/SWAY_TOP,0,1),.6)*calm;
  swayUniform.value.set(ax.x*reach,az.x*reach);
  poseSuspension();
  quakeShift=reducedMotion?0:towerPhysics.ground*9;
}

// ---------- Sway record: real traces of the simulation, drawn like a seismograph ----------
const trace={canvas:$('trace'),tower:[],ball:[],wait:0};
function updateTrace(dt) {
  trace.wait+=dt;if(trace.wait<1/20)return;trace.wait%=1/20;
  const a=towerPhysics.axes[0];trace.tower.push(a.x);trace.ball.push(towerPhysics.engaged?a.ball:NaN);
  if(trace.tower.length>260){trace.tower.shift();trace.ball.shift();}
  const c=trace.canvas,ratio=Math.min(devicePixelRatio,2),w=c.clientWidth,h=c.clientHeight;if(!w)return;
  if(c.width!==Math.round(w*ratio)){c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);}
  const g=c.getContext('2d');g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);
  const line=(data,scale,color,thick)=>{
    g.beginPath();let pen=false;
    data.forEach((v,i)=>{if(Number.isNaN(v)){pen=false;return;}const x=w-(data.length-1-i)*w/260,y=h/2-clamp(v*scale,-1,1)*(h/2-2);pen?g.lineTo(x,y):g.moveTo(x,y);pen=true;});
    g.strokeStyle=color;g.lineWidth=thick;g.lineJoin='round';g.stroke();
  };
  line([0,...Array(259).fill(0)],1,dark?'#ffffff22':'#4d5c4933',1);
  line(trace.ball,.4,dark?'#e0866f':'#a54135',1);line(trace.tower,1.1,dark?'#e6d6aa':'#333e39',1.4);
  const cut=towerPhysics.reduction;
  setText('trace-note',towerPhysics.shaking?'地震中':!towerPhysics.engaged?'阻尼球未裝':cut===null?'量測中':cut>0?`減振 ${Math.round(cut*100)}％`:'減振 0％');
}

// ---------- Sound events fire when construction passes them during playback ----------
let sound=null,soundOn=false,heardT=0;
function construct(previous,t) {
  const crossed=mark=>previous<mark&&t>=mark;
  if(t<=previous||t-previous>.02)return;
  if(t<.07)for(let i=0;i<49;i+=3)if(crossed(.085*(i/49*.72+.10)))sound.pile();
  for(let i=0;i<8;i++)if(crossed(.135+i*.006))sound.beam();
  for(let i=0;i<3;i++)if(crossed(.214+i*.021))sound.beam();
  for(let i=1;i<=64;i++)if(crossed(.25+.45*i/64))i%8?sound.rivet():sound.beam();
  for(let i=0;i<3;i++)if(crossed(.713+i*.018))sound.rivet();
  if(crossed(.765))sound.bell();
  for(let i=0;i<4;i++)if(crossed(.885+i*.023))sound.beam();
  if(crossed(.965))sound.stamp();
  STAGES.forEach((s,i)=>{if(crossed(s.start))sound.phrase(i);});
  if(crossed(.975))sound.phrase(5);
}
function updateSound() {
  if(!sound){heardT=state.t;return;}
  if(soundOn)construct(heardT,state.t);heardT=state.t;
  const working=state.playing&&state.startDelay<=0&&crane.visible;
  sound.update({gust:towerPhysics.gustiness,rain:sky.rain,quake:towerPhysics.quakeLevel,night:daylight.night,
    hoist:working?(state.t>.710&&state.t<.765?1:.4):0});
}
function toggleSound() {
  const Context=window.AudioContext||window.webkitAudioContext;if(!Context)return;
  if(!sound)sound=new SoundScape(new Context());
  soundOn=!soundOn;sound.ctx.resume();sound.setEnabled(soundOn);
  if(soundOn)sound.phrase(Math.max(0,stageIndex));
  $('sound').classList.toggle('active',soundOn);$('sound').setAttribute('aria-pressed',String(soundOn));
  $('sound').setAttribute('aria-label',soundOn?'關閉音效':'開啟音效');$('sound-glyph').textContent=soundOn?'聲':'靜';
}
document.addEventListener('visibilitychange',()=>{if(sound)document.hidden?sound.ctx.suspend():sound.ctx.resume();});

// ---------- Sky controls ----------
function buildMenu(kind,options,key) {
  const button=$(kind),menu=$(`${kind}-menu`);
  const close=()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');};
  const entries=[['','自','自動'],...Object.entries(options).map(([id,o])=>[id,o.glyph,o.name])];
  for(const [id,glyph,name] of entries) {
    const b=document.createElement('button');b.type='button';b.innerHTML=`<b>${glyph}</b><span>${name}</span>`;
    b.setAttribute('aria-pressed',String(!id));
    b.addEventListener('click',()=>{sky[key]=id||null;if(kind==='weather')nextBolt=Math.min(nextBolt,1.5);
      [...menu.children].forEach(o=>o.setAttribute('aria-pressed',String(o===b)));close();button.focus();});
    menu.appendChild(b);
  }
  button.addEventListener('click',()=>{const open=menu.hidden;document.querySelectorAll('.sky-menu').forEach(m=>{m.hidden=true;});
    document.querySelectorAll('.sky-button[aria-expanded]').forEach(o=>o.setAttribute('aria-expanded','false'));
    menu.hidden=!open;button.setAttribute('aria-expanded',String(open));});
  document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!button.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){close();button.focus();}});
}
buildMenu('weather',WEATHER,'manualWeather');buildMenu('hour',HOURS,'manualHour');
$('quake').addEventListener('click',()=>towerPhysics.quake());
$('sound').addEventListener('click',toggleSound);
function updateSkyLabels() {
  setText('weather-glyph',WEATHER[sky.bolt>.45?'storm':sky.wind>.7?'typhoon':sky.rain>.12?'rain':'clear'].glyph);
  const h=sky.hour;setText('hour-glyph',sky.manualHour?HOURS[sky.manualHour].glyph:h<5||h>=18.6?'夜':h<10?'晨':h<15.5?'午':'暮');
}
// Debug hook: __setSky({weather:'storm',hour:'night'}); null returns to the script.
window.__setSky=({weather=null,hour=null}={})=>{sky.manualWeather=weather;sky.manualHour=hour;applySky(0,true);updateSkyLabels();draw();};
window.__lab={physics:towerPhysics,sky,fx,bolt:near=>fx.strike(camera,controls.target,frontier,near,width/height),step:seconds=>{for(let i=0;i<seconds*60;i++){updatePhysics(1/60);updateTrace(1/60);fx.update(1/60,{rain:sky.rain,windX:towerPhysics.gustiness,windZ:0,surface:surfaceAt});}draw();}};

// Sustained slow frames lower the canvas resolution one step at a time; line widths stay in CSS pixels.
let slowFrames=0;
function guardFrameRate(ms) {
  if(ms>250)return; // a background tab or a stall, not a trend
  slowFrames=clamp(slowFrames+(ms>26?1:-1.5),0,90);
  const ratio=renderer.getPixelRatio();
  if(slowFrames>=90&&ratio>1){renderer.setPixelRatio(Math.max(1,ratio-.25));slowFrames=0;}
}
let lastTime=performance.now(),elapsed=0,mistTime=0;
updateConstruction(0);updateUI();updatePlayButton();toggleRotation(state.rotating);frameCamera(true);camera.lookAt(controls.target);controls.update(0);
applySky(0,true);updateSkyLabels();updateMist(0);draw();
window.__ready=true;
function animate(now) {
  requestAnimationFrame(animate);
  guardFrameRate(now-lastTime);
  const dt=Math.min((now-lastTime)/1000,.05);lastTime=now;elapsed+=dt;
  if(state.playing) {
    if(state.startDelay>0)state.startDelay-=dt;
    else {
      state.t=Math.min(1,state.t+dt/88);updateConstruction(state.t);updateUI();
      if(state.t>=1){state.playing=false;updatePlayButton();}
    }
  }
  frameCamera();
  controls.update(dt);
  if(quakeShift){camera.view.offsetX+=quakeShift;camera.view.offsetY+=quakeShift*.45;camera.updateProjectionMatrix();}
  applySky(dt);updateSkyLabels();
  updatePhysics(dt);updateWeather(dt);updateTrace(dt);updateSound();
  mistTime+=dt*(1+sky.wind*5);updateMist(reducedMotion?0:mistTime);
  draw();
}
requestAnimationFrame(animate);
