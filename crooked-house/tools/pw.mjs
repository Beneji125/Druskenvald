// Playwright is not a project dependency (CI installs it, and the cloud dev
// box has it globally). Resolve it from the project first, then NODE_PATH.
import { createRequire } from 'node:module';
import path from 'node:path';
const req = createRequire(import.meta.url);
let pw;
try { pw = req('playwright'); }
catch {
  const dirs = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
  for (const d of dirs) { try { pw = createRequire(path.join(d, 'x.js'))('playwright'); break; } catch { /* next */ } }
  if (!pw) throw new Error('playwright not found: npm install --no-save playwright');
}
export const { chromium } = pw;
