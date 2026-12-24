#!/usr/bin/env node
// Browser smoke test: loads the built site (docs/) in headless Chromium as
// one character of each group and walks through everything that group can
// read, failing on anything a player would notice as broken:
//   - a script error or console error,
//   - an image, track or font that doesn't exist under docs/,
//   - lore left with unexpanded {{npc:…}} / [[image]] tokens or a
//     "missing image" warning,
//   - "[object Object]", "undefined" or "NaN" shown in a panel's text,
//   - a Chronicle beat with no text, or a Chronicle that doesn't match the
//     group's timeline,
//   - "new" markers that flood a first visit, or don't clear,
//   - a party route missing places, or a lore search that finds nothing,
//   - Back closing anything but the top layer, or "Continue reading"
//     skipping a step that hasn't been read,
//   - a person's page not linking to where the story names them,
//   - a link to a person, creature or story step that doesn't lead there, or
//     that tells another party anything,
//   - the Chronicle's chapter bar or text size not keeping up,
//   - the Party tab showing without a linked sheet, or another party's cards,
//   - a book in the bookstore missing a page, opening at the wrong one, or
//     not fitting a phone,
//   - an hour of the clock that doesn't light the maps or the village, or a
//     clock that doesn't open, choose or close,
//   - Adela's tarot card being out of reach, changing by itself, or shared by
//     two of a party, or her table not fitting a phone,
//   - an easter egg on a map that can't be clicked, shows nothing, or leaves
//     something behind,
//   - a night effect (wind, headlight, lightning, eyes, the
//     Fallen noticing the mouse) that doesn't happen.
//
//   node build.js && node tests/smoke.js
//   node tests/smoke.js 2 links    only these parts (a group, "links", "party",
//                                  "village", "eggs", "tarot" or "books"), so they can be run side by side
//
// Needs Playwright (npm install --no-save playwright && npx playwright
// install chromium). Run by .github/workflows/check-build.yml on every push.

const fs = require('fs');
const http = require('http');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')); }

