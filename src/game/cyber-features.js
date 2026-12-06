/**
 * 赛博扩展模块（人类档案馆统一视觉版）：
 * 1. 唯一档案 ID（playerId）
 * 2. 功能开关面板（市场卡包倒计时后自动领取、静音、全服欧皇弹幕开关）
 * 3. 全服欧皇弹幕 + 吸欧气分红（+1 随机卡包）
 * 4. 赛博炼丹炉（5 卡献祭 -> 炸炉返经验 / 破境升档 / 全息或故障风闪卡异变）
 * 5. 跨次元 3v3 斗兽场 + 羁绊构筑（图鉴随机抽 3 卡、体力上限 10 每小时回 1、机器人 PK 胜率 66%、胜 3 包 / 负 1 包）
 */

export const CYBER_FURNACE_COST = 5;
export const CYBER_PITY_MAX = 5;
export const ARENA_MAX_STAMINA = 10;
export const ARENA_REGEN_MS = 60 * 60 * 1000; // 每小时回复 1 次
export const ARENA_BOT_TARGET_WINRATE = 0.66; // 机器人 PK 基准胜率 66%

const TIER_NAMES = ['N', 'R', 'SR', 'SSR', 'UR'];

const SIMULATED_LUCKY_FEED = [
  { id: 'sim-1', player: 'ARC-9K2M81', card: '列奥纳多·达·芬奇', tier: 'UR', mode: '抽中' },
  { id: 'sim-2', player: 'ARC-4P7X15', card: '居里夫人', tier: 'UR', mode: '抽中' },
  { id: 'sim-3', player: 'ARC-6H3Q90', card: '张衡', tier: 'SSR', mode: '炼出 ✦ HOLO 闪卡' },
  { id: 'sim-4', player: 'ARC-2W8N44', card: '艾萨克·牛顿', tier: 'UR', mode: '抽中' },
  { id: 'sim-5', player: 'ARC-5V1C67', card: '李白', tier: 'UR', mode: '抽中' },
  { id: 'sim-6', player: 'ARC-8D4R23', card: '阿基米德', tier: 'SSR', mode: '炼出 ⚡ GLITCH 闪卡' },
  { id: 'sim-7', player: 'ARC-3T6Y52', card: '尼古拉·特斯拉', tier: 'UR', mode: '抽中' },
  { id: 'sim-8', player: 'ARC-7M9F18', card: '武则天', tier: 'UR', mode: '抽中' },
];

