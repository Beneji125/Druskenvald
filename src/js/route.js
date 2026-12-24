// The party's route (👣): the way the visitor's party travelled across
// Wickermoor Hollow, drawn on the map in the order it happened — the
// places in their STORY_ORDER, joined by a trail of footprints that follows
// the map's roads (see WM_ROADS), with arrows, and a marker at each place with the Chronicle step numbers
// that happened there (the same numbers as in the Chronicle and in each
// place's panel). A marker opens its steps, or a list of them if there are
// several; the latest stop has a lantern, and legs fade with age. Toggled
// by the 👣 button, which only shows on the Wickermoor map once the
// visitor's party has been to two or more places; the choice is remembered.
// For the GM, it follows whichever group the Chronicle's switcher is
// showing. "Walk the journey" (▶) plays the whole route, step by step: see
// the second half of this file.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

const ROUTE_STORAGE_KEY = 'druskenvald_show_route';
const SVG_NS = 'http://www.w3.org/2000/svg';

// The beings drawn around the map's border aren't places anyone travels
// to: meeting one counts as happening wherever the party already was (the
// Harvest Terror while they were in Foxwillow, say).
const WM_BEING_IDS = new Set([...FALLEN_IDS, 'wm_horned_king', 'wm_crooked_queen']);

function routeVisible() {
  return store.get(ROUTE_STORAGE_KEY) === 'true';
}

// [{ place, steps: [n, ...] }]: one entry per stop, in travel order, with
// a place's consecutive beats (and any being met there) folded together.
// A beat that happened somewhere other than the place its text is filed
// under says so with `at`: another place's id, or one of WM_SPOTS (points on
// the map that aren't places of their own, like the Ferry). A stop's `place`
// can be either.
// Only places the group's STORY_ORDER actually lists are used — anything
// unlocked but not yet placed in the story has no known position in it.
function routeStops(group) {
  const listed = new Set(((typeof STORY_ORDER !== 'undefined' && STORY_ORDER[group]) || []).map(b => b.place));
  const stops = [];
  timelineSteps(group).filter(s => listed.has(s.place)).forEach(s => {
    const last = stops[stops.length - 1];
    if (!s.at && WM_BEING_IDS.has(s.place)) { if (last) last.steps.push(s.step); return; }
    const place = s.at || s.place;
    if (last && last.place === place) last.steps.push(s.step);
    else stops.push({ place, steps: [s.step] });
  });
  return stops;
}

// Where on the map a place's marker sits: the middle of its outline, or
// for one that bends around its own middle (the Silverbell River), the
// nearest spot that's properly inside it. A place whose outline was redrawn
// keeps the spot its roads (WM_ROADS) lead to: its `mark` in hotspots.json.
const routePointCache = {};
function routePoint(place) {
  if (WM_SPOTS[place]) return WM_SPOTS[place];
  if (!routePointCache[place]) {
    const hs = WICKERMOOR_HOTSPOTS.find(h => h.id === place);
    if (!hs) return null;
    if (hs.mark) return hs.mark;
    const b = shapeBoundsFromD(hs.d);
    const middle = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    routePointCache[place] = nearestInside(new Path2D(hs.d), b, middle);
  }
  return routePointCache[place];
}

function routeLabel(place) {
  return (WM_SPOTS[place] || WICKERMOOR_HOTSPOTS.find(h => h.id === place)).label;
}

function nearestInside(shape, bounds, from) {
  const ctx = document.createElement('canvas').getContext('2d');
  const margin = 12; // clear of the outline on every side
  if (ctx.isPointInPath(shape, from.x, from.y)) return from;
  const inside = (x, y) => [[0, 0], [margin, 0], [-margin, 0], [0, margin], [0, -margin]]
    .every(([dx, dy]) => ctx.isPointInPath(shape, x + dx, y + dy));
  let best = from, bestDistance = Infinity;
  for (let x = bounds.minX; x <= bounds.maxX; x += 8) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 8) {
      const distance = Math.hypot(x - from.x, y - from.y);
      if (distance < bestDistance && inside(x, y)) { best = { x, y }; bestDistance = distance; }
    }
  }
  return best;
}

