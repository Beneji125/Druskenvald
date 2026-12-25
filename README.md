# Druskenvald — The Land Between Life and Death

An interactive lore map for the Druskenvald setting: a self-contained,
single-page HTML site with a hand-drawn map, clickable province/species
lore panels, day/night lighting effects, and ambient music.

## Layout

```
docs/            The published site — this is what GitHub Pages serves
  index.html       generated; never edit directly (see Building, below)
  MAP_*.jpeg       map art
  CrookedMoon_Cover.jpg   link-preview image; .webp copy is the title screen's
  fonts/           the site's fonts (self-hosted) and their OFL licences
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
    lighting.js      map layers, night lighting, hover reveal
    hours.js         the six hours: their light, and the clock
    map.js           hotspots, zoom & pan, switching maps
    panels.js        lore / species / NPC panels and lore images
    unlocks.js       character-name recognition and group unlocks
    router.js        shareable links and Back/Forward
    index.js         the 🔍 search: names and the text of readable lore
    codex.js         the Codex: Bestiary, Faces of the Hollow, Chronicle
    party.js         the Codex's Party tab: links to the characters' sheets
    reading.js       the Chronicle's chapter bar, and the text size setting
    bookshop.js      the village's antique bookstore: the shelf and reader
    village.js       the clickable map of Wickermoor Village
    tarot.js         Adela's tarot table: one card, or a whole reading
    villagenight.js  its lit windows, candles and smoke, hour by hour
    eggs.js          the maps' easter eggs
    route.js         the party's route on the Wickermoor map (👣)
    ambient.js       atmosphere: the moving title screen, blinking eyes and
                     the crow on the maps, the mist into the Hollow
    nightfall.js     what happens in the dark: wind, the train's headlight,
                     sparks, lightning, the light round the mouse, eyes
    fallen.js        the Fallen around the Wickermoor map, alive in the dark
    main.js          entry point, page-wide listeners and printing; the
                     page's buttons say what they do with data-action="…",
                     run from ACTIONS here (no inline onclick handlers)
  data/
    descriptions.json   lore text, species, NPCs, groups/unlocks, image
                         and track references, chapters, locked teasers
    bestiary.json        the Codex's creatures (text, images, who's met them)
    books.json           the books in the village's antique bookstore
    village.json         the places on the map of Wickermoor Village
    village-lights.json  the windows and candles on it, for the dark
    eggs.json            the maps' easter eggs
    tarot.json           the tarot cards, their meanings, and Adela's words
    hotspots.json        map hotspot shapes + settlement light positions

source-assets/    Large working files, not part of the published site
  MAP_Druskenvald_Sources.xcf        GIMP source — the main map's paths/vectors
  MAP_Wickermoor_Hollow_Sources.xcf  GIMP source — Wickermoor Hollow's
  crooked_moon_reference.md     full lore/rules reference document
  easter-eggs/     cut.py, which cuts the easter eggs out of the maps
  book-covers/     covers.js, which draws the bookstore's covers
  book-pages/      the text of the newer books, and pages.js, which draws their pages
  originals/       full-quality masters of everything optimize_assets.py
                   has compressed (same folder layout as docs/)
  crooked-house/   maps 12.1-12.4 (clean and gridded) and the Lockwood
                   family portrait: chapter 12 reference
  book-section-art/  the book's section art (Feats, Spells, Treasures…),
                   which isn't tied to a story chapter, so not published

build.js          Combines src/* into docs/index.html — run after any edit
                   under src/: `node build.js`
extract_xcf.py     Syncs src/data/hotspots.json from source-assets/*.xcf
                   whenever the map's lights/outlines are edited in GIMP:
                   `python extract_xcf.py` (dry run) or `--apply` to write
                   (outlines marked `handTraced` are left alone)
```

## Using the site

- **Links:** the address follows what's on screen, e.g. `#ardengloom` or
  `#wickermoor/wm_crimson`, so any page can be shared (🔗 in a panel copies
  it). Back closes whatever is on top first (an enlarged picture, then a
  person, species or creature), then steps back through panels and maps;
  Forward only reopens what has an address. A link to a location the
  visitor's group hasn't unlocked just shows its locked "???" panel.
- **Links to one person, creature or story step:** 🔗 on a person's or
  creature's page, and "Copy link" under each step of the Chronicle, copy an
  address like `#codex/gallery/1d5nlbghxiu`. It doesn't say who or what it
  leads to. A visitor whose party hasn't met them (or whose story it isn't)
  is only told so, and one who isn't recognised yet is asked for a name
  first. Someone's link changes only if their id does; a step's if its
  `place` or `beat` heading does, not when steps are added before it.
