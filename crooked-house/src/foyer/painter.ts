// Paints the foyer's portraits: the families the house has eaten, generation
// after generation. Each is painted stroke by stroke onto a canvas (no
// image files): a dark ground, sitters in their best, faces lit from one
// side, the eye sockets left for the eyes (eyes.ts draws them, so they can
// follow you), then varnish gone brown, craquelure, flaking.
//
// Deterministic: the same seed paints the same family.

export interface Eye { u: number; v: number; r: number }      // in the painting's 0..1 square (v down)
export interface Painting { x: number; y: number; w: number; h: number; eyes: Eye[]; kind: 'family' | 'single' }

function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const SKIN = ['#d8c1a6', '#cdb093', '#e2ccb4', '#b8977a', '#c9a98d', '#d9bfa0'];
const HAIR = ['#1c140e', '#2e1f14', '#3a2a1a', '#554536', '#8a7a68', '#c8c2b6', '#5a3018', '#7a5a2a'];
const CLOTH = ['#1a1714', '#20262a', '#2c1a1c', '#1d2a22', '#2e2a24', '#3a2e3a', '#252018'];
const GROUND = [['#2a2418', '#0e0c08'], ['#1e2a22', '#080c0a'], ['#3a1e1a', '#100806'], ['#2a2a30', '#0a0a0e'], ['#34301e', '#0f0d07']];

type Ctx = CanvasRenderingContext2D;

// A soft, brushy oval: many small overlapping strokes so edges aren't clean.
function daub(ctx: Ctx, rand: () => number, cx: number, cy: number, rx: number, ry: number, color: string, n = 60, alpha = 0.22) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.9, ry * 0.9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand());
    const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
    ctx.beginPath(); ctx.ellipse(x, y, rx * (0.12 + rand() * 0.2), ry * (0.06 + rand() * 0.12), rand() * Math.PI, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function shadeColor(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) * k)), g = Math.min(255, Math.max(0, ((n >> 8) & 255) * k)), b = Math.min(255, Math.max(0, (n & 255) * k));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

interface Sitter { x: number; head: number; scale: number; skin: string; hair: string; cloth: string; collar: boolean; female: boolean; old: boolean; child: boolean }