// "3, 4, 5, 9" -> "3–5, 9"
function stepRanges(steps) {
  const sorted = [...new Set(steps)].sort((a, b) => a - b);
  const out = [];
  sorted.forEach(n => {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  });
  return out.map(([a, b]) => a === b ? `${a}` : `${a}–${b}`).join(', ');
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

// The overlay, created on first use just beneath the Wickermoor hotspots
// (same viewBox, so it lines up; pointer-events off, so the places stay
// clickable) and above the night-lighting canvases, so it shows at night.
// The markers go in a second one above the hotspots, as they're clickable.
function routeOverlay() {
  const overlay = document.getElementById('route-wickermoor');
  if (overlay) return overlay;
  const hotspotSvg = document.getElementById('hotspots-wickermoor-svg');
  if (!hotspotSvg) return null;
  const layer = attrs => svgEl('svg', {
    class: 'hotspot-svg route-overlay',
    viewBox: hotspotSvg.getAttribute('viewBox'),
    preserveAspectRatio: hotspotSvg.getAttribute('preserveAspectRatio'),
    ...attrs,
  });
  const line = layer({ id: 'route-wickermoor', 'aria-hidden': 'true' });
  hotspotSvg.before(line);
  hotspotSvg.after(layer({ id: 'route-markers-wickermoor' }));
  return line;
}

// ── Roads ─────────────────────────────────────────────────────────
// The ways across the Hollow a leg can take, in map pixels, traced over the
// map's art. It only draws a few roads (Wickermoor to Foxwillow, the bridge
// to Maidenmist, Dawn's Gate up to the monastery, the one to the tower);
// everywhere else these are paths around the woods, fields and water, which
// go the way the parties did in play: to Murkwater Bend and the Drowned
// Crossroads through Foxwillow; to Dawn's Gate over the bridge, along the
// cemetery, through the stream and by the forest road; to the lake and back
// by way of Dawn's Gate, and over it by boat. Each is
// [from, to, points in between]; an end is a place's id or one of WM_SPOTS,
// meaning its marker, or one of WM_JUNCTIONS. The ways to one of WM_SPOTS are
// only for parties that stopped there: others don't take the raft. Nothing here is drawn until a party travels it.
const WM_JUNCTIONS = {
  square:     [1925, 1190], // the village's north side, where its road starts
  tower_fork: [1955, 1156],
  bridge:     [2050, 1218], // the village end of the bridge
  gate:       [2090, 1262], // over the bridge, before the cemetery's gate
  south_bank: [1825, 1562], // between the Silverbell and the Webwoods
  wood_edge:  [1480, 1574], // where the forest road enters the Webwoods
  windmill:   [2342, 826],  // the north end of Foxwillow's fields
  gate_road:  [905, 1500],  // Dawn's Gate, where the monastery road starts
  jetty:      [930, 1045],  // Memory's Rest
  east_shore: [1062, 1062], // Moonsong Lake
  mine_turn:  [1295, 1078], // where the way to Skitterdeep Mine branches off
};
const WM_ROADS = [
  ['wm_village', 'square', [[1880, 1235]]],
  ['square', 'tower_fork', [[1937, 1168]]],
  ['tower_fork', 'wm_foxwillow', [[1995, 1152], [2030, 1138], [2052, 1124], [2077, 1100], [2088, 1065], [2105, 1046], [2145, 1034], [2200, 1022], [2262, 1000]]],
  ['wm_village', 'bridge', [[1900, 1222], [1975, 1210]]],
  ['bridge', 'wm_silverbell', [[2085, 1202], [2130, 1180]]],
  ['bridge', 'gate', [[2076, 1236]]],
  ['gate', 'wm_maidenmist', [[2112, 1290], [2135, 1325], [2140, 1355], [2118, 1400], [2130, 1450]]],
  ['tower_fork', 'wm_rowans_rise', [[1922, 1146], [1926, 1122], [1890, 1090], [1868, 1020]]],
  ['wm_ghostlight_express', 'wm_village', [[1765, 1408], [1822, 1370], [1836, 1320]]],
  ['gate', 'south_bank', [[2052, 1292], [2010, 1338], [1965, 1382], [1922, 1422], [1902, 1470], [1893, 1525], [1878, 1572]]],
  ['south_bank', 'wood_edge', [[1740, 1550], [1640, 1552], [1550, 1576]]],
  ['south_bank', 'forest_camp', []],
  ['forest_camp', 'gate', [[1893, 1525], [1902, 1470], [1922, 1422], [1965, 1382], [2010, 1338], [2052, 1292]]],
  ['wm_village', 'raft', [[1838, 1335], [1856, 1400], [1850, 1460]]],
  ['raft', 'south_bank', []],
  ['wood_edge', 'wm_webwoods', [[1445, 1598]]],
  ['wood_edge', 'wm_dawns_gate', [[1400, 1572], [1320, 1572], [1230, 1560], [1130, 1558], [1040, 1572]]],
  ['wm_dawns_gate', 'gate_road', [[915, 1530]]],
  ['gate_road', 'wm_crimson', [[885, 1492], [840, 1490], [795, 1494], [758, 1503], [747, 1492], [758, 1477], [780, 1460], [783, 1445], [765, 1441], [738, 1448]]],
  ['gate_road', 'wm_moonsong', [[945, 1450], [975, 1370], [955, 1290], [920, 1220], [900, 1160]]],
  ['wm_moonsong', 'jetty', [[925, 1080]]],
  ['jetty', 'wm_memorys_rest', [[890, 1050]]],
  ['east_shore', 'mine_turn', [[1130, 1040], [1215, 1050]]],
  ['mine_turn', 'wm_skitterdeep', [[1325, 1050]]],
  ['mine_turn', 'wm_village', [[1360, 1092], [1430, 1112], [1520, 1150], [1610, 1190], [1720, 1235]]],
  ['east_shore', 'wm_hartsblight', [[1090, 990], [1040, 920], [945, 880], [928, 800], [930, 720]]],
  ['wm_skitterdeep', 'commune', [[1255, 985], [1185, 940]]],
  ['commune', 'wm_hartsblight', [[1045, 900], [945, 880], [928, 800], [930, 720]]],
  ['commune', 'jetty', [[1088, 985], [1062, 1035], [1000, 1050]]],
  ['wm_skitterdeep', 'wm_wytchwood', [[1370, 900], [1410, 790]]],
  ['wm_rowans_rise', 'wm_wytchwood', [[1780, 880], [1690, 800], [1560, 730]]],
  ['wm_moonsong', 'wm_howlers', [[780, 1130], [690, 1090], [620, 1020]]],
  ['wm_foxwillow', 'windmill', [[2297, 972], [2297, 915], [2312, 868]]],
  ['windmill', 'wm_drowned', [[2332, 775], [2318, 720], [2285, 675], [2235, 640]]],
  ['windmill', 'wm_murkwater', [[2290, 792], [2220, 798], [2165, 782], [2115, 750]]],
  ['windmill', 'swamp_road', [[2290, 792]]],
  ['swamp_road', 'wm_murkwater', [[2165, 782], [2115, 750]]],
  ['wm_murkwater', 'ferry', [[2048, 655], [2058, 612], [2095, 580]]],
  ['wm_murkwater', 'wm_drowned', [[2110, 672], [2150, 640]]],
];

// Where those ways are over water (circles: x, y, radius), so there are
// ripples there rather than footprints.
const WM_WATER = [
  [905, 1122, 76],  // the boat over Moonsong Lake
  [995, 1050, 58],  // the boat to Memory's Rest from the commune's side
  [1815, 1522, 24], // the raft over the Silverbell
];

// The shortest way between two places along WM_ROADS, as points; null if
// they aren't joined up.
function roadBetween(from, to) {
  const point = id => {
    if (WM_JUNCTIONS[id]) return { x: WM_JUNCTIONS[id][0], y: WM_JUNCTIONS[id][1] };
    return routePoint(id);
  };
  const best = new Map([[from, { length: 0, points: [point(from)] }]]);
  const done = new Set();
  for (;;) {
    let here = null;
    best.forEach((way, id) => { if (!done.has(id) && (here === null || way.length < best.get(here).length)) here = id; });
    if (here === null) return null;
    if (here === to) return best.get(here).points;
    done.add(here);
    if (WM_SPOTS[here] && here !== from) continue;
    WM_ROADS.forEach(([a, b, via]) => {
      if (a !== here && b !== here) return;
      const next = a === here ? b : a;
      const between = via.map(([x, y]) => ({ x, y }));
      if (b === here) between.reverse();
      const points = [...best.get(here).points, ...between, point(next)];
      const length = points.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0, 0);
      if (!best.has(next) || length < best.get(next).length) best.set(next, { length, points });
    });
  }
}

