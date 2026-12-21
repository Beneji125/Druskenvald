// The arrival (chapter 12: "There Was a Crooked Man", "A Crooked Chat",
// "Farewell for Now", H1 Porch).
//
//   gate     dusk; the manor straight and kept up, lamplight in its windows
//   turn     ~100 ft from the porch: nausea; the house twists into its true
//            shape, rots, its lights go out; he is on the porch, waving
//   chat     come close and he talks; rush him and he simply isn't there
//   storm    he doffs his hat, bows, and goes; thunder; the storm breaks
//   porch    there is no leaving: step off and the lightning puts you back;
//            the front door creaks open of its own accord
//   inside   once you're in, the door settles shut behind you
//
// Later phases add the Jenkins and Wisp at the gate (Phase 2).

import * as THREE from 'three/webgpu';
import { HOUSE } from '../world/state';
import { toWorld } from '../world/geo';
import { FT } from '../world/plan';
import { pointInPoly } from '../world/geo';
import { FIRST } from '../world/house-data';
import { createCrookedMan } from '../characters/crooked-man';
import type { Controller } from '../player/controller';
import type { Storm } from '../lighting/storm';
import type { HouseAudio } from '../audio/audio';
import type { Captions } from '../ui/caption';
import type { DoorInfo } from '../world/build';
import type { Grade } from '../engine/renderer';

export type Stage = 'gate' | 'turn' | 'chat' | 'storm' | 'porch' | 'inside' | 'end';

const LINES = [
  'Phillip and Adela are inside, waiting for you. They are getting to know the house.',
  'Or, more accurately\u2026 the house is getting to know them.',
  'Who I am is unimportant. What I am is for you to find out.',
  'I am your destiny. You will be crooked too.',
  'Go on in and enjoy the refreshments I\u2019ve prepared for you. Phillip and Adela will be with you shortly.',
];

export interface Prologue {
  stage: Stage;
  update(dt: number, t: number): void;
  skipTo(stage: Stage): void;
}

interface Deps {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; ctl: Controller; storm: Storm; audio: HouseAudio; captions: Captions; grade: Grade;
  sky: { dusk: { value: number } }; rain: { amount: { value: number } }; frontDoor: DoorInfo;
  flash: (strength: number) => void;      // white-out overlay
  teleport: (x: number, z: number, floor: string, yaw: number) => void;
  lantern: { setLevel(v: number): void };
  finish: () => void;                    // darkness, the title, play again
  noEnding?: boolean;                    // for tests that roam the house
}

const PORCH = FIRST.rooms.find((r) => r.id === 'H1')!;

