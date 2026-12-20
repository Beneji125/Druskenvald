// All the house's sound, synthesised in the browser (no recordings):
//  - rain: a roar outdoors; under a roof it becomes a muffled drumming
//  - wind: slow gusts, a moaning draught indoors
//  - thunder: delayed by the strike's distance, panned from its side, a
//    crack for close strikes and a long rolling tail for all of them
//  - footsteps that change with the surface; boards that creak underfoot
//  - the house settling: knocks and creaks from somewhere else, never here
//  - doors: a long creak as they swing; a rattle when they won't
//  - voices: the "murmur" option, speech-like sound built from formants
//    (a sound you almost understand), or silence (subtitles only)
//
// Starts on the first click (browsers require a gesture).

import * as THREE from 'three/webgpu';

export type Surface = 'boards' | 'tile' | 'stone' | 'carpet' | 'deck' | 'mud' | 'grass' | 'stair';

export interface HouseAudio {
  started: boolean;
  start(): void;
  update(dt: number, camera: THREE.Camera, inside: number, nearGlass: number, wind: number): void;
  thunder(dir: THREE.Vector3, distance: number): void;
  footstep(surface: Surface, speed: number): void;
  creak(pos: THREE.Vector3 | null, strength?: number): void;
  door(pos: THREE.Vector3, rate: number): void;
  rattle(pos: THREE.Vector3): void;
  voice(text: string, who: 'crooked' | 'child' | 'woman' | 'man', pos?: THREE.Vector3): number;
  voiceMode: 'murmur' | 'silent';
  volume(v: number): void;
  tap(): AnalyserNode | null;     // for tests: the mixed output
  groan(seconds: number): void;    // the house twisting: timbers, a sub-bass heave, a ringing
}

