const svg = 'http://www.w3.org/2000/svg';
function element(tag, attributes) {
  const node = document.createElementNS(svg, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

const charts = new WeakMap();
const ticks = [80, 40, 0, -40, -80];

function createChart(container) {
  const chart = element('svg', { 'aria-hidden': 'true', 'class': 'pitch-canvas' });
  const band = element('rect', { class: 'pitch-band', rx: 5 });
  const grid = ticks.map(cents => element('line', { class: cents === 0 ? 'pitch-axis' : 'pitch-grid' }));
  const timeGrid = [0.25, 0.5, 0.75].map(() => element('line', { class: 'pitch-time-grid' }));
  const trail = element('path', { class: 'pitch-trail' });
  const halo = element('path', { class: 'pitch-trail-halo' });
  const cursorHalo = element('circle', { class: 'pitch-cursor-halo', r: 8 });
  const cursor = element('circle', { class: 'pitch-cursor', r: 3.5 });
  chart.append(band, ...timeGrid, ...grid, halo, trail, cursorHalo, cursor);
  const labels = ticks.map(cents => {
    const label = document.createElement('span');
    label.className = 'pitch-tick' + (cents === 0 ? ' pitch-zero' : '');
    label.textContent = (cents > 0 ? '+' : cents < 0 ? '−' : '') + Math.abs(cents) + '¢';
    label.setAttribute('aria-hidden', 'true');
    return label;
  });
  container.replaceChildren(chart, ...labels);
  const state = { chart, band, grid, timeGrid, trail, halo, cursorHalo, cursor, labels };
  new ResizeObserver(() => drawChart(container, state)).observe(container);
  return state;
}

function position(node, attributes) {
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
}

function drawChart(container, state) {
  const { mode, samples, startTime, duration } = state;
  const width = container.clientWidth;
  const height = container.clientHeight;
  if (!width || !height || !samples) return;
  const compact = width < 470;
  const left = compact ? 46 : 67;
  const right = width - (compact ? 12 : 22);
  const pad = Math.min(20, height * .095);
  const travel = right - left;
  const y = cents => height / 2 - Math.max(-100, Math.min(100, cents)) * (height / 2 - pad) / 100;

  if (state.width !== width || state.height !== height) {
    state.width = width;
    state.height = height;
    state.chart.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    position(state.band, { x: left, y: y(40), width: travel, height: y(-40) - y(40) });
    ticks.forEach((cents, index) => {
      const row = y(cents);
      position(state.grid[index], { x1: left, y1: row, x2: right, y2: row });
      state.labels[index].style.top = row + 'px';
      state.labels[index].style.right = width - left + (compact ? 8 : 13) + 'px';
    });
    state.timeGrid.forEach((line, i) => {
      const x = left + travel * (i + 1) / 4;
      position(line, { x1: x, y1: y(80), x2: x, y2: y(-80) });
    });
  }

  let path = '', priorY = null, tip;
  for (const { time, value } of samples) {
    if (value === null) { priorY = null; continue; }
    const x = left + Math.max(0, Math.min(1, (time - startTime) / duration)) * travel;
    const pointY = y(value);
    if (priorY === null) path += 'M ' + x + ' ' + pointY + ' h .1 ';
    else if (mode === 'individual') path += 'H ' + x + ' V ' + pointY + ' ';
    else path += 'L ' + x + ' ' + pointY + ' ';
    priorY = pointY;
    tip = [x, pointY];
  }
  state.trail.setAttribute('d', path);
  state.halo.setAttribute('d', path);
  for (const dot of [state.cursor, state.cursorHalo]) {
    dot.classList.toggle('pitch-invisible', !tip);
    if (tip) position(dot, { cx: tip[0], cy: tip[1] });
  }
}

export function pitchGraph(container, mode, samples, startTime, duration, accent, centered) {
  let state = charts.get(container);
  if (!state) {
    state = createChart(container);
    charts.set(container, state);
  }
  if (state.accent !== accent) container.style.setProperty('--pitch-accent', accent);
  if (state.centered !== centered) container.classList.toggle('pitch-centered', centered);
  Object.assign(state, { mode, samples, startTime, duration, accent, centered });
  drawChart(container, state);
}

// Timing and hysteresis from GuidedPitchRails in the native app.
export function createPitchRails() {
  let value, candidate, candidateSince, quietSince, lastTime;
  function reset() {
    value = candidate = candidateSince = quietSince = lastTime = undefined;
  }
  return {
    reset,
    update(cents, now) {
      if (lastTime !== undefined && now - lastTime > 320) reset();
      lastTime = now;
      if (cents === null || !Number.isFinite(cents)) {
        quietSince ??= now;
        candidate = candidateSince = undefined;
        if (now - quietSince >= 180) value = undefined;
        return value ?? null;
      }
      quietSince = undefined;
      const next = Math.abs(cents) <= 11 ? 0 : Math.sign(cents) * Math.round(Math.abs(cents) / 10) * 10;
      if (value === undefined || next === 0) {
        value = next;
        candidate = candidateSince = undefined;
      } else if (next === value || Math.abs(cents - value) <= (value === 0 ? 14 : 8)) {
        candidate = candidateSince = undefined;
      } else if (candidate === undefined || Math.abs(candidate - next) > 10) {
        candidate = next;
        candidateSince = now;
      } else if (now - candidateSince >= (value === 0 ? 300 : 200)) {
        value = next;
        candidate = candidateSince = undefined;
      }
      return value;
    },
  };
}
