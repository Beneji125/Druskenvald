// The foyer, dressed: portraits, chandelier, rug and ruin, teeth, dust, and
// what you notice when you look closely.

import * as THREE from 'three/webgpu';
import { createPortraits } from './portraits';
import { createChandelier, createFoyerDressing } from './props';
import { createFoyerTeeth, type Tooth } from './teeth';
import { createDust } from '../fx/dust';
import type { Captions } from '../ui/caption';
import type { createInteraction } from '../game/interact';

type Interaction = ReturnType<typeof createInteraction>;

const PORTRAIT_THOUGHTS = [
  'A family in their best clothes. Every one of them is looking at you.',
  'The children\u2019s eyes are painted far too wide.',
  'The name plate has been prised off. Four small nail holes are left.',
  'A woman alone, her hands in her lap. Someone has scratched at her mouth.',
  'The varnish has gone brown as tea. Under it, a family, and a door standing open behind them.',
  'They all have the same look: people listening for something in the next room.',
  'An old man and his grandchildren. The youngest is not in the later paintings.',
  'You count the faces. You count again, and get one more.',
];

export function createFoyer(scene: THREE.Scene, visitorName: string | null, inter: Interaction, captions: Captions, quality: { tier: string }) {
  const portraits = createPortraits(visitorName);
  const chandelier = createChandelier();
  const dressing = createFoyerDressing();
  const teeth = createFoyerTeeth();
  const dust = createDust(quality.tier === 'low' ? 600 : 1600);
  scene.add(portraits.group, chandelier.object, dressing, dust.mesh, ...teeth.map((t) => t.mesh));

  let thought = 0;
  const generic = portraits.group.getObjectByName('canvases')!;
  inter.add({ object: generic, reach: 2.4, examine: () => captions.say(PORTRAIT_THOUGHTS[thought++ % PORTRAIT_THOUGHTS.length]) });
  for (const sp of portraits.specials) {
    const text = {
      lockwood: ['A family and their servants, seventy years under varnish. The man in the tall hat is smiling at nothing.', 'You have seen his face before. Tonight.'],
      druskenvald: ['Your hosts, painted as if they had been dead some time. She wears a collar of woven wicker; flowers burn in her hair. He is weeping beneath a black crown.', 'The paint is still wet.'],
      guests: ['It is you. All of you, grinning.', 'There is not one tooth in any of your mouths.'],
    }[sp.id];
    let seen = 0;
    inter.add({ object: sp.mesh, reach: 3.2, examine: () => { captions.say(text[Math.min(seen++, text.length - 1)]); } });
    inter.add({ object: sp.plaque, reach: 2.0, examine: () => captions.say(sp.lines.join('. ').replace(/\s+/g, ' ')) });
  }
  const found: Tooth[] = [];
  for (const t of teeth) {
    inter.add({
      object: t.mesh, reach: 1.9, enabled: () => !t.taken,
      examine: () => { captions.say(t.text); t.taken = true; t.mesh.visible = false; found.push(t); },
    });
  }

  let shove = 0;
  return {
    portraits, teeth, found,
    thunder(delay: number) { setTimeout(() => { shove = 1; }, delay * 1000); },
    update(dt: number, camera: THREE.Camera, lampPos: THREE.Vector3, lampLevel: number, inside: number, gust: number) {
      chandelier.update(dt, gust, shove);
      shove = Math.max(0, shove - dt * 3);
      dust.update(camera, lampPos, lampLevel, inside);
    },
  };
}
