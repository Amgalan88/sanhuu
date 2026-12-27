// Тооно: голд нь тэнгэр ба ганц тоо, эргэн тойронд нь сарын өдөр бүрийн унь.
// Унийн будагдсан урт = тэр өдрийн зарлага. Тасархай цагираг = өдрийн хэмжээ.

const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** 'season' бол сараар: 12–2 цас, 3–5 бороо, 6–8 нар, 9–11 навч */
export const skyOf = (pref, month = new Date().getMonth() + 1) => (pref !== 'season' ? pref
  : [12, 1, 2].includes(month) ? 'snow' : month <= 5 ? 'rain' : month <= 8 ? 'sun' : 'leaf');

const SKY = (h) => (document.documentElement.dataset.mode === 'warm' ? (h < 7 || h >= 20 ? ['#33261A', '#5A4229'] : ['#5C4327', '#87602F']) : h < 5 || h >= 21 ? ['#0B1433', '#22306B'] : h < 8 ? ['#2F4A8C', '#A65A52'] : h < 17 ? ['#114F98', '#2A74BB'] : ['#2A2C68', '#9C4562']);

export function toono(el, { onDay } = {}) {
  el.innerHTML = '<div class="felt"></div><canvas aria-hidden="true"></canvas><div class="crown"></div><div class="mid"><span class="l1"></span><b></b><span class="l2"></span></div>';
  const [svg, top] = ['.felt', '.crown'].map((q) => el.querySelector(q).appendChild(document.createElementNS(NS, 'svg')));   // унь захдаа бүдгэрнэ, цагираг бүдгэрэхгүй
  const cv = el.querySelector('canvas'), g = cv.getContext('2d'), mid = el.querySelector('.mid');
  let o = { days: [], today: 0, pay: 0, limit: 1, text: ['', '', ''], sky: 'snow' }, sel = 0, back = 0, geo = null, parts = [], raf = 0, seen = true;

  const pt = (a, r) => [geo.cx + Math.cos(a) * r, geo.cy + Math.sin(a) * r];
  const ang = (d) => -Math.PI / 2 + ((d - 1) * 2 * Math.PI) / o.days.length;
  const pole = (d, r0, r1, cls) => {
    const a = ang(d), k = (r) => 2.3 + (r - geo.out) * 0.016, n = [Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2)];
    const [x0, y0] = pt(a, r0), [x1, y1] = pt(a, r1), p = (x, y, w) => `${(x + n[0] * w).toFixed(1)},${(y + n[1] * w).toFixed(1)}`;
    return `<polygon class="${cls}" points="${p(x0, y0, k(r0))} ${p(x1, y1, k(r1))} ${p(x1, y1, -k(r1))} ${p(x0, y0, -k(r0))}"/>`;
  };

  function draw() {
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !o.days.length) return;
    const R = Math.min(W * 0.285, H * 0.31, 168);
    geo = { W, H, cx: W / 2, cy: H * 0.49, R, out: R + 19, unit: R * 0.4 };
    const far = Math.hypot(W / 2, H * 0.6) + 20, { cx, cy, out, unit } = geo;
    for (const x of [svg, top]) x.setAttribute('viewBox', `0 0 ${W} ${H}`);
    let s = '', c = '';
    o.days.forEach((v, i) => {
      const d = i + 1, f = Math.min(v / o.limit, 1.9);
      s += pole(d, out, far, d === o.today ? 'wood now' : d === o.pay ? 'wood pay' : 'wood');
      if (v > 0) s += pole(d, out, out + Math.max(4, Math.min(f, 1) * unit), 'paint');
      if (f > 1) s += pole(d, out + unit, out + f * unit, 'over');
    });
    s += `<circle class="limit" cx="${cx}" cy="${cy}" r="${out + unit}"/>`;
    if (o.pay > o.today) { const [x, y] = pt(ang(o.pay), out + unit * 0.5); s += `<circle class="coin" cx="${x}" cy="${y}" r="7"/>`; }   // орлого орох өдөр
    for (const d of new Set([o.today, sel].filter(Boolean))) {
      // Захад тасрахгүй: дэлгэц дотор барина
      const q0 = pt(ang(d), out + unit * 2.25), x = Math.max(24, Math.min(W - 24, q0[0])), y = Math.max(d === sel ? 24 : 60, Math.min(H - 40, q0[1]));
      c += `<g class="tag ${d === sel ? 'sel' : ''}"><circle cx="${x}" cy="${y}" r="15"/><text x="${x}" y="${y}" dy=".36em">${d}</text></g>`;
    }
    s += `<circle class="shade" cx="${cx + 5}" cy="${cy + 9}" r="${R + 17}"/>`;
    c = `<circle class="rim" cx="${cx}" cy="${cy}" r="${R + 8}"/><circle class="rim2" cx="${cx}" cy="${cy}" r="${R + 15.5}"/><circle class="orn" cx="${cx}" cy="${cy}" r="${R + 8}"/><circle class="rim3" cx="${cx}" cy="${cy}" r="${R + 1}"/>` + c;
    svg.innerHTML = s; top.innerHTML = c;
    const q = Math.min(2, devicePixelRatio || 1), D = R * 2;
    if (cv.width !== Math.round(D * q)) { cv.width = cv.height = Math.round(D * q); cv.style.width = cv.style.height = `${D}px`; seed(); }
    cv.style.left = mid.style.left = `${cx - R}px`;
    cv.style.top = mid.style.top = `${cy - R}px`;
    mid.style.width = mid.style.height = `${D}px`;
    g.setTransform(q, 0, 0, q, 0, 0);
    words();
    paint(0);
  }

  function words() {
    if (!geo) return;
    const t = sel ? onDay(sel) : o.text, b = mid.querySelector('b');
    mid.querySelector('.l1').textContent = t[0];
    b.textContent = t[1];
    mid.querySelector('.l2').textContent = t[2];
    b.style.fontSize = `${Math.min(geo.R * 0.46, (geo.R * 1.52) / (t[1].length * 0.56))}px`;
    el.setAttribute('aria-valuenow', sel || o.today);
    el.setAttribute('aria-valuetext', t.join(' '));
  }

  // ---------- Тооноор харагдах тэнгэр ----------
  const rnd = (a, b) => a + Math.random() * (b - a);
  function seed() {
    const D = (geo?.R || 100) * 2, n = { snow: 34, rain: 30, leaf: 9, sun: 0, none: 0 }[o.sky] ?? 0;
    parts = Array.from({ length: n }, () => ({ x: rnd(0, D), y: rnd(0, D), r: rnd(1.2, 3), v: rnd(10, 26), a: rnd(0.35, 0.8), p: rnd(0, 6.3), c: Math.floor(rnd(0, 3)) }));
  }
  function paint(dt) {
    if (!geo) return;
    const D = geo.R * 2, h = new Date().getHours(), [c0, c1] = SKY(h), t = performance.now() / 1000;
    const lg = g.createLinearGradient(0, 0, D * 0.3, D);
    lg.addColorStop(0, c0); lg.addColorStop(1, c1);
    g.fillStyle = lg; g.fillRect(0, 0, D, D);
    const night = h < 5 || h >= 21;
    if (night) for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(255,255,255,${0.35 + 0.3 * Math.sin(t + i)})`; g.fillRect((i * 97) % D, (i * 53) % D, 1.6, 1.6); }
    if (o.sky === 'sun' || (o.sky === 'none' && !night)) { g.fillStyle = 'rgba(255,214,120,.95)'; g.beginPath(); g.arc(D * 0.76, D * 0.17, D * 0.075, 0, 7); g.fill(); }
    // Хавтгай үүл
    g.fillStyle = `rgba(255,255,255,${night ? 0.06 : 0.13})`;
    for (const [bx, y, s, v] of [[0.1, 0.84, 1, 3], [0.7, 0.9, 1.3, 2], [0.55, 0.12, 0.7, 4]]) {
      const x = ((bx * D + t * v) % (D * 1.5)) - D * 0.25;
      g.beginPath(); g.ellipse(x, y * D, D * 0.2 * s, D * 0.035 * s, 0, 0, 7); g.ellipse(x + D * 0.05 * s, y * D - D * 0.03 * s, D * 0.1 * s, D * 0.045 * s, 0, 0, 7); g.fill();
    }
    for (const p of parts) {
      p.p += dt;
      if (o.sky === 'snow') { p.y += p.v * dt; p.x += Math.sin(p.p) * 7 * dt; g.fillStyle = `rgba(255,255,255,${p.a})`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill(); }
      else if (o.sky === 'rain') { p.y += p.v * 11 * dt; p.x -= 20 * dt; g.strokeStyle = `rgba(215,232,255,${p.a * 0.7})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 1.5, p.y + 11); g.stroke(); }
      else { p.y += p.v * dt; p.x += (6 + Math.sin(p.p) * 16) * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.p); g.globalAlpha = 0.8; g.fillStyle = ['#F0A23B', '#E4572E', '#C9421D'][p.c]; g.beginPath(); g.moveTo(0, -8); g.quadraticCurveTo(6, -2, 0, 8); g.quadraticCurveTo(-6, -2, 0, -8); g.fill(); g.restore(); }
      if (p.y > D + 12) { p.y = -12; p.x = rnd(0, D); }
      if (p.x < -12) p.x = D + 10; else if (p.x > D + 12) p.x = -10;
    }
  }
  let last = 0;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return;
    paint(Math.min(0.08, (now - last) / 1000)); last = now;
  };
  const run = () => { cancelAnimationFrame(raf); if (!calm.matches && seen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } };

  // ---------- Өдөр гүйлгэж харах ----------
  const pickDay = (d) => { sel = d && d <= o.today && d !== sel ? d : d === sel ? sel : 0; clearTimeout(back); if (sel) back = setTimeout(() => { sel = 0; draw(); }, 6000); draw(); };
  const at = (e) => {
    const r = el.getBoundingClientRect(), x = e.clientX - r.left - geo.cx, y = e.clientY - r.top - geo.cy;
    if (Math.hypot(x, y) < geo.R + 6) return 0;
    let a = Math.atan2(y, x) + Math.PI / 2; if (a < 0) a += 2 * Math.PI;
    return (Math.round((a / (2 * Math.PI)) * o.days.length) % o.days.length) + 1;
  };
  if (onDay) {
    el.tabIndex = 0; el.setAttribute('role', 'slider'); el.setAttribute('aria-valuemin', 1);
    el.addEventListener('click', (e) => geo && pickDay(at(e)));
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && geo) { const d = at(e); if (d !== sel && d <= o.today) pickDay(d); } });
    el.addEventListener('pointerleave', () => sel && pickDay(0));
    el.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!k) { if (e.key === 'Escape') pickDay(0); return; }
      e.preventDefault(); const d = (sel || o.today) + k; if (d >= 1 && d <= o.today) pickDay(d);
    });
  } else el.setAttribute('role', 'img');

  const ro = new ResizeObserver(draw); ro.observe(el);
  const io = new IntersectionObserver(([x]) => { seen = x.isIntersecting; run(); }); io.observe(el);
  const vis = () => run(); document.addEventListener('visibilitychange', vis); calm.addEventListener('change', vis);
  return {
    set(next) { const s = next.sky && next.sky !== o.sky; o = { ...o, ...next }; el.setAttribute('aria-valuemax', o.today || 1); if (s) seed(); draw(); run(); },
    say(text) { o.text = text; if (!sel) words(); },
    off() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis); clearTimeout(back); },
  };
}
