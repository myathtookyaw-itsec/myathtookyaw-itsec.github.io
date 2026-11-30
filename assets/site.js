(() => {
  const hero = document.querySelector('.hero');
  const art = document.querySelector('.art');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 760px)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const connection = navigator.connection;
  const route = document.querySelector('.route');
  const stops = [...route.children];
  const preview = document.querySelector('.preview');
  const flagship = document.querySelector('.flagship');
  let visible = false, previewVisible = false, loading = false, queued = false;
  let scene, scroll = 0, heroX = 0, heroY = 0;
  const clamp = n => Math.max(0, Math.min(1,n));
  const allowed = () => !connection?.saveData &&
    !['slow-2g','2g'].includes(connection?.effectiveType);
  const active = () => visible && !document.hidden;

  const terminal = art.querySelector('.terminal');
  const transcript = document.createElement('pre');
  terminal.append(transcript);
  const sessions = [
    ['core-sw› ', 'show interfaces status', 'uplink   connected', 'ap-01    connected'],
    ['core-sw› ', 'show vlan brief', 'STAFF    active', 'GUEST    active'],
    ['host$ ', 'systemctl status cron', 'cron.service', 'Active: active (running)'],
    ['app$ ', 'npx wrangler deploy', 'myferry', 'Deployed to myferry.app'],
    ['PS› ', 'Get-MgContext', 'AuthType', 'Delegated']
  ];
  const history = [];
  let session = 0, chars = 0, lines = 0, timer = 0, terminalVisible = false;
  function line(prefix, text, result = false) {
    const row = document.createElement('div');
    if (prefix) {
      const prompt = document.createElement('span');
      prompt.className = 'prompt';
      prompt.textContent = prefix;
      row.append(prompt);
    }
    if (result) row.className = 'result';
    row.append(text);
    return row;
  }
  function sessionLines(index, length, count) {
    const [prefix,command,...results] = sessions[index];
    return [line(prefix,command.slice(0,length)), ...results.slice(0,count).map(text => line('',text,true))];
  }
  function paint() {
    transcript.replaceChildren(...history,...sessionLines(session,chars,lines));
    transcript.scrollTop = transcript.scrollHeight;
  }
  function finished() {
    history.splice(0,history.length,...sessionLines(0,Infinity,2));
    session=1; chars=sessions[1][1].length; lines=2;
    paint();
  }
  function tick() {
    const command = sessions[session][1];
    let delay = 55;
    if (chars<command.length) chars++;
    else if (lines<2) { lines++; delay = lines===2 ? 1900 : 240; }
    else {
      history.push(...sessionLines(session,chars,lines));
      history.splice(0,Math.max(0,history.length-6));
      session=(session+1)%sessions.length; chars=lines=0; delay=350;
    }
    paint();
    timer=setTimeout(tick,delay);
  }
  finished();
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => { transcript.scrollTop = transcript.scrollHeight; }).observe(transcript);
  }
  let staticTerminal = true;
  function syncTerminal() {
    clearTimeout(timer);
    if (reduced.matches || !allowed() || loadFailed || contextLost || !scene) {
      staticTerminal=true;
      finished();
    } else if (terminalVisible && !document.hidden) {
      if (staticTerminal) { chars=lines=0; staticTerminal=false; }
      tick();
    }
  }
  let loadFailed=false, contextLost=false;
  const canvas = art.querySelector('canvas');
  canvas.addEventListener('webglcontextlost',() => {contextLost=true; syncTerminal();});
  canvas.addEventListener('webglcontextrestored',() => {contextLost=false; syncTerminal();});
  function fallback() {
    loadFailed=true;
    art.classList.remove('gpu');
    syncTerminal();
  }
  function sync() {
    syncTerminal();
    hero.classList.toggle('paused', !active());
    preview.classList.toggle('running', previewVisible && !document.hidden && !reduced.matches);
    if (reduced.matches || !fine.matches || !allowed()) {
      heroX = heroY = 0;
      for (const [element, props] of [[flagship,['--rx','--ry']], [art,['--ax','--ay']]]) {
        for (const prop of props) element.style.removeProperty(prop);
      }
    }
    scene?.tilt(heroX,heroY);
    scene?.activate(active() && allowed() && !loadFailed);
    if (!active() || !allowed() || loadFailed || loading || queued || scene) return;
    queued = true;
    const load = async () => {
      queued = false;
      if (!active() || !allowed()) return;
      loading = true;
      try {
        const {createScene} = await import('./scene.js');
        if (!active() || !allowed()) return;
        scene = createScene(canvas,fallback,reduced);
        scene.scroll(scroll);
        sync();
      } catch {
        fallback();
      } finally {
        loading=false;
      }
    };
    if ('requestIdleCallback' in window) requestIdleCallback(load,{timeout:1800});
    else setTimeout(load,80);
  }
  function trackPointer(element, update) {
    element.addEventListener('pointermove', event => {
      if (!fine.matches || reduced.matches || event.pointerType === 'touch') return;
      const r = element.getBoundingClientRect();
      update(clamp((event.clientX-r.left)/r.width)*2-1,clamp((event.clientY-r.top)/r.height)*2-1);
    });
    element.addEventListener('pointerleave', () => update(0,0));
  }
  trackPointer(hero,(x,y) => {
    if (!allowed()) return;
    heroX=x; heroY=y;
    scene?.tilt(x,y);
    art.style.setProperty('--ax',(-y*4)+'deg');
    art.style.setProperty('--ay',(x*4)+'deg');
  });
  trackPointer(flagship,(x,y) => {
    flagship.style.setProperty('--rx',(-y*2)+'deg');
    flagship.style.setProperty('--ry',(x*2.8)+'deg');
  });
  function measure() {
    pending = false;
    // On stacked layouts the equipment enters well after the introduction.
    const rect = (compact.matches ? canvas : hero).getBoundingClientRect();
    scroll = clamp(-rect.top/Math.max(1,rect.height*.72));
    scene?.scroll(scroll);
    const centers = stops.map(stop => stop.getBoundingClientRect().top + 11);
    const length = centers.at(-1)-centers[0];
    route.style.setProperty('--track',length+'px');
    route.style.setProperty('--progress',reduced.matches ? 1 : clamp((innerHeight/2-centers[0])/Math.max(1,length)));
    stops.forEach((stop,i) => stop.classList.toggle('lit',reduced.matches || centers[i]<=innerHeight/2));
  }
  let pending = false;
  function queueMeasure() {
    if (!pending) { pending = true; requestAnimationFrame(measure); }
  }
  addEventListener('scroll',queueMeasure,{passive:true});
  addEventListener('resize',queueMeasure);
  if ('ResizeObserver' in window) new ResizeObserver(queueMeasure).observe(route);
  measure();
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible=entry.isIntersecting; sync(); }).observe(canvas);
    new IntersectionObserver(([entry]) => { terminalVisible=entry.isIntersecting; syncTerminal(); }).observe(terminal);
    new IntersectionObserver(([entry]) => { previewVisible=entry.isIntersecting; sync(); }).observe(preview);
    const reveal = new IntersectionObserver(entries => {
      let i=0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!reduced.matches) {
          entry.target.style.setProperty('--delay',Math.min(i++,3)*45+'ms');
          entry.target.classList.add('revealed');
        }
        reveal.unobserve(entry.target);
      }
    });
    document.querySelectorAll('section h2,.intro,.flagship,.stop>h3,.branch>li,.projects>li,.skills>div,.certs>li,.contact p,.links,footer').forEach(el => reveal.observe(el));
  }
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',() => { measure(); sync(); });
  fine.addEventListener('change',sync);
  connection?.addEventListener('change',sync);
})();