- **Search:** 🔍 (or press `/`), on the map and inside the Codex, lists provinces, discovered Wickermoor
  locations, species, and people met in readable lore. Typing three or more
  letters also searches the *text* of everything the visitor can read
  (provinces, their party's unlocked lore, species, and the people and
  creatures they've met) and shows matching passages. Opening one jumps
  to that passage with the words highlighted. Nothing the visitor can't
  read is searched, so a search never gives away what's behind a "???".
- **The party's route (👣):** on the Wickermoor map, draws the way the
  visitor's party travelled, in the order of `STORY_ORDER`, with each
  place marked with its Chronicle step numbers. Beings met along the way
  count as part of the place the party was at. The line follows the map's
  roads, and the way the parties went where none is drawn (`WM_ROADS` in
  `src/js/route.js`; move a point there to move the path). Clicking a marker opens its
  step of the story, or a list to pick from if there are several. A lantern
  marks the latest stop, and older legs of the journey are fainter. The GM
  sees the route of whichever group the Chronicle is showing.
- **Walk the journey (▶, under 👣):** a lantern travels the route step by
  step, lighting the map, with each step's title shown (click it to read
  that part; the walk waits). Dragging or zooming the map stops it
  following the lantern until ▶, ‹ or › is pressed. For visitors whose
  device asks for reduced motion, it starts paused and jumps between steps.
- **Who am I:** 👤 shows which character the visitor is recognised as,
  lets them switch, or "Forget me". Until they're recognised, each Codex
  tab has its own name box, so a shared Codex link works without 👤.
- **New lore:** Wickermoor locations with lore the visitor hasn't read yet
  (or that has changed since) get a pulsing outline until opened. "Mark
  all as read", in the search list and the Chronicle, clears them at once.
- **New creatures and people:** those added for the visitor's party since
  their last visit are labelled "new" in the Codex and the search list
  until opened, or until "Mark all as seen". See below.
- **The Codex (📜):** Bestiary, Faces of the Hollow, Chronicle and, once
  sheets are linked, Party (see below).
- **Where you met them:** a person's page lists the steps of the party's
  story that name them; each opens that place at the passage. People the
  story text doesn't name link to the place they're filed under instead,
  if the visitor has unlocked it. (For the GM the links open the Chronicle
  of the group it's showing.)
- **Lighting:** the maps have the light of the six hours of Druskenvald,
  starting at midnight. The clock button opens the realm's cuckoo clock, where any
  hour can be picked, the visitor's own time of day, or the map as drawn (no
  darkness); the choice is remembered. In Wickermoor Village the windows and
  chimneys come and go with the hours.
- **Atmosphere:** embers, mist and glowing eyes on the title screen; at
  all hours but "as drawn" the maps' eyes blink and a crow sometimes crosses the moon;
  choosing Wickermoor on the main map flies in through mist (links and
  search still go straight there). All off for visitors whose device is set
  to reduce motion.
