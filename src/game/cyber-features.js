/**
 * 赛博扩展模块（人类档案馆统一视觉版）：
 * 1. 唯一档案 ID（playerId）
 * 2. 功能开关面板（市场卡包倒计时后自动领取、静音、全服欧皇弹幕开关）
 * 3. 全服欧皇弹幕 + 吸欧气分红（+1 随机卡包）
 * 4. 赛博炼丹炉（5 卡献祭 -> 炸炉返经验 / 破境升档 / 全息或故障风闪卡异变）
 * 5. 跨次元 3v3 斗兽场 + 羁绊构筑（图鉴随机抽 3 卡、体力上限 10 每小时回 1、机器人 PK 胜率 66%、胜 3 包 / 负 1 包）
 */

import { mintShatterBlock, formatBlockSerial, verifyMiniChain } from './mini-chain.js';
import {
  getAffixById,
  rollJieAwakening,
  buildFusionBreakthrough,
  aggregateShowcaseAffixes,
  paintBreakthroughOverlay,
} from './breakthrough.js';

export const CYBER_FURNACE_COST = 5;
export const ARENA_MAX_STAMINA = 10;
export const ARENA_REGEN_MS = 60 * 60 * 1000; // 每小时回复 1 次
export const ARENA_BOT_TARGET_WINRATE = 0.66; // 机器人 PK 基准胜率 66%