// A smooth line through every one of the points (a Catmull-Rom spline), as
// points close together.
function smoothThrough(points) {
  const out = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] || p2;
    const pieces = Math.max(1, Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 10));
    for (let n = 1; n <= pieces; n++) {
      const t = n / pieces;
      const at = k => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
      out.push({ x: at('x'), y: at('y') });
    }
  }
  return out;
}

// One leg, from place to place along the roads. It keeps a little to one
// side of the road, so going back the way you came reads as a second line
// beside the first rather than on top of it.
const ROAD_SIDE = 13;
function legGeometry(from, to) {
  const a = routePoint(from), b = routePoint(to);
  const middle = smoothThrough(roadBetween(from, to) || [a, b]);
  const last = middle.length - 1;
  const line = middle.map((p, i) => {
    const before = middle[Math.max(0, i - 1)], after = middle[Math.min(last, i + 1)];
    const len = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const side = ROAD_SIDE * Math.min(1, i / 4, (last - i) / 4); // meeting at the places themselves
    return { x: p.x - (after.y - before.y) / len * side, y: p.y + (after.x - before.x) / len * side };
  });
  // The arrowhead, halfway along.
  const lengths = [0];
  line.forEach((p, i) => { if (i) lengths.push(lengths[i - 1] + Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y)); });
  const half = Math.max(1, lengths.findIndex(l => l >= lengths[last] / 2));
  const p = line[Math.max(0, half - 2)], q = line[Math.min(last, half + 2)];
  return {
    from: a,
    curve: 'L ' + line.slice(1).map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' '),
    prints: footprints(line, lengths, lengths[half]),
    mid: line[half],
    angle: Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI,
  };
}

