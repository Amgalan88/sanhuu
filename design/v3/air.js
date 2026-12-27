// Нүүрний дээд хэсгийн бүдэг улирал: цас, бороо, нар, навч. Агуулгын ард, товч халхлахгүй.
export const skyOf = (pref, m) => (pref !== 'season' ? pref : [12, 1, 2].includes(m) ? 'snow' : m < 6 ? 'rain' : m < 9 ? 'sun' : 'leaf');
export function air(cv, kind) {
  if (!cv || kind === 'none') return () => {};
  const c = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches, dark = document.documentElement.dataset.mode === 'dark';
  let w = 0, h = 0, raf = 0, last = 0, P = [];
  const col = { snow: dark ? '#dfeae5' : '#8fb3c9', rain: dark ? '#86aecb' : '#7fa9c6', leaf: '#d2873a', sun: '#f3c04b' }[kind];
  const fit = () => { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); w = r.width; h = r.height; cv.width = w * d; cv.height = h * d; c.setTransform(d, 0, 0, d, 0, 0);
    P = Array.from({ length: kind === 'sun' ? 0 : Math.min(36, Math.round(w / (kind === 'leaf' ? 34 : 14))) }, () => ({ x: Math.random() * w, y: Math.random() * h, s: 0.5 + Math.random(), a: Math.random() * 6.3 })); };
  const draw = (k) => {
    c.clearRect(0, 0, w, h);
    if (kind === 'sun') { const g = c.createRadialGradient(w * 0.86, -20, 0, w * 0.86, -20, 300); g.addColorStop(0, `${col}${dark ? '55' : '77'}`); g.addColorStop(1, `${col}00`); c.fillStyle = g; c.fillRect(0, 0, w, h); return; }
    c.fillStyle = c.strokeStyle = col;
    for (const p of P) {
      p.a += 0.02 * k; p.y += p.s * k * (kind === 'rain' ? 7 : 0.55); p.x += kind === 'rain' ? -0.8 * k : Math.sin(p.a) * 0.35 * k;
      if (p.y > h) { p.y = -10; p.x = Math.random() * w; }
      c.globalAlpha = 0.2 + p.s * 0.2;
      if (kind === 'snow') { c.beginPath(); c.arc(p.x, p.y, 1 + p.s * 1.7, 0, 7); c.fill(); }
      else if (kind === 'rain') { c.lineWidth = 1.2; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - 1.6, p.y + 12 * p.s); c.stroke(); }
      else { c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.beginPath(); c.ellipse(0, 0, 6 * p.s, 2.8 * p.s, 0, 0, 7); c.fill(); c.restore(); }
    }
    c.globalAlpha = 1;
  };
  const loop = (t) => { raf = requestAnimationFrame(loop); if (t - last < 32 || document.hidden || scrollY > 330) return; draw(Math.min(3, (t - last) / 16)); last = t; };
  const ro = new ResizeObserver(() => { fit(); draw(1); }); ro.observe(cv); fit(); draw(1);
  if (!still && kind !== 'sun') raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); ro.disconnect(); };
}
