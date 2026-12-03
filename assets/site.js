(() => {
  const hero = document.querySelector('.hero');
  const art = document.querySelector('.art');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 760px)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const connection = navigator.connection;
  const route = document.querySelector('.route');
  const stops = [...route.children];
  const flagship = document.querySelector('.flagship');
  let visible = false, loading = false, queued = false;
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
  // The rack reports what visitors do to it. The terminal narrates the result,
  // and the caption points to where the real work behind it is described.
  const controls = art.querySelector('.rack-controls');
  const caption = controls.querySelector('.rack-caption');
  const mainRow = controls.querySelector('.rack-main');
  const attackRow = controls.querySelector('.rack-attacks');
  const status = art.querySelector('.rack-status');
  const outcomes = {
    failover: ['Three-link failover is my day job','#work'],
    offline: ['How I design networks so this is rare','#network'],
    ups: ['I size the UPS from measured load','#work'],
    scan: ['Firewalls and VPNs I have configured','#work'],
    phish: ['MFA and phishing protection I set up','#work'],
    rogue: ['How I split a network into VLANs','#network']
  };
  function setCaption(text, href) {
    if (!href) { caption.textContent = text; return; }
    const link = document.createElement('a');
    link.href = href;
    link.textContent = text+' →';
    caption.replaceChildren(link);
  }
  function showAttacks(open) {
    attackRow.hidden = !open;
    mainRow.hidden = open;
    setCaption(open ? 'Pick your attack' : 'Try to break it');
    (open ? attackRow : mainRow).querySelector('button:not(:disabled)')?.focus();
  }
  function report(prompt, text, state, outcome) {
    if (text) {
      const row = line(prompt,text);
      row.classList.add('event');
      history.push(row);
      history.splice(0,Math.max(0,history.length-6));
      paint();
      status.textContent = text;
      if (!staticTerminal && terminalVisible && !document.hidden) {
        clearTimeout(timer);
        timer = setTimeout(tick,2600);
      }
    }
    if (outcomes[outcome]) setCaption(...outcomes[outcome]);
    controls.querySelector('[data-act=unplug]').textContent = state.offline ? 'Plug back in' : 'Unplug a link';
    const power = controls.querySelector('[data-act=power]');
    power.textContent = state.power ? 'Restore power' : 'Cut power';
    power.setAttribute('aria-pressed',state.power);
    controls.querySelector('[data-act=attack]').disabled = state.offline || state.attacking;
  }
  controls.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const {act, attack} = button.dataset;
    if (attack) { showAttacks(false); scene?.attack?.(attack); }
    else if (act==='attack') showAttacks(true);
    else if (act==='back') showAttacks(false);
    else scene?.[act]?.();
  });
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
  // The rack has its own observer: on phones it can be below the fold
  // while the top of the hero is already visible.
  let heroVisible = false, painted = false, lastPointer = null;
  const effectsAllowed = () => heroVisible && !document.hidden && allowed() && !reduced.matches;
  function effectLayer(selector, load, enabled) {
    const layer = hero.querySelector(selector);
    let controller, attempted = false;
    function update() {
      const run = painted && effectsAllowed() && enabled();
      layer.style.visibility = run ? '' : 'hidden';
      controller?.activate(run);
      if (!run || attempted) return;
      attempted = true;
      load().then(create => {
        if (!effectsAllowed() || !enabled()) { attempted = false; return; }
        controller = create(layer,compact);
        controller?.activate(true);
        if (lastPointer) routePointer(lastPointer);
      }).catch(() => { layer.style.visibility = 'hidden'; });
    }
    return {update, get current() { return controller; }};
  }
  const fluid = effectLayer('.fluid', () => import('./fluid.js').then(m => m.createFluid), () => true);
  const cables = effectLayer('.cables', () => import('./cables.js').then(m => m.createCables), () => fine.matches);
  function routePointer(point, stir = true) {
    const rect = hero.getBoundingClientRect();
    const x = point.x-rect.left, y = point.y-rect.top;
    if (x<0 || x>rect.width || y<0 || y>rect.height) { leaveHero(); return; }
    if (stir) fluid.current?.pointer(x/rect.width,y/rect.height);
    if (point.touch) cables.current?.leave();
    else cables.current?.pointer(x,y);
  }
  function leaveHero() {
    lastPointer = null;
    cables.current?.leave();
  }
  function moveInHero(event) {
    if (!effectsAllowed() || !event.isPrimary) return;
    lastPointer = {x:event.clientX, y:event.clientY, touch:event.pointerType==='touch'};
    routePointer(lastPointer);
  }
  for (const type of ['pointerenter','pointermove']) hero.addEventListener(type,moveInHero,{passive:true});
  for (const type of ['pointerleave','pointercancel']) hero.addEventListener(type,leaveHero);
  window.addEventListener('blur',leaveHero);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    painted = true;
    fluid.update(); cables.update();
  }));
  function sync() {
    if (!effectsAllowed()) leaveHero();
    fluid.update(); cables.update();
    syncTerminal();
    hero.classList.toggle('paused', !active());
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
        scene = createScene(canvas,fallback,reduced,report);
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
    if (lastPointer && effectsAllowed()) routePointer(lastPointer,false);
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
    new IntersectionObserver(([entry]) => { heroVisible=entry.isIntersecting; sync(); }).observe(hero);
    new IntersectionObserver(([entry]) => { visible=entry.isIntersecting; sync(); }).observe(canvas);
    new IntersectionObserver(([entry]) => { terminalVisible=entry.isIntersecting; syncTerminal(); }).observe(terminal);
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
    document.querySelectorAll('section h2,.intro,.net-tour,.flagship,.stop>h3,.branch>li,.projects>li,.skills>div,.certs>li,.contact p,.links,footer').forEach(el => reveal.observe(el));
  }
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',() => { measure(); sync(); });
  fine.addEventListener('change',sync);
  connection?.addEventListener('change',sync);
})();

(() => {
  document.querySelectorAll('link[data-async]').forEach(link => { link.media = 'all'; });
  const toTop = document.querySelector('.to-top');
  const hero = document.querySelector('.hero');
  if (toTop && hero && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { toTop.hidden = entry.isIntersecting; }).observe(hero);
  }
})();
