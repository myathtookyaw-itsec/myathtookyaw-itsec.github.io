(() => {
  const tour = document.querySelector('.net-tour');
  if (!tour) return;

  const map = tour.querySelector('.net-map');
  const wires = new Map(Array.from(map.querySelectorAll('[data-link]'), path => [
    path.dataset.link, {path, length: path.getTotalLength()}
  ]));
  const devices = [...map.querySelectorAll('[data-device]')];
  const uplinks = [...devices[0].children];
  const packet = map.querySelector('.net-packet');
  const rows = [...tour.querySelectorAll('.net-steps li')];
  const controls = tour.querySelector('.net-controls');
  const toggle = controls.querySelector('.net-toggle');
  const restart = controls.querySelector('.net-restart');
  const track = controls.querySelector('.net-track');
  const panel = tour.querySelector('.net-console');
  const status = panel.querySelector('span');
  const traces = [...panel.querySelectorAll('path')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stepDuration = 4000;
  const routes = [
    ['wan1', 'wan2', 'wan3'], ['wan1', 'wan2', 'wan3'], ['core'],
    ['ap1', 'ap2'], ['recorder', 'camera', 'reader'], ['computer1', 'computer2']
  ];
  const messages = [
    'wan1 up · wan2 up · wan3 up',
    'wan1 down — traffic moved to wan2, wan3',
    'wan1 restored'
  ];
  const buttons = rows.map((row, i) => {
    const heading = row.querySelector('h3');
    const button = document.createElement('button');
    const caption = row.querySelector('p');
    caption.id = 'net-caption-' + (i + 1);
    button.type = 'button';
    button.setAttribute('aria-describedby', caption.id);
    button.append(...heading.childNodes);
    heading.append(button);
    button.addEventListener('click', () => select(i));
    track.append(document.createElement('i'));
    return button;
  });

  // Match each equipment group to the numbered chapter beside the drawing.
  const badgePositions = [[58,54],[232,74],[298,165],[459,77],[477,252],[195,345]];
  const svgNS = 'http://www.w3.org/2000/svg';
  devices.forEach(group => {
    const stepIndex = Number(group.dataset.device);
    const [x, y] = badgePositions[stepIndex];
    const badge = document.createElementNS(svgNS, 'text');
    badge.setAttribute('x', x);
    badge.setAttribute('y', y);
    badge.setAttribute('class', 'net-key');
    badge.textContent = String(stepIndex + 1).padStart(2, '0');
    // Badges share map coordinates, independent of the device's local transform.
    map.insertBefore(badge, packet);
  });
  const badges = [...map.querySelectorAll('.net-key')];

  let step = 0;
  let elapsed = 0;
  let frame = 0;
  let lastFrame = null;
  let playing = true;
  let visible = false;
  let hovering = tour.matches(':hover') && matchMedia('(hover: hover)').matches;
  let focused = tour.contains(document.activeElement);
  let explicitPlay = false;
  let lastPhase = -1;
  let lastSample = -1;

  function select(index) {
    step = index;
    elapsed = 0;
    lastFrame = null;
    rows.forEach((row, i) => {
      row.classList.toggle('net-current', i === step);
      buttons[i].setAttribute('aria-pressed', String(i === step));
      track.children[i].classList.toggle('lit', i === step);
    });
    devices.forEach(group => group.classList.toggle('lit', Number(group.dataset.device) === step));
    badges.forEach((badge, i) => badge.classList.toggle('lit', Number(devices[i].dataset.device) === step));
    wires.forEach(({path}, key) => path.classList.toggle('lit', routes[step].includes(key)));
    lastPhase = lastSample = -1;
    paint();
  }

  // The panel is a sketch of three link states, sampled from the same clock as the packet.
  function failover(progress) {
    const phase = progress < 1/3 ? 0 : progress < 2/3 ? 1 : 2;
    if (phase !== lastPhase) {
      status.textContent = messages[phase];
      traces[0].classList.toggle('outage', phase === 1);
      uplinks[0].classList.toggle('outage', phase === 1);
      wires.get('wan1').path.classList.toggle('outage', phase === 1);
      lastPhase = phase;
    }
    const sample = Math.floor(progress * 48);
    if (sample === lastSample) return;
    lastSample = sample;
    traces.forEach((trace, i) => {
      const y = 3 + i * 10;
      if (i > 0) {
        trace.setAttribute('d', 'M0 ' + y + 'H48');
        return;
      }
      const drop = 48 + 16 - sample;
      const restore = 48 + 32 - sample;
      let d = 'M0 ' + y;
      if (drop <= 48) d += 'H' + drop + 'v5';
      if (restore <= 48) d += 'H' + restore + 'v-5';
      trace.setAttribute('d', d + 'H48');
    });
  }

  function paint() {
    const progress = elapsed / stepDuration;
    failover(step === 0 ? progress : 1);
    packet.setAttribute('visibility', reduced.matches ? 'hidden' : 'visible');
    if (reduced.matches) return;
    const paths = routes[step];
    const position = progress * paths.length;
    const wire = wires.get(paths[Math.floor(position)]);
    const point = wire.path.getPointAtLength(wire.length * (position % 1));
    packet.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')');
  }

  function advance(now) {
    if (lastFrame !== null) elapsed += now - lastFrame;
    lastFrame = now;
    if (elapsed >= stepDuration) select((step + 1) % rows.length);
    else paint();
    frame = requestAnimationFrame(advance);
  }

  function sync() {
    const running = visible && !document.hidden && playing && !reduced.matches &&
      (explicitPlay || (!hovering && !focused));
    if (running && !frame) frame = requestAnimationFrame(advance);
    if (!running && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = null;
    }
    toggle.hidden = reduced.matches;
    const label = playing ? 'Pause network tour' : 'Play network tour';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    toggle.querySelector('path').setAttribute('d', playing ? 'M7 4v12m6 -12v12' : 'M6 4l9 6-9 6z');
    paint();
  }

  toggle.addEventListener('click', () => {
    playing = !playing;
    explicitPlay = playing;
    sync();
  });
  restart.addEventListener('click', () => {
    select(0);
    explicitPlay = playing = true;
    sync();
  });
  tour.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    hovering = true;
    explicitPlay = false;
    sync();
  });
  tour.addEventListener('pointerleave', () => {
    hovering = false;
    if (!focused) explicitPlay = false;
    sync();
  });
  tour.addEventListener('focusin', () => {
    focused = true;
    explicitPlay = false;
    sync();
  });
  tour.addEventListener('focusout', event => {
    focused = tour.contains(event.relatedTarget);
    explicitPlay = false;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(tour);
  }
  select(0);
  tour.classList.add('net-ready');
  controls.hidden = panel.hidden = false;
  restart.title = restart.getAttribute('aria-label');
  sync();
})();
