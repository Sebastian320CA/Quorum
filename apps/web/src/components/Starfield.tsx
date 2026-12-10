import { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  z: number; // profundidad 0..1 (más cerca = más grande y rápida)
  phase: number;
}

/**
 * Fondo de estrellas en canvas. Pensado para móviles de gama media:
 * - menos estrellas y DPR 1 en pantallas táctiles,
 * - tope de ~30 FPS,
 * - se pausa si la pestaña está oculta,
 * - sin animación si el usuario pidió "reducir movimiento".
 */
export function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 720;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1 : 1.5);
    const count = mobile ? 50 : 140;
    const frameMs = 1000 / 30;

    let w = 0;
    let h = 0;
    let stars: Star[] = [];
    let raf = 0;
    let last = 0;

    const seed = () =>
      Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        z: Math.random() ** 2,
        phase: Math.random() * Math.PI * 2,
      }));

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = seed();
      draw(performance.now(), 0);
    };

    function draw(t: number, dt: number) {
      ctx!.clearRect(0, 0, w, h);
      for (const s of stars) {
        if (!reduceMotion) {
          s.y += (0.6 + s.z * 5) * (dt / 1000);
          s.x += (0.2 + s.z * 1.5) * (dt / 1000);
          if (s.y > h + 2) {
            s.y = -2;
            s.x = Math.random() * w;
          }
          if (s.x > w + 2) s.x = -2;
        }
        const twinkle = reduceMotion ? 1 : 0.65 + 0.35 * Math.sin(t / 900 + s.phase);
        const alpha = (0.18 + 0.75 * s.z) * twinkle;
        const r = 0.35 + s.z * 1.15;
        ctx!.fillStyle = `rgba(${200 + s.z * 55}, ${220 + s.z * 35}, 255, ${alpha.toFixed(3)})`;
        ctx!.beginPath();
        ctx!.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx!.fill();
      }
    }

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < frameMs) return;
      const dt = Math.min(t - last, 100);
      last = t;
      draw(t, dt);
    };

    const start = () => {
      if (reduceMotion || raf) return;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    resize();
    start();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={ref} className="starfield no-print" aria-hidden="true" />;
}
