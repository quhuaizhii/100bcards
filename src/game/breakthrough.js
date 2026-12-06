/**
 * UR 碎闪 · 界限突破 2.0 核心模块
 * - 路线一：⚔️ 界·觉醒 + 🎲 肉鸽词条洗练（36 条动漫/历史/热梗词条 + 1% 跨次元猫耳/龙角变异，支持保留旧形态/覆盖新形态）
 * - 路线二：🧬 双卡合体·奥米加兽式融合突破（自动按「【意象A意象B】主卡·副卡武装」拼接称号、愿望、面板与双卡像素融合立绘）
 * - 殿堂展柜生效引擎：所有词条仅在 UR 碎闪放入「👑 殿堂展柜」时生效，并实时聚合至虎机、炼丹、斗兽、乱入、竞技榜
 */

// ===== 五级词条品质体系：蓝(42%) < 紫(24%) < 橙(10%) < 红(4%)（共 80% 正面递增） + 黑(20% 负面) =====
export const BREAKTHROUGH_AFFIXES = [
  // 【蓝 · 精良（基础正面，42% 权重）】
  { id: 'be_honest', name: '已老实求放过', rarity: 'blue', effectType: 'arena_power_pct', value: 12, desc: '以柔克刚，斗兽场全队战力 +12%' },
  { id: 'vme50', name: '疯狂星期四', rarity: 'blue', effectType: 'arena_power_pct', value: 14, desc: '周四自动 V 我 50 战意，斗兽场全队战力 +14%' },
  { id: 'adv_me', name: '优势在我', rarity: 'blue', effectType: 'arena_power_pct', value: 15, desc: '不管顺风逆风嘴先硬，斗兽场全队战力 +15%' },
  { id: 'tui_tui', name: '退退退', rarity: 'blue', effectType: 'arena_power_pct', value: 15, desc: '魔法驱散非气，斗兽场全队战力 +15%' },
  { id: 'zundu', name: '尊嘟假嘟', rarity: 'blue', effectType: 'furnace_rate_pct', value: 12, desc: '炼丹炉特效爆率额外 +12%' },
  { id: 'mental_ok', name: '精神状态良好', rarity: 'blue', effectType: 'furnace_rate_pct', value: 15, desc: '精神越疯出货越猛，炼丹炉特效爆率 +15%' },
  { id: 'paramecium', name: '草履虫看了都摇头', rarity: 'blue', effectType: 'slot_energy_pct', value: 25, desc: '抽象能量注入，时空🐯机充能 +25%' },
  { id: 'is_reasonable', name: '这河里吗', rarity: 'blue', effectType: 'slot_energy_pct', value: 30, desc: '不太河里但充得快，时空🐯机充能 +30%' },
  { id: 'true_fragrant', name: '真香定律', rarity: 'blue', effectType: 'slot_energy_pct', value: 35, desc: '嘴上说不抽身体很诚实，时空🐯机充能 +35%' },
  { id: 'cyber_woodfish', name: '电子木鱼+1', rarity: 'blue', effectType: 'natural_shatter_pct', value: 25, desc: '功德无量，开包自然碎闪率额外 +25%' },
  { id: 'fate_echo', name: '宿命回响', rarity: 'blue', effectType: 'race_score_bonus', value: 180, desc: '竞技房总分额外 +180' },
  { id: 'good_kid', name: '你小子真行', rarity: 'blue', effectType: 'race_score_bonus', value: 200, desc: '竞技房总分额外 +200' },
  { id: 'call_this_hist', name: '你管这叫历史人物', rarity: 'blue', effectType: 'race_score_bonus', value: 220, desc: '离大谱但分高，竞技房总分额外 +220' },
  { id: 'hsr_bat', name: '星穹·银河球棒侠', rarity: 'blue', effectType: 'arena_power_pct', value: 16, desc: '规则就是用来打破的，斗兽场战力 +16%' },
  { id: 'burning_up', name: '燃起来了', rarity: 'blue', effectType: 'arena_power_pct', value: 16, desc: 'BGM 一响全队战力 +16%' },

  // 【紫 · 史诗（中度正面，24% 权重）】
  { id: 'ur_saved', name: '太好了是UR我们有救了', rarity: 'purple', effectType: 'arena_power_pct', value: 20, desc: '3v3 斗兽场全队战力 +20%' },
  { id: 'look_eyes', name: '回答我！Look in my eyes', rarity: 'purple', effectType: 'arena_power_pct', value: 22, desc: '气势震慑全场，斗兽场全队战力 +22%' },
  { id: 'era_changed', name: '大人时代变了', rarity: 'purple', effectType: 'arena_power_pct', value: 22, desc: '火力覆盖，斗兽场全队战力 +22%' },
  { id: 'mamba_4am', name: '曼巴精神', rarity: 'purple', effectType: 'arena_power_pct', value: 24, desc: '见过凌晨四点的档案馆，斗兽场全队战力 +24%' },
  { id: 'souls_roll', name: '魂系·翻滚无敌帧', rarity: 'purple', effectType: 'arena_power_pct', value: 24, desc: '卡点翻滚躲一切，斗兽场全队战力 +24%' },
  { id: 'sekiro_hesitate', name: '只狼·犹豫就会败北', rarity: 'purple', effectType: 'arena_power_pct', value: 25, desc: '打铁弹反，斗兽场全队战力 +25%' },
  { id: 'thirty_years', name: '三十年河东', rarity: 'purple', effectType: 'arena_power_pct', value: 25, desc: '莫欺少年穷，斗兽场全队战力 +25%' },
  { id: 'hajimi_bean', name: '哈基米南北绿豆', rarity: 'purple', effectType: 'slot_energy_pct', value: 50, desc: '抽卡时「时空🐯机」充能 +50%' },
  { id: 'daogui_zwd', name: '道诡·坐忘道', rarity: 'purple', effectType: 'slot_energy_pct', value: 55, desc: '坐忘道专骗老虎机，抽卡充能 +55%' },
  { id: 'genshin_start', name: '原神启动', rarity: 'purple', effectType: 'slot_energy_pct', value: 65, desc: '提瓦特能量注入，抽卡时空🐯机充能 +65%' },
  { id: 'gold_rising', name: '含金量还在上升', rarity: 'purple', effectType: 'furnace_rate_pct', value: 22, desc: '炼丹炉特效爆率额外 +22%' },
  { id: 'eat_spear', name: '欧吃矛', rarity: 'purple', effectType: 'natural_shatter_pct', value: 45, desc: '自带全服仇恨值，开包自然碎闪率 +45%' },
  { id: 'far_ahead', name: '遥遥领先', rarity: 'purple', effectType: 'race_score_bonus', value: 300, desc: '竞技房与档案综合总分额外 +300' },
  { id: 'hs_topdeck', name: '炉石·神抽狗', rarity: 'purple', effectType: 'race_score_bonus', value: 340, desc: '右手第一张永远是神抽，竞技房总分 +340' },
  { id: 'show_off', name: '显眼包', rarity: 'purple', effectType: 'pet_extra_pack', value: 1, desc: '三小只乱入优先抱它大腿，结算多送 1 个随机卡包' },
  { id: 'want_all', name: '我全都要', rarity: 'purple', effectType: 'pet_extra_pack', value: 1, desc: '小孩子才做选择，三小只乱入额外 +1 随机卡包' },
  { id: 'juejuezi', name: '绝绝子', rarity: 'purple', effectType: 'pet_extra_pack', value: 1, desc: '三小只乱入额外 +1 随机卡包' },
  { id: 'han_runner', name: '凡人·韩跑跑', rarity: 'purple', effectType: 'pet_extra_pack', value: 1, desc: '打不过就跑顺手顺包，三小只乱入多送 1 包' },
  { id: 'night_owl', name: '熬夜冠军', rarity: 'purple', effectType: 'arena_night_x2', value: 80, desc: '凌晨 00:00~05:00 斗兽场全队战力 +80%' },

  // 【橙 · 传说（强力正面，10% 权重）】
  { id: 'dark_boost', name: '黑化强三分', rarity: 'orange', effectType: 'arena_power_pct', value: 32, desc: '洗白弱七分黑化强三分，斗兽场全队战力 +32%' },
  { id: 'dim_crush', name: '跨时代降维', rarity: 'orange', effectType: 'arena_no_dodge', value: 1, desc: '3v3 斗兽场攻击必中，无视对面闪避' },
  { id: 'bush_sisters', name: '草丛三姐妹', rarity: 'orange', effectType: 'arena_no_dodge', value: 1, desc: '蹲草必中连招，3v3 斗兽场无视对面闪避' },
  { id: 'domain_void', name: '领域展开·无量空处', rarity: 'orange', effectType: 'furnace_rate_pct', value: 30, desc: '炼丹炉特效爆率额外 +30%' },
  { id: 'black_myth', name: '黑神话·直面天命', rarity: 'orange', effectType: 'furnace_rate_pct', value: 32, desc: '既见未来为何不拜，炼丹炉特效爆率 +32%' },
  { id: 'lotm_fool', name: '诡秘·愚者注视', rarity: 'orange', effectType: 'furnace_rate_pct', value: 32, desc: '不属于这个时代的愚者，炼丹特效爆率 +32%' },
  { id: 'zhetian_dragons', name: '遮天·九龙拉棺', rarity: 'orange', effectType: 'furnace_rate_pct', value: 35, desc: '九龙拉丹炉，炼丹特效爆率 +35%' },
  { id: 'cultivate_ascend', name: '修仙·渡劫飞升', rarity: 'orange', effectType: 'slot_energy_pct', value: 90, desc: '引天雷充能，抽卡时空🐯机充能 +90%' },
  { id: 'bg3_nat20', name: '博德之门·骰子大成功', rarity: 'orange', effectType: 'natural_shatter_pct', value: 65, desc: '掷出自然 20！开包自然碎闪率 +65%' },
  { id: 'my_fate_mine', name: '我命由我不由天', rarity: 'orange', effectType: 'natural_shatter_pct', value: 70, desc: '逆天改命，开包自然碎闪变异率 +70%' },
  { id: 'cyber_ascend', name: '赛博飞升', rarity: 'orange', effectType: 'race_score_bonus', value: 450, desc: '机械飞升，竞技房总分额外 +450' },
  { id: 'double_box', name: '日产双盒', rarity: 'orange', effectType: 'daily_box_plus', value: 1, desc: '该 UR 碎闪在殿堂展柜每日额外多产 1 个道具盒子' },
  { id: 'mc_fortune3', name: 'MC·附魔时运III', rarity: 'orange', effectType: 'daily_box_plus', value: 1, desc: '时运拉满，该 UR 碎闪每天多产 1 个道具盒子' },
  { id: 'dafeng_music', name: '大奉·勾栏听曲', rarity: 'orange', effectType: 'daily_box_plus', value: 1, desc: '白嫖摸鱼也能爆盒，该卡每日多产 1 个道具盒' },

  // 【红 · 神话（顶级逆天正面，4% 权重）】
  { id: 'gambler', name: '天生赌狗', rarity: 'red', effectType: 'slot_energy_pct', value: 150, desc: '神话词条！抽卡时「时空🐯机」充能 +150%（2.5 倍充能）' },
  { id: 'one_slash_999', name: '一刀999', rarity: 'red', effectType: 'arena_power_pct', value: 45, desc: '神话词条！是兄弟就来砍我，3v3 斗兽场全队战力 +45%' },
  { id: 'greek_god', name: '古希腊掌管抽卡的神', rarity: 'red', effectType: 'natural_shatter_pct', value: 100, desc: '神话词条！开包自然碎闪变异率 +100%（直接翻倍）' },
  { id: 'terrifying_power', name: '此子恐怖如斯', rarity: 'red', effectType: 'race_score_bonus', value: 666, desc: '神话词条！斗帝强者倒吸一口凉气，竞技房总分 +666' },
];

