// The arrival, start to finish: from the gate, up the path, through the
// house's turn and the Crooked Man's welcome, until the storm breaks and you
// stand on the porch. Checks each stage is reached, in order.
//   node tools/arrival-test.mjs        (BACKEND=webgl for WebGL2)
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5195 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(server.resolvedUrls.local[0] + '?quality=low&manual&start=gate' + (process.env.BACKEND === 'webgl' ? '&webgl' : ''));
await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });

const seen = [];
const note = async () => { const s = await page.evaluate(() => window.__ch.stage()); if (seen[seen.length - 1] !== s) seen.push(s); return s; };
await note();
// up the path (yaw 0 = north), a little west at the end toward the steps
for (let i = 0; i < 30; i++) { await page.evaluate(() => window.__ch.walk(['KeyW'], 1, 0)); await note(); }
const p = await page.evaluate(() => window.__ch.walk(['KeyW'], 1.5, 18));
await note();
// listen to him, then the storm
for (let i = 0; i < 70 && seen[seen.length - 1] !== 'porch'; i++) { await page.evaluate(() => window.__ch.walk([], 1, 0)); await note(); }
const want = ['gate', 'turn', 'chat', 'storm', 'porch'];
const ok = want.every((s, i) => seen[i] === s);
console.log(ok ? 'ok  ' : 'FAIL', 'stages:', seen.join(' -> '), ` (ended at x ${p.x}, z ${p.z})`);
if (errors.length) console.log(errors.slice(0, 5));
await browser.close(); await server.close();
process.exit(ok ? 0 : 1);
