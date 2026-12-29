import React, { useEffect, useRef } from 'react';
import {
  Trophy, Award, TrendingUp, AlertOctagon, Sparkles, ArrowRight, ShieldAlert, Star, Target, Zap, Crown, CloudRain, Flame
} from 'lucide-react';
import { fmtEur, fmtSeason, LEAGUE_ZH } from '../api';

export type CeremonyPayload =
  | { type: 'trophy'; data: any }
  | { type: 'season'; data: any }
  | { type: 'sacked'; data: any };

interface Props {
  ceremony: CeremonyPayload;
  onClose: () => void;
}

type EffectMode = 'grandslam' | 'fireworks' | 'stadium' | 'dusk' | 'storm';

interface ClubVisualTheme {
  heroBg: string;
  accentStrip: string;
  ctaBg: string;
  fireworkColors: string[];
  ribbonColors: string[];
  glowRgb: string;
}

function getClubVisualTheme(clubId?: number, clubName?: string): ClubVisualTheme {
  const name = clubName || '';
  if (clubId === 31 || name.includes('利物浦')) {
    return {
      heroBg: 'linear-gradient(155deg, #2A050B 0%, #640D1B 52%, #1C070C 100%)',
      accentStrip: 'from-amber-300 via-yellow-400 to-rose-500',
      ctaBg: 'bg-gradient-to-r from-[#9F1239] via-[#BE123C] to-amber-600 hover:from-[#881337] hover:to-amber-700',
      fireworkColors: ['#FDE68A', '#F59E0B', '#FB7185', '#60A5FA', '#FFFFFF'],
      ribbonColors: ['#F59E0B', '#FDE68A', '#F43F5E', '#FFFFFF', '#FBBF24'],
      glowRgb: '225, 29, 72',
    };
  }
  if (clubId === 418 || name.includes('皇马') || name.includes('皇家马德里')) {
    return {
      heroBg: 'linear-gradient(155deg, #071029 0%, #12265B 52%, #080E22 100%)',
      accentStrip: 'from-amber-200 via-yellow-400 to-sky-400',
      ctaBg: 'bg-gradient-to-r from-[#162D6B] via-[#1E3A8A] to-amber-600 hover:from-[#0F2152] hover:to-amber-700',
      fireworkColors: ['#93C5FD', '#FDE68A', '#F59E0B', '#FFFFFF', '#60A5FA'],
      ribbonColors: ['#F59E0B', '#FEF08A', '#60A5FA', '#FFFFFF', '#D97706'],
      glowRgb: '59, 130, 246',
    };
  }
  if (clubId === 985 || name.includes('曼联')) {
    return {
      heroBg: 'linear-gradient(155deg, #32070D 0%, #78101C 52%, #14080A 100%)',
      accentStrip: 'from-amber-300 via-yellow-400 to-red-600',
      ctaBg: 'bg-gradient-to-r from-[#B91C1C] via-[#DC2626] to-amber-600 hover:from-[#991B1B] hover:to-amber-700',
      fireworkColors: ['#FDE68A', '#F59E0B', '#FB7185', '#FFFFFF', '#93C5FD'],
      ribbonColors: ['#F59E0B', '#FDE68A', '#EF4444', '#FFFFFF'],
      glowRgb: '220, 38, 38',
    };
  }
  if (clubId === 281 || name.includes('曼城')) {
    return {
      heroBg: 'linear-gradient(155deg, #081F36 0%, #0D4B7A 52%, #071726 100%)',
      accentStrip: 'from-sky-300 via-amber-300 to-sky-500',
      ctaBg: 'bg-gradient-to-r from-sky-600 via-sky-700 to-amber-600 hover:from-sky-700 hover:to-amber-700',
      fireworkColors: ['#7DD3FC', '#FDE68A', '#FFFFFF', '#38BDF8', '#F59E0B'],
      ribbonColors: ['#38BDF8', '#BAE6FD', '#F59E0B', '#FFFFFF'],
      glowRgb: '56, 189, 248',
    };
  }
  if (clubId === 131 || name.includes('巴塞罗那') || name.includes('巴萨')) {
    return {
      heroBg: 'linear-gradient(155deg, #0D1740 0%, #5B102E 52%, #0A102B 100%)',
      accentStrip: 'from-blue-400 via-amber-300 to-rose-500',
      ctaBg: 'bg-gradient-to-r from-blue-800 via-rose-700 to-amber-600 hover:from-blue-900 hover:to-amber-700',
      fireworkColors: ['#FDE68A', '#60A5FA', '#FB7185', '#FFFFFF', '#F59E0B'],
      ribbonColors: ['#3B82F6', '#F43F5E', '#FBBF24', '#FFFFFF'],
      glowRgb: '225, 29, 72',
    };
  }
  if (clubId === 27 || clubId === 11 || clubId === 5 || name.includes('拜仁') || name.includes('阿森纳') || name.includes('AC米兰')) {
    return {
      heroBg: 'linear-gradient(155deg, #340810 0%, #751220 52%, #17080B 100%)',
      accentStrip: 'from-amber-300 via-yellow-400 to-rose-500',
      ctaBg: 'bg-gradient-to-r from-rose-700 via-red-700 to-amber-600 hover:from-rose-800 hover:to-amber-700',
      fireworkColors: ['#FDE68A', '#FB7185', '#F59E0B', '#FFFFFF', '#93C5FD'],
      ribbonColors: ['#EF4444', '#F59E0B', '#FFFFFF', '#FDE68A'],
      glowRgb: '225, 29, 72',
    };
  }
  if (clubId === 1003 || name.includes('莱斯特')) {
    return {
      heroBg: 'linear-gradient(155deg, #071642 0%, #10348F 52%, #07102B 100%)',
      accentStrip: 'from-amber-200 via-yellow-400 to-blue-400',
      ctaBg: 'bg-gradient-to-r from-[#1D4ED8] via-[#1E40AF] to-amber-600 hover:from-[#1E3A8A] hover:to-amber-700',
      fireworkColors: ['#FDE68A', '#60A5FA', '#F59E0B', '#FFFFFF', '#93C5FD'],
      ribbonColors: ['#F59E0B', '#FDE68A', '#3B82F6', '#FFFFFF'],
      glowRgb: '37, 99, 235',
    };
  }
  if (clubId === 46 || clubId === 631 || clubId === 583 || name.includes('国际米兰') || name.includes('切尔西') || name.includes('巴黎')) {
    return {
      heroBg: 'linear-gradient(155deg, #071538 0%, #102F6B 52%, #070F24 100%)',
      accentStrip: 'from-amber-300 via-sky-300 to-blue-500',
      ctaBg: 'bg-gradient-to-r from-blue-700 via-indigo-700 to-amber-600 hover:from-blue-800 hover:to-amber-700',
      fireworkColors: ['#93C5FD', '#FDE68A', '#FFFFFF', '#38BDF8', '#F59E0B'],
      ribbonColors: ['#3B82F6', '#F59E0B', '#FFFFFF', '#93C5FD'],
      glowRgb: '59, 130, 246',
    };
  }
  return {
    heroBg: 'linear-gradient(155deg, #052E23 0%, #094D3A 52%, #06211B 100%)',
    accentStrip: 'from-amber-300 via-yellow-400 to-emerald-400',
    ctaBg: 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700',
    fireworkColors: ['#FDE68A', '#34D399', '#F59E0B', '#FFFFFF', '#60A5FA'],
    ribbonColors: ['#F59E0B', '#FDE68A', '#10B981', '#FFFFFF'],
    glowRgb: '245, 158, 11',
  };
}

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

interface FineFilament {
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Array<{ x: number; y: number }>;
  rgb: string;
  alpha: number;
  decay: number;
  width: number;
  gravity: number;
  drag: number;
  twinkle: boolean;
}

interface SkyHalo {
  x: number;
  y: number;
  r: number;
  maxR: number;
  rgb: string;
  alpha: number;
}

interface FoilConfetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vrot: number;
  wobble: number;
  color: string;
  alpha: number;
  decay: number;
  isStar: boolean;
}

interface RibbonStrand {
  x: number;
  y: number;
  vx: number;
  vy: number;
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  phase: number;
  freq: number;
  amp: number;
  alpha: number;
  decay: number;
}

interface LightningSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  depth: number;
}

interface DistantBolt {
  segments: LightningSeg[];
  originX: number;
  originY: number;
  alpha: number;
  flashAlpha: number;
}

function drawTinyStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
}

function buildFractalBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  disp: number,
  iter: number,
  width: number,
  depth: number,
  out: LightningSeg[]
) {
  if (iter <= 0) {
    out.push({ x1, y1, x2, y2, width, depth });
    return;
  }
  const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * disp;
  const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * disp * 0.34;
  buildFractalBolt(x1, y1, mx, my, disp * 0.52, iter - 1, width, depth, out);
  buildFractalBolt(mx, my, x2, y2, disp * 0.52, iter - 1, width * 0.95, depth, out);

  if (depth < 2 && iter >= 2 && Math.random() < (depth === 0 ? 0.36 : 0.24)) {
    const angle = Math.atan2(y2 - y1, x2 - x1) + (Math.random() > 0.5 ? 1 : -1) * (0.3 + Math.random() * 0.42);
    const len = Math.hypot(x2 - x1, y2 - y1) * (0.42 + Math.random() * 0.38);
    buildFractalBolt(
      mx,
      my,
      mx + Math.cos(angle) * len,
      my + Math.sin(angle) * len,
      disp * 0.42,
      Math.max(2, iter - 1),
      Math.max(0.5, width * 0.5),
      depth + 1,
      out
    );
  }
}

