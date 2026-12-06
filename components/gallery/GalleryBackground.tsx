'use client';

import { useEffect, useRef } from 'react';

/**
 * Subtle interactive hero background for the Gallery page: a few small orange and grey shapes
 * drift slowly. When the pointer moves over the hero, nearby shapes ease away from it and
 * grow slightly, with a very soft orange light following the cursor.
 */

type Kind = 'square' | 'circle' | 'ring' | 'plus';

interface Particle {
  x: number; y: number; vx: number; vy: number; bx: number; by: number;
  s: number; kind: Kind; rot: number; vr: number; rgb: string; a: number;
}

const KINDS: Kind[] = ['square', 'circle', 'ring', 'plus', 'ring', 'square'];
const COLORS = ['255,122,26', '255,122,26', '255,122,26', '255,159,77', '20,20,20'];
const RADIUS = 150;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function makeParticle(w: number, h: number): Particle {
  const bx = rand(-0.28, 0.28);
  const by = rand(-0.22, 0.22);
  return {
    x: rand(0, w), y: rand(0, h), vx: bx, vy: by, bx, by,
    s: rand(6, 12), kind: KINDS[Math.floor(Math.random() * KINDS.length)],
    rot: rand(0, Math.PI * 2), vr: rand(-0.01, 0.01),
    rgb: COLORS[Math.floor(Math.random() * COLORS.length)], a: rand(0.22, 0.55)
  };
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle, scale: number) {
  const s = p.s * scale;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.fillStyle = `rgba(${p.rgb},${p.a})`;
  ctx.strokeStyle = `rgba(${p.rgb},${p.a})`;
  ctx.lineWidth = 1.5;
  switch (p.kind) {
    case 'square': ctx.fillRect(-s / 2, -s / 2, s, s); break;
    case 'circle': ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, Math.PI * 2); ctx.fill(); break;
    case 'ring': ctx.beginPath(); ctx.arc(0, 0, s / 2 + 1, 0, Math.PI * 2); ctx.stroke(); break;
    default:
      ctx.beginPath(); ctx.moveTo(-s / 2, 0); ctx.lineTo(s / 2, 0); ctx.moveTo(0, -s / 2); ctx.lineTo(0, s / 2); ctx.stroke();
  }
  ctx.restore();
}

export default function GalleryBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !host || !ctx) return;
    const area = (host.closest('section') as HTMLElement | null) || host;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let w = 0, h = 0, raf = 0, running = false, visible = true;
    let parts: Particle[] = [];
    const mouse = { x: 0, y: 0, gx: 0, gy: 0, active: false, glow: 0 };

    const resize = () => {
      const rect = host.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width; h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(55, Math.max(18, (w * h) / 20000)));
      while (parts.length < target) parts.push(makeParticle(w, h));
      if (parts.length > target) parts.length = target;
      parts.forEach(p => { p.x = Math.min(p.x, w); p.y = Math.min(p.y, h); });
      if (reduce) frame();
    };

    const frame = () => {
      ctx.clearRect(0, 0, w, h);

      mouse.glow += ((mouse.active ? 1 : 0) - mouse.glow) * 0.08;
      mouse.gx += (mouse.x - mouse.gx) * 0.14;
      mouse.gy += (mouse.y - mouse.gy) * 0.14;
      if (mouse.glow > 0.01) {
        const g = ctx.createRadialGradient(mouse.gx, mouse.gy, 0, mouse.gx, mouse.gy, 280);
        g.addColorStop(0, `rgba(255,122,26,${0.13 * mouse.glow})`);
        g.addColorStop(1, 'rgba(255,122,26,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }

      for (const p of parts) {
        let scale = 1;
        const dx = p.x - mouse.gx, dy = p.y - mouse.gy;
        const d = Math.hypot(dx, dy) || 1;
        if (mouse.active && d < RADIUS) {
          const f = 1 - d / RADIUS;
          p.vx += (dx / d) * f * 1.2;
          p.vy += (dy / d) * f * 1.2;
          scale = 1 + f * 0.7;
        }
        p.vx += (p.bx - p.vx) * 0.04;
        p.vy += (p.by - p.vy) * 0.04;
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        if (p.x < -20) p.x = w + 20; else if (p.x > w + 20) p.x = -20;
        if (p.y < -20) p.y = h + 20; else if (p.y > h + 20) p.y = -20;

        drawParticle(ctx, p, scale);
      }
    };

    const loop = () => { frame(); raf = requestAnimationFrame(loop); };
    const start = () => { if (!running && visible && !document.hidden && !reduce) { running = true; raf = requestAnimationFrame(loop); } };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left; mouse.y = e.clientY - rect.top;
      if (!mouse.active) { mouse.gx = mouse.x; mouse.gy = mouse.y; }
      mouse.active = true;
    };
    const onLeave = () => { mouse.active = false; };
    const onVisibility = () => (document.hidden ? stop() : start());

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    if (!reduce) {
      area.addEventListener('pointermove', onMove);
      area.addEventListener('pointerleave', onLeave);
      document.addEventListener('visibilitychange', onVisibility);
      const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; visible ? start() : stop(); });
      io.observe(host);
      start();
      return () => {
        stop(); ro.disconnect(); io.disconnect();
        area.removeEventListener('pointermove', onMove);
        area.removeEventListener('pointerleave', onLeave);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }
    return () => ro.disconnect();
  }, []);

  return <canvas ref={ref} className="tgx-canvas" aria-hidden="true" />;
}