// The footprints along a leg, left and right in turn, as one path: a sole
// and a heel each. Over water, a ripple instead. `skip` is where along the
// leg the arrowhead goes.
const STRIDE = 30;
function footprints(line, lengths, skip) {
  const ellipse = (x, y, rx, ry, angle) => {
    const ex = Math.cos(angle) * rx, ey = Math.sin(angle) * rx, turn = (angle * 180 / Math.PI).toFixed(0);
    const arc = (dx, dy) => `a ${rx} ${ry} ${turn} 1 0 ${dx.toFixed(1)} ${dy.toFixed(1)}`;
    return `M ${(x - ex).toFixed(1)} ${(y - ey).toFixed(1)} ${arc(2 * ex, 2 * ey)} ${arc(-2 * ex, -2 * ey)} Z`;
  };
  let out = '', i = 1, foot = 1;
  for (let at = STRIDE / 2; at < lengths[lengths.length - 1]; at += STRIDE, foot = -foot) {
    while (lengths[i] < at) i++;
    if (Math.abs(at - skip) < 28) continue;
    const a = line[i - 1], b = line[i];
    const t = (at - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const [fx, fy] = [Math.cos(angle), Math.sin(angle)];
    const spot = (ahead, side) => [x + fx * ahead - fy * side, y + fy * ahead + fx * side];
    if (WM_WATER.some(([wx, wy, r]) => Math.hypot(x - wx, y - wy) < r)) out += ellipse(x, y, 2.5, 8, angle);
    else out += ellipse(...spot(4, 6.5 * foot), 8, 5, angle + 0.12 * foot) + ellipse(...spot(-9, 6 * foot), 4, 3.6, angle);
  }
  return out;
}

// Markers for places close together on the map (Moonsong Lake and
// Memory's Rest, say) would overlap: push any overlapping pair apart until
// none do. The line still runs to each place's true position.
function spreadMarkers(markers) {
  const gap = 24;
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < markers.length; i++) {
      for (let j = i + 1; j < markers.length; j++) {
        const a = markers[i], b = markers[j];
        const ox = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y);
        if (ox <= 0 || oy <= 0) continue;
        // Apart along whichever axis needs less movement.
        if (oy <= ox) { const d = (oy / 2 + 0.5) * (a.y <= b.y ? 1 : -1); a.y -= d; b.y += d; }
        else { const d = (ox / 2 + 0.5) * (a.x <= b.x ? 1 : -1); a.x -= d; b.x += d; }
        moved = true;
      }
    }
    if (!moved) break;
  }
  return markers;
}

// What's drawn at the moment: { group, stops, line, markers, reveal, total,
// lantern }, each stop with `at`, how far along the whole line it is.
let routeDrawn = null;

