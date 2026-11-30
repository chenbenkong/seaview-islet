export function createMarineTornadoSystem(scene, THREE, { reducedMotion = false } = {}) {
  const {
    Group,
    Vector3,
    BufferGeometry,
    Float32BufferAttribute,
    CylinderGeometry,
    PlaneGeometry,
    ShaderMaterial,
    Mesh,
    Points,
    FrontSide,
    DoubleSide,
    MathUtils
  } = THREE;

  const root = new Group();
  root.name = 'MarineTornado';
  root.visible = false;
  scene.add(root);

  const funnelUniforms = {
    time: { value: 0 },
    amount: { value: 0 },
    phase: { value: 0 }
  };

  const funnelVertex = `
    uniform float time,phase;
    varying float vHeight,vRim,vAngle;
    void main(){
      float h=clamp((position.y+17.)/34.,0.,1.);
      float angle=atan(position.z,position.x);
      float twist=h*h*1.7+time*(1.25-h*.38)+phase;
      float c=cos(twist),s=sin(twist);
      vec3 p=position;
      p.xz=mat2(c,-s,s,c)*p.xz;
      float ripple=sin(angle*5.+h*23.-time*4.2)*.09+sin(angle*9.-h*37.+time*2.7)*.035;
      p.xz*=1.+ripple*h;
      p.x+=sin(h*4.8+time*.46+phase)*h*h*2.7;
      p.z+=cos(h*3.7+time*.39+phase)*h*h*2.1;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      vec3 n=normalize(normalMatrix*normal);
      vRim=pow(1.-abs(dot(n,normalize(-mv.xyz))),1.35);
      vHeight=h;
      vAngle=angle;
      gl_Position=projectionMatrix*mv;
    }
  `;

  const funnelFragment = `
    uniform float time,amount;
    varying float vHeight,vRim,vAngle;
    float hash21(vec2 p){
      return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
    }
    float valueNoise(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y);
    }
    float fbm(vec2 p){
      float value=0.,weight=.5;
      for(int octave=0;octave<4;octave++){
        value+=valueNoise(p)*weight;
        p=p*2.03+vec2(17.1,9.2);
        weight*=.5;
      }
      return value;
    }
    void main(){
      vec2 flow=vec2(sin(vAngle)*2.3+time*.22,vHeight*11.-time*.72+cos(vAngle)*1.6);
      float turbulence=fbm(flow);
      float ribbons=pow(.5+.5*sin(vAngle*9.+vHeight*19.-time*2.4+turbulence*5.),7.);
      float density=clamp(turbulence*.72+ribbons*.28,0.,1.);
      float ends=smoothstep(0.,.055,vHeight)*(1.-smoothstep(.91,1.,vHeight));
      float alpha=(.065+density*.30+vRim*.14)*ends*clamp(amount,0.,1.);
      if(alpha<.008)discard;
      vec3 color=mix(vec3(.56,.64,.68),vec3(.96,.98,1.),clamp(density*.58+vRim*.42,0.,1.));
      gl_FragColor=vec4(color,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  const funnelGeometry = new CylinderGeometry(13, 0.65, 34, 64, 36, true);
  const funnelMaterial = new ShaderMaterial({
    name: 'MarineTornadoFunnel',
    uniforms: funnelUniforms,
    vertexShader: funnelVertex,
    fragmentShader: funnelFragment,
    transparent: true,
    depthWrite: false,
    side: FrontSide
  });
  const funnel = new Mesh(funnelGeometry, funnelMaterial);
  funnel.position.y = 17;
  funnel.renderOrder = 7;
  root.add(funnel);

  const cloudUniforms = {
    time: funnelUniforms.time,
    amount: funnelUniforms.amount
  };
  const cloudMaterial = new ShaderMaterial({
    name: 'MarineTornadoCloudBase',
    uniforms: cloudUniforms,
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float time,amount;
      varying vec2 vUv;
      void main(){
        vec2 p=(vUv-.5)*2.;
        float r=length(p*vec2(1.,1.18));
        float n=sin(p.x*8.+time*.31)*sin(p.y*7.-time*.24)*.5+.5;
        n+=sin(p.x*17.-p.y*11.+time*.47)*.22;
        float alpha=(1.-smoothstep(.18,1.,r))*(.08+n*.20)*clamp(amount,0.,1.);
        if(alpha<.008)discard;
        vec3 color=mix(vec3(.56,.64,.68),vec3(.94,.97,.99),clamp(n,0.,1.));
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: DoubleSide
  });
  const cloud = new Mesh(new PlaneGeometry(42, 42), cloudMaterial);
  cloud.rotation.x = -Math.PI / 2;
  cloud.position.y = 35;
  cloud.renderOrder = 6;
  root.add(cloud);

  const vortexUniforms = {
    time: funnelUniforms.time,
    amount: funnelUniforms.amount
  };
  const vortexMaterial = new ShaderMaterial({
    name: 'MarineTornadoVortex',
    uniforms: vortexUniforms,
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float time,amount;
      varying vec2 vUv;
      void main(){
        vec2 p=(vUv-.5)*2.;
        float r=length(p);
        float angle=atan(p.y,p.x);
        float strength=smoothstep(.02,.45,amount)*min(amount,1.8)/1.8;
        float fade=(1.-smoothstep(.08,.48,r))*strength;
        float spiral=pow(.5+.5*sin(angle*3.-r*34.+time*4.6),4.);
        float filaments=pow(.5+.5*sin(angle*7.+r*21.-time*2.8),8.);
        float center=1.-smoothstep(.0,.075,r);
        float foam=clamp(spiral*.76+filaments*.24,0.,1.);
        float alpha=(.04+foam*.98+center*.20)*fade;
        if(alpha<.008)discard;
        vec3 color=mix(vec3(.015,.15,.17),vec3(.72,.84,.83),foam);
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: DoubleSide
  });
  const vortexSurface = new Mesh(new PlaneGeometry(58, 58), vortexMaterial);
  vortexSurface.rotation.x = -Math.PI / 2;
  vortexSurface.position.y = 0.28;
  vortexSurface.renderOrder = 5;
  root.add(vortexSurface);

  const maxParticles = 1800;
  const seeds = new Float32Array(maxParticles * 4);
  let randomState = 0x51f15e;
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  for (let i = 0; i < maxParticles; i++) {
    const spray = i < 650;
    seeds.set([
      random(),
      random(),
      random(),
      spray ? random() * 0.24 : 0.28 + random() * 0.72
    ], i * 4);
  }
  const sprayGeometry = new BufferGeometry();
  sprayGeometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(maxParticles * 3), 3));
  sprayGeometry.setAttribute('seed', new Float32BufferAttribute(seeds, 4));
  const sprayUniforms = {
    time: funnelUniforms.time,
    amount: funnelUniforms.amount,
    pixelRatio: { value: 1 }
  };
  const sprayMaterial = new ShaderMaterial({
    name: 'MarineTornadoSpray',
    uniforms: sprayUniforms,
    vertexShader: `
      uniform float time,amount,pixelRatio;
      attribute vec4 seed;
      varying float vAlpha,vSeed;
      void main(){
        float speed=.055+seed.y*.045;
        float h=fract(seed.x+time*speed);
        float angle=seed.y*6.2831853+h*20.+time*(1.7+seed.z*.7);
        float radius=(.45+h*11.8)*(.58+seed.z*.52);
        float bend=sin(h*4.7+time*.45)*h*h*2.4;
        vec3 p=vec3(cos(angle)*radius+bend,h*35.,sin(angle)*radius);
        if(seed.w<.25){
          float a=seed.y*6.2831853+time*(.8+seed.z);
          float r=3.5+seed.z*7.5;
          p=vec3(cos(a)*r,.08+sin(h*3.14159)*(.25+seed.z*1.4),sin(a)*r);
        }
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float size=seed.w<.25?3.0+seed.z*5.0:1.2+seed.z*2.8;
        gl_PointSize=clamp(size*pixelRatio*150./max(1.,-mv.z),1.,24.);
        gl_Position=projectionMatrix*mv;
        vAlpha=sin(h*3.14159265)*clamp(amount,0.,1.);
        vSeed=seed.z;
      }
    `,
    fragmentShader: `
      varying float vAlpha,vSeed;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(p);
        float alpha=(1.-smoothstep(.08,.5,d))*vAlpha*(.12+vSeed*.18);
        if(alpha<.008)discard;
        gl_FragColor=vec4(.72,.80,.81,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false
  });
  const spray = new Points(sprayGeometry, sprayMaterial);
  spray.frustumCulled = false;
  spray.renderOrder = 9;
  root.add(spray);

  let quality = maxParticles;
  let paused = false;
  let amount = 0;
  let visualTime = 0;
  const position = new Vector3();

  function setQuality(settings) {
    quality = settings.segments >= 320 ? maxParticles : settings.segments >= 240 ? 1200 : 700;
    sprayGeometry.setDrawRange(0, quality);
    sprayUniforms.pixelRatio.value = Math.min(globalThis.devicePixelRatio || 1, 2);
  }

  function setPaused(value) {
    paused = !!value;
    if (paused) root.visible = false;
  }

  function update(time, nextAmount, seaLevel) {
    amount = MathUtils.clamp(Number(nextAmount) || 0, 0, 1.8);
    visualTime = reducedMotion ? 0 : Math.max(0, time);
    root.visible = !paused && amount > 0.008;
    if (!root.visible) return;

    const orbit = reducedMotion ? 0.72 : 0.72 + time * 0.052;
    const radius = 96 + 138 * (0.5 + 0.5 * Math.sin(time * 0.023));
    position.set(Math.cos(orbit) * radius, seaLevel, Math.sin(orbit) * radius);
    root.position.copy(position);
    const scale = 0.62 + Math.min(amount, 1.8) * 0.24;
    root.scale.set(scale, scale, scale);
    funnelUniforms.time.value = visualTime;
    funnelUniforms.amount.value = amount;
    cloud.rotation.z = visualTime * 0.045;
    sprayUniforms.pixelRatio.value = Math.min(globalThis.devicePixelRatio || 1, 2);
  }

  return {
    root,
    update,
    setQuality,
    setPaused,
    status: () => ({
      visible: root.visible,
      paused,
      amount,
      position: root.position.toArray(),
      particles: root.visible ? quality : 0,
      drawBudget: root.visible ? 4 : 0
    }),
    waterPosition: position,
    waterAmount: funnelUniforms.amount
  };
}
