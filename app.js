/* ═══════════════════════════════════════════════════════════════
   芯盒 · 战术棋盘模拟器  —  app.js
   依赖：cards-data.js（CHESS_DATA）、engine.js（BoardEngine）
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const E = window.BoardEngine;
  const DATA = window.CHESS_DATA;

  if (!E || !DATA) {
    document.body.innerHTML = '<div style="padding:40px;color:#fff;font-family:sans-serif">资源加载失败：缺少 cards-data.js 或 engine.js。</div>';
    return;
  }

  /* ───────────── 常量 ───────────── */
  const CARD_MAP = new Map(DATA.cards.map((c) => [c.id, c]));
  const CARD_IDS = new Set(CARD_MAP.keys());
  const CHAR_MAP = new Map(E.CHARACTERS.map((c) => [c.id, c]));
  const charOrder = (meta) => String(Math.max(1, E.CHARACTERS.findIndex((c) => c.id === meta.id) + 1)).padStart(2, '0');
  const ATTRS = ['will', 'logic', 'perception'];
  const ATTR_NAME = { will: '意志', logic: '逻辑', perception: '感知' };
  const ATTR_SHORT = { will: '意', logic: '逻', perception: '感' };
  const GARRISON_PCT = E.GARRISON_PCT;
  const GARRISON_PCT_TEXT = `${GARRISON_PCT}%`;
  const CAT = {
    1: { key: 'block', name: '格挡' },
    2: { key: 'dodge', name: '闪避' },
    3: { key: 'crit', name: '会心' },
    4: { key: 'break', name: '破招' },
  };
  const CAT_LIST = [CAT[1], CAT[2], CAT[3], CAT[4]];
  const CAT_BY_KEY = {};
  CAT_LIST.forEach((c) => { CAT_BY_KEY[c.key] = c; });
  const RARITY_COLOR = { 1: '#61D470', 2: '#59B3FF', 3: '#B173FF', 4: '#FFD83D' };
  const STORAGE_KEY = 'xinhe-tactical-board-v1';
  const MAX_UNDO = 80;

  /* ───────────── 图标 ───────────── */
  const S = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
  const ICONS = {
    star: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.4l2.9 6.2 6.8.9-4.9 4.7 1.2 6.7L12 17.6 6 20.9l1.2-6.7L2.3 9.5l6.8-.9L12 2.4z"/></svg>`,
    lock: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.8" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.2" r="1.1" fill="currentColor" stroke="none"/></svg>`,
    unlock: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.8" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7"/><path d="M12 14.2v2.2"/></svg>`,
    plus: `<svg viewBox="0 0 24 24" ${S} stroke-width="2.2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
    diamond: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.5" aria-hidden="true"><path d="M12 3.5 20.5 12 12 20.5 3.5 12 12 3.5Z"/></svg>`,
    grip: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.55"/><circle cx="15" cy="6" r="1.55"/><circle cx="9" cy="12" r="1.55"/><circle cx="15" cy="12" r="1.55"/><circle cx="9" cy="18" r="1.55"/><circle cx="15" cy="18" r="1.55"/></svg>`,
    block: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.9" aria-hidden="true"><path d="M12 3 4.8 5.9v5.6c0 4.3 3 7.6 7.2 8.9 4.2-1.3 7.2-4.6 7.2-8.9V5.9L12 3Z"/><path d="M12 8v7"/></svg>`,
    dodge: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.9" aria-hidden="true"><path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h16a3 3 0 1 1-3 3"/><path d="M3 16h8a2.5 2.5 0 1 1-2.5 2.5"/></svg>`,
    crit: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="7.2"/><circle cx="12" cy="12" r="2.3" fill="currentColor" stroke="none"/><path d="M12 2.2v3.8M12 18v3.8M2.2 12H6M18 12h3.8"/></svg>`,
    break: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.9" aria-hidden="true"><path d="M13 2.2 4.5 13.5H11L9.5 21.8 19.5 9.5H13V2.2Z"/></svg>`,
    move: `<svg viewBox="0 0 24 24" ${S} stroke-width="2" aria-hidden="true"><path d="M12 3v18M3 12h18"/><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" ${S} stroke-width="2" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.8h6V7"/><path d="m6.5 7 .8 12.2h9.4L17.5 7"/><path d="M10 11v4.8M14 11v4.8"/></svg>`,
    link: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.9" aria-hidden="true"><path d="M10 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5"/><path d="M14 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/></svg>`,
    knight: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.9" aria-hidden="true"><path d="M12 3 4.8 5.9v5.6c0 4.3 3 7.6 7.2 8.9 4.2-1.3 7.2-4.6 7.2-8.9V5.9L12 3Z"/><path d="m12 6.8 1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4L12 6.8Z" fill="currentColor" stroke="none"/></svg>`,
    intuition: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.8" aria-hidden="true"><path d="m11 3 1.6 4.5L17 9.1l-4.4 1.6L11 15.2l-1.6-4.5L5 9.1l4.4-1.6L11 3Z"/><path d="m18.5 14.8.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z"/></svg>`,
    triangle: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.9" aria-hidden="true"><path d="M12 3.4 21 19.2H3L12 3.4Z"/><path d="M12 9.2v4.6M12 15.4v2.4" stroke-linecap="round"/></svg>`,
    sword: `<svg viewBox="0 0 24 24" ${S} stroke-width="1.8" aria-hidden="true"><path d="M19.5 4.5 9.2 14.8l-2.6-.6 1.9 3.4-4.8 3 3-4.8-3.4-1.9.6 2.6L14.7 4.5h4.8Z"/></svg>`,
  };
  const TRAIT_ICON = {
    zoneLink: ICONS.link,
    zoneKnight: ICONS.knight,
    knight: ICONS.intuition,
    pozhen: ICONS.intuition,
    hefeng: ICONS.knight,
    fengmang: ICONS.star,
    sanduan: ICONS.intuition,
    sanjiao: ICONS.triangle,
    sanwei: ICONS.star,
    chuxin: ICONS.sword,
    youren: ICONS.knight,
    bailian: ICONS.sword,
  };
  const TRAIT_MODE_LABELS = E.TRAIT_MODE_LABELS || { zoneKnight: '区域骑士', hefeng: '合锋破阵', triangle: '三角进攻', village: '村好剑' };

  /* ───────────── 工具 ───────────── */
  const $ = (id) => document.getElementById(id);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const pct = (part) => (part / 6 * 100).toFixed(4) + '%';
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function toInt(v, fallback) {
    const n = parseInt(String(v).trim(), 10);
    return Number.isFinite(n) ? n : fallback;
  }
  function rarityLabel(card) { return E.RARITY_LABELS[card.rarityId] || card.rarity || ''; }
  function nextUid(prefix, draft) {
    let uid;
    do { uid = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`; }
    while (draft.chars.some((c) => c.uid === uid) || draft.insights.some((i) => i.uid === uid));
    return uid;
  }

  /* ───────────── DOM 引用 ───────────── */
  const board = $('board');
  const boardShell = $('boardShell');
  const rosterList = $('rosterList');
  const rosterCount = $('rosterCount');
  const summaryCard = $('summaryCard');
  const inspector = $('inspector');
  const cardList = $('cardList');
  const paletteCount = $('paletteCount');
  const filterRow = $('filterRow');
  const cardSearch = $('cardSearch');
  const modeBar = $('modeBar');
  const modeHint = $('modeHint');
  const unlockInput = $('unlockPointsInput');
  const btnUndo = $('btnUndo');
  const btnRedo = $('btnRedo');
  const modal = $('modal');
  const modalTitle = $('modalTitle');
  const modalBody = $('modalBody');
  const modalFoot = $('modalFoot');
  const toastWrap = $('toastWrap');
  const dragRemoveHint = $('dragRemoveHint');
  const cardHover = $('cardHover');
  const solverCard = $('solverCard');
  const solverCount = $('solverCount');
  const candidatePick = $('candidatePick');
  const candidateList = $('candidateList');
  const solverStatus = $('solverStatus');
  const solverTarget = $('solverTarget');
  const solverMinStars = $('solverMinStars');
  const solverPrioChar = $('solverPrioChar');
  const solverExclude = $('solverExclude');
  const traitSwitch = $('traitSwitch');

  /* ───────────── 状态 ───────────── */
  let state = loadState();
  let ev = null;
  let undoStack = [];
  let redoStack = [];
  let lastCoalesce = null;
  let hoverAnchor = null;
  let modalAction = null;
  let lastFocus = null;
  let dragSession = null;
  let dragScrollRaf = 0;
  let suppressNextClick = false;
  let activeHover = null;
  const DRAG_THRESHOLD_MOUSE = 5;
  const DRAG_THRESHOLD_TOUCH = 7;
  const DRAG_SCROLL_MAX = 20;

  /* ───────────── 芯盒特性（区域骑士 / 合锋破阵 / 三角进攻 / 村好剑）辅助 ───────────── */
  const TRAIT_MODES = E.TRAIT_MODES || ['zoneKnight', 'hefeng', 'triangle', 'village'];
  const normalizeMode = (mode) => (TRAIT_MODES.includes(mode) ? mode : 'zoneKnight');
  const isHefengMode = () => state.traitMode === 'hefeng';
  const isTriangleMode = () => state.traitMode === 'triangle';
  const isVillageMode = () => state.traitMode === 'village';
  const modeOf = () => normalizeMode(state.traitMode);
  function modeInitialCells() { return E.initialCellsFor(modeOf()); }
  function modeSpecialSet() { return E.specialSetFor(modeOf()); }
  function specialGlyph(mode) {
    const m = mode || modeOf();
    return m === 'triangle' ? '▲' : m === 'village' ? '⚔' : '✦';
  }
  function garrisonSourceName(mode) {
    const m = mode || modeOf();
    if (m === 'hefeng') return '锋芒毕露';
    if (m === 'village') return '百炼成钢';
    if (m === 'triangle') return '';
    return '区域联动';
  }
  function garrisonNote(dep) {
    if (!dep || !(dep.garrisonPct > 0)) return '';
    const src = garrisonSourceName();
    return src
      ? `；另因「${src}」获得驻场增伤 +${dep.garrisonPct}%，不计入三属性`
      : `；另获得驻场增伤 +${dep.garrisonPct}%，不计入三属性`;
  }
  function garrisonTitleText() {
    const m = modeOf();
    if (m === 'hefeng') return `合锋破阵 · 锋芒毕露：芯盒总星数不低于 ${E.HEFENG.burstMinStars} 时，每名角色获得驻场增伤 +${E.HEFENG.burstGarrisonPerStar}%/★、抗压 +${E.HEFENG.burstResiliencePerStar}/★。这是独立的增伤乘区，不改变意志 / 逻辑 / 感知，也不参与心得卡星级判定。`;
    if (m === 'village') return `村好剑 · 百炼成钢：芯盒内角色数量不低于 ${E.VILLAGE.bailianMinChars} 时，2号位角色首次登场后，全队驻场增伤提升 ${E.VILLAGE.bailianGarrisonPct}%。这是独立的增伤乘区，不改变意志 / 逻辑 / 感知，也不参与心得卡星级判定。`;
    if (m === 'triangle') return `当前芯盒特性为「三角进攻」，没有驻场增伤效果；全队援助增伤由「三位一体」提供（芯盒内角色数量不低于 ${E.TRIANGLE.assistMinChars} 时 +${E.TRIANGLE.assistPct}%）。`;
    return `区域联动：角色 2×2 占地覆盖特殊格时，该角色获得 ${GARRISON_PCT_TEXT}「驻场增伤」。这是独立的增伤乘区，不改变意志 / 逻辑 / 感知，也不参与心得卡星级判定；与相邻心得卡提供的「驻场伤害」百分比词条相互独立。`;
  }
  function charPanelResilience() {
    const base = ev && ev.knightAttributes ? ev.knightAttributes.resilience : 0;
    const extra = isHefengMode() && ev && ev.fengmang ? ev.fengmang.resilience : 0;
    return base + extra;
  }
  function garrisonStateText(ch) {
    const m = modeOf();
    const g = Number(ch && ch.garrisonPct ? ch.garrisonPct : 0);
    if (g > 0) {
      if (m === 'hefeng') return `锋芒毕露 · 芯盒总星 ${ev.totalStars}★ × ${E.HEFENG.burstGarrisonPerStar}%`;
      if (m === 'village') return `百炼成钢 · 全队驻场增伤 +${E.VILLAGE.bailianGarrisonPct}%`;
      return '覆盖特殊格触发 · 独立增伤，不改三属性';
    }
    if (m === 'hefeng') return `未激活 · 需芯盒总星≥${E.HEFENG.burstMinStars}★（当前 ${ev.totalStars}★）`;
    if (m === 'village') return ev.charCount < E.VILLAGE.bailianMinChars ? `未激活 · 需角色数≥${E.VILLAGE.bailianMinChars}（当前 ${ev.charCount} 名）` : '已激活 · 独立增伤，不改三属性';
    if (m === 'triangle') return '三角进攻不提供驻场增伤';
    return `未覆盖特殊格 · 覆盖后获得 +${GARRISON_PCT}%`;
  }

  const ui = {
    mode: 'select',
    selected: null,
    selectedCardId: null,
    movingInsightUid: null,
    pendingCharId: null,
    movingCharUid: null,
    filter: 'all',
    search: '',
  };

  /* ───────────── 求解器状态（独立于棋盘存档） ───────────── */
  const SOLVER_KEY = 'xinhe-solver-v1';
  const CAT_KEYS = ['block', 'dodge', 'crit', 'break']; // 与 CAT 的 key 一致
  const CHAR_ORDER = ['role1', 'role2', 'role3']; // 角色上场顺序即「位」的顺序（一号位 = 角色1）
  const MAIN_ATTR_KEYS = ['格挡值', '闪避值', '会心值', '破招值']; // 相邻心得卡结算给角色的四类主属性
  let solver = { candidates: {}, target: 'slot1', minStars: 0, prioChar: '', exclude: { role1: [], role2: [], role3: [] } };

  function loadSolver() {
    try {
      const raw = localStorage.getItem(SOLVER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const candidates = {};
        if (parsed && parsed.candidates && typeof parsed.candidates === 'object') {
          Object.keys(parsed.candidates).forEach((k) => {
            const id = Number(k);
            const n = Math.floor(Number(parsed.candidates[k]));
            if (CARD_MAP.has(id) && n > 0) candidates[id] = n;
          });
        }
        const target = parsed && parsed.target === 'total' ? 'total' : 'slot1';
        const minStars = Number.isFinite(Number(parsed && parsed.minStars)) ? Math.max(0, Math.floor(Number(parsed.minStars))) : 0;
        const prioChar = CHAR_ORDER.includes(parsed && parsed.prioChar) ? parsed.prioChar : '';
        const exclude = { role1: [], role2: [], role3: [] };
        if (parsed && parsed.exclude && typeof parsed.exclude === 'object') {
          CHAR_ORDER.forEach((cid) => {
            exclude[cid] = Array.isArray(parsed.exclude[cid])
              ? parsed.exclude[cid].filter((k) => CAT_KEYS.includes(k))
              : [];
          });
        }
        solver = { candidates, target, minStars, prioChar, exclude };
      }
    } catch (err) { /* ignore */ }
  }
  function saveSolver() {
    try { localStorage.setItem(SOLVER_KEY, JSON.stringify(solver)); } catch (e) { /* ignore */ }
  }

  /** 旧版初始存档自带默认上场的「恬豆」；加载时自动迁移为当前的空棋盘初始状态。 */
  function isLegacyDefaultState(raw) {
    if (!raw || raw.version !== 1 || !Array.isArray(raw.chars) || raw.chars.length !== 1) return false;
    const ch = raw.chars[0];
    if (!ch || ch.uid !== 'char-initial' || ch.charId !== 'tiandou' || ch.r !== 3 || ch.c !== 3) return false;
    const center = E.createInitialState().unlocked;
    const sameUnlocked = Array.isArray(raw.unlocked) && raw.unlocked.length === center.length && center.every((k) => raw.unlocked.includes(k));
    return sameUnlocked && raw.unlockPoints === 3 && (!raw.insights || raw.insights.length === 0);
  }

  function loadState() {
    try {
      const params = new URLSearchParams(location.search);
      if (params.has('reset')) {
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
        return E.createInitialState();
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isLegacyDefaultState(parsed)) {
          try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
          return E.createInitialState();
        }
        return E.normalizeState(parsed, CARD_IDS);
      }
    } catch (err) {
      console.warn('[芯盒] 读取本地存档失败，已使用初始状态。', err);
    }
    return E.createInitialState();
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* ───────────── Toast ───────────── */
  function toast(msg, type) {
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'warn' ? ' warn' : type === 'success' ? ' success' : '');
    el.innerHTML = '<i class="t-dot"></i><span></span>';
    el.querySelector('span').textContent = msg;
    toastWrap.appendChild(el);
    while (toastWrap.children.length > 3) toastWrap.firstElementChild.remove();
    const ttl = type === 'warn' ? 3400 : 2300;
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 300);
    }, ttl);
  }

  /* ───────────── 相邻角色获得：格式化 / 悬浮卡牌详情 ───────────── */
  function fmtNum(v) {
    const n = Number(v);
    return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '0';
  }
  function fmtPct(v) { return `${fmtNum(v)}%`; }
  function gainMainHtml(gain) {
    return `<div class="gain-main"><span class="gain-main-attr">${esc(gain.mainAttr)}</span><b>+${fmtNum(gain.mainValue)}</b><small>${fmtNum(gain.mainBase)} + ${gain.mainPerStar}×${gain.mainStars}★</small></div>`;
  }
  function gainAttrsHtml(gain) {
    return gain.attrs.length
      ? `<div class="gain-attrs">${gain.attrs.map((a) => `<span class="gain-attr-chip">${esc(a.name)} <b>+${fmtPct(a.percent)}</b></span>`).join('')}</div>`
      : '';
  }
  function gainTraitHtml(trait) {
    return trait
      ? `<div class="gain-trait"><span class="gain-trait-tag">特性</span><b>${esc(trait.name)}</b><span class="gain-trait-short">${esc(trait.short)}</span><small>${esc(trait.trigger)}</small></div>`
      : '<div class="gain-trait none">该卡没有特性（绿卡无特性）</div>';
  }

  function findHoverTarget(node) {
    if (!(node instanceof Element)) return null;
    const token = node.closest('#board .insight-token');
    if (token && token.dataset.uid) return { kind: 'board', id: token.dataset.uid, el: token };
    const btn = node.closest('#cardList .card-btn');
    if (btn && btn.dataset.cardId) return { kind: 'palette', id: Number(btn.dataset.cardId), el: btn };
    return null;
  }

  function hideCardHover() {
    activeHover = null;
    if (cardHover) {
      cardHover.hidden = true;
      cardHover.innerHTML = '';
    }
  }

  function positionCardHover(x, y) {
    if (!cardHover || cardHover.hidden) return;
    const pad = 12;
    const off = 18;
    const rect = cardHover.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x + off;
    let top = y + off;
    if (left + rect.width > vw - pad) left = x - off - rect.width;
    if (top + rect.height > vh - pad) top = vh - pad - rect.height;
    left = clamp(left, pad, Math.max(pad, vw - rect.width - pad));
    top = clamp(top, pad, Math.max(pad, vh - rect.height - pad));
    cardHover.style.left = `${Math.round(left)}px`;
    cardHover.style.top = `${Math.round(top)}px`;
  }

  function renderHoverFor(target) {
    if (!cardHover || dragSession) return false;
    let card = null;
    let ins = null;
    if (target.kind === 'board') {
      ins = ev.insights.find((i) => i.uid === target.id) || null;
      if (!ins) return false;
      card = CARD_MAP.get(ins.cardId);
    } else {
      card = CARD_MAP.get(target.id);
    }
    if (!card) return false;
    const cat = CAT[card.tagId];
    const rl = rarityLabel(card);
    const gain = ins ? (ins.gain || E.cardGainAt(card, ins.level, ins.stars)) : E.cardGainAt(card, 1, 0);
    if (!gain) return false;
    const level = ins ? ins.level : 1;
    let recipientHtml = '';
    if (ins) {
      const names = (ins.adjacentChars || []).map((uid) => {
        const ch = ev.effectiveChars.find((c) => c.uid === uid);
        return ch ? (ch.meta.shortName || ch.meta.name) : '';
      }).filter(Boolean);
      recipientHtml = names.length
        ? `<div class="ch-recipients ok"><span>生效角色：<b>${esc(names.join(' / '))}</b></span><em>每名相邻角色均获得上述主属性与百分比词条</em></div>`
        : '<div class="ch-recipients off">当前没有相邻角色 · 放到角色 2×2 占地上下左右紧邻的 8 格（斜对角不算）后生效</div>';
    } else {
      recipientHtml = '<div class="ch-recipients off">卡库预览（Lv.1 · 0★）· 放到角色相邻的已解锁格后生效</div>';
    }
    let starHtml = '';
    if (ins) {
      const rows = ins.breakdown.filter((b) => b.value !== 0);
      const rowsHtml = rows.length
        ? rows.map((b) => `<div class="ch-bd-row${b.kind === 'trait' ? ' trait' : ''}"><span>${esc(b.label)}</span><b>+${b.value}★</b></div>`).join('')
        : '<div class="ch-empty">当前没有触发任何加星条目（0★）。</div>';
      const totalHtml = ins.capped
        ? `<div class="ch-bd-total"><span>原始合计 ${ins.rawStars}★</span><b>${ins.stars}★</b></div><div class="ch-cap">封顶上限 ${ins.starLimit}★ · 超出 ${ins.trimmed}★ 已舍弃</div>`
        : `<div class="ch-bd-total"><span>原始合计 ${ins.rawStars}★</span><b>${ins.stars}★</b></div><div class="ch-cap">上限 ${ins.starLimit}★${ins.rawStars === ins.starLimit ? ' · 已满星' : ''}</div>`;
      starHtml = `${rowsHtml}${totalHtml}`;
    } else {
      starHtml = '<div class="ch-empty">尚未放置。拖到棋盘后，这里会实时列出每条加星来源、原始合计、上限与封顶舍弃的星级。</div>';
    }
    const headStars = ins
      ? `<span class="ch-stars${ins.capped ? ' capped' : ''}">${ins.stars}<small>/${ins.starLimit}★</small></span>`
      : `<span class="ch-stars">${card.starLimit}<small>★上限</small></span>`;
    cardHover.innerHTML = `
      <div class="ch-head">
        <span class="rarity-chip" style="--rar:${card.rarityColor}">${rl}卡</span>
        <span class="cat-chip cat-${cat.key}">${ICONS[cat.key]}${cat.name}</span>
        <span class="ch-title">${esc(card.name)}</span>
        ${headStars}
      </div>
      <div class="ch-sec ch-gain">
        <div class="ch-sec-title"><span>相邻角色获得</span><em>Lv.${level}${ins ? '' : ' · 预览'}</em></div>
        ${gainMainHtml(gain)}
        ${gainAttrsHtml(gain)}
        ${gainTraitHtml(gain.trait)}
        ${recipientHtml}
      </div>
      <div class="ch-sec">
        <div class="ch-sec-title"><span>摆放效果</span><em>${ins ? '实时结算' : '仅卡面条目随摆放变化'}</em></div>
        <div class="ch-effect cat-${cat.key}">${esc(card.text)}</div>
      </div>
      <div class="ch-sec ch-stars-sec">
        <div class="ch-sec-title"><span>星星构成</span><em>${ins ? `${ins.stars} / ${ins.starLimit}★` : '放置后结算'}</em></div>
        ${starHtml}
      </div>`;
    cardHover.hidden = false;
    return true;
  }

  function handleHoverOver(e) {
    if (e.pointerType === 'touch' || dragSession) return;
    const target = findHoverTarget(e.target);
    if (!target) { if (activeHover) hideCardHover(); return; }
    if (activeHover && activeHover.el === target.el && activeHover.kind === target.kind && activeHover.id === target.id) {
      positionCardHover(e.clientX, e.clientY);
      return;
    }
    if (renderHoverFor(target)) {
      activeHover = { ...target, x: e.clientX, y: e.clientY };
      positionCardHover(e.clientX, e.clientY);
    }
  }

  function handleHoverMove(e) {
    if (e.pointerType === 'touch' || dragSession) return;
    if (!activeHover) { handleHoverOver(e); return; }
    activeHover.x = e.clientX;
    activeHover.y = e.clientY;
    positionCardHover(e.clientX, e.clientY);
  }

  function handleHoverOut(e) {
    if (!activeHover) return;
    const target = findHoverTarget(e.target);
    if (!target || target.el !== activeHover.el) return;
    if (e.relatedTarget && activeHover.el.contains(e.relatedTarget)) return;
    hideCardHover();
  }

  /* ───────────── 撤销 / 重做 ───────────── */
  function resetInteraction() {
    ui.mode = 'select';
    ui.selected = null;
    ui.selectedCardId = null;
    ui.movingInsightUid = null;
    ui.movingCharUid = null;
    ui.pendingCharId = null;
    hoverAnchor = null;
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(state));
    state = E.normalizeState(JSON.parse(undoStack.pop()), CARD_IDS);
    lastCoalesce = null;
    resetInteraction();
    saveState();
    refreshAll();
    toast('已撤销上一步操作', 'info');
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(state));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    state = E.normalizeState(JSON.parse(redoStack.pop()), CARD_IDS);
    lastCoalesce = null;
    resetInteraction();
    saveState();
    refreshAll();
    toast('已重做', 'info');
  }

  /* ───────────── 提交状态变更 ───────────── */
  function commit(mutator, opts) {
    const before = JSON.stringify(state);
    const draft = JSON.parse(before);
    mutator(draft);
    const next = E.normalizeState(draft, CARD_IDS);
    const after = JSON.stringify(next);
    if (after === before) return false;
    undoStack.push(before);
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack = [];
    lastCoalesce = null;
    state = next;
    saveState();
    refreshAll(opts || {});
    return true;
  }

  function reconcileUi() {
    if (ui.selected) {
      if (ui.selected.kind === 'insight' && !state.insights.some((i) => i.uid === ui.selected.uid)) ui.selected = null;
      if (ui.selected.kind === 'char' && !state.chars.some((c) => c.uid === ui.selected.uid)) ui.selected = null;
    }
    if (ui.selectedCardId && !CARD_MAP.has(ui.selectedCardId)) ui.selectedCardId = null;
    if (ui.movingInsightUid && !state.insights.some((i) => i.uid === ui.movingInsightUid)) {
      ui.movingInsightUid = null;
      if (ui.mode === 'insight') ui.mode = 'select';
    }
    if (ui.movingCharUid && !state.chars.some((c) => c.uid === ui.movingCharUid)) {
      ui.movingCharUid = null;
      ui.pendingCharId = null;
      if (ui.mode === 'char') ui.mode = 'select';
    }
    if (ui.pendingCharId && !CHAR_MAP.has(ui.pendingCharId)) ui.pendingCharId = null;
    hoverAnchor = null;
  }

  function refreshAll(opts) {
    opts = opts || {};
    hideCardHover();
    reconcileUi();
    ev = E.evaluate(state, DATA);
    if (!opts.skipRoster) renderRoster();
    renderBoard();
    renderMode();
    renderSummary();
    renderInspector();
    if (!opts.skipPalette) renderCardList();
    renderUndo();
    renderUnlockPoints();
    renderTraitSwitch();
    rosterCount.textContent = `上场 ${state.chars.length} / 3`;
  }

  /* ───────────── 芯盒特性切换（顶栏） ───────────── */
  function renderTraitSwitch() {
    if (!traitSwitch) return;
    const mode = modeOf();
    traitSwitch.querySelectorAll('[data-trait-mode]').forEach((btn) => {
      const active = btn.dataset.traitMode === mode;
      btn.classList.toggle('active', active);
      btn.classList.toggle('on', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }
  function setTraitMode(mode) {
    const next = normalizeMode(mode);
    if (modeOf() === next) return;
    // 各芯盒特性的特殊格、初始解锁格与初始可解锁点数不同，切换时棋盘按新特性布局重置（保留自定义角色属性与候选区，可撤销）。
    resetInteraction();
    const base = E.createInitialState(next);
    commit((d) => {
      d.traitMode = next;
      d.unlockPoints = base.unlockPoints;
      d.unlocked = base.unlocked.slice();
      d.chars = [];
      d.insights = [];
    });
    toast(`已切换芯盒特性：${TRAIT_MODE_LABELS[next]} · 棋盘已按新布局重置`, 'success');
  }

  /* ───────────── 左栏：编队 ───────────── */
  function dominantAttr(base) {
    return ATTRS.reduce((best, a) => (base[a] > base[best] ? a : best), ATTRS[0]);
  }

  function renderRoster() {
    const deployed = new Map(ev.effectiveChars.map((c) => [c.charId, c]));
    rosterCount.textContent = `上场 ${state.chars.length} / 3`;
    rosterList.innerHTML = E.CHARACTERS.map((ch) => {
      const base = state.roster[ch.id];
      const dep = deployed.get(ch.id);
      const active = ui.mode === 'char' && ui.pendingCharId === ch.id;
      const isFull = state.chars.length >= 3;
      const role = `主属性 · ${ATTR_NAME[dominantAttr(base)]}`;
      let actions;
      if (dep) {
        actions = `<button class="mini-btn ${active ? 'primary' : ''}" type="button" data-action="move-char" data-char="${ch.id}" title="移动该角色到其他 2×2 空位">${active ? '选位中' : '移动'}</button>`
          + `<button class="mini-btn danger-ghost" type="button" data-action="remove-char" data-char="${ch.id}" title="让该角色下场">下场</button>`;
      } else {
        actions = `<button class="mini-btn primary" type="button" data-action="deploy-char" data-char="${ch.id}" ${isFull ? 'disabled' : ''} title="${isFull ? '角色已满 3 名，请先让一名角色下场' : '选择该角色上场'}">上场</button>`;
      }
      const attrs = ATTRS.map((a) => {
        const effVal = dep ? dep.attrs[a] : null;
        const up = dep && effVal !== base[a];
        const effText = dep ? (up ? `→ ${effVal}` : `= ${effVal}`) : '基础';
        const effTitle = dep ? `上场实值：${effVal}（基础 ${base[a]} + 共鸣 ${dep.resonance.amount}）${garrisonNote(dep)}` : '尚未上场，显示基础值';
        return `<div class="attr-row" data-attr="${a}">
          <span class="attr-name"><i></i>${ATTR_NAME[a]}</span>
          <div class="attr-stepper">
            <button class="attr-btn" type="button" data-action="attr-step" data-char="${ch.id}" data-attr="${a}" data-delta="-1" aria-label="减少${esc(ch.shortName)}${ATTR_NAME[a]}">−</button>
            <input class="attr-input" type="number" inputmode="numeric" min="0" max="9999" step="1" value="${base[a]}" data-attr-input data-char="${ch.id}" data-attr="${a}" aria-label="${esc(ch.name)} ${ATTR_NAME[a]}（0–9999）" title="可直接输入 0–9999">
            <button class="attr-btn" type="button" data-action="attr-step" data-char="${ch.id}" data-attr="${a}" data-delta="1" aria-label="增加${esc(ch.shortName)}${ATTR_NAME[a]}">+</button>
          </div>
          <span class="attr-eff ${up ? '' : 'base'}" title="${effTitle}">${effText}</span>
        </div>`;
      }).join('');
      return `<div class="roster-card ${dep ? 'deployed' : ''} ${active ? 'is-active' : ''}" data-char="${ch.id}" style="--char:${ch.color};--char-accent:${ch.accent}">
        <div class="roster-top">
          <div class="roster-badge" data-drag-handle title="按住拖动角色卡到棋盘" aria-hidden="true">${charOrder(ch)}</div>
          <div class="roster-id">
            <div class="roster-name"><span class="roster-name-text">${esc(ch.name)}</span><span class="roster-grip" data-drag-handle title="拖动角色卡到棋盘（手机端按住此处）">${ICONS.grip}</span></div>
            <div class="roster-role"><span class="live-dot"></span>${dep ? `已上场 · SLOT 0${dep.slot}` : role}</div>
          </div>
          <div class="roster-actions">${actions}</div>
        </div>
        <div class="attr-rows">${attrs}</div>
        ${dep ? `<div class="roster-resonance" data-resonance title="${resonanceTitle(dep)}">${resonanceParts(dep)}</div>` : ''}
      </div>`;
    }).join('');
  }

  function resonanceParts(dep) {
    const r = dep.resonance || { adjacent: 0, total: 0, amount: 0, adjacentCards: 0 };
    const parts = [
      `<span class="res-k">共鸣 <b>+${r.amount}</b></span>`,
      `<span>邻卡 ${r.adjacentCards} 张 <b>+${r.adjacent}</b></span>`,
      `<span>总星 <b>+${r.total}</b></span>`,
    ];
    if (dep.garrisonPct > 0) parts.push(`<span class="res-link">驻场增伤 +${dep.garrisonPct}%</span>`);
    if (dep.assistPct > 0) parts.push(`<span class="res-link">援助增伤 +${dep.assistPct}%</span>`);
    if (dep.counterPct > 0) parts.push(`<span class="res-link">克制对抗 +${dep.counterPct}%</span>`);
    return parts.join('<i></i>');
  }
  function resonanceTitle(dep) {
    const r = dep.resonance || { adjacent: 0, total: 0, amount: 0, adjacentCards: 0 };
    const src = garrisonSourceName();
    const garrison = dep.garrisonPct > 0
      ? (src
        ? `；另因「${src}」获得 ${dep.garrisonPct}% 驻场增伤（独立增伤，不改三属性）`
        : `；另获得 ${dep.garrisonPct}% 驻场增伤（独立增伤，不改三属性）`)
      : '';
    return `角色共鸣：每张相邻心得卡按最终星级使三项属性各 +${E.RESONANCE.perCardStar}（当前 ${r.adjacentCards} 张，+${r.adjacent}）；总星级每满 ${E.RESONANCE.totalStep} 点三项属性各 +${E.RESONANCE.perTotalStep}（当前 +${r.total}）。三属性实值 = 基础 + 邻卡共鸣 + 总星共鸣${garrison}。`;
  }

  function updateRosterEffective() {
    const deployed = new Map(ev.effectiveChars.map((c) => [c.charId, c]));
    rosterList.querySelectorAll('.roster-card').forEach((cardEl) => {
      const id = cardEl.dataset.char;
      const dep = deployed.get(id);
      cardEl.querySelectorAll('.attr-row').forEach((row) => {
        const a = row.dataset.attr;
        const base = state.roster[id][a];
        const effEl = row.querySelector('.attr-eff');
        if (!effEl) return;
        if (dep) {
          const val = dep.attrs[a];
          const up = val !== base;
          effEl.textContent = up ? `→ ${val}` : `= ${val}`;
          effEl.className = 'attr-eff' + (up ? '' : ' base');
          effEl.title = `上场实值：${val}（基础 ${base} + 共鸣 ${dep.resonance.amount}）${garrisonNote(dep)}`;
        } else {
          effEl.textContent = '基础';
          effEl.className = 'attr-eff base';
          effEl.title = '尚未上场，显示基础值';
        }
      });
      const resEl = cardEl.querySelector('.roster-resonance');
      if (resEl && dep) {
        resEl.innerHTML = resonanceParts(dep);
        resEl.title = resonanceTitle(dep);
      }
    });
  }

  function refreshLiveAttr() {
    ev = E.evaluate(state, DATA);
    updateRosterEffective();
    renderBoard();
    renderSummary();
    renderInspector();
    renderUndo();
  }

  /* 属性即时编辑（不重绘左栏 DOM，避免输入框失焦 / 点击丢失） */
  function applyAttrEdit(charId, attr, n) {
    if (!CHAR_MAP.has(charId) || !ATTRS.includes(attr)) return false;
    n = clamp(Math.round(n), 0, 9999);
    const cur = state.roster[charId][attr];
    if (n === cur) return false;
    const before = JSON.stringify(state);
    const draft = JSON.parse(before);
    draft.roster[charId][attr] = n;
    const next = E.normalizeState(draft, CARD_IDS);
    const after = JSON.stringify(next);
    if (after === before) return false;
    const now = Date.now();
    const key = charId + ':' + attr;
    const coalesce = lastCoalesce && lastCoalesce.key === key && now - lastCoalesce.time < 1400 && undoStack.length > 0;
    if (!coalesce) {
      undoStack.push(before);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
    }
    lastCoalesce = { key, time: now };
    redoStack = [];
    state = next;
    saveState();
    refreshLiveAttr();
    return true;
  }

  function finalizeAttrInput(inp) {
    if (!inp) return;
    const charId = inp.dataset.char;
    const attr = inp.dataset.attr;
    if (!CHAR_MAP.has(charId) || !ATTRS.includes(attr)) return;
    const raw = String(inp.value).trim();
    if (raw !== '' && /^-?\d+$/.test(raw)) {
      const n = clamp(Math.round(parseInt(raw, 10)), 0, 9999);
      applyAttrEdit(charId, attr, n);
    }
    inp.value = state.roster[charId][attr];
    updateRosterEffective();
  }

  function stepAttr(charId, attr, delta) {
    if (!CHAR_MAP.has(charId) || !ATTRS.includes(attr)) return;
    const cur = state.roster[charId][attr];
    const n = clamp(cur + delta, 0, 9999);
    if (n === cur) {
      toast(delta < 0 ? '属性已达下限 0' : '属性已达上限 9999', 'info');
      return;
    }
    lastCoalesce = null;
    commit((d) => { d.roster[charId][attr] = n; });
  }

  /* ───────────── 模式 ───────────── */
  function setMode(mode) {
    if (!['select', 'insight', 'char', 'remove'].includes(mode)) return;
    if (mode === 'select') {
      resetInteraction();
      refreshAll();
      return;
    }
    if (mode === 'insight') {
      ui.mode = 'insight';
      ui.movingInsightUid = null;
      ui.movingCharUid = null;
      ui.pendingCharId = null;
      ui.selected = null;
      refreshAll();
      if (!ui.selectedCardId) toast('从右侧「心得卡库」点选一张心得卡，再点击棋盘高亮格放置', 'info');
      return;
    }
    if (mode === 'char') {
      ui.mode = 'char';
      ui.movingInsightUid = null;
      ui.movingCharUid = null;
      ui.selected = null;
      if (ui.pendingCharId && state.chars.some((c) => c.charId === ui.pendingCharId)) ui.pendingCharId = null;
      if (state.chars.length >= 3) ui.pendingCharId = null;
      refreshAll();
      if (state.chars.length >= 3) toast('角色已满 3 名，请先在左侧让一名角色「下场」', 'warn');
      else if (!ui.pendingCharId) toast('在左侧「作战编队」点击尚未上场角色的「上场」，再点击棋盘 2×2 锚点格', 'info');
      return;
    }
    if (mode === 'remove') {
      ui.mode = 'remove';
      ui.movingInsightUid = null;
      ui.movingCharUid = null;
      ui.pendingCharId = null;
      ui.selected = null;
      refreshAll();
    }
  }

  function hintForMode() {
    if (ui.mode === 'select') {
      return state.unlockPoints > 0
        ? '点击 <b>粉色虚线格</b> 解锁（每格 −1）· 直接拖动角色或心得卡到棋盘即可放置/移动，点击卡片查看明细'
        : '可解锁格子数已用完 · 直接拖动角色或心得卡到棋盘放置/移动，点击卡片查看明细，或在左上调整 <b>可解锁格子数</b>';
    }
    if (ui.mode === 'insight') {
      if (ui.movingInsightUid) {
        const ins = state.insights.find((i) => i.uid === ui.movingInsightUid);
        const card = ins ? CARD_MAP.get(ins.cardId) : null;
        return `移动「<b>${esc(card ? card.name : '心得卡')}</b>」：拖动卡片到高亮空格，或点击高亮空格完成移动 · <span class="k">Esc</span> 取消`;
      }
      if (ui.selectedCardId) {
        const card = CARD_MAP.get(ui.selectedCardId);
        return `放置「<b>${esc(card ? card.name : '心得卡')}</b>」：直接拖到棋盘，或点击高亮空格，可连续放置多张 · <span class="k">Esc</span> 退出`;
      }
      return '从右侧「心得卡库」拖动心得卡到棋盘高亮空格，或点选一张后再点击高亮空格';
    }
    if (ui.mode === 'char') {
      if (ui.movingCharUid) {
        const ch = state.chars.find((c) => c.uid === ui.movingCharUid);
        const meta = ch ? CHAR_MAP.get(ch.charId) : null;
        return `移动「<b>${esc(meta ? meta.shortName : '角色')}</b>」：拖动角色到目标 2×2 空位，或点击带 2×2 标记的锚点格（角色左上角）· <span class="k">Esc</span> 取消`;
      }
      if (ui.pendingCharId) {
        const meta = CHAR_MAP.get(ui.pendingCharId);
        return `部署「<b>${esc(meta ? meta.name : '角色')}</b>」：拖动角色卡到棋盘目标 2×2 空位，或点击带 2×2 标记的锚点格（角色左上角）· <span class="k">Esc</span> 取消`;
      }
      if (state.chars.length >= 3) return '角色已满 3 名 · 在左侧让一名角色「下场」后可继续上场';
      return '在左侧「作战编队」拖动角色卡到棋盘，或点击 <b>上场</b> 后再点击带 2×2 标记的锚点格';
    }
    if (ui.mode === 'remove') return '点击棋盘上的角色或心得卡将其移除 · <span class="k">Esc</span> 返回浏览';
    return '';
  }

  function renderMode() {
    modeBar.querySelectorAll('.mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === ui.mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    modeHint.innerHTML = hintForMode();
    board.dataset.mode = ui.mode;
  }

  /* ───────────── 棋盘渲染 ───────────── */
  function renderBoard() {
    const unlockedSet = new Set(state.unlocked);
    const canUnlockSet = new Set(E.unlockableCells(state));
    const points = state.unlockPoints;
    let insightValid = new Set();
    let anchorValid = new Set();
    if (ui.mode === 'insight') insightValid = new Set(E.validInsightCells(state, ui.movingInsightUid || undefined));
    if (ui.mode === 'char' && ui.pendingCharId) anchorValid = new Set(E.validCharAnchors(state, ui.movingCharUid || undefined));

    let cellsHtml = '';
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const idx = E.keyOf(r, c);
        const special = modeSpecialSet().has(idx);
        const unlocked = unlockedSet.has(idx);
        const isUnlockable = canUnlockSet.has(idx);
        const isPlaceable = ui.mode === 'insight' ? insightValid.has(idx) : (ui.mode === 'char' ? anchorValid.has(idx) : false);
        const inspected = ui.selected && ui.selected.kind === 'cell' && ui.selected.idx === idx;
        let cls = 'cell ' + (unlocked ? 'unlocked' : 'locked');
        if (special) cls += ' special';
        if (!unlocked && isUnlockable) cls += ' unlockable' + (points <= 0 ? ' no-points' : '');
        if (inspected) cls += ' inspected';

        let icon = '';
        let label = '';
        if (isPlaceable) {
          cls += ' placeable';
          if (ui.mode === 'char') {
            cls += ' anchor-ok';
            icon = '<span class="cell-icon text">2×2</span>';
            label = '角色锚点';
          } else {
            icon = `<span class="cell-icon plus">${ICONS.plus}</span>`;
            label = '放置';
          }
        } else if (!unlocked) {
          if (isUnlockable) {
            if (points > 0) {
              icon = `<span class="cell-icon">${ICONS.unlock}</span>`;
              label = '解锁 −1';
            } else {
              icon = `<span class="cell-icon">${ICONS.lock}</span>`;
              label = '点数不足';
            }
          } else {
            icon = `<span class="cell-icon">${ICONS.lock}</span>`;
          }
        } else if (special) {
          label = '特殊';
        } else {
          icon = `<span class="cell-icon diamond">${ICONS.diamond}</span>`;
        }

        const stateText = special
          ? (unlocked ? '已解锁特殊格' : isUnlockable ? '可解锁特殊格' : '未解锁特殊格')
          : (unlocked ? '已解锁' : isUnlockable ? '可解锁' : '未解锁');
        const specialMark = special ? `<span class="special-mark" aria-hidden="true">${specialGlyph()}</span>` : '';
        cellsHtml += `<button type="button" class="${cls}" data-idx="${idx}" data-r="${r}" data-c="${c}" data-anchor="${idx}" role="gridcell" aria-label="第${r + 1}行第${c + 1}列，${stateText}${isPlaceable ? '，可放置' : ''}"><span class="cell-face"><span class="cell-coord">${r + 1}·${c + 1}</span>${specialMark}${icon}${label ? `<span class="cell-label">${label}</span>` : ''}</span></button>`;
      }
    }

    const tokenHtml = [];
    ev.effectiveChars.forEach((ch, index) => {
      const meta = ch.meta;
      const selected = ui.selected && ui.selected.kind === 'char' && ui.selected.uid === ch.uid;
      const base = state.roster[ch.charId];
      const attrHtml = ATTRS.map((a) => {
        const up = ch.attrs[a] !== base[a];
        return `<span class="${up ? 'special-up' : ''}"><i>${ATTR_SHORT[a]}</i>${ch.attrs[a]}</span>`;
      }).join('');
      const ariaFlags = [];
      if (ch.garrisonPct > 0) ariaFlags.push(`驻场增伤 +${ch.garrisonPct}%`);
      if (ch.assistPct > 0) ariaFlags.push(`援助增伤 +${ch.assistPct}%`);
      if (ch.counterPct > 0) ariaFlags.push(`克制对抗属性 +${ch.counterPct}%`);
      const aria = `角色 ${meta.name}，位置 第${ch.r + 1}行第${ch.c + 1}列至第${ch.r + 2}行第${ch.c + 2}列，${ATTRS.map((a) => ATTR_NAME[a] + ch.attrs[a]).join(' ')}${ariaFlags.length ? '，' + ariaFlags.join('，') : ''}`;
      const charBadges = [];
      if (ch.garrisonPct > 0) charBadges.push(`<span class="char-link" title="${garrisonSourceName() ? `${garrisonSourceName()} · 驻场增伤 +${ch.garrisonPct}%` : `驻场增伤 +${ch.garrisonPct}%`}">✦ 驻场增伤 +${ch.garrisonPct}%</span>`);
      if (ch.assistPct > 0) charBadges.push(`<span class="char-link assist" title="三位一体 · 全队援助增伤 +${ch.assistPct}%">▲ 援助增伤 +${ch.assistPct}%</span>`);
      if (ch.counterPct > 0) charBadges.push(`<span class="char-link counter" title="游刃有余 · 1号位对抗属性克制对手时，对抗结束后该属性值 +${ch.counterPct}%">⚔ 克制 +${ch.counterPct}%</span>`);
      tokenHtml.push(`<button type="button" class="token char-token${selected ? ' selected' : ''}" data-kind="char" data-uid="${esc(ch.uid)}" style="left:${pct(ch.c)};top:${pct(ch.r)};width:${pct(2)};height:${pct(2)};--char:${meta.color};--char-accent:${meta.accent}" aria-label="${esc(aria)}">
        <span class="token-face char-face">
          <span class="char-core" aria-hidden="true"><span class="char-core-num">${charOrder(meta)}</span><span class="char-core-role">${esc(meta.name)}</span></span>
          <span class="char-top"><span class="char-slot">SLOT 0${ch.slot}</span>${charBadges.join('')}</span>
          <span class="char-bottom"><span class="char-name">${esc(meta.shortName)}</span><span class="char-attrs">${attrHtml}</span></span>
        </span>
      </button>`);
    });

    ev.insights.forEach((ins) => {
      const card = CARD_MAP.get(ins.cardId);
      const cat = CAT[ins.tagId];
      const selected = ui.selected && ui.selected.kind === 'insight' && ui.selected.uid === ins.uid;
      const rl = rarityLabel(card);
      const aria = `心得卡 ${card.name}，${cat.name}，${rl}卡，Lv.${ins.level}，${ins.stars}星，上限${ins.starLimit}星${ins.capped ? '，已封顶' : ''}，位置 第${ins.r + 1}行第${ins.c + 1}列`;
      tokenHtml.push(`<button type="button" class="token insight-token cat-${cat.key}${selected ? ' selected' : ''}${ins.capped ? ' capped' : ''}" data-kind="insight" data-uid="${esc(ins.uid)}" style="left:${pct(ins.c)};top:${pct(ins.r)};width:${pct(1)};height:${pct(1)};--rar:${card.rarityColor}" aria-label="${esc(aria)}">
        <span class="token-face insight-face">
          <span class="ic-top"><span class="ic-cat-ico">${ICONS[cat.key]}</span><span class="ic-rarity">${rl}</span>${ins.capped ? '<span class="ic-max">MAX</span>' : ''}</span>
          <span class="ic-name">${esc(card.name)}</span>
          <span class="ic-bottom"><span class="ic-star ${ins.stars === 0 ? 'zero' : ''}">${ICONS.star}${ins.stars}</span><span class="ic-limit">/${ins.starLimit}</span></span>
        </span>
      </button>`);
    });

    board.innerHTML = cellsHtml + `<div class="tokens-layer" id="tokensLayer">${tokenHtml.join('')}<div class="char-ghost" id="charGhost" aria-hidden="true"></div></div>`;
    updateGhost();
  }

  function updateGhost() {
    const ghost = $('charGhost');
    if (!ghost) return;
    if (ui.mode !== 'char' || !ui.pendingCharId || hoverAnchor == null) {
      ghost.classList.remove('on');
      return;
    }
    const anchors = E.validCharAnchors(state, ui.movingCharUid || undefined);
    if (!anchors.includes(hoverAnchor)) {
      ghost.classList.remove('on');
      return;
    }
    const r = Math.floor(hoverAnchor / 6);
    const c = hoverAnchor % 6;
    ghost.style.left = pct(c);
    ghost.style.top = pct(r);
    ghost.style.width = pct(2);
    ghost.style.height = pct(2);
    ghost.innerHTML = '<div class="char-ghost-face">2 × 2</div>';
    ghost.classList.add('on');
  }

  /* ───────────── 右栏：总览 / 检视 ───────────── */
  function renderSummary() {
    const cards = ev.insights;
    const total = ev.totalStars;
    const overflow = cards.reduce((s, i) => s + (i.trimmed || 0), 0);
    const byRar = { 1: 0, 2: 0, 3: 0, 4: 0 };
    cards.forEach((i) => { byRar[i.rarityId] += i.stars; });
    const barTotal = Math.max(1, total);
    const segments = E.RARITY_ORDER.map((id) => `<i style="width:${(byRar[id] / barTotal * 100).toFixed(2)}%;background:${RARITY_COLOR[id]}"></i>`).join('');
    const legend = E.RARITY_ORDER.map((id) => `<span><i style="background:${RARITY_COLOR[id]}"></i>${E.RARITY_LABELS[id]} <b>${byRar[id]}</b></span>`).join('');
    summaryCard.innerHTML = `
      <div class="summary-main">
        <div>
          <div class="summary-label">TOTAL STAR RATING</div>
          <div class="summary-value">${total}<small>总星级 ★</small></div>
        </div>
        <div class="summary-side">
          <span class="summary-chip">已放卡牌 <b>${cards.length}</b> 张</span>
          <span class="summary-chip">封顶溢出 <b>${overflow}</b> ★</span>
        </div>
      </div>
      <div class="summary-bar" role="img" aria-label="按稀有度划分的星级分布">${segments}</div>
      <div class="summary-legend">${legend}</div>`;
  }

  function renderInspector() {
    const sel = ui.selected;

    /* 1. 选中心得卡 */
    if (sel && sel.kind === 'insight') {
      const ins = ev.insights.find((i) => i.uid === sel.uid);
      if (!ins) { inspector.innerHTML = ''; return; }
      const card = CARD_MAP.get(ins.cardId);
      const cat = CAT[ins.tagId];
      const rl = rarityLabel(card);
      const rows = ins.breakdown.filter((b) => b.value !== 0).map((b) => `<div class="bd-row ${b.kind === 'trait' ? 'trait' : ''}"><i class="bd-dot"></i><span>${esc(b.label)}</span><span class="bd-plus">+${b.value}★</span></div>`).join('');
      const totalText = ins.capped
        ? `封顶前 <b>${ins.rawStars}★</b> → 实际 <b>${ins.stars}★</b>`
        : `原始合计 <b>${ins.rawStars}★</b> · 上限 <b>${ins.starLimit}★</b>`;
      let specialNote = '';
      if (ins.special) {
        const m = modeOf();
        if (m === 'hefeng') {
          const pt = ev.traitById.pozhen;
          const hf = ev.traitById.hefeng;
          const inCorner = ev.hefeng.adjacentUids.includes(ins.uid);
          const poZhenHit = pt.active && (ins.tag === '破招' || ins.tag === '会心');
          const hfHit = hf.active && inCorner;
          specialNote = `<div class="ins-special ${poZhenHit || hfHit ? 'on' : 'off'}"><b>✦ 特殊格 · 合锋破阵</b><span>特殊格本身不提供额外加星；破阵推演：${pt.active ? (poZhenHit ? `本卡 +${ev.hefeng.poZhen.cardBonus}★` : '本卡非破招/会心，不加星') : '未触发'}；合锋破阵：${hf.active ? (inCorner ? `与角落角色相邻 +${ev.hefeng.cornerStars}★` : '未与角落角色相邻，不加星') : `角色${ev.charCount}＜${E.HEFENG.cornerMinChars}，未激活`}</span></div>`;
        } else if (m === 'triangle') {
          const sd = ev.traitById.sanduan;
          const sj = ev.traitById.sanjiao;
          const adjN = (ins.adjacentChars || []).length;
          const sdHit = sd.active && sd.affectedUids.includes(ins.uid);
          const sjHit = sj.active && sj.affectedUids.includes(ins.uid);
          specialNote = `<div class="ins-special ${sdHit || sjHit ? 'on' : 'off'}"><b>▲ 特殊格 · 三角进攻</b><span>特殊格本身不提供额外加星；三段论：${sd.active ? (sdHit ? `本卡为${ins.tag}卡 +${sd.cardBonus}★` : '本卡非会心/闪避，不加星') : '未触发'}；三角进攻：${sj.active ? (sjHit ? `与至少 ${sj.adjacentChars} 名角色相邻（当前 ${adjN} 名） +${sj.cardStars}★` : `相邻角色 ${adjN} 名，不足 ${sj.adjacentChars} 名，不加星`) : `角色${ev.charCount}＜${sj.requiredChars}，未激活`}</span></div>`;
        } else if (m === 'village') {
          const adjUids = ins.adjacentChars || [];
          const adjWill = ev.effectiveChars.filter((ch) => adjUids.includes(ch.uid)).reduce((mx, ch) => Math.max(mx, ch.attrs.will), 0);
          const k = Math.floor(adjWill / E.VILLAGE.willStep);
          specialNote = `<div class="ins-special ${k > 0 ? 'on' : 'off'}"><b>⚔ 特殊格 · 村好剑</b><span>特殊格本身不提供额外加星；初心共鸣：${k > 0 ? `相邻角色最高意志 ${adjWill} ÷ ${E.VILLAGE.willStep} → 本卡 +${k}★` : (adjUids.length ? `相邻角色最高意志 ${adjWill} 不足 ${E.VILLAGE.willStep}，不加星` : '尚无相邻角色，不加星')}；游刃有余 / 百炼成钢为全队或对抗效果，不直接给本卡加星。</span></div>`;
        } else {
          const zk = ev.traitById.zoneKnight;
          specialNote = `<div class="ins-special ${zk.active ? 'on' : 'off'}"><b>✦ 特殊格 · 区域骑士</b><span>${zk.active
            ? `已生效 · 角色恰好 ${zk.requiredChars} 名 · 本卡 +${E.SPECIAL_CARD_STARS}★`
            : `未激活 · 角色${zk.charCount}≠${zk.requiredChars} · 本卡无区域骑士加星`}</span></div>`;
        }
      }
      const level = ins.level || 1;
      const gain = ins.gain || E.cardGainAt(card, level, ins.stars);
      const adjNames = (ins.adjacentChars || []).map((uid) => {
        const ch = ev.effectiveChars.find((c) => c.uid === uid);
        return ch ? (ch.meta.shortName || ch.meta.name) : '';
      }).filter(Boolean);
      const levelButtons = Array.from({ length: E.MAX_CARD_LEVEL }, (_, i) => i + 1).map((n) => {
        const lvGain = E.cardGainAt(card, n, ins.stars);
        return `<button type="button" class="level-btn${n === level ? ' active' : ''}" data-action="set-level" data-uid="${esc(ins.uid)}" data-level="${n}" aria-pressed="${n === level}" title="Lv.${n} · ${esc(lvGain.mainAttr)} +${fmtNum(lvGain.mainValue)}">${n}</button>`;
      }).join('');
      const gainBox = `
        <div class="ins-gain">
          <div class="gain-head"><span>相邻角色获得</span><em>Lv.${level} · ${ins.stars}★</em></div>
          ${gainMainHtml(gain)}
          ${gainAttrsHtml(gain)}
          ${gainTraitHtml(gain.trait)}
          <div class="gain-recipients ${adjNames.length ? 'ok' : 'off'}">${adjNames.length
            ? `生效角色：<b>${esc(adjNames.join(' / '))}</b> · 每名相邻角色均获得上述加成`
            : '当前没有相邻角色 · 放到角色 2×2 占地上下左右紧邻的 8 格（斜对角不算）后生效'}</div>
        </div>
        <div class="ins-level">
          <div class="ins-level-head"><span>卡牌等级</span><em>Lv.${level} / ${E.MAX_CARD_LEVEL} · 只改变相邻加成档位，不影响星级</em></div>
          <div class="level-row" role="group" aria-label="卡牌等级 1 到 ${E.MAX_CARD_LEVEL}">${levelButtons}</div>
        </div>`;
      inspector.innerHTML = `
        <div class="ins-head">
          <div class="ins-head-main">
            <span class="rarity-chip" style="--rar:${card.rarityColor}">${rl}卡</span>
            <span class="cat-chip cat-${cat.key}">${ICONS[cat.key]}${cat.name}</span>
            <span class="pos-chip">R${ins.r + 1}·C${ins.c + 1}${ins.special ? ' · ✦ 特殊格' : ''}</span>
          </div>
          <span class="ins-stars ${ins.capped ? 'capped' : ''}" title="当前星级 / 上限">${ins.stars}<small>/ ${ins.starLimit}★</small></span>
        </div>
        <div class="ins-head" style="margin-bottom:6px"><div class="ins-head-main"><span class="ins-title">${esc(card.name)}</span></div></div>
        <div class="ins-text cat-${cat.key}">${esc(card.text)}</div>
        ${gainBox}
        ${specialNote}
        <div class="breakdown">${rows || '<div class="bd-empty">当前没有触发任何加星条目（0★）。调整相邻卡片、特殊格或角色属性后再看。</div>'}</div>
        <div class="ins-total"><span>${totalText}</span>${ins.capped ? `<span class="cap-note">超限 ${ins.trimmed}★ 已舍弃</span>` : ''}</div>
        <div class="ins-actions">
          <button class="mini-btn solid" type="button" data-action="move-insight" data-uid="${esc(ins.uid)}">${ICONS.move}移动</button>
          <button class="mini-btn solid-red" type="button" data-action="remove-insight" data-uid="${esc(ins.uid)}">${ICONS.trash}移除</button>
        </div>`;
      return;
    }

    /* 2. 选中角色 */
    if (sel && sel.kind === 'char') {
      const idx = state.chars.findIndex((c) => c.uid === sel.uid);
      const ch = idx >= 0 ? ev.effectiveChars[idx] : null;
      if (!ch) { inspector.innerHTML = ''; return; }
      const meta = ch.meta;
      const base = state.roster[ch.charId];
      const res = ch.resonance;
      const garrison = Number(ch.garrisonPct || 0);
      const mode = modeOf();
      const isHefeng = mode === 'hefeng';
      const isTriangle = mode === 'triangle';
      const isVillage = mode === 'village';
      const fm = ev.fengmang;
      const ka = ev.knightAttributes;
      const primary = ev.primaryTrait || { name: '骑士直觉', attrLabel: '间接' };
      const attrWord = primary.attrLabel || ev.knightAttrLabel || '间接';
      const primaryTitle = `${primary.name}每★为队伍与所有上场角色增加：攻击 +${E.KNIGHT_ATTR.attackPerStar}、抗压 +${E.KNIGHT_ATTR.resiliencePerStar}、${attrWord} +${E.KNIGHT_ATTR.indirectFirstPerStar}（第 1–${E.KNIGHT_ATTR.indirectThreshold}★），第 ${E.KNIGHT_ATTR.indirectThreshold + 1}★ 起${attrWord}每★ +${E.KNIGHT_ATTR.indirectAfterPerStar}。${isHefeng ? `锋芒毕露激活后另增加抗压 +${fm.resilience}（总星 × ${E.HEFENG.burstResiliencePerStar}）。` : ''}这是独立面板属性，不改变意志 / 逻辑 / 感知，也不参与卡星判定。`;
      const garrisonMeta = garrison > 0
        ? `<span class="link-on">✦ ${garrisonSourceName() || '驻场增伤'} · 驻场增伤 +${garrison}%</span>`
        : `<span>${isHefeng
          ? `驻场增伤待「锋芒毕露」激活 · 总星 ${ev.totalStars}＜${E.HEFENG.burstMinStars}`
          : isVillage
            ? (ev.charCount < E.VILLAGE.bailianMinChars ? `驻场增伤待「百炼成钢」激活 · 角色 ${ev.charCount}＜${E.VILLAGE.bailianMinChars}` : '百炼成钢已激活')
            : isTriangle ? '三角进攻不提供驻场增伤' : '未覆盖特殊格 · 无驻场增伤'}</span>`;
      const panelResilience = charPanelResilience();
      const attrsHtml = ATTRS.map((a) => {
        const up = ch.attrs[a] !== base[a];
        return `<div class="ca-cell" data-attr="${a}"><div class="ca-label"><i></i>${ATTR_NAME[a]}</div><div class="ca-val ${up ? 'up' : ''}">${ch.attrs[a]}${up ? `<s>基础 ${base[a]}</s>` : ''}</div></div>`;
      }).join('');
      const gains = ch.gains || { sources: [], mainStats: {}, attrs: [] };
      const gainStats = Object.entries(gains.mainStats);
      const gainSourcesHtml = gains.sources.map((s) => {
        const srcCard = CARD_MAP.get(s.cardId);
        const srcAttrs = (s.attrs || []).map((a) => `${esc(a.name)} +${fmtPct(a.percent)}`).join(' · ');
        return `<div class="cg-src">
          <div class="cg-src-head"><span class="cg-src-name"><i style="--rar:${srcCard ? srcCard.rarityColor : 'var(--pink)'}"></i>${esc(s.name)}</span><span class="cg-src-meta">${s.rarityLabel}卡 · Lv.${s.level} · ${s.stars}★</span></div>
          <div class="cg-src-main"><b>${esc(s.mainAttr)} +${fmtNum(s.mainValue)}</b>${srcAttrs ? `<span>${srcAttrs}</span>` : ''}</div>
          ${s.trait ? `<div class="cg-src-trait"><em>特性 · ${esc(s.trait.name)}</em>${esc(s.trait.short)}</div>` : ''}
        </div>`;
      }).join('');
      const charGainsHtml = `
        <div class="char-gains">
          <div class="cg-head"><span>相邻心得卡加成</span><em>${gains.sources.length} 张相邻 · 仅展示，不改三属性</em></div>
          ${gains.sources.length ? `
            <div class="cg-totals">
              <div class="cg-main">${gainStats.length ? gainStats.map(([name, value]) => `<span class="cg-stat">${esc(name)} <b>+${fmtNum(value)}</b></span>`).join('') : '<span class="cg-none">无固定主属性加成</span>'}</div>
              ${gains.attrs.length ? `<div class="cg-attrs">${gains.attrs.map((a) => `<span class="cg-attr">${esc(a.name)} <b>+${fmtPct(a.percent)}</b></span>`).join('')}</div>` : ''}
            </div>
            <div class="cg-sources">${gainSourcesHtml}</div>` : '<div class="cg-empty">角色 2×2 占地上下左右紧邻的 8 格（斜对角不算）还没有心得卡。把心得卡放到相邻格后，这里会汇总它们提供的固定主属性、百分比词条与特性。</div>'}
          <div class="cg-note">以上来自相邻心得卡的等级与最终星级，只展示在角色面板，不改变意志 / 逻辑 / 感知，也不参与卡星计算。</div>
        </div>`;
      inspector.innerHTML = `
        <div class="char-detail" style="--char:${meta.color};--char-accent:${meta.accent}">
          <div class="char-detail-badge" aria-hidden="true">${charOrder(meta)}</div>
          <div class="char-detail-info">
            <div class="ins-title">${esc(meta.name)}</div>
            <div class="char-detail-meta"><span>角色 2×2 · SLOT 0${ch.slot} · R${ch.r + 1}·C${ch.c + 1} → R${ch.r + 2}·C${ch.c + 2}</span>${garrisonMeta}</div>
          </div>
        </div>
        <div class="res-box">
          <div class="res-row res-pair">
            <span>邻卡共鸣 <b>+${res.adjacent}</b> <em>${res.adjacentCards} 张 × 星级 × ${E.RESONANCE.perCardStar}</em></span>
            <span>总星共鸣 <b>+${res.total}</b> <em>${ev.totalStars}★ ÷ ${E.RESONANCE.totalStep} × ${E.RESONANCE.perTotalStep}</em></span>
          </div>
          <div class="res-row formula"><span>三项实值</span><span>基础 + 邻卡 ${res.adjacent} + 总星 ${res.total}（不含驻场增伤）</span></div>
        </div>
        <div class="char-attrs-table">${attrsHtml}</div>
        ${isTriangle ? `<div class="char-garrison ${ch.assistPct > 0 ? 'on' : ''}" title="${esc(`三位一体：芯盒内角色数量不低于 ${E.TRIANGLE.assistMinChars} 时，全队援助增伤 +${E.TRIANGLE.assistPct}%。当前 ${ev.charCount} 名角色。独立增伤，不改变三属性，也不参与卡星判定。`)}">
          <span>援助增伤</span><b>+${ch.assistPct || 0}%</b><em>${ch.assistPct > 0 ? `三位一体 · 角色 ${ev.charCount} ≥ ${E.TRIANGLE.assistMinChars}` : `未激活 · 需角色数≥${E.TRIANGLE.assistMinChars}（当前 ${ev.charCount} 名）`}</em>
        </div>` : `<div class="char-garrison ${garrison > 0 ? 'on' : ''}" title="${esc(garrisonTitleText())}">
          <span>驻场增伤</span><b>+${garrison}%</b><em>${garrisonStateText(ch)}</em>
        </div>`}
        ${isVillage && ch.slot === 1 ? `<div class="char-garrison ${ch.counterPct > 0 ? 'on' : ''}" title="${esc(`游刃有余：芯盒总星数不低于 ${E.VILLAGE.yourenMinStars} 时，1号位对抗属性克制对手时，对抗结束后该属性值 +${E.VILLAGE.yourenPct}%。战斗结算类效果，仅作展示，不改变棋盘三属性与卡星。`)}">
          <span>克制对抗</span><b>+${ch.counterPct || 0}%</b><em>${ch.counterPct > 0 ? `游刃有余 · 芯盒总星 ${ev.totalStars}★ ≥ ${E.VILLAGE.yourenMinStars}★` : `未激活 · 需芯盒总星≥${E.VILLAGE.yourenMinStars}★（当前 ${ev.totalStars}★）`}</em>
        </div>` : ''}
        ${charGainsHtml}
        <div class="char-knight" title="${esc(primaryTitle)}">
          <span>${esc(primary.name)}属性 <b>×${ka.stars}</b></span>
          <span>攻击 <b>+${ka.attack}</b> · 抗压 <b>+${panelResilience}</b> · ${esc(attrWord)} <b>+${ka.indirect}</b></span>
          ${isHefeng ? `<span class="char-knight-extra">${fm.active ? `含锋芒毕露：驻场增伤 +${fm.garrisonPct}% · 抗压 +${fm.resilience}` : `锋芒毕露未激活：芯盒总星 ${ev.totalStars}★ / ${E.HEFENG.burstMinStars}★`}</span>` : ''}
          ${isVillage ? `<span class="char-knight-extra">${ev.youren && ev.youren.active ? (ch.slot === 1 ? `含游刃有余：1号位克制对手时，对抗结束后该属性值 +${ev.youren.pct}%` : '游刃有余：仅 1 号位克制对抗 +25% 生效') : `游刃有余未激活：芯盒总星 ${ev.totalStars}★ / ${E.VILLAGE.yourenMinStars}★`}</span>` : ''}
        </div>
        <div class="ins-actions">
          <button class="mini-btn solid" type="button" data-action="move-char" data-uid="${esc(ch.uid)}">${ICONS.move}移动角色</button>
          <button class="mini-btn solid-red" type="button" data-action="remove-char" data-uid="${esc(ch.uid)}">${ICONS.trash}下场</button>
        </div>`;
      return;
    }

    /* 3. 选中格子 */
    if (sel && sel.kind === 'cell') {
      const idx = sel.idx;
      const r = Math.floor(idx / 6);
      const c = idx % 6;
      const special = modeSpecialSet().has(idx);
      const unlocked = state.unlocked.includes(idx);
      const unlockable = E.unlockableCells(state).includes(idx);
      const occupantIns = ev.insights.find((i) => i.key === idx);
      const occupantChar = state.chars.find((ch) => E.charFootprintKeys(ch).includes(idx));
      let actionHtml = '';
      if (occupantIns) {
        actionHtml = `<div class="cd-row"><span class="cd-k">格上卡片</span><span>「${esc(occupantIns.card.name)}」 ${occupantIns.stars}★ / ${occupantIns.starLimit}★</span></div>`;
      } else if (occupantChar) {
        const meta = CHAR_MAP.get(occupantChar.charId);
        actionHtml = `<div class="cd-row"><span class="cd-k">格上角色</span><span>${esc(meta.name)}（2×2 占地）</span></div>`;
      } else if (!unlocked) {
        if (unlockable) {
          actionHtml = `<div class="cd-actions"><button class="mini-btn primary" type="button" data-action="unlock-cell" data-idx="${idx}" ${state.unlockPoints <= 0 ? 'disabled' : ''}>${state.unlockPoints > 0 ? '解锁此格（−1 点）' : '可解锁 · 点数不足'}</button></div>`;
        } else {
          actionHtml = '<div class="cd-row"><span class="cd-k">解锁条件</span><span>需先解锁与它上下左右相邻的格子</span></div>';
        }
      } else {
        actionHtml = '<div class="cd-row"><span class="cd-k">当前状态</span><span>已解锁的空格，可放置心得卡或作为角色 2×2 占地</span></div>';
      }
      let specialDesc = '无（可正常放置角色或心得卡）';
      if (special) {
        const cellMode = modeOf();
        if (cellMode === 'hefeng') {
          specialDesc = `当前芯盒特性为「合锋破阵」：特殊格不触发区域联动 / 区域骑士，此格上的心得卡不会获得额外的特殊加星，角色覆盖此格也不会因此获得驻场增伤。<br>本模式的三项特性为：破阵推演（全队每 300 感知，破招 / 会心心得卡 +1★，每张最多 +${E.KNIGHT_CARD_CAP}★）、合锋破阵（角色≥${E.HEFENG.cornerMinChars} 名时，与角落角色相邻的心得卡 +${E.HEFENG.cornerStars}★）、锋芒毕露（芯盒总星数≥${E.HEFENG.burstMinStars} 时，每名角色驻场增伤 +${E.HEFENG.burstGarrisonPerStar}%/★、抗压 +${E.HEFENG.burstResiliencePerStar}/★）。`;
        } else if (cellMode === 'triangle') {
          specialDesc = `当前芯盒特性为「三角进攻」：特殊格（▲ 三角标记）本身不直接加星，也不提供驻场增伤。<br>本模式的三项特性为：三段论（芯盒逻辑每提升 ${E.TRIANGLE.logicStep} 点，会心 / 闪避心得卡各 +1★，每张最多 +${E.TRIANGLE.cardCap}★；同时为队伍与所有上场角色增加 攻击 +1/★、抗压 +15/★、同接 +30/★（第 1–50★），第 51★ 起同接 +60/★）、三角进攻（芯盒内角色数量不低于 ${E.TRIANGLE.attackMinChars} 时，与至少 ${E.TRIANGLE.attackAdjacentChars} 名角色相邻的心得卡 +${E.TRIANGLE.attackCardStars}★）、三位一体（芯盒内角色数量不低于 ${E.TRIANGLE.assistMinChars} 时，全队援助增伤 +${E.TRIANGLE.assistPct}%）。`;
        } else if (cellMode === 'village') {
          specialDesc = `当前芯盒特性为「村好剑」：特殊格（⚔ 剑标记）本身不直接加星。<br>本模式的三项特性为：初心共鸣（相邻角色最高意志每提升 ${E.VILLAGE.willStep} 点，该心得卡 +1★；同时为队伍与所有上场角色增加 攻击 +1/★、抗压 +15/★、同接 +30/★（第 1–50★），第 51★ 起同接 +60/★）、游刃有余（芯盒总星数不低于 ${E.VILLAGE.yourenMinStars} 时，1 号位对抗属性克制对手时，对抗结束后该属性值 +${E.VILLAGE.yourenPct}%）、百炼成钢（芯盒内角色数量不低于 ${E.VILLAGE.bailianMinChars} 时，2 号位角色首次登场后，全队驻场增伤 +${E.VILLAGE.bailianGarrisonPct}%）。`;
        } else {
          specialDesc = `区域联动：角色 2×2 占地覆盖此格时，该角色获得 ${GARRISON_PCT_TEXT}「驻场增伤」（独立增伤，不改三属性，不参与卡星判定）<br>区域骑士：芯盒内角色数量恰好等于 ${E.ZONE_KNIGHT_REQUIRED_CHARS} 时，放在此格的心得卡封顶前 +${E.SPECIAL_CARD_STARS}★（当前 ${ev.charCount} 名角色，${ev.traitById.zoneKnight.active ? '已激活' : '未激活'}）`;
        }
      }
      inspector.innerHTML = `
        <div class="ins-head"><div class="ins-head-main"><span class="pos-chip">${unlocked ? '已解锁' : '未解锁'}</span>${special ? `<span class="cat-chip cat-crit">${ICONS.crit}特殊格</span>` : '<span class="pos-chip">普通格</span>'}<span class="pos-chip">R${r + 1}·C${c + 1}</span></div></div>
        <div class="cell-detail">
          <div class="cd-row"><span class="cd-k">特殊效果</span><span>${specialDesc}</span></div>
          ${actionHtml}
        </div>`;
      return;
    }

    /* 4. 已选卡预览（放置模式） */
    if (ui.mode === 'insight' && ui.selectedCardId) {
      const card = CARD_MAP.get(ui.selectedCardId);
      const cat = CAT[card.tagId];
      const previewGain = E.cardGainAt(card, 1, 0);
      inspector.innerHTML = `
        <div class="ins-head"><div class="ins-head-main"><span class="ins-eyebrow pink" style="margin:0">已选心得卡${ui.movingInsightUid ? ' · 移动中' : ''}</span></div></div>
        <div class="ins-head" style="margin-bottom:6px">
          <div class="ins-head-main">
            <span class="rarity-chip" style="--rar:${card.rarityColor}">${rarityLabel(card)}卡</span>
            <span class="cat-chip cat-${cat.key}">${ICONS[cat.key]}${cat.name}</span>
            <span class="ins-title">${esc(card.name)}</span>
          </div>
          <span class="ins-stars" style="font-size:16px">${card.starLimit}<small>★ 上限</small></span>
        </div>
        <div class="ins-text cat-${cat.key}">${esc(card.text)}</div>
        <div class="ins-gain preview">
          <div class="gain-head"><span>相邻角色获得</span><em>Lv.1 · 0★ 预览</em></div>
          ${gainMainHtml(previewGain)}
          ${gainAttrsHtml(previewGain)}
          ${gainTraitHtml(previewGain.trait)}
        </div>
        <div class="ins-placeholder">${ui.movingInsightUid ? '点击棋盘上的<b>高亮空格</b>完成移动；按 Esc 取消。' : '点击棋盘上的<b>高亮空格</b>放置；放置后保持选中，可连续放置多张。切到「浏览」后点击卡片可查看实际星级与明细。'}</div>`;
      return;
    }

    /* 5. 默认：队伍总览 */
    const team = ev.team;
    const ka = ev.knightAttributes;
    const hefeng = isHefengMode();
    const mode = modeOf();
    const isTriangle = mode === 'triangle';
    const isVillage = mode === 'village';
    const fm = ev.fengmang;
    const primary = ev.primaryTrait || { name: hefeng ? '破阵推演' : '骑士直觉', attrLabel: ev.knightAttrLabel || '间接' };
    const attrWord = primary.attrLabel || ev.knightAttrLabel || '间接';
    const traitsHtml = ev.traits.map((t) => `<div class="trait-row ${t.active ? 'on' : ''}" title="${esc(t.detail || t.sub)}"><span class="trait-ico">${TRAIT_ICON[t.id] || ICONS.star}</span><span class="trait-text"><b>${esc(t.name)}</b><small>${esc(t.main)}</small></span><span class="trait-state">${esc(t.activeLabel)}</span></div>`).join('');
    const resLine = ev.effectiveChars.length
      ? ev.effectiveChars.map((c) => {
        const extra = [];
        if (c.garrisonPct > 0) extra.push(`<i class="res-garrison">驻场增伤 +${c.garrisonPct}%</i>`);
        if (c.assistPct > 0) extra.push(`<i class="res-garrison">援助增伤 +${c.assistPct}%</i>`);
        if (c.counterPct > 0) extra.push(`<i class="res-garrison">对抗克制 +${c.counterPct}%</i>`);
        return `${esc(c.meta.shortName || c.meta.name)} <b>+${c.resonance.amount}</b>${extra.length ? ' ' + extra.join(' ') : ''}`;
      }).join(' · ')
      : '暂无上场角色';
    const stackChip = `${primary.name} ×${ev.knightStacks}`;
    const panelFormula = `${primary.name}每★为队伍与所有上场角色增加：攻击 +${E.KNIGHT_ATTR.attackPerStar}、抗压 +${E.KNIGHT_ATTR.resiliencePerStar}、${attrWord} +${E.KNIGHT_ATTR.indirectFirstPerStar}（第 1–${E.KNIGHT_ATTR.indirectThreshold}★），第 ${E.KNIGHT_ATTR.indirectThreshold + 1}★ 起${attrWord}每★ +${E.KNIGHT_ATTR.indirectAfterPerStar}。当前 ×${ka.stars}，第 ${E.KNIGHT_ATTR.indirectThreshold + 1}★ 起已计入 ${Math.max(0, ka.stars - E.KNIGHT_ATTR.indirectThreshold)}★。${(isTriangle || isVillage) ? '这是独立面板属性，不改变意志 / 逻辑 / 感知，也不参与卡星判定。' : ''}`;
    const knightBox = `<div class="overview-knight" title="${esc(panelFormula)}"><span class="res-title">${esc(primary.name)}属性 <b>×${ka.stars}</b></span><span class="kb-list">攻击 <b>+${ka.attack}</b> · 抗压 <b>+${ka.resilience}</b> · ${esc(attrWord)} <b>+${ka.indirect}</b></span></div>
      ${hefeng && fm
        ? `<div class="overview-knight fengmang ${fm.active ? 'on' : 'off'}" title="合锋破阵 · 锋芒毕露：芯盒总星数不低于 ${E.HEFENG.burstMinStars} 时，每名角色获得驻场增伤 +${E.HEFENG.burstGarrisonPerStar}%/★、抗压 +${E.HEFENG.burstResiliencePerStar}/★（按芯盒总星数计算）。当前芯盒总星数 ${ev.totalStars}★。"><span class="res-title">锋芒毕露 <b>${fm.active ? '已生效' : '未激活'}</b></span><span class="kb-list">总星 <b>${ev.totalStars}★</b> · 驻场增伤 <b>+${fm.garrisonPct}%</b> · 抗压 <b>+${fm.resilience}</b>${fm.active ? '' : ` <em>（满 ${E.HEFENG.burstMinStars}★ 后生效）</em>`}</span></div>`
        : ''}
      ${isTriangle && ev.assist
        ? `<div class="overview-knight sanwei ${ev.assist.active ? 'on' : 'off'}" title="三位一体：芯盒内角色数量不低于 ${E.TRIANGLE.assistMinChars} 时，全队援助增伤 +${E.TRIANGLE.assistPct}%。当前 ${ev.charCount} 名角色。援助增伤为独立增伤，不改变三属性，也不参与卡星判定。"><span class="res-title">三位一体 <b>${ev.assist.active ? '已生效' : '未激活'}</b></span><span class="kb-list">角色 <b>${ev.charCount} 名</b> · 全队援助增伤 <b>+${ev.assist.pct}%</b>${ev.assist.active ? '' : ` <em>（需角色≥${E.TRIANGLE.assistMinChars} 名，当前 ${ev.charCount} 名）</em>`}</span></div>`
        : ''}
      ${isVillage && ev.bailian
        ? `<div class="overview-knight bailian ${ev.bailian.active ? 'on' : 'off'}" title="百炼成钢：芯盒内角色数量不低于 ${E.VILLAGE.bailianMinChars} 时，2 号位角色首次登场后，全队驻场增伤 +${E.VILLAGE.bailianGarrisonPct}%。当前 ${ev.charCount} 名角色。驻场增伤为独立增伤，不改变三属性，也不参与卡星判定。"><span class="res-title">百炼成钢 <b>${ev.bailian.active ? '已生效' : '未激活'}</b></span><span class="kb-list">角色 <b>${ev.charCount} 名</b> · 全队驻场增伤 <b>+${ev.bailian.garrisonPct}%</b>${ev.bailian.active ? '' : ` <em>（需角色≥${E.VILLAGE.bailianMinChars} 名，当前 ${ev.charCount} 名）</em>`}</span></div>`
        : ''}
      ${isVillage && ev.youren
        ? `<div class="overview-knight youren ${ev.youren.active ? 'on' : 'off'}" title="游刃有余：芯盒总星数不低于 ${E.VILLAGE.yourenMinStars} 时，1 号位对抗属性克制对手时，对抗结束后该属性值 +${E.VILLAGE.yourenPct}%。属于对抗结算类效果，此处仅展示，不改变棋盘三属性与卡星。"><span class="res-title">游刃有余 <b>${ev.youren.active ? '已生效' : '未激活'}</b></span><span class="kb-list">总星 <b>${ev.totalStars}★</b> · 1 号位克制时对抗结束后该属性值 <b>+${ev.youren.pct}%</b>${ev.youren.active ? '' : ` <em>（需芯盒总星≥${E.VILLAGE.yourenMinStars}★，当前 ${ev.totalStars}★）</em>`}</span></div>`
        : ''}`;
    const resonanceTip = `每张相邻心得卡按最终星级使角色三项属性各 +${E.RESONANCE.perCardStar}；总星级每满 ${E.RESONANCE.totalStep} 点三项属性各 +${E.RESONANCE.perTotalStep}。${hefeng
      ? `驻场增伤由「锋芒毕露」提供（当前总星 ${ev.totalStars}★，${fm.active ? `+${fm.garrisonPct}%` : '未激活'}），不改变三属性。`
      : isTriangle
        ? '三角进攻的「三位一体」提供全队援助增伤，与三属性、驻场增伤相互独立。'
        : isVillage
          ? `驻场增伤由「百炼成钢」提供（2 号位登场后 +${E.VILLAGE.bailianGarrisonPct}%），游刃有余的克制加成只作用于对抗结算；二者均不改变三属性。`
          : `覆盖特殊格的角色另获得 ${GARRISON_PCT_TEXT}「驻场增伤」，不改变三属性。`}`;
    const triangleHint = `<div class="overview-hint"><b>结算：</b>卡面条目 + 三段论（芯盒逻辑每满 ${E.TRIANGLE.logicStep} 得 1★，会心 / 闪避心得卡每张最多 +${E.TRIANGLE.cardCap}★）+ 三角进攻（芯盒内角色不少于 ${E.TRIANGLE.attackMinChars} 名时，与至少 ${E.TRIANGLE.attackAdjacentChars} 名角色相邻的心得卡各 +${E.TRIANGLE.attackCardStars}★）→ 封顶 → 总星级；角色按「相邻心得卡星级 ×${E.RESONANCE.perCardStar} + 每 ${E.RESONANCE.totalStep} 总星 ×${E.RESONANCE.perTotalStep}」获得三项属性并代入卡面，循环至数值稳定。三段论同时为队伍与所有上场角色增加面板属性：当前 ×${ka.stars}（芯盒逻辑 ${team.logic} ÷ ${E.TRIANGLE.logicStep} 取整）→ 攻击 +${ka.attack}、抗压 +${ka.resilience}、同接 +${ka.indirect}；这些属性不改变意志 / 逻辑 / 感知，也不参与卡星判定。三位一体：芯盒内角色不少于 ${E.TRIANGLE.assistMinChars} 名时，全队援助增伤 +${E.TRIANGLE.assistPct}%（当前 ${ev.charCount} 名，${ev.assist.active ? '已生效' : '未激活'}），为独立增伤。三角特殊格本身不直接提供额外星级。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`;
    const villageHint = `<div class="overview-hint"><b>结算：</b>卡面条目 + 初心共鸣（每张心得卡按其相邻角色中的最高意志计算：每满 ${E.VILLAGE.willStep} 点该卡 +1★；当前全部心得卡初心合计 +${ev.villageStacks}★）→ 封顶 → 总星级；角色按「相邻心得卡星级 ×${E.RESONANCE.perCardStar} + 每 ${E.RESONANCE.totalStep} 总星 ×${E.RESONANCE.perTotalStep}」获得三项属性并代入卡面，循环至数值稳定。初心共鸣同时为队伍与所有上场角色增加面板属性（按当前全部心得卡合计 ${ev.villageStacks}★）：攻击 +${ka.attack}、抗压 +${ka.resilience}、同接 +${ka.indirect}；这些属性不改变意志 / 逻辑 / 感知，也不参与卡星判定。游刃有余：芯盒总星数不低于 ${E.VILLAGE.yourenMinStars} 时，1 号位对抗属性克制对手时，对抗结束后该属性值 +${E.VILLAGE.yourenPct}%（当前 ${ev.totalStars}★，${ev.youren && ev.youren.active ? '已生效' : '未激活'}）。百炼成钢：芯盒内角色不少于 ${E.VILLAGE.bailianMinChars} 名时，2 号位角色首次登场后，全队驻场增伤 +${E.VILLAGE.bailianGarrisonPct}%（当前 ${ev.charCount} 名，${ev.bailian && ev.bailian.active ? '已生效' : '未激活'}）；驻场增伤为独立增伤。剑特殊格本身不直接提供额外星级。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`;
    const hintHtml = isTriangle ? triangleHint : isVillage ? villageHint : hefeng
      ? `<div class="overview-hint"><b>结算：</b>卡面条目 + 破阵推演（全队感知每满 300 得 1★，破招 / 会心心得卡每张最多 +${E.KNIGHT_CARD_CAP}★）+ 合锋破阵（芯盒内角色不少于 ${E.HEFENG.cornerMinChars} 名时，与位于角落的角色相邻的心得卡各 +${E.HEFENG.cornerStars}★）→ 封顶 → 总星级；角色按「相邻心得卡星级 ×${E.RESONANCE.perCardStar} + 每 ${E.RESONANCE.totalStep} 总星 ×${E.RESONANCE.perTotalStep}」获得三项属性并代入卡面，循环至数值稳定。锋芒毕露：芯盒总星数不低于 ${E.HEFENG.burstMinStars} 时，每名角色驻场增伤 +${E.HEFENG.burstGarrisonPerStar}%/★、抗压 +${E.HEFENG.burstResiliencePerStar}/★（当前总星 ${ev.totalStars}★，${fm.active ? `驻场增伤 +${fm.garrisonPct}%、抗压 +${fm.resilience}` : '未激活'}）。驻场增伤属于独立增伤，不改三属性、不参与卡星；攻击 / 抗压 / 同接为破阵推演附带的面板属性，也不参与卡星判定。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`
      : `<div class="overview-hint"><b>结算：</b>卡面条目 + 区域骑士（芯盒内恰好 ${E.ZONE_KNIGHT_REQUIRED_CHARS} 名角色时，特殊格心得卡 +${E.SPECIAL_CARD_STARS}★）+ 骑士直觉（全队感知每满 300 得 1★，破招 / 格挡心得卡每张最多 +${E.KNIGHT_CARD_CAP}★）→ 封顶 → 总星级；角色按「相邻心得卡星级 ×${E.RESONANCE.perCardStar} + 每 ${E.RESONANCE.totalStep} 总星 ×${E.RESONANCE.perTotalStep}」获得三项属性并代入卡面，循环至数值稳定。覆盖特殊格的角色另获得 ${GARRISON_PCT_TEXT}「驻场增伤」，属于独立增伤，不改三属性、不参与卡星。攻击 / 抗压 / 间接为骑士直觉附带的面板属性，也不参与卡星判定。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`;
    inspector.innerHTML = `
      <div class="ins-head"><div class="ins-head-main"><span class="ins-title overview">星图速览</span><span class="pos-chip">TOTAL ${ev.totalStars}★</span><span class="pos-chip">${esc(stackChip)}</span><span class="pos-chip mode-chip">${esc(ev.traitModeLabel || '区域骑士')}</span></div></div>
      <div class="team-attrs">${ATTRS.map((a) => `<div class="team-attr" data-attr="${a}"><span><i></i>全队${ATTR_NAME[a]}</span><b>${team[a]}</b></div>`).join('')}</div>
      <div class="trait-list">${traitsHtml}</div>
      ${knightBox}
      <div class="overview-resonance" title="${esc(resonanceTip)}"><span class="res-title">角色共鸣</span><span class="res-list">${resLine}</span></div>
      ${hintHtml}`;
  }

  /* ───────────── 卡库 ───────────── */
  function initFilters() {
    const counts = {};
    DATA.cards.forEach((c) => { const k = CAT[c.tagId].key; counts[k] = (counts[k] || 0) + 1; });
    const items = [{ key: 'all', name: '全部', count: DATA.cards.length }].concat(CAT_LIST.map((c) => ({ key: c.key, name: c.name, count: counts[c.key] || 0 })));
    filterRow.innerHTML = items.map((it) => `<button class="filter-chip ${it.key === 'all' ? 'active' : ''}" type="button" role="tab" aria-selected="${it.key === 'all'}" data-filter="${it.key}"><i></i>${it.name}<em>${it.count}</em></button>`).join('');
  }
  function syncFilterChips() {
    filterRow.querySelectorAll('.filter-chip').forEach((chip) => {
      const active = chip.dataset.filter === ui.filter;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function renderCardList(resetScroll) {
    const counts = new Map();
    ev.insights.forEach((i) => counts.set(i.cardId, (counts.get(i.cardId) || 0) + 1));
    const q = ui.search.trim().toLowerCase();
    const list = DATA.cards.filter((c) => {
      if (ui.filter !== 'all' && CAT[c.tagId].key !== ui.filter) return false;
      if (!q) return true;
      return `${c.name} ${c.text} ${c.id} ${CAT[c.tagId].name} ${rarityLabel(c)} ${c.mainAttr || ''} ${c.trait ? `${c.trait.name} ${c.trait.short} ${c.trait.trigger}` : ''}`.toLowerCase().includes(q);
    });
    paletteCount.textContent = (ui.filter === 'all' && !q) ? String(DATA.cards.length) : `${list.length} / ${DATA.cards.length}`;
    const prevScroll = cardList.scrollTop;
    if (!list.length) {
      cardList.innerHTML = '<div class="card-empty">没有匹配的心得卡，试试其他关键词或分类。</div>';
      return;
    }
    cardList.innerHTML = list.map((c) => {
      const cat = CAT[c.tagId];
      const rl = rarityLabel(c);
      const selected = ui.mode === 'insight' && !ui.movingInsightUid && ui.selectedCardId === c.id;
      const count = counts.get(c.id) || 0;
      return `<button type="button" class="card-btn cat-${cat.key}${selected ? ' selected' : ''}" data-card-id="${c.id}" style="--rar:${c.rarityColor}" aria-pressed="${selected}">
        <span class="cb-top"><span class="cb-grip" data-drag-handle title="拖动到棋盘（手机端按住此处）">${ICONS.grip}</span><span class="cb-cat">${ICONS[cat.key]}${cat.name}</span>${count ? `<span class="cb-count">场上 ${count}</span>` : ''}<span class="cb-rar">${rl}</span></span>
        <span class="cb-name">${esc(c.name)}</span>
        <span class="cb-text">${esc(c.text)}</span>
        <span class="cb-stars">${ICONS.star}<b>上限 ${c.starLimit}★</b><span class="max">#${c.id}</span></span>
      </button>`;
    }).join('');
    cardList.scrollTop = resetScroll ? 0 : prevScroll;
  }

  function selectCard(cardId) {
    if (!CARD_MAP.has(cardId)) return;
    if (ui.mode === 'insight' && ui.selectedCardId === cardId && !ui.movingInsightUid) {
      ui.selectedCardId = null;
      refreshAll();
      return;
    }
    ui.selectedCardId = cardId;
    ui.movingInsightUid = null;
    ui.movingCharUid = null;
    ui.pendingCharId = null;
    ui.mode = 'insight';
    ui.selected = null;
    refreshAll();
    if (window.innerWidth <= 1180) {
      setTimeout(() => { boardShell.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 40);
    }
  }

  /* ───────────── 操作：解锁 / 放置 / 移动 / 移除 ───────────── */
  function unlockCell(idx) {
    if (state.unlocked.includes(idx)) return;
    if (!E.unlockableCells(state).includes(idx)) {
      toast('只能从已解锁区域向外逐格解锁', 'warn');
      return;
    }
    if (state.unlockPoints <= 0) {
      toast('可解锁格子数不足，请先调整「可解锁格子数」', 'warn');
      return;
    }
    const r = Math.floor(idx / 6);
    const c = idx % 6;
    const ok = commit((d) => {
      d.unlockPoints = Math.max(0, d.unlockPoints - 1);
      if (!d.unlocked.includes(idx)) d.unlocked.push(idx);
    });
    if (ok) {
      ui.mode = 'select';
      ui.selected = { kind: 'cell', idx };
      refreshAll();
      toast(`已解锁 R${r + 1}·C${c + 1}，消耗 1 点，剩余 ${state.unlockPoints} 点`, 'success');
    }
  }

  function enterDeploy(charId) {
    if (!CHAR_MAP.has(charId)) return;
    if (state.chars.some((c) => c.charId === charId)) {
      toast('该角色已在场上，可直接点击「移动」调整位置', 'warn');
      return;
    }
    if (state.chars.length >= 3) {
      toast('角色最多上场 3 名，请先让一名角色下场', 'warn');
      return;
    }
    if (!E.validCharAnchors(state).length) {
      toast('当前没有可容纳 2×2 角色的已解锁空位，请先解锁格子或调整布局', 'warn');
      return;
    }
    ui.mode = 'char';
    ui.pendingCharId = charId;
    ui.movingCharUid = null;
    ui.movingInsightUid = null;
    ui.selected = null;
    refreshAll();
    toast(`选择 2×2 空位部署「${CHAR_MAP.get(charId).name}」`, 'info');
  }

  function enterMoveChar(uid) {
    const ch = state.chars.find((c) => c.uid === uid);
    if (!ch) return;
    const anchors = E.validCharAnchors(state, uid);
    if (!anchors.some((k) => k !== E.keyOf(ch.r, ch.c))) {
      toast('没有其他可容纳该角色的 2×2 已解锁空位', 'warn');
      return;
    }
    ui.mode = 'char';
    ui.movingCharUid = uid;
    ui.pendingCharId = ch.charId;
    ui.movingInsightUid = null;
    ui.selected = null;
    refreshAll();
  }

  function enterMoveInsight(uid) {
    const ins = state.insights.find((i) => i.uid === uid);
    if (!ins) return;
    const valid = E.validInsightCells(state, uid);
    if (!valid.some((k) => k !== E.keyOf(ins.r, ins.c))) {
      toast('棋盘上没有其他已解锁空位，先解锁更多格子再移动', 'warn');
      return;
    }
    ui.mode = 'insight';
    ui.movingInsightUid = uid;
    ui.selectedCardId = ins.cardId;
    ui.movingCharUid = null;
    ui.pendingCharId = null;
    ui.selected = null;
    refreshAll();
  }

  function placeInsightAt(r, c) {
    const idx = E.keyOf(r, c);
    if (ui.movingInsightUid) {
      const moving = state.insights.find((i) => i.uid === ui.movingInsightUid);
      if (!moving) { resetInteraction(); refreshAll(); return; }
      if (moving.r === r && moving.c === c) {
        ui.mode = 'select';
        ui.movingInsightUid = null;
        ui.selected = { kind: 'insight', uid: moving.uid };
        refreshAll();
        return;
      }
      const valid = E.validInsightCells(state, moving.uid);
      if (!valid.includes(idx)) {
        toast('该格不可用：只能移到已解锁且未被占用的格子', 'warn');
        return;
      }
      const ok = commit((d) => {
        const t = d.insights.find((i) => i.uid === moving.uid);
        if (t) { t.r = r; t.c = c; }
      });
      if (ok) {
        const card = CARD_MAP.get(moving.cardId);
        const moved = ev.insights.find((i) => i.uid === moving.uid);
        ui.mode = 'select';
        ui.movingInsightUid = null;
        ui.selected = { kind: 'insight', uid: moving.uid };
        refreshAll();
        toast(`已移动「${card.name}」到 R${r + 1}·C${c + 1} · ${moved ? moved.stars : 0}★`, 'success');
      }
      return;
    }

    if (!ui.selectedCardId) {
      toast('请先在右侧「心得卡库」点选一张心得卡', 'warn');
      return;
    }
    if (!state.unlocked.includes(idx)) {
      toast('只能放在已解锁的格子上；粉色虚线格需先切到「浏览」模式解锁', 'warn');
      return;
    }
    if (!E.validInsightCells(state).includes(idx)) {
      toast('该格已被占用，卡片不能重叠', 'warn');
      return;
    }
    const cardId = ui.selectedCardId;
    const card = CARD_MAP.get(cardId);
    let newUid = null;
    const ok = commit((d) => {
      newUid = nextUid('ins', d);
      d.insights.push({ uid: newUid, cardId, r, c, level: 1 });
    });
    if (ok) {
      const placed = ev.insights.find((i) => i.uid === newUid);
      toast(`已放置「${card.name}」· ${placed ? placed.stars : 0}★${placed && placed.capped ? '（已封顶）' : ''}`, 'success');
    }
  }

  function placeOrMoveChar(r, c) {
    if (r > 4 || c > 4) {
      toast('2×2 角色的锚点格（左上角）不能位于最后一行或最后一列', 'warn');
      return;
    }
    const anchor = E.keyOf(r, c);

    if (ui.movingCharUid) {
      const moving = state.chars.find((ch) => ch.uid === ui.movingCharUid);
      if (!moving) { resetInteraction(); refreshAll(); return; }
      const valid = E.validCharAnchors(state, moving.uid);
      if (!valid.includes(anchor)) {
        toast('角色需要完整的 2×2 已解锁空位，且不能与其他卡片重叠', 'warn');
        return;
      }
      if (moving.r === r && moving.c === c) {
        ui.mode = 'select';
        ui.movingCharUid = null;
        ui.pendingCharId = null;
        ui.selected = { kind: 'char', uid: moving.uid };
        refreshAll();
        return;
      }
      const ok = commit((d) => {
        const t = d.chars.find((ch) => ch.uid === moving.uid);
        if (t) { t.r = r; t.c = c; }
      });
      if (ok) {
        const name = CHAR_MAP.get(moving.charId).name;
        ui.mode = 'select';
        ui.movingCharUid = null;
        ui.pendingCharId = null;
        ui.selected = { kind: 'char', uid: moving.uid };
        refreshAll();
        toast(`已移动「${name}」到 R${r + 1}·C${c + 1}（占 2×2）`, 'success');
      }
      return;
    }

    const charId = ui.pendingCharId;
    if (!charId || !CHAR_MAP.has(charId)) {
      toast('请先在左侧「作战编队」选择要上场的角色', 'warn');
      return;
    }
    if (state.chars.length >= 3) {
      toast('角色最多上场 3 名', 'warn');
      return;
    }
    if (state.chars.some((ch) => ch.charId === charId)) {
      toast('该角色已在场上，可直接点击「移动」调整位置', 'warn');
      return;
    }
    if (!E.validCharAnchors(state).includes(anchor)) {
      toast('角色需要完整的 2×2 已解锁空位，且不能与其他卡片重叠', 'warn');
      return;
    }
    let newUid = null;
    const ok = commit((d) => {
      newUid = nextUid('char', d);
      d.chars.push({ uid: newUid, charId, r, c });
    });
    if (ok) {
      ui.mode = 'select';
      ui.pendingCharId = null;
      ui.movingCharUid = null;
      ui.selected = { kind: 'char', uid: newUid };
      refreshAll();
      toast(`「${CHAR_MAP.get(charId).name}」已上场，占 R${r + 1}–R${r + 2} / C${c + 1}–C${c + 2}`, 'success');
    }
  }

  function removeInsight(uid, silent) {
    const ins = state.insights.find((i) => i.uid === uid);
    if (!ins) return;
    const card = CARD_MAP.get(ins.cardId);
    if (ui.movingInsightUid === uid) {
      ui.movingInsightUid = null;
      if (ui.mode === 'insight') ui.mode = 'select';
    }
    if (ui.selected && ui.selected.uid === uid) ui.selected = null;
    const ok = commit((d) => { d.insights = d.insights.filter((i) => i.uid !== uid); });
    if (ok && !silent) toast(`已移除「${card.name}」`, 'info');
  }

  function setInsightLevel(uid, level) {
    const ins = state.insights.find((i) => i.uid === uid);
    if (!ins) return;
    const next = clamp(Math.round(Number(level) || 1), 1, E.MAX_CARD_LEVEL);
    if ((ins.level || 1) === next) return;
    const card = CARD_MAP.get(ins.cardId);
    const ok = commit((d) => {
      const t = d.insights.find((i) => i.uid === uid);
      if (t) t.level = next;
    });
    if (ok) toast(`「${card.name}」等级已调整为 Lv.${next}，相邻角色加成一并更新`, 'success');
  }

  function removeChar(uid) {
    const ch = state.chars.find((c) => c.uid === uid);
    if (!ch) return;
    const name = CHAR_MAP.get(ch.charId).name;
    if (ui.mode === 'char') {
      ui.mode = 'select';
      ui.pendingCharId = null;
      ui.movingCharUid = null;
    }
    if (ui.selected && ui.selected.uid === uid) ui.selected = null;
    const ok = commit((d) => { d.chars = d.chars.filter((c) => c.uid !== uid); });
    if (ok) toast(`「${name}」已下场`, 'info');
  }

  /* ───────────── 拖拽：所有卡牌均可拖动 ───────────── */
  function dragSourceFromTarget(target) {
    const token = target.closest('.token');
    if (token && board.contains(token)) {
      if (ui.mode === 'remove') return null;
      const uid = token.dataset.uid;
      if (token.dataset.kind === 'char') {
        const ch = state.chars.find((c) => c.uid === uid);
        if (!ch) return null;
        return { kind: 'board', type: 'char', uid, charId: ch.charId, origin: E.keyOf(ch.r, ch.c) };
      }
      const ins = state.insights.find((i) => i.uid === uid);
      if (!ins) return null;
      return { kind: 'board', type: 'insight', uid, cardId: ins.cardId, origin: E.keyOf(ins.r, ins.c) };
    }
    const cardBtn = target.closest('.card-btn');
    if (cardBtn && cardList.contains(cardBtn)) {
      const cardId = Number(cardBtn.dataset.cardId);
      if (!CARD_MAP.has(cardId)) return null;
      return { kind: 'palette', type: 'insight', cardId, origin: null };
    }
    const roster = target.closest('.roster-card');
    if (roster && rosterList.contains(roster)) {
      if (target.closest('button, input, select, textarea, a, label')) return null;
      const charId = roster.dataset.char;
      if (!CHAR_MAP.has(charId)) return null;
      const ch = state.chars.find((c) => c.charId === charId);
      return { kind: 'roster', type: 'char', charId, uid: ch ? ch.uid : null, origin: ch ? E.keyOf(ch.r, ch.c) : null };
    }
    return null;
  }

  function findDragSourceEl(source) {
    if (source.kind === 'board') {
      const tokens = board.querySelectorAll('.token');
      for (const el of tokens) {
        if (el.dataset.uid === source.uid && el.dataset.kind === source.type) return el;
      }
      return null;
    }
    if (source.kind === 'palette') return cardList.querySelector(`.card-btn[data-card-id="${source.cardId}"]`);
    return rosterList.querySelector(`.roster-card[data-char="${source.charId}"]`);
  }

  function buildDragGhost(source) {
    const el = document.createElement('div');
    if (source.type === 'insight') {
      const card = CARD_MAP.get(source.cardId);
      const cat = CAT[card.tagId];
      const rl = rarityLabel(card);
      let foot;
      if (source.kind === 'board') {
        const ins = ev.insights.find((i) => i.uid === source.uid);
        foot = ins ? `<span class="dg-star">${ICONS.star}${ins.stars}<small>/${ins.starLimit}</small></span>` : '';
      } else {
        foot = `<span class="dg-star dg-cap">${ICONS.star}上限 ${card.starLimit}</span>`;
      }
      el.className = `drag-ghost dg-insight cat-${cat.key}`;
      el.style.setProperty('--rar', card.rarityColor);
      el.innerHTML = `<span class="dg-insight-face">
        <span class="dg-top"><span class="dg-cat">${ICONS[cat.key]}${cat.name}</span><span class="dg-rar">${rl}</span></span>
        <span class="dg-name">${esc(card.name)}</span>
        <span class="dg-bottom">${foot}<span class="dg-float">拖动到棋盘</span></span>
      </span>`;
    } else {
      const meta = CHAR_MAP.get(source.charId);
      el.className = 'drag-ghost dg-char';
      el.style.setProperty('--char', meta.color);
      el.style.setProperty('--char-accent', meta.accent);
      el.innerHTML = `<span class="dg-char-face">
        <span class="dg-char-tag">角色 · 2×2</span>
        <span class="dg-char-num" aria-hidden="true">${charOrder(meta)}</span>
        <span class="dg-char-name">${esc(meta.shortName)}</span>
      </span>`;
    }
    return el;
  }

  function moveDragGhost(d, x, y) {
    if (!d.ghost) return;
    d.ghost.style.left = `${x}px`;
    d.ghost.style.top = `${y}px`;
  }

  // 只有已经放在棋盘上的卡牌（棋盘 token，或编队中已上场的角色）拖到空白处才等于移除；
  // 尚未放置的卡库 / 编队卡拖到空白处仍然是取消。
  function dragIsRemovable(source) {
    return source.kind === 'board' || (source.type === 'char' && !!source.uid);
  }

  function dragRemoveLabel(source) {
    if (source.type === 'insight') {
      const card = CARD_MAP.get(source.cardId);
      return `松手移除「${card ? card.name : '心得卡'}」`;
    }
    const meta = CHAR_MAP.get(source.charId);
    return `松手移除角色「${meta ? meta.name : ''}」`;
  }

  function pointInElement(el, x, y) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function updateDragTarget(d, x, y) {
    const rect = board.getBoundingClientRect();
    let anchor = null;
    if (rect.width > 0 && rect.height > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      const c = clamp(Math.floor((x - rect.left) / rect.width * 6), 0, 5);
      const r = clamp(Math.floor((y - rect.top) / rect.height * 6), 0, 5);
      anchor = E.keyOf(r, c);
    }
    const validBoard = !!(anchor != null && d.valid && d.valid.has(anchor));
    // 心得卡（卡库或棋盘上的）还可以拖到左栏求解器的候选区；角色不接收。
    const overSolver = !!(d.acceptsSolver && pointInElement(solverCard, x, y));
    const valid = validBoard || overSolver;
    // 棋盘外的空白区域：已放置的卡牌松手即移除；未放置的卡牌仍为取消。
    const removeMode = !!d.removable && anchor == null && !overSolver;
    d.anchor = anchor;
    d.overValid = valid;
    d.solverOver = overSolver;
    d.removeMode = removeMode;
    if (d.ghost) {
      d.ghost.classList.toggle('invalid', !valid);
      d.ghost.classList.toggle('valid', valid);
      d.ghost.classList.toggle('can-remove', removeMode);
      const floatEl = d.ghost.querySelector('.dg-float');
      if (floatEl) floatEl.textContent = overSolver ? '松手加入' : '拖动到棋盘';
    }
    solverCard.classList.toggle('drag-over', overSolver);
    document.body.classList.toggle('drag-removing', removeMode);
    if (dragRemoveHint) {
      dragRemoveHint.hidden = !removeMode;
      if (removeMode) dragRemoveHint.textContent = d.removeLabel || '松手移除该卡牌';
    }
    board.querySelectorAll('.cell.drag-hover, .cell.drag-footprint').forEach((cell) => cell.classList.remove('drag-hover', 'drag-footprint'));
    if (d.preview) d.preview.classList.remove('on');
    if (!validBoard) return;
    const r = Math.floor(anchor / 6);
    const c = anchor % 6;
    const hoverCell = board.querySelector(`.cell[data-idx="${anchor}"]`);
    if (hoverCell) hoverCell.classList.add('drag-hover');
    if (sourceIsChar(d)) {
      for (let dr = 0; dr < 2; dr++) {
        for (let dc = 0; dc < 2; dc++) {
          const cell = board.querySelector(`.cell[data-idx="${E.keyOf(r + dr, c + dc)}"]`);
          if (cell) cell.classList.add('drag-footprint');
        }
      }
      if (d.preview) {
        d.preview.style.left = pct(c);
        d.preview.style.top = pct(r);
        d.preview.style.width = pct(2);
        d.preview.style.height = pct(2);
        d.preview.classList.add('on');
      }
    }
  }

  function sourceIsChar(d) { return d.source.type === 'char'; }

  // 窄屏纵向布局下，棋盘在编队/卡库上方；拖到视口上/下边缘时自动滚动页面，
  // 这样触屏也能把卡库里的牌一路拖到棋盘上。桌面无滚动条时这里什么也不会做。
  function stopDragAutoScroll() {
    if (dragScrollRaf) cancelAnimationFrame(dragScrollRaf);
    dragScrollRaf = 0;
    document.body.classList.remove('drag-scroll-up', 'drag-scroll-down');
  }

  function dragAutoScrollTick() {
    dragScrollRaf = 0;
    const d = dragSession;
    if (!d || !d.active) { stopDragAutoScroll(); return; }
    const doc = document.documentElement;
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
    let dir = 0;
    let edge = 0;
    if (maxScroll > 0 && typeof d.lastY === 'number') {
      edge = Math.min(96, window.innerHeight * 0.2);
      if (d.lastY < edge) dir = -1;
      else if (d.lastY > window.innerHeight - edge) dir = 1;
    }
    document.body.classList.toggle('drag-scroll-up', dir === -1);
    document.body.classList.toggle('drag-scroll-down', dir === 1);
    if (dir) {
      const before = window.scrollY;
      const intensity = dir === -1
        ? clamp((edge - d.lastY) / edge, 0.25, 1)
        : clamp((d.lastY - (window.innerHeight - edge)) / edge, 0.25, 1);
      window.scrollBy(0, dir * Math.ceil(DRAG_SCROLL_MAX * intensity));
      if (Math.abs(window.scrollY - before) > 0.5) updateDragTarget(d, d.lastX, d.lastY);
      dragScrollRaf = requestAnimationFrame(dragAutoScrollTick);
    }
  }

  function ensureDragAutoScroll() {
    const doc = document.documentElement;
    if (doc.scrollHeight <= window.innerHeight + 4) return;
    if (!dragScrollRaf) dragScrollRaf = requestAnimationFrame(dragAutoScrollTick);
  }

  function startDrag(d, e) {
    const source = d.source;
    let valid;
    if (source.type === 'insight') {
      if (source.kind === 'board') {
        // 即使没有其他可落点也允许开始拖动：拖到棋盘外空白处即移除。
        // 原位也允许落回：视为取消移动并选中该卡，而不是报错。
        valid = new Set(E.validInsightCells(state, source.uid));
        valid.add(source.origin);
      } else {
        valid = new Set(E.validInsightCells(state));
        // 即使棋盘当前没有空位也允许开始拖动：可以改拖到左栏求解器的候选区。
      }
    } else if (source.uid) {
      // 已上场角色：没有其他 2×2 空位时仍可拖动，拖到棋盘外空白处即下场。
      valid = new Set(E.validCharAnchors(state, source.uid));
      valid.add(source.origin);
    } else {
      if (state.chars.length >= 3) {
        toast('角色最多上场 3 名，请先让一名角色下场', 'warn');
        return false;
      }
      if (state.chars.some((c) => c.charId === source.charId)) {
        toast('该角色已在场上，可直接拖动场上角色移动', 'warn');
        return false;
      }
      valid = new Set(E.validCharAnchors(state));
      if (!valid.size) {
        toast('当前没有可容纳 2×2 角色的已解锁空位，请先解锁格子或调整布局', 'warn');
        return false;
      }
    }

    resetInteraction();
    ui.mode = 'select';
    ui.selected = null;
    ui.selectedCardId = null;
    refreshAll();

    d.active = true;
    d.valid = valid;
    d.anchor = null;
    d.overValid = false;
    d.acceptsSolver = source.type === 'insight';
    d.solverOver = false;
    d.noBoardSpace = source.type === 'insight' && source.kind !== 'board' && valid.size === 0;
    d.removable = dragIsRemovable(source);
    d.removeLabel = d.removable ? dragRemoveLabel(source) : '';
    d.removeMode = false;
    d.sourceEl = findDragSourceEl(source);
    if (d.sourceEl) d.sourceEl.classList.add('drag-source');
    document.body.classList.add('is-dragging');

    valid.forEach((idx) => {
      const cell = board.querySelector(`.cell[data-idx="${idx}"]`);
      if (cell) cell.classList.add('drag-valid');
    });

    if (source.type === 'char') {
      const meta = CHAR_MAP.get(source.charId);
      d.preview = document.createElement('div');
      d.preview.className = 'drag-drop char-drop';
      d.preview.innerHTML = `<div class="drag-drop-face"><span class="drag-drop-big" aria-hidden="true">${charOrder(meta)}</span><span class="drag-drop-name">${esc(meta.shortName)}</span></div>`;
      board.appendChild(d.preview);
    }

    d.ghost = buildDragGhost(source);
    if (d.touch) d.ghost.classList.add('touch');
    document.body.appendChild(d.ghost);
    moveDragGhost(d, e.clientX, e.clientY);
    ensureDragAutoScroll();

    try {
      board.setPointerCapture(d.pointerId);
      d.captured = true;
    } catch (err) { d.captured = false; }
    return true;
  }

  function endDragSession(d) {
    if (!d) return;
    stopDragAutoScroll();
    if (d.captured) {
      try {
        if (!board.hasPointerCapture || board.hasPointerCapture(d.pointerId)) board.releasePointerCapture(d.pointerId);
      } catch (err) { /* ignore */ }
    }
    if (d.ghost) d.ghost.remove();
    if (d.preview) d.preview.remove();
    document.body.classList.remove('is-dragging', 'drag-removing');
    solverCard.classList.remove('drag-over');
    if (dragRemoveHint) dragRemoveHint.hidden = true;
    board.querySelectorAll('.cell.drag-valid, .cell.drag-hover, .cell.drag-footprint').forEach((cell) => cell.classList.remove('drag-valid', 'drag-hover', 'drag-footprint'));
    document.querySelectorAll('.drag-source').forEach((el) => el.classList.remove('drag-source'));
    if (dragSession === d) dragSession = null;
  }

  function cancelDrag(silent) {
    const d = dragSession;
    if (!d) return;
    const wasActive = !!d.active;
    if (wasActive) suppressNextClick = true;
    endDragSession(d);
    if (wasActive && !silent) toast('已取消拖动', 'info');
  }

  function onDragPointerDown(e) {
    if (!modal.hidden || dragSession) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const source = dragSourceFromTarget(target);
    if (!source) return;
    const touch = e.pointerType === 'touch';
    const fromHandle = !!target.closest('[data-drag-handle]');
    // 触屏：棋盘上的卡牌与带把手的卡库/编队卡可直接拖；其余区域保留给列表滚动与点选。
    if (touch && source.kind !== 'board' && !fromHandle) return;
    dragSession = {
      pointerId: e.pointerId,
      pointerType: e.pointerType || 'mouse',
      touch,
      source,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      active: false,
      valid: null,
      anchor: null,
      overValid: false,
      ghost: null,
      preview: null,
      sourceEl: null,
      captured: false,
    };
  }

  function onDragPointerMove(e) {
    const d = dragSession;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.active) {
      const threshold = d.touch ? DRAG_THRESHOLD_TOUCH : DRAG_THRESHOLD_MOUSE;
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < threshold) return;
      if (!startDrag(d, e)) {
        suppressNextClick = true;
        endDragSession(d);
        return;
      }
    }
    if (e.cancelable) e.preventDefault();
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    moveDragGhost(d, e.clientX, e.clientY);
    updateDragTarget(d, e.clientX, e.clientY);
    ensureDragAutoScroll();
  }

  function onDragPointerUp(e) {
    const d = dragSession;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.active) {
      dragSession = null;
      return;
    }
    if (e.cancelable) e.preventDefault();
    suppressNextClick = true;
    updateDragTarget(d, e.clientX, e.clientY);
    const source = d.source;
    const anchor = d.anchor;
    const validBoard = !!(anchor != null && d.valid && d.valid.has(anchor));
    const overBoard = anchor != null;
    const solverOver = !!d.solverOver;
    const noBoardSpace = !!d.noBoardSpace;
    const r = validBoard ? Math.floor(anchor / 6) : 0;
    const c = validBoard ? anchor % 6 : 0;
    endDragSession(d);

    if (solverOver && source.type === 'insight') {
      dropInsightToSolver(source);
      return;
    }

    if (!validBoard) {
      if (!overBoard) {
        // 拖到棋盘外的空白区域：已放置的卡牌等效于移除（走正常移除流程，可撤销/重做）。
        if (source.kind === 'board' && source.type === 'insight') { removeInsight(source.uid); return; }
        if (source.type === 'char' && source.uid) { removeChar(source.uid); return; }
        if (noBoardSpace) { toast('当前没有已解锁的空位，请先解锁格子，或把卡拖入求解器', 'warn'); return; }
        toast('未拖到棋盘上，已取消', 'info');
      } else if (source.type === 'insight') toast('只能放到已解锁且未被占用的格子', 'warn');
      else toast('角色需要完整的 2×2 已解锁空位，且不能与其他卡片重叠', 'warn');
      return;
    }

    if (source.type === 'insight') {
      ui.mode = 'insight';
      ui.movingInsightUid = source.kind === 'board' ? source.uid : null;
      ui.selectedCardId = source.cardId;
      ui.movingCharUid = null;
      ui.pendingCharId = null;
      ui.selected = null;
      placeInsightAt(r, c);
    } else {
      ui.mode = 'char';
      ui.movingCharUid = source.uid || null;
      ui.pendingCharId = source.charId;
      ui.movingInsightUid = null;
      ui.selected = null;
      placeOrMoveChar(r, c);
    }
  }

  /** 把卡库里的心得卡、或棋盘上已有的心得卡拖入左栏求解器的候选区。 */
  function dropInsightToSolver(source) {
    const card = CARD_MAP.get(source.cardId);
    if (!card) return;
    if (source.kind === 'board') {
      const ins = state.insights.find((i) => i.uid === source.uid);
      if (!ins) return;
      // 移入候选区相当于从棋盘取下该卡，但不额外弹出「已移除」，统一给一条合并提示。
      removeInsight(source.uid, true);
    }
    solver.candidates[source.cardId] = (solver.candidates[source.cardId] || 0) + 1;
    saveSolver();
    renderCandidateList();
    setSolverStatus(`已将「${card.name}」加入候选区`, 'ok');
    toast(
      source.kind === 'board'
        ? `已将「${card.name}」从棋盘移入求解器候选区`
        : `已将「${card.name}」加入求解器候选区`,
      'success',
    );
  }

  function onDragPointerCancel(e) {
    const d = dragSession;
    if (!d || e.pointerId !== d.pointerId) return;
    cancelDrag(true);
  }

  function onDragClickCapture(e) {
    if (suppressNextClick) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      suppressNextClick = false;
    }
  }

  /* ───────────── 输入事件 ───────────── */
  function handleCellClick(r, c) {
    const idx = E.keyOf(r, c);
    if (ui.mode === 'select') {
      if (!state.unlocked.includes(idx)) {
        const can = E.unlockableCells(state).includes(idx);
        if (can && state.unlockPoints > 0) { unlockCell(idx); return; }
        ui.selected = { kind: 'cell', idx };
        refreshAll();
        if (can) toast('可解锁格子数不足，请先调整「可解锁格子数」', 'warn');
        return;
      }
      ui.selected = { kind: 'cell', idx };
      refreshAll();
      return;
    }
    if (ui.mode === 'insight') { placeInsightAt(r, c); return; }
    if (ui.mode === 'char') {
      if (!ui.pendingCharId) {
        toast('请先在左侧「作战编队」点击「上场」选择角色', 'warn');
        return;
      }
      placeOrMoveChar(r, c);
      return;
    }
    if (ui.mode === 'remove') toast('这里没有可移除的卡片', 'info');
  }

  function handleTokenClick(kind, uid) {
    if (ui.mode === 'remove') {
      if (kind === 'insight') removeInsight(uid);
      else if (kind === 'char') removeChar(uid);
      return;
    }
    if (ui.mode === 'insight' && kind === 'insight' && ui.movingInsightUid === uid) {
      ui.mode = 'select';
      ui.movingInsightUid = null;
      ui.selected = { kind: 'insight', uid };
      refreshAll();
      return;
    }
    if (ui.mode === 'char' && kind === 'char' && ui.movingCharUid === uid) {
      ui.mode = 'select';
      ui.movingCharUid = null;
      ui.pendingCharId = null;
      ui.selected = { kind: 'char', uid };
      refreshAll();
      return;
    }
    // 其余情况：切回浏览并检视该卡片
    ui.mode = 'select';
    ui.movingInsightUid = null;
    ui.movingCharUid = null;
    ui.pendingCharId = null;
    ui.selected = { kind, uid };
    refreshAll();
  }

  function setUnlockPoints(raw) {
    const cur = state.unlockPoints;
    let n = toInt(raw, cur);
    n = clamp(Math.round(n), 0, E.MAX_UNLOCK_POINTS || 99);
    if (n === cur) { renderUnlockPoints(); return; }
    commit((d) => { d.unlockPoints = n; }, { skipPalette: true, skipRoster: true });
  }

  function adjustUnlock(delta) {
    const cur = state.unlockPoints;
    const n = clamp(cur + delta, 0, E.MAX_UNLOCK_POINTS || 99);
    if (n === cur) {
      toast(delta < 0 ? '可解锁格子数已是 0' : `可解锁格子数已达上限 ${E.MAX_UNLOCK_POINTS || 99}`, 'info');
      return;
    }
    commit((d) => { d.unlockPoints = n; }, { skipPalette: true, skipRoster: true });
  }

  function renderUnlockPoints() {
    if (document.activeElement !== unlockInput || unlockInput.value === '') unlockInput.value = state.unlockPoints;
  }
  function renderUndo() {
    btnUndo.disabled = undoStack.length === 0;
    btnRedo.disabled = redoStack.length === 0;
  }

  /* ───────────── 弹窗 ───────────── */
  function openModal(opt) {
    hideCardHover();
    lastFocus = document.activeElement;
    const eyebrow = modal.querySelector('.modal-eyebrow');
    if (eyebrow) eyebrow.textContent = opt.eyebrow || 'FIELD MANUAL';
    modalTitle.textContent = opt.title;
    modalBody.innerHTML = opt.body;
    modalFoot.innerHTML = opt.footer || '<button class="btn primary" type="button" data-modal="close">关闭</button>';
    modalAction = opt.onConfirm || null;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    const closeBtn = $('modalClose');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }
  function closeModal() {
    if (modal.hidden) return;
    modal.hidden = true;
    modalAction = null;
    document.body.style.overflow = '';
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function askReset() {
    const rm = modeOf();
    const initDesc = rm === 'hefeng'
      ? '左上角 (1,1)~(2,2) 的 2×2'
      : rm === 'village'
        ? '第 3 行第 1–4 列与第 4 行第 3–4 列共 6 格'
        : '中央 2×2';
    openModal({
      eyebrow: 'CONFIRM',
      title: '重置棋盘？',
      body: `<p>将清空当前所有角色、心得卡与属性修改，并恢复初始状态：当前芯盒特性对应的初始已解锁格（${initDesc}）、可解锁格子数 ${E.baseUnlockPointsFor(rm)}，场上没有任何角色或心得卡；当前选择的芯盒特性（${TRAIT_MODE_LABELS[rm]}）保持不变。</p><p style="color:#ffd08a">重置后仍可点击顶栏「撤销」找回当前布阵。</p>`,
      footer: '<button class="btn" type="button" data-modal="close">取消</button><button class="btn danger" type="button" data-modal="confirm">确认重置</button>',
      onConfirm: doReset,
    });
  }

  function doReset() {
    const before = JSON.stringify(state);
    const init = E.createInitialState(modeOf());
    if (before !== JSON.stringify(init)) {
      undoStack.push(before);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      redoStack = [];
      lastCoalesce = null;
      state = init;
    }
    resetInteraction();
    ui.selectedCardId = null;
    ui.filter = 'all';
    ui.search = '';
    cardSearch.value = '';
    syncFilterChips();
    saveState();
    refreshAll();
    toast('棋盘已恢复初始状态', 'success');
  }

  /* ───────────── 求解器 ───────────── */
  function initCandidatePick() {
    candidatePick.innerHTML = CAT_LIST.map((cat) => {
      const cards = DATA.cards.filter((c) => CAT[c.tagId].key === cat.key);
      return `<optgroup label="${esc(cat.name)}">` + cards.map((c) => `<option value="${c.id}">${esc(c.name)} · ${rarityLabel(c)} · #${c.id}</option>`).join('') + '</optgroup>';
    }).join('');
  }

  function renderCandidateList() {
    const entries = Object.keys(solver.candidates).map(Number).filter((id) => CARD_MAP.has(id) && solver.candidates[id] > 0);
    const total = entries.reduce((s, id) => s + solver.candidates[id], 0);
    solverCount.textContent = String(total);
    if (!entries.length) { candidateList.innerHTML = ''; return; }
    candidateList.innerHTML = entries.map((id) => {
      const card = CARD_MAP.get(id);
      const cat = CAT[card.tagId];
      const rl = rarityLabel(card);
      const n = solver.candidates[id];
      return `<div class="candidate-entry cat-${cat.key}" style="--rar:${card.rarityColor}">
        <span class="cand-cat">${ICONS[cat.key]}${cat.name}</span>
        <span class="cand-name" title="${esc(card.name)}">${esc(card.name)}</span>
        <span class="cand-rar">${rl}</span>
        <div class="cand-ctrl">
          <button type="button" data-action="cand-minus" data-card="${id}" aria-label="减少一张">−</button>
          <span class="cand-count">×${n}</span>
          <button type="button" data-action="cand-plus" data-card="${id}" aria-label="增加一张">+</button>
          <button type="button" class="cand-del" data-action="cand-remove" data-card="${id}" aria-label="移除该卡片">${ICONS.trash}</button>
        </div>
      </div>`;
    }).join('');
  }

  function renderSolver() {
    renderCandidateList();
    renderSolverTarget();
    renderSolverMinStars();
    renderSolverPrioChar();
    renderSolverExclude();
  }

  function renderSolverTarget() {
    if (solverTarget) solverTarget.value = solver.target || 'slot1';
  }

  function renderSolverMinStars() {
    if (solverMinStars) solverMinStars.value = String(solver.minStars || 0);
  }

  function renderSolverPrioChar() {
    if (solverPrioChar) solverPrioChar.value = solver.prioChar || '';
  }

  function renderSolverExclude() {
    if (!solverExclude) return;
    const ex = solver.exclude || { role1: [], role2: [], role3: [] };
    solverExclude.innerHTML = CHAR_ORDER.map((cid) => {
      const meta = CHAR_MAP.get(cid);
      const chips = CAT_LIST.map((cat) => {
        const checked = ex[cid] && ex[cid].includes(cat.key);
        return `<label class="exclude-chip cat-${cat.key}${checked ? ' checked' : ''}"><input type="checkbox" data-exclude-char="${cid}" data-exclude-cat="${cat.key}"${checked ? ' checked' : ''}>${esc(cat.name)}</label>`;
      }).join('');
      return `<div class="exclude-row"><span class="exclude-char">${esc(meta.name)}</span><div class="exclude-chips">${chips}</div></div>`;
    }).join('');
  }

  function setSolverStatus(msg, type) {
    solverStatus.textContent = msg || '';
    solverStatus.className = 'solver-status' + (type === 'ok' ? ' ok' : type === 'warn' ? ' warn' : '');
  }

  function candidateAdd() {
    const id = Number(candidatePick.value);
    if (!CARD_MAP.has(id)) return;
    solver.candidates[id] = (solver.candidates[id] || 0) + 1;
    saveSolver();
    renderCandidateList();
  }
  function candidateStep(id, delta) {
    if (!CARD_MAP.has(id)) return;
    const next = (solver.candidates[id] || 0) + delta;
    if (next <= 0) delete solver.candidates[id];
    else solver.candidates[id] = next;
    saveSolver();
    renderCandidateList();
  }
  function candidateRemove(id) {
    delete solver.candidates[id];
    saveSolver();
    renderCandidateList();
  }
  function candidateClear() {
    if (!Object.keys(solver.candidates).length) return;
    solver.candidates = {};
    saveSolver();
    renderCandidateList();
    setSolverStatus('已清空候选区', '');
  }

  /* 截图识别/外部写入：向候选区批量加入心得卡（保留原有候选，可重复累加） */
  function addCardsToCandidates(ids) {
    const list = (Array.isArray(ids) ? ids : [ids])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && CARD_MAP.has(id));
    if (!list.length) return 0;
    list.forEach((id) => {
      solver.candidates[id] = (solver.candidates[id] || 0) + 1;
    });
    saveSolver();
    renderSolver();
    setSolverStatus(`截图识别：已添加 ${list.length} 张心得卡到候选区（原有候选保留）`, 'ok');
    return list.length;
  }

  /* 截图识别/外部写入：将意志 / 逻辑 / 感知写入指定角色（其余属性不变） */
  function addCharacterAttrs(charId, attrs) {
    if (!CHAR_MAP.has(charId) || !attrs) return false;
    const patch = {};
    ATTRS.forEach((a) => {
      if (attrs[a] === null || attrs[a] === undefined || attrs[a] === '') return;
      const n = Number(attrs[a]);
      if (!Number.isFinite(n)) return;
      patch[a] = clamp(Math.round(n), 0, 9999);
    });
    if (!Object.keys(patch).length) return false;
    let changed = false;
    commit((d) => {
      if (!d.roster[charId]) d.roster[charId] = { ...state.roster[charId] };
      ATTRS.forEach((a) => {
        if (patch[a] === undefined) return;
        if (d.roster[charId][a] !== patch[a]) {
          d.roster[charId][a] = patch[a];
          changed = true;
        }
      });
    });
    return changed;
  }
  function setSolverTarget(key) {
    solver.target = key === 'total' ? 'total' : 'slot1';
    saveSolver();
    renderSolverTarget();
  }

  function setSolverMinStars(v) {
    const n = Math.max(0, Math.floor(Number(v) || 0));
    solver.minStars = n;
    saveSolver();
    renderSolverMinStars();
  }

  function setSolverPrioChar(v) {
    solver.prioChar = CHAR_ORDER.includes(v) ? v : '';
    saveSolver();
    renderSolverPrioChar();
  }

  function toggleExclude(charId, catKey, checked) {
    if (!CHAR_ORDER.includes(charId) || !CAT_KEYS.includes(catKey)) return;
    const arr = (solver.exclude[charId] || []).filter((k) => k !== catKey);
    if (checked) arr.push(catKey);
    solver.exclude[charId] = arr;
    saveSolver();
    renderSolverExclude();
  }

  /** 目标属性合计：一号位（slot1）或三名角色总和的 会心值+格挡值+闪避值+破招值。 */
  function attrTotal(res) {
    const chars = res && res.effectiveChars ? res.effectiveChars : [];
    const total = solver.target === 'total';
    let sum = 0;
    chars.forEach((ch) => {
      if (!total && ch.slot !== 1) return;
      const ms = ch.gains && ch.gains.mainStats ? ch.gains.mainStats : {};
      MAIN_ATTR_KEYS.forEach((k) => { sum += Number(ms[k]) || 0; });
    });
    return Math.round(sum * 100) / 100;
  }

  /** 按「仅上下左右四邻相接」的解锁规则，从初始解锁集出发解锁一个 2×2 占地，
   *  返回 { cost, unlocked }：cost 为最少需要解锁的格数（含为连通占地而解锁的中间格），
   *  unlocked 为解锁结束后的格子集合（升序）。用于求解器放置角色时遵守开格规则。 */
  function unlockFootprint(baseUnlocked, fpCells) {
    const base = new Set(baseUnlocked);
    const need = fpCells.filter((k) => !base.has(k));
    const result = new Set(baseUnlocked);
    if (!need.length) return { cost: 0, unlocked: [...result].sort((a, b) => a - b) };

    // 多源 BFS：距离 = 从已解锁集出发需解锁到该格的次数（已解锁格为 0）。
    const dist = new Map();
    const q = [];
    for (const k of baseUnlocked) { dist.set(k, 0); q.push(k); }
    let head = 0;
    while (head < q.length) {
      const k = q[head++];
      const r = Math.floor(k / 6); const c = k % 6;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
        const nr = r + dr; const nc = c + dc;
        if (!E.inBounds(nr, nc)) return;
        const nk = E.keyOf(nr, nc);
        if (!dist.has(nk)) { dist.set(nk, dist.get(k) + 1); q.push(nk); }
      });
    }

    // 部分脚印格已解锁：其余脚印格沿 2×2 块内逐步解锁，成本 = 未解锁脚印格数，无中间格。
    if (need.length < fpCells.length) {
      fpCells.forEach((k) => result.add(k));
      return { cost: need.length, unlocked: [...result].sort((a, b) => a - b) };
    }

    // 全部未解锁：最近入口格 + 其余 3 格；回溯入口路径得到中间格。
    let entry = need[0];
    for (const k of need) if (dist.get(k) < dist.get(entry)) entry = k;
    const dmin = dist.get(entry);
    let cur = entry;
    while (dist.get(cur) > 0) {
      result.add(cur);
      const r = Math.floor(cur / 6); const c = cur % 6;
      let nxt = null;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
        const nr = r + dr; const nc = c + dc;
        if (!E.inBounds(nr, nc)) return;
        const nk = E.keyOf(nr, nc);
        if (dist.get(nk) === dist.get(cur) - 1 && (nxt === null || nk < nxt)) nxt = nk;
      });
      cur = nxt;
    }
    fpCells.forEach((k) => result.add(k));
    return { cost: dmin + (fpCells.length - 1), unlocked: [...result].sort((a, b) => a - b) };
  }

  /** 求解（星星）：先重置已解锁格子/角色/心得卡，再自动开格并放置候选卡，使总星最高；
   *  至少放置一名角色（角色通过共鸣与芯盒特性影响总星，也参与搜索）。
   *  预算按「当前剩余点 + 已多开格数」重构，重复点击结果一致。 */
  let starSolving = false;
  function runSolver() {
    if (starSolving) return;
    resetInteraction();
    const avail = Object.keys(solver.candidates).map(Number).filter((id) => CARD_MAP.has(id) && solver.candidates[id] > 0);
    if (!avail.length) {
      toast('候选区为空，请先加入心得卡', 'warn');
      setSolverStatus('候选区为空', 'warn');
      return;
    }
    starSolving = true;
    setSolverStatus('求解中…', '');
    setTimeout(() => {
      try { solveStarsNow(avail); }
      finally { starSolving = false; }
    }, 30);
  }

  function solveStarsNow(avail) {
    const baseSet = new Set(modeInitialCells());
    const extraUnlocked = state.unlocked.filter((k) => !baseSet.has(k)).length;
    const budget = state.unlockPoints + extraUnlocked;
    const SPECIAL = modeSpecialSet();
    const cellOf = (idx) => ({ r: Math.floor(idx / 6), c: idx % 6 });
    const fpKeys = (r, c) => [E.keyOf(r, c), E.keyOf(r, c + 1), E.keyOf(r + 1, c), E.keyOf(r + 1, c + 1)];
    const footprintOf = (ch) => E.charFootprintKeys(ch);

    const anchors = [];
    for (let r = 0; r <= 4; r += 1) for (let c = 0; c <= 4; c += 1) {
      const cells = fpKeys(r, c);
      anchors.push({ r, c, cost: unlockFootprint(baseSet, cells).cost, cells });
    }
    const overlaps = (a, b) => a.cells.some((k) => b.cells.includes(k));

    // 布局覆盖率评分：目标相邻格（正交邻居，排除角色占地）越多、落在特殊格越多越好。
    const targetCellsFor = (chars) => {
      const allFoot = new Set(chars.flatMap((ch) => fpKeys(ch.r, ch.c)));
      const out = new Set();
      chars.forEach((ch) => fpKeys(ch.r, ch.c).forEach((k) => {
        const { r, c } = cellOf(k);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
          const nr = r + dr; const nc = c + dc;
          if (!E.inBounds(nr, nc)) return;
          const nk = E.keyOf(nr, nc);
          if (!allFoot.has(nk)) out.add(nk);
        });
      }));
      return Array.from(out);
    };
    const tcScore = (tc) => tc.length * 1000 + tc.filter((k) => SPECIAL.has(k)).length * 100;
    const cfgScore = (cfg) => tcScore(targetCellsFor(cfg.chars));

    const g1 = []; const g2 = []; const g3 = [];
    for (const a of anchors) if (a.cost <= budget) g1.push({ chars: [{ r: a.r, c: a.c }], cost: a.cost });
    for (const a of anchors) for (const b of anchors) {
      if (a === b || overlaps(a, b)) continue;
      const cost = a.cost + b.cost; if (cost > budget) continue;
      g2.push({ chars: [{ r: a.r, c: a.c }, { r: b.r, c: b.c }], cost });
    }
    for (const a of anchors) for (const b of anchors) for (const c of anchors) {
      if (a === b || b === c || a === c || overlaps(a, b) || overlaps(b, c) || overlaps(a, c)) continue;
      const cost = a.cost + b.cost + c.cost; if (cost > budget) continue;
      g3.push({ chars: [{ r: a.r, c: a.c }, { r: b.r, c: b.c }, { r: c.r, c: c.c }], cost });
    }
    g3.sort((x, y) => cfgScore(y) - cfgScore(x) || x.cost - y.cost);
    g2.sort((x, y) => cfgScore(y) - cfgScore(x) || x.cost - y.cost);
    const configs = [...g3.slice(0, 30), ...g2.slice(0, 20), ...g1];

    const pool = {};
    avail.forEach((id) => { pool[id] = solver.candidates[id]; });
    const totalCards = avail.reduce((sum, id) => sum + solver.candidates[id], 0);
    const mk = (st) => ({ ...st, unlocked: st.unlocked.slice(), chars: st.chars.slice(), insights: st.insights.slice() });
    let uidC = 0;

    // 单布局：贪心填卡，每步取总星最高者（开格优先特殊格，平手取更小 cardId、更小格）。
    const solveConfig = (cfg) => {
      const chars = cfg.chars.map((a, i) => ({ uid: '__c' + i, charId: CHAR_ORDER[i], r: a.r, c: a.c }));
      const unlocked = new Set(baseSet);
      let spent = 0;
      cfg.chars.forEach((a) => {
        const r = unlockFootprint([...unlocked], fpKeys(a.r, a.c));
        r.unlocked.forEach((k) => unlocked.add(k));
        spent += r.cost;
      });
      const rem = budget - spent;
      const unlockedArr = [...unlocked].sort((a, b) => a - b);
      let st = { ...state, unlockPoints: rem, unlocked: unlockedArr, chars, insights: [] };
      let p = { ...pool };
      let guard = 0;
      while (guard < totalCards) {
        guard += 1;
        const types = Object.keys(p).map(Number).filter((id) => p[id] > 0);
        if (!types.length) break;
        const valid = E.validInsightCells(st);
        const unlockable = st.unlockPoints > 0 ? E.unlockableCells(st) : [];
        const cells = Array.from(new Set(valid.concat(unlockable)));
        cells.sort((x, y) => (SPECIAL.has(y) ? 1 : 0) - (SPECIAL.has(x) ? 1 : 0) || x - y);
        let bc = null;
        for (const id of types) {
          for (const idx of cells) {
            const needsUnlock = !valid.includes(idx);
            if (needsUnlock && st.unlockPoints <= 0) continue;
            const ch = mk(st);
            if (needsUnlock) { ch.unlocked.push(idx); ch.unlockPoints = Math.max(0, ch.unlockPoints - 1); }
            ch.insights.push({ uid: '__s' + (uidC++), cardId: id, r: Math.floor(idx / 6), c: idx % 6, level: 1 });
            const np = { ...p }; np[id] -= 1;
            const ts = E.evaluate(ch, DATA).totalStars;
            const cand = { st: ch, pool: np, ts, cardId: id, cell: idx };
            if (!bc || cand.ts > bc.ts || (cand.ts === bc.ts && cand.cardId < bc.cardId) ||
                (cand.ts === bc.ts && cand.cardId === bc.cardId && cand.cell < bc.cell)) bc = cand;
          }
        }
        if (!bc) break;
        st = bc.st; p = bc.pool;
      }
      return { st, pool: p };
    };

    let best = null;
    for (const cfg of configs) {
      const r = solveConfig(cfg);
      const stars = E.evaluate(r.st, DATA).totalStars;
      if (!best || stars > best.stars) best = { st: r.st, pool: r.pool, stars };
    }

    if (!best || !best.st.chars.length) {
      toast('未能求解（棋盘已满或点数不足）', 'warn');
      setSolverStatus('无方案', 'warn');
      return;
    }

    const finalUnlocked = best.st.unlocked.slice().sort((a, b) => a - b);
    const charPlaced = best.st.chars.map((ch) => ({ charId: ch.charId, r: ch.r, c: ch.c }));
    const placements = best.st.insights.map((ins) => ({ cardId: ins.cardId, r: ins.r, c: ins.c }));
    const ok = commit((d) => {
      d.chars = [];
      d.insights = [];
      d.unlocked = finalUnlocked;
      d.unlockPoints = best.st.unlockPoints;
      charPlaced.forEach((p) => { d.chars.push({ uid: nextUid('char', d), charId: p.charId, r: p.r, c: p.c }); });
      placements.forEach((p) => { d.insights.push({ uid: nextUid('ins', d), cardId: p.cardId, r: p.r, c: p.c, level: 1 }); });
    });
    if (!ok) {
      toast('求解未生效（棋盘无变化）', 'warn');
      return;
    }
    const ts = ev ? ev.totalStars : 0;
    setSolverStatus(`已开 ${finalUnlocked.length - baseSet.size} 格 · 角色 ${charPlaced.length} · 卡 ${placements.length} · 总星 ${ts}★`, 'ok');
    toast(`求解完成：放置 ${charPlaced.length} 名角色 + ${placements.length} 张心得卡，当前总星 ${ts}★`, 'success');
  }

  /** 求解（属性）：清空当前角色与心得卡，依据「可解锁格子数」开格，并重新放置角色与心得卡，
   *  在「满足最低星星」的前提下，使「一号位」（或总和）角色获得的 会心值+格挡值+闪避值+破招值 最高；
   *  尊重排除选项与「属性优先角色」相邻偏好。
   *  算法：确定性分阶段搜索——枚举角色布局 → beam 填目标相邻格 → 贪心补支援格。
   *  预算按「当前剩余点 + 已多开的格数」重构，因此重复点击结果完全一致。 */
  let attrSolving = false;
  function runAttrSolver() {
    if (attrSolving) return;
    resetInteraction();
    const avail = Object.keys(solver.candidates).map(Number).filter((id) => CARD_MAP.has(id) && solver.candidates[id] > 0);
    if (!avail.length) {
      toast('候选区为空，请先加入心得卡', 'warn');
      setSolverStatus('候选区为空', 'warn');
      return;
    }
    attrSolving = true;
    setSolverStatus('求解中…', '');
    // 先让状态渲染，再执行同步搜索（约 1–3 秒）。
    setTimeout(() => {
      try {
        solveAttrNow(avail);
      } finally {
        attrSolving = false;
      }
    }, 30);
  }

  function solveAttrNow(avail) {
    const ex = solver.exclude || { role1: [], role2: [], role3: [] };
    const totalTarget = solver.target === 'total';
    const minStars = solver.minStars || 0;
    const prioChar = solver.prioChar || '';

    // 预算重构：剩余点 + 已额外开放格数 = 可支配总点数（保证重复求解一致）。
    const baseSet = new Set(modeInitialCells());
    const extraUnlocked = state.unlocked.filter((k) => !baseSet.has(k)).length;
    const budget = state.unlockPoints + extraUnlocked;

    const cellOf = (idx) => ({ r: Math.floor(idx / 6), c: idx % 6 });
    const fpKeys = (r, c) => [E.keyOf(r, c), E.keyOf(r, c + 1), E.keyOf(r + 1, c), E.keyOf(r + 1, c + 1)];
    const footprintOf = (ch) => E.charFootprintKeys(ch);
    const SPECIAL = modeSpecialSet();

    // 属性优先角色相邻偏好：索引格是否与 prioChar 角色 2×2 占地正交相邻（用于平手判定）。
    const prioCellBonus = (st, idx) => {
      if (!prioChar) return 0;
      const { r, c } = cellOf(idx);
      return st.chars.some((ch) => ch.charId === prioChar && footprintOf(ch).some((k) => {
        const rr = Math.floor(k / 6); const cc = k % 6;
        return Math.abs(rr - r) + Math.abs(cc - c) === 1;
      })) ? 1 : 0;
    };

    // 目标相邻格：目标角色 2×2 占地的正交邻居（排除所有角色占地）。
    const targetCellsFor = (chars) => {
      const t = totalTarget ? chars : chars.slice(0, 1);
      const allFoot = new Set(chars.flatMap((ch) => footprintOf(ch)));
      const out = new Set();
      t.forEach((ch) => {
        footprintOf(ch).forEach((k) => {
          const { r, c } = cellOf(k);
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
            const nr = r + dr; const nc = c + dc;
            if (!E.inBounds(nr, nc)) return;
            const nk = E.keyOf(nr, nc);
            if (!allFoot.has(nk)) out.add(nk);
          });
        });
      });
      return Array.from(out);
    };

    const charNeighborsOf = (st, idx) => {
      const { r, c } = cellOf(idx);
      return st.chars.filter((ch) => footprintOf(ch).some((k) => {
        const rr = Math.floor(k / 6); const cc = k % 6;
        return Math.abs(rr - r) + Math.abs(cc - c) === 1;
      }));
    };
    const cellAllowed = (st, idx, card) => {
      const catKey = CAT[card.tagId].key;
      return charNeighborsOf(st, idx).every((ch) => !(ex[ch.charId] && ex[ch.charId].includes(catKey)));
    };

    // 全部 2×2 锚点（含解锁成本）。
    const anchors = [];
    for (let r = 0; r <= 4; r += 1) {
      for (let c = 0; c <= 4; c += 1) {
        const cells = fpKeys(r, c);
        anchors.push({ r, c, cost: unlockFootprint(baseSet, cells).cost, cells });
      }
    }
    const overlaps = (a, b) => a.cells.some((k) => b.cells.includes(k));

    // 生成角色布局配置（chars 为 {r,c} 列表，charId 按 CHAR_ORDER 顺序推导）。
    const configs = [];
    if (!totalTarget) {
      // 一号位：枚举角色1位置；角色2/3 取「不阻挡角色1目标格」的最小成本位（K=2/3 用于触发当前芯盒特性，如区域骑士或合锋破阵）。
      for (const a of anchors) {
        if (a.cost > budget) continue;
        const t1 = new Set(targetCellsFor([{ r: a.r, c: a.c }]));
        configs.push({ chars: [{ r: a.r, c: a.c }], cost: a.cost, tc: targetCellsFor([{ r: a.r, c: a.c }]) });
        let b2 = null;
        for (const b of anchors) {
          if (b === a || overlaps(a, b) || b.cells.some((k) => t1.has(k))) continue;
          if (a.cost + b.cost > budget) continue;
          if (!b2 || b.cost < b2.cost || (b.cost === b2.cost && (b.r < b2.r || (b.r === b2.r && b.c < b2.c)))) b2 = b;
        }
        if (b2) configs.push({ chars: [{ r: a.r, c: a.c }, { r: b2.r, c: b2.c }], cost: a.cost + b2.cost, tc: targetCellsFor([{ r: a.r, c: a.c }, { r: b2.r, c: b2.c }]) });
        let b3 = null; let c3 = null;
        for (const b of anchors) {
          if (b === a || overlaps(a, b) || b.cells.some((k) => t1.has(k))) continue;
          for (const c of anchors) {
            if (c === a || c === b || overlaps(a, c) || overlaps(b, c) || c.cells.some((k) => t1.has(k))) continue;
            const cost = a.cost + b.cost + c.cost;
            if (cost > budget) continue;
            if (!b3 || b.cost + c.cost < b3.cost + c3.cost) { b3 = b; c3 = c; }
          }
        }
        if (b3 && c3) configs.push({ chars: [{ r: a.r, c: a.c }, { r: b3.r, c: b3.c }, { r: c3.r, c: c3.c }], cost: a.cost + b3.cost + c3.cost, tc: targetCellsFor([{ r: a.r, c: a.c }, { r: b3.r, c: b3.c }, { r: c3.r, c: c3.c }]) });
      }
    } else {
      // 总和：K=3 / K=2 按目标格覆盖（格数优先、特殊格次之）排序取头部，K=1 全部保留。
      const tcScore = (tc) => tc.length * 1000 + tc.filter((k) => SPECIAL.has(k)).length * 100;
      const g1 = []; const g2 = []; const g3 = [];
      for (const a of anchors) if (a.cost <= budget) g1.push({ chars: [{ r: a.r, c: a.c }], cost: a.cost, tc: targetCellsFor([{ r: a.r, c: a.c }]) });
      for (const a of anchors) for (const b of anchors) {
        if (a === b || overlaps(a, b)) continue;
        const cost = a.cost + b.cost; if (cost > budget) continue;
        g2.push({ chars: [{ r: a.r, c: a.c }, { r: b.r, c: b.c }], cost, tc: targetCellsFor([{ r: a.r, c: a.c }, { r: b.r, c: b.c }]) });
      }
      for (const a of anchors) for (const b of anchors) for (const c of anchors) {
        if (a === b || b === c || a === c || overlaps(a, b) || overlaps(b, c) || overlaps(a, c)) continue;
        const cost = a.cost + b.cost + c.cost; if (cost > budget) continue;
        g3.push({ chars: [{ r: a.r, c: a.c }, { r: b.r, c: b.c }, { r: c.r, c: c.c }], cost, tc: targetCellsFor([{ r: a.r, c: a.c }, { r: b.r, c: b.c }, { r: c.r, c: c.c }]) });
      }
      g3.sort((x, y) => tcScore(y.tc) - tcScore(x.tc) || x.cost - y.cost);
      g2.sort((x, y) => tcScore(y.tc) - tcScore(x.tc) || x.cost - y.cost);
      g3.slice(0, 30).forEach((c) => configs.push(c));
      g2.slice(0, 20).forEach((c) => configs.push(c));
      g1.forEach((c) => configs.push(c));
    }

    const pool = {};
    avail.forEach((id) => { pool[id] = solver.candidates[id]; });
    const totalCards = avail.reduce((sum, id) => sum + solver.candidates[id], 0);
    const mk = (st) => ({ ...st, unlocked: st.unlocked.slice(), chars: st.chars.slice(), insights: st.insights.slice() });
    const scOf = (st) => attrTotal(E.evaluate(st, DATA));
    let uidC = 0;

    // 单布局求解：Phase A beam 填目标相邻格，Phase B 贪心补支援格（抬总星 → 共鸣/骑士 → 相邻卡星级）。
    const solveConfig = (cfg) => {
      const chars = cfg.chars.map((a, i) => ({ uid: '__c' + i, charId: CHAR_ORDER[i], r: a.r, c: a.c }));
      const unlocked = new Set(baseSet);
      let spent = 0;
      cfg.chars.forEach((a) => {
        const r = unlockFootprint([...unlocked], fpKeys(a.r, a.c));
        r.unlocked.forEach((k) => unlocked.add(k));
        spent += r.cost;
      });
      const rem = budget - spent;
      const unlockedArr = [...unlocked].sort((a, b) => a - b);
      const base = { ...state, unlockPoints: rem, unlocked: unlockedArr, chars, insights: [] };
      const targetSet = new Set(cfg.tc);
      const B = totalTarget ? 2 : 3;
      let beam = [{ st: base, pool: { ...pool } }];

      // Phase A：beam 填目标相邻格，最大化目标属性。
      for (let d = 0; d < Math.min(targetSet.size, totalCards); d += 1) {
        const cands = [];
        for (const node of beam) {
          const s = node.st;
          const types = Object.keys(node.pool).map(Number).filter((id) => node.pool[id] > 0);
          if (!types.length) continue;
          const valid = E.validInsightCells(s);
          const unlockable = s.unlockPoints > 0 ? E.unlockableCells(s) : [];
          const cells = Array.from(new Set(valid.concat(unlockable))).filter((idx) => targetSet.has(idx));
          cells.sort((x, y) => (SPECIAL.has(y) ? 1 : 0) - (SPECIAL.has(x) ? 1 : 0) || x - y);
          for (const id of types) {
            const card = CARD_MAP.get(id);
            for (const idx of cells) {
              if (!cellAllowed(s, idx, card)) continue;
              const needsUnlock = !valid.includes(idx);
              if (needsUnlock && s.unlockPoints <= 0) continue;
              const ch = mk(s);
              if (needsUnlock) { ch.unlocked.push(idx); ch.unlockPoints = Math.max(0, ch.unlockPoints - 1); }
              ch.insights.push({ uid: '__s' + (uidC++), cardId: id, r: Math.floor(idx / 6), c: idx % 6, level: 1 });
              const np = { ...node.pool }; np[id] -= 1;
              const res = E.evaluate(ch, DATA);
              cands.push({ st: ch, pool: np, score: attrTotal(res), ts: res.totalStars, prio: prioCellBonus(ch, idx), cardId: id, cell: idx });
            }
          }
        }
        if (!cands.length) break;
        cands.sort((a, b) => b.score - a.score || b.ts - a.ts || b.prio - a.prio || a.cardId - b.cardId || a.cell - b.cell);
        beam = cands.slice(0, B).map((c) => ({ st: c.st, pool: c.pool }));
      }
      let core = beam[0];
      for (const n of beam) if (scOf(n.st) > scOf(core.st)) core = n;
      let best = { st: mk(core.st), pool: { ...core.pool }, score: scOf(core.st) };

      // Phase B：贪心补支援格，优先抬总星（目标属性相同则取总星更高者）。
      // 四属性合计随加卡单调不减，故最后返回填满的 node（比 best 更满、属性不更低），
      // 把剩余可解锁格与卡都用满，避免留下「可解锁却不放置」的空格。
      let node = { st: mk(best.st), pool: { ...best.pool }, score: best.score };
      let guard = 0;
      while (guard < totalCards) {
        guard += 1;
        const s = node.st;
        const types = Object.keys(node.pool).map(Number).filter((id) => node.pool[id] > 0);
        if (!types.length) break;
        const valid = E.validInsightCells(s);
        const unlockable = s.unlockPoints > 0 ? E.unlockableCells(s) : [];
        const cells = Array.from(new Set(valid.concat(unlockable)));
        cells.sort((x, y) => (SPECIAL.has(y) ? 1 : 0) - (SPECIAL.has(x) ? 1 : 0) || x - y);
        let bc = null;
        for (const id of types) {
          const card = CARD_MAP.get(id);
          for (const idx of cells) {
            if (!cellAllowed(s, idx, card)) continue;
            const needsUnlock = !valid.includes(idx);
            if (needsUnlock && s.unlockPoints <= 0) continue;
            const ch = mk(s);
            if (needsUnlock) { ch.unlocked.push(idx); ch.unlockPoints = Math.max(0, ch.unlockPoints - 1); }
            ch.insights.push({ uid: '__s' + (uidC++), cardId: id, r: Math.floor(idx / 6), c: idx % 6, level: 1 });
            const np = { ...node.pool }; np[id] -= 1;
            const res = E.evaluate(ch, DATA);
            const cand = { st: ch, pool: np, score: attrTotal(res), ts: res.totalStars, prio: prioCellBonus(ch, idx), cardId: id, cell: idx };
            if (!bc || cand.score > bc.score ||
                (cand.score === bc.score && cand.ts > bc.ts) ||
                (cand.score === bc.score && cand.ts === bc.ts && cand.prio > bc.prio) ||
                (cand.score === bc.score && cand.ts === bc.ts && cand.prio === bc.prio && cand.cardId < bc.cardId)) bc = cand;
          }
        }
        if (!bc) break;
        node = { st: bc.st, pool: bc.pool, score: bc.score };
        if (bc.score > best.score) best = { st: bc.st, pool: bc.pool, score: bc.score };
      }
      // best 是本条贪心路径上的目标属性峰值；若走到最后仍不劣于峰值（四属性持平），
      // 返回更满的 node 用尽剩余格与卡，否则返回峰值避免“相邻没有心得卡”类负面联动被覆盖。
      return node.score >= best.score ? node : best;
    };

    // 横向比较所有布局：先满足「最低星星」，再取目标属性最高；未满足时取可达最高星。
    let best = null;
    let maxStarsSeen = 0;
    for (const cfg of configs) {
      const r = solveConfig(cfg);
      const stars = E.evaluate(r.st, DATA).totalStars;
      if (stars > maxStarsSeen) maxStarsSeen = stars;
      const sat = stars >= minStars ? 1 : 0;
      const cand = { st: r.st, pool: r.pool, score: r.score, stars, sat };
      if (!best) { best = cand; continue; }
      let better = false;
      if (cand.sat !== best.sat) better = cand.sat > best.sat;
      else if (cand.sat === 1) better = cand.score > best.score || (cand.score === best.score && cand.stars > best.stars);
      else better = cand.stars > best.stars || (cand.stars === best.stars && cand.score > best.score);
      if (better) best = cand;
    }

    if (!best || !best.st.chars.length) {
      toast('未能求解出可放置的角色', 'warn');
      setSolverStatus('无方案', 'warn');
      return;
    }

    if (minStars > 0 && best.sat === 0) {
      toast(`无法达到最低星星 ${minStars}★（当前候选与点数最高可达 ${maxStarsSeen}★）`, 'warn');
      setSolverStatus(`最低星星 ${minStars}★ 未满足 · 最高可达 ${maxStarsSeen}★`, 'warn');
      return;
    }

    const { st: finalDraft, score: finalScore, stars: finalStars } = best;
    const sortedUnlocked = finalDraft.unlocked.slice().sort((a, b) => a - b);
    const charPlaced = finalDraft.chars.map((ch) => ({ charId: ch.charId, r: ch.r, c: ch.c }));
    const placements = finalDraft.insights.map((ins) => ({ cardId: ins.cardId, r: ins.r, c: ins.c }));
    const ok = commit((d) => {
      d.chars = [];
      d.insights = [];
      d.unlocked = sortedUnlocked;
      d.unlockPoints = finalDraft.unlockPoints;
      charPlaced.forEach((p) => { d.chars.push({ uid: nextUid('char', d), charId: p.charId, r: p.r, c: p.c }); });
      placements.forEach((p) => { d.insights.push({ uid: nextUid('ins', d), cardId: p.cardId, r: p.r, c: p.c, level: 1 }); });
    });
    if (!ok) {
      toast('求解未生效（棋盘无变化）', 'warn');
      return;
    }
    const targetLabel = totalTarget ? '总和' : '一号位';
    const starNote = minStars > 0 ? ` · 总星 ${finalStars}★（≥${minStars}★）` : ` · 总星 ${finalStars}★`;
    setSolverStatus(`已部署 ${charPlaced.length} 名角色 + ${placements.length} 张心得卡 · ${targetLabel}属性 ${finalScore}${starNote}`, 'ok');
    toast(`求解完成：${targetLabel}会心/格挡/闪避/破招合计 ${finalScore}`, 'success');
  }

  /** 重置（心得卡）：只清空场上已放置的心得卡，角色、格子与候选区都保持不变。 */
  function solverReset() {
    if (!state.insights.length) {
      toast('场上没有已放置的心得卡可清空', 'info');
      return;
    }
    resetInteraction();
    const total = state.insights.length;
    const ok = commit((d) => { d.insights = []; });
    if (ok) {
      setSolverStatus(`已清空 ${total} 张已放置的心得卡（候选区不变）`, '');
      toast(`已清空 ${total} 张已放置的心得卡，候选区数量不变`, 'success');
    }
  }

  /** 重置（格子）：清空已放置的心得卡，把额外开放的格子恢复为当前芯盒特性的初始 2×2，
   *  按关闭的格数退回可解锁计数；仍完全位于初始 2×2 的角色保留，其余角色因所在格关闭而移除。 */
  function gridReset() {
    const base = new Set(modeInitialCells());
    const extra = state.unlocked.filter((k) => !base.has(k));
    const closed = extra.length;
    if (!state.insights.length && !closed) {
      toast('没有已放置的心得卡或额外开放的格子可重置', 'info');
      return;
    }
    resetInteraction();
    const insightsCleared = state.insights.length;
    const charsBefore = state.chars.length;
    const maxPoints = E.MAX_UNLOCK_POINTS || 99;
    // 实际退回的点数不能超过上限，status 里显示的是「本次增加量」而不是结算后的总数。
    const added = Math.max(0, Math.min(closed, maxPoints - state.unlockPoints));
    const ok = commit((d) => {
      d.insights = [];
      d.unlocked = [...base];
      d.chars = d.chars.filter((ch) => E.charFootprintKeys(ch).every((k) => base.has(k)));
      d.unlockPoints = state.unlockPoints + added;
    });
    if (ok) {
      const charsRemoved = charsBefore - state.chars.length;
      const capped = added < closed;
      const finalPoints = state.unlockPoints;
      const parts = [];
      if (insightsCleared) parts.push(`清空 ${insightsCleared} 张心得卡`);
      if (closed) parts.push(`关闭 ${closed} 个已开放格子`);
      if (closed) parts.push(`可解锁格子数 +${added}${capped ? `（已达上限 ${finalPoints}）` : ''}`);
      if (charsRemoved) parts.push(`移除 ${charsRemoved} 名位于关闭格子上的角色`);
      const msg = `已${parts.join('，')}`;
      setSolverStatus(msg, 'ok');
      toast(msg, 'success');
    }
  }

  /* ───────────── 事件绑定 ───────────── */
  function bindEvents() {
    /* 顶栏 */
    btnUndo.addEventListener('click', undo);
    btnRedo.addEventListener('click', redo);
    $('btnReset').addEventListener('click', askReset);
    if (traitSwitch) {
      traitSwitch.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-trait-mode]');
        if (btn) setTraitMode(btn.dataset.traitMode);
      });
    }

    /* 解锁点数 */
    $('btnUnlockMinus').addEventListener('click', () => adjustUnlock(-1));
    $('btnUnlockPlus').addEventListener('click', () => adjustUnlock(1));
    unlockInput.addEventListener('change', () => setUnlockPoints(unlockInput.value));
    unlockInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); unlockInput.blur(); }
    });
    unlockInput.addEventListener('blur', () => { unlockInput.value = state.unlockPoints; });

    /* 左栏编队 */
    rosterList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.action;
      if (action === 'attr-step') {
        stepAttr(btn.dataset.char, btn.dataset.attr, Number(btn.dataset.delta));
      } else if (action === 'deploy-char') {
        enterDeploy(btn.dataset.char);
      } else if (action === 'move-char') {
        const ch = state.chars.find((c) => c.charId === btn.dataset.char);
        if (ch) enterMoveChar(ch.uid);
      } else if (action === 'remove-char') {
        const ch = state.chars.find((c) => c.charId === btn.dataset.char);
        if (ch) removeChar(ch.uid);
      }
    });
    rosterList.addEventListener('input', (e) => {
      const inp = e.target.closest('[data-attr-input]');
      if (!inp) return;
      const raw = String(inp.value).trim();
      if (raw === '' || !/^-?\d+$/.test(raw)) return;
      const n = clamp(Math.round(parseInt(raw, 10)), 0, 9999);
      applyAttrEdit(inp.dataset.char, inp.dataset.attr, n);
    });
    rosterList.addEventListener('change', (e) => {
      const inp = e.target.closest('[data-attr-input]');
      if (inp) finalizeAttrInput(inp);
    });
    rosterList.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('[data-attr-input]')) {
        e.preventDefault();
        e.target.blur();
      }
    });

    /* 模式栏 */
    modeBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.mode-btn');
      if (btn) setMode(btn.dataset.mode);
    });

    /* 棋盘 */
    board.addEventListener('click', (e) => {
      const token = e.target.closest('.token');
      if (token) { handleTokenClick(token.dataset.kind, token.dataset.uid); return; }
      const cell = e.target.closest('.cell');
      if (!cell) return;
      handleCellClick(Number(cell.dataset.r), Number(cell.dataset.c));
    });
    board.addEventListener('pointerover', (e) => {
      if (ui.mode !== 'char') return;
      const cell = e.target.closest('.cell.anchor-ok');
      if (!cell) return;
      hoverAnchor = Number(cell.dataset.anchor);
      updateGhost();
    });
    board.addEventListener('pointerout', (e) => {
      if (ui.mode !== 'char') return;
      const cell = e.target.closest('.cell.anchor-ok');
      if (!cell) return;
      if (e.relatedTarget && cell.contains(e.relatedTarget)) return;
      if (hoverAnchor === Number(cell.dataset.anchor)) {
        hoverAnchor = null;
        updateGhost();
      }
    });
    board.addEventListener('pointerleave', () => {
      if (hoverAnchor != null) { hoverAnchor = null; updateGhost(); }
    });

    /* 检视面板按钮 */
    inspector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      const a = btn.dataset.action;
      if (a === 'move-insight') enterMoveInsight(btn.dataset.uid);
      else if (a === 'remove-insight') removeInsight(btn.dataset.uid);
      else if (a === 'move-char') enterMoveChar(btn.dataset.uid);
      else if (a === 'remove-char') removeChar(btn.dataset.uid);
      else if (a === 'unlock-cell') unlockCell(Number(btn.dataset.idx));
      else if (a === 'set-level') setInsightLevel(btn.dataset.uid, Number(btn.dataset.level));
    });

    /* 卡库 */
    filterRow.addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip) return;
      ui.filter = chip.dataset.filter;
      syncFilterChips();
      renderCardList(true);
    });
    cardSearch.addEventListener('input', () => {
      ui.search = cardSearch.value;
      renderCardList(true);
    });
    cardList.addEventListener('click', (e) => {
      const btn = e.target.closest('.card-btn');
      if (btn) selectCard(Number(btn.dataset.cardId));
    });

    /* 求解器 */
    $('btnCandidateAdd').addEventListener('click', candidateAdd);
    $('btnCandidateClear').addEventListener('click', candidateClear);
    $('btnSolve').addEventListener('click', runSolver);
    $('btnSolveAttr').addEventListener('click', runAttrSolver);
    $('btnSolverReset').addEventListener('click', solverReset);
    $('btnGridReset').addEventListener('click', gridReset);
    candidateList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      const id = Number(btn.dataset.card);
      const a = btn.dataset.action;
      if (a === 'cand-minus') candidateStep(id, -1);
      else if (a === 'cand-plus') candidateStep(id, 1);
      else if (a === 'cand-remove') candidateRemove(id);
    });
    solverTarget.addEventListener('change', () => setSolverTarget(solverTarget.value));
    solverMinStars.addEventListener('change', () => setSolverMinStars(solverMinStars.value));
    solverMinStars.addEventListener('input', () => { solverMinStars.value = solverMinStars.value.replace(/[^0-9]/g, ''); });
    solverPrioChar.addEventListener('change', () => setSolverPrioChar(solverPrioChar.value));
    solverExclude.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-exclude-char][data-exclude-cat]');
      if (!cb) return;
      toggleExclude(cb.dataset.excludeChar, cb.dataset.excludeCat, cb.checked);
    });

    /* 悬浮预览：棋盘上的心得卡 / 卡库中的心得卡 */
    window.addEventListener('pointerover', handleHoverOver);
    window.addEventListener('pointermove', handleHoverMove, { passive: true });
    window.addEventListener('pointerout', handleHoverOut);
    window.addEventListener('scroll', hideCardHover, true);
    window.addEventListener('resize', hideCardHover);

    /* 拖拽（window 捕获阶段记录按下，移动/抬起在 window 冒泡阶段处理） */
    window.addEventListener('pointerdown', (e) => {
      suppressNextClick = false;
      onDragPointerDown(e);
    }, true);
    window.addEventListener('pointermove', onDragPointerMove, { passive: false });
    window.addEventListener('pointerup', onDragPointerUp);
    window.addEventListener('pointercancel', onDragPointerCancel);
    window.addEventListener('blur', () => { if (dragSession) cancelDrag(true); });
    window.addEventListener('click', onDragClickCapture, true);
    window.addEventListener('contextmenu', (e) => { if (dragSession) e.preventDefault(); });

    /* 弹窗 */
    modal.addEventListener('click', (e) => {
      if (e.target.closest('[data-close="modal"]') || e.target.closest('[data-modal="close"]')) {
        closeModal();
        return;
      }
      const confirmBtn = e.target.closest('[data-modal="confirm"]');
      if (confirmBtn) {
        const fn = modalAction;
        closeModal();
        if (typeof fn === 'function') fn();
      }
    });

    /* 键盘 */
    document.addEventListener('keydown', (e) => {
      const target = e.target;
      const editing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (dragSession) {
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && !e.altKey)) {
          e.preventDefault();
          cancelDrag(false);
        }
        return;
      }
      if (e.key === 'Escape') {
        if (!modal.hidden) { closeModal(); return; }
        if (editing) { target.blur(); return; }
        if (ui.mode !== 'select' || ui.selected) {
          resetInteraction();
          refreshAll();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = String(e.key).toLowerCase();
        if (k === 'z') {
          if (editing) return;
          e.preventDefault();
          if (e.shiftKey) redo(); else undo();
        } else if (k === 'y') {
          if (editing) return;
          e.preventDefault();
          redo();
        }
      }
    });
  }

  /* ───────────── 启动 ───────────── */
  loadSolver();
  initFilters();
  initCandidatePick();
  bindEvents();
  refreshAll();
  renderSolver();

  /* 调试 / 自动化测试接口（不影响正常使用） */
  window.XinheApp = {
    getState: () => state,
    getEval: () => ev,
    getUI: () => ui,
    undo,
    redo,
    reset: doReset,
    setMode,
    selectCard,
    setInsightLevel,
    getSolver: () => solver,
    addCandidate: candidateAdd,
    addCardsToCandidates,
    addCharacterAttrs,
    toast,
    solve: runSolver,
    solveAttr: runAttrSolver,
    solverReset,
    gridReset,
    renderSolver,
    setSolverTarget,
    setSolverMinStars,
    setSolverPrioChar,
    engine: E,
    data: DATA,
  };
})();
