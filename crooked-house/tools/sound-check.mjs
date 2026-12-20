// Sound check: runs a short scene (storm outdoors, close thunder, footsteps,
// a door, a voice) and prints loudness in dBFS, to catch silence, clipping
// or errors. It cannot judge how it sounds: listen for that.
//   node tools/sound-check.mjs
import { createServer } from 'vite';
import { chromium } from './pw.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const server = await createServer({ root: path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), logLevel: 'error', server: { port: 5197 } });
await server.listen();
const b = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(server.resolvedUrls.local[0] + '?quality=low&manual&still&at=47,110,-2,0,0');
await p.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });
console.log(await p.evaluate(() => window.__ch.soundCheck()));
console.log(errs.slice(0, 5));
await b.close(); await server.close();
