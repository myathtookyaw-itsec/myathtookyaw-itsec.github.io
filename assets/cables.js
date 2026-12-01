// Each strand has a damped chain of points. The rest offsets form a loose bend
// even when the mouse stops, leaving a physical length for packets to traverse.
export function createCables(canvas, compact) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const count = 18;
  const strands = [
    ['#273034','#475157','#46afaa', 17, 2.6],
    ['#3c4a52','#627077','#46afaa', 20, 2.4],
    ['#3d6e74','#5f9298','#d8fbf6', 23, 1.9],
    ['#2f6f70','#598989','#46afaa', 26, 2.8]
  ].map(([body, edge, packet, response, radius],index) => ({
    body, edge, packet, response, radius, index,
    points:Array.from({length:count},()=>({x:0,y:0})),
    samples:Array.from({length:(count-1)*3+1},()=>({x:0,y:0,nx:0,ny:0,length:0})),
    phase:index*.23
  }));
  let x = 0, y = 0, active = false, inside = false, frame = 0, last = 0;
  let width = 0, height = 0, ratio = 0, time = 0;

  // Text has a transparent background. Keep the spaces between its glyphs and
  // lines clear as well, while leaving the ink underneath the copy visible.
  const copy = canvas.closest('.hero').querySelector('.copy');
  let copyBox;
  function measureCopy() {
    const layer = canvas.getBoundingClientRect(), rect = copy.getBoundingClientRect();
    copyBox = [rect.left-layer.left-4,rect.top-layer.top-4,rect.width+8,rect.height+8];
  }
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(measureCopy);
    observer.observe(copy);
    observer.observe(canvas);
  }
  function place(s, elapsed) {
    // Update from tail to head so every follower sees its leader's previous position.
    const pts = s.points;
    const follow = 1-Math.exp(-s.response*elapsed);
    for (let i=count-1; i>0; i--) {
      const t = i/(count-1);
      const bend = .18 + 4.1*t*t + (s.index-1.5)*(.25+.4*t)
                 + .25*Math.sin(3.5*t + s.index*.6 + time*.75);
      const ahead = pts[i-1], p = pts[i];
      const tx = ahead.x - (3.4+s.index*.25)*Math.cos(bend);
      const ty = ahead.y + (4.8+s.index*.35)*Math.sin(bend);
      p.x += (tx-p.x)*follow;
      p.y += (ty-p.y)*follow;
    }
    pts[0].x=x; pts[0].y=y;
  }
  function sample(s) {
    // Quadratic segments share midpoint endpoints and tangents.
    const pts=s.points, samples=s.samples;
    let ax=pts[0].x, ay=pts[0].y;
    let k=0, total=0;
    samples[0].x=ax; samples[0].y=ay; samples[0].length=0;
    for (let i=1; i<count; i++) {
      const b=pts[i], next=pts[Math.min(i+1,count-1)];
      const bx=(b.x+next.x)/2, by=(b.y+next.y)/2;
      for (let j=1; j<=3; j++) {
        const t=j/3, u=1-t, prev=samples[k], p=samples[++k];
        p.x=u*u*ax + 2*u*t*b.x + t*t*bx;
        p.y=u*u*ay + 2*u*t*b.y + t*t*by;
        const dx=p.x-prev.x, dy=p.y-prev.y, len=Math.hypot(dx,dy);
        p.nx=-dy/(len || 1); p.ny=dx/(len || 1);
        total+=len; p.length=total;
      }
      ax=bx; ay=by;
    }
    samples[0].nx=samples[1].nx; samples[0].ny=samples[1].ny;
    return total;
  }
  function ribbon(s, left, right, color) {
    const pts=s.samples, end=pts.length-1;
    ctx.beginPath();
    for (let i=0; i<=end; i++) {
      const p=pts[i], r=s.radius*(1-.89*i/end)*left;
      if (i===0) ctx.moveTo(p.x+p.nx*r,p.y+p.ny*r);
      else ctx.lineTo(p.x+p.nx*r,p.y+p.ny*r);
    }
    for (let i=end; i>=0; i--) {
      const p=pts[i], r=s.radius*(1-.89*i/end)*right;
      ctx.lineTo(p.x+p.nx*r,p.y+p.ny*r);
    }
    ctx.closePath(); ctx.fillStyle=color; ctx.fill();
  }
  function packets(s,total,elapsed) {
    if (total<3) return;
    s.phase=(s.phase+elapsed*(48+4*s.index)/total)%1;
    const n=Math.max(1,Math.min(5,Math.floor(total/65)));
    ctx.lineWidth=1.65; ctx.lineCap='round'; ctx.strokeStyle=s.packet;
    for (let j=0; j<n; j++) {
      const at=total*(1-(s.phase+j/n)%1);
      let i=1;
      while (i<s.samples.length-1 && s.samples[i].length<at) i++;
      const p=s.samples[i], prev=s.samples[i-1];
      const t=(at-prev.length)/(p.length-prev.length || 1);
      const px=prev.x+(p.x-prev.x)*t, py=prev.y+(p.y-prev.y)*t;
      ctx.beginPath(); ctx.moveTo(px,py);
      ctx.lineTo(px+p.ny*3.2,py-p.nx*3.2); ctx.stroke();
    }
  }
  function tick(now) {
    frame=0;
    if (!active || !inside || document.hidden) return;
    const w=canvas.clientWidth, h=canvas.clientHeight;
    const dpr=Math.min(devicePixelRatio || 1,compact.matches ? 1 : 2);
    if (width!==w || height!==h || ratio!==dpr) {
      width=w; height=h; ratio=dpr;
      canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      measureCopy();
    }
    const elapsed=last ? Math.min(.05,(now-last)/1000) : 1/60;
    last=now; time+=elapsed;
    ctx.clearRect(0,0,width,height);
    for (const s of strands) {
      place(s,elapsed);
      const total=sample(s);
      ribbon(s,1,-1,s.body);
      ribbon(s,.63,.28,s.edge);
      packets(s,total,elapsed);
    }
    ctx.beginPath(); ctx.arc(x,y,3.5,0,Math.PI*2);
    ctx.strokeStyle='#82b9b5'; ctx.lineWidth=1.2; ctx.stroke();
    ctx.clearRect(...copyBox);
    frame=requestAnimationFrame(tick);
  }
  function leave() {
    inside=false;
    canvas.classList.remove('tracking');
    cancelAnimationFrame(frame);
    frame=last=0;
  }
  return {
    pointer(px,py) {
      if (!active) return;
      x=px; y=py;
      if (inside) return;
      inside=true;
      for (const s of strands) {
        for (const p of s.points) { p.x=x; p.y=y; }
      }
      canvas.classList.add('tracking');
      frame=requestAnimationFrame(tick);
    },
    leave,
    activate(value) {
      active=value;
      if (!active) leave();
    }
  };
}
