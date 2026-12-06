/**
 * 赛博扩展模块：
 * 1. 功能开关面板（含市场卡包倒计时后自动领取）
 * 2. 赛博炼丹炉（5 卡献祭 -> 炸炉返经验 / 破境升档 / 全息或故障风闪卡异变）
 */

export const CYBER_FURNACE_COST = 5;
export const CYBER_PITY_MAX = 5;

export function defaultCyberState() {
  return {
    settings: {
      autoClaimMarket: false,
      autoClaimSilent: false,
    },
    foils: {}, // { [personKey]: 'holo' | 'glitch' }
    furnace: {
      total: 0,
      booms: 0,
      upgrades: 0,
      foils: 0,
      pity: 0,
    },
    autoClaimCount: 0,
    autoClaimLogs: [],
  };
}

export function normalizeCyberState(raw) {
  const base = defaultCyberState();
  if (!raw || typeof raw !== 'object') return base;
  if (raw.settings && typeof raw.settings === 'object') {
    base.settings.autoClaimMarket = raw.settings.autoClaimMarket === true;
    base.settings.autoClaimSilent = raw.settings.autoClaimSilent === true;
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
  const toastHost = document.getElementById('cyberToastHost');
  const dialog = document.getElementById('dialog');
  const dialogBody = document.getElementById('dialogBody');

  if (!switchBtn || !furnaceBtn || !dialog || !dialogBody) return;

  let activeModal = null; // 'switches' | 'furnace' | null
  let selectedKeys = [];
  let lastFurnaceResult = null;
  let statusTicker = 0;

  function ensureCyber() {
    const save = api.getSave();
    if (!save.cyber) save.cyber = defaultCyberState();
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

  function syncToolbarState() {
    const cyber = ensureCyber();
    const on = cyber.settings.autoClaimMarket === true;
    switchBtn.classList.toggle('is-active', on);
    switchBtn.setAttribute('aria-pressed', String(on));
    switchBtn.title = on ? '赛博开关（市场自动领包运行中）' : '赛博功能开关';
  }

  // ===== 1. 市场卡包倒计时后自动领取 =====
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
    showToast(`⚡ ${summary}`);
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
      : '<p style="margin:6px 0 0;opacity:.65;font-size:12px;">暂无自动领取记录，开启后倒计时归零即自动收入囊中。</p>';

    const html = `
      <div class="cyber-panel" data-cyber-panel="switches">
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
            <small>挂机摸鱼防社死：自动领包只飘气泡提示，不播领取音效。</small>
          </div>
          <button type="button" class="cyber-toggle" role="switch"
            data-cyber-toggle="autoClaimSilent"
            aria-checked="${cyber.settings.autoClaimSilent}"
            aria-label="自动领取时静音"></button>
        </div>
        <div class="cyber-status-card" id="cyberMarketStatus">
          <div>状态：<b>${cyber.settings.autoClaimMarket ? '🟢 巡检运行中' : '⚪ 已暂停'}</b> · 累计自动领包 <b>${cyber.autoClaimCount}</b></div>
          <div>货架重置倒计时：<b>${padClock(timing.shelfLeftMs / 1000)}</b> · 基础免费包：<b>${timing.baseLeftMs > 0 ? padClock(timing.baseLeftMs / 1000) : '可立即领取'}</b></div>
          ${logsHtml}
        </div>
      </div>
    `;
    activeModal = 'switches';
    api.openDialog('⚙️ 赛博功能开关', html);
    syncToolbarState();
  }

  // ===== 2. 赛博炼丹炉 =====
  function getEligibleCards() {
    const save = api.getSave();
    const fav = new Set(save.favorites || []);
    const out = [];
    for (const key of save.keys) {
      if (fav.has(key)) continue; // 收藏卡受保护，防误烧
      const p = api.loadCollectedPerson(key);
      if (!p) continue;
      out.push({ key, person: p, foil: save.cyber?.foils?.[key] || null });
    }
    // 优先展示普通低档非闪卡，方便玩家喂炉
    out.sort((a, b) => {
      const fDiff = (a.foil ? 1 : 0) - (b.foil ? 1 : 0);
      if (fDiff !== 0) return fDiff;
      if (a.person.tier !== b.person.tier) return a.person.tier - b.person.tier;
      return a.person.score - b.person.score;
    });
    return out;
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

  function calcTargetTier(picks) {
    if (!picks.length) return 1;
    const avg = picks.reduce((s, x) => s + x.person.tier, 0) / picks.length;
    const max = picks.reduce((m, x) => Math.max(m, x.person.tier), 0);
    return Math.min(4, Math.max(1, Math.round(avg) + 1, max));
  }

  function renderFurnacePanel() {
    const cyber = ensureCyber();
    const eligible = getEligibleCards();
    const eligibleMap = new Map(eligible.map((item) => [item.key, item]));
    selectedKeys = selectedKeys.filter((k) => eligibleMap.has(k)).slice(0, CYBER_FURNACE_COST);
    const picks = selectedKeys.map((k) => eligibleMap.get(k));
    const odds = calcFurnaceOdds(picks, cyber.furnace.pity);
    const tierNames = ['N', 'R', 'SR', 'SSR', 'UR'];
    const pityPct = Math.min(100, Math.round((cyber.furnace.pity / CYBER_PITY_MAX) * 100));

    const slotsHtml = Array.from({ length: CYBER_FURNACE_COST }, (_, idx) => {
      const item = picks[idx];
      if (!item) {
        return `<button type="button" class="furnace-slot" disabled><span>空槽 ${idx + 1}</span></button>`;
      }
      const g = tierNames[item.person.tier] || 'N';
      return `<button type="button" class="furnace-slot filled" data-furnace-remove="${api.safe(item.key)}" title="点击移出">
        <b>${g}${item.foil ? '✦' : ''}</b>
        <span>${api.safe(api.nameOf(item.person))}</span>
      </button>`;
    }).join('');

    let resultHtml = '';
    if (lastFurnaceResult) {
      const r = lastFurnaceResult;
      if (r.kind === 'boom') {
        resultHtml = `<div class="furnace-result boom"><strong>💥 轰！炸炉成灰</strong><br>5 张材料化作赛博青烟，回收炉渣经验 <b>+${r.xpLabel}</b>，丹火保底升至 <b>${cyber.furnace.pity}/${CYBER_PITY_MAX}</b>。</div>`;
      } else if (r.kind === 'upgrade') {
        resultHtml = `<div class="furnace-result upgrade"><strong>⬆️ 破境升档成功！</strong><br>炼成 <b>[${tierNames[r.person.tier]}] ${api.safe(api.nameOf(r.person))}</b>（${r.person.score} 分）<div style="margin-top:8px;"><button type="button" class="furnace-btn" data-furnace-view="${api.safe(r.key)}">查看新卡档案</button></div></div>`;
      } else if (r.kind === 'foil') {
        const foilLabel = r.foil === 'holo' ? '全息镭射 ✦ HOLO' : '赛博故障 ⚡ GLITCH';
        resultHtml = `<div class="furnace-result foil"><strong>🌈 逆天出闪！${foilLabel}</strong><br>变异炼成 <b>[${tierNames[r.person.tier]}] ${api.safe(api.nameOf(r.person))}</b>（${r.person.score} 分），已永久镀膜写入图鉴！<div style="margin-top:8px;"><button type="button" class="furnace-btn" data-furnace-view="${api.safe(r.key)}">立刻欣赏闪卡</button></div></div>`;
      }
    }

    const poolHtml = eligible.length
      ? eligible.slice(0, 60).map((item) => {
          const isSel = selectedKeys.includes(item.key);
          const g = tierNames[item.person.tier] || 'N';
          return `<button type="button" class="furnace-pick${isSel ? ' selected' : ''}" data-furnace-pick="${api.safe(item.key)}">
            <span>${api.safe(api.nameOf(item.person))}${item.foil ? ' ✦' : ''}</span>
            <em>${g}</em>
          </button>`;
        }).join('')
      : '<p style="opacity:.7;font-size:12.5px;margin:4px 0;">暂无可投入的非收藏卡（已收藏的卡片会自动锁定保护）。先去撕几包再来开炉吧！</p>';

    const html = `
      <div class="furnace-wrap" data-cyber-panel="furnace">
        <div class="furnace-header">
          <div>开炉 <b>${cyber.furnace.total}</b> · 出闪 <b>${cyber.furnace.foils}</b> · 炸炉 <b>${cyber.furnace.booms}</b></div>
          <div class="furnace-pity">
            <span>丹火保底 ${cyber.furnace.pity}/${CYBER_PITY_MAX}</span>
            <span class="furnace-pity-bar"><i style="width:${pityPct}%"></i></span>
          </div>
        </div>
        <div class="furnace-slots">${slotsHtml}</div>
        <div class="furnace-odds">
          <span>💥 炸炉返经验 ${odds.boom}%</span>
          <span>⬆️ 破境升档(${tierNames[odds.targetTier]}) ${odds.upgrade}%</span>
          <span>🌈 闪卡异变 ${odds.foil}%${odds.guaranteed ? '（保底必出！）' : ''}</span>
        </div>
        <div class="furnace-actions">
          <button type="button" class="furnace-btn" data-furnace-auto ${eligible.length < CYBER_FURNACE_COST ? 'disabled' : ''}>一键塞入 5 张低档卡</button>
          <button type="button" class="furnace-btn" data-furnace-clear ${selectedKeys.length === 0 ? 'disabled' : ''}>清空</button>
          <button type="button" class="furnace-btn ignite" data-furnace-ignite ${selectedKeys.length !== CYBER_FURNACE_COST ? 'disabled' : ''}>🔥 点火开炉 (${selectedKeys.length}/${CYBER_FURNACE_COST})</button>
        </div>
        ${resultHtml}
        <div style="font-size:12px;opacity:.72;">点击下方非收藏卡装料（共 ${eligible.length} 张可用，显示前 60 张低档卡）：</div>
        <div class="furnace-pool">${poolHtml}</div>
      </div>
    `;

    activeModal = 'furnace';
    api.openDialog('🔥 赛博炼丹炉', html);
  }

  function igniteFurnace() {
    const cyber = ensureCyber();
    const eligible = getEligibleCards();
    const eligibleMap = new Map(eligible.map((item) => [item.key, item]));
    const picks = selectedKeys.map((k) => eligibleMap.get(k)).filter(Boolean);
    if (picks.length !== CYBER_FURNACE_COST) return;

    const odds = calcFurnaceOdds(picks, cyber.furnace.pity);
    const maxInputTier = picks.reduce((m, x) => Math.max(m, x.person.tier), 0);

    // 1. 扣除投入的 5 张卡
    api.removeCards(picks.map((x) => x.key));
    selectedKeys = [];
    cyber.furnace.total += 1;

    // 2. 判定出炉结果
    const roll = Math.random() * 100;
    if (odds.guaranteed || roll < odds.foil) {
      // 🌈 闪卡异变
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
      showToast(`🌈 炼丹炉逆天出闪！[${foilType.toUpperCase()}] ${api.nameOf(forged.person)}`, 'foil');
    } else if (roll < odds.foil + odds.upgrade) {
      // ⬆️ 破境升档
      const forged = api.forgeCard(odds.targetTier);
      cyber.furnace.upgrades += 1;
      cyber.furnace.pity = Math.min(CYBER_PITY_MAX, cyber.furnace.pity + 1);
      api.gainExp(forged.person.tier);
      api.storeSave();
      api.refreshViews();
      api.sfx('claim');
      lastFurnaceResult = { kind: 'upgrade', key: forged.key, person: forged.person };
      showToast(`⬆️ 破境升档！炼出 ${api.nameOf(forged.person)}`);
    } else {
      // 💥 炸炉返经验
      cyber.furnace.booms += 1;
      cyber.furnace.pity = Math.min(CYBER_PITY_MAX, cyber.furnace.pity + 1);
      const bonusTier = Math.min(3, maxInputTier + 1);
      api.gainExp(bonusTier);
      api.storeSave();
      api.refreshViews();
      api.sfx('tick');
      lastFurnaceResult = { kind: 'boom', xpLabel: `T${bonusTier} 炉渣经验` };
    }

    renderFurnacePanel();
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

    const view = event.target.closest('[data-furnace-view]');
    if (view) {
      const key = view.dataset.furnaceView;
      dialog.close();
      api.openPersonByKey(key);
    }
  });

  dialog.addEventListener('close', () => {
    activeModal = null;
  });

  // 后台定时巡检：每 2 秒检查一次自动领包 & 如果开关面板打开则实时刷新倒计时
  syncToolbarState();
  runAutoClaimCheck();
  statusTicker = setInterval(() => {
    runAutoClaimCheck();
    if (activeModal === 'switches' && dialog.open) {
      const statusBox = document.getElementById('cyberMarketStatus');
      if (statusBox) {
        const cyber = ensureCyber();
        const timing = api.getMarketTiming();
        const lines = statusBox.querySelectorAll('div');
        if (lines[1]) {
          lines[1].innerHTML = `货架重置倒计时：<b>${padClock(timing.shelfLeftMs / 1000)}</b> · 基础免费包：<b>${timing.baseLeftMs > 0 ? padClock(timing.baseLeftMs / 1000) : '可立即领取'}</b>`;
        }
      }
    }
  }, 2000);

  return {
    syncToolbarState,
    runAutoClaimCheck,
    dispose: () => clearInterval(statusTicker),
  };
}
