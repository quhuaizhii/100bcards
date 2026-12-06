import { createMqttClient } from './mqtt-lite.js';

/**
 * 竞技房与 4 人实时排行榜模块
 * - 通过 URL ?race=ROOMID 自动隔离出干净新存档（不影响主存档）
 * - 零后端：通过公共 MQTT over WebSocket + retain 保留消息实现毫秒级实时同步
 */

const TOPIC_PREFIX = '100bcards/race/v1';
const NICK_KEY = '100bcards_race_nick_v1';

function randomRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function loadSavedNick(fallbackId) {
  try {
    const v = localStorage.getItem(NICK_KEY)?.trim();
    if (v) return v.slice(0, 14);
  } catch { /* ignore */ }
  return fallbackId || `玩家-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function saveNick(nick) {
  try { localStorage.setItem(NICK_KEY, String(nick || '').trim().slice(0, 14)); } catch { /* ignore */ }
}

function buildRoomUrl(roomId, startPacks = 0) {
  const url = new URL(location.href);
  url.searchParams.set('race', roomId);
  const p = Math.max(0, Math.min(100, Math.floor(Number(startPacks) || 0)));
  if (p > 0) url.searchParams.set('packs', String(p));
  else url.searchParams.delete('packs');
  return url.toString();
}

function buildMainUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('race');
  url.searchParams.delete('packs');
  return url.toString();
}

export function initRaceRoom(api) {
  const roomId = api.roomId || '';
  const startPacks = Math.max(0, Math.min(100, Math.floor(Number(api.startPacks) || 0)));
  const raceBtn = document.getElementById('raceButton');
  const hud = document.getElementById('raceBoardHud');
  const dialog = document.getElementById('dialog');
  const dialogBody = document.getElementById('dialogBody');

  const players = new Map();
  let mqtt = null;
  let status = roomId ? 'connecting' : 'idle';
  let hudCollapsed = false;
  let activeInDialog = false;
  let heartbeatTimer = 0;
  let publishDebounce = 0;
  let lastLeaderId = '';

  const TAUNT_TEMPLATES = {
    ur: [
      (n, c) => `<b>${n}</b> 随手一发抽出 <b>[UR] ${c}</b>！就问在座各位酸不酸，还在抽 N 卡吃土吗？🐶`,
      (n, c) => `<b>${n}</b> 狂犬式欧皇附体，直接抱走 <b>[UR] ${c}</b>！榜尾兄弟别哭，下把一定还黑 😈`,
      (n, c) => `<b>${n}</b> 抽出 <b>[UR] ${c}</b> 并向全房发出刺耳狗叫：汪汪汪！你们手气怎么这么臭啊！`,
    ],
    ssr: [
      (n, c) => `<b>${n}</b> 轻松摸出 <b>[SSR] ${c}</b>，顺手朝后面几位递了一张擦眼泪的纸巾 🧻`,
      (n, c) => `<b>${n}</b> 喜提 <b>[SSR] ${c}</b>：“哎呀本来想随便抽抽的，怎么又出金了呀~” 🐶`,
      (n, c) => `<b>${n}</b> 抽到 <b>[SSR] ${c}</b>！友情提示：再不发力今晚宵夜就归榜尾买单咯 😏`,
    ],
    shatter: [
      (n, c) => `<b>${n}</b> 居然搞出 <b>💎 碎闪 ${c}</b>！强烈建议房内投票把这狗托踢出去！🚨`,
      (n, c) => `<b>${n}</b> 亮出 <b>💎 碎闪 ${c}</b> 骑脸炫耀：这波闪瞎你们狗眼没？✨🐶`,
    ],
    slot: [
      (n, d) => `<b>${n}</b> 在时空🐯机一发拉出 <b>「${d}」</b>！赌怪附体，建议直接查水表 🎰`,
      (n, d) => `<b>${n}</b> 拉爆时空🐯机怒揽 <b>「${d}」</b>，嘴角已经咧到后脑勺了 😈`,
    ],
    lb: [
      (n, c, d) => `<b>${n}</b> 把 <b>${c}</b> 界限突破到 <b>${d}</b> 倍面板！这还玩个锤子，直接投降吧 🌌`,
    ],
    overtake: [
      (n, s) => `<b>${n}</b> 总分暴涨至 <b>${s}</b> 反超登顶！刚才第一名怎么突然哑巴不狗叫了？😏`,
      (n, s) => `<b>${n}</b> 以 <b>${s}</b> 分一脚踹翻原榜一！快出来挨打，江山易主啦 👑🐶`,
    ],
  };

  function pickTaunt(kind, name, cardOrDetail, extra = '') {
    const list = TAUNT_TEMPLATES[kind] || TAUNT_TEMPLATES.ssr;
    const fn = list[Math.floor(Math.random() * list.length)];
    return fn(api.safe(name), api.safe(cardOrDetail || ''), api.safe(extra || ''));
  }

  function broadcastTaunt({ kind = 'ssr', cardName = '', detail = '', score = 0 }) {
    if (!roomId) return;
    const tagMap = {
      ur: 'UR 狗叫',
      ssr: '凡尔赛速报',
      shatter: '狗托警报',
      slot: '赌怪出货',
      lb: '面板碾压',
      overtake: '骑脸反超',
    };
    const payload = {
      id: `taunt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tag: tagMap[kind] || '狗叫速报',
      html: kind === 'overtake'
        ? pickTaunt('overtake', myNick(), String(score))
        : kind === 'lb'
          ? pickTaunt('lb', myNick(), cardName, detail)
          : pickTaunt(kind, myNick(), cardName || detail),
      from: myId(),
      t: Date.now(),
    };
    api.pushLiveTickerEvent?.(payload);
    mqtt?.publish(`${TOPIC_PREFIX}/${roomId}/_taunt`, payload, false);
  }

  function myId() {
    return api.getPlayerId?.() || 'ARC-LOCAL';
  }

  function myNick() {
    return loadSavedNick(myId());
  }

  function computeMyMetrics() {
    const save = api.getSave();
    const keys = save.keys || [];
    const foils = save.cyber?.foils || {};
    const breakthroughs = save.cyber?.breakthroughs || {};

    let cardScoreSum = 0;
    let urCount = 0;
    let ssrCount = 0;
    let shatterCount = 0;
    let lbCount = 0;
    let topCardName = '';
    let topCardScore = 0;

    for (const key of keys) {
      const p = api.loadCollectedPerson(key);
      if (!p) continue;
      cardScoreSum += Number(p.score || 0);
      if (p.tier === 4) urCount += 1;
      if (p.tier === 3) ssrCount += 1;
      if (foils[key] === 'shatter') shatterCount += 1;
      if (breakthroughs[key]) lbCount += 1;
      if ((p.score || 0) > topCardScore) {
        topCardScore = p.score || 0;
        topCardName = api.nameOf(p);
      }
    }

    const showcaseBonus = Number(api.getShowcaseScoreBonus?.() || 0);
    const totalScore = cardScoreSum + urCount * 300 + shatterCount * 500 + lbCount * 800 + showcaseBonus;
    return {
      id: myId(),
      name: myNick(),
      score: totalScore,
      cards: keys.length,
      ur: urCount,
      ssr: ssrCount,
      shatter: shatterCount,
      topCard: topCardName ? `${topCardName}(${topCardScore})` : '—',
      updatedAt: Date.now(),
    };
  }

  function sortedPlayers() {
    return [...players.values()].sort((a, b) => (b.score - a.score) || (b.ur - a.ur) || (b.cards - a.cards));
  }

  function statusLabel() {
    if (status === 'connected') return '实时同步';
    if (status === 'reconnecting') return '重连中…';
    if (status === 'connecting') return '连接中…';
    return '未连接';
  }

  function copyRoomLink(code, packs = startPacks) {
    const link = buildRoomUrl(code, packs);
    const packTip = packs > 0 ? `，开局每人送 ${packs} 随机包` : '';
    const done = () => api.showToast?.(`🔗 已复制竞技房链接（房号 ${code}${packTip}），发给好友一起开新档冲榜！`, 'foil');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(() => {
        window.prompt('复制以下竞技房分享链接：', link);
      });
    } else {
      window.prompt('复制以下竞技房分享链接：', link);
    }
  }

  function renderHud() {
    if (!hud) return;
    if (!roomId) {
      hud.hidden = true;
      return;
    }
    hud.hidden = false;
    const list = sortedPlayers();
    const me = myId();
    const medals = ['🥇', '🥈', '🥉'];
    const myRank = Math.max(1, list.findIndex((p) => p.id === me) + 1);

    const rowsHtml = list.slice(0, 6).map((p, idx) => `
      <div class="race-hud-row${p.id === me ? ' is-me' : ''}">
        <span class="race-rank">${medals[idx] || `#${idx + 1}`}</span>
        <span class="race-name">${api.safe(p.name)}${p.id === me ? '<em>我</em>' : ''}</span>
        <b class="race-score">${p.score}</b>
      </div>
    `).join('');

    hud.classList.toggle('is-collapsed', hudCollapsed);
    hud.innerHTML = `
      <div class="race-hud-head">
        <button type="button" class="race-hud-toggle" data-race-hud-toggle title="展开/收起实时排行榜">
          <i class="race-dot ${status}"></i>
          <span>🏆 房 #${api.safe(roomId)}</span>
          ${hudCollapsed ? `<b>#${myRank} · ${players.get(me)?.score || 0}分</b>` : `<small>${list.length}人</small>`}
        </button>
        <div class="race-hud-ops">
          <button type="button" class="race-mini-btn" data-race-copy="${api.safe(roomId)}" title="复制邀请链接">邀请</button>
          <button type="button" class="race-mini-btn" data-race-open-modal title="打开完整榜单">详情</button>
        </div>
      </div>
      ${hudCollapsed ? '' : `<div class="race-hud-list">${rowsHtml || '<div class="race-hud-empty">等待玩家得分…</div>'}</div>`}
    `;
  }

  function renderRaceDialog() {
    activeInDialog = true;
    const list = sortedPlayers();
    const me = myId();
    const nick = myNick();
    const medals = ['🥇', '🥈', '🥉'];

    if (!roomId) {
      const previewCode = randomRoomCode();
      const html = `
        <div class="race-panel" data-race-panel="lobby">
          <div class="cyber-status-card" style="font-size:12.5px;">
            <div><b>🏁 4 人好友竞技冲榜模式</b>：创建一个专属房间链接发给朋友，所有人点开后自动进入<b>独立新存档</b>（绝不影响各自原主存档），抽卡/炼丹得分毫秒级实时同步！</div>
            <div><b>市场加速与计分</b>：竞技房内<b>基础免费包每 45 秒发放</b>、<b>市场货架每 2 分钟刷新</b>；总分 = 图鉴评分和 + UR <b>+300</b> + 碎闪 <b>+500</b> + 界限突破 <b>+800</b>。</div>
          </div>
          <div class="race-form-row">
            <label for="raceNickInput">我的竞技昵称</label>
            <input id="raceNickInput" class="race-input" maxlength="14" value="${api.safe(nick)}" placeholder="输入你的昵称">
          </div>
          <div class="race-lobby-card">
            <div class="race-lobby-title">🚀 创建新竞技房</div>
            <div class="race-lobby-desc">将为你生成随机房间号（例如 <code>${previewCode}</code>），并自动复制分享链接。</div>
            <div class="race-pack-setting">
              <label for="raceStartPacks">开局初始随机卡包（0~100）</label>
              <div class="race-pack-controls">
                <div class="race-pack-presets">
                  <button type="button" class="race-preset-btn" data-race-pack-preset="10">10包</button>
                  <button type="button" class="race-preset-btn active" data-race-pack-preset="20">20包</button>
                  <button type="button" class="race-preset-btn" data-race-pack-preset="30">30包</button>
                  <button type="button" class="race-preset-btn" data-race-pack-preset="50">50包</button>
                </div>
                <input id="raceStartPacks" class="race-input race-pack-num" type="number" min="0" max="100" value="20" aria-label="初始随机卡包数量">
              </div>
            </div>
            <button type="button" class="arc-btn seal" data-race-create="${previewCode}">创建并进入竞技房（复制链接）</button>
          </div>
          <div class="race-lobby-card">
            <div class="race-lobby-title">🔑 加入好友房间</div>
            <div class="race-join-row">
              <input id="raceJoinCode" class="race-input" maxlength="16" placeholder="输入房间号，如 XK928A">
              <button type="button" class="arc-btn primary" data-race-join>加入开冲</button>
            </div>
          </div>
        </div>
      `;
      dialog.classList.add('cyber-wide-dialog');
      api.openDialog('🏆 好友实时竞技房', html);
      return;
    }

    const link = buildRoomUrl(roomId, startPacks);
    const boardHtml = list.length
      ? `<div class="race-board-table">${list.map((p, idx) => `
          <div class="race-board-row${p.id === me ? ' is-me' : ''}">
            <div class="race-board-rank">${medals[idx] || `#${idx + 1}`}</div>
            <div class="race-board-main">
              <div class="race-board-name"><strong>${api.safe(p.name)}</strong>${p.id === me ? '<span class="race-me-pill">我</span>' : ''}</div>
              <div class="race-board-sub">收录 ${p.cards} 张 · UR ${p.ur} · 碎闪 ${p.shatter} · 王牌 ${api.safe(p.topCard || '—')}</div>
            </div>
            <div class="race-board-score"><b>${p.score}</b><small>总分</small></div>
          </div>`).join('')}</div>`
      : '<div class="race-hud-empty">正在等待房间玩家同步数据…</div>';

    const html = `
      <div class="race-panel" data-race-panel="room">
        <div class="cyber-id-bar">
          <span><i class="race-dot ${status}"></i> 竞技房 <b>#${api.safe(roomId)}</b>（${statusLabel()}）</span>
          <span>当前 <b>${list.length}</b> 人在线/上榜</span>
        </div>
        <div class="race-share-box">
          <code>${api.safe(link)}</code>
          <button type="button" class="arc-btn primary" data-race-copy="${api.safe(roomId)}">复制邀请链接</button>
        </div>
        <div class="race-form-row inline">
          <input id="raceNickInput" class="race-input" maxlength="14" value="${api.safe(nick)}" placeholder="修改昵称">
          <button type="button" class="arc-btn" data-race-save-nick>改名并同步</button>
        </div>
        ${boardHtml}
        <div class="cyber-status-card" style="font-size:11.5px;">
          <div><b>当前为独立新存档</b>（房 <code>#${api.safe(roomId)}</code>${startPacks > 0 ? ` · 开局初始随机包 <b>${startPacks}</b> 个` : ''}），退出后立即无损回到你原来的主存档。</div>
          <div><b>竞技市场加速</b>：基础免费包每 <b>45 秒</b> 发放 · 市场货架每 <b>2 分钟</b> 刷新 · 总分 = 图鉴评分和 + UR×300 + 碎闪×500 + 界限突破×800。</div>
        </div>
        <div class="furnace-actions">
          <button type="button" class="arc-btn" data-race-refresh>🔄 立即同步我的分数</button>
          <button type="button" class="arc-btn" data-race-leave>🚪 退出竞技房（回原主存档）</button>
        </div>
      </div>
    `;
    dialog.classList.add('cyber-wide-dialog');
    api.openDialog(`🏆 实时竞技排行榜 · #${roomId}`, html);
  }

  function publishScore(immediate = false) {
    if (!roomId) return;
    const run = () => {
      const data = computeMyMetrics();
      players.set(data.id, data);
      renderHud();
      if (activeInDialog && dialog.open) renderRaceDialog();
      mqtt?.publish(`${TOPIC_PREFIX}/${roomId}/${data.id}`, data, false);
    };
    if (immediate) {
      clearTimeout(publishDebounce);
      run();
    } else {
      clearTimeout(publishDebounce);
      publishDebounce = setTimeout(run, 380);
    }
  }

  // 事件绑定
  raceBtn?.addEventListener('click', () => {
    if (api.navigationLocked?.()) return;
    api.sfx?.('nav');
    renderRaceDialog();
  });

  hud?.addEventListener('click', (event) => {
    if (event.target.closest('[data-race-hud-toggle]')) {
      hudCollapsed = !hudCollapsed;
      api.sfx?.('tick');
      renderHud();
      return;
    }
    const copyBtn = event.target.closest('[data-race-copy]');
    if (copyBtn) {
      api.sfx?.('tick');
      copyRoomLink(copyBtn.dataset.raceCopy);
      return;
    }
    if (event.target.closest('[data-race-open-modal]')) {
      api.sfx?.('nav');
      renderRaceDialog();
    }
  });

  dialogBody?.addEventListener('click', (event) => {
    const presetBtn = event.target.closest('[data-race-pack-preset]');
    if (presetBtn) {
      const val = presetBtn.dataset.racePackPreset;
      const inp = document.getElementById('raceStartPacks');
      if (inp) inp.value = val;
      dialogBody.querySelectorAll('[data-race-pack-preset]').forEach((b) => b.classList.toggle('active', b === presetBtn));
      api.sfx?.('tick');
      return;
    }
    const createBtn = event.target.closest('[data-race-create]');
    if (createBtn) {
      const nickInput = document.getElementById('raceNickInput');
      if (nickInput?.value.trim()) saveNick(nickInput.value.trim());
      const packsInput = document.getElementById('raceStartPacks');
      const packsVal = Math.max(0, Math.min(100, Math.floor(Number(packsInput?.value || 0))));
      const code = createBtn.dataset.raceCreate || randomRoomCode();
      copyRoomLink(code, packsVal);
      setTimeout(() => { location.href = buildRoomUrl(code, packsVal); }, 320);
      return;
    }
    if (event.target.closest('[data-race-join]')) {
      const nickInput = document.getElementById('raceNickInput');
      if (nickInput?.value.trim()) saveNick(nickInput.value.trim());
      const raw = document.getElementById('raceJoinCode')?.value || '';
      const code = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
      if (code.length < 4) {
        api.showToast?.('请输入至少 4 位房间号（例如 XK928A）');
        return;
      }
      location.href = buildRoomUrl(code);
      return;
    }
    const copyBtn = event.target.closest('[data-race-copy]');
    if (copyBtn) {
      api.sfx?.('tick');
      copyRoomLink(copyBtn.dataset.raceCopy);
      return;
    }
    if (event.target.closest('[data-race-save-nick]')) {
      const nickInput = document.getElementById('raceNickInput');
      const v = nickInput?.value.trim();
      if (v) {
        saveNick(v);
        api.sfx?.('tick');
        publishScore(true);
        api.showToast?.(`✅ 已改名为「${v}」并实时同步！`);
      }
      return;
    }
    if (event.target.closest('[data-race-refresh]')) {
      api.sfx?.('tick');
      publishScore(true);
      api.showToast?.('🔄 已向房间广播你的最新战绩！');
      return;
    }
    if (event.target.closest('[data-race-leave]')) {
      location.href = buildMainUrl();
    }
  });

  dialog?.addEventListener('close', () => {
    activeInDialog = false;
  });

  // 如果当前 URL 处于竞技房中，立即建连 MQTT 并开启实时同步
  if (roomId) {
    raceBtn?.classList.add('is-race-active');
    // 竞技房开局一次性发放设定的初始随机卡包（全员同一起跑线）
    const save = api.getSave();
    if (startPacks > 0 && save?.cyber && !save.cyber.raceStarterDone) {
      save.cyber.raceStarterDone = true;
      api.grantRandomPacks?.(startPacks);
      api.storeSave?.();
      setTimeout(() => api.showToast?.(`🎁 竞技房开局福利：已发放 ${startPacks} 个初始随机卡包！`, 'foil'), 600);
    }
    api.setRaceTickerMode?.(roomId);
    const meData = computeMyMetrics();
    players.set(meData.id, meData);
    renderHud();

    mqtt = createMqttClient({
      clientId: `100b_${roomId}_${myId().slice(-6)}_${Math.random().toString(36).slice(2, 5)}`,
      onStatus(next) {
        status = next;
        renderHud();
        if (activeInDialog && dialog.open) renderRaceDialog();
        if (next === 'connected') {
          // 刚入房先发一次 _sync 握手，让房内在线好友秒回最新战绩，同时广播自己
          mqtt?.publish(`${TOPIC_PREFIX}/${roomId}/_sync`, { from: myId(), t: Date.now() }, false);
          publishScore(true);
        }
      },
      onMessage(topic, payload) {
        if (!topic.startsWith(`${TOPIC_PREFIX}/${roomId}/`)) return;
        if (topic.endsWith('/_sync')) {
          try {
            const req = JSON.parse(payload);
            if (req?.from && req.from !== myId()) {
              setTimeout(() => publishScore(true), 120 + Math.floor(Math.random() * 260));
            }
          } catch { /* ignore */ }
          return;
        }
        if (topic.endsWith('/_taunt')) {
          try {
            const ev = JSON.parse(payload);
            if (ev?.id && ev?.html) {
              api.pushLiveTickerEvent?.(ev);
            }
          } catch { /* ignore */ }
          return;
        }
        try {
          const obj = JSON.parse(payload);
          if (!obj || !obj.id || typeof obj.score !== 'number') return;
          const prevLeader = sortedPlayers()[0]?.id || '';
          players.set(String(obj.id), {
            id: String(obj.id),
            name: String(obj.name || obj.id).slice(0, 14),
            score: Math.max(0, Math.floor(obj.score)),
            cards: Math.max(0, Math.floor(obj.cards || 0)),
            ur: Math.max(0, Math.floor(obj.ur || 0)),
            ssr: Math.max(0, Math.floor(obj.ssr || 0)),
            shatter: Math.max(0, Math.floor(obj.shatter || 0)),
            topCard: String(obj.topCard || '—').slice(0, 24),
            updatedAt: Number(obj.updatedAt || Date.now()),
          });
          const nextLeader = sortedPlayers()[0];
          if (nextLeader && nextLeader.score > 0 && players.size >= 2 && nextLeader.id !== prevLeader && nextLeader.id !== lastLeaderId) {
            lastLeaderId = nextLeader.id;
            api.pushLiveTickerEvent?.({
              id: `lead-${nextLeader.id}-${nextLeader.score}`,
              tag: '骑脸反超',
              html: pickTaunt('overtake', nextLeader.name, String(nextLeader.score)),
            });
          }
          renderHud();
          if (activeInDialog && dialog.open) renderRaceDialog();
        } catch { /* ignore malformed */ }
      },
    });
    mqtt.subscribe(`${TOPIC_PREFIX}/${roomId}/+`);
    mqtt.connect();

    // 每 15 秒轻心跳同步一次，确保新进场或 Broker 重启后立刻补全榜单
    heartbeatTimer = setInterval(() => publishScore(true), 15000);
  }

  return {
    isActive: () => Boolean(roomId),
    roomId,
    publishScore,
    broadcastTaunt,
    openDialog: renderRaceDialog,
    dispose: () => {
      clearInterval(heartbeatTimer);
      mqtt?.close();
    },
  };
}