const ROOT = path.join(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/descriptions.json'), 'utf8'));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2' };

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.join(DOCS, rel);
    if (!file.startsWith(DOCS) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Everything checked inside the page for one group; returns what it found.
function walkGroup() {
  const problems = [];
  const media = new Set();
  const group = getRecognizedGroup();
  const collect = root => {
    root.querySelectorAll('img[src]').forEach(img => media.add(img.getAttribute('src')));
    root.querySelectorAll('[data-src], audio[src], source[src]').forEach(n => media.add(n.getAttribute('data-src') || n.getAttribute('src')));
  };
  const checkText = (where, el) => {
    const html = el.innerHTML;
    if (html.includes('missing image')) problems.push(`${where}: missing image`);
    if (/\{\{(npc|species|creature):/.test(html)) problems.push(`${where}: unexpanded {{…}} link`);
    if (/\[\[[^\]]+\]\]/.test(el.textContent)) problems.push(`${where}: unplaced [[image]] token`);
    const stray = el.textContent.match(/\[object \w+\]|\bundefined\b|\bNaN\b/);
    if (stray) problems.push(`${where}: shows "${stray[0]}"`);
  };

  const panel = document.getElementById('panel-content');
  const attempt = (where, fn) => {
    try { fn(); } catch (e) { problems.push(`${where}: ${e.message}`); }
  };

  // The main map's panels, open to everyone, and every species, person and
  // creature.
  Object.keys(LORE).forEach(id => attempt(`panel ${id}`, () => {
    openPanel(id, LORE[id].title);
    checkText(`panel ${id}`, panel);
    collect(panel);
  }));
  closePanel();
  [
    ['species', Object.keys(SPECIES), buildSpeciesPanelContent],
    ['person', Object.keys(NPCS), buildNpcPanelContent],
    ['creature', Object.keys(BESTIARY), buildCreaturePanelContent],
  ].forEach(([kind, ids, build]) => ids.forEach(id => attempt(`${kind} ${id}`, () => {
    // Parsed apart from the page, so no pictures are fetched.
    checkText(`${kind} ${id}`, new DOMParser().parseFromString(build(id), 'text/html').body);
  })));

  if (getActiveMapKey() !== 'wickermoor') openWickermoor();
  WICKERMOOR_HOTSPOTS.filter(hs => isUnlockedForGroup(hs.id, group)).forEach(hs => attempt(`panel ${hs.id}`, () => {
    openPanel(hs.id, hs.label);
    checkText(`panel ${hs.id}`, panel);
    collect(panel);
  }));
  closePanel();

  // Nobody the group mustn't know about yet (NPCS `knownTo`) is offered.
  const known = knownNpcIds();
  Object.entries(NPCS).forEach(([id, n]) => {
    if (n.knownTo && !n.knownTo.includes(group) && known.has(id)) problems.push(`person ${id}: shown to group ${group}, not in knownTo`);
  });

  // The party's route: one marker per place they travelled to.
  attempt('route', () => {
    store.set(ROUTE_STORAGE_KEY, 'true');
    refreshRoute();
    const places = new Set(routeStops(group).map(s => s.place));
    const markers = [...document.querySelectorAll('#route-markers-wickermoor .route-marker')];
    const shown = markers.length;
    if (places.size >= 2 && shown !== places.size) problems.push(`route: ${shown} markers drawn for ${places.size} places`);
    // Each place's point is inside its own outline.
    const ctx = document.createElement('canvas').getContext('2d');
    places.forEach(place => {
      if (WM_SPOTS[place]) return;
      const p = routePoint(place);
      if (!ctx.isPointInPath(new Path2D(WICKERMOOR_HOTSPOTS.find(h => h.id === place).d), p.x, p.y)) problems.push(`route: ${place}'s marker isn't on ${place}`);
    });
    // Roads join every place on the map, not just those travelled so far.
    const onMap = WICKERMOOR_HOTSPOTS.map(h => h.id).filter(id => !WM_BEING_IDS.has(id)).concat(Object.keys(WM_SPOTS));
    onMap.forEach(id => { if (!roadBetween(onMap[0], id)) problems.push(`route: no road leads to ${id}`); });
    // Between them, the markers offer every step travelled, each opening
    // its own part of the story.
    const travelled = routeStops(group).flatMap(s => s.steps).sort((a, b) => a - b);
    const offered = [];
    markers.forEach(m => {
      m.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const listed = [...document.querySelectorAll('#route-steps.open [data-step]')].map(b => Number(b.dataset.step));
      offered.push(...listed);
      if (!listed.length) { offered.push(Number(m.dataset.steps)); closePanel(); }
      closeRouteSteps();
    });
    if (offered.sort((a, b) => a - b).join() !== travelled.join()) problems.push(`route: markers offer steps ${offered} of ${travelled}`);
    travelled.forEach(n => {
      const step = timelineSteps(group)[n - 1];
      openRouteStep(n);
      if (currentOpenPanelId !== step.place) problems.push(`route: step ${n} opened ${currentOpenPanelId}, not ${step.place}`);
      closePanel();
    });
    // The walk visits every step in order, and ends by itself or with ✕.
    startWalk();
    if (!walk || walk.steps.map(s => s.step).join() !== travelled.join()) problems.push('route: the walk misses steps');
    walkTo(walk.steps.length - 1);
    if (!document.getElementById('walk-step').textContent.includes(travelled[travelled.length - 1])) problems.push('route: the walk does not show its last step');
    stopWalk();
    if (walk || !document.getElementById('route-walk').hidden) problems.push('route: the walk did not stop');
    store.set(ROUTE_STORAGE_KEY, 'false');
    refreshRoute();
  });

  // Searching the lore finds a word from the party's own story.
  attempt('search', () => {
    const docs = searchDocuments();
    if (!docs.length) { problems.push('search: nothing searchable'); return; }
    const word = (docs.find(d => d.kind === 'hollow') || docs[0]).text.split(/\s+/).find(w => w.length > 6);
    if (word && !searchLore(word).hits.length) problems.push(`search: "${word}" finds nothing`);
  });

  const content = document.getElementById('codex-content');

  // "New" creatures and people: none on a first visit; one added since is
  // marked until opened; "Mark all as seen" clears the rest.
  [['creature', 'bestiary', openCreaturePanel, closeCreaturePanel], ['npc', 'gallery', openNpcPanel, closeNpcPanel]].forEach(([kind, tab, open, close]) => attempt(`new ${kind}`, () => {
    const expect = (n, when) => {
      const shown = content.querySelectorAll('.codex-card .index-new').length;
      const onTab = document.querySelectorAll(`#codex-tab-${tab} .index-new`).length;
      const button = content.querySelectorAll('.codex-mark-row').length;
      if (shown !== n || onTab !== Math.min(n, 1) || button !== Math.min(n, 1)) problems.push(`new ${kind}, ${when}: ${shown} marked (tab ${onTab}, button ${button}), expected ${n}`);
    };
    openCodex(tab);
    expect(0, 'first visit');
    const added = metCodexIds(kind).slice(0, 3);
    const all = JSON.parse(store.get(SEEN_CODEX_STORAGE_KEY));
    all[group][kind] = all[group][kind].filter(id => !added.includes(id));
    store.set(SEEN_CODEX_STORAGE_KEY, JSON.stringify(all));
    renderCodex();
    expect(added.length, 'after additions');
    open(added[0]);
    close();
    expect(added.length - 1, 'after opening one');
    markCodexTabSeen();
    expect(0, 'after marking all');
    closeCodex();
  }));
  attempt('mark places read', () => {
    store.remove(SEEN_STORAGE_KEY);
    if (!anyNewWickermoorLore()) problems.push('places: nothing new on a first visit');
    markPlacesRead();
    if (anyNewWickermoorLore()) problems.push('places: still new after "Mark all as read"');
  });
  ['bestiary', 'gallery', 'chronicle'].forEach(tab => attempt(`codex ${tab}`, () => {
    openCodex(tab);
    checkText(`codex ${tab}`, content);
    collect(content);
  }));
  // Printing with the Chronicle open prints the Codex (see preparePrint).
  attempt('print', () => {
    preparePrint();
    if (document.body.dataset.print !== 'codex') problems.push(`print: would print "${document.body.dataset.print}", not the Codex`);
    delete document.body.dataset.print;
  });
  const steps = timelineSteps(group);
  const entries = [...content.querySelectorAll('.chronicle-entry')];
  if (entries.length !== steps.length) problems.push(`chronicle: ${entries.length} beats shown, timeline has ${steps.length}`);
  entries.forEach(li => {
    const body = li.querySelector('.chronicle-body');
    if (!body || !body.textContent.trim()) problems.push(`chronicle step ${li.dataset.step} (${li.dataset.place}): no text`);
  });
  closeCodex();
  return { problems, media: [...media] };
}

// Back closes one layer at a time, top-most first; closing by hand leaves
// no entry behind for Back to stumble over.
async function checkBack(page, group) {
  const problems = [];
  const layers = () => page.evaluate(() => ['lightbox', 'book-reader', 'bookshop', 'creature-panel', 'npc-panel', 'species-panel', 'lore-panel', 'codex']
    .filter(isPanelOpen).join(' + ') || 'map');
  const settle = () => page.waitForTimeout(150);
  const expect = async (where, want) => {
    await settle();
    const got = await layers();
    if (got !== want) problems.push(`back (${where}): expected ${want}, got ${got}`);
  };
  const back = () => page.evaluate(() => history.back());

  await page.evaluate(() => { openCodex('gallery'); document.querySelector('#codex-content [data-npc]').click(); });
  await page.evaluate(() => document.querySelector('#npc-panel-content [data-lightbox]').click());
  await expect('picture of a person in the Codex', 'lightbox + npc-panel + codex');
  await back(); await expect('from the picture', 'npc-panel + codex');
  await back(); await expect('from the person', 'codex');
  await page.evaluate(() => { document.querySelector('#codex-content [data-npc]').click(); closeNpcPanel(); });
  await expect('person closed by hand', 'codex');
  await back(); await expect('from the Codex', 'map');

  const place = await page.evaluate(g => {
    const hs = WICKERMOOR_HOTSPOTS.find(h => isUnlockedForGroup(h.id, g));
    openPanel(hs.id, hs.label);
    openNpcPanel(Object.keys(NPCS)[0]);
    return hs.id;
  }, group);
  await back(); await expect(`from a person over ${place}`, 'lore-panel');
  await back(); await expect(`from ${place}`, 'map');
  return problems;
}

// A person's page links to every step of the group's story that names them,
// and following a link lands on that mention; nobody links to a place the
// group hasn't unlocked.
// The night effects come at random moments, so each is brought on here and
// drawn at its height, on both maps.
function checkNight() {
  const problems = [];
  // Total darkness on a map's lighting canvas at animation time t.
  const darkness = (key, t) => {
    renderLightingForLayer(key, t);
    const c = document.getElementById(MAP_LAYERS[key].lightingCanvasId);
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i];
    return sum;
  };
  // The clock's hours: each four long, and each its own light on every map.
  const starts = [7, 11, 15, 19, 23, 3];
  HOUR_KEYS.forEach((hour, i) => {
    [[starts[i], 0], [(starts[i] + 3) % 24, 59]].forEach(([h, m]) => {
      if (hourNow(new Date(2026, 0, 1, h, m)) !== hour) problems.push(`clock: ${h}:${m} isn't ${hour}`);
    });
  });
  for (const key of ['main', 'wickermoor']) {
    const seen = HOUR_KEYS.map(hour => { chooseHour(hour); veilNow = null; return darkness(key, 1); });
    if (new Set(seen).size !== seen.length || !(Math.min(...seen) > 0)) problems.push(`clock: the hours look alike on ${key}`);
  }
  chooseHour(null);
  if (chosenHour !== 'midnight') problems.push(`clock: a first visit starts at ${chosenHour}, not midnight`);
  chooseHour('midnight'); // the rest needs a dark hour, whatever time it is
  veilNow = null;
  const quiet = () => [gust, headlightFault, lightning].forEach(e => { e.at = Infinity; });
  const T = 1e5;
  for (const key of ['main', 'wickermoor']) {
    quiet();
    const calm = darkness(key, T);
    lightning.at = T - 0.6;
    if (!(darkness(key, T) < calm * 0.85)) problems.push(`night ${key}: lightning doesn't lighten the map`);
    quiet();
    // Followed all the way across: it comes from a random side.
    gust.at = T;
    const dimmed = new Set();
    for (let into = 0; into < gust.seconds; into += 0.05) {
      updateGust(T + into);
      MAP_LAYERS[key].lights.forEach(l => { if (windOn(l) < 0.6) dimmed.add(l); });
    }
    const flames = MAP_LAYERS[key].lights.filter(l => !l._windproof);
    if (!flames.length || dimmed.size !== flames.length) problems.push(`night ${key}: a gust dims ${dimmed.size} of ${flames.length} flames`);
  }
  quiet();
  headlightFault.at = T - 0.9;
  darkness('main', T);
  if (!(headlight < 0.2)) problems.push("night: the headlight doesn't go out");
  quiet();
  // Each of the Fallen has lights, and they rise while its outline shows.
  gustFront = null;
  Object.entries(FALLEN).forEach(([id, { lights }]) => {
    const hs = WICKERMOOR_HOTSPOTS.find(h => h.id === id);
    const own = WICKERMOOR_LIGHTS.filter(l => lights.test(l.name));
    if (!hs || !own.length) { problems.push(`night: ${id} has no outline or no lights`); return; }
    const settle = () => { for (let i = 0; i < 40; i++) updateNotice(T + (settle.n = (settle.n || 0) + 0.1)); };
    showProvinceReveal('wickermoor', hs.d);
    settle();
    if (!own.every(l => noticeEffect(l) > 1.3)) problems.push(`night: ${id}'s lights don't rise when pointed at`);
    if (!WICKERMOOR_LIGHTS.some(l => noticeEffect(l) < 0.6)) problems.push(`night: no lights sink around ${id}`);
    hideProvinceReveal('wickermoor');
    settle();
    if (own.some(l => noticeEffect(l) !== 1)) problems.push(`night: ${id} doesn't settle again`);
  });
  document.querySelectorAll('.feather').forEach(f => f.remove());
  gustFront = { x: -1, y: 0, reached: 0 };
  shedFeathers();
  if (!document.querySelector('.feather')) problems.push('night: no feathers fall');
  gustFront = null;
  openDarkEyes();
  if (!darkEyes) return [...problems, 'night: no eyes open'];
  const r = darkEyes.el.getBoundingClientRect();
  scareEyes(r.left + 500, r.top);
  if (!darkEyes) problems.push('night: eyes scared from far away');
  scareEyes(r.left, r.top);
  if (darkEyes) problems.push("night: eyes don't close when the mouse is near");
  return problems;
}

async function checkMeetings(page, group) {
  const problems = await page.evaluate(g => {
    const problems = [];
    const named = new Set();
    WICKERMOOR_HOTSPOTS.filter(h => isUnlockedForGroup(h.id, g))
      .forEach(h => npcIdsIn(revealedLoreHtml(h.id, g, getRecognizedName())).forEach(id => named.add(id)));
    knownNpcIds().forEach(id => {
      openNpcPanel(id);
      const links = [...document.querySelectorAll('#npc-panel-content .met-link')].map(b => ({ ...b.dataset }));
      if (named.has(id) && !links.some(l => l.step)) problems.push(`met ${id}: named in the story, but no link to it`);
      links.forEach(l => {
        if (!isUnlockedForGroup(l.place, g)) problems.push(`met ${id}: links to locked ${l.place}`);
        openNpcPanel(id);
        openMeeting(l);
        const at = document.querySelector('#panel-content .met-mention');
        if (currentOpenPanelId !== l.place) problems.push(`met ${id}: opened ${currentOpenPanelId}, not ${l.place}`);
        if (l.step && at?.dataset.npc !== id) problems.push(`met ${id}: step ${l.step} doesn't lead to a mention`);
      });
    });
    closeNpcPanel();
    closePanel();
    return problems;
  }, group);
  await page.waitForTimeout(300);

  // From the Codex: Back returns to the gallery, then to the map.
  await page.evaluate(() => { openCodex('gallery'); openNpcPanel('adela'); });
  await page.waitForTimeout(150);
  await page.click('#npc-panel-content .met-link');
  await page.waitForTimeout(400);
  const open = () => page.evaluate(() => ['npc-panel', 'lore-panel', 'codex'].filter(isPanelOpen).join(' + ') || 'map');
  if (await open() !== 'lore-panel + codex') problems.push(`met, from the Codex: ${await open()} open`);
  for (const want of ['codex', 'map']) {
    await page.evaluate(() => history.back());
    await page.waitForTimeout(200);
    if (await open() !== want) problems.push(`met, Back: expected ${want}, got ${await open()}`);
  }
  return problems;
}

// Links to one person, creature or step: followed by the party they belong
// to, they open it; followed by another party, or by someone not recognised
// yet, they give nothing away (and open once a name that allows it is typed).
async function checkLinks(browser, base, names) {
  const problems = [];
  const visit = async (hash, name) => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
    page.on('pageerror', e => problems.push(`link ${hash}: script error: ${e.message}`));
    await page.goto(base + hash);
    if (name) await page.evaluate(n => recognizeEnteredName({ value: n }, {}), name);
    await page.click('.enter-btn');
    await page.waitForFunction(() => routerReady);
    await page.waitForTimeout(400);
    return page;
  };
  const state = page => page.evaluate(() => {
    const line = chronicleReadingLine() + 30; // past the gap left under the bar
    const at = [...document.querySelectorAll('.chronicle-entry')].find(e => e.getBoundingClientRect().bottom > line);
    return {
      open: ['npc-panel', 'creature-panel', 'lore-panel', 'codex'].filter(isPanelOpen).join(' + '),
      step: codexTab === 'chronicle' ? at?.dataset.step : null,
      note: document.querySelector('.codex-link-note')?.textContent || '', hash: location.hash,
      nameBox: document.querySelector('.codex-name-label')?.textContent || '',
      npc: document.querySelector('#npc-panel-content .panel-title')?.textContent || '',
      creature: document.querySelector('#creature-panel-content .panel-title')?.textContent || '',
    };
  });
  const close = page => page.context().close();

  // Something only the first party has of each kind.
  const [mine, other] = [names['1'], names['2']];
  const maker = await visit('', mine);
  const links = await maker.evaluate(() => {
    const only = (tab, kind) => metCodexIds(kind).find(id => {
      const e = kind === 'npc' ? NPCS[id] : BESTIARY[id];
      const met = kind === 'npc' ? e.metBy : e.groups;
      return met && met.join() === '1' && !(e.knownTo && !e.knownTo.includes('1'));
    });
    const npc = only('gallery', 'npc'), creature = only('bestiary', 'creature');
    const steps = timelineSteps('1');
    return {
      npc: { hash: `#codex/gallery/${codexLinkKey('gallery', npc)}`, id: npc, name: NPCS[npc].name },
      creature: { hash: `#codex/bestiary/${codexLinkKey('bestiary', creature)}`, id: creature, name: BESTIARY[creature].name },
      step: { hash: `#codex/chronicle/${stepLinkKey('1', steps[steps.length - 3])}`, step: String(steps.length - 2) },
    };
  });
  await close(maker);

  for (const kind of ['npc', 'creature']) {
    const { hash, name } = links[kind];
    let page = await visit(hash, mine);
    let s = await state(page);
    if (s.open !== `${kind}-panel + codex` || s[kind] !== name) problems.push(`link to ${name}: opened ${s.open} "${s[kind]}"`);
    await page.evaluate(() => history.back());
    await page.waitForTimeout(200);
    if ((s = await state(page)).open !== 'codex') problems.push(`link to ${name}, Back: ${s.open} open`);
    await close(page);

    page = await visit(hash, other);
    s = await state(page);
    if (s.open !== 'codex' || !s.note) problems.push(`link to ${name}, another party: ${s.open} open, note "${s.note}"`);
    if ((await page.evaluate(() => document.getElementById('codex').textContent + location.href)).includes(name)) problems.push(`link to ${name}: names them to another party`);
    await close(page);

    page = await visit(hash);
    s = await state(page);
    if (s.open !== 'codex' || !s.nameBox.includes('follow this link')) problems.push(`link to ${name}, not recognised: ${s.open} open, "${s.nameBox}"`);
    await page.fill('#codex-name-input', mine);
    await page.press('#codex-name-input', 'Enter');
    await page.waitForTimeout(300);
    if ((s = await state(page)).open !== `${kind}-panel + codex` || s[kind] !== name) problems.push(`link to ${name}, once recognised: opened ${s.open}`);
    await close(page);
  }

  let page = await visit(links.step.hash, mine);
  await page.waitForTimeout(1500); // pictures above it load
  let s = await state(page);
  if (s.step !== links.step.step) problems.push(`link to step ${links.step.step}: at step ${s.step}`);
  // The bar names the chapter; a larger text size keeps the place.
  const bar = await page.evaluate(() => {
    const step = document.getElementById('chronicle-step-' + timelineSteps('1').slice(-3)[0].step);
    let chapter = step;
    while (!chapter.matches('.chronicle-chapter')) chapter = chapter.previousElementSibling;
    const body = () => parseFloat(getComputedStyle(step.querySelector('.panel-body')).fontSize);
    const was = body(), top = step.getBoundingClientRect().top;
    document.querySelector('[data-action="textLarger"]').click();
    return {
      wanted: chapter.textContent, shown: document.querySelector('.chronicle-now').textContent,
      stuck: Math.abs(document.querySelector('.chronicle-bar').getBoundingClientRect().top - document.getElementById('codex-content').getBoundingClientRect().top),
      grew: body() > was, moved: Math.abs(step.getBoundingClientRect().top - top),
    };
  });
  if (bar.shown !== bar.wanted) problems.push(`chapter bar: shows "${bar.shown}" in "${bar.wanted}"`);
  if (bar.stuck > 1) problems.push(`chapter bar: ${bar.stuck}px from the top`);
  if (!bar.grew || bar.moved > 4) problems.push(`text size: ${bar.grew ? '' : 'did not grow, '}moved the page ${bar.moved}px`);
  await page.click('#codex-search');
  if (!await page.isVisible('#codex #index-filter')) problems.push('codex search button: search did not open');
  await page.click('#codex-search');
  if (await page.isVisible('#index-filter')) problems.push('codex search button: search did not close');
  await close(page);

  page = await visit(links.step.hash, other);
  if (!(s = await state(page)).note || s.step !== '1') problems.push(`link to group 1's step, another party: note "${s.note}", at step ${s.step}`);
  await close(page);
  // The GM is taken to the story of whichever party the link is from.
  page = await visit('');
  const forGm = await page.evaluate(() => {
    setRecognizedIdentity({ admin: true });
    openCodex('chronicle');
    const step = timelineSteps('3')[4];
    followCodexLink(stepLinkKey('3', step));
    return { group: chronicleGroup(), step: step.step };
  });
  await page.waitForTimeout(500);
  if (forGm.group !== '3' || (s = await state(page)).step !== String(forGm.step)) problems.push(`link to group 3's step, GM: group ${forGm.group}, step ${s.step}`);
  await close(page);
  page = await visit(links.step.hash);
  await page.fill('#codex-name-input', mine);
  await page.click('[data-action="submitCodexName"]');
  await page.waitForTimeout(1500);
  if ((s = await state(page)).step !== links.step.step) problems.push(`link to step, once recognised: at step ${s.step}`);
  await close(page);
  return problems;
}

