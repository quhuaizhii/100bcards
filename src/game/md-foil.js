/**
 * 游戏王 Master Duel 镜碎 / 碎闪（Royal Finish）程序化 Canvas 镀层引擎
 * - 抽离自对比验证的左卡方案（BSP 几何碎裂水晶切面 + overlay/screen 双层 Canvas + 星芒 + CSS 追光）
 * - 自适应任意卡片宽高与插画区高度，圆角严密贴合，pointer-events: none 绝不阻挡点击
 * - 插画区炫酷高光折射，文字区仅保留极轻棱镜细线，确保正文 100% 锐利可读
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
 * 为大卡（#personCard.cyber-foil-shatter）挂载实时 60fps 几何碎裂水晶镜碎镀层
 */
export function attachMdFoilToCard(cardEl) {
  if (activeBigFoilDispose) {
    activeBigFoilDispose();
    activeBigFoilDispose = null;
  }
  if (!cardEl || !cardEl.classList.contains('cyber-foil-shatter')) {
    cardEl?.classList.remove('has-md-foil');
    return;
  }
  const inner = cardEl.querySelector('.card-inner');
  const portraitEl = cardEl.querySelector('.portrait');
  if (!inner) return;

  // 清理旧层
  inner.querySelectorAll('.md-foil-host, .md-foil-glare').forEach((n) => n.remove());

  const rect = inner.getBoundingClientRect();
  const W = Math.max(240, Math.round(rect.width || 340));
  const H = Math.max(360, Math.round(rect.height || 540));
  const pRect = portraitEl?.getBoundingClientRect();
  const ART_H = pRect && pRect.height > 40 ? Math.round(pRect.bottom - rect.top) : Math.round(H * 0.36);
  const RAD = 14;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  const host = document.createElement('div');
  host.className = 'md-foil-host';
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

  const fine = 0.56;
  const disp = 0.68;
  const shards = buildShards(W, H, 235, 20261206);
  const rnd = mulberry32(20261206);
  const sparks = Array.from({ length: 44 }, () => ({
    x: rnd() * W,
    y: rnd() * ART_H,
    ph: rnd(),
    size: 3 + rnd() * 4.2,
  }));

  let hovering = false;
  const target = { lx: 0, ly: 0, tx: 0, ty: 0 };
  const cur = { lx: 0, ly: 0, tx: 0, ty: 0 };
  let rafId = 0;
  let disposed = false;

  const onMove = (e) => {
    const r = cardEl.getBoundingClientRect();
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

  cardEl.addEventListener('pointermove', onMove);
  cardEl.addEventListener('pointerleave', onLeave);

  function renderFrame(ts) {
    if (disposed || !host.isConnected) {
      dispose();
      return;
    }
    const time = ts / 1000;
    if (!hovering) {
      // 移开后自动优雅扫光，保持碎闪生命力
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

    for (const s of shards) {
      const dx = s.tx - Lx * 1.5;
      const dy = s.ty - Ly * 1.5;
      s.lit = Math.exp(-(dx * dx + dy * dy) * 7);
      s.hue = fract(s.ph * 0.35 + (dx * 0.9 + dy * 0.6) * (0.45 + disp * 1.5) + 0.35);
    }

    // 1. 着色层（overlay）：插画区切面底色 + 受光细棱线 + 棱镜描边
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

    // 文字区：只留极轻棱镜细线，绝不糊正文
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

    // 2. 高光层（screen）：受光闪片 + 彩虹斜扫带 + 44 颗星芒 + 圆角边缘反光
    c2.save();
    c2.beginPath();
    c2.rect(0, 0, W, ART_H);
    c2.clip();
    for (const s of shards) {
      if (s.lit < 0.12) continue;
      c2.fillStyle = `hsla(${(s.hue * 360) | 0},100%,74%,${(s.lit * s.lit * 0.88).toFixed(3)})`;
      c2.fill(s.path);
    }
    const bx = (Lx + Ly) * 150;
    const g = c2.createLinearGradient(
      W / 2 + bx * 0.7071 - 200 * 0.7071,
      H / 2 + bx * 0.7071 - 200 * 0.7071,
      W / 2 + bx * 0.7071 + 200 * 0.7071,
      H / 2 + bx * 0.7071 + 200 * 0.7071,
    );
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const env = Math.exp(-Math.pow((t - 0.5) / 0.22, 2));
      g.addColorStop(
        t,
        `hsla(${(fract(0.5 + (t - 0.5) * 1.2 * (0.5 + disp)) * 360) | 0},100%,62%,${(env * 0.58 * (0.4 + 0.6 * disp)).toFixed(3)})`,
      );
    }
    c2.fillStyle = g;
    c2.fillRect(0, 0, W, ART_H);

    c2.globalCompositeOperation = 'lighter';
    for (const sp of sparks) {
      const b = Math.pow(Math.max(0, Math.sin(sp.ph * 61 + cur.tx * 7 + cur.ty * 9 + time * 0.9 + sp.ph * 20)), 40);
      if (b < 0.04) continue;
      const r = sp.size * (0.6 + b);
      c2.fillStyle = `rgba(255,252,240,${(b * 0.95).toFixed(3)})`;
      c2.fillRect(sp.x - r, sp.y - 0.5, r * 2, 1);
      c2.fillRect(sp.x - 0.5, sp.y - r, 1, r * 2);
      c2.fillRect(sp.x - 1, sp.y - 1, 2, 2);
    }
    c2.restore();

    const eg = c2.createLinearGradient(
      W / 2 + Lx * W * 0.5,
      H / 2 + Ly * H * 0.5,
      W / 2 - Lx * W * 0.5,
      H / 2 - Ly * H * 0.5,
    );
    eg.addColorStop(0, 'rgba(255,250,235,.88)');
    eg.addColorStop(0.55, 'rgba(255,250,235,.14)');
    eg.addColorStop(1, 'rgba(255,250,235,0)');
    c2.lineWidth = 2.4;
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
    cardEl.removeEventListener('pointermove', onMove);
    cardEl.removeEventListener('pointerleave', onLeave);
    host.remove();
    glare.remove();
  }

  activeBigFoilDispose = dispose;
  rafId = requestAnimationFrame(renderFrame);
}

/**
 * 为图鉴小卡（.binder-card.cyber-foil-shatter）按需挂载轻量 Canvas 碎裂镜碎
 */
export function attachMdFoilToBinderCards(root = document) {
  const cards = root.querySelectorAll('.binder-card.cyber-foil-shatter');
  cards.forEach((cardEl, idx) => {
    if (cardEl.dataset.mdFoilBound === '1') return;
    cardEl.dataset.mdFoilBound = '1';
    const rect = cardEl.getBoundingClientRect();
    const W = Math.max(120, Math.round(rect.width || 168));
    const H = Math.max(150, Math.round(rect.height || 200));
    const pEl = cardEl.querySelector('.thumb, .binder-portrait');
    const ART_H = pEl ? Math.max(60, Math.round(pEl.getBoundingClientRect().height || H * 0.54)) : Math.round(H * 0.54);

    const host = document.createElement('div');
    host.className = 'md-foil-host md-foil-mini';
    host.setAttribute('aria-hidden', 'true');
    const cv = document.createElement('canvas');
    cv.className = 'md-foil-lit';
    cv.width = W;
    cv.height = H;
    host.appendChild(cv);
    cardEl.appendChild(host);
    cardEl.classList.add('has-md-foil');

    const ctx = cv.getContext('2d');
    const shards = buildShards(W, H, 68, 991 + idx * 37);

    const paint = (Lx, Ly) => {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, ART_H);
      ctx.clip();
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
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, ART_H, W, H - ART_H);
      ctx.clip();
      ctx.lineWidth = 0.55;
      for (const s of shards) {
        ctx.strokeStyle = `hsla(${(s.ph * 360) | 0},55%,45%,0.1)`;
        ctx.stroke(s.path);
      }
      ctx.restore();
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
