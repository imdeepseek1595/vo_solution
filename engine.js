/*
 * 芯盒棋盘模拟器 · 规则引擎
 * 无第三方依赖；浏览器挂载为 window.BoardEngine，Node 下可直接 require 做单元测试。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BoardEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ROWS = 6;
  const COLS = 6;
  const MAX_CHARS = 3;
  const MAX_UNLOCK_POINTS = 99;
  const SPECIAL_CARD_STARS = 4;
  // 新版游戏规则（2026-12-28 截图核对）：每张心得卡摆放到芯盒中即刻获得的基础星级，默认 +1★。
  // 卡牌数据可用 placeStar 覆盖，缺省取 PLACE_STAR_DEFAULT。
  const PLACE_STAR_DEFAULT = 1;
  // 区域联动：角色 2×2 占地覆盖特殊格时，该角色获得 20%「驻场增伤」。
  // 这是独立的增伤乘区，不再放大意志 / 逻辑 / 感知，也不参与心得卡星级判定。
  const GARRISON_PCT = 20;
  const SPECIAL_CHAR_PCT = GARRISON_PCT; // 兼容旧字段名
  // 区域骑士：芯盒内角色数量「恰好等于」2 时激活，特殊格上的心得卡各 +4★。
  const ZONE_KNIGHT_REQUIRED_CHARS = 2;
  // 骑士直觉：每满 300 点队伍感知获得 1★；破招/格挡心得卡每张最多 +5★。
  const KNIGHT_CARD_CAP = 5;
  // 骑士直觉 / 破阵推演 每★为队伍与所有上场角色增加的面板属性（不影响意志/逻辑/感知）。
  const KNIGHT_ATTR = Object.freeze({
    attackPerStar: 1,
    resiliencePerStar: 15,
    indirectFirstPerStar: 30, // 第 1–50★
    indirectAfterPerStar: 60, // 第 51★ 及以后
    indirectThreshold: 50,
  });
  // 芯盒特性（四选一）：
  //   zoneKnight = 区域骑士（骑士直觉 / 区域联动 / 区域骑士）；
  //   hefeng     = 合锋破阵（破阵推演 / 合锋破阵 / 锋芒毕露）；
  //   triangle   = 三角进攻（三段论 / 三角进攻 / 三位一体）；
  //   village    = 村好剑（初心共鸣 / 游刃有余 / 百炼成钢）。
  const TRAIT_MODES = Object.freeze(['zoneKnight', 'hefeng', 'triangle', 'village']);
  const TRAIT_MODE_LABELS = Object.freeze({
    zoneKnight: '区域骑士',
    hefeng: '合锋破阵',
    triangle: '三角进攻',
    village: '村好剑',
  });
  // 不同芯盒特性初始拥有的「可解锁格子数」。
  const TRAIT_BASE_UNLOCK = Object.freeze({ zoneKnight: 3, hefeng: 3, triangle: 6, village: 4 });
  // 合锋破阵（芯盒特性）的三个效果参数。
  const HEFENG = Object.freeze({
    cornerStars: 5,             // 合锋破阵：与角落角色相邻的心得卡 +5★
    cornerMinChars: 3,          // 合锋破阵：芯盒内角色数量不低于 3
    burstMinStars: 100,         // 锋芒毕露：芯盒总星数不低于 100
    burstGarrisonPerStar: 0.1,  // 锋芒毕露：驻场增伤 +0.1% / ★
    burstResiliencePerStar: 3,  // 锋芒毕露：抗压 +3 / ★
  });
  // 三角进攻（芯盒特性）的三个效果参数。
  const TRIANGLE = Object.freeze({
    logicStep: 240,             // 三段论：芯盒逻辑每提升 240 点 +1★
    cardCap: KNIGHT_CARD_CAP,   // 三段论：每张心得卡最多 +5★
    attackMinChars: 3,          // 三角进攻：芯盒内角色数量不低于 3
    attackAdjacentChars: 2,     // 三角进攻：与至少 2 名角色相邻的心得卡 +10★
    attackCardStars: 10,
    assistMinChars: 3,          // 三位一体：芯盒内角色数量不低于 3
    assistPct: 20,              // 三位一体：援助增伤 +20%
  });
  // 村好剑（芯盒特性）的三个效果参数。
  const VILLAGE = Object.freeze({
    willStep: 200,              // 初心共鸣：相邻角色最高意志每提升 200 点，该心得卡 +1★
    yourenMinStars: 50,         // 游刃有余：芯盒总星数不低于 50
    yourenPct: 25,              // 游刃有余：1号位对抗克制时，对抗结束后该属性值 +25%
    bailianMinChars: 2,         // 百炼成钢：芯盒内角色数量不低于 2
    bailianGarrisonPct: 15,     // 百炼成钢：全队驻场增伤提升 15%
  });
  // 角色共鸣：每张相邻心得卡按最终星级提供属性；每 5 点总星级再提供属性。
  const RESONANCE = Object.freeze({
    perCardStar: 2,      // 相邻心得卡：每 1★ → 角色三项属性各 +2
    totalStep: 5,        // 总星级每满 5★
    perTotalStep: 2,     // → 角色三项属性各 +2
    maxIterations: 200,  // 收敛保护（单调递增，正常 2~4 轮即稳定）
  });
  // 心得卡等级：决定「相邻角色获得」档位（1–9 级），与星级无关。
  const MAX_CARD_LEVEL = 9;

  const keyOf = (r, c) => r * COLS + c;
  const inBounds = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
  // 棋盘四角格：2×2 角色占地覆盖其中任意一格即视为「位于角落」。
  const BOARD_CORNER_SET = new Set([keyOf(0, 0), keyOf(0, COLS - 1), keyOf(ROWS - 1, 0), keyOf(ROWS - 1, COLS - 1)]);

  // 特殊格坐标（行、列均从 0 开始），按参考截图还原。
  const SPECIAL_COORDS = [
    [0, 4],
    [1, 1],
    [1, 3],
    [2, 0],
    [2, 5],
    [3, 1],
    [3, 4],
    [4, 0],
    [5, 2],
    [5, 5],
  ];
  const SPECIAL_CELLS = Object.freeze(SPECIAL_COORDS.map(([r, c]) => keyOf(r, c)));
  const SPECIAL_SET = new Set(SPECIAL_CELLS);

  // 初始已解锁的中央 2×2 区域。
  const CENTER_CELLS = Object.freeze([keyOf(3, 3), keyOf(3, 4), keyOf(4, 3), keyOf(4, 4)]);

  // ── 合锋破阵专属棋盘布局（按游戏内截图还原）──
  // 特殊格（漩涡标记）共 12 格：第 6 列等位置与区域骑士不同。
  const HEFENG_SPECIAL_COORDS = Object.freeze([
    [0, 2], [0, 3],
    [1, 3],
    [2, 0], [2, 1], [2, 4],
    [3, 1], [3, 4], [3, 5],
    [4, 2],
    [5, 2], [5, 3],
  ]);
  const HEFENG_SPECIAL_CELLS = Object.freeze(HEFENG_SPECIAL_COORDS.map(([r, c]) => keyOf(r, c)));
  const HEFENG_SPECIAL_SET = new Set(HEFENG_SPECIAL_CELLS);
  // 合锋破阵初始已解锁区域：左上方的 (1,1)(1,2)(2,1)(2,2) 2×2（其中 (2,1) 同时是特殊格）。
  const HEFENG_INITIAL_COORDS = Object.freeze([[1, 1], [1, 2], [2, 1], [2, 2]]);
  const HEFENG_INITIAL_CELLS = Object.freeze(HEFENG_INITIAL_COORDS.map(([r, c]) => keyOf(r, c)));

  // ── 三角进攻专属棋盘布局（按游戏内截图还原）──
  // 特殊格（三角标记）共 12 格；初始已解锁正中央 2×2：(2,2)(2,3)(3,2)(3,3)（与区域骑士偏右下的初始区不同）。
  const TRIANGLE_INITIAL_COORDS = Object.freeze([[2, 2], [2, 3], [3, 2], [3, 3]]);
  const TRIANGLE_INITIAL_CELLS = Object.freeze(TRIANGLE_INITIAL_COORDS.map(([r, c]) => keyOf(r, c)));
  const TRIANGLE_SPECIAL_COORDS = Object.freeze([
    [0, 1], [0, 4],
    [1, 2], [1, 3],
    [2, 1], [2, 4],
    [3, 1], [3, 4],
    [4, 0], [4, 5],
    [5, 1], [5, 4],
  ]);
  const TRIANGLE_SPECIAL_CELLS = Object.freeze(TRIANGLE_SPECIAL_COORDS.map(([r, c]) => keyOf(r, c)));
  const TRIANGLE_SPECIAL_SET = new Set(TRIANGLE_SPECIAL_CELLS);

  // ── 村好剑专属棋盘布局（按游戏内截图还原）──
  // 特殊格（剑标记）共 10 格；初始已解锁 6 格：第 3 行 (2,0)~(2,3) + 第 4 行 (3,2)(3,3)。
  const VILLAGE_SPECIAL_COORDS = Object.freeze([
    [0, 2],
    [1, 3],
    [2, 0], [2, 4],
    [3, 1], [3, 4], [3, 5],
    [4, 2], [4, 3],
    [5, 3],
  ]);
  const VILLAGE_SPECIAL_CELLS = Object.freeze(VILLAGE_SPECIAL_COORDS.map(([r, c]) => keyOf(r, c)));
  const VILLAGE_SPECIAL_SET = new Set(VILLAGE_SPECIAL_CELLS);
  const VILLAGE_INITIAL_COORDS = Object.freeze([[2, 0], [2, 1], [2, 2], [2, 3], [3, 2], [3, 3]]);
  const VILLAGE_INITIAL_CELLS = Object.freeze(VILLAGE_INITIAL_COORDS.map(([r, c]) => keyOf(r, c)));

  function normalizeTraitMode(mode) {
    return TRAIT_MODES.includes(mode) ? mode : 'zoneKnight';
  }
  /** 当前芯盒特性的初始已解锁格。 */
  function initialCellsFor(mode) {
    const m = normalizeTraitMode(mode);
    if (m === 'hefeng') return HEFENG_INITIAL_CELLS;
    if (m === 'triangle') return TRIANGLE_INITIAL_CELLS;
    if (m === 'village') return VILLAGE_INITIAL_CELLS;
    return CENTER_CELLS;
  }
  /** 当前芯盒特性的特殊格列表。 */
  function specialCellsFor(mode) {
    const m = normalizeTraitMode(mode);
    if (m === 'hefeng') return HEFENG_SPECIAL_CELLS;
    if (m === 'triangle') return TRIANGLE_SPECIAL_CELLS;
    if (m === 'village') return VILLAGE_SPECIAL_CELLS;
    return SPECIAL_CELLS;
  }
  function specialSetFor(mode) {
    const m = normalizeTraitMode(mode);
    if (m === 'hefeng') return HEFENG_SPECIAL_SET;
    if (m === 'triangle') return TRIANGLE_SPECIAL_SET;
    if (m === 'village') return VILLAGE_SPECIAL_SET;
    return SPECIAL_SET;
  }
  function specialCoordsFor(mode) {
    const m = normalizeTraitMode(mode);
    if (m === 'hefeng') return HEFENG_SPECIAL_COORDS;
    if (m === 'triangle') return TRIANGLE_SPECIAL_COORDS;
    if (m === 'village') return VILLAGE_SPECIAL_COORDS;
    return SPECIAL_COORDS;
  }
  function baseUnlockPointsFor(mode) {
    return TRAIT_BASE_UNLOCK[normalizeTraitMode(mode)];
  }

  // 三名通用角色：不再使用角色头像，界面只以「角色1 / 角色2 / 角色3」区分。
  const CHARACTERS = Object.freeze([
    {
      id: 'role1',
      name: '角色1',
      shortName: '角色1',
      color: '#ff8fbf',
      accent: '#ffd1e3',
      base: { will: 320, logic: 480, perception: 300 },
    },
    {
      id: 'role2',
      name: '角色2',
      shortName: '角色2',
      color: '#8f9dff',
      accent: '#d7dcff',
      base: { will: 300, logic: 120, perception: 200 },
    },
    {
      id: 'role3',
      name: '角色3',
      shortName: '角色3',
      color: '#f0a3e4',
      accent: '#ffe0fa',
      base: { will: 120, logic: 180, perception: 480 },
    },
  ]);
  const CHAR_MAP = new Map(CHARACTERS.map((c) => [c.id, c]));
  // 旧版存档里的四名角色 → 现在的角色1/2/3（旧角色4「ruru」不再保留）。
  const LEGACY_CHAR_IDS = Object.freeze({ tiandou: 'role1', nana7mi: 'role2', taffy: 'role3' });

  const TAGS = Object.freeze([
    { id: 1, name: '格挡' },
    { id: 2, name: '闪避' },
    { id: 3, name: '会心' },
    { id: 4, name: '破招' },
  ]);
  const ATTRS = Object.freeze([
    { key: 'will', label: '意志', short: '意' },
    { key: 'logic', label: '逻辑', short: '逻' },
    { key: 'perception', label: '感知', short: '感' },
  ]);
  const RARITY_LABELS = Object.freeze({ 1: '绿', 2: '蓝', 3: '紫', 4: '橙' });
  const RARITY_ORDER = Object.freeze([1, 2, 3, 4]);

  const clampInt = (value, min, max, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  const round2 = (v) => Math.round(v * 100) / 100;

  /**
   * 单张心得卡在指定等级、指定「星级基数」下的「相邻角色获得」。
   *  固定主属性 = 等级基础值(0★) + 星级基数 × 每★增加
   *  百分比词条 = 等级对应档位（不随星级变化）
   *  特性 = 卡面特性名称 / 简述 / 触发时机（无数值，仅展示）
   *  @param {number} stars 星级基数：已放置卡传入「全局总星级」（不是该卡自身星级，也不受该卡稀有度上限限制）；
   *                        卡库预览可传 0。
   */
  function cardGainAt(card, level, stars) {
    if (!card || !Array.isArray(card.levels) || card.levels.length === 0) return null;
    const lvl = clampInt(level, 1, MAX_CARD_LEVEL, 1);
    const entry =
      card.levels.find((x) => Number(x.level) === lvl) ||
      card.levels[Math.min(card.levels.length - 1, Math.max(0, lvl - 1))];
    const mainBase = Number(entry.mainBase) || 0;
    const mainPerStar = Number(card.mainPerStar) || 0;
    const starCount = Math.max(0, Number(stars) || 0);
    return {
      level: lvl,
      mainAttr: card.mainAttr || '',
      mainBase,
      mainPerStar,
      mainStars: starCount,
      mainValue: round2(mainBase + starCount * mainPerStar),
      attrs: (entry.attrs || []).map((a) => ({ name: a.name, percent: a.percent })),
      trait: card.trait || null,
    };
  }

  function createInitialState(traitMode = 'zoneKnight') {
    const mode = normalizeTraitMode(traitMode);
    const roster = {};
    CHARACTERS.forEach((c) => {
      roster[c.id] = { ...c.base };
    });
    return {
      version: 1,
      traitMode: mode,
      unlockPoints: baseUnlockPointsFor(mode),
      unlocked: [...initialCellsFor(mode)],
      chars: [],
      insights: [],
      roster,
    };
  }

  function charFootprintKeys(ch) {
    return [
      keyOf(ch.r, ch.c),
      keyOf(ch.r, ch.c + 1),
      keyOf(ch.r + 1, ch.c),
      keyOf(ch.r + 1, ch.c + 1),
    ];
  }

  function charCoversSpecial(ch, traitMode = 'zoneKnight') {
    return charFootprintKeys(ch).some((k) => specialSetFor(traitMode).has(k));
  }

  /** 角色 2×2 占地是否覆盖棋盘四角之一（即「位于角落」的角色）。 */
  function charIsInCorner(ch) {
    return charFootprintKeys(ch).some((k) => BOARD_CORNER_SET.has(k));
  }

  /** 当前可以被解锁的格子：尚未解锁，且与任一已解锁格子四邻相接。 */
  function unlockableCells(state) {
    const unlocked = new Set(state.unlocked);
    const out = [];
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const k = keyOf(r, c);
        if (unlocked.has(k)) continue;
        const touches = [
          [r - 1, c],
          [r + 1, c],
          [r, c - 1],
          [r, c + 1],
        ].some(([nr, nc]) => inBounds(nr, nc) && unlocked.has(keyOf(nr, nc)));
        if (touches) out.push(k);
      }
    }
    return out;
  }

  function charFootprintSet(state, ignoreUid) {
    const set = new Set();
    state.chars.forEach((ch) => {
      if (ignoreUid && ch.uid === ignoreUid) return;
      charFootprintKeys(ch).forEach((k) => set.add(k));
    });
    return set;
  }

  function insightCellSet(state, ignoreUid) {
    const set = new Set();
    state.insights.forEach((ins) => {
      if (ignoreUid && ins.uid === ignoreUid) return;
      set.add(keyOf(ins.r, ins.c));
    });
    return set;
  }

  /** 1×1 心得卡可放置的格子（已解锁、没有角色、没有其他心得卡）。 */
  function validInsightCells(state, ignoreUid) {
    const unlocked = new Set(state.unlocked);
    const occupiedChars = charFootprintSet(state);
    const occupiedInsights = insightCellSet(state, ignoreUid);
    const out = [];
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const k = keyOf(r, c);
        if (unlocked.has(k) && !occupiedChars.has(k) && !occupiedInsights.has(k)) out.push(k);
      }
    }
    return out;
  }

  /** 2×2 角色可放置的左上角锚点。 */
  function validCharAnchors(state, ignoreUid) {
    const unlocked = new Set(state.unlocked);
    const occupiedChars = charFootprintSet(state, ignoreUid);
    const occupiedInsights = insightCellSet(state);
    const out = [];
    for (let r = 0; r <= ROWS - 2; r += 1) {
      for (let c = 0; c <= COLS - 2; c += 1) {
        const cells = [keyOf(r, c), keyOf(r, c + 1), keyOf(r + 1, c), keyOf(r + 1, c + 1)];
        if (cells.every((k) => unlocked.has(k) && !occupiedChars.has(k) && !occupiedInsights.has(k))) {
          out.push(keyOf(r, c));
        }
      }
    }
    return out;
  }

  /** 清洗 / 校验来自本地存储或导入的状态，保证不出现重叠、越界或未知角色。 */
  function normalizeState(raw, cardIds) {
    if (!raw || typeof raw !== 'object') return createInitialState();
    const traitMode = normalizeTraitMode(raw.traitMode);
    const defaults = createInitialState(traitMode);

    const unlockPoints = clampInt(raw.unlockPoints, 0, MAX_UNLOCK_POINTS, defaults.unlockPoints);

    const unlockedSet = new Set(initialCellsFor(traitMode));
    if (Array.isArray(raw.unlocked)) {
      raw.unlocked.forEach((v) => {
        const n = Number(v);
        if (Number.isInteger(n) && n >= 0 && n < ROWS * COLS) unlockedSet.add(n);
      });
    }
    const unlocked = [...unlockedSet].sort((a, b) => a - b);

    const roster = {};
    CHARACTERS.forEach((ch) => {
      const legacyId = Object.keys(LEGACY_CHAR_IDS).find((k) => LEGACY_CHAR_IDS[k] === ch.id);
      const pick = raw.roster ? (raw.roster[ch.id] || (legacyId ? raw.roster[legacyId] : null)) : null;
      const src = pick && typeof pick === 'object' ? pick : ch.base;
      roster[ch.id] = {};
      ATTRS.forEach((a) => {
        roster[ch.id][a.key] = clampInt(src[a.key], 0, 9999, ch.base[a.key]);
      });
    });

    const usedUids = new Set();
    const usedCharIds = new Set();
    const occupiedCharCells = new Set();
    const chars = [];
    const rawChars = Array.isArray(raw.chars) ? raw.chars : defaults.chars;
    rawChars.forEach((item, idx) => {
      if (!item || chars.length >= MAX_CHARS) return;
      const charId = LEGACY_CHAR_IDS[item.charId] || item.charId;
      if (!CHAR_MAP.has(charId) || usedCharIds.has(charId)) return;
      const r = Number(item.r);
      const c = Number(item.c);
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > ROWS - 2 || c < 0 || c > COLS - 2) return;
      const cells = [keyOf(r, c), keyOf(r, c + 1), keyOf(r + 1, c), keyOf(r + 1, c + 1)];
      if (!cells.every((k) => unlockedSet.has(k)) || cells.some((k) => occupiedCharCells.has(k))) return;
      let uid = typeof item.uid === 'string' && item.uid ? item.uid : `char-${idx + 1}`;
      if (usedUids.has(uid)) uid = `char-${idx + 1}-${Date.now()}`;
      usedUids.add(uid);
      usedCharIds.add(charId);
      cells.forEach((k) => occupiedCharCells.add(k));
      chars.push({ uid, charId, r, c });
    });

    const occupiedInsightCells = new Set();
    const insights = [];
    const rawInsights = Array.isArray(raw.insights) ? raw.insights : [];
    rawInsights.forEach((item, idx) => {
      if (!item || !cardIds || !cardIds.has(item.cardId)) return;
      const r = Number(item.r);
      const c = Number(item.c);
      if (!Number.isInteger(r) || !Number.isInteger(c) || !inBounds(r, c)) return;
      const k = keyOf(r, c);
      if (!unlockedSet.has(k) || occupiedCharCells.has(k) || occupiedInsightCells.has(k)) return;
      let uid = typeof item.uid === 'string' && item.uid ? item.uid : `ins-${idx + 1}`;
      if (usedUids.has(uid)) uid = `ins-${idx + 1}-${Date.now()}`;
      usedUids.add(uid);
      occupiedInsightCells.add(k);
      insights.push({ uid, cardId: item.cardId, r, c, level: clampInt(item.level, 1, MAX_CARD_LEVEL, 1) });
    });

    return {
      version: 1,
      traitMode,
      unlockPoints,
      unlocked,
      chars,
      insights,
      roster,
    };
  }

  /**
   * 核心结算。
   * @param {object} state 棋盘状态
   * @param {{cards: Array, rarityConfig: Array, typeLabels: object}} data chess_cards.json 数据
   */
  function evaluate(state, data) {
    const cards = data.cards || [];
    const cardById = new Map(cards.map((c) => [c.id, c]));
    const rarityById = new Map((data.rarityConfig || []).map((r) => [r.id, r]));
    const unlockedSet = new Set(state.unlocked);
    const traitMode = normalizeTraitMode(state.traitMode);
    const specialSet = specialSetFor(traitMode);

    // 1) 角色静态信息（基础值、占地、是否覆盖特殊格）。
    const charStatic = state.chars.map((ch, index) => {
      const meta = CHAR_MAP.get(ch.charId) || CHARACTERS[0];
      const base = state.roster[ch.charId] || meta.base;
      const footprint = charFootprintKeys(ch);
      const specialCells = footprint.filter((k) => specialSet.has(k));
      const onSpecial = specialCells.length > 0;
      return {
        ...ch,
        index,
        slot: index + 1,
        meta,
        base: { will: base.will, logic: base.logic, perception: base.perception },
        footprint,
        specialCells,
        onSpecial,
        // 区域联动（20% 驻场增伤）只在「区域骑士」芯盒特性下生效；合锋破阵模式下由「锋芒毕露」提供驻场增伤。
        garrisonPct: traitMode === 'zoneKnight' && onSpecial ? GARRISON_PCT : 0,
      };
    });
    let resonanceByUid = new Map(charStatic.map((c) => [c.uid, { adjacent: 0, total: 0, adjacentCards: 0 }]));
    let effectiveChars = [];
    let team = { will: 0, logic: 0, perception: 0 };
    let evaluatedInsights = [];
    let totalStars = 0;
    let knightStacks = 0;
    let villageStacks = 0;
    let resonanceIterations = 0;
    let resonanceConverged = false;
    let HANDLERS = {};

    // 2) 心得卡基础信息。
    const insights = state.insights
      .filter((ins) => cardById.has(ins.cardId))
      .map((ins) => {
        const card = cardById.get(ins.cardId);
        const rarity = rarityById.get(card.rarityId);
        const starLimit = Number(card.starLimit || (rarity && rarity.starLimit) || 0);
        const k = keyOf(ins.r, ins.c);
        return {
          ...ins,
          key: k,
          card,
          level: clampInt(ins.level, 1, MAX_CARD_LEVEL, 1),
          tag: card.tag,
          tagId: card.tagId,
          rarityId: card.rarityId,
          rarityLabel: RARITY_LABELS[card.rarityId] || card.rarity,
          starLimit,
          special: specialSet.has(k),
          unlocked: unlockedSet.has(k),
        };
      });

    const insightByKey = new Map(insights.map((i) => [i.key, i]));
    let bonusByUid = new Map(insights.map((i) => [i.uid, []]));

    // 3) 迭代结算：心得卡星级依赖角色实值，而角色又根据相邻心得卡与总星级获得属性。
    //    从「基础值」出发逐轮增加，直到实值与共鸣加成都稳定（最小不动点）。
    for (let iter = 0; iter < RESONANCE.maxIterations; iter++) {
      resonanceIterations = iter + 1;
      // 1a) 当前轮角色实值：基础 + 邻卡共鸣 + 总星共鸣。
      //     区域联动只提供独立的「驻场增伤」百分比，不改变这三项属性。
      effectiveChars = charStatic.map((c) => {
        const res = resonanceByUid.get(c.uid) || { adjacent: 0, total: 0, adjacentCards: 0 };
        const attrs = {};
        ATTRS.forEach((a) => {
          const raw = clampInt(c.base[a.key], 0, 9999, c.meta.base[a.key]);
          attrs[a.key] = raw + res.adjacent + res.total;
        });
        return {
          ...c,
          attrs,
          resonance: {
            adjacent: res.adjacent,
            total: res.total,
            amount: res.adjacent + res.total,
            adjacentCards: res.adjacentCards,
          },
        };
      });
      team = { will: 0, logic: 0, perception: 0 };
      effectiveChars.forEach((ch) => {
        ATTRS.forEach((a) => {
          team[a.key] += ch.attrs[a.key];
        });
      });
      bonusByUid = new Map(insights.map((i) => [i.uid, []]));

    const add = (uid, value, label, kind) => {
      if (!Number.isFinite(value) || value <= 0) return;
      const list = bonusByUid.get(uid);
      if (list) list.push({ label, value: Math.round(value), kind: kind || 'effect' });
    };

    // 几何关系：相邻 = 上下左右四方向（仅边相邻，斜对角不算）；同行 / 同列按格子的行 / 列判断。
    const ortho = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
    const adjIns = (ins) => insights.filter((other) => other.uid !== ins.uid && ortho(other, ins));
    const adjTag = (ins, tag) => adjIns(ins).filter((other) => other.tag === tag);
    const rowIns = (ins) => insights.filter((other) => other.r === ins.r);
    const colIns = (ins) => insights.filter((other) => other.c === ins.c);
    const rowOtherTag = (ins, tag) =>
      rowIns(ins).filter((other) => other.uid !== ins.uid && other.tag === tag);
    const colOtherTag = (ins, tag) =>
      colIns(ins).filter((other) => other.uid !== ins.uid && other.tag === tag);
    const isAdjacentToFootprint = (ins, ch) =>
      ch.footprint.some((k) => {
        const r = Math.floor(k / COLS);
        const c = k % COLS;
        return Math.abs(r - ins.r) + Math.abs(c - ins.c) === 1;
      });
    const adjChars = (ins) => effectiveChars.filter((ch) => isAdjacentToFootprint(ins, ch));
    // 周围8格：以目标格为中心的 3×3 区域（含斜对角，不含目标格自身所在的心得卡）。
    const ring8Ins = (ins) =>
      insights.filter((other) => other.uid !== ins.uid && Math.abs(other.r - ins.r) <= 1 && Math.abs(other.c - ins.c) <= 1);
    const ring8Tag = (ins, tag) => ring8Ins(ins).filter((other) => other.tag === tag);
    // 周围8格内的角色：角色 2×2 占地中任意一格落在目标格的 8 邻域内。
    const isWithin8OfFootprint = (ins, ch) =>
      ch.footprint.some((k) => {
        const r = Math.floor(k / COLS);
        const c = k % COLS;
        return Math.abs(r - ins.r) <= 1 && Math.abs(c - ins.c) <= 1;
      });
    const ring8Chars = (ins) => effectiveChars.filter((ch) => isWithin8OfFootprint(ins, ch));
    const rowChars = (ins) => effectiveChars.filter((ch) => ch.r <= ins.r && ins.r <= ch.r + 1);
    const colChars = (ins) => effectiveChars.filter((ch) => ch.c <= ins.c && ins.c <= ch.c + 1);
    const maxAttr = (list, attr) => list.reduce((m, item) => Math.max(m, item.attrs[attr]), 0);
    const floorDiv = (a, b) => Math.floor(a / b);

    // 供各卡效果使用的工具。
    const h = {
      add,
      adjIns,
      adjTag,
      rowIns,
      colIns,
      rowOtherTag,
      colOtherTag,
      adjChars,
      ring8Ins,
      ring8Tag,
      ring8Chars,
      rowChars,
      colChars,
      maxAttr,
      floorDiv,
      self(ins, value, label) {
        add(ins.uid, value, label, 'effect');
      },
      to(target, value, label) {
        add(target.uid, value, label, 'effect');
      },
      /** 本卡 + 相邻同类卡各加一次（本卡不随相邻数量重复）。 */
      selfAndAdjTag(ins, tag, value, selfLabel, targetLabel) {
        add(ins.uid, value, selfLabel, 'effect');
        adjTag(ins, tag).forEach((t) => add(t.uid, value, targetLabel, 'effect'));
      },
      /** 本卡 + 上下左右相邻的全部心得卡各加一次（斜对角不算）。 */
      selfAndAdjAll(ins, value, selfLabel, targetLabel) {
        add(ins.uid, value, selfLabel, 'effect');
        adjIns(ins).forEach((t) => add(t.uid, value, targetLabel, 'effect'));
      },
    };

    /*
     * 每张卡的条目实现。
     * 键为 chess_cards.json 中的卡牌 id；全部 58 张均在下方显式实现，没有用关键词猜测。
     */
    HANDLERS = {
      // ───────── 绿色 · 上限 15★ ─────────
      91101(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 2, '相邻有角色');
      },
      91102(ins) {
        h.selfAndAdjTag(ins, '格挡', 1, '本卡', '相邻格挡联动');
      },
      91103(ins) {
        if (rowOtherTag(ins, '格挡').length > 0) h.self(ins, 3, '同行有其他格挡');
      },
      91201(ins) {
        if (rowOtherTag(ins, '闪避').length > 0) h.self(ins, 3, '同行有其他闪避');
      },
      91202(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 2, '相邻有角色');
      },
      91203(ins) {
        h.selfAndAdjTag(ins, '闪避', 1, '本卡', '相邻闪避联动');
      },
      91301(ins) {
        h.selfAndAdjTag(ins, '会心', 1, '本卡', '相邻会心联动');
      },
      91302(ins) {
        if (rowOtherTag(ins, '会心').length > 0) h.self(ins, 3, '同行有其他会心');
      },
      91303(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 2, '相邻有角色');
      },
      91304(ins) {
        const n = adjChars(ins).length;
        if (n > 0) h.self(ins, n * 3, `每相邻一名角色（×${n}）`);
        if (rowOtherTag(ins, '会心').length > 0) h.self(ins, 4, '同行有其他会心');
      },
      91401(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 2, '相邻有角色');
      },
      91402(ins) {
        h.selfAndAdjTag(ins, '破招', 1, '本卡', '相邻破招联动');
      },
      91403(ins) {
        if (rowOtherTag(ins, '破招').length > 0) h.self(ins, 3, '同行有其他破招');
      },

      // ───────── 蓝色 · 上限 20★ ─────────
      92101(ins) {
        const targets = adjTag(ins, '格挡');
        if (targets.length > 0) {
          h.self(ins, 1, '相邻有格挡');
          targets.forEach((t) => h.to(t, 1, '相邻「精准格挡」'));
        }
        if (maxAttr(adjChars(ins), 'logic') >= 100) h.self(ins, 2, '相邻最高逻辑≥100');
      },
      92102(ins) {
        if (rowOtherTag(ins, '格挡').length > 0) h.self(ins, 4, '同行有其他格挡');
        if (maxAttr(adjChars(ins), 'logic') >= 200) h.self(ins, 2, '相邻最高逻辑≥200');
      },
      92103(ins) {
        const targets = adjTag(ins, '格挡');
        if (targets.length > 0) {
          h.self(ins, 1, '相邻有格挡');
          targets.forEach((t) => h.to(t, 1, '相邻「狮子防守」'));
        }
        if (maxAttr(adjChars(ins), 'logic') >= 300) h.self(ins, 4, '相邻最高逻辑≥300');
      },
      92104(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 3, '相邻有角色');
        if (maxAttr(adjChars(ins), 'logic') >= 300) h.self(ins, 3, '相邻最高逻辑≥300');
      },
      92201(ins) {
        const alone = colIns(ins).length === 1;
        if (alone) {
          h.self(ins, 4, '同列没有其他心得卡');
          if (maxAttr(adjChars(ins), 'perception') >= 200) h.self(ins, 2, '同列无其他且感知≥200');
        }
      },
      92202(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 3, '相邻有角色');
        if (maxAttr(adjChars(ins), 'perception') >= 120) h.self(ins, 2, '相邻最高感知≥120');
      },
      92203(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 2, '相邻有角色');
        if (adjIns(ins).length === 0) h.self(ins, 4, '相邻没有心得卡');
      },
      92204(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 3, '相邻有角色');
        if (maxAttr(adjChars(ins), 'perception') >= 300) h.self(ins, 3, '相邻最高感知≥300');
      },
      92301(ins) {
        if (colOtherTag(ins, '会心').length > 0) h.self(ins, 4, '同列有其他会心');
        if (maxAttr(adjChars(ins), 'will') >= 100) h.self(ins, 2, '相邻最高意志≥100');
      },
      92302(ins) {
        const n = adjChars(ins).length;
        if (n > 0) h.self(ins, 2, '相邻有角色');
        if (n >= 2) h.self(ins, 3, '相邻至少两名角色');
      },
      92303(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 3, '相邻有角色');
        if (maxAttr(adjChars(ins), 'will') >= 300) h.self(ins, 3, '相邻最高意志≥300');
      },
      92304(ins) {
        const n = adjTag(ins, '会心').length;
        if (n > 0) h.self(ins, n * 2, `相邻每张会心（×${n}）`);
      },
      92401(ins) {
        if (adjTag(ins, '破招').length > 0) h.self(ins, 4, '相邻有破招');
        if (maxAttr(adjChars(ins), 'will') >= 300) h.self(ins, 2, '相邻最高意志≥300');
      },
      92402(ins) {
        if (rowOtherTag(ins, '破招').length > 0) h.self(ins, 5, '同行有其他破招');
      },
      92403(ins) {
        const targets = adjTag(ins, '破招');
        if (targets.length > 0) {
          h.self(ins, 1, '相邻有破招');
          targets.forEach((t) => h.to(t, 1, '相邻「磨刀石」'));
        }
        if (maxAttr(adjChars(ins), 'will') >= 100) h.self(ins, 2, '相邻最高意志≥100');
      },
      92404(ins) {
        const noBlock = adjTag(ins, '格挡').length === 0;
        if (noBlock) {
          h.self(ins, 3, '相邻没有格挡');
          if (maxAttr(adjChars(ins), 'will') >= 300) h.self(ins, 3, '相邻无格挡且意志≥300');
        }
      },

      // ───────── 紫色 · 上限 25★ ─────────
      // 抱头蹲防（新版截图）：本卡及相邻格挡卡★+2；相邻角色逻辑不低于400时本卡及相邻格挡卡再★+3。
      93101(ins) {
        const targets = adjTag(ins, '格挡');
        h.self(ins, 2, '本卡');
        targets.forEach((t) => h.to(t, 2, '相邻「抱头蹲防」'));
        if (maxAttr(adjChars(ins), 'logic') >= 400) {
          h.self(ins, 3, '相邻最高逻辑≥400');
          targets.forEach((t) => h.to(t, 3, '相邻「抱头蹲防」·逻辑≥400'));
        }
      },
      93102(ins) {
        rowIns(ins).forEach((t) => h.to(t, 2, '同行「心之壁」'));
        if (maxAttr(adjChars(ins), 'will') >= 480) {
          rowIns(ins).forEach((t) => h.to(t, 1, '同行「心之壁」·意志≥480'));
        }
      },
      93103(ins) {
        colIns(ins)
          .filter((t) => t.tag === '格挡')
          .forEach((t) => h.to(t, 3, '同列「同社情」'));
      },
      // 钓鱼（新版截图）：相邻无格挡卡本卡★+4；相邻角色最高意志每满350本卡★+1。
      93104(ins) {
        if (adjTag(ins, '格挡').length === 0) h.self(ins, 4, '相邻没有格挡');
        const n = floorDiv(maxAttr(adjChars(ins), 'will'), 350);
        if (n > 0) h.self(ins, n, `相邻最高意志每满350（×${n}）`);
      },
      // 提前待机（新版截图）：相邻有角色本卡★+4；相邻角色最高逻辑每满300本卡★+1。
      93105(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 4, '相邻有角色');
        const n = floorDiv(maxAttr(adjChars(ins), 'logic'), 300);
        if (n > 0) h.self(ins, n, `相邻最高逻辑每满300（×${n}）`);
      },
      93201(ins) {
        const row = rowIns(ins);
        if (row.length === 2) row.forEach((t) => h.to(t, 4, '同行恰好2张心得卡'));
      },
      93202(ins) {
        if (adjChars(ins).length > 0) {
          rowIns(ins).forEach((t) => h.to(t, 2, '同行「掌控节奏」'));
        }
        if (maxAttr(adjChars(ins), 'logic') >= 480) {
          rowIns(ins)
            .filter((t) => t.tag === '闪避')
            .forEach((t) => h.to(t, 1, '同行闪避「掌控节奏」·逻辑≥480'));
        }
      },
      // 连吃带拿（新版截图）：周围8格有闪避卡时，本卡及周围8格心得卡★+2；
      // 本卡★+2，全队总感知每满700再★+1。
      93203(ins) {
        const around = ring8Ins(ins);
        if (ring8Tag(ins, '闪避').length > 0) {
          h.self(ins, 2, '周围8格有闪避');
          around.forEach((t) => h.to(t, 2, '周围8格「连吃带拿」'));
        }
        h.self(ins, 2, '本卡');
        const k = floorDiv(team.perception, 700);
        if (k > 0) h.self(ins, k, `全队总感知每满700（×${k}）`);
      },
      93204(ins) {
        const targets = adjIns(ins);
        if (targets.length === 1) {
          h.self(ins, 4, '相邻恰好1张心得卡');
          h.to(targets[0], 4, '相邻「小巧思」');
        }
      },
      // 贴贴（新版截图）：相邻1名角色本卡★+3，至少2名时★+8；相邻角色最高感知每满400本卡★+1。
      93205(ins) {
        const n = adjChars(ins).length;
        if (n === 1) h.self(ins, 3, '相邻恰好1名角色');
        if (n >= 2) h.self(ins, 8, '相邻至少两名角色');
        const k = floorDiv(maxAttr(adjChars(ins), 'perception'), 400);
        if (k > 0) h.self(ins, k, `相邻最高感知每满400（×${k}）`);
      },
      93206(ins) {
        if (adjTag(ins, '闪避').length > 0) h.self(ins, 5, '相邻有闪避');
        const n = floorDiv(maxAttr(adjChars(ins), 'perception'), 100);
        if (n > 0) h.self(ins, n, `相邻最高感知每满100（×${n}）`);
      },
      93301(ins) {
        const col = colIns(ins);
        const allCrit = col.length > 0 && col.every((t) => t.tag === '会心');
        if (allCrit) {
          col.forEach((t) => h.to(t, 3, '同列均为会心'));
          if (col.length > 1) h.self(ins, 2, '同列有其他会心');
        }
      },
      // 高能时刻（新版截图）：相邻有角色时本卡及周围8格心得卡★+2；
      // 相邻角色意志不低于480时本卡及相邻（上下左右）心得卡★+1。
      93302(ins) {
        if (adjChars(ins).length > 0) {
          h.self(ins, 2, '相邻有角色');
          ring8Ins(ins).forEach((t) => h.to(t, 2, '周围8格「高能时刻」'));
        }
        if (maxAttr(adjChars(ins), 'will') >= 480) {
          h.self(ins, 1, '相邻最高意志≥480');
          adjIns(ins).forEach((t) => h.to(t, 1, '相邻「高能时刻」·意志≥480'));
        }
      },
      93303(ins) {
        const row = rowIns(ins);
        if (row.filter((t) => t.tag === '会心').length >= 3) {
          row.forEach((t) => h.to(t, 3, '同行至少3张会心'));
        }
      },
      // 联动（新版截图）：周围8格有会心卡时本卡及周围8格心得卡★+3；相邻有角色本卡★+2。
      93304(ins) {
        if (ring8Tag(ins, '会心').length > 0) {
          h.self(ins, 3, '周围8格有会心');
          ring8Ins(ins).forEach((t) => h.to(t, 3, '周围8格「联动」'));
        }
        if (adjChars(ins).length > 0) h.self(ins, 2, '相邻有角色');
      },
      93305(ins) {
        h.self(ins, 3, '本卡');
        rowIns(ins)
          .filter((t) => t.uid !== ins.uid && t.tag === '会心')
          .forEach((t) => h.to(t, 3, '同行「先手必胜」'));
      },
      // 暴言（新版截图）：本卡★+2，每相邻1张心得卡再★+2；
      // 相邻角色最高逻辑每满350时本卡及相邻破招卡★+1。
      93401(ins) {
        h.self(ins, 2, '本卡');
        const adj = adjIns(ins);
        if (adj.length > 0) h.self(ins, adj.length * 2, `每相邻1张心得卡（×${adj.length}）`);
        const n = floorDiv(maxAttr(adjChars(ins), 'logic'), 350);
        if (n > 0) {
          h.self(ins, n, `相邻最高逻辑每满350（×${n}）`);
          adjTag(ins, '破招').forEach((t) => h.to(t, n, `相邻破招「暴言」·逻辑每满350（×${n}）`));
        }
      },
      93402(ins) {
        h.self(ins, 2, '本卡');
        colIns(ins)
          .filter((t) => t.uid !== ins.uid)
          .forEach((t) => h.to(t, 2, '同列「中门对狙」'));
      },
      // 鲸落（新版截图）：本卡及周围8格心得卡★+2；
      // 相邻角色最高感知每满500时本卡及周围8格破招卡★+1。
      93403(ins) {
        h.self(ins, 2, '本卡');
        ring8Ins(ins).forEach((t) => h.to(t, 2, '周围8格「鲸落」'));
        const n = floorDiv(maxAttr(adjChars(ins), 'perception'), 500);
        if (n > 0) {
          h.self(ins, n, `相邻最高感知每满500（×${n}）`);
          ring8Tag(ins, '破招').forEach((t) => h.to(t, n, `周围8格破招「鲸落」·感知每满500（×${n}）`));
        }
      },
      93404(ins) {
        const col = colIns(ins);
        if (col.length === 2) col.forEach((t) => h.to(t, 4, '同列恰好2张心得卡'));
      },
      // 年功序列（新版截图）：相邻有角色时全盘破招卡★+1；
      // 全队感知达到600时全盘心得卡★+1；达到1500时全盘心得卡再★+1。
      93405(ins) {
        if (adjChars(ins).length > 0) {
          insights
            .filter((t) => t.tag === '破招')
            .forEach((t) => h.to(t, 1, '全盘破招「年功序列」'));
        }
        if (team.perception >= 600) insights.forEach((t) => h.to(t, 1, '全队感知≥600「年功序列」'));
        if (team.perception >= 1500) insights.forEach((t) => h.to(t, 1, '全队感知≥1500「年功序列」'));
      },

      // ───────── 橙色 · 上限 30★ ─────────
      94101(ins) {
        if (adjChars(ins).length > 0) h.self(ins, 9, '相邻有角色');
        const n = floorDiv(maxAttr(adjChars(ins), 'will'), 300);
        if (n > 0) rowIns(ins).forEach((t) => h.to(t, n, `同行「那咋了」·意志每满300（×${n}）`));
      },
      // 受击反馈：本卡和周围8格内的格挡心得卡各★+5；
      // 相邻角色最高逻辑每满300，本卡和周围8格内的格挡心得卡各再★+1。
      94102(ins) {
        h.self(ins, 5, '本卡');
        ring8Tag(ins, '格挡').forEach((t) => h.to(t, 5, '周围8格格挡「受击反馈」'));
        const n = floorDiv(maxAttr(adjChars(ins), 'logic'), 300);
        if (n > 0) {
          h.self(ins, n, `相邻最高逻辑每满300（×${n}）`);
          ring8Tag(ins, '格挡').forEach((t) => h.to(t, n, `周围8格格挡「受击反馈」·逻辑每满300（×${n}）`));
        }
      },
      // 闪闪发光：本卡和周围8格内的心得卡各★+4；周围8格内有其他闪避心得卡时，
      // 该范围内角色最高感知每满150，本卡和周围8格内的心得卡各再★+1。
      94201(ins) {
        h.self(ins, 4, '本卡');
        ring8Ins(ins).forEach((t) => h.to(t, 4, '周围8格「闪闪发光」'));
        if (ring8Tag(ins, '闪避').length > 0) {
          const n = floorDiv(maxAttr(ring8Chars(ins), 'perception'), 150);
          if (n > 0) {
            h.self(ins, n, `周围8格有闪避·范围内最高感知每满150（×${n}）`);
            ring8Ins(ins).forEach((t) => h.to(t, n, `周围8格「闪闪发光」·感知每满150（×${n}）`));
          }
        }
      },
      // 加厚钢板：相邻没有其他心得卡时本卡★+12；相邻恰好一张其他心得卡时本卡★+10；
      // 相邻没有其他心得卡时，周围8格内角色最高逻辑每满150，本卡再★+2。
      94202(ins) {
        const count = adjIns(ins).length;
        if (count === 0) {
          h.self(ins, 12, '相邻没有其他心得卡');
          const n = floorDiv(maxAttr(ring8Chars(ins), 'logic'), 150);
          if (n > 0) h.self(ins, n * 2, `相邻无其他·周围8格最高逻辑每满150（×${n}）`);
        } else if (count === 1) {
          h.self(ins, 10, '相邻恰好1张心得卡');
        }
      },
      // 热血组合技：周围8格内有破招心得卡时，本卡和周围8格内的会心、破招心得卡各★+5；
      // 周围8格内角色最高意志每满200，本卡★+2。
      94301(ins) {
        if (ring8Tag(ins, '破招').length > 0) {
          h.self(ins, 5, '周围8格有破招');
          ring8Ins(ins)
            .filter((t) => t.tag === '会心' || t.tag === '破招')
            .forEach((t) => h.to(t, 5, '周围8格「热血组合技」'));
        }
        const n = floorDiv(maxAttr(ring8Chars(ins), 'will'), 200);
        if (n > 0) h.self(ins, n * 2, `周围8格最高意志每满200（×${n}）`);
      },
      94302(ins) {
        const row = rowIns(ins);
        if (row.filter((t) => t.tag === '会心').length >= 3) {
          row.forEach((t) => h.to(t, 6, '同行至少3张会心「上嘴脸」'));
        }
        const n = floorDiv(maxAttr(effectiveChars, 'logic'), 200);
        if (n > 0) h.self(ins, n * 2, `盘上最高逻辑每满200（×${n}）`);
      },
      94401(ins) {
        if (adjChars(ins).length > 0) rowIns(ins).forEach((t) => h.to(t, 5, '同行「情绪雪崩」'));
        const n = floorDiv(maxAttr(adjChars(ins), 'logic'), 300);
        if (n > 0) rowIns(ins).forEach((t) => h.to(t, n, `同行「情绪雪崩」·逻辑每满300（×${n}）`));
      },
      94402(ins) {
        const col = colIns(ins);
        col.forEach((t) => h.to(t, 5, '同列「战歌起」'));
        const n = floorDiv(maxAttr(colChars(ins), 'perception'), 150);
        if (n > 0) col.forEach((t) => h.to(t, 2 * n, `同列「战歌起」·感知每满150（×${n}）`));
      },
    };

    // 3) 逐张心得卡执行自身条目，并把加成写给目标卡。
    insights.forEach((ins) => {
      // 3a) 新版游戏规则：摆放到芯盒中即刻获得基础星级（默认 +1★），所有卡牌都有。
      const placeStar = Number.isFinite(Number(ins.card.placeStar)) ? Number(ins.card.placeStar) : PLACE_STAR_DEFAULT;
      add(ins.uid, placeStar, '摆放到芯盒中', 'effect');
      const handler = HANDLERS[ins.cardId];
      if (handler) handler(ins);
    });

    // 4) 全局特性（芯盒特性四选一）：按当前特性的主叠层与条件效果加入星级。
    if (traitMode === 'zoneKnight') {
      knightStacks = floorDiv(team.perception, 300);
      const zoneKnightActive = effectiveChars.length === ZONE_KNIGHT_REQUIRED_CHARS;
      const bonus = Math.min(knightStacks, KNIGHT_CARD_CAP);
      insights.forEach((ins) => {
        if (zoneKnightActive && ins.special) {
          add(ins.uid, SPECIAL_CARD_STARS, `区域骑士（角色数=2 · 特殊格）`, 'trait');
        }
        if (bonus > 0 && (ins.tag === '格挡' || ins.tag === '破招')) {
          const capNote = knightStacks > KNIGHT_CARD_CAP ? `，每张上限+${KNIGHT_CARD_CAP}★` : '';
          add(ins.uid, bonus, `骑士直觉（×${knightStacks}${capNote}）`, 'trait');
        }
      });
    } else if (traitMode === 'hefeng') {
      knightStacks = floorDiv(team.perception, 300);
      const bonus = Math.min(knightStacks, KNIGHT_CARD_CAP);
      const cornerCharsNow = effectiveChars.filter(charIsInCorner);
      const hefengActiveNow = effectiveChars.length >= HEFENG.cornerMinChars;
      insights.forEach((ins) => {
        if (bonus > 0 && (ins.tag === '破招' || ins.tag === '会心')) {
          const capNote = knightStacks > KNIGHT_CARD_CAP ? `，每张上限+${KNIGHT_CARD_CAP}★` : '';
          add(ins.uid, bonus, `破阵推演（×${knightStacks}${capNote}）`, 'trait');
        }
        if (hefengActiveNow && cornerCharsNow.some((ch) => isAdjacentToFootprint(ins, ch))) {
          add(ins.uid, HEFENG.cornerStars, `合锋破阵（与角落角色相邻）`, 'trait');
        }
      });
    } else if (traitMode === 'triangle') {
      // 三段论：芯盒逻辑每满 240 点得 1★，会心 / 闪避心得卡各 +1★，每张上限 +5★。
      // 三角进攻：芯盒内角色数量 ≥ 3 时，与至少 2 名角色相邻的心得卡各 +10★。
      knightStacks = floorDiv(team.logic, TRIANGLE.logicStep);
      const bonus = Math.min(knightStacks, TRIANGLE.cardCap);
      const triangleAttackNow = effectiveChars.length >= TRIANGLE.attackMinChars;
      insights.forEach((ins) => {
        if (bonus > 0 && (ins.tag === '会心' || ins.tag === '闪避')) {
          const capNote = knightStacks > TRIANGLE.cardCap ? `，每张上限+${TRIANGLE.cardCap}★` : '';
          add(ins.uid, bonus, `三段论（×${knightStacks}${capNote}）`, 'trait');
        }
        if (triangleAttackNow && adjChars(ins).length >= TRIANGLE.attackAdjacentChars) {
          add(ins.uid, TRIANGLE.attackCardStars, `三角进攻（相邻≥${TRIANGLE.attackAdjacentChars}名角色）`, 'trait');
        }
      });
    } else if (traitMode === 'village') {
      // 初心共鸣：相邻角色最高意志每满 200 点，该心得卡 +1★（每张卡按自身相邻角色的最高意志单独计算）。
      // 队伍与角色面板属性按所有心得卡获得的初心共鸣★合计（villageStacks）计算。
      villageStacks = 0;
      insights.forEach((ins) => {
        const maxWill = maxAttr(adjChars(ins), 'will');
        const k = floorDiv(maxWill, VILLAGE.willStep);
        if (k > 0) {
          villageStacks += k;
          add(ins.uid, k, `初心共鸣（相邻最高意志 ${maxWill} ÷ ${VILLAGE.willStep}）`, 'trait');
        }
      });
      knightStacks = villageStacks;
    }

    // 5) 汇总、封顶。
    totalStars = 0;
    evaluatedInsights = insights.map((ins) => {
      const breakdown = bonusByUid.get(ins.uid) || [];
      const rawStars = breakdown.reduce((sum, b) => sum + b.value, 0);
      const stars = Math.min(rawStars, ins.starLimit);
      totalStars += stars;
      return {
        ...ins,
        breakdown,
        rawStars,
        stars,
        capped: rawStars > ins.starLimit,
        trimmed: Math.max(0, rawStars - ins.starLimit),
      };
    });

    // 6) 角色共鸣：按本轮已封顶的最终星级计算下一轮属性，稳定即收敛。
    const totalResonance = floorDiv(totalStars, RESONANCE.totalStep) * RESONANCE.perTotalStep;
    const nextRes = new Map();
    let changed = false;
    charStatic.forEach((c) => {
      let adjacentCards = 0;
      let adjacentStars = 0;
      evaluatedInsights.forEach((ins) => {
        if (isAdjacentToFootprint(ins, c)) {
          adjacentCards += 1;
          adjacentStars += ins.stars;
        }
      });
      const nr = {
        adjacent: adjacentStars * RESONANCE.perCardStar,
        total: totalResonance,
        adjacentCards,
      };
      nextRes.set(c.uid, nr);
      const cur = resonanceByUid.get(c.uid) || { adjacent: 0, total: 0, adjacentCards: 0 };
      if (cur.adjacent !== nr.adjacent || cur.total !== nr.total || cur.adjacentCards !== nr.adjacentCards) changed = true;
    });
    if (!changed) {
      resonanceConverged = true;
      break;
    }
    resonanceByUid = nextRes;
    } // end resonance loop

    // 心得卡与角色上下左右正交相邻（与 handlers 内的 isAdjacentToFootprint 判定一致）。
    const isAdjacentInsightToChar = (ins, ch) =>
      ch.footprint.some((k) => {
        const r = Math.floor(k / COLS);
        const c = k % COLS;
        return Math.abs(r - ins.r) + Math.abs(c - ins.c) === 1;
      });
    const specialChars = effectiveChars.filter((ch) => ch.onSpecial);
    const specialInsights = evaluatedInsights.filter((ins) => ins.special);
    const knightCardBonusFinal = traitMode === 'village' ? 0 : Math.min(knightStacks, KNIGHT_CARD_CAP);
    const traitModeFinal = traitMode;
    const cornerChars = effectiveChars.filter(charIsInCorner);
    const hefengCardActive = traitModeFinal === 'hefeng' && effectiveChars.length >= HEFENG.cornerMinChars;
    const hefengAdjacentInsights = hefengCardActive
      ? evaluatedInsights.filter((ins) => cornerChars.some((ch) => isAdjacentInsightToChar(ins, ch)))
      : [];
    const poZhenAffected = evaluatedInsights.filter(
      (ins) => knightCardBonusFinal > 0 && (ins.tag === '破招' || ins.tag === '会心')
    );
    const knightAffected = evaluatedInsights.filter(
      (ins) => knightCardBonusFinal > 0 && (ins.tag === '格挡' || ins.tag === '破招')
    );
    const sanduanAffected = evaluatedInsights.filter(
      (ins) => knightCardBonusFinal > 0 && (ins.tag === '会心' || ins.tag === '闪避')
    );
    const adjacentCharCount = (ins) => effectiveChars.filter((ch) => isAdjacentInsightToChar(ins, ch)).length;
    const adjacentMaxWill = (ins) =>
      effectiveChars
        .filter((ch) => isAdjacentInsightToChar(ins, ch))
        .reduce((m, ch) => Math.max(m, ch.attrs.will), 0);
    const chuxinRows = evaluatedInsights
      .map((ins) => {
        const maxWill = adjacentMaxWill(ins);
        return { ins, maxWill, k: Math.floor(maxWill / VILLAGE.willStep) };
      })
      .filter((row) => row.k > 0);
    const chuxinAffected = chuxinRows.map((row) => row.ins);
    const zoneKnightActiveFinal =
      traitModeFinal === 'zoneKnight' && effectiveChars.length === ZONE_KNIGHT_REQUIRED_CHARS;
    // 骑士直觉 / 破阵推演 / 三段论 / 初心共鸣 每★同时为「队伍与角色」增加属性；第 51★ 起同接（间接）改为每★ +60。
    const knightAttrLabel = traitModeFinal === 'zoneKnight' ? '间接' : '同接';
    const knightAttributes = {
      stars: knightStacks,
      attack: knightStacks * KNIGHT_ATTR.attackPerStar,
      resilience: knightStacks * KNIGHT_ATTR.resiliencePerStar,
      indirect:
        Math.min(knightStacks, KNIGHT_ATTR.indirectThreshold) * KNIGHT_ATTR.indirectFirstPerStar +
        Math.max(0, knightStacks - KNIGHT_ATTR.indirectThreshold) * KNIGHT_ATTR.indirectAfterPerStar,
    };
    // 锋芒毕露：芯盒总星数 ≥ 100 时生效，每名角色驻场增伤 +0.1%/★、抗压 +3/★。
    const fengmangActive = traitModeFinal === 'hefeng' && totalStars >= HEFENG.burstMinStars;
    const fengmang = {
      active: fengmangActive,
      minStars: HEFENG.burstMinStars,
      stars: totalStars,
      garrisonPct: fengmangActive ? round2(totalStars * HEFENG.burstGarrisonPerStar) : 0,
      resilience: fengmangActive ? totalStars * HEFENG.burstResiliencePerStar : 0,
      garrisonPerStar: HEFENG.burstGarrisonPerStar,
      resiliencePerStar: HEFENG.burstResiliencePerStar,
    };
    // 三角进攻：芯盒内角色数量 ≥ 3 时，与至少 2 名角色相邻的心得卡各 +10★；三位一体：角色 ≥ 3 时全队援助增伤 +20%。
    const triangleAttackActive = traitModeFinal === 'triangle' && effectiveChars.length >= TRIANGLE.attackMinChars;
    const triangleAttackAffected = triangleAttackActive
      ? evaluatedInsights.filter((ins) => adjacentCharCount(ins) >= TRIANGLE.attackAdjacentChars)
      : [];
    const sanweiActive = traitModeFinal === 'triangle' && effectiveChars.length >= TRIANGLE.assistMinChars;
    const assistPct = sanweiActive ? TRIANGLE.assistPct : 0;
    // 村好剑：游刃有余（总星 ≥ 50 → 1号位克制时 +25%）；百炼成钢（角色 ≥ 2 → 全队驻场增伤 +15%）。
    const yourenActive = traitModeFinal === 'village' && totalStars >= VILLAGE.yourenMinStars;
    const yourenChar = effectiveChars.find((ch) => ch.slot === 1) || null;
    const yourenPct = yourenActive && yourenChar ? VILLAGE.yourenPct : 0;
    const bailianActive = traitModeFinal === 'village' && effectiveChars.length >= VILLAGE.bailianMinChars;
    const bailianGarrisonPct = bailianActive ? VILLAGE.bailianGarrisonPct : 0;

    const primaryDefs = {
      zoneKnight: { id: 'knight', name: '骑士直觉', statKey: 'perception', statLabel: '感知', perStep: 300, attrLabel: '间接' },
      hefeng: { id: 'pozhen', name: '破阵推演', statKey: 'perception', statLabel: '感知', perStep: 300, attrLabel: '同接' },
      triangle: { id: 'sanduan', name: '三段论', statKey: 'logic', statLabel: '逻辑', perStep: TRIANGLE.logicStep, attrLabel: '同接' },
      village: { id: 'chuxin', name: '初心共鸣', statKey: 'will', statLabel: '意志', perStep: VILLAGE.willStep, attrLabel: '同接' },
    };
    const primaryDef = primaryDefs[traitModeFinal];
    const primaryAffected = traitModeFinal === 'zoneKnight' ? knightAffected
      : traitModeFinal === 'hefeng' ? poZhenAffected
      : traitModeFinal === 'triangle' ? sanduanAffected
      : chuxinAffected;
    const primaryTrait = {
      ...primaryDef,
      stacks: knightStacks,
      cardBonus: knightCardBonusFinal,
      affectedUids: primaryAffected.map((i) => i.uid),
      attributes: knightAttributes,
    };

    const zoneKnightDetail = zoneKnightActiveFinal
      ? `当前场上有 ${effectiveChars.length} 名角色，满足「芯盒内角色数量等于 2」；${specialInsights.length} 张位于特殊格上的心得卡各在封顶前 +${SPECIAL_CARD_STARS}★。`
      : `当前场上有 ${effectiveChars.length} 名角色，未满足「芯盒内角色数量等于 2」（需恰好 2 名，0 / 1 / 3 名均不激活）；特殊格上的心得卡不会获得 +${SPECIAL_CARD_STARS}★。`;
    const cornerNames = cornerChars.map((ch) => ch.meta.name).join('、');
    const hefengDetail = hefengCardActive
      ? `当前场上有 ${effectiveChars.length} 名角色（≥${HEFENG.cornerMinChars}），满足激活条件；位于角落的角色：${cornerNames || '无'}。与角落角色上下左右相邻的 ${hefengAdjacentInsights.length} 张心得卡各在封顶前 +${HEFENG.cornerStars}★。`
      : `当前场上有 ${effectiveChars.length} 名角色，未满足「芯盒内角色数量不低于 ${HEFENG.cornerMinChars}」（需至少 ${HEFENG.cornerMinChars} 名角色）；与角落角色相邻的心得卡不会获得 +${HEFENG.cornerStars}★。`;
    const fengmangDetail = fengmangActive
      ? `当前芯盒总星数 ${totalStars}（≥${HEFENG.burstMinStars}），锋芒毕露已生效：每名角色驻场增伤 +${fengmang.garrisonPct}%、抗压 +${fengmang.resilience}（总星数 ${totalStars} × ${HEFENG.burstGarrisonPerStar}% / × ${HEFENG.burstResiliencePerStar}）。`
      : `当前芯盒总星数 ${totalStars}，未达到 ${HEFENG.burstMinStars}★，锋芒毕露未激活；达到 ${HEFENG.burstMinStars}★ 后，每名角色将获得驻场增伤 +${round2(totalStars * HEFENG.burstGarrisonPerStar)}%、抗压 +${totalStars * HEFENG.burstResiliencePerStar}。`;
    const sanduanCapNote = knightStacks > TRIANGLE.cardCap ? `（每张上限 +${TRIANGLE.cardCap}★）` : '';
    const sanduanDetail = `当前全队总逻辑 ${team.logic}，每满 ${TRIANGLE.logicStep} 点得 1★，当前三段论 ×${knightStacks}；会心 / 闪避心得卡每张 +${knightCardBonusFinal}★${sanduanCapNote}，影响 ${sanduanAffected.length} 张。队伍与角色属性增益：攻击 +${knightAttributes.attack}、抗压 +${knightAttributes.resilience}、同接 +${knightAttributes.indirect}。`;
    const triangleAttackDetail = triangleAttackActive
      ? `当前场上有 ${effectiveChars.length} 名角色（≥${TRIANGLE.attackMinChars}），三角进攻已激活；其中与至少 ${TRIANGLE.attackAdjacentChars} 名角色上下左右相邻的 ${triangleAttackAffected.length} 张心得卡各在封顶前 +${TRIANGLE.attackCardStars}★。`
      : `当前场上有 ${effectiveChars.length} 名角色，未满足「芯盒内角色数量不低于 ${TRIANGLE.attackMinChars}」，三角进攻未激活；与至少 ${TRIANGLE.attackAdjacentChars} 名角色相邻的心得卡不会获得 +${TRIANGLE.attackCardStars}★。`;
    const sanweiDetail = sanweiActive
      ? `当前场上有 ${effectiveChars.length} 名角色（≥${TRIANGLE.assistMinChars}），三位一体已激活：全队援助增伤 +${TRIANGLE.assistPct}%（独立增伤，不改三属性、不参与卡星判定）。`
      : `当前场上有 ${effectiveChars.length} 名角色，未满足「芯盒内角色数量不低于 ${TRIANGLE.assistMinChars}」，三位一体未激活；达到 ${TRIANGLE.assistMinChars} 名角色后全队援助增伤 +${TRIANGLE.assistPct}%。`;
    const chuxinDetail = `当前全队总意志 ${team.will}。每张心得卡按与它上下左右相邻的角色中的最高意志单独计算：每满 ${VILLAGE.willStep} 点 +1★，共影响 ${chuxinRows.length} 张、合计 ×${villageStacks}★（每张卡的加星计入其封顶前原始星级）。队伍与角色面板属性按合计 ×${villageStacks} 计算：攻击 +${knightAttributes.attack}、抗压 +${knightAttributes.resilience}、同接 +${knightAttributes.indirect}。`;
    const yourenDetail = yourenActive
      ? `当前芯盒总星数 ${totalStars}（≥${VILLAGE.yourenMinStars}），游刃有余已生效：1号位${yourenChar ? `（${yourenChar.meta.name}）` : ''}对抗属性克制对手时，对抗结束后该属性值 +${VILLAGE.yourenPct}%（战斗结算类效果，仅作展示，不改棋盘三属性与卡星）。`
      : `当前芯盒总星数 ${totalStars}，未达到 ${VILLAGE.yourenMinStars}★，游刃有余未激活；达到 ${VILLAGE.yourenMinStars}★ 后，1号位对抗属性克制对手时，对抗结束后该属性值 +${VILLAGE.yourenPct}%。`;
    const bailianDetail = bailianActive
      ? `当前场上有 ${effectiveChars.length} 名角色（≥${VILLAGE.bailianMinChars}），2号位已登场，百炼成钢已激活：全队驻场增伤 +${VILLAGE.bailianGarrisonPct}%（独立增伤，不改三属性、不参与卡星判定）。`
      : `当前场上有 ${effectiveChars.length} 名角色，未满足「芯盒内角色数量不低于 ${VILLAGE.bailianMinChars}」，百炼成钢未激活；2号位角色首次登场后，全队驻场增伤 +${VILLAGE.bailianGarrisonPct}%。`;

    // 6) 相邻角色获得：按最终星级计算每张心得卡的固定主属性 / 百分比词条 / 特性，
    //    并汇总到与它上下左右边相邻的角色（斜对角不算）。仅作为角色面板加成展示，不改变意志/逻辑/感知，也不参与卡星判定。
    const charGainBuckets = new Map(
      effectiveChars.map((ch) => [ch.uid, { sources: [], mainStats: {}, attrs: [], byAttr: {} }])
    );
    evaluatedInsights.forEach((ins) => {
      ins.gain = cardGainAt(ins.card, ins.level, totalStars);
      ins.adjacentChars = effectiveChars.filter((ch) => isAdjacentInsightToChar(ins, ch)).map((ch) => ch.uid);
      if (!ins.gain) return;
      ins.adjacentChars.forEach((uid) => {
        const bucket = charGainBuckets.get(uid);
        if (!bucket) return;
        const g = ins.gain;
        bucket.sources.push({
          uid: ins.uid,
          cardId: ins.cardId,
          name: ins.card.name,
          rarityId: ins.rarityId,
          rarityLabel: ins.rarityLabel,
          tag: ins.tag,
          stars: ins.stars,
          level: g.level,
          mainAttr: g.mainAttr,
          mainValue: g.mainValue,
          attrs: g.attrs.map((a) => ({ name: a.name, percent: a.percent })),
          trait: g.trait,
          r: ins.r,
          c: ins.c,
          key: ins.key,
          special: ins.special,
        });
        bucket.mainStats[g.mainAttr] = round2((bucket.mainStats[g.mainAttr] || 0) + g.mainValue);
        g.attrs.forEach((a) => {
          const existing = bucket.attrs.find((x) => x.name === a.name);
          if (existing) existing.percent = round2(existing.percent + a.percent);
          else bucket.attrs.push({ name: a.name, percent: a.percent });
          if (!bucket.byAttr[a.name]) bucket.byAttr[a.name] = [];
          bucket.byAttr[a.name].push({ uid: ins.uid, cardId: ins.cardId, name: ins.card.name, value: a.percent });
        });
      });
    });
    effectiveChars = effectiveChars.map((ch) => ({
      ...ch,
      // 驻场增伤按当前芯盒特性结算：区域骑士=覆盖特殊格 +20%；合锋破阵=锋芒毕露；
      // 三角进攻=无；村好剑=百炼成钢（全队 +15%）。
      garrisonPct:
        traitModeFinal === 'hefeng' ? fengmang.garrisonPct
        : traitModeFinal === 'village' ? bailianGarrisonPct
        : traitModeFinal === 'triangle' ? 0
        : ch.garrisonPct,
      assistPct: sanweiActive ? TRIANGLE.assistPct : 0,
      counterPct: yourenActive && ch.slot === 1 ? VILLAGE.yourenPct : 0,
      gains: charGainBuckets.get(ch.uid) || { sources: [], mainStats: {}, attrs: [], byAttr: {} },
    }));

    const zoneLinkNames = specialChars.map((ch) => ch.meta.name).join('、');
    const zoneLinkDetail = specialChars.length
      ? `${zoneLinkNames}覆盖特殊格，各获得 ${GARRISON_PCT}%「驻场增伤」；该增伤为独立面板属性，三属性仍为「基础 + 邻卡共鸣 + 总星共鸣」，不参与心得卡星级判定。`
      : `尚无角色覆盖特殊格；角色 2×2 占地覆盖特殊格时，该角色获得 ${GARRISON_PCT}%「驻场增伤」，三属性不受影响。`;
    // 芯盒特性四选一：按当前特性列出三个效果。
    let traits;
    if (traitModeFinal === 'hefeng') {
      traits = [
        {
          id: 'pozhen',
          name: '破阵推演',
          quality: 1,
          active: knightStacks > 0,
          count: knightStacks,
          activeLabel: knightStacks > 0 ? `已生效 ×${knightStacks}` : '未触发',
          main: `破招、会心心得卡 ★+1（每张上限 +${KNIGHT_CARD_CAP}★）`,
          sub: `队伍感知每提升 300 点获得 1★：破招、会心心得卡各 +1★，每张最多 +${KNIGHT_CARD_CAP}★；每★使队伍与角色攻击 +${KNIGHT_ATTR.attackPerStar}、抗压 +${KNIGHT_ATTR.resiliencePerStar}、同接 +${KNIGHT_ATTR.indirectFirstPerStar}（第 1–${KNIGHT_ATTR.indirectThreshold}★），第 ${KNIGHT_ATTR.indirectThreshold + 1}★ 起同接每★ +${KNIGHT_ATTR.indirectAfterPerStar}`,
          detail: `当前全队总感知 ${team.perception}，每满 300 点得 1★，当前破阵推演 ×${knightStacks}；破招 / 会心心得卡每张 +${knightCardBonusFinal}★（上限 +${KNIGHT_CARD_CAP}★），影响 ${poZhenAffected.length} 张。队伍与角色属性增益：攻击 +${knightAttributes.attack}、抗压 +${knightAttributes.resilience}、同接 +${knightAttributes.indirect}。`,
          affectedUids: poZhenAffected.map((i) => i.uid),
          cardBonus: knightCardBonusFinal,
          attributes: knightAttributes,
        },
        {
          id: 'hefeng',
          name: '合锋破阵',
          quality: 2,
          active: hefengCardActive,
          count: hefengAdjacentInsights.length,
          activeLabel: hefengCardActive
            ? `已生效 · ${hefengAdjacentInsights.length}张`
            : `未激活 · 角色${effectiveChars.length}＜${HEFENG.cornerMinChars}`,
          main: `与角落角色相邻的心得卡 ★+${HEFENG.cornerStars}`,
          sub: `激活条件：芯盒内角色数量不低于 ${HEFENG.cornerMinChars}。激活后，与位于角落的角色相邻（上下左右）的每张心得卡 +${HEFENG.cornerStars}★（封顶前计入，不随相邻角落角色数量叠加）`,
          detail: hefengDetail,
          affectedUids: hefengAdjacentInsights.map((i) => i.uid),
          cornerCharUids: cornerChars.map((ch) => ch.uid),
          requiredChars: HEFENG.cornerMinChars,
          charCount: effectiveChars.length,
          cornerStars: HEFENG.cornerStars,
        },
        {
          id: 'fengmang',
          name: '锋芒毕露',
          quality: 3,
          active: fengmangActive,
          count: totalStars,
          activeLabel: fengmangActive
            ? `已生效 · ${totalStars}★`
            : `未激活 · ${totalStars}★＜${HEFENG.burstMinStars}★`,
          main: `角色驻场增伤 +${HEFENG.burstGarrisonPerStar}%/★、抗压 +${HEFENG.burstResiliencePerStar}/★`,
          sub: `激活条件：芯盒总星数不低于 ${HEFENG.burstMinStars}。激活后，每名角色获得驻场增伤 +${HEFENG.burstGarrisonPerStar}%/★、抗压 +${HEFENG.burstResiliencePerStar}/★（按芯盒总星数计算）`,
          detail: fengmangDetail,
          affectedUids: fengmangActive ? effectiveChars.map((ch) => ch.uid) : [],
          minStars: HEFENG.burstMinStars,
          garrisonPct: fengmang.garrisonPct,
          resilience: fengmang.resilience,
        },
      ];
    } else if (traitModeFinal === 'triangle') {
      traits = [
        {
          id: 'sanduan',
          name: '三段论',
          quality: 1,
          active: knightStacks > 0,
          count: knightStacks,
          activeLabel: knightStacks > 0 ? `已生效 ×${knightStacks}` : '未触发',
          main: `会心、闪避心得卡 ★+1（每张上限 +${TRIANGLE.cardCap}★）`,
          sub: `芯盒逻辑每提升 ${TRIANGLE.logicStep} 点获得 1★：会心、闪避心得卡各 +1★，每张最多 +${TRIANGLE.cardCap}★；每★使队伍与角色攻击 +${KNIGHT_ATTR.attackPerStar}、抗压 +${KNIGHT_ATTR.resiliencePerStar}、同接 +${KNIGHT_ATTR.indirectFirstPerStar}（第 1–${KNIGHT_ATTR.indirectThreshold}★），第 ${KNIGHT_ATTR.indirectThreshold + 1}★ 起同接每★ +${KNIGHT_ATTR.indirectAfterPerStar}`,
          detail: sanduanDetail,
          affectedUids: sanduanAffected.map((i) => i.uid),
          cardBonus: knightCardBonusFinal,
          attributes: knightAttributes,
        },
        {
          id: 'sanjiao',
          name: '三角进攻',
          quality: 2,
          active: triangleAttackActive,
          count: triangleAttackAffected.length,
          activeLabel: triangleAttackActive
            ? `已生效 · ${triangleAttackAffected.length}张`
            : `未激活 · 角色${effectiveChars.length}＜${TRIANGLE.attackMinChars}`,
          main: `与至少 ${TRIANGLE.attackAdjacentChars} 名角色相邻的心得卡 ★+${TRIANGLE.attackCardStars}`,
          sub: `激活条件：芯盒内角色数量不低于 ${TRIANGLE.attackMinChars}。激活后，与至少 ${TRIANGLE.attackAdjacentChars} 名角色上下左右相邻的每张心得卡 +${TRIANGLE.attackCardStars}★（封顶前计入，不随相邻角色数量叠加）`,
          detail: triangleAttackDetail,
          affectedUids: triangleAttackAffected.map((i) => i.uid),
          requiredChars: TRIANGLE.attackMinChars,
          adjacentChars: TRIANGLE.attackAdjacentChars,
          cardStars: TRIANGLE.attackCardStars,
          charCount: effectiveChars.length,
        },
        {
          id: 'sanwei',
          name: '三位一体',
          quality: 3,
          active: sanweiActive,
          count: effectiveChars.length,
          activeLabel: sanweiActive
            ? `已生效 · 援助增伤 +${TRIANGLE.assistPct}%`
            : `未激活 · 角色${effectiveChars.length}＜${TRIANGLE.assistMinChars}`,
          main: `援助增伤 +${TRIANGLE.assistPct}%`,
          sub: `激活条件：芯盒内角色数量不低于 ${TRIANGLE.assistMinChars}。激活后，全队援助增伤 +${TRIANGLE.assistPct}%（独立增伤，不改变意志 / 逻辑 / 感知，也不参与卡星判定）`,
          detail: sanweiDetail,
          affectedUids: sanweiActive ? effectiveChars.map((ch) => ch.uid) : [],
          requiredChars: TRIANGLE.assistMinChars,
          assistPct: TRIANGLE.assistPct,
        },
      ];
    } else if (traitModeFinal === 'village') {
      traits = [
        {
          id: 'chuxin',
          name: '初心共鸣',
          quality: 1,
          active: villageStacks > 0,
          count: villageStacks,
          activeLabel: villageStacks > 0 ? `已生效 ×${villageStacks}` : '未触发',
          main: `相邻角色最高意志每 ${VILLAGE.willStep} 点，该心得卡 ★+1`,
          sub: `相邻角色最高意志每提升 ${VILLAGE.willStep} 点，该心得卡 +1★（每张卡按自己相邻角色的最高意志单独计算，不设上限）；每★使队伍与角色攻击 +${KNIGHT_ATTR.attackPerStar}、抗压 +${KNIGHT_ATTR.resiliencePerStar}、同接 +${KNIGHT_ATTR.indirectFirstPerStar}（第 1–${KNIGHT_ATTR.indirectThreshold}★），第 ${KNIGHT_ATTR.indirectThreshold + 1}★ 起同接每★ +${KNIGHT_ATTR.indirectAfterPerStar}`,
          detail: chuxinDetail,
          affectedUids: chuxinAffected.map((i) => i.uid),
          attributes: knightAttributes,
        },
        {
          id: 'youren',
          name: '游刃有余',
          quality: 2,
          active: yourenActive,
          count: totalStars,
          activeLabel: yourenActive
            ? `已生效 · 克制 +${VILLAGE.yourenPct}%`
            : `未激活 · 总星${totalStars}＜${VILLAGE.yourenMinStars}`,
          main: `1号位克制对手时，对抗结束后该属性值 +${VILLAGE.yourenPct}%`,
          sub: `激活条件：芯盒总星数不低于 ${VILLAGE.yourenMinStars}。激活后，1号位对抗属性克制对手时，对抗结束后该属性值 +${VILLAGE.yourenPct}%（战斗结算类效果，仅作展示，不改变棋盘三属性与卡星）`,
          detail: yourenDetail,
          affectedUids: yourenActive && yourenChar ? [yourenChar.uid] : [],
          minStars: VILLAGE.yourenMinStars,
          pct: VILLAGE.yourenPct,
        },
        {
          id: 'bailian',
          name: '百炼成钢',
          quality: 3,
          active: bailianActive,
          count: effectiveChars.length,
          activeLabel: bailianActive
            ? `已生效 · 全队驻场增伤 +${VILLAGE.bailianGarrisonPct}%`
            : `未激活 · 角色${effectiveChars.length}＜${VILLAGE.bailianMinChars}`,
          main: `2号位角色首次登场后，全队驻场增伤提升 ${VILLAGE.bailianGarrisonPct}%`,
          sub: `激活条件：芯盒内角色数量不低于 ${VILLAGE.bailianMinChars}。2号位角色首次登场后，全队驻场增伤提升 ${VILLAGE.bailianGarrisonPct}%（独立增伤，不改变意志 / 逻辑 / 感知，也不参与卡星判定）`,
          detail: bailianDetail,
          affectedUids: bailianActive ? effectiveChars.map((ch) => ch.uid) : [],
          requiredChars: VILLAGE.bailianMinChars,
          garrisonPct: bailianGarrisonPct,
        },
      ];
    } else {
      traits = [
        {
          id: 'knight',
          name: '骑士直觉',
          quality: 1,
          active: knightStacks > 0,
          count: knightStacks,
          activeLabel: knightStacks > 0 ? `已生效 ×${knightStacks}` : '未触发',
          main: `破招、格挡心得卡 ★+1（每张上限 +${KNIGHT_CARD_CAP}★）`,
          sub: `队伍感知每提升 300 点获得 1★：破招、格挡心得卡各 +1★，每张最多 +${KNIGHT_CARD_CAP}★；每★使队伍与角色攻击 +${KNIGHT_ATTR.attackPerStar}、抗压 +${KNIGHT_ATTR.resiliencePerStar}、间接 +${KNIGHT_ATTR.indirectFirstPerStar}（第 1–${KNIGHT_ATTR.indirectThreshold}★），第 ${KNIGHT_ATTR.indirectThreshold + 1}★ 起间接每★ +${KNIGHT_ATTR.indirectAfterPerStar}`,
          detail: `当前全队总感知 ${team.perception}，每满 300 点得 1★，当前骑士直觉 ×${knightStacks}；破招 / 格挡心得卡每张 +${knightCardBonusFinal}★（上限 +${KNIGHT_CARD_CAP}★），影响 ${knightAffected.length} 张。队伍与角色属性增益：攻击 +${knightAttributes.attack}、抗压 +${knightAttributes.resilience}、间接 +${knightAttributes.indirect}。`,
          affectedUids: knightAffected.map((i) => i.uid),
          cardBonus: knightCardBonusFinal,
          attributes: knightAttributes,
        },
        {
          id: 'zoneLink',
          name: '区域联动',
          quality: 2,
          active: specialChars.length > 0,
          count: specialChars.length,
          activeLabel: specialChars.length > 0 ? `已生效 · ${specialChars.length}名` : '待触发',
          main: `角色获得 ${GARRISON_PCT}% 驻场增伤`,
          sub: `角色 2×2 占地覆盖特殊格时，该角色获得 ${GARRISON_PCT}% 驻场增伤（独立增伤，不改变意志 / 逻辑 / 感知，也不参与卡星判定）`,
          detail: zoneLinkDetail,
          affectedUids: specialChars.map((ch) => ch.uid),
        },
        {
          id: 'zoneKnight',
          name: '区域骑士',
          quality: 3,
          active: zoneKnightActiveFinal,
          count: specialInsights.length,
          activeLabel: zoneKnightActiveFinal ? `已生效 · ${specialInsights.length}张` : `未激活 · 角色${effectiveChars.length}≠${ZONE_KNIGHT_REQUIRED_CHARS}`,
          main: `位于特殊格上的心得卡 ★+${SPECIAL_CARD_STARS}`,
          sub: `激活条件：芯盒内角色数量等于 ${ZONE_KNIGHT_REQUIRED_CHARS}。激活后，位于特殊格上的每张心得卡各 +${SPECIAL_CARD_STARS}★（封顶前计入）`,
          detail: zoneKnightDetail,
          affectedUids: zoneKnightActiveFinal ? specialInsights.map((i) => i.uid) : [],
          requiredChars: ZONE_KNIGHT_REQUIRED_CHARS,
          charCount: effectiveChars.length,
        },
      ];
    }

    const hefeng = {
      mode: traitModeFinal,
      cornerStars: HEFENG.cornerStars,
      cornerMinChars: HEFENG.cornerMinChars,
      cornerChars,
      cornerCharUids: cornerChars.map((ch) => ch.uid),
      cardActive: hefengCardActive,
      adjacentUids: hefengAdjacentInsights.map((i) => i.uid),
      poZhen: {
        stacks: knightStacks,
        cardBonus: knightCardBonusFinal,
        affectedUids: poZhenAffected.map((i) => i.uid),
        attributes: knightAttributes,
      },
      fengmang,
    };
    const triangle = {
      mode: 'triangle',
      attackActive: triangleAttackActive,
      attackAffectedUids: triangleAttackAffected.map((i) => i.uid),
      assistActive: sanweiActive,
      assistPct,
    };
    const village = {
      mode: 'village',
      stackingStars: villageStacks,
      chuxinRows,
      yourenActive,
      yourenPct,
      yourenCharUid: yourenChar ? yourenChar.uid : null,
      bailianActive,
      bailianGarrisonPct,
    };

    return {
      traitMode: traitModeFinal,
      traitModeLabel: TRAIT_MODE_LABELS[traitModeFinal],
      effectiveChars,
      team,
      insights: evaluatedInsights,
      insightByKey,
      totalStars,
      cardCount: evaluatedInsights.length,
      charCount: effectiveChars.length,
      specialChars,
      specialInsights,
      knightStacks,
      knightAttributes,
      knightAttrLabel,
      primaryTrait,
      cornerChars,
      hefeng,
      fengmang,
      triangle,
      village,
      villageStacks,
      assist: {
        active: sanweiActive,
        pct: assistPct,
        minChars: TRIANGLE.assistMinChars,
      },
      youren: {
        active: yourenActive,
        minStars: VILLAGE.yourenMinStars,
        pct: VILLAGE.yourenPct,
        charUid: yourenChar ? yourenChar.uid : null,
      },
      bailian: {
        active: bailianActive,
        minChars: VILLAGE.bailianMinChars,
        garrisonPct: bailianGarrisonPct,
      },
      resonance: RESONANCE,
      resonanceIterations,
      resonanceConverged,
      MAX_CARD_LEVEL,
      traits,
      traitById: Object.fromEntries(traits.map((t) => [t.id, t])),
      ruleCardIds: Object.keys(HANDLERS).map(Number).sort((a, b) => a - b),
    };
  }

  return {
    ROWS,
    COLS,
    MAX_CHARS,
    MAX_UNLOCK_POINTS,
    SPECIAL_CARD_STARS,
    GARRISON_PCT,
    SPECIAL_CHAR_PCT,
    ZONE_KNIGHT_REQUIRED_CHARS,
    KNIGHT_CARD_CAP,
    KNIGHT_ATTR,
    TRAIT_MODES,
    TRAIT_MODE_LABELS,
    TRAIT_BASE_UNLOCK,
    HEFENG,
    TRIANGLE,
    VILLAGE,
    BOARD_CORNER_SET,
    RESONANCE,
    MAX_CARD_LEVEL,
    SPECIAL_COORDS,
    SPECIAL_CELLS,
    SPECIAL_SET,
    CENTER_CELLS,
    HEFENG_SPECIAL_COORDS,
    HEFENG_SPECIAL_CELLS,
    HEFENG_SPECIAL_SET,
    HEFENG_INITIAL_COORDS,
    HEFENG_INITIAL_CELLS,
    TRIANGLE_INITIAL_COORDS,
    TRIANGLE_INITIAL_CELLS,
    TRIANGLE_SPECIAL_COORDS,
    TRIANGLE_SPECIAL_CELLS,
    TRIANGLE_SPECIAL_SET,
    VILLAGE_SPECIAL_COORDS,
    VILLAGE_SPECIAL_CELLS,
    VILLAGE_SPECIAL_SET,
    VILLAGE_INITIAL_COORDS,
    VILLAGE_INITIAL_CELLS,
    normalizeTraitMode,
    baseUnlockPointsFor,
    initialCellsFor,
    specialCellsFor,
    specialSetFor,
    specialCoordsFor,
    CHARACTERS,
    CHAR_MAP,
    TAGS,
    ATTRS,
    RARITY_LABELS,
    RARITY_ORDER,
    keyOf,
    inBounds,
    createInitialState,
    charFootprintKeys,
    charCoversSpecial,
    charIsInCorner,
    unlockableCells,
    charFootprintSet,
    insightCellSet,
    validInsightCells,
    validCharAnchors,
    normalizeState,
    cardGainAt,
    evaluate,
  };
});
