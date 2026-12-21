# Druskenvald — The Land Between Life and Death

An interactive lore map for the Druskenvald setting: a self-contained,
single-page HTML site with a hand-drawn map, clickable province/species
lore panels, day/night lighting effects, and ambient music.

## Layout

```
docs/            The published site — this is what GitHub Pages serves
  index.html       generated; never edit directly (see Building, below)
  MAP_*.jpeg       map art
  CrookedMoon_Cover.jpg
  scenes/          province/story illustrations
  chapter-art/     chapter header art
  species/         species portraits
  npc/             NPC portraits (NPCS / WM_PORTRAITS)
  monsters/        monster, boss and familiar art
  audio/           background music and location ambience tracks

src/              Source files that get combined into docs/index.html
  template.html    HTML skeleton
  styles.css       all CSS
  js/              all JS logic, joined in the order listed in build.js
    util.js          storage wrapper and small helpers
    music.js         background music and location ambience tracks
    lighting.js      map layers, night lighting, light mode, hover reveal
    map.js           hotspots, zoom & pan, switching maps
    panels.js        lore / species / NPC panels and lore images
    unlocks.js       character-name recognition and group unlocks
    main.js          entry point and page-wide listeners
  data/
    descriptions.json   lore text, species, NPCs, groups/unlocks, image
                         and track references, chapters, locked teasers
    bestiary.json        the Codex's creatures (text, images, who's met them)
    hotspots.json        map hotspot shapes + settlement light positions

source-assets/    Large working files, not part of the published site
  MAP_Druskenvald_Sources.xcf        GIMP source — the main map's paths/vectors
  MAP_Wickermoor_Hollow_Sources.xcf  GIMP source — Wickermoor Hollow's
  crooked_moon_reference.md     full lore/rules reference document
  originals/       full-quality masters of everything optimize_assets.py
                   has compressed (same folder layout as docs/)
  crooked-house/   maps 12.1-12.4 (clean and gridded) and the Lockwood
                   family portrait: reference for the 3D Crooked House

crooked-house/    The Crooked House in 3D (see "The Crooked House" below);
                   builds into docs/crooked-house/

build.js          Combines src/* into docs/index.html — run after any edit
                   under src/: `node build.js`
extract_xcf.py     Syncs src/data/hotspots.json from source-assets/*.xcf
                   whenever the map's lights/outlines are edited in GIMP:
                   `python extract_xcf.py` (dry run) or `--apply` to write
```

## Using the site

- **Links:** the address follows what's on screen, e.g. `#ardengloom` or
  `#wickermoor/wm_crimson`, so any page can be shared (🔗 in a panel copies
  it). Back/Forward step through panels and maps. A link to a location the
  visitor's group hasn't unlocked just shows its locked "???" panel.
- **Search:** 🔍 (or press `/`) lists provinces, discovered Wickermoor
  locations, species, and people met in readable lore.
- **Who am I:** 👤 shows which character the visitor is recognised as,
  lets them switch, or "Forget me".
- **New lore:** Wickermoor locations with lore the visitor hasn't read yet
  (or that has changed since) get a pulsing outline until opened.
- **The Codex (📜):** Bestiary, Faces of the Hollow and Chronicle (see below).
- **Lighting:** the 🌙 button cycles night, dusk and day (no darkness).
- **Phones:** in portrait the map opens zoomed to fill the screen (swipe
  to explore, pinch out for the whole map, ⟲ to return). First tap on a
  place shows its name, second tap opens it; double-tap empty map to zoom
  in. Swipe a panel back the way it came in to close it.
- **Keyboard:** Tab moves between places on the map, Enter opens, Escape
  closes the top-most panel.

## Keeping the Codex up to date

- **A party meets a creature:** add its group id to that creature's
  `groups` in `src/data/bestiary.json` (e.g. `"groups": ["1", "2"]`).
  Creatures a group hasn't met don't appear at all. A creature with several forms can limit each
  picture to the groups that met that form with `imageGroups` (see the
  Vermin Familiar). Descriptions are written as what an onlooker would
  know — no weaknesses, abilities or secret origins — so keep new ones
  that way. Link to one from lore with `{{creature:id}}`.
- **Faces of the Hollow:** fills itself — an NPC appears once they're
  mentioned (`{{npc:id}}`) in lore the visitor can read — grouped by
  each NPC's `location` in `NPCS` (a Wickermoor id like `wm_village`; if
  left out, the first place their name comes up). Bios are each entry's
  `body`. Someone a group met who isn't named in their story text can be
  added with `metBy`, e.g. `"metBy": ["1", "3"]`.
