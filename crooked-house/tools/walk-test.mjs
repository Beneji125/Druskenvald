// Movement test: walks scripted routes through the house and checks where
// the player ends up (collision, doors, stairs). Exit code 1 on failure.
//   node tools/walk-test.mjs            (BACKEND=webgl for the WebGL2 path)
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5198 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(server.resolvedUrls.local[0] + '?quality=low&manual&still&start=porch&free' + (process.env.BACKEND === 'webgl' ? '&webgl' : ''));
await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });

// [description, start view, steps [[keys, seconds, yaw]], check(p)]
const routes = [
  ['porch: in through the front door to the middle of the foyer', [47, 95.6, 'PORCH', 0, 0], [[['KeyW'], 7, 0]], (p) => p.z < 82 && p.z > 63 && Math.abs(p.y) < 1],
  ['foyer: walls stop you (walk west into the gallery wall)', [40, 80, 'F1', 0, 0], [[['KeyW'], 6, 90]], (p) => p.x > 33.6],
  ['foyer stair: climb from the foot to the landing', [52.4, 77, 'F1', 0, 0],
    [[['KeyW'], 2.5, 0], [['KeyW'], 2.5, 30], [['KeyW'], 3, 60], [['KeyW'], 3, 90]], (p) => p.y > 9.5],
  ['foyer doors: stuck (the parlor door will not open from the foyer)', [38.5, 64.5, 'F1', 0, 0], [['use'], [[], 1.5, 0], [['KeyW'], 2.5, 0]], (p) => p.z > 62.9],
  ['parlor door from the hall (open it, walk through)', [57.2, 56.3, 'F1', 90, 0], [['use'], [[], 1.5, 90], [['KeyW'], 3, 90]], (p) => p.x < 53.5],
  ['servants stair: up to the third floor', [40, 41.5, 'F2', 0, 0], [[['KeyW'], 1.6, 180], [['KeyW'], 2.2, 150], [['KeyW'], 7, 90]], (p) => p.y > 20],
  ['porch: no running off it (rail holds)', [60, 93, 'PORCH', 0, 0], [[['KeyW'], 4, 180]], (p) => p.z < 96.5],
  ['No Escape: down the steps and the storm puts you back on the porch', [47.5, 94.5, 'PORCH', 0, 0], [[[], 1, 180], [['KeyW'], 4.5, 180], [[], 0.5, 180]], (p) => p.y > -0.9 && p.z < 97],
];

let failed = 0;
for (const [name, view, steps, check] of routes) {
  const p = await page.evaluate(({ view, steps }) => {
    window.__ch.view(...view);
    window.__ch.step(0.3);
    let r;
    for (const st of steps) { if (st[0] === 'use') { window.__ch.use(); continue; } const [keys, s, yaw] = st; r = window.__ch.walk(keys, s, yaw); }
    return r;
  }, { view, steps });
  const ok = check(p);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ->  x ${p.x}, z ${p.z}, y ${p.y} ft`);
}
if (errors.length) console.log(errors.slice(0, 5));
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