// 【黑 · 负面诅咒（严格 20% 权重，真实生效，增加肉鸽洗练博弈感！）】
export const CURSE_AFFIXES = [
  { id: 'curse_slip_sell', name: '手滑卖卡', rarity: 'black', isNegative: true, effectType: 'lose_card_chance', value: 0.015, desc: '【负面】每次抽卡有 1.5% 概率手滑弄丢图鉴里 1 张普通 N/R 卡（保护收藏与特效卡）' },
  { id: 'curse_africa', name: '非洲酋长认证', rarity: 'black', isNegative: true, effectType: 'natural_shatter_pct', value: -35, desc: '【负面】非气缠身，开包自然碎闪率 -35%' },
  { id: 'curse_explode', name: '炸炉体质', rarity: 'black', isNegative: true, effectType: 'furnace_rate_pct', value: -20, desc: '【负面】火候总炸，炼丹炉特效爆率 -20%' },
  { id: 'curse_leak', name: '漏电充电宝', rarity: 'black', isNegative: true, effectType: 'slot_energy_pct', value: -35, desc: '【负面】边充边漏，抽卡时空🐯机充能 -35%' },
  { id: 'curse_weak', name: '虚弱·肾虚公子', rarity: 'black', isNegative: true, effectType: 'arena_power_pct', value: -18, desc: '【负面】双腿发软，3v3 斗兽场全队战力 -18%' },
  { id: 'curse_rage', name: '红温破防', rarity: 'black', isNegative: true, effectType: 'arena_power_pct', value: -22, desc: '【负面】操作变形，3v3 斗兽场全队战力 -22%' },
  { id: 'curse_scam', name: '坐忘道骗局', rarity: 'black', isNegative: true, effectType: 'race_score_bonus', value: -250, desc: '【负面】被骗走家底，竞技房总分倒扣 -250' },
  { id: 'curse_steal_en', name: '天谴之人', rarity: 'black', isNegative: true, effectType: 'steal_energy_chance', value: 0.025, desc: '【负面】每次抽卡有 2.5% 概率遭天谴被偷走 5% 虎机能量' },
  { id: 'curse_water', name: '氪金打水漂', rarity: 'black', isNegative: true, effectType: 'furnace_rate_pct', value: -25, desc: '【负面】沉船预警，炼丹炉特效爆率 -25%' },
  { id: 'curse_pig_mate', name: '猪队友光环', rarity: 'black', isNegative: true, effectType: 'arena_power_pct', value: -15, desc: '【负面】带不动根本带不动，斗兽场全队战力 -15%' },
];

