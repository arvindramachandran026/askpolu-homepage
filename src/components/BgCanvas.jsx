import { useEffect, useRef } from 'react';

const TOES = [[-.6, -.85, .32, .28], [.6, -.85, .32, .28], [-.95, -.25, .26, .26], [.95, -.25, .26, .26]];

export default function BgCanvas() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    let W, H, raf, frame = 0;
    const resize = () => { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; };
    resize();
    window.addEventListener('resize', resize);

    const paw = (cx, cy, r, alpha) => {
      ctx.globalAlpha = alpha; ctx.fillStyle = '#8B2FC9';
      ctx.beginPath(); ctx.ellipse(cx, cy, r * .7, r * .6, 0, 0, Math.PI * 2); ctx.fill();
      TOES.forEach(([dx, dy, rx, ry]) => {
        ctx.beginPath(); ctx.ellipse(cx + dx * r, cy + dy * r, rx * r, ry * r, 0, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
    };
    const pts = Array.from({ length: 70 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      s: Math.random() * 3 + 1, v: Math.random() * .35 + .08, d: (Math.random() - .5) * .25,
      a: Math.random() * .18 + .03, t: Math.random() < .28 ? 'p' : 's', ph: Math.random() * Math.PI * 2,
      pink: Math.random() < .25,
    }));
    const tick = () => {
      ctx.clearRect(0, 0, W, H); frame++;
      for (const p of pts) {
        p.y -= p.v; p.x += p.d;
        if (p.y < -20) { p.y = H + 20; p.x = Math.random() * W; }
        if (p.x < -20) p.x = W + 20; if (p.x > W + 20) p.x = -20;
        if (p.t === 'p') paw(p.x, p.y, p.s * 2.2, p.a * .55);
        else {
          ctx.globalAlpha = p.a * (.55 + .45 * Math.sin(frame * .018 + p.ph));
          ctx.fillStyle = p.pink ? '#FF6BF0' : '#B0B0D8';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.s * .45, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);
  return <canvas id="bg-canvas" ref={ref} />;
}
