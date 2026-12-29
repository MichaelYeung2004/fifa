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
      fireworkColors: ['#E11D48', '#2563EB', '#F59E0B', '#FB7185', '#38BDF8', '#FACC15'],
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
      fireworkColors: ['#2563EB', '#F59E0B', '#F43F5E', '#38BDF8', '#FACC15', '#818CF8'],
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
      fireworkColors: ['#DC2626', '#2563EB', '#F59E0B', '#FB7185', '#FACC15', '#38BDF8'],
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
      fireworkColors: ['#DC2626', '#2563EB', '#F59E0B', '#FB7185', '#FACC15', '#38BDF8'],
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

interface MegaFilament {
  ox: number;
  oy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Array<{ x: number; y: number }>;
  color: string;
  rgb: string;
  tipRgb: string;
  alpha: number;
  decay: number;
  width: number;
  gravity: number;
  drag: number;
  twinkle: boolean;
}

interface LaunchStem {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  rgb: string;
  alpha: number;
}

interface FlashHalo {
  x: number;
  y: number;
  r: number;
  maxR: number;
  rgb: string;
  alpha: number;
}

interface SerpentineStreamer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  points: Array<{ x: number; y: number }>;
  maxLen: number;
  color: string;
  highlight: string;
  width: number;
  waveFreq: number;
  waveAmp: number;
  phase: number;
  alpha: number;
  decay: number;
}

interface PopperStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  color: string;
  shape: 'star' | 'hex' | 'rect';
  alpha: number;
  decay: number;
  wobble: number;
}

interface FractalSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  depth: number;
}

interface FractalLightning {
  segments: FractalSegment[];
  originX: number;
  originY: number;
  alpha: number;
  flashAlpha: number;
  flickerPhase: number;
}

interface GlassDrop {
  x: number;
  y: number;
  r: number;
  vy: number;
  slideTimer: number;
  trail: Array<{ x: number; y: number; r: number }>;
}

function drawFiveStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, innerR: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawPartyPopperCone(
  ctx: CanvasRenderingContext2D,
  cornerX: number,
  cornerY: number,
  angleRad: number,
  scale: number,
  muzzleFlash: number
) {
  ctx.save();
  ctx.translate(cornerX, cornerY);
  ctx.rotate(angleRad);
  ctx.scale(scale, scale);

  // Subtle celebratory muzzle glow
  if (muzzleFlash > 0.05) {
    const mg = ctx.createRadialGradient(78, 0, 2, 78, 0, 56);
    mg.addColorStop(0, `rgba(255, 251, 210, ${0.85 * muzzleFlash})`);
    mg.addColorStop(0.45, `rgba(251, 191, 36, ${0.42 * muzzleFlash})`);
    mg.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(78, 0, 56, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cone silhouette (tip at x=0, mouth at x=76)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(74, -24);
  ctx.quadraticCurveTo(82, 0, 74, 24);
  ctx.closePath();
  ctx.clip();

  // Vibrant festive diagonal stripes (red, gold, blue, emerald, magenta)
  const stripes = ['#EF4444', '#FACC15', '#2563EB', '#10B981', '#EC4899', '#F97316', '#FACC15', '#EF4444'];
  for (let i = 0; i < stripes.length; i++) {
    ctx.fillStyle = stripes[i];
    ctx.beginPath();
    const x0 = -10 + i * 13;
    ctx.moveTo(x0, -32);
    ctx.lineTo(x0 + 14, -32);
    ctx.lineTo(x0 + 2, 32);
    ctx.lineTo(x0 - 12, 32);
    ctx.closePath();
    ctx.fill();
  }

  // 3D cylindrical specular highlight & bottom shadow
  const cyl = ctx.createLinearGradient(0, -24, 0, 24);
  cyl.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
  cyl.addColorStop(0.32, 'rgba(255, 255, 255, 0.06)');
  cyl.addColorStop(0.75, 'rgba(0, 0, 0, 0.14)');
  cyl.addColorStop(1, 'rgba(0, 0, 0, 0.38)');
  ctx.fillStyle = cyl;
  ctx.fillRect(-5, -30, 92, 60);
  ctx.restore();

  // Rim ellipse at popper mouth
  ctx.fillStyle = '#991B1B';
  ctx.strokeStyle = '#FDE047';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(74, 0, 6.5, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dense confetti puff right at mouth
  const puffColors = ['#FACC15', '#EF4444', '#3B82F6', '#EC4899', '#10B981', '#FFFFFF'];
  for (let i = 0; i < 14; i++) {
    const py = -18 + (i * 36) / 13;
    const px = 76 + (i % 3) * 4;
    ctx.fillStyle = puffColors[i % puffColors.length];
    ctx.beginPath();
    ctx.arc(px, py, 2.8 + (i % 2) * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function subdivideBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  displacement: number,
  iterations: number,
  width: number,
  depth: number,
  out: FractalSegment[]
) {
  if (iterations <= 0) {
    out.push({ x1, y1, x2, y2, width, depth });
    return;
  }
  const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * displacement;
  const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * displacement * 0.38;
  subdivideBolt(x1, y1, mx, my, displacement * 0.54, iterations - 1, width, depth, out);
  subdivideBolt(mx, my, x2, y2, displacement * 0.54, iterations - 1, width * 0.96, depth, out);

  // Recursive realistic secondary & tertiary forks
  if (depth < 2 && iterations >= 2 && Math.random() < (depth === 0 ? 0.42 : 0.28)) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const baseAngle = Math.atan2(dy, dx);
    const branchAngle = baseAngle + (Math.random() > 0.5 ? 1 : -1) * (0.34 + Math.random() * 0.45);
    const branchLen = Math.hypot(dx, dy) * (0.48 + Math.random() * 0.45);
    const bx = mx + Math.cos(branchAngle) * branchLen;
    const by = my + Math.sin(branchAngle) * branchLen;
    subdivideBolt(
      mx,
      my,
      bx,
      by,
      displacement * 0.46,
      Math.max(2, iterations - 1),
      Math.max(0.75, width * 0.52),
      depth + 1,
      out
    );
  }
}

const ParticleCanvas: React.FC<{
  mode: EffectMode;
  fireworkColors?: string[];
  ribbonColors?: string[];
}> = ({ mode, fireworkColors, ribbonColors }) => {
  const backRef = useRef<HTMLCanvasElement | null>(null);
  const frontRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const backCanvas = backRef.current;
    const frontCanvas = frontRef.current;
    if (!backCanvas || !frontCanvas) return;
    const bctx = backCanvas.getContext('2d');
    const fctx = frontCanvas.getContext('2d');
    if (!bctx || !fctx) return;

    let rafId = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      for (const [c, ctx] of [[backCanvas, bctx], [frontCanvas, fctx]] as const) {
        c.width = Math.floor(viewW * dpr);
        c.height = Math.floor(viewH * dpr);
        c.style.width = `${viewW}px`;
        c.style.height = `${viewH}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const fwPalette = fireworkColors && fireworkColors.length
      ? fireworkColors
      : ['#38BDF8', '#F43F5E', '#F59E0B', '#FDE047', '#FFFFFF'];
    const festivePopperColors = [
      '#EF4444', '#F59E0B', '#2563EB', '#EC4899', '#10B981', '#F97316', '#A855F7', '#FACC15',
      ...(ribbonColors || []),
    ];

    if (mode === 'grandslam' || mode === 'fireworks') {
      const isGrand = mode === 'grandslam';
      const isMobile = viewW < 640;
      const filaments: MegaFilament[] = [];
      const stems: LaunchStem[] = [];
      const halos: FlashHalo[] = [];
      const streamers: SerpentineStreamer[] = [];
      const popperParticles: PopperStar[] = [];
      let leftMuzzleFlash = 1.0;
      let rightMuzzleFlash = 1.0;

      // Dense Image-1-style spherical silky chrysanthemum/peony firework burst RIGHT ON SCREEN
      const detonateMegaFirework = (
        cx: number,
        cy: number,
        primaryHex: string,
        secondaryHex: string,
        scale: number,
        preSteps = 0,
        withStem = true
      ) => {
        const pRgb = hexToRgb(primaryHex);
        const sRgb = hexToRgb(secondaryHex);

        halos.push({
          x: cx,
          y: cy,
          r: 18 * scale,
          maxR: (isGrand ? 165 : 130) * scale,
          rgb: pRgb,
          alpha: 0.72,
        });

        if (withStem) {
          stems.push({
            x1: cx + (Math.random() - 0.5) * 44,
            y1: viewH + 10,
            x2: cx,
            y2: cy,
            rgb: '254, 240, 180',
            alpha: 0.78,
          });
        }

        const strandCount = Math.round((isGrand ? 175 : 135) * (isMobile ? 0.78 : 1));
        for (let i = 0; i < strandCount; i++) {
          // 3D sphere projection for lush filled chrysanthemum look (Image 1!)
          const theta = Math.random() * Math.PI * 2;
          const shell = Math.pow(Math.random(), 0.42); // concentrates nicely toward outer crown + lush inner core
          const speed = (1.6 + shell * 5.8) * scale;
          const useSec = i % 4 === 0 || shell < 0.42;
          const col = useSec ? secondaryHex : primaryHex;
          const rgb = useSec ? sRgb : pRgb;

          const f: MegaFilament = {
            ox: cx,
            oy: cy,
            x: cx,
            y: cy,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed,
            trail: [{ x: cx, y: cy }],
            color: col,
            rgb,
            tipRgb: '255, 255, 255',
            alpha: 0.96,
            decay: 0.0085 + Math.random() * 0.0045,
            width: (1.25 + shell * 1.15) * (isMobile ? 0.85 : 1),
            gravity: 0.042,
            drag: 0.968,
            twinkle: Math.random() < 0.4,
          };

          for (let step = 0; step < preSteps; step++) {
            f.trail.push({ x: f.x, y: f.y });
            if (f.trail.length > 20) f.trail.shift();
            f.vx *= f.drag;
            f.vy = f.vy * f.drag + f.gravity;
            f.x += f.vx;
            f.y += f.vy;
            f.alpha -= f.decay * 0.35;
          }
          if (f.alpha > 0.1) filaments.push(f);
        }
      };

      // Bottom fan-shaped golden firework fountains / mines (bottom of Image 1!)
      const fireGroundFanMine = (baseX: number, preSteps = 0) => {
        const fanCount = isMobile ? 22 : 34;
        const colors = ['#FDE047', '#F59E0B', '#FB7185', '#FFFFFF', '#38BDF8'];
        for (let i = 0; i < fanCount; i++) {
          const spread = -Math.PI / 2 + ((i / (fanCount - 1)) - 0.5) * 1.15;
          const speed = (6.8 + Math.random() * 4.8) * (isMobile ? 0.78 : 1);
          const col = colors[i % colors.length];
          const f: MegaFilament = {
            ox: baseX,
            oy: viewH,
            x: baseX,
            y: viewH,
            vx: Math.cos(spread) * speed,
            vy: Math.sin(spread) * speed,
            trail: [{ x: baseX, y: viewH }],
            color: col,
            rgb: hexToRgb(col),
            tipRgb: '255, 252, 235',
            alpha: 0.95,
            decay: 0.013 + Math.random() * 0.005,
            width: isMobile ? 1.5 : 2.1,
            gravity: 0.13,
            drag: 0.985,
            twinkle: false,
          };
          for (let s = 0; s < preSteps; s++) {
            f.trail.push({ x: f.x, y: f.y });
            if (f.trail.length > 18) f.trail.shift();
            f.vx *= f.drag;
            f.vy = f.vy * f.drag + f.gravity;
            f.x += f.vx;
            f.y += f.vy;
            f.alpha -= f.decay * 0.35;
          }
          if (f.alpha > 0.1) filaments.push(f);
        }
      };

      // Image-2-style Twin Party Popper Confetti Cannons firing OVER THE ENTIRE SCREEN!
      const fireConfettiCannon = (side: 'left' | 'right', preSteps = 0) => {
        const isLeft = side === 'left';
        const coneScale = isMobile ? 0.72 : 1.0;
        const muzzleX = isLeft ? 54 * coneScale : viewW - 54 * coneScale;
        const muzzleY = viewH - 54 * coneScale;
        const baseAngle = isLeft ? -0.84 : -(Math.PI - 0.84);
        if (isLeft) leftMuzzleFlash = 1.0;
        else rightMuzzleFlash = 1.0;

        // 1. Wavy 3D curling serpentine streamers
        const streamerCount = isGrand ? (isMobile ? 9 : 13) : (isMobile ? 7 : 10);
        const streamerPairs: Array<[string, string]> = [
          ['#EF4444', '#FCA5A5'],
          ['#F59E0B', '#FEF08A'],
          ['#2563EB', '#93C5FD'],
          ['#EC4899', '#FBCFE8'],
          ['#10B981', '#A7F3D0'],
          ['#F97316', '#FED7AA'],
          ['#9333EA', '#E9D5FF'],
        ];
        for (let i = 0; i < streamerCount; i++) {
          const angle = baseAngle + (Math.random() - 0.5) * 0.68;
          const speed = (10.5 + Math.random() * 8.5) * (isMobile ? 0.68 : 1.05);
          const pair = streamerPairs[i % streamerPairs.length];
          const st: SerpentineStreamer = {
            x: muzzleX,
            y: muzzleY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            points: [{ x: muzzleX, y: muzzleY }],
            maxLen: isMobile ? 18 : 24,
            color: pair[0],
            highlight: pair[1],
            width: isMobile ? 4.8 + Math.random() * 2.2 : 6.0 + Math.random() * 3.0,
            waveFreq: 0.42 + Math.random() * 0.22,
            waveAmp: isMobile ? 5.5 + Math.random() * 3.5 : 7.5 + Math.random() * 4.5,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.96,
            decay: 0.0042 + Math.random() * 0.002,
          };
          for (let s = 0; s < preSteps; s++) {
            st.phase += st.waveFreq;
            st.vx *= 0.978;
            st.vy = st.vy * 0.978 + 0.14;
            st.x += st.vx;
            st.y += st.vy;
            st.points.push({ x: st.x, y: st.y });
            if (st.points.length > st.maxLen) st.points.shift();
          }
          streamers.push(st);
        }

        // 2. Five-pointed festive stars + hexagons + metallic confetti chips
        const chipCount = isGrand ? (isMobile ? 55 : 85) : (isMobile ? 40 : 60);
        for (let i = 0; i < chipCount; i++) {
          const angle = baseAngle + (Math.random() - 0.5) * 0.85;
          const speed = (6.5 + Math.random() * 13.5) * (isMobile ? 0.65 : 1.0);
          const shapeRoll = Math.random();
          const shape: PopperStar['shape'] = shapeRoll < 0.34 ? 'star' : shapeRoll < 0.62 ? 'hex' : 'rect';
          const p: PopperStar = {
            x: muzzleX,
            y: muzzleY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            r: shape === 'star' ? (isMobile ? 5.5 + Math.random() * 4 : 7 + Math.random() * 5.5) : (isMobile ? 3.5 + Math.random() * 3.5 : 4.5 + Math.random() * 4.5),
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.22,
            color: festivePopperColors[Math.floor(Math.random() * festivePopperColors.length)],
            shape,
            alpha: 0.96,
            decay: 0.0045 + Math.random() * 0.003,
            wobble: Math.random() * Math.PI * 2,
          };
          for (let s = 0; s < preSteps; s++) {
            p.wobble += 0.08;
            p.vx *= 0.972;
            p.vy = p.vy * 0.972 + 0.145;
            p.x += p.vx + Math.sin(p.wobble) * 0.5;
            p.y += p.vy;
            p.rot += p.vrot;
          }
          popperParticles.push(p);
        }
      };

      // IMMEDIATE MAJESTIC OPENING SHOW (Peak Image-1 Fireworks + Image-2 Twin Confetti Cannons!)
      const scaleBig = isMobile ? 0.82 : 1.28;
      const scaleMid = isMobile ? 0.62 : 0.94;
      const primary1 = fwPalette[0] || '#38BDF8';
      const primary2 = fwPalette[1] || '#F43F5E';
      const primary3 = fwPalette[2] || '#F59E0B';

      // Two huge overlapping upper chrysanthemum blooms right over the upper screen (like Image 1!)
      detonateMegaFirework(viewW * (isMobile ? 0.28 : 0.26), viewH * (isMobile ? 0.16 : 0.22), primary1, '#FFFFFF', scaleBig, 22, true);
      detonateMegaFirework(viewW * (isMobile ? 0.72 : 0.74), viewH * (isMobile ? 0.15 : 0.20), primary3, '#FEF08A', scaleBig, 19, true);
      // Mid-tier vivid coral/gold/blue blooms framing & crossing the upper-mid screen
      detonateMegaFirework(viewW * 0.50, viewH * (isMobile ? 0.24 : 0.13), primary2, '#FDE047', scaleMid, 16, false);
      if (isGrand) {
        detonateMegaFirework(viewW * (isMobile ? 0.16 : 0.14), viewH * 0.44, primary2, '#FFFFFF', scaleMid * 0.95, 14, false);
        detonateMegaFirework(viewW * (isMobile ? 0.84 : 0.86), viewH * 0.44, primary1, '#FDE047', scaleMid * 0.95, 14, false);
      }
      // Bottom fan-shaped golden fountains (mines)
      fireGroundFanMine(viewW * 0.25, 15);
      fireGroundFanMine(viewW * 0.50, 13);
      fireGroundFanMine(viewW * 0.75, 15);
      // Twin party-popper confetti cannons mid-explosion right across the screen!
      fireConfettiCannon('left', 17);
      fireConfettiCannon('right', 17);

      let frame = 0;

      const draw = () => {
        frame++;
        bctx.clearRect(0, 0, viewW, viewH);
        fctx.clearRect(0, 0, viewW, viewH);

        // Periodic fresh mega fireworks across the screen
        if (frame % (isGrand ? 48 : 66) === 0) {
          const tx = viewW * (0.14 + Math.random() * 0.72);
          const ty = viewH * (0.10 + Math.random() * 0.36);
          const c1 = fwPalette[Math.floor(Math.random() * fwPalette.length)];
          const c2 = fwPalette[Math.floor(Math.random() * fwPalette.length)];
          detonateMegaFirework(tx, ty, c1, c2 === c1 ? '#FFFFFF' : c2, (0.78 + Math.random() * 0.4) * (isMobile ? 0.8 : 1.05), 0, Math.random() < 0.65);
        }
        // Periodic bottom fan fountains
        if (frame % 95 === 30) {
          fireGroundFanMine(viewW * (0.2 + Math.random() * 0.6), 0);
        }
        // Periodic twin confetti cannon blasts
        if (frame % 165 === 90) {
          fireConfettiCannon('left', 0);
          fireConfettiCannon('right', 0);
        }

        leftMuzzleFlash = Math.max(0, leftMuzzleFlash * 0.94);
        rightMuzzleFlash = Math.max(0, rightMuzzleFlash * 0.94);

        // BACKDROP (z-0): Soft radiant night-sky glow halos behind the card
        bctx.save();
        bctx.globalCompositeOperation = 'lighter';
        for (let i = halos.length - 1; i >= 0; i--) {
          const h = halos[i];
          h.r += (h.maxR - h.r) * 0.12;
          h.alpha *= 0.945;
          const g = bctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r * 1.6);
          g.addColorStop(0, `rgba(${h.rgb}, ${h.alpha * 0.55})`);
          g.addColorStop(1, `rgba(${h.rgb}, 0)`);
          bctx.fillStyle = g;
          bctx.beginPath();
          bctx.arc(h.x, h.y, h.r * 1.6, 0, Math.PI * 2);
          bctx.fill();
          if (h.alpha < 0.015) halos.splice(i, 1);
        }
        bctx.restore();

        // FOREGROUND (z-30 OVER THE SCREEN!):
        // 1. Bright Launch Stems rising into upper mega-blooms
        for (let i = stems.length - 1; i >= 0; i--) {
          const st = stems[i];
          st.alpha *= 0.978;
          if (st.alpha < 0.02) {
            stems.splice(i, 1);
            continue;
          }
          const lg = fctx.createLinearGradient(st.x1, st.y1, st.x2, st.y2);
          lg.addColorStop(0, `rgba(${st.rgb}, 0)`);
          lg.addColorStop(0.65, `rgba(${st.rgb}, ${st.alpha * 0.45})`);
          lg.addColorStop(1, `rgba(255, 255, 255, ${st.alpha * 0.88})`);
          fctx.strokeStyle = lg;
          fctx.lineWidth = isMobile ? 1.8 : 2.6;
          fctx.beginPath();
          fctx.moveTo(st.x1, st.y1);
          fctx.lineTo(st.x2, st.y2);
          fctx.stroke();
        }

        // 2. Dense Silky-Streak Mega Fireworks + Ground Fan Mines right OVER the screen!
        fctx.lineCap = 'round';
        for (let i = filaments.length - 1; i >= 0; i--) {
          const f = filaments[i];
          f.trail.push({ x: f.x, y: f.y });
          if (f.trail.length > 20) f.trail.shift();
          f.vx *= f.drag;
          f.vy = f.vy * f.drag + f.gravity;
          f.x += f.vx;
          f.y += f.vy;
          f.alpha -= f.decay;

          if (f.alpha <= 0.02) {
            filaments.splice(i, 1);
            continue;
          }

          const twinkle = f.twinkle && frame % 4 < 2 ? 0.62 : 1;
          const a = Math.max(0, Math.min(1, f.alpha * twinkle));
          const len = f.trail.length;
          if (len > 1) {
            const head = f.trail[len - 1];
            const tail = f.trail[0];
            const grad = fctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
            grad.addColorStop(0, `rgba(${f.rgb}, 0)`);
            grad.addColorStop(0.45, `rgba(${f.rgb}, ${a * 0.72})`);
            grad.addColorStop(0.88, `rgba(${f.rgb}, ${a * 0.94})`);
            grad.addColorStop(1, `rgba(${f.tipRgb}, ${a})`);

            // Vivid colored silk streak
            fctx.strokeStyle = grad;
            fctx.lineWidth = f.width;
            fctx.beginPath();
            fctx.moveTo(tail.x, tail.y);
            for (let t = 1; t < len; t++) {
              fctx.lineTo(f.trail[t].x, f.trail[t].y);
            }
            fctx.stroke();

            // Glowing hot star-tip spark
            fctx.fillStyle = `rgba(255, 255, 255, ${a * 0.96})`;
            fctx.beginPath();
            fctx.arc(head.x, head.y, f.width * 0.92, 0, Math.PI * 2);
            fctx.fill();
          }
        }

        // 3. Wavy 3D Curling Serpentine Streamers from Twin Confetti Cannons (Image 2!)
        for (let i = streamers.length - 1; i >= 0; i--) {
          const st = streamers[i];
          st.phase += st.waveFreq;
          st.vx *= 0.982;
          st.vy = st.vy * 0.982 + 0.125;
          st.x += st.vx;
          st.y += st.vy;
          st.points.push({ x: st.x, y: st.y });
          if (st.points.length > st.maxLen) st.points.shift();
          st.alpha -= st.decay;

          if (st.alpha <= 0.03 || st.y > viewH + 140) {
            streamers.splice(i, 1);
            continue;
          }

          const pts = st.points;
          if (pts.length > 3) {
            // Compute undulating ribbon path perpendicular to travel tangent
            const waved: Array<{ x: number; y: number }> = [];
            for (let j = 0; j < pts.length; j++) {
              const p = pts[j];
              const prev = pts[Math.max(0, j - 1)];
              const next = pts[Math.min(pts.length - 1, j + 1)];
              const tx = next.x - prev.x;
              const ty = next.y - prev.y;
              const d = Math.hypot(tx, ty) || 1;
              const nx = -ty / d;
              const ny = tx / d;
              const wave = Math.sin(st.phase - j * 0.72) * st.waveAmp * (j / pts.length);
              waved.push({ x: p.x + nx * wave, y: p.y + ny * wave });
            }

            // Main rich opaque ribbon stroke
            fctx.save();
            fctx.globalAlpha = st.alpha;
            fctx.strokeStyle = st.color;
            fctx.lineWidth = st.width;
            fctx.lineCap = 'round';
            fctx.lineJoin = 'round';
            fctx.beginPath();
            fctx.moveTo(waved[0].x, waved[0].y);
            for (let j = 1; j < waved.length; j++) {
              fctx.lineTo(waved[j].x, waved[j].y);
            }
            fctx.stroke();

            // Specular metallic twist highlight along the ribbon crest
            fctx.strokeStyle = st.highlight;
            fctx.lineWidth = st.width * 0.36;
            fctx.beginPath();
            fctx.moveTo(waved[0].x, waved[0].y - 1);
            for (let j = 1; j < waved.length; j++) {
              fctx.lineTo(waved[j].x, waved[j].y - 1);
            }
            fctx.stroke();
            fctx.restore();
          }
        }

        // 4. Five-Pointed Stars, Hexagons & Metallic Confetti Chips
        for (let i = popperParticles.length - 1; i >= 0; i--) {
          const p = popperParticles[i];
          p.wobble += 0.08;
          p.vx *= 0.978;
          p.vy = p.vy * 0.978 + 0.13;
          p.x += p.vx + Math.sin(p.wobble) * 0.55;
          p.y += p.vy;
          p.rot += p.vrot;
          p.alpha -= p.decay;

          if (p.alpha <= 0.03 || p.y > viewH + 40) {
            popperParticles.splice(i, 1);
            continue;
          }

          fctx.save();
          fctx.globalAlpha = p.alpha;
          fctx.translate(p.x, p.y);
          fctx.rotate(p.rot);
          fctx.fillStyle = p.color;

          if (p.shape === 'star') {
            drawFiveStar(fctx, 0, 0, p.r, p.r * 0.46, 0);
            fctx.fill();
            fctx.strokeStyle = 'rgba(255,255,255,0.65)';
            fctx.lineWidth = 0.8;
            fctx.stroke();
          } else if (p.shape === 'hex') {
            fctx.scale(Math.cos(p.wobble * 1.4), 1);
            fctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const a = (k * Math.PI) / 3;
              const hx = Math.cos(a) * p.r;
              const hy = Math.sin(a) * p.r;
              if (k === 0) fctx.moveTo(hx, hy);
              else fctx.lineTo(hx, hy);
            }
            fctx.closePath();
            fctx.fill();
          } else {
            fctx.scale(Math.cos(p.wobble * 1.6), 1);
            fctx.fillRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1);
          }
          fctx.restore();
        }

        // 5. Twin Striped Party-Popper Cannons anchored cleanly at bottom-left & bottom-right corners
        const coneScale = isMobile ? 0.72 : 1.0;
        drawPartyPopperCone(fctx, 4, viewH - 4, -0.78, coneScale, leftMuzzleFlash);
        drawPartyPopperCone(fctx, viewW - 4, viewH - 4, -(Math.PI - 0.78), coneScale, rightMuzzleFlash);

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'storm') {
      // CINEMATIC STADIUM THUNDERSTORM: Volumetric illuminated storm clouds + Real fractal branching lightning + Wind-driven rain curtain + Foreground wet-lens raindrops OVER THE SCREEN!
      const isMobile = viewW < 640;
      const drops = Array.from({ length: isMobile ? 165 : 265 }, (_, idx) => {
        const layer = idx < (isMobile ? 60 : 100) ? 0 : idx < (isMobile ? 120 : 195) ? 1 : 2;
        return {
          x: Math.random() * (viewW + 240),
          y: Math.random() * viewH,
          len: layer === 0 ? 16 + Math.random() * 14 : layer === 1 ? 28 + Math.random() * 22 : 44 + Math.random() * 30,
          vy: layer === 0 ? 11 + Math.random() * 5 : layer === 1 ? 18 + Math.random() * 7 : 25 + Math.random() * 9,
          vx: layer === 0 ? -2.2 : layer === 1 ? -4.2 : -6.4,
          alpha: layer === 0 ? 0.16 : layer === 1 ? 0.28 : 0.44,
          width: layer === 0 ? 0.85 : layer === 1 ? 1.25 : 1.75,
        };
      });

      const splashes: Array<{ x: number; y: number; r: number; maxR: number; alpha: number; droplets: Array<{ vx: number; vy: number; x: number; y: number }> }> = [];
      const clouds = Array.from({ length: 12 }, (_, i) => ({
        x: (viewW / 9) * (i - 1),
        y: (i % 3) * 48 - 10,
        rx: (isMobile ? 120 : 210) + Math.random() * 110,
        ry: (isMobile ? 65 : 95) + Math.random() * 45,
        vx: 0.18 + Math.random() * 0.25,
        baseAlpha: 0.55 + Math.random() * 0.25,
      }));

      // Realistic foreground glass raindrops clinging to screen lens
      const glassDrops: GlassDrop[] = Array.from({ length: isMobile ? 16 : 28 }, (_, i) => {
        const edgeSide = i % 2 === 0;
        const gx = isMobile
          ? Math.random() * viewW
          : edgeSide
          ? Math.random() * viewW * 0.28
          : viewW * 0.72 + Math.random() * viewW * 0.28;
        return {
          x: gx,
          y: Math.random() * viewH,
          r: 2.2 + Math.random() * 3.8,
          vy: Math.random() < 0.35 ? 0.35 + Math.random() * 0.8 : 0.04,
          slideTimer: Math.random() * 120,
          trail: [],
        };
      });

      const activeBolts: FractalLightning[] = [];
      const spawnFractalStrike = (zone: 'left' | 'right' | 'top') => {
        const startX =
          zone === 'left'
            ? viewW * (0.08 + Math.random() * 0.2)
            : zone === 'right'
            ? viewW * (0.72 + Math.random() * 0.2)
            : viewW * (0.28 + Math.random() * 0.44);
        const startY = -10;
        const endX = startX + (zone === 'left' ? 1 : zone === 'right' ? -1 : (Math.random() > 0.5 ? 1 : -1)) * viewW * (0.08 + Math.random() * 0.12);
        const endY = viewH * (zone === 'top' ? 0.36 + Math.random() * 0.16 : 0.62 + Math.random() * 0.26);
        const segments: FractalSegment[] = [];
        subdivideBolt(startX, startY, endX, endY, isMobile ? 75 : 135, 5, isMobile ? 2.6 : 3.4, 0, segments);
        activeBolts.push({
          segments,
          originX: startX,
          originY: viewH * 0.08,
          alpha: 1.0,
          flashAlpha: 0.28,
          flickerPhase: 0,
        });
      };

      // Pre-seed dramatic opening dual forked storm strikes + active bottom splashes
      spawnFractalStrike('left');
      spawnFractalStrike('right');
      for (let i = 0; i < 18; i++) {
        const sx = Math.random() * viewW;
        const sy = viewH - 6 - Math.random() * 24;
        splashes.push({
          x: sx,
          y: sy,
          r: 3 + Math.random() * 12,
          maxR: 18 + Math.random() * 16,
          alpha: 0.42,
          droplets: [
            { x: sx, y: sy, vx: -1.4 - Math.random(), vy: -2.6 - Math.random() * 2 },
            { x: sx, y: sy, vx: 1.4 + Math.random(), vy: -2.6 - Math.random() * 2 },
          ],
        });
      }

      let frame = 0;
      const draw = () => {
        frame++;
        bctx.clearRect(0, 0, viewW, viewH);
        fctx.clearRect(0, 0, viewW, viewH);

        // Trigger frequent realistic storm strikes (dual branched bolts)
        if (frame % 68 === 24) {
          spawnFractalStrike('left');
          spawnFractalStrike('right');
          if (Math.random() < 0.55) spawnFractalStrike('top');
        }

        // Compute total lightning sky illumination
        let totalFlash = 0;
        for (const b of activeBolts) totalFlash = Math.max(totalFlash, b.flashAlpha);

        // BACKDROP (z-0): Soft billowing volumetric storm clouds illuminated from inside by lightning (smooth radial fade in both axes!)
        for (const c of clouds) {
          c.x += c.vx;
          if (c.x - c.rx > viewW + 60) c.x = -c.rx;
          bctx.save();
          bctx.translate(c.x, c.y);
          bctx.scale(1, c.ry / c.rx);
          const cg = bctx.createRadialGradient(0, 0, c.rx * 0.06, 0, 0, c.rx);
          if (totalFlash > 0.04) {
            cg.addColorStop(0, `rgba(147, 197, 253, ${Math.min(0.42, totalFlash * 1.25)})`);
            cg.addColorStop(0.42, `rgba(51, 65, 85, ${c.baseAlpha * 0.78})`);
            cg.addColorStop(0.75, `rgba(15, 23, 42, ${c.baseAlpha * 0.35})`);
          } else {
            cg.addColorStop(0, `rgba(30, 41, 59, ${c.baseAlpha * 0.85})`);
            cg.addColorStop(0.5, `rgba(15, 23, 42, ${c.baseAlpha * 0.5})`);
          }
          cg.addColorStop(1, 'rgba(2, 6, 23, 0)');
          bctx.fillStyle = cg;
          bctx.beginPath();
          bctx.arc(0, 0, c.rx, 0, Math.PI * 2);
          bctx.fill();
          bctx.restore();
        }

        // FOREGROUND (z-30 OVER THE SCREEN!):
        // 1. Atmospheric blue-white sheet flash & dark storm vignette overhang
        if (totalFlash > 0.01) {
          fctx.fillStyle = `rgba(191, 219, 254, ${totalFlash * 0.38})`;
          fctx.fillRect(0, 0, viewW, viewH);
        }

        // 2. Photorealistic 3-Pass Fractal Branching Lightning Bolts OVER THE SCREEN!
        fctx.lineCap = 'round';
        fctx.lineJoin = 'round';
        for (let i = activeBolts.length - 1; i >= 0; i--) {
          const bolt = activeBolts[i];
          bolt.flickerPhase++;
          // Natural double-flicker re-brightening on frames 6-9
          const flickerBoost = bolt.flickerPhase >= 6 && bolt.flickerPhase <= 9 ? 1.15 : 1.0;
          const a = Math.min(1, bolt.alpha * flickerBoost);

          // Cloud origin plasma burst
          const og = fctx.createRadialGradient(bolt.originX, bolt.originY, 4, bolt.originX, bolt.originY, isMobile ? 110 : 190);
          og.addColorStop(0, `rgba(224, 242, 254, ${a * 0.65})`);
          og.addColorStop(0.4, `rgba(96, 165, 250, ${a * 0.28})`);
          og.addColorStop(1, 'rgba(59, 130, 246, 0)');
          fctx.fillStyle = og;
          fctx.beginPath();
          fctx.arc(bolt.originX, bolt.originY, isMobile ? 110 : 190, 0, Math.PI * 2);
          fctx.fill();

          // Pass 1: Wide electric violet-blue corona
          for (const seg of bolt.segments) {
            const dFactor = seg.depth === 0 ? 1 : seg.depth === 1 ? 0.65 : 0.4;
            fctx.strokeStyle = `rgba(96, 165, 250, ${a * 0.28 * dFactor})`;
            fctx.lineWidth = seg.width * 6.5;
            fctx.beginPath();
            fctx.moveTo(seg.x1, seg.y1);
            fctx.lineTo(seg.x2, seg.y2);
            fctx.stroke();
          }
          // Pass 2: Bright cyan-white plasma sheath
          for (const seg of bolt.segments) {
            const dFactor = seg.depth === 0 ? 1 : seg.depth === 1 ? 0.72 : 0.48;
            fctx.strokeStyle = `rgba(186, 230, 253, ${a * 0.68 * dFactor})`;
            fctx.lineWidth = seg.width * 2.5;
            fctx.beginPath();
            fctx.moveTo(seg.x1, seg.y1);
            fctx.lineTo(seg.x2, seg.y2);
            fctx.stroke();
          }
          // Pass 3: Blinding white-hot jagged filament core
          for (const seg of bolt.segments) {
            const dFactor = seg.depth === 0 ? 1 : seg.depth === 1 ? 0.85 : 0.65;
            fctx.strokeStyle = `rgba(255, 255, 255, ${a * 0.98 * dFactor})`;
            fctx.lineWidth = Math.max(0.7, seg.width * 0.95);
            fctx.beginPath();
            fctx.moveTo(seg.x1, seg.y1);
            fctx.lineTo(seg.x2, seg.y2);
            fctx.stroke();
          }

          bolt.alpha *= 0.962;
          bolt.flashAlpha *= 0.91;
          if (bolt.alpha < 0.04) activeBolts.splice(i, 1);
        }

        // 3. Dense Wind-Driven Rain Curtain pouring RIGHT OVER the screen
        for (const d of drops) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > viewH + 10) {
            if (Math.random() < 0.22 && splashes.length < 32) {
              const sx = d.x;
              const sy = viewH - 5 - Math.random() * 20;
              splashes.push({
                x: sx,
                y: sy,
                r: 2,
                maxR: 16 + Math.random() * 14,
                alpha: 0.45,
                droplets: [
                  { x: sx, y: sy, vx: -1.5 - Math.random(), vy: -2.8 - Math.random() * 1.8 },
                  { x: sx, y: sy, vx: 1.5 + Math.random(), vy: -2.8 - Math.random() * 1.8 },
                ],
              });
            }
            d.y = -45;
            d.x = Math.random() * (viewW + 260);
          }
          const rg = fctx.createLinearGradient(d.x, d.y, d.x + d.vx * 1.4, d.y + d.len);
          rg.addColorStop(0, `rgba(226, 232, 240, 0)`);
          rg.addColorStop(1, `rgba(226, 232, 240, ${d.alpha})`);
          fctx.strokeStyle = rg;
          fctx.lineWidth = d.width;
          fctx.beginPath();
          fctx.moveTo(d.x, d.y);
          fctx.lineTo(d.x + d.vx * 1.4, d.y + d.len);
          fctx.stroke();
        }

        // 4. Bottom Cold Storm Mist & Splash Ripples + Rebounding Droplets
        const mistGrad = fctx.createLinearGradient(0, viewH - 85, 0, viewH);
        mistGrad.addColorStop(0, 'rgba(148, 163, 184, 0)');
        mistGrad.addColorStop(1, 'rgba(148, 163, 184, 0.16)');
        fctx.fillStyle = mistGrad;
        fctx.fillRect(0, viewH - 85, viewW, 85);

        for (let i = splashes.length - 1; i >= 0; i--) {
          const sp = splashes[i];
          sp.r += 0.95;
          sp.alpha *= 0.92;
          fctx.strokeStyle = `rgba(226, 232, 240, ${sp.alpha})`;
          fctx.lineWidth = 1.1;
          fctx.beginPath();
          fctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.28, 0, 0, Math.PI * 2);
          fctx.stroke();
          for (const dr of sp.droplets) {
            dr.x += dr.vx;
            dr.y += dr.vy;
            dr.vy += 0.25;
            fctx.fillStyle = `rgba(226, 232, 240, ${sp.alpha * 0.9})`;
            fctx.beginPath();
            fctx.arc(dr.x, dr.y, 1.3, 0, Math.PI * 2);
            fctx.fill();
          }
          if (sp.r >= sp.maxR || sp.alpha < 0.02) splashes.splice(i, 1);
        }

        // 5. Realistic Wet-Lens Raindrop Beads clinging & sliding down foreground glass
        for (const gd of glassDrops) {
          gd.slideTimer++;
          if (gd.vy > 0.15) {
            gd.y += gd.vy;
            if (gd.slideTimer % 4 === 0) {
              gd.trail.push({ x: gd.x, y: gd.y - gd.r, r: gd.r * 0.35 });
              if (gd.trail.length > 8) gd.trail.shift();
            }
          } else {
            gd.y += gd.vy;
          }
          if (gd.y > viewH + 20) {
            gd.y = -15;
            gd.trail = [];
          }
          for (let t = 0; t < gd.trail.length; t++) {
            const tr = gd.trail[t];
            fctx.fillStyle = `rgba(226, 232, 240, ${0.08 * (t / gd.trail.length)})`;
            fctx.beginPath();
            fctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
            fctx.fill();
          }
          // Translucent lens droplet body + dark bottom crescent + bright white specular highlight
          fctx.fillStyle = 'rgba(203, 213, 225, 0.16)';
          fctx.beginPath();
          fctx.arc(gd.x, gd.y, gd.r, 0, Math.PI * 2);
          fctx.fill();
          fctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
          fctx.lineWidth = 0.7;
          fctx.stroke();
          fctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
          fctx.beginPath();
          fctx.arc(gd.x - gd.r * 0.32, gd.y - gd.r * 0.32, gd.r * 0.26, 0, Math.PI * 2);
          fctx.fill();
        }

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'dusk') {
      // Disappointing / Poor season: Overcast drizzle + drifting twilight ash & ember leaves OVER THE SCREEN
      const drizzle = Array.from({ length: 115 }, () => ({
        x: Math.random() * (viewW + 120),
        y: Math.random() * viewH,
        len: 12 + Math.random() * 16,
        vy: 7.5 + Math.random() * 5,
        vx: -1.4,
        alpha: 0.14 + Math.random() * 0.2,
      }));
      const embers = Array.from({ length: 50 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: 2 + Math.random() * 3,
        vy: 0.65 + Math.random() * 0.9,
        vx: -0.5 + (Math.random() - 0.5) * 0.6,
        wobble: Math.random() * Math.PI * 2,
        color: Math.random() > 0.4 ? '251, 146, 60' : '148, 163, 184',
        alpha: 0.3 + Math.random() * 0.38,
      }));

      const draw = () => {
        bctx.clearRect(0, 0, viewW, viewH);
        fctx.clearRect(0, 0, viewW, viewH);
        fctx.lineWidth = 1.05;
        for (const d of drizzle) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > viewH + 20) {
            d.y = -20;
            d.x = Math.random() * (viewW + 120);
          }
          fctx.strokeStyle = `rgba(203, 213, 225, ${d.alpha})`;
          fctx.beginPath();
          fctx.moveTo(d.x, d.y);
          fctx.lineTo(d.x + d.vx * 1.25, d.y + d.len);
          fctx.stroke();
        }
        for (const e of embers) {
          e.wobble += 0.035;
          e.x += e.vx + Math.sin(e.wobble) * 0.5;
          e.y += e.vy;
          if (e.y > viewH + 10) {
            e.y = -10;
            e.x = Math.random() * viewW;
          }
          fctx.fillStyle = `rgba(${e.color}, ${e.alpha})`;
          fctx.beginPath();
          fctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
          fctx.fill();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else {
      // Stadium floodlight motes for steady seasons
      const motes = Array.from({ length: 55 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: 1.5 + Math.random() * 2.5,
        vy: -0.35 - Math.random() * 0.45,
        alpha: 0.2 + Math.random() * 0.35,
      }));
      const draw = () => {
        bctx.clearRect(0, 0, viewW, viewH);
        fctx.clearRect(0, 0, viewW, viewH);
        for (const m of motes) {
          m.y += m.vy;
          if (m.y < -10) {
            m.y = viewH + 10;
            m.x = Math.random() * viewW;
          }
          fctx.fillStyle = `rgba(52, 211, 153, ${m.alpha})`;
          fctx.beginPath();
          fctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          fctx.fill();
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

  return (
    <>
      <canvas ref={backRef} className="fixed inset-0 pointer-events-none z-0" />
      <canvas ref={frontRef} className="fixed inset-0 pointer-events-none z-30" />
    </>
  );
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
