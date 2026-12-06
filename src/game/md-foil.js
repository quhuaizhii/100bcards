/**
 * 游戏王 Master Duel 三档全息（✦ 闪卡 / ❖ 碎卡 / 💎 碎闪）程序化 Canvas 镀层引擎
 * - 💎 碎闪 (shatter)：235 片高密几何碎裂水晶 + 受光细棱线 + 彩虹斜扫带 + 44 颗星芒 + 边缘反光
 * - ❖ 碎卡 (cracked)：115 片大块冰裂水晶切面 + 清脆银青棱线高光 + 14 颗微星芒 + 边缘银光
 * - ✦ 闪卡 (holo)：丝滑全息彩虹斜扫带 + 18 颗精致微星芒 + 圆角暖金流光边（无碎裂切面）
 * - 插画区炫酷折射，文字区仅保留极轻细线或零遮挡，确保正文 100% 锐利可读
 */

const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getFoilMode(el) {
  if (!el) return null;
  if (el.classList.contains('cyber-foil-shatter')) return 'shatter';
  if (el.classList.contains('cyber-foil-cracked')) return 'cracked';
  if (el.classList.contains('cyber-foil-holo')) return 'holo';
  return null;
}

const polyArea = (p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return Math.abs(a) / 2;
};

const centroid = (p) => {
  let x = 0;
  let y = 0;
  for (const v of p) { x += v[0]; y += v[1]; }
  return [x / p.length, y / p.length];
};

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function buildShards(W, H, count, seed) {
  const baseAngles = [0.42, 1.05, 1.75, 2.5];
  const r = mulberry32(seed);
  const polys = [[[0, 0], [W, 0], [W, H], [0, H]]];
  let guard = 0;
  while (polys.length < count && guard++ < count * 8) {
    let bi = 0;
    let ba = -1;
    for (let i = 0; i < polys.length; i++) {
      const a = polyArea(polys[i]);
      if (a > ba) { ba = a; bi = i; }
    }
    if (r() < 0.3) bi = (r() * polys.length) | 0;
    const p = polys[bi];
    const c = centroid(p);
    const rad = Math.sqrt(polyArea(p));
    const ang = baseAngles[(r() * baseAngles.length) | 0] + (r() - 0.5) * 0.5;
    const nx = Math.cos(ang);
    const ny = Math.sin(ang);
    const ox = c[0] + (r() - 0.5) * rad * 0.7;
    const oy = c[1] + (r() - 0.5) * rad * 0.7;
    const A = [];
    const B = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const da = (a[0] - ox) * nx + (a[1] - oy) * ny;
      const db = (b[0] - ox) * nx + (b[1] - oy) * ny;
      if (da >= 0) A.push(a);
      if (da <= 0) B.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const t = da / (da - db);
        const x = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        A.push(x);
        B.push(x);
      }
    }
    if (A.length >= 3 && B.length >= 3 && polyArea(A) > 8 && polyArea(B) > 8) {
      polys.splice(bi, 1, A, B);
    }
  }
  return polys.map((p) => {
    const c = centroid(p);
    let rad = 0;
    for (const v of p) rad = Math.max(rad, Math.hypot(v[0] - c[0], v[1] - c[1]));
    const path = new Path2D();
    p.forEach((v, i) => (i ? path.lineTo(v[0], v[1]) : path.moveTo(v[0], v[1])));
    path.closePath();
    return {
      path,
      cx: c[0],
      cy: c[1],
      rad,
      tx: r() * 2 - 1,
      ty: r() * 2 - 1,
      ph: r(),
      ang: baseAngles[(r() * 4) | 0] + (r() - 0.5) * 0.9,
      lit: 0,
      hue: 0,
    };
  });
}

let activeBigFoilDispose = null;

/**
 * 为大卡（支持 ✦ 闪卡 / ❖ 碎卡 / 💎 碎闪全三档）挂载 60fps 程序化镀层
 */
