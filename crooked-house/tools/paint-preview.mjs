// Renders the portrait painter's output (dev/paint.html) to shots/paintings.png.
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5196 } });
await server.listen();
const b = await chromium.launch({ channel: 'chromium' });
const p = await b.newPage({ viewport: { width: 1290, height: 1120 } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(server.resolvedUrls.local[0] + 'dev/paint.html');
await p.waitForFunction(() => window.done, null, { timeout: 60000 });
await p.screenshot({ path: path.join(root, 'shots/paintings.png'), fullPage: true });
await b.close(); await server.close();
