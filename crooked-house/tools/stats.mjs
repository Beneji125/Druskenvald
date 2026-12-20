// Draw calls and triangles for a few views at each quality tier (the cost
// side of the art, since real frame rates need a real GPU).
//   node tools/stats.mjs
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5194 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
for (const tier of ['low', 'medium', 'high']) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(server.resolvedUrls.local[0] + `?quality=${tier}&manual&still&start=porch`);
  await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });
  const out = {};
  for (const [name, v] of [['porch', [47, 95.6, 'PORCH', 0, 4]], ['foyer', [46.5, 86, 'F1', 0, 8]], ['yard', [50, 150, -2, 0, 6]]]) {
    out[name] = await page.evaluate(async (v) => { window.__ch.view(...v); window.__ch.step(0.2); await window.__ch.capture(1); return window.__ch.stats(); }, v);
  }
  console.log(tier, JSON.stringify(out));
  if (tier === 'low') console.log(JSON.stringify(await page.evaluate(() => window.__ch.meshes())));
  await page.close();
}
await browser.close(); await server.close();