export const MYTHIC_VARIANTS = [
  { id: 'catgirl_link', name: '猫娘化·跨次元', rarity: 'red', isMythicVariant: true, effectType: 'cosmetic_cat', value: 45, desc: '1% 终极红字变异！立绘戴上星光像素猫耳，斗兽战力 +45% 且虎机充能 +80%' },
  { id: 'dragon_link', name: '做题龙附体', rarity: 'red', isMythicVariant: true, effectType: 'cosmetic_dragon', value: 50, desc: '1% 终极红字变异！立绘长出紫金龙角星环，炼丹爆率 +50% 且竞技分 +600' },
];

export const ALL_AFFIX_MAP = new Map([...BREAKTHROUGH_AFFIXES, ...CURSE_AFFIXES, ...MYTHIC_VARIANTS].map((a) => [a.id, a]));

export function getAffixById(id) {
  return ALL_AFFIX_MAP.get(id) || null;
}

const AFFIX_BY_TIER = {
  blue: BREAKTHROUGH_AFFIXES.filter((a) => a.rarity === 'blue'),
  purple: BREAKTHROUGH_AFFIXES.filter((a) => a.rarity === 'purple'),
  orange: BREAKTHROUGH_AFFIXES.filter((a) => a.rarity === 'orange'),
  red: BREAKTHROUGH_AFFIXES.filter((a) => a.rarity === 'red'),
  black: CURSE_AFFIXES.slice(),
};