- **Easter eggs:** 20 small things on the three maps (the wolf, the owl, the
  inn's sign…) do something when clicked, with a line about it and a count
  of how many this browser has found. Only the cursor gives them away. See
  "Easter eggs on the maps" below.
- **Pictures:** click (or focus and press Enter) any picture in a panel or
  the Chronicle to see it full size.
- **The antique bookstore:** Wickermoor Village's panel opens a shelf of
  books to read. Swipe, ‹ › or the arrow keys turn the page; tap a page (or
  − / +) to enlarge it. Each book reopens at the page it was left on.
- **Adela's cards:** at the Druskenvald Estate on the village map, or on
  Adela's own page, a player draws one card or has a
  whole reading: past, present and future. See "Adela's
  tarot reading" below.
- **Printing:** printing (Ctrl/Cmd+P) prints just the panel or Codex tab on
  top, as plain dark-on-white pages; the Chronicle has its own "Print / PDF"
  button for a session recap. With nothing open, the browser's usual
  printout is left as it is.
- **Music:** on phones the track and cover show on the lock screen, and
  its play/pause (or a keyboard's media keys) work like 🔊/🔇.
- **Phones:** in portrait the map opens zoomed to fill the screen (swipe
  to explore, pinch out for the whole map, ⟲ to return). First tap on a
  place shows its name, second tap opens it; double-tap empty map to zoom
  in. Swipe a panel back the way it came in to close it.
- **Keyboard:** Tab moves between places on the map, Enter opens, Escape
  closes the top-most panel.

## The party's character sheets

The Codex's **Party** tab has a card per character: a portrait, a name and a
button that opens their sheet on D&D Beyond. Players see their own party, the
GM sees all of them. The cards are `PARTY` in `src/data/descriptions.json`:

- `sheet`: the character's link, like
  `https://www.dndbeyond.com/characters/12345678`. The sheet must be set to
  Public on D&D Beyond, or others can't open it. A party's tab stays hidden
  until one of its characters has a link.
- `portrait`: optional, a picture under `docs/`, like `party/Sylas.webp`.

The site only links to the sheets. It copies nothing from them, because D&D
Beyond's terms (5.2) prohibit scripts and extraction tools without their
permission. The names reach the page encoded, so they can't be read at a
glance, but this repository and the links in it are public.

## Adding a book to the bookstore

Books are `BOOKS` in `src/data/books.json`: a `title`, an `author`, a `cover`
picture (2:3, with the title lettered on it; the current ones are drawn by
`source-assets/book-covers/covers.js`) and `pages`, shown in the order listed. A page is either a picture
(`"books/gambling/01.webp"`, under `docs/`) or text
(`{ "heading": "…", "html": "<p>…</p>" }`). Page pictures are WebP at quality
80, made from the originals in Google Drive, which aren't kept here. The
books written for the site (*Of Hags*, *The Familiar's Companion*, *The Merry
Company*, *A Carter's Road Book* and *A Year in the Kitchen*) are drawn from
their text by `source-assets/book-pages/pages.js`.

Everyone can read a book unless it has `groups` (e.g. `"groups": ["1", "3"]`):
then only those parties and the GM find it on the shelf. That doesn't keep it
from someone who reads the page's source or this public repository, so leave
out any book that gives the story away.

## The map of Wickermoor Village

Its places are `VILLAGE_PLACES` in `src/data/village.json`: a `name`, a `text`,
the `shape` to click (an SVG path, in the pixels of the 1500 × 2000 picture),
an optional `label` written on the map `at` a point, and the `people` found
there, who are only shown to visitors whose party has met them. The texts are
the same for everyone who has reached the village, so keep the secrets in the
book out of them.

The map opens on the houses, and the mouse wheel, a trackpad pinch or + and −
zoom, from the whole map in view to closer by. Names that wouldn't fit beside
each other on a small map show once it's enlarged. On a wide screen a place's card is
on the right and a person's panel on the left, so visitors can go from one
person to the next.

Its lights are in `src/data/village-lights.json`: for each house, `lit` (when
its windows are lit, one of `VILLAGE_LIT` in `src/js/villagenight.js`), its
`windows`, each the outline of its glass as drawn on the map (`x,y x,y x,y`, with
` / ` between panes), any `candles` standing in the open
as `[x, y]`, and a `color` if its light isn't the usual one. Some places are left dark on
purpose. At midnight, the hour the map opens at, every other house is lit; in the witching hour
only the bakery, the Crooked House's attic and the Old Pyemether House are.

## Adela's tarot reading

The 78 cards are `TAROT` in `src/data/tarot.json`: a `name`, an `image`, and
what the card is `about`, `upright` and `reversed`. Those texts are the tarot
booklet's, with the names of the people pictured taken out, since some of them
give the story away. The 22 Major Arcana also have Adela's own `words`, from the
campaign book, with two mentions of the train reworded. The book ties each of
them to an item or boon and where it is found: keep that out of here, since this
repository and the page's source are public. All the cards are shown to everyone.

- **One card** is one of the Major Arcana. Which one depends on the character's
  party and on how many steps its `STORY_ORDER` has, so it's the same on every
  device, differs from the rest of the party's, and changes when a session is
  added to the story. Whichever face-down card they pick, that's the one it
  turns out to be. The GM draws at random, as often as they like.
- **The whole reading** is three cards of the 78 at random, for past, present and
  future, each upright or reversed. It can be asked for again at any time; the
  latest is remembered in the browser.

A place on the village map gets a button with `action` (`do` and `label`);
`with` limits it to visitors who have met that person.

## Easter eggs on the maps

They are `EGGS` in `src/data/eggs.json`: which `map` (`main`, `wickermoor` or
`village`), the `spot` to click (`[x, y, radius]` in the picture's pixels), the
`words` shown, how many `seconds` it lasts, a `light` for the night
(`[size, colour]`) and the `pieces` that move, each with a `move` (the
`egg-…` animations in `src/styles.css`). Everyone sees them, whatever their
party has unlocked, so the words must give nothing away.

A piece is a figure cut out of the map, plus a painting of what's behind it.
Both are made by `source-assets/easter-eggs/cut.py`, which also writes
`EGG_ART`; add an outline there for a new one.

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
  added with `metBy`, e.g. `"metBy": ["1", "3"]`. The GM sees everyone.
  Their page links to the story wherever `{{npc:id}}` names them, so
  adding that to a group's text is all a new link needs.
  If a text names someone a group mustn't have an entry for yet, add
  `"knownTo": ["1"]` to the person: other groups see the name as plain
  text, with no link and no entry (Matron Lethica, on the Crimson Abbot's
  page).
  To keep a portrait back, add `"portraitFor": []` to the person: only the
  GM sees it until you list groups there (`["1"]`) or remove the line.
  Someone with no `image` at all gets the same blank portrait. A picture
  wider than it is tall can take a double-width card with `"wideCard": true`.
  `GALLERY_SECTIONS` in `descriptions.json` changes how people are filed:
  `{ "title": "Outsiders", "npcs": ["phillip", "adela", …] }` puts those
  people under their own heading, in that order, above the places;
  `{ "places": ["wm_dawns_gate", "wm_crimson"] }` shows several places'
  people as one section. Its heading names only the places the visitor
  has unlocked (group 2 sees just "Dawn's Gate"), so it gives nothing
  away. People not met by the visitor's party never appear either way.
- **"New" labels on creatures and people** need no upkeep: once a group
  is given a creature or person, its players see the label until they open
  that entry. The first time a browser recognises a group, everyone the
  group has already met counts as seen, so a first visit has no labels.
  Editing an existing entry doesn't label it again (unlike a place's
  lore). It's remembered per group in the player's browser; the GM and
  unrecognised visitors get no labels.
- **Chronicle:** each group's story in the order it was played, from
  `STORY_ORDER` in `descriptions.json` — one list per group of beats like
  `{ "place": "wm_village", "beat": "Arrival", "date": "14 Mar 2026" }`.
  `beat` is one of the section headings in that group's write-up for the
  place (leave it out to mean the whole place); `date` is optional. The
  build stops if a beat's heading doesn't exist. If a beat happened somewhere
  other than its `place`, add `"at"` with another place's id or a point from
  `WM_SPOTS` (such as `"ferry"`), and the route on the map stops there. Places a group has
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
  switch between groups. The bar that stays at the top names the chapter
  being read and opens a list to jump to any other; its A− and A+ set the
  text size, for the Chronicle and every lore panel (remembered in the
  browser). And "Continue reading" goes to the earliest beat the
  visitor hasn't read to the end (remembered in their browser). Reading a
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
music is re-encoded at LAME V4 (about 140–165 kbps) with embedded cover
art stripped. To re-encode every published track from its master (e.g.
after changing `MP3_VBR_QUALITY` in the script):
`python optimize_assets.py --rebuild-audio --apply`. Originals
are moved to `source-assets/originals/`, never deleted, and references in
`src/` are updated automatically. The two maps and the cover image are
left untouched.

The cover stays a JPEG for link previews, but the title screen shows a
lighter WebP copy of it. If you replace the cover, remake that copy too:

```
ffmpeg -y -i docs/CrookedMoon_Cover.jpg -c:v libwebp -quality 90 docs/CrookedMoon_Cover.webp
```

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
failing on script errors, missing images, tracks or fonts, leftover `{{…}}` /
`[[…]]` tags, or a Chronicle beat with no text. (One run per push; a pull
request shows the result for its latest commit.) To run it yourself:
`npm install --no-save playwright && npx playwright install chromium`,
then `node tests/smoke.js` (or only some parts of it, such as
`node tests/smoke.js 2 links`).

### Writing lore

Link to an NPC or species with `{{npc:id}}`, `{{npc:id|shown text}}`,
`{{species:id}}` or `{{species:id|shown text}}` (ids are the keys in
`NPCS` / `SPECIES`). Place a location's image inside its text with
`[[filename without extension]]`.

Character names in `GROUPS` and the admin password reach the page only as
hashes, and locked lore is never rendered until unlocked — enough to keep
casual spoilers hidden, though the lore text itself is still in the page
source for anyone determined.

## GitHub Pages

Repo Settings → Pages → Source: **Deploy from a branch**, branch `main`,
folder **`/docs`**.