function drawRoute(overlay, group, allStops, animate) {
  const stops = allStops.filter(s => routePoint(s.place));
  const legs = [];
  for (let i = 1; i < stops.length; i++) legs.push(legGeometry(stops[i - 1].place, stops[i].place));
  const start = p => `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} `;
  const whole = start(routePoint(stops[0].place)) + legs.map(l => l.curve).join(' ');

  // Drawn in once, from the start of the journey to the end: the footprints
  // show through a mask, a line along the whole route whose dash offset is
  // animated.
  const defs = svgEl('defs');
  const mask = svgEl('mask', { id: 'route-reveal', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 3000, height: 1951 });
  const reveal = svgEl('path', { d: whole, class: 'route-reveal' });
  mask.appendChild(reveal);
  defs.appendChild(mask);

  // The latest leg is drawn at full strength, each one before it a little
  // fainter, so where the party has been lately stands out.
  const line = svgEl('g', { mask: 'url(#route-reveal)' });
  let at = 0;
  const travelled = [{ ...stops[0], at }];
  legs.forEach((l, i) => {
    const d = start(l.from) + l.curve;
    const age = legs.length - 1 - i;
    const leg = svgEl('g', { class: 'route-leg', style: `--leg-opacity: ${Math.max(0.4, 1 - age * 0.09).toFixed(2)}` });
    leg.appendChild(svgEl('path', { d: l.prints, class: 'route-prints' }));
    leg.appendChild(svgEl('path', {
      d: 'M -16 -13 L 14 0 L -16 13 Z',
      class: 'route-arrow',
      transform: `translate(${l.mid.x.toFixed(1)} ${l.mid.y.toFixed(1)}) rotate(${l.angle.toFixed(1)})`,
    }));
    line.appendChild(leg);
    at += svgEl('path', { d }).getTotalLength();
    travelled.push({ ...stops[i + 1], at });
  });

  // One marker per place, however many times it was visited.
  const byPlace = new Map();
  stops.forEach(s => byPlace.set(s.place, [...(byPlace.get(s.place) || []), ...s.steps]));
  const latest = stops[stops.length - 1].place;
  const markers = svgEl('g', { class: 'route-markers' });
  const boxes = [...byPlace].map(([place, steps]) => {
    const { x, y } = routePoint(place);
    const label = stepRanges(steps);
    return { x, y, place, steps, label, w: 30 + label.length * 19, h: 48 };
  });
  // The latest stop needs room for the lantern on top of its marker, too.
  const latestBox = boxes.find(m => m.place === latest);
  latestBox.y -= LANTERN_HEIGHT / 2; latestBox.h += LANTERN_HEIGHT;
  const placed = spreadMarkers(boxes);
  latestBox.y += LANTERN_HEIGHT / 2; latestBox.h -= LANTERN_HEIGHT;
  placed.forEach(m => markers.appendChild(routeMarker(m, m.place === latest)));

  const lantern = lanternGlyph();
  markers.appendChild(lantern);

  overlay.replaceChildren(defs, line);
  document.getElementById('route-markers-wickermoor').replaceChildren(markers);
  routeDrawn = { group, stops: travelled, line, markers, reveal, total: reveal.getTotalLength(), lantern, home: { x: latestBox.x, y: latestBox.y - latestBox.h / 2 } };
  placeLantern(routeDrawn.home, LANTERN_RADIUS);

  if (animate && !prefersReducedMotion()) {
    const { total } = routeDrawn;
    showRouteUpTo(0);
    markers.classList.add('route-markers-wait');
    reveal.getBoundingClientRect(); // start from fully hidden
    reveal.style.transition = `stroke-dashoffset ${Math.min(4, 1 + legs.length * 0.18).toFixed(2)}s ease-in-out`;
    showRouteUpTo(total);
    requestAnimationFrame(() => markers.classList.remove('route-markers-wait'));
  }
}

// Shows the line only as far as `at`, a distance along it.
function showRouteUpTo(at) {
  const { reveal, total } = routeDrawn;
  reveal.style.strokeDasharray = `${total}`;
  reveal.style.strokeDashoffset = `${total - at}`;
}

