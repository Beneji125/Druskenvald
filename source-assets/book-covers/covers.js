// Draws the covers of the books in the antique bookstore (docs/books/<id>/cover.webp).
//
//   cd source-assets/book-covers
//   npm install --no-save playwright sharp @fontsource/{special-elite,rye,limelight,pirata-one,homemade-apple,uncial-antiqua,covered-by-your-grace,cedarville-cursive}
//   node covers.js              all of them, or: node covers.js gambling bargains
//
// Each cover is an SVG, 600 × 900, built from a material (leather, cloth,
// paper), its wear, and its decoration. Some use pictures from their own
// pages, or buildings cut out of the map of Wickermoor Village.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const sharp = require('sharp');

const DOCS = path.join(__dirname, '../../docs');
const W = 600, H = 900;

// ── Small helpers ─────────────────────────────────────────────────
let seed = 1;
const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
const f1 = n => Math.round(n * 10) / 10;
const polar = (cx, cy, r, deg) => [f1(cx + r * Math.cos(deg * Math.PI / 180)), f1(cy + r * Math.sin(deg * Math.PI / 180))];
const range = n => [...Array(n).keys()];
const text = (s, x, y, size, font, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" font-family="${font}" text-anchor="middle" ${extra}>${s}</text>`;
const lines = (rows, x, y, font, extra = '') => rows.map(([s, size, gap = size * 1.15]) => text(s, x, y += gap, size, font, extra)).join('');
const FELL = 'Fell', FELLI = 'FellI', CINZEL = 'Cinzel', DECO = 'Cinzel Decorative';

const DEFS = `<defs>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8a6426"/><stop offset=".25" stop-color="#f1d58c"/><stop offset=".45" stop-color="#b98a3a"/>
    <stop offset=".65" stop-color="#ffe9ae"/><stop offset=".85" stop-color="#a87a30"/><stop offset="1" stop-color="#e0bd70"/></linearGradient>
  <linearGradient id="silver" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#6f7780"/><stop offset=".3" stop-color="#e9eef2"/><stop offset=".5" stop-color="#97a1aa"/>
    <stop offset=".7" stop-color="#f7fafc"/><stop offset="1" stop-color="#808a94"/></linearGradient>
  <filter id="leather" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".16 .18" numOctaves="4" seed="4"/>
    <feDiffuseLighting surfaceScale="2.3" lighting-color="#fff" diffuseConstant="1.15"><feDistantLight azimuth="235" elevation="58"/></feDiffuseLighting></filter>
  <filter id="cloth" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".5 .04" numOctaves="2" seed="7" result="a"/>
    <feTurbulence type="fractalNoise" baseFrequency=".04 .5" numOctaves="2" seed="9" result="b"/><feBlend in="a" in2="b" mode="multiply"/>
    <feDiffuseLighting surfaceScale="2.4" lighting-color="#fff" diffuseConstant="1.1"><feDistantLight azimuth="225" elevation="60"/></feDiffuseLighting></filter>
  <filter id="paper" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="6" seed="12"/>
    <feDiffuseLighting surfaceScale="1.6" lighting-color="#fff" diffuseConstant="1.12"><feDistantLight azimuth="225" elevation="62"/></feDiffuseLighting></filter>
  <filter id="blotch" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".005 .004" numOctaves="2" seed="21"/>
    <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 2.2 0 0 -.75"/></filter>
  <!-- Rubbed edges: only where the mask lets the wear through. -->
  <filter id="scuff" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="4" seed="33"/>
    <feColorMatrix values="0 0 0 0 1  0 0 0 0 .86  0 0 0 0 .66  0 0 4 0 -2"/></filter>
  <mask id="edges"><path d="M0,0 H600 V900 H0Z" fill="none" stroke="#fff" stroke-width="18" filter="url(#blur3)"/></mask>
  <!-- Stamped foil: a ragged edge, worn through in places, pressed in. -->
  <filter id="foil" x="-.05" y="-.05" width="1.1" height="1.1"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="5" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" result="g"/>
    <feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="5" seed="14"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 -8 0 6.5" result="w"/>
    <feComposite in="g" in2="w" operator="in" result="worn"/>
    <feOffset in="SourceAlpha" dx="-1.5" dy="-1.8" result="o"/><feFlood flood-color="#000" flood-opacity=".6"/><feComposite in2="o" operator="in" result="sh"/>
    <feMerge><feMergeNode in="sh"/><feMergeNode in="worn"/></feMerge></filter>
  <!-- Pressed into the leather without colour. -->
  <filter id="blind" x="-.05" y="-.05" width="1.1" height="1.1"><feOffset in="SourceAlpha" dx="1.6" dy="1.8" result="l"/><feFlood flood-color="#fff" flood-opacity=".22"/><feComposite in2="l" operator="in" result="hi"/>
    <feFlood flood-color="#000" flood-opacity=".5"/><feComposite in2="SourceAlpha" operator="in" result="lo"/><feMerge><feMergeNode in="hi"/><feMergeNode in="lo"/></feMerge></filter>
  <filter id="chalk" x="-.05" y="-.05" width="1.1" height="1.1"><feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="3" seed="8" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5" result="g"/>
    <feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -9 0 0 5.6" result="m"/><feComposite in="g" in2="m" operator="in"/></filter>
  <filter id="ink" x="-.05" y="-.05" width="1.1" height="1.1"><feTurbulence type="fractalNoise" baseFrequency=".25" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/></filter>
  <filter id="drop" x="-.2" y="-.2" width="1.4" height="1.5"><feDropShadow dx="3" dy="6" stdDeviation="6" flood-opacity=".6"/></filter>
  <filter id="torn" x="-.05" y="-.05" width="1.1" height="1.1"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="4" seed="6" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="11" result="g"/><feDropShadow in="g" dx="2" dy="4" stdDeviation="4" flood-opacity=".55"/></filter>
  <filter id="blur"><feGaussianBlur stdDeviation="14"/></filter><filter id="blur3"><feGaussianBlur stdDeviation="3"/></filter>
  <radialGradient id="vig" cx=".45" cy=".38" r=".8"><stop offset=".35" stop-opacity="0"/><stop offset="1" stop-opacity=".62"/></radialGradient>
  <linearGradient id="hinge"><stop offset="0" stop-opacity=".6"/><stop offset=".045" stop-opacity=".05"/><stop offset=".07" stop-color="#fff" stop-opacity=".12"/><stop offset=".088" stop-opacity=".45"/><stop offset=".112" stop-opacity="0"/></linearGradient>
</defs>`;

function board(colour, stuff = 'leather', { scuffs = 0.5, blotches = 0.32, hinge = true } = {}) {
  const full = extra => `<rect width="${W}" height="${H}" ${extra}/>`;
  return {
    under: full(`fill="${colour}"`) + full(`filter="url(#${stuff})" style="mix-blend-mode:multiply"`) + full(`filter="url(#blotch)" opacity="${blotches}"`),
    over: `<g mask="url(#edges)">${full(`filter="url(#scuff)" opacity="${scuffs * 0.3}"`)}</g>` + full('fill="url(#vig)"') + (hinge ? full('fill="url(#hinge)"') : ''),
  };
}
const gilt = (inner, extra = '') => `<g filter="url(#foil)" fill="url(#gold)" stroke="none" ${extra}>${inner}</g>`;
const frame = (inset, width = 3, r = 0) => `<rect x="${inset + 28}" y="${inset}" width="${W - inset * 2 - 28}" height="${H - inset * 2}" rx="${r}" fill="none" stroke="url(#gold)" stroke-width="${width}"/>`;
const CX = 314; // the middle of the board, right of the hinge

const corners = (draw, inset = 60) => [[inset + 28, inset, 1, 1], [W - inset, inset, -1, 1], [inset + 28, H - inset, 1, -1], [W - inset, H - inset, -1, -1]]
  .map(([x, y, sx, sy]) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">${draw}</g>`).join('');


// A leaf from the origin, pointing right.
const leaf = (l, w) => `M0,0 C${f1(l * .25)},${-w} ${f1(l * .75)},${-w} ${l},0 C${f1(l * .75)},${w} ${f1(l * .25)},${w} 0,0Z`;

// A spray of leaves for a frame's corner.
const FLEURON = [[45, 66, 13], [14, 54, 9], [76, 54, 9]].map(([a, l, w]) => `<g transform="rotate(${a})"><path d="${leaf(l, w)}"/></g>`).join('')
  + '<circle cx="54" cy="54" r="4.5"/><circle cx="66" cy="14" r="3.5"/><circle cx="14" cy="66" r="3.5"/>';

// A rose from above: petals wound in a spiral, each smaller and lying on
// the last, dark at its root and catching the light along its rim.
function rose(cx, cy, R, [dark, mid, light]) {
  const id = `r${Math.round(cx)}${Math.round(cy)}${Math.round(R)}`;
  const petals = range(26).map(i => {
    const k = 1 - (i / 26) ** .82;
    const r = R * (.16 + .84 * k);
    const w = r * (.66 - .1 * k);
    const wob = [rnd(.92, 1.08), rnd(.9, 1.06), rnd(.92, 1.08)];
    return `<g transform="translate(${cx} ${cy}) rotate(${f1(i * 137.5 + 20)})"><path filter="url(#petal)" d="M${f1(-r * .12)},0 C${f1(r * .05)},${f1(-w * 1.05)} ${f1(r * .62)},${f1(-w * 1.25)} ${f1(r * .9 * wob[0])},${f1(-w * .62)} C${f1(r * 1.02 * wob[1])},${f1(-w * .3)} ${f1(r * .98)},${f1(-w * .08)} ${f1(r * 1.03 * wob[1])},${f1(w * .1)} C${f1(r * 1.02)},${f1(w * .4)} ${f1(r * .9 * wob[2])},${f1(w * .75)} ${f1(r * .72)},${f1(w * .95)} C${f1(r * .4)},${f1(w * 1.2)} ${f1(r * .02)},${f1(w * .9)} ${f1(-r * .12)},0Z" fill="url(#${id})" stroke="${light}" stroke-opacity=".55" stroke-width="${f1(R / 75)}"/></g>`;
  }).join('');
  return `<defs><radialGradient id="${id}" gradientUnits="objectBoundingBox" cx="0" cy=".5" r="1.05"><stop offset="0" stop-color="${dark}"/><stop offset=".55" stop-color="${mid}"/><stop offset=".9" stop-color="${light}"/><stop offset="1" stop-color="${mid}"/></radialGradient>
    <filter id="petal" x="-.3" y="-.3" width="1.6" height="1.6"><feDropShadow dx="0" dy="0" stdDeviation="${f1(R / 26)}" flood-color="#140204" flood-opacity=".85"/></filter></defs>${petals}`;
}

// A bare tree, grown from its foot.
function tree(x, y, len, angle, width, depth) {
  const [x2, y2] = [x + len * Math.cos(angle), y + len * Math.sin(angle)];
  const bend = rnd(-len / 5, len / 5);
  let out = `<path d="M${f1(x)},${f1(y)} Q${f1((x + x2) / 2 + bend)},${f1((y + y2) / 2)} ${f1(x2)},${f1(y2)}" stroke-width="${f1(width)}"/>`;
  if (depth) range(depth > 2 ? 3 : 2).forEach(i => { out += tree(x2, y2, len * rnd(.6, .82), angle + (i - (depth > 2 ? 1 : .5)) * rnd(.45, .85), width * .62, depth - 1); });
  return out;
}

// Part of a book's page. `drawing` drops the page's own paper from behind it.
const picture = (file, box, place, drawing = false) => ({ file, box, place, drawing });

// Something from the map of Wickermoor Village, as an engraving to stamp in
// foil: `lines` keeps the drawing's ink, otherwise everything but the ink.
// `place` is [x, y, width]; what it returns is a mask's contents.
const mapArt = (id, place, lines = false) => ({ id, place, lines });

// ── The covers ────────────────────────────────────────────────────
const COVERS = {
  // The mayor's official account: brown calf, his own house and its
  // clocktower stamped in gilt.
  history() {
    const b = board('#6f4826');
    const rule = y => `<path d="M150,${y} H286 M342,${y} H478" stroke="url(#gold)" stroke-width="2"/><path d="M${CX},${y - 9} l8,9 l-8,9 l-8,-9z"/>`;
    return {
      svg: b.under + `<g filter="url(#blind)"><rect x="104" y="250" width="420" height="392" fill="none" stroke="#000" stroke-width="3"/></g>`
        + gilt(frame(34, 6) + frame(47, 1.5) + frame(54, 1.5) + corners(FLEURON, 66)
        + lines([['A History and', 46, 0], ['Account of', 46, 50]], CX, 148, FELLI)
        + `<rect x="104" y="250" width="420" height="392" fill="none" stroke="url(#gold)" stroke-width="1.5"/>`
        + `<path d="M118,612 Q314,592 510,612" fill="none" stroke="url(#gold)" stroke-width="3"/><path d="M140,622 h60 M230,618 h40 M360,617 h70 M450,622 h34" stroke="url(#gold)" stroke-width="2"/>`
        + `<path d="M168,292 a34,34 0 1 0 30,52 a40,40 0 0 1 -30,-52Z"/>` + [[250, 290], [290, 330], [226, 372], [470, 300], [160, 400]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6"/>`).join('')
        + lines([['Wickermoor Hollow', 50, 0]], CX, 704, FELL) + rule(736)
        + lines([['Wendel Aldous Crane, Mayor', 26, 0]], CX, 776, FELLI))
        + `<!--MAP0-->` + b.over,
      art: [mapArt(['mayor', 'clocktower'], [184, 280, 270])],
    };
  },

  // Rhymes and ring games: cut paper on green cloth, children dancing round
  // a bare tree under a low moon.
  childlore() {
    const b = board('#33543c', 'cloth', { scuffs: .5 });
    seed = 4242;
    const ink = '#15120d';
    const trunk = `<g stroke="${ink}" fill="none" stroke-linecap="round">${tree(306, 640, 98, -Math.PI / 2 - .08, 25, 5)}</g><path fill="${ink}" d="M262,690 Q293,655 297,585 L310,585 Q318,655 352,690Z"/>`;
    // Skipping round, hand in hand: \`far\` hand and near hand meet the neighbours'.
    const girl = `<circle cx="1" cy="-74" r="12"/><path d="M-9,-82 q-16,4 -20,20 q10,-4 14,-10z M-3,-63 L6,-63 L10,-44 L26,-8 Q4,0 -22,-6 L-7,-44Z M-12,-8 L-20,16 L-32,18 L-31,23 L-15,21 L-3,-6Z M8,-7 L18,12 L14,25 L25,27 L26,22 L22,20 L27,10 L18,-8Z"/><path d="M-4,-56 Q-22,-60 -42,-46 M7,-56 Q24,-52 42,-62" fill="none" stroke="${ink}" stroke-width="6.5" stroke-linecap="round"/>`;
    const boy = `<circle cx="0" cy="-76" r="11.5"/><path d="M-15,-82 L12,-90 L16,-84 L22,-80 L-13,-77Z M-9,-64 L10,-64 L12,-30 L-11,-30Z M-11,-32 L-15,-12 L-29,4 L-37,2 L-38,7 L-26,12 L-7,-8 L0,-26 L9,-10 L7,16 L20,18 L20,13 L14,11 L19,-12 L12,-32Z"/><path d="M-7,-58 Q-24,-62 -42,-62 M8,-58 Q26,-50 42,-46" fill="none" stroke="${ink}" stroke-width="6.5" stroke-linecap="round"/>`;
    const kids = [[128, 668, 1.14, girl], [222, 684, 1.18, boy], [408, 684, 1.18, girl], [502, 668, 1.14, boy]]
      .map(([x, y, s, who], i) => `<g transform="translate(${x} ${y}) scale(${s}) rotate(${[8, 3, -3, -8][i]})">${who}</g>`).join('');
    const moon = `<circle cx="${CX}" cy="470" r="196" fill="#e9d9a4"/><circle cx="${CX}" cy="470" r="196" fill="url(#moonlight)"/>`;
    return b.under + `<defs><radialGradient id="moonlight" cx=".4" cy=".35" r=".75"><stop offset=".4" stop-color="#fff6d2" stop-opacity=".7"/><stop offset="1" stop-color="#a9854a" stop-opacity=".55"/></radialGradient><clipPath id="panel"><rect x="76" y="238" width="476" height="512"/></clipPath></defs>
      <g filter="url(#ink)" fill="none"><rect x="60" y="34" width="508" height="832" rx="6" stroke="#dcc88f" stroke-width="4"/><rect x="70" y="44" width="488" height="812" rx="3" stroke="#dcc88f" stroke-width="1.5"/></g>
      <g filter="url(#drop)">${moon}</g>
      <g filter="url(#drop)"><g fill="${ink}">${trunk}
        <path d="M72,706 Q190,672 ${CX},680 Q440,672 556,706 V750 Q440,724 ${CX},728 Q190,724 72,750Z"/>${kids}</g></g>
      <path d="M210,372 q9,-10 18,0 q9,-10 18,0 q-10,-3 -18,6 q-8,-9 -18,-6Z M408,340 q7,-8 14,0 q7,-8 14,0 q-8,-2 -14,5 q-6,-7 -14,-5Z M438,384 q6,-7 12,0 q6,-7 12,0 q-7,-2 -12,4 q-5,-6 -12,-4Z" fill="${ink}"/>
      <g filter="url(#ink)" fill="#ead9a2">${lines([['Childlore', 92, 0], ['of Druskenvald', 40, 48]], CX, 144, 'Uncial Antiqua')}${text('Caleb Wolcott', CX, 812, 32, FELLI)}</g>` + b.over;
  },

  // A brother's record: worn slate leather, and the road under its star in a
  // silver roundel.
  'silver-path'() {
    const b = board('#4a5766', 'leather', { scuffs: 1 });
    seed = 88;
    const [cx, cy, R] = [CX, 500, 196];
    const pine = (x, y, h) => `<path d="M${x},${y - h} L${f1(x + h * .15)},${f1(y - h * .66)} L${f1(x + h * .08)},${f1(y - h * .67)} L${f1(x + h * .22)},${f1(y - h * .36)} L${f1(x + h * .11)},${f1(y - h * .38)} L${f1(x + h * .29)},${f1(y - h * .06)} H${f1(x + h * .04)} V${y} H${f1(x - h * .04)} V${f1(y - h * .06)} H${f1(x - h * .29)} L${f1(x - h * .11)},${f1(y - h * .38)} L${f1(x - h * .22)},${f1(y - h * .36)} L${f1(x - h * .08)},${f1(y - h * .67)} L${f1(x - h * .15)},${f1(y - h * .66)}Z"/>`;
    const star = `<path d="${range(16).map(i => (i ? 'L' : 'M') + polar(cx, 408, i % 2 ? 9 : i % 4 ? 30 : i === 4 * 2 ? 74 : 56, i * 22.5 - 90)).join(' ')}Z"/>`;
    const rays = range(24).map(i => { const a = i * 15 + 7.5; const [x1, y1] = polar(cx, 408, 46, a); const [x2, y2] = polar(cx, 408, i % 2 ? 66 : 84, a); return `<path d="M${x1},${y1} L${x2},${y2}"/>`; }).join('');
    const hatch = (x1, y1, x2, y2, n, len) => range(n).map(i => { const t = i / (n - 1); const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; return `<path d="M${f1(x)},${f1(y)} l${f1(len * .5)},${f1(len * rnd(.8, 1.2))}"/>`; }).join('');
    const scene = `<g fill="none" stroke="url(#silver)" stroke-width="2.4" stroke-linecap="round">${rays}
        <path stroke-width="3.5" d="M100,560 L176,498 L206,520 L252,470 L${cx},530 L372,474 L412,512 L446,486 L530,556"/>
        ${hatch(178, 502, 150, 524, 5, 26)}${hatch(254, 476, 226, 508, 6, 30)}${hatch(374, 480, 344, 510, 6, 30)}${hatch(448, 492, 426, 512, 4, 24)}
        <path stroke-width="3" d="M100,590 Q200,540 300,560 M330,560 Q430,540 530,596 M108,640 Q170,592 262,604 M382,602 Q470,592 524,640"/></g>
      <path d="M308,540 C322,552 352,556 350,570 C348,586 280,588 276,610 C272,634 392,640 396,668 C398,684 372,700 356,712 L232,712 C262,694 330,684 326,668 C320,648 226,640 230,608 C234,580 316,580 318,568 C319,560 304,552 304,540Z"/>
      ${[[150, 634, 74], [186, 646, 92], [128, 664, 80], [472, 634, 78], [438, 650, 96], [502, 660, 82], [214, 598, 40], [408, 596, 44], [428, 590, 34]].map(p => pine(...p)).join('')}`;
    const ring = `<circle cx="${cx}" cy="${cy}" r="${R + 14}" fill="none" stroke="url(#silver)" stroke-width="7"/><circle cx="${cx}" cy="${cy}" r="${R + 2}" fill="none" stroke="url(#silver)" stroke-width="2"/>`
      + range(72).map(i => { const [x, y] = polar(cx, cy, R + 27, i * 5); return `<circle cx="${x}" cy="${y}" r="2.6"/>`; }).join('');
    const frameS = (i, w) => `<rect x="${i + 28}" y="${i}" width="${W - i * 2 - 28}" height="${H - i * 2}" fill="none" stroke="url(#silver)" stroke-width="${w}"/>`;
    return b.under + `<defs><clipPath id="roundel"><circle cx="${cx}" cy="${cy}" r="${R - 4}"/></clipPath></defs>
      <circle cx="${cx}" cy="${cy}" r="${R + 34}" opacity=".3"/><g filter="url(#blind)"><circle cx="${cx}" cy="${cy}" r="${R + 38}" fill="none" stroke="#000" stroke-width="3"/></g>
      <g filter="url(#foil)" fill="url(#silver)">${frameS(38, 4)}${frameS(48, 1.5)}${corners(FLEURON, 58)}<g clip-path="url(#roundel)">${star}${scene}</g>${ring}
        ${lines([['A Record of', 32, 0], ['The Silver Path', 62, 62], ['in Wickermoor Hollow', 32, 40]], CX, 118, FELLI)}
        ${text('Brother Caelan', CX, 810, 32, FELLI)}</g>` + b.over;
  },

  // The scholar's great survey: dark green morocco under a gilt mistletoe bough.
  'golden-bough'() {
    const b = board('#1f3d2c', 'leather', { scuffs: .3 });
    seed = 9;
    // A sprig: a curved stem with paired leaves and berries.
    const sprig = (x, y, rot, s) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0,0 Q70,-22 150,0" fill="none" stroke="url(#gold)" stroke-width="5"/>`
      + range(5).map(i => { const px = 26 + i * 29, py = -Math.sin(px / 150 * Math.PI) * 11; return `<g transform="translate(${px} ${f1(py)})"><path transform="rotate(${-48 + i * 3})" d="${leaf(52 - i * 4, 11)}"/><path transform="rotate(${48 - i * 3})" d="${leaf(50 - i * 4, 11)}"/><circle cx="-6" cy="-10" r="5.5"/><circle cx="-5" cy="10" r="5.5"/></g>`; }).join('')
      + `<path transform="translate(148 0)" d="${leaf(48, 11)}"/></g>`;
    const arch = [[-168, 1], [-140, 1], [-112, .95], [-68, .95], [-40, 1], [-12, 1]].map(([a]) => a);
    const wreath = range(9).map(i => { const a = 100 + i * 37; const [x, y] = polar(CX, 330, 152, a); return sprig(x, y, a + 107, .74); }).join('');
    const compass = `<path d="${range(16).map(i => (i ? 'L' : 'M') + polar(CX, 330, i % 2 ? 15 : i % 4 ? 48 : 88, i * 22.5 - 90)).join(' ')}Z"/><circle cx="${CX}" cy="330" r="11" fill="#1b3325"/><circle cx="${CX}" cy="330" r="102" fill="none" stroke="url(#gold)" stroke-width="2.5"/>`;
    return b.under + gilt(frame(36, 7) + frame(50, 1.5) + frame(58, 1.5) + corners(FLEURON, 70) + wreath + compass
      + lines([['The', 36, 0], ['Golden Bough', 49, 60]], CX, 616, DECO, 'font-weight="700"')
      + `<path d="M190,718 H296 M332,718 H438" stroke="url(#gold)" stroke-width="2"/><path d="M314,706 l9,12 l-9,12 l-9,-12z"/>`
      + lines([['James George Frazer', 28, 0], ['Fellow of Gandorhal', 23, 30]], CX, 772, FELLI)) + b.over;
  },

  // A field notebook: canvas, a pasted label, the naturalist's own drawings.
  'hazardous-fauna'() {
    const b = board('#8b8058', 'cloth', { scuffs: .3, blotches: .8 });
    return {
      svg: b.under + `<rect width="112" height="${H}" fill="#4c3a22"/><rect width="112" height="${H}" filter="url(#leather)" style="mix-blend-mode:multiply"/><path d="M112,0 V900" stroke="#000" stroke-opacity=".5" stroke-width="4"/>
        <path d="M100,0 V900" stroke="#c9b27a" stroke-width="2.5" stroke-dasharray="10 7"/>
        <g filter="url(#torn)"><rect x="150" y="66" width="406" height="768" fill="#e6d6a8"/></g><rect x="150" y="66" width="406" height="768" filter="url(#paper)" style="mix-blend-mode:multiply" opacity=".7"/>
        <g fill="none" stroke="#7a5426" style="mix-blend-mode:multiply"><circle cx="470" cy="740" r="66" stroke-width="7" opacity=".3"/><circle cx="472" cy="742" r="61" stroke-width="2" opacity=".5"/></g>
        <!--PICTURES-->
        <g filter="url(#ink)" fill="#2c1c0c">${lines([['On the', 34, 0], ['Hazardous Fauna', 47, 50], ['of Wickermoor Hollow', 32, 42]], 353, 124, FELLI)}
        <path d="M206,236 H500" stroke="#2c1c0c" stroke-width="2.5"/>
        ${lines([['A field naturalist', 29, 0]], 330, 812, 'Homemade Apple')}</g>
        <g filter="url(#ink)" fill="#8e1d14" transform="rotate(-9 440 690)"><rect x="376" y="652" width="140" height="58" rx="5" fill="none" stroke="#8e1d14" stroke-width="5" opacity=".85"/>${text('GLOVES!', 446, 693, 33, 'Special Elite', 'opacity=".85"')}</g>` + b.over,
      pictures: [picture('hazardous-fauna/02', [690, 60, 170, 560], [186, 250, 152, 500], true), picture('hazardous-fauna/03', [645, 1030, 290, 240], [344, 330, 202, 167], true)],
    };
  },

  // An illuminator's working copy: the first tale's own picture, set in a frame.
  'folk-tales'() {
    const b = board('#7c3f22', 'leather', { scuffs: .6 });
    const vine = `<path d="M0,0 C40,10 30,50 66,54 C92,56 92,24 70,26 C58,28 60,42 70,42" fill="none" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/><g transform="translate(26 26) rotate(80)"><path d="${leaf(34, 10)}"/></g><g transform="translate(44 48) rotate(-30)"><path d="${leaf(30, 9)}"/></g>`;
    return {
      svg: b.under + gilt(frame(38, 4) + corners(vine, 54))
        + `<g filter="url(#drop)"><rect x="96" y="330" width="436" height="236" fill="#efe3c6"/></g><!--PICTURES-->
        <rect x="96" y="330" width="436" height="236" fill="none" stroke="#2a1408" stroke-width="3"/>`
        + gilt(`<rect x="84" y="318" width="460" height="260" fill="none" stroke="url(#gold)" stroke-width="7"/>`
        + lines([['Three', 84, 0], ['Folk Tales', 72, 80]], CX, 190, 'Uncial Antiqua')
        + `<path d="M210,630 H290 M338,630 H418" stroke="url(#gold)" stroke-width="2.5"/><circle cx="${CX}" cy="630" r="8"/>`
        + lines([['The Beast That Walks Slowly', 29, 0], ['The Hero’s Three Victories', 29, 42], ['The Word That Was Given Away', 29, 42]], CX, 682, FELLI)) + b.over,
      pictures: [picture('folk-tales/01', [130, 88, 890, 262], [96, 330, 436, 236])],
    };
  },

  // The lord of the realm on his realm: midnight cloth and silver, the crooked
  // moon rising over dark hills.
  'on-druskenvald'() {
    const b = board('#28214a', 'cloth', { scuffs: .4 });
    seed = 19;
    const [mx, my] = [CX, 400];
    const rays = range(41).map(i => { const a = 180 + i * 4.5; const [x1, y1] = polar(mx, my, 182, a); const [x2, y2] = polar(mx, my, 420, a); return `<path d="M${x1},${y1} L${x2},${y2}" stroke="url(#silver)" stroke-width="${i % 2 ? 1.6 : 4}"/>`; }).join('');
    const rect = (i, w) => `<rect x="${i + 28}" y="${i}" width="${W - i * 2 - 28}" height="${H - i * 2}" fill="none" stroke="url(#silver)" stroke-width="${w}"/>`;
    const steps = `<path d="M0,0 H76 V10 H52 V24 H38 V38 H24 V52 H10 V76 H0Z"/>`;
    const hill = (d, fill) => `<path d="${d} V565 H88Z" fill="${fill}"/><path d="${d}" fill="none" stroke="url(#silver)" stroke-width="2.5"/>`;
    const pines = [[112, 520, 50], [136, 514, 66], [164, 508, 44], [462, 506, 46], [490, 510, 70], [518, 517, 52]].map(([x, y, h]) => `<path d="M${x},${y - h} L${f1(x + h * .2)},${y + 6} H${f1(x - h * .2)}Z"/>`).join('');
    return b.under + `<defs><clipPath id="sky"><rect x="86" y="58" width="456" height="506"/></clipPath>
        <mask id="crescent"><rect width="${W}" height="${H}" fill="#fff"/><circle cx="${mx + 58}" cy="${my - 34}" r="128" fill="#000"/></mask></defs>
      <g filter="url(#foil)" fill="url(#silver)">${rect(32, 6)}${rect(46, 1.8)}${corners(steps, 54)}<g clip-path="url(#sky)">${rays}<circle cx="${mx}" cy="${my}" r="168" fill="none" stroke="url(#silver)" stroke-width="3"/><circle cx="${mx}" cy="${my}" r="156" mask="url(#crescent)"/>
        ${[[330, 330, 5], [392, 372, 3.5], [366, 296, 3], [420, 322, 4], [352, 410, 3], [300, 376, 3]].map(([x, y, r]) => `<path d="M${x},${y - r * 3} L${x + r * .7},${y - r * .7} L${x + r * 3},${y} L${x + r * .7},${y + r * .7} L${x},${y + r * 3} L${x - r * .7},${y + r * .7} L${x - r * 3},${y} L${x - r * .7},${y - r * .7}Z"/>`).join('')}</g></g>
      <g clip-path="url(#sky)">${hill('M88,486 Q170,440 262,478 T430,462 T540,484', '#1f1840')}<g fill="#120d24">${pines}</g>${hill('M88,522 Q200,486 330,520 T540,514', '#181231')}</g>
      <g filter="url(#foil)" fill="url(#silver)"><path d="M86,566 H542 M86,576 H542" stroke="url(#silver)" stroke-width="3"/>
      ${lines([['ON', 40, 0], ['DRUSKENVALD', 58, 64]], CX, 636, 'Limelight')}<path d="M${CX - 120},730 H${CX - 16} M${CX + 16},730 H${CX + 120}" stroke="url(#silver)" stroke-width="2.5"/><path d="M${CX},720 l9,10 l-9,10 l-9,-10z"/>
      ${text('Phillip Druskenvald', CX, 784, 27, 'Limelight')}</g>` + b.over;
  },

  // The gambler's handbook: the back of a card, a poster's lettering, two dice.
  gambling() {
    const b = board('#8d1c1c', 'cloth', { scuffs: .5 });
    const suit = { heart: 'M0,18 C-34,-6 -22,-30 -8,-26 Q0,-23 0,-13 Q0,-23 8,-26 C22,-30 34,-6 0,18Z', spade: 'M0,-28 C36,-2 24,18 6,10 Q6,20 12,26 H-12 Q-6,20 -6,10 C-24,18 -36,-2 0,-28Z', club: 'M-5,4 a13,13 0 1 1 -4,-15 a13,13 0 1 1 18,0 a13,13 0 1 1 -4,15 Q5,16 12,24 H-12 Q-5,16 -5,4Z', diamond: 'M0,-28 L20,0 L0,28 L-20,0Z' };
    const put = (s, x, y, k, fill) => `<path transform="translate(${x} ${y}) scale(${k})" d="${suit[s]}" fill="${fill}"/>`;
    const lattice = range(17).flatMap(r => range(9).map(c => `<path transform="translate(${108 + c * 52 + (r % 2) * 26} ${64 + r * 48})" d="M0,-15 L10,0 L0,15 L-10,0Z"/>`)).join('');
    const die = (x, y, rot, pips) => `<g transform="translate(${x} ${y}) rotate(${rot})" filter="url(#drop)"><rect x="-50" y="-50" width="100" height="100" rx="17" fill="#f0e2c2"/><rect x="-43" y="-43" width="86" height="86" rx="13" fill="#faf1da"/>${pips.map(([a, c]) => `<circle cx="${a * 25}" cy="${c * 25}" r="9.5" fill="#1d120c"/>`).join('')}</g>`;
    return b.under + `<g filter="url(#ink)" fill="#d9ac5c" opacity=".55">${lattice}</g>`
      + gilt(frame(34, 6, 26) + frame(46, 2, 18))
      + `<g filter="url(#drop)"><path d="M106,150 H522 Q506,176 522,202 V430 Q506,456 522,482 H106 Q122,456 106,430 V202 Q122,176 106,150Z" fill="#f0e2c2"/></g>
      <g filter="url(#ink)"><path d="M120,164 H508 M120,468 H508" stroke="#8d1c1c" stroke-width="4"/>
        <g fill="#1d120c">${lines([['GAMBLING', 68, 0], ['AND YOU', 68, 86]], CX, 258, 'Rye')}</g>
        ${put('spade', 178, 410, 1.15, '#1d120c')}${put('heart', 269, 412, 1.15, '#a01d1d')}${put('club', 359, 408, 1.15, '#1d120c')}${put('diamond', 450, 410, 1.15, '#a01d1d')}</g>
      ${die(248, 610, -16, [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]])}${die(382, 642, 21, [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]])}
      <g filter="url(#drop)"><rect x="150" y="752" width="328" height="60" rx="4" fill="#1d120c"/></g>`
      + gilt(text('Elias Greaves', CX, 794, 36, 'Rye')) + b.over;
  },

  // Counsel's guide: a law office's folder, typed label, ribbon and seal.
  bargains() {
    const b = board('#33333b', 'leather', { scuffs: .25, blotches: .3 });
    seed = 41;
    const wax = range(28).map(i => (i ? 'L' : 'M') + polar(CX, 640, 78 + rnd(-7, 9), i * 360 / 28)).join(' ') + 'Z';
    return b.under + `<g filter="url(#blind)"><rect x="70" y="42" width="${W - 112}" height="${H - 84}" fill="none" stroke="#000" stroke-width="4"/><rect x="84" y="56" width="${W - 140}" height="${H - 112}" fill="none" stroke="#000" stroke-width="2"/></g>
      <g filter="url(#drop)"><rect x="112" y="130" width="404" height="330" fill="#ece6d4"/></g><rect x="112" y="130" width="404" height="330" filter="url(#paper)" style="mix-blend-mode:multiply" opacity=".55"/>
      <g filter="url(#ink)" fill="#1b1a1a"><rect x="126" y="144" width="376" height="302" fill="none" stroke="#1b1a1a" stroke-width="2.5"/>
        ${lines([['C. MOURNE &amp; ASSOCIATES', 23, 0]], CX, 186, 'Special Elite')}<path d="M160,204 H468" stroke="#1b1a1a" stroke-width="2"/>
        ${lines([['BARGAINS', 52, 0], ['WITH', 26, 36], ['HIGHER POWERS', 43, 50]], CX, 270, 'Special Elite')}
        ${lines([['C. Mourne, Esq.', 23, 0]], CX, 414, 'Special Elite')}</g>
      <g filter="url(#drop)"><path d="M288,460 H340 V900 H288Z" fill="#7c1518"/><path d="M296,460 V900 M332,460 V900" stroke="#b5494a" stroke-width="2"/></g>
      <g filter="url(#drop)"><path d="${wax}" fill="#a11519" stroke="#a11519" stroke-width="16" stroke-linejoin="round"/></g>
      <circle cx="${CX}" cy="640" r="59" fill="#8a0f13"/><path d="M${CX - 58},632 A59,59 0 0 1 ${CX + 30},589" fill="none" stroke="#5a070a" stroke-width="5"/><path d="M${CX + 58},650 A59,59 0 0 1 ${CX - 30},691" fill="none" stroke="#e0686a" stroke-width="3.5"/>
      <g fill="none" stroke="#5a070a" stroke-width="6" stroke-linecap="round" transform="translate(${CX} 640)"><path d="M0,-34 V30 M-26,-20 H26 M-26,-20 L-38,8 H-14Z M26,-20 L14,8 H38Z M-15,32 H15"/></g>
      <g fill="none" stroke="#e0686a" stroke-width="1.8" stroke-linecap="round" transform="translate(${CX + 2.6} 643)"><path d="M0,-34 V30 M-26,-20 H26 M-26,-20 L-38,8 H-14Z M26,-20 L14,8 H38Z M-15,32 H15"/></g>
      <path d="M${CX - 62},596 Q${CX - 40},570 ${CX - 6},564" stroke="#f0a0a0" stroke-width="5" stroke-linecap="round" fill="none" opacity=".6"/>` + b.over;
  },

  // Nothing on it is straight: teal cloth, a gnarled tree and the crooked
  // seed it grew from.
  crookedness() {
    const b = board('#245057', 'cloth', { scuffs: .5 });
    seed = 63;
    const crooked = (t, y, size) => { let was = 0; return `<text x="${CX}" y="${y}" font-size="${size}" font-family="Fell" text-anchor="middle" letter-spacing="2" rotate="${[...t].map(() => f1(rnd(-11, 11))).join(' ')}" dy="${[...t].map(() => { const to = f1(rnd(-5, 5)); const by = f1(to - was); was = to; return by; }).join(' ')}">${t}</text>`; };
    const roots = range(9).map(i => tree(CX - 14 + (i - 4) * 6, 566, 38, Math.PI / 2 + (i - 4) * -.27, 6.5, 3)).join('');
    const moon = `<path d="M${CX + 60},236 A186,186 0 1 0 ${CX + 176},468 A170,170 0 1 1 ${CX + 60},236Z" transform="rotate(-14 ${CX} 420)"/>`;
    return {
      svg: b.under + gilt(`<path d="M74,52 L552,32 L566,846 L56,868Z" fill="none" stroke="url(#gold)" stroke-width="6"/><path d="M89,70 L537,50 L549,829 L73,851Z" fill="none" stroke="url(#gold)" stroke-width="2"/>`
        + `<g transform="rotate(-3 ${CX} 140)">${text('On the', CX, 116, 36, FELLI)}${crooked('Crookedness', 180, 70)}</g>` + moon
        + `<g fill="none" stroke="url(#gold)" stroke-linecap="round">${roots}</g>`
        + `<g transform="rotate(2.5 ${CX} 760)">${crooked('of the World', 756, 54)}${text('Doctor Aldric Vorn', CX, 806, 27, FELLI)}</g>`)
        + `<!--MAP0-->` + gilt(`<path d="M${CX - 20},532 C${CX + 18},540 ${CX + 16},588 ${CX - 10},604 C${CX - 48},592 ${CX - 52},546 ${CX - 20},532Z"/><path d="M${CX - 16},544 C${CX - 32},564 ${CX - 2},574 ${CX - 16},594" fill="none" stroke="#1a3c42" stroke-width="4.5"/>`) + b.over,
      art: [mapArt(['oak'], [204, 268, 292], true)],
    };
  },

  // A knight turned abbot: near-black leather, his sword bound in briar, and
  // the rose that bound it.
  'renathyrs-journal'() {
    const b = board('#34151a', 'leather', { scuffs: 1 });
    seed = 31;
    const sword = `<path d="M${CX - 15},392 L${CX - 11},720 L${CX},762 L${CX + 11},720 L${CX + 15},392Z"/><path d="M${CX - 3.5},400 L${CX - 1},690 L${CX + 1},690 L${CX + 3.5},400Z" fill="#2a1216"/>
      <path d="M${CX - 9},196 H${CX + 9} L${CX + 7},318 H${CX - 7}Z"/>${range(9).map(i => `<path d="M${CX - 9},${208 + i * 12} l18,-7" stroke="#2a1216" stroke-width="3"/>`).join('')}
      <path d="M${CX},150 l15,9 l6,15 l-6,15 l-15,9 l-15,-9 l-6,-15 l6,-15z"/><circle cx="${CX}" cy="174" r="8" fill="#7d0f18"/>
      <path d="M${CX - 122},300 q8,-18 24,-12 Q${CX - 40},318 ${CX},318 Q${CX + 40},318 ${CX + 98},288 q16,-6 24,12 q-4,16 -20,14 Q${CX + 46},338 ${CX},340 Q${CX - 46},338 ${CX - 102},314 q-16,2 -20,-14Z"/>`;
    // The briar crosses the blade and passes behind it by turns.
    const wind = t => [CX + 52 * Math.sin(t * Math.PI * 2 * 1.75 + .4) * (1 - t * .45), 440 + t * 300];
    const piece = (from, to) => { const pts = range(15).map(i => wind(from + (to - from) * i / 14).map(f1)); return `M${pts.join(' L')}`; };
    const turn = n => (n - .4 / Math.PI) / 3.5; // where it crosses the middle
    const briar = d => `<path d="${d}" fill="none" stroke="#0b0504" stroke-width="13" stroke-linecap="round" opacity=".55"/><path d="${d}" fill="none" stroke="#3f4a2a" stroke-width="9" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#7d8a52" stroke-width="2.5" stroke-linecap="round" transform="translate(-1.5 -1.5)"/>`;
    const quarter = .5 / 3.5;
    const behind = [1, 3].map(n => piece(Math.max(0, turn(n) - quarter), Math.min(1, turn(n) + quarter)));
    const front = [0, 2, 4].map(n => piece(Math.max(0, turn(n) - quarter), Math.min(1, turn(n) + quarter)));
    const thorns = range(11).map(i => { const t = .05 + i * .088; const [x, y] = wind(t); const d = i % 2 ? 1 : -1; return `<path d="M${f1(x)},${f1(y - 6)} l${d * 17},-8 l${-d * 12},17Z" fill="#59643a"/>`; }).join('');
    const leaves = [[.13, 25, 1], [.42, 160, 1], [.7, 20, .85], [.27, 200, .8]].map(([t, a, k]) => { const [x, y] = wind(t); return `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${a}) scale(${k})" filter="url(#drop)"><path d="${leaf(62, 19)}" fill="#46532c" stroke="#8c985f" stroke-width="1.5"/><path d="M4,0 H56 M16,0 l8,-8 M16,0 l8,8 M30,0 l8,-8 M30,0 l8,8" stroke="#8c985f" stroke-width="1.6" fill="none"/></g>`; }).join('');
    return b.under + `<g filter="url(#blind)"><rect x="66" y="38" width="${W - 104}" height="${H - 76}" fill="none" stroke="#000" stroke-width="7"/><rect x="82" y="54" width="${W - 136}" height="${H - 108}" fill="none" stroke="#000" stroke-width="2"/></g>
      ${behind.map(briar).join('')}<g filter="url(#drop)"><g filter="url(#foil)" fill="url(#silver)">${sword}</g></g>${front.map(briar).join('')}${thorns}${leaves}
      <g filter="url(#drop)">${rose(CX, 400, 112, ['#2c0206', '#7c0d17', '#c22a35'])}</g>`
      + gilt(text('Renathyr’s Journal', CX, 122, 52, 'Pirata One') + text('M . R .', CX, 816, 32, FELL)) + b.over;
  },

  // Scripture for the faithful: crimson velvet, gilt metalwork, the rose in
  // a window like a chapel's.
  'crimson-writings'() {
    const b = board('#8f1420', 'cloth', { scuffs: .25 });
    seed = 12;
    const cy = 450;
    const gem = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r + 4}" fill="#6b4a1a"/><circle cx="${x}" cy="${y}" r="${r}" fill="#7d0812"/><circle cx="${x}" cy="${y}" r="${r * .6}" fill="#c21f2e" opacity=".7"/><ellipse cx="${x - r * .3}" cy="${y - r * .35}" rx="${r * .35}" ry="${r * .22}" fill="#ffd9d9" opacity=".9"/>`;
    const scroll = `<path d="M46,14 C78,14 92,34 80,48 C70,58 56,48 64,38 M14,46 C14,78 34,92 48,80 C58,70 48,56 38,64 M30,30 L62,62" fill="none" stroke="#5f4015" stroke-width="3.5" stroke-linecap="round"/>`;
    const corner = corners(`<g filter="url(#drop)"><path d="M-14,-14 H138 L126,2 L104,6 C104,26 100,34 88,40 C96,60 84,84 62,86 C60,92 50,98 40,88 C34,100 26,104 6,104 L2,126 L-14,138Z" fill="url(#gold)" stroke="#5f4015" stroke-width="2"/></g>${scroll}${gem(20, 20, 13)}`, 50);
    const petal = (a, r1, r2, w, extra) => { const m = (r1 + r2) / 2; return `<path transform="rotate(${a} ${CX} ${cy})" d="M${CX},${cy - r1} C${CX - w},${cy - r1 - (m - r1) * .4} ${CX - w},${cy - m} ${CX},${cy - r2} C${CX + w},${cy - m} ${CX + w},${cy - r1 - (m - r1) * .4} ${CX},${cy - r1}Z" ${extra}/>`; };
    const points = `M${range(24).map(i => polar(CX, cy, i % 2 ? 172 : 200, i * 15 - 90)).join(' L')}Z`;
    const windowRose = `<g filter="url(#drop)"><path d="${points}" fill="url(#gold)" stroke="#5f4015" stroke-width="2" stroke-linejoin="round"/></g>
      <circle cx="${CX}" cy="${cy}" r="166" fill="none" stroke="#5f4015" stroke-width="2.5"/>
      ${range(12).map(i => petal(i * 30, 108, 160, 21, 'fill="#4a060d" stroke="#5f4015" stroke-width="3"') + petal(i * 30, 116, 150, 12, 'fill="#a81624"') + petal(i * 30, 124, 138, 5, 'fill="#ff8d8d" opacity=".6"')).join('')}
      ${range(12).map(i => { const [x, y] = polar(CX, cy, 152, i * 30 + 15 - 90); return gem(x, y, 5); }).join('')}
      <circle cx="${CX}" cy="${cy}" r="106" fill="url(#gold)" stroke="#5f4015" stroke-width="2"/>${range(48).map(i => { const [x, y] = polar(CX, cy, 99, i * 7.5); return `<circle cx="${x}" cy="${y}" r="3.8" fill="#f7ead0" stroke="#6b4a1a"/>`; }).join('')}
      <circle cx="${CX}" cy="${cy}" r="91" fill="#1d0205"/>`;
    return b.under + gilt(`<rect x="100" y="72" width="428" height="756" fill="none" stroke="url(#gold)" stroke-width="3"/><rect x="108" y="80" width="412" height="740" fill="none" stroke="url(#gold)" stroke-width="1.2"/>`) + corner
      + windowRose + rose(CX, cy, 88, ['#3d0308', '#940e1c', '#c9303c'])
      + gilt(lines([['The Crimson', 55, 0]], CX, 212, 'Uncial Antiqua') + lines([['Writings', 66, 0]], CX, 728, 'Uncial Antiqua') + lines([['Collected by the faithful', 27, 0]], CX, 774, FELLI)) + b.over;
  },

  // Not a book at all: the loose leaves themselves, tied up with twine and
  // given a label.
  'monastery-notes'() {
    const leafOf = (rot, dx, dy, n) => `<g transform="translate(${dx} ${dy}) rotate(${rot} 300 450)" filter="url(#drop)"><!--PICTURE${n}--></g>`;
    const cord = d => `<path d="${d}" stroke="#000" stroke-width="10" fill="none" opacity=".5" transform="translate(3 6)" filter="url(#blur3)"/><path d="${d}" stroke="#6b4e27" stroke-width="10" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#c9a768" stroke-width="8" fill="none" stroke-dasharray="5 2.5"/><path d="${d}" stroke="#ecd7a2" stroke-width="2" fill="none" stroke-dasharray="4 3.5" transform="translate(-1 -2)"/>`;
    const tag = `<path d="M176,520 L206,494 H470 V640 H206 L176,614Z" fill="#ead9b0" stroke="#7a5c30" stroke-width="2"/>`;
    return {
      svg: `<rect width="${W}" height="${H}" fill="#33251a"/><rect width="${W}" height="${H}" filter="url(#leather)" style="mix-blend-mode:multiply"/>`
        + leafOf(5, 8, 4, 1) + leafOf(-3.5, -6, 2, 1) + leafOf(.8, 0, 0, 0)
        + cord('M196,-10 Q190,450 202,910') + cord('M-10,434 Q300,446 610,428')
        + cord('M200,438 C120,350 76,398 108,430 C134,452 176,446 200,438 C262,358 318,372 298,414 C282,444 232,446 200,438') + cord('M200,440 C186,492 160,508 148,548') + cord('M200,440 C206,470 196,520 196,556')
        + `<g transform="rotate(-5 320 560) translate(16 6)"><g filter="url(#drop)">${tag}</g><path d="M176,520 L206,494 H470 V640 H206 L176,614Z" filter="url(#paper)" style="mix-blend-mode:multiply"/><circle cx="196" cy="567" r="9" fill="#33251a" stroke="#a57e42" stroke-width="4"/><g filter="url(#ink)" fill="#2c1b0b">${lines([['Notes from the', 27, 0], ['Monastery', 42, 58]], 338, 548, 'Homemade Apple')}</g></g>`
        + `<circle cx="200" cy="438" r="12" fill="#a5854f" stroke="#5f4522" stroke-width="3"/><rect width="${W}" height="${H}" fill="url(#vig)" opacity=".7"/>`,
      pictures: [picture('monastery-notes/01', null, [44, 40, 512, 820]), picture('monastery-notes/02', null, [44, 40, 512, 820])],
    };
  },
  // The hunters' warning: black leather, the hammer of their order in silver,
  // and round it a sign for each of the six kinds of hag.
  'of-hags'() {
    const b = board('#2b2a2c', 'leather', { scuffs: 1 });
    const [cx, cy] = [CX, 486];
    const line = d => `<path d="${d}" fill="none" stroke="url(#silver)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    const signs = [
      `<g transform="translate(-24 14) rotate(-32)"><path d="${leaf(56, 17)}"/></g>`, // green: a leaf
      `<path d="M-9,-14 C-30,0 -28,26 0,26 C28,26 30,0 9,-14Z"/>${line('M-13,-26 L-7,-16 H7 L13,-26 M-13,-26 Q0,-18 13,-26')}`, // night: the bag
      line('M-28,-8 q9,-14 18,0 t18,0 t18,0 M-28,8 q9,-14 18,0 t18,0 t18,0 M-28,24 q9,-14 18,0 t18,0 t18,0'), // sea: waves
      `<path fill-rule="evenodd" d="M0,-8 a17,17 0 1 1 -.1,0Z M0,3 a6,6 0 1 0 .1,0Z"/>${line('M-5,-8 Q-22,-22 -12,-30 M5,-8 Q22,-22 12,-30')}`, // iron: the bead
      line(range(6).map(i => { const p = (r, a) => polar(0, 0, r, i * 60 + a).join(','); return `M0,0 L${p(29, 0)} M${p(17, 0)} L${p(26, 20)} M${p(17, 0)} L${p(26, -20)}`; }).join(' ')), // winter: frost
      `<ellipse cx="0" cy="6" rx="7" ry="17"/><circle cx="0" cy="-17" r="7"/><path d="M-3,-6 C-30,-8 -32,20 -20,24 C-10,20 -5,6 -3,-6Z M3,-6 C30,-8 32,20 20,24 C10,20 5,6 3,-6Z" opacity=".8"/>`, // vermin: a fly
    ].map((s, i) => { const [x, y] = polar(cx, cy, 180, i * 60 - 60); return `<circle cx="${x}" cy="${y}" r="42" fill="#1a191b" stroke="url(#silver)" stroke-width="4"/><g transform="translate(${x} ${y})">${s}</g>`; }).join('');
    const hammer = `<path d="M${cx - 9},${cy - 62} H${cx + 9} L${cx + 11},${cy + 122} H${cx - 11}Z"/><path d="M${cx - 13},${cy + 122} H${cx + 13} L${cx + 9},${cy + 138} H${cx - 9}Z"/>
      <path d="M${cx - 74},${cy - 122} L${cx - 54},${cy - 112} H${cx + 54} L${cx + 74},${cy - 122} V${cy - 46} L${cx + 54},${cy - 56} H${cx - 54} L${cx - 74},${cy - 46}Z"/>
      <path d="M${cx - 54},${cy - 112} V${cy - 56} M${cx + 54},${cy - 112} V${cy - 56}" stroke="#1a191b" stroke-width="4"/>
      <path d="M${cx},${cy - 103} l6,13 l13,6 l-13,6 l-6,13 l-6,-13 l-13,-6 l13,-6z" fill="#1a191b"/>`
      + range(6).map(i => `<path d="M${cx - 10},${cy + 28 + i * 15} l20,-8" stroke="#1a191b" stroke-width="3.5"/>`).join('');
    const rect = (i, w) => `<rect x="${i + 28}" y="${i}" width="${W - i * 2 - 28}" height="${H - i * 2}" fill="none" stroke="url(#silver)" stroke-width="${w}"/>`;
    return b.under + `<g filter="url(#foil)" fill="url(#silver)">${rect(36, 5)}${rect(48, 1.5)}<circle cx="${cx}" cy="${cy}" r="180" fill="none" stroke="url(#silver)" stroke-width="3"/>${signs}<g transform="translate(${cx} ${cy}) scale(.84) translate(${-cx} ${-cy})">${hammer}</g>
      ${text('Of Hags', CX, 186, 104, 'Pirata One')}${lines([['Their Kinds, the Signs of them, and', 25, 0], ['the Manner of their Destruction', 25, 32]], CX, 762, FELLI)}${text('O. Scovell &amp; M. Reeves', CX, 834, 25, FELL)}</g>` + b.over;
  },

  // A manual for the household: blue cloth printed in cream, with the author's
  // own dingpot floating at the height of the table.
  'familiars-companion'() {
    const b = board('#3f5f73', 'cloth', { scuffs: .5 });
    const [cream, ink] = ['#eadcb4', '#16181a'];
    const steam = [[-52, .9], [0, 1.15], [50, .95]].map(([x, k]) => `<path transform="translate(${CX + x} 424) scale(${k})" d="M0,0 C-26,-26 24,-44 0,-74 C-18,-98 12,-112 4,-132" fill="none" stroke="${ink}" stroke-width="7" stroke-linecap="round" opacity=".75"/>`).join('');
    const pot = `<path d="M${CX - 112},462 C${CX - 150},530 ${CX - 116},618 ${CX},620 C${CX + 116},618 ${CX + 150},530 ${CX + 112},462Z"/><rect x="${CX - 128}" y="440" width="256" height="26" rx="13"/>
      <path d="M${CX - 78},600 l-20,46 h24 l22,-34Z M${CX + 78},600 l20,46 h-24 l-22,-34Z M${CX - 12},614 l2,38 h20 l2,-38Z"/>
      <path d="M${CX - 128},486 q-34,8 -20,44 q8,16 22,8 M${CX + 128},486 q34,8 20,44 q-8,16 -22,8" fill="none" stroke="${ink}" stroke-width="9"/>`;
    const shine = `<path d="M${CX - 96},496 Q${CX - 108},552 ${CX - 70},588" fill="none" stroke="${cream}" stroke-width="5" stroke-linecap="round" opacity=".7"/>`;
    const rect = (i, w, r) => `<rect x="${i + 28}" y="${i}" width="${W - i * 2 - 28}" height="${H - i * 2}" rx="${r}" fill="none" stroke="${cream}" stroke-width="${w}"/>`;
    return b.under + `<g filter="url(#ink)">${rect(34, 5, 4)}${rect(46, 1.8, 2)}
        <ellipse cx="${CX}" cy="478" rx="206" ry="214" fill="${cream}"/><ellipse cx="${CX}" cy="478" rx="194" ry="202" fill="none" stroke="${ink}" stroke-width="2.5"/>
        ${steam}<ellipse cx="${CX}" cy="668" rx="84" ry="7" fill="${ink}" opacity=".35"/><g fill="${ink}">${pot}</g>${shine}
        <g fill="${cream}">${lines([['THE FAMILIAR’S', 45, 0], ['COMPANION', 58, 62]], CX, 134, 'Special Elite')}
        ${lines([['A Manual for the Private Household', 25, 0], ['Barnabus T. Finch', 31, 48], ['Third Printing, Corrected', 21, 32]], CX, 744, FELLI)}</g></g>` + b.over;
  },

  // The troupe's own playbill, pasted on striped tent cloth: the wardrobe wagon
  // stopped for the night, with the washing out.
  'merry-company'() {
    const b = board('#d8c69a', 'cloth', { scuffs: .8, blotches: .5 });
    seed = 52;
    const [red, ochre, green, ink, cream] = ['#8f2420', '#b98a3a', '#2f5a52', '#1c1512', '#e9dab4'];
    const stripes = range(7).map(i => `<rect x="${i * 92 - 10}" width="46" height="${H}" fill="${red}"/>`).join('');
    const wheel = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${ink}" stroke-width="7"/><circle cx="${x}" cy="${y}" r="${r - 7}" fill="none" stroke="${ochre}" stroke-width="3"/>${range(10).map(i => { const [a, c] = polar(x, y, r - 4, i * 36 + 8); return `<path d="M${x},${y} L${a},${c}" stroke="${ink}" stroke-width="4"/>`; }).join('')}<circle cx="${x}" cy="${y}" r="8" fill="${red}" stroke="${ink}" stroke-width="3"/>`;
    const wagon = `<g stroke="${ink}" stroke-width="4" stroke-linejoin="round">
      <path d="M186,474 L176,610 H376 L366,474Z" fill="${red}"/><path d="M172,476 Q186,424 276,420 Q366,424 380,476Z" fill="${green}"/><path d="M168,474 H384 V486 H168Z M170,606 H382 V620 H170Z" fill="${ochre}"/>
      <path d="M322,428 V398 H338 V432" fill="${ink}"/>${[202, 226, 250, 306, 330, 354].map(x => `<path d="M${x},488 L${f1(x + (x - 276) * .06)},604" stroke-width="1.6"/>`).join('')}
      <path d="M252,604 V520 Q278,500 304,520 V604Z" fill="${green}"/><path d="M278,511 V604" stroke-width="2"/><circle cx="286" cy="564" r="2.5" fill="${ochre}" stroke-width="1.5"/>
      <path d="M196,516 h36 v38 h-36Z M324,516 h36 v38 h-36Z" fill="#f2cf7c"/><path d="M214,516 v38 M196,535 h36 M342,516 v38 M324,535 h36" stroke-width="2"/><path d="M190,558 h48 v8 h-48Z M318,558 h48 v8 h-48Z" fill="${ochre}" stroke-width="2.5"/>
      <path d="M254,620 V636 H304 V620 M248,638 V654 H310 V638Z" fill="${ochre}" stroke-width="3"/></g>${wheel(214, 640, 34)}${wheel(342, 640, 34)}`;
    const line = `<path d="M384,484 Q440,512 512,470 M512,462 V676" fill="none" stroke="${ink}" stroke-width="3.4"/>`;
    const peg = (x, y) => `<rect x="${x - 2}" y="${y - 6}" width="4" height="12" fill="${ink}"/>`;
    const washing = `<g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
      ${[[398, 492], [416, 497]].map(([x, y], i) => `<path d="M${x},${y} h13 l${i ? 2 : 0},92 q10,4 14,12 h-24 l-3,-14Z" fill="${cream}"/>${range(6).map(k => `<path d="M${x},${y + 8 + k * 14} h13" stroke="${red}" stroke-width="5"/>`).join('')}`).join('')}
      <path d="M444,498 L476,490 L480,506 L472,510 L486,556 L474,552 L466,564 L456,554 L444,562 L450,514 L440,514Z" fill="${ochre}"/><path d="M460,500 L464,556" stroke-width="1.6"/>
      <path d="M490,482 h12 v26 q8,4 6,14 h-10 l-8,-10Z" fill="${green}"/></g>${peg(404, 492)}${peg(422, 497)}${peg(449, 498)}${peg(471, 492)}${peg(496, 482)}`;
    const grass = range(40).map(() => { const x = rnd(110, 520), y = rnd(674, 700); return `<path d="M${f1(x)},${f1(y)} l${f1(rnd(-4, 4))},${f1(-rnd(6, 13))}" stroke="${ink}" stroke-width="1.8"/>`; }).join('');
    const bunting = range(11).map(i => { const t = i / 10, x = 114 + t * 400, y = 304 + Math.sin(t * Math.PI) * 30; return `<path d="M${f1(x - 15)},${f1(y)} H${f1(x + 15)} L${f1(x)},${f1(y + 34)}Z" fill="${[red, ochre, green][i % 3]}"/>`; }).join('');
    const folds = `<path d="M78,450 H550 M314,58 V842" stroke="#5b4426" stroke-width="2" opacity=".28"/><path d="M78,453 H550 M317,58 V842" stroke="#fff" stroke-width="2" opacity=".3"/>`;
    return b.under + `<g style="mix-blend-mode:multiply" opacity=".9">${stripes}</g>
      <g filter="url(#torn)"><rect x="78" y="58" width="472" height="784" fill="${cream}"/></g><rect x="78" y="58" width="472" height="784" filter="url(#paper)" style="mix-blend-mode:multiply" opacity=".8"/><rect x="80" y="60" width="468" height="780" filter="url(#blotch)" opacity=".16"/>
      <g filter="url(#chalk)" opacity=".95"><rect x="96" y="76" width="436" height="748" fill="none" stroke="${ink}" stroke-width="5"/></g>
      <g filter="url(#ink)"><rect x="106" y="86" width="416" height="728" fill="none" stroke="${red}" stroke-width="2"/>
        <g fill="${red}">${lines([['MERRY', 88, 0], ['COMPANY', 70, 74]], CX, 200, 'Rye')}</g><g fill="${ink}">${text('The', CX, 124, 32, 'Rye')}</g>
        <path d="M106,304 Q${CX},364 522,304" fill="none" stroke="${ink}" stroke-width="2.6"/>${bunting}
        <path d="M420,414 a28,28 0 1 0 24,42 a24,24 0 0 1 -24,-42Z" fill="${ochre}"/>${line}${washing}${wagon}<path d="M108,676 Q220,668 ${CX},676 T520,674" fill="none" stroke="${ink}" stroke-width="3"/>${grass}
        <g fill="${ink}">${lines([['or Nine Years in the Wardrobe Wagon', 25, 0], ['Hester Plumb', 34, 46]], CX, 742, FELLI)}</g></g>${folds}` + b.over;
  },

  // A working notebook: canvas boards gone dark with handling, a mended spine,
  // a paper label with the old name struck out for the new one, and string.
  'carters-road-book'() {
    const b = board('#9a8760', 'cloth', { scuffs: 1.8, blotches: .5 });
    seed = 613;
    const hand = 'Covered By Your Grace', pencil = '#2c2723';
    const mud = range(60).map(() => { const x = rnd(120, 600), y = 900 - rnd(0, 1) ** 2 * 230; return `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rnd(1.5, 8))}" ry="${f1(rnd(1.5, 6))}" opacity="${f1(rnd(.3, .8))}"/>`; }).join('');
    // Two-ply string: a dark cord with light twists along it.
    const string = d => `<path d="${d}" fill="none" stroke="#3a2a18" stroke-width="9" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#b79a6b" stroke-width="6.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#6d5331" stroke-width="6.5" stroke-dasharray="2 5"/>`;
    const stitch = range(15).map(i => `<path d="M${f1(86 + rnd(-2, 2))},${36 + i * 60} l22,${f1(rnd(8, 15))}" stroke="#c7b48c" stroke-width="3.4" stroke-linecap="round"/>`).join('');
    const corner = (y, d) => { const p = `M600,${y} H508 Q540,${y + 40 * d} 600,${y + 92 * d}Z`; return `<path d="${p}" fill="#4a3522"/><path d="${p}" filter="url(#leather)" style="mix-blend-mode:multiply"/><path d="M518,${y + 8 * d} Q548,${y + 44 * d} 592,${y + 80 * d}" fill="none" stroke="#a88e63" stroke-width="2.6" stroke-dasharray="8 7"/>`; };
    return b.under + `<rect width="100" height="${H}" fill="#4a3522"/><rect width="100" height="${H}" filter="url(#leather)" style="mix-blend-mode:multiply"/><path d="M100,0 V900" stroke="#1c130b" stroke-width="3" opacity=".7"/>${stitch}
      ${corner(0, 1)}${corner(900, -1)}
      <g fill="none" stroke="#2a1c0e" style="mix-blend-mode:multiply"><circle cx="452" cy="700" r="72" stroke-width="9" opacity=".34"/><circle cx="455" cy="702" r="66" stroke-width="2.5" opacity=".5"/><ellipse cx="180" cy="640" rx="60" ry="84" fill="#2a1c0e" stroke="none" opacity=".26" filter="url(#blur)"/></g>
      <g fill="#33240f" filter="url(#ink)">${mud}</g>
      <g transform="rotate(-1.6 350 290)"><g filter="url(#torn)"><rect x="160" y="150" width="380" height="286" fill="#d9c79c"/></g><rect x="160" y="150" width="380" height="286" filter="url(#paper)" style="mix-blend-mode:multiply" opacity=".8"/><rect x="162" y="152" width="376" height="282" filter="url(#blotch)" opacity=".3"/>
        <g filter="url(#ink)" fill="${pencil}">${text('Road Book', 350, 242, 90, hand)}<path d="M200,268 Q350,258 500,266" fill="none" stroke="${pencil}" stroke-width="3.5"/>
          ${text('Jos. Tranter', 318, 326, 46, hand, 'opacity=".72"')}<path d="M222,316 Q320,304 418,312 M226,324 Q330,314 412,320" fill="none" stroke="${pencil}" stroke-width="3.4" stroke-linecap="round"/>
          ${text('Danny', 384, 396, 66, hand)}</g></g>
      <g filter="url(#drop)">${string('M-6,556 Q200,566 344,558 T606,552')}
        ${string('M344,558 C300,510 252,528 268,558 C280,582 322,572 344,558 C390,512 440,530 424,562 C410,584 366,574 344,558')}${string('M344,558 C326,592 312,610 300,650')}${string('M344,558 C364,590 372,616 392,640')}<circle cx="344" cy="558" r="13" fill="#6d5331"/><circle cx="342" cy="556" r="9.5" fill="#b79a6b"/></g>` + b.over;
  },

  // Checked linen, worked by the grandmother herself: the star for the gate,
  // the moths for the curtains.
  'year-in-the-kitchen'() {
    const b = board('#e6dcc4', 'cloth', { scuffs: .2, blotches: .35 });
    const [red, blue, green] = ['#9b2f33', '#35506b', '#4e6b3c'];
    const check = range(10).map(i => `<rect x="${i * 64}" width="32" height="${H}"/>`).join('') + range(15).map(i => `<rect y="${i * 64}" width="${W}" height="32"/>`).join('');
    const st = (d, c, w = 5) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-dasharray="9 3" stroke-linecap="butt" stroke-linejoin="round"/>`;
    const star = [0, 3, 6, 2, 5, 1, 4].map((i, n) => (n ? 'L' : 'M') + polar(CX, 520, 104, i * 360 / 7 - 90)).join(' ') + 'Z';
    const moth = (x, y, r, k = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">
      ${[1, -1].map(d => `<g transform="scale(${d} 1)"><path d="M4,-10 C20,-46 62,-44 66,-26 C66,-8 34,6 4,4Z" fill="#c79a4b"/><path d="M4,4 C30,4 46,18 36,34 C24,44 8,28 4,12Z" fill="#a97a38"/>${st('M4,-10 C20,-46 62,-44 66,-26 C66,-8 34,6 4,4', '#5b3a1c', 3.5)}${st('M4,4 C30,4 46,18 36,34 C24,44 8,28 4,12', '#5b3a1c', 3.5)}<circle cx="42" cy="-22" r="8" fill="${blue}"/><circle cx="42" cy="-22" r="3.5" fill="#efe6cf"/><path d="M2,-18 Q8,-36 20,-42" fill="none" stroke="#5b3a1c" stroke-width="2.5"/></g>`).join('')}<ellipse rx="5" ry="22" cy="4" fill="#5b3a1c"/></g>`;
    const sprig = (x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r})">${st('M0,0 Q40,-14 84,0', green, 4)}${range(4).map(i => `<g transform="translate(${16 + i * 19} -5)"><path transform="rotate(-50)" d="${leaf(22, 5)}" fill="${green}"/><path transform="rotate(50)" d="${leaf(20, 5)}" fill="${green}"/></g>`).join('')}<circle cx="90" r="7" fill="${red}"/></g>`;
    return b.under + `<g fill="${red}" opacity=".42" style="mix-blend-mode:multiply">${check}</g><rect width="${W}" height="${H}" filter="url(#cloth)" style="mix-blend-mode:multiply" opacity=".5"/>
      <g filter="url(#drop)"><rect x="98" y="92" width="432" height="716" rx="10" fill="#efe6cf"/></g><rect x="98" y="92" width="432" height="716" rx="10" filter="url(#cloth)" style="mix-blend-mode:multiply" opacity=".75"/>
      ${st('M114,108 H514 V792 H114Z', blue, 5)}
      <g filter="url(#ink)"><g fill="${red}" stroke="${red}" stroke-width="2.2">${lines([['A Year in', 58, 0], ['the Kitchen', 58, 82]], CX, 206, 'Cedarville Cursive')}</g>
        ${st('M190,330 H438', green, 4)}
        <g fill="none" stroke-linejoin="round"><path d="${star}" stroke="#7a5a2c" stroke-width="13"/><path d="${star}" stroke="#c9a362" stroke-width="7" stroke-dasharray="9 2"/></g>
        ${moth(188, 396, -24, .82)}${moth(440, 396, 24, .82)}${sprig(206, 652, 24)}${`<g transform="translate(${2 * CX} 0) scale(-1 1)">${sprig(206, 652, 24)}</g>`}
        <g fill="${blue}" stroke="${blue}" stroke-width="1">${text('Marjory Oakes', CX, 754, 34, 'Cedarville Cursive')}</g></g>` + b.over;
  },
};

// Cuts places out of the village map along their outlines (village.json) and
// turns them into a mask to stamp the engraving through.
async function engrave({ id: ids, place: [x, y, w], lines }) {
  const { VILLAGE_PLACES, VILLAGE_MAP } = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/village.json')));
  const shape = ids.map(id => VILLAGE_PLACES.find(p => p.id === id).shape).join(' ');
  const pts = [...shape.matchAll(/(\d+),(\d+)/g)].map(m => [Number(m[1]), Number(m[2])]);
  const [left, top] = [0, 1].map(i => Math.min(...pts.map(p => p[i])) - 6);
  const [width, height] = [0, 1].map(i => Math.max(...pts.map(p => p[i])) + 6 - [left, top][i]);
  const size = { width: width * 6, height: height * 6 };
  const cut = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#000"/><path d="${shape}" fill="#fff" stroke="#fff" stroke-width="${lines ? 4 : 0}"/></svg>`);
  const solid = await sharp(cut).png().toBuffer();
  let art = sharp(path.join(DOCS, VILLAGE_MAP.image)).extract({ left, top, width, height }).greyscale().resize({ ...size, kernel: 'cubic' }).blur(2.2);
  art = lines ? art.linear(-9, 620) : art.linear(7, -300);
  const ink = await sharp(await art.toColourspace('srgb').png().toBuffer()).composite([{ input: solid, blend: 'multiply' }]).png().toBuffer();
  return { ink, place: [x, y, w, Math.round(w * height / width)] };
}

// ── Drawing them ──────────────────────────────────────────────────
const fontFace = (name, file, extra = '') => `@font-face{font-family:'${name}';src:url(data:font/woff2;base64,${fs.readFileSync(file).toString('base64')});${extra}}`;
const pkg = (id, weight = 400) => path.join(path.dirname(require.resolve(`@fontsource/${id}/package.json`)), `files/${id}-latin-${weight}-normal.woff2`);

(async () => {
  const own = f => path.join(DOCS, 'fonts', f);
  const css = [fontFace(FELL, own('im-fell-english-latin.woff2')), fontFace(FELLI, own('im-fell-english-italic-latin.woff2')), fontFace(CINZEL, own('cinzel-latin.woff2')), fontFace(DECO, own('cinzel-decorative-700-latin.woff2'), 'font-weight:700'),
    ...[['Special Elite', 'special-elite'], ['Rye', 'rye'], ['Limelight', 'limelight'], ['Pirata One', 'pirata-one'], ['Homemade Apple', 'homemade-apple'], ['Uncial Antiqua', 'uncial-antiqua'], ['Covered By Your Grace', 'covered-by-your-grace'], ['Cedarville Cursive', 'cedarville-cursive']].map(([n, id]) => fontFace(n, pkg(id)))].join('');
  const wanted = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  for (const [id, draw] of Object.entries(COVERS)) {
    if (wanted.length && !wanted.includes(id)) continue;
    const made = draw();
    let svg = made.svg || made;
    const tag = (png, [x, y, w, h], extra = '') => `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" href="data:image/png;base64,${png.toString('base64')}" ${extra}/>`;
    const tags = await Promise.all((made.pictures || []).map(async ({ file, drawing, box, place }) => {
      let img = sharp(path.join(DOCS, 'books', `${file}.webp`));
      if (box) { const [left, top, width, height] = box; img = img.extract({ left, top, width, height }); }
      const png = await (drawing ? img.greyscale().linear(1.75, -75) : img).png().toBuffer();
      return tag(png, place, box ? 'style="mix-blend-mode:multiply"' : '');
    }));
    // Each numbered spot gets its own picture; the rest go in together.
    svg = svg.replace('<!--PICTURES-->', tags.join('')).replace(/<!--PICTURE(\d)-->/g, (_, n) => tags[n]);
    for (const [n, art] of (made.art || []).entries()) {
      const { ink, place } = await engrave(art);
      svg = svg.replace(`<!--MAP${n}-->`, () => `<mask id="ink${n}">${tag(ink, place)}</mask><g filter="url(#foil)"><rect x="${place[0]}" y="${place[1]}" width="${place[2]}" height="${place[3]}" fill="url(#gold)" mask="url(#ink${n})"/></g>`);
    }
    await page.setContent(`<style>${css} body{margin:0} svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}${svg}</svg>`);
    await page.evaluate(() => document.fonts.ready);
    const shot = await page.screenshot();
    await sharp(shot).resize(480, 720).webp({ quality: 84 }).toFile(path.join(DOCS, 'books', id, 'cover.webp')).catch(async () => {
      fs.mkdirSync(path.join(DOCS, 'books', id), { recursive: true });
      await sharp(shot).resize(480, 720).webp({ quality: 84 }).toFile(path.join(DOCS, 'books', id, 'cover.webp'));
    });
    console.log(id);
  }
  await browser.close();
})();