// The Party tab, with made-up cards. SHOTS=<folder> saves screenshots there.
async function checkParty(browser, base) {
  const problems = [];
  const page = await (await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 })).newPage();
  page.on('pageerror', e => problems.push(`party: script error: ${e.message}`));
  await page.goto(base);
  await page.click('.enter-btn');
  await page.waitForTimeout(1200);
  const found = await page.evaluate(() => {
    const out = [];
    const expect = (what, ok) => { if (!ok) out.push(`party: ${what}`); };
    const tab = document.getElementById('codex-tab-party');
    const cards = () => [...document.querySelectorAll('.party-grid .codex-card-name')].map(n => n.textContent).join();
    const as = who => { setRecognizedIdentity(who); openCodex('party'); };
    Object.keys(PARTY_CARDS).forEach(g => { delete PARTY_CARDS[g]; });
    PARTY_CARDS['1'] = [{ name: 'Ada <b>', sheet: '', portrait: '' }];
    as({ groupId: '1', name: 'x' });
    expect('shown without a linked sheet', tab.hidden && codexTab === 'bestiary');
    PARTY_CARDS['1'].push({ name: 'Bo', sheet: 'https://www.dndbeyond.com/characters/1', portrait: 'npc/NPC_Vex.webp' });
    PARTY_CARDS['2'] = [{ name: 'Cy', sheet: 'https://www.dndbeyond.com/characters/2', portrait: '' }];
    as({ groupId: '2', name: 'x' });
    expect(`group 2 sees ${cards()}`, cards() === 'Cy');
    as({ admin: true });
    expect(`the GM sees ${cards()}`, cards() === 'Ada <b>,Bo,Cy');
    as({ groupId: '3', name: 'x' });
    expect('shown to a party without cards', tab.hidden && !cards());
    as({ groupId: '1', name: 'x' });
    expect(`group 1 sees ${cards()}`, cards() === 'Ada <b>,Bo' && !tab.hidden);
    const links = [...document.querySelectorAll('.party-sheet')];
    expect('wrong sheet link', links.length === 1 && links[0].href === 'https://www.dndbeyond.com/characters/1' && links[0].target === '_blank');
    return out;
  });
  problems.push(...found);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 780 });
    const fits = await page.evaluate(() => document.getElementById('codex-content').scrollWidth <= innerWidth
      && [...document.querySelectorAll('.codex-tab')].every(t => t.getBoundingClientRect().left >= 0 && t.getBoundingClientRect().right <= innerWidth));
    if (!fits) problems.push(`party: doesn't fit a screen ${width} wide`);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `party-${width}.png`) });
  }
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: path.join(process.env.SHOTS, 'party-desktop.png') });
  }
  await page.context().close();
  return problems;
}

