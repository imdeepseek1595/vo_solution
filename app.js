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
  ICONS.all = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg>`;

  /* ───────────── 心得卡墨线插画 ─────────────
     白纸卡 + 黑色粗墨线剪影，负形用纸白切出；按卡名 / 分类取图。 */
  const CARD_ART = {
    '钓鱼': `<svg viewBox="0 0 120 92" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10 70c18 16 43 17 64 7 12-6 24-7 36-2" stroke-width="5"/><path d="M22 82c20 5 41 2 58-7" stroke-width="3.5"/><path d="M27 36c8-15 23-21 38-15" stroke-width="3" stroke-dasharray="1 9"/><path d="M34 29c-8-8-11-14-12-20 8 3 13 8 17 16" fill="currentColor" stroke-width="3"/></g><path d="M26 55c12-23 35-28 53-17 6 4 11 9 15 16-10 16-30 24-50 15-8-4-14-9-18-14Z" fill="currentColor"/><path d="M94 54c7-10 13-15 20-16-1 9-4 14-12 19 7 2 12 7 14 13-9 0-15-5-22-16Z" fill="currentColor"/><path d="M40 42c5-14 13-24 25-29-2 10-1 18 3 25" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M45 40 33 27c2 10 1 18-2 27l13-7" fill="currentColor"/><path d="M48 51c13 4 24 2 33-5" fill="none" stroke="#f3f3f5" stroke-width="4" stroke-linecap="round"/><circle cx="69" cy="46" r="4.2" fill="#f3f3f5"/><circle cx="70" cy="46" r="2" fill="currentColor"/><circle cx="21" cy="33" r="4" fill="currentColor"/><circle cx="34" cy="18" r="2.8" fill="currentColor"/><circle cx="27" cy="11" r="2" fill="currentColor"/><path d="M100 22l4-8M110 30l9-3" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>`,
    '心之壁': `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M22 14h68v64H20V34h50v34H34V46h20v10h-7" fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="miter" stroke-linecap="square"/><path d="M93 18c9-3 17-9 23-16-1 8-4 14-9 19 7 0 12 2 15 7-8 2-14 1-21-1 5 6 7 12 6 19-6-6-11-14-14-28Z" fill="currentColor"/><path d="M8 74l11 6M8 84h13M100 68l9 7" stroke="currentColor" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="12" cy="18" r="3" fill="currentColor"/></svg>`,
    '同社情': `<svg viewBox="0 0 120 92" aria-hidden="true"><g fill="currentColor"><path d="M8 88c1-18 8-31 21-41l16-12c5-3 10 2 7 7l-9 11c8-7 16-13 22-16 6-3 11 4 6 9L54 64c8-5 15-9 21-11 7-2 10 4 5 9L64 76c5-3 10-5 15-5 6 0 7 7 2 10l-21 12Z"/><g transform="translate(120 0) scale(-1 1)"><path d="M8 88c1-18 8-31 21-41l16-12c5-3 10 2 7 7l-9 11c8-7 16-13 22-16 6-3 11 4 6 9L54 64c8-5 15-9 21-11 7-2 10 4 5 9L64 76c5-3 10-5 15-5 6 0 7 7 2 10l-21 12Z"/></g></g><g fill="none" stroke="#f3f3f5" stroke-width="2.8" stroke-linecap="round"><path d="M25 76c9-7 19-16 29-26M34 81c9-7 18-15 27-24M93 76c-9-7-19-16-29-26M84 81c-9-7-18-15-27-24"/></g><path d="M60 6v13M60 12l-8-9M60 12l8-9M47 12l5 8M73 12l-5 8" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/></svg>`,
    '高能时刻': `<svg viewBox="0 0 120 92" aria-hidden="true"><circle cx="61" cy="17" r="9" fill="currentColor"/><path d="M60 30 43 47l15 5-9 18 29-21-15-4 18-9Z" fill="currentColor"/><g stroke="currentColor" stroke-width="7" stroke-linecap="round" fill="none"><path d="M58 35 36 27 21 36"/><path d="M62 35 81 25 99 30"/><path d="M51 68 32 81 17 75"/><path d="M69 56 88 68 101 83"/></g><path d="M14 14l9 6-8 5 6 6-10 2M103 48l9-6-4 9 8 3-9 4" stroke="currentColor" stroke-width="3.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 54h14M8 64h10M98 10h14" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
    '贴贴': `<svg viewBox="0 0 120 92" aria-hidden="true"><circle cx="43" cy="31" r="16" fill="currentColor"/><circle cx="78" cy="28" r="14" fill="currentColor"/><path d="M17 86c0-24 10-40 27-40 9 0 15 5 19 13 5-11 14-17 25-14 15 3 21 18 19 41Z" fill="currentColor"/><g fill="none" stroke="#f3f3f5" stroke-width="3.2" stroke-linecap="round"><path d="M44 43c2 11 1 21-2 31M79 40c-3 10-8 18-15 25"/><path d="M30 74c8-6 16-8 24-7M79 70c-6-5-11-8-17-10"/></g><path d="M56 17c4-5 12-6 17-1M22 20l-9-6M101 18l9-6M17 32H6M105 30h11" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
    '心眼': `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M12 48c16-28 50-34 78-10 7 6 13 9 20 10-10 22-38 34-64 27-14-4-25-12-34-27Z" fill="currentColor"/><path d="M28 47c12-18 36-22 56-9-10 19-34 24-56 9Z" fill="#f3f3f5"/><circle cx="57" cy="46" r="13" fill="currentColor"/><circle cx="52" cy="41" r="4" fill="#f3f3f5"/><path d="M24 82c21 5 45 3 68-7" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M60 6v10M30 10l5 9M90 10l-5 9M10 24l9 5M110 24l-9 5" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
    '联动': `<svg viewBox="0 0 120 92" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round"><circle cx="60" cy="46" r="25"/><ellipse cx="60" cy="46" rx="48" ry="16" transform="rotate(-32 60 46)"/><ellipse cx="60" cy="46" rx="48" ry="16" transform="rotate(32 60 46)"/></g><circle cx="60" cy="46" r="9" fill="currentColor"/><circle cx="23" cy="24" r="7" fill="currentColor" stroke="#f3f3f5" stroke-width="2.5"/><circle cx="97" cy="68" r="7" fill="currentColor" stroke="#f3f3f5" stroke-width="2.5"/><path d="M104 20l8-8M112 36h7M96 10v8" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>`,
    '年功序列': `<svg viewBox="0 0 120 92" aria-hidden="true"><circle cx="34" cy="28" r="12" fill="currentColor"/><path d="M8 86c0-26 9-44 26-44 10 0 17 8 21 23l7 21Z" fill="currentColor"/><path d="M58 38 98 18v38L58 46Z" fill="currentColor"/><rect x="51" y="36" width="11" height="16" rx="2.5" fill="currentColor"/><path d="M65 51l8 24 9-3-7-22Z" fill="currentColor"/><g stroke="currentColor" stroke-width="4.5" fill="none" stroke-linecap="round"><path d="M104 22l9-7M106 36h10M104 50l9 7"/></g></svg>`,
    block: [
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M60 6 101 20v29c0 23-17 37-41 45C36 86 19 72 19 49V20L60 6Z" fill="currentColor"/><path d="M60 20v44M40 38h40" stroke="#f3f3f5" stroke-width="8" stroke-linecap="round"/><path d="M14 26 4 19M106 26l10-7M8 54H0M112 54h8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M12 86V58h16V40h15V20h18v20h16v18h16v10h15v18H12Z" fill="currentColor"/><g stroke="#f3f3f5" stroke-width="3.5" fill="none"><path d="M12 70h96M12 80h96M42 58v12M74 58v12M36 70v10M62 70v10M88 70v10"/></g><path d="M24 86V66h20V46h32v20h20v20Z" fill="currentColor"/><path d="M52 56h16v14H52z" fill="#f3f3f5"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M60 6 101 20v29c0 23-17 37-41 45C36 86 19 72 19 49V20L60 6Z" fill="currentColor"/><path d="M60 20 88 30v20c0 15-11 25-28 31-17-6-28-16-28-31V30L60 20Z" fill="#f3f3f5"/><path d="M60 34 75 40v12c0 9-6 15-15 19-9-4-15-10-15-19V40L60 34Z" fill="currentColor"/></svg>`,
    ],
    dodge: [
      `<svg viewBox="0 0 120 92" aria-hidden="true"><circle cx="82" cy="16" r="9" fill="currentColor"/><path d="M76 29 52 46l15 5-10 18 31-21-15-5 19-9Z" fill="currentColor"/><g stroke="currentColor" stroke-width="7" stroke-linecap="round" fill="none"><path d="M57 38 36 32 20 38"/><path d="M80 34 96 26 108 30"/><path d="M58 68 40 82 22 78"/><path d="M74 56 92 68 106 84"/></g><path d="M8 24h26M4 36h20M8 48h16" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M10 78c20-10 36-8 50 2 13 9 28 8 42-3M6 62c18-11 35-11 52-1" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M64 22c4-7 13-9 20-3l15 16c6 6 3 14-5 14H66c-11 0-17-6-15-14l6-15c3-5 8-4 11 1Z" fill="currentColor"/><path d="M61 42h28M56 48h36" stroke="#f3f3f5" stroke-width="3.2" stroke-linecap="round"/><path d="M30 18c10-7 22-8 34-4" stroke="currentColor" stroke-width="4.5" fill="none" stroke-linecap="round"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M52 8c-16 0-27 11-27 25 0 9 4 15 12 21-14 5-23 15-23 30 21-7 38 2 57-2 21-4 33-19 33-38C104 24 82 8 52 8Z" fill="currentColor"/><path d="M37 36c6-6 13-6 19 0M56 36c6-6 13-6 19 0" stroke="#f3f3f5" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M31 82c8-9 19-12 31-9 11 3 21 0 28-9" stroke="#f3f3f5" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="106" cy="16" r="4" fill="currentColor"/><circle cx="115" cy="30" r="2.5" fill="currentColor"/><circle cx="102" cy="6" r="2" fill="currentColor"/></svg>`,
    ],
    crit: [
      `<svg viewBox="0 0 120 92" aria-hidden="true"><circle cx="54" cy="48" r="31" fill="none" stroke="currentColor" stroke-width="7"/><circle cx="54" cy="48" r="18" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="54" cy="48" r="6" fill="currentColor"/><path d="M54 6v18M54 72v18M10 48h18M80 48h18" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M108 6 64 44" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/><path d="M110 4l-2 16-14-2Z" fill="currentColor"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M100 6 114 20 54 80 40 66Z" fill="currentColor"/><path d="M22 56 58 92" stroke="currentColor" stroke-width="7.5" stroke-linecap="round"/><path d="M48 72 28 92" stroke="currentColor" stroke-width="8" stroke-linecap="round"/><path d="M14 14l11 3-8 8ZM102 68l9-3-2 9Z" fill="currentColor"/><path d="M88 84l12 4M104 78l8 9" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M8 46c16-25 42-34 68-27 16 4 28 14 36 27-16 24-44 33-70 26-14-4-25-12-34-26Z" fill="currentColor"/><circle cx="60" cy="46" r="19" fill="#f3f3f5"/><circle cx="60" cy="46" r="11" fill="currentColor"/><circle cx="56" cy="42" r="4" fill="#f3f3f5"/><path d="M60 4v8M24 10l5 8M96 10l-5 8M6 24l8 5M114 24l-8 5" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
    ],
    break: [
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M68 4 28 52h23l-10 36 45-58H62l18-26Z" fill="currentColor"/><path d="M16 20l12 9M10 70l16-3M104 26l-14 9M104 72l-15-7M92 86l-8-8" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M6 76c15-4 23-14 28-29 5-13 16-20 28-16l22 9c10 4 11 16 3 23l-18 15c-9 8-22 11-34 7L6 76Z" fill="currentColor"/><path d="M68 34v18M80 40v17M92 48v13" stroke="#f3f3f5" stroke-width="4.2" stroke-linecap="round"/><path d="M96 18l12-6M100 28h14M8 52h12M12 40h8" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/></svg>`,
      `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M60 6 101 20v29c0 23-17 37-41 45C36 86 19 72 19 49V20L60 6Z" fill="currentColor"/><path d="M64 6 49 34l14 10-12 15 8 15-9 16" fill="none" stroke="#f3f3f5" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M103 38l10-5-3 11 8 2-11 6ZM104 66l9 4-8 5 4 8-10-6Z" fill="currentColor"/></svg>`,
    ],
  };
  function cardArt(card) {
    const cat = CAT[card.tagId];
    const custom = CARD_ART[card.name];
    if (typeof custom === 'string') return custom;
    const variants = (cat && CARD_ART[cat.key]) || CARD_ART.block;
    return variants[Number(card.id) % variants.length];
  }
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
  const solverLineup = $('solverLineup');
  const solverPrioAttrs = $('solverPrioAttrs');
  const solverExclude = $('solverExclude');
  const traitSwitch = $('traitSwitch');
  const solverOverlay = $('solverOverlay');
  const solverOverlayMsg = $('solverOverlayMsg');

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
  let pinnedHover = null;
  let lastPointerType = '';
  const COARSE_HOVER = typeof window.matchMedia === 'function' ? window.matchMedia('(hover: none), (pointer: coarse)') : null;
  const isTouchUi = () => !!(COARSE_HOVER && COARSE_HOVER.matches);
  const shouldPinHover = () => isTouchUi() || lastPointerType === 'touch';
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
  const MAIN_ATTR_NAME = { block: '格挡值', dodge: '闪避值', crit: '会心值', break: '破招值' }; // 四维 key → 主属性名
  const MAIN_ATTR_SHORT = { block: '格', dodge: '闪', crit: '会', break: '破' }; // 棋盘角色卡上四维的紧凑标签（完整名称见悬浮提示与 aria-label）
  // lineup：勾选的上场角色（按 CHAR_ORDER 顺序全部上场求解；未勾选的不上场）。
  let solver = { candidates: {}, target: 'slot1', minStars: 0, lineup: CHAR_ORDER.slice(), prioAttrs: { block: '', dodge: '', crit: '', break: '' }, exclude: { role1: [], role2: [], role3: [] } };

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
        const prioAttrs = { block: '', dodge: '', crit: '', break: '' };
        if (parsed && parsed.prioAttrs && typeof parsed.prioAttrs === 'object') {
          CAT_KEYS.forEach((k) => {
            prioAttrs[k] = CHAR_ORDER.includes(parsed.prioAttrs[k]) ? parsed.prioAttrs[k] : '';
          });
        }
        const exclude = { role1: [], role2: [], role3: [] };
        if (parsed && parsed.exclude && typeof parsed.exclude === 'object') {
          CHAR_ORDER.forEach((cid) => {
            exclude[cid] = Array.isArray(parsed.exclude[cid])
              ? parsed.exclude[cid].filter((k) => CAT_KEYS.includes(k))
              : [];
          });
        }
        // 上场角色：旧存档没有该字段时默认三名角色全部勾选；显式保存的空数组表示一名都不勾选。
        const lineup = parsed && Array.isArray(parsed.lineup)
          ? CHAR_ORDER.filter((cid) => parsed.lineup.includes(cid))
          : CHAR_ORDER.slice();
        solver = { candidates, target, minStars, prioAttrs, exclude, lineup };
      }
    } catch (err) { /* ignore */ }
  }
  function saveSolver() {
    try { localStorage.setItem(SOLVER_KEY, JSON.stringify(solver)); } catch (e) { /* ignore */ }
  }
  /** 当前勾选的上场角色 id 列表（始终按 CHAR_ORDER 顺序，即 1/2/3 号位的出场顺序）。 */
  function solverLineupIds() {
    const l = Array.isArray(solver.lineup) ? solver.lineup : CHAR_ORDER;
    return CHAR_ORDER.filter((cid) => l.includes(cid));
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
    return `<div class="gain-main"><span class="gain-main-attr">${esc(gain.mainAttr)}</span><b>+${fmtNum(gain.mainValue)}</b><small>${gain.mainPerStar}×${gain.mainStars}★</small></div>`;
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
    const ctoken = node.closest('#board .char-token');
    if (ctoken && ctoken.dataset.uid) return { kind: 'char', id: ctoken.dataset.uid, el: ctoken };
    const token = node.closest('#board .insight-token');
    if (token && token.dataset.uid) return { kind: 'board', id: token.dataset.uid, el: token };
    const btn = node.closest('#cardList .card-btn');
    if (btn && btn.dataset.cardId) return { kind: 'palette', id: Number(btn.dataset.cardId), el: btn };
    return null;
  }

  function hideCardHover() {
    activeHover = null;
    pinnedHover = null;
    if (cardHover) {
      cardHover.hidden = true;
      cardHover.classList.remove('touch');
      cardHover.style.left = '';
      cardHover.style.top = '';
      cardHover.innerHTML = '';
    }
  }
  /** 页面滚动 / 缩放只收起跟随鼠标的悬浮窗；点选触发的固定浮层保持到手动关闭或重新选择。 */
  function hideTransientCardHover() {
    if (pinnedHover) return;
    hideCardHover();
  }

  function positionCardHover(x, y) {
    if (!cardHover || cardHover.hidden || cardHover.classList.contains('touch')) return;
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

  function renderCharHoverFor(target) {
    const idx = state.chars.findIndex((c) => c.uid === target.id);
    const ch = idx >= 0 ? ev.effectiveChars[idx] : null;
    if (!ch) return false;
    const meta = ch.meta;
    const garrison = Number(ch.garrisonPct || 0);
    const gains = ch.gains || { sources: [], mainStats: {}, attrs: [] };
    const gainStats = Object.entries(gains.mainStats);
    const mainGainMap = gains.mainStats || {};
    // 三维不会随心得卡变化，悬浮窗展示真正会变的四维（格挡值 / 闪避值 / 会心值 / 破招值）。
    const attrCells = CAT_KEYS.map((k) => `<div class="ch-attr" data-attr="${k}"><span><i></i>${MAIN_ATTR_NAME[k]}</span><b>${fmtNum(Number(mainGainMap[MAIN_ATTR_NAME[k]]) || 0)}</b></div>`).join('');
    const totalChips = [];
    gainStats.forEach(([name, value]) => totalChips.push(`<span class="ch-gain-chip">${esc(name)} <b>+${fmtNum(value)}</b></span>`));
    (gains.attrs || []).forEach((a) => totalChips.push(`<span class="ch-gain-chip pct">${esc(a.name)} <b>+${fmtPct(a.percent)}</b></span>`));
    const sourcesHtml = gains.sources.length
      ? `<div class="ch-src-list">${gains.sources.map((s) => `<div class="ch-src"><span class="ch-src-name">${esc(s.name)}</span><span class="ch-src-meta">${s.rarityLabel}卡 · Lv.${s.level} · ${s.stars}★${s.trait ? ` · 特性 ${esc(s.trait.name)}` : ''}</span><span class="ch-src-val">${esc(s.mainAttr)} +${fmtNum(s.mainValue)}</span></div>`).join('')}</div>`
      : '';
    const gainsBlock = gains.sources.length
      ? `<div class="ch-gain-chips">${totalChips.join('') || '<span class="ch-empty">无固定主属性加成</span>'}</div>${sourcesHtml}`
      : '<div class="ch-empty">相邻 8 格（上下左右紧邻，斜对角不算）还没有心得卡。放置后会在这里汇总四维加成（格挡值 / 闪避值 / 会心值 / 破招值）、百分比词条与特性；意志 / 逻辑 / 感知不会被心得卡改变。</div>';
    const flags = [];
    if (garrison > 0) flags.push(`<span class="ch-flag on">驻场增伤 +${garrison}%${garrisonSourceName() ? `（${garrisonSourceName()}）` : ''}</span>`);
    if (ch.assistPct > 0) flags.push(`<span class="ch-flag on">援助增伤 +${ch.assistPct}%</span>`);
    if (ch.counterPct > 0) flags.push(`<span class="ch-flag on">克制对抗 +${ch.counterPct}%</span>`);
    const primary = ev.primaryTrait || { name: '骑士直觉' };
    const ka = ev.knightAttributes || { stars: 0, attack: 0, indirect: 0, attrLabel: '间接' };
    cardHover.innerHTML = `
      <div class="ch-head">
        <span class="rarity-chip" style="--rar:${meta.color}">角色 ${charOrder(meta)}</span>
        <span class="ch-title">${esc(meta.name)}</span>
        <span class="ch-pos">R${ch.r + 1}·C${ch.c + 1} · SLOT 0${ch.slot}</span>
      </div>
      <div class="ch-sec">
        <div class="ch-sec-title"><span>角色四维</span><em>相邻心得卡提供 · 三维见编队栏</em></div>
        <div class="ch-attr-row">${attrCells}</div>
        ${flags.length ? `<div class="ch-flags">${flags.join('')}</div>` : ''}
      </div>
      <div class="ch-sec ch-gain">
        <div class="ch-sec-title"><span>相邻心得卡加成</span><em>${gains.sources.length} 张相邻</em></div>
        ${gainsBlock}
      </div>
      <div class="ch-sec">
        <div class="ch-sec-title"><span>骑士属性</span><em>独立面板加成</em></div>
        <div class="ch-knight-line"><span class="ch-knight-name">${esc(primary.name)} ×${ka.stars}</span><span>攻击 <b>+${ka.attack}</b> · 抗压 <b>+${charPanelResilience()}</b> · ${esc(ka.attrLabel || ev.knightAttrLabel || '间接')} <b>+${ka.indirect}</b></span></div>
      </div>`;
    cardHover.hidden = false;
    return true;
  }

  function renderHoverFor(target) {
    if (!cardHover || dragSession) return false;
    if (target.kind === 'char') return renderCharHoverFor(target);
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

  /** 手机 / 触屏：选中角色或心得卡后，以固定底部浮层展示与电脑端悬浮窗相同的详情。 */
  function showPinnedHover(target) {
    if (!cardHover) return false;
    activeHover = null;
    pinnedHover = null;
    cardHover.classList.remove('touch');
    if (!renderHoverFor(target)) { hideCardHover(); return false; }
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ch-close';
    closeBtn.dataset.hoverClose = '1';
    closeBtn.setAttribute('aria-label', '关闭详情');
    closeBtn.innerHTML = '&times;';
    cardHover.insertBefore(closeBtn, cardHover.firstChild);
    pinnedHover = { kind: target.kind, id: target.id };
    cardHover.classList.add('touch');
    cardHover.style.left = '';
    cardHover.style.top = '';
    cardHover.hidden = false;
    return true;
  }
  function pinHoverForSelection(kind, uid) {
    if (!shouldPinHover()) return;
    if (kind === 'insight') showPinnedHover({ kind: 'board', id: uid });
    else if (kind === 'char') showPinnedHover({ kind: 'char', id: uid });
  }

  function handleHoverOver(e) {
    if (e.pointerType === 'touch' || dragSession || pinnedHover) return;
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
    if (e.pointerType === 'touch' || dragSession || pinnedHover) return;
    if (!activeHover) { handleHoverOver(e); return; }
    activeHover.x = e.clientX;
    activeHover.y = e.clientY;
    positionCardHover(e.clientX, e.clientY);
  }

  function handleHoverOut(e) {
    if (!activeHover || pinnedHover) return;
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
        return `<div class="attr-row" data-attr="${a}">
          <span class="attr-name"><i></i>${ATTR_NAME[a]}</span>
          <div class="attr-stepper">
            <button class="attr-btn" type="button" data-action="attr-step" data-char="${ch.id}" data-attr="${a}" data-delta="-1" aria-label="减少${esc(ch.shortName)}${ATTR_NAME[a]}">−</button>
            <input class="attr-input" type="number" inputmode="numeric" min="0" max="9999" step="1" value="${base[a]}" data-attr-input data-char="${ch.id}" data-attr="${a}" aria-label="${esc(ch.name)} ${ATTR_NAME[a]}（0–9999）" title="可直接输入 0–9999">
            <button class="attr-btn" type="button" data-action="attr-step" data-char="${ch.id}" data-attr="${a}" data-delta="1" aria-label="增加${esc(ch.shortName)}${ATTR_NAME[a]}">+</button>
          </div>
          <span class="attr-eff base" title="角色三维只由这里的数值决定，不再受心得卡与总星级影响">基础</span>
        </div>`;
      }).join('');
      const extras = dep ? deployedExtrasParts(dep) : '';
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
        ${extras ? `<div class="roster-resonance" title="${esc(deployedExtrasTitle(dep))}">${extras}</div>` : ''}
      </div>`;
    }).join('');
  }

  function deployedExtrasParts(dep) {
    const parts = [];
    if (dep.garrisonPct > 0) parts.push(`<span class="res-link">驻场增伤 +${dep.garrisonPct}%</span>`);
    if (dep.assistPct > 0) parts.push(`<span class="res-link">援助增伤 +${dep.assistPct}%</span>`);
    if (dep.counterPct > 0) parts.push(`<span class="res-link">克制对抗 +${dep.counterPct}%</span>`);
    return parts.join('<i></i>');
  }
  function deployedExtrasTitle(dep) {
    const pieces = [];
    if (dep.garrisonPct > 0) {
      const src = garrisonSourceName();
      pieces.push(`${dep.garrisonPct}% 驻场增伤${src ? `（${src}）` : ''}`);
    }
    if (dep.assistPct > 0) pieces.push(`${dep.assistPct}% 援助增伤（三位一体）`);
    if (dep.counterPct > 0) pieces.push(`${dep.counterPct}% 克制对抗（游刃有余，仅 1 号位）`);
    return pieces.length ? `角色附加战斗属性：${pieces.join('；')}。这些是独立增伤 / 对抗效果，不改变意志、逻辑、感知。` : '';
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
        effEl.textContent = '基础';
        effEl.className = 'attr-eff base';
        effEl.title = '角色三维只由这里的数值决定，不再受心得卡与总星级影响';
      });
      const resEl = cardEl.querySelector('.roster-resonance');
      if (resEl && dep) {
        const extras = deployedExtrasParts(dep);
        resEl.innerHTML = extras;
        resEl.title = deployedExtrasTitle(dep);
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
        ? '点击 <b>品红框格（可解锁）</b> 解锁（每格 −1）· 直接拖动角色或心得卡到棋盘即可放置/移动，点击卡片查看明细'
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
        let cost = '';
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
              label = '可解锁';
              cost = '<span class="cell-cost" aria-hidden="true">−1</span>';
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
        cellsHtml += `<button type="button" class="${cls}" data-idx="${idx}" data-r="${r}" data-c="${c}" data-anchor="${idx}" role="gridcell" aria-label="第${r + 1}行第${c + 1}列，${stateText}${isUnlockable && points > 0 ? '，解锁消耗1点' : ''}${isPlaceable ? '，可放置' : ''}"><span class="cell-face"><span class="cell-coord">${r + 1}·${c + 1}</span>${specialMark}${icon}${label ? `<span class="cell-label">${label}</span>` : ''}${cost}</span></button>`;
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
      // 四维（格挡值 / 闪避值 / 会心值 / 破招值）：由相邻心得卡结算到该角色的 gains.mainStats 提供；
      // 与三维同屏展示，未获得加成的项显示 0 并淡化处理，保持四项位置稳定。
      const mainStats = (ch.gains && ch.gains.mainStats) || {};
      const mainVal = (k) => { const v = Number(mainStats[MAIN_ATTR_NAME[k]]); return Number.isFinite(v) ? v : 0; };
      const mainHtml = CAT_KEYS.map((k) => {
        const v = mainVal(k);
        return `<span data-attr="${k}" class="${v > 0 ? 'has-val' : 'is-zero'}" title="${MAIN_ATTR_NAME[k]} ${fmtNum(v)}"><i>${MAIN_ATTR_SHORT[k]}</i>${fmtNum(v)}</span>`;
      }).join('');
      const ariaFlags = [];
      if (ch.garrisonPct > 0) ariaFlags.push(`驻场增伤 +${ch.garrisonPct}%`);
      if (ch.assistPct > 0) ariaFlags.push(`援助增伤 +${ch.assistPct}%`);
      if (ch.counterPct > 0) ariaFlags.push(`克制对抗属性 +${ch.counterPct}%`);
      const aria = `角色 ${meta.name}，位置 第${ch.r + 1}行第${ch.c + 1}列至第${ch.r + 2}行第${ch.c + 2}列，${ATTRS.map((a) => ATTR_NAME[a] + ch.attrs[a]).join(' ')}，四维 ${CAT_KEYS.map((k) => MAIN_ATTR_NAME[k] + fmtNum(mainVal(k))).join(' ')}${ariaFlags.length ? '，' + ariaFlags.join('，') : ''}`;
      const charBadges = [];
      if (ch.garrisonPct > 0) charBadges.push(`<span class="char-link" title="${garrisonSourceName() ? `${garrisonSourceName()} · 驻场增伤 +${ch.garrisonPct}%` : `驻场增伤 +${ch.garrisonPct}%`}">✦ 驻场增伤 +${ch.garrisonPct}%</span>`);
      if (ch.assistPct > 0) charBadges.push(`<span class="char-link assist" title="三位一体 · 全队援助增伤 +${ch.assistPct}%">▲ 援助增伤 +${ch.assistPct}%</span>`);
      if (ch.counterPct > 0) charBadges.push(`<span class="char-link counter" title="游刃有余 · 1号位对抗属性克制对手时，对抗结束后该属性值 +${ch.counterPct}%">⚔ 克制 +${ch.counterPct}%</span>`);
      tokenHtml.push(`<button type="button" class="token char-token${selected ? ' selected' : ''}" data-kind="char" data-uid="${esc(ch.uid)}" style="left:${pct(ch.c)};top:${pct(ch.r)};width:${pct(2)};height:${pct(2)};--char:${meta.color};--char-accent:${meta.accent}" aria-label="${esc(aria)}">
        <span class="token-face char-face">
          <span class="char-core" aria-hidden="true"><span class="char-core-num">${charOrder(meta)}</span><span class="char-core-role">${esc(meta.name)}</span></span>
          <span class="char-top"><span class="char-slot">SLOT 0${ch.slot}</span>${charBadges.join('')}</span>
          <span class="char-bottom"><span class="char-name">${esc(meta.shortName)}</span><span class="char-attrs">${attrHtml}</span><span class="char-main-stats" aria-label="角色四维">${mainHtml}</span></span>
        </span>
      </button>`);
    });

    ev.insights.forEach((ins) => {
      const card = CARD_MAP.get(ins.cardId);
      const cat = CAT[ins.tagId];
      const selected = ui.selected && ui.selected.kind === 'insight' && ui.selected.uid === ins.uid;
      const rl = rarityLabel(card);
      const aria = `心得卡 ${card.name}，${cat.name}，${rl}卡，Lv.${ins.level}，${ins.stars}星，上限${ins.starLimit}星${ins.capped ? '，已封顶' : ''}，位置 第${ins.r + 1}行第${ins.c + 1}列`;
      tokenHtml.push(`<button type="button" class="token insight-token cat-${cat.key}${selected ? ' selected' : ''}${ins.capped ? ' capped' : ''}" data-kind="insight" data-uid="${esc(ins.uid)}" data-rarity="${card.rarityId}" style="left:${pct(ins.c)};top:${pct(ins.r)};width:${pct(1)};height:${pct(1)};--rar:${card.rarityColor}" aria-label="${esc(aria)}">
        <span class="token-face insight-face">
          <span class="ic-top"><span class="ic-cat-ico">${cardArt(card)}</span><span class="ic-rarity">${rl}</span>${ins.capped ? '<span class="ic-max">MAX</span>' : ''}</span>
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
        const lvGain = E.cardGainAt(card, n, gain.mainStars);
        return `<button type="button" class="level-btn${n === level ? ' active' : ''}" data-action="set-level" data-uid="${esc(ins.uid)}" data-level="${n}" aria-pressed="${n === level}" title="Lv.${n} · ${esc(lvGain.mainAttr)} +${fmtNum(lvGain.mainValue)}">${n}</button>`;
      }).join('');
      const gainBox = `
        <div class="ins-gain">
          <div class="gain-head"><span>相邻角色获得</span><em>Lv.${level} · 全局总星 ${gain.mainStars}★</em></div>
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
        return `<div class="ca-cell" data-attr="${a}"><div class="ca-label"><i></i>${ATTR_NAME[a]}</div><div class="ca-val">${ch.attrs[a]}</div></div>`;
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
          <div class="cg-note">以上来自相邻心得卡的等级与全局总星级（固定主属性 = 全局总星级 × 每★增加，没有初始属性值），只展示在角色面板，不改变意志 / 逻辑 / 感知，也不参与卡星计算。</div>
        </div>`;
      inspector.innerHTML = `
        <div class="char-detail" style="--char:${meta.color};--char-accent:${meta.accent}">
          <div class="char-detail-badge" aria-hidden="true">${charOrder(meta)}</div>
          <div class="char-detail-info">
            <div class="ins-title">${esc(meta.name)}</div>
            <div class="char-detail-meta"><span>角色 2×2 · SLOT 0${ch.slot} · R${ch.r + 1}·C${ch.c + 1} → R${ch.r + 2}·C${ch.c + 2}</span>${garrisonMeta}</div>
          </div>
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
    const triangleHint = `<div class="overview-hint"><b>结算：</b>卡面条目 + 三段论（芯盒逻辑每满 ${E.TRIANGLE.logicStep} 得 1★，会心 / 闪避心得卡每张最多 +${E.TRIANGLE.cardCap}★）+ 三角进攻（芯盒内角色不少于 ${E.TRIANGLE.attackMinChars} 名时，与至少 ${E.TRIANGLE.attackAdjacentChars} 名角色相邻的心得卡各 +${E.TRIANGLE.attackCardStars}★）→ 封顶 → 总星级；角色三维只取左侧设置的基础值，心得卡与总星级不再改变三维。三段论同时为队伍与所有上场角色增加面板属性：当前 ×${ka.stars}（芯盒逻辑 ${team.logic} ÷ ${E.TRIANGLE.logicStep} 取整）→ 攻击 +${ka.attack}、抗压 +${ka.resilience}、同接 +${ka.indirect}；这些属性不改变意志 / 逻辑 / 感知，也不参与卡星判定。三位一体：芯盒内角色不少于 ${E.TRIANGLE.assistMinChars} 名时，全队援助增伤 +${E.TRIANGLE.assistPct}%（当前 ${ev.charCount} 名，${ev.assist.active ? '已生效' : '未激活'}），为独立增伤。三角特殊格本身不直接提供额外星级。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`;
    const villageHint = `<div class="overview-hint"><b>结算：</b>卡面条目 + 初心共鸣（每张心得卡按其相邻角色中的最高意志计算：每满 ${E.VILLAGE.willStep} 点该卡 +1★；当前全部心得卡初心合计 +${ev.villageStacks}★）→ 封顶 → 总星级；角色三维只取左侧设置的基础值，心得卡与总星级不再改变三维。初心共鸣同时为队伍与所有上场角色增加面板属性（按当前全部心得卡合计 ${ev.villageStacks}★）：攻击 +${ka.attack}、抗压 +${ka.resilience}、同接 +${ka.indirect}；这些属性不改变意志 / 逻辑 / 感知，也不参与卡星判定。游刃有余：芯盒总星数不低于 ${E.VILLAGE.yourenMinStars} 时，1 号位对抗属性克制对手时，对抗结束后该属性值 +${E.VILLAGE.yourenPct}%（当前 ${ev.totalStars}★，${ev.youren && ev.youren.active ? '已生效' : '未激活'}）。百炼成钢：芯盒内角色不少于 ${E.VILLAGE.bailianMinChars} 名时，2 号位角色首次登场后，全队驻场增伤 +${E.VILLAGE.bailianGarrisonPct}%（当前 ${ev.charCount} 名，${ev.bailian && ev.bailian.active ? '已生效' : '未激活'}）；驻场增伤为独立增伤。剑特殊格本身不直接提供额外星级。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`;
    const hintHtml = isTriangle ? triangleHint : isVillage ? villageHint : hefeng
      ? `<div class="overview-hint"><b>结算：</b>卡面条目 + 破阵推演（全队感知每满 300 得 1★，破招 / 会心心得卡每张最多 +${E.KNIGHT_CARD_CAP}★）+ 合锋破阵（芯盒内角色不少于 ${E.HEFENG.cornerMinChars} 名时，与位于角落的角色相邻的心得卡各 +${E.HEFENG.cornerStars}★）→ 封顶 → 总星级；角色三维只取左侧设置的基础值，心得卡与总星级不再改变三维。锋芒毕露：芯盒总星数不低于 ${E.HEFENG.burstMinStars} 时，每名角色驻场增伤 +${E.HEFENG.burstGarrisonPerStar}%/★、抗压 +${E.HEFENG.burstResiliencePerStar}/★（当前总星 ${ev.totalStars}★，${fm.active ? `驻场增伤 +${fm.garrisonPct}%、抗压 +${fm.resilience}` : '未激活'}）。驻场增伤属于独立增伤，不改三属性、不参与卡星；攻击 / 抗压 / 同接为破阵推演附带的面板属性，也不参与卡星判定。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`
      : `<div class="overview-hint"><b>结算：</b>卡面条目 + 区域骑士（芯盒内恰好 ${E.ZONE_KNIGHT_REQUIRED_CHARS} 名角色时，特殊格心得卡 +${E.SPECIAL_CARD_STARS}★）+ 骑士直觉（全队感知每满 300 得 1★，破招 / 格挡心得卡每张最多 +${E.KNIGHT_CARD_CAP}★）→ 封顶 → 总星级；角色三维只取左侧设置的基础值，心得卡与总星级不再改变三维。覆盖特殊格的角色另获得 ${GARRISON_PCT_TEXT}「驻场增伤」，属于独立增伤，不改三属性、不参与卡星。攻击 / 抗压 / 间接为骑士直觉附带的面板属性，也不参与卡星判定。点击棋盘上的卡片可查看单卡明细；悬浮在棋盘心得卡或卡库卡片上可快速查看相邻加成与星星构成；选中已放置的心得卡可切换 Lv.1–${E.MAX_CARD_LEVEL}。</div>`;
    // 星图速览：展示全队四维（格挡值 / 闪避值 / 会心值 / 破招值）合计，三维只由左侧基础值决定，不再在此重复展示。
    const teamMain = {};
    MAIN_ATTR_KEYS.forEach((k) => { teamMain[k] = 0; });
    (ev.effectiveChars || []).forEach((c) => {
      const ms = c && c.gains && c.gains.mainStats;
      if (!ms) return;
      MAIN_ATTR_KEYS.forEach((k) => { teamMain[k] += Number(ms[k]) || 0; });
    });
    const teamMainCells = CAT_KEYS.map((k) => `<div class="team-attr" data-attr="${k}"><span><i></i>全队${MAIN_ATTR_NAME[k]}</span><b>${fmtNum(Math.round(teamMain[MAIN_ATTR_NAME[k]] * 100) / 100)}</b></div>`).join('');
    inspector.innerHTML = `
      <div class="ins-head"><div class="ins-head-main"><span class="ins-title overview">星图速览</span><span class="pos-chip">TOTAL ${ev.totalStars}★</span><span class="pos-chip">${esc(stackChip)}</span><span class="pos-chip mode-chip">${esc(ev.traitModeLabel || '区域骑士')}</span></div></div>
      <div class="team-attrs">${teamMainCells}</div>
      <div class="trait-list">${traitsHtml}</div>
      ${knightBox}
      ${hintHtml}`;
  }

  /* ───────────── 卡库 ───────────── */
  function initFilters() {
    const counts = {};
    DATA.cards.forEach((c) => { const k = CAT[c.tagId].key; counts[k] = (counts[k] || 0) + 1; });
    const items = [{ key: 'all', name: '全部', count: DATA.cards.length }].concat(CAT_LIST.map((c) => ({ key: c.key, name: c.name, count: counts[c.key] || 0 })));
    filterRow.innerHTML = items.map((it) => `<button class="filter-chip ${it.key === 'all' ? 'active' : ''}" type="button" role="tab" aria-selected="${it.key === 'all'}" data-filter="${it.key}" title="${it.name} ${it.count} 张"><span class="fc-ico">${it.key === 'all' ? ICONS.all : ICONS[it.key]}</span><span class="fc-txt">${it.name}</span><em>${it.count}</em></button>`).join('');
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
      return `<button type="button" class="card-btn cat-${cat.key}${selected ? ' selected' : ''}" data-card-id="${c.id}" data-rarity="${c.rarityId}" style="--rar:${c.rarityColor}" aria-pressed="${selected}" title="${esc(`${c.name} · ${cat.name} · ${rl}卡 · 上限 ${c.starLimit}★`)}&#10;${esc(c.text)}">
        <span class="cb-top"><span class="cb-grip" data-drag-handle title="拖动到棋盘（手机端按住此处）">${ICONS.grip}</span><span class="cb-cat">${ICONS[cat.key]}${cat.name}</span>${count ? `<span class="cb-count">场上 ${count}</span>` : ''}<span class="cb-rar">${rl}</span></span>
        <span class="cb-art" aria-hidden="true">${cardArt(c)}</span>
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
    if (shouldPinHover()) showPinnedHover({ kind: 'palette', id: cardId });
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
      toast('只能放在已解锁的格子上；品红框格需先切到「浏览」模式解锁', 'warn');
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
      el.dataset.rarity = String(card.rarityId);
      el.style.setProperty('--rar', card.rarityColor);
      el.innerHTML = `<span class="dg-insight-face">
        <span class="dg-top"><span class="dg-cat">${ICONS[cat.key]}${cat.name}</span><span class="dg-rar">${rl}</span></span>
        <span class="dg-art" aria-hidden="true">${cardArt(card)}</span>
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
      pinHoverForSelection(kind, uid);
      return;
    }
    if (ui.mode === 'char' && kind === 'char' && ui.movingCharUid === uid) {
      ui.mode = 'select';
      ui.movingCharUid = null;
      ui.pendingCharId = null;
      ui.selected = { kind: 'char', uid };
      refreshAll();
      pinHoverForSelection(kind, uid);
      return;
    }
    // 其余情况：切回浏览并检视该卡片
    ui.mode = 'select';
    ui.movingInsightUid = null;
    ui.movingCharUid = null;
    ui.pendingCharId = null;
    ui.selected = { kind, uid };
    refreshAll();
    pinHoverForSelection(kind, uid);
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
    renderSolverLineup();
    renderSolverPrioAttrs();
    renderSolverExclude();
  }

  function renderSolverTarget() {
    if (solverTarget) solverTarget.value = solver.target || 'slot1';
    // 一号位 = 勾选角色中排在最前的一位（求解器按 CHAR_ORDER 顺序部署）。
    const opt = solverTarget && solverTarget.querySelector('option[value="slot1"]');
    if (opt) {
      opt.textContent = '一号位（一号位总属性最高）';
    }
  }

  function renderSolverMinStars() {
    if (solverMinStars) solverMinStars.value = String(solver.minStars || 0);
  }

  function renderSolverLineup() {
    if (!solverLineup) return;
    const ids = solverLineupIds();
    solverLineup.innerHTML = CHAR_ORDER.map((cid) => {
      const meta = CHAR_MAP.get(cid);
      const checked = ids.includes(cid);
      return `<label class="exclude-chip lineup-chip${checked ? ' checked' : ''}" style="--char:${meta.color}" title="勾选后求解器会让「${esc(meta.name)}」上场"><input type="checkbox" data-lineup-char="${cid}"${checked ? ' checked' : ''}>${esc(meta.name)}</label>`;
    }).join('');
  }

  function renderSolverPrioAttrs() {
    if (!solverPrioAttrs) return;
    const pa = solver.prioAttrs || { block: '', dodge: '', crit: '', break: '' };
    const attrNames = { block: '格挡', dodge: '闪避', crit: '会心', break: '破招' };
    const opts = ['', 'role1', 'role2', 'role3'];
    const lineupIds = solverLineupIds();
    const labels = { '': '不选', role1: '角色1', role2: '角色2', role3: '角色3' };
    solverPrioAttrs.innerHTML = CAT_KEYS.map((k) => {
      const sel = opts.map((v) => {
        const suffix = v && !lineupIds.includes(v) ? '（未上场）' : '';
        return `<option value="${v}"${pa[k] === v ? ' selected' : ''}>${labels[v]}${suffix}</option>`;
      }).join('');
      return `<label class="prio-row cat-${k}"><span class="prio-name">${ICONS[k]}${attrNames[k]}</span><select class="solver-select" data-prio-attr="${k}" aria-label="属性优先 · ${attrNames[k]}">${sel}</select></label>`;
    }).join('');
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
    // 求解遮罩同步进度（仅在遮罩可见时刷新副标题，避免重复更新隐藏节点）。
    if (solverOverlay && !solverOverlay.hidden && solverOverlayMsg) solverOverlayMsg.textContent = msg || '';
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

  /* ───────────── 导入心得卡：AI 识别结果「名称×数量;名称×数量;…」→ 候选库 ───────────── */
  const importModal = $('importModal');
  const importInput = $('importInput');
  const importPreview = $('importPreview');
  const importSummary = $('importSummary');
  const importApply = $('importApply');
  const importMsg = $('importMsg');
  const importPromptText = $('importPromptText');
  const importFootNote = $('importFootNote');
  const IMPORT_NAME_MAP = new Map(DATA.cards.map((c) => [normImportName(c.name), c]));
  let importLastFocus = null;
  let importCopyTimer = 0;
  const importApplyLabelCards = importApply ? importApply.textContent : '导入到候选库';
  const importFootNoteCards = importFootNote ? importFootNote.textContent : '';

  function normImportName(v) {
    return String(v == null ? '' : v).replace(/[\s\u3000]+/g, '');
  }

  /** 解析 AI 识别结果「名称×数量;名称×数量;…」。
   *  返回 { items:[{id,count}], unknown:[{name,count}], bad:[{raw,reason}], total }；
   *  同名条目自动合并计数，数量须为正整数（1–999）；中文分号与换行同样视为分隔符。 */
  function parseImportText(text) {
    const src = String(text == null ? '' : text).replace(/[;；\n\r]+/g, ';');
    const items = []; const unknown = []; const bad = [];
    const byId = new Map();
    const byUnknown = new Map();
    let total = 0;
    src.split(';').forEach((segment) => {
      const seg = String(segment == null ? '' : segment).replace(/^[\s\u3000"'“”‘’`]+|[\s\u3000"'“”‘’`]+$/g, '');
      if (!seg) return;
      const m = seg.match(/^(.+?)\s*[×xX*＊]\s*(\d+)\s*$/);
      if (!m) { bad.push({ raw: seg, reason: '格式应为「名称×数量」' }); return; }
      const name = normImportName(m[1]);
      const count = parseInt(m[2], 10);
      if (!name) { bad.push({ raw: seg, reason: '缺少卡片名称' }); return; }
      if (!Number.isFinite(count) || count <= 0) { bad.push({ raw: seg, reason: '数量应为正整数' }); return; }
      if (count > 999) { bad.push({ raw: seg, reason: '数量过大（单条最多 999）' }); return; }
      const card = IMPORT_NAME_MAP.get(name);
      if (!card) {
        const prev = byUnknown.get(name);
        if (prev) prev.count += count;
        else { const u = { name, count }; byUnknown.set(name, u); unknown.push(u); }
        return;
      }
      const hit = byId.get(card.id);
      if (hit) hit.count += count;
      else { const it = { id: card.id, count }; byId.set(card.id, it); items.push(it); }
      total += count;
    });
    return { items, unknown, bad, total };
  }

  /* 数值导入：按分号或换行分割，按顺序填入 角色1 → 角色2 → 角色3 的 意志 / 逻辑 / 感知（共 9 个槽位，9 个数字时填满）。
   * 不是数值输入时返回 null（交给 parseImportText 按心得卡解析）；否则返回 { values, bad, total }。 */
  const IMPORT_NUM_RE = /^[+-]?\d+(?:\.\d+)?$/;
  const IMPORT_NUM_SLOTS = [];
  CHAR_ORDER.forEach((cid) => {
    const cm = CHAR_MAP.get(cid);
    ATTRS.forEach((attr) => {
      IMPORT_NUM_SLOTS.push({ charId: cid, attr, charName: cm ? cm.name : cid, attrName: ATTR_NAME[attr] });
    });
  });

  function parseImportNumbers(text) {
    const segs = String(text == null ? '' : text).split(/[;；\n\r]+/).map((s) => s.trim()).filter(Boolean);
    if (!segs.length) return null;
    const hasNum = segs.some((s) => IMPORT_NUM_RE.test(s));
    const hasCardMark = segs.some((s) => /[×xX*＊]/.test(s));
    if (!hasNum || hasCardMark) return null;
    const values = []; const bad = [];
    segs.forEach((seg) => {
      if (!/^[+-]?\d+$/.test(seg)) { bad.push({ raw: seg, reason: '应为 0–9999 的整数' }); return; }
      const value = parseInt(seg, 10);
      if (!Number.isFinite(value) || value < 0 || value > 9999) { bad.push({ raw: seg, reason: '数值超出范围（0–9999）' }); return; }
      if (values.length >= IMPORT_NUM_SLOTS.length) { bad.push({ raw: seg, reason: '超出 9 个槽位（3 名角色 × 3 项属性）' }); return; }
      const slot = IMPORT_NUM_SLOTS[values.length];
      values.push({ ...slot, value, current: state.roster[slot.charId][slot.attr] });
    });
    return { values, bad, total: values.length };
  }

  function setImportMode(mode) {
    const isNum = mode === 'numbers';
    if (importApply) importApply.textContent = isNum ? '导入数值到角色' : importApplyLabelCards;
    if (importFootNote) importFootNote.textContent = isNum
      ? '按顺序写入 角色1 → 角色3 的 意志 / 逻辑 / 感知 · 不清空候选库与棋盘 · 可撤销'
      : importFootNoteCards;
  }

  function setImportMsg(msg, type) {
    if (!importMsg) return;
    if (!msg) { importMsg.hidden = true; importMsg.textContent = ''; importMsg.className = 'import-msg'; return; }
    importMsg.hidden = false;
    importMsg.textContent = msg;
    importMsg.className = 'import-msg' + (type === 'warn' ? ' warn' : type === 'ok' ? ' ok' : '');
  }

  function renderImportPreview() {
    if (!importInput || !importPreview) return;
    const text = importInput.value;
    const numbers = text.trim() ? parseImportNumbers(text) : null;
    const parsed = numbers ? null : parseImportText(text);
    if (!text.trim()) {
      importSummary.textContent = '等待输入';
      importSummary.className = 'import-summary';
      importPreview.innerHTML = '<div class="import-empty">粘贴 AI 的识别结果后，这里会显示匹配到的心得卡与数量；也可以粘贴用 ; 或回车分隔的角色数值（最多 9 个）。</div>';
      importApply.disabled = true;
      setImportMsg('');
      setImportMode('cards');
      return;
    }
    if (numbers) {
      const parts = [];
      if (numbers.values.length) parts.push(`识别到 ${numbers.values.length} 个数值`);
      if (numbers.bad.length) parts.push(`无效 ${numbers.bad.length} 个`);
      importSummary.textContent = parts.join(' · ') || '没有可导入的数值';
      importSummary.className = 'import-summary' + (numbers.values.length ? ' ok' : numbers.bad.length ? ' warn' : '');
      let html = '';
      if (numbers.values.length) {
        html += '<div class="import-list">' + numbers.values.map((v) => {
          const changed = v.value !== v.current;
          return `<div class="import-item import-item-num" data-attr="${v.attr}"><span class="import-item-cat">${esc(v.charName)}</span><span class="import-item-name">${esc(v.attrName)}</span><span class="import-item-old">${changed ? `当前 ${fmtNum(v.current)} →` : '当前相同'}</span><span class="import-item-count">${fmtNum(v.value)}</span></div>`;
        }).join('') + '</div>';
      }
      if (numbers.bad.length) {
        html += '<div class="import-issues"><div class="import-issues-title">无效数值（不会导入）</div>' + numbers.bad.map((b) => `<div class="import-issue bad"><span class="import-issue-raw">${esc(b.raw)}</span><span class="import-issue-reason">${esc(b.reason)}</span></div>`).join('') + '</div>';
      }
      importPreview.innerHTML = html || '<div class="import-empty">没有可导入的数值。</div>';
      importApply.disabled = numbers.values.length === 0;
      setImportMode('numbers');
      setImportMsg(numbers.bad.length ? `${numbers.bad.length} 个数值无效已忽略：数值应为 0–9999 的整数，按分号或换行分割，最多 9 个。` : '', 'warn');
      return;
    }
    setImportMode('cards');
    const parts = [];
    if (parsed.items.length) parts.push(`匹配到 ${parsed.items.length} 种、共 ${parsed.total} 张`);
    if (parsed.unknown.length) parts.push(`未匹配 ${parsed.unknown.length} 条`);
    if (parsed.bad.length) parts.push(`格式有误 ${parsed.bad.length} 条`);
    importSummary.textContent = parts.join(' · ') || '没有可导入的内容';
    importSummary.className = 'import-summary' + (parsed.items.length ? ' ok' : (parsed.unknown.length || parsed.bad.length) ? ' warn' : '');
    let html = '';
    if (parsed.items.length) {
      html += '<div class="import-list">' + parsed.items.map((it) => {
        const card = CARD_MAP.get(it.id);
        const cat = CAT[card.tagId];
        return `<div class="import-item cat-${cat.key}" style="--rar:${card.rarityColor}"><span class="import-item-cat">${ICONS[cat.key]}${cat.name}</span><span class="import-item-name">${esc(card.name)}</span><span class="import-item-rar">${rarityLabel(card)}</span><span class="import-item-count">×${it.count}</span></div>`;
      }).join('') + '</div>';
    }
    if (parsed.unknown.length) {
      html += '<div class="import-issues"><div class="import-issues-title">卡库中没有这些名称（不会导入）</div>' + parsed.unknown.map((u) => `<div class="import-issue"><span class="import-issue-raw">${esc(u.name)}×${u.count}</span><span class="import-issue-reason">未在卡库中找到</span></div>`).join('') + '</div>';
    }
    if (parsed.bad.length) {
      html += '<div class="import-issues"><div class="import-issues-title">格式有误（不会导入）</div>' + parsed.bad.map((b) => `<div class="import-issue bad"><span class="import-issue-raw">${esc(b.raw)}</span><span class="import-issue-reason">${esc(b.reason)}</span></div>`).join('') + '</div>';
    }
    importPreview.innerHTML = html || '<div class="import-empty">没有可导入的内容。</div>';
    importApply.disabled = parsed.total <= 0;
    const warn = [];
    if (parsed.unknown.length) warn.push(`${parsed.unknown.length} 条名称未匹配`);
    if (parsed.bad.length) warn.push(`${parsed.bad.length} 条格式有误`);
    setImportMsg(warn.length ? warn.join('，') + '，已忽略；请核对卡片名称与「名称×数量」格式。' : '', 'warn');
  }

  function openImport() {
    if (!importModal) return;
    hideCardHover();
    importLastFocus = document.activeElement;
    importInput.value = '';
    renderImportPreview();
    importModal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => { try { importInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 30);
  }

  function closeImport() {
    if (!importModal || importModal.hidden) return;
    importModal.hidden = true;
    document.body.style.overflow = '';
    importInput.value = '';
    renderImportPreview();
    if (importLastFocus && typeof importLastFocus.focus === 'function') {
      try { importLastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function copyImportPrompt() {
    const text = String((importPromptText && importPromptText.textContent) || '').trim();
    if (!text) return;
    const btn = $('importCopyPrompt');
    const markCopied = () => {
      if (!btn) return;
      if (!btn.dataset.label) btn.dataset.label = btn.textContent;
      btn.textContent = '已复制 ✓';
      btn.classList.add('copied');
      clearTimeout(importCopyTimer);
      importCopyTimer = setTimeout(() => { btn.textContent = btn.dataset.label; btn.classList.remove('copied'); }, 1600);
    };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) markCopied(); else toast('复制失败，请手动选中提示词复制', 'warn');
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(markCopied).catch(fallback);
    } else fallback();
  }

  /** 把解析出的卡片按数量累加进求解器候选库（候选区），保留原有候选与棋盘 */
  function applyImport() {
    if (!importInput) return;
    const numbers = parseImportNumbers(importInput.value);
    if (numbers) {
      if (!numbers.values.length) {
        setImportMsg('没有可导入的数值：请输入 0–9999 的整数，按分号或换行分割，最多 9 个。', 'warn');
        return;
      }
      const changed = commit((draft) => {
        numbers.values.forEach((v) => { draft.roster[v.charId][v.attr] = v.value; });
      });
      if (changed === false) {
        setImportMsg('这些数值与角色当前属性一致，未做改动。', 'ok');
        return;
      }
      toast(`已导入 ${numbers.values.length} 个数值到角色三维`, 'success');
      closeImport();
      return;
    }
    const parsed = parseImportText(importInput.value);
    if (!parsed.items.length) {
      setImportMsg('没有可导入的心得卡：请检查输入是否为「名称×数量;名称×数量;…」格式，且名称与卡库一致。', 'warn');
      return;
    }
    parsed.items.forEach((it) => {
      solver.candidates[it.id] = (solver.candidates[it.id] || 0) + it.count;
    });
    saveSolver();
    renderSolver();
    setSolverStatus(`导入：已添加 ${parsed.total} 张心得卡到候选区（原有候选保留）`, 'ok');
    toast(`已导入 ${parsed.items.length} 种、共 ${parsed.total} 张心得卡到候选库`, 'success');
    closeImport();
  }

  /* 外部写入：向候选区批量加入心得卡（每张 +1，保留原有候选） */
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
    setSolverStatus(`导入：已添加 ${list.length} 张心得卡到候选区（原有候选保留）`, 'ok');
    return list.length;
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

  function setSolverPrioAttr(attrKey, v) {
    if (!CAT_KEYS.includes(attrKey)) return;
    if (!solver.prioAttrs) solver.prioAttrs = { block: '', dodge: '', crit: '', break: '' };
    solver.prioAttrs[attrKey] = CHAR_ORDER.includes(v) ? v : '';
    saveSolver();
  }

  /** 勾选/取消「上场角色」：勾选的角色会全部上场求解，未勾选的不上场。 */
  function setSolverLineup(charId, checked) {
    if (!CHAR_ORDER.includes(charId)) return;
    const cur = solverLineupIds();
    const next = checked ? cur.concat([charId]) : cur.filter((cid) => cid !== charId);
    solver.lineup = CHAR_ORDER.filter((cid) => next.includes(cid));
    saveSolver();
    renderSolverLineup();
    renderSolverTarget();
    renderSolverPrioAttrs();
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

  /** 联合解锁多个 2×2 占地：枚举解锁先后顺序（最多 3 个角色 → 至多 6 种），
   *  每一步都从「当前已解锁集合」出发按 unlockFootprint 计算，因此共享路径只计一次；
   *  返回总消耗最小的 { cost, unlocked }。用于多角色布局的预算筛选与放置。 */
  function jointUnlock(baseUnlocked, fpList) {
    const baseArr = baseUnlocked instanceof Set ? [...baseUnlocked] : baseUnlocked.slice();
    const n = fpList.length;
    if (!n) return { cost: 0, unlocked: baseArr.slice().sort((a, b) => a - b) };
    let best = null;
    const used = new Array(n).fill(false);
    const order = [];
    const walk = () => {
      if (order.length === n) {
        const unlocked = new Set(baseArr);
        let cost = 0;
        for (const i of order) {
          const r = unlockFootprint([...unlocked], fpList[i]);
          r.unlocked.forEach((k) => unlocked.add(k));
          cost += r.cost;
        }
        if (!best || cost < best.cost) best = { cost, unlocked: [...unlocked].sort((a, b) => a - b) };
        return;
      }
      for (let i = 0; i < n; i += 1) {
        if (used[i]) continue;
        used[i] = true; order.push(i);
        walk();
        order.pop(); used[i] = false;
      }
    };
    walk();
    return best;
  }

  /** 求解（星星）：先重置已解锁格子/角色/心得卡，再自动开格并放置候选卡，使总星最高；
   *  至少放置一名角色（角色通过共鸣与芯盒特性影响总星，也参与搜索）。
   *  预算按「当前剩余点 + 已多开格数」重构，重复点击结果一致。 */
  // 分片执行：按时间片处理大量布局，每片之间让出主线程（避免候选较多时页面卡死），
  // 同时通过 onProgress 更新状态提示。所有求解器共用。
  const yieldUI = () => new Promise((resolve) => setTimeout(resolve, 0));
  async function processWithYield(items, fn, onProgress) {
    let i = 0;
    const DEADLINE = 80; // 每片最长占用主线程毫秒数
    while (i < items.length) {
      const t0 = Date.now();
      while (i < items.length && Date.now() - t0 < DEADLINE) {
        fn(items[i], i);
        i += 1;
      }
      if (onProgress) onProgress(i, items.length);
      if (i < items.length) await yieldUI();
    }
  }

  // 求解遮罩：求解期间覆盖整页，阻止重复点击与修改棋盘；on=true 显示，on=false 隐藏。
  function setSolvingOverlay(on, msg) {
    if (!solverOverlay) return;
    if (on) {
      solverOverlayMsg.textContent = msg || '正在计算最优方案，请稍候';
      solverOverlay.hidden = false;
    } else {
      solverOverlay.hidden = true;
    }
  }

   // ===== 性能统计与求解缓存 =====
   // 求解器性能统计：评分（规则引擎）次数与耗时、布局生成次数与耗时、候选预筛、结果缓存命中/未命中。
   const perf = {
     evalCalls: 0, evalTimeMs: 0,
     layoutCalls: 0, layoutTimeMs: 0,
     layoutCacheHits: 0, layoutCacheMisses: 0,
     planCacheHits: 0, planCacheMisses: 0,
     screenCandidates: 0, screenKept: 0,
   };
   function resetPerf() { Object.keys(perf).forEach((k) => { perf[k] = 0; }); }
   function perfNote() {
     const screen = perf.screenCandidates ? ` · 预筛保留 ${perf.screenKept}/${perf.screenCandidates}` : '';
     return ` · 评分 ${perf.evalCalls} 次/${Math.round(perf.evalTimeMs)}ms${screen}`;
   }
   // 求解进度实时统计：累计评分次数 + 平均每 10000 次评分的耗时（= 累计评分耗时 / 评分次数 × 10000）。
   // 尚无评分时平均值显示「—」，避免误报 0ms。
   function perfProgressNote() {
     const avg = perf.evalCalls > 0 ? Math.round((perf.evalTimeMs / perf.evalCalls) * 10000) : null;
     return ` · 评分 ${perf.evalCalls} 次 · 平均每万次评分耗时 ${avg === null ? '—' : `${avg}ms`}`;
   }

   // 逐状态评分：直接调用规则引擎，不做逐状态缓存。
   // 实测拼规范化签名 + 查/改 Map 的成本与一次 evaluate 相当，而束搜索内部已有状态去重、逐状态命中率极低；
   // 因此缓存只保留在「结果层」（完整输入签名 → 最终方案，见 PLAN_CACHE）与「布局层」（sortedLayouts）。
   function scoreState(st) {
     perf.evalCalls += 1;
     const t0 = performance.now();
     const res = E.evaluate(st, DATA);
     perf.evalTimeMs += performance.now() - t0;
     return res;
   }

   // 布局缓存：按「模式 + 预算 + 角色数 + 目标模式」生成并排序全部可负担角色布局，
   // 供星星求解与属性求解共用，避免重复枚举与重复排序。目标模式：'all' 用所有角色占地邻居，
   // 'first' 只用一号位角色占地邻居（属性求解一号位目标）。
   const LAYOUT_CACHE = new Map();
   function sortedLayouts(baseSet, specialSet, budget, K, targetMode) {
     const key = `${normalizeMode(state.traitMode)}|${budget}|${K}|${targetMode}`;
     const hit = LAYOUT_CACHE.get(key);
     if (hit) { perf.layoutCacheHits += 1; return hit; }
     perf.layoutCacheMisses += 1;
     perf.layoutCalls += 1;
     const t0 = performance.now();
     const cellOf = (idx) => ({ r: Math.floor(idx / 6), c: idx % 6 });
     const fpKeys = (r, c) => [E.keyOf(r, c), E.keyOf(r, c + 1), E.keyOf(r + 1, c), E.keyOf(r + 1, c + 1)];
     const anchors = [];
     for (let r = 0; r <= 4; r += 1) for (let c = 0; c <= 4; c += 1) {
       const cells = fpKeys(r, c);
       anchors.push({ r, c, cost: unlockFootprint(baseSet, cells).cost, cells });
     }
     const overlaps = (a, b) => a.cells.some((k) => b.cells.includes(k));
     const targetCellsFor = (chars) => {
       const t = targetMode === 'first' ? chars.slice(0, 1) : chars;
       const allFoot = new Set(chars.flatMap((ch) => fpKeys(ch.r, ch.c)));
       const out = new Set();
       t.forEach((ch) => fpKeys(ch.r, ch.c).forEach((k) => {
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
     const tcScore = (tc) => tc.length * 1000 + tc.filter((k) => specialSet.has(k)).length * 100;
     const jointMemo = new Map();
     const jointFor = (list) => {
       const k = list.map((a) => a.r * 6 + a.c).sort((x, y) => x - y).join(',');
       let v = jointMemo.get(k);
       if (v === undefined) {
         v = jointUnlock(baseSet, list.map((a) => fpKeys(a.r, a.c))).cost;
         jointMemo.set(k, v);
       }
       return v;
     };
     const g1 = []; const g2 = []; const g3 = [];
     for (const a of anchors) if (a.cost <= budget) g1.push({ chars: [{ r: a.r, c: a.c }], cost: a.cost, tc: targetCellsFor([{ r: a.r, c: a.c }]) });
     for (const a of anchors) for (const b of anchors) {
       if (a === b || overlaps(a, b)) continue;
       const cost = jointFor([a, b]); if (cost > budget) continue;
       g2.push({ chars: [{ r: a.r, c: a.c }, { r: b.r, c: b.c }], cost, tc: targetCellsFor([{ r: a.r, c: a.c }, { r: b.r, c: b.c }]) });
     }
     for (const a of anchors) for (const b of anchors) for (const c of anchors) {
       if (a === b || b === c || a === c || overlaps(a, b) || overlaps(b, c) || overlaps(a, c)) continue;
       const cost = jointFor([a, b, c]); if (cost > budget) continue;
       g3.push({ chars: [{ r: a.r, c: a.c }, { r: b.r, c: b.c }, { r: c.r, c: c.c }], cost, tc: targetCellsFor([{ r: a.r, c: a.c }, { r: b.r, c: b.c }, { r: c.r, c: c.c }]) });
     }
     const sort = (x, y) => tcScore(y.tc) - tcScore(x.tc) || x.cost - y.cost;
     g1.sort(sort); g2.sort(sort); g3.sort(sort);
     const result = { g1, g2, g3 };
     perf.layoutTimeMs += performance.now() - t0;
     LAYOUT_CACHE.set(key, result);
     return result;
   }

   // 结果缓存：完整求解输入签名 → 最终方案（重复点击求解时直接命中，不再搜索）。
   // 签名覆盖影响求解结果的全部输入：模式（含原始 traitMode）、预算（剩余点 + 已额外开格）、
   // 上场角色、候选池（卡 × 数量）、排除选项；属性求解另含目标、最低星星、属性优先角色；
   // 同时纳入角色三维（意志/逻辑/感知，影响阈值类条目与共鸣）。
   const PLAN_VERSION = 5; // 求解算法/评分口径变更时递增，使旧结果失效。
   const PLAN_CACHE = new Map();
   const PLAN_CACHE_CAP = 64;
   function planSignature(kind, avail) {
     const baseSet = new Set(modeInitialCells());
     const extraUnlocked = state.unlocked.filter((k) => !baseSet.has(k)).length;
     const budget = state.unlockPoints + extraUnlocked;
     const roster = CHAR_ORDER.map((cid) => {
       const ch = (state.roster && state.roster[cid]) || {};
       return `${ch.will || 0},${ch.logic || 0},${ch.perception || 0}`;
     }).join('|');
     const lineup = solverLineupIds().join(',');
     const cand = avail.slice().sort((a, b) => a - b).map((id) => `${id}x${solver.candidates[id]}`).join(',');
     const ex = solver.exclude || {};
     const exSig = CHAR_ORDER.map((cid) => `${cid}:${((ex[cid] || []).slice()).sort().join('+')}`).join('|');
     const parts = [PLAN_VERSION, kind, String(state.traitMode), normalizeMode(state.traitMode), budget, lineup, roster, cand, exSig];
     if (kind === 'attr') {
       const pa = solver.prioAttrs || {};
       parts.push(solver.target || 'slot1', solver.minStars || 0, CAT_KEYS.map((k) => pa[k] || '').join(','));
     }
     return parts.join('#');
   }
   function planCacheGet(key) {
     const v = PLAN_CACHE.get(key);
     if (v) { perf.planCacheHits += 1; return v; }
     perf.planCacheMisses += 1;
     return null;
   }
   function planCacheSet(key, value) {
     PLAN_CACHE.delete(key);
     PLAN_CACHE.set(key, value);
     if (PLAN_CACHE.size > PLAN_CACHE_CAP) PLAN_CACHE.delete(PLAN_CACHE.keys().next().value);
   }
   function clearSolverCaches() {
     LAYOUT_CACHE.clear();
     PLAN_CACHE.clear();
   }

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
    resetPerf();
    setSolverStatus(`求解中…${perfProgressNote()}`, '');
    setSolvingOverlay(true, `求解中…${perfProgressNote()}`);
    setTimeout(async () => {
      try { await solveStarsNow(avail); }
      finally { starSolving = false; setSolvingOverlay(false); }
    }, 30);
  }

  /** 精确穷举填卡（仅用于候选卡数极少时）：在单个角色布局上，把候选卡放到所有「已解锁且空」与「可解锁」格，
   *  逐卡 DFS，并按「已放卡集合 + 已解锁格 + 剩余点数」的规范签名去重，找到确定最优（不漏解）。
   *  evalLeaf(st) 返回比较对象；betterLeaf(a, b) 表示 a 是否优于 b；nodeCap 兜底防爆（超限置 aborted）。 */
  function exactFill(base, pool, totalCards, cellAllowed, evalLeaf, betterLeaf, nodeCap) {
    const uidRef = { c: 0 };
    let best = null;
    let aborted = false;
    let nodes = 0;
    const seen = new Set();
    const mkState = (st) => ({ ...st, unlocked: st.unlocked.slice(), chars: st.chars.slice(), insights: st.insights.slice() });
    const sig = (st) => {
      const ins = st.insights.map((x) => (x.cardId * 100 + x.r * 6 + x.c)).sort((a, b) => a - b).join(',');
      const unl = st.unlocked.slice().sort((a, b) => a - b).join(',');
      return `${ins}|${unl}|${st.unlockPoints}`;
    };
    const dfs = (st, pool, placed) => {
      if (aborted) return;
      if (++nodes > nodeCap) { aborted = true; return; }
      const key = sig(st);
      if (seen.has(key)) return;
      seen.add(key);
      const m = evalLeaf(st);
      if (!best || betterLeaf(m, best.m)) best = { m, st: mkState(st) };
      const types = Object.keys(pool).map(Number).filter((id) => pool[id] > 0);
      if (!types.length || placed >= totalCards) return;
      const valid = E.validInsightCells(st);
      const unlockable = st.unlockPoints > 0 ? E.unlockableCells(st) : [];
      const cells = Array.from(new Set(valid.concat(unlockable)));
      for (const id of types) {
        const card = CARD_MAP.get(id);
        for (const idx of cells) {
          if (!cellAllowed(st, idx, card)) continue;
          const needsUnlock = !valid.includes(idx);
          if (needsUnlock && st.unlockPoints <= 0) continue;
          const ch = mkState(st);
          if (needsUnlock) { ch.unlocked.push(idx); ch.unlockPoints = Math.max(0, ch.unlockPoints - 1); }
          ch.insights.push({ uid: '__x' + (uidRef.c++), cardId: id, r: Math.floor(idx / 6), c: idx % 6, level: 1 });
          const np = { ...pool }; np[id] -= 1;
          dfs(ch, np, placed + 1);
        }
      }
    };
    dfs(base, pool, 0);
    return { best, aborted };
  }

  /** 星星求解核心：按勾选的上场角色（lineup，CHAR_ORDER 顺序对应 1/2/3 号位）枚举角色布局。
   *  候选卡数 ≤3 且预算 ≤5 时，对全部可负担布局做逐卡 DFS 精确穷举（见 exactFill），返回确定最优；
   *  否则对头部布局做束搜索（正确性优先），其余布局贪心兜底，并对最优结果做「卡牌种类交换」局部优化。
   *  返回总星最高的方案 { st, stars }；勾选角色无法全部部署时返回 null。 */
  async function computeStarPlan(avail, lineup, onProgress) {
    const K = lineup.length;
    const baseSet = new Set(modeInitialCells());
    const extraUnlocked = state.unlocked.filter((k) => !baseSet.has(k)).length;
    const budget = state.unlockPoints + extraUnlocked;
    const SPECIAL = modeSpecialSet();
    const cellOf = (idx) => ({ r: Math.floor(idx / 6), c: idx % 6 });
    const fpKeys = (r, c) => [E.keyOf(r, c), E.keyOf(r, c + 1), E.keyOf(r + 1, c), E.keyOf(r + 1, c + 1)];
    const footprintOf = (ch) => E.charFootprintKeys(ch);
    const ex = solver.exclude || { role1: [], role2: [], role3: [] };

    // 布局生成/排序已缓存（sortedLayouts），按目标格覆盖排序后取头部，避免「全枚举 × 逐布局束搜索」耗时爆炸。
    // K=1 只有 ≤25 个锚点全部保留；K=2/K=3 只保留覆盖分靠前的一批（束搜索仅用于头部布局，其余贪心兜底）。
    const { g1, g2, g3 } = sortedLayouts(baseSet, SPECIAL, budget, K, 'all');
    const allConfigs = K === 1 ? g1 : K === 2 ? g2 : g3;
    const LAYOUT_CAP = K === 1 ? 25 : K === 2 ? 200 : 300;
    const configs = allConfigs.slice(0, LAYOUT_CAP);
    if (!configs.length) return null;

    const pool = {};
    avail.forEach((id) => { pool[id] = solver.candidates[id]; });
    const totalCards = avail.reduce((sum, id) => sum + solver.candidates[id], 0);
    const mk = (st) => ({ ...st, unlocked: st.unlocked.slice(), chars: st.chars.slice(), insights: st.insights.slice() });
    let uidC = 0;

    // 排除选项：角色上下左右紧邻的 8 个正交格不放被排除分类的心得卡（与属性求解同一判定）。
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

    // 卡牌交换优化：在束搜索结果上反复尝试交换两张不同种类卡牌的位置（角色、开格、占用的格子都不变），
    // 每步取总星提升最大的交换，直到没有能提升总星的交换为止；每次交换后重新调用规则引擎评分。
    const optimizeSwaps = (st) => {
      let cur = st;
      let curStars = scoreState(cur).totalStars;
      let guard = 0;
      while (guard < 30) {
        guard += 1;
        const ins = cur.insights;
        let bestNext = null;
        let bestStars = curStars;
        for (let i = 0; i < ins.length; i += 1) {
          for (let j = i + 1; j < ins.length; j += 1) {
            const a = ins[i]; const b = ins[j];
            if (a.cardId === b.cardId) continue;
            const cardA = CARD_MAP.get(a.cardId); const cardB = CARD_MAP.get(b.cardId);
            if (!cardA || !cardB) continue;
            const idxA = E.keyOf(a.r, a.c); const idxB = E.keyOf(b.r, b.c);
            // 交换后种类必须仍满足排除选项（角色相邻格不放被排除分类的卡）。
            if (!cellAllowed(cur, idxB, cardA) || !cellAllowed(cur, idxA, cardB)) continue;
            const next = { ...cur, insights: ins.map((x, k) => (k === i ? { ...x, cardId: b.cardId } : k === j ? { ...x, cardId: a.cardId } : x)) };
            const ts = scoreState(next).totalStars;
            if (ts > bestStars) { bestStars = ts; bestNext = next; }
          }
        }
        if (!bestNext) break;
        cur = bestNext; curStars = bestStars;
      }
      return { st: cur, stars: curStars };
    };

    // 布局进度 + 内层（逐卡）进度：外层报告「布局 x/y」，内层报告「卡 z」，都写进状态栏（遮罩同步显示）。
    const totalL = configs.length;
    let curDone = 0;
    let lastLayerReport = 0;
    const reportLayer = (li, totalLi) => {
      const now = Date.now();
      if (now - lastLayerReport < 60) return;
      lastLayerReport = now;
      setSolverStatus(`求解中… 已评估 ${curDone}/${totalL} 个布局 · 卡 ${li}/${totalLi}${perfProgressNote()}`, '');
    };

    // 束宽随角色数收窄，并按卡数自适应：卡数少（≤8 张）时用满束宽保证正确性（正是 21★→22★、22★→25★ 的修复关键），
    // 卡数多时收窄束宽控制总耗时（配合布局上限与贪心兜底）；候选格优先特殊格/角色相邻格，再截断到上限。
    const B = totalCards <= 8 ? (K === 1 ? 24 : K === 2 ? 8 : 4) : (K === 1 ? 6 : K === 2 ? 4 : 3);
    const MAX_CELLS = 12;
    const cellPriority = (chars, idx) => {
      const { r, c } = cellOf(idx);
      const near = chars.some((ch) => footprintOf(ch).some((k) => {
        const rr = Math.floor(k / 6); const cc = k % 6;
        return Math.abs(rr - r) + Math.abs(cc - c) === 1;
      }));
      return SPECIAL.has(idx) ? 0 : near ? 1 : 2;
    };
    const orderCells = (chars, valid, unlockable) => {
      let cells = Array.from(new Set(valid.concat(unlockable)));
      cells.sort((x, y) => cellPriority(chars, x) - cellPriority(chars, y) || x - y);
      if (cells.length > MAX_CELLS) cells = cells.slice(0, MAX_CELLS);
      return cells;
    };

    // 单布局：束搜索填卡——每层保留总星最高的 B 个分支（去重后），并对每个卡种分别保留候选，
    // 避免单张高星卡挤占整束、把「单卡低星但组合高协同」的卡种过早剪掉；全程记录峰值状态，
    // 最后在「峰值状态」与「束终点最优」上分别做卡牌种类交换优化并取更高者。用于头部布局（正确性优先）。
    const solveConfigBeam = (cfg) => {
      const chars = cfg.chars.map((a, i) => ({ uid: '__c' + i, charId: lineup[i], r: a.r, c: a.c }));
      const ju = jointUnlock(baseSet, cfg.chars.map((a) => fpKeys(a.r, a.c)));
      const unlocked = new Set(ju.unlocked);
      const rem = budget - ju.cost;
      const unlockedArr = [...unlocked].sort((a, b) => a - b);
      const base = { ...state, unlockPoints: rem, unlocked: unlockedArr, chars, insights: [] };
      let beam = [{ st: base, pool: { ...pool }, stars: scoreState(base).totalStars }];
      let peak = { st: base, stars: beam[0].stars };
      const stateSig = (s) => {
        const ins = s.insights.map((x) => (x.cardId * 100 + x.r * 6 + x.c)).sort((a, b) => a - b).join(',');
        const unl = s.unlocked.slice().sort((a, b) => a - b).join(',');
        return `${ins}|${unl}|${s.unlockPoints}`;
      };
      for (let layer = 0; layer < totalCards; layer += 1) {
        const cands = [];
        for (const node of beam) {
          const s = node.st;
          const types = Object.keys(node.pool).map(Number).filter((id) => node.pool[id] > 0);
          if (!types.length) continue;
          const valid = E.validInsightCells(s);
          const unlockable = s.unlockPoints > 0 ? E.unlockableCells(s) : [];
          const cells = orderCells(chars, valid, unlockable);
          for (const id of types) {
            const card = CARD_MAP.get(id);
            if (!card) continue;
            for (const idx of cells) {
              if (!cellAllowed(s, idx, card)) continue;
              const needsUnlock = !valid.includes(idx);
              if (needsUnlock && s.unlockPoints <= 0) continue;
              const ch = mk(s);
              if (needsUnlock) { ch.unlocked.push(idx); ch.unlockPoints = Math.max(0, ch.unlockPoints - 1); }
              ch.insights.push({ uid: '__s' + (uidC++), cardId: id, r: Math.floor(idx / 6), c: idx % 6, level: 1 });
              const np = { ...node.pool }; np[id] -= 1;
              const ts = scoreState(ch).totalStars;
              cands.push({ st: ch, pool: np, stars: ts, cardId: id, cell: idx });
              if (ts > peak.stars) peak = { st: ch, stars: ts };
            }
          }
        }
        reportLayer(layer + 1, totalCards);
        if (!cands.length) break;
        const seen = new Set();
        const uniq = [];
        for (const c of cands) {
          const sig = stateSig(c.st);
          if (seen.has(sig)) continue;
          seen.add(sig);
          uniq.push(c);
        }
        uniq.sort((a, b) => b.stars - a.stars || a.cardId - b.cardId || a.cell - b.cell);
        const distinctTypes = new Set(uniq.map((c) => c.cardId)).size;
        const perType = Math.max(1, Math.ceil(B / distinctTypes));
        const sel = [];
        const perTypeCnt = new Map();
        for (const c of uniq) {
          const cnt = perTypeCnt.get(c.cardId) || 0;
          if (cnt >= perType) continue;
          sel.push(c);
          perTypeCnt.set(c.cardId, cnt + 1);
          if (sel.length >= B) break;
        }
        beam = sel.map((c) => ({ st: c.st, pool: c.pool, stars: c.stars }));
      }
      let out = optimizeSwaps(peak.st);
      if (beam.length && beam[0].st !== peak.st) {
        const end = optimizeSwaps(beam[0].st);
        if (end.stars > out.stars) out = end;
      }
      return out;
    };

    // 单布局：贪心填卡（每步取总星最高者，全程记录峰值）——用于非头部布局的快速兜底（不含卡牌交换优化，
    // 交换优化仅对能超过当前最优的贪心结果与最终最优结果执行，避免对每个布局都跑一遍）。
    const solveConfigGreedy = (cfg) => {
      const chars = cfg.chars.map((a, i) => ({ uid: '__c' + i, charId: lineup[i], r: a.r, c: a.c }));
      const ju = jointUnlock(baseSet, cfg.chars.map((a) => fpKeys(a.r, a.c)));
      const rem = budget - ju.cost;
      const unlockedArr = [...new Set(ju.unlocked)].sort((a, b) => a - b);
      const base = { ...state, unlockPoints: rem, unlocked: unlockedArr, chars, insights: [] };
      let node = { st: base, pool: { ...pool } };
      let peak = { st: base, stars: scoreState(base).totalStars };
      let guard = 0;
      while (guard < totalCards) {
        guard += 1;
        const s = node.st;
        const types = Object.keys(node.pool).map(Number).filter((id) => node.pool[id] > 0);
        if (!types.length) break;
        const valid = E.validInsightCells(s);
        const unlockable = s.unlockPoints > 0 ? E.unlockableCells(s) : [];
        const cells = orderCells(chars, valid, unlockable);
        let bestNext = null; let bestStars = -Infinity;
        for (const id of types) {
          const card = CARD_MAP.get(id);
          if (!card) continue;
          for (const idx of cells) {
            if (!cellAllowed(s, idx, card)) continue;
            const needsUnlock = !valid.includes(idx);
            if (needsUnlock && s.unlockPoints <= 0) continue;
            const ch = mk(s);
            if (needsUnlock) { ch.unlocked.push(idx); ch.unlockPoints = Math.max(0, ch.unlockPoints - 1); }
            ch.insights.push({ uid: '__s' + (uidC++), cardId: id, r: Math.floor(idx / 6), c: idx % 6, level: 1 });
            const np = { ...node.pool }; np[id] -= 1;
            const ts = scoreState(ch).totalStars;
            if (ts > bestStars) { bestStars = ts; bestNext = { st: ch, pool: np, stars: ts }; }
          }
        }
        reportLayer(guard, totalCards);
        if (!bestNext) break;
        node = { st: bestNext.st, pool: bestNext.pool };
        if (bestNext.stars > peak.stars) peak = { st: bestNext.st, stars: bestNext.stars };
      }
      return peak;
    };

    // 精确穷举：候选卡数极少（≤3 张）且预算较小时，束搜索 + 卡种交换无法保证全局最优（正是 40★→42★ 漏解的关键），
    // 这里对全部可负担布局做逐卡 DFS 穷举（去重），返回确定最优；预算或卡数超限则回退到下面的束搜索/贪心。
    const EXACT_MAX_CARDS = 3;
    const EXACT_MAX_BUDGET = 5;
    if (totalCards >= 1 && totalCards <= EXACT_MAX_CARDS && budget <= EXACT_MAX_BUDGET) {
      const NODE_CAP = 200000;
      let exactBest = null;
      let exactAborted = false;
      const exactEval = (st) => scoreState(st).totalStars;
      const exactBetter = (a, b) => a > b;
      await processWithYield(allConfigs, (cfg) => {
        if (exactAborted) return;
        const chars = cfg.chars.map((a, i) => ({ uid: '__c' + i, charId: lineup[i], r: a.r, c: a.c }));
        const ju = jointUnlock(baseSet, cfg.chars.map((a) => fpKeys(a.r, a.c)));
        const unlockedArr = [...new Set(ju.unlocked)].sort((a, b) => a - b);
        const base = { ...state, unlockPoints: budget - ju.cost, unlocked: unlockedArr, chars, insights: [] };
        const res = exactFill(base, pool, totalCards, cellAllowed, exactEval, exactBetter, NODE_CAP);
        if (res.aborted) { exactAborted = true; return; }
        if (res.best && (!exactBest || res.best.m > exactBest.m)) exactBest = res.best;
      }, onProgress);
      if (!exactAborted && exactBest) {
        return { st: exactBest.st, stars: exactBest.m };
      }
    }

    let best = null;
    // 头部布局用束搜索（正确性优先），其余布局用贪心兜底（速度优先）；贪心结果只在能超过当前最优时才做交换优化。
    const BEAM_TOP = K === 1 ? 25 : K === 2 ? 48 : 48;
    await processWithYield(configs, (cfg, i) => {
      curDone = i + 1;
      let r = i < BEAM_TOP ? solveConfigBeam(cfg) : solveConfigGreedy(cfg);
      if (i >= BEAM_TOP && (!best || r.stars > best.stars)) {
        const opt = optimizeSwaps(r.st);
        if (opt.stars > r.stars) r = opt;
      }
      if (!best || r.stars > best.stars) best = { st: r.st, stars: r.stars };
    }, onProgress);
    if (best) {
      const opt = optimizeSwaps(best.st);
      if (opt.stars > best.stars) best = { st: opt.st, stars: opt.stars };
    }
    return best;
  }

  async function solveStarsNow(avail) {
    const lineup = solverLineupIds();
    if (!lineup.length) {
      toast('请先勾选至少一名上场角色', 'warn');
      setSolverStatus('未勾选上场角色', 'warn');
      return;
    }
    // 结果缓存：同一组求解输入重复点击时直接复用上次方案，不再重新搜索。
    const planKey = planSignature('star', avail);
    let best = null;
    let fromCache = false;
    const cached = planCacheGet(planKey);
    if (cached) {
      best = cached.best;
      fromCache = true;
    } else {
      best = await computeStarPlan(avail, lineup, (done, total) => {
        setSolverStatus(`求解中… 已评估 ${done}/${total} 个布局${perfProgressNote()}`, '');
      });
      planCacheSet(planKey, { best });
    }
    if (!best) {
      toast('未能求解：勾选的上场角色无法全部部署（可解锁点数不足）', 'warn');
      setSolverStatus('无方案 · 勾选的上场角色无法全部部署', 'warn');
      return;
    }
    const baseSet = new Set(modeInitialCells());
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
      if (fromCache) {
        // 重复点击同一次求解：棋盘已经就是该方案（commit 判定无变化）。
        setSolverStatus(`结果缓存命中 · 当前棋盘已是该方案 · 总星 ${ev ? ev.totalStars : 0}★${perfNote()}`, 'ok');
        toast('结果缓存命中：当前棋盘已是该求解方案', 'info');
      } else {
        toast('求解未生效（棋盘无变化）', 'warn');
      }
      return;
    }
    const ts = ev ? ev.totalStars : 0;
    setSolverStatus(`已开 ${finalUnlocked.length - baseSet.size} 格 · 角色 ${charPlaced.length} · 卡 ${placements.length} · 总星 ${ts}★${fromCache ? ' · 结果缓存命中' : ''}${perfNote()}`, 'ok');
    toast(`求解完成：放置 ${charPlaced.length} 名角色 + ${placements.length} 张心得卡，当前总星 ${ts}★`, 'success');
  }

  /** 求解（属性）：清空当前角色与心得卡，依据「可解锁格子数」开格，并重新放置角色与心得卡，
   *  在「满足最低星星」的前提下，使「一号位」（或总和）角色获得的 会心值+格挡值+闪避值+破招值 最高；
   *  尊重排除选项与「属性优先角色」相邻偏好。
   *  算法：确定性分阶段搜索——枚举角色布局（多角色解锁成本按联合解锁取最优顺序，共享路径只计一次）
   *  → beam 填卡（未设最低星星时只填目标相邻格；设了最低星星时在全部可放/可解锁格上搜索，
   *  这样不贴角色但靠同行/同列联动凑星的布局也能进入候选）→ 贪心补支援格。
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
    resetPerf();
    setSolverStatus(`求解中…${perfProgressNote()}`, '');
    setSolvingOverlay(true, `求解中…${perfProgressNote()}`);
    // 先让状态渲染，再分片异步搜索（约 1–3 秒，期间不阻塞页面）。
    setTimeout(async () => {
      try {
        await solveAttrNow(avail);
      } finally {
        attrSolving = false;
        setSolvingOverlay(false);
      }
    }, 30);
  }

  async function solveAttrNow(avail) {
    const ex = solver.exclude || { role1: [], role2: [], role3: [] };
    const totalTarget = solver.target === 'total';
    const minStars = solver.minStars || 0;
    const prioAttrs = solver.prioAttrs || { block: '', dodge: '', crit: '', break: '' };
    // 上场角色：勾选的角色全部上场（按 CHAR_ORDER 顺序对应 1/2/3 号位），不再由算法决定上场人数。
    const lineup = solverLineupIds();
    if (!lineup.length) {
      toast('请先勾选至少一名上场角色', 'warn');
      setSolverStatus('未勾选上场角色', 'warn');
      return;
    }
    const K = lineup.length;

    // 预算重构：剩余点 + 已额外开放格数 = 可支配总点数（保证重复求解一致）。
    const baseSet = new Set(modeInitialCells());
    const extraUnlocked = state.unlocked.filter((k) => !baseSet.has(k)).length;
    const budget = state.unlockPoints + extraUnlocked;

    const cellOf = (idx) => ({ r: Math.floor(idx / 6), c: idx % 6 });
    const fpKeys = (r, c) => [E.keyOf(r, c), E.keyOf(r, c + 1), E.keyOf(r + 1, c), E.keyOf(r + 1, c + 1)];
    const footprintOf = (ch) => E.charFootprintKeys(ch);
    const SPECIAL = modeSpecialSet();

    // 属性优先：每个属性可指定一名角色，求解时让该角色此项全场最高（未勾选的优先角色仅作为不可达成目标显示）。
    const ATTR_NAME_BY_KEY = { block: '格挡值', dodge: '闪避值', crit: '会心值', break: '破招值' };
    const prioKeys = CAT_KEYS.filter((k) => CHAR_ORDER.includes(prioAttrs[k]));
    const prioCharIds = new Set(prioKeys.map((k) => prioAttrs[k]));
    const leaderStats = (res) => {
      const chars = res && res.effectiveChars ? res.effectiveChars : [];
      let satisfied = 0; let strict = 0; let goals = 0;
      CAT_KEYS.forEach((k) => {
        const want = prioAttrs[k];
        if (!CHAR_ORDER.includes(want)) return;
        goals += 1;
        const valOf = (cid) => {
          const ch = chars.find((x) => x.charId === cid);
          return ch && ch.gains && ch.gains.mainStats ? (Number(ch.gains.mainStats[ATTR_NAME_BY_KEY[k]]) || 0) : null;
        };
        const wantVal = valOf(want);
        if (wantVal === null) return; // 未部署该角色
        const others = chars.filter((x) => x.charId !== want).map((x) => (x.gains && x.gains.mainStats ? (Number(x.gains.mainStats[ATTR_NAME_BY_KEY[k]]) || 0) : 0));
        // 「全场最高」按严格领先判定：该角色数值 > 其他已上场角色最大值（仅部署该角色时视为达成）；
        // 并列只作为次级偏好（lead），尽量不让优先角色低于别人。
        if (!others.length || wantVal > Math.max.apply(null, others)) { satisfied += 1; strict += 1; }
        else if (wantVal >= Math.max.apply(null, others)) strict += 1;
      });
      return { satisfied, lead: strict, goals };
    };

    // 收尾（提交棋盘 + 状态/提示文案）：搜索与结果缓存命中共用同一段逻辑。
    const finishAttrSolve = (best, fallbackUsed, maxStarsFound, fromCache) => {
      if (!best || !best.st.chars.length) {
        toast('未能求解出可放置的角色', 'warn');
        setSolverStatus('无方案', 'warn');
        return;
      }
      if (minStars > 0 && best.sat === 0) {
        toast(`本次搜索未找到满足最低星星 ${minStars}★ 的方案（搜索中出现的最高总星为 ${maxStarsFound}★；搜索不穷尽，不代表不存在）`, 'warn');
        setSolverStatus(`未找到满足最低星星 ${minStars}★ 的方案 · 本次搜索最高 ${maxStarsFound}★`, 'warn');
        return;
      }
      const { st: finalDraft, score: finalScore, stars: finalStars, satGoals: finalSatGoals } = best;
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
        if (fromCache) {
          setSolverStatus(`结果缓存命中 · 当前棋盘已是该方案 · ${totalTarget ? '总和' : '一号位'}属性 ${finalScore}${perfNote()}`, 'ok');
          toast('结果缓存命中：当前棋盘已是该求解方案', 'info');
        } else {
          toast('求解未生效（棋盘无变化）', 'warn');
        }
        return;
      }
      const targetLabel = totalTarget ? '总和' : '一号位';
      const starNote = minStars > 0 ? ` · 总星 ${finalStars}★（≥${minStars}★）` : ` · 总星 ${finalStars}★`;
      const prioNote = prioKeys.length ? ` · 属性优先 ${finalSatGoals}/${prioKeys.length}` : '';
      const fallbackNote = fallbackUsed ? ' · 由星星求解保底' : '';
      const cacheNote = fromCache ? ' · 结果缓存命中' : '';
      setSolverStatus(`已部署 ${charPlaced.length} 名角色 + ${placements.length} 张心得卡 · ${targetLabel}属性 ${finalScore}${starNote}${prioNote}${fallbackNote}${cacheNote}${perfNote()}`, prioKeys.length && finalSatGoals < prioKeys.length ? 'warn' : 'ok');
      if (prioKeys.length && finalSatGoals < prioKeys.length) {
        toast(`求解完成：${targetLabel}会心/格挡/闪避/破招合计 ${finalScore}（属性优先仅达成 ${finalSatGoals}/${prioKeys.length}${fallbackUsed ? '，结果由星星求解保底' : ''}）`, 'warn');
      } else {
        toast(`求解完成：${targetLabel}会心/格挡/闪避/破招合计 ${finalScore}${fallbackUsed ? '（由星星求解保底）' : ''}`, 'success');
      }
    };

    // 任意角色占地集合的正交邻居格（排除角色占地本身）。用于求解时把「属性优先角色」的相邻格也纳入填卡范围。
    const adjacentCellsOf = (chars) => {
      const allFoot = new Set(chars.flatMap((ch) => footprintOf(ch)));
      const out = new Set();
      chars.forEach((ch) => {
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

    // 生成角色布局配置（按「模式 + 预算 + 角色数 + 目标模式」缓存）：只生成与勾选人数 K 一致的布局，
    // 按目标格覆盖（格数优先、特殊格次之）排序后取头部。一号位目标只统计一号位占地邻居。
    const { g1, g2, g3 } = sortedLayouts(baseSet, SPECIAL, budget, K, totalTarget ? 'all' : 'first');
    // 全部可负担布局（不截断）：下面的精确穷举分支必须遍历全量布局，才能兑现「候选 ≤3 张 + 预算 ≤5 返回确定最优」；
    // configs 的头部截断只用于启发式束搜索。
    const allConfigs = K === 3 ? g3 : K === 2 ? g2 : g1;
    const configs = [];
    if (!totalTarget) {
      if (K === 3) g3.slice(0, 400).forEach((c) => configs.push(c));
      else if (K === 2) g2.slice(0, 120).forEach((c) => configs.push(c));
      else g1.forEach((c) => configs.push(c));
    } else {
      if (K === 3) g3.slice(0, 36).forEach((c) => configs.push(c));
      else if (K === 2) g2.slice(0, 24).forEach((c) => configs.push(c));
      else g1.forEach((c) => configs.push(c));
    }
    if (!configs.length) {
      toast(`未能求解：勾选的 ${K} 名上场角色无法全部部署（可解锁点数不足）`, 'warn');
      setSolverStatus('无方案 · 勾选的上场角色无法全部部署', 'warn');
      return;
    }

    const pool = {};
    avail.forEach((id) => { pool[id] = solver.candidates[id]; });
    const totalCards = avail.reduce((sum, id) => sum + solver.candidates[id], 0);
    const mk = (st) => ({ ...st, unlocked: st.unlocked.slice(), chars: st.chars.slice(), insights: st.insights.slice() });
    // 本次搜索中出现过的最高总星：只是搜索样本的最大值，不代表全局最高或已证明的上界。
    let maxStarsFound = 0;
    // 综合评分：① 是否满足最低星星（硬约束，搜索中途也保留满足约束的分支） ② 属性优先目标达成数 ③ 目标属性合计 ④ 总星数（越大越好）。
    const metricsOf = (st) => {
      const res = scoreState(st);
      const ls = leaderStats(res);
      const stars = res.totalStars;
      if (stars > maxStarsFound) maxStarsFound = stars;
      return { sat: minStars > 0 && stars < minStars ? 0 : 1, satGoals: ls.satisfied, leadGoals: ls.lead, goals: ls.goals, score: attrTotal(res), stars };
    };
    // cmpMetrics(a,b) < 0 表示 a 更优：满足最低星星 → 严格达成数 → 不低于对方的目标数 → 目标属性 → 总星。
    // 与 betterThan 口径一致：满足最低星星后按「属性优先达成数 → 领先数 → 目标属性 → 总星」，
    // 未满足最低星星时（sat=0）优先抬总星（尽量靠近最低星星），再比目标属性合计。
    const cmpMetrics = (a, b) => {
      if (a.sat !== b.sat) return b.sat - a.sat;
      if (a.sat === 1) return (b.satGoals - a.satGoals) || (b.leadGoals - a.leadGoals) || (b.score - a.score) || (b.stars - a.stars);
      return (b.stars - a.stars) || (b.score - a.score);
    };
    const cmpNode = (a, b) => cmpMetrics(a, b) || (a.cardId - b.cardId) || (a.cell - b.cell);
    let uidC = 0;

    // 单布局求解：Phase A beam 填卡，Phase B 贪心补支援格（抬总星 → 共鸣/骑士 → 相邻卡星级）。
    // 不限最低星星时 Phase A 只填「目标相邻格 + 属性优先角色相邻格」；设置了最低星星时改为在全部可放/可解锁格上做束搜索，
    // 这样「不贴角色、但靠同行/同列联动凑星」的布局也能进入候选并按最低星星约束保留下来。
    const solveConfig = (cfg) => {
      const chars = cfg.chars.map((a, i) => ({ uid: '__c' + i, charId: lineup[i], r: a.r, c: a.c }));
      const ju = jointUnlock(baseSet, cfg.chars.map((a) => fpKeys(a.r, a.c)));
      const unlocked = new Set(ju.unlocked);
      const spent = ju.cost;
      const rem = budget - spent;
      const unlockedArr = [...unlocked].sort((a, b) => a - b);
      const base = { ...state, unlockPoints: rem, unlocked: unlockedArr, chars, insights: [] };
      // 填卡范围：目标相邻格 ∪ 属性优先角色的相邻格（保证优先角色的属性可以被抬起来）。
      const fillSet = new Set(cfg.tc);
      if (prioKeys.length) {
        const prioChars = chars.filter((ch) => prioCharIds.has(ch.charId));
        adjacentCellsOf(prioChars).forEach((k) => fillSet.add(k));
      }
      const B = totalTarget ? 2 : 3;
      const wide = minStars > 0;
      const layers = wide ? totalCards : Math.min(fillSet.size, totalCards);
      let beam = [{ st: base, pool: { ...pool } }];
      // Phase A 峰值快照：保留整个逐层束搜索过程中评估过的最优节点。
      // 加卡不保证综合评分单调上升（新卡可能降星跌破最低星星，或给其他角色加成破坏「属性优先」的严格领先），
      // 只看最后一层 beam 会丢掉更早出现的好状态；这里与 Phase B 的峰值保留对齐。
      let peakA = null;

      // Phase A：beam 填卡，按综合评分保留头部（最低星星优先保留满足约束的分支）。
      for (let d = 0; d < layers; d += 1) {
        const cands = [];
        for (const node of beam) {
          const s = node.st;
          const types = Object.keys(node.pool).map(Number).filter((id) => node.pool[id] > 0);
          if (!types.length) continue;
          const valid = E.validInsightCells(s);
          const unlockable = s.unlockPoints > 0 ? E.unlockableCells(s) : [];
          const cells = Array.from(new Set(valid.concat(unlockable))).filter((idx) => wide || fillSet.has(idx));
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
              const m = metricsOf(ch);
              const cand = { st: ch, pool: np, sat: m.sat, satGoals: m.satGoals, leadGoals: m.leadGoals, score: m.score, stars: m.stars, cardId: id, cell: idx };
              cands.push(cand);
              if (!peakA || cmpMetrics(cand, peakA) < 0) peakA = cand;
            }
          }
        }
        if (!cands.length) break;
        // 束搜索去重：同一状态（已放卡集合 + 已解锁格 + 剩余点数）经不同顺序到达会产生重复节点，
        // 合并它们，避免束宽被重复状态占据、漏掉不同方向的分支。
        const stateSig = (st) => {
          const ins = st.insights.map((x) => (x.cardId * 100 + x.r * 6 + x.c)).sort((a, b) => a - b).join(',');
          const unl = st.unlocked.slice().sort((a, b) => a - b).join(',');
          return `${ins}|${unl}|${st.unlockPoints}`;
        };
        const seen = new Set();
        const uniq = [];
        for (const c of cands) {
          const sig = stateSig(c.st);
          if (seen.has(sig)) continue;
          seen.add(sig);
          uniq.push(c);
        }
        uniq.sort(cmpNode);
        beam = uniq.slice(0, B).map((c) => ({ st: c.st, pool: c.pool }));
      }
      // Phase B 的起点：Phase A 的跨层峰值状态，以及最后一层 beam 的最优状态（两者可能不同，去重后都跑一遍贪心补卡）。
      const starts = [];
      if (peakA) starts.push({ st: peakA.st, pool: peakA.pool });
      if (beam.length) {
        let bn = beam[0];
        let bm = metricsOf(bn.st);
        for (const n of beam) {
          const m = metricsOf(n.st);
          if (cmpMetrics(m, bm) < 0) { bn = n; bm = m; }
        }
        if (!peakA || bn.st !== peakA.st) starts.push(bn);
      }
      if (!starts.length) starts.push({ st: base, pool: { ...pool } });
      const core = starts[0];
      const coreM = metricsOf(core.st);
      let best = { st: mk(core.st), pool: { ...core.pool }, sat: coreM.sat, satGoals: coreM.satGoals, leadGoals: coreM.leadGoals, score: coreM.score, stars: coreM.stars };

      // Phase B：贪心补支援格，按综合评分取最优；若加卡会破坏属性优先目标或降星跌破最低星星，则保留峰值方案。
      for (const start of starts) {
        let node = { st: mk(start.st), pool: { ...start.pool } };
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
              const m = metricsOf(ch);
              const cand = { st: ch, pool: np, sat: m.sat, satGoals: m.satGoals, leadGoals: m.leadGoals, score: m.score, stars: m.stars, cardId: id, cell: idx };
              if (!bc || cmpNode(cand, bc) < 0) bc = cand;
            }
          }
          if (!bc) break;
          node = { st: bc.st, pool: bc.pool };
          if (cmpMetrics(bc, best) < 0) best = { st: bc.st, pool: bc.pool, sat: bc.sat, satGoals: bc.satGoals, leadGoals: bc.leadGoals, score: bc.score, stars: bc.stars };
        }
      }
      return best;
    };

    // 横向比较两个候选：先满足「最低星星」，再优先达成更多「属性优先」目标，再取目标属性最高，最后比总星。
    const betterThan = (cand, cur) => {
      if (!cur) return true;
      if (cand.sat !== cur.sat) return cand.sat > cur.sat;
      if (cand.sat === 1) {
        return (cand.satGoals > cur.satGoals) ||
          (cand.satGoals === cur.satGoals && (cand.leadGoals > cur.leadGoals ||
            (cand.leadGoals === cur.leadGoals && (cand.score > cur.score || (cand.score === cur.score && cand.stars > cur.stars)))));
      }
      return cand.stars > cur.stars || (cand.stars === cur.stars && cand.score > cur.score);
    };

    let fallbackUsed = false;
    let best = null;

    // 结果缓存：同一组求解输入重复点击时直接复用上次方案，不再重新搜索。
    const planKey = planSignature('attr', avail);
    const cachedPlan = planCacheGet(planKey);
    if (cachedPlan) {
      finishAttrSolve(cachedPlan.best, cachedPlan.fallbackUsed, cachedPlan.maxStarsFound, true);
      return;
    }

    // 精确穷举：候选卡数极少（≤3 张）且预算较小时，属性束搜索（束宽 2~3）无法保证最优（正是 207→210 次优的关键），
    // 这里对全部可负担布局做逐卡 DFS 穷举（去重），用与下面完全一致的评分标准选出确定最优。
    const EXACT_MAX_CARDS = 3;
    const EXACT_MAX_BUDGET = 5;
    if (totalCards >= 1 && totalCards <= EXACT_MAX_CARDS && budget <= EXACT_MAX_BUDGET) {
      const NODE_CAP = 200000;
      let exactBest = null;
      let exactAborted = false;
      await processWithYield(allConfigs, (cfg) => {
        if (exactAborted) return;
        const chars = cfg.chars.map((a, i) => ({ uid: '__c' + i, charId: lineup[i], r: a.r, c: a.c }));
        const ju = jointUnlock(baseSet, cfg.chars.map((a) => fpKeys(a.r, a.c)));
        const unlockedArr = [...new Set(ju.unlocked)].sort((a, b) => a - b);
        const base = { ...state, unlockPoints: budget - ju.cost, unlocked: unlockedArr, chars, insights: [] };
        const res = exactFill(base, pool, totalCards, cellAllowed, metricsOf, (a, b) => cmpMetrics(a, b) < 0, NODE_CAP);
        if (res.aborted) { exactAborted = true; return; }
        if (res.best) {
          const m = res.best.m;
          const cand = { st: res.best.st, pool: null, sat: m.sat, satGoals: m.satGoals, leadGoals: m.leadGoals, score: m.score, stars: m.stars };
          if (betterThan(cand, exactBest)) exactBest = cand;
        }
      }, (done, total) => {
        setSolverStatus(`求解中… 已评估 ${done}/${total} 个布局${perfProgressNote()}`, '');
      });
      if (!exactAborted && exactBest) best = exactBest;
    }

    if (!best) {
      await processWithYield(configs, (cfg) => {
        const r = solveConfig(cfg);
        const cand = { st: r.st, pool: r.pool, satGoals: r.satGoals, leadGoals: r.leadGoals, score: r.score, stars: r.stars, sat: r.sat };
        if (betterThan(cand, best)) best = cand;
      }, (done, total) => {
        setSolverStatus(`求解中… 已评估 ${done}/${total} 个布局${perfProgressNote()}`, '');
      });

      // 保底按需触发：仅在还没有可部署方案，或设置了最低星星约束时才跑一次星星求解并取更优者。
      // 设了最低星星时，属性搜索的最优可能在「星星」这一首要比较项上仍低于星星求解能找到的方案
      // （例如只满足了下限却没拿到更高星），因此保留保底；minStars=0 且已有方案时硬约束已满足，跳过可省下约一半属性求解耗时。
      if (!best || minStars > 0) {
        const starBest = await computeStarPlan(avail, lineup, (done, total) => {
          setSolverStatus(`星星求解保底中… 已评估 ${done}/${total} 个布局${perfProgressNote()}`, '');
        });
        if (starBest) {
          const m = metricsOf(starBest.st);
          const cand = { st: starBest.st, pool: null, sat: m.sat, satGoals: m.satGoals, leadGoals: m.leadGoals, score: m.score, stars: m.stars };
          if (betterThan(cand, best)) { best = cand; fallbackUsed = true; }
        }
      }
    }

    planCacheSet(planKey, { best, fallbackUsed, maxStarsFound });
    finishAttrSolve(best, fallbackUsed, maxStarsFound, false);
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
    solverPrioAttrs.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-prio-attr]');
      if (!sel) return;
      setSolverPrioAttr(sel.dataset.prioAttr, sel.value);
    });
    solverLineup.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-lineup-char]');
      if (!cb) return;
      setSolverLineup(cb.dataset.lineupChar, cb.checked);
    });
    solverExclude.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-exclude-char][data-exclude-cat]');
      if (!cb) return;
      toggleExclude(cb.dataset.excludeChar, cb.dataset.excludeCat, cb.checked);
    });

    /* 导入心得卡（AI 识别结果） */
    const btnImport = $('btnImport');
    if (btnImport) btnImport.addEventListener('click', openImport);
    if (importModal) {
      importModal.addEventListener('click', (e) => {
        if (e.target.closest('[data-import-close]')) closeImport();
      });
    }
    const importCopyBtn = $('importCopyPrompt');
    if (importCopyBtn) importCopyBtn.addEventListener('click', copyImportPrompt);
    if (importInput) importInput.addEventListener('input', renderImportPreview);
    if (importApply) importApply.addEventListener('click', applyImport);
    const importClearBtn = $('importClear');
    if (importClearBtn) importClearBtn.addEventListener('click', () => {
      importInput.value = '';
      renderImportPreview();
      try { importInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !importModal || importModal.hidden) return;
      e.preventDefault(); e.stopPropagation();
      closeImport();
    }, true);

    /* 悬浮预览：棋盘上的心得卡 / 卡库中的心得卡 */
    window.addEventListener('pointerover', handleHoverOver);
    window.addEventListener('pointermove', handleHoverMove, { passive: true });
    window.addEventListener('pointerout', handleHoverOut);
    window.addEventListener('scroll', hideTransientCardHover, true);
    window.addEventListener('resize', hideTransientCardHover);
    if (cardHover) {
      cardHover.addEventListener('click', (e) => {
        if (e.target.closest('[data-hover-close]')) {
          e.preventDefault();
          e.stopPropagation();
          hideCardHover();
        }
      });
    }

    /* 拖拽（window 捕获阶段记录按下，移动/抬起在 window 冒泡阶段处理） */
    window.addEventListener('pointerdown', (e) => {
      suppressNextClick = false;
      lastPointerType = e.pointerType || '';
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
    parseImportText,
    parseImportNumbers,
    openImport,
    closeImport,
    applyImport,
    toast,
    solve: runSolver,
    solveAttr: runAttrSolver,
    solverReset,
    gridReset,
    renderSolver,
    setSolverTarget,
    setSolverMinStars,
    setSolverPrioAttr,
    setSolverLineup,
    getPerf: () => perf,
    resetPerf,
    clearSolverCaches,
    engine: E,
    data: DATA,
  };
})();