function pickUniqueAffixes(count = 3, allowMythic = true) {
  const picked = [];
  const used = new Set();
  if (allowMythic && Math.random() < 0.01) {
    const mv = MYTHIC_VARIANTS[Math.floor(Math.random() * MYTHIC_VARIANTS.length)];
    picked.push(mv);
    used.add(mv.id);
  }
  while (picked.length < count) {
    // 五级严格权重：黑 20% | 蓝 42% | 紫 24% | 橙 10% | 红 4%（正面合计 80%，负面 20%）
    const r = Math.random() * 100;
    const tier = r < 20 ? 'black' : r < 62 ? 'blue' : r < 86 ? 'purple' : r < 96 ? 'orange' : 'red';
    let pool = (AFFIX_BY_TIER[tier] || AFFIX_BY_TIER.blue).filter((a) => !used.has(a.id));
    if (!pool.length) {
      pool = BREAKTHROUGH_AFFIXES.filter((a) => !used.has(a.id));
    }
    if (!pool.length) break;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    picked.push(chosen);
    used.add(chosen.id);
  }
  return picked;
}

/**
 * 进化路线一：⚔️ 界·觉醒 + 🎲 肉鸽词条洗练
 */
export function rollJieAwakening(person, nameOfFn) {
  const baseName = nameOfFn(person);
  const affixes = pickUniqueAffixes(3, true);
  const hasMythic = affixes.some((a) => a.isMythicVariant);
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
    loseCardChance: 0,
    stealEnergyChance: 0,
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
        case 'lose_card_chance':
          totals.loseCardChance += af.value;
          break;
        case 'steal_energy_chance':
          totals.stealEnergyChance += af.value;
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
