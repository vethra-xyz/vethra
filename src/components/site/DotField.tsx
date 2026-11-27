"use client";

import { useEffect, useRef } from "react";

/*
 * Signature effect (referensi/recon-ui/MOTION.txt): dotted particle hands in the hero, a dotted blob in the footer. The shapes
 * are drawn procedurally (forearm, palm and finger strokes on an offscreen canvas, never traced from the reference) and
 * sampled into square dots. Dots ease in from scattered positions, drift on slow waves, twinkle, and step away from the
 * pointer. The loop pauses off screen and in hidden tabs; with reduced motion one still frame is drawn. Decorative only.
 */

type P = { tx: number; ty: number; sx: number; sy: number; ox: number; oy: number; ph: number; a: number; s: number };

function drawHand(c: CanvasRenderingContext2D, x: number, y: number, k: number, angle: number, flip: boolean) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(flip ? -k : k, k);
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = "#fff";
  c.fillStyle = "#fff";
  // forearm
  c.lineWidth = 64;
  c.beginPath();
  c.moveTo(-280, 64);
  c.quadraticCurveTo(-160, 36, -40, 6);
  c.stroke();
  // palm
  c.beginPath();
  c.ellipse(0, 6, 58, 44, -0.12, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 15;
  const finger = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    c.beginPath();
    c.moveTo(ax, ay);
    c.quadraticCurveTo(bx, by, cx, cy);
    c.stroke();
  };
  finger(44, -16, 110, -30, 168, -34); // index, reaching
  finger(46, 0, 104, 10, 116, 42); // middle, bent
  finger(40, 14, 86, 30, 92, 58);
  finger(28, 28, 62, 46, 64, 66);
  c.lineWidth = 17;
  finger(6, -30, 44, -66, 82, -62); // thumb
  c.restore();
}

function sample(w: number, h: number, variant: "hands" | "blob", step: number): { x: number; y: number; a: number }[] {
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const c = off.getContext("2d");
  if (!c) return [];
  if (variant === "hands") {
    const small = w < 720;
    const k = small ? Math.min(w, 520) / 860 : Math.min(w / 1250, 1.3);
    drawHand(c, small ? w * 0.18 : w * 0.17, small ? h * 0.2 : h * 0.62, k, -0.32, false);
    drawHand(c, small ? w * 0.84 : w * 0.86, small ? h * 0.1 : h * 0.3, k * 0.95, 0.42, true);
  } else {
    const cx = w < 520 ? w * 0.85 : w * 0.16;
    const cy = h * 0.66;
    const R = Math.min(w, h) * 0.5;
    for (let i = 0; i < 9; i++) {
      const g = c.createRadialGradient(cx + Math.cos(i * 1.7) * R * 0.35, cy + Math.sin(i * 2.3) * R * 0.3, 0, cx, cy, R * (0.5 + (i % 3) * 0.18));
      g.addColorStop(0, "rgba(255,255,255,0.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
  }
  const data = c.getImageData(0, 0, w, h).data;
  const out: { x: number; y: number; a: number }[] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const v = data[(y * w + x) * 4 + 3] / 255;
      if (v <= 0.02) continue;
      // Halftone: keep a dot with probability tied to the coverage, so edges dissolve into scattered dots.
      if (Math.random() > (variant === "hands" ? 0.35 + v * 0.55 : v * 1.4)) continue;
      out.push({ x: x + (Math.random() - 0.5) * step * 0.7, y: y + (Math.random() - 0.5) * step * 0.7, a: variant === "hands" ? 0.45 + v * 0.55 : Math.min(1, v * 1.6) });
    }
  }
  return out;
}

export function DotField({ variant = "hands", className = "" }: { variant?: "hands" | "blob"; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let pts: P[] = [];
    let w = 0;
    let h = 0;
    let raf = 0;
    let running = false;
    let start = performance.now();
    const pointer = { x: -9999, y: -9999 };

    const build = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const step = variant === "hands" ? (w < 720 ? 4 : 5) : 6;
      pts = sample(w, h, variant, step)
        .slice(0, 6000)
        .map((p) => ({ tx: p.x, ty: p.y, sx: p.x + (Math.random() - 0.5) * 260, sy: p.y + (Math.random() - 0.5) * 200, ox: 0, oy: 0, ph: Math.random() * Math.PI * 2, a: p.a, s: Math.random() < 0.15 ? 2.2 : 1.6 }));
      start = performance.now();
    };

    const frame = (now: number) => {
      const t = (now - start) / 1000;
      const intro = reduced ? 1 : Math.min(1, t / 1.4);
      const e = 1 - Math.pow(1 - intro, 3);
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        let x = p.sx + (p.tx - p.sx) * e;
        let y = p.sy + (p.ty - p.sy) * e;
        if (!reduced) {
          x += Math.sin(t * 0.7 + p.ph) * 1.3;
          y += Math.cos(t * 0.6 + p.ph * 1.3) * 1.1;
          const dx = x - pointer.x;
          const dy = y - pointer.y;
          const d = Math.hypot(dx, dy);
          const tox = d < 70 && d > 0 ? (dx / d) * (70 - d) * 0.22 : 0;
          const toy = d < 70 && d > 0 ? (dy / d) * (70 - d) * 0.22 : 0;
          p.ox += (tox - p.ox) * 0.12;
          p.oy += (toy - p.oy) * 0.12;
          x += p.ox;
          y += p.oy;
        }
        const tw = reduced ? 1 : 0.7 + 0.3 * Math.sin(t * 1.9 + p.ph * 3);
        ctx.fillStyle = `rgba(235,235,235,${(p.a * tw * e).toFixed(3)})`;
        ctx.fillRect(x, y, p.s, p.s);
      }
      if (running && !reduced) raf = requestAnimationFrame(frame);
    };

    const play = () => {
      if (running || reduced) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    build();
    if (reduced) frame(performance.now());
    const io = new IntersectionObserver((en) => (en[0]?.isIntersecting && document.visibilityState === "visible" ? play() : stop()));
    io.observe(canvas);
    const onVis = () => (document.visibilityState === "visible" ? play() : stop());
    document.addEventListener("visibilitychange", onVis);
    const onMove = (ev: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = ev.clientX - r.left;
      pointer.y = ev.clientY - r.top;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    let rt = 0;
    const onResize = () => {
      clearTimeout(rt);
      rt = window.setTimeout(() => {
        build();
        if (reduced) frame(performance.now());
      }, 200);
    };
    window.addEventListener("resize", onResize);
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
    };
  }, [variant]);
  return <canvas ref={ref} className={`hero-canvas ${className}`} aria-hidden="true" data-testid={`dots-${variant}`} />;
}
