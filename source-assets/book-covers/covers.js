// Draws the covers of the books in the antique bookstore (docs/books/<id>/cover.webp).
//
//   cd source-assets/book-covers
//   npm install --no-save playwright sharp @fontsource/{special-elite,rye,limelight,pirata-one,homemade-apple,uncial-antiqua}
//   node covers.js              all of them, or: node covers.js gambling bargains
//
// Each cover is an SVG, 600 × 900, built from a material (leather, cloth,
// paper), its wear, and its decoration. Two use drawings from their own pages.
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
  <filter id="leather" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".09 .11" numOctaves="5" seed="4"/>
    <feDiffuseLighting surfaceScale="3.2" lighting-color="#fff" diffuseConstant="1.15"><feDistantLight azimuth="235" elevation="58"/></feDiffuseLighting></filter>
  <filter id="cloth" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".5 .04" numOctaves="2" seed="7" result="a"/>
    <feTurbulence type="fractalNoise" baseFrequency=".04 .5" numOctaves="2" seed="9" result="b"/><feBlend in="a" in2="b" mode="multiply"/>
    <feDiffuseLighting surfaceScale="2.4" lighting-color="#fff" diffuseConstant="1.1"><feDistantLight azimuth="225" elevation="60"/></feDiffuseLighting></filter>
  <filter id="paper" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="6" seed="12"/>
    <feDiffuseLighting surfaceScale="1.6" lighting-color="#fff" diffuseConstant="1.12"><feDistantLight azimuth="225" elevation="62"/></feDiffuseLighting></filter>
  <filter id="blotch" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".008 .006" numOctaves="4" seed="21"/>
    <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 3.4 0 0 -1.6"/></filter>
  <filter id="scuff" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".035 .16" numOctaves="4" seed="33"/>
    <feColorMatrix values="0 0 0 0 1  0 0 0 0 .9  0 0 0 0 .72  0 0 7 0 -4.4"/></filter>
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
    over: `<g style="mix-blend-mode:soft-light">${full(`filter="url(#scuff)" opacity="${scuffs}"`)}</g>` + full('fill="url(#vig)"') + (hinge ? full('fill="url(#hinge)"') : ''),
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

