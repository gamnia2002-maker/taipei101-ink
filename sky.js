// Time of day and weather as plain data. No rendering here, so it can run in Node.
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const lerp=(a,b,u)=>a+(b-a)*u;
export const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};

export const WEATHER={
  clear:{glyph:'晴',name:'晴朗',cloud:0,rain:0,wind:.14,bolt:0},
  rain:{glyph:'雨',name:'細雨',cloud:.55,rain:.42,wind:.32,bolt:0},
  storm:{glyph:'雷',name:'雷雨',cloud:.95,rain:.8,wind:.58,bolt:1},
  typhoon:{glyph:'颱',name:'颱風',cloud:.85,rain:1,wind:1,bolt:.3},
};
export const HOURS={
  dawn:{glyph:'晨',name:'清晨',hour:7},
  noon:{glyph:'午',name:'正午',hour:12},
  dusk:{glyph:'暮',name:'黃昏',hour:17.6},
  night:{glyph:'夜',name:'入夜',hour:21},
};
// [progress, hour (past 24 is the next day), weather]
const SCRIPT=[
  [0,6.8,'clear'],[.13,9,'clear'],[.25,12,'clear'],[.36,14,'clear'],[.42,15,'rain'],
  [.48,15.8,'storm'],[.56,16.6,'storm'],[.61,17.7,'clear'],[.655,20,'clear'],[.695,23,'clear'],
  [.725,31.5,'rain'],[.755,33,'typhoon'],[.83,38,'typhoon'],[.87,39.5,'rain'],[.91,40.5,'clear'],
  [.965,41.6,'clear'],[1,42.9,'clear'],
];
const KEYS=['cloud','rain','wind','bolt'];
export function scriptAt(t) {
  let i=0;while(i<SCRIPT.length-2&&t>SCRIPT[i+1][0])i++;
  const [a,ha,wa]=SCRIPT[i],[b,hb,wb]=SCRIPT[i+1],u=clamp((t-a)/(b-a));
  const out={hour:lerp(ha,hb,u)%24,weather:u<.5?wa:wb};
  for(const k of KEYS)out[k]=lerp(WEATHER[wa][k],WEATHER[wb][k],u);
  return out;
}
export function createSky() {
  return {hour:SCRIPT[0][1],...scriptAt(0),manualWeather:null,manualHour:null};
}
// Auto follows the construction; a manual choice wins. Large jumps ease instead of cutting.
export function updateSky(sky,t,dt,immediate=false) {
  const auto=scriptAt(t),w=sky.manualWeather?WEATHER[sky.manualWeather]:auto;
  sky.weather=sky.manualWeather??auto.weather;
  const ease=immediate?1:1-Math.exp(-dt/.9);
  for(const k of KEYS)sky[k]+=(w[k]-sky[k])*ease;
  const target=sky.manualHour?HOURS[sky.manualHour].hour:auto.hour;
  const diff=((target-sky.hour+36)%24)-12;
  sky.hour=(sky.hour+diff*ease+24)%24;
  return sky;
}
// R and V are the horizontal right and toward-viewer axes of the default camera pose.
const R=[.85,-.53],V=[.53,.85];
export function lightAt(hour,cloud=0) {
  const theta=(hour-6)/12*Math.PI,height=Math.sin(theta),isSun=height>0;
  const night=1-smooth(-.20,.16,height);
  const side=isSun?-Math.cos(theta):Math.cos(theta)*.8;
  const toward=isSun?-.42+1.15*height:-.38;
  const up=isSun?.16+1.05*height:.35+.6*Math.abs(height);
  const d=[R[0]*side+V[0]*toward,up,R[1]*side+V[1]*toward],l=Math.hypot(...d);
  return {
    dir:d.map(v=>v/l),isSun,height,night,
    strength:smooth(.0,.2,Math.abs(height))*(isSun?1:.62)*(1-cloud*.88),
    warm:Math.exp(-Math.pow((height-.05)/.24,2))*(1-cloud*.75),
    lamps:clamp(1-smooth(-.12,.28,height)+cloud*.22),
  };
}
