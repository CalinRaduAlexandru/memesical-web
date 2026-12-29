const svg = 'http://www.w3.org/2000/svg';
function element(tag, attributes) {
  const node = document.createElementNS(svg, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

export function pitchGraph(container, mode, samples, startTime, duration, accent, centered) {
  const y = cents => 87 - Math.max(-100, Math.min(100, cents)) * 0.73;
  const chart = element('svg', { viewBox: '0 0 640 174', preserveAspectRatio: 'none', 'aria-hidden': true });
  chart.append(element('rect', { x: 65, y: y(40), width: 553, height: y(-40) - y(40), fill: accent, opacity: centered ? .27 : .14 }));
  for (const cents of [80, 40, 0, -40, -80]) {
    const lineY = y(cents);
    chart.append(element('line', { x1: 65, y1: lineY, x2: 618, y2: lineY, stroke: cents === 0 ? accent : '#50617d', opacity: .8 }));
    const label = element('text', { x: 52, y: lineY + 4, 'text-anchor': 'end', fill: '#b8c5dd', 'font-size': 12 });
    label.textContent = (cents > 0 ? '+' : '') + cents + '¢';
    chart.append(label);
  }
  let path = '', priorY = null;
  let tip = null;
  for (const { time, value } of samples) {
    const x = 65 + (time - startTime) / duration * 553;
    if (value === null) {
      priorY = null;
      continue;
    }
    const pointY = y(value);
    if (priorY === null) path += 'M ' + x + ' ' + pointY + ' h .1 ';
    else if (mode === 'individual') path += 'H ' + x + ' V ' + pointY + ' ';
    else path += 'L ' + x + ' ' + pointY + ' ';
    priorY = pointY;
    tip = [x, pointY];
  }
  const ink = centered ? '#ffdc68' : accent;
  chart.append(element('path', { d: path, fill: 'none', stroke: ink, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  if (tip) chart.append(element('circle', { cx: tip[0], cy: tip[1], r: 4, fill: ink }));
  container.replaceChildren(chart);
}
