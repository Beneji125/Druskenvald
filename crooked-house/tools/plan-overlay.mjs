// Draws the traced plan (src/world/house-data.ts) over the published maps so
// the trace can be checked by eye. Writes shots/plan-<floor>.png.
//   node tools/plan-overlay.mjs
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from './pw.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const out = path.join(root, 'shots');
fs.mkdirSync(out, { recursive: true });
const tmp = path.join(out, 'house-data.mjs');
await build({ entryPoints: [path.join(root, 'src/world/house-data.ts')], bundle: true, format: 'esm', outfile: tmp, logLevel: 'error' });
const { FLOORS } = await import(pathToFileURL(tmp).href + '?' + Date.now());

const maps = { F1: 'map-12.1-first-floor', F2: 'map-12.2-second-floor', F3: 'map-12.3-third-floor', AT: 'map-12.4-attic' };
const PX = 2000 / 24 / 5;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1750, height: 2000 } });
for (const f of FLOORS) {
  const img = fs.readFileSync(path.join(root, '../source-assets/crooked-house/maps', maps[f.id] + '.jpg')).toString('base64');
  const pts = (ps) => ps.map(([x, z]) => `${(x * PX).toFixed(1)},${(z * PX).toFixed(1)}`).join(' ');
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1750" height="2000"><image href="data:image/jpeg;base64,${img}" width="1750" height="2000" opacity="0.75"/>`;
  for (const r of f.rooms) {
    svg += `<polygon points="${pts(r.poly)}" fill="${r.outdoor ? 'rgba(80,160,255,0.18)' : 'rgba(255,200,0,0.12)'}" stroke="rgba(255,220,0,0.9)" stroke-width="2" stroke-dasharray="6 4"/>`;
    for (const h of r.holes || []) svg += `<polygon points="${pts(h)}" fill="rgba(255,0,0,0.3)"/>`;
    const cx = r.poly.reduce((a, p) => a + p[0], 0) / r.poly.length, cz = r.poly.reduce((a, p) => a + p[1], 0) / r.poly.length;
    svg += `<text x="${cx * PX}" y="${cz * PX}" fill="#ff0" font-size="26" font-family="sans-serif" text-anchor="middle">${r.id}</text>`;
  }
  for (const w of f.walls) svg += `<polyline points="${pts(w.closed ? [...w.pts, w.pts[0]] : w.pts)}" fill="none" stroke="${w.ext ? '#f0f' : '#0ff'}" stroke-width="4"/>`;
  for (const o of f.openings) {
    const c = { door: '#0f0', double: '#0f0', arch: '#0f0', window: '#39f', glass: '#9cf' }[o.kind];
    svg += `<line x1="${o.a[0] * PX}" y1="${o.a[1] * PX}" x2="${o.b[0] * PX}" y2="${o.b[1] * PX}" stroke="${c}" stroke-width="10"/>`;
  }
  for (const r of f.railings || []) svg += `<polyline points="${pts(r.pts)}" fill="none" stroke="#fa0" stroke-width="3" stroke-dasharray="3 3"/>`;
  svg += '</svg>';
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: path.join(out, `plan-${f.id}.png`) });
  console.log('wrote', `shots/plan-${f.id}.png`);
}
await browser.close();
