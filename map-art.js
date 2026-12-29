const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attributes = {}) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

const icons = {
  note: 'M11 5v9a3 3 0 1 1-2-2.83V5.8a1 1 0 0 1 .8-.98l6-1.2A1 1 0 0 1 17 4.6v2.55a1 1 0 0 1-.8.98L11 9.17',
  speaker: 'M3 8h3l4-3v10l-4-3H3z M13 7a4 4 0 0 1 0 6 M15 5a7 7 0 0 1 0 10',
  graph: 'M3 3v14h14 M5.5 13l3-4 3 2 4.5-5',
  scale: 'M2.5 10h15 M4 8v4 M7 7v6 M10 5v10 M13 7v6 M16 8v4',
  individual: 'M2.5 3.5v13h15 M5 13h3.5V9h4V6H17',
  fluid: 'M2 11c2.6 0 2.4-5.5 5-5.5S9.1 14 12 14s3-5.5 6-5.5',
  check: 'M4.6 10.1l3.3 3.4 7.5-7.3',
  pause: 'M6.5 4.5v11 M13.5 4.5v11',
  play: 'M6 4.5v11l9-5.5z',
  bell: 'M5 8a5 5 0 0 1 10 0v3l2 3H3l2-3z M8 16a2 2 0 0 0 4 0',
  cake: 'M3 10h14v6H3z M5 10V7h10v3 M7 3v2 M10 2v3 M13 3v2 M2 17h16',
  lock: 'M5 9h10v8H5z M7 9V7a3 3 0 0 1 6 0v2',
  map: 'M2.5 5l5-2 5 2 5-2v12l-5 2-5-2-5 2z M7.5 3v12 M12.5 5v12',
  chevron: 'M5 8l5 5 5-5',
};

export function icon(name, size = 19) {
  const node = svg('svg', { viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true' });
  const filled = name === 'note' || name === 'play';
  node.append(svg('path', { d: icons[name], fill: filled ? 'currentColor' : 'none',
    stroke: filled ? 'none' : 'currentColor', 'stroke-width': 1.65, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return node;
}

function trackY(x, width, row, height) {
  const fraction = x / width;
  return height / 2 + Math.sin(fraction * 2 * Math.PI + (row % 2 ? 1.15 : -0.5)) * 10 + (fraction - .5) * 8;
}

export function paintRoute(route, rows, color) {
  const width = route.clientWidth;
  if (!width) return;
  const canvas = svg('svg', { class: 'route-art', viewBox: '0 0 ' + width + ' ' + route.clientHeight, 'aria-hidden': 'true' });
  const staffPath = (row, from, to, top, offset = 0) => {
    const points = Array.from({ length: 33 }, (_, i) => {
      const x = from + (to - from) * i / 32;
      return x.toFixed(2) + ' ' + (top + row.y(x) + offset).toFixed(2);
    });
    return 'M' + points.join(' L');
  };
  let previous;
  rows.forEach((row, i) => {
    const height = row.el.clientHeight;
    const top = row.el.offsetTop;
    row.y = x => row.count > 3 ? height / 2 : trackY(x, width, i, height);
    if (row.count <= 3) {
      for (let staff = -2; staff <= 2; staff++) {
        canvas.append(svg('path', { d: staffPath(row, 0, width, top, staff * 6), fill: 'none',
          stroke: color, opacity: staff === 0 ? '.25' : '.13', 'stroke-width': staff === 0 ? 1.2 : .85 }));
      }
      if (i === 0) {
        const clef = svg('text', { x: 2, y: top + row.y(8) + 10, fill: color, opacity: '.30', 'font-size': 28 });
        clef.textContent = '𝄞';
        canvas.append(clef);
      }
    }
    const items = [...row.el.children];
    items.forEach((item, slot) => {
      const size = item.offsetWidth;
      const edge = Math.min(width / 2, Math.max([0, 38, 48, 57][row.count] ?? width / 2, size / 2 + 5));
      const reversed = i % 2 === 1;
      const fraction = items.length > 1 ? slot / (items.length - 1) : 0;
      const x = row.count > 3 ? width / 2 : items.length === 1
        ? Math.min(width - edge, Math.max(edge, width * (reversed ? .69 : .30)))
        : edge + (width - edge * 2) * (reversed ? 1 - fraction : fraction);
      const y = top + row.y(x);
      item.style.left = x + 'px';
      item.style.top = y + 'px';
      const lit = !item.querySelector('button').disabled;
      if (previous) {
        const direction = previous.x > width / 2 ? 1 : -1;
        const bend = Math.max(4, Math.min(width - 4, previous.x + direction * 34));
        const arrive = Math.max(4, Math.min(width - 4, x + direction * 22));
        const half = (y - previous.y) * .56;
        const d = slot ? staffPath(row, previous.x, x, top) :
          ['M',previous.x,previous.y,'C',bend,previous.y+half,arrive,y-half,x,y].join(' ');
        canvas.append(svg('path', { d, fill: 'none', stroke: color, opacity: lit ? '.63' : '.23',
          'stroke-width': lit ? 2 : 1.2, 'stroke-dasharray': slot ? '' : '2 5', 'stroke-linecap': 'round' }));
        if (slot && lit) {
          const center = (previous.x + x) / 2;
          canvas.append(svg('circle', { cx: center, cy: top + row.y(center), r: 2.4, fill: '#fff2bf', opacity: '.92' }));
        }
      }
      previous = { x, y };
    });
  });
  route.querySelector('.route-art')?.remove();
  route.prepend(canvas);
}
