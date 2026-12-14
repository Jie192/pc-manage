import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import type { SystemMemorySnapshot } from '@/types';

/**
 * Resolved concrete hex colors matching src/styles/tokens.css.
 * NOTE: Canvas 2D `addColorStop()` cannot parse raw `light-dark(...)` CSS expressions
 * returned verbatim by `getComputedStyle().getPropertyValue()`, so we map concrete colors
 * directly from the active resolvedTheme.
 */
const CANVAS_PALETTE = {
  dark: {
    border: 'rgba(255, 255, 255, 0.08)',
    muted: '#8E8E98',
    phys: '#818CF8',
    commit: '#2DD4BF',
    cpu: '#FBBF24',
  },
  light: {
    border: 'rgba(60, 60, 67, 0.10)',
    muted: '#666E7A',
    phys: '#4F46E5',
    commit: '#0D9488',
    cpu: '#D97706',
  },
} as const;

export function MemoryLineChart({
  history,
  cpuHistory = [],
  mode = 'memory',
}: {
  history: SystemMemorySnapshot[];
  cpuHistory?: number[];
  mode?: 'memory' | 'cpu';
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const [resizeTick, setResizeTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setResizeTick((t) => t + 1));
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const nextW = Math.round(rect.width * dpr);
    const nextH = Math.round(rect.height * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pal = resolvedTheme === 'light' ? CANVAS_PALETTE.light : CANVAS_PALETTE.dark;

    const w = rect.width;
    const h = rect.height;
    const padL = 36;
    const padR = 10;
    const padT = 10;
    const padB = 20;
    const pw = Math.max(1, w - padL - padR);
    const ph = Math.max(1, h - padT - padB);

    ctx.clearRect(0, 0, w, h);

    // Horizontal grid lines
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.font = '12px "Segoe UI", sans-serif';
    ctx.fillStyle = pal.muted;
    for (const v of [0, 25, 50, 75, 100]) {
      const y = padT + ph * (1 - v / 100);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(`${v}%`, 0, y + 4);
    }

    const plotLine = (series: number[], color: string, fill: boolean) => {
      if (series.length < 2) return;
      ctx.beginPath();
      series.forEach((v, i) => {
        const x = padL + (i / (series.length - 1)) * pw;
        const y = padT + ph * (1 - v / 100);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();

      if (fill) {
        ctx.lineTo(padL + pw, padT + ph);
        ctx.lineTo(padL, padT + ph);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, padT, 0, padT + ph);
        grad.addColorStop(0, color);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    if (mode === 'cpu') {
      const cpuPoints = cpuHistory.map((v) => Math.max(0, Math.min(100, v)));
      plotLine(cpuPoints, pal.cpu, true);
      return;
    }

    if (history.length < 2) return;

    const physPoints = history.map((s) => Math.max(0, Math.min(100, s.usagePercent)));
    const commitPoints = history.map((s) => {
      if (s.commitLimit <= 0) return 0;
      return Math.max(0, Math.min(100, (s.commitTotal / s.commitLimit) * 100));
    });

    plotLine(commitPoints, pal.commit, false);
    plotLine(physPoints, pal.phys, true);
  }, [history, cpuHistory, mode, resolvedTheme, resizeTick]);

  return (
    <div className="w-full h-36 relative">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
