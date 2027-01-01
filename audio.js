// Everything heard is synthesised here; no recordings are loaded.
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const A2=110,PENTATONIC=[0,2,5,7,9];
const degree=n=>A2*Math.pow(2,(PENTATONIC[((n%5)+5)%5]+12*Math.floor(n/5))/12);
// One short phrase for each construction stage, then the closing phrase.
const PHRASES=[
  [[0,0],[3,.55],[5,1.2]],[[2,0],[5,.4],[7,.85],[5,1.6]],[[5,0],[7,.35],[8,.7],[10,1.3]],
  [[1,0],[4,.9],[3,1.9]],[[7,0],[8,.4],[10,.8],[12,1.5]],
  [[0,0],[5,.3],[7,.75],[10,1.25],[12,2],[10,2.9],[15,3.6]],
];
export class SoundScape {
  constructor(ctx){
    this.ctx=ctx;const rate=ctx.sampleRate;
    this.master=ctx.createGain();this.master.gain.value=0;
    const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-14;limiter.ratio.value=8;limiter.release.value=.3;
    this.master.connect(limiter);limiter.connect(ctx.destination);
    const noise=(seconds,brown)=>{
      const b=ctx.createBuffer(1,rate*seconds,rate),d=b.getChannelData(0);let last=0;
      for(let i=0;i<d.length;i++){const w=Math.random()*2-1;if(brown){last=(last+.02*w)/1.02;d[i]=last*3.5;}else d[i]=w;}
      const fade=Math.floor(rate*.25);for(let i=0;i<fade;i++){const u=i/fade;d[i]=d[i]*Math.sqrt(u)+d[d.length-fade+i]*Math.sqrt(1-u);}
      b.loopEnd=seconds-.25;return b;
    };
    this.white=noise(4,false);this.brown=noise(7,true);
    const ir=ctx.createBuffer(2,rate*2.8,rate);
    for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,3.2);}
    const room=ctx.createConvolver();room.buffer=ir;this.wet=ctx.createGain();this.wet.gain.value=.5;this.wet.connect(room);room.connect(this.master);
    const bed=(buffer,...filters)=>{
      const s=ctx.createBufferSource();s.buffer=buffer;s.loop=true;s.loopEnd=buffer.loopEnd;
      let node=s;const nodes=filters.map(([type,f,q=.7])=>{const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=q;node.connect(b);node=b;return b;});
      const gain=ctx.createGain();gain.gain.value=0;node.connect(gain);gain.connect(this.master);s.start(0,Math.random()*2);return {gain:gain.gain,filters:nodes};
    };
    this.wind=bed(this.brown,['bandpass',260,.5]);
    this.howl=bed(this.white,['bandpass',520,14]);
    this.rain=bed(this.white,['highpass',900],['lowpass',6500]);
    this.rumble=bed(this.brown,['lowpass',95]);
    this.motor=bed(this.brown,['bandpass',145,7]);
    // Insects on calm nights: a high tone pulsed by a slow square wave.
    const tone=ctx.createOscillator(),pulse=ctx.createOscillator(),depth=ctx.createGain(),am=ctx.createGain(),night=ctx.createGain();
    tone.frequency.value=4150;pulse.type='triangle';pulse.frequency.value=17;depth.gain.value=.5;am.gain.value=.5;night.gain.value=0;
    pulse.connect(depth);depth.connect(am.gain);tone.connect(am);am.connect(night);night.connect(this.master);tone.start();pulse.start();this.insects=night.gain;
    this.strings=new Map();this.lastHit=-1;
  }
  setEnabled(on){this.master.gain.setTargetAtTime(on?.85:0,this.ctx.currentTime,.12);}
  update({gust=0,rain=0,quake=0,hoist=0,night=0}) {
    const now=this.ctx.currentTime,set=(p,v)=>p.setTargetAtTime(v,now,.25);
    set(this.wind.gain,.10+gust*gust*1.0);set(this.wind.filters[0].frequency,170+gust*420);
    set(this.howl.gain,Math.max(0,gust-.45)*.55);set(this.howl.filters[0].frequency,360+gust*430);
    set(this.rain.gain,rain*rain*.17+rain*.035);set(this.rain.filters[0].frequency,1500-rain*900);
    set(this.rumble.gain,quake*1.6);set(this.motor.gain,hoist*.9);
    set(this.insects,night*(1-clamp(rain*4))*(1-clamp(gust*1.6))*.010);
  }
  envelope(at,peak,decay,wet=.2) {
    const g=this.ctx.createGain();g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(peak,at+.004);g.gain.exponentialRampToValueAtTime(.0001,at+decay);
    g.connect(this.master);if(wet){const s=this.ctx.createGain();s.gain.value=wet;g.connect(s);s.connect(this.wet);}return g;
  }
  burst(at,buffer,type,freq,q,peak,decay,wet) {
    const s=this.ctx.createBufferSource(),f=this.ctx.createBiquadFilter();s.buffer=buffer;f.type=type;f.frequency.value=freq;f.Q.value=q;
    s.connect(f);f.connect(this.envelope(at,peak,decay,wet));s.start(at,Math.random()*2);s.stop(at+decay+.05);return f;
  }
  // Inharmonic partials give struck steel its clang.
  metal(freq,peak=.1,decay=.5,at=this.ctx.currentTime) {
    for(const [ratio,level,length] of [[1,1,1],[2.76,.6,.7],[5.4,.35,.45],[8.93,.18,.25]]) {
      const o=this.ctx.createOscillator();o.frequency.value=freq*ratio;o.connect(this.envelope(at,peak*level,decay*length,.35));o.start(at);o.stop(at+decay+.05);
    }
    this.burst(at,this.white,'highpass',2500,.7,peak*.6,.05,.1);
  }
  limited(gap){const now=this.ctx.currentTime;if(now-this.lastHit<gap)return false;this.lastHit=now;return true;}
  pile(){
    if(!this.limited(.3))return;const at=this.ctx.currentTime,o=this.ctx.createOscillator();
    o.frequency.setValueAtTime(120,at);o.frequency.exponentialRampToValueAtTime(42,at+.16);
    o.connect(this.envelope(at,.75,.42,.25));o.start(at);o.stop(at+.5);
    this.metal(310+Math.random()*50,.045,.32,at);this.burst(at,this.brown,'lowpass',420,.7,.8,.2,.2);
  }
  rivet(){if(this.limited(.12))this.metal(900+Math.random()*700,.022+Math.random()*.016,.20);}
  beam(){this.lastHit=this.ctx.currentTime;this.metal(196+Math.random()*30,.11,1.5);}
  bell(){this.metal(73.4,.30,6);this.metal(147.5,.10,4);}
  stamp(){const at=this.ctx.currentTime;this.burst(at,this.brown,'lowpass',240,.8,1.4,.28,.2);this.burst(at,this.white,'bandpass',900,1,.06,.07,.1);}
  // distance 0..1: near strikes crack first, far ones only roll.
  thunder(distance=.5){
    const at=this.ctx.currentTime+.1+distance*2.6,power=1-distance*.55;
    if(distance<.45)this.burst(at,this.white,'bandpass',1500,.4,.75*(1-distance),.4,.6);
    for(let i=0;i<6;i++){
      const t=at+i*(.22+Math.random()*.36),f=this.burst(t,this.brown,'lowpass',520-distance*300,.6,power*(1.7-i*.22),1.3+Math.random()*1.5,.5);
      f.frequency.exponentialRampToValueAtTime(65,t+1.8);
    }
  }
  // Karplus-Strong string with a soft pluck and low damping, close to a guqin.
  string(freq) {
    if(this.strings.has(freq))return this.strings.get(freq);
    const rate=this.ctx.sampleRate,period=rate/freq,size=Math.floor(period-.5),frac=period-.5-size;
    const b=this.ctx.createBuffer(1,rate*5,rate),d=b.getChannelData(0),ring=new Float32Array(size+1);
    let low=0;for(let i=0;i<=size;i++){low+=.38*((Math.random()*2-1)-low);ring[i]=low;}
    let mean=0;for(const v of ring)mean+=v/ring.length;for(let i=0;i<=size;i++)ring[i]-=mean;
    // Fractional delay read keeps every note in tune.
    const at=i=>i<0?0:d[i];let peak=0;
    for(let i=0;i<d.length;i++){
      const feed=x=>at(x)*(1-frac)+at(x-1)*frac;
      d[i]=i<=size?ring[i]:.9985*.5*(feed(i-size)+feed(i-size-1));peak=Math.max(peak,Math.abs(d[i]));
    }
    const attack=rate*.003,tail=rate*.6;
    for(let i=0;i<d.length;i++)d[i]*=Math.min(1,i/attack)*Math.min(1,(d.length-i)/tail)/peak;
    this.strings.set(freq,b);return b;
  }
  pluck(freq,at,level=.3) {
    const s=this.ctx.createBufferSource(),g=this.ctx.createGain(),body=this.ctx.createBiquadFilter(),send=this.ctx.createGain();
    s.buffer=this.string(freq);body.type='peaking';body.frequency.value=230;body.gain.value=5;g.gain.value=level;send.gain.value=.5;
    // A small slide into pitch and slow vibrato, the left hand of the player.
    s.detune.setValueAtTime(-45,at);s.detune.linearRampToValueAtTime(0,at+.13);
    for(let k=0;k<5;k++)s.detune.linearRampToValueAtTime(k%2?-9:9,at+.5+k*.17);s.detune.linearRampToValueAtTime(0,at+1.5);
    s.connect(body);body.connect(g);g.connect(this.master);g.connect(send);send.connect(this.wet);s.start(at);
  }
  phrase(index){
    const at=this.ctx.currentTime+.08;
    for(const [n,delay] of PHRASES[index])this.pluck(degree(n),at+delay+Math.random()*.02,.30+Math.random()*.06);
    this.pluck(degree(PHRASES[index][0][0]-5),at,.2);
  }
}
