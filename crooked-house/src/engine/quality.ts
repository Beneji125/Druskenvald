// Quality tiers. Chosen from ?quality=low|medium|high|ultra, else remembered,
// else guessed from the GPU. Everything expensive reads from here.

export type Tier = 'low' | 'medium' | 'high' | 'ultra';

export interface Quality {
  tier: Tier;
  pixelRatio: number;
  shadowMap: number;       // lantern cube-shadow face size
  lightningShadow: number; // storm light shadow size
  ao: boolean;
  aoScale: number;         // AO resolution scale
  bloom: boolean;
  traa: boolean;           // temporal AA (else FXAA)
  volumetric: boolean;
  volumetricScale: number;
  grain: number;
}

const TIERS: Record<Tier, Omit<Quality, 'tier'>> = {
  low:    { pixelRatio: 0.75, shadowMap: 256,  lightningShadow: 1024, ao: false, aoScale: 0.5, bloom: false, traa: false, volumetric: false, volumetricScale: 0.25, grain: 0.06 },
  medium: { pixelRatio: 1,    shadowMap: 512,  lightningShadow: 1024, ao: true,  aoScale: 0.5, bloom: true,  traa: false, volumetric: false, volumetricScale: 0.25, grain: 0.07 },
  high:   { pixelRatio: 1,    shadowMap: 1024, lightningShadow: 2048, ao: true,  aoScale: 0.5, bloom: true,  traa: true,  volumetric: false, volumetricScale: 0.25, grain: 0.07 },
  ultra:  { pixelRatio: 1.5,  shadowMap: 2048, lightningShadow: 4096, ao: true,  aoScale: 1,   bloom: true,  traa: true,  volumetric: true,  volumetricScale: 0.5,  grain: 0.07 },
};

const KEY = 'crooked-house.quality';

export function chooseQuality(params: URLSearchParams): Quality {
  const asked = params.get('quality') as Tier | null;
  const saved = (() => { try { return localStorage.getItem(KEY) as Tier | null; } catch { return null; } })();
  const tier: Tier = asked && asked in TIERS ? asked : saved && saved in TIERS ? saved : 'medium';
  return { tier, ...TIERS[tier], pixelRatio: Math.min(TIERS[tier].pixelRatio, window.devicePixelRatio || 1) };
}

export function rememberQuality(t: Tier) {
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
}