export function createPrologue(d: Deps, start: Stage): Prologue {
  const man = createCrookedMan();
  const manSpot = toWorld(47.4, -0.35, 94.4);
  man.root.position.copy(manSpot);
  man.root.rotation.y = 0.15;
  man.root.visible = false;
  d.scene.add(man.root);

  let stage: Stage = start;
  let st = 0;                 // time in this stage
  let turnK = 0;              // transformation 0..1
  let line = -1, lineT = 0, called = false, vanishT = -1, lastPorch = new THREE.Vector3(), warned = 0, doorOpened = false, doorClosed = false;
  const planOf = (p: THREE.Vector3) => ({ x: p.x / FT + 52, z: p.z / FT + 55, y: p.y / FT });

  const set = (s: Stage) => { stage = s; st = 0; api.stage = s; };

  function applyWorld(dusk: number, crooked: number, ruin: number, rain: number) {
    HOUSE.crooked.value = crooked;
    HOUSE.ruin.value = ruin;
    d.sky.dusk.value = dusk;
    d.storm.setDusk(dusk);
    d.rain.amount.value = rain;
  }

  function skipTo(s: Stage) {
    set(s);
    if (s === 'gate') { applyWorld(1, 0, 0, 0); d.storm.setFrozen(true); d.frontDoor.state = 'closed'; d.frontDoor.open = d.frontDoor.target = 0; man.root.visible = false; }
    else if (s === 'turn') { applyWorld(1, 0, 0, 0); d.storm.setFrozen(true); d.frontDoor.state = 'closed'; d.frontDoor.open = d.frontDoor.target = 0; }
    else if (s === 'chat') {
      applyWorld(0.45, 1, 1, 0); d.storm.setFrozen(true); d.frontDoor.state = 'closed'; d.frontDoor.open = d.frontDoor.target = 0;
      man.root.visible = true; man.fade.value = 1; man.setPose('wave', 0.01); called = true; lineT = 1e9;
    }
    else if (s === 'porch' || s === 'inside' || s === 'storm') {
      applyWorld(0, 1, 1, 1); d.storm.setFrozen(false); man.root.visible = false;
      if (s !== 'storm') { d.frontDoor.state = 'open'; d.frontDoor.open = d.frontDoor.target = 0.78; doorOpened = true; }
    }
  }

  const say = (text: string, seconds?: number) => {
    const dur = d.audio.voice(text, 'crooked', man.root.position.clone().add(new THREE.Vector3(0, 1.9, 0)));
    man.talk(dur);
    d.captions.say(`\u201c${text}\u201d`, { seconds: Math.max(seconds ?? 0, dur + 1.2) });
    return dur + 1.6;
  };

  function update(dt: number, t: number) {
    st += dt;
    const cam = d.camera.getWorldPosition(new THREE.Vector3());
    const pl = planOf(d.ctl.position);
    const distPorch = Math.hypot(pl.x - 47.5, pl.z - 96);
    if (man.root.visible) man.update(dt, t, cam);

    if (stage === 'gate') {
      // a little wind in the grass, the house kept and quiet, a lamp or two lit
      applyWorld(1, 0, 0, 0);
      if (st > 1 && st < 1.1) d.captions.say('The Druskenvalds asked you up the hill to dinner. The gate stands open.', { seconds: 6 });
      if (distPorch < 105) set('turn');
    } else if (stage === 'turn') {
      // nausea: the house lurches into its true shape over a few seconds
      turnK = Math.min(1, st / 7);
      const e = turnK * turnK * (3 - 2 * turnK);
      // "the angles and lines of the walls, eaves, windows and roofs shift into
      // jarring and impossible angles": it overshoots, writhes, then settles
      const wob = Math.sin(st * 7) * 0.35 * Math.sin(turnK * Math.PI);
      const over = Math.sin(e * Math.PI) * 2.4;
      applyWorld(1 - e * 0.55, e + over + wob, e, 0);
      d.grade.dread.value = Math.sin(turnK * Math.PI) * 0.7;
      d.ctl.shake.roll = Math.sin(st * 1.7) * 0.06 * Math.sin(turnK * Math.PI);
      d.ctl.shake.pitch = Math.sin(st * 1.1 + 1) * 0.03 * Math.sin(turnK * Math.PI);
      d.camera.fov = 68 + Math.sin(st * 2.3) * 4 * Math.sin(turnK * Math.PI);
      d.camera.updateProjectionMatrix();
      if (st < dt * 1.5) d.audio.groan(7.5);
      if (turnK > 0.75 && !man.root.visible) { man.root.visible = true; man.fade.value = 0; man.setPose('wave', 0.6); }
      if (man.root.visible) man.fade.value = Math.min(1, man.fade.value + dt * 0.7);
      if (turnK >= 1) {
        d.ctl.shake.roll = d.ctl.shake.pitch = 0; d.camera.fov = 68; d.camera.updateProjectionMatrix();
        d.grade.dread.value = 0;
        set('chat');
      }
    } else if (stage === 'chat') {
      applyWorld(0.45 - Math.min(0.2, st * 0.01), 1, 1, 0);
      // he calls out as soon as he's seen
      if (!called) { called = true; lineT = say('Welcome to the Crooked House, friends. We\u2019ve been expecting you.'); }
      lineT -= dt;
      const near = cam.distanceTo(man.root.position);
      if (line < 0 && lineT <= 0 && near < 9) { man.setPose('stand', 0.9); line = 0; lineT = say(LINES[0]); }
      else if (line >= 0 && lineT <= 0 && line < LINES.length - 1) { line++; lineT = say(LINES[line]); }
      else if (line === LINES.length - 1 && lineT <= 0 && vanishT < 0) { vanishT = 0; man.setPose('bow', 0.7); }
      // rush him, and he's simply gone
      if (near < 1.6 && vanishT < 0) { vanishT = 1.2; d.captions.clear(); }
      if (vanishT >= 0) {
        vanishT += dt;
        if (vanishT > 1.6) man.fade.value = Math.max(0, man.fade.value - dt * 2.2 * (0.6 + Math.random()));
        if (vanishT > 2.4) {
          man.root.visible = false;
          // "a cacophonous boom of thunder shakes the house, and a violent storm rolls in"
          d.storm.setFrozen(false);
          d.storm.strike(Math.atan2(cam.z - manSpot.z, cam.x - manSpot.x) * 180 / Math.PI + 160, 1.5);
          set('storm');
        }
      }
    } else if (stage === 'storm') {
      const k = Math.min(1, st / 3.5);
      applyWorld(0.25 * (1 - k), 1, 1, k);
      if (st > 3.5) set('porch');
    } else if (stage === 'porch' || stage === 'inside') {
      applyWorld(0, 1, 1, 1);
      // on the porch: remember where, for the lightning to put you back
      const onPorch = pl.y > -0.9 && pointInPoly(pl.x, pl.z, PORCH.poly);
      if (onPorch) lastPorch.copy(d.ctl.position);
      // the door opens of its own accord once you're up on the porch
      if (!doorOpened && onPorch && st > 0.8) { doorOpened = true; d.frontDoor.state = 'open'; d.frontDoor.target = 0.78; }
      // No Escape: off the porch, the storm puts you straight back
      if (pl.y < -1.0 && !pointInPoly(pl.x, pl.z, PORCH.poly) && lastPorch.lengthSq() > 0) {
        d.storm.strike(Math.random() * 360, 1.8);
        d.flash(1);
        d.audio.thunder(new THREE.Vector3(Math.random() - 0.5, 0.2, Math.random() - 0.5), 0.05);
        const back = planOf(lastPorch);
        const keep = Math.hypot(back.x - 47.5, back.z - 94) < 30 ? back : { x: 47.5, z: 94.5 };
        // step back from the edge a little
        d.teleport(keep.x + (47 - keep.x) * 0.15, keep.z + (93.5 - keep.z) * 0.15, 'PORCH', (Math.atan2(-(46 - keep.x), -(84 - keep.z)) * 180) / Math.PI);
        d.ctl.shake.roll = 0.25;
        if (warned++ === 0) d.captions.say('The storm will not let you go.', { seconds: 4 });
        else if (warned === 3) d.captions.say('It is not the storm keeping you here.', { seconds: 4 });
      }
      d.ctl.shake.roll *= Math.max(0, 1 - dt * 3);
      // inside: once you're well in, the door settles shut behind you
      if (pl.y > -0.5 && pl.z < 85.5 && pl.x > 34 && pl.x < 55 && stage === 'porch') set('inside');
      // The end of the visit: near the top of the twisting stair the lantern
      // dies, and in the next flash he is there on the landing.
      if (stage === 'inside' && pl.y > 7.2 && !d.noEnding) set('end');
      if (stage === 'inside' && !doorClosed && st > 2.5) {
        doorClosed = true;
        d.frontDoor.target = 0;
        d.frontDoor.state = 'stuck';
        setTimeout(() => d.captions.say('Behind you, the door settles into its frame.', { seconds: 4 }), 1400);
      }
    }
  }

  // ------------------------------------------------------------- the ending
  let endDone = false;
  // the flash behind him: lightning through the landing window at his back,
  // so he stands out black against it
  const backlight = new THREE.PointLight(0xb8c8ff, 0, 9, 1.6);
  backlight.castShadow = false;
  function ending(dt: number) {
    const t = st;
    d.ctl.frozen = t > 0.6;
    d.rain.amount.value = 1;
    if (t < 2.2) d.lantern.setLevel(Math.max(0.06, 1 - t / 2.0 + Math.sin(t * 40) * 0.08 * (t / 2)));
    if (t > 1.0 && !man.root.visible) {
      // at the top of the stair, on the landing, looking down at you
      man.root.position.copy(toWorld(40.0, 11, 65.2));
      const me = d.ctl.position;
      man.root.rotation.y = Math.atan2(me.x - man.root.position.x, me.z - man.root.position.z);
      man.setPose('stand', 0.01);
      man.fade.value = 0;
      man.root.visible = true;
      const back = new THREE.Vector3(Math.sin(man.root.rotation.y), 0, Math.cos(man.root.rotation.y));
      backlight.position.copy(man.root.position).addScaledVector(back, -1.3).add(new THREE.Vector3(0, 2.2, 0));
      if (!backlight.parent) d.scene.add(backlight);
    }
    // the flare behind him follows the strike, then a weaker second pulse
    const since = t - 2.6;
    backlight.intensity = since < 0 ? 0 : 42 * (Math.exp(-since * 2.5) + 0.5 * Math.exp(-Math.max(0, since - 0.35) * 4) * (since > 0.35 ? 1 : 0));
    // your eyes are drawn up to the top of the stair as the light dies
    if (t > 0.6 && t < 6.2) {
      const eye = d.camera.getWorldPosition(new THREE.Vector3());
      const head = man.root.position.clone().add(new THREE.Vector3(0, 1.85, 0));
      const dir = head.sub(eye);
      const wantYaw = Math.atan2(-dir.x, -dir.z), wantPitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
      const k = Math.min(1, dt * 1.6);
      let dy = wantYaw - d.ctl.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      d.ctl.yaw += dy * k;
      d.ctl.pitch += (wantPitch - d.ctl.pitch) * k;
    }
    if (t > 2.6 && t - dt <= 2.6) {
      man.fade.value = 1;
      d.storm.strike(90, 1.5);   // from the front: through the high window, onto the landing
      d.ctl.shake.pitch = -0.05;
    }
    if (t > 3.2 && t - dt <= 3.2) {
      const dur = d.audio.voice('You will be crooked too.', 'crooked', man.root.position.clone().add(new THREE.Vector3(0, 1.9, 0)));
      d.captions.say('\u201cYou will be crooked too.\u201d', { seconds: dur + 1.5 });
    }
    if (man.root.visible) man.update(dt, t + 100, d.camera.getWorldPosition(new THREE.Vector3()));
    if (t > 6.2) { d.lantern.setLevel(0); man.fade.value = Math.max(0, man.fade.value - dt * 0.8); }
    if (t > 7.0 && !endDone) { endDone = true; d.storm.setFrozen(true); d.finish(); }
  }

  const api: Prologue = { stage, update: (dt: number, t: number) => { update(dt, t); if (stage === 'end') ending(dt); }, skipTo };
  skipTo(start);
  return api;
}
