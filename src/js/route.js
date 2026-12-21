// The party's route (👣): the way the visitor's party travelled across
// Wickermoor Hollow, drawn on the map in the order it happened — the
// places in their STORY_ORDER, joined by a dashed, hand-drawn-looking line
// with arrows, and a marker at each place with the Chronicle step numbers
// that happened there (the same numbers as in the Chronicle and in each
// place's panel). Toggled by the 👣 button, which only shows on the
// Wickermoor map once the visitor's party has been to two or more places;
// the choice is remembered. For the GM, it follows whichever group the
// Chronicle's switcher is showing.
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
// Only places the group's STORY_ORDER actually lists are used — anything
// unlocked but not yet placed in the story has no known position in it.
function routeStops(group) {
  const listed = new Set(((typeof STORY_ORDER !== 'undefined' && STORY_ORDER[group]) || []).map(b => b.place));
  const stops = [];
  timelineSteps(group).filter(s => listed.has(s.place)).forEach(s => {
    const last = stops[stops.length - 1];
    if (WM_BEING_IDS.has(s.place)) { if (last) last.steps.push(s.step); return; }
    if (last && last.place === s.place) last.steps.push(s.step);
    else stops.push({ place: s.place, steps: [s.step] });
  });
  return stops;
}

// Where on the map a place's marker sits: the middle of its outline.
const routePointCache = {};
function routePoint(place) {
  if (!routePointCache[place]) {
    const hs = WICKERMOOR_HOTSPOTS.find(h => h.id === place);
    if (!hs) return null;
    const b = shapeBoundsFromD(hs.d);
    routePointCache[place] = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  }
  return routePointCache[place];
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
function routeOverlay() {
  let overlay = document.getElementById('route-wickermoor');
  if (overlay) return overlay;
  const hotspotSvg = document.getElementById('hotspots-wickermoor-svg');
  if (!hotspotSvg) return null;
  overlay = svgEl('svg', {
    id: 'route-wickermoor',
    class: 'hotspot-svg route-overlay',
    viewBox: hotspotSvg.getAttribute('viewBox'),
    preserveAspectRatio: hotspotSvg.getAttribute('preserveAspectRatio'),
    'aria-hidden': 'true',
  });
  hotspotSvg.before(overlay);
  return overlay;
}

// Each leg is a gentle curve, bowed to the left of the direction of travel —
// so going back the way you came bows the other way, and a there-and-back
// trip reads as two lines instead of one.
function legGeometry(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(0.2 * len, 160);
  const c = { x: (a.x + b.x) / 2 - (dy / len) * bow, y: (a.y + b.y) / 2 + (dx / len) * bow };
  // The curve's midpoint and its direction there, for the arrowhead.
  const mid = { x: 0.25 * a.x + 0.5 * c.x + 0.25 * b.x, y: 0.25 * a.y + 0.5 * c.y + 0.25 * b.y };
  return { curve: `Q ${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`, mid, angle: Math.atan2(dy, dx) * 180 / Math.PI };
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

function drawRoute(overlay, stops, animate) {
  const points = stops.map(s => routePoint(s.place)).filter(Boolean);
  const legs = [];
  for (let i = 1; i < points.length; i++) legs.push(legGeometry(points[i - 1], points[i]));
  // One continuous path (each leg starts where the last ended), so the
  // draw-in below runs from the first step to the last rather than every
  // leg at once.
  const whole = points.length ? `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} ` + legs.map(l => l.curve).join(' ') : '';

  // Drawn in once, from the start of the journey to the end: a solid copy
  // of the line in a mask, its dash offset animated (the visible line is
  // itself dashed, so it can't animate its own dashes).
  const defs = svgEl('defs');
  const mask = svgEl('mask', { id: 'route-reveal', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 3000, height: 1951 });
  const reveal = svgEl('path', { d: whole, class: 'route-reveal' });
  mask.appendChild(reveal);
  defs.appendChild(mask);

  const line = svgEl('g', { mask: 'url(#route-reveal)' });
  line.appendChild(svgEl('path', { d: whole, class: 'route-halo' }));
  line.appendChild(svgEl('path', { d: whole, class: 'route-line' }));
  legs.forEach(l => line.appendChild(svgEl('path', {
    d: 'M -16 -13 L 14 0 L -16 13 Z',
    class: 'route-arrow',
    transform: `translate(${l.mid.x.toFixed(1)} ${l.mid.y.toFixed(1)}) rotate(${l.angle.toFixed(1)})`,
  })));

  // One marker per place, however many times it was visited.
  const byPlace = new Map();
  stops.forEach(s => byPlace.set(s.place, [...(byPlace.get(s.place) || []), ...s.steps]));
  const markers = svgEl('g', { class: 'route-markers' });
  const placed = spreadMarkers([...byPlace].filter(([place]) => routePoint(place)).map(([place, steps]) => {
    const label = stepRanges(steps);
    return { ...routePoint(place), label, w: 30 + label.length * 19, h: 48 };
  }));
  placed.forEach(({ x, y, label, w, h }) => {
    const g = svgEl('g', { class: 'route-marker', transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
    g.appendChild(svgEl('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: h / 2 }));
    const text = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' });
    text.textContent = label;
    g.appendChild(text);
    markers.appendChild(g);
  });

  overlay.replaceChildren(defs, line, markers);

  const total = reveal.getTotalLength ? reveal.getTotalLength() : 0;
  if (animate && total && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    reveal.style.strokeDasharray = `${total}`;
    reveal.style.strokeDashoffset = `${total}`;
    markers.classList.add('route-markers-wait');
    reveal.getBoundingClientRect(); // start from fully hidden
    reveal.style.transition = `stroke-dashoffset ${Math.min(4, 1 + legs.length * 0.18).toFixed(2)}s ease-in-out`;
    reveal.style.strokeDashoffset = '0';
    requestAnimationFrame(() => markers.classList.remove('route-markers-wait'));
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
  document.getElementById('route-divider').hidden = !available;
  btn.classList.toggle('active', on);
  btn.setAttribute('aria-pressed', String(on));
  const title = on ? "Hide your party's route" : "Show your party's route";
  btn.title = title;
  btn.setAttribute('aria-label', title);

  overlay.classList.toggle('shown', on);
  const key = on ? `${group}|${stops.map(s => s.place + ':' + s.steps.join('.')).join('>')}` : '';
  if (!on) { overlay.replaceChildren(); overlay.dataset.key = ''; return; }
  if (overlay.dataset.key === key && !animate) return;
  overlay.dataset.key = key;
  drawRoute(overlay, stops, animate);
}

function toggleRoute() {
  const on = !routeVisible();
  store.set(ROUTE_STORAGE_KEY, String(on));
  refreshRoute({ animate: on });
}
