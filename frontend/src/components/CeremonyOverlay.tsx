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
  badgeText: string;
  glowRgb: string;
}

function getClubVisualTheme(clubId?: number, clubName?: string): ClubVisualTheme {
  const name = clubName || '';
  // Liverpool
  if (clubId === 31 || name.includes('利物浦')) {
    return {
      heroBg: 'linear-gradient(135deg, #4A0710 0%, #8E1123 48%, #2A060B 100%)',
      accentStrip: 'from-amber-300 via-yellow-400 to-red-500',
      ctaBg: 'bg-gradient-to-r from-[#A61428] via-[#C8102E] to-amber-600 hover:from-[#8C1021] hover:to-amber-700',
      fireworkColors: ['#FDE047', '#F59E0B', '#FFFFFF', '#EF4444', '#FB7185', '#FEF08A'],
      ribbonColors: ['#F59E0B', '#FDE68A', '#DC2626', '#FFFFFF', '#FBBF24'],
      badgeText: 'text-amber-200',
      glowRgb: '220, 38, 38',
    };
  }
  // Real Madrid
  if (clubId === 418 || name.includes('皇马') || name.includes('皇家马德里')) {
    return {
      heroBg: 'linear-gradient(135deg, #091538 0%, #152D6B 48%, #0A1024 100%)',
      accentStrip: 'from-amber-200 via-yellow-400 to-sky-400',
      ctaBg: 'bg-gradient-to-r from-[#162D6B] via-[#1E3A8A] to-amber-600 hover:from-[#0F2152] hover:to-amber-700',
      fireworkColors: ['#FEF08A', '#F59E0B', '#FFFFFF', '#93C5FD', '#3B82F6', '#FDE047'],
      ribbonColors: ['#F59E0B', '#FEF9C3', '#FFFFFF', '#60A5FA', '#D97706'],
      badgeText: 'text-amber-200',
      glowRgb: '245, 158, 11',
    };
  }
  // Manchester United
  if (clubId === 985 || name.includes('曼联')) {
    return {
      heroBg: 'linear-gradient(135deg, #520A12 0%, #99131F 50%, #18090B 100%)',
      accentStrip: 'from-amber-300 via-yellow-400 to-red-600',
      ctaBg: 'bg-gradient-to-r from-[#B91C1C] via-[#DC2626] to-amber-600 hover:from-[#991B1B] hover:to-amber-700',
      fireworkColors: ['#FDE047', '#F59E0B', '#EF4444', '#FFFFFF', '#FBBF24'],
      ribbonColors: ['#F59E0B', '#FDE68A', '#DC2626', '#FFFFFF', '#111827'],
      badgeText: 'text-amber-200',
      glowRgb: '239, 68, 68',
    };
  }
  // Manchester City
  if (clubId === 281 || name.includes('曼城')) {
    return {
      heroBg: 'linear-gradient(135deg, #0A2540 0%, #0E568A 50%, #081C30 100%)',
      accentStrip: 'from-sky-300 via-amber-300 to-sky-500',
      ctaBg: 'bg-gradient-to-r from-sky-600 via-sky-700 to-amber-600 hover:from-sky-700 hover:to-amber-700',
      fireworkColors: ['#7DD3FC', '#38BDF8', '#FDE047', '#FFFFFF', '#F59E0B'],
      ribbonColors: ['#38BDF8', '#BAE6FD', '#F59E0B', '#FFFFFF'],
      badgeText: 'text-sky-200',
      glowRgb: '56, 189, 248',
    };
  }
  // Barcelona
  if (clubId === 131 || name.includes('巴塞罗那') || name.includes('巴萨')) {
    return {
      heroBg: 'linear-gradient(135deg, #101C4D 0%, #6D1234 52%, #0C1436 100%)',
      accentStrip: 'from-blue-400 via-amber-300 to-rose-500',
      ctaBg: 'bg-gradient-to-r from-blue-800 via-rose-700 to-amber-600 hover:from-blue-900 hover:to-amber-700',
      fireworkColors: ['#FDE047', '#3B82F6', '#E11D48', '#FFFFFF', '#F59E0B'],
      ribbonColors: ['#2563EB', '#E11D48', '#FBBF24', '#FFFFFF'],
      badgeText: 'text-amber-200',
      glowRgb: '225, 29, 72',
    };
  }
  // Bayern / Arsenal / AC Milan
  if (clubId === 27 || clubId === 11 || clubId === 5 || name.includes('拜仁') || name.includes('阿森纳') || name.includes('AC米兰')) {
    return {
      heroBg: 'linear-gradient(135deg, #4C0A15 0%, #8E1626 50%, #1C0A0E 100%)',
      accentStrip: 'from-amber-300 via-yellow-400 to-rose-500',
      ctaBg: 'bg-gradient-to-r from-rose-700 via-red-700 to-amber-600 hover:from-rose-800 hover:to-amber-700',
      fireworkColors: ['#FDE047', '#F59E0B', '#EF4444', '#FFFFFF', '#FBBF24'],
      ribbonColors: ['#DC2626', '#F59E0B', '#FFFFFF', '#FDE68A'],
      badgeText: 'text-amber-200',
      glowRgb: '239, 68, 68',
    };
  }
  // Inter / Chelsea / PSG
  if (clubId === 46 || clubId === 631 || clubId === 583 || name.includes('国际米兰') || name.includes('切尔西') || name.includes('巴黎')) {
    return {
      heroBg: 'linear-gradient(135deg, #081A42 0%, #123678 50%, #09132B 100%)',
      accentStrip: 'from-amber-300 via-sky-300 to-blue-500',
      ctaBg: 'bg-gradient-to-r from-blue-700 via-indigo-700 to-amber-600 hover:from-blue-800 hover:to-amber-700',
      fireworkColors: ['#FDE047', '#60A5FA', '#FFFFFF', '#F59E0B', '#38BDF8'],
      ribbonColors: ['#2563EB', '#F59E0B', '#FFFFFF', '#93C5FD'],
      badgeText: 'text-amber-200',
      glowRgb: '59, 130, 246',
    };
  }
  // Default Championship Emerald & Gold
  return {
    heroBg: 'linear-gradient(135deg, #063B2C 0%, #0B5D45 50%, #072A22 100%)',
    accentStrip: 'from-amber-300 via-yellow-400 to-emerald-400',
    ctaBg: 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700',
    fireworkColors: ['#FDE047', '#F59E0B', '#34D399', '#FFFFFF', '#FBBF24'],
    ribbonColors: ['#F59E0B', '#FDE68A', '#10B981', '#FFFFFF', '#D97706'],
    badgeText: 'text-amber-200',
    glowRgb: '245, 158, 11',
  };
}

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `${r}, ${g}, ${b}`;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Array<{ x: number; y: number }>;
  color: string;
  rgb: string;
  alpha: number;
  decay: number;
  size: number;
  gravity: number;
  drag: number;
  twinkle: boolean;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  rgb: string;
  trail: Array<{ x: number; y: number }>;
  style: 'chrysanthemum' | 'ring' | 'willow';
}