export function generatePlayerId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let body = '';
  for (let i = 0; i < 6; i++) {
    body += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ARC-${body}`;
}

export function defaultCyberState() {
  return {
    playerId: generatePlayerId(),
    settings: {
      autoClaimMarket: false,
      autoClaimSilent: false,
      showTicker: true,
    },
    foils: {},
    furnace: {
      total: 0,
      booms: 0,
      upgrades: 0,
      foils: 0,
      pity: 0,
    },
    arena: {
      stamina: ARENA_MAX_STAMINA,
      lastRegenAt: Date.now(),
      wins: 0,
      losses: 0,
      total: 0,
    },
    ticker: {
      suckedCount: 0,
      claimedIds: [],
    },
    autoClaimCount: 0,
    autoClaimLogs: [],
  };
}

export function normalizeCyberState(raw) {
  const base = defaultCyberState();
  if (!raw || typeof raw !== 'object') return base;
  if (typeof raw.playerId === 'string' && /^ARC-[A-Z0-9]{4,12}$/.test(raw.playerId)) {
    base.playerId = raw.playerId;
  }
  if (raw.settings && typeof raw.settings === 'object') {
    base.settings.autoClaimMarket = raw.settings.autoClaimMarket === true;
    base.settings.autoClaimSilent = raw.settings.autoClaimSilent === true;
    base.settings.showTicker = raw.settings.showTicker !== false;
  }
  if (raw.foils && typeof raw.foils === 'object') {
    for (const [k, v] of Object.entries(raw.foils)) {
      if (v === 'holo' || v === 'glitch') base.foils[k] = v;
    }
  }
  if (raw.furnace && typeof raw.furnace === 'object') {
    for (const key of ['total', 'booms', 'upgrades', 'foils', 'pity']) {
      const val = Number(raw.furnace[key]);
      if (Number.isSafeInteger(val) && val >= 0) base.furnace[key] = val;
    }
  }
  if (raw.arena && typeof raw.arena === 'object') {
    const s = Number(raw.arena.stamina);
    if (Number.isSafeInteger(s) && s >= 0 && s <= ARENA_MAX_STAMINA) base.arena.stamina = s;
    const lr = Number(raw.arena.lastRegenAt);
    if (Number.isFinite(lr) && lr > 0) base.arena.lastRegenAt = lr;
    for (const key of ['wins', 'losses', 'total']) {
      const val = Number(raw.arena[key]);
      if (Number.isSafeInteger(val) && val >= 0) base.arena[key] = val;
    }
  }
  if (raw.ticker && typeof raw.ticker === 'object') {
    const sc = Number(raw.ticker.suckedCount);
    if (Number.isSafeInteger(sc) && sc >= 0) base.ticker.suckedCount = sc;
    if (Array.isArray(raw.ticker.claimedIds)) {
      base.ticker.claimedIds = raw.ticker.claimedIds.filter((x) => typeof x === 'string').slice(-40);
    }
  }
  if (Number.isSafeInteger(raw.autoClaimCount) && raw.autoClaimCount >= 0) {
    base.autoClaimCount = raw.autoClaimCount;
  }
  if (Array.isArray(raw.autoClaimLogs)) {
    base.autoClaimLogs = raw.autoClaimLogs.filter((s) => typeof s === 'string').slice(0, 8);
  }
  return base;
}

export function foilBadgeMarkup(foil) {
  if (foil === 'holo') return '<span class="cyber-foil-badge holo">✦ HOLO</span>';
  if (foil === 'glitch') return '<span class="cyber-foil-badge glitch">⚡ GLITCH</span>';
  return '';
}

export function foilClassName(foil) {
  if (foil === 'holo') return ' cyber-foil-holo';
  if (foil === 'glitch') return ' cyber-foil-glitch';
  return '';
}

function padClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
}

export function initCyberFeatures(api) {
  const switchBtn = document.getElementById('cyberSwitchButton');
  const furnaceBtn = document.getElementById('furnaceButton');
  const arenaBtn = document.getElementById('arenaButton');
  const arenaBadge = document.getElementById('arenaBadge');
  const tickerEl = document.getElementById('cyberTicker');
  const toastHost = document.getElementById('cyberToastHost');
  const dialog = document.getElementById('dialog');
  const dialogBody = document.getElementById('dialogBody');

  if (!switchBtn || !furnaceBtn || !arenaBtn || !dialog || !dialogBody) return null;

  let activeModal = null; // 'switches' | 'furnace' | 'arena' | null
  let selectedKeys = [];
  let lastFurnaceResult = null;
  let lastArenaBattle = null;
  let statusTicker = 0;
  let tickerFeed = SIMULATED_LUCKY_FEED.map((item) => ({ ...item, likes: 12 + Math.floor(Math.random() * 48) }));
  let tickerIndex = Math.floor(Math.random() * tickerFeed.length);
  let lastTickerRotate = Date.now();

  function ensureCyber() {
    const save = api.getSave();
    if (!save.cyber) save.cyber = defaultCyberState();
    if (!save.cyber.playerId) save.cyber.playerId = generatePlayerId();
    return save.cyber;
  }

  function showToast(text, variant = '') {
    if (!toastHost) return;
    const el = document.createElement('div');
    el.className = `cyber-toast${variant ? ' ' + variant : ''}`;
    el.textContent = text;
    toastHost.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  // ===== 体力离线回复结算（上限 10，每小时回 1） =====
  function syncArenaStamina(now = Date.now()) {
    const cyber = ensureCyber();
    const a = cyber.arena;
    if (a.stamina >= ARENA_MAX_STAMINA) {
      a.stamina = ARENA_MAX_STAMINA;
      a.lastRegenAt = now;
      return { stamina: a.stamina, nextRegenMs: 0 };
    }
    const elapsed = Math.max(0, now - a.lastRegenAt);
    const recovered = Math.floor(elapsed / ARENA_REGEN_MS);
    if (recovered > 0) {
      a.stamina = Math.min(ARENA_MAX_STAMINA, a.stamina + recovered);
      a.lastRegenAt = a.stamina >= ARENA_MAX_STAMINA ? now : a.lastRegenAt + recovered * ARENA_REGEN_MS;
      api.storeSave();
    }
    const nextRegenMs = a.stamina >= ARENA_MAX_STAMINA ? 0 : Math.max(0, ARENA_REGEN_MS - (now - a.lastRegenAt));
    return { stamina: a.stamina, nextRegenMs };
  }

  function syncToolbarState() {
    const cyber = ensureCyber();
    const autoOn = cyber.settings.autoClaimMarket === true;
    switchBtn.classList.toggle('cyber-active', autoOn);
    switchBtn.setAttribute('aria-pressed', String(autoOn));
    switchBtn.title = autoOn ? '功能开关（市场自动领包运行中）' : '功能开关';

    const { stamina } = syncArenaStamina();
    if (arenaBadge) {
      arenaBadge.textContent = String(stamina);
      arenaBadge.hidden = stamina <= 0;
    }
  }

  // ===== 1. 全服欧皇弹幕 + 吸欧气分红 =====
  function renderTicker() {
    if (!tickerEl) return;
    const cyber = ensureCyber();
    if (!cyber.settings.showTicker) {
      tickerEl.hidden = true;
      return;
    }
    tickerEl.hidden = false;
    const item = tickerFeed[tickerIndex % tickerFeed.length];
    const claimed = cyber.ticker.claimedIds.includes(item.id);
    const btnLabel = claimed ? `已吸欧气 (${item.likes})` : `吸欧气 +1包`;
    tickerEl.innerHTML = `
      <div class="cyber-ticker-main">
        <span class="cyber-ticker-tag">欧皇速报</span>
        <span class="cyber-ticker-text"><b>${api.safe(item.player)}</b> ${api.safe(item.mode)} <b>[${api.safe(item.tier)}] ${api.safe(item.card)}</b></span>
      </div>
      <button type="button" class="cyber-suck-btn" data-ticker-suck="${api.safe(item.id)}" ${claimed ? 'disabled' : ''}>${btnLabel}</button>
    `;
  }

  function announceLuckyPull(person, mode = '抽中') {
    if (!person || person.tier < 3) return;
    const cyber = ensureCyber();
    const entry = {
      id: `self-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      player: `${cyber.playerId}(你)`,
      card: api.nameOf(person),
      tier: TIER_NAMES[person.tier] || 'SSR',
      mode,
      likes: 1,
    };
    tickerFeed.unshift(entry);
    if (tickerFeed.length > 20) tickerFeed.length = 20;
    tickerIndex = 0;
    lastTickerRotate = Date.now();
    renderTicker();
  }

  if (tickerEl) {
    tickerEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-ticker-suck]');
      if (!btn || btn.disabled) return;
      const id = btn.dataset.tickerSuck;
      const cyber = ensureCyber();
      if (cyber.ticker.claimedIds.includes(id)) return;
      cyber.ticker.claimedIds.push(id);
      if (cyber.ticker.claimedIds.length > 40) cyber.ticker.claimedIds.shift();
      cyber.ticker.suckedCount += 1;
      const item = tickerFeed.find((x) => x.id === id);
      if (item) item.likes += 1;

      const awarded = api.grantRandomPacks(1);
      api.storeSave();
      api.sfx('claim');
      renderTicker();
      showToast(`✨ 吸欧气成功！获得随机卡包：${awarded.names.join('、')}`);
    });
  }

  // ===== 2. 市场卡包倒计时后自动领取 =====
  function runAutoClaimCheck() {
    const cyber = ensureCyber();
    if (!cyber.settings.autoClaimMarket) return 0;

    const claimed = api.autoClaimMarketPacks();
    if (!claimed || claimed.totalPacks <= 0) return 0;

    cyber.autoClaimCount += claimed.totalPacks;
    const nowText = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    const summary = `${nowText} 自动领取 ${claimed.details.join('、')}（+${claimed.totalPacks} 包）`;
    cyber.autoClaimLogs.unshift(summary);
    if (cyber.autoClaimLogs.length > 8) cyber.autoClaimLogs.length = 8;
    api.storeSave();

    if (!cyber.settings.autoClaimSilent) {
      api.sfx('claim');
    }
    showToast(`自动领包：${summary}`);
    if (activeModal === 'switches' && dialog.open) {
      renderSwitchPanel();
    }
    return claimed.totalPacks;
  }

  function renderSwitchPanel() {
    const cyber = ensureCyber();
    const timing = api.getMarketTiming();
    const logsHtml = cyber.autoClaimLogs.length
      ? `<ul class="cyber-log-list">${cyber.autoClaimLogs.slice(0, 5).map((l) => `<li>${api.safe(l)}</li>`).join('')}</ul>`
      : '<p style="margin:6px 0 0;opacity:.7;font-size:12px;">暂无自动领取记录，开启后倒计时归零即自动收入背包。</p>';

    const html = `
      <div class="cyber-panel" data-cyber-panel="switches">
        <div class="cyber-id-bar">
          <span>我的档案馆编号</span>
          <b>${api.safe(cyber.playerId)}</b>
        </div>
        <div class="cyber-switch-row">
          <div class="cyber-switch-info">
            <strong>市场卡包倒计时后自动领取</strong>
            <small>后台每 2 秒巡检：基础定时免费包、货架刷新卡包与等级名人金包一到期自动领进背包。</small>
          </div>
          <button type="button" class="cyber-toggle" role="switch"
            data-cyber-toggle="autoClaimMarket"
            aria-checked="${cyber.settings.autoClaimMarket}"
            aria-label="市场卡包倒计时后自动领取"></button>
        </div>
        <div class="cyber-switch-row">
          <div class="cyber-switch-info">
            <strong>自动领取时静音</strong>
            <small>挂机摸鱼防打扰：自动领包只飘气泡提示，不播音效。</small>
          </div>
          <button type="button" class="cyber-toggle" role="switch"
            data-cyber-toggle="autoClaimSilent"
            aria-checked="${cyber.settings.autoClaimSilent}"
            aria-label="自动领取时静音"></button>
        </div>
        <div class="cyber-switch-row">
          <div class="cyber-switch-info">
            <strong>全服欧皇弹幕（吸欧气分红）</strong>
            <small>顶部展示欧皇速报横幅，点击「吸欧气」可免费领 +1 随机卡包（已吸 ${cyber.ticker.suckedCount} 次）。</small>
          </div>
          <button type="button" class="cyber-toggle" role="switch"
            data-cyber-toggle="showTicker"
            aria-checked="${cyber.settings.showTicker}"
            aria-label="全服欧皇弹幕"></button>
        </div>
        <div class="cyber-status-card" id="cyberMarketStatus">
          <div>状态：<b>${cyber.settings.autoClaimMarket ? '巡检运行中' : '已暂停'}</b> · 累计自动领包 <b>${cyber.autoClaimCount}</b></div>
          <div>货架重置倒计时：<b>${padClock(timing.shelfLeftMs / 1000)}</b> · 基础免费包：<b>${timing.baseLeftMs > 0 ? padClock(timing.baseLeftMs / 1000) : '可立即领取'}</b></div>
          ${logsHtml}
        </div>
      </div>
    `;
    activeModal = 'switches';
    api.openDialog('功能开关', html);
    syncToolbarState();
  }

  // ===== 3. 赛博炼丹炉 =====
  function getEligibleCards() {
    const save = api.getSave();
    const fav = new Set(save.favorites || []);
    const out = [];
    for (const key of save.keys) {
      if (fav.has(key)) continue;
      const p = api.loadCollectedPerson(key);
      if (!p) continue;
      out.push({ key, person: p, foil: save.cyber?.foils?.[key] || null });
    }
    out.sort((a, b) => {
      const fDiff = (a.foil ? 1 : 0) - (b.foil ? 1 : 0);
      if (fDiff !== 0) return fDiff;
      if (a.person.tier !== b.person.tier) return a.person.tier - b.person.tier;
      return a.person.score - b.person.score;
    });
    return out;
  }

  function calcTargetTier(picks) {
    if (!picks.length) return 1;
    const avg = picks.reduce((s, x) => s + x.person.tier, 0) / picks.length;
    const max = picks.reduce((m, x) => Math.max(m, x.person.tier), 0);
    return Math.min(4, Math.max(1, Math.round(avg) + 1, max));
  }

  function calcFurnaceOdds(picks, pity) {
    if (pity >= CYBER_PITY_MAX) {
      return { boom: 0, upgrade: 0, foil: 100, targetTier: calcTargetTier(picks), guaranteed: true };
    }
    const avgTier = picks.length
      ? picks.reduce((sum, item) => sum + item.person.tier, 0) / picks.length
      : 0;
    const foil = Math.min(35, Math.round(13 + avgTier * 5));
    const upgrade = Math.min(45, Math.round(32 + avgTier * 3));
    const boom = Math.max(20, 100 - foil - upgrade);
    return { boom, upgrade, foil, targetTier: calcTargetTier(picks), guaranteed: false };
  }

  function renderFurnacePanel() {
    const cyber = ensureCyber();
    const eligible = getEligibleCards();
    const eligibleMap = new Map(eligible.map((item) => [item.key, item]));
    selectedKeys = selectedKeys.filter((k) => eligibleMap.has(k)).slice(0, CYBER_FURNACE_COST);
    const picks = selectedKeys.map((k) => eligibleMap.get(k));
    const odds = calcFurnaceOdds(picks, cyber.furnace.pity);
    const pityPct = Math.min(100, Math.round((cyber.furnace.pity / CYBER_PITY_MAX) * 100));

    const slotsHtml = Array.from({ length: CYBER_FURNACE_COST }, (_, idx) => {
      const item = picks[idx];
      if (!item) {
        return `<button type="button" class="furnace-slot pos-${idx}" disabled><span>空槽 ${idx + 1}</span></button>`;
      }
      const g = TIER_NAMES[item.person.tier] || 'N';
      return `<button type="button" class="furnace-slot pos-${idx} filled" data-furnace-remove="${api.safe(item.key)}" title="点击移出">
        <b>${g}${item.foil ? '✦' : ''}</b>
        <span>${api.safe(api.nameOf(item.person))}</span>
      </button>`;
    }).join('');

    const slotCoords = [
      [50, 14],
      [85, 38],
      [78, 86],
      [22, 86],
      [15, 38],
    ];
    const linesSvg = `<svg class="furnace-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <circle cx="50" cy="53" r="34" fill="none" stroke="var(--arc-line,#d8cdb4)" stroke-width="0.6" stroke-dasharray="2 2"/>
      ${slotCoords.map(([x, y], idx) => `<line x1="${x}" y1="${y}" x2="50" y2="53" class="${picks[idx] ? 'lit' : ''}"/>`).join('')}
    </svg>`;

    let resultHtml = '';
    if (lastFurnaceResult) {
      const r = lastFurnaceResult;
      if (r.kind === 'boom') {
        resultHtml = `<div class="furnace-result boom"><strong>炸炉成灰</strong><br>5 张材料化作青烟，回收炉渣经验 <b>+${r.xpLabel}</b>，丹火保底升至 <b>${cyber.furnace.pity}/${CYBER_PITY_MAX}</b>。</div>`;
      } else if (r.kind === 'upgrade') {
        resultHtml = `<div class="furnace-result upgrade"><strong>破境升档成功</strong><br>炼成 <b>[${TIER_NAMES[r.person.tier]}] ${api.safe(api.nameOf(r.person))}</b>（${r.person.score} 分）<div style="margin-top:8px;"><button type="button" class="arc-btn" data-furnace-view="${api.safe(r.key)}">查看新卡档案</button></div></div>`;
      } else if (r.kind === 'foil') {
        const foilLabel = r.foil === 'holo' ? '全息镭射 ✦ HOLO' : '赛博故障 ⚡ GLITCH';
        resultHtml = `<div class="furnace-result foil"><strong>逆天出闪：${foilLabel}</strong><br>变异炼成 <b>[${TIER_NAMES[r.person.tier]}] ${api.safe(api.nameOf(r.person))}</b>（${r.person.score} 分），已永久镀膜写入图鉴！<div style="margin-top:8px;"><button type="button" class="arc-btn primary" data-furnace-view="${api.safe(r.key)}">立刻欣赏闪卡</button></div></div>`;
      }
    }

    const poolHtml = eligible.length
      ? eligible.slice(0, 60).map((item) => {
          const isSel = selectedKeys.includes(item.key);
          const g = TIER_NAMES[item.person.tier] || 'N';
          return `<button type="button" class="furnace-pick${isSel ? ' selected' : ''}" data-furnace-pick="${api.safe(item.key)}">
            <span>${api.safe(api.nameOf(item.person))}${item.foil ? ' ✦' : ''}</span>
            <em>${g}</em>
          </button>`;
        }).join('')
      : '<p style="opacity:.75;font-size:12.5px;margin:4px 0;">暂无可投入的非收藏卡（已收藏的卡片会自动锁定保护）。先去撕几包再来开炉吧！</p>';

    const html = `
      <div class="furnace-wrap" data-cyber-panel="furnace">
        <div class="furnace-header">
          <div>开炉 <b>${cyber.furnace.total}</b> · 出闪 <b>${cyber.furnace.foils}</b> · 炸炉 <b>${cyber.furnace.booms}</b></div>
          <div class="furnace-pity">
            <span>丹火保底 ${cyber.furnace.pity}/${CYBER_PITY_MAX}</span>
            <span class="furnace-pity-bar"><i style="width:${pityPct}%"></i></span>
          </div>
        </div>
        <div class="furnace-altar${selectedKeys.length === CYBER_FURNACE_COST ? ' ready' : ''}" id="furnaceAltar">
          ${linesSvg}
          <div class="furnace-center"><img src="./assets/images/furnace.png" alt="古铜炼丹炉"></div>
          ${slotsHtml}
        </div>
        <div class="furnace-odds">
          <span>炸炉返经验 ${odds.boom}%</span>
          <span>破境升档(${TIER_NAMES[odds.targetTier]}) ${odds.upgrade}%</span>
          <span>闪卡异变 ${odds.foil}%${odds.guaranteed ? '（保底必出）' : ''}</span>
        </div>
        <div class="furnace-actions">
          <button type="button" class="arc-btn" data-furnace-auto ${eligible.length < CYBER_FURNACE_COST ? 'disabled' : ''}>一键塞入 5 张低档卡</button>
          <button type="button" class="arc-btn" data-furnace-clear ${selectedKeys.length === 0 ? 'disabled' : ''}>清空</button>
          <button type="button" class="arc-btn seal" data-furnace-ignite ${selectedKeys.length !== CYBER_FURNACE_COST ? 'disabled' : ''}>点火开炉 (${selectedKeys.length}/${CYBER_FURNACE_COST})</button>
        </div>
        ${resultHtml}
        <div style="font-size:12px;color:var(--arc-ink-2);">点击下方非收藏卡装料（共 ${eligible.length} 张可用，显示前 60 张低档卡）：</div>
        <div class="furnace-pool">${poolHtml}</div>
      </div>
    `;

    activeModal = 'furnace';
    api.openDialog('炼丹炉', html);
  }

  function igniteFurnace() {
    const cyber = ensureCyber();
    const eligible = getEligibleCards();
    const eligibleMap = new Map(eligible.map((item) => [item.key, item]));
    const picks = selectedKeys.map((k) => eligibleMap.get(k)).filter(Boolean);
    if (picks.length !== CYBER_FURNACE_COST) return;

    const altar = document.getElementById('furnaceAltar');
    if (altar) altar.classList.add('igniting');

    const odds = calcFurnaceOdds(picks, cyber.furnace.pity);
    const maxInputTier = picks.reduce((m, x) => Math.max(m, x.person.tier), 0);

    api.removeCards(picks.map((x) => x.key));
    selectedKeys = [];
    cyber.furnace.total += 1;

    const roll = Math.random() * 100;
    if (odds.guaranteed || roll < odds.foil) {
      const forged = api.forgeCard(odds.targetTier);
      const foilType = Math.random() < 0.55 ? 'holo' : 'glitch';
      cyber.foils[forged.key] = foilType;
      cyber.furnace.foils += 1;
      cyber.furnace.pity = 0;
      api.gainExp(forged.person.tier);
      api.storeSave();
      api.refreshViews();
      api.sfx(forged.person.tier >= 3 ? 'ur' : 'claim');
      lastFurnaceResult = { kind: 'foil', key: forged.key, person: forged.person, foil: foilType };
      announceLuckyPull(forged.person, `炼出 ${foilType === 'holo' ? '✦ HOLO' : '⚡ GLITCH'} 闪卡`);
      showToast(`炼丹出闪！[${foilType.toUpperCase()}] ${api.nameOf(forged.person)}`, 'foil');
    } else if (roll < odds.foil + odds.upgrade) {
      const forged = api.forgeCard(odds.targetTier);
      cyber.furnace.upgrades += 1;
      cyber.furnace.pity = Math.min(CYBER_PITY_MAX, cyber.furnace.pity + 1);
      api.gainExp(forged.person.tier);
      api.storeSave();
      api.refreshViews();
      api.sfx('claim');
      lastFurnaceResult = { kind: 'upgrade', key: forged.key, person: forged.person };
      if (forged.person.tier >= 3) announceLuckyPull(forged.person, '升档炼成');
      showToast(`破境升档！炼出 ${api.nameOf(forged.person)}`);
    } else {
      cyber.furnace.booms += 1;
      cyber.furnace.pity = Math.min(CYBER_PITY_MAX, cyber.furnace.pity + 1);
      const bonusTier = Math.min(3, maxInputTier + 1);
      api.gainExp(bonusTier);
      api.storeSave();
      api.refreshViews();
      api.sfx('tick');
      lastFurnaceResult = { kind: 'boom', xpLabel: `T${bonusTier} 炉渣经验` };
    }

    setTimeout(() => {
      if (activeModal === 'furnace' && dialog.open) renderFurnacePanel();
    }, 320);
  }

  // ===== 4. 跨次元 3v3 斗兽场（《冒险与挖矿》风格互动战斗舞台） =====
  let battleRunner = null;
  let battleSpeed = 1; // 1x 或 2x

  function stopBattleRunner() {
    if (battleRunner?.timer) clearTimeout(battleRunner.timer);
    battleRunner = null;
  }

  function evaluateBonds(team, foilsMap = {}) {
    const bonds = [];
    let multiplier = 1;

    const regionCounts = new Map();
    const eraCounts = new Map();
    let famousOrHigh = 0;
    let foilCount = 0;

    for (const item of team) {
      const p = item.person;
      const reg = p.region || p.country || '';
      if (reg) regionCounts.set(reg, (regionCounts.get(reg) || 0) + 1);
      if (p.era) eraCounts.set(p.era, (eraCounts.get(p.era) || 0) + 1);
      if (p.historical || p.tier >= 3) famousOrHigh += 1;
      if (item.key && foilsMap[item.key]) foilCount += 1;
    }

    const maxRegion = Math.max(0, ...regionCounts.values());
    if (maxRegion >= 3) { bonds.push('同乡三连 ×1.30'); multiplier *= 1.30; }
    else if (maxRegion === 2) { bonds.push('同乡之谊 ×1.15'); multiplier *= 1.15; }

    const maxEra = Math.max(0, ...eraCounts.values());
    if (maxEra >= 3) { bonds.push('同代三杰 ×1.25'); multiplier *= 1.25; }
    else if (maxEra === 2) { bonds.push('同代风云 ×1.12'); multiplier *= 1.12; }

    if (famousOrHigh > 0) {
      const add = famousOrHigh * 0.1;
      bonds.push(`星耀史册 ×${(1 + add).toFixed(2)}`);
      multiplier *= 1 + add;
    }

    if (foilCount > 0) {
      const add = foilCount * 0.15;
      bonds.push(`奇光镀膜 ×${(1 + add).toFixed(2)}`);
      multiplier *= 1 + add;
    }

    // 《冒险与挖矿》经典四维映射：先攻 / 防御 / 闪避 / 王者
    const attrAvg = (idx) => {
      const sum = team.reduce((s, item) => s + (item.person.attributes?.[idx]?.score ?? 45), 0);
      return Math.round(sum / Math.max(1, team.length));
    };
    const firstStrike = Math.round(attrAvg(5) * 0.7 + team.reduce((s, x) => s + x.person.tier * 8, 0));
    const defense = Math.round(attrAvg(0) * 0.65 + (maxRegion >= 2 ? 12 : 0));
    const dodge = Math.round(attrAvg(1) * 0.55 + (maxEra >= 2 ? 10 : 0));
    const king = Math.round(attrAvg(4) * 0.5 + famousOrHigh * 14 + foilCount * 18);

    const rawPower = team.reduce((sum, item) => sum + Math.max(80, item.person.score || 100) + item.person.tier * 65, 0);
    const totalPower = Math.round(rawPower * multiplier * 4);
    return {
      bonds,
      multiplier,
      totalPower,
      quad: { firstStrike, defense, dodge, king },
    };
  }

  function pickRandomFromArray(arr, count) {
    const pool = arr.slice();
    const chosen = [];
    while (chosen.length < count && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      chosen.push(pool.splice(idx, 1)[0]);
    }
    return chosen;
  }

  function spawnFloatText(side, text, cls) {
    const stage = document.getElementById('mmStage');
    if (!stage) return;
    const el = document.createElement('div');
    el.className = `mm-float-dmg ${side} ${cls}`;
    el.textContent = text;
    stage.appendChild(el);
    setTimeout(() => el.remove(), 720);
  }

  function paintArenaAvatars(battle) {
    if (!api.portrait || !battle) return;
    document.querySelectorAll('canvas[data-arena-unit]').forEach((canvas) => {
      const [side, idxStr] = canvas.dataset.arenaUnit.split(':');
      const team = side === 'ally' ? battle.playerTeam : battle.botTeam;
      const item = team?.[Number(idxStr)];
      if (item?.person) {
        try { api.portrait(canvas, item.person); } catch { /* ignore */ }
      }
    });
  }

  function finalizeArenaBattle(b) {
    if (b.finished) return;
    b.finished = true;
    stopBattleRunner();

    const cyber = ensureCyber();
    const rewardCount = b.isWin ? 3 : 1;
    const awarded = api.grantRandomPacks(rewardCount);

    b.rewardCount = rewardCount;
    b.rewardNames = awarded.names;
    b.allyHp = b.isWin ? Math.max(1, b.allyHp) : 0;
    b.botHp = b.isWin ? 0 : Math.max(1, b.botHp);

    cyber.arena.total += 1;
    if (b.isWin) cyber.arena.wins += 1;
    else cyber.arena.losses += 1;

    api.storeSave();
    api.refreshViews();
    syncToolbarState();
    api.sfx(b.isWin ? 'claim' : 'tick');

    showToast(b.isWin ? `⚔️ 斗兽场胜利！获得 ${rewardCount} 个随机卡包` : `⚔️ 虽败犹荣，获得安慰奖 1 个随机卡包`);
    if (activeModal === 'arena' && dialog.open) {
      renderArenaPanel();
    }
  }

  function stepArenaRound(manualUlt = false) {
    const b = lastArenaBattle;
    if (!b || b.finished) return;

    b.round += 1;
    const actor = b.playerTeam[(b.round - 1) % b.playerTeam.length].person;
    const foe = b.botTeam[(b.round - 1) % b.botTeam.length].person;

    // 决定本回合攻防表现（确保节奏紧凑，4~6 回合内收束到真实胜负）
    const allyTurn = manualUlt || (b.round % 2 === 1 ? b.playerEval.quad.firstStrike >= b.botEval.quad.firstStrike : b.playerEval.quad.firstStrike < b.botEval.quad.firstStrike);
    const baseDmg = Math.round((b.playerEval.totalPower + b.botEval.totalPower) * 0.14);

    if (manualUlt || (allyTurn && b.rage >= 100)) {
      // 释放合体羁绊技！
      const bondTitle = b.playerEval.bonds[0]?.split(' ')[0] || '跨次元合击';
      const dmg = Math.round(baseDmg * (b.isWin ? 1.85 : 1.15));
      const heal = Math.round(b.allyMaxHp * 0.08);
      b.rage = 0;
      b.botHp = Math.max(b.isWin ? 0 : Math.round(b.botMaxHp * 0.12), b.botHp - dmg);
      b.allyHp = Math.min(b.allyMaxHp, b.allyHp + heal);
      b.banner = `✦ 合体技·${bondTitle}！`;
      b.logs.unshift(`R${b.round} 我方释放合体技【${bondTitle}】，造成 ${dmg} 暴击伤害并回复 ${heal} 战力！`);
      b.lastAnim = { attacker: 'ally', target: 'foe', text: `-${dmg}`, cls: 'crit', healText: `+${heal}` };
      api.sfx('ur');
    } else if (allyTurn) {
      const isCrit = Math.random() < 0.35;
      const dmg = Math.round(baseDmg * (b.isWin ? (isCrit ? 1.45 : 1.05) : 0.72));
      b.rage = Math.min(100, b.rage + 35);
      b.botHp = Math.max(b.isWin ? 0 : Math.round(b.botMaxHp * 0.15), b.botHp - dmg);
      b.banner = isCrit ? `⚡ ${api.nameOf(actor)} 暴击连斩！` : `${api.nameOf(actor)} 发起冲锋`;
      b.logs.unshift(`R${b.round} ${api.nameOf(actor)} 击中敌阵，造成 ${dmg}${isCrit ? '（暴击）' : ''} 伤害`);
      b.lastAnim = { attacker: 'ally', target: 'foe', text: `-${dmg}`, cls: isCrit ? 'crit' : 'dmg' };
      api.sfx('tick');
    } else {
      const dodged = b.isWin && Math.random() < 0.28;
      if (dodged) {
        b.rage = Math.min(100, b.rage + 25);
        b.banner = `🛡️ ${api.nameOf(actor)} 极限闪避！`;
        b.logs.unshift(`R${b.round} 机器人 ${api.nameOf(foe)} 突袭落空，我方闪避成功！`);
        b.lastAnim = { attacker: 'foe', target: 'ally', text: 'MISS', cls: 'miss' };
      } else {
        const dmg = Math.round(baseDmg * (b.isWin ? 0.65 : 1.35));
        b.rage = Math.min(100, b.rage + 30);
        b.allyHp = Math.max(b.isWin ? Math.round(b.allyMaxHp * 0.15) : 0, b.allyHp - dmg);
        b.banner = `${api.nameOf(foe)} 发动反击`;
        b.logs.unshift(`R${b.round} 机器人 ${api.nameOf(foe)} 造成 ${dmg} 伤害`);
        b.lastAnim = { attacker: 'foe', target: 'ally', text: `-${dmg}`, cls: 'dmg' };
      }
      api.sfx('tick');
    }

    // 第 6 回合兜底终结，防止拖沓
    if (b.round >= 6 && b.allyHp > 0 && b.botHp > 0) {
      if (b.isWin) {
        b.botHp = 0;
        b.logs.unshift(`R${b.round} 终局决胜：我方羁绊压制，一举击溃机器人防线！`);
      } else {
        b.allyHp = 0;
        b.logs.unshift(`R${b.round} 终局决胜：机器人险胜一筹，我方惜败！`);
      }
    }

    if (b.allyHp <= 0 || b.botHp <= 0) {
      finalizeArenaBattle(b);
      return;
    }

    if (activeModal === 'arena' && dialog.open) {
      renderArenaPanel(true);
    }

    const delay = battleSpeed === 2 ? 320 : 680;
    battleRunner = {
      timer: setTimeout(() => stepArenaRound(false), delay),
    };
  }

  function runArenaBattle() {
    const cyber = ensureCyber();
    const save = api.getSave();
    const { stamina } = syncArenaStamina();
    if (stamina <= 0) {
      showToast('对战次数已用尽，每小时自动回复 1 次');
      renderArenaPanel();
      return;
    }
    if (save.keys.length < 3) {
      showToast('图鉴至少需要 3 张卡片才能随机组队出战');
      renderArenaPanel();
      return;
    }

    stopBattleRunner();

    if (cyber.arena.stamina === ARENA_MAX_STAMINA) {
      cyber.arena.lastRegenAt = Date.now();
    }
    cyber.arena.stamina = Math.max(0, cyber.arena.stamina - 1);
    api.storeSave();

    const playerKeys = pickRandomFromArray(save.keys, 3);
    const playerTeam = playerKeys.map((key) => ({ key, person: api.loadCollectedPerson(key) }));
    const playerEval = evaluateBonds(playerTeam, cyber.foils);

    const botId = `BOT-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const botTeam = api.sampleBotTeam(playerTeam);
    const botEval = evaluateBonds(botTeam, {});

    // 锚定 66% 基准胜率，结合羁绊战力差微调（60%~72%）
    const powerRatio = playerEval.totalPower / Math.max(1, botEval.totalPower);
    const delta = Math.max(-0.06, Math.min(0.06, (powerRatio - 1) * 0.25));
    const isWin = Math.random() < (ARENA_BOT_TARGET_WINRATE + delta);

    lastArenaBattle = {
      isWin,
      finished: false,
      round: 0,
      rage: 40,
      allyMaxHp: playerEval.totalPower,
      allyHp: playerEval.totalPower,
      botMaxHp: botEval.totalPower,
      botHp: botEval.totalPower,
      playerTeam,
      playerEval,
      botId,
      botTeam,
      botEval,
      banner: '⚔️ 阵型展开，准备交锋！',
      logs: [`开战！我方先攻 ${playerEval.quad.firstStrike} vs 机器人先攻 ${botEval.quad.firstStrike}`],
      lastAnim: null,
      rewardCount: 0,
      rewardNames: [],
    };

    syncToolbarState();
    renderArenaPanel();
    battleRunner = {
      timer: setTimeout(() => stepArenaRound(false), battleSpeed === 2 ? 260 : 520),
    };
  }

  function renderArenaPanel(playAnim = false) {
    const cyber = ensureCyber();
    const save = api.getSave();
    const { stamina, nextRegenMs } = syncArenaStamina();
    const winRate = cyber.arena.total > 0 ? Math.round((cyber.arena.wins / cyber.arena.total) * 100) : 66;
    const b = lastArenaBattle;
    const fighting = Boolean(b && !b.finished);
    const canFight = !fighting && stamina > 0 && save.keys.length >= 3;

    let stageHtml = '';
    if (b) {
      const allyPct = Math.max(0, Math.min(100, Math.round((b.allyHp / Math.max(1, b.allyMaxHp)) * 100)));
      const botPct = Math.max(0, Math.min(100, Math.round((b.botHp / Math.max(1, b.botMaxHp)) * 100)));
      const renderSquad = (team, side, foilsMap) => team.map((item, idx) => {
        const p = item.person;
        const foil = item.key ? foilsMap[item.key] : null;
        return `<div class="mm-unit${foil ? foilClassName(foil) : ''}">
          <canvas class="mm-avatar" width="88" height="52" data-arena-unit="${side}:${idx}" aria-hidden="true"></canvas>
          <div class="mm-unit-info">
            <strong>${api.safe(api.nameOf(p))}</strong>
            <small>${TIER_NAMES[p.tier]} · ${p.score}分</small>
          </div>
        </div>`;
      }).join('');

      stageHtml = `
        <div class="mm-hud">
          <div class="mm-side-hud">
            <div class="mm-side-title"><span>${api.safe(cyber.playerId)}</span><span>${b.allyHp}/${b.allyMaxHp}</span></div>
            <div class="mm-hp-track"><div class="mm-hp-fill ally" style="width:${allyPct}%"></div></div>
            <div class="mm-quad"><span>先${b.playerEval.quad.firstStrike}</span><span>防${b.playerEval.quad.defense}</span><span>闪${b.playerEval.quad.dodge}</span><span>王${b.playerEval.quad.king}</span></div>
          </div>
          <div class="mm-round-badge">R${Math.max(1, b.round)}</div>
          <div class="mm-side-hud right">
            <div class="mm-side-title"><span>${api.safe(b.botId)}</span><span>${b.botHp}/${b.botMaxHp}</span></div>
            <div class="mm-hp-track"><div class="mm-hp-fill foe" style="width:${botPct}%"></div></div>
            <div class="mm-quad"><span>先${b.botEval.quad.firstStrike}</span><span>防${b.botEval.quad.defense}</span><span>闪${b.botEval.quad.dodge}</span><span>王${b.botEval.quad.king}</span></div>
          </div>
        </div>
        <div class="mm-stage" id="mmStage">
          <div class="mm-skill-banner">${api.safe(b.banner)}</div>
          <div class="mm-squad ally" id="mmAllySquad">${renderSquad(b.playerTeam, 'ally', cyber.foils)}</div>
          <div class="mm-vs">VS</div>
          <div class="mm-squad foe" id="mmFoeSquad">${renderSquad(b.botTeam, 'foe', {})}</div>
        </div>
        <div class="arena-bonds-row">
          ${b.playerEval.bonds.length
            ? b.playerEval.bonds.map((tag) => `<span class="arena-bond-chip">我方羁绊：${api.safe(tag)}</span>`).join('')
            : '<span class="arena-bond-chip">我方羁绊：无额外加成</span>'}
        </div>
        ${fighting ? `
          <div class="mm-controls">
            <button type="button" class="mm-ult-btn${b.rage >= 100 ? ' ready' : ''}" data-arena-ult ${b.rage >= 100 ? '' : 'disabled'}>
              ${b.rage >= 100 ? '🔥 点击释放合体羁绊技！' : `合体技充能中 (${b.rage}%)`}
            </button>
            <button type="button" class="arc-btn" data-arena-speed>⚡ ${battleSpeed}x</button>
            <button type="button" class="arc-btn" data-arena-skip>⏭ 跳过</button>
          </div>
        ` : `
          <div class="arena-result ${b.isWin ? 'win' : 'lose'}">
            <strong>${b.isWin ? '胜利' : '惜败'}（共 ${b.round} 回合）· 获得 ${b.rewardCount} 个随机卡包</strong>
            <div style="font-size:12px;margin-top:3px;">奖励入库：${api.safe(b.rewardNames.join('、'))}</div>
          </div>
        `}
        <ul class="arena-log">${b.logs.slice(0, 6).map((line) => `<li>${api.safe(line)}</li>`).join('')}</ul>
      `;
    } else {
      stageHtml = `
        <div class="cyber-status-card">
          <div><b>《冒险与挖矿》式 3v3 回合对决</b>：开战从你的图鉴中<b>随机抽 3 张卡</b>，以真实像素头像列阵，按先攻/防御/闪避/王者四维与羁绊逐回合交锋。</div>
          <div><b>互动与奖励</b>：战斗中可手动点击释放<b>合体羁绊技</b>、切换 1x/2x 加速或跳过；胜利得 <b>3 个随机卡包</b>，失败得 <b>1 个随机卡包</b>（上限 10 次，每小时回 1 次）。</div>
        </div>
      `;
    }

    const html = `
      <div class="arena-wrap" data-cyber-panel="arena">
        <div class="cyber-id-bar">
          <span>档案编号 <b>${api.safe(cyber.playerId)}</b></span>
          <span id="arenaRegenText">${stamina >= ARENA_MAX_STAMINA ? '次数已满' : `下次回复 ${padClock(nextRegenMs / 1000)}`}</span>
        </div>
        <div class="arena-stats">
          <div class="arena-stat-box"><small>剩余对战次数</small><strong>${stamina} / ${ARENA_MAX_STAMINA}</strong></div>
          <div class="arena-stat-box"><small>历史战绩</small><strong>${cyber.arena.wins}胜 ${cyber.arena.losses}负</strong></div>
          <div class="arena-stat-box"><small>当前胜率</small><strong>${winRate}%</strong></div>
        </div>
        <div class="furnace-actions">
          <button type="button" class="arc-btn primary" data-arena-fight ${canFight ? '' : 'disabled'}>
            ${fighting ? '交锋进行中…' : save.keys.length < 3 ? '图鉴需满 3 张卡才可出战' : stamina <= 0 ? '对战次数不足（每小时回 1）' : '随机抽 3 卡 · 开始交锋'}
          </button>
        </div>
        ${stageHtml}
      </div>
    `;

    activeModal = 'arena';
    api.openDialog('跨次元 3v3 斗兽场', html);
    syncToolbarState();
    paintArenaAvatars(b);

    if (playAnim && b?.lastAnim) {
      const a = b.lastAnim;
      const allySq = document.getElementById('mmAllySquad');
      const foeSq = document.getElementById('mmFoeSquad');
      if (a.attacker === 'ally') {
        allySq?.classList.add('lunge-right');
        foeSq?.classList.add('hit');
        spawnFloatText('right', a.text, a.cls);
        if (a.healText) spawnFloatText('left', a.healText, 'heal');
      } else {
        foeSq?.classList.add('lunge-left');
        allySq?.classList.add('hit');
        spawnFloatText('left', a.text, a.cls);
      }
      setTimeout(() => {
        allySq?.classList.remove('lunge-right', 'hit');
        foeSq?.classList.remove('lunge-left', 'hit');
      }, 240);
    }
  }

  // ===== 事件绑定 =====
  switchBtn.addEventListener('click', () => {
    if (api.navigationLocked()) return;
    api.sfx('nav');
    renderSwitchPanel();
  });

  furnaceBtn.addEventListener('click', () => {
    if (api.navigationLocked()) return;
    api.sfx('nav');
    lastFurnaceResult = null;
    renderFurnacePanel();
  });

  arenaBtn.addEventListener('click', () => {
    if (api.navigationLocked()) return;
    api.sfx('nav');
    renderArenaPanel();
  });

  dialogBody.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-cyber-toggle]');
    if (toggle) {
      const key = toggle.dataset.cyberToggle;
      const cyber = ensureCyber();
      cyber.settings[key] = !cyber.settings[key];
      api.storeSave();
      api.sfx('tick');
      syncToolbarState();
      if (key === 'autoClaimMarket' && cyber.settings.autoClaimMarket) {
        runAutoClaimCheck();
      }
      if (key === 'showTicker') {
        renderTicker();
      }
      renderSwitchPanel();
      return;
    }

    const pick = event.target.closest('[data-furnace-pick]');
    if (pick) {
      const key = pick.dataset.furnacePick;
      const idx = selectedKeys.indexOf(key);
      if (idx >= 0) selectedKeys.splice(idx, 1);
      else if (selectedKeys.length < CYBER_FURNACE_COST) selectedKeys.push(key);
      api.sfx('tick');
      renderFurnacePanel();
      return;
    }

    const rem = event.target.closest('[data-furnace-remove]');
    if (rem) {
      selectedKeys = selectedKeys.filter((k) => k !== rem.dataset.furnaceRemove);
      api.sfx('tick');
      renderFurnacePanel();
      return;
    }

    if (event.target.closest('[data-furnace-auto]')) {
      const eligible = getEligibleCards();
      selectedKeys = eligible.slice(0, CYBER_FURNACE_COST).map((x) => x.key);
      api.sfx('tick');
      renderFurnacePanel();
      return;
    }

    if (event.target.closest('[data-furnace-clear]')) {
      selectedKeys = [];
      api.sfx('tick');
      renderFurnacePanel();
      return;
    }

    if (event.target.closest('[data-furnace-ignite]')) {
      igniteFurnace();
      return;
    }

    if (event.target.closest('[data-arena-fight]')) {
      runArenaBattle();
      return;
    }

    if (event.target.closest('[data-arena-ult]')) {
      if (lastArenaBattle && !lastArenaBattle.finished && lastArenaBattle.rage >= 100) {
        stopBattleRunner();
        stepArenaRound(true);
      }
      return;
    }

    if (event.target.closest('[data-arena-speed]')) {
      battleSpeed = battleSpeed === 1 ? 2 : 1;
      renderArenaPanel(false);
      return;
    }

    if (event.target.closest('[data-arena-skip]')) {
      if (lastArenaBattle && !lastArenaBattle.finished) {
        finalizeArenaBattle(lastArenaBattle);
      }
      return;
    }

    const view = event.target.closest('[data-furnace-view]');
    if (view) {
      const key = view.dataset.furnaceView;
      dialog.close();
      api.openPersonByKey(key);
    }
  });

  dialog.addEventListener('close', () => {
    if (lastArenaBattle && !lastArenaBattle.finished) {
      finalizeArenaBattle(lastArenaBattle);
    }
    stopBattleRunner();
    activeModal = null;
  });

  // 后台定时巡检：每 2 秒同步体力/自动领包/欧皇弹幕轮换
  syncToolbarState();
  renderTicker();
  runAutoClaimCheck();
  statusTicker = setInterval(() => {
    runAutoClaimCheck();
    syncToolbarState();
    const now = Date.now();
    if (now - lastTickerRotate >= 18000) {
      tickerIndex = (tickerIndex + 1) % tickerFeed.length;
      lastTickerRotate = now;
      renderTicker();
    }
    if (activeModal === 'switches' && dialog.open) {
      const statusBox = document.getElementById('cyberMarketStatus');
      if (statusBox) {
        const timing = api.getMarketTiming();
        const lines = statusBox.querySelectorAll('div');
        if (lines[1]) {
          lines[1].innerHTML = `货架重置倒计时：<b>${padClock(timing.shelfLeftMs / 1000)}</b> · 基础免费包：<b>${timing.baseLeftMs > 0 ? padClock(timing.baseLeftMs / 1000) : '可立即领取'}</b>`;
        }
      }
    }
    if (activeModal === 'arena' && dialog.open) {
      const regenEl = document.getElementById('arenaRegenText');
      if (regenEl) {
        const { stamina, nextRegenMs } = syncArenaStamina(now);
        regenEl.textContent = stamina >= ARENA_MAX_STAMINA ? '次数已满' : `下次回复 ${padClock(nextRegenMs / 1000)}`;
      }
    }
  }, 2000);

  return {
    syncToolbarState,
    runAutoClaimCheck,
    announceLuckyPull,
    dispose: () => clearInterval(statusTicker),
  };
}
