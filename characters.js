/* ═══════════════════════════════════════════════════════════════
   角色图鉴（仅展示，不参与战斗）
   ─────────────────────────────────────────────────────────────
   数据：skills_latest.json（同目录 fetch）；file:// 打开或请求失败时
         回退到 window.SKILLS_LATEST_DATA（由 skills-data.js 注入）。
   交互：悬浮 / 键盘聚焦角色卡 → 浮层展示技能；点击卡片可固定浮层
         （触屏点按）；× / Esc / 点击外部关闭。
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const DATA_URL = 'skills_latest.json';
  const HIDE_DELAY = 180;
  /* 触屏点按会在 touchend 后补发鼠标兼容事件（mouseenter），若此时立刻展开浮层，
     浮层会盖住手指位置并吞掉随后的 click，导致卡片无法进入「已固定」态。
     因此记录最近一次触摸时间，短暂忽略由触摸派生的 hover/focus。 */
  const TOUCH_HOVER_GUARD = 700;
  let lastTouchTs = -1e9;
  const MOBILE_QUERY = '(max-width: 640px)';
  /* 每名角色一个强调色相（与 index 主题的荧光绿 / 品红呼应），按角色顺序分配 */
  const ACCENT_HUES = [82, 332, 190, 38, 268, 162, 12, 212, 300, 122, 52, 244, 172];
  const TAB_LABELS = { style: '专属技能', combat: '战斗技能' };

  const state = {
    characters: [],
    byId: new Map(),
    cards: new Map(),
    activeId: null,
    pinnedId: null,
    tab: 'style',
    hideTimer: 0,
    restoringFocus: false,
    source: DATA_URL,
  };

  let rosterEl = null;
  let popEl = null;
  let popEmblem = null;
  let popName = null;
  let popTitle = null;
  let popSub = null;
  let popStats = null;
  let popTabs = null;
  let popBody = null;
  let popClose = null;

  /* ───────────── 工具函数 ───────────── */
  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ESC_MAP[ch]);
  }
  function pad2(n) {
    return String(n).padStart(2, '0');
  }
  function emblemOf(name) {
    const chars = Array.from(String(name || '').trim());
    return chars.length ? chars[0] : '?';
  }
  function plainDesc(skill) {
    if (!skill) return '';
    let text = String(skill.desc_plain || '');
    if (!text.trim()) text = String(skill.desc_raw || '').replace(/<[^>]+>/g, '');
    return text.trim();
  }
  function hueOf(charId) {
    const idx = state.characters.findIndex(c => String(c.charId) === String(charId));
    return ACCENT_HUES[(idx < 0 ? 0 : idx) % ACCENT_HUES.length];
  }
  function isCardNode(node) {
    return !!(node && node.closest && node.closest('.char-card'));
  }
  /* 专属技能为空或全部为占位条目时，默认展示战斗技能 */
  function defaultTab(ch) {
    const styles = ch.styleSkills || [];
    return styles.some(s => !s.placeholder && plainDesc(s)) ? 'style' : 'combat';
  }

  /* ───────────── 角色卡片 ───────────── */
  function renderRoster() {
    const frag = document.createDocumentFragment();
    state.cards.clear();
    state.characters.forEach((ch, i) => {
      const id = String(ch.charId);
      const styles = ch.styleSkills || [];
      const combat = ch.combatSkills || [];
      const buffs = ch.buffGraphs || [];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'char-card';
      btn.dataset.charId = id;
      btn.style.setProperty('--accent-h', hueOf(id));
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-label', `${ch.name}（${ch.title || '角色'}）：专属技能 ${styles.length} 个、战斗技能 ${combat.length} 个，悬浮或点击查看技能`);
      btn.innerHTML = `
        <span class="char-card-glow" aria-hidden="true"></span>
        <span class="char-card-top">
          <span class="char-card-no">${pad2(i + 1)}</span>
          <span class="char-card-title">${esc(ch.title || '角色')}</span>
        </span>
        <span class="char-card-main">
          <span class="char-card-emblem" aria-hidden="true">${esc(emblemOf(ch.name))}</span>
          <span class="char-card-id">
            <span class="char-card-name">${esc(ch.name)}</span>
            <span class="char-card-code">${esc(ch.code || '—')} · ${esc(ch.charId)}</span>
          </span>
        </span>
        <span class="char-card-foot">
          <span class="char-card-stat">专属 <b>${styles.length}</b></span>
          <span class="char-card-stat">战斗 <b>${combat.length}</b></span>
          <span class="char-card-stat">Buff <b>${buffs.length}</b></span>
          <span class="char-card-cta" aria-hidden="true">悬浮查看
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
          </span>
        </span>`;
      btn.addEventListener('mouseenter', () => onCardEnter(id));
      btn.addEventListener('mouseleave', onCardLeave);
      btn.addEventListener('focus', () => onCardFocus(id));
      btn.addEventListener('blur', e => onCardBlur(e, id));
      btn.addEventListener('click', () => onCardClick(id));
      state.cards.set(id, btn);
      frag.appendChild(btn);
    });
    rosterEl.innerHTML = '';
    rosterEl.appendChild(frag);
  }

  /* ───────────── 技能浮层 ───────────── */
  function buildPopover() {
    popEl = document.createElement('div');
    popEl.className = 'char-popover';
    popEl.id = 'charPopover';
    popEl.setAttribute('role', 'dialog');
    popEl.setAttribute('aria-label', '角色技能详情');
    popEl.hidden = true;
    popEl.innerHTML = `
      <div class="char-pop-head">
        <span class="char-pop-emblem" id="charPopEmblem" aria-hidden="true"></span>
        <div class="char-pop-id">
          <div class="char-pop-name"><b id="charPopName"></b><small id="charPopTitle"></small></div>
          <div class="char-pop-sub" id="charPopSub"></div>
        </div>
        <button class="char-pop-close" id="charPopClose" type="button" aria-label="关闭技能浮层" title="关闭 (Esc)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </div>
      <div class="char-pop-stats" id="charPopStats"></div>
      <div class="char-pop-tabs" id="charPopTabs" role="tablist" aria-label="技能分类"></div>
      <div class="char-pop-body" id="charPopBody" role="tabpanel" tabindex="0"></div>
      <div class="char-pop-foot">
        <span>数据来源 <code>${DATA_URL}</code></span>
        <span>仅作展示 · 不参与战斗</span>
      </div>`;
    document.body.appendChild(popEl);

    popEmblem = document.getElementById('charPopEmblem');
    popName = document.getElementById('charPopName');
    popTitle = document.getElementById('charPopTitle');
    popSub = document.getElementById('charPopSub');
    popStats = document.getElementById('charPopStats');
    popTabs = document.getElementById('charPopTabs');
    popBody = document.getElementById('charPopBody');
    popClose = document.getElementById('charPopClose');

    popEl.addEventListener('mouseenter', () => clearTimeout(state.hideTimer));
    popEl.addEventListener('mouseleave', () => { if (!state.pinnedId) scheduleHide(); });
    popEl.addEventListener('focusout', e => {
      if (state.pinnedId) return;
      const next = e.relatedTarget;
      if (next && (popEl.contains(next) || isCardNode(next))) return;
      setTimeout(() => {
        if (state.pinnedId) return;
        const ae = document.activeElement;
        if (ae && (popEl.contains(ae) || isCardNode(ae))) return;
        scheduleHide();
      }, 0);
    });
    popEl.addEventListener('click', e => {
      const tabBtn = e.target instanceof Element ? e.target.closest('.char-pop-tab') : null;
      if (tabBtn && popTabs.contains(tabBtn)) switchTab(tabBtn.dataset.tab);
    });
    popEl.addEventListener('keydown', onPopKeydown);
    popClose.addEventListener('click', () => closeAndRestoreFocus());
  }

  function renderPopover(ch) {
    popEl.style.setProperty('--accent-h', hueOf(ch.charId));
    popEmblem.textContent = emblemOf(ch.name);
    popName.textContent = ch.name || '未知角色';
    popTitle.textContent = ch.title || '';
    popSub.textContent = `${ch.code || '—'} · charId ${ch.charId}`;
    popEl.setAttribute('aria-label', `${ch.name} 技能详情`);
    const styles = ch.styleSkills || [];
    const combat = ch.combatSkills || [];
    const buffs = ch.buffGraphs || [];
    popStats.innerHTML = `
      <span class="char-pop-stat"><i>专属技能</i><b>${styles.length}</b></span>
      <span class="char-pop-stat"><i>战斗技能</i><b>${combat.length}</b></span>
      <span class="char-pop-stat"><i>Buff 图</i><b>${buffs.length}</b></span>`;
    renderTabs(ch);
    renderBody(ch);
  }

  function renderTabs(ch) {
    const counts = { style: (ch.styleSkills || []).length, combat: (ch.combatSkills || []).length };
    popTabs.innerHTML = Object.keys(TAB_LABELS).map(key => {
      const on = state.tab === key;
      return `<button class="char-pop-tab${on ? ' is-on' : ''}" type="button" role="tab" id="charPopTab-${key}"
        data-tab="${key}" aria-selected="${on}" aria-controls="charPopBody" tabindex="${on ? '0' : '-1'}">${TAB_LABELS[key]}<em>${counts[key]}</em></button>`;
    }).join('');
  }

  function renderBody(ch) {
    const tab = state.tab;
    popBody.dataset.tab = tab;
    popBody.setAttribute('aria-labelledby', 'charPopTab-' + tab);
    popBody.scrollTop = 0;

    if (tab === 'style') {
      const styles = ch.styleSkills || [];
      if (!styles.length) {
        popBody.innerHTML = `<div class="char-pop-empty"><b>暂无专属技能数据</b><p><code>skills_latest.json</code> 中该角色的 <code>styleSkills</code> 为空（当前版本未配置专属技能），可切换到「战斗技能」查看。</p></div>`;
        return;
      }
      const allPlaceholder = styles.every(s => s.placeholder);
      const notice = allPlaceholder
        ? '<div class="char-pop-notice">该角色在当前版本为占位数据：<code>skills_latest.json</code> 中专属技能条目全部标记为占位（placeholder），暂无可用技能描述。</div>'
        : '';
      popBody.innerHTML = notice + `<ol class="skill-list">${styles.map(styleItemHtml).join('')}</ol>`;
      return;
    }

    const combat = ch.combatSkills || [];
    if (!combat.length) {
      popBody.innerHTML = `<div class="char-pop-empty"><b>暂无战斗技能数据</b><p><code>skills_latest.json</code> 中该角色的 <code>combatSkills</code> 为空。</p></div>`;
      return;
    }
    popBody.innerHTML = `<ol class="skill-list">${combat.map(combatItemHtml).join('')}</ol>`;
  }

  function styleItemHtml(s, i) {
    const desc = plainDesc(s);
    const isPh = !!s.placeholder;
    const descHtml = desc
      ? `<p class="skill-desc">${esc(desc)}</p>`
      : `<p class="skill-desc is-dim">${isPh ? '原表为占位条目，暂无技能描述。' : '原表未提供技能描述。'}</p>`;
    return `<li class="skill-item${isPh ? ' is-placeholder' : ''}">
      <span class="skill-idx">${pad2(i + 1)}</span>
      <div class="skill-main">
        <div class="skill-name-row">
          <b class="skill-name">${esc(s.name || '未命名技能')}</b>
          ${isPh ? '<span class="skill-badge is-ph">占位</span>' : ''}
        </div>
        ${descHtml}
        <div class="skill-meta">skillId ${esc(s.skillId)}</div>
      </div>
    </li>`;
  }

  function combatItemHtml(s, i) {
    const descs = (s.descriptions || []).map(plainDesc).filter(Boolean);
    const descHtml = descs.length
      ? descs.map(d => `<p class="skill-desc">${esc(d)}</p>`).join('')
      : '<p class="skill-desc is-dim">原表未提供技能描述。</p>';
    const bg = s.buffGraph;
    let buffHtml = '';
    if (bg) {
      const metaParts = [];
      if (bg.build) metaParts.push(bg.build);
      if (bg.level != null) metaParts.push('Lv.' + bg.level);
      buffHtml = `<div class="skill-buff">
        <span class="skill-buff-tag">BUFF</span>
        <span class="skill-buff-text">${esc(bg.title || bg.skillName || 'Buff 逻辑图')}</span>
        ${metaParts.length ? `<em>${esc(metaParts.join(' · '))}</em>` : ''}
      </div>`;
    }
    return `<li class="skill-item">
      <span class="skill-idx">${pad2(i + 1)}</span>
      <div class="skill-main">
        <div class="skill-name-row">
          <b class="skill-name">${esc(s.name || '未命名技能')}</b>
          ${s.icon ? `<span class="skill-badge">${esc(s.icon)}</span>` : ''}
          ${bg ? '<span class="skill-badge is-buff">Buff 图</span>' : ''}
        </div>
        ${descHtml}
        ${buffHtml}
        <div class="skill-meta">skillId ${esc(s.id)}</div>
      </div>
    </li>`;
  }

  /* ───────────── 显隐与定位 ───────────── */
  function syncCardState() {
    state.cards.forEach((btn, id) => {
      const on = id === state.activeId;
      btn.classList.toggle('is-active', on);
      btn.classList.toggle('is-pinned', id === state.pinnedId);
      btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    popEl.classList.toggle('is-pinned', !!state.pinnedId);
  }

  function show(id) {
    const ch = state.byId.get(id);
    if (!ch) return;
    clearTimeout(state.hideTimer);
    if (state.activeId !== id) {
      state.activeId = id;
      state.tab = defaultTab(ch);
      renderPopover(ch);
      popEl.hidden = false;
      syncCardState();
    }
    place();
  }

  function hideNow() {
    clearTimeout(state.hideTimer);
    if (!state.activeId) return;
    state.activeId = null;
    popEl.hidden = true;
    syncCardState();
  }

  function scheduleHide() {
    clearTimeout(state.hideTimer);
    state.hideTimer = setTimeout(() => { if (!state.pinnedId) hideNow(); }, HIDE_DELAY);
  }

  function closeAndRestoreFocus() {
    const id = state.activeId;
    state.pinnedId = null;
    hideNow();
    const card = id ? state.cards.get(id) : null;
    if (card) {
      state.restoringFocus = true;
      card.focus({ preventScroll: true });
      state.restoringFocus = false;
    }
  }

  /* 浮层采用 fixed 定位，挂在 body 下，避免被任何容器裁剪 */
  function place() {
    if (!state.activeId || popEl.hidden) return;
    if (window.matchMedia(MOBILE_QUERY).matches) {
      popEl.style.left = '';
      popEl.style.top = '';
      return;
    }
    const card = state.cards.get(state.activeId);
    if (!card) return;
    const gap = 14;
    const pad = 12;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const cr = card.getBoundingClientRect();
    const pw = popEl.offsetWidth;
    const ph = popEl.offsetHeight;
    let left;
    let top;
    if (cr.right + gap + pw <= vw - pad) {
      /* 优先放在卡片右侧并垂直居中 */
      left = cr.right + gap;
      top = cr.top + cr.height / 2 - ph / 2;
    } else if (cr.left - gap - pw >= pad) {
      /* 右侧放不下 → 左侧 */
      left = cr.left - gap - pw;
      top = cr.top + cr.height / 2 - ph / 2;
    } else if (cr.bottom + gap + ph <= vh - pad) {
      /* 两侧都放不下 → 卡片下方 / 上方 */
      left = cr.left + cr.width / 2 - pw / 2;
      top = cr.bottom + gap;
    } else if (cr.top - gap - ph >= pad) {
      left = cr.left + cr.width / 2 - pw / 2;
      top = cr.top - gap - ph;
    } else {
      left = cr.left + cr.width / 2 - pw / 2;
      top = cr.top + cr.height / 2 - ph / 2;
    }
    left = Math.max(pad, Math.min(left, Math.max(pad, vw - pw - pad)));
    top = Math.max(pad, Math.min(top, Math.max(pad, vh - ph - pad)));
    popEl.style.left = Math.round(left) + 'px';
    popEl.style.top = Math.round(top) + 'px';
  }

  /* ───────────── 卡片事件 ───────────── */
  function onCardEnter(id) {
    if (performance.now() - lastTouchTs < TOUCH_HOVER_GUARD) return;
    clearTimeout(state.hideTimer);
    if (state.pinnedId && state.pinnedId !== id) return;
    show(id);
  }
  function onCardLeave() {
    if (state.pinnedId) return;
    scheduleHide();
  }
  function onCardFocus(id) {
    if (state.restoringFocus) return;
    if (performance.now() - lastTouchTs < TOUCH_HOVER_GUARD) return;
    if (state.pinnedId && state.pinnedId !== id) return;
    show(id);
  }
  function onCardBlur(e, id) {
    if (state.pinnedId === id) return;
    if (e.relatedTarget && (popEl.contains(e.relatedTarget) || isCardNode(e.relatedTarget))) return;
    scheduleHide();
  }
  function onCardClick(id) {
    if (state.pinnedId === id) {
      state.pinnedId = null;
      hideNow();
    } else {
      state.pinnedId = id;
      show(id);
      syncCardState();
    }
  }

  /* ───────────── 浮层内标签切换 ───────────── */
  function switchTab(tab) {
    if (tab === state.tab || !state.byId.has(state.activeId)) return;
    const hadFocus = popEl.contains(document.activeElement);
    const ch = state.byId.get(state.activeId);
    state.tab = tab;
    renderTabs(ch);
    renderBody(ch);
    place();
    if (hadFocus) {
      const on = popTabs.querySelector('.char-pop-tab.is-on');
      if (on) on.focus({ preventScroll: true });
    }
  }

  function onPopKeydown(e) {
    const tabs = Array.from(popTabs.querySelectorAll('.char-pop-tab'));
    if (!tabs.length) return;
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;
    let next = null;
    if (e.key === 'ArrowRight') next = tabs[(idx + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(idx - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    if (!next) return;
    e.preventDefault();
    switchTab(next.dataset.tab);
  }

  /* ───────────── 全局监听 ───────────── */
  function bindGlobal() {
    document.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') lastTouchTs = performance.now();
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      if (popEl.contains(t) || t.closest('.char-card')) return;
      if (state.activeId || state.pinnedId) {
        state.pinnedId = null;
        hideNow();
      }
    }, true);

    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !state.activeId) return;
      const id = state.activeId;
      const focusInside = popEl.contains(document.activeElement);
      state.pinnedId = null;
      hideNow();
      const card = state.cards.get(id);
      if (focusInside && card) {
        state.restoringFocus = true;
        card.focus({ preventScroll: true });
        state.restoringFocus = false;
      }
    });

    window.addEventListener('scroll', () => { if (state.activeId) place(); }, true);
    window.addEventListener('resize', () => { if (state.activeId) place(); });
  }

  /* ───────────── 数据加载与启动 ───────────── */
  async function loadData() {
    try {
      const res = await fetch(DATA_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data || !Array.isArray(data.characters)) throw new Error('数据格式异常');
      state.source = DATA_URL;
      return data;
    } catch (err) {
      if (window.SKILLS_LATEST_DATA && Array.isArray(window.SKILLS_LATEST_DATA.characters)) {
        state.source = 'skills-data.js（离线兜底）';
        return window.SKILLS_LATEST_DATA;
      }
      throw err;
    }
  }

  async function init() {
    rosterEl = document.getElementById('charRoster');
    if (!rosterEl) return;
    buildPopover();
    bindGlobal();
    let data;
    try {
      data = await loadData();
    } catch (err) {
      rosterEl.innerHTML = `<div class="char-error" role="alert"><b>角色技能数据加载失败</b><p>${esc(err && err.message ? err.message : err)}。请确认 <code>skills_latest.json</code> 与页面位于同一目录，或运行 <code>python3 tools/build_skills_data.py</code> 生成离线兜底数据后刷新。</p></div>`;
      rosterEl.setAttribute('aria-busy', 'false');
      const num = document.getElementById('charCountNum');
      if (num) num.textContent = '0';
      return;
    }
    state.characters = data.characters.filter(c => c && c.charId != null);
    state.byId = new Map(state.characters.map(c => [String(c.charId), c]));
    renderRoster();
    rosterEl.setAttribute('aria-busy', 'false');
    const num = document.getElementById('charCountNum');
    if (num) num.textContent = String(state.characters.length);
    const src = document.getElementById('charSource');
    if (src) src.textContent = '数据来源 ' + state.source;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
