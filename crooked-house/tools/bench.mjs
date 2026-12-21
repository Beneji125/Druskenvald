// A rough cost measure without a GPU: milliseconds per frame on the CPU
// renderer (SwiftShader) for a few views. Only meaningful as before/after on
// the same machine: GPU timings differ, but shader and geometry cost show up
// here in proportion.
//   node tools/bench.mjs [low|medium|high]
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tier = process.argv[2] || 'medium';
const server = await createServer({ root, logLevel: 'error', server: { port: 5192 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(server.resolvedUrls.local[0] + `?quality=${tier}&manual&still&start=porch${process.env.EXTRA ? '&' + process.env.EXTRA : ''}`);
await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });
const views = { porch: [47, 95.6, 'PORCH', 0, 4], foyer: [46.5, 86, 'F1', 0, 8], yard: [50, 150, -2, 0, 6] };
const out = {};
for (const [name, v] of Object.entries(views)) {
  out[name] = await page.evaluate(async (v) => {
    window.__ch.view(...v); window.__ch.step(0.2);
    await window.__ch.capture(3);                     // warm up: pipelines compiled
    const t = performance.now(); await window.__ch.capture(6);
    return Math.round((performance.now() - t) / 6);
  }, v);
}
console.log(tier, JSON.stringify(out), 'ms/frame (CPU renderer, 640x360)');
await browser.close(); await server.close();