// A rose from above: rings of petals, each lying on the one outside it.
function rose(cx, cy, R, dark, light, edge) {
  let out = '';
  [[1, 7], [.8, 6], [.6, 5], [.41, 4], [.25, 3]].forEach(([k, n], ring) => {
    range(n).forEach(i => {
      const a = (i / n) * 360 + ring * 31;
      const r = R * k;
      out += `<g transform="translate(${cx} ${cy}) rotate(${f1(a)})"><path d="M0,0 C${f1(r * .15)},${f1(-r * .62)} ${f1(r * .8)},${f1(-r * .72)} ${f1(r * .97)},${f1(-r * .3)} C${f1(r * 1.05)},${f1(-r * .1)} ${f1(r * 1.05)},${f1(r * .12)} ${f1(r * .95)},${f1(r * .3)} C${f1(r * .8)},${f1(r * .66)} ${f1(r * .15)},${f1(r * .6)} 0,0Z" fill="${ring % 2 ? dark : light}" stroke="${edge}" stroke-width="${f1(R / 55)}"/><path d="M${f1(r * .45)},${f1(-r * .3)} Q${f1(r * .8)},0 ${f1(r * .45)},${f1(r * .3)}" fill="none" stroke="${edge}" stroke-opacity=".45" stroke-width="${f1(R / 80)}"/></g>`;
    });
  });
  return out + `<path d="M${cx - R * .1},${cy} a${R * .1},${R * .1} 0 1 1 ${R * .1},${R * .1} a${R * .06},${R * .06} 0 1 1 ${R * .02},${-R * .1}" fill="none" stroke="${edge}" stroke-width="${f1(R / 45)}"/>`;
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

// ── The covers ────────────────────────────────────────────────────
const COVERS = {
  // The mayor's official account: brown calf, the village stamped in gilt.
  history() {
    const b = board('#6b4423');
    const house = (x, y, w, h, lean) => `<path d="M${x},${y} L${x + lean},${y - h} L${x - 8 + lean},${y - h + 4} L${x + w * .45 + lean * 2},${y - h - w * .75} L${x + w + 9 + lean},${y - h + 2} L${x + w + lean},${y - h} L${x + w},${y}Z"/>`;
    const win = (x, y) => `<rect x="${x}" y="${y}" width="9" height="13" fill="#4a2d14"/>`;
    seed = 77;
    const village = house(168, 560, 62, 62, -4) + house(236, 560, 74, 92, 5) + house(402, 560, 68, 66, 6)
      + `<path d="M330,560 L333,372 L322,374 L352,268 L380,374 L370,372 L374,560Z"/><rect x="350" y="240" width="3" height="34"/>`
      + `<circle cx="352" cy="408" r="14" fill="#4a2d14"/><path d="M352,399 V408 L359,412" fill="none" stroke="url(#gold)" stroke-width="2.4"/>`
      + win(190, 520) + win(212, 512) + win(262, 502) + win(284, 488) + win(268, 530) + win(424, 520) + win(446, 510)
      + `<path d="M140,562 Q314,546 492,562 L492,568 Q314,553 140,568Z"/>`;
    return b.under + gilt(frame(42, 5) + frame(54, 1.5) + corners(FLEURON, 66)
      + lines([['A History', 58, 0], ['and Account of', 32, 46]], CX, 185, FELLI)
      + `<circle cx="446" cy="338" r="24"/><circle cx="436" cy="332" r="21" fill="#5b3a1d"/>` + village
      + lines([['Wickermoor', 60, 0], ['Hollow', 60, 60]], CX, 654, FELL)
      + `<path d="M230,742 H398" stroke="url(#gold)" stroke-width="2"/>`
      + lines([['Wendel Aldous Crane', 27, 0], ['Mayor', 22, 27]], CX, 776, FELLI)) + b.over;
  },

  // Rhymes and games: home-sewn green cloth and a child's chalk drawing.
  childlore() {
    const b = board('#3f6146', 'cloth', { scuffs: .25 });
    const child = (x, y, s, skirt, c) => `<g transform="translate(${x} ${y}) scale(${s})" stroke="${c}"><circle r="19" cy="-62"/><path d="M-7,-65 v2 M7,-65 v2 M-7,-55 q7,7 14,0"/>${skirt ? '<path d="M0,-43 L-24,8 H24Z M-9,8 V36 M9,8 V36"/>' : '<path d="M0,-43 V4 L-15,36 M0,4 L15,36"/>'}<path d="M0,-30 L-40,-18 M0,-30 L40,-18"/></g>`;
    const stitch = `<rect x="66" y="40" width="${W - 106}" height="${H - 80}" rx="14" fill="none" stroke="#e2c98f" stroke-width="5" stroke-dasharray="17 12" stroke-linecap="round"/>`;
    return b.under + `<g filter="url(#ink)">${stitch}</g>
      <g filter="url(#chalk)" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
        <g fill="#f6efd9" stroke="none">${lines([['Childlore', 86, 0]], CX, 176, 'Homemade Apple')}${lines([['of Druskenvald', 42, 0]], CX, 248, 'Homemade Apple')}</g>
        <path stroke="#f3d873" d="M470,300 a48,48 0 1 0 22,88 a58,58 0 0 1 -22,-88 M424,342 l-22,4 M428,372 l-18,14 M446,392 l-8,20"/>
        <path stroke="#f6efd9" d="M150,520 L142,410 L118,414 L196,314 L272,394 L250,398 L262,520Z M184,520 V462 H216 V520 M162,430 h26 v24 h-26z M212,424 h26 v24 h-26z M228,346 l2,-32 h18 l2,54"/>
        <path stroke="#cfd6e8" d="M240,300 q14,-16 0,-28 q-14,-14 4,-28"/>
        ${child(178, 690, 1, true, '#f0a58f')}${child(266, 700, .94, false, '#a9cfe6')}${child(350, 700, 1.02, true, '#f3d873')}${child(438, 690, .92, false, '#f6efd9')}
        <path stroke="#a7cc8c" d="M100,744 q14,-20 24,0 q12,-24 24,0 M214,752 q12,-20 22,0 q10,-18 20,0 M318,752 q14,-22 24,0 M476,744 q12,-22 24,0 q12,-18 22,0"/>
        <path stroke="#f0a58f" d="M390,476 q-14,-22 -28,-4 q-6,16 28,38 q34,-22 28,-38 q-14,-18 -28,4"/>
      </g>
      <g filter="url(#chalk)" fill="#f6efd9">${text('Caleb Wolcott', CX, 822, 30, 'Homemade Apple')}</g>` + b.over;
  },

  // A brother's travel journal: slate leather, a strap, the path in silver.
  'silver-path'() {
    const b = board('#4d5a68', 'leather', { scuffs: .9, blotches: .7 });
    const star = `<path d="${range(16).map(i => (i ? 'L' : 'M') + polar(CX, 246, i % 2 ? 13 : i % 4 ? 46 : 82, i * 22.5 - 90)).join(' ')}Z"/>`;
    const road = `M274,580 C372,560 408,528 330,500 C262,476 268,452 320,434 C354,422 350,402 ${CX},388`;
    return b.under + `<g filter="url(#blind)"><rect x="76" y="48" width="${W - 124}" height="${H - 96}" rx="10" fill="none" stroke="#000" stroke-width="5"/></g>
      <g filter="url(#foil)" fill="url(#silver)">${star}
        <path d="M128,392 L206,300 L250,352 L282,322 L${CX},376 L352,316 L384,350 L424,296 L502,392" fill="none" stroke="url(#silver)" stroke-width="4" stroke-linejoin="round"/>
        <path d="${road}" fill="none" stroke="url(#silver)" stroke-width="15" stroke-linecap="round"/>
        ${lines([['A Record of', 34, 0], ['The Silver Path', 58, 58], ['in Wickermoor Hollow', 32, 42]], CX, 650, FELLI)}
      </g>` + b.over + `
      <g filter="url(#drop)"><rect x="-10" y="800" width="${W + 20}" height="50" fill="#2b221b"/></g>
      <rect y="800" width="${W}" height="50" filter="url(#leather)" style="mix-blend-mode:multiply"/>
      <path d="M0,808 H600 M0,842 H600" stroke="#a08a68" stroke-width="2.5" stroke-dasharray="9 6"/>
      <g filter="url(#drop)" fill="none" stroke="url(#silver)" stroke-width="9"><rect x="396" y="786" width="66" height="78" rx="8"/><path d="M396,825 H470" stroke-width="6"/></g>
      ${range(4).map(i => `<circle cx="${300 - i * 34}" cy="825" r="4.5" fill="#0c0906"/>`).join('')}`;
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

  // The lord of the realm on his realm: midnight blue and silver, fans and rays.
  'on-druskenvald'() {
    const b = board('#231c40', 'cloth', { scuffs: .15, blotches: .3 });
    const rays = range(25).map(i => { const a = 180 + i * 7.5; const [x1, y1] = polar(CX, 560, 118, a); const [x2, y2] = polar(CX, 560, i % 2 ? 176 : 212, a); return `<path d="M${x1},${y1} L${x2},${y2}" stroke="url(#silver)" stroke-width="${i % 2 ? 2.5 : 5}"/>`; }).join('');
    const fan = range(5).map(i => `<path d="M0,${28 + i * 22} A${28 + i * 22},${28 + i * 22} 0 0 0 ${28 + i * 22},0" fill="none" stroke="url(#silver)" stroke-width="${i === 4 ? 5 : 2.5}"/>`).join('') + range(6).map(i => { const [x, y] = polar(0, 0, 114, i * 18); return `<path d="M0,0 L${x},${y}" stroke="url(#silver)" stroke-width="1.8"/>`; }).join('');
    const rect = (i, w) => `<rect x="${i + 28}" y="${i}" width="${W - i * 2 - 28}" height="${H - i * 2}" fill="none" stroke="url(#silver)" stroke-width="${w}"/>`;
    return b.under + `<g filter="url(#foil)" fill="url(#silver)">${rect(36, 6)}${rect(48, 2)}${corners(fan, 48)}${rays}
      <path d="M${CX - 100},560 A100,100 0 0 1 ${CX + 100},560Z"/>
      <path d="M96,560 H532 M96,570 H532" stroke="url(#silver)" stroke-width="3"/></g>
      <g fill="none" stroke="#1c1735" stroke-width="6">${[78, 56, 34].map(r => `<path d="M${CX - r},560 A${r},${r} 0 0 1 ${CX + r},560"/>`).join('')}</g>
      <g filter="url(#foil)" fill="url(#silver)">${lines([['ON', 44, 0], ['DRUSKENVALD', 57, 62]], CX, 642, 'Limelight')}
      ${lines([['PHILLIP DRUSKENVALD', 22, 0]], CX, 762, 'Limelight', 'letter-spacing="2"')}</g>` + b.over;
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

  // Nothing on it is straight: teal cloth and the crooked seed taking root.
  crookedness() {
    const b = board('#28545a', 'cloth', { scuffs: .4 });
    seed = 63;
    const ring = (r, w) => { const pts = range(72).map(i => { const a = i * 5; return polar(CX, 470, r * (1 + .07 * Math.sin(a * Math.PI / 60 + r / 30) + .045 * Math.sin(a * Math.PI / 36 + r / 17)), a); }); return `<path d="M${pts.join(' L')}Z" fill="none" stroke="url(#gold)" stroke-width="${w}" stroke-linejoin="round"/>`; };
    const roots = range(7).map(i => tree(CX + (i - 3) * 7, 500, 40, Math.PI / 2 + (i - 3) * -.27, 6, 3)).join('');
    const sprout = tree(CX - 2, 426, 42, -Math.PI / 2 - .25, 6, 3);
    return b.under + gilt(`<path d="M74,58 L548,34 L566,838 L58,868Z M90,76 L532,52 L548,822 L76,850Z" fill="none" stroke="url(#gold)" stroke-width="4"/>`
      + ring(206, 3) + ring(192, 1.6)
      + `<g fill="none" stroke="url(#gold)" stroke-linecap="round">${roots}${sprout}</g><path d="M${CX - 4},414 C${CX + 46},430 ${CX + 40},496 ${CX + 6},512 C${CX - 40},502 ${CX - 46},440 ${CX - 4},414Z"/><path d="M${CX + 2},426 C${CX - 16},456 ${CX + 18},474 ${CX},504" fill="none" stroke="#1d4045" stroke-width="5"/>`
      + `<g transform="rotate(-4 ${CX} 160)">${lines([['On the', 36, 0], ['Crookedness', 66, 64]], CX, 126, FELLI)}</g><g transform="rotate(3 ${CX} 730)">${lines([['of the World', 50, 0]], CX, 738, FELLI)}${lines([['Doctor Aldric Vorn', 27, 0]], CX, 794, FELLI)}</g>`) + b.over;
  },

  // A knight turned abbot: near-black leather, one rose, his initials.
  'renathyrs-journal'() {
    const b = board('#3d1014', 'leather', { scuffs: 1, blotches: .9 });
    const thorn = (x, y, d) => `<path d="M${x},${y} l${d * 17},-9 l${-d * 13},20Z"/>`;
    const sword = `<path d="M${CX - 9},470 L${CX - 6},742 L${CX},768 L${CX + 6},742 L${CX + 9},470Z"/><path d="M${CX},480 V740" stroke="#3a1013" stroke-width="2"/><path d="M${CX - 5},176 h10 v80 h-10z"/><circle cx="${CX}" cy="166" r="14"/><path d="M${CX - 84},262 Q${CX},238 ${CX + 84},262 L${CX + 80},276 Q${CX},256 ${CX - 80},276Z"/>`;
    const briar = side => `<path d="M${CX},748 C${CX + side * 130},700 ${CX + side * 170},600 ${CX + side * 150},480 C${CX + side * 138},400 ${CX + side * 170},330 ${CX + side * 178},290" fill="none" stroke="#000" stroke-width="7"/>` + [[118, 672, 1], [152, 600, -1], [156, 520, 1], [148, 440, -1], [160, 360, 1]].map(([x, y, d]) => thorn(CX + side * x, y, side * d)).join('')
      + [[140, 640, 20], [158, 480, -10], [152, 390, 200]].map(([x, y, r]) => `<g transform="translate(${CX + side * x} ${y}) scale(${side} 1) rotate(${r})"><path d="${leaf(46, 14)}"/></g>`).join('');
    return b.under + `<g filter="url(#blind)"><rect x="72" y="44" width="${W - 116}" height="${H - 88}" fill="none" stroke="#000" stroke-width="6"/>${briar(1)}${briar(-1)}</g>
      <g filter="url(#foil)" fill="url(#silver)" opacity=".9">${sword}</g>
      <g filter="url(#drop)">${rose(CX, 372, 104, '#6d0d14', '#8f1720', '#24060a')}</g>`
      + gilt(lines([['Renathyr’s Journal', 45, 0]], CX, 120, 'Pirata One') + lines([['M . R .', 34, 0]], CX, 824, FELL), 'opacity=".92"') + b.over;
  },

  // Scripture for the faithful: crimson velvet, gilt metalwork, a jewelled rose.
  'crimson-writings'() {
    const b = board('#9c1420', 'cloth', { scuffs: .1, blotches: .4 });
    const metal = (d, extra = '') => `<g filter="url(#drop)"><path d="${d}" fill="url(#gold)" stroke="#5f4015" stroke-width="2" ${extra}/></g>`;
    const gem = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r + 4}" fill="#6b4a1a"/><circle cx="${x}" cy="${y}" r="${r}" fill="#7d0812"/><ellipse cx="${x - r * .3}" cy="${y - r * .35}" rx="${r * .35}" ry="${r * .22}" fill="#ffc3c3" opacity=".85"/>`;
    const corner = corners(`<g filter="url(#drop)"><path d="M-14,-14 H128 C120,8 96,6 92,28 C110,40 96,62 76,52 C74,66 66,74 52,76 C62,96 40,110 28,92 C6,96 8,120 -14,128Z" fill="url(#gold)" stroke="#5f4015" stroke-width="2"/></g><path d="M6,6 H86 M6,6 V86 M12,12 L50,50" stroke="#6b4a1a" stroke-width="3" fill="none"/>${gem(34, 34, 12)}`, 50);
    const lobes = range(8).map(i => { const [x, y] = polar(CX, 455, 132, i * 45); return `<circle cx="${x}" cy="${y}" r="46"/>`; }).join('');
    const gems = range(8).map(i => { const [x, y] = polar(CX, 455, 150, i * 45); return gem(x, y, 11); }).join('');
    const pearls = range(40).map(i => { const [x, y] = polar(CX, 455, 116, i * 9); return `<circle cx="${x}" cy="${y}" r="4.4" fill="#f5e6c4" stroke="#6b4a1a"/>`; }).join('');
    return b.under + gilt(`<rect x="100" y="72" width="428" height="756" fill="none" stroke="url(#gold)" stroke-width="3"/>`) + corner
      + `<g filter="url(#drop)" fill="url(#gold)" stroke="#5f4015" stroke-width="2">${lobes}</g><circle cx="${CX}" cy="455" r="128" fill="url(#gold)"/><circle cx="${CX}" cy="455" r="108" fill="#3a0509"/>${pearls}${gems}
      ${rose(CX, 455, 92, '#8d0d18', '#c01b28', '#3a0509')}`
      + gilt(lines([['The Crimson', 55, 0]], CX, 218, 'Uncial Antiqua') + lines([['Writings', 66, 0]], CX, 722, 'Uncial Antiqua') + lines([['Collected by the faithful', 27, 0]], CX, 772, FELLI)) + b.over;
  },

  // Not a book at all: loose leaves folded in parchment and tied with twine.
  'monastery-notes'() {
    seed = 15;
    const sheet = (x, y, w, h, rot, c) => `<g transform="rotate(${rot} 300 450)"><g filter="url(#torn)"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/></g></g>`;
    const twine = d => `<path d="${d}" stroke="#2a1a0c" stroke-width="11" fill="none" opacity=".45" transform="translate(3 6)" filter="url(#blur3)"/><path d="${d}" stroke="#a5854f" stroke-width="9" fill="none"/><path d="${d}" stroke="#5f4522" stroke-width="9" fill="none" stroke-dasharray="3 6"/>`;
    const b = board('#4d4030', 'paper', { hinge: false, scuffs: .3 });
    return `<rect width="${W}" height="${H}" fill="#2b2118"/><rect width="${W}" height="${H}" filter="url(#cloth)" style="mix-blend-mode:multiply"/>`
      + sheet(48, 40, 506, 806, 3.2, '#a98a55') + sheet(46, 46, 506, 806, -2.6, '#bd9e66') + sheet(44, 44, 512, 812, .4, '#cfb27a')
      + `<rect x="44" y="44" width="512" height="812" filter="url(#paper)" style="mix-blend-mode:multiply" opacity=".8"/><rect x="44" y="44" width="512" height="812" filter="url(#blotch)" opacity=".16"/>
      <path d="M44,300 L556,292" stroke="#6d5128" stroke-width="2" opacity=".6"/><path d="M44,303 L556,295" stroke="#fff" stroke-width="2" opacity=".25"/>
      <g filter="url(#ink)" fill="#2c1b0b">${lines([['Notes', 88, 0], ['from the', 34, 66], ['Monastery', 60, 82]], 300, 184, 'Homemade Apple')}</g>
      <g transform="translate(300 730) rotate(14)" filter="url(#ink)" opacity=".8"><g transform="scale(1.5)">${rose(0, 0, 44, '#c2a266', '#cdb079', '#6e1713')}</g></g>`
      + twine('M-10,494 Q300,506 610,488') + twine('M-10,516 Q300,528 610,512')
      + twine('M306,510 C230,430 190,470 214,500 C236,522 280,514 306,510 C380,440 430,462 408,498 C390,524 340,516 306,510') + twine('M306,510 C290,560 262,590 250,622') + twine('M306,510 C330,556 350,574 356,612')
      + `<circle cx="306" cy="510" r="13" fill="#8a6b3a" stroke="#4b3516" stroke-width="3"/>`
      + `<rect width="${W}" height="${H}" fill="url(#vig)" opacity=".8"/>`;
  },
};

// ── Drawing them ──────────────────────────────────────────────────
const fontFace = (name, file, extra = '') => `@font-face{font-family:'${name}';src:url(data:font/woff2;base64,${fs.readFileSync(file).toString('base64')});${extra}}`;
const pkg = (id, weight = 400) => path.join(path.dirname(require.resolve(`@fontsource/${id}/package.json`)), `files/${id}-latin-${weight}-normal.woff2`);

(async () => {
  const own = f => path.join(DOCS, 'fonts', f);
  const css = [fontFace(FELL, own('im-fell-english-latin.woff2')), fontFace(FELLI, own('im-fell-english-italic-latin.woff2')), fontFace(CINZEL, own('cinzel-latin.woff2')), fontFace(DECO, own('cinzel-decorative-700-latin.woff2'), 'font-weight:700'),
    ...[['Special Elite', 'special-elite'], ['Rye', 'rye'], ['Limelight', 'limelight'], ['Pirata One', 'pirata-one'], ['Homemade Apple', 'homemade-apple'], ['Uncial Antiqua', 'uncial-antiqua']].map(([n, id]) => fontFace(n, pkg(id)))].join('');
  const wanted = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  for (const [id, draw] of Object.entries(COVERS)) {
    if (wanted.length && !wanted.includes(id)) continue;
    const made = draw();
    let svg = made.svg || made;
    if (made.pictures) {
      const tags = await Promise.all(made.pictures.map(async ({ file, drawing, box: [left, top, width, height], place: [x, y, w, h] }) => {
        const cropped = sharp(path.join(DOCS, 'books', `${file}.webp`)).extract({ left, top, width, height });
        const cut = await (drawing ? cropped.greyscale().linear(1.75, -75) : cropped).png().toBuffer();
        return `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" href="data:image/png;base64,${cut.toString('base64')}" style="mix-blend-mode:multiply"/>`;
      }));
      svg = svg.replace('<!--PICTURES-->', tags.join(''));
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