- **Chronicle:** each group's story in the order it was played, from
  `STORY_ORDER` in `descriptions.json` — one list per group of beats like
  `{ "place": "wm_village", "beat": "Arrival", "date": "14 Mar 2026" }`.
  `beat` is one of the section headings in that group's write-up for the
  place (leave it out to mean the whole place); `date` is optional. The
  build stops if a beat's heading doesn't exist. Places a group has
  unlocked but the list doesn't mention yet appear at the end. Beats are
  filed under chapter headings from `WM_CHAPTERS` (chapter number, title,
  art, or a custom `heading` such as "Interlude · The Webwoods"). Each
  beat is written out in full in the Chronicle, with the `[[image]]`s its
  section names set beside the text (or the chapter art if it names
  none); each picture appears only once, at the first beat that has it,
  and opens full size when clicked.
  Keep a place's sections in the order they happened: each heading in
  the place's panel carries its step number from the timeline. "Show on
  the map" opens the place at that section; signed in as the GM you can
  switch between groups. A "Chapters" list at the top jumps to any
  chapter, and "Continue reading" picks up after the last beat the
  visitor read to the end (remembered in their browser). Reading a
  place's last beat in the Chronicle also clears its "new" glow on the
  map.
- **Locked teasers:** `WM_TEASERS` holds the rumour (`text` and `source`)
  shown on each locked location.

## Adding art or music

Drop new files into the right `docs/` folder, reference them in
`src/data/descriptions.json`, then run:

```
python optimize_assets.py           # dry run: shows what it would compress
python optimize_assets.py --apply   # compress, keep originals, fix references
node build.js
```

It needs [ffmpeg](https://ffmpeg.org/download.html). Images become WebP
(quality 90; no visible difference at the size the site shows them) and
music is re-encoded at LAME V0 with embedded cover art stripped. Originals
are moved to `source-assets/originals/`, never deleted, and references in
`src/` are updated automatically. The two maps and the cover image are
left untouched.

To **update** an existing image or track, either replace its master in
`source-assets/originals/` (same name) or drop the new version into `docs/`
under the same name as before — then run the same two commands. The script
rebuilds the published copy; it spots changed masters through
`source-assets/originals/manifest.json`, so commit that file too.

## Building

```
node build.js
```

Regenerates `docs/index.html` from everything under `src/`. Run this after
editing `template.html`, `styles.css`, anything in `js/`, or either file in
`src/data/`.

The build first checks the data and stops with a clear message if anything
is broken (unknown NPC/species ids, missing images or audio, `[[image]]`
tags not listed for that location, a name in two groups…). Other options:

```
node build.js --report     to-do list: unused art/audio, NPCs without bios,
                           locations no group has unlocked yet, etc.
node build.js --force      build even if the checks found errors
node build.js --hash WORD  print the hash for a new admin password
                           (paste into ADMIN_PASSWORD_HASH in src/js/unlocks.js)
```

On every push, GitHub also runs `tests/smoke.js`: it opens the built site
in a headless browser as one character of each group and goes through
every panel they can read, the Bestiary, the Gallery and the Chronicle,
failing on script errors, missing images or tracks, leftover `{{…}}` /
`[[…]]` tags, or a Chronicle beat with no text. To run it yourself:
`npm install --no-save playwright && npx playwright install chromium`,
then `node tests/smoke.js`.

### Writing lore

Link to an NPC or species with `{{npc:id}}`, `{{npc:id|shown text}}`,
`{{species:id}}` or `{{species:id|shown text}}` (ids are the keys in
`NPCS` / `SPECIES`). Place a location's image inside its text with
`[[filename without extension]]`.

Character names in `GROUPS` and the admin password reach the page only as
hashes, and locked lore is never rendered until unlocked — enough to keep
casual spoilers hidden, though the lore text itself is still in the page
source for anyone determined.

## The Crooked House

A first-person, solo vignette at the Crooked House (chapter 12), in the
browser, about ten minutes long: `crooked-house/` is its source,
`docs/crooked-house/` the built copy GitHub Pages serves. It isn't linked
from the map yet. It was an experiment and is finished at this scope: the
arrival, the porch and the foyer are built to final quality; the rest of the
house exists as a lit greybox (reachable with `?free`) and isn't planned.

The visit: a start screen (quality choice), the walk up from the open gate
at dusk, the house twisting into its true shape, the Crooked Man's welcome
on the porch, the storm breaking, No Escape, the door that opens by itself
and settles shut behind you; the foyer's portraits (their eyes follow you),
the Lockwood painting, the Druskenvalds and the guests' toothless portrait,
the swaying chandelier, teeth to find, things to look at closely (E). The
foyer's other doors are stuck. Climbing the stair ends it: the lantern
dies, he is on the landing in the next flash, and an end card follows.
Synthesised sound throughout.

It's a separate small project (TypeScript, Vite, Three.js with its WebGPU
renderer, falling back to WebGL2), because a real-time 3D game needs ES
modules, a bundler and shader tooling that the lore site doesn't.