interface FlashHalo {
  x: number;
  y: number;
  r: number;
  maxR: number;
  rgb: string;
  alpha: number;
}

interface LightningBolt {
  segments: Array<{ x1: number; y1: number; x2: number; y2: number; width: number }>;
  alpha: number;
  flashAlpha: number;
}

const ParticleCanvas: React.FC<{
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
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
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

    const fwPalette = fireworkColors && fireworkColors.length
      ? fireworkColors
      : ['#FDE047', '#F59E0B', '#34D399', '#FFFFFF', '#FBBF24'];
    const confPalette = ribbonColors && ribbonColors.length
      ? ribbonColors
      : ['#F59E0B', '#FBBF24', '#FDE68A', '#FFFFFF', '#10B981'];

    if (mode === 'grandslam' || mode === 'fireworks') {
      const isGrand = mode === 'grandslam';
      const rockets: Rocket[] = [];
      const sparks: Spark[] = [];
      const halos: FlashHalo[] = [];

      const pickSkyTarget = (slotIndex?: number) => {
        const isDesktop = viewW >= 820;
        if (isDesktop) {
          // Frame the center card cleanly: bursts in left/right wings + upper crown sky
          const zones = [
            { xMin: 0.06, xMax: 0.24, yMin: 0.12, yMax: 0.42 },
            { xMin: 0.76, xMax: 0.94, yMin: 0.12, yMax: 0.42 },
            { xMin: 0.08, xMax: 0.23, yMin: 0.45, yMax: 0.68 },
            { xMin: 0.77, xMax: 0.92, yMin: 0.45, yMax: 0.68 },
            { xMin: 0.26, xMax: 0.74, yMin: 0.05, yMax: 0.16 },
          ];
          const z = zones[slotIndex !== undefined ? slotIndex % zones.length : Math.floor(Math.random() * zones.length)];
          return {
            x: viewW * (z.xMin + Math.random() * (z.xMax - z.xMin)),
            y: viewH * (z.yMin + Math.random() * (z.yMax - z.yMin)),
          };
        }
        // Mobile: bursts in top sky band + upper edges so they crown the ceremony card
        const mZones = [
          { xMin: 0.08, xMax: 0.35, yMin: 0.04, yMax: 0.18 },
          { xMin: 0.65, xMax: 0.92, yMin: 0.04, yMax: 0.18 },
          { xMin: 0.32, xMax: 0.68, yMin: 0.03, yMax: 0.12 },
          { xMin: 0.05, xMax: 0.22, yMin: 0.78, yMax: 0.93 },
          { xMin: 0.78, xMax: 0.95, yMin: 0.78, yMax: 0.93 },
        ];
        const z = mZones[slotIndex !== undefined ? slotIndex % mZones.length : Math.floor(Math.random() * mZones.length)];
        return {
          x: viewW * (z.xMin + Math.random() * (z.xMax - z.xMin)),
          y: viewH * (z.yMin + Math.random() * (z.yMax - z.yMin)),
        };
      };

      const detonate = (
        x: number,
        y: number,
        primaryColor: string,
        style: 'chrysanthemum' | 'ring' | 'willow',
        preAdvanceSteps = 0
      ) => {
        const primaryRgb = hexToRgb(primaryColor);
        const secondaryColor = fwPalette[Math.floor(Math.random() * fwPalette.length)];
        const secondaryRgb = hexToRgb(secondaryColor);

        halos.push({
          x,
          y,
          r: 8,
          maxR: isGrand ? 95 : 74,
          rgb: primaryRgb,
          alpha: isGrand ? 0.52 : 0.42,
        });

        const count = style === 'willow' ? (isGrand ? 64 : 46) : style === 'ring' ? (isGrand ? 76 : 56) : (isGrand ? 84 : 60);
        for (let i = 0; i < count; i++) {
          const angle = style === 'ring'
            ? (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.08
            : Math.random() * Math.PI * 2;
          const isInnerRing = style === 'ring' && i % 2 === 1;
          const baseSpeed = style === 'ring'
            ? (isInnerRing ? 2.1 + Math.random() * 0.5 : 4.2 + Math.random() * 0.9)
            : style === 'willow'
            ? 1.5 + Math.random() * 3.8
            : 1.4 + Math.random() * (isGrand ? 5.2 : 4.2);

          const useSecondary = isInnerRing || (style === 'chrysanthemum' && i % 3 === 0);
          const col = useSecondary ? secondaryColor : primaryColor;
          const rgb = useSecondary ? secondaryRgb : primaryRgb;

          const s: Spark = {
            x,
            y,
            vx: Math.cos(angle) * baseSpeed,
            vy: Math.sin(angle) * baseSpeed,
            trail: [{ x, y }],
            color: col,
            rgb,
            alpha: 1,
            decay: style === 'willow' ? 0.0085 + Math.random() * 0.005 : 0.011 + Math.random() * 0.007,
            size: style === 'willow' ? 2.0 + Math.random() * 1.4 : 1.8 + Math.random() * 1.8,
            gravity: style === 'willow' ? 0.055 : 0.036,
            drag: style === 'willow' ? 0.978 : 0.968,
            twinkle: Math.random() < 0.45,
          };

          for (let step = 0; step < preAdvanceSteps; step++) {
            s.trail.push({ x: s.x, y: s.y });
            if (s.trail.length > 7) s.trail.shift();
            s.vx *= s.drag;
            s.vy = s.vy * s.drag + s.gravity;
            s.x += s.vx;
            s.y += s.vy;
            s.alpha -= s.decay * 0.7;
          }
          if (s.alpha > 0.12) sparks.push(s);
        }
      };

      const launchRocket = (slotIndex?: number) => {
        const tgt = pickSkyTarget(slotIndex);
        const startX = tgt.x + (Math.random() - 0.5) * 90;
        const color = fwPalette[Math.floor(Math.random() * fwPalette.length)];
        const styles: Array<'chrysanthemum' | 'ring' | 'willow'> = ['chrysanthemum', 'ring', 'willow'];
        rockets.push({
          x: startX,
          y: viewH + 12,
          vx: (tgt.x - startX) / 42,
          vy: -(viewH - tgt.y) / 36 - 1.2,
          targetY: tgt.y,
          color,
          rgb: hexToRgb(color),
          trail: [{ x: startX, y: viewH + 12 }],
          style: styles[Math.floor(Math.random() * styles.length)],
        });
      };

      // Pre-seed dramatic opening salvo so fireworks are blooming immediately
      const openingSlots = isGrand ? [0, 1, 2, 3, 4] : [0, 1, 4];
      openingSlots.forEach((slot, idx) => {
        const pt = pickSkyTarget(slot);
        const col = fwPalette[idx % fwPalette.length];
        const styles: Array<'chrysanthemum' | 'ring' | 'willow'> = ['ring', 'chrysanthemum', 'willow'];
        detonate(pt.x, pt.y, col, styles[idx % styles.length], 10 + (idx % 3) * 8);
      });
      launchRocket(0);
      launchRocket(1);

      // Metallic foil confetti ribbons + subtle golden starlight bokeh
      const ribbonCount = isGrand ? 95 : 70;
      const ribbons = Array.from({ length: ribbonCount }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        w: 5 + Math.random() * 7,
        h: 3 + Math.random() * 4.5,
        vy: 1.05 + Math.random() * 2.1,
        vx: (Math.random() - 0.5) * 1.1,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.11,
        color: confPalette[Math.floor(Math.random() * confPalette.length)],
        wobble: Math.random() * Math.PI * 2,
        alpha: 0.55 + Math.random() * 0.38,
      }));

      const bokeh = Array.from({ length: isGrand ? 36 : 20 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: 1.2 + Math.random() * 2.4,
        vy: -0.25 - Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        rgb: hexToRgb(fwPalette[Math.floor(Math.random() * fwPalette.length)]),
      }));

      let frame = 0;
      const launchEvery = isGrand ? 28 : 44;

      const draw = () => {
        frame++;
        ctx.clearRect(0, 0, viewW, viewH);

        if (frame % launchEvery === 0) {
          launchRocket();
          if (isGrand && Math.random() < 0.45) launchRocket();
        }

        // 1. Floating warm bokeh starlight
        for (const b of bokeh) {
          b.y += b.vy;
          b.phase += 0.05;
          if (b.y < -10) {
            b.y = viewH + 10;
            b.x = Math.random() * viewW;
          }
          const a = 0.22 + 0.32 * (0.5 + 0.5 * Math.sin(b.phase));
          ctx.fillStyle = `rgba(${b.rgb}, ${a})`;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // 2. Foil confetti ribbons
        for (const p of ribbons) {
          p.wobble += 0.045;
          p.x += p.vx + Math.sin(p.wobble) * 0.55;
          p.y += p.vy;
          p.rot += p.vrot;
          if (p.y > viewH + 18) {
            p.y = -18;
            p.x = Math.random() * viewW;
          }
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(Math.cos(p.wobble * 1.4), 1);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = p.alpha;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }

        // 3. Additive luminous fireworks layer
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Rockets
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.trail.push({ x: r.x, y: r.y });
          if (r.trail.length > 10) r.trail.shift();
          r.x += r.vx;
          r.y += r.vy;
          r.vy += 0.14;

          for (let t = 1; t < r.trail.length; t++) {
            const frac = t / r.trail.length;
            ctx.strokeStyle = `rgba(${r.rgb}, ${frac * 0.8})`;
            ctx.lineWidth = 1.2 + frac * 1.8;
            ctx.beginPath();
            ctx.moveTo(r.trail[t - 1].x, r.trail[t - 1].y);
            ctx.lineTo(r.trail[t].x, r.trail[t].y);
            ctx.stroke();
          }

          ctx.fillStyle = `rgba(255, 255, 255, 0.95)`;
          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.5, 0, Math.PI * 2);
          ctx.fill();

          if (r.y <= r.targetY || r.vy >= -0.6) {
            detonate(r.x, r.y, r.color, r.style, 0);
            rockets.splice(i, 1);
          }
        }

        // Burst Flash Halos
        for (let i = halos.length - 1; i >= 0; i--) {
          const h = halos[i];
          h.r += (h.maxR - h.r) * 0.16;
          h.alpha *= 0.89;
          const grad = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r);
          grad.addColorStop(0, `rgba(255, 255, 255, ${h.alpha * 0.9})`);
          grad.addColorStop(0.35, `rgba(${h.rgb}, ${h.alpha * 0.65})`);
          grad.addColorStop(1, `rgba(${h.rgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
          ctx.fill();
          if (h.alpha < 0.015) halos.splice(i, 1);
        }

        // Firework Sparks with Luminous Trails
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 7) s.trail.shift();
          s.vx *= s.drag;
          s.vy = s.vy * s.drag + s.gravity;
          s.x += s.vx;
          s.y += s.vy;
          s.alpha -= s.decay;

          if (s.alpha <= 0.02) {
            sparks.splice(i, 1);
            continue;
          }

          const twinkleFactor = s.twinkle && frame % 4 < 2 ? 0.55 : 1;
          const a = Math.max(0, Math.min(1, s.alpha * twinkleFactor));

          if (s.trail.length > 1) {
            ctx.strokeStyle = `rgba(${s.rgb}, ${a * 0.72})`;
            ctx.lineWidth = Math.max(0.8, s.size * 0.78);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(s.trail[0].x, s.trail[0].y);
            for (let t = 1; t < s.trail.length; t++) {
              ctx.lineTo(s.trail[t].x, s.trail[t].y);
            }
            ctx.stroke();
          }

          ctx.fillStyle = `rgba(255, 255, 255, ${a * 0.95})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'storm') {
      // Dramatic Stadium Thunderstorm: 3-layer slanted rain, bottom splash ripples, drifting dark mist, & atmospheric sky lightning
      const drops = Array.from({ length: 185 }, (_, idx) => {
        const layer = idx < 70 ? 0 : idx < 140 ? 1 : 2;
        return {
          x: Math.random() * (viewW + 180),
          y: Math.random() * viewH,
          len: layer === 0 ? 12 + Math.random() * 10 : layer === 1 ? 20 + Math.random() * 16 : 32 + Math.random() * 22,
          vy: layer === 0 ? 8 + Math.random() * 4 : layer === 1 ? 13 + Math.random() * 5 : 18 + Math.random() * 7,
          vx: layer === 0 ? -1.4 : layer === 1 ? -2.4 : -3.5,
          alpha: layer === 0 ? 0.14 : layer === 1 ? 0.25 : 0.38,
          width: layer === 0 ? 0.8 : layer === 1 ? 1.15 : 1.6,
        };
      });

      const splashes: Array<{ x: number; y: number; r: number; maxR: number; alpha: number }> = [];
      const mistClouds = Array.from({ length: 5 }, (_, i) => ({
        x: (viewW / 4) * i,
        y: viewH * (0.12 + (i % 3) * 0.28),
        r: 180 + Math.random() * 140,
        vx: 0.22 + Math.random() * 0.25,
        alpha: 0.06 + Math.random() * 0.05,
      }));

      let activeBolt: LightningBolt | null = null;
      const createBolt = (side: 'left' | 'right'): LightningBolt => {
        const startX = side === 'left' ? viewW * (0.07 + Math.random() * 0.16) : viewW * (0.77 + Math.random() * 0.16);
        let cx = startX;
        let cy = 0;
        const segments: LightningBolt['segments'] = [];
        const steps = 10;
        for (let s = 0; s < steps; s++) {
          const nx = cx + (Math.random() - 0.5) * 44;
          const ny = cy + (viewH * 0.55) / steps + Math.random() * 14;
          segments.push({ x1: cx, y1: cy, x2: nx, y2: ny, width: Math.max(1, 3.2 - s * 0.22) });
          if (s >= 2 && s <= 6 && Math.random() < 0.5) {
            const bx = nx + (Math.random() > 0.5 ? 1 : -1) * (24 + Math.random() * 34);
            const by = ny + 26 + Math.random() * 38;
            segments.push({ x1: nx, y1: ny, x2: bx, y2: by, width: 1.1 });
          }
          cx = nx;
          cy = ny;
        }
        return { segments, alpha: 0.92, flashAlpha: 0.18 };
      };

      // Pre-seed a visible distant storm bolt briefly & rain splashes
      activeBolt = createBolt('left');
      for (let i = 0; i < 14; i++) {
        splashes.push({
          x: Math.random() * viewW,
          y: viewH - 8 - Math.random() * 24,
          r: 3 + Math.random() * 12,
          maxR: 16 + Math.random() * 14,
          alpha: 0.28 + Math.random() * 0.2,
        });
      }

      let frame = 0;
      const draw = () => {
        frame++;
        ctx.clearRect(0, 0, viewW, viewH);

        // Trigger periodic atmospheric lightning
        if (!activeBolt && frame % 165 === 40) {
          activeBolt = createBolt(Math.random() > 0.5 ? 'left' : 'right');
        }

        // Drifting brooding storm mist
        for (const c of mistClouds) {
          c.x += c.vx;
          if (c.x - c.r > viewW) c.x = -c.r;
          const g = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, c.r);
          g.addColorStop(0, `rgba(148, 163, 184, ${c.alpha})`);
          g.addColorStop(1, 'rgba(15, 23, 42, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Lightning bolt + subtle sheet illumination
        if (activeBolt) {
          if (activeBolt.flashAlpha > 0.005) {
            ctx.fillStyle = `rgba(203, 213, 225, ${activeBolt.flashAlpha})`;
            ctx.fillRect(0, 0, viewW, viewH);
            activeBolt.flashAlpha *= 0.86;
          }
          ctx.save();
          ctx.shadowColor = 'rgba(191, 219, 254, 0.9)';
          ctx.shadowBlur = 16;
          ctx.lineCap = 'round';
          for (const seg of activeBolt.segments) {
            ctx.strokeStyle = `rgba(226, 232, 240, ${activeBolt.alpha})`;
            ctx.lineWidth = seg.width;
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();
          }
          ctx.restore();
          activeBolt.alpha *= 0.9;
          if (activeBolt.alpha < 0.04) activeBolt = null;
        }

        // Heavy slanted rain
        for (const d of drops) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > viewH + 10) {
            if (Math.random() < 0.25 && splashes.length < 28) {
              splashes.push({
                x: d.x,
                y: viewH - 6 - Math.random() * 20,
                r: 2,
                maxR: 14 + Math.random() * 14,
                alpha: 0.36,
              });
            }
            d.y = -30;
            d.x = Math.random() * (viewW + 180);
          }
          ctx.strokeStyle = `rgba(203, 213, 225, ${d.alpha})`;
          ctx.lineWidth = d.width;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.vx * 1.35, d.y + d.len);
          ctx.stroke();
        }

        // Rain splash ripples at bottom
        for (let i = splashes.length - 1; i >= 0; i--) {
          const sp = splashes[i];
          sp.r += 0.8;
          sp.alpha *= 0.93;
          ctx.strokeStyle = `rgba(203, 213, 225, ${sp.alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.32, 0, 0, Math.PI * 2);
          ctx.stroke();
          if (sp.r >= sp.maxR || sp.alpha < 0.02) splashes.splice(i, 1);
        }

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'dusk') {
      // Disappointing / Poor season: Overcast drizzle + drifting twilight ash & ember leaves
      const drizzle = Array.from({ length: 85 }, () => ({
        x: Math.random() * (viewW + 100),
        y: Math.random() * viewH,
        len: 10 + Math.random() * 14,
        vy: 6.5 + Math.random() * 4.5,
        vx: -1.1,
        alpha: 0.12 + Math.random() * 0.18,
      }));
      const embers = Array.from({ length: 42 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: 1.8 + Math.random() * 2.8,
        vy: 0.55 + Math.random() * 0.85,
        vx: -0.45 + (Math.random() - 0.5) * 0.5,
        wobble: Math.random() * Math.PI * 2,
        color: Math.random() > 0.4 ? '251, 146, 60' : '148, 163, 184',
        alpha: 0.25 + Math.random() * 0.35,
      }));

      const draw = () => {
        ctx.clearRect(0, 0, viewW, viewH);
        ctx.lineWidth = 1;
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
          e.x += e.vx + Math.sin(e.wobble) * 0.45;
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
      // Stadium floodlight motes for steady seasons
      const motes = Array.from({ length: 50 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: 1.5 + Math.random() * 2.5,
        vy: -0.35 - Math.random() * 0.45,
        alpha: 0.18 + Math.random() * 0.35,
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
  // 1. Mid-Season / Final Single Trophy Celebration (Upgraded with Real Fireworks!)
  if (ceremony.type === 'trophy') {
    const t = ceremony.data;
    const theme = getClubVisualTheme(t.club_id, t.club_name);
    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 overflow-y-auto"
        style={{ background: 'radial-gradient(circle at 50% 35%, rgba(15,23,42,0.72), rgba(2,6,23,0.92))' }}
      >
        <ParticleCanvas mode="fireworks" fireworkColors={theme.fireworkColors} ribbonColors={theme.ribbonColors} />
        <div className="relative z-10 max-w-lg w-full rounded-3xl overflow-hidden border border-amber-300/85 bg-white text-slate-900 shadow-[0_24px_80px_rgba(0,0,0,0.52)] ceremony-pop">
          <div className={`h-1.5 w-full bg-gradient-to-r ${theme.accentStrip}`} />
          <div className="relative px-6 pt-8 pb-7 text-center bg-gradient-to-b from-amber-50 via-amber-50/40 to-white border-b border-amber-100 overflow-hidden">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-100/90 border border-amber-300/80 text-amber-900 text-[11px] font-extrabold tracking-wider uppercase mb-5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>CHAMPIONS · 冠军加冕</span>
            </div>

            <div className="relative mx-auto w-24 h-24 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 p-[3px] crest-halo-gold mb-4">
              <div className="w-full h-full rounded-full bg-white flex items-center justify-center">
                <Trophy className="w-11 h-11 text-amber-500" />
              </div>
            </div>

            <div className="text-xs text-slate-500 font-semibold tracking-wide">
              {fmtSeason(t.season)} 赛季 · {t.date}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 mt-1 font-display">
              {formatTrophyDisplayName(t)}
            </h2>
            <div className="mt-2.5 inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-amber-200 shadow-2xs">
              {t.club_logo && <img src={t.club_logo} alt="" className="w-6 h-6 object-contain" />}
              <span className="text-base font-extrabold text-amber-800">{t.club_name}</span>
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

  // 2. Sacked Press Release Card (Dramatic Thunderstorm + Breaking News)
  if (ceremony.type === 'sacked') {
    const s = ceremony.data;
    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 overflow-y-auto"
        style={{ background: 'radial-gradient(circle at 50% 25%, rgba(30,15,24,0.78), rgba(2,6,23,0.95))' }}
      >
        <ParticleCanvas mode="storm" />
        <div className="relative z-10 max-w-lg w-full rounded-3xl overflow-hidden border border-rose-400/50 bg-white text-slate-900 shadow-[0_28px_90px_rgba(0,0,0,0.62)] ceremony-storm">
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

  // 3. Grand End-of-Season Editorial Summary Report (Broadcast Gala Grade)
  const sum = ceremony.data;
  const trophiesList: any[] = Array.isArray(sum.trophies) ? sum.trophies : [];
  const wonUCL = trophiesList.some((t) => t?.comp === 'UCL') || (sum.finance?.e_comp === 'UCL' && sum.finance?.e_stage === 'WINNER');
  const wonTopLeague = Boolean(sum.won_top_league ?? (sum.won_league && ['GB1', 'ES1', 'IT1', 'L1', 'FR1'].includes(sum.old_league)));
  const wonDivisionTitle = Boolean(sum.won_division_title ?? (sum.rank === 1 && !wonTopLeague));
  const isGrandSlam = (wonTopLeague && wonUCL) || (trophiesList.length >= 3 && (wonTopLeague || wonUCL));
  const isGlory = isGrandSlam || Boolean(sum.won_league) || wonDivisionTitle || Boolean(sum.promoted) || trophiesList.length > 0;
  const isRelegated = Boolean(sum.relegated);
  const grade = sum.board_review?.grade;
  const isPoorSeason = !isRelegated && !isGlory && (grade === 'D' || grade === 'F' || Boolean(sum.board_review?.sacked));

  const particleMode: EffectMode = isRelegated
    ? 'storm'
    : isGrandSlam
    ? 'grandslam'
    : isGlory
    ? 'fireworks'
    : isPoorSeason
    ? 'dusk'
    : 'stadium';

  const clubTheme = getClubVisualTheme(sum.club_id, sum.club_name);
  const fin = sum.finance || {};
  const budDiff =
    fin.hist_base_budget > 0
      ? Math.round(((fin.new_budget - fin.hist_base_budget) / fin.hist_base_budget) * 100)
      : 0;
  const repDelta = (fin.new_rep || 75) - (fin.old_rep || 75);
  const totalGames = Math.max(1, (sum.w || 0) + (sum.d || 0) + (sum.l || 0));

  const oldLgShort = (LEAGUE_ZH[sum.old_league] || sum.old_league || '').replace(/联赛$/, '');
  const newLgShort = (LEAGUE_ZH[sum.new_league] || sum.new_league || '').replace(/联赛$/, '');

  const backdropStyle = isRelegated
    ? 'radial-gradient(circle at 50% 28%, rgba(42,14,22,0.8), rgba(2,6,23,0.95))'
    : isGrandSlam
    ? `radial-gradient(circle at 50% 22%, rgba(${clubTheme.glowRgb}, 0.28), rgba(6,10,22,0.92) 68%)`
    : isGlory
    ? 'radial-gradient(circle at 50% 25%, rgba(15,23,42,0.72), rgba(2,6,23,0.9))'
    : isPoorSeason
    ? 'radial-gradient(circle at 50% 28%, rgba(30,41,59,0.82), rgba(15,23,42,0.94))'
    : 'radial-gradient(circle at 50% 35%, rgba(15,23,42,0.62), rgba(15,23,42,0.82))';

  const heroStyle: React.CSSProperties = isRelegated
    ? { background: 'linear-gradient(135deg, #5C0B1B 0%, #881337 46%, #0F172A 100%)' }
    : isPoorSeason
    ? { background: 'linear-gradient(135deg, #1E293B 0%, #3F242B 52%, #0F172A 100%)' }
    : isGlory
    ? { background: clubTheme.heroBg }
    : { background: 'linear-gradient(135deg, #064E3B 0%, #0F766E 50%, #0F172A 100%)' };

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

  const cardOuterClass = isGrandSlam
    ? 'border-amber-300/90 shadow-[0_0_95px_rgba(245,158,11,0.34),0_28px_80px_rgba(0,0,0,0.6)]'
    : isRelegated
    ? 'border-rose-400/55 shadow-[0_0_80px_rgba(225,29,72,0.25),0_28px_80px_rgba(0,0,0,0.62)]'
    : isGlory
    ? 'border-amber-200/85 shadow-[0_0_70px_rgba(245,158,11,0.2),0_28px_80px_rgba(0,0,0,0.52)]'
    : 'border-slate-200/90 shadow-[0_28px_80px_rgba(15,23,42,0.4)]';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto"
      style={{ background: backdropStyle }}
    >
      <ParticleCanvas
        mode={particleMode}
        fireworkColors={clubTheme.fireworkColors}
        ribbonColors={clubTheme.ribbonColors}
      />

      <div
        className={`relative z-10 max-w-2xl w-full max-h-[94vh] rounded-[26px] sm:rounded-3xl overflow-hidden border bg-white text-slate-900 flex flex-col ${cardOuterClass} ${
          isRelegated || isPoorSeason ? 'ceremony-storm' : 'ceremony-pop'
        }`}
      >
        {/* Top Metallic Prestige Ribbon */}
        <div className={`h-2 w-full bg-gradient-to-r ${topAccentStrip} shrink-0`} />

        {/* Broadcast Gala Stadium Hero Banner */}
        <div
          className="relative px-4 sm:px-7 py-5 sm:py-6 text-white shrink-0 overflow-hidden"
          style={heroStyle}
        >
          {/* Rotating Championship Spotlight Rays for Glory / Grand Slam */}
          {isGlory && (
            <div
              className="pointer-events-none absolute left-1/2 top-1/2 w-[560px] h-[560px] opacity-20 ceremony-spotlight"
              style={{
                background:
                  'conic-gradient(from 0deg, transparent 0deg, rgba(253,224,71,0.55) 18deg, transparent 42deg, transparent 90deg, rgba(255,255,255,0.4) 110deg, transparent 138deg, transparent 180deg, rgba(253,224,71,0.55) 205deg, transparent 235deg, transparent 270deg, rgba(255,255,255,0.35) 295deg, transparent 325deg)',
              }}
            />
          )}
          {/* Warm ambient corner glows */}
          <div className="pointer-events-none absolute -right-12 -top-14 w-56 h-56 rounded-full bg-amber-300/15 blur-2xl" />
          <div className="pointer-events-none absolute -left-12 -bottom-16 w-52 h-52 rounded-full bg-white/10 blur-2xl" />

          <div className="relative flex items-start sm:items-center justify-between gap-3 sm:gap-4">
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
                {isGrandSlam && (
                  <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 flex items-center justify-center shadow-md border border-white">
                    <Crown className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/28 border border-white/15 backdrop-blur-xs text-[10px] sm:text-[11px] font-extrabold tracking-wider text-amber-200 mb-1.5 max-w-full">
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
                <div className="text-[11px] sm:text-xs font-bold text-white/80 tracking-wide">
                  {fmtSeason(sum.season)} 赛季 · {sum.club_name} · {LEAGUE_ZH[sum.old_league] || sum.old_league}
                </div>
                <h2 className="text-lg sm:text-[26px] font-black text-white leading-tight font-display mt-0.5 tracking-tight drop-shadow-xs">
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
                  {isGrandSlam && grade === 'S' ? 'S+' : grade}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Bright Editorial Scrollable Content */}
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
