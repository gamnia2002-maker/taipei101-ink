// Lumped models in scene units and seconds. Amplitudes are exaggerated for the eye;
// the 6.8 s period and the tuned-mass-damper equations are not.
export const PERIOD=6.8;
const OMEGA=2*Math.PI/PERIOD,ZETA=.01,MASS_RATIO=.0125;
// Den Hartog's optimum tuning for the chosen mass ratio.
const TUNE=1/(1+MASS_RATIO);
const BALL_ZETA=Math.sqrt(3*MASS_RATIO/(8*Math.pow(1+MASS_RATIO,3)));
const BALL_LIMIT=2.3;       // free travel inside the bay before the bumper engages
const STEP=1/120;
export const QUAKE_SECONDS=13;

function generator(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)|0;let x=Math.imul(s^s>>>15,1|s);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296;};}

export class TowerPhysics {
  constructor(seed=101){this.random=generator(seed);this.reset();}
  reset() {
    const axis=()=>({x:0,v:0,ball:0,ballV:0,bare:0,bareV:0,gust:0,slow:0,mean:0,hook:0,hookV:0});
    this.axes=[axis(),axis()];
    this.time=0;this.carry=0;this.engaged=false;this.engagedFor=0;
    this.quakeAge=Infinity;this.ground=0;this.power=0;this.barePower=0;this.gustiness=0;
  }
  quake(){this.quakeAge=0;}
  get shaking(){return this.quakeAge<QUAKE_SECONDS;}
  get quakeLevel(){const a=this.quakeAge;return this.shaking?Math.min(1,a/1.2)*Math.min(1,(QUAKE_SECONDS-a)/5):0;}
  // wind is 0..1, damper tells whether the ball is hung, rope is the hoist length.
  advance(dt,{wind=0,damper=false,rope=8}={}) {
    if(damper!==this.engaged) {
      this.engaged=damper;this.engagedFor=0;this.power=this.barePower=0;
      for(const a of this.axes){a.ball=damper?Math.max(-1.2,Math.min(1.2,a.hook)):0;a.ballV=0;a.bare=a.x;a.bareV=a.v;}
      if(damper)this.axes[0].ball+=.55; // let go slightly off centre
    }
    this.carry=Math.min(this.carry+dt,.1);
    while(this.carry>=STEP){this.step(STEP,wind,rope);this.carry-=STEP;}
  }
  step(h,wind,rope) {
    this.time+=h;this.quakeAge+=h;
    const t=this.time,level=this.quakeLevel,w2=OMEGA*OMEGA,wd=OMEGA*TUNE;
    const limit=3.2/Math.max(rope,2);
    let power=0,bare=0;
    this.axes.forEach((a,i)=>{
      // Turbulence is a filtered random walk; pressure follows the square of wind speed.
      a.slow+=(-a.slow/3.5)*h+Math.sqrt(2*h/3.5)*(this.random()+this.random()+this.random()-1.5)*2;
      a.gust+=(a.slow-a.gust)*h/.45;
      const pressure=wind*wind;
      const along=i===0?.28:.04;
      // Crosswind vortex shedding wanders around the natural period.
      const shed=i===1?Math.sin(OMEGA*t+1.9*Math.sin(t*.13))*.007:0;
      a.mean=pressure*along;
      const load=pressure*(along+a.gust*(i===0?.13:.09)+shed);
      const shake=level*(Math.sin(OMEGA*1.04*t+i*1.3)*.055+Math.sin(5.1*t+i*2)*.5+Math.sin(8.7*t+i)*.45);
      if(i===0)this.ground=shake;
      const push=w2*load-shake;
      // Tower with the ball attached (semi-implicit Euler).
      let react=0;
      if(this.engaged) {
        let spring=wd*wd*a.ball+2*BALL_ZETA*wd*a.ballV;
        const over=Math.abs(a.ball)-BALL_LIMIT;
        if(over>0)spring+=Math.sign(a.ball)*over*26+a.ballV*3;
        react=MASS_RATIO*spring;
        const acc=push-w2*a.x-2*ZETA*OMEGA*a.v+react;
        a.v+=acc*h;a.x+=a.v*h;
        a.ballV+=(-spring-acc-shake)*h;a.ball+=a.ballV*h;
        // The identical tower without a ball, fed the same load, is the reference.
        a.bareV+=(push-w2*a.bare-2*ZETA*OMEGA*a.bareV)*h;a.bare+=a.bareV*h;
      } else {
        a.v+=(push-w2*a.x-2*ZETA*OMEGA*a.v)*h;a.x+=a.v*h;a.bare=a.x;a.bareV=a.v;
      }
      power+=(a.x-a.mean)**2;bare+=(a.bare-a.mean)**2;
      // Hoist rope: a damped pendulum pushed by the same gusts.
      const force=pressure*(along*2+a.gust*.55)*1.5-shake*.5;
      a.hookV+=(force-5.5*a.hook/Math.max(rope,2)-.28*a.hookV)*h;a.hook+=a.hookV*h;
      const reach=limit*Math.max(rope,2);
      if(Math.abs(a.hook)>reach){a.hook=Math.sign(a.hook)*reach;a.hookV*=-.2;}
    });
    if(this.engaged)this.engagedFor+=h;
    const k=h/14;this.power+=(power-this.power)*k;this.barePower+=(bare-this.barePower)*k;
    this.gustiness=Math.max(0,wind*(1+this.axes[0].gust*.38));
  }
  // Share of sway removed by the ball, or null until the window holds enough motion.
  get reduction() {
    if(!this.engaged||this.engagedFor<12||this.barePower<6e-4)return null;
    return 1-Math.sqrt(this.power/this.barePower);
  }
}