export function createAudio(): HouseAudio {
  let ctx: AudioContext | null = null;
  let master!: GainNode, comp!: DynamicsCompressorNode, reverb!: ConvolverNode, revSend!: GainNode;
  let rainOut!: GainNode, rainIn!: GainNode, rainInFilter!: BiquadFilterNode, windGain!: GainNode, windFilter!: BiquadFilterNode, draught!: GainNode, draughtFilter!: BiquadFilterNode, roofDrum!: GainNode;
  let noise!: AudioBuffer, brown!: AudioBuffer;
  let t = 0, settleT = 6, gustPhase = 0;

  const api: HouseAudio = {
    started: false, voiceMode: 'murmur',
    start, update, thunder, footstep, creak, door, rattle, voice,
    volume(v) { if (master) master.gain.value = v; },
    groan,
    tap() { if (!ctx) return null; const a = ctx.createAnalyser(); a.fftSize = 2048; comp.connect(a); return a; },
  };

  function start() {
    if (ctx) { void ctx.resume(); return; }
    ctx = new AudioContext();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp).connect(ctx.destination);
    // a hall's reverb, generated: decaying filtered noise
    reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx, 3.2, 2.6);
    revSend = ctx.createGain(); revSend.gain.value = 0.5;
    revSend.connect(reverb).connect(master);
    noise = noiseBuffer(ctx, 6, 'white');
    brown = noiseBuffer(ctx, 6, 'brown');

    // --- rain outside: a broadband hiss and a low roar
    rainOut = ctx.createGain(); rainOut.gain.value = 0.0;
    const hiss = loop(noise); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const hissG = ctx.createGain(); hissG.gain.value = 0.22;
    hiss.connect(hp).connect(hissG).connect(rainOut);
    const roar = loop(brown); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const roarG = ctx.createGain(); roarG.gain.value = 0.55;
    roar.connect(lp).connect(roarG).connect(rainOut);
    rainOut.connect(master);
    // --- rain heard from inside: low, muffled by the roof and walls, plus drumming
    rainIn = ctx.createGain(); rainIn.gain.value = 0;
    rainInFilter = ctx.createBiquadFilter(); rainInFilter.type = 'lowpass'; rainInFilter.frequency.value = 520;
    const inSrc = loop(brown); inSrc.connect(rainInFilter).connect(rainIn).connect(master);
    roofDrum = ctx.createGain(); roofDrum.gain.value = 0;
    const drumSrc = loop(noise); const drumBp = ctx.createBiquadFilter(); drumBp.type = 'bandpass'; drumBp.frequency.value = 2400; drumBp.Q.value = 0.8;
    // drumming: noise gated by a fast irregular tremolo
    const trem = ctx.createGain(); trem.gain.value = 0;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lfoG = ctx.createGain(); lfoG.gain.value = 0.5;
    lfo.connect(lfoG).connect(trem.gain); lfo.start();
    drumSrc.connect(drumBp).connect(trem).connect(roofDrum).connect(master);
    // --- wind outside: band-passed noise whose band wanders
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 400; windFilter.Q.value = 0.9;
    loop(noise).connect(windFilter).connect(windGain).connect(master);
    // --- the draught indoors: a thin moan through some gap you can't find
    draught = ctx.createGain(); draught.gain.value = 0;
    draughtFilter = ctx.createBiquadFilter(); draughtFilter.type = 'bandpass'; draughtFilter.Q.value = 18; draughtFilter.frequency.value = 520;
    loop(noise).connect(draughtFilter).connect(draught);
    const dPan = ctx.createStereoPanner(); dPan.pan.value = -0.4;
    draught.connect(dPan).connect(master);
    draught.connect(revSend);
    api.started = true;
  }

  function loop(buf: AudioBuffer) {
    const s = ctx!.createBufferSource(); s.buffer = buf; s.loop = true;
    s.loopStart = Math.random() * 2; s.start(0, Math.random() * buf.duration);
    return s;
  }

  // ------------------------------------------------------------------ update
  const listenerFwd = new THREE.Vector3(), listenerUp = new THREE.Vector3(), lp = new THREE.Vector3();
  function update(dt: number, camera: THREE.Camera, inside: number, nearGlass: number, wind: number) {
    if (!ctx) return;
    t += dt;
    const now = ctx.currentTime;
    camera.getWorldPosition(lp);
    listenerFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    listenerUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const L = ctx.listener;
    if (L.positionX) {
      L.positionX.setTargetAtTime(lp.x, now, 0.05); L.positionY.setTargetAtTime(lp.y, now, 0.05); L.positionZ.setTargetAtTime(lp.z, now, 0.05);
      L.forwardX.setTargetAtTime(listenerFwd.x, now, 0.05); L.forwardY.setTargetAtTime(listenerFwd.y, now, 0.05); L.forwardZ.setTargetAtTime(listenerFwd.z, now, 0.05);
      L.upX.setTargetAtTime(listenerUp.x, now, 0.05); L.upY.setTargetAtTime(listenerUp.y, now, 0.05); L.upZ.setTargetAtTime(listenerUp.z, now, 0.05);
    }
    // gusts: a slow wander with occasional surges
    gustPhase += dt * (0.18 + 0.1 * Math.sin(t * 0.07));
    const gust = 0.55 + 0.3 * Math.sin(gustPhase) + 0.25 * Math.max(0, Math.sin(gustPhase * 2.7 + 1)) ** 3;
    const out = 1 - inside;
    rainOut.gain.setTargetAtTime(0.5 * out, now, 0.4);
    rainIn.gain.setTargetAtTime(0.45 * inside + 0.25 * nearGlass * inside, now, 0.4);
    rainInFilter.frequency.setTargetAtTime(420 + 900 * nearGlass, now, 0.4);
    roofDrum.gain.setTargetAtTime(0.05 * inside, now, 0.5);
    windGain.gain.setTargetAtTime((0.12 + 0.3 * gust * wind) * (out + 0.18 * inside), now, 0.6);
    windFilter.frequency.setTargetAtTime(260 + 520 * gust, now, 0.8);
    draught.gain.setTargetAtTime(inside * Math.max(0, gust - 0.7) * 0.5, now, 1.2);
    draughtFilter.frequency.setTargetAtTime(430 + 140 * Math.sin(t * 0.31) + 60 * gust, now, 0.9);
    // the house settles: a knock or a creak from somewhere you aren't, now and then
    if (inside > 0.5) {
      settleT -= dt;
      if (settleT <= 0) {
        settleT = 7 + Math.random() * 16;
        const away = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5 - 0.3, (Math.random() - 0.5) * 2).normalize().multiplyScalar(4 + Math.random() * 6);
        if (Math.random() < 0.6) creak(lp.clone().add(away), 0.5 + Math.random() * 0.4);
        else knock(lp.clone().add(away));
      }
    }
  }

  // ----------------------------------------------------------------- thunder
  function thunder(dir: THREE.Vector3, distance: number) {
    if (!ctx) return;
    const delay = 0.15 + distance * 3.2;              // closer strikes answer sooner
    const close = distance < 0.45;
    const start = ctx.currentTime + delay;
    const pan = ctx.createPanner();
    pan.panningModel = 'HRTF'; pan.distanceModel = 'linear'; pan.refDistance = 1; pan.maxDistance = 1e6;
    const far = dir.clone().normalize().multiplyScalar(60);
    const lpos = new THREE.Vector3(ctx.listener.positionX?.value ?? 0, ctx.listener.positionY?.value ?? 0, ctx.listener.positionZ?.value ?? 0);
    pan.positionX.value = lpos.x + far.x; pan.positionY.value = lpos.y + 20; pan.positionZ.value = lpos.z + far.z;
    const g = ctx.createGain(); g.gain.value = 0;
    pan.connect(g).connect(master);
    g.connect(revSend);
    // the crack: a hard, bright tearing for a close strike
    if (close) {
      const s = ctx.createBufferSource(); s.buffer = noise;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0, start); cg.gain.linearRampToValueAtTime(1.6, start + 0.01);
      cg.gain.exponentialRampToValueAtTime(0.01, start + 0.5);
      s.connect(hp).connect(cg).connect(pan);
      s.start(start, Math.random() * 3, 0.6);
    }
    // the rumble: brown noise under a falling lowpass, in lumps
    const s = ctx.createBufferSource(); s.buffer = brown; s.loop = true;
    const lpF = ctx.createBiquadFilter(); lpF.type = 'lowpass';
    lpF.frequency.setValueAtTime(close ? 1400 : 600, start);
    lpF.frequency.exponentialRampToValueAtTime(90, start + 5);
    const rg = ctx.createGain(); rg.gain.value = 0;
    const len = 5 + Math.random() * 3;
    const peak = (close ? 2.4 : 1.6) * (1.1 - distance * 0.5);
    rg.gain.setValueAtTime(0, start);
    rg.gain.linearRampToValueAtTime(peak, start + (close ? 0.06 : 0.4));
    let tt = start + 0.5;
    while (tt < start + len) {          // rolling: swells and sags as the sound comes off the hills
      rg.gain.linearRampToValueAtTime(peak * (0.35 + Math.random() * 0.6) * (1 - (tt - start) / len), tt);
      tt += 0.25 + Math.random() * 0.6;
    }
    rg.gain.linearRampToValueAtTime(0, start + len + 0.5);
    s.connect(lpF).connect(rg).connect(pan);
    s.start(start, Math.random() * 3);
    s.stop(start + len + 1);
    g.gain.setValueAtTime(1, start);
    // the house shudders with a close one: windows rattle
    if (close) setTimeout(() => rattleGlass(), delay * 1000 + 80);
  }

  function rattleGlass() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 14; i++) {
      const o = ctx.createBufferSource(); o.buffer = noise;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000 + Math.random() * 2500; bp.Q.value = 12;
      const g = ctx.createGain(); const t0 = now + i * 0.035 + Math.random() * 0.02;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.18, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
      o.connect(bp).connect(g).connect(master);
      o.start(t0, Math.random() * 4, 0.08);
    }
  }

  // --------------------------------------------------------------- footsteps
  const STEP: Record<Surface, { f: number; q: number; dur: number; gain: number; low: number; creak: number }> = {
    boards: { f: 520, q: 1.4, dur: 0.09, gain: 0.5, low: 120, creak: 0.16 },
    stair:  { f: 430, q: 1.6, dur: 0.11, gain: 0.6, low: 110, creak: 0.3 },
    deck:   { f: 380, q: 1.2, dur: 0.11, gain: 0.55, low: 95, creak: 0.12 },
    tile:   { f: 2300, q: 1.0, dur: 0.05, gain: 0.35, low: 0, creak: 0 },
    stone:  { f: 1500, q: 0.9, dur: 0.06, gain: 0.35, low: 0, creak: 0 },
    carpet: { f: 300, q: 0.7, dur: 0.07, gain: 0.18, low: 0, creak: 0.06 },
    mud:    { f: 260, q: 0.8, dur: 0.16, gain: 0.45, low: 0, creak: 0 },
    grass:  { f: 3200, q: 0.6, dur: 0.14, gain: 0.16, low: 0, creak: 0 },
  };
  function footstep(surface: Surface, speed: number) {
    if (!ctx) return;
    const s = STEP[surface];
    const now = ctx.currentTime;
    const v = Math.min(1.4, 0.6 + speed * 0.3) * (0.85 + Math.random() * 0.3);
    const src = ctx.createBufferSource(); src.buffer = noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = s.f * (0.85 + Math.random() * 0.3); bp.Q.value = s.q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(s.gain * v, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + s.dur * (surface === 'mud' ? 1.8 : 1));
    src.connect(bp).connect(g).connect(master); g.connect(revSend);
    src.start(now, Math.random() * 5, s.dur * 2.5);
    if (s.low) {   // the hollow knock of a board over a void
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(s.low * 1.6, now); o.frequency.exponentialRampToValueAtTime(s.low, now + 0.08);
      const og = ctx.createGain(); og.gain.setValueAtTime(0.3 * v, now); og.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      o.connect(og).connect(master); og.connect(revSend); o.start(now); o.stop(now + 0.15);
    }
    if (surface === 'mud') {   // a suck as the boot lifts
      const o = ctx.createBufferSource(); o.buffer = noise;
      const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 700;
      const og = ctx.createGain(); const t1 = now + 0.22;
      og.gain.setValueAtTime(0, t1); og.gain.linearRampToValueAtTime(0.18, t1 + 0.03); og.gain.exponentialRampToValueAtTime(0.001, t1 + 0.12);
      o.connect(lp2).connect(og).connect(master); o.start(t1, Math.random() * 5, 0.2);
    }
    if (Math.random() < s.creak) creak(null, 0.35 + Math.random() * 0.4);
  }

  // A board or a joist complaining: a rough, pitched glide. pos null = underfoot.
  function creak(pos: THREE.Vector3 | null, strength = 0.6) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.35 + Math.random() * 0.8;
    const f0 = 140 + Math.random() * 260, f1 = f0 * (0.55 + Math.random() * 0.5);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, now);
    o.frequency.linearRampToValueAtTime(f1, now + dur);
    // stick-slip: the amplitude stutters
    const am = ctx.createGain(); am.gain.value = 0;
    let tt = now;
    while (tt < now + dur) { am.gain.setValueAtTime(Math.random() < 0.7 ? 1 : 0.15, tt); tt += 0.008 + Math.random() * 0.03; }
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 700; f.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.12 * strength, now + 0.05); g.gain.linearRampToValueAtTime(0, now + dur);
    o.connect(am).connect(f).connect(g);
    route(g, pos);
    o.start(now); o.stop(now + dur + 0.05);
  }

  function knock(pos: THREE.Vector3) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const t0 = now + i * (0.35 + Math.random() * 0.4);
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110 + Math.random() * 40, t0); o.frequency.exponentialRampToValueAtTime(60, t0 + 0.1);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.4, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
      o.connect(g); route(g, pos); o.start(t0); o.stop(t0 + 0.2);
    }
  }

  function route(node: AudioNode, pos: THREE.Vector3 | null) {
    if (!pos) { node.connect(master); node.connect(revSend); return; }
    const p = ctx!.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 0.8;
    p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    node.connect(p).connect(master);
    node.connect(revSend);
  }

  function groan(seconds: number) {
    if (!ctx) return;
    const now = ctx.currentTime;
    // sub-bass heave
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(38, now); o.frequency.linearRampToValueAtTime(29, now + seconds);
    const og = ctx.createGain(); og.gain.setValueAtTime(0, now); og.gain.linearRampToValueAtTime(0.7, now + seconds * 0.3); og.gain.linearRampToValueAtTime(0, now + seconds);
    o.connect(og).connect(master); o.start(now); o.stop(now + seconds + 0.1);
    // timbers: many creaks, layered, from all round
    for (let i = 0; i < 14; i++) setTimeout(() => creak(new THREE.Vector3((Math.random() - 0.5) * 30, 5 + Math.random() * 6, -10 - Math.random() * 20), 1.2 + Math.random()), Math.random() * seconds * 900);
    // the ringing in your ears as the nausea takes you
    const r = ctx.createOscillator(); r.type = 'sine'; r.frequency.value = 6200;
    const rg = ctx.createGain(); rg.gain.setValueAtTime(0, now); rg.gain.linearRampToValueAtTime(0.02, now + seconds * 0.5); rg.gain.linearRampToValueAtTime(0, now + seconds * 1.2);
    r.connect(rg).connect(master); r.start(now); r.stop(now + seconds * 1.3);
  }

  // ------------------------------------------------------------------- doors
  let doorUntil = 0;
  function door(pos: THREE.Vector3, rate: number) {
    if (!ctx || ctx.currentTime < doorUntil) return;
    const now = ctx.currentTime;
    const dur = 1.0 + Math.random() * 0.8;
    doorUntil = now + dur * 0.8;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 330 + Math.random() * 120;
    o.frequency.setValueAtTime(f0, now);
    o.frequency.linearRampToValueAtTime(f0 * 1.35, now + dur * 0.35);
    o.frequency.linearRampToValueAtTime(f0 * 0.8, now + dur);
    const am = ctx.createGain(); am.gain.value = 0;
    let tt = now;
    while (tt < now + dur) { am.gain.setValueAtTime(Math.random() < 0.8 ? 1 : 0.2, tt); tt += 0.006 + Math.random() * 0.02; }
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 4;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.13 * Math.min(1, rate + 0.4), now + 0.08); g.gain.linearRampToValueAtTime(0, now + dur);
    o.connect(am).connect(f).connect(g); route(g, pos);
    o.start(now); o.stop(now + dur + 0.05);
  }

  function rattle(pos: THREE.Vector3) {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const t0 = now + i * 0.07 + Math.random() * 0.02;
      const s = ctx.createBufferSource(); s.buffer = noise;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700 + Math.random() * 600; bp.Q.value = 6;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
      s.connect(bp).connect(g); route(g, pos); s.start(t0, Math.random() * 4, 0.06);
    }
  }

  // ------------------------------------------------------------------ voices
  // Formant "murmur": syllables of a glottal buzz shaped into vowel-like
  // sounds, timed to the text, so it has the rhythm of speech without words.
  const VOWELS: [number, number, number][] = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240], [640, 1190, 2390]];
  const VOICE = {
    crooked: { pitch: 78, jitter: 0.09, breath: 0.55, rate: 0.17, shift: 0.82, gain: 0.5 },
    man:     { pitch: 110, jitter: 0.04, breath: 0.2, rate: 0.13, shift: 1.0, gain: 0.4 },
    woman:   { pitch: 200, jitter: 0.04, breath: 0.25, rate: 0.12, shift: 1.15, gain: 0.35 },
    child:   { pitch: 270, jitter: 0.05, breath: 0.3, rate: 0.11, shift: 1.3, gain: 0.32 },
  };
  function voice(text: string, who: keyof typeof VOICE, pos?: THREE.Vector3): number {
    const v = VOICE[who];
    const syll = Math.max(2, Math.round(text.replace(/[^a-z]/gi, '').length / 2.6));
    const dur = syll * v.rate + (text.match(/[,.!?…]/g)?.length ?? 0) * 0.3;
    if (!ctx || api.voiceMode === 'silent') return dur;
    const now = ctx.currentTime + 0.05;
    const out = ctx.createGain(); out.gain.value = v.gain;
    route(out, pos ?? null);
    const src = ctx.createOscillator(); src.type = 'sawtooth';
    const breath = ctx.createBufferSource(); breath.buffer = noise;
    const bg = ctx.createGain(); bg.gain.value = v.breath;
    const formants = [0, 1, 2].map((k) => { const f = ctx!.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = k === 0 ? 6 : 9; return f; });
    const env = ctx.createGain(); env.gain.value = 0;
    const mix = ctx.createGain();
    src.connect(mix); breath.connect(bg).connect(mix);
    for (const f of formants) mix.connect(f).connect(env);
    env.connect(out);
    let tt = now;
    const words = text.split(/\s+/);
    for (const w of words) {
      const n = Math.max(1, Math.round(w.replace(/[^a-z]/gi, '').length / 2.6));
      for (let i = 0; i < n; i++) {
        const vw = VOWELS[Math.floor(Math.random() * VOWELS.length)];
        formants.forEach((f, k) => f.frequency.setTargetAtTime(vw[k] * v.shift, tt, 0.02));
        const p = v.pitch * (1 + (Math.random() - 0.5) * v.jitter * 2) * (i === 0 ? 1.08 : 1);
        src.frequency.setTargetAtTime(p, tt, 0.03);
        const len = v.rate * (0.7 + Math.random() * 0.6);
        env.gain.setTargetAtTime(1, tt, 0.015);
        env.gain.setTargetAtTime(0.05, tt + len * 0.75, 0.02);
        tt += len;
      }
      if (/[,.!?…]$/.test(w)) { env.gain.setTargetAtTime(0, tt, 0.03); tt += 0.3; }
      else tt += 0.04;
    }
    env.gain.setTargetAtTime(0, tt, 0.05);
    src.start(now); breath.start(now, Math.random() * 3);
    src.stop(tt + 0.4); breath.stop(tt + 0.4);
    return tt - now;
  }

  return api;
}

function noiseBuffer(ctx: AudioContext, seconds: number, kind: 'white' | 'brown') {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w;
    else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
  }
  return buf;
}

function impulse(ctx: AudioContext, seconds: number, decay: number) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp = lp * 0.6 + (Math.random() * 2 - 1) * 0.4;        // darker tail
      d[i] = lp * Math.pow(1 - i / n, decay);
    }
  }
  return buf;
}
