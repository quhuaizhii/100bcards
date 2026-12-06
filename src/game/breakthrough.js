/**
 * UR 碎闪 · 界限突破 2.0 核心模块
 * - 路线一：⚔️ 界·觉醒 + 🎲 肉鸽词条洗练（36 条动漫/历史/热梗词条 + 1% 跨次元猫耳/龙角变异，支持保留旧形态/覆盖新形态）
 * - 路线二：🧬 双卡合体·奥米加兽式融合突破（自动按「【意象A意象B】主卡·副卡武装」拼接称号、愿望、面板与双卡像素融合立绘）
 * - 殿堂展柜生效引擎：所有词条仅在 UR 碎闪放入「👑 殿堂展柜」时生效，并实时聚合至虎机、炼丹、斗兽、乱入、竞技榜
 */

export const BREAKTHROUGH_AFFIXES = [
  // 核心高收益词条
  { id: 'gambler', name: '天生赌狗', rarity: 'gold', effectType: 'slot_energy_pct', value: 100, desc: '抽卡时「时空🐯机」充能 +100%（翻倍）' },
  { id: 'double_box', name: '日产双盒', rarity: 'gold', effectType: 'daily_box_plus', value: 1, desc: '该 UR 碎闪在殿堂展柜每日额外多产 1 个道具盒子' },
  { id: 'dim_crush', name: '跨时代降维', rarity: 'gold', effectType: 'arena_no_dodge', value: 1, desc: '3v3 斗兽场攻击必中，无视对面闪避' },
  { id: 'night_owl', name: '熬夜冠军', rarity: 'purple', effectType: 'arena_night_x2', value: 100, desc: '凌晨 00:00~05:00 斗兽场全队战力 +100%' },
  { id: 'show_off', name: '显眼包', rarity: 'purple', effectType: 'pet_extra_pack', value: 1, desc: '三小只乱入优先抱它大腿，结算多送 1 个随机卡包' },
  { id: 'domain_void', name: '领域展开·无量空处', rarity: 'gold', effectType: 'furnace_rate_pct', value: 25, desc: '炼丹炉特效爆率额外 +25%' },
  { id: 'ur_saved', name: '太好了是UR我们有救了', rarity: 'purple', effectType: 'arena_power_pct', value: 18, desc: '3v3 斗兽场全队战力 +18%' },
  { id: 'look_eyes', name: '回答我！Look in my eyes', rarity: 'purple', effectType: 'arena_power_pct', value: 20, desc: '气势震慑全场，斗兽场全队战力 +20%' },
  { id: 'hajimi_bean', name: '哈基米南北绿豆', rarity: 'purple', effectType: 'slot_energy_pct', value: 50, desc: '抽卡时「时空🐯机」充能 +50%' },
  { id: 'greek_god', name: '古希腊掌管抽卡的神', rarity: 'gold', effectType: 'natural_shatter_pct', value: 50, desc: '开包自然碎闪变异率额外 +50%' },
  { id: 'vme50', name: '疯狂星期四', rarity: 'fun', effectType: 'arena_power_pct', value: 14, desc: '周四自动 V 我 50 战意，斗兽场全队战力 +14%' },
  { id: 'adv_me', name: '优势在我', rarity: 'fun', effectType: 'arena_power_pct', value: 15, desc: '不管顺风逆风嘴先硬，斗兽场全队战力 +15%' },
  { id: 'far_ahead', name: '遥遥领先', rarity: 'purple', effectType: 'race_score_bonus', value: 300, desc: '竞技房与档案综合总分额外 +300' },
  { id: 'zundu', name: '尊嘟假嘟', rarity: 'fun', effectType: 'furnace_rate_pct', value: 15, desc: '炼丹炉特效爆率额外 +15%' },
  { id: 'era_changed', name: '大人时代变了', rarity: 'purple', effectType: 'arena_power_pct', value: 22, desc: '火力覆盖，斗兽场全队战力 +22%' },
  { id: 'is_reasonable', name: '这河里吗', rarity: 'fun', effectType: 'slot_energy_pct', value: 35, desc: '不太河里但充得快，时空🐯机充能 +35%' },
  { id: 'dark_boost', name: '黑化强三分', rarity: 'gold', effectType: 'arena_power_pct', value: 30, desc: '洗白弱七分黑化强三分，斗兽场全队战力 +30%' },
  { id: 'want_all', name: '我全都要', rarity: 'purple', effectType: 'pet_extra_pack', value: 1, desc: '小孩子才做选择，三小只乱入额外 +1 随机卡包' },
  { id: 'be_honest', name: '已老实求放过', rarity: 'fun', effectType: 'arena_power_pct', value: 12, desc: '以柔克刚，斗兽场全队战力 +12%' },
  { id: 'mental_ok', name: '精神状态良好', rarity: 'fun', effectType: 'furnace_rate_pct', value: 20, desc: '精神越疯出货越猛，炼丹炉特效爆率 +20%' },
  { id: 'cyber_woodfish', name: '电子木鱼+1', rarity: 'fun', effectType: 'natural_shatter_pct', value: 30, desc: '功德无量，开包自然碎闪率额外 +30%' },
  { id: 'true_fragrant', name: '真香定律', rarity: 'fun', effectType: 'slot_energy_pct', value: 45, desc: '嘴上说不抽身体很诚实，时空🐯机充能 +45%' },
  { id: 'mamba_4am', name: '曼巴精神', rarity: 'purple', effectType: 'arena_power_pct', value: 24, desc: '见过凌晨四点的档案馆，斗兽场全队战力 +24%' },
  { id: 'tui_tui', name: '退退退', rarity: 'fun', effectType: 'arena_power_pct', value: 16, desc: '魔法驱散非气，斗兽场全队战力 +16%' },
  { id: 'good_kid', name: '你小子真行', rarity: 'fun', effectType: 'race_score_bonus', value: 250, desc: '竞技房总分额外 +250' },
  { id: 'eat_spear', name: '欧吃矛', rarity: 'purple', effectType: 'natural_shatter_pct', value: 40, desc: '自带全服仇恨值，开包自然碎闪率 +40%' },
  { id: 'cyber_ascend', name: '赛博飞升', rarity: 'gold', effectType: 'race_score_bonus', value: 380, desc: '机械飞升，竞技房总分额外 +380' },
  { id: 'gold_rising', name: '含金量还在上升', rarity: 'purple', effectType: 'furnace_rate_pct', value: 20, desc: '炼丹炉特效爆率额外 +20%' },
  { id: 'juejuezi', name: '绝绝子', rarity: 'fun', effectType: 'pet_extra_pack', value: 1, desc: '三小只乱入额外 +1 随机卡包' },
  { id: 'burning_up', name: '燃起来了', rarity: 'fun', effectType: 'arena_power_pct', value: 20, desc: 'BGM 一响全队战力 +20%' },
  { id: 'fate_echo', name: '宿命回响', rarity: 'fun', effectType: 'race_score_bonus', value: 220, desc: '竞技房总分额外 +220' },
  { id: 'paramecium', name: '草履虫看了都摇头', rarity: 'fun', effectType: 'slot_energy_pct', value: 30, desc: '抽象能量注入，时空🐯机充能 +30%' },
  { id: 'thirty_years', name: '三十年河东', rarity: 'purple', effectType: 'arena_power_pct', value: 25, desc: '莫欺少年穷，斗兽场全队战力 +25%' },
  { id: 'call_this_hist', name: '你管这叫历史人物', rarity: 'fun', effectType: 'race_score_bonus', value: 280, desc: '离大谱但分高，竞技房总分额外 +280' },
];