// The map of Wickermoor Village: every place opens a card, showing only people
// the visitor's group has met, and the bookstore and people open on top of it.
async function checkVillage(browser, base) {
  const problems = [];
  const problem = text => problems.push(`village: ${text}`);
  for (const [size, viewport] of [['phone', { width: 390, height: 780 }], ['desktop', { width: 1440, height: 900 }]]) {
    const phone = size === 'phone';
    const page = await (await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone })).newPage();
    page.on('pageerror', e => problem(`${size}: script error: ${e.message}`));
    page.on('response', r => { if (r.status() >= 400) problem(`${r.status()} ${r.url()}`); });
    const shot = async name => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `village-${name}-${size}.png`) }); };
    const layers = () => page.evaluate(() => ['book-reader', 'bookshop', 'npc-panel', 'village', 'lore-panel'].filter(isPanelOpen).join());
    const expectLayers = async (what, want) => {
      await page.waitForTimeout(500);
      const got = await layers();
      if (got !== want) problem(`${size}: ${what}: "${got}" open, not "${want}"`);
    };
    const press = target => (phone ? page.tap(target) : page.click(target));
    await page.goto(base);
    await page.click('.enter-btn');
    await page.waitForTimeout(1200);
    await page.evaluate(() => { setRecognizedIdentity({ groupId: '3', name: 'x' }); openWickermoor(); openPanel('wm_village', 'Wickermoor Village'); });
    await page.waitForTimeout(600);
    await shot('door');
    await press('[data-action="openVillage"]');
    await page.evaluate(() => document.querySelector('.village-map img').decode());
    await expectLayers('the map', 'village,lore-panel');
    await shot('map');

    // It opens on the houses: the map reaches both ends of the screen, and
    // Founder's Round is about in the middle.
    const opening = await page.evaluate(() => {
      const m = document.querySelector('.village-map').getBoundingClientRect();
      const v = document.getElementById('village-view').getBoundingClientRect();
      const round = document.querySelector('[data-place="founders_round"] path').getBoundingClientRect();
      const off = Math.hypot((round.left + round.right - v.left - v.right) / v.width, (round.top + round.bottom - v.top - v.bottom) / v.height);
      return m.top <= v.top + 1 && m.bottom >= v.bottom - 1 && off < 0.6;
    });
    if (!opening) problem(`${size}: the map doesn't open on the houses`);
    // All the way out shows the whole map.
    await page.evaluate(() => zoomVillage(-9));
    const whole = await page.evaluate(() => {
      const m = document.querySelector('.village-map').getBoundingClientRect();
      const v = document.getElementById('village-view').getBoundingClientRect();
      return m.left >= v.left - 1 && m.right <= v.right + 1 && m.top >= v.top - 1 && m.bottom <= v.bottom + 1;
    });
    if (!whole) problem(`${size}: the map opens partly out of view`);

    // The middle of every place's name belongs to that place, with the
    // whole map in view (where some names are left out) and enlarged.
    const covered = await page.evaluate(() => [0, 1].flatMap(enlarged => {
      const bad = [];
      if (enlarged) {
        zoomVillage(9);
        const missing = [...document.querySelectorAll('.village-place text')].filter(t => t.style.display === 'none');
        if (missing.length) bad.push(`no name for ${missing.map(t => t.textContent)} on the enlarged map`);
      }
      const view = document.getElementById('village-view');
      document.querySelectorAll('.village-place').forEach(g => {
        const label = g.querySelector('text');
        if (!label || label.style.display === 'none') return;
        label.scrollIntoView({ block: 'center', inline: 'center' });
        const r = label.getBoundingClientRect();
        const v = view.getBoundingClientRect();
        if (r.left < v.left || r.right > v.right) bad.push(`${g.dataset.place}'s name runs off the map`);
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.village-place');
        if (hit !== g) bad.push(`${g.dataset.place}'s name is covered by ${hit?.dataset.place}`);
        document.querySelectorAll('.village-place text').forEach(o => {
          const q = o.getBoundingClientRect();
          if (o !== label && q.left < r.right && r.left < q.right && q.top + 3 < r.bottom && r.top + 3 < q.bottom) bad.push(`${g.dataset.place}'s name overlaps ${o.textContent}`);
        });
      });
      if (enlarged) zoomVillage(-9);
      return bad;
    }));
    covered.forEach(b => problem(`${size}: ${b}`));

    const cards = await page.evaluate(() => {
      const bad = [];
      for (const who of [{ groupId: '1', name: 'x' }, { groupId: '2', name: 'x' }, { groupId: '3', name: 'x' }]) {
        setRecognizedIdentity(who);
        const met = metCodexIds('npc');
        for (const p of VILLAGE_PLACES) {
          openVillagePlace(p.id);
          const card = document.getElementById('village-card');
          const spot = document.querySelector('.village-place.current path').getBoundingClientRect();
          const over = card.getBoundingClientRect();
          if (p.id !== 'homes' && spot.right > over.left + 1 && (spot.top + spot.bottom) / 2 > over.top) bad.push(`${p.id}'s card covers it`);
          if (card.hidden || !card.textContent.includes(p.name)) bad.push(`${p.id}'s card doesn't show`);
          card.querySelectorAll('[data-npc]').forEach(b => { if (!met.includes(b.dataset.npc)) bad.push(`group ${who.groupId} is shown ${b.dataset.npc}`); });
        }
      }
      return bad;
    });
    cards.forEach(b => problem(`${size}: ${b}`));

    await page.evaluate(() => { closeVillagePlace(); });
    await press('[data-place="bookstore"] text');
    await page.waitForTimeout(300);
    await shot('bookstore');
    const overlap = await page.evaluate(() => {
      const a = document.querySelector('.village-place.current path').getBoundingClientRect();
      const b = document.getElementById('village-card').getBoundingClientRect();
      return a.left < b.right && b.left < a.right && a.bottom > b.top;
    });
    if (overlap) problem(`${size}: the card covers its own place`);
    await press('#village-card [data-npc="eleanor"]');
    await expectLayers('a person', 'npc-panel,village,lore-panel');
    await shot('person');
    if (!phone) {
      // The card stays in reach beside a person, to go on to the next.
      await page.evaluate(() => openVillagePlace('founders_round'));
      await expectLayers('another place', 'village,lore-panel');
      const people = await page.$$eval('.village-person', bs => bs.map(b => b.dataset.npc));
      if (people.length < 2) problem('nobody to switch between in the square');
      for (const id of people) {
        await press(`#village-card [data-npc="${id}"]`);
        await expectLayers(`meeting ${id}`, 'npc-panel,village,lore-panel');
        if (!await page.evaluate(id => document.querySelector('#npc-panel .panel-title').textContent.includes(NPCS[id].name), id)) problem(`${id}'s panel doesn't show`);
      }
      await shot('people');
      await page.evaluate(() => { openVillagePlace('bookstore'); openNpcPanel('eleanor'); });
      await page.waitForTimeout(300);
    }
    await page.evaluate(() => history.back());
    await expectLayers('Back from a person', 'village,lore-panel');
    await press('#village-card [data-action="openBookshop"]');
    await expectLayers('the bookstore', 'bookshop,village,lore-panel');
    await page.keyboard.press('Escape');
    await expectLayers('Escape from the bookstore', 'village,lore-panel');
    await page.keyboard.press('Escape');
    await expectLayers('Escape from a card', 'village,lore-panel');
    if (!await page.evaluate(() => document.getElementById('village-card').hidden)) problem(`${size}: Escape leaves the card open`);
    // The clock opens over the map, closes with Escape and Back, and each
    // hour lights its own windows; as drawn, none.
    await press('#village-zoom .clock-btn');
    await page.waitForTimeout(400);
    if (!await page.evaluate(() => isPanelOpen('clock'))) problem(`${size}: the clock doesn't open`);
    await shot('clock');
    await page.keyboard.press('Escape');
    if (await page.evaluate(() => isPanelOpen('clock'))) problem(`${size}: Escape doesn't close the clock`);
    await press('#village-zoom .clock-btn');
    await page.waitForTimeout(400);
    await page.evaluate(() => history.back());
    await page.waitForTimeout(300);
    if (await page.evaluate(() => isPanelOpen('clock'))) problem(`${size}: Back doesn't close the clock`);
    await expectLayers('the clock closed', 'village,lore-panel');
    for (const hour of ['evening', 'day']) {
      await press('#village-zoom .clock-btn');
      await page.waitForTimeout(400);
      if (hour === 'day') await press('#clock [data-hour="day"]');
      else {
        const face = await page.locator('.clock-hours').boundingBox();
        const at = [face.x + face.width * 0.85, face.y + face.height * 0.72];
        await (phone ? page.touchscreen.tap(...at) : page.mouse.click(...at));
      }
      const now = await page.evaluate(() => [lightingMode, isPanelOpen('clock')].join());
      if (now !== `${hour},false`) problem(`${size}: choosing ${hour} on the clock gives ${now}`);
      await page.waitForTimeout(400);
    }
    const dark = await page.evaluate(() => {
      const bad = [];
      if (getComputedStyle(document.querySelector('.village-night')).display !== 'none') bad.push('lights show on the map as drawn');
      HOUR_KEYS.forEach(hour => {
        chooseHour(hour);
        villageHour = null; // at once, without the wait of each house
        renderLightingForLayer('village', 100);
        const wrong = villageGroups.filter(g => !g.el || +g.el.style.opacity !== (g.lit.includes(hour) ? 1 : 0));
        if (wrong.length) bad.push(`${wrong.length} houses are wrong at ${hour}`);
        if (!villageGroups.some(g => g.on)) bad.push(`nothing is lit at ${hour}`);
        const nightOwls = VILLAGE_LIGHTS.filter(h => ['attic', 'pyemether'].includes(h.lit)).map(h => h.group);
        if (hour !== 'witching' && nightOwls.some(g => g.on)) bad.push(`the attic or the Pyemether House is lit at ${hour}`);
        if (hour === 'midnight' && villageGroups.some(g => !g.on && !nightOwls.includes(g))) bad.push('a house is dark at midnight');
        if (hour === 'witching') {
          const awake = VILLAGE_LIGHTS.filter(h => ['attic', 'bakery', 'pyemether'].includes(h.lit)).map(h => h.group);
          if (villageGroups.filter(g => g.on).some(g => !awake.includes(g)) || !awake.every(g => g.on)) bad.push('the witching hour has other lights than the attic, the bakery and the Pyemether House');
        }
      });
      return bad;
    });
    dark.forEach(b => problem(`${size}: ${b}`));
    if (!phone) {
      // The wheel zooms, and what's under the pointer stays there (on a map
      // wider than the screen; a narrower one sits in the middle).
      await page.evaluate(() => { zoomVillage(9); zoomVillage(-1); centreVillageOn(760, 1200); });
      await page.mouse.move(600, 420);
      const under = () => page.evaluate(() => { const p = villagePointAt(600, 420); return [p.x, p.y, villageScale()]; });
      for (const wheel of [-200, 100]) {
        const before = await under();
        await page.mouse.wheel(0, wheel);
        await page.waitForTimeout(200);
        const after = await under();
        if (Math.sign(after[2] - before[2]) !== -Math.sign(wheel)) problem(`the wheel (${wheel}) doesn't zoom`);
        if (Math.hypot(after[0] - before[0], after[1] - before[1]) > 4) problem(`the wheel (${wheel}) moves the map from under the pointer`);
      }
      const [left, top] = await page.evaluate(() => { zoomVillage(9); const v = document.getElementById('village-view'); return [v.scrollLeft, v.scrollTop]; });
      await page.mouse.move(700, 500); await page.mouse.down(); await page.mouse.move(600, 380, { steps: 4 }); await page.mouse.up();
      const moved = await page.evaluate(() => { const v = document.getElementById('village-view'); return [v.scrollLeft, v.scrollTop, document.getElementById('village-card').hidden]; });
      if (moved[0] - left < 90 || moved[1] - top < 110) problem('dragging doesn\'t move the map');
      if (!moved[2]) problem('a drag opens a place');
      await page.focus('[data-place="smithy"]'); await page.keyboard.press('Enter');
      if (await page.evaluate(() => document.querySelector('#village-card h2').textContent) !== 'The Smithy') problem('Enter doesn\'t open a place');
    }
    // Following "where you met them" leaves the map for the story.
    await page.evaluate(() => { openVillagePlace('constable'); openNpcPanel('doris'); });
    await page.click('#npc-panel-content .met-link');
    await expectLayers('where you met someone', 'lore-panel');
    await page.evaluate(() => openVillage()); await page.waitForTimeout(300);
    await page.evaluate(() => history.back());
    await expectLayers('Back from the map', 'lore-panel');
    await page.close();
  }
  return problems;
}

