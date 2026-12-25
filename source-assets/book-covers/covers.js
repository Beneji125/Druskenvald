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

  // The troupe on its last good night: a gilt proscenium, velvet drawn back, the
  // company against the footlights, and the painted face over all of them, with
  // the puppet's strings going up into the dark below it.
  'merry-company'() {
    const b = board('#4a1218', 'leather', { scuffs: .5 });
    seed = 77;
    const ink = '#120709';
    const stage = 'M92,258 Q92,206 150,204 Q200,150 314,146 Q428,150 478,204 Q536,206 536,258 V742 H92Z';
    // One curtain: folds as bands of light and dark, gathered by a cord.
    const fold = (i, n) => { const t = i / n, x = 86 + t * 128, foot = 86 + t * 78, tie = 88 + t * 44; return [x, tie, foot]; };
    const curtain = range(9).map(i => { const [a, b1, c] = fold(i, 9), [d, e, f] = fold(i + 1, 9); return `<path d="M${f1(a)},140 C${f1(a)},380 ${f1(b1 + 8)},430 ${f1(b1)},560 C${f1(b1)},620 ${f1(c)},660 ${f1(c)},752 H${f1(f)} C${f1(f)},660 ${f1(e)},620 ${f1(e)},560 C${f1(e + 8)},430 ${f1(d)},380 ${f1(d)},140Z" fill="url(#velvet)" stroke="#2a0409" stroke-width="1"/>`; }).join('')
      + `<path d="M84,548 Q112,566 136,548 L137,566 Q112,584 84,566Z" fill="url(#gold)"/><path d="M126,560 q8,14 3,30 M134,560 q10,16 8,34" stroke="url(#gold)" stroke-width="4" fill="none"/><path d="M122,588 h12 l3,34 h-18Z M137,592 h11 l4,32 h-17Z" fill="url(#gold)"/>`;
    const swag = range(5).map(i => { const x = 92 + i * 88.8; return range(5).map(k => `<path d="M${x},${148} Q${x + 44.4},${f1(262 - k * 22)} ${x + 88.8},148Z" fill="url(#velvet2)" stroke="#2a0409" stroke-width="1.2"/>`).join('') + `<path d="M${x},150 Q${x + 44.4},264 ${x + 88.8},150" fill="none" stroke="url(#gold)" stroke-width="4"/>${range(11).map(k => { const t = (k + .5) / 11; return `<path d="M${f1(x + t * 88.8)},${f1(150 + 4 * t * (1 - t) * 57)} v11" stroke="url(#gold)" stroke-width="2.6"/>`; }).join('')}`; }).join('');
    // The painted face: a sewn balloon, lit from the footlights.
    const gores = [-78, -42, 0, 42, 78].map(x => `<path d="M0,-112 Q${x * 1.55},0 0,112" fill="none" stroke="#5a3a22" stroke-width="1.6" opacity=".55"/>`).join('');
    const cracks = range(26).map(() => { const a = rnd(0, 360), r = rnd(30, 100), [x, y] = polar(0, 0, r, a); return `<path d="M${x},${y} l${f1(rnd(-9, 9))},${f1(rnd(-9, 9))} l${f1(rnd(-8, 8))},${f1(rnd(-8, 8))}" fill="none" stroke="#3a2416" stroke-width=".9" opacity=".6"/>`; }).join('');
    const eye = d => `<g transform="translate(${d * 40} -18)"><path d="M0,-46 Q10,-20 30,-4 Q10,8 0,44 Q-10,8 -30,-4 Q-10,-20 0,-46Z" fill="#23504c" opacity=".92"/><ellipse rx="19" ry="13" fill="#1a0a08"/><ellipse cy="3" rx="13" ry="8" fill="#d9a441"/><ellipse cy="5" rx="4.5" ry="7" fill="#120705"/><circle cx="-4" cy="1" r="2" fill="#fff3cf"/><path d="M-21,-4 Q0,-20 21,-4" fill="none" stroke="#1a0a08" stroke-width="5"/><path d="M${-22 * d},-46 Q${4 * d},-66 ${26 * d},-40" fill="none" stroke="#1a0a08" stroke-width="6" stroke-linecap="round"/></g>`;
    const teeth = range(12).map(i => { const x = -55 + i * 10, y = 30 + 22 * (1 - (x / 60) ** 2); return `<path d="M${x},${f1(y - 1)} h9.2 l-1.2,${f1(13 + 6 * (1 - (x / 60) ** 2))} h-6.8Z" fill="#e7d6a6" stroke="#3a1a10" stroke-width="1"/>`; }).join('');
    const tuft = d => range(9).map(i => { const [x, y] = polar(d * 96, -34, 26 + (i % 3) * 5, i * 40); return `<circle cx="${x}" cy="${y}" r="${f1(rnd(15, 22))}" fill="url(#hair)"/>`; }).join('');
    const face = `<g transform="translate(${CX} 366) scale(.98)">${tuft(-1)}${tuft(1)}<ellipse rx="108" ry="114" fill="url(#face)"/>${gores}
      <ellipse cx="-64" cy="26" rx="24" ry="20" fill="#a12a22" opacity=".45"/><ellipse cx="64" cy="26" rx="24" ry="20" fill="#a12a22" opacity=".45"/>${eye(-1)}${eye(1)}
      <path d="M-82,18 Q-60,34 0,50 Q60,34 82,18 Q74,92 0,98 Q-74,92 -82,18Z" fill="#7d1717"/><path d="M-68,30 Q0,66 68,30 Q56,82 0,86 Q-56,82 -68,30Z" fill="#160505"/>${teeth}
      <circle cy="14" r="19" fill="url(#nose)"/>${cracks}<ellipse rx="108" ry="114" fill="url(#faceShade)"/></g>`;
    const ribbons = [[-70, -168, '#8f2420'], [-44, -120, '#b98a3a'], [-20, -66, '#2f5a52'], [20, 70, '#8f2420'], [44, 126, '#2f5a52'], [70, 172, '#b98a3a']].map(([a, z, c], i) => `<path d="M${CX + a},458 C${CX + a * 1.7},510 ${CX + z * .55},530 ${CX + z * .9},566 S${CX + z * .7},${616 + (i % 2) * 14} ${CX + z},${640 + (i % 3) * 8}" fill="none" stroke="${c}" stroke-width="${8 - (i % 2) * 2}" stroke-linecap="round"/>`).join('');
    // The company, feet at 0.
    const bear = `<path d="M-30,0 L-31,-44 C-42,-60 -40,-84 -26,-92 C-28,-104 -22,-114 -14,-116 L-22,-138 C-10,-134 -5,-126 -4,-119 H4 C5,-126 10,-134 22,-138 L14,-116 C22,-114 28,-104 26,-92 C40,-84 42,-60 31,-44 L30,0 H8 L4,-26 H-4 L-8,0Z"/><path d="M-30,-84 C-52,-92 -56,-112 -50,-126 L-39,-122 C-42,-110 -36,-102 -22,-98Z M30,-84 C50,-78 56,-62 54,-46 L43,-46 C42,-58 38,-64 28,-66Z"/>`;
    const stork = `<path d="M-10,0 L-6,-78 H-2 L-5,0Z M12,0 L6,-78 H10 L17,0Z"/><path d="M-22,-96 C-16,-118 8,-120 14,-104 C16,-90 8,-74 0,-74 C-12,-74 -30,-80 -34,-92Z"/><path d="M6,-108 C16,-120 6,-136 14,-148 C20,-156 32,-154 33,-146 L66,-134 L31,-138 C24,-132 28,-116 16,-100Z"/>`;
    const house = `<path d="M-32,-30 L-36,-84 L-46,-82 L-12,-120 V-134 H0 V-128 L42,-86 L34,-84 L32,-30Z"/><path d="M-18,-32 L-26,-14 L-16,-2 M-16,-2 l-14,2 M-16,-2 l-2,3 M-16,-2 l12,2 M16,-32 L10,-14 L20,-2 M20,-2 l-14,2 M20,-2 l12,2" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><path d="M-9,-32 V-56 Q0,-66 9,-56 V-32Z M-26,-70 h11 v12 h-11Z M14,-70 h11 v12 h-11Z" fill="#f0b24f"/>`;
    const bee = `<path d="M-9,0 L-10,-26 C-28,-30 -30,-62 -14,-76 C-20,-92 -10,-104 0,-104 C10,-104 20,-92 14,-76 C30,-62 28,-30 10,-26 L9,0 H2 V-22 H-2 V0Z"/><path d="M-6,-102 Q-12,-120 -22,-122 M6,-102 Q12,-120 22,-122 M-20,-60 L-36,-68 L-42,-56 M-22,-48 L-38,-50 L-44,-38 M-18,-36 L-32,-32 L-36,-20 M20,-60 L36,-68 L42,-56 M22,-48 L38,-50 L44,-38 M18,-36 L32,-32 L36,-20" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M-20,-60 H20 M-22,-46 H22" stroke="#c98a2e" stroke-width="4"/>`;
    const bell = `<path d="M-34,-8 C-22,-20 -24,-62 -10,-74 C-20,-90 -10,-104 0,-104 C10,-104 20,-90 10,-74 C24,-62 22,-20 34,-8Z M-7,-8 V0 H-2 V-8Z M2,-8 V0 H7 V-8Z"/><path d="M-14,-62 L-38,-82 M14,-62 L38,-82" stroke="${ink}" stroke-width="6" stroke-linecap="round"/><path d="M-46,-74 q8,-18 16,0Z M30,-74 q8,-18 16,0Z"/>${range(6).map(i => `<circle cx="${-25 + i * 10}" cy="-16" r="2.6" fill="#e0a648"/>`).join('')}`;
    const book = `<path d="M0,-34 C-18,-46 -40,-44 -46,-38 L-44,-104 C-34,-110 -14,-108 0,-98 C14,-108 34,-110 44,-104 L46,-38 C40,-44 18,-46 0,-34Z"/><path d="M-10,-38 L-13,0 H-5 L-2,-34 L5,0 H13 L9,-38Z"/><path d="M0,-96 V-38 M-36,-92 Q-20,-96 -8,-88 M-36,-80 Q-20,-84 -8,-76 M8,-88 Q20,-96 36,-92 M8,-76 Q20,-84 36,-80" fill="none" stroke="#c98a2e" stroke-width="2.4"/>`;
    const troupe = [[stork, 192, 684, 1.06], [house, 410, 682, .92], [bear, 228, 700, .8], [bell, 274, 700, .82], [bee, 366, 700, .8], [book, 446, 700, .74]].map(([s, x, y, k]) => `<ellipse cx="${x}" cy="${y + 1}" rx="${34 * k}" ry="5" opacity=".6"/><g transform="translate(${x} ${y}) scale(${k})">${s}</g>`).join('');
    const puppet = `<g transform="translate(${CX + 4} 662)"><path d="M-16,-46 L-9,-188 M0,-62 V-190 M18,-40 L10,-188" stroke="#ffe6a8" stroke-width="1" opacity=".75"/><g fill="#a3231f" stroke="${ink}" stroke-width="1.6"><path d="M-9,-46 C-26,-64 -30,-46 -27,-38 M9,-46 C26,-64 30,-46 27,-38 M-8,-46 C-8,-70 8,-70 8,-46"/><circle cx="-27" cy="-37" r="3" fill="#e9bd5c"/><circle cx="27" cy="-37" r="3" fill="#e9bd5c"/><circle cy="-64" r="3" fill="#e9bd5c"/><path d="M-10,-30 L10,-30 L13,0 H-13Z"/><path d="M0,-30 L10,-30 L13,0 H0Z" fill="#d9a441"/><path d="M-14,-31 L-7,-22 L0,-31 L7,-22 L14,-31Z" fill="#efe2c0"/></g>
      <circle cy="-41" r="9.5" fill="#efe2c0" stroke="${ink}" stroke-width="1.6"/><circle cx="-3" cy="-42" r="1.4"/><circle cx="3" cy="-42" r="1.4"/><path d="M-4,-37 Q0,-34 4,-37" fill="none" stroke="${ink}"/><path d="M-11,-26 L-22,-34 L-16,-46 M11,-26 L24,-26 L18,-40 M-7,0 L-14,16 L-24,16 M7,0 L6,20 L15,26" fill="none" stroke="#a3231f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    const lamps = range(9).map(i => { const x = 128 + i * 46.5; return `<ellipse cx="${x}" cy="708" rx="30" ry="34" fill="url(#lamp)"/><path d="M${x - 13},730 Q${x},698 ${x + 13},730Z" fill="url(#gold)" stroke="${ink}" stroke-width="1.5"/>`; }).join('');
    const scroll = `<path d="M0,0 C44,2 62,34 40,52 C24,64 6,48 18,36 C24,30 32,36 28,42 M0,0 C2,44 34,62 52,40" fill="none" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/><path transform="rotate(45)" d="${leaf(52, 11)}"/><circle cx="8" cy="8" r="7"/>`;
    return b.under + `<defs><clipPath id="stage"><path d="${stage}"/></clipPath>
        <linearGradient id="velvet"><stop offset="0" stop-color="#3b060c"/><stop offset=".35" stop-color="#8c1a20"/><stop offset=".55" stop-color="#c23a33"/><stop offset="1" stop-color="#43070d"/></linearGradient>
        <linearGradient id="velvet2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b060c"/><stop offset=".7" stop-color="#8c1a20"/><stop offset="1" stop-color="#b8332d"/></linearGradient>
        <radialGradient id="glow" cx=".5" cy=".86" r=".75"><stop offset="0" stop-color="#ffc765"/><stop offset=".3" stop-color="#c8702c"/><stop offset=".62" stop-color="#4a2030"/><stop offset="1" stop-color="#120a18"/></radialGradient>
        <radialGradient id="lamp"><stop offset="0" stop-color="#fff0b8" stop-opacity=".95"/><stop offset=".4" stop-color="#ffc45c" stop-opacity=".5"/><stop offset="1" stop-color="#ff9d3c" stop-opacity="0"/></radialGradient>
        <radialGradient id="face" cx=".5" cy=".85" r=".95"><stop offset="0" stop-color="#ffeebf"/><stop offset=".45" stop-color="#dcc596"/><stop offset="1" stop-color="#75604a"/></radialGradient>
        <radialGradient id="faceShade" cx=".5" cy=".62" r=".62"><stop offset=".6" stop-color="#14060a" stop-opacity="0"/><stop offset="1" stop-color="#14060a" stop-opacity=".72"/></radialGradient>
        <radialGradient id="nose" cx=".4" cy=".65" r=".7"><stop offset="0" stop-color="#f0644e"/><stop offset=".6" stop-color="#ab201d"/><stop offset="1" stop-color="#4a0a0c"/></radialGradient>
        <radialGradient id="hair" cx=".5" cy=".8" r=".8"><stop offset="0" stop-color="#d9572e"/><stop offset="1" stop-color="#5a1410"/></radialGradient></defs>
      <g clip-path="url(#stage)"><rect x="80" y="130" width="470" height="630" fill="url(#glow)"/>
        <path d="M92,668 H536 V742 H92Z" fill="#3a1c12"/>${range(12).map(i => `<path d="M${CX + (i - 5.5) * 34},668 L${CX + (i - 5.5) * 62},742" stroke="#1b0b08" stroke-width="2"/>`).join('')}<path d="M92,668 H536" stroke="#f3b45a" stroke-width="1.5" opacity=".6"/>
        <g opacity=".8">${ribbons}</g><g filter="url(#drop)">${face}</g><g fill="${ink}">${troupe}</g>
        <ellipse cx="${CX}" cy="690" rx="62" ry="13" fill="#ffe3a0" opacity=".55"/>${puppet}${lamps}
        <g filter="url(#drop)">${curtain}</g><g filter="url(#drop)" transform="translate(${2 * CX} 0) scale(-1 1)">${curtain}</g><g filter="url(#drop)">${swag}</g>
        <rect x="80" y="130" width="470" height="630" filter="url(#paper)" style="mix-blend-mode:multiply" opacity=".55"/></g>`
      + gilt(frame(30, 5) + frame(41, 1.6) + [[78, 1], [W - 50, -1]].map(([x, d]) => `<g transform="translate(${x} ${H - 50}) scale(${d} -1)">${scroll}</g>`).join('') + `<path d="${stage}" fill="none" stroke="url(#gold)" stroke-width="9"/><path d="${stage}" transform="translate(${CX} 450) scale(1.036 1.028) translate(${-CX} -450)" fill="none" stroke="url(#gold)" stroke-width="2"/>`
        + lines([['The Merry Company', 42, 0]], CX, 112, 'Rye') + lines([['Nine Years in the Wardrobe Wagon', 27, 0], ['Hester Plumb', 29, 38]], CX, 790, FELLI)) + b.over;
  },

  // A pocket book from under the seat of a cart: oiled hide, a night on the road
  // tooled and painted into it, a strap to hold it shut and three coppers
  // pushed in behind the strap.
  'carters-road-book'() {
    const b = board('#7a4f2c', 'leather', { scuffs: 1.6, blotches: .55 });
    seed = 313;
    const dark = '#140c08';
    const panel = 'M104,232 H524 V640 H104Z';
    const bare = (x, y, len, w, lean = 0) => `<g stroke="${dark}" fill="none" stroke-linecap="round">${tree(x, y, len, -Math.PI / 2 + lean, w, 5)}</g>`;
    const pines = (y, n, h, c) => range(n).map(i => { const x = 92 + i * (448 / (n - 1)) + rnd(-8, 8), k = h * rnd(.7, 1.25); return `<path d="M${f1(x)},${f1(y - k)} L${f1(x + k * .1)},${f1(y - k * .62)} L${f1(x + k * .06)},${f1(y - k * .62)} L${f1(x + k * .17)},${f1(y - k * .3)} L${f1(x + k * .1)},${f1(y - k * .3)} L${f1(x + k * .24)},${y + 8} H${f1(x - k * .24)} L${f1(x - k * .1)},${f1(y - k * .3)} L${f1(x - k * .17)},${f1(y - k * .3)} L${f1(x - k * .06)},${f1(y - k * .62)} L${f1(x - k * .1)},${f1(y - k * .62)}Z" fill="${c}"/>`; }).join('');
    const horse = `<path d="M0,-52 C12,-60 42,-53 56,-57 C64,-66 72,-82 83,-90 L85,-98 L90,-90 C97,-86 105,-74 109,-66 C109,-59 103,-57 98,-61 C92,-66 88,-67 86,-65 C84,-54 79,-44 75,-36 L82,-20 L77,0 H69 L73,-18 L64,-32 L60,-16 L51,-2 L44,-4 L53,-18 L53,-31 C44,-26 28,-26 20,-30 L14,-16 L19,0 H11 L5,-16 L6,-28 L-3,-18 L-8,0 H-16 L-11,-20 L-8,-34 C-13,-44 -8,-50 0,-52Z"/><path d="M-5,-49 C-19,-45 -21,-26 -17,-12 C-12,-24 -10,-34 -4,-42Z M57,-59 C66,-70 72,-86 83,-92 L78,-76 L70,-66 L62,-54Z"/>`;
    const wheel = (x, y, r) => `<g fill="none" stroke="${dark}"><circle cx="${x}" cy="${y}" r="${r}" stroke-width="5"/><circle cx="${x}" cy="${y}" r="4" stroke-width="5"/>${range(8).map(i => { const [a, c] = polar(x, y, r, i * 45 + 12); return `<path d="M${x},${y} L${a},${c}" stroke-width="2.6"/>`; }).join('')}</g>`;
    const cart = `<g transform="translate(196 588) rotate(-3)"><g transform="translate(130 0) scale(.92)">${horse}</g><g transform="translate(116 4)">${horse}</g>
      <path d="M-42,-34 H92 L100,-52 H-50Z"/><path d="M-46,-52 C-50,-112 -34,-122 8,-122 C46,-122 60,-114 58,-52Z"/>${[-22, 4, 32].map(x => `<path d="M${x},-52 Q${x - 4},-104 ${x + 2},-121" stroke="#4a3421" stroke-width="1.8" fill="none"/>`).join('')}
      <path d="M66,-52 C62,-76 66,-90 76,-92 C74,-104 82,-110 90,-106 C96,-102 95,-94 91,-91 C98,-84 100,-70 98,-60 L108,-52 H66Z"/><path d="M70,-104 L102,-100 L96,-106 L94,-116 L80,-117 L78,-108Z"/><path d="M96,-76 L112,-70 M112,-70 Q160,-52 196,-60 M92,-40 H138" stroke="${dark}" stroke-width="3" fill="none"/>
      <path d="M104,-52 V-112 Q104,-122 116,-120" stroke="${dark}" stroke-width="3.4" fill="none"/>${wheel(-20, -20, 24)}${wheel(66, -16, 20)}
      <path d="M-36,-46 L14,-40" stroke="#b28a52" stroke-width="3.4"/><path d="M10,-52 Q24,-50 26,-32 Q16,-34 8,-32 L12,-41Z" fill="#c9b48c" stroke="${dark}"/></g>`;
    const lantern = `<g transform="translate(318 466)"><circle r="96" fill="url(#lampglow)"/><path d="M-7,-9 H7 L9,10 H-9Z" fill="#ffe9a6" stroke="${dark}" stroke-width="2.5"/><path d="M-8,-9 L0,-18 L8,-9Z M-10,10 H10 V14 H-10Z" fill="${dark}"/></g>`;
    const eyes = [[142, 470, 1], [166, 498, .7], [480, 438, .9], [502, 492, 1.1], [456, 484, .7]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#ffae3c"><ellipse cx="-6" rx="4" ry="2.6"/><ellipse cx="6" rx="4" ry="2.6"/></g>`).join('');
    const girl = `<g transform="translate(468 562)" fill="#d8cda8" opacity=".95"><circle cy="-52" r="5.5"/><path d="M-5,-47 H5 L12,-2 Q0,3 -12,-2Z"/><path d="M4,-42 L20,-52" stroke="#d8cda8" stroke-width="3" stroke-linecap="round"/></g><path d="M444,572 L450,548 L460,554 L466,546 L476,554 L486,548 L494,574Z" fill="${dark}"/>`;
    const scene = `<g clip-path="url(#pane)"><rect x="100" y="228" width="430" height="416" fill="url(#night)"/>
      ${range(34).map(() => `<circle cx="${f1(rnd(108, 520))}" cy="${f1(rnd(238, 390))}" r="${f1(rnd(.7, 1.8))}" fill="#f0dfb0" opacity="${f1(rnd(.4, .9))}"/>`).join('')}
      <circle cx="404" cy="312" r="92" fill="url(#moonhalo)"/><path d="M424,262 A52,52 0 1 0 446,346 A44,44 0 1 1 424,262Z" fill="#f2dca2"/>
      <path d="M100,424 L150,372 L186,398 L240,346 L292,404 L338,376 L392,414 L446,370 L530,428 V644 H100Z" fill="#3a3f45"/><path d="M240,346 L292,404 L268,392 L258,400 L246,376Z M150,372 L186,398 L168,394 L160,402Z M446,370 L486,396 L464,392 L456,402Z" fill="#6d706a" opacity=".6"/>
      ${pines(462, 17, 62, '#23292b')}<path d="M100,452 Q220,430 330,456 T530,446 V644 H100Z" fill="#23292b"/><path d="M100,470 Q250,440 530,476 V540 H100Z" fill="url(#mist)"/>
      ${pines(520, 13, 96, '#161a19')}<path d="M100,528 Q300,500 530,530 V644 H100Z" fill="#161512"/>
      <path d="M372,512 C420,522 360,540 300,552 C190,574 130,600 108,644 H470 C450,606 400,580 420,556 C432,542 440,520 384,511Z" fill="#6a4d2c"/><path d="M372,512 C420,522 360,540 300,552 C190,574 130,600 108,644 M470,644 C450,606 400,580 420,556 C432,542 440,520 384,511" fill="none" stroke="#a98250" stroke-width="2" opacity=".7"/>
      <path d="M250,644 C270,612 330,590 372,560 M330,644 C340,612 372,594 392,566" fill="none" stroke="#33220f" stroke-width="4" opacity=".7"/>${eyes}
      ${lantern}<g fill="${dark}">${cart}</g>${bare(104, 650, 78, 20, -.02)}${bare(532, 650, 74, 18, .02)}${girl}
      <path d="M100,644 V622 Q140,606 170,626 T240,634 T300,644Z" fill="#0d0906"/><path d="M300,644 Q400,618 530,614 V644Z" fill="#0d0906"/></g>`;
    const rope = range(2).map(k => `<rect x="${96 - k * 10}" y="${224 - k * 10}" width="${436 + k * 20}" height="${424 + k * 20}" rx="${6 + k * 4}" fill="none" stroke="${k ? '#1d1008' : 'url(#brass)'}" stroke-width="${k ? 3 : 6}" ${k ? '' : 'stroke-dasharray="11 3"'}/>`).join('');
    const coin = (x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r})" filter="url(#drop)"><circle r="35" fill="url(#copper)"/><circle r="33" fill="none" stroke="#f0b682" stroke-width="2"/><circle r="27" fill="none" stroke="#5c2c12" stroke-width="2.5" stroke-dasharray="2.5 3.5"/><path d="M8,-19 a20,20 0 1 0 6,34 a17,17 0 0 1 -6,-34Z" fill="#6b3315"/><path d="M12,-4 l3,5 l6,1 l-5,4 l1,6 l-5,-3" fill="#6b3315"/></g>`;
    const strap = `<g filter="url(#drop)"><path d="M0,716 H600 V782 H0Z" fill="#4b2c17"/></g><path d="M0,716 H600 V782 H0Z" filter="url(#leather)" style="mix-blend-mode:multiply"/><path d="M0,716 H600 M0,782 H600" stroke="#1d1008" stroke-width="3"/><path d="M0,726 H600 M0,772 H600" stroke="#c19a63" stroke-width="3" stroke-dasharray="11 7"/>
      ${[404, 440, 476].map(x => `<ellipse cx="${x}" cy="749" rx="6" ry="5" fill="#120904"/>`).join('')}
      <g filter="url(#drop)"><path fill-rule="evenodd" d="M286,700 H366 Q376,700 376,710 V788 Q376,798 366,798 H286 Q276,798 276,788 V710 Q276,700 286,700Z M294,716 V782 H360 V716Z" fill="url(#brass)" stroke="#3d270e" stroke-width="2"/><path d="M284,745 H384 Q394,749 384,753 H284Z" fill="url(#brass)" stroke="#3d270e" stroke-width="1.5"/></g>`;
    const stud = (x, y) => `<circle cx="${x}" cy="${y}" r="9" fill="url(#brass)" stroke="#2b190a" stroke-width="2"/><circle cx="${x - 2.5}" cy="${y - 3}" r="2.4" fill="#fff2c4"/>`;
    return b.under + `<defs><clipPath id="pane"><path d="${panel}"/></clipPath>
        <linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2230"/><stop offset=".4" stop-color="#454a4c"/><stop offset=".62" stop-color="#8d7647"/><stop offset="1" stop-color="#3a2a18"/></linearGradient>
        <linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9b684" stop-opacity="0"/><stop offset=".5" stop-color="#c9b684" stop-opacity=".42"/><stop offset="1" stop-color="#c9b684" stop-opacity="0"/></linearGradient>
        <radialGradient id="moonhalo"><stop offset=".3" stop-color="#f2dca2" stop-opacity=".45"/><stop offset="1" stop-color="#f2dca2" stop-opacity="0"/></radialGradient>
        <radialGradient id="lampglow"><stop offset="0" stop-color="#ffe7a0"/><stop offset=".22" stop-color="#ffbe58" stop-opacity=".72"/><stop offset="1" stop-color="#ff9a34" stop-opacity="0"/></radialGradient>
        <linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6f5120"/><stop offset=".3" stop-color="#e2c077"/><stop offset=".55" stop-color="#94702f"/><stop offset=".8" stop-color="#cfa656"/><stop offset="1" stop-color="#5f4418"/></linearGradient>
        <radialGradient id="copper" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#eda36c"/><stop offset=".5" stop-color="#b0632f"/><stop offset="1" stop-color="#5a2a12"/></radialGradient></defs>
      <rect x="76" y="34" width="488" height="832" rx="14" fill="none" stroke="#c19a63" stroke-width="3.6" stroke-dasharray="12 8" stroke-linecap="round"/>
      <g filter="url(#drop)"><path d="${panel}" fill="${dark}"/></g>${scene}<path d="${panel}" filter="url(#leather)" style="mix-blend-mode:multiply" opacity=".7"/>${rope}${stud(92, 220)}${stud(536, 220)}${stud(92, 652)}${stud(536, 652)}
      <g filter="url(#blind)"><g fill="#000">${lines([['ROAD BOOK', 66, 0]], CX, 138, FELL)}</g></g><g filter="url(#foil)" fill="url(#brass)">${lines([['ROAD BOOK', 66, 0]], CX, 138, FELL)}<rect x="140" y="174" width="144" height="3.5"/><rect x="344" y="174" width="144" height="3.5"/><path d="M${CX},164 l12,12 l-12,12 l-12,-12Z"/></g>
      ${coin(150, 706, -20)}${coin(196, 698, 12)}${coin(240, 708, 40)}${strap}
      <g filter="url(#ink)" fill="#1d1008">${text('J. Tranter, carter', CX, 838, 40, 'Covered By Your Grace')}</g>` + b.over;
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