```
cd crooked-house
npm install
npm run dev          # http://localhost:5173/?debug
npm run build        # type-check and bundle into ../docs/crooked-house (commit it)
```

**Controls:** click to look around, WASD or the arrows to walk, Shift to
hurry (the crooked floors can trip you), E or click to open a door. With
`?debug`: F flies, L calls down lightning.

**URL options:** `?start=gate|porch|foyer` (where to begin; default the gate,
the whole arrival), `?voice=silent` (subtitles only, no murmur), `?quality=low|medium|high|ultra` (remembered), `?webgl`
(force WebGL2), `?debug`, `?at=x,z,floor,yaw,pitch` (start at a plan
position in feet; floor `F1`/`F2`/`F3`/`AT`/`PORCH`), `?still` (no automatic
lightning), `?free` (no ending: climb on into the greybox upper floors),
`?fixedres` (no automatic resolution scaling), `?warp=0` (a straight house, for checking the plan), and
`?scene=lab&set=walls|floors|wood` (the material lab).

**Where things are:**

- `src/world/house-data.ts`: the house, traced from maps 12.1 to 12.4 in
  feet on the maps' 5 ft grid (x east, z south): walls, doors, windows,
  rooms, stairs, railings. Move a wall here and it moves in the game.
- `src/world/warp.ts`: the house's crookedness, one smooth distortion every
  vertex passes through, so walls lean and floors heave without cracking.
- `src/world/build.ts` and `geo.ts`: turn the plan into geometry, a
  collision mesh (stairs as ramps) and door and window records.
- `src/materials/library.ts`: every surface's material, generated in TSL
  from the surface's position (no image textures). `src/world/surfaces.ts`
  says which room uses which.
- `src/lighting/`: the lantern and the storm. `src/engine/`: renderer, post
  processing, quality tiers. `src/player/`: movement.
- `src/world/exterior.ts`, `grounds.ts`, `trees.ts`, `estate.ts`: the outside.
  `src/fx/`: sky, rain, grass, dust, haze. `src/audio/`: all the sound.
- `src/foyer/`: the portraits (painted in code by `painter.ts`), chandelier,
  dressing and teeth. `src/characters/crooked-man.ts`: him.
- `src/game/prologue.ts`: the arrival, stage by stage. `src/world/state.ts`:
  the live "how crooked, how ruined" controls the arrival drives.

**Tools** (need Playwright, as for `tests/smoke.js`):

- `node tools/shots.mjs [names]`: renders named viewpoints to `shots/`
  (`QUALITY`, `WIDTH`, `HEIGHT`, `BACKEND=webgl`; `SCENE=lab SET=walls` for
  the material lab). `python3 tools/sheet.py out.jpg a b c` makes a contact sheet.
- `node tools/walk-test.mjs`: walks scripted routes (front door, walls,
  both staircases, a door, the porch rail) and fails if any goes wrong.
- `node tools/check-dist.mjs [webgl]`: checks the built copy boots and renders.
- `node tools/plan-overlay.mjs`: draws the traced plan over the maps, to
  check the trace by eye.
- `node tools/arrival-test.mjs`: plays the visit from the gate and checks
  every stage happens, in order, through the ending to the end card.
- `node tools/sound-check.mjs`: runs the sound in a short scene and prints
  levels (catches silence, clipping and errors; it can't judge how it sounds).
- `node tools/stats.mjs`: draw calls and triangles per quality tier.
- `node tools/bench.mjs`: milliseconds per frame at the porch, foyer and
  yard (on the software renderer, so compare runs, not absolute numbers).
- `node tools/ending-shots.mjs`: the start screen, the ending's flash and
  the end card, for review.
- `node tools/paint-preview.mjs`: the portrait painter's output, as one sheet.

**Art you supply** goes in `crooked-house/public/art/` (currently the Lockwood
family portrait; its master is in `source-assets/crooked-house/`).

## GitHub Pages

Repo Settings → Pages → Source: **Deploy from a branch**, branch `main`,
folder **`/docs`**.