// The maps' easter eggs: each can be reached with a click or tap, moves (or,
// for reduced motion, only says its line), counts once, and clears up.
async function checkEggs(browser, base) {
  const problems = [];
  for (const [size, options] of [
    ['phone', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }],
    ['desktop', { viewport: { width: 1440, height: 900 } }],
    ['reduced motion', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }],
  ]) {
    const problem = text => problems.push(`eggs: ${size}: ${text}`);
    const page = await (await browser.newContext(options)).newPage();
    page.on('pageerror', e => problem(`script error: ${e.message}`));
    page.on('response', r => { if (r.status() >= 400) problem(`${r.status()} ${r.url()}`); });
    await page.goto(base);
    await page.click('.enter-btn');
    await page.waitForTimeout(1000);
    const eggs = await page.evaluate(() => { EGGS.forEach(egg => { egg.seconds = 0.8; }); return EGGS; });
    for (const { id, map } of eggs) {
      // Brings it to the middle of the screen.
      const at = await page.evaluate(async ({ id, map }) => {
        // (For reduced motion every style change takes effect a frame late.)
        const settle = () => new Promise(done => setTimeout(done, prefersReducedMotion() ? 350 : 50));
        if (map === 'village') { if (!isPanelOpen('village')) openVillage(); }
        else if (getActiveMapKey() !== map) openWickermoor();
        await settle();
        const spot = document.querySelector(`[data-egg="${id}"]`);
        const centre = () => { const r = spot.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
        if (map === 'village') spot.scrollIntoView({ block: 'center', inline: 'center' });
        else { zoomAtPoint(map, 3, innerWidth / 2, innerHeight / 2); await settle(); zoomState[map].tx += innerWidth / 2 - centre().x; zoomState[map].ty += innerHeight / 2 - centre().y; clampPan(map); applyZoomTransform(map); }
        await settle();
        const to = centre();
        const hit = document.elementFromPoint(to.x, to.y);
        return { ...to, hit: hit?.dataset.egg ?? hit?.className?.baseVal ?? hit?.id };
      }, { id, map });
      if (at.hit !== id) { problem(`${id}: "${at.hit}" is in the way`); continue; }
      await (options.hasTouch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
      await page.waitForTimeout(250);
      const seen = await page.evaluate(id => ({
        note: document.querySelector('#egg-note.show p')?.textContent === EGGS.find(egg => egg.id === id).words,
        parts: document.querySelectorAll('.egg > *').length,
        panel: isPanelOpen('lore-panel'),
      }), id);
      if (!seen.note) problem(`${id}: its line doesn't show`);
      if (!!seen.parts === (options.reducedMotion === 'reduce')) problem(`${id}: ${seen.parts} moving parts`);
      if (seen.panel) problem(`${id}: opened a place as well`);
      if (process.env.SHOTS && (id === 'jester' || id === 'gate')) await page.screenshot({ path: path.join(process.env.SHOTS, `eggs-${id}-${size}.png`) });
    }
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => ({
      left: document.querySelectorAll('.egg').length,
      lights: Object.values(MAP_LAYERS).flatMap(l => l.lights).filter(l => l.glow).length,
      playing: document.querySelectorAll('.egg-playing').length,
      count: document.querySelector('#egg-note span')?.textContent,
    }));
    if (after.left || after.lights || after.playing) problem(`left behind: ${JSON.stringify(after)}`);
    if (after.count !== `All ${eggs.length} secrets found`) problem(`counts "${after.count}"`);
    await page.close();
  }
  return problems;
}

