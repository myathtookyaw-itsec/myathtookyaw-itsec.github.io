import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;
const teal = 0x46afaa;
const gold = 0x8bcac2; // pale teal highlight (accent moved from saffron to teal)
const INTRO = 2.5;
const sessionKey = 'operations-core:powered';

function returning() {
  try { return sessionStorage.getItem(sessionKey) === '1'; }
  catch { return false; }
}

// Bodies still write depth in the emission pass, so light behind a rack unit stays hidden.
function makeBloom(renderer, scene, camera) {
  const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const beauty = target(), lights = target();
  beauty.samples = Math.min(4, renderer.capabilities.maxSamples);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .55, .32, .90);
  const black = new THREE.MeshBasicMaterial({color: 0});
  const occluders = [];
  scene.traverse(object => {
    if (object.isMesh && !object.userData.emits) occluders.push([object, object.material]);
  });
  const combine = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {
      beauty: {value: beauty.texture},
      glow: {value: bloom.renderTargetsHorizontal[0].texture}
    },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D beauty, glow;
      varying vec2 vUv;
      void main() {
        vec4 base = texture2D(beauty,vUv);
        vec3 bloom = texture2D(glow,vUv).rgb;
        float halo = clamp(2. * max(max(bloom.r,bloom.g),bloom.b), 0., 1.);
        float alpha = base.a + (1. - base.a) * halo;
        gl_FragColor = vec4((base.rgb + bloom) / max(alpha, .0001), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= alpha;
      }`
  }));
  return {
    size(w,h) {
      beauty.setSize(w,h);
      const bw = Math.max(1,Math.round(w/2)), bh = Math.max(1,Math.round(h/2));
      lights.setSize(bw,bh);
      bloom.setSize(bw,bh);
    },
    render() {
      renderer.setRenderTarget(beauty);
      renderer.render(scene,camera);
      const background = scene.background;
      scene.background = black.color;
      for (const [object] of occluders) object.material = black;
      try {
        renderer.setRenderTarget(lights);
        renderer.render(scene,camera);
        bloom.render(renderer,null,lights,0,false);
      } finally {
        for (const [object,original] of occluders) object.material = original;
        scene.background = background;
        renderer.setRenderTarget(null);
      }
      combine.render(renderer);
    }
  };
}

export function createScene(canvas, onFailure, reduced, emit) {
  const art = canvas.closest('.art');
  const label = canvas.parentElement.querySelector('.device-label');
  const phone = matchMedia('(max-width: 760px)');
  const fine = matchMedia('(hover:hover) and (pointer:fine)');
  const renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:!phone.matches, powerPreference:'default'});
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  const scene = new THREE.Scene();
  renderer.setClearColor(0x000000,0);
  const camera = new THREE.PerspectiveCamera(32,1,1,1800);
  const rig = new THREE.Group();
  scene.add(rig);
  let environment;
  function lightStudio() {
    const generator = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment(renderer);
    environment?.dispose();
    environment = generator.fromScene(room,.04);
    scene.environment = environment.texture;
    room.dispose();
    generator.dispose();
  }
  lightStudio();
  const key = new THREE.DirectionalLight(0xffedd6,2.75);
  key.position.set(-120,190,165);
  const rim = new THREE.DirectionalLight(0x76e6dc,2.1);
  rim.position.set(115,85,-140);
  const sky = new THREE.HemisphereLight(0xdaf2eb,0x32454b,1.05);
  scene.add(key,rim,sky);

  // Every lit surface is tracked so a mains cut can dim the room without touching the lamps.
  const mats = [];
  const surface = (color,metalness,roughness) => {
    const material = new THREE.MeshStandardMaterial({color,metalness,roughness,envMapIntensity:.83});
    mats.push(material);
    return material;
  };
  const shell = surface(0x354b53,.62,.27), steel = surface(0x899b9c,.82,.32);
  const face = surface(0x41555d,.60,.31), rubber = surface(0x0d1a20,.12,.58);
  const ivory = surface(0xd4e0d7,.25,.32), glass = surface(0x152b34,.68,.13);
  const brass = surface(0xb79554,.64,.37);
  const lumen = (color,power=1) => new THREE.MeshBasicMaterial({
    color:new THREE.Color(color).multiplyScalar(power)
  });
  const geometryCache = new Map();
  function block(w,h,d,r=0) {
    const id = [w,h,d,r].join('/');
    if (!geometryCache.has(id)) geometryCache.set(id,r ?
      new RoundedBoxGeometry(w,h,d,2,r) : new THREE.BoxGeometry(w,h,d));
    return geometryCache.get(id);
  }
  function mesh(parent,geometry,material,x=0,y=0,z=0) {
    const part = new THREE.Mesh(geometry,material);
    part.position.set(x,y,z);
    parent.add(part);
    return part;
  }
  function box(parent,material,w,h,d,x,y,z,r=0) {
    return mesh(parent,block(w,h,d,r),material,x,y,z);
  }
  function instances(parent,geometry,material,points) {
    const part = new THREE.InstancedMesh(geometry,material,points.length);
    const matrix = new THREE.Matrix4();
    points.forEach(([x,y,z],i) => part.setMatrixAt(i,matrix.makeTranslation(x,y,z)));
    parent.add(part);
    return part;
  }
  function cylinder(parent,material,top,bottom,h,y) {
    return mesh(parent,new THREE.CylinderGeometry(top,bottom,h,40),material,0,y,0);
  }
  const devices = [];
  function device(name,x,y,z,optional=false) {
    const group = new THREE.Group();
    group.position.set(x,y,z);
    rig.add(group);
    const d = {name, group, optional, home:group.position.clone(), trim:[]};
    devices.push(d);
    return d;
  }
  // Each hover rim has its own material so adjacent units keep their original finish.
  function trim(d,color=0x96aaa9) {
    const mat = surface(color,.75,.26);
    mat.emissive.setHex(teal);
    mat.emissiveIntensity=0;
    d.trim.push(mat);
    return mat;
  }
  const makePorts = (n,start,step) => Array.from({length:n},(_,i)=>start+step*i);
  const racks = [];
  function unit(name,y,ports,type) {
    const d = device(name,0,y,0);
    racks.push(d);
    const g=d.group, edge=trim(d);
    box(g,shell,117,14,56,0,0,0,1.9);
    box(g,face,117,13,2.8,0,0,28,1);
    box(g,edge,114,.68,.8,0,5.8,29.5);
    instances(g,block(1.5,2.3,1),steel,[[-55,0,29.6],[55,0,29.6]]);
    const sideVents = Array.from({length:12},(_,i)=>[58.55,0,-21+i*3.6]);
    instances(g,block(.5,6.4,1.3),rubber,sideVents);
    d.ports=ports.map(x=>V(x,y-1,31));
    if (ports.length) {
      instances(g,block(7.8,5.4,1.2),steel,ports.map(x=>[x,-1,29.5]));
      instances(g,block(6.9,4.1,1.4),rubber,ports.map(x=>[x,-1,29.9]));
      instances(g,block(4.5,.6,1),brass,ports.map(x=>[x,-2.2,30.4]));
    }
    // The UPS shows its charge as a row of eight tall segments instead of port lamps.
    const lampX=type==='drives' ? [-20,7,34] : type==='ups' ? makePorts(8,-47,4.6) : ports;
    d.lamps=type==='ups' ? instances(g,block(3.3,5.2,1),lumen(0xffffff),lampX.map(x=>[x,-.4,30.2]))
      : instances(g,block(3,1.45,1),lumen(0xffffff),lampX.map(x=>[x+1.4,3.4,30]));
    if (type==='ups') {
      box(g,rubber,44,9,2,-31,-.4,29.2,.9);
      instances(g,block(1.7,5,.75),rubber,makePorts(10,14,3).map(x=>[x,0,29.8]));
    }
    d.lamps.userData.emits=true;
    if (type==='drives') {
      const bays=[-20,7,34];
      instances(g,block(23,8.5,2,.9),rubber,bays.map(x=>[x,-.7,29.2]));
      instances(g,block(18,2.3,2,.6),edge,bays.map(x=>[x,-1,30]));
    }
    if (type==='vents') {
      instances(g,block(1.7,5,.75),rubber,makePorts(10,14,3).map(x=>[x,0,29.8]));
    }
    return d;
  }
  const router=unit('Edge router · 3 WAN failover',37,[-42,-28,-14,1],'vents');
  const core=unit('Core PoE switch',20,makePorts(10,-45,10));
  const firewall=unit('Firewall',3,[-42,-29,-16],'vents');
  const nvr=unit('NVR · CCTV',-14,[-48,-37],'drives');
  const pabx=unit('PABX',-31,makePorts(7,-43,10));
  const ups=unit('UPS · battery backup',-48,[],'ups');
  box(rig,shell,130,5,67,0,-59,-1,1.5);
  instances(rig,block(3,102,3,.5),steel,[[-61,-8.5,-26],[61,-8.5,-26],[-61,-8.5,24],[61,-8.5,24]]);
  const lidVents=[];
  for(let row=0;row<3;row++) for(let i=0;i<13;i++) lidVents.push([-43+i*3.4,7,-15+row*6]);
  instances(router.group,block(1.3,.45,4.4),rubber,lidVents);

  const dome=device('IP camera',-123,63,-22);
  cylinder(dome.group,trim(dome),16,16,3.2,4.3);
  cylinder(dome.group,ivory,15,14,5,2);
  const turret=new THREE.Group();
  dome.group.add(turret);
  mesh(turret,new THREE.SphereGeometry(13.5,32,20,0,Math.PI*2,Math.PI/2,Math.PI/2),glass);
  const lens=mesh(turret,new THREE.CylinderGeometry(5.8,6.4,2.4,24),steel,0,-5.7,10.8);
  lens.rotation.x=Math.PI*.57;
  const optic=cylinder(lens,glass,4.8,4.8,1.5,1.4);
  cylinder(optic,surface(0x365f6e,.83,.12),2.9,2.9,.5,.85);

  function accessPoint(x,y,z,optional) {
    const d=device('Access point',x,y,z,optional);
    cylinder(d.group,trim(d),16,14.5,3.5,-1);
    const cap=mesh(d.group,new THREE.SphereGeometry(16,36,12,0,Math.PI*2,0,Math.PI/2),ivory,0,.5,0);
    cap.scale.y=.30;
    mesh(d.group,new THREE.TorusGeometry(6,.5,8,36),steel,0,5,0).rotation.x=-Math.PI/2;
    return d;
  }
  const ap1=accessPoint(94,49,-58,false), ap2=accessPoint(97,-54,77,true);
  const reader=device('Access control',132,6,9);
  reader.group.rotation.y=-.2;
  box(reader.group,trim(reader),19,35,6,0,0,0,2.6);
  box(reader.group,glass,17.6,33,2,0,0,3,2.3);
  box(reader.group,lumen(0x95dfd0),9,1.4,.8,0,11,4.2).userData.emits=true;
  for(let i=0;i<3;i++) {
    const wave=mesh(reader.group,new THREE.TorusGeometry(3+i*2.1,.46,6,16,1.6),steel,-3,-3,4.2);
    wave.rotation.z=-.8;
  }
  const fire=device('Fire alarm',-89,-53,63);
  cylinder(fire.group,trim(fire),15.8,16.2,2,3.7);
  cylinder(fire.group,ivory,16,13,6,-.2);
  cylinder(fire.group,ivory,13,10,3,-4.4);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6;
    const vent=box(fire.group,rubber,2.8,2.5,1,15*Math.sin(a),.3,15*Math.cos(a),.3);
    vent.rotation.y=a;
  }
  box(fire.group,lumen(gold,1.4),2,1,1,0,-3.3,12.7).userData.emits=true;

  // Only occupied ports get connector boots. The free ports retain their recessed contacts.
  for (const [unit,indices] of [[router,[0,1,2,3]],[core,[0,1,2,3,4,6,7,8]],
      [firewall,[0]],[nvr,[0,1]],[pabx,[1]]]) {
    const plugs=indices.map(i=>[unit.ports[i].x,-1,32.1]);
    const boots=instances(unit.group,block(5.6,3.8,4.0,.5),rubber,plugs);
    const clips=instances(unit.group,block(3.3,.55,2.6),steel,plugs.map(([x,y,z])=>[x,y+1.9,z]));
    if (unit===router) router.plugs=[[boots,0],[clips,1.9]];
  }

  // A single shadow under the open rack anchors the suspended assembly.
  function radial(stops) {
    const tile=document.createElement('canvas');
    tile.width=tile.height=64;
    const ctx=tile.getContext('2d');
    const gradient=ctx.createRadialGradient(32,32,0,32,32,32);
    for(const [at,color] of stops) gradient.addColorStop(at,color);
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,64,64);
    return new THREE.CanvasTexture(tile);
  }
  const shadow=mesh(rig,new THREE.PlaneGeometry(183,116),new THREE.MeshBasicMaterial({
    map:radial([[0,'rgba(0,0,0,.84)'],[.52,'rgba(0,0,0,.47)'],[1,'transparent']]),
    transparent:true,depthWrite:false
  }),0,-64,0);
  shadow.rotation.x=-Math.PI/2;

  const paths=[];
  const beadGeometry=new THREE.SphereGeometry(1.55,12,8);
  const pulse=lumen(0xd8fbf6,5.5);
  const haloMaterial=new THREE.SpriteMaterial({
    map:radial([[0,'#effaf8'],[.24,'rgba(139,202,194,.32)'],[1,'transparent']]),
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending
  });
  function cable(points,color,stage,wan=-1,endpoint=null) {
    const curve=new THREE.CatmullRomCurve3(points);
    const segments=phone.matches ? 40 : 64, sides=8;
    const jacket=surface(color===gold ? 0x3d6e74 : 0x315d60,.18,.46);
    const group=new THREE.Group();
    rig.add(group);
    const sleeve=mesh(group,new THREE.TubeGeometry(curve,segments,1.55,sides,false),jacket);
    const stripe=lumen(color,1);
    // A narrow luminous tracer runs along the upper surface of each insulated cable.
    const tracerCurve=new THREE.CatmullRomCurve3(points.map(p=>p.clone().add(V(0,1.45,0))));
    const tracer=mesh(group,new THREE.TubeGeometry(tracerCurve,segments,.42,6,false),stripe);
    tracer.userData.emits=true;
    const beads=Array.from({length:wan>=0 ? 4 : 2},()=>{
      const bead=mesh(group,beadGeometry,pulse);
      bead.userData.emits=true;
      const halo=new THREE.Sprite(haloMaterial);
      halo.scale.setScalar(8);
      bead.add(halo);
      return bead;
    });
    // Uplinks can be pulled: an unseen wide sleeve makes them easy to hit, and a loose plug rides the cut end.
    let grip=null, plug=null;
    if (wan>=0) {
      grip=mesh(group,new THREE.TubeGeometry(curve,20,7,5,false),new THREE.MeshBasicMaterial({visible:false}));
      grip.userData.emits=true;
      grip.userData.wan=wan;
      plug=new THREE.Group();
      box(plug,rubber,5.6,3.8,6,0,0,0,.5);
      box(plug,steel,3.3,.55,2.6,0,1.9,-1);
      plug.visible=false;
      group.add(plug);
    }
    paths.push({group,curve,sleeve,tracer,segments,sides,beads,stage,wan,endpoint,color,grip,plug});
  }
  for(let i=0;i<3;i++) {
    const end=router.ports[i];
    cable([V(-223,-24-i*7,5),V(-147,2-i*6,3+i*3),V(-104+i*4,32-i*4,18+i*3),
      V(-72+i*7,31-i*3,37+i*3),end.clone().add(V(0,0,9)),end],i===0?gold:teal,0,i);
  }
  function patch(from,to,bend,color,stage,endpoint) {
    cable([from,from.clone().add(V(0,-2,10)),bend,to.clone().add(V(0,-2,10)),to],color,stage,-1,endpoint);
  }
  patch(router.ports[3],core.ports[0],V(-26,29,48),gold,1);
  patch(core.ports[1],firewall.ports[0],V(-47,11,47),teal,2);
  patch(core.ports[2],nvr.ports[1],V(-20,3,52),teal,2);
  patch(core.ports[3],pabx.ports[1],V(-8,-7,55),teal,2);
  cable([nvr.ports[0],V(-53,-20,46),V(-112,-17,47),V(-139,9,7),
    V(-137,52,-26),dome.home.clone().add(V(-12,2,-2))],teal,3,-1,dome);
  patch(core.ports[6],ap1.home,V(77,10,26),teal,3,ap1);
  patch(core.ports[7],ap2.home,V(60,-33,83),teal,3,ap2);
  patch(core.ports[8],reader.home,V(100,-5,44),teal,3,reader);
  patch(core.ports[4],fire.home,V(-43,-57,88),gold,3,fire);

  let bloom;
  const hdr=renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
  const ray=new THREE.Raycaster(), pointer=new THREE.Vector2();
  const lampColor=new THREE.Color(), tracerColor=new THREE.Color();
  let hover=null, hitPoint=null, active=false, lost=false, frame=0, previous=null;
  let time=reduced.matches || returning() ? INTRO : 0, recorded=time>=INTRO;
  let aimX=0, aimY=0, orbitX=0, orbitY=0, scroll=0, arc=0, distance=380;
  const pitchLimit=THREE.MathUtils.degToRad(25);
  const hintKey='operations-core:turned';
  try { art.classList.toggle('turned',sessionStorage.getItem(hintKey)==='1'); } catch {}
  rig.rotation.order='YXZ';
  let gesture=null, yawSpeed=0, pitchSpeed=0, releasedAt=-Infinity;
  let pinned=null, pinTimer=0, suppressClick=false;
  let useBloom=false, bloomFailed=false, slowPhone=false, slowFrames=0;

  // Visitor-driven incidents: pull an uplink, cut the mains, or launch an attack.
  // Each one reports to the page so the terminal narrates what the rack is doing.
  const red=0xff5a45;
  const unplugged=[false,false,false], pull=[0,0,0], seated=[true,true,true];
  const grips=paths.filter(p=>p.grip).map(p=>p.grip);
  const zero=new THREE.Matrix4().makeScale(0,0,0), place=new THREE.Matrix4();
  const tangent=V(0,0,0), into=V(0,0,-1);
  let touched=false, wasAuto=false, step=1;
  let mainsCut=false, dark=0, cutFor=0, poeNote=false;
  let attackAt=-1, charge=1;
  const state=()=>({down:[...unplugged], offline:unplugged.every(Boolean), power:mainsCut, attacking:attackAt>=0});
  const say=(prompt,text,outcome)=>emit?.(prompt,text,state(),outcome);
  const takeOver=()=>{ touched=true; wasAuto=false; };
  function setWan(i,value) {
    takeOver();
    unplugged[i]=value;
    const up=[0,1,2].filter(n=>!unplugged[n]).map(n=>'wan'+(n+1));
    say('net› ',value ? (up.length ? `wan${i+1} unplugged → traffic on ${up.join(', ')}` : 'all uplinks down · office offline')
      : `wan${i+1} back · ${up.length} of 3 links up`,value ? (up.length ? 'failover' : 'offline') : undefined);
    requestFrame();
  }
  function unplugNext() {
    const i=unplugged.indexOf(false);
    if (i>=0) { setWan(i,true); return; }
    takeOver();
    unplugged.fill(false);
    say('net› ','links plugged back · 3 of 3 up');
    requestFrame();
  }
  function togglePower() {
    takeOver();
    mainsCut=!mainsCut;
    cutFor=0;
    if (mainsCut) {
      say('pwr› ','mains lost → rack running on UPS','ups');
      if (reduced.matches) say('pwr› ','PoE keeps Wi-Fi and cameras up');
      else poeNote=true;
    } else say('pwr› ','mains restored · battery recharging');
    requestFrame();
  }
  // Hostile packets. Each attack ends at the control that stops it.
  const hostile=lumen(red,6);
  const glare=radial([[0,'#fff1ec'],[.25,'rgba(255,90,69,.45)'],[1,'transparent']]);
  const attacks={
    scan:[{legs:w=>[[w,0,1,1.3]], at:0, stop:[router], line:'port scan → dropped at the edge'}],
    // The mail gets in and one password leaks; the sign-in that follows dies outside, at MFA.
    phish:[
      {legs:w=>[[w,0,1,1.1],[3,0,1,.5]], at:0, stop:[core], line:'phishing mail got one password'},
      {legs:w=>[[3,1,0,.5],[w,1,.1,1.2]], at:2.3, stop:[], line:'stolen login → stopped by MFA'}
    ],
    rogue:[{legs:()=>[[8,1,.42,1.3]], at:0, stop:[ap1,core], line:'rogue device → held in guest VLAN'}]
  };
  const shots=[0,1].map(()=>{
    const shot=mesh(rig,beadGeometry,hostile);
    shot.scale.setScalar(1.6);
    shot.userData.emits=true;
    shot.visible=false;
    const flare=new THREE.Sprite(new THREE.SpriteMaterial({map:glare,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
    flare.visible=false;
    rig.add(flare);
    return {mesh:shot,flare};
  });
  let raid=[], raidName='', raidEnd=0;
  function attack(name) {
    const plan=attacks[name];
    if (!plan || attackAt>=0 || unplugged.every(Boolean)) return;
    takeOver();
    if (reduced.matches) {
      for (const p of plan) say('ids› ',p.line);
      say('','',name);
      return;
    }
    const up=unplugged.indexOf(false);
    raid=plan.map(p=>{
      const route=p.legs(up);
      return {...p, route, total:route.reduce((sum,leg)=>sum+leg[3],0), done:false};
    });
    raidName=name;
    raidEnd=Math.max(...raid.map(p=>p.at+p.total))+1;
    attackAt=0;
    say('ids› ','threat detected');
    requestFrame();
  }
  function assault(dt) {
    if (attackAt<0) return;
    attackAt+=dt;
    raid.forEach((p,i)=>{
      const shot=shots[i], t=attackAt-p.at;
      let run=0, riding=false;
      if (t>=0) for (const [path,from,to,span] of p.route) {
        if (t<run+span) {
          paths[path].curve.getPointAt(from+(to-from)*(t-run)/span,shot.mesh.position);
          riding=true;
          break;
        }
        run+=span;
      }
      shot.mesh.visible=riding;
      if (t>=0 && !riding && !p.done) {
        p.done=true;
        for (const d of p.stop) d.alert=1;
        say('ids› ',p.line);
      }
      const fade=p.done ? (t-p.total)/.55 : 0;
      shot.flare.visible=riding || (p.done && fade<1);
      if (shot.flare.visible) {
        shot.flare.position.copy(shot.mesh.position);
        shot.flare.scale.setScalar(riding ? 12 : 12+50*fade);
        shot.flare.material.opacity=riding ? 1 : 1-fade;
      }
    });
    if (attackAt>raidEnd) {
      attackAt=-1;
      for (const shot of shots) shot.mesh.visible=shot.flare.visible=false;
      say('','',raidName);
    }
  }
  function wanAt(x,y,rect) {
    if (time<INTRO) return -1;
    pointer.set(2*x/rect.width-1,1-2*y/rect.height);
    ray.setFromCamera(pointer,camera);
    const hit=ray.intersectObjects(grips,false)[0];
    if (!hit) return -1;
    const solid=ray.intersectObjects(pickables.filter(group=>group.visible),true)[0];
    return solid && solid.distance<hit.distance ? -1 : hit.object.userData.wan;
  }
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h || lost) return;
    camera.aspect=w/h;
    distance=Math.max(88,158/camera.aspect)/Math.tan(THREE.MathUtils.degToRad(camera.fov*.5));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone.matches ? 1 : 2));
    renderer.setSize(w,h,false);
    useBloom=hdr && !bloomFailed && (!phone.matches || (!slowPhone && navigator.deviceMemory>=6 && navigator.hardwareConcurrency>=6));
    if(useBloom) {
      bloom ??= makeBloom(renderer,scene,camera);
      bloom.size(canvas.width,canvas.height);
    }
    for(const d of devices) d.group.visible=!phone.matches || !d.optional;
    requestFrame();
  }
  function requestFrame() {
    if (active && !lost && !document.hidden && !frame) frame=requestAnimationFrame(render);
  }
  function clearPin() {
    clearTimeout(pinTimer);
    pinned=null;
  }
  const pickables=devices.map(d=>d.group);
  const anchor=V(0,0,0);
  function deviceAt(x,y,rect) {
    pointer.set(2*x/rect.width-1,1-2*y/rect.height);
    ray.setFromCamera(pointer,camera);
    const hit=ray.intersectObjects(pickables.filter(group=>group.visible),true)[0];
    if (!hit) return null;
    let group=hit.object;
    while (group.parent!==rig) group=group.parent;
    return {device:devices.find(d=>d.group===group), point:group.worldToLocal(hit.point)};
  }
  function pick() {
    hover=null;
    canvas.style.cursor='';
    if (gesture?.dragging || (!hitPoint && !pinned)) { label.hidden=true; return; }
    const rect=canvas.getBoundingClientRect();
    let x,y,text=null;
    if (pinned && pinned.device.group.visible) {
      hover=pinned.device;
      anchor.copy(pinned.point).applyMatrix4(hover.group.matrixWorld).project(camera);
      x=(1+anchor.x)*rect.width/2;
      y=(1-anchor.y)*rect.height/2;
    } else if (hitPoint && !phone.matches && fine.matches && time>=INTRO) {
      x=hitPoint.x-rect.left;
      y=hitPoint.y-rect.top;
      const w=wanAt(x,y,rect);
      if (w>=0) {
        text=`Internet link ${w+1} · click to ${unplugged[w] ? 'plug in' : 'unplug'}`;
        canvas.style.cursor='pointer';
      } else hover=deviceAt(x,y,rect)?.device;
    }
    if (!hover && !text) { label.hidden=true; return; }
    text ??= hover.name;
    if (label.textContent!==text) label.textContent=text;
    label.hidden=false;
    label.style.left=clamp(x+12,4,rect.width-label.offsetWidth-4)+'px';
    label.style.top=clamp(y-32,4,rect.height-label.offsetHeight-4)+'px';
  }
  function endGesture() {
    if (!gesture) return;
    const id=gesture.id;
    gesture=null;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    releasedAt=performance.now();
  }
  function cancelGesture() {
    endGesture();
    yawSpeed=pitchSpeed=0;
  }
  canvas.addEventListener('pointerdown',e=>{
    if (!active || lost || !art.classList.contains('gpu')) return;
    if (!e.isPrimary) { cancelGesture(); return; }
    if (gesture || e.button!==0) return;
    suppressClick=false;
    gesture={id:e.pointerId, startX:e.clientX, startY:e.clientY, x:e.clientX, y:e.clientY,
      time:e.timeStamp, dragging:false, tap:true, touch:e.pointerType==='touch'};
    yawSpeed=pitchSpeed=0;
    if (!gesture.touch) canvas.setPointerCapture(e.pointerId);
  });
  function moveGesture(e) {
    const g=gesture;
    const dx=e.clientX-g.x, dy=e.clientY-g.y;
    if (!dx && !dy) return;
    if (!g.dragging) {
      const across=Math.abs(e.clientX-g.startX), down=Math.abs(e.clientY-g.startY);
      if (Math.hypot(across,down)<4) return;
      g.tap=false;
      suppressClick=true;
      if (g.touch) {
        if (down>=6 && down>across*1.3) { cancelGesture(); return; }
        if (across<6 || across<down*1.3) return;
      }
      g.dragging=true;
      canvas.setPointerCapture(g.id);
      canvas.classList.add('dragging');
      if (!art.classList.contains('turned')) {
        art.classList.add('turned');
        try { sessionStorage.setItem(hintKey,'1'); } catch {}
      }
      hitPoint=null;
      clearPin();
      label.hidden=true;
    }
    const yaw=dx*2*Math.PI/canvas.clientWidth;
    const pitch=g.touch ? 0 : dy*Math.PI/(2*canvas.clientHeight);
    const elapsed=clamp((e.timeStamp-g.time)/1000,.008,.10);
    const weight=1-Math.exp(-elapsed*24);
    yawSpeed+=(clamp(yaw/elapsed,-9,9)-yawSpeed)*weight;
    pitchSpeed+=(clamp(pitch/elapsed,-3,3)-pitchSpeed)*weight;
    rig.rotation.y+=yaw;
    rig.rotation.x=clamp(rig.rotation.x+pitch,-pitchLimit,pitchLimit);
    g.x=e.clientX; g.y=e.clientY; g.time=e.timeStamp;
    requestFrame();
  }
  window.addEventListener('pointermove',e=>{
    if (!active || lost || document.hidden) return;
    if (gesture?.id===e.pointerId) moveGesture(e);
    if (e.target===canvas && !gesture?.dragging && e.pointerType!=='touch' && fine.matches && !phone.matches) {
      hitPoint={x:e.clientX,y:e.clientY};
      requestFrame();
    }
  });
  window.addEventListener('pointerup',e=>{
    if (gesture?.id!==e.pointerId) return;
    moveGesture(e);
    if (!gesture) return;
    const rect=canvas.getBoundingClientRect();
    if (gesture.tap) {
      clearPin();
      const x=e.clientX-rect.left, y=e.clientY-rect.top, w=wanAt(x,y,rect);
      if (w>=0) setWan(w,!unplugged[w]);
      else pinned=deviceAt(x,y,rect);
      if (pinned) pinTimer=setTimeout(()=>{ clearPin(); requestFrame(); },2000);
    }
    const coast=reduced.matches ? 0 : Math.exp(-Math.max(0,e.timeStamp-gesture.time)/55);
    yawSpeed*=coast;
    pitchSpeed*=coast;
    endGesture();
    requestFrame();
  });
  canvas.addEventListener('click',e=>{
    if (suppressClick) {
      e.preventDefault();
      e.stopImmediatePropagation();
      suppressClick=false;
    }
  },true);
  for (const type of ['pointercancel','lostpointercapture']) canvas.addEventListener(type,e=>{
    if (gesture?.id===e.pointerId) cancelGesture();
  });
  window.addEventListener('blur',cancelGesture);
  canvas.addEventListener('pointerleave',()=>{ hitPoint=null; requestFrame(); });
  function turn(dt,now) {
    if (gesture || reduced.matches) return;
    if (now-releasedAt<4000) {
      const decay=Math.exp(-4.5*dt);
      const travel=(1-decay)/4.5;
      rig.rotation.y+=yawSpeed*travel;
      rig.rotation.x=clamp(rig.rotation.x+pitchSpeed*travel,-pitchLimit,pitchLimit);
      yawSpeed*=decay;
      pitchSpeed*=decay;
    } else {
      // Return by the shortest arc, even after several full revolutions.
      const angle=rig.rotation.y;
      const decay=Math.exp(-3.2*dt);
      rig.rotation.y=Math.atan2(Math.sin(angle),Math.cos(angle))*decay;
      rig.rotation.x*=decay;
    }
  }
  function power() {
    const idle=Math.max(0,time-INTRO);
    // Until the visitor takes over, the first uplink flaps on its own to show the failover.
    const auto=!touched && idle%10>=6 && idle%10<8.3;
    if (auto!==wasAuto) {
      wasAuto=auto;
      say('net› ',auto ? 'wan1 flapped → failover to wan2' : 'wan1 stable · 3 of 3 links up');
    }
    const down=i=>unplugged[i] || (auto && i===0);
    const gone=[0,1,2].filter(down).length, offline=gone===3;
    for (let i=0;i<3;i++) {
      pull[i]+=((unplugged[i] ? 1 : 0)-pull[i])*step;
      const inPort=pull[i]<.04;
      if (inPort!==seated[i]) {
        seated[i]=inPort;
        for (const [part,lift] of router.plugs) {
          part.setMatrixAt(i,inPort ? place.makeTranslation(router.ports[i].x,-1+lift,32.1) : zero);
          part.instanceMatrix.needsUpdate=true;
        }
      }
    }
    racks.forEach((d,i)=>{
      const seat=1-smooth(time,.06+i*.09,.86+i*.09);
      d.group.position.set(d.home.x,d.home.y+seat*(18+i*2),d.home.z+seat*(40+i*7));
      const supply=smooth(time,1.26+i*.13,1.45+i*.13);
      for(let j=0;j<d.lamps.count;j++) {
        if (d===ups) {
          // Steady teal on mains; amber and draining on battery, with the last segment pulsing.
          const lit=Math.ceil(charge*8-.001);
          const level=j>=lit ? .05 : mainsCut && j===lit-1 ? 1.2+2.2*Math.abs(Math.sin(idle*5)) : 2.6;
          lampColor.setHex(mainsCut ? 0xe0a030 : 0x8ce4ca).multiplyScalar(.025+supply*level);
          d.lamps.setColorAt(j,lampColor);
          continue;
        }
        const dead=d===router && j<3 && down(j);
        const starved=d===router && j===3 && offline;
        const alarm=d.alert>.08;
        lampColor.setHex(alarm ? red : dead ? 0xe35645 : starved ? 0xe0a030 : j===0 && d===router ? gold : 0x8ce4ca);
        const blink=.60+.40*Math.pow(Math.cos(idle*(2+j*.15)+j),6);
        lampColor.multiplyScalar(.025+supply*(alarm ? 1+3.4*d.alert : dead || starved ? 1.45 : 3.9*blink));
        d.lamps.setColorAt(j,lampColor);
      }
      d.lamps.instanceColor.needsUpdate=true;
    });
    paths.forEach((p,index)=>{
      p.group.visible=time>=1.20 && (!p.endpoint || p.endpoint.group.visible);
      if (!p.group.visible) return;
      const start=1.36+p.stage*.18;
      const on=smooth(time,start,start+.58);
      const laid=smooth(time,1.20,1.49);
      // A pulled uplink is drawn short of its port, with the loose plug at the cut end.
      const cut=p.wan<0 ? 1 : 1-.2*pull[p.wan];
      p.sleeve.geometry.setDrawRange(0,Math.ceil(laid*cut*p.segments)*p.sides*6);
      p.tracer.geometry.setDrawRange(0,Math.ceil(on*cut*p.segments)*6*6);
      if (p.plug) {
        p.plug.visible=cut<.995;
        if (p.plug.visible) {
          p.curve.getPointAt(cut,p.plug.position);
          p.curve.getTangentAt(cut,tangent);
          p.plug.quaternion.setFromUnitVectors(into,tangent);
        }
      }
      const dead=p.wan>=0 && down(p.wan);
      const starved=offline && p.stage===1;
      tracerColor.setHex(p.color).multiplyScalar(dead ? .14 : starved ? .5 : 2.85);
      p.tracer.material.color.copy(tracerColor);
      // Surviving uplinks carry the traffic of the ones that dropped. The added beads sit
      // between the regular ones, so a bead already in flight never shifts.
      const base=phone.matches ? 1 : 2;
      const count=dead || starved ? 0 : base+(p.wan>=0 ? Math.min(gone,p.beads.length-base) : 0);
      p.beads.forEach((bead,i)=>{
        bead.visible=i<count && time>=INTRO;
        if (bead.visible) {
          const progress=idle*.28+(i<base ? i/base : (i-base+.5)/base)+index*.17;
          p.curve.getPointAt(progress%1,bead.position);
        }
      });
    });
    turret.rotation.y=.27+Math.sin(idle*.48)*.70;
  }
  function render(now) {
    frame=0;
    if(!active || lost || document.hidden) return;
    const dt=previous===null ? 0 : (now-previous)/1000;
    if (phone.matches && useBloom && time>INTRO) {
      slowFrames=dt>.045 ? slowFrames+1 : 0;
      if (slowFrames>=12) { slowPhone=true; useBloom=false; }
    }
    previous=now;
    if (reduced.matches) time=INTRO;
    else time+=dt;
    turn(dt,now);
    step=reduced.matches ? 1 : 1-Math.exp(-dt*9);
    dark+=((mainsCut ? 1 : 0)-dark)*(reduced.matches ? 1 : 1-Math.exp(-dt*5));
    key.intensity=2.75*(1-.94*dark);
    rim.intensity=2.1*(1-.72*dark);
    sky.intensity=1.05*(1-.9*dark);
    for (const material of mats) material.envMapIntensity=.83*(1-.9*dark);
    if (mainsCut && !reduced.matches) {
      cutFor+=dt;
      if (poeNote && cutFor>1.1) { poeNote=false; say('pwr› ','PoE keeps Wi-Fi and cameras up'); }
      if (cutFor>9) togglePower();
    }
    if (!reduced.matches) charge=clamp(charge+(mainsCut ? -.045 : .14)*dt,0,1);
    assault(dt);
    const follow=1-Math.exp(-dt*7);
    if (reduced.matches) {
      orbitX=orbitY=arc=0;
    } else {
      if (!gesture?.dragging) {
        orbitX+=(aimX-orbitX)*follow;
        orbitY+=(aimY-orbitY)*follow;
      }
      arc+=(scroll-arc)*follow;
    }
    const idle=Math.max(0,time-INTRO);
    const dolly=1-smooth(time,0,1.4);
    const elevation=.43+arc*.96-orbitY*.045+.012*Math.sin(idle*.26);
    const azimuth=.42+arc*.38+orbitX*.065+.021*Math.sin(idle*.22);
    const radius=distance*(1+.33*dolly);
    camera.position.set(radius*Math.cos(elevation)*Math.sin(azimuth),
      radius*Math.sin(elevation),radius*Math.cos(elevation)*Math.cos(azimuth));
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    rig.position.y=Math.sin(idle*.48)*.75;
    power();
    rig.updateMatrixWorld(true);
    pick();
    for (const d of devices) {
      d.alert=(d.alert || 0)*Math.exp(-dt*1.7);
      const glow=Math.max(d===hover ? .94 : 0,d.alert*2.4);
      for (const material of d.trim) {
        material.emissive.setHex(d.alert>.03 ? red : teal);
        material.emissiveIntensity+=(glow-material.emissiveIntensity)*(reduced.matches ? 1 : follow);
      }
    }
    renderer.toneMappingExposure=1.04*(.035+.965*smooth(time,0,1.25));
    if (useBloom) {
      try { bloom.render(); }
      catch {
        bloomFailed=true;
        useBloom=false;
        renderer.setRenderTarget(null);
      }
    }
    if (!useBloom) {
      try { renderer.render(scene,camera); }
      catch {
        active=false;
        schedule();
        onFailure?.();
        return;
      }
    }
    art.classList.add('gpu');
    if (!recorded) {
      try { sessionStorage.setItem(sessionKey,'1'); } catch {}
      recorded=true;
    }
    if (!reduced.matches) requestFrame();
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame=0;
    previous=null;
    if (active && !lost && !document.hidden) requestFrame();
    else {
      cancelGesture();
      clearPin();
      hover=hitPoint=null;
      label.hidden=true;
      art.classList.remove('gpu');
    }
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); lost=true; schedule();});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false; lightStudio(); resize(); schedule();});
  reduced.addEventListener('change',()=>{
    yawSpeed=pitchSpeed=0;
    previous=null;
    requestFrame();
  });
  resize();
  new ResizeObserver(resize).observe(canvas.parentElement);
  return {
    activate(value) { if(value!==active) { active=value; schedule(); } },
    tilt(x,y) { aimX=x; aimY=y; },
    scroll(value) { scroll=value; },
    unplug: unplugNext,
    power: togglePower,
    attack,
    state
  };
}