/**
 * 1. Outer Dark Whitespace Canvas (z-0):
 * Renders ONLY in the dark stadium night-sky whitespace framing the ceremony card.
 * NEVER covers or clutters the crisp white data cards!
 */
const WhitespaceBackdropCanvas: React.FC<{
  mode: EffectMode;
  fireworkColors?: string[];
  ribbonColors?: string[];
}> = ({ mode, fireworkColors, ribbonColors }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 3);
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const fwPalette = fireworkColors?.length ? fireworkColors : ['#93C5FD', '#FDE68A', '#FB7185', '#FFFFFF'];
    const confPalette = ribbonColors?.length ? ribbonColors : ['#F59E0B', '#FDE68A', '#FFFFFF', '#FB7185', '#60A5FA'];

    if (mode === 'grandslam' || mode === 'fireworks') {
      const isGrand = mode === 'grandslam';
      const filaments: FineFilament[] = [];
      const halos: SkyHalo[] = [];
      const confetti: FoilConfetti[] = [];
      const ribbons: RibbonStrand[] = [];

      // Pick targets strictly in the dark outer whitespace wings & top sky band
      const pickWhitespaceZone = (slot?: number) => {
        if (viewW >= 860) {
          const zones = [
            { xMin: 0.07, xMax: 0.21, yMin: 0.14, yMax: 0.36 },
            { xMin: 0.79, xMax: 0.93, yMin: 0.14, yMax: 0.36 },
            { xMin: 0.08, xMax: 0.20, yMin: 0.44, yMax: 0.64 },
            { xMin: 0.80, xMax: 0.92, yMin: 0.44, yMax: 0.64 },
            { xMin: 0.14, xMax: 0.23, yMin: 0.25, yMax: 0.42 },
            { xMin: 0.77, xMax: 0.86, yMin: 0.25, yMax: 0.42 },
          ];
          const z = zones[slot !== undefined ? slot % zones.length : Math.floor(Math.random() * zones.length)];
          return {
            x: viewW * (z.xMin + Math.random() * (z.xMax - z.xMin)),
            y: viewH * (z.yMin + Math.random() * (z.yMax - z.yMin)),
          };
        }
        // Mobile: dedicated top dark-sky whitespace crown above the card
        const mZones = [
          { xMin: 0.16, xMax: 0.30, yMin: 0.04, yMax: 0.08 },
          { xMin: 0.70, xMax: 0.84, yMin: 0.04, yMax: 0.08 },
          { xMin: 0.44, xMax: 0.56, yMin: 0.03, yMax: 0.07 },
        ];
        const z = mZones[slot !== undefined ? slot % mZones.length : Math.floor(Math.random() * mZones.length)];
        return {
          x: viewW * (z.xMin + Math.random() * (z.xMax - z.xMin)),
          y: viewH * (z.yMin + Math.random() * (z.yMax - z.yMin)),
        };
      };

      // Photographic fine-filament chrysanthemum firework (lush multi-ring long-exposure silk strands + radiant glow!)
      const detonateFineChrysanthemum = (
        cx: number,
        cy: number,
        primaryHex: string,
        secondaryHex: string,
        scale: number,
        preSteps = 0
      ) => {
        const pRgb = hexToRgb(primaryHex);
        const sRgb = hexToRgb(secondaryHex);

        halos.push({ x: cx, y: cy, r: 16 * scale, maxR: 175 * scale, rgb: pRgb, alpha: 0.68 });
        halos.push({ x: cx, y: cy, r: 8 * scale, maxR: 92 * scale, rgb: sRgb, alpha: 0.56 });

        const count = Math.round((isGrand ? 225 : 175) * (viewW < 640 ? 0.72 : 1));
        for (let i = 0; i < count; i++) {
          const theta = Math.random() * Math.PI * 2;
          // 3D sphere projection for natural lush fullness + bright outer ring
          const shell = Math.pow(Math.random(), 0.42);
          const speed = (1.2 + shell * 4.9) * scale;
          const useSec = i % 3 === 0 || shell < 0.42;
          const f: FineFilament = {
            x: cx,
            y: cy,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed,
            trail: [{ x: cx, y: cy }],
            rgb: useSec ? sRgb : pRgb,
            alpha: 0.98,
            decay: 0.0052 + Math.random() * 0.0038,
            width: 0.95 + shell * 0.95,
            gravity: 0.028,
            drag: 0.971,
            twinkle: Math.random() < 0.50,
          };
          for (let s = 0; s < preSteps; s++) {
            f.trail.push({ x: f.x, y: f.y });
            if (f.trail.length > 28) f.trail.shift();
            f.vx *= f.drag;
            f.vy = f.vy * f.drag + f.gravity;
            f.x += f.vx;
            f.y += f.vy;
            f.alpha -= f.decay * 0.28;
          }
          if (f.alpha > 0.12) filaments.push(f);
        }
      };

      // Luminous bottom fan-shaped golden fountains in outer left & right bottom whitespace
      const fireSideFountain = (baseX: number, preSteps = 0) => {
        const colors = ['#FDE68A', '#F59E0B', '#FB7185', '#60A5FA', '#FFFFFF'];
        const count = 36;
        for (let i = 0; i < count; i++) {
          const spread = -Math.PI / 2 + ((i / (count - 1)) - 0.5) * 1.05;
          const speed = 5.8 + Math.random() * 4.4;
          const f: FineFilament = {
            x: baseX,
            y: viewH,
            vx: Math.cos(spread) * speed,
            vy: Math.sin(spread) * speed,
            trail: [{ x: baseX, y: viewH }],
            rgb: hexToRgb(colors[i % colors.length]),
            alpha: 0.95,
            decay: 0.0085 + Math.random() * 0.004,
            width: 1.25,
            gravity: 0.105,
            drag: 0.986,
            twinkle: Math.random() < 0.35,
          };
          for (let s = 0; s < preSteps; s++) {
            f.trail.push({ x: f.x, y: f.y });
            if (f.trail.length > 22) f.trail.shift();
            f.vx *= f.drag;
            f.vy = f.vy * f.drag + f.gravity;
            f.x += f.vx;
            f.y += f.vy;
            f.alpha -= f.decay * 0.28;
          }
          if (f.alpha > 0.12) filaments.push(f);
        }
      };

      // Elegant, refined confetti cannon bursts (NO cartoon cones — pure celebratory foil ribbons & shimmering stars soaring in the dark whitespace!)
      const fireElegantCannon = (side: 'left' | 'right', preSteps = 0) => {
        const isLeft = side === 'left';
        const sx = isLeft ? viewW * 0.02 : viewW * 0.98;
        const sy = viewH * 0.94;
        const baseAngle = isLeft ? -1.08 : -(Math.PI - 1.08); // Steep graceful arc staying in the outer side whitespace!

        const strandCount = isGrand ? 7 : 5;
        for (let i = 0; i < strandCount; i++) {
          const angle = baseAngle + (Math.random() - 0.5) * 0.42;
          const speed = 7.5 + Math.random() * 5.2;
          const r: RibbonStrand = {
            x: sx,
            y: sy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            points: [{ x: sx, y: sy }],
            color: confPalette[i % confPalette.length],
            width: 2.2 + Math.random() * 1.4, // Slender, refined metallic foil ribbon!
            phase: Math.random() * Math.PI * 2,
            freq: 0.35 + Math.random() * 0.15,
            amp: 3.5 + Math.random() * 2.5,
            alpha: 0.85,
            decay: 0.0045 + Math.random() * 0.002,
          };
          for (let s = 0; s < preSteps; s++) {
            r.phase += r.freq;
            r.vx *= 0.982;
            r.vy = r.vy * 0.982 + 0.1;
            r.x += r.vx;
            r.y += r.vy;
            r.points.push({ x: r.x, y: r.y });
            if (r.points.length > 22) r.points.shift();
          }
          ribbons.push(r);
        }

        const chipCount = isGrand ? 36 : 24;
        for (let i = 0; i < chipCount; i++) {
          const angle = baseAngle + (Math.random() - 0.5) * 0.65;
          const speed = 4.5 + Math.random() * 9.0;
          const c: FoilConfetti = {
            x: sx,
            y: sy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            w: 4 + Math.random() * 4.5,
            h: 2.4 + Math.random() * 2.4,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.16,
            wobble: Math.random() * Math.PI * 2,
            color: confPalette[Math.floor(Math.random() * confPalette.length)],
            alpha: 0.88,
            decay: 0.004 + Math.random() * 0.003,
            isStar: Math.random() < 0.28,
          };
          for (let s = 0; s < preSteps; s++) {
            c.wobble += 0.07;
            c.vx *= 0.978;
            c.vy = c.vy * 0.978 + 0.105;
            c.x += c.vx + Math.sin(c.wobble) * 0.35;
            c.y += c.vy;
            c.rot += c.vrot;
          }
          confetti.push(c);
        }
      };

      // Pre-seed lush, balanced multi-layered fireworks across BOTH dark outer wings (scaled cleanly for 2K+ displays!)
      const vpScale = viewW >= 1250 ? 1.28 : viewW >= 860 ? 1.04 : 0.88;
      if (viewW >= 860) {
        const sBig = (isGrand ? 1.24 : 1.08) * vpScale;
        const sMid = (isGrand ? 0.96 : 0.84) * vpScale;
        const sAccent = (isGrand ? 0.78 : 0.68) * vpScale;
        // Left wing: upper grand gold/primary, mid jewel bloom, lower-mid shimmer
        detonateFineChrysanthemum(viewW * 0.125, viewH * 0.21, fwPalette[0], '#FFFFFF', sBig, 20);
        detonateFineChrysanthemum(viewW * 0.185, viewH * 0.43, fwPalette[2] || '#FB7185', '#FEF08A', sMid, 15);
        detonateFineChrysanthemum(viewW * 0.085, viewH * 0.58, fwPalette[3] || '#60A5FA', '#FFFFFF', sAccent, 12);
        // Right wing: upper grand bloom, mid jewel bloom, lower-mid shimmer
        detonateFineChrysanthemum(viewW * 0.875, viewH * 0.23, fwPalette[1] || '#F59E0B', '#FEF08A', sBig, 18);
        detonateFineChrysanthemum(viewW * 0.815, viewH * 0.46, fwPalette[3] || '#60A5FA', '#FFFFFF', sMid, 14);
        detonateFineChrysanthemum(viewW * 0.915, viewH * 0.60, fwPalette[2] || '#FB7185', '#FDE68A', sAccent, 11);
        fireSideFountain(viewW * 0.11, 14);
        fireSideFountain(viewW * 0.89, 14);
        fireElegantCannon('left', 16);
        fireElegantCannon('right', 16);
      } else {
        // Mobile top dark-sky crown: 3 overlapping dazzling jewel blooms filling the night sky above the card!
        detonateFineChrysanthemum(viewW * 0.20, viewH * 0.052, fwPalette[0], '#FFFFFF', 0.86, 17);
        detonateFineChrysanthemum(viewW * 0.80, viewH * 0.050, fwPalette[1] || '#F59E0B', '#FEF08A', 0.86, 15);
        detonateFineChrysanthemum(viewW * 0.50, viewH * 0.038, fwPalette[2] || '#60A5FA', '#FFFFFF', 0.74, 13);
      }

      let frame = 0;
      const draw = () => {
        frame++;
        ctx.clearRect(0, 0, viewW, viewH);

        if (frame % (isGrand ? 30 : 42) === 0) {
          const pt = pickWhitespaceZone();
          const c1 = fwPalette[Math.floor(Math.random() * fwPalette.length)];
          const c2 = fwPalette[Math.floor(Math.random() * fwPalette.length)];
          detonateFineChrysanthemum(pt.x, pt.y, c1, c2 === c1 ? '#FFFFFF' : c2, (viewW < 640 ? 0.72 : (0.90 + Math.random() * 0.36) * vpScale), 0);
        }
        if (viewW >= 860 && frame % 95 === 35) {
          fireSideFountain(Math.random() > 0.5 ? viewW * 0.12 : viewW * 0.88, 0);
        }
        if (viewW >= 860 && frame % 125 === 60) {
          fireElegantCannon('left', 0);
          fireElegantCannon('right', 0);
        }

        // Additive photographic night-sky fireworks layer
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        for (let i = halos.length - 1; i >= 0; i--) {
          const h = halos[i];
          h.r += (h.maxR - h.r) * 0.12;
          h.alpha *= 0.962;
          const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r);
          g.addColorStop(0, `rgba(255, 255, 255, ${h.alpha * 0.58})`);
          g.addColorStop(0.32, `rgba(${h.rgb}, ${h.alpha * 0.44})`);
          g.addColorStop(1, `rgba(${h.rgb}, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
          ctx.fill();
          if (h.alpha < 0.015) halos.splice(i, 1);
        }

        ctx.lineCap = 'round';
        for (let i = filaments.length - 1; i >= 0; i--) {
          const f = filaments[i];
          f.trail.push({ x: f.x, y: f.y });
          if (f.trail.length > 28) f.trail.shift();
          f.vx *= f.drag;
          f.vy = f.vy * f.drag + f.gravity;
          f.x += f.vx;
          f.y += f.vy;
          f.alpha -= f.decay;
          if (f.alpha <= 0.02) {
            filaments.splice(i, 1);
            continue;
          }
          const twinkle = f.twinkle && frame % 4 < 2 ? 0.55 : 1;
          const a = Math.max(0, Math.min(1, f.alpha * twinkle));
          const len = f.trail.length;
          if (len > 1) {
            const tail = f.trail[0];
            const head = f.trail[len - 1];
            const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
            grad.addColorStop(0, `rgba(${f.rgb}, 0)`);
            grad.addColorStop(0.55, `rgba(${f.rgb}, ${a * 0.62})`);
            grad.addColorStop(0.92, `rgba(${f.rgb}, ${a * 0.92})`);
            grad.addColorStop(1, `rgba(255, 255, 255, ${a})`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = f.width;
            ctx.beginPath();
            ctx.moveTo(tail.x, tail.y);
            for (let t = 1; t < len; t++) ctx.lineTo(f.trail[t].x, f.trail[t].y);
            ctx.stroke();

            ctx.fillStyle = `rgba(255, 255, 255, ${a * 0.92})`;
            ctx.beginPath();
            ctx.arc(head.x, head.y, f.width * 0.95, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // Slender metallic foil ribbons in side whitespace
        for (let i = ribbons.length - 1; i >= 0; i--) {
          const r = ribbons[i];
          r.phase += r.freq;
          r.vx *= 0.985;
          r.vy = r.vy * 0.985 + 0.095;
          r.x += r.vx;
          r.y += r.vy;
          r.points.push({ x: r.x, y: r.y });
          if (r.points.length > 22) r.points.shift();
          r.alpha -= r.decay;
          if (r.alpha <= 0.03 || r.y > viewH + 80) {
            ribbons.splice(i, 1);
            continue;
          }
          if (r.points.length > 3) {
            ctx.save();
            ctx.globalAlpha = r.alpha;
            ctx.strokeStyle = r.color;
            ctx.lineWidth = r.width;
            ctx.lineCap = 'round';
            ctx.beginPath();
            for (let j = 0; j < r.points.length; j++) {
              const p = r.points[j];
              const prev = r.points[Math.max(0, j - 1)];
              const next = r.points[Math.min(r.points.length - 1, j + 1)];
              const tx = next.x - prev.x;
              const ty = next.y - prev.y;
              const d = Math.hypot(tx, ty) || 1;
              const w = Math.sin(r.phase - j * 0.6) * r.amp * (j / r.points.length);
              const px = p.x + (-ty / d) * w;
              const py = p.y + (tx / d) * w;
              if (j === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.restore();
          }
        }

        // Delicate shimmering foil confetti & micro stars
        for (let i = confetti.length - 1; i >= 0; i--) {
          const c = confetti[i];
          c.wobble += 0.07;
          c.vx *= 0.98;
          c.vy = c.vy * 0.98 + 0.1;
          c.x += c.vx + Math.sin(c.wobble) * 0.35;
          c.y += c.vy;
          c.rot += c.vrot;
          c.alpha -= c.decay;
          if (c.alpha <= 0.03 || c.y > viewH + 30) {
            confetti.splice(i, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = c.alpha;
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.fillStyle = c.color;
          if (c.isStar) {
            drawTinyStar(ctx, c.w * 0.75);
            ctx.fill();
          } else {
            ctx.scale(Math.cos(c.wobble * 1.5), 1);
            ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
          }
          ctx.restore();
        }

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'storm') {
      // Refined Cinematic Storm ONLY in the dark outer whitespace (soft thunderclouds, delicate distant photographic lightning, fine rain mist)
      const drops = Array.from({ length: 190 }, (_, idx) => {
        const layer = idx < 80 ? 0 : idx < 150 ? 1 : 2;
        return {
          x: Math.random() * (viewW + 220),
          y: Math.random() * viewH,
          len: layer === 0 ? 14 + Math.random() * 12 : layer === 1 ? 22 + Math.random() * 16 : 32 + Math.random() * 18,
          vy: layer === 0 ? 9 + Math.random() * 4 : layer === 1 ? 14 + Math.random() * 5 : 19 + Math.random() * 6,
          vx: layer === 0 ? -1.8 : layer === 1 ? -3.0 : -4.4,
          alpha: layer === 0 ? 0.1 : layer === 1 ? 0.18 : 0.28,
          width: layer === 0 ? 0.65 : layer === 1 ? 0.9 : 1.15,
        };
      });

      const clouds = Array.from({ length: 10 }, (_, i) => ({
        x: (viewW / 8) * (i - 0.5),
        y: (i % 3) * 38,
        rx: 220 + Math.random() * 120,
        ry: 95 + Math.random() * 45,
        vx: 0.15 + Math.random() * 0.18,
        alpha: 0.42 + Math.random() * 0.22,
      }));

      const bolts: DistantBolt[] = [];
      const spawnDistantBolt = (side: 'left' | 'right') => {
        const sx = side === 'left' ? viewW * (0.06 + Math.random() * 0.14) : viewW * (0.80 + Math.random() * 0.14);
        const ex = sx + (side === 'left' ? 1 : -1) * viewW * (0.02 + Math.random() * 0.05);
        const ey = viewH * (0.52 + Math.random() * 0.26);
        const segs: LightningSeg[] = [];
        buildFractalBolt(sx, -8, ex, ey, 68, 5, 1.5, 0, segs);
        bolts.push({ segments: segs, originX: sx, originY: viewH * 0.08, alpha: 0.92, flashAlpha: 0.22 });
      };

      if (viewW >= 860) {
        spawnDistantBolt('left');
        spawnDistantBolt('right');
      } else {
        const sx = viewW * 0.24;
        const segs: LightningSeg[] = [];
        buildFractalBolt(sx, -4, sx + 22, viewH * 0.13, 28, 4, 1.15, 0, segs);
        bolts.push({ segments: segs, originX: sx, originY: 16, alpha: 0.9, flashAlpha: 0.2 });
        const sx2 = viewW * 0.76;
        const segs2: LightningSeg[] = [];
        buildFractalBolt(sx2, -4, sx2 - 18, viewH * 0.13, 28, 4, 1.15, 0, segs2);
        bolts.push({ segments: segs2, originX: sx2, originY: 16, alpha: 0.9, flashAlpha: 0.2 });
      }

      let frame = 0;
      const draw = () => {
        frame++;
        ctx.clearRect(0, 0, viewW, viewH);

        if (viewW >= 860 && frame % 110 === 36) {
          spawnDistantBolt(Math.random() > 0.5 ? 'left' : 'right');
        }

        let maxFlash = 0;
        for (const b of bolts) maxFlash = Math.max(maxFlash, b.flashAlpha);

        // Soft feathered volumetric storm clouds
        for (const c of clouds) {
          c.x += c.vx;
          if (c.x - c.rx > viewW + 40) c.x = -c.rx;
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.scale(1, c.ry / c.rx);
          const cg = ctx.createRadialGradient(0, 0, c.rx * 0.05, 0, 0, c.rx);
          if (maxFlash > 0.03) {
            cg.addColorStop(0, `rgba(147, 197, 253, ${Math.min(0.32, maxFlash * 1.15)})`);
            cg.addColorStop(0.45, `rgba(30, 41, 59, ${c.alpha})`);
          } else {
            cg.addColorStop(0, `rgba(30, 41, 59, ${c.alpha * 0.9})`);
            cg.addColorStop(0.55, `rgba(15, 23, 42, ${c.alpha * 0.5})`);
          }
          cg.addColorStop(1, 'rgba(2, 6, 23, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Delicate razor-sharp photographic distant lightning in side whitespace
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = bolts.length - 1; i >= 0; i--) {
          const b = bolts[i];
          const a = b.alpha;
          const og = ctx.createRadialGradient(b.originX, b.originY, 2, b.originX, b.originY, 150);
          og.addColorStop(0, `rgba(219, 234, 254, ${a * 0.45})`);
          og.addColorStop(0.45, `rgba(96, 165, 250, ${a * 0.16})`);
          og.addColorStop(1, 'rgba(59, 130, 246, 0)');
          ctx.fillStyle = og;
          ctx.beginPath();
          ctx.arc(b.originX, b.originY, 150, 0, Math.PI * 2);
          ctx.fill();

          for (const s of b.segments) {
            const df = s.depth === 0 ? 1 : s.depth === 1 ? 0.58 : 0.32;
            ctx.strokeStyle = `rgba(96, 165, 250, ${a * 0.22 * df})`;
            ctx.lineWidth = s.width * 5.2;
            ctx.beginPath();
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(219, 234, 254, ${a * 0.72 * df})`;
            ctx.lineWidth = s.width * 1.8;
            ctx.beginPath();
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(255, 255, 255, ${a * 0.95 * df})`;
            ctx.lineWidth = Math.max(0.5, s.width * 0.75);
            ctx.beginPath();
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
            ctx.stroke();
          }
          b.alpha *= 0.955;
          b.flashAlpha *= 0.9;
          if (b.alpha < 0.03) bolts.splice(i, 1);
        }

        // Fine cinematic rain streaks in dark whitespace
        for (const d of drops) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > viewH + 10) {
            d.y = -35;
            d.x = Math.random() * (viewW + 220);
          }
          const rg = ctx.createLinearGradient(d.x, d.y, d.x + d.vx * 1.3, d.y + d.len);
          rg.addColorStop(0, 'rgba(203, 213, 225, 0)');
          rg.addColorStop(1, `rgba(203, 213, 225, ${d.alpha})`);
          ctx.strokeStyle = rg;
          ctx.lineWidth = d.width;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.vx * 1.3, d.y + d.len);
          ctx.stroke();
        }

        // Soft misty ground glow at bottom
        const mg = ctx.createLinearGradient(0, viewH - 90, 0, viewH);
        mg.addColorStop(0, 'rgba(148, 163, 184, 0)');
        mg.addColorStop(1, 'rgba(148, 163, 184, 0.12)');
        ctx.fillStyle = mg;
        ctx.fillRect(0, viewH - 90, viewW, 90);

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'dusk') {
      const drizzle = Array.from({ length: 85 }, () => ({
        x: Math.random() * (viewW + 100),
        y: Math.random() * viewH,
        len: 12 + Math.random() * 14,
        vy: 6.5 + Math.random() * 4,
        vx: -1.2,
        alpha: 0.1 + Math.random() * 0.14,
      }));
      const embers = Array.from({ length: 36 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: 1.5 + Math.random() * 2.2,
        vy: 0.45 + Math.random() * 0.7,
        vx: -0.35 + (Math.random() - 0.5) * 0.4,
        wobble: Math.random() * Math.PI * 2,
        color: Math.random() > 0.45 ? '251, 146, 60' : '148, 163, 184',
        alpha: 0.22 + Math.random() * 0.3,
      }));
      const draw = () => {
        ctx.clearRect(0, 0, viewW, viewH);
        ctx.lineWidth = 0.85;
        for (const d of drizzle) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > viewH + 20) {
            d.y = -20;
            d.x = Math.random() * (viewW + 100);
          }
          ctx.strokeStyle = `rgba(203, 213, 225, ${d.alpha})`;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.vx * 1.2, d.y + d.len);
          ctx.stroke();
        }
        for (const e of embers) {
          e.wobble += 0.03;
          e.x += e.vx + Math.sin(e.wobble) * 0.4;
          e.y += e.vy;
          if (e.y > viewH + 10) {
            e.y = -10;
            e.x = Math.random() * viewW;
          }
          ctx.fillStyle = `rgba(${e.color}, ${e.alpha})`;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else {
      const motes = Array.from({ length: 42 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: 1.3 + Math.random() * 2.2,
        vy: -0.3 - Math.random() * 0.4,
        alpha: 0.16 + Math.random() * 0.28,
      }));
      const draw = () => {
        ctx.clearRect(0, 0, viewW, viewH);
        for (const m of motes) {
          m.y += m.vy;
          if (m.y < -10) {
            m.y = viewH + 10;
            m.x = Math.random() * viewW;
          }
          ctx.fillStyle = `rgba(52, 211, 153, ${m.alpha})`;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [mode, fireworkColors, ribbonColors]);

  return <canvas ref={ref} className="fixed inset-0 pointer-events-none z-0" />;
};

/**
 * 2. Dedicated Hero Sky Stage Canvas (Strictly inside the dark Hero Banner whitespace!)
 * Gives BOTH PC and Mobile a crisp, clean, zero-clutter dark night-sky celebration/storm stage
 * right above/behind the hero header — NEVER spills onto white data cards!
 */
const HeroSkyCanvas: React.FC<{
  mode: EffectMode;
  fireworkColors?: string[];
  ribbonColors?: string[];
}> = ({ mode, fireworkColors, ribbonColors }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let w = 640;
    let h = 150;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(100, rect.width);
      h = Math.max(80, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const fwPalette = fireworkColors?.length ? fireworkColors : ['#FDE68A', '#93C5FD', '#FB7185', '#FFFFFF'];
    const confPalette = ribbonColors?.length ? ribbonColors : ['#F59E0B', '#FDE68A', '#FFFFFF', '#FB7185'];

    if (mode === 'grandslam' || mode === 'fireworks') {
      const isGrand = mode === 'grandslam';
      const filaments: FineFilament[] = [];
      const halos: SkyHalo[] = [];
      const confetti: FoilConfetti[] = [];

      const burstInHeroSky = (cx: number, cy: number, col1: string, col2: string, scale: number, preSteps = 0) => {
        const rgb1 = hexToRgb(col1);
        const rgb2 = hexToRgb(col2);
        halos.push({ x: cx, y: cy, r: 8 * scale, maxR: 78 * scale, rgb: rgb1, alpha: 0.42 });

        const count = isGrand ? 92 : 68;
        for (let i = 0; i < count; i++) {
          const theta = Math.random() * Math.PI * 2;
          const shell = Math.pow(Math.random(), 0.48);
          const speed = (0.75 + shell * 2.45) * scale;
          const f: FineFilament = {
            x: cx,
            y: cy,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed,
            trail: [{ x: cx, y: cy }],
            rgb: i % 3 === 0 ? rgb2 : rgb1,
            alpha: 0.9,
            decay: 0.009 + Math.random() * 0.005,
            width: 0.65 + shell * 0.55,
            gravity: 0.022,
            drag: 0.964,
            twinkle: Math.random() < 0.4,
          };
          for (let s = 0; s < preSteps; s++) {
            f.trail.push({ x: f.x, y: f.y });
            if (f.trail.length > 16) f.trail.shift();
            f.vx *= f.drag;
            f.vy = f.vy * f.drag + f.gravity;
            f.x += f.vx;
            f.y += f.vy;
            f.alpha -= f.decay * 0.35;
          }
          if (f.alpha > 0.1) filaments.push(f);
        }
      };

      // Place fireworks in the open dark sky whitespace of the Hero Banner (upper-right & upper-center-right, plus top-left accent)
      burstInHeroSky(w * 0.78, h * 0.34, fwPalette[0], '#FFFFFF', 1.05, 19);
      burstInHeroSky(w * 0.62, h * 0.24, fwPalette[1], '#FEF08A', 0.82, 16);
      if (isGrand) {
        burstInHeroSky(w * 0.88, h * 0.62, fwPalette[2] || fwPalette[0], '#FFFFFF', 0.72, 14);
        burstInHeroSky(w * 0.24, h * 0.22, fwPalette[3] || fwPalette[1], '#FDE68A', 0.68, 17);
      }

      // Delicate floating champagne foil confetti in the Hero sky
      for (let i = 0; i < (isGrand ? 26 : 16); i++) {
        confetti.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.45,
          vy: 0.35 + Math.random() * 0.55,
          w: 3.2 + Math.random() * 2.8,
          h: 1.8 + Math.random() * 1.6,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.1,
          wobble: Math.random() * Math.PI * 2,
          color: confPalette[i % confPalette.length],
          alpha: 0.55 + Math.random() * 0.3,
          decay: 0,
          isStar: i % 4 === 0,
        });
      }

      let frame = 0;
      const draw = () => {
        frame++;
        ctx.clearRect(0, 0, w, h);

        if (frame % (isGrand ? 58 : 78) === 0) {
          const rx = w * (0.55 + Math.random() * 0.36);
          const ry = h * (0.18 + Math.random() * 0.44);
          const c1 = fwPalette[Math.floor(Math.random() * fwPalette.length)];
          const c2 = fwPalette[Math.floor(Math.random() * fwPalette.length)];
          burstInHeroSky(rx, ry, c1, c2 === c1 ? '#FFFFFF' : c2, 0.75 + Math.random() * 0.3, 0);
        }

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = halos.length - 1; i >= 0; i--) {
          const hl = halos[i];
          hl.r += (hl.maxR - hl.r) * 0.12;
          hl.alpha *= 0.95;
          const g = ctx.createRadialGradient(hl.x, hl.y, 0, hl.x, hl.y, hl.r);
          g.addColorStop(0, `rgba(255,255,255,${hl.alpha * 0.45})`);
          g.addColorStop(0.35, `rgba(${hl.rgb},${hl.alpha * 0.32})`);
          g.addColorStop(1, `rgba(${hl.rgb},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(hl.x, hl.y, hl.r, 0, Math.PI * 2);
          ctx.fill();
          if (hl.alpha < 0.015) halos.splice(i, 1);
        }

        ctx.lineCap = 'round';
        for (let i = filaments.length - 1; i >= 0; i--) {
          const f = filaments[i];
          f.trail.push({ x: f.x, y: f.y });
          if (f.trail.length > 16) f.trail.shift();
          f.vx *= f.drag;
          f.vy = f.vy * f.drag + f.gravity;
          f.x += f.vx;
          f.y += f.vy;
          f.alpha -= f.decay;
          if (f.alpha <= 0.02) {
            filaments.splice(i, 1);
            continue;
          }
          const a = Math.max(0, Math.min(1, f.alpha * (f.twinkle && frame % 4 < 2 ? 0.55 : 1)));
          const len = f.trail.length;
          if (len > 1) {
            const tail = f.trail[0];
            const head = f.trail[len - 1];
            const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
            grad.addColorStop(0, `rgba(${f.rgb}, 0)`);
            grad.addColorStop(0.6, `rgba(${f.rgb}, ${a * 0.65})`);
            grad.addColorStop(1, `rgba(255, 255, 255, ${a * 0.95})`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = f.width;
            ctx.beginPath();
            ctx.moveTo(tail.x, tail.y);
            for (let t = 1; t < len; t++) ctx.lineTo(f.trail[t].x, f.trail[t].y);
            ctx.stroke();

            ctx.fillStyle = `rgba(255,255,255,${a * 0.9})`;
            ctx.beginPath();
            ctx.arc(head.x, head.y, f.width * 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        for (const c of confetti) {
          c.wobble += 0.05;
          c.x += c.vx + Math.sin(c.wobble) * 0.25;
          c.y += c.vy;
          c.rot += c.vrot;
          if (c.y > h + 8) {
            c.y = -8;
            c.x = Math.random() * w;
          }
          ctx.save();
          ctx.globalAlpha = c.alpha;
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.fillStyle = c.color;
          if (c.isStar) {
            drawTinyStar(ctx, c.w * 0.65);
            ctx.fill();
          } else {
            ctx.scale(Math.cos(c.wobble * 1.4), 1);
            ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
          }
          ctx.restore();
        }

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'storm') {
      // Subtle, moody distant storm lightning & fine rain strictly inside the dark Hero sky whitespace!
      const drops = Array.from({ length: 52 }, () => ({
        x: Math.random() * (w + 60),
        y: Math.random() * h,
        len: 10 + Math.random() * 14,
        vy: 8 + Math.random() * 5,
        vx: -2.0,
        alpha: 0.14 + Math.random() * 0.18,
      }));
      const bolts: DistantBolt[] = [];
      const spawnHeroBolt = () => {
        const sx = w * (0.68 + Math.random() * 0.22);
        const segs: LightningSeg[] = [];
        buildFractalBolt(sx, -4, sx - 18 + Math.random() * 26, h * 0.96, 26, 4, 1.15, 0, segs);
        bolts.push({ segments: segs, originX: sx, originY: 10, alpha: 0.88, flashAlpha: 0.18 });
      };
      spawnHeroBolt();

      let frame = 0;
      const draw = () => {
        frame++;
        ctx.clearRect(0, 0, w, h);
        if (frame % 105 === 30) spawnHeroBolt();

        ctx.lineCap = 'round';
        for (let i = bolts.length - 1; i >= 0; i--) {
          const b = bolts[i];
          const a = b.alpha;
          const og = ctx.createRadialGradient(b.originX, b.originY, 2, b.originX, b.originY, 85);
          og.addColorStop(0, `rgba(219,234,254,${a * 0.42})`);
          og.addColorStop(1, 'rgba(59,130,246,0)');
          ctx.fillStyle = og;
          ctx.beginPath();
          ctx.arc(b.originX, b.originY, 85, 0, Math.PI * 2);
          ctx.fill();

          for (const s of b.segments) {
            const df = s.depth === 0 ? 1 : 0.55;
            ctx.strokeStyle = `rgba(96,165,250,${a * 0.25 * df})`;
            ctx.lineWidth = s.width * 4.2;
            ctx.beginPath();
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(255,255,255,${a * 0.9 * df})`;
            ctx.lineWidth = Math.max(0.5, s.width * 0.75);
            ctx.beginPath();
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
            ctx.stroke();
          }
          b.alpha *= 0.955;
          if (b.alpha < 0.03) bolts.splice(i, 1);
        }

        ctx.lineWidth = 0.8;
        for (const d of drops) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > h + 10) {
            d.y = -15;
            d.x = Math.random() * (w + 60);
          }
          ctx.strokeStyle = `rgba(226,232,240,${d.alpha})`;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.vx * 1.2, d.y + d.len);
          ctx.stroke();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [mode, fireworkColors, ribbonColors]);

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 w-full h-full z-0" />;
};

function formatTrophyDisplayName(t: any): string {
  const raw = String(t?.comp_name || '').trim();
  if (!raw) return '冠军奖杯';
  return raw.endsWith('冠军') ? raw : `${raw}冠军`;
}

function getTrophyTierLabel(t: any): string {
  const c = String(t?.comp || '');
  if (c === 'UCL') return '欧洲之巅';
  if (c === 'UEL' || c === 'UECL') return '欧战桂冠';
  if (['GB1', 'ES1', 'IT1', 'L1', 'FR1'].includes(c)) return '顶级联赛';
  if (c === 'CUP') return '国内杯赛';
  if (c === 'LCUP') return '杯赛荣耀';
  return '联赛桂冠';
}

export const CeremonyOverlay: React.FC<Props> = ({ ceremony, onClose }) => {
  // 1. Mid-Season / Final Single Trophy Celebration
  if (ceremony.type === 'trophy') {
    const t = ceremony.data;
    const theme = getClubVisualTheme(t.club_id, t.club_name);
    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 overflow-y-auto"
        style={{ background: 'radial-gradient(circle at 50% 30%, rgba(15,23,42,0.78), rgba(2,6,23,0.95))' }}
      >
        <WhitespaceBackdropCanvas mode="fireworks" fireworkColors={theme.fireworkColors} ribbonColors={theme.ribbonColors} />
        <div className="relative z-10 max-w-lg w-full rounded-3xl overflow-hidden border border-amber-300/80 bg-white text-slate-900 shadow-[0_24px_80px_rgba(0,0,0,0.55)] ceremony-pop">
          <div className={`h-1.5 w-full bg-gradient-to-r ${theme.accentStrip}`} />
          <div className="relative px-6 pt-8 pb-7 text-center text-white overflow-hidden" style={{ background: theme.heroBg }}>
            <HeroSkyCanvas mode="fireworks" fireworkColors={theme.fireworkColors} ribbonColors={theme.ribbonColors} />
            <div className="relative z-10">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-black/30 border border-amber-300/40 text-amber-200 text-[11px] font-extrabold tracking-wider uppercase mb-5">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>CHAMPIONS · 冠军加冕</span>
              </div>

              <div className="relative mx-auto w-24 h-24 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 p-[3px] crest-halo-gold mb-4">
                <div className="w-full h-full rounded-full bg-white flex items-center justify-center">
                  <Trophy className="w-11 h-11 text-amber-500" />
                </div>
              </div>

              <div className="text-xs text-white/75 font-semibold tracking-wide">
                {fmtSeason(t.season)} 赛季 · {t.date}
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1 font-display">
                {formatTrophyDisplayName(t)}
              </h2>
              <div className="mt-2.5 inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-white/95 border border-amber-200 shadow-2xs">
                {t.club_logo && <img src={t.club_logo} alt="" className="w-6 h-6 object-contain" />}
                <span className="text-base font-extrabold text-slate-900">{t.club_name}</span>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-center tabular-nums">
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5">
                <div className="text-[11px] font-medium text-slate-500">决赛比分</div>
                <div className="text-xl font-black text-slate-900 mt-0.5 font-display">
                  {t.score_line || '夺冠'}
                </div>
                {t.opponent_name && <div className="text-[11px] text-slate-500 mt-0.5">击败 {t.opponent_name}</div>}
              </div>
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3.5">
                <div className="text-[11px] font-medium text-emerald-800">冠军奖金</div>
                <div className="text-xl font-black text-emerald-700 mt-0.5 font-display">
                  +{fmtEur(t.prize_money)}
                </div>
                <div className="text-[11px] text-emerald-700/80 mt-0.5">商业赞助与声望飙升</div>
              </div>
            </div>

            <button
              onClick={onClose}
              className={`w-full py-3.5 rounded-xl ${theme.ctaBg} text-white font-extrabold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer`}
            >
              <span>高举奖杯 · 继续征程</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Sacked Press Release Card (Refined Storm Whitespace)
  if (ceremony.type === 'sacked') {
    const s = ceremony.data;
    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 overflow-y-auto"
        style={{ background: 'radial-gradient(circle at 50% 25%, rgba(28,16,24,0.84), rgba(2,6,23,0.96))' }}
      >
        <WhitespaceBackdropCanvas mode="storm" />
        <div className="relative z-10 max-w-lg w-full rounded-3xl overflow-hidden border border-rose-400/45 bg-white text-slate-900 shadow-[0_28px_90px_rgba(0,0,0,0.62)] ceremony-storm">
          <div className="bg-gradient-to-r from-rose-700 via-red-700 to-slate-900 text-white px-5 py-3 flex items-center justify-between text-[11px] font-black tracking-wider uppercase">
            <span className="flex items-center gap-1.5">
              <AlertOctagon className="w-3.5 h-3.5 text-rose-200" />
              <span>BREAKING NEWS · 俱乐部官方公告</span>
            </span>
            <span className="tabular-nums opacity-90">{s.date}</span>
          </div>

          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-20 h-20 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center shadow-2xs">
              {s.club_logo ? (
                <img src={s.club_logo} alt="" className="w-12 h-12 object-contain grayscale opacity-75" />
              ) : (
                <ShieldAlert className="w-10 h-10 text-rose-500" />
              )}
            </div>

            <div>
              <h2 className="text-2xl font-black text-slate-900 font-display">你已被 {s.club_name} 解雇</h2>
              <p className="text-xs text-rose-900 mt-2.5 leading-relaxed bg-rose-50 border border-rose-200/80 rounded-xl p-3.5 text-left">
                {s.reason}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center tabular-nums">
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-500">本段执教战绩</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {s.wins}胜 {s.draws}平 {s.losses}负
                </div>
              </div>
              <div className="bg-rose-50/60 border border-rose-200/80 rounded-xl p-3">
                <div className="text-[11px] text-rose-700">当前主帅声望</div>
                <div className="text-sm font-extrabold text-rose-700 mt-0.5">{s.new_reputation}</div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>离开训练基地 · 进入再就业市场</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Grand End-of-Season Editorial Summary Report (Clean Whitespace Stage + Photographic Sky FX)
  const sum = ceremony.data;
  const trophiesList: any[] = Array.isArray(sum.trophies) ? sum.trophies : [];
  const wonUCL = trophiesList.some((t) => t?.comp === 'UCL') || (sum.finance?.e_comp === 'UCL' && sum.finance?.e_stage === 'WINNER');
  const wonTopLeague = Boolean(sum.won_top_league ?? (sum.won_league && ['GB1', 'ES1', 'IT1', 'L1', 'FR1'].includes(sum.old_league)));
  const wonDivisionTitle = Boolean(sum.won_division_title ?? (sum.rank === 1 && !wonTopLeague));
  const fin = sum.finance || {};
  const isUclUpset = Boolean(wonUCL && !wonTopLeague && ((sum.rank || 1) >= 4 || (fin.old_rep || 85) <= 81));
  const isGrandSlam = (wonTopLeague && wonUCL) || (trophiesList.length >= 3 && (wonTopLeague || wonUCL));
  const isEpicGlory = isGrandSlam || isUclUpset;
  const isGlory = isEpicGlory || Boolean(sum.won_league) || wonDivisionTitle || Boolean(sum.promoted) || trophiesList.length > 0;
  const isRelegated = Boolean(sum.relegated);
  const grade = sum.board_review?.grade;
  const isPoorSeason = !isRelegated && !isGlory && (grade === 'D' || grade === 'F' || Boolean(sum.board_review?.sacked));

  const particleMode: EffectMode = isRelegated
    ? 'storm'
    : isEpicGlory
    ? 'grandslam'
    : isGlory
    ? 'fireworks'
    : isPoorSeason
    ? 'dusk'
    : 'stadium';

  const clubTheme = getClubVisualTheme(sum.club_id, sum.club_name);
  const budDiff =
    fin.hist_base_budget > 0
      ? Math.round(((fin.new_budget - fin.hist_base_budget) / fin.hist_base_budget) * 100)
      : 0;
  const repDelta = (fin.new_rep || 75) - (fin.old_rep || 75);
  const totalGames = Math.max(1, (sum.w || 0) + (sum.d || 0) + (sum.l || 0));

  const oldLgShort = (LEAGUE_ZH[sum.old_league] || sum.old_league || '').replace(/联赛$/, '');
  const newLgShort = (LEAGUE_ZH[sum.new_league] || sum.new_league || '').replace(/联赛$/, '');

  const backdropStyle = isRelegated
    ? 'radial-gradient(circle at 50% 20%, rgba(30,18,28,0.86), rgba(2,6,23,0.97))'
    : isGrandSlam
    ? `radial-gradient(circle at 50% 18%, rgba(${clubTheme.glowRgb}, 0.22), rgba(5,9,20,0.95) 66%)`
    : isGlory
    ? 'radial-gradient(circle at 50% 22%, rgba(15,23,42,0.82), rgba(3,7,18,0.95))'
    : isPoorSeason
    ? 'radial-gradient(circle at 50% 26%, rgba(30,41,59,0.86), rgba(9,13,26,0.96))'
    : 'radial-gradient(circle at 50% 35%, rgba(15,23,42,0.68), rgba(10,16,30,0.86))';

  const heroStyle: React.CSSProperties = isRelegated
    ? { background: 'linear-gradient(155deg, #2E0914 0%, #5B1026 48%, #0F172A 100%)' }
    : isPoorSeason
    ? { background: 'linear-gradient(155deg, #1E293B 0%, #3F242B 52%, #0F172A 100%)' }
    : isGlory
    ? { background: clubTheme.heroBg }
    : { background: 'linear-gradient(155deg, #064E3B 0%, #0F766E 50%, #0F172A 100%)' };

  const topAccentStrip = isRelegated
    ? 'from-rose-500 via-red-600 to-slate-800'
    : isPoorSeason
    ? 'from-amber-500 via-rose-500 to-slate-600'
    : isGlory
    ? clubTheme.accentStrip
    : 'from-emerald-500 via-teal-500 to-emerald-600';

  const prestigeTag = isGrandSlam
    ? trophiesList.length >= 4
      ? `GRAND SLAM · ${trophiesList.length}冠王赛季大满贯`
      : trophiesList.length === 3
      ? 'TREBLE DYNASTY · 欧洲三冠大满贯'
      : 'DOUBLE CROWN · 联赛欧冠双冠王'
    : isUclUpset
    ? 'UCL MIRACLE · 超级黑马爆冷夺欧冠'
    : wonUCL
    ? 'EUROPEAN CHAMPIONS · 问鼎欧洲之巅'
    : isRelegated
    ? `RELEGATED · ${fmtSeason(sum.season)} 赛季降级`
    : isPoorSeason
    ? `SEASON REVIEW · ${fmtSeason(sum.season)} 赛季反思`
    : wonDivisionTitle && sum.promoted
    ? `CHAMPIONS · ${oldLgShort}夺冠升级`
    : `${fmtSeason(sum.season)} 赛季官方年鉴 · ${LEAGUE_ZH[sum.old_league] || sum.old_league}`;

  const headline = isRelegated
    ? `黯然降级 · 暂别${oldLgShort}舞台`
    : isGrandSlam
    ? trophiesList.length >= 4
      ? `史诗${trophiesList.length}冠王 · 赛季大满贯`
      : trophiesList.length === 3
      ? '史诗三冠王 · 赛季大满贯'
      : '联赛欧冠双冠王 · 统治欧陆'
    : isUclUpset
    ? '黑马奇迹 · 爆冷问鼎欧冠之巅'
    : wonUCL
    ? '欧陆加冕 · 捧起欧冠大耳朵杯'
    : wonTopLeague
    ? `王者登顶 · 夺得${oldLgShort}冠军`
    : wonDivisionTitle && sum.promoted
    ? `${oldLgShort}冠军 · 重返${newLgShort}`
    : wonDivisionTitle
    ? `强势夺冠 · 加冕${oldLgShort}冠军`
    : sum.promoted
    ? `成功升级 · 挺进${newLgShort}`
    : trophiesList.length > 0
    ? `荣耀加冕 · 斩获 ${trophiesList.length} 座奖杯`
    : isPoorSeason
    ? '赛季失意 · 亟待重整旗鼓'
    : sum.next_euro === 'UCL'
    ? '锁定欧冠席位 · 圆满收官'
    : '赛季落幕 · 蓄力新征程';

  const cardOuterClass = isEpicGlory
    ? 'border-amber-300/80 shadow-[0_0_80px_rgba(245,158,11,0.22),0_28px_80px_rgba(0,0,0,0.62)]'
    : isRelegated
    ? 'border-rose-400/45 shadow-[0_0_70px_rgba(225,29,72,0.18),0_28px_80px_rgba(0,0,0,0.65)]'
    : isGlory
    ? 'border-amber-200/75 shadow-[0_0_60px_rgba(245,158,11,0.16),0_28px_80px_rgba(0,0,0,0.55)]'
    : 'border-slate-200/90 shadow-[0_28px_80px_rgba(15,23,42,0.42)]';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center pt-20 pb-3 px-2.5 sm:p-5 overflow-y-auto"
      style={{ background: backdropStyle }}
    >
      {/* Clean outer whitespace dark-sky FX (z-0: NEVER overlaps card text!) */}
      <WhitespaceBackdropCanvas
        mode={particleMode}
        fireworkColors={clubTheme.fireworkColors}
        ribbonColors={clubTheme.ribbonColors}
      />

      <div
        className={`relative z-10 max-w-2xl w-full max-h-[88vh] sm:max-h-[94vh] rounded-[26px] sm:rounded-3xl overflow-hidden border bg-white text-slate-900 flex flex-col ${cardOuterClass} ${
          isRelegated || isPoorSeason ? 'ceremony-storm' : 'ceremony-pop'
        }`}
      >
        {/* Top Metallic Prestige Ribbon */}
        <div className={`h-1.5 w-full bg-gradient-to-r ${topAccentStrip} shrink-0`} />

        {/* Dedicated Dark Sky Celebration / Storm Hero Stage */}
        <div
          className="relative px-4 sm:px-7 py-6 sm:py-7 text-white shrink-0 overflow-hidden"
          style={heroStyle}
        >
          {/* Dedicated Hero Sky FX Canvas strictly inside dark Hero whitespace */}
          {(isGlory || isRelegated) && (
            <HeroSkyCanvas
              mode={particleMode}
              fireworkColors={clubTheme.fireworkColors}
              ribbonColors={clubTheme.ribbonColors}
            />
          )}

          {/* Subtle text-protection vignette on the left so headline stays razor sharp */}
          <div
            className="pointer-events-none absolute inset-0 z-[1]"
            style={{
              background:
                'linear-gradient(90deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.18) 55%, rgba(0,0,0,0.05) 100%)',
            }}
          />

          <div className="relative z-10 flex items-start sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div
                className={`relative w-13 h-13 sm:w-16 sm:h-16 rounded-2xl bg-white p-1.5 sm:p-2 flex items-center justify-center shrink-0 ${
                  isGrandSlam
                    ? 'ring-2 ring-amber-300 crest-halo-gold'
                    : isGlory
                    ? 'ring-2 ring-amber-300/90 shadow-lg'
                    : isRelegated
                    ? 'ring-2 ring-rose-400/60 shadow-lg'
                    : 'ring-1 ring-white/40 shadow-md'
                }`}
              >
                {sum.club_logo ? (
                  <img
                    src={sum.club_logo}
                    alt=""
                    className={`w-full h-full object-contain ${isRelegated ? 'grayscale opacity-75' : ''}`}
                  />
                ) : (
                  <span className="font-black text-emerald-800 text-lg">{sum.club_name?.slice(0, 2)}</span>
                )}
                {isEpicGlory && (
                  <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 flex items-center justify-center shadow-md border border-white">
                    <Crown className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/38 border border-white/15 backdrop-blur-xs text-[10px] sm:text-[11px] font-extrabold tracking-wider text-amber-200 mb-1.5 max-w-full">
                  {isGrandSlam ? (
                    <Flame className="w-3 h-3 text-amber-300 shrink-0" />
                  ) : isGlory ? (
                    <Crown className="w-3 h-3 text-amber-300 shrink-0" />
                  ) : isRelegated || isPoorSeason ? (
                    <CloudRain className="w-3 h-3 text-rose-300 shrink-0" />
                  ) : (
                    <Sparkles className="w-3 h-3 text-emerald-300 shrink-0" />
                  )}
                  <span className="truncate">{prestigeTag}</span>
                </div>
                <div className="text-[11px] sm:text-xs font-bold text-white/85 tracking-wide">
                  {fmtSeason(sum.season)} 赛季 · {sum.club_name} · {LEAGUE_ZH[sum.old_league] || sum.old_league}
                </div>
                <h2 className="text-lg sm:text-[26px] font-black text-white leading-tight font-display mt-0.5 tracking-tight drop-shadow-sm">
                  {headline}
                </h2>
              </div>
            </div>

            {grade && (
              <div
                className={`relative w-12 h-12 sm:w-15 sm:h-15 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-lg font-display border-2 overflow-hidden ${
                  isGrandSlam
                    ? 'bg-gradient-to-br from-amber-200 via-amber-400 to-yellow-600 text-slate-950 border-amber-100 trophy-sheen'
                    : grade === 'S'
                    ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 border-amber-100'
                    : grade === 'A'
                    ? 'bg-gradient-to-br from-emerald-400 to-emerald-600 text-white border-emerald-200'
                    : grade === 'F' || grade === 'D'
                    ? 'bg-gradient-to-br from-rose-500 to-rose-700 text-white border-rose-300'
                    : 'bg-white/20 text-white border-white/40 backdrop-blur-xs'
                }`}
              >
                <span className="text-[8px] sm:text-[9px] font-extrabold leading-none opacity-85">赛季评级</span>
                <span className="text-xl sm:text-2xl font-black leading-none mt-0.5">
                  {isEpicGlory && grade === 'S' ? 'S+' : grade}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Spotless Bright Editorial Content (100% unobstructed & readable) */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5 bg-[#F8F9F8]">
          {/* 4-Card Season Record Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 tabular-nums">
            <div className="bg-white rounded-2xl border border-slate-200/85 p-3 sm:p-3.5 shadow-2xs text-center">
              <div className="text-[11px] font-medium text-slate-500">最终排名</div>
              <div
                className={`text-xl sm:text-2xl font-black mt-1 font-display leading-none ${
                  isRelegated ? 'text-rose-600' : sum.rank === 1 ? 'text-amber-600' : 'text-slate-900'
                }`}
              >
                第 {sum.rank}
                <span className="text-xs font-semibold text-slate-400 ml-0.5">/{sum.total_teams}</span>
              </div>
              <div className="text-[10px] text-slate-400 mt-1">{LEAGUE_ZH[sum.old_league] || sum.old_league}</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/85 p-3 sm:p-3.5 shadow-2xs text-center">
              <div className="text-[11px] font-medium text-slate-500">赛季积分</div>
              <div className={`text-xl sm:text-2xl font-black mt-1 font-display leading-none ${isRelegated || isPoorSeason ? 'text-rose-600' : 'text-emerald-700'}`}>
                {sum.pts} 分
              </div>
              <div className="text-[10px] text-slate-500 mt-1 font-medium">
                {sum.w}胜 {sum.d}平 {sum.l}负
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden flex">
                <div className="bg-emerald-500 h-full" style={{ width: `${((sum.w || 0) / totalGames) * 100}%` }} />
                <div className="bg-amber-400 h-full" style={{ width: `${((sum.d || 0) / totalGames) * 100}%` }} />
                <div className="bg-rose-400 h-full" style={{ width: `${((sum.l || 0) / totalGames) * 100}%` }} />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/85 p-3 sm:p-3.5 shadow-2xs text-center">
              <div className="text-[11px] font-medium text-slate-500">进失球 / 净胜球</div>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 font-display leading-none">
                {sum.gf}:{sum.ga}
              </div>
              <div
                className={`text-[11px] font-bold mt-1 ${
                  sum.gf - sum.ga >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                净胜 {sum.gf - sum.ga >= 0 ? `+${sum.gf - sum.ga}` : sum.gf - sum.ga}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/85 p-3 sm:p-3.5 shadow-2xs text-center flex flex-col justify-center">
              <div className="text-[11px] font-medium text-slate-500">下赛季资格</div>
              <div
                className={`text-sm font-black mt-1.5 ${
                  isRelegated
                    ? 'text-rose-600'
                    : sum.promoted || sum.next_euro !== 'NONE'
                    ? 'text-emerald-700'
                    : 'text-slate-800'
                }`}
              >
                {isRelegated
                  ? `降入 ${LEAGUE_ZH[sum.new_league]}`
                  : sum.promoted
                  ? `升入 ${LEAGUE_ZH[sum.new_league]}`
                  : sum.next_euro !== 'NONE'
                  ? LEAGUE_ZH[sum.next_euro]
                  : LEAGUE_ZH[sum.new_league]}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">{fmtSeason(sum.new_season)}</div>
            </div>
          </div>

          {/* Prestige Trophy Gallery */}
          {trophiesList.length > 0 && (
            <div
              className={`rounded-2xl p-3.5 sm:p-4 space-y-2.5 border ${
                isGrandSlam
                  ? 'bg-gradient-to-br from-amber-50 via-yellow-50/90 to-amber-100/70 border-amber-300 shadow-xs'
                  : 'bg-gradient-to-r from-amber-50 via-yellow-50/80 to-amber-50 border-amber-200/90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-600" />
                  <span>{isGrandSlam ? '赛季大满贯荣誉陈列' : '本赛季荣誉锦标'}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/50 text-[10px] font-black text-amber-900">
                  共斩获 {trophiesList.length} 座冠军
                </span>
              </div>

              <div
                className={`grid gap-2 ${
                  trophiesList.length === 1
                    ? 'grid-cols-1'
                    : trophiesList.length === 3
                    ? 'grid-cols-1 sm:grid-cols-3'
                    : 'grid-cols-2'
                }`}
              >
                {trophiesList.map((t: any, idx: number) => (
                  <div
                    key={idx}
                    className={`relative overflow-hidden rounded-xl bg-white border border-amber-300/90 px-2.5 sm:px-3 py-2 sm:py-2.5 shadow-2xs flex items-center gap-2 sm:gap-2.5 ${
                      isGrandSlam ? 'trophy-sheen' : ''
                    }`}
                  >
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-gradient-to-br from-amber-300 via-amber-400 to-yellow-600 flex items-center justify-center shrink-0 shadow-xs">
                      <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[9px] font-bold text-amber-700/90 leading-none">
                        {getTrophyTierLabel(t)}
                      </div>
                      <div className="text-[11px] sm:text-xs font-black text-slate-900 leading-snug mt-0.5">
                        {formatTrophyDisplayName(t)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Squad Season Awards (2x2 Luminous Cards) */}
          {(sum.awards?.top_scorer || sum.awards?.top_assister || sum.awards?.mvp || sum.awards?.most_improved) && (
            <div className="space-y-2">
              <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-600" />
                <span>队内赛季最佳评选</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:gap-2.5 text-xs">
                {sum.awards?.top_scorer && (
                  <div className="bg-white border border-amber-200/80 rounded-2xl p-2.5 sm:p-3.5 shadow-2xs">
                    <div className="flex sm:hidden items-baseline justify-between gap-1">
                      <span className="text-[10px] font-bold text-amber-700">队内金靴</span>
                      <span className="font-black text-amber-600 text-base font-display leading-none tabular-nums">
                        {sum.awards.top_scorer.goals} 球
                      </span>
                    </div>
                    <div className="flex sm:hidden items-baseline justify-between gap-1 mt-1">
                      <span className="font-extrabold text-slate-900 text-[11px] truncate">{sum.awards.top_scorer.name}</span>
                      <span className="text-[9px] text-slate-400 shrink-0 tabular-nums">{sum.awards.top_scorer.assists}助</span>
                    </div>
                    <div className="hidden sm:flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                          <Target className="w-4 h-4 text-amber-600" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold text-amber-700">队内金靴</div>
                          <div className="font-extrabold text-slate-900 truncate mt-0.5">{sum.awards.top_scorer.name}</div>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-black text-amber-600 text-lg font-display leading-none">
                          {sum.awards.top_scorer.goals} 球
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{sum.awards.top_scorer.assists} 助攻</div>
                      </div>
                    </div>
                  </div>
                )}

                {sum.awards?.top_assister && (
                  <div className="bg-white border border-sky-200/80 rounded-2xl p-2.5 sm:p-3.5 shadow-2xs">
                    <div className="flex sm:hidden items-baseline justify-between gap-1">
                      <span className="text-[10px] font-bold text-sky-700">队内助攻王</span>
                      <span className="font-black text-sky-600 text-base font-display leading-none tabular-nums">
                        {sum.awards.top_assister.assists} 助
                      </span>
                    </div>
                    <div className="flex sm:hidden items-baseline justify-between gap-1 mt-1">
                      <span className="font-extrabold text-slate-900 text-[11px] truncate">{sum.awards.top_assister.name}</span>
                      <span className="text-[9px] text-slate-400 shrink-0 tabular-nums">{sum.awards.top_assister.goals}球</span>
                    </div>
                    <div className="hidden sm:flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                          <Sparkles className="w-4 h-4 text-sky-600" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold text-sky-700">队内助攻王</div>
                          <div className="font-extrabold text-slate-900 truncate mt-0.5">{sum.awards.top_assister.name}</div>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-black text-sky-600 text-lg font-display leading-none">
                          {sum.awards.top_assister.assists} 助
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{sum.awards.top_assister.goals} 进球</div>
                      </div>
                    </div>
                  </div>
                )}

                {sum.awards?.mvp && (
                  <div className="bg-white border border-emerald-200/80 rounded-2xl p-2.5 sm:p-3.5 shadow-2xs">
                    <div className="flex sm:hidden items-baseline justify-between gap-1">
                      <span className="text-[10px] font-bold text-emerald-700">赛季最佳 MVP</span>
                      <span className="font-black text-emerald-700 text-base font-display leading-none tabular-nums">
                        {sum.awards.mvp.avg_rating} 分
                      </span>
                    </div>
                    <div className="flex sm:hidden items-baseline justify-between gap-1 mt-1">
                      <span className="font-extrabold text-slate-900 text-[11px] truncate">{sum.awards.mvp.name}</span>
                      <span className="text-[9px] text-slate-400 shrink-0 tabular-nums">{sum.awards.mvp.apps}场</span>
                    </div>
                    <div className="hidden sm:flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                          <Star className="w-4 h-4 text-emerald-600" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold text-emerald-700">赛季最佳 MVP</div>
                          <div className="font-extrabold text-slate-900 truncate mt-0.5">{sum.awards.mvp.name}</div>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-black text-emerald-700 text-lg font-display leading-none">
                          {sum.awards.mvp.avg_rating} 分
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">出战 {sum.awards.mvp.apps} 场</div>
                      </div>
                    </div>
                  </div>
                )}

                {sum.awards?.most_improved && (
                  <div className="bg-white border border-teal-200/80 rounded-2xl p-2.5 sm:p-3.5 shadow-2xs">
                    <div className="flex sm:hidden items-baseline justify-between gap-1">
                      <span className="text-[10px] font-bold text-teal-700">最佳进步球员</span>
                      <span className="font-black text-teal-700 text-base font-display leading-none tabular-nums">
                        +{sum.awards.most_improved.delta}
                      </span>
                    </div>
                    <div className="flex sm:hidden items-baseline justify-between gap-1 mt-1">
                      <span className="font-extrabold text-slate-900 text-[11px] truncate">{sum.awards.most_improved.name}</span>
                      <span className="text-[9px] text-slate-400 shrink-0 tabular-nums">能力{sum.awards.most_improved.ovr}</span>
                    </div>
                    <div className="hidden sm:flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                          <Zap className="w-4 h-4 text-teal-600" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold text-teal-700">最佳进步球员</div>
                          <div className="font-extrabold text-slate-900 truncate mt-0.5">
                            {sum.awards.most_improved.name}{' '}
                            <span className="text-slate-400 font-normal">({sum.awards.most_improved.age}岁)</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-black text-teal-700 text-lg font-display leading-none">
                          +{sum.awards.most_improved.delta}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">现能力 {sum.awards.most_improved.ovr}</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* New Season Finance & Board Review Card */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-2xs text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <TrendingUp className={`w-4 h-4 ${isRelegated || isPoorSeason ? 'text-rose-600' : 'text-emerald-600'}`} />
                <span>{fmtSeason(sum.new_season)} 新赛季财政与声望展望</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[11px] tabular-nums text-slate-700 font-semibold">
                俱乐部声望 {fin.old_rep} →{' '}
                <strong className={repDelta >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                  {fin.new_rep} ({repDelta >= 0 ? `+${repDelta}` : repDelta})
                </strong>
              </span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500">新赛季初始转会预算</div>
                <div
                  className={`text-2xl font-black font-display mt-0.5 leading-none ${
                    isRelegated || isPoorSeason ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {fmtEur(fin.new_budget)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-slate-400">历史同年基准 {fmtEur(fin.hist_base_budget)}</div>
                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    budDiff >= 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {budDiff >= 0 ? `超历史基准 +${budDiff}%` : `低于历史基准 ${budDiff}%`}
                </span>
              </div>
            </div>

            {sum.board_review?.summary && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-[11px] leading-relaxed border ${
                  isRelegated || isPoorSeason
                    ? 'bg-rose-50/70 border-rose-200/80 text-rose-950'
                    : isGrandSlam
                    ? 'bg-amber-50/75 border-amber-200/90 text-amber-950'
                    : 'bg-emerald-50/50 border-emerald-100 text-slate-700'
                }`}
              >
                <span
                  className={`font-bold mr-1 ${
                    isRelegated || isPoorSeason
                      ? 'text-rose-800'
                      : isGrandSlam
                      ? 'text-amber-900'
                      : 'text-emerald-900'
                  }`}
                >
                  董事会评语：
                </span>
                {sum.board_review.summary}
              </div>
            )}
          </div>
        </div>

        {/* Clean Footer CTA */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-100 bg-white shrink-0">
          <button
            onClick={onClose}
            className={`w-full py-3 sm:py-3.5 rounded-xl font-extrabold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer text-white ${
              isRelegated
                ? 'bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-700 hover:to-red-800'
                : isPoorSeason
                ? 'bg-slate-800 hover:bg-slate-900'
                : isGlory
                ? clubTheme.ctaBg
                : 'bg-emerald-700 hover:bg-emerald-800'
            }`}
          >
            <span>
              {sum.board_review?.sacked
                ? '查看董事会最终决定'
                : isRelegated
                ? `卧薪尝胆 · 开启 ${fmtSeason(sum.new_season)} 新赛季`
                : isUclUpset
                ? `黑马封神 · 开启 ${fmtSeason(sum.new_season)} 欧冠卫冕之旅`
                : isGrandSlam
                ? `加冕王朝 · 开启 ${fmtSeason(sum.new_season)} 卫冕征程`
                : `开启 ${fmtSeason(sum.new_season)} 新赛季`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