// The antique bookstore: only through the unlocked village, every page of
// every book shows, books reopen where they were left, and Back and Escape
// close one layer at a time.
async function checkBooks(browser, base) {
  const problems = [];
  const page = await (await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 })).newPage();
  page.on('pageerror', e => problems.push(`books: script error: ${e.message}`));
  page.on('response', r => { if (r.status() >= 400) problems.push(`books: ${r.status()} ${r.url()}`); });
  const shot = async name => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `books-${name}.png`) }); };
  const expect = async (what, fn, arg) => { await page.waitForTimeout(200); if (!await page.evaluate(fn, arg)) problems.push(`books: ${what}`); };
  await page.goto(base);
  await page.click('.enter-btn');
  await page.waitForTimeout(1200);
  await page.evaluate(() => { openWickermoor(); openPanel('wm_village', 'Wickermoor Village'); });
  await expect('the way in shows while the village is locked', () => !document.querySelector('.village-doors'));
  await page.evaluate(() => { setRecognizedIdentity({ groupId: '1', name: 'x' }); openPanel('wm_village', 'Wickermoor Village'); });
  await page.waitForTimeout(600);
  await shot('village-phone');
  await page.click('.village-doors [data-action="openBookshop"]');
  await expect('the shelf is empty', () => document.querySelectorAll('.book-cover').length > 0);
  // Books only some parties have found stay off everyone else's shelf.
  const shelves = await page.evaluate(() => {
    const bad = [];
    for (const who of [{ groupId: '1', name: 'x' }, { groupId: '2', name: 'x' }, { groupId: '3', name: 'x' }, { admin: true }]) {
      setRecognizedIdentity(who);
      openBookshop();
      const shown = [...document.querySelectorAll('.book-cover')].map(c => c.dataset.book).sort().join();
      const want = Object.keys(BOOKS).filter(id => who.admin || !BOOKS[id].groups || BOOKS[id].groups.includes(who.groupId)).sort().join();
      if (shown !== want) bad.push(`${who.groupId ? `group ${who.groupId}` : 'the GM'} sees ${shown}`);
      Object.keys(BOOKS).filter(id => !want.split(',').includes(id)).forEach(id => {
        openBook(id);
        if (isPanelOpen('book-reader')) bad.push(`group ${who.groupId} can open ${id}`);
      });
    }
    setRecognizedIdentity({ groupId: '1', name: 'x' });
    openBookshop();
    return bad;
  });
  shelves.forEach(b => problems.push(`books: ${b}`));
  await page.waitForTimeout(400);
  await shot('shelf-phone');
  for (const id of await page.evaluate(() => Object.keys(BOOKS))) {
    const bad = await page.evaluate(async id => {
      openBook(id);
      const bad = [];
      for (let i = 0; i < BOOKS[id].pages.length; i++) {
        if (reader.at !== i) bad.push(`page ${i + 1} opened as ${reader.at + 1}`);
        const holder = document.getElementById('book-page');
        const img = holder.querySelector('img');
        if (img) await img.decode().catch(() => bad.push(`page ${i + 1} doesn't show`));
        else if (!holder.textContent.trim()) bad.push(`page ${i + 1} is empty`);
        if (holder.scrollWidth > innerWidth) bad.push(`page ${i + 1} is wider than the screen`);
        turnPage(1);
      }
      closeBook();
      return bad;
    }, id);
    bad.forEach(b => problems.push(`books: ${id}: ${b}`));
  }
  await page.evaluate(() => { openBook('golden-bough'); turnPage(-20); turnPage(2); closeBook(); });
  await page.click('[data-book="golden-bough"]');
  await expect('a book lost its place', () => reader.at === 2 && document.getElementById('book-count').textContent === '3 / 21');
  await shot('page-phone');
  await page.click('#book-page img');
  await expect("tapping a page doesn't enlarge it", () => reader.zoom === 2 && document.querySelector('.book-leaf').offsetWidth > 900);
  await shot('zoomed-phone');
  await page.click('#book-page img');
  await page.keyboard.press('ArrowRight');
  await expect('the arrow keys turn no page', () => reader.at === 3 && reader.zoom === 0);
  const open = () => page.evaluate(() => ['book-reader', 'bookshop', 'lore-panel'].filter(isPanelOpen).join());
  await page.evaluate(() => history.back());
  await expect('Back from a book', () => !isPanelOpen('book-reader') && isPanelOpen('bookshop'));
  await page.evaluate(() => { openBook('childlore'); turnPage(-9); });
  await page.waitForTimeout(400);
  await shot('text-phone');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (await open() !== 'bookshop,lore-panel') problems.push(`books: Escape from a book left ${await open()}`);
  await page.evaluate(() => history.back()); await page.waitForTimeout(200);
  if (await open() !== 'lore-panel') problems.push(`books: Back from the bookstore left ${await open()}`);
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => openBookshop()); await page.waitForTimeout(500); await shot('shelf-desktop');
    await page.evaluate(() => { document.getElementById('bookshop-content').scrollTop = 9999; }); await shot('found-desktop');
    await page.evaluate(() => { openBook('monastery-notes'); }); await page.waitForTimeout(500); await shot('notes-desktop');
    await page.evaluate(() => { openBook('hazardous-fauna'); turnPage(-9); }); await page.waitForTimeout(900); await shot('page-desktop');
    await page.evaluate(() => { openBook('golden-bough'); turnPage(-30); turnPage(11); }); await page.waitForTimeout(500); await shot('text-desktop');
  }
  await page.context().close();
  return problems;
}

