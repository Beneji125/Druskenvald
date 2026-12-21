// Captures the start screen, the ending's flash and the end card, for review.
//   node tools/ending-shots.mjs
import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5191 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const base = server.resolvedUrls.local[0];
// the start screen (normal start, no manual mode: just the page before you click)
await page.goto(base + '?quality=medium');
await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(root, 'shots/start-screen.png') });
// the ending
await page.goto(base + '?quality=medium&manual&start=foyer' + (process.env.EXTRA || ''));
await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });
await page.evaluate(() => { window.__ch.view(52.4, 77, 'F1', 0, 0); window.__ch.walk([], 1, 0); });
// climb until the ending begins (in small steps), then let it play to the flash
// without touching the view: the ending turns your head for you
for (const [yaw, sec] of [[0, 2.5], [30, 2.5], [60, 3], [90, 3]]) {
  let done = false;
  for (let i = 0; i < sec * 10 && !done; i++) {
    await page.evaluate(([y]) => window.__ch.walk(['KeyW'], 0.1, y), [yaw]);
    done = (await page.evaluate(() => window.__ch.stage())) === 'end';
  }
  if (done) break;
}
await page.evaluate(() => window.__ch.walk([], 2.65));
const url = await page.evaluate(() => window.__ch.capture(3));
fs.writeFileSync(path.join(root, 'shots/ending-flash.png'), Buffer.from(url.split(',')[1], 'base64'));
await page.evaluate(() => window.__ch.walk([], 6));
await page.waitForTimeout(3500);
await page.screenshot({ path: path.join(root, 'shots/end-card.png') });
await browser.close(); await server.close();