function paintSitter(ctx: Ctx, rand: () => number, s: Sitter, W: number, H: number, light: number, eyes: Eye[], opts: { grin?: boolean; weeping?: boolean; noEyes?: boolean } = {}) {
  const hx = s.x * W, hy = s.head * H, hr = 0.085 * W * s.scale;
  // body: shoulders and dark clothes, down out of the frame
  ctx.save();
  ctx.fillStyle = s.cloth;
  ctx.beginPath();
  const sh = hr * (s.child ? 1.9 : 2.5);
  ctx.moveTo(hx - sh, H * 1.05);
  ctx.quadraticCurveTo(hx - sh * 1.05, hy + hr * 1.6, hx - hr * 0.55, hy + hr * 1.15);
  ctx.lineTo(hx + hr * 0.55, hy + hr * 1.15);
  ctx.quadraticCurveTo(hx + sh * 1.05, hy + hr * 1.6, hx + sh, H * 1.05);
  ctx.closePath(); ctx.fill();
  // the light side of the coat
  const g = ctx.createLinearGradient(hx - sh, 0, hx + sh, 0);
  g.addColorStop(light > 0 ? 1 : 0, 'rgba(255,240,210,0.08)'); g.addColorStop(0.5, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fill();
  if (s.collar) {
    ctx.fillStyle = 'rgba(214,204,182,0.85)';
    ctx.beginPath(); ctx.moveTo(hx - hr * 0.6, hy + hr * 1.1); ctx.lineTo(hx, hy + hr * (s.female ? 1.9 : 1.55)); ctx.lineTo(hx + hr * 0.6, hy + hr * 1.1); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // neck
  daub(ctx, rand, hx, hy + hr * 0.95, hr * 0.38, hr * 0.4, shadeColor(s.skin, 0.75), 12);
  // hair behind
  if (s.female && !s.child) daub(ctx, rand, hx, hy - hr * 0.1, hr * 1.25, hr * 1.25, s.hair, 50);
  // face
  daub(ctx, rand, hx, hy, hr * 0.92, hr * 1.32, s.skin, 70, 0.18);
  // modelling: the far side of the face falls into shadow
  ctx.save();
  const fg = ctx.createLinearGradient(hx - hr, 0, hx + hr, 0);
  fg.addColorStop(light > 0 ? 0 : 1, 'rgba(0,0,0,0)');
  fg.addColorStop(light > 0 ? 1 : 0, 'rgba(20,10,5,0.55)');
  ctx.fillStyle = fg;
  ctx.beginPath(); ctx.ellipse(hx, hy, hr * 0.92, hr * 1.32, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // hair on top
  daub(ctx, rand, hx, hy - hr * 0.85, hr * (s.old ? 0.95 : 1.05), hr * (s.female ? 0.55 : 0.42), s.hair, 40);
  if (s.old && !s.female) { ctx.save(); ctx.globalAlpha = 0.4; daub(ctx, rand, hx, hy + hr * 0.75, hr * 0.6, hr * 0.35, '#b8b2a6', 25); ctx.restore(); }   // whiskers
  // the eyes' sockets (the eyes themselves are drawn live)
  const ey = hy - hr * 0.12, ex = hr * 0.38, er = hr * 0.17 * (s.child ? 1.15 : 1);
  for (const sx of [-1, 1]) {
    // deep sockets: the eyes look out from shadow
    ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = shadeColor(s.skin, 0.32);
    ctx.beginPath(); ctx.ellipse(hx + sx * ex, ey - er * 0.15, er * 1.75, er * 1.35, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.5; ctx.strokeStyle = shadeColor(s.skin, 0.35); ctx.lineWidth = er * 0.5;
    ctx.beginPath(); ctx.moveTo(hx + sx * ex - er * 1.6, ey - er * 1.3); ctx.quadraticCurveTo(hx + sx * ex, ey - er * 1.9, hx + sx * ex + er * 1.6, ey - er * 1.25); ctx.stroke();
    ctx.restore();
    if (!opts.noEyes) eyes.push({ u: (hx + sx * ex) / W, v: ey / H, r: er / W });
  }
  // nose, mouth
  ctx.save();
  ctx.strokeStyle = shadeColor(s.skin, 0.5); ctx.lineWidth = Math.max(1, hr * 0.06);
  ctx.beginPath(); ctx.moveTo(hx + light * hr * 0.05, hy - hr * 0.05); ctx.lineTo(hx + light * hr * 0.12, hy + hr * 0.3); ctx.lineTo(hx - light * hr * 0.05, hy + hr * 0.36); ctx.stroke();
  if (opts.grin) {
    // the wide, empty grin: no teeth at all
    ctx.fillStyle = '#060303';
    ctx.beginPath(); ctx.moveTo(hx - hr * 0.62, hy + hr * 0.5);
    ctx.quadraticCurveTo(hx, hy + hr * 1.05, hx + hr * 0.62, hy + hr * 0.5);
    ctx.quadraticCurveTo(hx, hy + hr * 0.7, hx - hr * 0.62, hy + hr * 0.5); ctx.fill();
    ctx.strokeStyle = 'rgba(120,40,40,0.5)'; ctx.lineWidth = hr * 0.05; ctx.stroke();
  } else {
    ctx.strokeStyle = shadeColor(s.skin, 0.42); ctx.lineWidth = Math.max(1, hr * 0.07);
    ctx.beginPath(); ctx.moveTo(hx - hr * 0.3, hy + hr * 0.6); ctx.quadraticCurveTo(hx, hy + hr * (0.56 + rand() * 0.06), hx + hr * 0.3, hy + hr * 0.6); ctx.stroke();
  }
  if (opts.weeping) {
    ctx.strokeStyle = 'rgba(220,225,230,0.35)'; ctx.lineWidth = hr * 0.06;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx + sx * ex, ey + er); ctx.quadraticCurveTo(hx + sx * ex * 1.1, hy + hr * 0.5, hx + sx * ex * 0.9, hy + hr * 1.1); ctx.stroke(); }
  }
  ctx.restore();
}

function ground(ctx: Ctx, rand: () => number, W: number, H: number) {
  const [a, b] = GROUND[Math.floor(rand() * GROUND.length)];
  const g = ctx.createRadialGradient(W * (0.3 + rand() * 0.4), H * 0.3, W * 0.05, W * 0.5, H * 0.5, W * 0.9);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // drapery or a dim interior behind: big loose strokes
  ctx.save();
  for (let i = 0; i < 40; i++) {
    ctx.globalAlpha = 0.05 + rand() * 0.06;
    ctx.fillStyle = rand() < 0.5 ? '#000' : a;
    ctx.beginPath(); ctx.ellipse(rand() * W, rand() * H, W * (0.1 + rand() * 0.3), H * (0.05 + rand() * 0.2), rand() * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Age: brown varnish, a vignette, a web of cracks, flakes showing canvas.
function age(ctx: Ctx, rand: () => number, W: number, H: number, wear: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(${150 + rand() * 30 | 0},${110 + rand() * 20 | 0},${60 + rand() * 20 | 0},1)`;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  const v = ctx.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // craquelure
  ctx.strokeStyle = 'rgba(10,6,2,0.45)'; ctx.lineWidth = 0.6;
  for (let i = 0; i < 70 * wear; i++) {
    let x = rand() * W, y = rand() * H;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (rand() - 0.5) * W * 0.06; y += (rand() - 0.5) * H * 0.06; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // flaking: a few ragged chips of bare, browned canvas
  ctx.fillStyle = 'rgba(96,80,56,0.55)';
  for (let i = 0; i < 3 * wear; i++) {
    const x = rand() * W, y = rand() * H, r = 1 + rand() * W * 0.012;
    ctx.beginPath(); ctx.moveTo(x + r, y);
    for (let k = 1; k < 7; k++) { const a = (k / 7) * Math.PI * 2; const rr = r * (0.4 + rand() * 0.8); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7); }
    ctx.closePath(); ctx.fill();
  }
  // damp bloom from a corner
  if (rand() < 0.4 * wear) {
    const cx = rand() < 0.5 ? 0 : W, cy = rand() < 0.5 ? 0 : H;
    const d = ctx.createRadialGradient(cx, cy, 0, cx, cy, W * (0.3 + rand() * 0.4));
    d.addColorStop(0, 'rgba(60,70,40,0.55)'); d.addColorStop(1, 'rgba(60,70,40,0)');
    ctx.fillStyle = d; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function soften(ctx: Ctx, W: number, H: number, px = 1.2) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  x.filter = `blur(${px}px)`;
  x.drawImage(ctx.canvas, 0, 0);
  ctx.save(); ctx.globalAlpha = 0.75; ctx.drawImage(c, 0, 0); ctx.restore();
}

function painterlyPass(ctx: Ctx, rand: () => number, W: number, H: number) {
  // smear: copy small patches a little sideways, like a loaded brush dragged
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < W * H * 0.03; i++) {
    const x = (rand() * (W - 6)) | 0, y = (rand() * (H - 2)) | 0;
    const o = (y * W + x) * 4, o2 = o + 4 * (1 + ((rand() * 4) | 0));
    for (let c = 0; c < 3; c++) d[o2 + c] = (d[o2 + c] + d[o + c]) >> 1;
  }
  ctx.putImageData(img, 0, 0);
}

export function paintFamily(ctx: Ctx, seed: number, W: number, H: number): Eye[] {
  const rand = rng(seed);
  ground(ctx, rand, W, H);
  const eyes: Eye[] = [];
  const kind = rand();
  const n = kind < 0.3 ? 1 : kind < 0.5 ? 2 : 2 + Math.floor(rand() * 4);
  const sitters: Sitter[] = [];
  for (let i = 0; i < n; i++) {
    const child = n > 2 && rand() < 0.4;
    const old = !child && rand() < 0.2;
    const female = rand() < 0.5;
    const x = n === 1 ? 0.5 : 0.15 + (0.7 * (i + 0.5)) / n + (rand() - 0.5) * 0.05;
    const scale = (n === 1 ? 2.0 : n === 2 ? 1.4 : 1.05) * (child ? 0.7 : 1);
    const head = n === 1 ? 0.36 : child ? 0.55 + rand() * 0.08 : 0.3 + rand() * 0.1;
    sitters.push({ x, head, scale, child, old, female, skin: SKIN[Math.floor(rand() * SKIN.length)], hair: old ? HAIR[4 + Math.floor(rand() * 2)] : HAIR[Math.floor(rand() * 4)], cloth: CLOTH[Math.floor(rand() * CLOTH.length)], collar: rand() < 0.6 });
  }
  // back row first
  sitters.sort((a, b) => a.head - b.head);
  const light = rand() < 0.5 ? -1 : 1;
  for (const s of sitters) paintSitter(ctx, rand, s, W, H, light, eyes);
  painterlyPass(ctx, rand, W, H);
  soften(ctx, W, H, 1.0);
  age(ctx, rand, W, H, 0.6 + rand() * 0.8);
  return eyes;
}

// A grid of family portraits on one canvas.
export function paintAtlas(cols: number, rows: number, cellW: number, cellH: number, seed0 = 1): { canvas: HTMLCanvasElement; cells: Painting[] } {
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW; canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const cells: Painting[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const c = document.createElement('canvas'); c.width = cellW; c.height = cellH;
    const cx = c.getContext('2d', { willReadFrequently: true })!;
    const eyes = paintFamily(cx, seed0 + j * cols + i, cellW, cellH);
    ctx.drawImage(c, i * cellW, j * cellH);
    cells.push({ x: i / cols, y: j / rows, w: 1 / cols, h: 1 / rows, eyes, kind: eyes.length > 2 ? 'family' : 'single' });
  }
  return { canvas, cells };
}

// The Druskenvalds, as the house sees them (the book's foreshadowing):
// Adela stoic in a woven wicker choker, red and orange flowers in her hair;
// Phillip weeping under a black crown of six points, a crescent moon pin.
export function paintDruskenvalds(W: number, H: number): { canvas: HTMLCanvasElement; eyes: Eye[] } {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const rand = rng(7771);
  // a cold, unnatural light: blue-green ground, lit from below
  const g = ctx.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, '#1e3a36'); g.addColorStop(1, '#05080a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const eyes: Eye[] = [];
  const adela: Sitter = { x: 0.34, head: 0.33, scale: 1.45, skin: '#d9d2c8', hair: '#2a1a12', cloth: '#3a1636', collar: false, female: true, old: false, child: false };
  const phillip: Sitter = { x: 0.68, head: 0.3, scale: 1.5, skin: '#c9c0b4', hair: '#120e0c', cloth: '#0e0e10', collar: true, female: false, old: false, child: false };
  paintSitter(ctx, rand, adela, W, H, 1, eyes);
  paintSitter(ctx, rand, phillip, W, H, -1, eyes, { weeping: true });
  const hr = 0.085 * W;
  // Adela: the wicker choker, and flowers burning in her hair
  ctx.save();
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2;
  const ax = adela.x * W, ay = adela.head * H + hr * 1.45 * 1.15;
  for (let k = 0; k < 14; k++) { ctx.beginPath(); ctx.moveTo(ax - hr * 0.55 + k * hr * 0.08, ay - 4); ctx.lineTo(ax - hr * 0.5 + k * hr * 0.08, ay + 5); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(ax - hr * 0.6, ay); ctx.quadraticCurveTo(ax, ay + 6, ax + hr * 0.6, ay); ctx.stroke();
  for (let k = 0; k < 9; k++) {
    const fx = ax - hr * 1.3 + rand() * hr * 1.2, fy = adela.head * H - hr * 1.2 + rand() * hr * 0.8;
    daub(ctx, rand, fx, fy, hr * 0.18, hr * 0.16, rand() < 0.5 ? '#b8281a' : '#d9701c', 10, 0.4);
  }
  // Phillip: a black crown of six points
  const px = phillip.x * W, py = phillip.head * H - hr * 1.6;
  ctx.fillStyle = '#050505';
  ctx.beginPath(); ctx.moveTo(px - hr * 1.0, py + hr * 0.55);
  for (let k = 0; k <= 6; k++) { const x = px - hr + (k / 6) * hr * 2; ctx.lineTo(x - hr * 0.08, py + hr * 0.2); ctx.lineTo(x, py - hr * 0.35 - (k % 2) * hr * 0.12); ctx.lineTo(x + hr * 0.08, py + hr * 0.2); }
  ctx.lineTo(px + hr, py + hr * 0.55); ctx.closePath(); ctx.fill();
  // the crescent moon pin on his right lapel (our left)
  ctx.fillStyle = '#d8d2c0';
  const mx = px - hr * 1.4, my = phillip.head * H + hr * 2.4;
  ctx.beginPath(); ctx.arc(mx, my, hr * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0e0e10'; ctx.beginPath(); ctx.arc(mx + hr * 0.09, my - hr * 0.05, hr * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  painterlyPass(ctx, rand, W, H);
  soften(ctx, W, H, 2.6);
  soften(ctx, W, H, 1.2);
  age(ctx, rand, W, H, 0.8);
  // the cold light from below: the faces go grey-green, the rest sinks
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgb(150,170,160)'; ctx.fillRect(0, 0, W, H); ctx.restore();
  return { canvas, eyes };
}

// "The most shocking of all is the final portrait": the visitor and their
// companions, grinning wide with empty mouths. Faces half lost in shadow.
export function paintGuests(W: number, H: number, count: number): { canvas: HTMLCanvasElement; eyes: Eye[] } {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const rand = rng(31337);
  const g = ctx.createRadialGradient(W / 2, H * 0.4, W * 0.05, W / 2, H / 2, W * 0.8);
  g.addColorStop(0, '#2a1d14'); g.addColorStop(1, '#040302');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const eyes: Eye[] = [];
  const n = Math.max(2, Math.min(6, count));
  const sitters: Sitter[] = [];
  for (let i = 0; i < n; i++) {
    if (i === Math.floor(n / 2)) continue;
    sitters.push({ x: 0.12 + (0.76 * (i + 0.5)) / n, head: 0.32 + rand() * 0.06, scale: 1.0, skin: SKIN[Math.floor(rand() * SKIN.length)], hair: HAIR[Math.floor(rand() * 6)], cloth: CLOTH[Math.floor(rand() * CLOTH.length)], collar: rand() < 0.4, female: rand() < 0.5, old: false, child: false });
  }
  // the visitor, in front and larger
  sitters.push({ x: 0.5, head: 0.43, scale: 1.35, skin: '#cdb59c', hair: '#241a12', cloth: '#1c1a18', collar: false, female: rand() < 0.5, old: false, child: false });
  for (const s of sitters) paintSitter(ctx, rand, s, W, H, 1, eyes, { grin: true });
  // their faces sink into the dark: only the grins and eyes stay
  const sh = ctx.createLinearGradient(0, 0, 0, H);
  sh.addColorStop(0, 'rgba(0,0,0,0.55)'); sh.addColorStop(0.45, 'rgba(0,0,0,0.15)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);
  painterlyPass(ctx, rand, W, H);
  soften(ctx, W, H, 1.6);
  age(ctx, rand, W, H, 0.3);
  return { canvas, eyes };
}

// A brass plaque, engraved and worn.
export function paintPlaque(lines: string[], W = 512, H = 128): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#6a5326'); g.addColorStop(0.5, '#8a7034'); g.addColorStop(1, '#4a3a1a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(30,40,20,0.18)';
  const rand = rng(lines.join('').length);
  for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.ellipse(rand() * W, rand() * H, 3 + rand() * 18, 2 + rand() * 6, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = 'rgba(20,14,6,0.85)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let size = Math.min(34, (H * 0.8) / lines.length);
  ctx.font = `${size}px Georgia, serif`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (widest > W * 0.88) { size *= (W * 0.88) / widest; ctx.font = `${size}px Georgia, serif`; }
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  ctx.strokeStyle = 'rgba(20,14,6,0.6)'; ctx.lineWidth = 4; ctx.strokeRect(6, 6, W - 12, H - 12);
  return c;
}
