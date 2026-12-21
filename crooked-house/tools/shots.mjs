// Renders named viewpoints of the house to PNGs (and a contact sheet) for
// art review. Uses the dev server and headless Chromium; WebGPU runs on the
// CPU rasteriser there, so frames are slow but faithful.
//
//   node tools/shots.mjs                    all shots, quality=medium
//   node tools/shots.mjs porch foyer-up     just these
//   QUALITY=high WIDTH=1280 HEIGHT=720 node tools/shots.mjs
//   BACKEND=webgl node tools/shots.mjs      the WebGL2 fallback
//
// Shots are plan positions in feet (see src/world/plan.ts): x, z, floor
// (F1/F2/F3/AT/PORCH or a height), yaw (0 = north, 90 = west), pitch.

import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const outDir = path.join(root, 'shots');
fs.mkdirSync(outDir, { recursive: true });

export const SHOTS = {
  'porch':          { view: [47, 95.6, 'PORCH', 0, 6], strike: null },
  'porch-strike':   { view: [47, 95.6, 'PORCH', 0, 6], strike: [95, 1], wait: 0.12 },
  'foyer-in':       { view: [46.5, 88.2, 'F1', 0, 8] },
  'foyer-window':   { view: [45, 78, 'F1', 180, 38], strike: [90, 1.2], wait: 0.12 },
  'foyer-west':     { view: [40, 82, 'F1', 90, 4] },
  'foyer-lockwood': { view: [37.5, 82, 'F1', 90, 6] },
  'foyer-drusk':    { view: [51.5, 86.5, 'F1', -90, 4] },
  'foyer-chand':    { view: [44.2, 81, 'F1', 0, 42], strike: [180, 0.9], wait: 0.12 },
  'foyer-guests':   { view: [48.5, 73.5, 1.3, -80, 22] },
  'foyer-tooth':    { view: [42.5, 77.6, 'F1', 160, -62] },
  'foyer-up':       { view: [44, 84, 'F1', 15, 38] },
  'foyer-stair':    { view: [40, 82, 'F1', -35, 12] },
  'foyer-strike':   { view: [46.5, 88.2, 'F1', 0, 8], strike: [180, 1.2], wait: 0.12 },
  'parlor':         { view: [44, 58, 'F1', 50, 0], strike: [180, 0.8], wait: 0.15 },
  'gallery':        { view: [31, 73, 'F1', 90, 2] },
  'hall':           { view: [57.2, 86, 'F1', 0, 0] },
  'conservatory':   { view: [40, 36, 'F1', 10, 6] },
  'conservatory-strike': { view: [40, 36, 'F1', 10, 6], strike: [-80, 1.1], wait: 0.1 },
  'landing':        { view: [36, 64, 'F2', -60, -18] },
  'upper-hall':     { view: [26, 52, 'F2', 0, 0] },
  'servants-stair': { view: [40, 41, 'F2', 180, 10] },
  'master':         { view: [45, 52, 'F2', -90, 0] },
  'nursery':        { view: [27, 41, 'F3', -40, -6] },
  'trophy':         { view: [64, 51, 'F3', 20, 4] },
  'attic':          { view: [56, 72, 'AT', 0, -5] },
  'outside':        { fly: [47, 14, 135, 0, -6], strike: [240, 1], wait: 0.12 },
  'ext-front':      { fly: [50, 8, 150, 0, 9], strike: [95, 1.1], wait: 0.1 },
  'arrive-gate':    { stage: 'gate', view: [52, 214, -2, 0, 3] },
  'arrive-near':    { stage: 'gate', view: [48, 150, -2, 0, 6] },
  'arrive-turn':    { stage: 'turn', view: [48, 150, -2, 0, 6], hold: 3.6 },
  'arrive-man':     { stage: 'chat', view: [47.5, 112, -2, 0, 8], hold: 1.5 },
  'arrive-man-close': { stage: 'chat', view: [47.2, 101.5, -2, 0, 12], hold: 1.5, strike: [70, 0.7], wait: 0.1 },
  'approach':       { view: [52, 205, -2, 0, 4], strike: [60, 1], wait: 0.1 },
  'approach-dark':  { view: [52, 205, -2, 0, 4] },
  'path-mid':       { view: [47, 140, -2, 5, 6], strike: [110, 1], wait: 0.1 },
  'ext-front-dark': { fly: [50, 8, 150, 0, 9] },
  'ext-west':       { fly: [-25, 18, 70, -90, 4], strike: [180, 1.1], wait: 0.1 },
  'ext-aerial':     { fly: [120, 70, 150, 40, -22], strike: [120, 1.2], wait: 0.1 },
  'ext-porch':      { fly: [64, 4.5, 108, 20, 6], strike: [100, 1], wait: 0.1 },
  'ext-gable':      { fly: [57, 30, 100, 0, 22], strike: [90, 1], wait: 0.1 },
};

const SCENE = process.env.SCENE ? `&scene=${process.env.SCENE}&set=${process.env.SET || 'walls'}` : '';
const W = Number(process.env.WIDTH || 960), H = Number(process.env.HEIGHT || 540);
const QUALITY = process.env.QUALITY || 'medium';
const BACKEND = process.env.BACKEND || 'webgpu';
const want = process.argv.slice(2);
const list = want.length ? want : Object.keys(SHOTS);

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];

// full Chromium (not the headless shell): its WebGPU renders, even if it can't present
const browser = await chromium.launch({ channel: 'chromium', args: (process.env.CHROME_ARGS || '--enable-unsafe-webgpu').split(' ') });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); else if (process.env.VERBOSE) console.log('  [page]', m.text()); });

const qs = `?quality=${QUALITY}${SCENE}&manual&still&start=porch${BACKEND === 'webgl' ? '&webgl' : ''}${process.env.EXTRA ? '&' + process.env.EXTRA : ''}`;
const t0 = Date.now();
await page.goto(url + qs);
await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 180000 });
const info = await page.evaluate(() => ({ backend: window.__ch.backend, buildMs: window.__ch.buildMs, tier: window.__ch.tier, ...window.__ch.info() }));
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(info));

const files = [];
for (const name of list) {
  const s = SCENE ? {} : SHOTS[name];
  if (!s) { console.warn('no shot', name); continue; }
  const t = Date.now();
  await page.evaluate(({ s }) => {
    const ch = window.__ch;
    ch.stage(s.stage ?? 'porch');
    if (s.view) ch.view(...s.view); else if (s.fly) ch.fly(...s.fly);
    ch.step(s.hold ?? 0.6);  // settle the controller, lantern swing and doors (or let a scene play)
  }, { s });
  // a couple of real frames so temporal effects converge
  if (s.strike) {
    await page.evaluate(({ s }) => { window.__ch.strike(s.strike[0], s.strike[1]); window.__ch.step(s.wait ?? 0.1); }, { s });
  }
  const frames = QUALITY === 'high' || QUALITY === 'ultra' ? 10 : 3;
  const dataUrl = await page.evaluate(async (f) => window.__ch.capture(f), frames);
  const file = path.join(outDir, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  files.push(file);
  console.log(`${name}  ${((Date.now() - t) / 1000).toFixed(1)}s`);
}

if (errors.length) { console.log('--- console'); for (const e of [...new Set(errors)].slice(0, 30)) console.log(e); }
await browser.close();
await server.close();
fs.writeFileSync(path.join(outDir, 'last.json'), JSON.stringify({ files, info, errors }, null, 1));
