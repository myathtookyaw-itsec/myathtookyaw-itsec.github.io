import * as THREE from 'three';

// Velocity is measured in simulation cells per second. Each pass samples at cell centres.
const dt = 0.014;
const vertexShader = `
  attribute vec3 position;
  varying vec2 uv;
  void main() {
    uv = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;
const header = `
  precision highp float;
  varying vec2 uv;
  uniform sampler2D velocity, forwardField, reverseField, pressure, divergence, palette;
  uniform vec2 cell, centre, radius, impulse;
  uniform float stepTime;
  vec2 flow(vec2 p) { return texture2D(velocity, p).xy; }
  float pressureAt(vec2 p) { return texture2D(pressure, p).x; }
`;
const shaders = {
  advect: `
    vec2 from = uv - stepTime * cell * flow(uv);
    gl_FragColor = vec4(texture2D(forwardField, from).xy, 0., 1.);`,
  // BFECC: correct the source by half the round-trip error, then advect it.
  // Bound the result by the four donor cells to avoid ringing near fast splats.
  correct: `
    vec2 from = uv - stepTime * cell * flow(uv);
    vec2 original = flow(from);
    vec2 value = texture2D(forwardField, uv).xy
               + .5 * (original - texture2D(reverseField, from).xy);
    vec2 base = (floor(from / cell - .5) + .5) * cell;
    vec2 a = flow(base), b = flow(base + vec2(cell.x, 0.));
    vec2 c = flow(base + vec2(0., cell.y)), d = flow(base + cell);
    value = clamp(value, min(min(a,b),min(c,d)), max(max(a,b),max(c,d)));
    vec2 offset = (uv - centre) / radius;
    float weight = max(0., 1. - dot(offset, offset));
    gl_FragColor = vec4(value * .984 + impulse * weight * weight, 0., 1.);`,
  divergence: `
    vec2 v = flow(uv);
    float l = uv.x < cell.x ? -v.x : flow(uv - vec2(cell.x, 0.)).x;
    float r = uv.x > 1.-cell.x ? -v.x : flow(uv + vec2(cell.x, 0.)).x;
    float b = uv.y < cell.y ? -v.y : flow(uv - vec2(0., cell.y)).y;
    float t = uv.y > 1.-cell.y ? -v.y : flow(uv + vec2(0., cell.y)).y;
    gl_FragColor = vec4(.5*(r-l+t-b), 0., 0., 1.);`,
  poisson: `
    float sum = pressureAt(uv - vec2(cell.x, 0.)) + pressureAt(uv + vec2(cell.x, 0.))
              + pressureAt(uv - vec2(0., cell.y)) + pressureAt(uv + vec2(0., cell.y));
    gl_FragColor = vec4(.25*(sum-texture2D(divergence, uv).x), 0., 0., 1.);`,
  project: `
    vec2 grad = vec2(pressureAt(uv + vec2(cell.x, 0.)) - pressureAt(uv - vec2(cell.x, 0.)),
                     pressureAt(uv + vec2(0., cell.y)) - pressureAt(uv - vec2(0., cell.y)));
    gl_FragColor = vec4(flow(uv) - .5 * grad, 0., 1.);`,
  display: `
    float speed = length(flow(uv) * cell / radius);
    float ink = 1. - exp(-.28 * speed);
    gl_FragColor = vec4(texture2D(palette, vec2((.5+3.*ink)/4., .5)).rgb, 1.);`
};

export function createFluid(canvas, compact) {
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, depth:false, stencil:false});
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  const renderer = new THREE.WebGLRenderer({canvas, context:gl});
  renderer.autoClear = false;
  const camera = new THREE.Camera();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const palette = new THREE.DataTexture(new Uint8Array([
    0,0,0,255, 12,14,16,255, 30,35,38,255, 48,54,58,255
  ]), 4, 1);
  palette.minFilter = palette.magFilter = THREE.LinearFilter;
  palette.needsUpdate = true;
  const uniforms = {};
  for (const key of ['velocity','forwardField','reverseField','pressure','divergence']) uniforms[key] = {value:null};
  for (const key of ['cell','centre','radius','impulse']) uniforms[key] = {value:new THREE.Vector2()};
  uniforms.palette = {value:palette};
  uniforms.stepTime = {value:dt};
  const materials = Object.fromEntries(Object.entries(shaders).map(([key, body]) => [
    key, new THREE.RawShaderMaterial({uniforms, vertexShader,
      fragmentShader:header + 'void main(){' + body + '}', depthTest:false, depthWrite:false})
  ]));
  const mesh = new THREE.Mesh(geometry, materials.display);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  // RGBA16F is renderable and linearly filterable on supported WebGL2 devices, including iOS.
  const targets = Array.from({length:7}, () => new THREE.WebGLRenderTarget(1, 1, {
    type:THREE.HalfFloatType, minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter,
    depthBuffer:false, stencilBuffer:false
  }));
  const [velocity, forward, reverse, forced, div, p0, p1] = targets;
  let width = 0, height = 0, scale = 0, ratio = 0;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const resolution = compact.matches ? .3 : .5;
    const dpr = Math.min(devicePixelRatio || 1, compact.matches ? 1 : 2);
    if (w === width && h === height && scale === resolution && ratio === dpr) return;
    width = w; height = h; scale = resolution; ratio = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w,h,false);
    const nx = Math.max(1,Math.round(w*scale)), ny = Math.max(1,Math.round(h*scale));
    uniforms.cell.value.set(1/nx,1/ny);
    uniforms.radius.value.set(100/Math.max(w,1),100/Math.max(h,1));
    for (const target of targets) {
      target.setSize(nx,ny);
      renderer.setRenderTarget(target);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Fluid target unavailable');
      renderer.clear();
    }
    renderer.setRenderTarget(null);
  }
  const cursor = new THREE.Vector2(.5,.5), user = cursor.clone(), origin = cursor.clone();
  const previous = cursor.clone(), wander = cursor.clone(), gridSize = new THREE.Vector2();
  let lastInput = -Infinity, takeover = 0, clock = 0;
  function pointer(x,y) {
    const now = performance.now();
    if (now-lastInput >= 1000) {
      origin.copy(cursor);
      takeover = now;
    }
    lastInput = now;
    user.set(x,1-y);
  }
  function drive(now, elapsed) {
    previous.copy(cursor);
    clock += elapsed * .5;
    const idle = now-lastInput;
    let intensity = 1;
    if (idle >= 1000) {
      const ramp = Math.min(1,(idle-1000)/600);
      wander.set(.5+.34*Math.sin(clock*.91)+.08*Math.sin(clock*1.9),
                 .5+.28*Math.cos(clock*1.24)+.08*Math.sin(clock*2.7));
      cursor.lerp(wander, (1-Math.exp(-elapsed*2.5))*ramp);
      intensity = 2.2*ramp;
    } else {
      const t = THREE.MathUtils.clamp((now-takeover)/250,0,1);
      cursor.lerpVectors(origin,user,t*t*(3-2*t));
    }
    uniforms.centre.value.copy(cursor);
    uniforms.impulse.value.copy(cursor).sub(previous)
      .multiply(gridSize.set(width*scale,height*scale)).clampLength(0,38*scale)
      .multiplyScalar(20*intensity);
  }
  function pass(material,target) {
    mesh.material = materials[material];
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
  }
  function simulate() {
    uniforms.velocity.value = velocity.texture;
    uniforms.forwardField.value = velocity.texture;
    uniforms.stepTime.value = dt;
    pass('advect',forward);
    uniforms.forwardField.value = forward.texture;
    uniforms.stepTime.value = -dt;
    pass('advect',reverse);
    uniforms.reverseField.value = reverse.texture;
    uniforms.stepTime.value = dt;
    pass('correct',forced);
    uniforms.velocity.value = forced.texture;
    pass('divergence',div);
    uniforms.divergence.value = div.texture;
    let read = p0, write = p1;
    const iterations = compact.matches ? 14 : 32;
    for (let i=0; i<iterations; i++) {
      uniforms.pressure.value = read.texture;
      pass('poisson',write);
      [read,write] = [write,read];
    }
    uniforms.pressure.value = read.texture;
    pass('project',velocity);
    uniforms.velocity.value = velocity.texture;
    pass('display',null);
  }
  let frame = 0, last = 0, active = false, failed = false, lost = false;
  function tick(now) {
    frame = 0;
    if (!active || lost || failed || document.hidden) return;
    // Budget the pressure solver separately from rack rotation and cursor drawing.
    if (!last || now-last >= 32) {
      try {
        resize();
        drive(now,last ? Math.min(.08,(now-last)/1000) : 0);
        simulate();
        last = now;
      } catch {
        failed = true;
        canvas.hidden = true;
        canvas.style.display = 'none';
        for (const target of targets) target.dispose();
        for (const material of Object.values(materials)) material.dispose();
        palette.dispose(); geometry.dispose(); renderer.dispose();
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  }
  function schedule() {
    cancelAnimationFrame(frame);
    last = 0;
    if (active && !lost && !failed) frame = requestAnimationFrame(tick);
  }
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    schedule();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    width = 0;
    schedule();
  });
  return {pointer, activate(value) {
    if (value === active) return;
    active = value;
    canvas.style.visibility = active ? '' : 'hidden';
    lastInput = active ? performance.now()-1000 : -Infinity;
    schedule();
  }};
}