function routeMarker({ x, y, w, h, place, steps, label }, isLatest) {
  const name = isLatest ? `${routeLabel(place)} (the party's latest stop)` : routeLabel(place);
  const g = svgEl('g', {
    class: 'route-marker', transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`,
    tabindex: 0, role: 'button', 'data-place': place, 'data-steps': steps.join(','),
    'aria-label': `${name}, ${steps.length > 1 ? 'steps' : 'step'} ${label}`,
  });
  // A bigger area to tap than what's drawn, up to halfway to the next marker.
  g.appendChild(svgEl('rect', { class: 'route-marker-hit', x: -w / 2 - 12, y: -h / 2 - 12, width: w + 24, height: h + 24 }));
  g.appendChild(svgEl('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: h / 2 }));
  const text = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' });
  text.textContent = label;
  g.appendChild(text);

  g.addEventListener('mousemove', e => showTooltip(name, e.clientX, e.clientY));
  g.addEventListener('mouseleave', hideTooltip);
  g.addEventListener('focus', () => { if (g.matches(':focus-visible')) showTooltipForPath(g, name); });
  g.addEventListener('blur', hideTooltip);
  g.addEventListener('click', () => { if (!justPanned) openRouteMarker(g); });
  g.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    openRouteMarker(g);
  });
  return g;
}

// ── A marker's steps ──────────────────────────────────────────────
let routeStepsMarker = null; // the marker whose list is open

function openRouteMarker(marker) {
  hideTooltip();
  const steps = marker.dataset.steps.split(',').map(Number);
  if (steps.length === 1) { openRouteStep(steps[0]); return; }

  const all = timelineSteps(routeDrawn.group);
  const box = document.getElementById('route-steps');
  box.innerHTML = `<div class="panel-section-title">${escHtml(routeLabel(marker.dataset.place))}</div><ul class="met-list">` +
    steps.map(n => {
      const s = all[n - 1];
      return `<li><button class="met-link" data-action="openRouteStep" data-step="${n}">
        <span class="chronicle-step">${n}</span>
        <span>${escHtml(s.beat || routeLabel(s.place))}${s.date ? `<span class="met-place">${escHtml(s.date)}</span>` : ''}</span>
      </button></li>`;
    }).join('') + `</ul>`;
  box.classList.add('open');
  box.scrollTop = 0;
  routeStepsMarker = marker;

  // Below the marker, or above it if there's more room there.
  const m = marker.getBoundingClientRect();
  const gap = 6, edge = 10;
  const { offsetWidth: w, offsetHeight: h } = box;
  const below = m.bottom + gap + h <= window.innerHeight - edge || m.top < window.innerHeight - m.bottom;
  box.style.left = `${clampNum(m.left + m.width / 2 - w / 2, edge, window.innerWidth - w - edge)}px`;
  box.style.top = `${clampNum(below ? m.bottom + gap : m.top - gap - h, edge, window.innerHeight - h - edge)}px`;
  box.querySelector('button').focus({ preventScroll: true });
}

function closeRouteSteps({ returnFocus = false } = {}) {
  if (!routeStepsMarker) return;
  document.getElementById('route-steps').classList.remove('open');
  if (returnFocus) routeStepsMarker.focus({ preventScroll: true });
  routeStepsMarker = null;
}

// The list stays put on screen, so it can't stay open while the map moves
// under it. (A press outside it closes it too: see js/main.js.)
document.getElementById('map-wrapper')?.addEventListener('wheel', () => closeRouteSteps(), { passive: true });
window.addEventListener('resize', () => closeRouteSteps());

// Opens one step's part of the story: the place's panel at that passage,
// or for the GM, whose panels show the general text, the group's Chronicle.
function openRouteStep(n) {
  const step = routeDrawn && timelineSteps(routeDrawn.group)[n - 1];
  if (!step) return;
  closeRouteSteps({ returnFocus: true }); // so closing the panel comes back to the marker
  if (isAdminUnlocked()) {
    openCodex('chronicle');
    requestAnimationFrame(() => document.getElementById(`chronicle-step-${n}`)?.scrollIntoView({ block: 'start' }));
  } else {
    openChronicleEntry(step.place, step.beat);
  }
}

// Brings the button and the drawing in line with who the visitor is, the
// map showing, and the remembered on/off choice. `animate` draws the line
// in (when it's just been switched on).
function refreshRoute({ animate = false } = {}) {
  const btn = document.getElementById('route-btn');
  const overlay = routeOverlay();
  if (!btn || !overlay) return;
  const group = typeof chronicleGroup === 'function' ? chronicleGroup() : getRecognizedGroup();
  const stops = group ? routeStops(group) : [];
  const available = getActiveMapKey() === 'wickermoor' && stops.length >= 2;
  const on = available && routeVisible();

  btn.hidden = !available;
  document.getElementById('walk-btn').hidden = !on;
  document.getElementById('route-divider').hidden = !available;
  btn.classList.toggle('active', on);
  btn.setAttribute('aria-pressed', String(on));
  const title = on ? "Hide your party's route" : "Show your party's route";
  btn.title = title;
  btn.setAttribute('aria-label', title);

  const markers = document.getElementById('route-markers-wickermoor');
  overlay.classList.toggle('shown', on);
  markers.classList.toggle('shown', on);
  const key = on ? `${group}|${stops.map(s => s.place + ':' + s.steps.join('.')).join('>')}` : '';
  if (on && overlay.dataset.key === key && !animate) return;
  stopWalk();
  closeRouteSteps();
  overlay.dataset.key = key;
  if (on) { drawRoute(overlay, group, stops, animate); return; }
  overlay.replaceChildren();
  markers.replaceChildren();
  routeDrawn = null;
  placeLantern(null);
}

function toggleRoute() {
  const on = !routeVisible();
  store.set(ROUTE_STORAGE_KEY, String(on));
  refreshRoute({ animate: on });
}

// ── The lantern ───────────────────────────────────────────────────
// Stands at the party's latest stop, or travels during a walk. Its glow is
// one of the map's own lights (js/lighting.js), so it flickers and lights
// up the night map like the rest.
const LANTERN_HEIGHT = 74;
const LANTERN_RADIUS = 60;
const WALK_LANTERN_RADIUS = 130;
let lanternLight = null;

// Drawn with the spot it stands on at 0,0.
function lanternGlyph() {
  const g = svgEl('g', { class: 'route-lantern', 'pointer-events': 'none', 'aria-hidden': 'true' });
  [
    ['circle', { cx: 0, cy: -34, r: 52, class: 'route-lantern-glow' }],
    ['path', { d: 'M -13 -58 A 13 15 0 0 1 13 -58', class: 'route-lantern-frame', 'fill-opacity': 0 }],
    ['path', { d: 'M -20 -4 L -20 -12 L -16 -12 L -16 -46 L -20 -46 L -8 -60 L 8 -60 L 20 -46 L 16 -46 L 16 -12 L 20 -12 L 20 -4 Z', class: 'route-lantern-frame' }],
    ['rect', { x: -11, y: -44, width: 22, height: 31, class: 'route-lantern-glass' }],
    ['path', { d: 'M 0 -40 C 9 -28 7 -16 0 -16 C -7 -16 -9 -28 0 -40 Z', class: 'route-lantern-flame' }],
  ].forEach(([tag, attrs]) => g.appendChild(svgEl(tag, attrs)));
  return g;
}

// Moves the lantern and its light to a point on the map; null puts it out.
function placeLantern(point, radius) {
  const lights = MAP_LAYERS.wickermoor.lights;
  if (lanternLight && (!point || lanternLight.r !== radius)) {
    lights.splice(lights.indexOf(lanternLight), 1);
    lanternLight = null;
  }
  if (!point) return;
  if (!lanternLight) {
    lanternLight = movableLight({ r: radius, color: '#ffb347' });
    lights.push(lanternLight);
  }
  lanternLight.x = point.x;
  lanternLight.y = point.y - 30; // the flame, not the foot
  routeDrawn.lantern.setAttribute('transform', `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
}

// ── Walk the journey (▶) ──────────────────────────────────────────
// The lantern travels the line from the first step to the last, the line
// appearing behind it and the map following, stopping at each step with its
// title in the bar below. It waits while a panel or the Codex is open, and
// stops following if the visitor moves the map.
const WALK_ZOOM = 2;
const WALK_PAUSE = 2.6;   // seconds at each step
const WALK_SPEED = 420;   // map pixels a second, within these limits:
const WALK_LEG_SECONDS = [1, 4];

// { steps: [{ step, title, place, date, at }], at: index in steps, from, to,
//   along, moved, legTime, waited, playing, view, last } while walking.
let walk = null;

function startWalk() {
  if (!routeDrawn || walk) return;
  closeRouteSteps();
  // Places don't light up or open while the map moves under the pointer
  // (see .walking in styles.css); the markers still open.
  armedHotspot = null;
  hideTooltip();
  hideProvinceReveal('wickermoor');
  const all = timelineSteps(routeDrawn.group);
  const steps = routeDrawn.stops.flatMap(stop => stop.steps.map(n => ({
    step: n, at: stop.at, place: routeLabel(stop.place), date: all[n - 1].date,
    title: all[n - 1].beat || routeLabel(all[n - 1].place),
  })));
  walk = { steps, at: 0, along: 0, playing: !prefersReducedMotion(), last: performance.now() };
  document.getElementById('route-walk').hidden = false;
  document.getElementById('map-wrapper').classList.add('walking');
  routeDrawn.line.classList.add('route-walking');
  routeDrawn.reveal.style.transition = 'none';
  walkTo(0);
  document.getElementById('walk-play').focus({ preventScroll: true });
  requestAnimationFrame(walkFrame);
}

// Sets off for a step; going back jumps straight there.
function walkTo(index) {
  if (!walk || index < 0 || index >= walk.steps.length) return;
  const step = walk.steps[index];
  const onward = index > walk.at && !prefersReducedMotion();
  walk.at = index;
  walk.from = onward ? walk.along : step.at;
  walk.to = step.at;
  walk.moved = 0;
  walk.legTime = walk.to === walk.from ? 0 : clampNum((walk.to - walk.from) / WALK_SPEED, ...WALK_LEG_SECONDS);
  walk.waited = 0;
  walk.view = { ...zoomState.wickermoor }; // follow (again) from here
  drawWalk(walk.from);
  updateWalkBar();
}

function toggleWalk() {
  if (!walk) return;
  walk.playing = !walk.playing;
  walk.view = { ...zoomState.wickermoor };
  updateWalkBar();
}

function readWalkStep() {
  if (walk) openRouteStep(walk.steps[walk.at].step);
}

function updateWalkBar() {
  const { step, title, place, date } = walk.steps[walk.at];
  const under = [title === place ? '' : place, date].filter(Boolean).join(' · ');
  document.getElementById('walk-step').innerHTML = `<span class="chronicle-step">${step}</span>
    <span>${escHtml(title)}${under ? `<span class="met-place">${escHtml(under)}</span>` : ''}</span>`;
  const play = document.getElementById('walk-play');
  play.textContent = walk.playing ? '❚❚' : '▶';
  play.title = walk.playing ? 'Pause' : 'Walk on';
  play.setAttribute('aria-label', play.title);
  document.getElementById('walk-back').disabled = walk.at === 0;
  document.getElementById('walk-on').disabled = walk.at === walk.steps.length - 1;
}

// The lantern, the line behind it and the markers, `along` the route.
function drawWalk(along) {
  walk.along = along;
  showRouteUpTo(along);
  placeLantern(routeDrawn.reveal.getPointAtLength(along), WALK_LANTERN_RADIUS);
  // (The mask is wide enough to show bits of later legs running close by.)
  [...routeDrawn.line.children].forEach((leg, i) => leg.classList.toggle('ahead', routeDrawn.stops[i].at >= along));
  const reached = new Set(routeDrawn.stops.filter(s => s.at <= along + 1).map(s => s.place));
  routeDrawn.markers.querySelectorAll('.route-marker').forEach(m => m.classList.toggle('ahead', !reached.has(m.dataset.place)));
}

function walkFrame(now) {
  if (!walk) return;
  requestAnimationFrame(walkFrame);
  const seconds = Math.min(0.1, (now - walk.last) / 1000);
  walk.last = now;
  if (document.hidden || document.getElementById('map-wrapper').inert) return;

  if (walk.moved < walk.legTime) {
    walk.moved += seconds;
    const t = clamp01(walk.moved / walk.legTime);
    drawWalk(walk.from + (walk.to - walk.from) * t * t * (3 - 2 * t));
  } else if (walk.playing) {
    walk.waited += seconds;
    if (walk.waited >= WALK_PAUSE) {
      if (walk.at === walk.steps.length - 1) { stopWalk(); return; }
      walkTo(walk.at + 1);
    }
  }
  followLantern(seconds);
}

// Eases the map towards the lantern, unless the visitor has moved it since.
// The lantern is kept in the middle of what the bar leaves uncovered, so
// the map may be pulled up further than usual to clear the bar.
function followLantern(seconds) {
  const state = zoomState.wickermoor;
  if (!walk.view) return;
  if (['scale', 'tx', 'ty'].some(k => state[k] !== walk.view[k])) { walk.view = null; return; }
  const b = mapFitBox('wickermoor');
  const { CW, CH } = MAP_LAYERS.wickermoor;
  const p = routeDrawn.reveal.getPointAtLength(walk.along);
  const target = Math.max(WALK_ZOOM, homeScale('wickermoor'));
  const ease = prefersReducedMotion() ? 1 : 1 - Math.exp(-2.5 * seconds);
  state.scale += (target - state.scale) * ease;
  const tx = b.W / 2 - (b.offX + p.x / CW * b.mw) * state.scale;
  const bar = document.getElementById('route-walk');
  const ty = bar.offsetTop / 2 - (b.offY + p.y / CH * b.mh) * state.scale;
  state.tx += (tx - state.tx) * ease;
  state.ty += (ty - state.ty) * ease;
  state.atHome = false;
  state.tx = clampAxis(state.tx, state.scale, b.W, b.mw, b.offX);
  state.ty = clampAxis(state.ty, state.scale, bar.offsetTop, b.mh, b.offY);
  applyZoomTransform('wickermoor');
  walk.view = { ...state };
}

// Back to the whole route, and the whole map unless the visitor has moved it.
function stopWalk() {
  if (!walk) return;
  const following = !!walk.view;
  walk = null;
  document.getElementById('route-walk').hidden = true;
  document.getElementById('map-wrapper').classList.remove('walking');
  routeDrawn.line.classList.remove('route-walking');
  [routeDrawn.line, routeDrawn.markers].forEach(g => g.querySelectorAll('.ahead').forEach(el => el.classList.remove('ahead')));
  showRouteUpTo(routeDrawn.total);
  placeLantern(routeDrawn.home, LANTERN_RADIUS);
  if (following) resetZoomState('wickermoor');
  document.getElementById('walk-btn').focus({ preventScroll: true });
}