const TIER_NAMES = ['N', 'R', 'SR', 'SSR', 'UR'];
const FLAME_NAMES = [
  '幽冥青莲火 · N',
  '沧溟玄冰焰 · R',
  '九霄紫雷狱炎 · SR',
  '焚天金乌圣焰 · SSR',
  '太初混沌灭世神炎 · UR',
];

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
      enablePetIntrusion: true,
    },
    foils: {},
    chain: [],
    furnace: {
      total: 0,
      fails: 0,
      holos: 0,
      crackeds: 0,
      shatters: 0,
      shatterPacks: 0,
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
    milestones: {
      claimedIds: [],
      tokens: 1, // 首次打开存档默认附赠 1 次定向铸造碎闪资格
    },
    bag: {
      boxes: 1, // 首次打开存档默认附赠 1 个神秘道具盒子
      limitStones: 1, // 首次打开存档默认附赠 1 颗界限突破石
      opened: 0,
      urDropAt: {},
    },
    slot: {
      energy: 200, // 能量条（单位 %，累计无上限；测试默认给 200% 方便直接摇骰子）
      feverUntil: 0,
      wins: 0,
      losses: 0,
      streak: 0,
      testEnergyDone: true,
    },
    breakthroughs: {},
    showcaseDisabled: [],
    showcaseSlots: [null, null, null, null, null],
    showcaseSlotsInit: false,
    petHidden: {
      lastDay: '',
      dayKey: '',
      dayStartAt: Date.now(),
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
    base.settings.enablePetIntrusion = raw.settings.enablePetIntrusion !== false;
  }
  if (raw.foils && typeof raw.foils === 'object') {
    for (const [k, v] of Object.entries(raw.foils)) {
      if (v === 'holo' || v === 'cracked' || v === 'shatter') base.foils[k] = v;
      else if (v === 'glitch') base.foils[k] = 'cracked';
    }
  }
  if (Array.isArray(raw.chain)) {
    base.chain = raw.chain.filter((b) => b && typeof b === 'object' && Number.isSafeInteger(b.index) && typeof b.hash === 'string').slice(0, 500);
  }
  if (raw.furnace && typeof raw.furnace === 'object') {
    for (const key of ['total', 'fails', 'holos', 'crackeds', 'shatters', 'shatterPacks']) {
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
  if (raw.milestones && typeof raw.milestones === 'object') {
    if (Array.isArray(raw.milestones.claimedIds)) {
      base.milestones.claimedIds = raw.milestones.claimedIds.filter((x) => typeof x === 'string').slice(0, 40);
    }
    const tk = Number(raw.milestones.tokens);
    if (Number.isSafeInteger(tk) && tk >= 0) base.milestones.tokens = tk;
  }
  if (raw.bag && typeof raw.bag === 'object') {
    const bx = Number(raw.bag.boxes);
    if (Number.isSafeInteger(bx) && bx >= 0) base.bag.boxes = bx;
    const ls = Number(raw.bag.limitStones);
    if (Number.isSafeInteger(ls) && ls >= 0) base.bag.limitStones = ls;
    const op = Number(raw.bag.opened);
    if (Number.isSafeInteger(op) && op >= 0) base.bag.opened = op;
    if (raw.bag.urDropAt && typeof raw.bag.urDropAt === 'object') {
      base.bag.urDropAt = { ...raw.bag.urDropAt };
    }
  }
  if (Array.isArray(raw.showcaseDisabled)) {
    base.showcaseDisabled = raw.showcaseDisabled.filter((s) => typeof s === 'string').slice(0, 200);
  }
  if (Array.isArray(raw.showcaseSlots)) {
    base.showcaseSlots = Array.from({ length: 5 }, (_, i) => (typeof raw.showcaseSlots[i] === 'string' ? raw.showcaseSlots[i] : null));
    base.showcaseSlotsInit = raw.showcaseSlotsInit === true || base.showcaseSlots.some(Boolean);
  }
  if (raw.slot && typeof raw.slot === 'object') {
    const en = Number(raw.slot.energy);
    if (Number.isFinite(en) && en >= 0) base.slot.energy = Math.floor(en);
    const fu = Number(raw.slot.feverUntil);
    if (Number.isFinite(fu) && fu >= 0) base.slot.feverUntil = fu;
    const w = Number(raw.slot.wins);
    if (Number.isSafeInteger(w) && w >= 0) base.slot.wins = w;
    const l = Number(raw.slot.losses);
    if (Number.isSafeInteger(l) && l >= 0) base.slot.losses = l;
    const st = Number(raw.slot.streak);
    if (Number.isSafeInteger(st) && st >= 0) base.slot.streak = st;
    base.slot.testEnergyDone = raw.slot.testEnergyDone === true;
    if (!base.slot.testEnergyDone) {
      base.slot.energy += 200;
      base.slot.testEnergyDone = true;
    }
  }
  if (raw.breakthroughs && typeof raw.breakthroughs === 'object') {
    for (const [k, v] of Object.entries(raw.breakthroughs)) {
      if (v && typeof v === 'object' && Number.isFinite(v.mult) && v.mult >= 1 && v.mult <= 8) {
        base.breakthroughs[k] = {
          ...v,
          mult: Number(v.mult),
          formName: String(v.displayName || v.formName || '界·觉醒'),
          displayName: String(v.displayName || v.formName || '界·觉醒'),
          affixIds: Array.isArray(v.affixIds) ? v.affixIds.filter((s) => typeof s === 'string').slice(0, 6) : [],
        };
      }
    }
  }
  if (raw.petHidden && typeof raw.petHidden === 'object') {
    if (typeof raw.petHidden.lastDay === 'string') base.petHidden.lastDay = raw.petHidden.lastDay.slice(0, 16);
    if (typeof raw.petHidden.dayKey === 'string') base.petHidden.dayKey = raw.petHidden.dayKey.slice(0, 16);
    const ds = Number(raw.petHidden.dayStartAt);
    if (Number.isFinite(ds) && ds > 0) base.petHidden.dayStartAt = ds;
  }
  if (Number.isSafeInteger(raw.autoClaimCount) && raw.autoClaimCount >= 0) {
    base.autoClaimCount = raw.autoClaimCount;
  }
  if (Array.isArray(raw.autoClaimLogs)) {
    base.autoClaimLogs = raw.autoClaimLogs.filter((s) => typeof s === 'string').slice(0, 8);
  }
  return base;
}

export function foilBadgeMarkup() {
  // 碎闪/碎卡/闪卡标记已统一精简为编号开头的单个 Emoji，不再单独堆文字胶囊
  return '';
}

export function serialFlipMarkup(person, foil, block = null) {
  const emoji = foil === 'shatter' ? '💎 ' : foil === 'cracked' ? '❖ ' : foil === 'holo' ? '✦ ' : '';
  const noText = `${emoji}NO. ${String(person.id).padStart(11, '0')}`;
  if (foil === 'shatter' && person.tier === 4 && block) {
    const chainText = `💎 ${formatBlockSerial(block)}`;
    return `<span class="serial-flip-wrap"><button type="button" class="serial-flip" data-serial-flip="1" title="点击翻转查看 UR 链上防伪编号"><span class="sf-front">${noText} ⇄</span><span class="sf-back">${chainText}</span></button><button type="button" class="serial-flip-cert" data-chain-inspect="${block.index}" title="查验链上证书">验真</button></span>`;
  }
  return `<span class="serial">${noText}</span>`;
}

export function foilClassName(foil, tier = 0) {
  if (foil === 'shatter') return tier === 4 ? ' cyber-foil-shatter cyber-foil-shatter-ur' : ' cyber-foil-shatter';
  if (foil === 'cracked') return ' cyber-foil-cracked';
  if (foil === 'holo') return ' cyber-foil-holo';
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
  const bagBtn = document.getElementById('bagButton');
  const bagBadge = document.getElementById('bagBadge');
  const slotPill = document.getElementById('cyberSlotPill');
  const slotPctEl = document.getElementById('cyberSlotPct');
  const slotFillEl = document.getElementById('cyberSlotFill');
  const slotFeverEl = document.getElementById('cyberSlotFever');
  const tickerEl = document.getElementById('cyberTicker');
  const toastHost = document.getElementById('cyberToastHost');
  const dialog = document.getElementById('dialog');
  const dialogBody = document.getElementById('dialogBody');

  if (!switchBtn || !furnaceBtn || !arenaBtn || !dialog || !dialogBody) return null;

  let activeModal = null; // 'switches' | 'furnace' | 'arena' | 'milestone' | 'bag' | 'slot' | 'limitbreak' | null
  let selectedKeys = [];
  let furnaceTargetTier = 0; // 默认选 N 阶
  let furnaceBusy = false;
  let lastFurnaceResult = null;
  let showcaseExpanded = false;
  let boxSpinning = false;
  let lastBoxPrize = null;
  let diceRolling = false;
  let lastSlotOutcome = null;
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
    if (bagBadge) {
      const pendingDaily = countPendingUrBoxes().total;
      const totalBag = (cyber.bag?.boxes || 0) + (cyber.bag?.limitStones || 0) + pendingDaily;
      bagBadge.textContent = String(totalBag);
      bagBadge.hidden = totalBag <= 0;
    }
    if (slotPill) {
      const energy = Math.floor(cyber.slot?.energy || 0);
      const feverLeft = Math.max(0, (cyber.slot?.feverUntil || 0) - Date.now());
      const glow = Math.min(1, energy / 350);
      slotPill.style.setProperty('--energy-glow', glow.toFixed(2));
      if (slotPctEl) slotPctEl.textContent = `${energy}%`;
      if (slotFillEl) slotFillEl.style.width = `${Math.min(100, energy)}%`;
      slotPill.classList.toggle('ready', energy >= 100);
      slotPill.classList.toggle('fever', feverLeft > 0);
      if (slotFeverEl) {
        slotFeverEl.hidden = feverLeft <= 0;
        if (feverLeft > 0) {
          const sec = Math.ceil(feverLeft / 1000);
          slotFeverEl.textContent = `🔥×2 ${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
        }
      }
    }
  }

  const FURNACE_ENERGY_BY_TIER = [5, 10, 25, 80, 200]; // N/R/SR/SSR/UR 炼出特效卡对应充能 %

  function isFeverActive() {
    const cyber = ensureCyber();
    return (cyber.slot?.feverUntil || 0) > Date.now();
  }

  function addSlotEnergy(amount = 1, fromDraw = false) {
    let add = Number(amount) || 0;
    if (add <= 0) return;
    if (fromDraw) {
      const buffs = getShowcaseBuffs().totals;
      if (buffs.slotEnergyPct !== 0) add = add * Math.max(0.1, 1 + buffs.slotEnergyPct / 100);
    }
    const whole = Math.floor(add);
    const frac = add - whole;
    const finalAdd = whole + (Math.random() < frac ? 1 : 0);
    if (finalAdd <= 0) return;
    const cyber = ensureCyber();
    if (!cyber.slot) cyber.slot = { energy: 0, feverUntil: 0, wins: 0, losses: 0, testEnergyDone: true };
    cyber.slot.energy = (cyber.slot.energy || 0) + finalAdd; // 累计无上限
    syncToolbarState();
  }

  function triggerShowcaseCurses() {
    const buffs = getShowcaseBuffs().totals;
    const cyber = ensureCyber();
    const save = api.getSave();
    // 1. 负面词条【手滑卖卡】：小概率随机弄丢 1 张非收藏、非特效的普通 N/R 卡
    if (buffs.loseCardChance > 0 && Math.random() < buffs.loseCardChance) {
      const favSet = new Set(save.favorites || []);
      const victims = (save.keys || []).filter((k) => {
        if (favSet.has(k) || cyber.foils?.[k]) return false;
        const p = api.loadCollectedPerson(k);
        return p && p.tier <= 1;
      });
      if (victims.length > 0) {
        const dropKey = victims[Math.floor(Math.random() * victims.length)];
        const dropPerson = api.loadCollectedPerson(dropKey);
        const idx = save.keys.indexOf(dropKey);
        if (idx >= 0) {
          save.keys.splice(idx, 1);
          api.storeSave();
          showToast(`💀 触发负面词条【手滑卖卡】！不小心弄丢了普通卡「${dropPerson ? api.nameOf(dropPerson) : dropKey}」…`);
        }
      }
    }
    // 2. 负面词条【天谴之人】：小概率被偷走 5% 虎机能量
    if (buffs.stealEnergyChance > 0 && Math.random() < buffs.stealEnergyChance) {
      if (cyber.slot && cyber.slot.energy >= 5) {
        cyber.slot.energy = Math.max(0, cyber.slot.energy - 5);
        api.storeSave();
        syncToolbarState();
        showToast('⚡ 触发负面词条【天谴之人】！遭雷劈偷走了 5% 时空🐯机能量！');
      }
    }
  }

  function ensureShowcaseSlots() {
    const cyber = ensureCyber();
    const validEntries = getUrShatterEntries();
    const validSet = new Set(validEntries.map((e) => e.block.cardKey));
    if (!Array.isArray(cyber.showcaseSlots) || cyber.showcaseSlots.length !== 5) {
      cyber.showcaseSlots = [null, null, null, null, null];
    }
    const seen = new Set();
    for (let i = 0; i < 5; i++) {
      const k = cyber.showcaseSlots[i];
      if (!k || !validSet.has(k) || seen.has(k)) {
        cyber.showcaseSlots[i] = null;
      } else {
        seen.add(k);
      }
    }
    if (!cyber.showcaseSlotsInit && validEntries.length) {
      // 首次初始化自动按已突破优先填入前 5 个槽位
      const sorted = validEntries.slice().sort((a, b) => {
        const ba = cyber.breakthroughs?.[a.block.cardKey] ? 1 : 0;
        const bb = cyber.breakthroughs?.[b.block.cardKey] ? 1 : 0;
        return bb - ba;
      });
      for (let i = 0; i < Math.min(5, sorted.length); i++) {
        cyber.showcaseSlots[i] = sorted[i].block.cardKey;
      }
      cyber.showcaseSlotsInit = true;
    }
    return cyber.showcaseSlots;
  }

  function getActiveShowcaseKeys() {
    return ensureShowcaseSlots().filter(Boolean);
  }

  function getShowcaseBuffs() {
    const cyber = ensureCyber();
    return aggregateShowcaseAffixes(cyber, getActiveShowcaseKeys());
  }

  function openShowcaseSlotPicker(slotIndex) {
    const idx = Math.max(0, Math.min(4, Number(slotIndex) || 0));
    const cyber = ensureCyber();
    const slots = ensureShowcaseSlots();
    const currentKey = slots[idx];
    const entries = getUrShatterEntries();
    const listHtml = entries.length
      ? entries.map(({ block, person }) => {
          const lb = cyber.breakthroughs?.[block.cardKey];
          const inSlot = slots.indexOf(block.cardKey);
          const title = lb?.displayName || lb?.formName || api.nameOf(person);
          const badges = (lb?.affixIds || []).map((id) => getAffixById(id)).filter(Boolean)
            .map((af) => `<span class="lb-mini-tag ${af.rarity}">[${api.safe(af.name)}]</span>`).join('');
          return `<button type="button" class="furnace-pick${block.cardKey === currentKey ? ' is-picked' : ''}" data-showcase-assign-slot="${idx}" data-showcase-assign-key="${api.safe(block.cardKey)}">
            <span style="display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0;">
              <b>💎 ${api.safe(title)}</b>
              ${badges ? `<span style="display:flex;flex-wrap:wrap;gap:3px;">${badges}</span>` : '<small style="color:var(--arc-ink-2);font-size:10.5px;">未界限突破（暂无词条）</small>'}
            </span>
            <em>${inSlot >= 0 ? `槽位 #${inSlot + 1}` : '可放入'}</em>
          </button>`;
        }).join('')
      : '<p style="font-size:12.5px;color:var(--arc-ink-2);">暂未拥有 UR 碎闪卡。</p>';

    activeModal = 'showcase-slot';
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog(`🏛 选择放入「殿堂生效槽位 #${idx + 1}」的 UR 碎闪`, `
      <div class="cyber-panel">
        <div class="cyber-status-card" style="font-size:12px;">
          仅殿堂展柜 <b>前 5 个槽位</b> 的 UR 碎闪词条会全局生效；点击下方任意 UR 碎闪卡即可放入或替换槽位 #${idx + 1}。
        </div>
        <div class="milestone-forge-list">${listHtml}</div>
        ${currentKey ? `<div class="furnace-actions"><button type="button" class="arc-btn" data-showcase-clear-slot="${idx}">清空槽位 #${idx + 1}</button></div>` : ''}
      </div>
    `);
  }

  // ===== 1. 全服欧皇弹幕 + 吸欧气分红（联机房自动切换为真实玩家狗叫嘲讽速报） =====
  let raceTickerOnly = false;

  function renderTicker() {
    if (!tickerEl) return;
    const cyber = ensureCyber();
    if (!cyber.settings.showTicker) {
      tickerEl.hidden = true;
      return;
    }
    if (!tickerFeed.length) {
      tickerEl.hidden = true;
      return;
    }
    tickerEl.hidden = false;
    const item = tickerFeed[tickerIndex % tickerFeed.length];
    const claimed = cyber.ticker.claimedIds.includes(item.id);
    const btnLabel = claimed ? `已吸欧气 (${item.likes})` : `吸欧气 +1包`;
    const tagText = item.tag || '欧皇速报';
    const bodyHtml = item.customHtml
      ? item.customHtml
      : `<b>${api.safe(item.player)}</b> ${api.safe(item.mode)} <b>[${api.safe(item.tier)}] ${api.safe(item.card)}</b>`;
    tickerEl.innerHTML = `
      <div class="cyber-ticker-main">
        <span class="cyber-ticker-tag">${api.safe(tagText)}</span>
        <span class="cyber-ticker-text">${bodyHtml}</span>
      </div>
      ${item.noSuck ? '' : `<button type="button" class="cyber-suck-btn" data-ticker-suck="${api.safe(item.id)}" ${claimed ? 'disabled' : ''}>${btnLabel}</button>`}
    `;
  }

  function setRaceTickerMode(roomId) {
    raceTickerOnly = true;
    tickerFeed.length = 0;
    tickerFeed.push({
      id: `race-intro-${roomId}`,
      tag: '竞技狗叫台',
      customHtml: `房 <b>#${api.safe(roomId)}</b> 全员新档开卷！谁先摸出第一张 UR 谁先狗叫，榜尾请自觉吃土 🐶`,
      likes: 0,
      noSuck: true,
    });
    tickerIndex = 0;
    lastTickerRotate = Date.now();
    renderTicker();
  }

  function pushLiveTickerEvent({ id, tag = '狗叫速报', html = '', text = '', noSuck = false }) {
    const entry = {
      id: id || `live-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      tag,
      customHtml: html || api.safe(text),
      likes: 1,
      noSuck,
    };
    if (tickerFeed.some((x) => x.id === entry.id)) return;
    // 收到第一条真实播报后清掉开场白
    if (tickerFeed.length === 1 && tickerFeed[0].id.startsWith('race-intro-')) {
      tickerFeed.length = 0;
    }
    tickerFeed.unshift(entry);
    if (tickerFeed.length > 24) tickerFeed.length = 24;
    tickerIndex = 0;
    lastTickerRotate = Date.now();
    renderTicker();
  }

  function announceLuckyPull(person, mode = '抽中') {
    if (!person || person.tier < 3) return;
    if (raceTickerOnly) {
      api.onRaceHighlight?.({
        kind: mode.includes('碎闪') ? 'shatter' : person.tier === 4 ? 'ur' : 'ssr',
        cardName: api.nameOf(person),
        tier: TIER_NAMES[person.tier] || 'SSR',
        mode,
      });
      return;
    }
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
        <div class="cyber-switch-row">
          <div class="cyber-switch-info">
            <strong>三小只随机乱入互动（每小时 3 次）</strong>
            <small>三小只会跑进来吃图标、拳打脚踢捣蛋（走后自动修复），点几次可换装，互动满 5 次甩礼盒跑掉 🎁。隐藏款每天限 1 次（5% 起跳，每小时 +19%，当前 ${getHiddenChancePct()}%）。</small>
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;">
              <button type="button" class="arc-btn" data-pet-summon="" style="padding:3px 8px;font-size:11px;">🎲 随机</button>
              <button type="button" class="arc-btn" data-pet-summon="hakimi" style="padding:3px 8px;font-size:11px;">🐱 哈基米</button>
              <button type="button" class="arc-btn" data-pet-summon="dragon" style="padding:3px 8px;font-size:11px;">🐲 做题🐲</button>
              <button type="button" class="arc-btn" data-pet-summon="whale" style="padding:3px 8px;font-size:11px;">🐳 大肥鱼</button>
              <button type="button" class="arc-btn seal" data-pet-summon="hidden" style="padding:3px 8px;font-size:11px;">🎉 隐藏款</button>
            </div>
          </div>
          <button type="button" class="cyber-toggle" role="switch"
            data-cyber-toggle="enablePetIntrusion"
            aria-checked="${cyber.settings.enablePetIntrusion}"
            aria-label="三小只随机乱入互动"></button>
        </div>
        <div class="cyber-status-card" id="cyberMarketStatus">
          <div>状态：<b>${cyber.settings.autoClaimMarket ? '巡检运行中' : '已暂停'}</b> · 累计自动领包 <b>${cyber.autoClaimCount}</b></div>
          <div>货架重置倒计时：<b>${padClock(timing.shelfLeftMs / 1000)}</b> · 基础免费包：<b>${timing.baseLeftMs > 0 ? padClock(timing.baseLeftMs / 1000) : '可立即领取'}</b></div>
          ${logsHtml}
        </div>
      </div>
    `;
    activeModal = 'switches';
    dialog.classList.remove('cyber-wide-dialog');
    api.openDialog('功能开关', html);
    syncToolbarState();
  }

  // ===== 3. 赛博炼丹炉（五阶中二火焰 + 旋转魔法阵 + 稀有度筛选一键放入重复卡 + UR 专属碎闪区块链） =====
  function mintShatterForCard(person, key) {
    const cyber = ensureCyber();
    cyber.foils[key] = 'shatter';
    // 只有 UR 碎闪才配拥有唯一区块链防伪编号，凸显最高阶身份感！
    if (!person || person.tier !== 4) return null;
    const existing = cyber.chain.find((b) => b.cardKey === key);
    if (existing) return existing;
    const block = mintShatterBlock(cyber.chain, {
      playerId: cyber.playerId,
      cardKey: key,
      cardName: api.nameOf(person),
      tier: person.tier,
    });
    return block;
  }

  // 特效卡包默认特效概率：33% 碎、33% 闪、33% 碎闪
  function rollFoilForPack(person, key) {
    const cyber = ensureCyber();
    const r = Math.random();
    let foil = 'holo';
    if (r < 1 / 3) foil = 'cracked';
    else if (r < 2 / 3) foil = 'holo';
    else foil = 'shatter';

    let block = null;
    if (foil === 'shatter') {
      block = mintShatterForCard(person, key);
      if (block) announceLuckyPull(person, `开出 UR 💎 碎闪 (${formatBlockSerial(block)})`);
    } else {
      // 不降级已有更高级特效
      const rank = { holo: 1, cracked: 2, shatter: 3 };
      const cur = cyber.foils[key];
      if (!cur || (rank[foil] || 0) >= (rank[cur] || 0)) {
        cyber.foils[key] = foil;
      }
    }
    return { foil, block };
  }

  // 自然开包 0.1% 极低“原生碎闪”异变（欧气狂热期间翻倍为 0.2%）
  function rollNaturalShatter(person, key) {
    const cyber = ensureCyber();
    if (cyber.foils[key] === 'shatter') return null;
    const buffs = getShowcaseBuffs().totals;
    const baseRate = isFeverActive() ? 0.002 : 0.001;
    const rate = baseRate * Math.max(0.05, 1 + (buffs.naturalShatterPct || 0) / 100);
    if (Math.random() >= rate) return null;
    const block = mintShatterForCard(person, key);
    const serialNote = block ? ` · 防伪 ${formatBlockSerial(block)}` : '';
    showToast(`💎 天降异变！原生碎闪 [${TIER_NAMES[person.tier]}] ${api.nameOf(person)}${serialNote}`, 'foil');
    if (person.tier >= 3) {
      announceLuckyPull(person, `原生异变 💎 碎闪${block ? ` (${formatBlockSerial(block)})` : ''}`);
    }
    return { foil: 'shatter', block };
  }

  // 奖杯四档难度发包奖励：0 普通=1随机包 / 1 进阶蓝=2随机包 / 2 挑战紫=全稀有度特效包 / 3&4 最高级=SSR70%/UR30%特效包
  function grantTrophyReward(grade) {
    if (grade <= 0) {
      const r = api.grantRandomPacks(1);
      api.playPackRewardFx(1);
      showToast(`🏆 普通奖杯奖励：${r.names.join('、')}`);
      return { label: '1 随机卡包', names: r.names };
    }
    if (grade === 1) {
      const r = api.grantRandomPacks(2);
      api.playPackRewardFx(2);
      showToast(`🏆 进阶奖杯奖励：${r.names.join('、')}`);
      return { label: '2 随机卡包', names: r.names };
    }
    if (grade === 2) {
      api.grantSpecificPack('fxAll:1', 1);
      api.playPackRewardFx(3);
      showToast('🏆 挑战奖杯奖励：全稀有度特效包 ×1', 'foil');
      return { label: '全稀有度特效包 ×1', names: ['全稀有度特效包'] };
    }
    api.grantSpecificPack('fxHigh:1', 1);
    api.playPackRewardFx(4);
    showToast('🏆 至尊奖杯奖励：高阶特效包 (SSR 70% / UR 30%) ×1', 'foil');
    return { label: '高阶特效包 ×1', names: ['高阶特效包'] };
  }

  function showChainCertificate(blockIndex) {
    const cyber = ensureCyber();
    const block = cyber.chain.find((b) => b.index === Number(blockIndex));
    if (!block) return;
    const check = verifyMiniChain(cyber.chain);
    const timeStr = new Date(block.timestamp).toLocaleString('zh-CN', { hour12: false });
    const html = `
      <div class="chain-cert">
        <div><strong>👑 UR 碎闪专属 · 链上唯一防伪证书</strong></div>
        <div class="chain-cert-box">
          <div>链上编号：<b>${api.safe(formatBlockSerial(block))}</b></div>
          <div>区块高度：#${block.index}（全链共 ${cyber.chain.length} 块）</div>
          <div>绑定档案：${api.safe(block.cardName)} [UR] (${api.safe(block.cardKey)})</div>
          <div>铸造者 ID：${api.safe(block.playerId)}</div>
          <div>铸造时间：${api.safe(timeStr)}</div>
          <div>前块哈希：${api.safe(block.prevHash)}</div>
          <div>本块哈希：${api.safe(block.fullHash || block.hash)}</div>
          <div>PoW Nonce：${block.nonce}</div>
          <div>链上验真：<b>${check.valid ? '✓ SHA-256 哈希链校验通过' : `✗ 异常（${api.safe(check.reason || '')}）`}</b></div>
        </div>
      </div>
    `;
    dialog.classList.remove('cyber-wide-dialog');
    api.openDialog('UR 碎闪区块链防伪存证', html);
  }

  function getEligibleCards() {
    const save = api.getSave();
    const fav = new Set(save.favorites || []);
    const foils = save.cyber?.foils || {};
    const nameCounts = new Map();
    const raw = [];
    for (const key of save.keys) {
      if (fav.has(key) || foils[key]) continue; // 自动保护收藏卡与已有特效卡
      const p = api.loadCollectedPerson(key);
      if (!p) continue;
      const n = api.nameOf(p);
      nameCounts.set(n, (nameCounts.get(n) || 0) + 1);
      raw.push({ key, person: p, name: n, foil: null });
    }
    raw.sort((a, b) => {
      // 同名重复卡优先被选中献祭，其次按低分排序
      const dupDiff = ((nameCounts.get(b.name) > 1) ? 1 : 0) - ((nameCounts.get(a.name) > 1) ? 1 : 0);
      if (dupDiff !== 0) return dupDiff;
      if (a.person.tier !== b.person.tier) return a.person.tier - b.person.tier;
      return a.person.score - b.person.score;
    });
    return raw;
  }

  function buildMagicCircleSvg(picks) {
    // 400x400 坐标系，圆心 (200, 206)，五芒星外接圆半径 148
    const cx = 200;
    const cy = 206;
    const r = 148;
    const verts = Array.from({ length: 5 }, (_, i) => {
      const deg = -90 + i * 72;
      const rad = (deg * Math.PI) / 180;
      return [+(cx + r * Math.cos(rad)).toFixed(1), +(cy + r * Math.sin(rad)).toFixed(1)];
    });
    // 五芒星连线顺序 0->2->4->1->3->0
    const starOrder = [0, 2, 4, 1, 3, 0];
    const starPoints = starOrder.map((i) => `${verts[i][0]},${verts[i][1]}`).join(' ');
    const pentagonPoints = verts.map(([x, y]) => `${x},${y}`).join(' ');
    const ticks = Array.from({ length: 24 }, (_, i) => {
      const rad = ((i * 15) * Math.PI) / 180;
      const x1 = (cx + 162 * Math.cos(rad)).toFixed(1);
      const y1 = (cy + 162 * Math.sin(rad)).toFixed(1);
      const x2 = (cx + 172 * Math.cos(rad)).toFixed(1);
      const y2 = (cy + 172 * Math.sin(rad)).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="mc-stroke" stroke-width="${i % 3 === 0 ? 1.5 : 0.8}"/>`;
    }).join('');
    const innerRunes = Array.from({ length: 12 }, (_, i) => {
      const rad = ((i * 30) * Math.PI) / 180;
      const x = (cx + 112 * Math.cos(rad)).toFixed(1);
      const y = (cy + 112 * Math.sin(rad)).toFixed(1);
      return `<circle cx="${x}" cy="${y}" r="2.2" class="mc-stroke" fill="currentColor"/>`;
    }).join('');

    return `<svg class="furnace-circle" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <g class="mc-ring-outer">
        <circle cx="${cx}" cy="${cy}" r="174" fill="none" class="mc-stroke" stroke-width="1.3"/>
        <circle cx="${cx}" cy="${cy}" r="160" fill="none" class="mc-stroke" stroke-width="0.9" stroke-dasharray="6 4"/>
        ${ticks}
      </g>
      <g class="mc-ring-inner">
        <circle cx="${cx}" cy="${cy}" r="122" fill="none" class="mc-stroke" stroke-width="1.1" stroke-dasharray="10 5"/>
        <circle cx="${cx}" cy="${cy}" r="96" fill="none" class="mc-stroke" stroke-width="0.8"/>
        ${innerRunes}
      </g>
      <polygon points="${pentagonPoints}" fill="none" class="mc-stroke" stroke-width="1"/>
      <polyline points="${starPoints}" class="mc-star"/>
      ${verts.map(([x, y], idx) => `<line x1="${x}" y1="${y}" x2="${cx}" y2="${cy}" class="mc-ray${picks[idx] ? ' lit' : ''}"/>`).join('')}
      ${verts.map(([x, y], idx) => `<circle cx="${x}" cy="${y}" r="${picks[idx] ? 6 : 4.2}" class="mc-node${picks[idx] ? ' lit' : ''}"/>`).join('')}
    </svg>`;
  }

  function renderFurnacePanel() {
    const cyber = ensureCyber();
    const eligible = getEligibleCards();
    const eligibleMap = new Map(eligible.map((item) => [item.key, item]));

    // 统计各稀有度可投入的重复/冗余卡数
    const tierCounts = [0, 0, 0, 0, 0];
    for (const item of eligible) tierCounts[item.person.tier] = (tierCounts[item.person.tier] || 0) + 1;

    // 过滤已选槽位，保持与当前选中稀有度一致
    selectedKeys = selectedKeys
      .filter((k) => eligibleMap.has(k) && eligibleMap.get(k).person.tier === furnaceTargetTier)
      .slice(0, CYBER_FURNACE_COST);
    const picks = selectedKeys.map((k) => eligibleMap.get(k));
    const flameTier = furnaceTargetTier;
    const poolCount = tierCounts[flameTier] || 0;

    const slotsHtml = Array.from({ length: CYBER_FURNACE_COST }, (_, idx) => {
      const item = picks[idx];
      if (!item) {
        return `<button type="button" class="furnace-slot pos-${idx}" data-furnace-slot-add ${poolCount <= picks.length ? 'disabled' : ''} title="点击装入 1 张 ${TIER_NAMES[flameTier]} 重复卡"><span>阵眼 ${idx + 1}</span></button>`;
      }
      const g = TIER_NAMES[item.person.tier] || 'N';
      return `<button type="button" class="furnace-slot pos-${idx} filled" data-furnace-remove="${api.safe(item.key)}" title="点击移出">
        <b>${g}</b>
        <span>${api.safe(api.nameOf(item.person))}</span>
      </button>`;
    }).join('');

    const circleSvg = buildMagicCircleSvg(picks);

    const feverMult = isFeverActive() ? 2 : 1;
    const oddsHtml = flameTier === 4
      ? `<span>💎 碎闪卡包 ${1 * feverMult}%（开出 UR 碎闪带链上唯一防伪编号）</span><span>💨 失败消失 ${100 - 1 * feverMult}%</span>`
      : `<span>💎 碎闪卡 ${3 * feverMult}%</span><span>❖ 碎卡 ${7 * feverMult}%</span><span>✦ 闪卡 ${8 * feverMult}%</span><span>💨 失败消失 ${100 - 18 * feverMult}%</span>`;

    const tierTabsHtml = TIER_NAMES.map((name, idx) => `
      <button type="button" class="furnace-tier-btn${idx === flameTier ? ' active' : ''}" data-furnace-tier="${idx}">
        <span>${name}</span><em>${tierCounts[idx]}</em>
      </button>
    `).join('');

    let resultHtml = '';
    if (lastFurnaceResult) {
      const r = lastFurnaceResult;
      if (r.kind === 'fail') {
        resultHtml = `<div class="furnace-result boom"><strong>炼丹失败 · 灰飞烟灭</strong><br>5 张 ${TIER_NAMES[r.tier]} 材料已在丹火中化作虚无。</div>`;
      } else if (r.kind === 'shatterPack') {
        resultHtml = `<div class="furnace-result foil"><strong>💎 神迹降临！炼出「碎闪卡包 ×1」</strong><br>已放入主页卡包托盘，撕开必得 1 张随机稀有度碎闪卡（UR 碎闪独享链上防伪编号）！</div>`;
      } else if (r.kind === 'batch') {
        const wonChips = r.wonCards.length
          ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">${r.wonCards.slice(0, 8).map((c) => `<button type="button" class="arc-btn" data-furnace-view="${api.safe(c.key)}">${c.foil === 'shatter' ? '💎' : c.foil === 'cracked' ? '❖' : '✦'} ${api.safe(api.nameOf(c.person))}</button>`).join('')}</div>`
          : '';
        resultHtml = `<div class="furnace-result ${r.shatters || r.shatterPacks ? 'foil' : r.wonCards.length ? 'upgrade' : 'boom'}">
          <strong>🔥 多炉连炼完成（共 ${r.runs} 炉 · 消耗 ${r.runs * CYBER_FURNACE_COST} 张 ${TIER_NAMES[r.tier]}）</strong><br>
          ${r.tier === 4
            ? `💎 碎闪卡包 ×<b>${r.shatterPacks}</b> · 💨 失败 <b>${r.fails}</b> 炉`
            : `💎 碎闪 ×<b>${r.shatters}</b> · ❖ 碎卡 ×<b>${r.crackeds}</b> · ✦ 闪卡 ×<b>${r.holos}</b> · 💨 失败 <b>${r.fails}</b> 炉`}
          ${r.boxes > 0 ? ` · 🎁 道具盒子 +<b>${r.boxes}</b>` : ''}
          ${wonChips}
        </div>`;
      } else {
        const label = r.foil === 'shatter' ? '💎 碎闪卡' : r.foil === 'cracked' ? '❖ 碎卡' : '✦ 闪卡';
        resultHtml = `<div class="furnace-result ${r.foil === 'shatter' ? 'foil' : 'upgrade'}"><strong>炼丹大成！出炉 ${label}</strong><br>获得 <b>[${TIER_NAMES[r.person.tier]}] ${api.safe(api.nameOf(r.person))}</b>${r.serial ? `（链上防伪 ${api.safe(r.serial)}）` : ''}<div style="margin-top:8px;"><button type="button" class="arc-btn primary" data-furnace-view="${api.safe(r.key)}">查看卡片</button></div></div>`;
      }
    }

    const maxBatches = Math.min(10, Math.floor(poolCount / CYBER_FURNACE_COST));
    const multiBtnHtml = maxBatches >= 2
      ? `<button type="button" class="arc-btn primary" data-furnace-batch="${maxBatches}">多炉连炼 ×${maxBatches}炉</button>`
      : '';
    const html = `
      <div class="furnace-wrap" data-cyber-panel="furnace">
        <div class="furnace-header">
          <div>开炉 <b>${cyber.furnace.total}</b> · 碎闪 <b>${cyber.furnace.shatters}</b> · 碎 <b>${cyber.furnace.crackeds}</b> · 闪 <b>${cyber.furnace.holos}</b></div>
          <div style="font-size:12px;color:var(--arc-ink-2);">UR 碎闪链存证 <b>#${cyber.chain.length}</b></div>
        </div>
        <div class="furnace-altar flame-tier-${flameTier}${selectedKeys.length === CYBER_FURNACE_COST ? ' ready' : ''}" id="furnaceAltar">
          <img class="furnace-magic-img" src="./assets/images/magic-circle.png" alt="" aria-hidden="true">
          ${circleSvg}
          <div class="furnace-flame-wrap" aria-hidden="true">
            <img class="furnace-flame" src="./assets/images/flame-vfx.png" alt="">
            <img class="furnace-flame layer2" src="./assets/images/flame-vfx.png" alt="">
          </div>
          <div class="furnace-center"><img class="furnace-body" src="./assets/images/furnace.png" alt="古铜炼丹炉"></div>
          ${slotsHtml}
          <span class="furnace-flame-label">${FLAME_NAMES[flameTier]}</span>
        </div>
        <div class="furnace-odds">${oddsHtml}</div>
        <div class="furnace-tier-tabs" role="tablist" aria-label="选择炼丹稀有度">${tierTabsHtml}</div>
        <div class="furnace-actions">
          <button type="button" class="arc-btn" data-furnace-auto="${flameTier}" ${poolCount < CYBER_FURNACE_COST || furnaceBusy ? 'disabled' : ''}>一键放入重复卡</button>
          <button type="button" class="arc-btn" data-furnace-clear ${selectedKeys.length === 0 || furnaceBusy ? 'disabled' : ''}>清空</button>
          <button type="button" class="arc-btn seal" data-furnace-ignite ${selectedKeys.length !== CYBER_FURNACE_COST || furnaceBusy ? 'disabled' : ''}>${furnaceBusy ? '炼制中…' : `点火开炉 (${selectedKeys.length}/${CYBER_FURNACE_COST})`}</button>
          ${multiBtnHtml}
        </div>
        ${resultHtml}
        <div class="furnace-dup-summary">
          <span>当前 <b>${TIER_NAMES[flameTier]}</b> 阶可投入重复卡：<b>${poolCount}</b> 张</span>
          <span>已装入 <b>${picks.length}</b> / ${CYBER_FURNACE_COST} · 收藏卡与特效卡自动保护</span>
        </div>
      </div>
    `;

    activeModal = 'furnace';
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog('炼丹炉', html);
  }

  function runFurnaceRitual(runsLabel, computeOutcome, onAfterFx) {
    if (furnaceBusy) return;
    furnaceBusy = true;
    dialogBody.querySelectorAll('.furnace-actions button, .furnace-tier-btn').forEach((b) => { b.disabled = true; });

    const altar = document.getElementById('furnaceAltar');
    let banner = null;
    if (altar) {
      altar.classList.remove('phase-1', 'phase-2', 'phase-3');
      altar.classList.add('phase-1');
      banner = document.createElement('div');
      banner.className = 'furnace-ritual-banner';
      banner.textContent = `🔥 ${runsLabel} · 起火引灵…`;
      altar.appendChild(banner);
    }

    // 3.8 秒三段加速摇晃 + 渐快滴答音效（开始慢 → 越来越快）
    const tickSchedule = [
      120, 620, 1120,                 // Phase 1: 慢速
      1520, 1880, 2200, 2480,         // Phase 2: 加速
      2720, 2930, 3110, 3260, 3390, 3500, 3600, 3690, // Phase 3: 狂暴冲顶
    ];
    tickSchedule.forEach((ms) => setTimeout(() => {
      if (activeModal === 'furnace' && dialog.open) api.sfx('tick');
    }, ms));

    setTimeout(() => {
      if (!altar) return;
      altar.classList.remove('phase-1');
      altar.classList.add('phase-2');
      if (banner) banner.textContent = `⚡ ${runsLabel} · 丹火聚能加速！`;
    }, 1300);

    setTimeout(() => {
      if (!altar) return;
      altar.classList.remove('phase-2');
      altar.classList.add('phase-3');
      if (banner) banner.textContent = `💥 ${runsLabel} · 灵压临界，即将出炉！`;
    }, 2600);

    // 3.8 秒：结算并播放「灰飞烟灭」或「丹成出炉」大特效
    setTimeout(() => {
      const outcome = computeOutcome();
      if (altar) {
        altar.classList.remove('phase-1', 'phase-2', 'phase-3');
        if (banner) banner.remove();
        const ov = document.createElement('div');
        ov.className = `furnace-fx-overlay ${outcome.success ? 'burst' : 'ash'}`;
        ov.innerHTML = `<div class="furnace-fx-ring"></div><div class="furnace-fx-stamp">${outcome.stamp}</div>`;
        altar.appendChild(ov);
      }
      if (outcome.success) {
        api.playPackRewardFx(outcome.fxTier ?? 3, altar);
      } else {
        api.sfx('tick');
      }
      setTimeout(() => {
        furnaceBusy = false;
        onAfterFx(outcome);
      }, 950);
    }, 3800);
  }

  function igniteFurnaceBatch(requestedRuns) {
    if (furnaceBusy) return;
    const cyber = ensureCyber();
    const pool = getEligibleCards().filter((x) => x.person.tier === furnaceTargetTier);
    const maxRuns = Math.min(10, Math.floor(pool.length / CYBER_FURNACE_COST));
    const runs = Math.min(maxRuns, Math.max(1, Number(requestedRuns) || 1));
    if (runs < 1) return;

    const targetTier = furnaceTargetTier;
    const consumedKeys = pool.slice(0, runs * CYBER_FURNACE_COST).map((x) => x.key);

    runFurnaceRitual(`多炉连炼 ×${runs}`, () => {
      api.removeCards(consumedKeys);
      selectedKeys = [];

      if (!cyber.bag) cyber.bag = { boxes: 0, opened: 0, urDropAt: {}, testBoxDone: true };
      let fails = 0, holos = 0, crackeds = 0, shatters = 0, shatterPacks = 0, boxes = 0;
      const wonCards = [];

      for (let i = 0; i < runs; i++) {
        cyber.furnace.total += 1;
        if (Math.random() < 0.05) {
          cyber.bag.boxes += 1;
          boxes += 1;
        }
        const roll = Math.random() * 100;
        const showcaseBuffs = getShowcaseBuffs().totals;
        const fMult = (isFeverActive() ? 2 : 1) * Math.max(0.15, 1 + (showcaseBuffs.furnaceRatePct || 0) / 100);
        if (targetTier === 4) {
          if (roll < 1 * fMult) {
            cyber.furnace.shatterPacks += 1;
            shatterPacks += 1;
            api.grantSpecificPack('shatter:1', 1);
            addSlotEnergy(FURNACE_ENERGY_BY_TIER[4]);
          } else {
            cyber.furnace.fails += 1;
            fails += 1;
          }
          continue;
        }
        let wonFoil = null;
        if (roll < 3 * fMult) wonFoil = 'shatter';
        else if (roll < 10 * fMult) wonFoil = 'cracked';
        else if (roll < 18 * fMult) wonFoil = 'holo';

        if (!wonFoil) {
          cyber.furnace.fails += 1;
          fails += 1;
          continue;
        }

        const forged = api.forgeCard(targetTier);
        addSlotEnergy(FURNACE_ENERGY_BY_TIER[forged.person.tier] || 5);
        if (wonFoil === 'shatter') {
          mintShatterForCard(forged.person, forged.key);
          cyber.furnace.shatters += 1;
          shatters += 1;
          announceLuckyPull(forged.person, '多炉炼出 💎 碎闪卡');
        } else if (wonFoil === 'cracked') {
          cyber.foils[forged.key] = 'cracked';
          cyber.furnace.crackeds += 1;
          crackeds += 1;
        } else {
          cyber.foils[forged.key] = 'holo';
          cyber.furnace.holos += 1;
          holos += 1;
        }
        api.gainExp(forged.person.tier);
        wonCards.push({ key: forged.key, person: forged.person, foil: wonFoil });
      }

      api.storeSave();
      api.refreshViews();
      syncToolbarState();
      lastFurnaceResult = { kind: 'batch', tier: targetTier, runs, fails, holos, crackeds, shatters, shatterPacks, boxes, wonCards };
      if (boxes > 0) showToast(`🎁 多炉炼制共掉落「神秘道具盒子 ×${boxes}」（已存入背包）`, 'foil');

      const anyWin = shatterPacks > 0 || wonCards.length > 0;
      const stamp = shatterPacks > 0
        ? `💎 碎闪卡包 ×${shatterPacks}！`
        : shatters > 0
          ? `💎 炼出碎闪 ×${shatters}！`
          : anyWin
            ? `✨ 丹成出炉 ×${wonCards.length}！`
            : '💨 灰飞烟灭';
      return { success: anyWin, stamp, fxTier: shatterPacks || shatters ? 4 : 3 };
    }, () => {
      if (activeModal === 'furnace' && dialog.open) renderFurnacePanel();
    });
  }

  function igniteFurnace() {
    if (furnaceBusy) return;
    const cyber = ensureCyber();
    const eligible = getEligibleCards();
    const eligibleMap = new Map(eligible.map((item) => [item.key, item]));
    const picks = selectedKeys.map((k) => eligibleMap.get(k)).filter(Boolean);
    if (picks.length !== CYBER_FURNACE_COST) return;

    const inputTier = picks[0].person.tier;
    if (!picks.every((x) => x.person.tier === inputTier)) {
      showToast('炼丹需投入 5 张相同稀有度的卡片！');
      return;
    }

    runFurnaceRitual(`${TIER_NAMES[inputTier]} 阶单炉`, () => {
      api.removeCards(picks.map((x) => x.key));
      selectedKeys = [];
      cyber.furnace.total += 1;

      if (!cyber.bag) cyber.bag = { boxes: 0, opened: 0, urDropAt: {}, testBoxDone: true };
      if (Math.random() < 0.05) {
        cyber.bag.boxes += 1;
        showToast('🎁 丹火余韵！获得「神秘道具盒子 ×1」（已存入背包）', 'foil');
        syncToolbarState();
      }

      const roll = Math.random() * 100;
      const showcaseBuffs = getShowcaseBuffs().totals;
      const fMult = (isFeverActive() ? 2 : 1) * Math.max(0.15, 1 + (showcaseBuffs.furnaceRatePct || 0) / 100);
      if (inputTier === 4) {
        if (roll < 1 * fMult) {
          cyber.furnace.shatterPacks += 1;
          api.grantSpecificPack('shatter:1', 1);
          addSlotEnergy(FURNACE_ENERGY_BY_TIER[4]);
          api.storeSave();
          api.refreshViews();
          lastFurnaceResult = { kind: 'shatterPack', tier: 4 };
          showToast('💎 神迹！5 张 UR 炼出「碎闪卡包 ×1」（挂机仪充能 +200%）', 'foil');
          return { success: true, stamp: '💎 碎闪卡包降临！', fxTier: 4 };
        }
        cyber.furnace.fails += 1;
        api.storeSave();
        api.refreshViews();
        lastFurnaceResult = { kind: 'fail', tier: 4 };
        return { success: false, stamp: '💨 灰飞烟灭' };
      }

      let wonFoil = null;
      if (roll < 3 * fMult) wonFoil = 'shatter';
      else if (roll < 10 * fMult) wonFoil = 'cracked';
      else if (roll < 18 * fMult) wonFoil = 'holo';

      if (!wonFoil) {
        cyber.furnace.fails += 1;
        api.storeSave();
        api.refreshViews();
        lastFurnaceResult = { kind: 'fail', tier: inputTier };
        return { success: false, stamp: '💨 灰飞烟灭' };
      }

      const forged = api.forgeCard(inputTier);
      addSlotEnergy(FURNACE_ENERGY_BY_TIER[forged.person.tier] || 5);
      let serial = '';
      if (wonFoil === 'shatter') {
        const blk = mintShatterForCard(forged.person, forged.key);
        serial = blk ? formatBlockSerial(blk) : '';
        cyber.furnace.shatters += 1;
        announceLuckyPull(forged.person, `炼出 💎 碎闪卡${serial ? ` (${serial})` : ''}`);
      } else if (wonFoil === 'cracked') {
        cyber.foils[forged.key] = 'cracked';
        cyber.furnace.crackeds += 1;
      } else {
        cyber.foils[forged.key] = 'holo';
        cyber.furnace.holos += 1;
      }

      api.gainExp(forged.person.tier);
      api.storeSave();
      api.refreshViews();
      lastFurnaceResult = { kind: 'card', foil: wonFoil, key: forged.key, person: forged.person, serial };
      const stamp = wonFoil === 'shatter' ? '💎 碎闪出炉！' : wonFoil === 'cracked' ? '❖ 碎卡出炉！' : '✦ 闪卡出炉！';
      return { success: true, stamp, fxTier: wonFoil === 'shatter' ? 4 : 3, forged };
    }, (outcome) => {
      if (outcome.forged) {
        if (dialog.open) dialog.close();
        api.revealNewCard(outcome.forged.person);
      } else if (activeModal === 'furnace' && dialog.open) {
        renderFurnacePanel();
      }
    });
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
    // 复用原版同款获得卡包粒子爆散 + 音效
    api.playPackRewardFx(b.isWin ? 3 : 1, document.getElementById('mmStage'));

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
    const showcaseTotals = getShowcaseBuffs().totals;
    if (showcaseTotals.arenaPowerPct !== 0) {
      const mult = Math.max(0.2, 1 + showcaseTotals.arenaPowerPct / 100);
      playerEval.totalPower = Math.max(1, Math.round(playerEval.totalPower * mult));
      const sign = showcaseTotals.arenaPowerPct > 0 ? '+' : '';
      playerEval.bonds.push(`👑 殿堂词条 ${sign}${showcaseTotals.arenaPowerPct}%`);
    }
    if (showcaseTotals.arenaNoDodge) {
      playerEval.bonds.push('🎯 跨时代降维(必中)');
    }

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

  bagBtn?.addEventListener('click', () => {
    if (api.navigationLocked()) return;
    api.sfx('nav');
    renderBagPanel();
  });

  // ===== 6. UR 碎闪每 24 小时产 1 个道具盒子 + 背包与 CS:GO 滚轮开箱 =====
  const DAY_MS = 24 * 60 * 60 * 1000;

  function getUrShatterEntries() {
    const cyber = ensureCyber();
    const save = api.getSave();
    const list = [];
    for (const blk of cyber.chain) {
      if (blk.tier !== 4) continue;
      if (!save.keys.includes(blk.cardKey)) continue;
      if (cyber.foils[blk.cardKey] !== 'shatter') continue;
      const person = api.loadCollectedPerson(blk.cardKey);
      if (person) list.push({ block: blk, person });
    }
    return list;
  }

  function countPendingUrBoxes(now = Date.now()) {
    const cyber = ensureCyber();
    if (!cyber.bag) cyber.bag = { boxes: 0, opened: 0, urDropAt: {}, testBoxDone: true };
    if (!cyber.bag.urDropAt) cyber.bag.urDropAt = {};
    const entries = getUrShatterEntries();
    const activeKeys = ensureShowcaseSlots().filter(Boolean);
    const { totals } = aggregateShowcaseAffixes(cyber, activeKeys);
    let total = 0;
    const perCard = new Map();
    for (const { block } of entries) {
      const lastAt = cyber.bag.urDropAt[block.cardKey] || block.timestamp || now;
      const days = Math.floor(Math.max(0, now - lastAt) / DAY_MS);
      const ratePerDay = Math.max(0, 1 + (totals.dailyBoxMap.get(block.cardKey) || 0));
      const count = days * ratePerDay;
      const nextMs = days > 0 ? 0 : Math.max(0, DAY_MS - (now - lastAt));
      total += count;
      perCard.set(block.cardKey, { days, count, ratePerDay, nextMs });
    }
    return { total, perCard, entries };
  }

  function claimAllUrDailyBoxes() {
    const cyber = ensureCyber();
    const now = Date.now();
    const { total, perCard } = countPendingUrBoxes(now);
    if (total <= 0) {
      showToast('暂无可收取的 UR 碎闪每日盒子，满 24 小时后自动产出。');
      return 0;
    }
    for (const [cardKey, info] of perCard.entries()) {
      if (info.days > 0) {
        const prev = cyber.bag.urDropAt[cardKey] || now - info.days * DAY_MS;
        cyber.bag.urDropAt[cardKey] = prev + info.days * DAY_MS;
      }
    }
    cyber.bag.boxes += total;
    api.storeSave();
    api.playPackRewardFx(4);
    syncToolbarState();
    showToast(`👑 已收取 UR 碎闪每日产出：神秘道具盒子 ×${total}`, 'foil');
    return total;
  }

  const BOX_PRIZES = [
    { id: 'forge', weight: 1, cls: 'r-gold', icon: '💎', label: '定向铸造碎闪资格 ×1' },
    { id: 'shatterHigh', weight: 2, cls: 'r-gold', icon: '💠', label: '高阶碎闪卡包 ×1' },
    { id: 'fxHigh', weight: 5, cls: 'r-gold', icon: '🌟', label: '高阶特效包 ×1' },
    { id: 'fxAll', weight: 9, cls: 'r-purple', icon: '✨', label: '全稀有度特效包 ×1' },
    { id: 'rand2', weight: 25, cls: 'r-blue', icon: '🎁', label: '随机卡包 ×2' },
    { id: 'rand1', weight: 58, cls: 'r-common', icon: '📦', label: '随机卡包 ×1' },
  ];

  function rollBoxPrize() {
    let r = Math.random() * 100;
    for (const p of BOX_PRIZES) {
      if ((r -= p.weight) < 0) return p;
    }
    return BOX_PRIZES[BOX_PRIZES.length - 1];
  }

  function renderBagPanel() {
    const cyber = ensureCyber();
    if (!cyber.bag) cyber.bag = { boxes: 0, opened: 0, urDropAt: {}, testBoxDone: true };
    const daily = countPendingUrBoxes();
    const tokens = cyber.milestones?.tokens || 0;

    const previewCells = Array.from({ length: 12 }, (_, i) => {
      const p = BOX_PRIZES[i % BOX_PRIZES.length];
      return `<div class="csgo-cell ${p.cls}"><span>${p.icon}</span><div>${p.label}</div></div>`;
    }).join('');

    const lastResHtml = lastBoxPrize
      ? `<div class="furnace-result ${lastBoxPrize.id === 'forge' ? 'foil' : 'upgrade'}"><strong>🎉 开箱结果：${lastBoxPrize.icon} ${api.safe(lastBoxPrize.label)}</strong>${lastBoxPrize.extra ? `<br>${api.safe(lastBoxPrize.extra)}` : ''}</div>`
      : '';

    const html = `
      <div class="bag-wrap" data-cyber-panel="bag">
        <div class="bag-grid">
          <div class="bag-item-card">
            <div>
              <div class="bag-item-head">
                <strong>🎁 神秘道具盒子</strong>
                <span class="bag-item-count">×${cyber.bag.boxes}</span>
              </div>
              <small style="display:block;margin-top:6px;color:var(--arc-ink-2);font-size:12px;line-height:1.45;">来源：炼丹合卡 5% 掉落 / 每张 UR 碎闪卡每天产 1 个。<br>概率：1% 定向铸造碎闪资格 · 2% 高阶碎闪卡包 · 5% 高阶特效包 · 9% 全稀有度特效包 · 25% 随机2包 · 58% 随机1包。</small>
            </div>
            <div class="bag-item-actions bag-dual-actions">
              <button type="button" class="arc-btn seal" data-bag-open-box="1" ${cyber.bag.boxes <= 0 || boxSpinning ? 'disabled' : ''}>${boxSpinning ? '抽奖中…' : '开 1 个'}</button>
              <button type="button" class="arc-btn primary" data-bag-open-box="${Math.min(10, Math.max(2, cyber.bag.boxes))}" ${cyber.bag.boxes < 2 || boxSpinning ? 'disabled' : ''}>${cyber.bag.boxes >= 10 ? '十连开 ×10' : `全开 ×${Math.max(2, cyber.bag.boxes)}`}</button>
            </div>
            ${daily.total > 0 ? `<div class="bag-item-actions" style="margin-top:6px;"><button type="button" class="arc-btn primary" data-bag-claim-ur>收取 UR 碎闪日产 +${daily.total}</button></div>` : ''}
          </div>
          <div class="bag-item-card">
            <div>
              <div class="bag-item-head">
                <strong>💎 定向铸造碎闪资格</strong>
                <span class="bag-item-count">×${tokens}</span>
              </div>
              <small style="display:block;margin-top:6px;color:var(--arc-ink-2);font-size:12px;line-height:1.45;"><b>仅限 UR 卡使用</b>：任选图鉴中尚未碎闪的 UR 卡直接晋升 💎 碎闪并铸造唯一区块链防伪编号，享每日产盒。</small>
            </div>
            <div class="bag-item-actions">
              <button type="button" class="arc-btn ${tokens > 0 ? 'primary' : ''}" data-bag-open-forge>前往定向铸造 (${tokens})</button>
            </div>
          </div>
          <div class="bag-item-card">
            <div>
              <div class="bag-item-head">
                <strong>🌌 界限突破石</strong>
                <span class="bag-item-count">×${cyber.bag.limitStones || 0}</span>
              </div>
              <small style="display:block;margin-top:6px;color:var(--arc-ink-2);font-size:12px;line-height:1.45;">仅限 <b>UR 碎闪卡</b>使用：将面板随机突破至 <b>1~5 倍</b>，并根据卡片信息二选一进化全新全息形象！</small>
            </div>
            <div class="bag-item-actions">
              <button type="button" class="arc-btn ${(cyber.bag.limitStones || 0) > 0 ? 'seal' : ''}" data-bag-open-lb>UR 碎闪界限突破 (${cyber.bag.limitStones || 0})</button>
            </div>
          </div>
        </div>
        <div class="csgo-stage">
          <div class="csgo-pointer" aria-hidden="true"></div>
          <div class="csgo-viewport" id="csgoViewport">
            <div class="csgo-strip" id="csgoStrip">${previewCells}</div>
          </div>
        </div>
        ${lastResHtml}
        <div class="furnace-dup-summary">
          <span>累计已开启道具盒子：<b>${cyber.bag.opened}</b> 个</span>
          <span>UR 碎闪日产效率：<b>${daily.entries.length}</b> 个/天</span>
        </div>
      </div>
    `;
    activeModal = 'bag';
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog('我的背包', html);
    syncToolbarState();
  }

  function openMysteryBoxWithRoulette(requestedCount = 1) {
    const cyber = ensureCyber();
    if (boxSpinning || !cyber.bag || cyber.bag.boxes <= 0) return;
    const count = Math.max(1, Math.min(10, Math.min(cyber.bag.boxes, Math.floor(Number(requestedCount) || 1))));
    boxSpinning = true;
    cyber.bag.boxes -= count;
    cyber.bag.opened += count;

    // 批量结算并记录最高稀有度奖项作为 CS:GO 滚轮终点展示
    const priority = { forge: 6, shatterHigh: 5, fxHigh: 4, fxAll: 3, rand2: 2, rand1: 1 };
    let bestWinner = BOX_PRIZES[BOX_PRIZES.length - 1];
    let forgeGot = 0;
    let shatterHighGot = 0;
    let fxHighGot = 0;
    let fxAllGot = 0;
    let randPackTotal = 0;
    const sampleNames = [];

    for (let i = 0; i < count; i++) {
      const w = rollBoxPrize();
      if ((priority[w.id] || 0) > (priority[bestWinner.id] || 0)) bestWinner = w;
      if (w.id === 'forge') {
        forgeGot += 1;
        cyber.milestones.tokens = (cyber.milestones.tokens || 0) + 1;
      } else if (w.id === 'shatterHigh') {
        shatterHighGot += 1;
        api.grantSpecificPack('shatterHigh:1', 1);
      } else if (w.id === 'fxHigh') {
        fxHighGot += 1;
        api.grantSpecificPack('fxHigh:1', 1);
      } else if (w.id === 'fxAll') {
        fxAllGot += 1;
        api.grantSpecificPack('fxAll:1', 1);
      } else if (w.id === 'rand2') {
        randPackTotal += 2;
        const r = api.grantRandomPacks(2);
        sampleNames.push(...r.names);
      } else {
        randPackTotal += 1;
        const r = api.grantRandomPacks(1);
        sampleNames.push(...r.names);
      }
    }

    const parts = [];
    if (forgeGot > 0) parts.push(`💎 定向铸造碎闪资格 ×${forgeGot}`);
    if (shatterHighGot > 0) parts.push(`💠 高阶碎闪卡包 ×${shatterHighGot}`);
    if (fxHighGot > 0) parts.push(`🌟 高阶特效包 ×${fxHighGot}`);
    if (fxAllGot > 0) parts.push(`✨ 全稀有度特效包 ×${fxAllGot}`);
    if (randPackTotal > 0) parts.push(`📦 随机卡包 ×${randPackTotal}${count === 1 && sampleNames.length ? `（${sampleNames.join('、')}）` : ''}`);
    const extra = count > 1 ? `共开启 ${count} 个盒子汇总：${parts.join(' · ')}` : parts.join(' · ');
    const displayWinner = count > 1
      ? { ...bestWinner, label: `${count} 连开箱完成（最高出货：${bestWinner.label}）` }
      : bestWinner;

    api.storeSave();
    syncToolbarState();

    const strip = document.getElementById('csgoStrip');
    const viewport = document.getElementById('csgoViewport');
    dialogBody.querySelectorAll('[data-bag-open-box]').forEach((b) => { b.disabled = true; });

    if (!strip || !viewport) {
      boxSpinning = false;
      lastBoxPrize = { ...displayWinner, extra };
      renderBagPanel();
      return;
    }

    // 构造 38 格 CS:GO 开箱条，第 30 格为本次最高奖项
    const winIdx = 30;
    const cells = Array.from({ length: 38 }, (_, idx) => {
      const p = idx === winIdx ? bestWinner : rollBoxPrize();
      return `<div class="csgo-cell ${p.cls}"><span>${p.icon}</span><div>${p.label}</div></div>`;
    });
    strip.style.transition = 'none';
    strip.style.transform = 'translateX(0px)';
    strip.innerHTML = cells.join('');

    const firstCellW = strip.firstElementChild?.getBoundingClientRect().width || 116;
    const cellStride = firstCellW + 8;
    const vpWidth = viewport.clientWidth || 340;
    const jitter = Math.round((Math.random() - 0.5) * (firstCellW * 0.48));
    const targetX = winIdx * cellStride + firstCellW / 2 - vpWidth / 2 + jitter;

    void strip.offsetWidth;
    strip.style.transition = 'transform 3.6s cubic-bezier(0.08, 0.85, 0.14, 1)';
    strip.style.transform = `translateX(-${Math.max(0, targetX)}px)`;

    const tickDelays = [110, 240, 390, 560, 780, 1040, 1360, 1740, 2200, 2720, 3260];
    tickDelays.forEach((ms) => setTimeout(() => { if (activeModal === 'bag' && dialog.open) api.sfx('tick'); }, ms));

    setTimeout(() => {
      boxSpinning = false;
      lastBoxPrize = { ...displayWinner, extra };
      api.playPackRewardFx(bestWinner.id === 'forge' || bestWinner.id === 'shatterHigh' ? 4 : bestWinner.id === 'fxHigh' || bestWinner.id === 'fxAll' ? 3 : 2, viewport);
      if (forgeGot > 0 || shatterHighGot > 0 || fxHighGot > 0) {
        showToast(`💎 金光出货！${count > 1 ? `${count} 连开箱` : '神秘盒子'}爆出：${parts.join(' · ')}！`, 'foil');
      } else {
        showToast(`🎁 ${count > 1 ? `${count} 连开箱` : '道具盒子开启'}：${parts.join(' · ')}`);
      }
      if (activeModal === 'bag' && dialog.open) renderBagPanel();
    }, 3750);
  }

  function refreshShowcaseView() {
    const dlgMount = document.getElementById('showcaseDialogMount');
    if (dlgMount && activeModal === 'showcase' && dialog.open) {
      renderUrShowcase(dlgMount);
      return;
    }
    const bar = document.getElementById('binderShowcaseBar');
    if (bar && !bar.hidden) renderUrShowcase(bar);
  }

  function openShowcasePanel() {
    activeModal = 'showcase';
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog('👑 UR 碎闪殿堂展柜', '<div id="showcaseDialogMount" class="binder-showcase-wrap"></div>');
    renderUrShowcase(document.getElementById('showcaseDialogMount'));
  }

  // ===== 7. UR 碎闪殿堂展柜（5 个自由装配生效槽位 + 全部生效词条面板 + 界限突破直达） =====
  function renderUrShowcase(container) {
    if (!container) return;
    const cyber = ensureCyber();
    const slots = ensureShowcaseSlots();
    const { total, perCard, entries } = countPendingUrBoxes();
    const { activeList, totals } = getShowcaseBuffs();
    container.hidden = false;

    const slotsHtml = `
      <div class="showcase-slots-section">
        <div class="showcase-affix-head">
          <strong>🏛 殿堂生效槽位（${slots.filter(Boolean).length} / 5 已装配）</strong>
          <small>仅前 5 个槽位中的 UR 碎闪词条会全局生效 · 点击槽位可自由更换卡片</small>
        </div>
        <div class="showcase-slots-grid">
          ${slots.map((cardKey, idx) => {
            if (!cardKey) {
              return `<button type="button" class="showcase-slot-box is-empty" data-showcase-pick-slot="${idx}">
                <span class="slot-num">槽位 #${idx + 1}</span>
                <b>+ 选择 UR 碎闪</b>
              </button>`;
            }
            const person = api.loadCollectedPerson(cardKey);
            const lb = cyber.breakthroughs?.[cardKey];
            const title = lb?.displayName || lb?.formName || (person ? api.nameOf(person) : cardKey);
            const dots = (lb?.affixIds || []).map((id) => getAffixById(id)).filter(Boolean)
              .map((af) => `<i class="slot-affix-dot ${af.rarity}" title="[${api.safe(af.name)}] ${api.safe(af.desc)}"></i>`).join('');
            return `<div class="showcase-slot-box is-filled" data-showcase-pick-slot="${idx}" title="点击更换槽位 #${idx + 1} 的卡片">
              <div class="slot-top-row">
                <span class="slot-num">#${idx + 1}</span>
                <button type="button" class="slot-remove-btn" data-showcase-clear-slot="${idx}" title="移出槽位">×</button>
              </div>
              <canvas width="72" height="38" data-showcase-portrait="${api.safe(cardKey)}"></canvas>
              <strong class="slot-card-name">${api.safe(title)}</strong>
              <div class="slot-dots">${dots || '<small>无词条</small>'}</div>
            </div>`;
          }).join('')}
        </div>
      </div>
    `;

    const summaryChips = [];
    if (totals.slotEnergyPct !== 0) summaryChips.push(`🐯 虎机充能 ${totals.slotEnergyPct > 0 ? '+' : ''}${totals.slotEnergyPct}%`);
    if (totals.furnaceRatePct !== 0) summaryChips.push(`🔥 炼丹特效 ${totals.furnaceRatePct > 0 ? '+' : ''}${totals.furnaceRatePct}%`);
    if (totals.naturalShatterPct !== 0) summaryChips.push(`💎 自然碎闪 ${totals.naturalShatterPct > 0 ? '+' : ''}${totals.naturalShatterPct}%`);
    if (totals.arenaPowerPct !== 0) summaryChips.push(`⚔️ 斗兽战力 ${totals.arenaPowerPct > 0 ? '+' : ''}${totals.arenaPowerPct}%`);
    if (totals.arenaNoDodge) summaryChips.push(`🎯 斗兽必中`);
    if (totals.petExtraPack > 0) summaryChips.push(`🐾 乱入送包 +${totals.petExtraPack}`);
    if (totals.raceScoreBonus !== 0) summaryChips.push(`🏆 竞技总分 ${totals.raceScoreBonus > 0 ? '+' : ''}${totals.raceScoreBonus}`);
    if (totals.loseCardChance > 0) summaryChips.push(`💀 手滑丢卡 ${(totals.loseCardChance * 100).toFixed(1)}%`);
    if (totals.stealEnergyChance > 0) summaryChips.push(`⚡ 天谴偷能 ${(totals.stealEnergyChance * 100).toFixed(1)}%`);
    const extraBoxes = [...totals.dailyBoxMap.values()].reduce((a, b) => a + b, 0);
    if (extraBoxes > 0) summaryChips.push(`🎁 日产额外盒子 +${extraBoxes}/天`);

    const activeAffixesHtml = `
      <div class="showcase-affix-board">
        <div class="showcase-affix-head">
          <strong>✨ 殿堂前 5 槽位全部生效词条（${activeList.length} 条生效中）</strong>
          <small>蓝 &lt; 紫 &lt; 橙 &lt; 红 递增正面 · 黑为负面诅咒</small>
        </div>
        ${summaryChips.length ? `<div class="showcase-buff-summary">${summaryChips.map((s) => `<span>${s}</span>`).join('')}</div>` : ''}
        ${activeList.length
          ? `<div class="showcase-affix-pills">${activeList.map(({ cardTitle, affix }) => `
              <span class="lb-affix-pill ${affix.rarity}" title="${api.safe(cardTitle)} · ${api.safe(affix.desc)}">
                <b>[${api.safe(affix.name)}]</b>
                <small>${api.safe(affix.desc)}</small>
              </span>`).join('')}</div>`
          : `<div style="font-size:11.5px;color:#d6c5a7;">暂未激活词条：给 UR 碎闪使用「🌌 界限突破石」觉醒词条，并放入上方 5 个生效槽位即可全局生效！</div>`}
      </div>
    `;

    const bodyHtml = entries.length
      ? `<div class="showcase-grid">${entries.map(({ block, person }) => {
          const info = perCard.get(block.cardKey) || { days: 0, count: 0, ratePerDay: 1, nextMs: DAY_MS };
          const dropText = info.count > 0 ? `可领 +${info.count} 盒` : `${padClock(info.nextMs / 1000)} 后产 ${info.ratePerDay} 盒`;
          const lb = cyber.breakthroughs?.[block.cardKey];
          const slotIdx = slots.indexOf(block.cardKey);
          const isPlaced = slotIdx >= 0;
          const affixBadges = (lb?.affixIds || []).map((id) => getAffixById(id)).filter(Boolean)
            .map((af) => `<span class="lb-mini-tag ${af.rarity}">[${api.safe(af.name)}]</span>`).join('');
          return `<div class="showcase-card${isPlaced ? ' is-placed' : ' is-benched'}">
            <div class="showcase-card-top">
              <canvas width="96" height="96" data-showcase-portrait="${api.safe(block.cardKey)}"></canvas>
              <div class="showcase-card-meta">
                <b>${api.safe(lb?.displayName || lb?.formName || api.nameOf(person))}</b>
                <code>⛓ ${api.safe(formatBlockSerial(block))}</code>
                <small style="font-size:10px;color:#dcbd84;">🎁 ${dropText}${lb ? ` · ×${Number(lb.mult).toFixed(1)}` : ''}</small>
              </div>
            </div>
            ${affixBadges ? `<div class="showcase-card-affixes">${affixBadges}</div>` : ''}
            <div class="showcase-card-actions">
              <button type="button" class="showcase-btn${isPlaced ? ' active' : ''}" data-showcase-toggle-card="${api.safe(block.cardKey)}">${isPlaced ? `✅ 槽位 #${slotIdx + 1}` : '⬜ 放入空槽'}</button>
              <button type="button" class="showcase-btn" data-showcase-open-lb="${api.safe(block.cardKey)}">🌌 突破</button>
              <button type="button" class="showcase-btn" data-chain-inspect="${block.index}">证书</button>
              <button type="button" class="showcase-btn" data-showcase-export="${block.index}">导出图</button>
            </div>
          </div>`;
        }).join('')}</div>`
      : `<div style="margin-top:12px;padding:18px;border-radius:12px;background:rgba(255,250,240,0.06);border:1px dashed rgba(242,201,107,0.4);text-align:center;font-size:12.5px;color:#e6d8be;">
          暂未收录带链上防伪编号的 UR 碎闪镇馆真品。<br>可在背包中使用「💎 定向铸造碎闪资格」将 UR 卡铸造为 UR 碎闪，或通过高阶特效包/炼丹炉获取！
        </div>`;

    container.innerHTML = `
      <div class="showcase-head">
        <div>
          <strong>👑 UR 碎闪殿堂展柜（${entries.length} 张镇馆真品）</strong>
          <small>每张 UR 碎闪每 24 小时产道具盒子 · 仅前 5 个生效槽位激活词条</small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${total > 0 ? `<button type="button" class="arc-btn seal" data-showcase-claim-all>收取日产盒子 +${total}</button>` : ''}
        </div>
      </div>
      ${slotsHtml}
      ${activeAffixesHtml}
      ${bodyHtml}
    `;

    container.querySelectorAll('canvas[data-showcase-portrait]').forEach((c) => {
      const p = api.loadCollectedPerson(c.dataset.showcasePortrait);
      if (p) api.portrait(c, p);
    });
  }

  function exportUrCertificatePng(blockIndex) {
    const cyber = ensureCyber();
    const block = cyber.chain.find((b) => b.index === Number(blockIndex));
    if (!block) return;
    const person = api.loadCollectedPerson(block.cardKey);
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 960;
    const ctx = canvas.getContext('2d');

    // 黑金档案馆真品背景
    const bg = ctx.createLinearGradient(0, 0, 720, 960);
    bg.addColorStop(0, '#181224');
    bg.addColorStop(0.5, '#271b33');
    bg.addColorStop(1, '#1a141f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 960);

    // 外金框
    ctx.strokeStyle = '#f2c96b';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, 672, 912);
    ctx.strokeStyle = 'rgba(242,201,107,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(36, 36, 648, 888);

    // 标题
    ctx.fillStyle = '#ffe89e';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('1000亿分之一 · UR 碎闪链上真品证书', 360, 96);

    ctx.fillStyle = '#c9b79c';
    ctx.font = '18px monospace';
    ctx.fillText(`SERIAL ${formatBlockSerial(block)}  ·  BLOCK #${block.index}`, 360, 134);

    // 绘制人物肖像
    if (person) {
      const pCanvas = document.createElement('canvas');
      pCanvas.width = 480;
      pCanvas.height = 252;
      api.portrait(pCanvas, person);
      ctx.save();
      ctx.drawImage(pCanvas, 120, 170, 480, 252);
      ctx.strokeStyle = '#ffe27a';
      ctx.lineWidth = 3;
      ctx.strokeRect(120, 170, 480, 252);
      ctx.restore();
    }

    // 档案名与信息
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText(`[UR 💎 碎闪] ${block.cardName}`, 360, 486);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f2e6cf';
    ctx.font = '19px monospace';
    const fullHash = block.fullHash || block.hash || '';
    const lines = [
      `铸造者档案 ID : ${block.playerId}`,
      `绑定卡片键值  : ${block.cardKey}`,
      `铸造时间戳    : ${new Date(block.timestamp).toLocaleString('zh-CN', { hour12: false })}`,
      `PoW Nonce    : ${block.nonce}`,
      `区块 SHA-256  : ${fullHash.slice(0, 32)}`,
      `               ${fullHash.slice(32, 64)}`,
      `验真状态      : ✓ 本地 SHA-256 哈希链校验通过`,
    ];
    lines.forEach((line, idx) => ctx.fillText(line, 68, 550 + idx * 34));

    // 右下角绘制基于区块哈希的 13x13 防伪矩阵码（视觉防伪 QR）
    const qrX = 516;
    const qrY = 746;
    const cell = 10;
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(qrX - 10, qrY - 10, 13 * cell + 20, 13 * cell + 20);
    ctx.fillStyle = '#1b1428';
    for (let r = 0; r < 13; r++) {
      for (let c = 0; c < 13; c++) {
        const isCorner = (r < 3 && c < 3) || (r < 3 && c > 9) || (r > 9 && c < 3);
        const bit = parseInt(fullHash[(r * 13 + c) % Math.max(1, fullHash.length)] || '0', 16) & 1;
        if (isCorner || bit) ctx.fillRect(qrX + c * cell, qrY + r * cell, cell - 1, cell - 1);
      }
    }
    ctx.fillStyle = '#ffe89e';
    ctx.font = '14px sans-serif';
    ctx.fillText('防伪哈希矩阵', 534, 902);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `UR-Shatter-${formatBlockSerial(block).replace(/[^A-Z0-9#-]/gi, '_')}.png`;
    a.click();
    showToast('📸 已导出 UR 碎闪链上防伪分享图！', 'foil');
  }

  slotPill?.addEventListener('click', () => {
    if (api.navigationLocked()) return;
    api.sfx('nav');
    if (activeModal === 'slot' && dialog.open) {
      dialog.close();
      return;
    }
    renderSlotPanel();
  });

  arenaBtn.addEventListener('click', () => {
    if (api.navigationLocked()) return;
    api.sfx('nav');
    renderArenaPanel();
  });

  dialogBody.addEventListener('click', (event) => {
    const modeTab = event.target.closest('[data-slot-mode]');
    if (modeTab && !slotRolling) {
      slotMode = modeTab.dataset.slotMode === 'dice' ? 'dice' : 'machine';
      api.sfx('tick');
      renderSlotPanel();
      return;
    }
    if (event.target.closest('[data-tiger-spin]')) {
      spinTigerMachine();
      return;
    }
    const slotBet = event.target.closest('[data-slot-bet]');
    if (slotBet) {
      rollSlotDice(slotBet.dataset.slotBet);
      return;
    }
    if (event.target.closest('[data-bag-open-lb]')) {
      openLimitBreakModal();
      return;
    }
    const lbPick = event.target.closest('[data-lb-pick-card]');
    if (lbPick) {
      api.sfx('tick');
      lbRoute = 'jie';
      lbSubKey = null;
      pendingLbRoll = null;
      openLimitBreakModal(lbPick.dataset.lbPickCard);
      return;
    }
    const lbRouteBtn = event.target.closest('[data-lb-route]');
    if (lbRouteBtn) {
      api.sfx('tick');
      lbRoute = lbRouteBtn.dataset.lbRoute === 'fusion' ? 'fusion' : 'jie';
      pendingLbRoll = null;
      openLimitBreakModal(lbRouteBtn.dataset.lbCardKey);
      return;
    }
    const lbRollJie = event.target.closest('[data-lb-roll-jie]');
    if (lbRollJie) {
      rollJieForCard(lbRollJie.dataset.lbRollJie);
      return;
    }
    const lbApplyNew = event.target.closest('[data-lb-apply-new]');
    if (lbApplyNew) {
      applyPendingLb(lbApplyNew.dataset.lbApplyNew, true);
      return;
    }
    const lbKeepOld = event.target.closest('[data-lb-keep-old]');
    if (lbKeepOld) {
      applyPendingLb(lbKeepOld.dataset.lbKeepOld, false);
      return;
    }
    const lbPickSub = event.target.closest('[data-lb-pick-sub]');
    if (lbPickSub) {
      api.sfx('tick');
      lbSubKey = lbPickSub.dataset.lbPickSub;
      openLimitBreakModal(lbPickSub.dataset.lbCardKey);
      return;
    }
    const lbExecFusion = event.target.closest('[data-lb-exec-fusion]');
    if (lbExecFusion) {
      executeFusionBreakthrough(lbExecFusion.dataset.lbExecFusion, lbExecFusion.dataset.lbSubKey);
      return;
    }
    if (event.target.closest('[data-lb-back]')) {
      api.sfx('tick');
      lbSubKey = null;
      pendingLbRoll = null;
      openLimitBreakModal(null);
      return;
    }
    const openBoxBtn = event.target.closest('[data-bag-open-box]');
    if (openBoxBtn) {
      openMysteryBoxWithRoulette(Number(openBoxBtn.dataset.bagOpenBox) || 1);
      return;
    }
    if (event.target.closest('[data-bag-claim-ur]')) {
      claimAllUrDailyBoxes();
      renderBagPanel();
      return;
    }
    if (event.target.closest('[data-bag-open-forge]')) {
      openMilestoneForgeModal();
      return;
    }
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

    const tierBtn = event.target.closest('[data-furnace-tier]');
    if (tierBtn) {
      furnaceTargetTier = Number(tierBtn.dataset.furnaceTier) || 0;
      selectedKeys = [];
      api.sfx('tick');
      renderFurnacePanel();
      return;
    }

    if (event.target.closest('[data-furnace-slot-add]')) {
      const pool = getEligibleCards().filter((x) => x.person.tier === furnaceTargetTier && !selectedKeys.includes(x.key));
      if (pool.length && selectedKeys.length < CYBER_FURNACE_COST) {
        selectedKeys.push(pool[0].key);
        api.sfx('tick');
        renderFurnacePanel();
      }
      return;
    }

    const rem = event.target.closest('[data-furnace-remove]');
    if (rem) {
      selectedKeys = selectedKeys.filter((k) => k !== rem.dataset.furnaceRemove);
      api.sfx('tick');
      renderFurnacePanel();
      return;
    }

    const autoBtn = event.target.closest('[data-furnace-auto]');
    if (autoBtn && !autoBtn.disabled) {
      const targetTier = Number(autoBtn.dataset.furnaceAuto);
      const eligible = getEligibleCards().filter((x) => x.person.tier === targetTier);
      selectedKeys = eligible.slice(0, CYBER_FURNACE_COST).map((x) => x.key);
      api.sfx('tick');
      renderFurnacePanel();
      return;
    }

    const assignBtn = event.target.closest('[data-showcase-assign-slot]');
    if (assignBtn) {
      const slotIdx = Math.max(0, Math.min(4, Number(assignBtn.dataset.showcaseAssignSlot) || 0));
      const key = assignBtn.dataset.showcaseAssignKey;
      const cyber = ensureCyber();
      const slots = ensureShowcaseSlots();
      const prevIdx = slots.indexOf(key);
      if (prevIdx >= 0 && prevIdx !== slotIdx) slots[prevIdx] = null;
      slots[slotIdx] = key;
      cyber.showcaseSlotsInit = true;
      api.storeSave();
      api.sfx('claim');
      openShowcasePanel();
      showToast(`🏛 已装配至殿堂生效槽位 #${slotIdx + 1}！`, 'foil');
      return;
    }
    const clearSlotBtn = event.target.closest('[data-showcase-clear-slot]');
    if (clearSlotBtn) {
      const slotIdx = Math.max(0, Math.min(4, Number(clearSlotBtn.dataset.showcaseClearSlot) || 0));
      const cyber = ensureCyber();
      const slots = ensureShowcaseSlots();
      slots[slotIdx] = null;
      cyber.showcaseSlotsInit = true;
      api.storeSave();
      api.sfx('tick');
      if (activeModal === 'showcase-slot') openShowcasePanel();
      else refreshShowcaseView();
      return;
    }
    const forgeTarget = event.target.closest('[data-milestone-forge-key]');
    if (forgeTarget) {
      executeMilestoneForge(forgeTarget.dataset.milestoneForgeKey);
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

    const batchBtn = event.target.closest('[data-furnace-batch]');
    if (batchBtn) {
      igniteFurnaceBatch(Number(batchBtn.dataset.furnaceBatch));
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

    const summonBtn = event.target.closest('[data-pet-summon]');
    if (summonBtn) {
      dialog.close();
      spawnPetIntrusion(summonBtn.dataset.petSummon || null);
      return;
    }

    const view = event.target.closest('[data-furnace-view]');
    if (view) {
      const key = view.dataset.furnaceView;
      dialog.close();
      api.openPersonByKey(key, 'furnace');
    }
  });

  dialog.addEventListener('close', () => {
    if (lastArenaBattle && !lastArenaBattle.finished) {
      finalizeArenaBattle(lastArenaBattle);
    }
    stopBattleRunner();
    if (!dialog.open) {
      dialog.classList.remove('cyber-wide-dialog');
      activeModal = null;
    }
  });

  // ===== 5. 图鉴全收集里程碑（定向铸造碎闪资格） =====
  function syncCollectionMilestones() {
    const cyber = ensureCyber();
    if (!cyber.milestones) cyber.milestones = { claimedIds: [], tokens: 0 };
    const status = api.getCollectionMilestones?.() || [];
    let newlyUnlocked = 0;
    for (const m of status) {
      if (m.total > 0 && m.owned >= m.total && !cyber.milestones.claimedIds.includes(m.id)) {
        cyber.milestones.claimedIds.push(m.id);
        cyber.milestones.tokens += 1;
        newlyUnlocked += 1;
        showToast(`🏆 达成全收集里程碑「${m.label}」！获得 1 次定向铸造碎闪资格`, 'foil');
      }
    }
    if (newlyUnlocked > 0) api.storeSave();
    return { status, tokens: cyber.milestones.tokens, claimedCount: cyber.milestones.claimedIds.length };
  }

  function openMilestoneForgeModal() {
    const cyber = ensureCyber();
    const { status, tokens } = syncCollectionMilestones();
    const save = api.getSave();
    const candidates = save.keys
      .filter((k) => cyber.foils[k] !== 'shatter')
      .map((k) => ({ key: k, person: api.loadCollectedPerson(k) }))
      .filter((x) => x.person && x.person.tier === 4)
      .sort((a, b) => b.person.score - a.person.score);

    const progressRows = status.map((m) => {
      const done = m.total > 0 && m.owned >= m.total;
      return `<span class="arena-bond-chip" style="${done ? 'background:#e8f4ea;border-color:#74b986;color:#1d6b38;' : ''}">${api.safe(m.label)} ${m.owned}/${m.total}${done ? ' ✓' : ''}</span>`;
    }).join('');

    const cardsHtml = tokens > 0 && candidates.length
      ? `<div class="milestone-forge-list">${candidates.slice(0, 60).map((c) => `
          <button type="button" class="furnace-pick" data-milestone-forge-key="${api.safe(c.key)}">
            <span>${api.safe(api.nameOf(c.person))}</span>
            <em>UR · ${c.person.score}</em>
          </button>`).join('')}</div>`
      : `<p style="font-size:12.5px;color:var(--arc-ink-2);margin:4px 0;">${tokens > 0 ? '当前没有未碎闪的 UR 卡可供铸造（定向铸造碎闪资格仅限 UR 卡使用）！' : '集齐任意一整组历史时代或稀有度历史人物 100%，即可解锁 1 次定向铸造碎闪资格（仅限 UR 卡使用，铸造后颁发唯一链上防伪编号）。'}</p>`;

    const html = `
      <div class="cyber-panel" data-cyber-panel="milestone">
        <div class="cyber-id-bar">
          <span>可用定向铸造碎闪资格（仅限 UR 卡）</span>
          <b>${tokens} 次</b>
        </div>
        <div class="arena-bonds-row">${progressRows}</div>
        <div style="font-size:12.5px;color:var(--arc-ink-2);">${tokens > 0 ? '点击下方任意一张 <b>UR 卡</b>，立即将其定向铸造为 💎 碎闪卡并颁发链上防伪编号：' : '全收集进度一览：'}</div>
        ${cardsHtml}
      </div>
    `;
    activeModal = 'milestone';
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog('图鉴全收集 · 定向铸造碎闪', html);
  }

  function executeMilestoneForge(key) {
    const cyber = ensureCyber();
    if (!cyber.milestones || cyber.milestones.tokens <= 0) return;
    if (cyber.foils[key] === 'shatter') return;
    const person = api.loadCollectedPerson(key);
    if (!person || person.tier !== 4) {
      showToast('定向铸造碎闪资格仅限 UR 卡使用！');
      return;
    }

    cyber.milestones.tokens -= 1;
    const blk = mintShatterForCard(person, key);
    const serial = blk ? formatBlockSerial(blk) : '';
    api.storeSave();
    api.refreshViews();
    showToast(`💎 定向铸造成功！[${TIER_NAMES[person.tier]}] ${api.nameOf(person)} 已晋升碎闪${serial ? ` (${serial})` : ''}`, 'foil');
    if (person.tier >= 3) {
      announceLuckyPull(person, `定向铸造 💎 碎闪${serial ? ` (${serial})` : ''}`);
    }
    if (dialog.open) dialog.close();
    api.revealNewCard(person);
  }

  // ===== 8. 三小只捣蛋破坏界面 + 多形象换装 + 25条胡言乱语 + 每日隐藏款（5%起跳每小时+19%） =====
  const PET_ROSTER = [
    {
      id: 'hakimi',
      name: '哈基米 🐱',
      images: [
        './assets/images/pet-hakimi.png',
        './assets/images/pet-hakimi-doll.png',
        './assets/images/pet-hakimi-ink1.png',
        './assets/images/pet-hakimi-ink2.png',
      ],
      mischiefIcon: '🐾',
      enterLines: [
        '哒哒哒！霓虹星猫娘闪现乱入，顺手拍进来蹭点欧气 ✨',
        '咻——溜进档案馆啦！别藏卡包，本喵鼻子灵着呢！',
        '猫步潜入成功！让我看看是谁又在偷偷十连抽～',
      ],
      vandalEatLines: [
        '😋 咔嚓咔嚓！这个按钮闻起来像小鱼干，先替你啃掉一口！',
        '😋 啊呜！图标被本喵一口吞啦，想要回来就快摸我头！',
        '😋 嚼嚼嚼…嗯？怎么是纸片味的，算了先藏进猫肚子里！',
      ],
      vandalKickLines: [
        '💥 哈基米无影猫猫拳！顺手拍歪一个按钮验验真假！',
        '💥 啪叽！这排图标太整齐了，本喵强迫症犯了非得踹歪它！',
        '💥 咚！猫爪铁砂掌试了一下硬度，居然真的被拍歪了哈哈哈！',
      ],
      chatter: [
        '顺手拍下去实测验真假！这包绝对藏着彩光！',
        '量子力学测不准，但本喵拍下去必不亏 ✨',
        '左边看看右边蹿蹿，这暖米纸地板滑溜溜的真好玩！',
        '👀 东张西望…谁把炼丹炉的火调这么旺的，烤得猫毛炸起来了！',
        '猫言猫语警告：再不摸本喵，我就把你的市场按钮踹到天花板上！',
        '听说有人攒了一堆重复 N 卡不敢开炉？来来来我帮你按点火！',
        '星星发卡在闪！按玄学换算，你接下来 3 包里必有好货！',
        '刚才去隔壁窗口串门，做题龙还在对着概率表算期望呢哈哈哈～',
        '大肥鱼刚才是不是偷偷从这里游过去，还掉了两粒米饭？',
        '本喵宣布：从现在起这座档案馆归霓虹星猫娘临时托管 2 分钟！',
        '喵星黑话：非酋只是欧气在蓄力，憋久了直接炸出 UR 碎闪！',
        '点我两下试试？本喵可是带了水墨换装和白瓷手办两套皮肤来的！',
        '刚才我闻了闻那个高阶特效包，里面有 30% 的香味是 UR 哦～',
        '👀 偷偷瞄一眼你的图鉴…哇，这么多历史名人都在给你打工！',
        '把鼠标移到我头顶！快！猫耳雷达已经锁定你的光标了！',
        '别问为什么猫会跑进网页里，问就是浏览器内存里长猫了！',
        '今天天气不错，适合一边听猫胡言乱语一边爆出一张碎闪卡！',
        '我刚给你的基础包施了「猫猫祝福」，撕开时记得斜着滑！',
        '如果炼丹炸炉了，绝对不是本喵偷吹了一口气，真的不是！',
        '呼噜呼噜…这里比终端命令行暖和多了，我再赖一会儿～',
        '悄悄告诉你：每张 UR 碎闪每天都产道具盒子，养十张直接退休！',
        '本喵的尾巴就像天线，专门用来接收全服欧皇速报的信号！',
        '谁说不能既要炫酷镜碎又要看清文字？本喵实测过，清清楚楚！',
        '再不来抓我，我就要把左上角的标题啃成「1000亿分之喵」咯！',
      ],
      discoverLines: (st) => [
        `❗ 哇塞！你都 ${st.lv} 级、开了 ${st.draws} 包啦？顺手拍一爪测测欧气浓度！`,
        st.urShatters > 0
          ? `❗ 嗅到了 ${st.urShatters} 张 UR 碎闪的味道！壕无人性，借本喵蹭蹭链上防伪光！`
          : `❗ 发现新大陆！图鉴收了 ${st.cards} 张卡，离 UR 碎闪就差临门一脚啦！`,
      ],
      pokes: ['诶嘿！摸耳根手劲刚好，再来一下 ✨', '别光顾着撕包，本喵尾巴都要摇成螺旋桨啦！', '星星充能中…感觉马上要炸出好东西！', '嘻嘻再戳两下我给你换套水墨新衣服看！'],
      drags: ['哇呀！怎么顺手把猫拎半空啦，尾巴要晃晕了！', '放我下来放我下来，兜里藏的礼盒要抖出来啦！'],
      throwLine: '接稳啦！本喵甩个闪亮大礼盒，界面也帮你顺手修好，先溜咯 💨✨',
      ignored: '哼！两分钟都不理本喵，界面给你复原，本喵溜去吃小鱼干咯 💨',
    },
    {
      id: 'dragon',
      name: '做题🐲',
      images: [
        './assets/images/pet-dragon.png',
        './assets/images/pet-dragon-doll.png',
        './assets/images/pet-dragon-ink1.png',
      ],
      mischiefIcon: '📐',
      enterLines: [
        '呼哧呼哧…刚画完图跑过来串门！别催稿啦让我喘口气 🐲',
        '哒哒哒！小白龙抱着题牌冲进来了，听说这里能赌碎闪？！',
        '紧急通知！本龙算完压轴题出来放风 2 分钟！',
      ],
      vandalEatLines: [
        '😋 呜姆…画图画饿了，先啃掉一个界面图标垫垫肚子！',
        '😋 吧唧吧唧！这个按钮像巧克力威化，本龙没忍住一口吞了！',
        '😋 呜哇被发现了！就吃一个小图标，走的时候一定给你画回来！',
      ],
      vandalKickLines: [
        '💥 小龙神尾横扫！咣当一声把按钮踹歪 15 度！',
        '💥 拿题牌拍歪一个 UI！本龙今天偏要搞点破坏解压！',
        '💥 咚咚咚！龙角撞击测试——嗯，这按钮抗冲击系数合格！',
      ],
      chatter: [
        '龙言龙语咏唱：设碎闪概率 p→1，由夹逼定理得下一炉必出大货！',
        '拿金毛笔在屏幕上画个欧气结界！算错了不许捏龙角！',
        '呜…刚才那个九龙鎏金仙鼎画得本龙爪子都酸了，快夸我！',
        '👀 龙眼扫描中…你这界面现在居然还挺工整，让我捣点乱！',
        '根据中心极限定理，你连炸 8 炉之后心理落差已达极大值！',
        '按贝叶斯后验更新：只要你肯摸我龙角，下一包 UR 概率飙升！',
        '龙言龙语：切莫把收藏卡丢进炼丹炉，好在本龙帮你们加了保护！',
        '那个 MD 镜碎镀层本龙可是画了纯黑负空间，绝不糊你一个字！',
        '扑棱扑棱小龙翼！在档案馆里巡逻一圈找下一张画的灵感～',
        '呜哇脚滑了！抱着木题牌差点撞翻你的金字塔卡包托盘！',
        '你点我两下试试？本龙藏了白瓷哭唧唧版和水墨雪景版皮肤哦！',
        '本龙宣布：今日份高数题先放一边，现在是快乐开箱时间！',
        'SHA-256 哈希前两位凑 00 的 PoW，本龙心算只要 0.003 秒！',
        '👀 左看右看…让我算算你今天抽卡的期望方差和欧气斜率！',
        '哈基米刚才是不是又把锅甩给我说画图慢？才没有！',
        '大肥鱼分了我半碗白米饭，吃饱了有力气把按钮全踹歪！',
        '龙言龙语：3% 碎闪看似很低，但连炼 10 炉至少出 1 张的概率高达 26.3%！',
        '高阶特效包 70% SSR、30% UR，这数学期望简直香爆了好吗！',
        '别问小龙为什么抱着木牌，里面抄着全宇宙的保底公式呢！',
        '呜…如果被你拎起来晃太久，我的公式就要从脑子里掉出来了！',
        '悄悄塞给你一个冷知识：点击 UR 碎闪的 NO. 编号可以翻面看链上防伪码！',
        '本龙画的高阶卡包碎钻封套是不是超帅？在塔尖栏里闪闪发光！',
        '再不陪小龙玩，我就用金毛笔把你的奖杯全改成「做题满分奖」咯！',
        '呼…龙族也要摸鱼的嘛，陪我玩满 5 下就甩个真礼盒给你！',
      ],
      discoverLines: (st) => [
        `❗ 震惊龙角！你都 ${st.lv} 级了？！按贝叶斯后验推算，今天必出货！`,
        st.urShatters > 0
          ? `❗ 发现 ${st.urShatters} 张链上 UR 碎闪！这 SHA-256 哈希漂亮得像满分压轴题！`
          : `❗ 惊奇发现！你已经集齐 ${st.cards} 张历史人物，本龙给你画个必胜符！`,
      ],
      pokes: ['唔…龙角不能乱摸啦！好吧再让你揉一下…', '别戳我题牌，里面夹着给你的秘密礼物呢！', '呜呜好痒，礼物快被你摸出来了！', '诶？怎么把我的水墨皮肤摸出来啦！'],
      drags: ['呜哇不要拽着龙翅膀拎起来啊！！恐高症要犯了！', '救命救命！金毛笔和题牌要掉地上啦！'],
      throwLine: '拿着这个礼物别追我！弄歪的按钮全复原啦，本龙光速溜回工位 💨🐲',
      ignored: '呜…都没人搭理小白龙，帮你把界面修好，抱紧题牌委屈飞走咯 💨',
    },
    {
      id: 'whale',
      name: '大肥鱼 🐳',
      images: [
        './assets/images/pet-whale.png',
        './assets/images/pet-whale-doll.png',
      ],
      mischiefIcon: '🍚',
      enterLines: [
        '啪嗒啪嗒！干饭鲸鱼女仆端着大白饭冲进画面啦 🍚🐳',
        '噗通！刚从深海游上来串门，带了个神秘小礼盒哦～',
        '哇塞好热闹！大肥鱼摆着鲸尾游进档案馆干饭咯！',
      ],
      vandalEatLines: [
        '😋 啊呜一口！这个图标配白米饭居然挺下饭的！',
        '😋 干饭鲸鱼路过，顺嘴把你的按钮吞进肚子里藏起来啦～',
        '😋 嚼嚼嚼！就吃一个图标啦，等会走之前一定吐出来还你！',
      ],
      vandalKickLines: [
        '💥 超级鲸尾拍击！啪叽一下把界面按钮拍歪啦！',
        '💥 嘿咻！大肥鱼圆滚滚一撞，按钮直接歪头杀！',
        '💥 咕噜咕噜！水花飞溅把这排图标冲得东倒西歪哈哈哈！',
      ],
      chatter: [
        '鲸言鲸语：干饭不积极，抽卡有问题！先干一碗热乎白米饭！',
        '🫧 咕噜咕噜吹出一串欧气大泡泡，戳破就能沾好运 🐳',
        '甩着大鲸尾蹦蹦跳跳！手里这碗米饭一粒都不能洒！',
        '深海战略巡航启动！什么摸鱼？这叫海洋生态巡检～',
        '👀 东瞧西看…这里有没有藏着好吃的小零食或者香喷喷的黄金包呀？',
        '就一碗！真的只吃一碗米饭…好吧再来半碗！',
        '点我两下可以变身成圆滚滚的白瓷手办大肥鱼哦，超可爱！',
        '听说炼丹炉合卡 5% 掉神秘道具盒子？那我帮你多吹两口仙气！',
        '刚才在海底捡到一个发光的 CS:GO 道具盒子，等会甩给你开！',
        '哈基米说我游得慢，但我甩起尾巴来比她跑得还快！',
        '做题龙整天抱着木牌算公式，不如坐下来跟我一起干饭！',
        '👀 盯着金字塔塔尖的卡包流口水…那些紫金色的看起来最好吃！',
        '吃饱饱摸肚子最舒服啦，抽卡前也要记得先填饱肚子哦 🍚',
        '大肥鱼定律：只要我吃得够快，非气就追不上我！',
        '咦？这个网页底下居然有 8 个按钮，够我啃好几顿的了！',
        '咕噜…深海广播：检测到前方高浓度欧气，建议立刻撕包！',
        '你看看我左手米饭右手礼盒，简直是全宇宙最敬业的干饭女仆！',
        '如果今天没抽到 UR，大肥鱼把我的小鲸鱼发卡借你戴一天！',
        '刚才偷偷看了一眼你的斗兽场，3v3 打得噼里啪啦好热闹！',
        '🐳 鲸鱼喷水降温！炼丹炉太烫啦，小心别把卡烤糊咯！',
        '摸我头的话，我不仅不生气，还会开心地摇尾巴送你礼物哦～',
        '偷偷说一句：听说每天还有 1 次超稀有的四人手拉手隐藏款乱入！',
        '干饭人的终极梦想：一边吃大白饭，一边看 UR 碎闪每天产盒子！',
        '再不来戳我肚子，我就把你的市场小红点当小珍珠吞掉咯！',
      ],
      discoverLines: (st) => [
        `❗ 哇哦！居然已经开了 ${st.draws} 包！干饭人佩服你的手速 🍚`,
        st.urShatters > 0
          ? `❗ 哇！闪闪发光的 ${st.urShatters} 张 UR 碎闪，亮得像深海夜明珠！`
          : `❗ 新发现！${st.lv} 级大馆长，再陪我玩几下就分你私藏好包！`,
      ],
      pokes: ['嘿嘿，吃饱饱被摸头最舒服啦～', '就一碗…不对，再多送你一份大礼！', '鲸尾摇呀摇，礼盒丝带马上解开啦 🐳', '变身圆滚滚手办形态给你看！'],
      drags: ['哎呀呀！碗里热乎乎的大白饭要撒出来啦！', '大肥鱼很有分量的，居然真被你单手拎起来了！'],
      throwLine: '接好大肥鱼甩出的神秘礼盒！吃掉的图标还你啦，本鲸游走咯 💨🐳',
      ignored: '饭都要凉啦还不理我，图标还给你，大肥鱼摆尾游回深海咯 💨',
    },
  ];

  // 隐藏款（图8：我就喜欢和你们玩。—— 每天最多 1 次，5% 起跳每小时 +19%）
  const HIDDEN_PET = {
    id: 'hidden',
    name: '🎉 隐藏款 · 四人同行',
    isHidden: true,
    images: ['./assets/images/pet-hidden-party.jpg'],
    mischiefIcon: '🎉',
    enterLines: [
      '🎉 隐藏彩蛋触发！「我就喜欢和你们玩。」—— 怀志带着三小只手拉手转圈圈乱入啦！',
    ],
    chatter: [
      '「我就喜欢和你们玩。」—— 哈基米、做题🐲、大肥鱼围着你转圈圈撒花！',
      '哈基米：哇今天居然把终极隐藏款刷出来了！快截屏留念 ✨',
      '做题🐲：呜哇别转这么快头要晕了…但是和大家一起玩真的好开心！',
      '大肥鱼：饭碗先放一边！今天四个人手拉手一起发大礼 🐳🎉',
      '隐藏款专属祝福：全场不搞破坏，只给馆长撒满屏金光欧气！',
      '四个人的快乐翻倍：今天抽卡不歪、炼丹不炸、开箱必闪金光！',
      '哈基米：顺手拍一爪，把今天的好运直接拉满 100%！',
      '做题🐲：按四人友谊守恒定律，这份隐藏大礼双倍丰厚！',
      '大肥鱼：拉紧手别松开，转完这一圈就甩出超级豪华大礼盒！',
      '每天最多遇见 1 次的珍贵瞬间，谢谢你一直和我们一起折腾这些好玩的东西 💛',
      '全员齐声：馆长大人，摸摸我们 5 下就能带走「道具盒子 + 特效包」双重大礼哦！',
      '猪耳朵头箍闪闪发光！这就是《1000亿分之一》最棒的隐藏彩蛋！',
    ],
    discoverLines: (st) => [
      `🎉 全员欢呼！恭喜 ${st.lv} 级馆长触发每日限定隐藏款！已收录 ${st.cards} 段人类记忆！`,
    ],
    pokes: [
      '🎉 四个人一起笑成一团，欧气值瞬间爆表！',
      '💛 哈基米摇尾巴、做题🐲晃龙角、大肥鱼拍鲸尾——全员开心！',
      '✨ 好暖心的隐藏互动！双重大礼已经系好蝴蝶结啦！',
    ],
    drags: ['🎉 哇塞四个人手拉手一起被拎起来转圈圈啦哈哈哈！'],
    throwLine: '🎉 隐藏款超级大礼甩出！谢谢你喜欢和我们玩，明天有缘再见啦 💛✨',
    ignored: '🎉 转完圈圈啦，祝你今天抽卡欧气爆棚，我们明天再来找你玩～',
  };

  function getTodayKey(now = Date.now()) {
    const d = new Date(now);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getHiddenChance(now = Date.now()) {
    const cyber = ensureCyber();
    if (!cyber.petHidden) cyber.petHidden = { lastDay: '', dayKey: '', dayStartAt: now };
    const today = getTodayKey(now);
    if (cyber.petHidden.lastDay === today) return 0; // 今天已经出现过，每天最多 1 次
    if (cyber.petHidden.dayKey !== today) {
      cyber.petHidden.dayKey = today;
      cyber.petHidden.dayStartAt = now;
      api.storeSave();
    }
    const hours = Math.floor(Math.max(0, now - cyber.petHidden.dayStartAt) / (60 * 60 * 1000));
    return Math.min(1, 0.05 + hours * 0.19); // 从 5% 起跳，每小时 +19%
  }

  function getHiddenChancePct() {
    return Math.round(getHiddenChance() * 100);
  }

  let activePet = null;
  let petHourKey = '';
  let petSchedule = [];
  let vandalizedItems = []; // { el }
  let vandalizedTexts = []; // { el, origText }
  let vandalOverlays = [];  // fixed DOM overlays (stamps, ink, claws, math papers, flood)

  function repairAllVandalized(silent = false) {
    const hadDamage = vandalizedItems.length > 0 || vandalizedTexts.length > 0 || vandalOverlays.length > 0;
    for (const item of vandalizedItems) {
      item.el.classList.remove('pet-vandal-eaten', 'pet-vandal-kicked', 'pet-vandal-stretched');
      item.el.style.removeProperty('--kick-deg');
      item.el.style.removeProperty('--kick-x');
      item.el.style.removeProperty('--kick-y');
      item.el.style.removeProperty('--stretch-x');
      item.el.style.removeProperty('--stretch-y');
      item.el.style.removeProperty('--stretch-skew');
    }
    vandalizedItems = [];
    for (const t of vandalizedTexts) {
      t.el.classList.remove('pet-vandal-scribbled');
      t.el.textContent = t.origText;
    }
    vandalizedTexts = [];
    for (const ov of vandalOverlays) ov.remove();
    vandalOverlays = [];
    if (hadDamage && !silent) {
      showToast('✨ 坏蛋溜走啦，所有被泼墨/啃掉/扯歪/乱涂的界面已 100% 复原！');
    }
  }

  function pickVandalTarget(packOnly = false) {
    const selectors = packOnly
      ? ['#trayApex [data-pack]', '#tray [data-pack]', '#packWrap', '#pileCount']
      : [
          '#homeButton', '#binderButton', '#trophyButton', '#marketButton',
          '#furnaceButton', '#arenaButton', '#bagButton', '#cyberSwitchButton',
          '#cyberTicker', '.intro h1', '#pileCount', '#trayApexShell', '#trayBaseShell',
        ];
    const candidates = [];
    for (const s of selectors) {
      document.querySelectorAll(s).forEach((el) => {
        if (!el || el.hidden || el.classList.contains('pet-vandal-eaten')) return;
        const r = el.getBoundingClientRect();
        if (r.width > 12 && r.height > 12 && r.top >= 0 && r.bottom <= window.innerHeight) {
          candidates.push(el);
        }
      });
    }
    if (!candidates.length) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  function pickTextTarget() {
    const selectors = ['.intro h1', '.intro p', '#homeCount', '.cyber-ticker-tag', '#baseBatchButton'];
    const candidates = selectors
      .map((s) => document.querySelector(s))
      .filter((el) => {
        if (!el || el.hidden || el.classList.contains('pet-vandal-scribbled')) return false;
        const r = el.getBoundingClientRect();
        return r.width > 10 && r.height > 10 && el.textContent.trim().length > 0;
      });
    if (!candidates.length) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  function spawnInkSplat(x, y, color = '#1f1826') {
    const div = document.createElement('div');
    div.className = 'pet-vandal-ink';
    div.style.left = `${Math.max(10, Math.min(window.innerWidth - 160, x - 74))}px`;
    div.style.top = `${Math.max(40, Math.min(window.innerHeight - 170, y - 74))}px`;
    div.style.setProperty('--splat-rot', `${Math.round((Math.random() - 0.5) * 60)}deg`);
    div.innerHTML = `<svg viewBox="0 0 120 120" width="148" height="148"><g fill="${color}">
      <path d="M58 24 C74 14,96 28,90 48 C108 56,104 82,84 82 C88 100,62 108,52 92 C34 102,16 86,28 70 C10 60,18 32,40 36 C40 20,52 16,58 24 Z"/>
      <circle cx="16" cy="24" r="7"/><circle cx="104" cy="26" r="5.5"/><circle cx="108" cy="96" r="8"/><circle cx="20" cy="102" r="5"/>
      <circle cx="62" cy="112" r="4"/><circle cx="96" cy="14" r="3.5"/>
    </g></svg>`;
    document.body.appendChild(div);
    vandalOverlays.push(div);
  }

  function runSignatureDestruction(pet, avatarWrap, bubble) {
    api.sfx('tick');
    if (pet.id === 'hakimi') {
      // 哈基米专属：霓虹猫爪三连抓痕
      const claw = document.createElement('div');
      claw.className = 'pet-vandal-claw';
      claw.style.left = `${Math.round(window.innerWidth * (0.28 + Math.random() * 0.35))}px`;
      claw.style.top = `${Math.round(window.innerHeight * (0.22 + Math.random() * 0.35))}px`;
      claw.style.setProperty('--splat-rot', `${Math.round((Math.random() - 0.5) * 35)}deg`);
      claw.innerHTML = `<svg viewBox="0 0 180 180" width="210" height="210" fill="none">
        <path d="M25 32 Q85 75 150 135" stroke="#ff4fd8" stroke-width="8" stroke-linecap="round" opacity="0.88"/>
        <path d="M48 20 Q105 68 164 118" stroke="#42e8ff" stroke-width="7" stroke-linecap="round" opacity="0.9"/>
        <path d="M16 58 Q74 102 132 158" stroke="#ffe266" stroke-width="6" stroke-linecap="round" opacity="0.85"/>
      </svg>`;
      document.body.appendChild(claw);
      vandalOverlays.push(claw);
      spawnPetFx(avatarWrap, '🐾⚡');
      bubble.textContent = '🐾 哈基米绝招「霓虹三连猫爪抓痕」！刷刷刷，这屏幕归本喵做记号啦！';
    } else if (pet.id === 'dragon') {
      // 做题🐲专属：漫天高数题卷贴纸糊屏
      const formulas = [
        '📐 必考题：∫₀^∞ e^(-x²) dx = √π/2',
        '📝 龙氏定理：lim(欧气→∞) 碎闪 = 100%',
        '📐 证明：本龙今天不画图也能拿满分！',
        '📝 随堂测验：5张UR出碎闪包的方差=？',
      ];
      for (let i = 0; i < 2; i++) {
        const paper = document.createElement('div');
        paper.className = 'pet-vandal-math';
        paper.textContent = formulas[Math.floor(Math.random() * formulas.length)];
        paper.style.left = `${Math.round(40 + Math.random() * Math.max(120, window.innerWidth - 320))}px`;
        paper.style.top = `${Math.round(70 + Math.random() * Math.max(120, window.innerHeight - 240))}px`;
        paper.style.setProperty('--splat-rot', `${Math.round((Math.random() - 0.5) * 20)}deg`);
        document.body.appendChild(paper);
        vandalOverlays.push(paper);
      }
      spawnPetFx(avatarWrap, '📐📝');
      bubble.textContent = '📐 做题🐲大招「漫天高数试卷糊屏」！快做题，做完才许继续撕卡包！';
    } else {
      // 大肥鱼专属：深海涨水波浪 + 满屏米饭雨
      if (!document.querySelector('.pet-vandal-flood')) {
        const flood = document.createElement('div');
        flood.className = 'pet-vandal-flood';
        document.body.appendChild(flood);
        vandalOverlays.push(flood);
      }
      for (let i = 0; i < 6; i++) {
        const rice = document.createElement('span');
        rice.className = 'pet-vandal-rice';
        rice.textContent = i % 2 === 0 ? '🍚' : '🫧';
        rice.style.left = `${Math.round(40 + Math.random() * (window.innerWidth - 80))}px`;
        rice.style.top = `${Math.round(40 + Math.random() * 140)}px`;
        document.body.appendChild(rice);
        setTimeout(() => rice.remove(), 1450);
      }
      spawnPetFx(avatarWrap, '🌊🍚');
      bubble.textContent = '🌊 大肥鱼绝招「深海大水漫灌 + 米饭雨」！整个档案馆都泡进海里干饭咯 🐳';
    }
  }

  function ensurePetSchedule(now = Date.now()) {
    const d = new Date(now);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`;
    if (petHourKey === key) return;
    petHourKey = key;
    const hourStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), 0, 0, 0).getTime();
    petSchedule = [0, 1, 2].map((slot) => {
      const slotStart = hourStart + slot * 20 * 60 * 1000;
      const offset = Math.floor((2 + Math.random() * 16) * 60 * 1000);
      const t = slotStart + offset;
      return { time: t, fired: t < now };
    });
  }

  function checkPetSchedule(now = Date.now()) {
    const cyber = ensureCyber();
    if (!cyber.settings.enablePetIntrusion || activePet) return;
    ensurePetSchedule(now);
    for (const item of petSchedule) {
      if (!item.fired && now >= item.time) {
        item.fired = true;
        // 判定今日隐藏款概率（5% 起跳，每小时 +19%，每天最多 1 次）
        const hiddenChance = getHiddenChance(now);
        if (hiddenChance > 0 && Math.random() < hiddenChance) {
          cyber.petHidden.lastDay = getTodayKey(now);
          api.storeSave();
          spawnPetIntrusion('hidden');
        } else {
          spawnPetIntrusion();
        }
        break;
      }
    }
  }

  function setPetActionClass(el, cls) {
    el.classList.remove('pet-running', 'pet-looking', 'pet-discover', 'pet-mischief', 'pet-throwing', 'pet-poked', 'pet-vandalizing');
    if (cls) {
      void el.offsetWidth;
      el.classList.add(cls);
    }
  }

  function spawnPetFx(avatarWrap, emoji, isDust = false) {
    const fx = document.createElement('span');
    fx.className = isDust ? 'cyber-pet-dust' : 'cyber-pet-fx';
    fx.textContent = emoji;
    avatarWrap.appendChild(fx);
    setTimeout(() => fx.remove(), isDust ? 560 : 960);
  }

  function escapePetOffscreen(message, throwGiftFirst = false, onGiftLand = null) {
    if (!activePet) return;
    const state = activePet;
    const { el } = state;
    clearInterval(state.timer);
    clearInterval(state.aiTimer);
    clearTimeout(state.skinTimer);
    activePet = null;

    const bubble = el.querySelector('.cyber-pet-bubble');
    if (bubble && message) bubble.textContent = message;

    const doRunAway = () => {
      const rect = el.getBoundingClientRect();
      const goRight = rect.left + rect.width / 2 >= window.innerWidth / 2;
      el.style.setProperty('--pet-dir', goRight ? '1' : '-1');
      setPetActionClass(el, 'pet-running');
      el.classList.remove('moving');
      el.classList.add('escaping');
      const avatarWrap = el.querySelector('.cyber-pet-avatar-wrap');
      if (avatarWrap) spawnPetFx(avatarWrap, '💨', true);
      el.style.left = `${goRight ? window.innerWidth + 140 : -320}px`;
      setTimeout(() => {
        el.remove();
        repairAllVandalized(false);
      }, 1000);
    };

    if (throwGiftFirst) {
      setPetActionClass(el, 'pet-throwing');
      const rect = el.getBoundingClientRect();
      const gift = document.createElement('div');
      gift.className = 'cyber-flying-gift';
      gift.textContent = state.pet.isHidden ? '🎊🎁' : '🎁';
      gift.style.left = `${Math.round(rect.left + rect.width / 2 - 18)}px`;
      gift.style.top = `${Math.round(rect.top + 64)}px`;
      gift.style.transform = 'scale(0.6) rotate(0deg)';
      document.body.appendChild(gift);

      void gift.offsetWidth;
      gift.style.left = `${Math.round(window.innerWidth / 2 - 18)}px`;
      gift.style.top = `${Math.round(window.innerHeight * 0.44)}px`;
      gift.style.transform = 'scale(1.4) rotate(540deg)';

      setTimeout(() => {
        gift.remove();
        onGiftLand?.();
        setTimeout(doRunAway, 350);
      }, 840);
    } else {
      setTimeout(doRunAway, 750);
    }
  }

  function claimPetGift() {
    if (!activePet || activePet.claimed) return;
    activePet.claimed = true;
    const cyber = ensureCyber();
    const isHidden = !!activePet.pet.isHidden;
    const petName = activePet.pet.name;
    const throwLine = activePet.pet.throwLine;

    let rewardText = '';
    let fxTier = 2;
    if (isHidden) {
      // 隐藏款专属超级双重大礼：神秘道具盒子 ×1 + 全稀有度特效包 ×1
      if (!cyber.bag) cyber.bag = { boxes: 0, opened: 0, urDropAt: {}, testBoxDone: true };
      cyber.bag.boxes += 1;
      api.grantSpecificPack('fxAll:1', 1);
      rewardText = '🎁 神秘道具盒子 ×1 + ✨ 全稀有度特效包 ×1';
      fxTier = 4;
    } else {
      const r = Math.random() * 100;
      if (r < 15) {
        if (!cyber.bag) cyber.bag = { boxes: 0, opened: 0, urDropAt: {}, testBoxDone: true };
        cyber.bag.boxes += 1;
        rewardText = '🎁 神秘道具盒子 ×1（已存入背包）';
        fxTier = 4;
      } else if (r < 35) {
        api.grantSpecificPack('fxAll:1', 1);
        rewardText = '✨ 全稀有度特效包 ×1';
        fxTier = 3;
      } else if (r < 65) {
        const res = api.grantRandomPacks(2);
        rewardText = `📦 随机卡包 ×2（${res.names.join('、')}）`;
      } else {
        const res = api.grantRandomPacks(1);
        rewardText = `📦 随机卡包 ×1（${res.names.join('、')}）`;
      }
    }
    const extraPetPacks = Math.max(0, Math.floor(getShowcaseBuffs().totals.petExtraPack || 0));
    if (extraPetPacks > 0) {
      const bonusRes = api.grantRandomPacks(extraPetPacks);
      rewardText += ` + 👑 展柜词条加赠 随机包 ×${extraPetPacks}（${bonusRes.names.join('、')}）`;
    }
    api.storeSave();
    syncToolbarState();

    escapePetOffscreen(throwLine, true, () => {
      api.playPackRewardFx(fxTier);
      showToast(`${petName} 甩来礼物：${rewardText}`, fxTier >= 3 ? 'foil' : '');
    });
  }

  function spawnPetIntrusion(forceId = null) {
    if (activePet) {
      if (!forceId) return;
      clearInterval(activePet.timer);
      clearInterval(activePet.aiTimer);
      clearTimeout(activePet.skinTimer);
      activePet.el.remove();
      activePet = null;
      repairAllVandalized(true);
    }

    const pet = forceId === 'hidden'
      ? HIDDEN_PET
      : forceId
        ? (PET_ROSTER.find((p) => p.id === forceId) || PET_ROSTER[0])
        : PET_ROSTER[Math.floor(Math.random() * PET_ROSTER.length)];

    const NEED = 5;
    const DURATION_MS = 2 * 60 * 1000;
    const endAt = Date.now() + DURATION_MS;

    const stageW = pet.isHidden ? (window.innerWidth <= 560 ? 206 : 272) : (window.innerWidth <= 560 ? 158 : 224);
    const fromLeft = Math.random() < 0.5;
    const startX = fromLeft ? -(stageW + 30) : window.innerWidth + 30;
    const targetX = fromLeft
      ? Math.max(10, Math.min(120, Math.round(window.innerWidth * 0.08)))
      : Math.max(10, window.innerWidth - stageW - 14);
    const startY = Math.max(76, Math.min(window.innerHeight - 250, Math.round(window.innerHeight * (0.3 + Math.random() * 0.22))));

    const el = document.createElement('div');
    el.className = `cyber-pet-stage${pet.isHidden ? ' pet-hidden' : ''}`;
    el.id = 'cyberPetStage';
    el.style.left = `${startX}px`;
    el.style.top = `${startY}px`;
    el.style.setProperty('--pet-dir', fromLeft ? '1' : '-1');
    el.innerHTML = `
      <div class="cyber-pet-bubble">${api.safe(pet.enterLines[Math.floor(Math.random() * pet.enterLines.length)])}</div>
      <div class="cyber-pet-avatar-wrap" title="点击摸头（点 2 次换形象）/ 按住拖拽拎起互动">
        <div class="cyber-pet-flip"><img class="cyber-pet-img" src="${pet.images[0]}" alt="${api.safe(pet.name)}" draggable="false"></div>
      </div>
      <div class="cyber-pet-hud">
        <div class="cyber-pet-hud-top">
          <strong>${api.safe(pet.name)}</strong>
          <span class="cyber-pet-clock">⏳ 02:00</span>
        </div>
        <div class="cyber-pet-bar"><i style="width:0%"></i></div>
        <div class="cyber-pet-actions">
          <button type="button" class="arc-btn" data-pet-poke>摸头互动 (0/${NEED})</button>
          <button type="button" class="arc-btn seal" data-pet-claim hidden>🎁 收下礼物</button>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    api.sfx('fav');

    const state = { el, pet, skinIdx: 0, clickCount: 0, interactions: 0, endAt, claimed: false, dragging: false, timer: 0, aiTimer: 0, skinTimer: 0 };
    activePet = state;

    const bubble = el.querySelector('.cyber-pet-bubble');
    const avatarWrap = el.querySelector('.cyber-pet-avatar-wrap');
    const imgEl = el.querySelector('.cyber-pet-img');
    const barFill = el.querySelector('.cyber-pet-bar i');
    const clockEl = el.querySelector('.cyber-pet-clock');
    const pokeBtn = el.querySelector('[data-pet-poke]');
    const claimBtn = el.querySelector('[data-pet-claim]');

    // 1. 跑步冲入画面
    setPetActionClass(el, 'pet-running');
    spawnPetFx(avatarWrap, pet.isHidden ? '🎉' : '💨', !pet.isHidden);
    requestAnimationFrame(() => {
      el.classList.add('moving');
      el.style.left = `${Math.round(targetX)}px`;
    });
    setTimeout(() => {
      if (activePet === state && !state.dragging && !state.claimed) {
        setPetActionClass(el, 'pet-looking');
        bubble.textContent = pet.chatter[Math.floor(Math.random() * pet.chatter.length)];
      }
    }, 1550);

    // 2. 高频暴走捣蛋状态机（每 2.2 秒自动换动作，破坏权重 80%+：泼墨/吃卡包/拉伸界面/文字乱涂/吃图标/拳打脚踢/贴脸嘲讽/专属大破坏）
    const SCRIBBLE_TEXTS = {
      hakimi: ['1000亿分之喵 🐱', '本喵顺手改的字', '快摸猫头！', '喵喵喵档案馆', '此地已被猫爪占领'],
      dragon: ['高数1000亿道题 🐲', '求极限=必出UR', '本龙正在算概率…', '不许催稿！', '微积分档案馆'],
      whale: ['1000亿碗白米饭 🍚', '干饭第一抽卡第二', '大肥鱼来过啦🐳', '深海干饭基地', '再来一碗！'],
    };
    const TAUNT_LINES = {
      hakimi: ['😏 略略略！抓不到本喵吧～', '😏 就这点手速还想摸猫耳？', '😏 非气浓度超标啦，快求本喵加持！'],
      dragon: ['😏 哼！这题都不会算还想炼碎闪？', '😏 抓不到小白龙！扑棱扑棱飞走啦～', '😏 刚才炸炉的样子本龙全记在小本本上啦！'],
      whale: ['😏 嘿嘿！卡包被大肥鱼啃掉一口咯～', '😏 吃饱才有力气嘲讽馆长，略略略 🐳', '😏 快来抓我呀，我尾巴滑得像泥鳅！'],
    };

    function runAutonomousBehavior() {
      if (activePet !== state || state.dragging || state.claimed) return;
      const save = api.getSave();
      const st = {
        lv: save.level?.lv || 1,
        draws: save.draws || 0,
        cards: save.keys?.length || 0,
        urShatters: (save.cyber?.chain || []).filter((b) => b.tier === 4).length,
      };
      const actions = pet.isHidden
        ? ['run', 'discover', 'chatter', 'chatter']
        : ['ink', 'eat_pack', 'stretch', 'scribble', 'vandal_eat', 'vandal_kick', 'taunt', 'signature', 'run', 'discover'];
      const act = actions[Math.floor(Math.random() * actions.length)];

      // 1) 泼墨破坏
      if (act === 'ink' && !pet.isHidden) {
        const inkColor = pet.id === 'hakimi' ? '#4a1e72' : pet.id === 'dragon' ? '#1c1824' : '#125699';
        const curLeft = parseFloat(el.style.left) || targetX;
        const sx = Math.round(80 + Math.random() * Math.max(120, window.innerWidth - 200));
        const sy = Math.round(90 + Math.random() * Math.max(120, window.innerHeight - 240));
        el.style.setProperty('--pet-dir', sx >= curLeft ? '1' : '-1');
        setPetActionClass(el, 'pet-running');
        el.classList.add('moving');
        el.style.left = `${Math.max(16, Math.min(window.innerWidth - 240, sx - 100))}px`;
        el.style.top = `${Math.max(60, Math.min(window.innerHeight - 260, sy - 80))}px`;
        setTimeout(() => {
          if (activePet !== state || state.dragging || state.claimed) return;
          setPetActionClass(el, 'pet-vandalizing');
          api.sfx('tick');
          spawnInkSplat(sx, sy, inkColor);
          spawnPetFx(avatarWrap, '🖤');
          bubble.textContent = '🖤 啪叽！给你泼一大坨墨汁，免费升级抽象派艺术馆！';
        }, 780);
        return;
      }

      // 2) 文字乱写乱画
      if (act === 'scribble' && !pet.isHidden) {
        const tEl = pickTextTarget();
        if (tEl) {
          const r = tEl.getBoundingClientRect();
          const curLeft = parseFloat(el.style.left) || targetX;
          el.style.setProperty('--pet-dir', r.left >= curLeft ? '1' : '-1');
          setPetActionClass(el, 'pet-running');
          el.classList.add('moving');
          el.style.left = `${Math.max(12, Math.min(window.innerWidth - 240, Math.round(r.left)))}px`;
          el.style.top = `${Math.max(54, Math.min(window.innerHeight - 260, Math.round(r.top + 10)))}px`;
          setTimeout(() => {
            if (activePet !== state || state.dragging || state.claimed) return;
            setPetActionClass(el, 'pet-vandalizing');
            api.sfx('tick');
            vandalizedTexts.push({ el: tEl, origText: tEl.textContent });
            const pool = SCRIBBLE_TEXTS[pet.id] || SCRIBBLE_TEXTS.hakimi;
            tEl.textContent = pool[Math.floor(Math.random() * pool.length)];
            tEl.classList.add('pet-vandal-scribbled');
            spawnPetFx(avatarWrap, '✏️');
            bubble.textContent = '✏️ 嘻嘻！顺手把你的网页文字乱改了一通，别生气嘛～';
          }, 780);
          return;
        }
      }

      // 3) 贴脸嘲讽
      if (act === 'taunt' && !pet.isHidden) {
        setPetActionClass(el, 'pet-mischief');
        const list = TAUNT_LINES[pet.id] || TAUNT_LINES.hakimi;
        const txt = list[Math.floor(Math.random() * list.length)];
        bubble.textContent = txt;
        const rect = el.getBoundingClientRect();
        const taunt = document.createElement('div');
        taunt.className = 'pet-taunt-float';
        taunt.textContent = txt;
        taunt.style.left = `${Math.max(20, Math.min(window.innerWidth - 260, Math.round(rect.left + 80)))}px`;
        taunt.style.top = `${Math.max(50, Math.round(rect.top - 10))}px`;
        document.body.appendChild(taunt);
        setTimeout(() => taunt.remove(), 2250);
        return;
      }

      // 4) 专属大破坏（哈基米猫爪痕 / 做题龙高数卷 / 大肥鱼涨水米饭雨）
      if (act === 'signature' && !pet.isHidden) {
        setPetActionClass(el, 'pet-vandalizing');
        runSignatureDestruction(pet, avatarWrap, bubble);
        return;
      }

      // 5) 吃卡包 / 吃图标 / 拳打脚踢 / 拉伸界面
      if ((act === 'eat_pack' || act === 'stretch' || act === 'vandal_eat' || act === 'vandal_kick') && !pet.isHidden) {
        const target = pickVandalTarget(act === 'eat_pack') || pickVandalTarget(false);
        if (target) {
          const r = target.getBoundingClientRect();
          const curLeft = parseFloat(el.style.left) || targetX;
          const destX = Math.max(12, Math.min(window.innerWidth - 236, Math.round(r.left + r.width / 2 - 112)));
          const destY = Math.max(64, Math.min(window.innerHeight - 280, Math.round(r.top - 140)));
          el.style.setProperty('--pet-dir', destX >= curLeft ? '1' : '-1');
          setPetActionClass(el, 'pet-running');
          el.classList.add('moving');
          el.style.left = `${destX}px`;
          el.style.top = `${destY}px`;
          spawnPetFx(avatarWrap, '💨', true);

          setTimeout(() => {
            if (activePet !== state || state.dragging || state.claimed) return;
            setPetActionClass(el, 'pet-vandalizing');
            api.sfx('tick');
            if (act === 'eat_pack' || act === 'vandal_eat') {
              target.classList.add('pet-vandal-eaten');
              vandalizedItems.push({ el: target });
              spawnPetFx(avatarWrap, '😋');
              bubble.textContent = act === 'eat_pack'
                ? '😋 咔嚓咔嚓！本坏蛋一口把你的卡包啃掉啦（放心走后会吐出来）！'
                : pet.vandalEatLines[Math.floor(Math.random() * pet.vandalEatLines.length)];
            } else if (act === 'stretch') {
              target.style.setProperty('--stretch-x', (1.28 + Math.random() * 0.25).toFixed(2));
              target.style.setProperty('--stretch-y', (0.58 + Math.random() * 0.18).toFixed(2));
              target.style.setProperty('--stretch-skew', `${(Math.random() < 0.5 ? -1 : 1) * (12 + Math.floor(Math.random() * 10))}deg`);
              target.classList.add('pet-vandal-stretched');
              vandalizedItems.push({ el: target });
              spawnPetFx(avatarWrap, '🥨');
              bubble.textContent = '🥨 嘿咻嘿咻！把你的界面扯成拉面条，拉长拉扁真解压！';
            } else {
              const deg = (Math.random() < 0.5 ? -1 : 1) * (14 + Math.floor(Math.random() * 16));
              target.style.setProperty('--kick-deg', `${deg}deg`);
              target.style.setProperty('--kick-x', `${Math.round((Math.random() - 0.5) * 22)}px`);
              target.style.setProperty('--kick-y', `${Math.round((Math.random() - 0.5) * 14)}px`);
              target.classList.add('pet-vandal-kicked');
              vandalizedItems.push({ el: target });
              spawnPetFx(avatarWrap, '💥');
              const stamp = document.createElement('span');
              stamp.className = 'pet-vandal-stamp';
              stamp.textContent = pet.mischiefIcon;
              stamp.style.left = `${Math.round(r.left + r.width * 0.4)}px`;
              stamp.style.top = `${Math.round(r.top + r.height * 0.2)}px`;
              document.body.appendChild(stamp);
              vandalOverlays.push(stamp);
              bubble.textContent = pet.vandalKickLines[Math.floor(Math.random() * pet.vandalKickLines.length)];
            }
          }, 820);
          return;
        }
      }

      if (act === 'run') {
        const curLeft = parseFloat(el.style.left) || targetX;
        const maxLeft = Math.max(10, window.innerWidth - stageW - 12);
        const preferRight = curLeft < window.innerWidth / 2;
        const nx = preferRight
          ? Math.max(10, maxLeft - Math.random() * Math.min(80, maxLeft * 0.3))
          : Math.min(maxLeft, 10 + Math.random() * Math.min(80, maxLeft * 0.3));
        const ny = Math.max(68, Math.min(window.innerHeight - 245, Math.round(74 + Math.random() * Math.max(80, window.innerHeight - 330))));
        el.style.setProperty('--pet-dir', nx >= curLeft ? '1' : '-1');
        setPetActionClass(el, 'pet-running');
        el.classList.add('moving');
        el.style.left = `${Math.round(nx)}px`;
        el.style.top = `${Math.round(ny)}px`;
        spawnPetFx(avatarWrap, pet.isHidden ? '✨' : '💨', !pet.isHidden);
        bubble.textContent = pet.chatter[Math.floor(Math.random() * pet.chatter.length)];
        setTimeout(() => {
          if (activePet === state && !state.dragging && !state.claimed) setPetActionClass(el, '');
        }, 860);
      } else if (act === 'discover') {
        setPetActionClass(el, 'pet-discover');
        spawnPetFx(avatarWrap, pet.isHidden ? '🎉' : '❗✨');
        const lines = pet.discoverLines(st);
        bubble.textContent = lines[Math.floor(Math.random() * lines.length)];
      } else {
        setPetActionClass(el, 'pet-mischief');
        spawnPetFx(avatarWrap, pet.mischiefIcon);
        bubble.textContent = pet.chatter[Math.floor(Math.random() * pet.chatter.length)];
      }
    }

    // 进场后 1.1 秒立刻开始第一波捣蛋，之后每 2.2 秒高频折腾！
    setTimeout(runAutonomousBehavior, 1100);
    state.aiTimer = setInterval(runAutonomousBehavior, 2200);

    // 三小只在 3~10 秒内随机自动切换自己的形象图
    function scheduleRandomSkinSwap() {
      if (activePet !== state || state.claimed || pet.images.length <= 1) return;
      const delayMs = 3000 + Math.floor(Math.random() * 7000);
      state.skinTimer = setTimeout(() => {
        if (activePet !== state || state.claimed) return;
        let nextIdx = Math.floor(Math.random() * pet.images.length);
        if (nextIdx === state.skinIdx) nextIdx = (state.skinIdx + 1) % pet.images.length;
        state.skinIdx = nextIdx;
        if (imgEl) imgEl.src = pet.images[state.skinIdx];
        scheduleRandomSkinSwap();
      }, delayMs);
    }
    scheduleRandomSkinSwap();

    function bumpInteraction(mode) {
      if (activePet !== state || state.claimed) return;
      state.clickCount += 1;
      state.interactions = Math.min(NEED, state.interactions + 1);
      api.sfx('tick');

      // 每点 2 次切换一次角色形象（多形态换装）
      let swapped = false;
      if (pet.images.length > 1 && state.clickCount % 2 === 0) {
        state.skinIdx = (state.skinIdx + 1) % pet.images.length;
        if (imgEl) imgEl.src = pet.images[state.skinIdx];
        swapped = true;
      }

      const lines = mode === 'drag' ? pet.drags : pet.pokes;
      bubble.textContent = swapped
        ? `✨ 切换新形象（${state.skinIdx + 1}/${pet.images.length}）！${lines[Math.floor(Math.random() * lines.length)]}`
        : lines[Math.floor(Math.random() * lines.length)];
      setPetActionClass(el, 'pet-poked');
      spawnPetFx(avatarWrap, swapped ? '✨' : mode === 'drag' ? '💫' : '💛');

      const pct = Math.min(100, Math.round((state.interactions / NEED) * 100));
      barFill.style.width = `${pct}%`;
      pokeBtn.textContent = `摸头互动 (${state.interactions}/${NEED})`;
      if (state.interactions >= NEED) {
        pokeBtn.hidden = true;
        claimBtn.hidden = false;
        bubble.textContent = pet.isHidden
          ? '🎉 隐藏款互动满啦！快点「🎁 收下礼物」领走双重大礼！'
          : '玩够啦玩够啦！快点「🎁 收下礼物」，我修好界面甩完礼盒就溜！';
      }
    }

    let moved = false, startXPos = 0, startYPos = 0, origLeft = 0, origTop = 0;
    avatarWrap.addEventListener('pointerdown', (e) => {
      state.dragging = true;
      moved = false;
      startXPos = e.clientX;
      startYPos = e.clientY;
      const rect = el.getBoundingClientRect();
      origLeft = rect.left;
      origTop = rect.top;
      el.classList.remove('moving');
      avatarWrap.setPointerCapture(e.pointerId);
    });
    avatarWrap.addEventListener('pointermove', (e) => {
      if (!state.dragging) return;
      const dx = e.clientX - startXPos;
      const dy = e.clientY - startYPos;
      if (!moved && Math.hypot(dx, dy) > 8) {
        moved = true;
        setPetActionClass(el, '');
        el.classList.add('pet-dragging');
      }
      if (moved) {
        const nx = Math.max(8, Math.min(window.innerWidth - 260, origLeft + dx));
        const ny = Math.max(8, Math.min(window.innerHeight - 260, origTop + dy));
        el.style.left = `${nx}px`;
        el.style.top = `${ny}px`;
      }
    });
    avatarWrap.addEventListener('pointerup', () => {
      if (!state.dragging) return;
      state.dragging = false;
      el.classList.remove('pet-dragging');
      bumpInteraction(moved ? 'drag' : 'poke');
    });

    pokeBtn.addEventListener('click', () => bumpInteraction('poke'));
    claimBtn.addEventListener('click', () => claimPetGift());

    state.timer = setInterval(() => {
      const leftMs = state.endAt - Date.now();
      if (leftMs <= 0) {
        escapePetOffscreen(pet.ignored, false);
        return;
      }
      const sec = Math.ceil(leftMs / 1000);
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      clockEl.textContent = `⏳ ${m}:${s}`;
    }, 500);
  }

  // ===== 8. 时空🐯机（游乐场三轴拉杆老虎机 100%/次 + 能量梭哈猜大小 All-in ×2 + UR碎闪界限突破石） =====
  const SLOT_ROLL_COST = 100;
  const FEVER_DURATION_MS = 5 * 60 * 1000;
  const DICE_FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  const TIGER_SYMBOLS = [
    { id: 'stone', icon: '🌌', label: '突破石' },
    { id: 'shatterHigh', icon: '💠', label: '高阶碎闪' },
    { id: 'fxHigh', icon: '🌟', label: '高阶特效' },
    { id: 'fxAll', icon: '✨', label: '全稀特效' },
    { id: 'fever', icon: '🔥', label: '双倍狂热' },
    { id: 'box', icon: '🎁', label: '道具盒' },
    { id: 'pack', icon: '📦', label: '随机包' },
    { id: 'tiger', icon: '🐯', label: '招财虎' },
  ];
  let slotMode = 'machine';
  let slotRolling = false;
  let lastTigerResult = null;
  let pendingLbRoll = null;

  function renderSlotPanel() {
    const cyber = ensureCyber();
    const energy = Math.floor(cyber.slot?.energy || 0);
    const feverLeftMs = Math.max(0, (cyber.slot?.feverUntil || 0) - Date.now());
    const feverActive = feverLeftMs > 0;
    const canSpin = !slotRolling && energy >= SLOT_ROLL_COST;
    const canAllIn = !slotRolling && energy > 0;

    const feverBanner = feverActive
      ? `<div class="slot-fever-banner" id="slotFeverBanner">🔥 欧气狂热时间生效中！全渠道特效/碎闪爆率 <b>×2</b> · 剩余 <b>${padClock(feverLeftMs / 1000)}</b></div>`
      : '';

    const idleReels = lastTigerResult?.reels || [TIGER_SYMBOLS[7], TIGER_SYMBOLS[7], TIGER_SYMBOLS[7]];
    const machineHtml = `
      <div class="tiger-slot-stage">
        <div class="tiger-cabinet-box${lastTigerResult?.win ? ' is-win' : ''}" id="tigerCabinetBox">
          <img class="tiger-cabinet-img" src="assets/images/tiger-slot-cabinet.png" alt="时空🐯机">
          <img class="tiger-cabinet-img tiger-cabinet-img-lit" src="assets/images/tiger-slot-cabinet-lit.png" alt="" aria-hidden="true">
          <div class="tiger-marquee-glow" aria-hidden="true"></div>
          <div class="tiger-reels-window" id="tigerReelsWindow">
            <div class="tiger-payline" aria-hidden="true"></div>
            ${idleReels.map((sym, idx) => `
              <div class="tiger-reel-col${lastTigerResult?.win ? ' is-win' : ''}" data-tiger-reel="${idx}">
                <div class="tiger-reel-strip">
                  <div class="tiger-reel-cell" style="height:100%;">
                    <span>${sym.icon}</span>
                    <small>${sym.label}</small>
                  </div>
                </div>
              </div>`).join('')}
          </div>
          <button type="button" class="tiger-lever-wrap" id="tigerLeverBtn" title="点击或向下拉动摇杆启动（消耗 100% 能量）" ${canSpin ? '' : 'disabled'}>
            <span class="tiger-lever-mount" aria-hidden="true"></span>
            <span class="tiger-lever-arm" id="tigerLeverArm" aria-hidden="true">
              <span class="tiger-lever-shaft"></span>
              <span class="tiger-lever-knob"></span>
            </span>
            <span class="tiger-lever-hint">${slotRolling ? '运转中' : '下拉开摇'}</span>
          </button>
        </div>
      </div>
      <div class="furnace-actions" style="justify-content:center;">
        <button type="button" class="arc-btn seal" data-tiger-spin ${canSpin ? '' : 'disabled'}>
          ${slotRolling ? '🎰 三轴飞转中…' : canSpin ? `🎰 拉动摇杆启动（消耗 ${SLOT_ROLL_COST}% 能量）` : `能量不足 ${SLOT_ROLL_COST}%（当前 ${energy}%）`}
        </button>
      </div>
      ${lastTigerResult ? `
        <div class="furnace-result ${lastTigerResult.win ? 'foil' : 'ash'}">
          <strong>${lastTigerResult.win ? `🎉 三连中奖！${lastTigerResult.reels.map((r) => r.icon).join(' ')}` : `💨 差一点点！${lastTigerResult.reels.map((r) => r.icon).join(' ')}`}</strong>
          <div style="margin-top:4px;font-size:12.5px;">${api.safe(lastTigerResult.detail)}</div>
        </div>` : ''}
      <div class="cyber-status-card" style="font-size:12px;">
        <div><b>充能规则</b>：每次抽卡 <b>+1%</b>；炼丹炼出特效卡按稀有度充能：N <b>+5%</b> / R <b>+10%</b> / SR <b>+25%</b> / SSR <b>+80%</b> / UR <b>+200%</b>，累计无上限。</div>
        <div><b>老虎机三连奖池</b>：💠 <b>2% 高阶碎闪卡包</b> · 🌟 <b>5% 高阶特效包</b> · ✨ <b>9% 全稀有度特效包</b> · 🌌 4% 界限突破石 · 🔥 8% 5分钟双倍特效狂热 · 🎁 10% 神秘道具盒子 · 📦 14% 随机卡包 ×1~3。</div>
      </div>
    `;

    const dieFace = lastSlotOutcome?.roll ? DICE_FACES[lastSlotOutcome.roll] : '🎲';
    const curStreak = Math.max(0, Math.floor(cyber.slot?.streak || 0));
    const nextStreak = curStreak + 1;
    const nextMult = (nextStreak >= 6 && nextStreak % 6 === 0) ? 8 : (nextStreak % 3 === 0) ? 4 : 2;
    const winNextEnergy = energy * nextMult;
    const multTag = nextMult === 8 ? '🔥6连×8!' : nextMult === 4 ? '🔥3连×4!' : '×2';
    const streakDotsHtml = [1, 2, 3, 4, 5, 6].map((step) => {
      const modStreak = curStreak % 6 === 0 && curStreak > 0 ? 6 : curStreak % 6;
      const hit = step <= modStreak;
      const isMilestone = step === 3 || step === 6;
      const label = step === 3 ? '×4' : step === 6 ? '×8' : String(step);
      return `<span class="dice-streak-dot${hit ? ' hit' : ''}${isMilestone ? ' milestone' : ''}">${label}</span>`;
    }).join('');
    const diceHtml = `
      <div class="allin-warn-box">
        ⚡ <b>全额能量梭哈模式</b>：押注当前<b>全部 ${energy}% 能量条</b>！<br>
        猜中（<b>41%</b>）翻倍 · <b>连过 3 关再翻倍（×4）</b> · <b>连过 6 关再翻倍（×8）</b> · 猜错（<b>59%</b>）归零！
      </div>
      <div class="dice-streak-bar">
        <span>🔥 当前连胜：<b>${curStreak}</b> 关（下一关胜率倍率 <b>${multTag}</b>）</span>
        <span class="dice-streak-dots">${streakDotsHtml}</span>
      </div>
      <div class="dice-stage">
        <div class="dice-cube${slotRolling ? ' rolling' : ''}" id="slotDiceCube">${dieFace}</div>
        <div class="slot-bet-meta">押小 (1~3) / 押大 (4~6) · 当前梭哈赌注：<b>${energy}%</b></div>
        <div class="slot-bet-row">
          <button type="button" class="arc-btn primary" data-slot-bet="small" ${canAllIn ? '' : 'disabled'}>${slotRolling ? '摇骰中…' : `押小 · 赢变 ${winNextEnergy}% (${multTag})`}</button>
          <button type="button" class="arc-btn seal" data-slot-bet="big" ${canAllIn ? '' : 'disabled'}>${slotRolling ? '摇骰中…' : `押大 · 赢变 ${winNextEnergy}% (${multTag})`}</button>
        </div>
      </div>
      ${lastSlotOutcome ? `
        <div class="furnace-result ${lastSlotOutcome.win ? 'foil' : 'ash'}">
          <strong>${lastSlotOutcome.win ? '🎉 梭哈翻倍成功！' : '💥 梭哈归零！'}（掷出 ${lastSlotOutcome.roll} 点 · ${lastSlotOutcome.roll >= 4 ? '大' : '小'}）</strong>
          <div style="margin-top:4px;font-size:12.5px;">${api.safe(lastSlotOutcome.detail)}</div>
        </div>` : ''}
    `;

    const html = `
      <div class="slot-wrap" data-cyber-panel="slot">
        <div class="cyber-id-bar">
          <span>⚡ 当前累计能量（无上限）</span>
          <b id="slotModalEnergy">${energy}%</b>
        </div>
        ${feverBanner}
        <div class="slot-mode-tabs">
          <button type="button" class="slot-mode-tab${slotMode === 'machine' ? ' active' : ''}" data-slot-mode="machine">🐯 时空🐯机（100%/次）</button>
          <button type="button" class="slot-mode-tab${slotMode === 'dice' ? ' active' : ''}" data-slot-mode="dice">🎲 梭哈猜大小（All-in ×2）</button>
        </div>
        ${slotMode === 'machine' ? machineHtml : diceHtml}
        <div class="furnace-dup-summary">
          <span>累计战绩：<b>${cyber.slot?.wins || 0} 胜</b> / <b>${cyber.slot?.losses || 0} 负</b></span>
          <span>背包界限突破石：<b>${cyber.bag?.limitStones || 0}</b> 颗</span>
        </div>
      </div>
    `;

    activeModal = 'slot';
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog('🐯 时空🐯机', html);
    syncToolbarState();

    // 绑定右侧机械摇杆的真实下拉拖拽 + 点击交互
    if (slotMode === 'machine') {
      const leverBtn = document.getElementById('tigerLeverBtn');
      const leverArm = document.getElementById('tigerLeverArm');
      if (leverBtn && leverArm) {
        let pulling = false;
        let startY = 0;
        let pulledEnough = false;
        leverBtn.addEventListener('pointerdown', (e) => {
          if (slotRolling || leverBtn.disabled) return;
          pulling = true;
          pulledEnough = false;
          startY = e.clientY;
          leverBtn.setPointerCapture?.(e.pointerId);
        });
        leverBtn.addEventListener('pointermove', (e) => {
          if (!pulling) return;
          const dy = Math.max(0, Math.min(72, e.clientY - startY));
          const ratio = dy / 72;
          const rx = ratio * 68;
          const sy = 1 - ratio * 0.72;
          leverArm.style.transition = 'none';
          leverArm.style.animation = 'none';
          leverArm.style.transform = `perspective(220px) rotate(180deg) rotateX(${rx.toFixed(1)}deg) scaleY(${sy.toFixed(2)})`;
          if (dy >= 34) pulledEnough = true;
        });
        const finishPull = (isClickFallback) => {
          if (!pulling) return;
          pulling = false;
          leverArm.style.transition = '';
          leverArm.style.animation = '';
          leverArm.style.transform = '';
          if (pulledEnough || isClickFallback) {
            spinTigerMachine();
          }
        };
        leverBtn.addEventListener('pointerup', (e) => {
          const moved = Math.abs(e.clientY - startY);
          finishPull(moved < 10);
        });
        leverBtn.addEventListener('pointercancel', () => finishPull(false));
      }
    }
  }

  function spinTigerMachine() {
    const cyber = ensureCyber();
    if (slotRolling) return;
    if ((cyber.slot?.energy || 0) < SLOT_ROLL_COST) {
      showToast(`能量不足 ${SLOT_ROLL_COST}%，抽卡或炼丹充能后再来拉杆吧！`);
      return;
    }

    slotRolling = true;
    cyber.slot.energy = Math.max(0, Math.floor(cyber.slot.energy - SLOT_ROLL_COST));

    // 精准全盘概率（0~100%）：
    // 2% 高阶碎闪卡包 · 5% 高阶特效包 · 9% 全稀有度特效包 · 4% 界限突破石 · 8% 欧气狂热 · 10% 神秘盒子 · 14% 随机卡包×1~3（总计 52% 中奖 / 48% 未中奖）
    const spinRoll = Math.random() * 100;
    const symById = (id) => TIGER_SYMBOLS.find((s) => s.id === id) || TIGER_SYMBOLS[0];
    let win = spinRoll < 52;
    let reels;
    let detail = '三轴未连成一线，老虎机吞下了能量，再来一局！';
    let rewardTier = 0;

    if (win) {
      cyber.slot.wins = (cyber.slot.wins || 0) + 1;
      if (spinRoll < 2) {
        api.grantSpecificPack('shatterHigh:1', 1);
        const s = symById('shatterHigh');
        reels = [s, s, s];
        detail = '💠 顶级 2% 虹彩出货！爆出「高阶碎闪卡包 ×1」（70% SSR / 30% UR 且必出碎闪）！';
        rewardTier = 4;
      } else if (spinRoll < 7) {
        api.grantSpecificPack('fxHigh:1', 1);
        const s = symById('fxHigh');
        reels = [s, s, s];
        detail = '🌟 5% 金光出货！爆出「高阶特效包 ×1」（70% SSR / 30% UR 必带特效）！';
        rewardTier = 4;
      } else if (spinRoll < 16) {
        api.grantSpecificPack('fxAll:1', 1);
        const s = symById('fxAll');
        reels = [s, s, s];
        detail = '✨ 9% 紫光出货！爆出「全稀有度特效包 ×1」（必带闪/碎/碎闪特效）！';
        rewardTier = 3;
      } else if (spinRoll < 20) {
        cyber.bag.limitStones = (cyber.bag.limitStones || 0) + 1;
        const s = symById('stone');
        reels = [s, s, s];
        detail = '🌌 终极 777！爆出「界限突破石 ×1」（已存入背包，仅限 UR 碎闪使用）！';
        rewardTier = 4;
      } else if (spinRoll < 28) {
        const base = Math.max(Date.now(), cyber.slot.feverUntil || 0);
        cyber.slot.feverUntil = base + FEVER_DURATION_MS;
        const s = symById('fever');
        reels = [s, s, s];
        detail = '🔥 触发 5 分钟「欧气狂热时间」！全渠道特效与碎闪爆率翻倍（×2）！';
        rewardTier = 3;
      } else if (spinRoll < 38) {
        cyber.bag.boxes = (cyber.bag.boxes || 0) + 1;
        const s = symById('box');
        reels = [s, s, s];
        detail = '🎁 退币口吐出「神秘道具盒子 ×1」（已直接塞进背包）！';
        rewardTier = 2;
      } else {
        const packCount = 1 + Math.floor(Math.random() * 3);
        const granted = api.grantRandomPacks(packCount);
        const s = symById('pack');
        reels = [s, s, s];
        detail = `📦 爆出 ${packCount} 个随机卡包：${granted.names.join('、')}`;
        rewardTier = 2;
      }
    } else {
      cyber.slot.losses = (cyber.slot.losses || 0) + 1;
      // 45% 概率前两轴相同制造听牌悬念，确保第三轴不相同
      const a = TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)];
      const b = Math.random() < 0.45 ? a : TIGER_SYMBOLS[(TIGER_SYMBOLS.indexOf(a) + 1 + Math.floor(Math.random() * (TIGER_SYMBOLS.length - 1))) % TIGER_SYMBOLS.length];
      let c = TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)];
      if (a.id === b.id && c.id === a.id) {
        c = TIGER_SYMBOLS[(TIGER_SYMBOLS.indexOf(a) + 1) % TIGER_SYMBOLS.length];
      }
      reels = [a, b, c];
    }

    api.storeSave();
    syncToolbarState();

    // 摇杆机械下拉动画 + 更新能量显示
    const energyEl = document.getElementById('slotModalEnergy');
    if (energyEl) energyEl.textContent = `${Math.floor(cyber.slot.energy)}%`;
    const cabinet = document.getElementById('tigerCabinetBox');
    const leverBtn = document.getElementById('tigerLeverBtn');
    const spinBtn = dialogBody.querySelector('[data-tiger-spin]');
    if (leverBtn) {
      leverBtn.disabled = true;
      leverBtn.classList.add('is-pulled');
      setTimeout(() => leverBtn.classList.remove('is-pulled'), 260);
    }
    if (spinBtn) { spinBtn.disabled = true; spinBtn.textContent = '🎰 三轴飞转中…'; }
    cabinet?.classList.remove('is-win');
    cabinet?.classList.add('is-spinning');
    api.sfx('tick');

    const reelCols = [...dialogBody.querySelectorAll('[data-tiger-reel]')];
    const stopDurations = [1150, 1850, 2650];
    const isTease = reels[0].id === reels[1].id;

    reelCols.forEach((col, idx) => {
      const strip = col.querySelector('.tiger-reel-strip');
      if (!strip) return;
      const cellH = Math.max(54, Math.round(col.clientHeight || 82));
      const totalSteps = 16 + idx * 6;
      const cells = [];
      for (let i = 0; i < totalSteps; i++) {
        const sym = i === totalSteps - 1
          ? reels[idx]
          : TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)];
        cells.push(`<div class="tiger-reel-cell" style="height:${cellH}px;"><span>${sym.icon}</span><small>${sym.label}</small></div>`);
      }
      strip.style.transition = 'none';
      strip.style.transform = 'translateY(0px)';
      strip.innerHTML = cells.join('');
      col.classList.remove('is-win', 'is-tease');
      col.classList.add('is-blur');

      void strip.offsetHeight;
      const targetY = (totalSteps - 1) * cellH;
      strip.style.transition = `transform ${stopDurations[idx]}ms cubic-bezier(0.14, 0.94, 0.22, 1.04)`;
      strip.style.transform = `translateY(-${targetY}px)`;

      // 停轴音效 + 清晰化
      setTimeout(() => {
        col.classList.remove('is-blur');
        if (activeModal === 'slot' && dialog.open) api.sfx('tick');
        if (idx === 1 && isTease && reelCols[2]) {
          reelCols[2].classList.add('is-tease');
        }
      }, stopDurations[idx] - 90);
    });

    // 终轴落定结算
    setTimeout(() => {
      slotRolling = false;
      lastTigerResult = { win, reels, detail };
      cabinet?.classList.remove('is-spinning');
      reelCols.forEach((c) => c.classList.remove('is-tease'));
      if (win) {
        cabinet?.classList.add('is-win');
        reelCols.forEach((c) => c.classList.add('is-win'));
        api.playPackRewardFx(rewardTier, cabinet);
        if (raceTickerOnly) {
          api.onRaceHighlight?.({ kind: 'slot', detail: reels[0]?.label || '大奖', tier: rewardTier === 4 ? 'UR' : 'SSR' });
        }
        if (rewardTier >= 3) showToast(`🐯 时空🐯机大奖！${detail}`, 'foil');
        else showToast(`🐯 时空🐯机中奖！${detail}`);
      } else {
        showToast('🐯 时空🐯机未连成三连，再来一局！');
      }
      if (activeModal === 'slot' && dialog.open) renderSlotPanel();
    }, stopDurations[2] + 180);
  }

  function rollSlotDice(bet) {
    const cyber = ensureCyber();
    if (slotRolling) return;
    const stake = Math.floor(cyber.slot?.energy || 0);
    if (stake <= 0) {
      showToast('当前能量条为 0%，先去抽卡或炼丹充能吧！');
      return;
    }

    slotRolling = true;

    // 严格 41% 胜 / 59% 负，全额梭哈当前能量条：赢翻倍(×2)，输归零(0%)
    const win = Math.random() < 0.41;
    const isBigOutcome = (bet === 'big' && win) || (bet === 'small' && !win);
    const roll = isBigOutcome
      ? 4 + Math.floor(Math.random() * 3)
      : 1 + Math.floor(Math.random() * 3);

    let detail = `梭哈 ${stake}% 能量未能猜中，连胜中断、能量条已归零（0%），再接再厉！`;
    let gainedEnergy = 0;
    let winMult = 2;
    if (win) {
      cyber.slot.wins = (cyber.slot.wins || 0) + 1;
      cyber.slot.streak = (cyber.slot.streak || 0) + 1;
      const st = cyber.slot.streak;
      winMult = (st >= 6 && st % 6 === 0) ? 8 : (st % 3 === 0) ? 4 : 2;
      gainedEnergy = stake * winMult;
      cyber.slot.energy = gainedEnergy;
      const bonusNote = winMult === 8
        ? `🔥🔥 连过 ${st} 关触发终极再翻倍（×8 核爆）！`
        : winMult === 4
          ? `🔥 连过 ${st} 关触发奖励再翻倍（×4 暴击）！`
          : `当前 ${st} 连胜（×2）！`;
      detail = `${bonusNote} 全额梭哈 ${stake}% 暴涨至 ${gainedEnergy}%！`;
    } else {
      cyber.slot.losses = (cyber.slot.losses || 0) + 1;
      cyber.slot.streak = 0;
      cyber.slot.energy = 0;
    }

    api.storeSave();
    syncToolbarState();

    // 播放骰子滚动动画
    const cube = document.getElementById('slotDiceCube');
    dialogBody.querySelectorAll('[data-slot-bet]').forEach((b) => { b.disabled = true; });

    let ticks = 0;
    const animTimer = setInterval(() => {
      ticks += 1;
      if (cube) {
        cube.classList.add('rolling');
        cube.textContent = DICE_FACES[1 + (ticks % 6)];
      }
      if (activeModal === 'slot' && dialog.open) api.sfx('tick');
      if (ticks >= 10) {
        clearInterval(animTimer);
        slotRolling = false;
        lastSlotOutcome = { win, roll, bet, detail };
        if (win) {
          api.playPackRewardFx(winMult >= 4 ? 4 : 3, cube);
          showToast(`🎲 梭哈猜中（×${winMult}）！能量从 ${stake}% 暴涨至 ${gainedEnergy}%！`, 'foil');
        } else {
          showToast(`🎲 掷出 ${roll} 点（${roll >= 4 ? '大' : '小'}），梭哈 ${stake}% 能量归零`);
        }
        if (activeModal === 'slot' && dialog.open) renderSlotPanel();
      }
    }, 100);
  }

  let lbRoute = 'jie';
  let lbSubKey = null;

  function paintBreakthroughPortrait(canvas, person, t = performance.now() / 1000) {
    if (!canvas || !person) return;
    const cyber = ensureCyber();
    const key = `${person.id}:${person.age}`;
    let lb = cyber.breakthroughs?.[key] || null;
    if (canvas.dataset?.lbPreviewStyle) {
      lb = {
        route: canvas.dataset.lbPreviewStyle === 'fusion' ? 'fusion' : 'jie',
        style: canvas.dataset.lbPreviewStyle,
        subKey: canvas.dataset.lbPreviewSub || '',
      };
    }
    if (!lb) return;
    paintBreakthroughOverlay(canvas, person, lb, t, api.loadCollectedPerson, api.renderBasePortrait);
  }

  function renderAffixChipsHtml(affixIds = []) {
    return affixIds.map((id) => getAffixById(id)).filter(Boolean).map((af) => `
      <div class="lb-affix-pill ${af.rarity}">
        <b>[${api.safe(af.name)}]</b>
        <small>${api.safe(af.desc)}</small>
      </div>
    `).join('');
  }

  function openLimitBreakModal(selectedKey = null) {
    const cyber = ensureCyber();
    const stones = cyber.bag?.limitStones || 0;
    const entries = getUrShatterEntries();

    if (!entries.length) {
      activeModal = 'limitbreak';
      dialog.classList.add('cyber-wide-dialog');
      api.openDialog('🌌 UR 碎闪 · 界限突破 2.0', `
        <div class="cyber-panel">
          <div class="cyber-id-bar"><span>持有界限突破石</span><b>${stones} 颗</b></div>
          <p style="font-size:13px;color:var(--arc-ink-2);line-height:1.6;">
            界限突破石<b>仅限 UR 碎闪卡</b>使用，但你当前尚未拥有 UR 碎闪卡。<br>
            可以先在背包使用「💎 定向铸造碎闪资格」将一张 UR 卡铸造为 UR 碎闪，再来这里开启界觉醒洗练或双卡融合！
          </p>
        </div>
      `);
      return;
    }

    if (!selectedKey) {
      pendingLbRoll = null;
      lbSubKey = null;
      const listHtml = entries.map(({ block, person }) => {
        const existing = cyber.breakthroughs?.[block.cardKey];
        const title = existing?.displayName || existing?.formName || api.nameOf(person);
        return `<button type="button" class="furnace-pick" data-lb-pick-card="${api.safe(block.cardKey)}">
          <span>💎 ${api.safe(title)}</span>
          <em>${existing ? `${existing.route === 'fusion' ? '🧬 融合' : '⚔️ 界'} ×${existing.mult}` : '可突破'}</em>
        </button>`;
      }).join('');

      activeModal = 'limitbreak';
      dialog.classList.add('cyber-wide-dialog');
      api.openDialog('🌌 UR 碎闪 · 选择界限突破对象', `
        <div class="cyber-panel">
          <div class="cyber-id-bar"><span>持有界限突破石</span><b>${stones} 颗</b></div>
          <div style="font-size:12.5px;color:var(--arc-ink-2);">请选择一张 <b>UR 碎闪卡</b>，进入双路线界限突破（<b>⚔️ 界·觉醒肉鸽洗练</b> / <b>🧬 双卡合体融合突破</b>）：</div>
          <div class="milestone-forge-list">${listHtml}</div>
        </div>
      `);
      return;
    }

    const entry = entries.find((e) => e.block.cardKey === selectedKey);
    if (!entry) return openLimitBreakModal(null);

    const rawPerson = api.loadCollectedPerson(selectedKey);
    const existing = cyber.breakthroughs?.[selectedKey] || null;
    const baseName = api.nameOf(rawPerson);

    const routeTabs = `
      <div class="slot-mode-tabs">
        <button type="button" class="slot-mode-tab${lbRoute === 'jie' ? ' active' : ''}" data-lb-route="jie" data-lb-card-key="${api.safe(selectedKey)}">⚔️ 路线一：界·觉醒词条洗练</button>
        <button type="button" class="slot-mode-tab${lbRoute === 'fusion' ? ' active' : ''}" data-lb-route="fusion" data-lb-card-key="${api.safe(selectedKey)}">🧬 路线二：双卡合体融合突破</button>
      </div>
    `;

    let bodyHtml = '';
    if (lbRoute === 'jie') {
      const pendingNew = pendingLbRoll?.cardKey === selectedKey ? pendingLbRoll.candidate : null;
      if (pendingNew && existing) {
        // 越洗越上头：保留旧形态 vs 覆盖新形态左右对比！
        bodyHtml = `
          <div class="lb-compare-grid">
            <div class="lb-choice-card">
              <div class="lb-choice-title">📜 当前旧形态 · ${api.safe(existing.displayName || existing.formName)}</div>
              <div class="lb-choice-desc">面板倍率：<b>×${Number(existing.mult).toFixed(1)}</b></div>
              <div class="lb-affix-list">${renderAffixChipsHtml(existing.affixIds || []) || '<small>无词条</small>'}</div>
              <button type="button" class="arc-btn" data-lb-keep-old="${api.safe(selectedKey)}">保留旧形态</button>
            </div>
            <div class="lb-choice-card is-new-roll">
              <canvas width="84" height="44" data-lb-preview-key="${api.safe(selectedKey)}" data-lb-preview-style="${pendingNew.style}"></canvas>
              <div class="lb-choice-title">✨ 新洗出形态 · ${api.safe(pendingNew.displayName)}</div>
              <div class="lb-choice-desc">${pendingNew.badge} · 面板倍率：<b>×${Number(pendingNew.mult).toFixed(1)}</b></div>
              <div class="lb-affix-list">${renderAffixChipsHtml(pendingNew.affixIds)}</div>
              <button type="button" class="arc-btn seal" data-lb-apply-new="${api.safe(selectedKey)}">覆盖为新形态！</button>
            </div>
          </div>
        `;
      } else {
        bodyHtml = `
          <div class="cyber-status-card" style="font-size:12px;">
            <div><b>⚔️ 界·觉醒 + 🎲 肉鸽词条洗练</b>：将卡片进化为 <b>界·${api.safe(baseName)}</b>，随机突破 <b>1.0x~5.0x</b> 面板，并从 <b>36 条动漫/历史/热梗词条</b> 中随机 Roll 出 3 条不重复词条（含 <b>1% 终极跨次元变异</b>：立绘戴上猫耳/龙角！）。</div>
            <div><b>生效条件</b>：所有词条仅在卡片放入「<b>👑 殿堂展柜</b>」时全局生效；重复洗练可自由选择「保留旧形态」或「覆盖新形态」！</div>
          </div>
          ${existing ? `
            <div class="lb-current-box">
              <div class="lb-choice-title">当前已生效：${api.safe(existing.displayName || existing.formName)}（×${Number(existing.mult).toFixed(1)}）</div>
              <div class="lb-affix-list">${renderAffixChipsHtml(existing.affixIds || []) || '<small>暂无词条，洗练一次即可获得 3 条热梗词条！</small>'}</div>
            </div>` : ''}
          <div class="furnace-actions">
            <button type="button" class="arc-btn seal" data-lb-roll-jie="${api.safe(selectedKey)}" ${stones > 0 ? '' : 'disabled'}>
              ${stones > 0 ? `🎲 消耗 1 颗突破石 · ${existing ? '界觉醒洗练（可对比保留）' : `觉醒为 界·${api.safe(baseName)}`}` : '界限突破石不足（时空🐯机赢取）'}
            </button>
          </div>
        `;
      }
    } else {
      // 路线二：双卡合体·奥米加兽式融合突破
      const save = api.getSave();
      const subCandidates = save.keys
        .filter((k) => k !== selectedKey)
        .map((k) => ({ key: k, person: api.loadCollectedPerson(k) }))
        .filter((x) => x.person)
        .sort((a, b) => b.person.tier - a.person.tier || b.person.score - a.person.score);

      const pickedSub = lbSubKey ? subCandidates.find((c) => c.key === lbSubKey) : subCandidates[0];
      if (pickedSub) lbSubKey = pickedSub.key;

      let previewHtml = '<p style="font-size:12.5px;color:var(--arc-ink-2);">图鉴中至少需要 2 张卡才能进行双卡融合！</p>';
      if (pickedSub) {
        const previewFusion = buildFusionBreakthrough(rawPerson, pickedSub.person, pickedSub.key, api.nameOf);
        previewHtml = `
          <div class="lb-choice-card is-new-roll">
            <canvas width="84" height="44" data-lb-preview-key="${api.safe(selectedKey)}" data-lb-preview-style="fusion" data-lb-preview-sub="${api.safe(pickedSub.key)}"></canvas>
            <div class="lb-choice-title">🧬 预览融合名号：${api.safe(previewFusion.displayName)}</div>
            <div class="lb-choice-desc">
              主卡 <b>${api.safe(baseName)}</b> × 副卡 <b>${api.safe(api.nameOf(pickedSub.person))}</b>（副卡不会被销毁）<br>
              六维取双卡之和 × <b>1.2~3.5 倍</b>，自动拼接像素融合立绘与愿望，并附带 2 条殿堂热梗词条！
            </div>
            <button type="button" class="arc-btn seal" data-lb-exec-fusion="${api.safe(selectedKey)}" data-lb-sub-key="${api.safe(pickedSub.key)}" ${stones > 0 ? '' : 'disabled'}>
              ${stones > 0 ? '🧬 消耗 1 颗突破石 · 立即融合突破！' : '界限突破石不足'}
            </button>
          </div>
          <div style="font-size:12px;color:var(--arc-ink-2);margin-top:4px;">选择要融合的副卡（已按稀有度与评分排序）：</div>
          <div class="milestone-forge-list">${subCandidates.slice(0, 48).map((c) => `
            <button type="button" class="furnace-pick${c.key === pickedSub.key ? ' is-picked' : ''}" data-lb-pick-sub="${api.safe(c.key)}" data-lb-card-key="${api.safe(selectedKey)}">
              <span>${api.safe(api.nameOf(c.person))}</span>
              <em>${TIER_NAMES[c.person.tier]} · ${c.person.score}</em>
            </button>`).join('')}</div>
        `;
      }
      bodyHtml = previewHtml;
    }

    activeModal = 'limitbreak';
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog(`🌌 界限突破 2.0 · ${baseName}`, `
      <div class="cyber-panel">
        <div class="cyber-id-bar">
          <span>目标 UR 碎闪：<b>${api.safe(existing?.displayName || baseName)}</b></span>
          <span>持有突破石 <b>${stones}</b> 颗</span>
        </div>
        ${routeTabs}
        ${bodyHtml}
        <div class="furnace-actions">
          <button type="button" class="arc-btn" data-lb-back>← 重新选择 UR 碎闪卡</button>
        </div>
      </div>
    `);

    dialogBody.querySelectorAll('canvas[data-lb-preview-key]').forEach((c) => {
      api.portrait(c, rawPerson);
      paintBreakthroughPortrait(c, rawPerson, performance.now() / 1000);
    });
  }

  function rollJieForCard(cardKey) {
    const cyber = ensureCyber();
    if ((cyber.bag?.limitStones || 0) <= 0) {
      showToast('界限突破石不足！快去「🐯 时空🐯机」拉杆赢取。');
      return;
    }
    const person = api.loadCollectedPerson(cardKey);
    if (!person || person.tier !== 4 || cyber.foils[cardKey] !== 'shatter') {
      showToast('界限突破石仅限 UR 碎闪卡使用！');
      return;
    }
    cyber.bag.limitStones = Math.max(0, cyber.bag.limitStones - 1);
    const candidate = rollJieAwakening(person, api.nameOf);
    const existing = cyber.breakthroughs?.[cardKey];
    if (!existing) {
      if (!cyber.breakthroughs) cyber.breakthroughs = {};
      cyber.breakthroughs[cardKey] = candidate;
      api.storeSave();
      api.refreshViews();
      syncToolbarState();
      api.playPackRewardFx(4);
      if (raceTickerOnly) {
        api.onRaceHighlight?.({ kind: 'lb', cardName: candidate.displayName, detail: `×${candidate.mult.toFixed(1)}` });
      }
      showToast(`⚔️ 界·觉醒成功！「${candidate.displayName}」×${candidate.mult.toFixed(1)}，放入殿堂展柜即可生效 3 条词条！`, 'foil');
      dialog.close();
      const updated = api.loadCollectedPerson(cardKey);
      if (updated) api.revealNewCard(updated);
      return;
    }
    // 已有形态：持久化扣石，展示新旧对比让玩家决定保留或覆盖
    pendingLbRoll = { cardKey, candidate };
    api.storeSave();
    syncToolbarState();
    api.sfx('ur');
    openLimitBreakModal(cardKey);
  }

  function applyPendingLb(cardKey, useNew) {
    const cyber = ensureCyber();
    if (useNew && pendingLbRoll?.cardKey === cardKey && pendingLbRoll.candidate) {
      if (!cyber.breakthroughs) cyber.breakthroughs = {};
      cyber.breakthroughs[cardKey] = pendingLbRoll.candidate;
      api.storeSave();
      api.refreshViews();
      syncToolbarState();
      api.playPackRewardFx(4);
      const chosen = pendingLbRoll.candidate;
      pendingLbRoll = null;
      showToast(`✨ 已覆盖为新形态「${chosen.displayName}」×${chosen.mult.toFixed(1)}！`, 'foil');
      dialog.close();
      const updated = api.loadCollectedPerson(cardKey);
      if (updated) api.revealNewCard(updated);
      return;
    }
    pendingLbRoll = null;
    showToast('📜 已保留原有的界限突破形态！');
    openLimitBreakModal(cardKey);
  }

  function executeFusionBreakthrough(cardKey, subKey) {
    const cyber = ensureCyber();
    if ((cyber.bag?.limitStones || 0) <= 0) {
      showToast('界限突破石不足！快去「🐯 时空🐯机」拉杆赢取。');
      return;
    }
    const mainPerson = api.loadCollectedPerson(cardKey);
    const subPerson = api.loadCollectedPerson(subKey);
    if (!mainPerson || mainPerson.tier !== 4 || cyber.foils[cardKey] !== 'shatter' || !subPerson) {
      showToast('请选择有效的 UR 碎闪主卡与副卡！');
      return;
    }
    cyber.bag.limitStones = Math.max(0, cyber.bag.limitStones - 1);
    const fused = buildFusionBreakthrough(mainPerson, subPerson, subKey, api.nameOf);
    if (!cyber.breakthroughs) cyber.breakthroughs = {};
    cyber.breakthroughs[cardKey] = fused;
    pendingLbRoll = null;
    api.storeSave();
    api.refreshViews();
    syncToolbarState();
    api.playPackRewardFx(4);
    if (raceTickerOnly) {
      api.onRaceHighlight?.({ kind: 'lb', cardName: fused.displayName, detail: `×${fused.mult.toFixed(1)}` });
    }
    showToast(`🧬 双卡融合突破成功！诞生镇馆神卡「${fused.displayName}」！`, 'foil');
    dialog.close();
    const updated = api.loadCollectedPerson(cardKey);
    if (updated) api.revealNewCard(updated);
  }

  // 后台定时巡检：每 2 秒同步体力/自动领包/欧皇弹幕轮换/三小只乱入调度
  syncToolbarState();
  renderTicker();
  runAutoClaimCheck();
  ensurePetSchedule();
  statusTicker = setInterval(() => {
    runAutoClaimCheck();
    syncToolbarState();
    checkPetSchedule();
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
    if (activeModal === 'slot' && dialog.open) {
      const feverEl = document.getElementById('slotFeverBanner');
      if (feverEl) {
        const leftMs = Math.max(0, (ensureCyber().slot?.feverUntil || 0) - now);
        if (leftMs > 0) {
          feverEl.innerHTML = `🔥 欧气狂热时间生效中！全渠道特效/碎闪爆率 <b>×2</b> · 剩余 <b>${padClock(leftMs / 1000)}</b>`;
        } else {
          renderSlotPanel();
        }
      }
    }
  }, 2000);

  // 点击任意卡面上的编号翻转槽、区块链防伪编号或展柜按钮
  document.addEventListener('click', (event) => {
    const flipBtn = event.target.closest('[data-serial-flip]');
    if (flipBtn) {
      event.stopPropagation();
      flipBtn.classList.toggle('is-flipped');
      api.sfx('tick');
      return;
    }
    const chainBtn = event.target.closest('[data-chain-inspect]');
    if (chainBtn) {
      event.stopPropagation();
      api.sfx('nav');
      showChainCertificate(chainBtn.dataset.chainInspect);
      return;
    }
    const expBtn = event.target.closest('[data-showcase-export]');
    if (expBtn) {
      event.stopPropagation();
      api.sfx('claim');
      exportUrCertificatePng(expBtn.dataset.showcaseExport);
      return;
    }
    if (event.target.closest('[data-showcase-toggle]')) {
      showcaseExpanded = !showcaseExpanded;
      api.sfx('tick');
      refreshShowcaseView();
      return;
    }
    if (event.target.closest('[data-showcase-claim-all]')) {
      claimAllUrDailyBoxes();
      refreshShowcaseView();
      return;
    }
    const clearSlotOnDoc = event.target.closest('[data-showcase-clear-slot]');
    if (clearSlotOnDoc && !clearSlotOnDoc.closest('#dialogBody')) {
      event.stopPropagation();
      const slotIdx = Math.max(0, Math.min(4, Number(clearSlotOnDoc.dataset.showcaseClearSlot) || 0));
      const cyber = ensureCyber();
      const slots = ensureShowcaseSlots();
      slots[slotIdx] = null;
      cyber.showcaseSlotsInit = true;
      api.storeSave();
      api.sfx('tick');
      refreshShowcaseView();
      return;
    }
    const pickSlotBtn = event.target.closest('[data-showcase-pick-slot]');
    if (pickSlotBtn) {
      event.stopPropagation();
      api.sfx('nav');
      openShowcaseSlotPicker(Number(pickSlotBtn.dataset.showcasePickSlot) || 0);
      return;
    }
    const toggleCardBtn = event.target.closest('[data-showcase-toggle-card]');
    if (toggleCardBtn) {
      event.stopPropagation();
      const key = toggleCardBtn.dataset.showcaseToggleCard;
      const cyber = ensureCyber();
      const slots = ensureShowcaseSlots();
      const existIdx = slots.indexOf(key);
      if (existIdx >= 0) {
        slots[existIdx] = null;
        showToast(`已从殿堂生效槽位 #${existIdx + 1} 移出`);
      } else {
        const emptyIdx = slots.indexOf(null);
        if (emptyIdx >= 0) {
          slots[emptyIdx] = key;
          showToast(`🏛 已放入殿堂生效槽位 #${emptyIdx + 1}！`, 'foil');
        } else {
          showToast('前 5 个生效槽位已满！请先点击上方任意槽位进行替换。');
          return;
        }
      }
      cyber.showcaseSlotsInit = true;
      api.storeSave();
      api.sfx('tick');
      refreshShowcaseView();
      return;
    }
    const openLbBtn = event.target.closest('[data-showcase-open-lb]');
    if (openLbBtn) {
      event.stopPropagation();
      api.sfx('nav');
      lbRoute = 'jie';
      lbSubKey = null;
      pendingLbRoll = null;
      openLimitBreakModal(openLbBtn.dataset.showcaseOpenLb);
      return;
    }
  });

  return {
    syncToolbarState,
    runAutoClaimCheck,
    announceLuckyPull,
    mintShatterForCard,
    rollFoilForPack,
    rollNaturalShatter,
    grantTrophyReward,
    syncCollectionMilestones,
    openMilestoneForgeModal,
    openFurnacePanel: renderFurnacePanel,
    spawnPetIntrusion,
    renderUrShowcase,
    openShowcasePanel,
    renderBagPanel,
    renderSlotPanel,
    addSlotEnergy,
    paintBreakthroughPortrait,
    openLimitBreakModal,
    getShowcaseBuffs,
    triggerShowcaseCurses,
    setRaceTickerMode,
    pushLiveTickerEvent,
    showChainCertificate,
    dispose: () => clearInterval(statusTicker),
  };
}
