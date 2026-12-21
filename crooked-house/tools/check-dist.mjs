// Serves the built game (docs/crooked-house) statically, as GitHub Pages
// will, and checks it boots, builds the house and renders a frame.
//   node tools/check-dist.mjs [webgl]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';

const docs = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../docs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  let f = path.join(docs, rel);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(docs) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const port = server.address().port;
const webgl = process.argv[2] === 'webgl';
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://localhost:${port}/crooked-house/?quality=low&manual&still&start=porch${webgl ? '&webgl' : ''}`);
await page.waitForFunction(() => window.__ch?.ready, null, { timeout: 120000 });
const info = await page.evaluate(() => ({ backend: window.__ch.backend, ...window.__ch.info() }));
const url = await page.evaluate(async () => { window.__ch.view(46.5, 88, 'F1', 0, 5); window.__ch.step(0.5); return window.__ch.capture(2); });
const png = Buffer.from(url.split(',')[1], 'base64');
// a rendered frame is a few kB; an all-black one compresses to almost nothing
const ok = png.length > 6000 && errors.length === 0;
console.log(ok ? 'ok' : 'FAIL', info.backend, `${info.doors} doors, ${info.windows} windows, ${Math.round(info.tris / 1000)}k tris, frame ${png.length} bytes`, errors.slice(0, 3));
await browser.close(); server.close();
process.exit(ok ? 0 : 1);