// Adela's tarot reading: reached from the estate and from her page, one card
// per character that stays until their party's story goes on.
async function checkTarot(browser, base) {
  const problems = [];
  for (const [size, viewport] of [['phone', { width: 390, height: 780 }], ['desktop', { width: 1280, height: 800 }]]) {
    const problem = text => problems.push(`tarot: ${size}: ${text}`);
    const page = await (await browser.newContext({ viewport, deviceScaleFactor: 2 })).newPage();
    page.on('pageerror', e => problem(`script error: ${e.message}`));
    page.on('response', r => { if (r.status() >= 400) problem(`${r.status()} ${r.url()}`); });
    const shot = async name => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `tarot-${name}-${size}.png`) }); };
    const expect = async (what, fn, arg) => { await page.waitForTimeout(400); if (!await page.evaluate(fn, arg)) problem(what); };
    await page.goto(base);
    await page.click('.enter-btn');
    await page.waitForTimeout(1200);
    await expect('open to someone unrecognised', () => { openTarot(); return !isPanelOpen('tarot') && !tarotButtonHtml(); });

    // No two of a party share a card, a second spelling of a name gets the
    // same one, and the next step of the story brings everyone another.
    const deals = await page.evaluate(groups => {
      const bad = [];
      const plain = name => name.toLowerCase().replace(/[^a-z]/g, '');
      for (const [groupId, names] of Object.entries(groups)) {
        const deal = () => names.map(name => { setRecognizedIdentity({ groupId, name: name.toLowerCase() }); return fatedCard(); });
        const cards = deal();
        names.forEach((a, i) => names.forEach((b, j) => {
          if (i < j && (cards[i] === cards[j]) !== (plain(a) === plain(b))) bad.push(`${a} and ${b} draw ${cards[i]} and ${cards[j]}`);
        }));
        STORY_ORDER[groupId].push({});
        deal().forEach((card, i) => { if (card === cards[i]) bad.push(`${names[i]} keeps the same card`); });
        STORY_ORDER[groupId].pop();
        if (deal().join() !== cards.join()) bad.push(`group ${groupId}'s cards change by themselves`);
        if (!canVisitTarot()) bad.push(`group ${groupId} can't visit Adela`);
      }
      return bad;
    }, DATA.GROUPS);
    deals.forEach(problem);

    await page.evaluate(name => {
      setRecognizedIdentity({ groupId: '3', name });
      openWickermoor(); openPanel('wm_village', 'Wickermoor Village'); openVillage(); openVillagePlace('estate');
    }, DATA.GROUPS['3'][0].toLowerCase());
    await page.waitForTimeout(600);
    await shot('estate');
    await page.click('#village-card [data-action="openTarot"]');
    await expect("the table doesn't open", () => isPanelOpen('tarot') && document.querySelectorAll('#tarot .tarot-choices button').length === 2);
    await page.waitForTimeout(500);
    await shot('table');
    await page.click('[data-action="tarotCard"]');
    await expect("the cards aren't laid out", () => document.querySelectorAll('.tarot-pick').length === 5);
    await shot('fan');
    await expect('the cards run off the screen', () => [...document.querySelectorAll('.tarot-pick')].every(c => { const r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
    await page.click('.tarot-pick:last-child');
    await page.waitForTimeout(400);
    await shot('turning');
    await page.waitForTimeout(1500);
    await shot('card');
    await expect("the card isn't the character's own", () => document.querySelector('#tarot .panel-title')?.textContent === MAJOR_ARCANA[fatedCard()].name);
    await expect("the card's words run off the screen", () => { const c = document.getElementById('tarot-content'); return c.scrollWidth <= innerWidth && c.scrollHeight <= c.clientHeight; });
    await page.click('.tarot-face');
    await expect("the card doesn't enlarge", () => isPanelOpen('lightbox'));
    await page.keyboard.press('Escape');
    await expect('Escape from the enlarged card', () => !isPanelOpen('lightbox') && isPanelOpen('tarot'));
    await page.keyboard.press('Escape');
    await expect('Escape from the table', () => !isPanelOpen('tarot') && isPanelOpen('village'));
    await page.evaluate(() => openNpcPanel('adela'));
    await page.waitForTimeout(500);
    await shot('adela');
    await page.click('#npc-panel [data-action="openTarot"]');
    await page.click('[data-action="tarotCard"]');
    await expect('a card already drawn has to be picked again', () => document.querySelector('.tarot-drawn') && !document.querySelector('.turning'));
    await page.evaluate(() => history.back());
    await expect('Back from the table', () => !isPanelOpen('tarot') && isPanelOpen('npc-panel') && isPanelOpen('village'));
    // The whole reading: three different cards, kept until asked for again.
    await page.evaluate(() => openTarot());
    await page.click('[data-action="tarotReading"]');
    await expect('no cards to pick for a reading', () => document.querySelectorAll('.tarot-pick').length === 7);
    await shot('seven');
    await expect('the seven cards run off the screen', () => [...document.querySelectorAll('.tarot-pick')].every(c => { const r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
    for (let i = 0; i < 3; i++) { await page.click('.tarot-pick:last-child'); await page.waitForTimeout(150); }
    await page.waitForTimeout(3500);
    await shot('reading');
    const drawn = () => page.evaluate(() => [...document.querySelectorAll('.tarot-place')].map(p => p.querySelector('h4').textContent + p.querySelector('.tarot-way').textContent).join());
    const first = await drawn();
    if (new Set(first.split(',')).size !== 3) problem(`a reading of ${first}`);
    await expect('the reading is wider than the screen', () => { const c = document.getElementById('tarot-content'); return c.scrollWidth <= innerWidth; });
    await page.evaluate(() => { closeTarot(); openTarot(); });
    await page.click('[data-action="tarotReading"]');
    if (await drawn() !== first) problem('the last reading is forgotten');
    await page.click('[data-action="tarotAgain"]');
    await expect("can't ask the cards again", () => document.querySelectorAll('.tarot-pick').length === 7);
    // Every card shows, with all its meanings; the one card fits; and the GM can draw again.
    const cards = await page.evaluate(async () => {
      setRecognizedIdentity({ admin: true });
      openTarot();
      const bad = [];
      if (TAROT.length !== 78 || MAJOR_ARCANA.length !== 22) bad.push(`${TAROT.length} cards, ${MAJOR_ARCANA.length} of them Major Arcana`);
      for (const card of TAROT) {
        if (!card.about || !card.upright || !card.reversed) bad.push(`${card.name} has no meaning`);
        const img = new Image();
        img.src = card.image;
        await img.decode().catch(() => bad.push(`${card.name} doesn't show`));
      }
      for (let i = 0; i < MAJOR_ARCANA.length; i++) {
        showTarotCard(i);
        const c = document.getElementById('tarot-content');
        if (c.scrollHeight > c.clientHeight) bad.push(`${MAJOR_ARCANA[i].name} doesn't fit (${c.scrollHeight - c.clientHeight}px over)`);
      }
      return bad;
    });
    cards.forEach(problem);
    await page.click('.tarot-drawn [data-action="tarotCard"]');
    await expect("the GM can't draw again", () => document.querySelectorAll('.tarot-pick').length === 5);
    await page.context().close();
  }
  return problems;
}

// "Continue reading" offers the earliest unread step; saves from when only
// the furthest step was kept still count everything up to it as read.
function checkResume() {
  const problems = [];
  const group = chronicleGroup();
  const entries = chronicleEntries();
  const expect = (where, saved, want) => {
    store.set(CHRONICLE_PROGRESS_KEY, JSON.stringify({ [group]: saved }));
    const got = chronicleResumeStep(entries);
    if (got !== want) problems.push(`continue reading (${where}): expected step ${want}, got ${got}`);
  };
  expect('jumped ahead', [1, 2, 9], 3);
  expect('older save', 5, 6);
  expect('everything read', entries.map(e => e.step), null);
  store.set(CHRONICLE_PROGRESS_KEY, JSON.stringify({ [group]: 5 }));
  noteChronicleStepRead(9);
  if (chronicleResumeStep(entries) !== 6) problems.push('continue reading: adding to an older save lost its place');
  store.remove(CHRONICLE_PROGRESS_KEY);
  return problems;
}

(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const failures = [];
  const parts = process.argv.slice(2);
  const wanted = part => !parts.length || parts.includes(part);

  for (const [group, names] of Object.entries(DATA.GROUPS)) {
    if (!wanted(group)) continue;
    const name = names[0];
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    page.on('pageerror', e => failures.push(`group ${group}: script error: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') failures.push(`group ${group}: console error: ${m.text()}`); });
    page.on('response', r => { if (r.status() >= 400) failures.push(`group ${group}: ${r.status()} ${decodeURIComponent(r.url().slice(base.length))}`); });

    await page.goto(base);
    await page.click('.enter-btn');
    await page.waitForTimeout(800);
    // The self-hosted fonts (docs/fonts/) all load.
    const badFonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter(f => f.status === 'error').map(f => `${f.family} ${f.style} ${f.weight}`);
    });
    badFonts.forEach(f => failures.push(`group ${group}: font failed to load: ${f}`));
    // Every button's data-action has an entry in ACTIONS (js/main.js).
    const unwired = await page.evaluate(() => [...document.querySelectorAll('[data-action]')]
      .map(el => el.dataset.action).filter(a => !ACTIONS[a]));
    unwired.forEach(a => failures.push(`group ${group}: button action "${a}" isn't in ACTIONS`));
    // Recognised from the Codex's own name box: a wrong name shows nothing,
    // the right one fills in the tab that was open.
    const { recognized, codexProblems } = await page.evaluate(n => {
      const codexProblems = [];
      const content = document.getElementById('codex-content');
      const enter = typed => {
        document.getElementById('codex-name-input').value = typed;
        submitCodexName();
      };
      openCodex('chronicle');
      enter('not a character');
      if (getRecognizedGroup() || content.querySelector('.chronicle-entry')) codexProblems.push('codex name box: a wrong name was let in');
      enter(n);
      if (document.getElementById('codex-name-input')) codexProblems.push('codex name box: still there once recognised');
      if (codexTab !== 'chronicle' || !content.querySelector('.chronicle-entry')) codexProblems.push('codex name box: the Chronicle did not fill in');
      closeCodex();
      return { recognized: getRecognizedGroup(), codexProblems };
    }, name);
    codexProblems.forEach(p => failures.push(`group ${group}: ${p}`));
    if (recognized !== group) { failures.push(`group ${group}: "${name}" was recognized as group ${recognized}`); continue; }

    const { problems, media } = await page.evaluate(walkGroup);
    problems.push(...await checkBack(page, group), ...await checkMeetings(page, group), ...await page.evaluate(checkResume), ...await page.evaluate(checkNight));
    problems.forEach(p => failures.push(`group ${group}: ${p}`));
    media.forEach(src => {
      if (!fs.existsSync(path.join(DOCS, decodeURIComponent(src)))) failures.push(`group ${group}: missing file ${src}`);
    });
    console.log(`group ${group} (${name}): checked ${media.length} images/tracks, ${problems.length} problem(s)`);
    await page.close();
  }

  const names = Object.fromEntries(Object.entries(DATA.GROUPS).map(([g, n]) => [g, n[0]]));
  if (wanted('party')) failures.push(...await checkParty(browser, base));
  if (wanted('books')) failures.push(...await checkBooks(browser, base));
  if (wanted('village')) failures.push(...await checkVillage(browser, base));
  if (wanted('eggs')) failures.push(...await checkEggs(browser, base));
  if (wanted('tarot')) failures.push(...await checkTarot(browser, base));
  if (wanted('links')) failures.push(...await checkLinks(browser, base, names));

  await browser.close();
  server.close();
  if (failures.length) {
    console.error(`\n${failures.length} problem(s):\n  ` + [...new Set(failures)].join('\n  '));
    process.exit(1);
  }
  console.log('All good.');
})().catch(e => { console.error(e); process.exit(1); });