export function attachMdFoilToCard(cardEl) {
  if (activeBigFoilDispose) {
    activeBigFoilDispose();
    activeBigFoilDispose = null;
  }
  const mode = getFoilMode(cardEl);
  if (!cardEl || !mode) {
    cardEl?.classList.remove('has-md-foil');
    return;
  }
  const inner = cardEl.querySelector('.card-inner');
  const portraitEl = cardEl.querySelector('.portrait');
  if (!inner) return;

  inner.querySelectorAll('.md-foil-host, .md-foil-glare').forEach((n) => n.remove());

  const rect = inner.getBoundingClientRect();
  const W = Math.max(240, Math.round(rect.width || 340));
  const H = Math.max(360, Math.round(rect.height || 540));
  const pRect = portraitEl?.getBoundingClientRect();
  const ART_H = pRect && pRect.height > 40 ? Math.round(pRect.bottom - rect.top) : Math.round(H * 0.36);
  const RAD = 14;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  const host = document.createElement('div');
  host.className = `md-foil-host md-mode-${mode}`;
  host.setAttribute('aria-hidden', 'true');

  const mk = (cls) => {
    const cv = document.createElement('canvas');
    cv.className = cls;
    cv.width = W * DPR;
    cv.height = H * DPR;
    host.appendChild(cv);
    return cv;
  };
  const tint = mk('md-foil-tint');
  const lit = mk('md-foil-lit');
  const c1 = tint.getContext('2d');
  const c2 = lit.getContext('2d');

  const glare = document.createElement('div');
  glare.className = 'md-foil-glare';
  glare.setAttribute('aria-hidden', 'true');
  glare.style.setProperty('--md-art-h', `${ART_H}px`);

  inner.appendChild(host);
  inner.appendChild(glare);
  cardEl.classList.add('has-md-foil');

  const fine = mode === 'shatter' ? 0.56 : 0.32;
  const disp = mode === 'shatter' ? 0.68 : 0.45;
  const shards = mode === 'holo'
    ? []
    : buildShards(W, H, mode === 'shatter' ? 235 : 112, mode === 'shatter' ? 20261206 : 20260711);
  const rnd = mulberry32(mode === 'shatter' ? 20261206 : 19980512);
  const sparkCount = mode === 'shatter' ? 44 : mode === 'holo' ? 20 : 14;
  const sparks = Array.from({ length: sparkCount }, () => ({
    x: rnd() * W,
    y: rnd() * ART_H,
    ph: rnd(),
    size: 2.6 + rnd() * (mode === 'shatter' ? 4.2 : 3.0),
  }));

  // 监听静止外层容器 #cardStage，彻底避免因卡片倾斜变形引发的边缘抖动
  const listenEl = cardEl.closest('#cardStage') || cardEl;
  let hovering = false;
  const target = { lx: 0, ly: 0, tx: 0, ty: 0 };
  const cur = { lx: 0, ly: 0, tx: 0, ty: 0 };
  let rafId = 0;
  let disposed = false;

  const onMove = (e) => {
    const r = listenEl.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    hovering = true;
    target.lx = nx;
    target.ly = ny;
    target.tx = nx;
    target.ty = ny;
    glare.style.setProperty('--mx', `${((nx + 1) * 50).toFixed(1)}%`);
    glare.style.setProperty('--my', `${((ny + 1) * 50).toFixed(1)}%`);
  };

  const onLeave = () => {
    hovering = false;
  };

  listenEl.addEventListener('pointermove', onMove);
  listenEl.addEventListener('pointerleave', onLeave);

  function renderFrame(ts) {
    if (disposed || !host.isConnected) {
      dispose();
      return;
    }
    const time = ts / 1000;
    if (!hovering) {
      target.lx = Math.sin(time * 0.72) * 0.78;
      target.ly = Math.cos(time * 0.54) * 0.52;
      target.tx = target.lx * 0.35;
      target.ty = target.ly * 0.35;
      glare.style.setProperty('--mx', `${(50 + target.lx * 38).toFixed(1)}%`);
      glare.style.setProperty('--my', `${(30 + target.ly * 26).toFixed(1)}%`);
    }

    const k = REDUCED ? 1 : 0.16;
    cur.lx = lerp(cur.lx, target.lx, k);
    cur.ly = lerp(cur.ly, target.ly, k);
    cur.tx = lerp(cur.tx, target.tx, k);
    cur.ty = lerp(cur.ty, target.ty, k);

    const Lx = cur.lx;
    const Ly = cur.ly;
    c1.setTransform(DPR, 0, 0, DPR, 0, 0);
    c1.clearRect(0, 0, W, H);
    c2.setTransform(DPR, 0, 0, DPR, 0, 0);
    c2.clearRect(0, 0, W, H);

    if (mode === 'shatter') {
      for (const s of shards) {
        const dx = s.tx - Lx * 1.5;
        const dy = s.ty - Ly * 1.5;
        s.lit = Math.exp(-(dx * dx + dy * dy) * 7);
        s.hue = fract(s.ph * 0.35 + (dx * 0.9 + dy * 0.6) * (0.45 + disp * 1.5) + 0.35);
      }

      c1.save();
      c1.beginPath();
      c1.rect(0, 0, W, ART_H);
      c1.clip();
      for (const s of shards) {
        c1.fillStyle = `hsla(${(s.hue * 360) | 0},94%,56%,${(0.06 + 0.44 * s.lit).toFixed(3)})`;
        c1.fill(s.path);
      }
      const gap = lerp(5.2, 2.2, fine);
      for (const s of shards) {
        if (s.lit < 0.3) continue;
        c1.save();
        c1.clip(s.path);
        c1.translate(s.cx, s.cy);
        c1.rotate(s.ang);
        const n = Math.ceil(s.rad / gap);
        for (let m = -n; m <= n; m++) {
          const t = m / Math.max(1, n);
          const hue = fract(s.ph + t * (0.2 + 0.5 * disp) + Lx * 0.4 + Ly * 0.25);
          c1.fillStyle = `hsla(${(hue * 360) | 0},100%,62%,${(0.62 * s.lit).toFixed(3)})`;
          c1.fillRect(-s.rad, m * gap, s.rad * 2, Math.max(0.7, gap * 0.42));
        }
        c1.restore();
      }
      c1.lineWidth = 0.9;
      for (const s of shards) {
        c1.strokeStyle = `hsla(${(s.hue * 360) | 0},85%,72%,${(0.28 + 0.5 * s.lit).toFixed(3)})`;
        c1.stroke(s.path);
      }
      c1.restore();

      c1.save();
      c1.beginPath();
      c1.rect(0, ART_H, W, H - ART_H);
      c1.clip();
      c1.lineWidth = 0.7;
      for (const s of shards) {
        c1.strokeStyle = `hsla(${(s.hue * 360) | 0},55%,42%,0.11)`;
        c1.stroke(s.path);
      }
      c1.restore();

      c2.save();
      c2.beginPath();
      c2.rect(0, 0, W, ART_H);
      c2.clip();
      for (const s of shards) {
        if (s.lit < 0.12) continue;
        c2.fillStyle = `hsla(${(s.hue * 360) | 0},100%,74%,${(s.lit * s.lit * 0.88).toFixed(3)})`;
        c2.fill(s.path);
      }
    } else if (mode === 'cracked') {
      // ❖ 碎卡：清脆冰裂水晶切面（银蓝/冰白/淡金冷峻折光，区别于碎闪彩虹狂闪）
      for (const s of shards) {
        const dx = s.tx - Lx * 1.35;
        const dy = s.ty - Ly * 1.35;
        s.lit = Math.exp(-(dx * dx + dy * dy) * 6.2);
        s.hue = fract(0.54 + (s.ph - 0.5) * 0.16 + dx * 0.14);
      }
      c1.save();
      c1.beginPath();
      c1.rect(0, 0, W, ART_H);
      c1.clip();
      for (const s of shards) {
        c1.fillStyle = `hsla(${(s.hue * 360) | 0},58%,72%,${(0.04 + 0.28 * s.lit).toFixed(3)})`;
        c1.fill(s.path);
      }
      c1.lineWidth = 0.95;
      for (const s of shards) {
        c1.strokeStyle = `hsla(${(s.hue * 360) | 0},70%,84%,${(0.24 + 0.52 * s.lit).toFixed(3)})`;
        c1.stroke(s.path);
      }
      c1.restore();

      c1.save();
      c1.beginPath();
      c1.rect(0, ART_H, W, H - ART_H);
      c1.clip();
      c1.lineWidth = 0.6;
      for (const s of shards) {
        c1.strokeStyle = 'rgba(130, 155, 185, 0.1)';
        c1.stroke(s.path);
      }
      c1.restore();

      c2.save();
      c2.beginPath();
      c2.rect(0, 0, W, ART_H);
      c2.clip();
      for (const s of shards) {
        if (s.lit < 0.22) continue;
        c2.fillStyle = `rgba(225, 246, 255, ${(s.lit * s.lit * 0.65).toFixed(3)})`;
        c2.fill(s.path);
      }
    } else {
      // ✦ 闪卡：无碎裂切面，丝滑全息彩虹扫光带 + 柔和光泽
      c2.save();
      c2.beginPath();
      c2.rect(0, 0, W, ART_H);
      c2.clip();
    }

    // 彩虹斜扫带（碎闪浓烈 / 闪卡丝滑 / 碎卡清冷淡银扫光）
    const bx = (Lx + Ly) * 150;
    const g = c2.createLinearGradient(
      W / 2 + bx * 0.7071 - 200 * 0.7071,
      H / 2 + bx * 0.7071 - 200 * 0.7071,
      W / 2 + bx * 0.7071 + 200 * 0.7071,
      H / 2 + bx * 0.7071 + 200 * 0.7071,
    );
    const bandAlpha = mode === 'shatter' ? 0.58 : mode === 'holo' ? 0.46 : 0.28;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const env = Math.exp(-Math.pow((t - 0.5) / 0.22, 2));
      const sat = mode === 'cracked' ? 45 : 100;
      const light = mode === 'cracked' ? 84 : 62;
      g.addColorStop(
        t,
        `hsla(${(fract(0.5 + (t - 0.5) * 1.2 * (0.5 + disp)) * 360) | 0},${sat}%,${light}%,${(env * bandAlpha * (0.4 + 0.6 * disp)).toFixed(3)})`,
      );
    }
    c2.fillStyle = g;
    c2.fillRect(0, 0, W, ART_H);

    // 星芒闪点
    c2.globalCompositeOperation = 'lighter';
    for (const sp of sparks) {
      const b = Math.pow(Math.max(0, Math.sin(sp.ph * 61 + cur.tx * 7 + cur.ty * 9 + time * 0.9 + sp.ph * 20)), 40);
      if (b < 0.04) continue;
      const r = sp.size * (0.6 + b);
      c2.fillStyle = `rgba(255,252,240,${(b * (mode === 'shatter' ? 0.95 : 0.78)).toFixed(3)})`;
      c2.fillRect(sp.x - r, sp.y - 0.5, r * 2, 1);
      c2.fillRect(sp.x - 0.5, sp.y - r, 1, r * 2);
      c2.fillRect(sp.x - 1, sp.y - 1, 2, 2);
    }
    c2.restore();

    // 圆角边缘反光
    const eg = c2.createLinearGradient(
      W / 2 + Lx * W * 0.5,
      H / 2 + Ly * H * 0.5,
      W / 2 - Lx * W * 0.5,
      H / 2 - Ly * H * 0.5,
    );
    const edgeColor = mode === 'cracked' ? '210,242,255' : '255,250,235';
    eg.addColorStop(0, `rgba(${edgeColor},${mode === 'shatter' ? 0.88 : 0.65})`);
    eg.addColorStop(0.55, `rgba(${edgeColor},0.12)`);
    eg.addColorStop(1, `rgba(${edgeColor},0)`);
    c2.lineWidth = mode === 'shatter' ? 2.4 : 1.8;
    c2.strokeStyle = eg;
    roundRectPath(c2, 1.4, 1.4, W - 2.8, H - 2.8, RAD - 1.4);
    c2.stroke();

    if (!REDUCED) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    listenEl.removeEventListener('pointermove', onMove);
    listenEl.removeEventListener('pointerleave', onLeave);
    host.remove();
    glare.remove();
  }

  activeBigFoilDispose = dispose;
  rafId = requestAnimationFrame(renderFrame);
}