export const MYTHIC_VARIANTS = [
  { id: 'catgirl_link', name: '猫娘化·跨次元', rarity: 'mythic', effectType: 'cosmetic_cat', value: 35, desc: '1% 终极变异！立绘戴上星光像素猫耳，斗兽战力 +35% 且虎机充能 +50%' },
  { id: 'dragon_link', name: '做题龙附体', rarity: 'mythic', effectType: 'cosmetic_dragon', value: 40, desc: '1% 终极变异！立绘长出紫金龙角星环，炼丹爆率 +40% 且竞技分 +400' },
];

export const ALL_AFFIX_MAP = new Map([...BREAKTHROUGH_AFFIXES, ...MYTHIC_VARIANTS].map((a) => [a.id, a]));

export function getAffixById(id) {
  return ALL_AFFIX_MAP.get(id) || null;
}

function pickUniqueAffixes(count = 3, allowMythic = true) {
  const picked = [];
  if (allowMythic && Math.random() < 0.01) {
    picked.push(MYTHIC_VARIANTS[Math.floor(Math.random() * MYTHIC_VARIANTS.length)]);
  }
  const pool = BREAKTHROUGH_AFFIXES.slice();
  while (picked.length < count && pool.length) {
    const idx = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

/**
 * 进化路线一：⚔️ 界·觉醒 + 🎲 肉鸽词条洗练
 */
export function rollJieAwakening(person, nameOfFn) {
  const baseName = nameOfFn(person);
  const affixes = pickUniqueAffixes(3, true);
  const hasMythic = affixes.some((a) => a.rarity === 'mythic');
  const rawMult = 1 + Math.random() * 4; // 1.0 ~ 5.0
  const mult = Number(Math.min(6.0, rawMult + (hasMythic ? 0.8 : 0)).toFixed(1));
  const variant = affixes.find((a) => a.id === 'catgirl_link')
    ? 'cat'
    : affixes.find((a) => a.id === 'dragon_link')
      ? 'dragon'
      : 'jie';

  return {
    route: 'jie',
    style: variant === 'cat' ? 'cat' : variant === 'dragon' ? 'dragon' : 'jie',
    displayName: `界·${baseName}`,
    formName: `界·${baseName}`,
    badge: hasMythic ? '🌌 界·跨次元变异' : '⚔️ 界·觉醒',
    mult,
    affixIds: affixes.map((a) => a.id),
    at: Date.now(),
  };
}

// ===== 进化路线二：🧬 双卡合体·奥米加兽式融合突破 =====
const ROLE_MOTIFS = [
  [/牛顿|爱因斯坦|物理|科学|天文|数学|图灵|居里|特斯拉/, '引力', '真理'],
  [/哲学|思想|苏格拉底|亚里士多德|孔子|老子|柏拉图/, '思辨', '圣贤'],
  [/皇帝|君主|国王|女王|法老|大汗|沙皇|天皇|秦始皇|武则天|凯撒/, '皇极', '帝皇'],
  [/将领|统帅|元帅|军事|战|拿破仑|亚历山大|关羽|岳飞/, '破军', '战神'],
  [/大圣|悟空|神话|宗教|圣|僧|先知/, '齐天', '大圣'],
  [/画家|艺术|音乐|作曲|达·芬奇|贝多芬|莫扎特|梵高/, '幻彩', '绝响'],
  [/作家|诗人|文学|李白|杜甫|莎士比亚|苏轼/, '诗剑', '文豪'],
  [/医|生物|化学|发明|工程|建筑/, '造物', '神工'],
  [/探险|航海|飞行|宇航|海盗/, '星海', '破浪'],
  [/运动|武术|拳击|足球|篮球|李小龙/, '武极', '斗圣'],
];

function extractMotif(person, nameOfFn) {
  const text = `${nameOfFn(person)} ${person.role || ''} ${person.era || ''} ${person.historical?.title || ''}`;
  for (const [re, word, armor] of ROLE_MOTIFS) {
    if (re.test(text)) return { word, armor };
  }
  const topAttr = (person.attributes || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0]?.name || '';
  if (topAttr.includes('智')) return { word: '星穹', armor: '智械' };
  if (topAttr.includes('名')) return { word: '天命', armor: '传奇' };
  if (topAttr.includes('体')) return { word: '苍穹', armor: '霸体' };
  if (topAttr.includes('运')) return { word: '鸿运', armor: '天选' };
  if (topAttr.includes('相')) return { word: '霓虹', armor: '幻影' };
  return { word: '时空', armor: '星辰' };
}

export function buildFusionBreakthrough(mainPerson, subPerson, subKey, nameOfFn) {
  const mainName = nameOfFn(mainPerson);
  const subName = nameOfFn(subPerson);
  const m1 = extractMotif(mainPerson, nameOfFn);
  const m2 = extractMotif(subPerson, nameOfFn);
  const titleWord = m1.word === m2.word ? `${m1.word}无双` : `${m1.word}${m2.word}`;
  const armorLabel = m2.armor || subPerson.role?.slice(0, 2) || '星辰';
  const displayName = `【${titleWord}】${mainName}·${armorLabel}武装`;

  const mult = Number((1.2 + Math.random() * 2.3).toFixed(1)); // 融合双卡属性之和再 ×1.2~3.5x
  const affixes = pickUniqueAffixes(2, true);
  const fusedWish = mainPerson.wish && subPerson.wish
    ? `${mainPerson.wish} × ${subPerson.wish}`
    : (mainPerson.wish || subPerson.wish || '');

  return {
    route: 'fusion',
    style: 'fusion',
    displayName,
    formName: displayName,
    badge: '🧬 双卡融合突破',
    mult,
    subKey,
    subName,
    fusedWish,
    subScore: Number(subPerson.score || 0),
    subAttrScores: (subPerson.attributes || []).map((a) => Number(a.score || 0)),
    affixIds: affixes.map((a) => a.id),
    at: Date.now(),
  };
}

/**
 * 汇总当前「已放入殿堂展柜」的 UR 碎闪卡的全部生效词条
 */
export function aggregateShowcaseAffixes(cyber, activeUrKeys) {
  const activeList = [];
  const totals = {
    slotEnergyPct: 0,
    dailyBoxMap: new Map(), // cardKey -> extra boxes per day
    furnaceRatePct: 0,
    naturalShatterPct: 0,
    arenaPowerPct: 0,
    arenaNoDodge: false,
    petExtraPack: 0,
    raceScoreBonus: 0,
  };
  const hour = new Date().getHours();
  const isNight = hour >= 0 && hour < 5;

  const breakthroughs = cyber?.breakthroughs || {};
  for (const key of activeUrKeys) {
    const lb = breakthroughs[key];
    if (!lb || !Array.isArray(lb.affixIds)) continue;
    for (const id of lb.affixIds) {
      const af = getAffixById(id);
      if (!af) continue;
      activeList.push({ cardKey: key, cardTitle: lb.displayName || lb.formName || key, affix: af });
      switch (af.effectType) {
        case 'slot_energy_pct':
          totals.slotEnergyPct += af.value;
          break;
        case 'daily_box_plus':
          totals.dailyBoxMap.set(key, (totals.dailyBoxMap.get(key) || 0) + af.value);
          break;
        case 'furnace_rate_pct':
          totals.furnaceRatePct += af.value;
          break;
        case 'natural_shatter_pct':
          totals.naturalShatterPct += af.value;
          break;
        case 'arena_no_dodge':
          totals.arenaNoDodge = true;
          break;
        case 'arena_night_x2':
          if (isNight) totals.arenaPowerPct += af.value;
          break;
        case 'arena_power_pct':
          totals.arenaPowerPct += af.value;
          break;
        case 'pet_extra_pack':
          totals.petExtraPack += af.value;
          break;
        case 'race_score_bonus':
          totals.raceScoreBonus += af.value;
          break;
        case 'cosmetic_cat':
          totals.arenaPowerPct += af.value;
          totals.slotEnergyPct += 50;
          break;
        case 'cosmetic_dragon':
          totals.furnaceRatePct += af.value;
          totals.raceScoreBonus += 400;
          break;
        default:
          break;
      }
    }
  }
  return { activeList, totals };
}

/**
 * 在 84x44 像素画布上叠加「界·觉醒 / 猫耳龙角变异 / 双卡奥米加融合」动态立绘特效
 */
const subPortraitCache = new Map();

export function paintBreakthroughOverlay(canvas, person, lb, t, loadPersonFn, renderBasePortraitFn) {
  if (!canvas || !lb) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width || 84;
  const h = canvas.height || 44;
  const style = lb.style || (lb.route === 'fusion' ? 'fusion' : 'jie');

  ctx.save();

  if (style === 'fusion') {
    // 1. 若有副卡，把副卡像素场景以星光分身叠加在右侧背景
    if (lb.subKey && loadPersonFn && renderBasePortraitFn) {
      let subCanvas = subPortraitCache.get(lb.subKey);
      if (!subCanvas) {
        const subPerson = loadPersonFn(lb.subKey);
        if (subPerson) {
          subCanvas = document.createElement('canvas');
          subCanvas.width = w;
          subCanvas.height = h;
          renderBasePortraitFn(subCanvas, subPerson);
          subPortraitCache.set(lb.subKey, subCanvas);
        }
      }
      if (subCanvas) {
        ctx.save();
        ctx.globalAlpha = 0.42 + 0.12 * Math.sin(t * 2.4);
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(subCanvas, w * 0.36, 0, w * 0.64, h, w * 0.36, 0, w * 0.64, h);
        ctx.restore();
      }
    }
    // 2. 奥米加兽式左金右蓝双色融合光翼 + 中心能量裂隙
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255, 206, 72, 0.28)');
    grad.addColorStop(0.48, 'rgba(255, 255, 255, 0.36)');
    grad.addColorStop(0.52, 'rgba(92, 232, 255, 0.36)');
    grad.addColorStop(1, 'rgba(72, 148, 255, 0.28)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 能量十字光环
    ctx.strokeStyle = `rgba(255, 245, 190, ${(0.55 + 0.3 * Math.sin(t * 3.8)).toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 2);
    ctx.lineTo(w * 0.5, h - 2);
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const px = Math.floor((w * 0.5 + Math.cos(t * 2 + i) * (w * 0.38)));
      const py = Math.floor((h * 0.5 + Math.sin(t * 2.5 + i * 1.4) * (h * 0.36)));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 224, 112, 0.9)' : 'rgba(110, 238, 255, 0.9)';
      ctx.fillRect(px, py, 2, 1);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(255, 222, 120, 0.78)';
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  } else {
    // 界·觉醒：三国杀暗金星穹光幕 + 顶部金环
    const aurora = ctx.createLinearGradient(0, 0, w, h);
    const shift = 0.5 + 0.5 * Math.sin(t * 2.2);
    aurora.addColorStop(0, `rgba(255, 214, 102, ${(0.18 + shift * 0.14).toFixed(2)})`);
    aurora.addColorStop(0.5, `rgba(182, 118, 255, ${(0.12 + (1 - shift) * 0.12).toFixed(2)})`);
    aurora.addColorStop(1, 'rgba(92, 232, 255, 0.18)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = aurora;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = `rgba(255, 228, 128, ${(0.55 + 0.25 * Math.sin(t * 3)).toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.44, w * 0.27, h * 0.18, Math.sin(t * 0.7) * 0.14, 0, Math.PI * 2);
    ctx.stroke();

    // 1% 跨次元变异：猫娘像素猫耳 / 做题龙紫金龙角
    ctx.globalCompositeOperation = 'source-over';
    if (style === 'cat') {
      const bounce = Math.round(Math.sin(t * 4.5));
      ctx.fillStyle = '#ff9be2';
      // 左猫耳
      ctx.fillRect(36, 12 + bounce, 3, 3);
      ctx.fillRect(37, 10 + bounce, 2, 2);
      // 右猫耳
      ctx.fillRect(45, 12 + bounce, 3, 3);
      ctx.fillRect(45, 10 + bounce, 2, 2);
      ctx.fillStyle = '#fff0fb';
      ctx.fillRect(37, 13 + bounce, 1, 1);
      ctx.fillRect(46, 13 + bounce, 1, 1);
    } else if (style === 'dragon') {
      const glow = 0.7 + 0.3 * Math.sin(t * 4);
      ctx.fillStyle = `rgba(216, 160, 255, ${glow.toFixed(2)})`;
      // 左龙角
      ctx.fillRect(35, 13, 2, 2);
      ctx.fillRect(33, 10, 2, 3);
      ctx.fillRect(34, 8, 2, 2);
      // 右龙角
      ctx.fillRect(47, 13, 2, 2);
      ctx.fillRect(49, 10, 2, 3);
      ctx.fillRect(48, 8, 2, 2);
    }

    ctx.strokeStyle = 'rgba(255, 218, 110, 0.7)';
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  }

  ctx.restore();
}
