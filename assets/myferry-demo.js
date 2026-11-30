(() => {
  const demo = document.querySelector('.mf-demo');
  if (!demo) return;

  const steps = [
    ['Manager', 0], ['Start trip', 3000], ['Live map', 6000],
    ['Near alert', 11000], ['Seat check', 14000], ['Report', 17000]
  ];
  const duration = 20000;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const screen = demo.querySelector('.mf-screen');
  const controls = demo.querySelector('.mf-controls');
  const route = demo.querySelector('#mf-route');
  const length = route.getTotalLength();
  const ink = '#20221e', yellow = '#ffd331', muted = '#53594e';
  const clamp = value => Math.min(1, Math.max(0, value));
  const ease = value => 1 - (1 - clamp(value)) ** 3;

  // All SVG strings are fixed illustration elements or internal timeline values.
  function label(x, y, value, size = 14, weight = 600, color = ink) {
    return `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}">${value}</text>`;
  }
  function box(x, y, width, height, fill, radius = 0) {
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}"/>`;
  }
  function heading(role, title) {
    return label(14, 62, role, 12, 600, muted) + label(14, 87, title, 23, 800);
  }
  const check = '<path d="m0 5 4 4 9-10" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
  const map = '<use href="#mf-map" y="98"/>';
  const trip = label(15, 244, 'Morning route', 16, 800);
  const vehicle = `<g data-part="vehicle">
    <circle r="13" fill="#fffdf5" stroke="${ink}" stroke-width="1.5"/>
    <rect x="-7" y="-8" width="14" height="15" rx="3" fill="${yellow}" stroke="${ink}" stroke-width="1.5"/>
    <path d="M-5 -5h10v5H-5z M-5 5h2v4h-2z M3 5h2v4H3z" fill="${ink}"/>
  </g>`;
  function sticker() {
    const finder = (x, y) => box(x,y,21,21,ink) + box(x+3,y+3,15,15,'white') + box(x+6,y+6,9,9,ink);
    return box(73,110,94,94,'white',6) + finder(82,119) + finder(138,119) + finder(82,175) +
      '<path fill="#20221e" d="M109 119h7v7h-7z M120 119h10v14h-5v-6h-5z M108 134h10v9h-10z M121 139h13v5h-13z M82 147h9v5h-9z M95 146h7v16h-7z M81 161h11v7H81z M108 151h8v8h-8z M119 149h6v16h-6z M129 147h15v6h-15z M149 146h10v7h-10z M132 157h15v8h-8v5h-7z M152 158h7v14h-7z M107 167h12v7h-12z M115 179h8v16h-8z M128 174h7v11h-7z M139 174h12v6h-12z M140 186h7v10h-7z M151 182h8v13h-8z"/>';
  }
  const scenes = [
    heading('Organisation dashboard', 'Morning route') + map +
      label(14,239,'Scheduled stops',14,800) +
      '<path d="M23 257v39" stroke="#c5c6b7" stroke-width="2"/>' +
      ['Stop A','Stop B','Stop C'].map((stop,i) => {
        const y = 256 + 19*i;
        return `<circle cx="23" cy="${y}" r="4" fill="${yellow}" stroke="${ink}" stroke-width="1.5"/>` + label(37,y+4,stop,13);
      }).join(''),
    heading('Driver', 'Morning route') + map +
      '<g data-part="sharing">' + box(14,229,153,25,'#e7ebdf',12) +
      '<circle cx="29" cy="241" r="4" fill="#37644a"/>' + label(40,246,'Sharing location',13) + '</g>' +
      '<g data-part="action">' + box(14,265,212,35,yellow,7) + label(79,288,'Start trip',17,800) + '</g>' +
      '<circle data-part="tap" cx="166" cy="283" r="10" fill="none" stroke="#574c27" stroke-width="2"/>',
    heading('Driver', 'Live map') + map + vehicle + trip +
      label(15,270,'Next stop',13,600,muted) + '<text data-part="stop" x="15" y="293" fill="#20221e" font-size="19" font-weight="800"></text>',
    heading('Rider / parent', 'My trip') + map + vehicle + trip + label(15,271,'Board at Stop C',14,600,muted) +
      '<g data-part="alert">' + box(8,103,224,53,ink,9) + box(18,115,27,27,yellow,7) +
      '<path d="M25 133h13l-2-3v-4a4.5 4.5 0 0 0-9 0v4z" fill="#20221e"/>' +
      label(54,123,'MyFerry',12,600,'#ddddd1') + label(54,143,'Ferry is near · 3 min',16,800,'white') + '</g>',
    heading('Boarding', 'Seat check') + box(0,98,240,119,'#e7e7da') + sticker() +
      '<path d="M66 126v-18h18m72 0h18v18m0 60v18h-18m-72 0H66v-18" fill="none" stroke="#383c31" stroke-width="2.5"/>' +
      '<path data-part="scan" d="M69 0h102" stroke="#a47b00" stroke-width="3"/>' +
      label(15,245,'Seat sticker',16,800) + label(15,271,'Scan on boarding',14,600,muted) +
      '<g data-part="confirm">' + box(14,253,212,39,yellow,7) + '<g transform="translate(28 266)">' + check + '</g>' +
      label(54,278,'Checked in',16,800) + '</g>',
    heading('Manager', 'Trip report') + box(14,103,212,79,ink,8) +
      label(27,131,'Morning route',20,800,'white') + label(27,158,'Trip complete',14,600,'#efefdc') +
      '<path d="M171 152h11l11-19h13" fill="none" stroke="#ffd331" stroke-width="3"/>' +
      label(15,215,'Completed trips',16,800) + '<g data-part="report">' +
      box(14,229,212,52,'#eeeee2',6) + label(25,260,'Morning route',15,800) +
      box(163,242,52,26,yellow,5) + label(175,260,'CSV',13,800) + '</g>'
  ];
  demo.querySelector('.mf-header').innerHTML =
    label(39,29,'MyFerry',19,800,'#fffdf5') + box(136,8,92,27,'#393a33',13) +
    label(149,26,'EN | မြန်မာ',12,600,'#fff5c6');
  controls.innerHTML = `<div class="mf-transport">
    <button class="mf-toggle" type="button"><svg viewBox="0 0 16 16" aria-hidden="true"><path/></svg></button>
    <input class="mf-scrub" type="range" min="0" max="${duration}" step="10" value="0" aria-label="Demo timeline">
    <span class="mf-time" aria-hidden="true"></span>
  </div><div class="mf-steps">${steps.map(([name]) => `<button type="button">${name}</button>`).join('')}</div>`;
  const toggle = controls.querySelector('.mf-toggle');
  const scrub = controls.querySelector('.mf-scrub');
  const counter = controls.querySelector('.mf-time');
  const chips = [...controls.querySelector('.mf-steps').children];
  const timeText = seconds => '0:' + String(seconds).padStart(2, '0');
  let t = 0, active = -1, parts = {};
  function draw() {
    const i = steps.findLastIndex(([,start]) => t >= start);
    if (active !== i) {
      if (active >= 0) chips[active].removeAttribute('aria-current');
      active = i;
      chips[i].setAttribute('aria-current','step');
      screen.innerHTML = scenes[i];
      parts = {};
      for (const el of screen.querySelectorAll('[data-part]')) {
        parts[el.dataset.part] = el;
      }
    }
    const start = steps[i][1], end = steps[i+1]?.[1] ?? duration;
    const p = (t-start)/(end-start);
    if (parts.tap) {
      const started = p >= .4;
      parts.action.lastElementChild.textContent = started ? 'Trip started' : 'Start trip';
      parts.action.lastElementChild.setAttribute('x', started ? 72 : 79);
      parts.action.firstElementChild.setAttribute('fill', started ? '#e7ebdf' : yellow);
      parts.tap.setAttribute('opacity', clamp(1 - Math.abs(p-.34)*7));
      parts.tap.setAttribute('r', 6 + 14*clamp((p-.2)*4));
      parts.sharing.setAttribute('opacity', ease((p-.34)*6));
    }
    if (parts.vehicle) {
      const fraction = i === 2 ? p*.86 : .86;
      const point = route.getPointAtLength(length*fraction);
      parts.vehicle.setAttribute('transform', `translate(${point.x} ${98+point.y})`);
      if (parts.stop) parts.stop.textContent = fraction < .45 ? 'Stop B' : 'Stop C';
    }
    if (parts.alert) {
      const slide = ease(p*4);
      parts.alert.setAttribute('transform', `translate(0 ${-28*(1-slide)})`);
      parts.alert.setAttribute('opacity', slide);
    }
    if (parts.scan) {
      parts.scan.setAttribute('transform', `translate(0 ${116+80*clamp(p*1.8)})`);
      parts.scan.setAttribute('opacity', p < .57 ? 1 : 0);
      parts.confirm.setAttribute('opacity', ease((p-.54)*6));
    }
    if (parts.report) {
      const enter = ease(p*3);
      parts.report.setAttribute('transform', `translate(0 ${12*(1-enter)})`);
      parts.report.setAttribute('opacity', enter);
    }
    scrub.value = t;
    const seconds = Math.floor(t/1000);
    counter.textContent = `${timeText(seconds)} / 0:20`;
    scrub.setAttribute('aria-valuetext', `${steps[i][0]}, ${seconds} of 20 seconds`);
    scrub.style.setProperty('--played', (100*t/duration)+'%');
    chips[i].style.setProperty('--step-progress', p);
  }

  let visible = false, hovered = false, focused = false, dragging = false;
  let held = false, interactionPlay = false, frame = 0, last = null;
  function running() {
    return visible && !document.hidden && !reduced.matches && !dragging &&
      !held && (interactionPlay || (!hovered && !focused));
  }
  function advance(now) {
    if (last !== null) t = (t + now-last) % duration;
    last = now;
    draw();
    frame = requestAnimationFrame(advance);
  }
  function sync() {
    const play = running();
    if (play && !frame) frame = requestAnimationFrame(advance);
    if (!play && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      last = null;
    }
    toggle.disabled = reduced.matches;
    toggle.setAttribute('aria-label', play ? 'Pause demo' : 'Play demo');
    toggle.querySelector('path').setAttribute('d', play ? 'M3 2h4v12H3z M10 2h4v12h-4z' : 'M4 2l10 6-10 6z');
  }
  function togglePlay() {
    if (reduced.matches) return;
    held = running();
    interactionPlay = !held;
    sync();
  }
  function seek(value) {
    t = value;
    last = null;
    interactionPlay = false;
    draw();
    sync();
  }
  chips.forEach((chip,i) => chip.addEventListener('click', () => {
    // Land on the action so a paused chip selection shows its outcome.
    const cue = [0, 1600, 2200, 850, 2250, 1150];
    seek(steps[i][1] + cue[i]);
  }));
  toggle.addEventListener('click',togglePlay);
  demo.tabIndex = 0;
  demo.addEventListener('keydown',event => {
    if (event.target !== demo || ![' ','Enter'].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) togglePlay();
  });
  demo.addEventListener('pointerenter',event => {
    if (event.pointerType === 'touch') return;
    hovered = true;
    interactionPlay = false;
    sync();
  });
  demo.addEventListener('pointerleave',() => { hovered = false; sync(); });
  demo.addEventListener('focusin',event => {
    if (!demo.contains(event.relatedTarget)) interactionPlay = false;
    focused = true;
    sync();
  });
  demo.addEventListener('focusout',event => {
    focused = demo.contains(event.relatedTarget);
    if (!focused) interactionPlay = false;
    sync();
  });
  scrub.addEventListener('input',() => seek(Number(scrub.value)));
  scrub.addEventListener('pointerdown',() => {
    dragging = true;
    sync();
  });
  function finishDrag() {
    if (!dragging) return;
    dragging = false;
    sync();
  }
  window.addEventListener('pointerup',finishDrag);
  window.addEventListener('pointercancel',finishDrag);
  window.addEventListener('blur',finishDrag);
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',() => { interactionPlay = false; sync(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(demo);
  }
  draw();
  sync();
  demo.dataset.ready = '';
})();
