import * as THREE from 'three';

// Falling rain is animated on the GPU; splashes are ballistic particles on the CPU.
const BOX=150,TOP=135,GROUND=-2;
export class WeatherFX {
  constructor(scene,{mobile,resolution,ink}) {
    this.scene=scene;this.fall=0;this.drift=new THREE.Vector2();this.budget=0;
    this.time=0;this.cursor=0;this.ringCursor=0;this.boltAge=Infinity;this.flash=0;
    const count=mobile?900:2200;
    const quad=new THREE.InstancedBufferGeometry();
    quad.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0, 1,0,0, 1,1,0, -1,1,0],3));
    quad.setIndex([0,1,2,0,2,3]);
    const seeds=new Float32Array(count*4);for(let i=0;i<seeds.length;i++)seeds[i]=Math.random();
    quad.setAttribute('aSeed',new THREE.InstancedBufferAttribute(seeds,4));quad.instanceCount=count;
    this.rainUniforms={uResolution:resolution,uFall:{value:0},uDrift:{value:this.drift},uSlant:{value:new THREE.Vector2()},uAmount:{value:0},uInk:ink};
    this.rain=new THREE.Mesh(quad,new THREE.ShaderMaterial({uniforms:this.rainUniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,
      vertexShader:`
        attribute vec4 aSeed;uniform vec2 uResolution,uDrift,uSlant;uniform float uFall,uAmount;
        varying float vAlpha,vSide,vAlong;
        void main(){
          float speed=.8+.45*aSeed.w;
          float y=mod(aSeed.y*${TOP}.0-uFall*speed,${TOP}.0);
          vec2 xz=mod(aSeed.xz*${BOX}.0+uDrift*speed+uSlant*(${TOP}.0-y)*.25,${BOX}.0)-${BOX/2}.0;
          float len=1.6+2.2*aSeed.w;
          vec4 a=projectionMatrix*viewMatrix*vec4(xz.x,y+${GROUND}.0,xz.y,1.);
          vec4 b=projectionMatrix*viewMatrix*vec4(xz.x-uSlant.x*len,y+len+${GROUND}.0,xz.y-uSlant.y*len,1.);
          vec2 d=(b.xy/b.w-a.xy/a.w)*uResolution;
          vec2 n=normalize(vec2(-d.y,d.x)+.0001);
          vec4 p=mix(a,b,position.y);
          p.xy+=n*position.x*(.55+.5*aSeed.w)*2./uResolution*p.w;
          vSide=position.x;vAlong=position.y;
          vAlpha=(.20+.42*aSeed.w)*smoothstep(0.,.12,uAmount-fract(aSeed.x*7.3+aSeed.z*3.1));
          gl_Position=vAlpha>.001?p:vec4(2.,2.,2.,1.);
        }`,
      fragmentShader:`varying float vAlpha,vSide,vAlong;uniform vec3 uInk;
        void main(){gl_FragColor=vec4(uInk,vAlpha*(1.-.55*abs(vSide))*(1.-vAlong*.85));
        #include <colorspace_fragment>
        }`}));
    this.rain.frustumCulled=false;this.rain.renderOrder=6;this.rain.visible=false;scene.add(this.rain);

    // Droplets: position, velocity and remaining life live in flat arrays.
    this.max=mobile?140:320;
    this.pos=new Float32Array(this.max*3).fill(-999);this.vel=new Float32Array(this.max*3);this.life=new Float32Array(this.max);
    const drops=new THREE.BufferGeometry();drops.setAttribute('position',new THREE.BufferAttribute(this.pos,3).setUsage(THREE.DynamicDrawUsage));
    drops.setAttribute('aLife',new THREE.BufferAttribute(this.life,1).setUsage(THREE.DynamicDrawUsage));
    this.drops=new THREE.Points(drops,new THREE.ShaderMaterial({uniforms:{uInk:ink,uSize:{value:mobile?2.2:2.6}},transparent:true,depthWrite:false,
      vertexShader:`attribute float aLife;varying float vLife;uniform float uSize;void main(){vLife=aLife;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);gl_PointSize=uSize*(.5+aLife);}`,
      fragmentShader:`varying float vLife;uniform vec3 uInk;void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(.25,.5,d))*min(1.,vLife*2.5)*.55;if(a<.02)discard;gl_FragColor=vec4(uInk,a);
      #include <colorspace_fragment>
      }`}));
    this.drops.frustumCulled=false;this.drops.renderOrder=5;scene.add(this.drops);

    // Impact rings spread and fade like ink touching wet paper.
    this.ringMax=mobile?50:110;
    const ring=new THREE.InstancedBufferGeometry();
    ring.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,-1, 1,0,-1, 1,0,1, -1,0,1],3));ring.setIndex([0,2,1,0,3,2]);
    this.ringData=new Float32Array(this.ringMax*4).fill(-99);
    ring.setAttribute('aRing',new THREE.InstancedBufferAttribute(this.ringData,4).setUsage(THREE.DynamicDrawUsage));ring.instanceCount=this.ringMax;
    this.ringTime={value:0};
    this.rings=new THREE.Mesh(ring,new THREE.ShaderMaterial({uniforms:{uInk:ink,uTime:this.ringTime},transparent:true,depthWrite:false,side:THREE.DoubleSide,
      vertexShader:`attribute vec4 aRing;uniform float uTime;varying vec2 vP;varying float vAge;void main(){vAge=(uTime-aRing.w)/.75;vP=position.xz;
        gl_Position=vAge<1.?projectionMatrix*viewMatrix*vec4(aRing.xyz+position*(.25+1.35*sqrt(max(vAge,0.))),1.):vec4(2.,2.,2.,1.);}`,
      fragmentShader:`varying vec2 vP;varying float vAge;uniform vec3 uInk;void main(){float r=length(vP);float a=smoothstep(.62,.84,r)*(1.-smoothstep(.84,1.,r))*(1.-vAge)*.55;if(a<.01)discard;gl_FragColor=vec4(uInk,a);
      #include <colorspace_fragment>
      }`}));
    this.rings.frustumCulled=false;this.rings.renderOrder=3;scene.add(this.rings);

    this.boltMaterial=new THREE.ShaderMaterial({uniforms:{uGlow:{value:0}},transparent:true,depthWrite:false,side:THREE.DoubleSide,
      vertexShader:`attribute float aSide;varying float vSide;void main(){vSide=aSide;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying float vSide;uniform float uGlow;void main(){float s=abs(vSide);float c=1.-smoothstep(.10,.22,s);float halo=pow(1.-s,2.5)*.34;
        gl_FragColor=vec4(mix(vec3(.55,.64,.82),vec3(1.),c),clamp((c+halo)*uGlow,0.,1.));}`});
    this.bolt=new THREE.Mesh(new THREE.BufferGeometry(),this.boltMaterial);this.bolt.frustumCulled=false;this.bolt.visible=false;this.bolt.renderOrder=-1;scene.add(this.bolt);
  }
  // Jagged fractal path, flattened toward the camera as tapering ribbons.
  strike(camera,target,frontier,hitTower,aspect) {
    const view=camera.getWorldDirection(new THREE.Vector3()),right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
    const flat=view.clone().setY(0).normalize();
    let end,start;
    if(hitTower){end=new THREE.Vector3(0,frontier,0);start=end.clone().addScaledVector(right,(Math.random()-.5)*22).addScaledVector(flat,6);start.y+=55+frontier*.2;}
    else {
      const side=(Math.random()<.5?-1:1)*(8+Math.random()*26*Math.min(1,aspect));
      end=target.clone().addScaledVector(flat,55).addScaledVector(right,side*1.3);end.y=target.y*.55;
      start=end.clone().addScaledVector(right,(Math.random()-.5)*26);start.y=target.y+frontier*.7+45;
    }
    const pos=[],sides=[];
    const ribbon=(a,b,width,rough,depth)=>{
      let points=[a,b];
      for(let pass=0;pass<5;pass++){
        const next=[points[0]];
        for(let i=1;i<points.length;i++){
          const mid=points[i-1].clone().lerp(points[i],.5),span=points[i-1].distanceTo(points[i])*rough;
          mid.addScaledVector(right,(Math.random()-.5)*span).add(new THREE.Vector3(0,(Math.random()-.5)*span*.4,0));next.push(mid,points[i]);
        }
        points=next;
      }
      for(let i=1;i<points.length;i++){
        const p=points[i-1],q=points[i],n=new THREE.Vector3().subVectors(q,p).cross(view).normalize();
        const wa=width*(1-.6*(i-1)/points.length),wb=width*(1-.6*i/points.length);
        const a0=p.clone().addScaledVector(n,-wa),a1=p.clone().addScaledVector(n,wa),b0=q.clone().addScaledVector(n,-wb),b1=q.clone().addScaledVector(n,wb);
        for(const [v,s] of [[a0,-1],[a1,1],[b1,1],[a0,-1],[b1,1],[b0,-1]]){pos.push(v.x,v.y,v.z);sides.push(s);}
      }
      if(depth>0)for(let k=0;k<3;k++){
        const from=points[Math.floor((.15+Math.random()*.6)*points.length)];
        const to=from.clone().addScaledVector(right,(Math.random()-.5)*34);to.y-=10+Math.random()*18;
        ribbon(from,to,width*.42,rough*1.1,depth-1);
      }
    };
    ribbon(start,end,1.5,.62,1);
    this.bolt.geometry.dispose();
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('aSide',new THREE.Float32BufferAttribute(sides,1));
    this.bolt.geometry=g;this.boltAge=0;
  }
  splash(x,z,y,power,wind) {
    this.ringData.set([x,y+.06,z,this.time],this.ringCursor*4);this.ringCursor=(this.ringCursor+1)%this.ringMax;
    this.rings.geometry.attributes.aRing.needsUpdate=true;
    for(let n=2+Math.floor(Math.random()*3);n--;) {
      const i=this.cursor,a=Math.random()*Math.PI*2,out=1.2+Math.random()*2.6*power;this.cursor=(i+1)%this.max;
      this.pos.set([x,y+.08,z],i*3);
      this.vel.set([Math.cos(a)*out+wind.x*1.5,3+Math.random()*4.5*power,Math.sin(a)*out+wind.y*1.5],i*3);
      this.life[i]=1;
    }
  }
  // surface(x,z) gives the height of whatever currently stands at that spot.
  update(dt,{rain,windX,windZ,surface}) {
    this.time+=dt;this.ringTime.value=this.time;
    const u=this.rainUniforms;
    this.fall+=dt*(52+rain*22);u.uFall.value=this.fall;
    this.drift.x+=windX*dt*16;this.drift.y+=windZ*dt*16;
    u.uSlant.value.set(windX*.62,windZ*.62);u.uAmount.value=rain*1.12;this.rain.visible=rain>.01;
    this.budget+=dt*rain*(this.max/3.2);
    while(this.budget>=1){
      this.budget--;const r=Math.sqrt(Math.random())*26,a=Math.random()*Math.PI*2,x=Math.cos(a)*r,z=Math.sin(a)*r;
      this.splash(x,z,surface(x,z),.55+rain*.6,{x:windX,y:windZ});
    }
    for(let i=0;i<this.max;i++){
      if(this.life[i]<=0)continue;
      const j=i*3;this.life[i]-=dt*1.1;this.vel[j+1]-=19*dt;
      for(let k=0;k<3;k++)this.pos[j+k]+=this.vel[j+k]*dt;
      if(this.vel[j+1]<0){
        const floor=surface(this.pos[j],this.pos[j+2]);
        if(this.pos[j+1]<floor&&this.pos[j+1]>floor-1.5){this.pos[j+1]=floor+.03;this.vel[j+1]*=-.28;this.vel[j]*=.5;this.vel[j+2]*=.5;this.life[i]*=.6;}
      }
      if(this.life[i]<=0)this.pos[j+1]=-999;
    }
    this.drops.geometry.attributes.position.needsUpdate=true;this.drops.geometry.attributes.aLife.needsUpdate=true;
    // One return stroke and one weaker echo; never a rapid strobe.
    this.boltAge+=dt;const b=this.boltAge;
    this.flash=b>1.4?0:Math.min(1,b/.04)*Math.exp(-b*5.5)+(b>.36?.4*Math.exp(-(b-.36)*6):0);
    this.boltMaterial.uniforms.uGlow.value=Math.min(1,this.flash*1.5);this.bolt.visible=this.flash>.02;
  }
  clear(){this.life.fill(0);for(let i=0;i<this.max;i++)this.pos[i*3+1]=-999;this.ringData.fill(-99);this.boltAge=Infinity;this.flash=0;
    this.rings.geometry.attributes.aRing.needsUpdate=true;}
}