/**
 * 为图鉴小卡（全三档：碎闪 / 碎卡 / 闪卡）按需挂载轻量 Canvas 镀层
 */
export function attachMdFoilToBinderCards(root = document) {
  const cards = root.querySelectorAll('.binder-card.cyber-foil-shatter, .binder-card.cyber-foil-cracked, .binder-card.cyber-foil-holo');
  cards.forEach((cardEl, idx) => {
    if (cardEl.dataset.mdFoilBound === '1') return;
    const mode = getFoilMode(cardEl);
    if (!mode) return;
    cardEl.dataset.mdFoilBound = '1';

    const rect = cardEl.getBoundingClientRect();
    const W = Math.max(120, Math.round(rect.width || 168));
    const H = Math.max(150, Math.round(rect.height || 200));
    const pEl = cardEl.querySelector('.thumb, .binder-portrait');
    const ART_H = pEl ? Math.max(60, Math.round(pEl.getBoundingClientRect().height || H * 0.54)) : Math.round(H * 0.54);

    const host = document.createElement('div');
    host.className = `md-foil-host md-foil-mini md-mode-${mode}`;
    host.setAttribute('aria-hidden', 'true');
    const cv = document.createElement('canvas');
    cv.className = 'md-foil-lit';
    cv.width = W;
    cv.height = H;
    host.appendChild(cv);
    cardEl.appendChild(host);
    cardEl.classList.add('has-md-foil');

    const ctx = cv.getContext('2d');
    const shards = mode === 'holo' ? [] : buildShards(W, H, mode === 'shatter' ? 68 : 40, 991 + idx * 37);

    const paint = (Lx, Ly) => {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, ART_H);
      ctx.clip();
      if (mode === 'shatter') {
        for (const s of shards) {
          const dx = s.tx - Lx * 1.4;
          const dy = s.ty - Ly * 1.4;
          const litVal = Math.exp(-(dx * dx + dy * dy) * 6.5);
          const hue = fract(s.ph * 0.35 + (dx * 0.9 + dy * 0.6) * 1.3 + 0.35);
          if (litVal > 0.14) {
            ctx.fillStyle = `hsla(${(hue * 360) | 0},100%,72%,${(litVal * 0.65).toFixed(3)})`;
            ctx.fill(s.path);
          }
          ctx.lineWidth = 0.7;
          ctx.strokeStyle = `hsla(${(hue * 360) | 0},90%,74%,${(0.2 + 0.45 * litVal).toFixed(3)})`;
          ctx.stroke(s.path);
        }
      } else if (mode === 'cracked') {
        for (const s of shards) {
          const dx = s.tx - Lx * 1.3;
          const dy = s.ty - Ly * 1.3;
          const litVal = Math.exp(-(dx * dx + dy * dy) * 6.0);
          if (litVal > 0.22) {
            ctx.fillStyle = `rgba(218, 244, 255, ${(litVal * 0.48).toFixed(3)})`;
            ctx.fill(s.path);
          }
          ctx.lineWidth = 0.75;
          ctx.strokeStyle = `rgba(198, 232, 255, ${(0.22 + 0.42 * litVal).toFixed(3)})`;
          ctx.stroke(s.path);
        }
      } else {
        // ✦ 闪卡小卡：柔和斜扫彩虹光带
        const shift = (Lx + Ly) * 48;
        const g = ctx.createLinearGradient(shift - 30, 0, W + shift + 30, ART_H);
        g.addColorStop(0.15, 'rgba(90, 238, 255, 0)');
        g.addColorStop(0.38, 'rgba(90, 238, 255, 0.34)');
        g.addColorStop(0.50, 'rgba(255, 132, 230, 0.34)');
        g.addColorStop(0.62, 'rgba(255, 234, 128, 0.36)');
        g.addColorStop(0.85, 'rgba(255, 234, 128, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, ART_H);
      }
      ctx.restore();

      if (shards.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, ART_H, W, H - ART_H);
        ctx.clip();
        ctx.lineWidth = 0.55;
        for (const s of shards) {
          ctx.strokeStyle = mode === 'cracked' ? 'rgba(130, 155, 185, 0.08)' : `hsla(${(s.ph * 360) | 0},55%,45%,0.1)`;
          ctx.stroke(s.path);
        }
        ctx.restore();
      }
    };

    paint(0.28, -0.22);
    cardEl.addEventListener('pointermove', (e) => {
      const r = cardEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      paint(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    });
    cardEl.addEventListener('pointerleave', () => paint(0.28, -0.22));
  });
}
