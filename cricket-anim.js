/* ==========================================================================
   赛博斗蛐蛐 · 精简火柴人战斗动画（约 10 秒 / 回合）
   --------------------------------------------------------------------------
   极简低开销：640×360 画布（CSS 缩至小卡片显示在页面最底部）+ 纯色背景 + 直线段火柴人；
   无发光 / 阴影 / 渐变 / 粒子 / 拖影、无播放控件；载入即自动播放，仅播放时用 rAF
   绘制（≤ 约 30fps），滚出视口自动暂停、滚回续播，播完即停，无常驻监听或定时器。
   输入：一回合「战斗记录」文本（cricket.js formatRoundLog 的输出）。
   纯逻辑（解析 / 时间轴 / 状态 / 绘制）不依赖 DOM，可在 Node 中直接测试。
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.CricketAnim = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => api.init());
    else api.init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ───────────── 常量 ───────────── */
  const TOTAL_MS = 10000;     // 每个回合（整段动画）固定 10 秒
  const W = 640, H = 360, GROUND = 300;
  const HOME = { A: { 1: 190, 2: 100, 3: 44 }, B: { 1: 450, 2: 540, 3: 596 } };
  const AUX_SCALE = 0.82;     // 二号位 / 三号位略小、颜色更暗，与一号位区分
  const REACH = 118;          // 攻击者向目标推进的像素
  const IMPACT = 0.42;        // 命中时刻（节拍内进度）
  const FRAME_MS = 32;        // 绘制间隔下限：约 30fps
  const FONT = 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  const LABEL = { A: '我方', B: '敌方' };
  const POS_LABEL = { 2: '二号位', 3: '三号位' };
  const POS_OF = { '一号位': 1, '二号位': 2, '三号位': 3 };
  const SIDE_OF = { '我方': 'A', '敌方': 'B' };
  const COLORS = {
    A: '#c8ff5a', B: '#ff5c9f', bg: '#0b0f17', line: '#263245', text: '#eef4fb',
    crit: '#ffd166', counter: '#ff8a4c', dodge: '#5fe3ff', block: '#7fb8ff', ko: '#ff5d6c'
  };
  const AUX_COLORS = { A: '#7d9e3a', B: '#a84572' };
  const DEFAULT_POOLS = { stress: 300, viewers: 1000 };

  /* ═════════════════════════════════════════════════════════════════════════
     一、解析战斗记录文本（与 cricket.js formatRoundLog 的输出逐项对应）
     ═════════════════════════════════════════════════════════════════════════ */

  function parseAction(am) {
    const posName = am[3] || '一号位';
    const note = am[5] || '';
    const apm = note.match(/行动值\s*([\d.]+)\s*→\s*([\d.]+)/);
    const act = {
      index: Number(am[1]), actor: SIDE_OF[am[2]], target: SIDE_OF[am[4]],
      position: POS_OF[posName] || 1, isCombo: /连携攻击/.test(note),
      apBefore: apm ? Number(apm[1]) : null,
      apAfter: apm ? Number(apm[2]) : null,
      gaugeAfter: null,
      outcome: '普通', dodged: false, blocked: false, crit: false, counter: false, defeated: false,
      raw: 0, stressDamage: 0, normalViewers: 0, counterViewers: 0, viewerDamage: 0, combo: 0,
      before: { stress: null, viewers: null }, after: { stress: null, viewers: null }
    };
    const rest = am[6] || '';
    const segs = rest.split('；');
    const head = segs.shift() || '';
    const hm = head.match(/^(闪避|格挡|普通|会心\+破招|会心|破招)！(.*)$/);
    if (hm) { act.outcome = hm[1]; if (hm[2] && hm[2].trim()) segs.unshift(hm[2].trim()); }
    act.dodged = act.outcome === '闪避';
    act.blocked = act.outcome === '格挡';
    act.crit = act.outcome.indexOf('会心') >= 0;
    act.counter = act.outcome.indexOf('破招') >= 0;
    if (act.dodged || act.blocked) {
      const mm = rest.match(/抗压 ([\d.]+) \/ 同接 ([\d.]+) 不变/);
      if (mm) { act.before.stress = Number(mm[1]); act.before.viewers = Number(mm[2]); }
    }
    for (let seg of segs) {
      seg = seg.trim();
      if (!seg) continue;
      let m;
      if ((m = seg.match(/^基础 ([\d.]+)(?: × 会心 ([\d.]+))?(?: × 破招 ([\d.]+))? = ([\d.]+)$/))) { act.raw = Number(m[4]); continue; }
      if ((m = seg.match(/^抗压 -([\d.]+)（([\d.]+) → ([\d.]+)）$/))) { act.stressDamage = Number(m[1]); act.before.stress = Number(m[2]); act.after.stress = Number(m[3]); continue; }
      // 文本里的「同接 -X」是名义伤害，遇到同接见底时实际扣减 = (before → after) 的差值
      if ((m = seg.match(/^溢出 ([\d.]+) → 同接 -([\d.]+)（([\d.]+) → ([\d.]+)）$/))) { act.normalRequested = Number(m[2]); act.normalViewers = Math.max(0, Number(m[3]) - Number(m[4])); act.before.viewers = Number(m[3]); act.after.viewers = Number(m[4]); continue; }
      if (/^溢出 [\d.]+，但(我方|敌方)同接已为 0$/.test(seg)) continue;
      if (/^无溢出伤害$/.test(seg)) continue;
      if ((m = seg.match(/^破招追加 ([\d.]+)（同接 ([\d.]+) → ([\d.]+)）$/))) { act.counterRequested = Number(m[1]); act.counterViewers = Math.max(0, Number(m[2]) - Number(m[3])); if (act.before.viewers == null) act.before.viewers = Number(m[2]); act.after.viewers = Number(m[3]); continue; }
      if (/^破招追加 0（目标同接已为 0）$/.test(seg)) continue;
      if ((m = seg.match(/^会心额外连携值 \+(\d+)/))) { act.combo = Number(m[1]); continue; }
      if ((m = seg.match(/^连携值 (?:(?:我方|敌方) )?二号位 (\d+) \/ 三号位 (\d+)$/))) { act.gaugeAfter = { p2: Number(m[1]), p3: Number(m[2]) }; continue; }
      if (/^(我方|敌方)同接归零，出局$/.test(seg)) { act.defeated = true; continue; }
    }
    act.viewerDamage = act.normalViewers + act.counterViewers;
    return act;
  }

  /* 逐次行动回放：补齐未在文本中出现的 before / after，并推算双方初始资源。 */
  function finalizeActions(out) {
    const pools = { A: { ...DEFAULT_POOLS }, B: { ...DEFAULT_POOLS } };
    const initial = {};
    for (const act of out.actions) {
      const t = act.target;
      if (act.before.stress == null) act.before.stress = pools[t].stress;
      if (act.before.viewers == null) act.before.viewers = pools[t].viewers;
      if (!initial[t]) initial[t] = { stress: act.before.stress, viewers: act.before.viewers };
      pools[t] = { stress: act.before.stress, viewers: act.before.viewers };
      if (act.dodged || act.blocked) {
        act.after.stress = act.before.stress;
        act.after.viewers = act.before.viewers;
        act.stressDamage = 0; act.normalViewers = 0; act.counterViewers = 0; act.viewerDamage = 0;
      } else {
        if (act.after.stress == null) act.after.stress = Math.max(0, act.before.stress - act.stressDamage);
        if (act.after.viewers == null) act.after.viewers = Math.max(0, act.before.viewers - act.viewerDamage);
        act.after.stress = Math.max(0, act.after.stress);
        act.after.viewers = Math.max(0, act.after.viewers);
      }
      pools[t] = { stress: act.after.stress, viewers: act.after.viewers };
    }
    out.initial = initial;
    return out;
  }

  function parseRoundLog(text) {
    const raw = String(text == null ? '' : text);
    const out = {
      raw, seed: null, coef: null, aggr: { A: null, B: null },
      clash: {
        aStrategy: null, aAttr: null, aMult: 1, aValue: null,
        bStrategy: null, bAttr: null, bMult: 1, bValue: null,
        relation: '', outcome: '', advantage: null, tie: false
      },
      first: null, plannedActions: 0, actions: [],
      result: { winner: null, winnerPos: 1, loser: null, text: '', lines: [], leftover: 0, over: false },
      initial: {}
    };
    let section = '';
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.replace(/\u00a0/g, ' ').trim();
      if (!line) continue;
      let m;
      if ((m = line.match(/^【(.+?)】$/))) { section = m[1]; continue; }
      if ((m = line.match(/^回合种子：(\d+)/))) { out.seed = Number(m[1]); continue; }
      if ((m = line.match(/^概率系数：([\d.]+)/))) { out.coef = Number(m[1]); continue; }
      if ((m = line.match(/^积极：我方 ([\d.]+) \/ 敌方 ([\d.]+)/))) { out.aggr.A = Number(m[1]); out.aggr.B = Number(m[2]); continue; }
      if (section.indexOf('策略对抗') >= 0) {
        if ((m = line.match(/^(我方|敌方)：(.+?) 属性 ([\d.]+)(?: × ([\d.]+)（克制方拼点加成）)? = 对抗值 ([\d.]+)/))) {
          const k = m[1] === '我方' ? 'a' : 'b';
          out.clash[k + 'Strategy'] = m[2];
          out.clash[k + 'Attr'] = Number(m[3]);
          out.clash[k + 'Mult'] = m[4] !== undefined ? Number(m[4]) : 1;
          out.clash[k + 'Value'] = Number(m[5]);
          continue;
        }
        if ((m = line.match(/^关系：(.+)$/))) {
          out.clash.relation = m[1];
          const am = m[1].match(/^(我方|敌方)「.+?」克制/);
          if (am) out.clash.advantage = SIDE_OF[am[1]];
          continue;
        }
        if ((m = line.match(/^拼点结果：(.+)$/))) { out.clash.outcome = m[1]; continue; }
      }
      if (section === '行动顺序') {
        if ((m = line.match(/^先手：(我方|敌方)（(.+?)）/))) { out.first = SIDE_OF[m[1]]; out.clash.tie = /平手/.test(m[2]); continue; }
        if ((m = line.match(/^共 (\d+) 次行动/))) { out.plannedActions = Number(m[1]); continue; }
      }
      if (section === '逐次行动' || /^\[\d+\]/.test(line)) {
        const am = line.match(/^\[(\d+)\]\s*(我方|敌方)(一号位|二号位|三号位)?\s*→\s*(我方|敌方)(?:（(.*?)）)?：(.*)$/);
        if (am) { out.actions.push(parseAction(am)); continue; }
      }
      if (section === '回合结果') {
        out.result.lines.push(line);
        if ((m = line.match(/^(我方|敌方)(一号位|二号位|三号位)?\s*将\s*(我方|敌方)\s*同接打至 0/))) {
          out.result.winner = SIDE_OF[m[1]]; out.result.winnerPos = POS_OF[m[2]] || 1;
          out.result.loser = SIDE_OF[m[3]]; out.result.over = true;
        }
        if ((m = line.match(/剩余 (\d+) 次行动作废/))) out.result.leftover = Number(m[1]);
      }
    }
    out.result.text = out.result.lines.join(' ');
    if (!out.first && out.clash.outcome) {
      const fm = out.clash.outcome.match(/(我方|敌方)先行动/);
      if (fm) out.first = SIDE_OF[fm[1]];
    }
    finalizeActions(out);
    return out;
  }

  /* ═════════════════════════════════════════════════════════════════════════
     二、时间轴：开场 → 每次出手一拍（按分量分配时长）→ 终场，合计恒为 10 秒
     ═════════════════════════════════════════════════════════════════════════ */

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function fmtNum(v) { const n = Number(v) || 0; return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10); }

  function describeBeat(a) {
    const who = `${LABEL[a.actor]}${POS_LABEL[a.position] || ''} → ${LABEL[a.target]}`;
    const index = `#${pad2(a.index)}`;
    const comboTag = a.isCombo ? '连携攻击！' : '';
    const gaugeTail = a.gaugeAfter ? ` · 连携值 二号位 ${a.gaugeAfter.p2} / 三号位 ${a.gaugeAfter.p3}` : '';
    if (a.dodged) return { key: 'b' + a.index, index, text: `${who} · ${comboTag}闪避！本次伤害完全无效${gaugeTail}` };
    if (a.blocked) return { key: 'b' + a.index, index, text: `${who} · ${comboTag}格挡！本次伤害完全无效${gaugeTail}` };
    const bits = [];
    if (a.stressDamage > 0) bits.push(`抗压 -${fmtNum(a.stressDamage)}`);
    if (a.normalViewers > 0) bits.push(`同接 -${fmtNum(a.normalViewers)}`);
    if (a.crit) bits.push(`会心连携值 +${a.combo}`);
    if (a.counter && a.counterViewers > 0) bits.push(`破招追加 同接 -${fmtNum(a.counterViewers)}`);
    if (a.defeated) bits.push(`${LABEL[a.target]}同接归零出局`);
    return { key: 'b' + a.index, index, text: `${who} · ${comboTag}${a.outcome}！${bits.join(' · ')}${gaugeTail}` };
  }
  function describeIntro(parsed) {
    const c = parsed.clash || {};
    const bits = [];
    if (c.aStrategy && c.bStrategy) {
      bits.push(`策略：我方 ${c.aStrategy}（对抗值 ${fmtNum(c.aValue)}）｜ 敌方 ${c.bStrategy}（对抗值 ${fmtNum(c.bValue)}）`);
    }
    if (parsed.first) bits.push(`${LABEL[parsed.first]}先手`);
    if (parsed.plannedActions) bits.push(`共 ${parsed.plannedActions} 次行动`);
    return { key: 'intro', index: '开场', text: bits.length ? bits.join(' · ') : '双方入场，准备开战' };
  }
  function describeOutro(parsed) {
    const r = parsed.result || {};
    let text = r.text || '';
    if (!text) {
      text = (parsed.actions && parsed.actions.length)
        ? '本回合结束，双方同接均未归零，未分胜负。'
        : '双方行动值均为 0，本回合未发生战斗。';
    }
    return { key: 'outro', index: '终场', text };
  }
  function weightOf(a) {
    if (a.defeated) return 2.2;
    if (a.isCombo) return 1.3;
    if (a.outcome === '会心+破招') return 1.55;
    if (a.outcome === '会心' || a.outcome === '破招') return 1.4;
    if (a.dodged) return 0.8;
    if (a.blocked) return 0.75;
    return 1.0;
  }

  function buildTimeline(parsed, options) {
    const total = (options && options.durationMs) || TOTAL_MS;
    const acts = (parsed && parsed.actions) || [];
    const introMs = Math.round(total * 0.06);
    const outroMs = Math.round(total * 0.09);
    const intro = { start: 0, end: introMs, dur: introMs, caption: describeIntro(parsed) };
    const outro = { start: total - outroMs, end: total, dur: outroMs, caption: describeOutro(parsed) };
    const beats = [];
    const gauges = { A: { p2: 0, p3: 0 }, B: { p2: 0, p3: 0 } };
    if (acts.length) {
      const avail = outro.start - intro.end;
      const ws = acts.map(weightOf);
      const sum = ws.reduce((x, y) => x + y, 0);
      let cur = intro.end, acc = 0;
      for (let i = 0; i < acts.length; i++) {
        acc += ws[i];
        const end = i === acts.length - 1 ? outro.start : Math.round(intro.end + avail * acc / sum);
        const a = acts[i];
        const b = {
          i, start: cur, end, dur: end - cur, action: a,
          kind: a.defeated ? 'ko' : a.dodged ? 'dodge' : a.blocked ? 'block' : 'hit',
          caption: describeBeat(a),
          gaugeBefore: { A: { ...gauges.A }, B: { ...gauges.B } }
        };
        if (a.gaugeAfter) gauges[a.actor] = { p2: a.gaugeAfter.p2, p3: a.gaugeAfter.p3 };
        b.gaugeAfter = { A: { ...gauges.A }, B: { ...gauges.B } };
        beats.push(b);
        cur = end;
      }
    }
    const tl = {
      duration: total, intro, outro, beats, actions: acts, parsed,
      initial: { A: { ...DEFAULT_POOLS }, B: { ...DEFAULT_POOLS } },
      koAt: { A: Infinity, B: Infinity }, koSide: null,
      winner: (parsed.result && parsed.result.winner) || null,
      winnerPos: (parsed.result && parsed.result.winnerPos) || 1,
      gauges
    };
    for (const side of ['A', 'B']) {
      const iv = parsed.initial && parsed.initial[side];
      if (iv) tl.initial[side] = { stress: iv.stress, viewers: iv.viewers };
    }
    for (const b of beats) {
      if (b.kind === 'ko') {
        tl.koSide = b.action.target;
        tl.koAt[tl.koSide] = b.start + b.dur * IMPACT;
        break;
      }
    }
    if (!tl.winner && tl.koSide) tl.winner = tl.koSide === 'A' ? 'B' : 'A';
    return tl;
  }

  function beatAt(tl, t) {
    for (const b of tl.beats) if (t >= b.start && t < b.end) return b;
    return null;
  }
  function captionAt(tl, t) {
    if (t < tl.intro.end) return tl.intro.caption;
    if (t >= tl.outro.start) return tl.outro.caption;
    const b = beatAt(tl, t);
    if (b) return b.caption;
    return { key: 'idle', index: '—', text: '双方行动值均为 0，本回合未发生战斗' };
  }

  /* ═════════════════════════════════════════════════════════════════════════
     三、状态：给定时刻 t，算出两个火柴人的姿态参数（纯函数）
     ═════════════════════════════════════════════════════════════════════════ */

  function clamp01(k) { return k < 0 ? 0 : k > 1 ? 1 : k; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function easeOutQuad(k) { return 1 - (1 - k) * (1 - k); }
  function easeInQuad(k) { return k * k; }
  function sideDir(side) { return side === 'A' ? 1 : -1; }
  // a→peak 上升，peak→c 保持，c→d 回落（区间外为 0）
  function pulse(u, a, peak, c, d) {
    if (u <= a || u >= d) return 0;
    if (u < peak) return (u - a) / (peak - a);
    if (u <= c) return 1;
    return (d - u) / (d - c);
  }

  function makeFighter(side, pos) {
    pos = pos || 1;
    if (pos === 1) {
      return { x: HOME[side][1], dir: sideDir(side), color: COLORS[side], rot: 0, hop: 0, stride: 11, lean: 0, armF: 0.55, armB: -0.45, scale: 1, pos: 1 };
    }
    return { x: HOME[side][pos], dir: sideDir(side), color: AUX_COLORS[side], rot: 0, hop: 0, stride: 10, lean: 0, armF: 0.5, armB: -0.4, scale: AUX_SCALE, pos };
  }
  // 被击倒：绕脚底支点向后倒 90°，倒地后保持不动
  function fall(g, homeX, k) {
    g.rot = -g.dir * (Math.PI / 2) * k;
    g.x = homeX - g.dir * 30 * k;
    g.hop = 0; g.lean = 0; g.stride = 9;
    g.armF = lerp(0.55, 1.0, k); g.armB = lerp(-0.45, -1.0, k);
  }

  function applyBeat(b, t, f, out) {
    const a = b.action, pos = a.position || 1;
    const isCombo = pos > 1;
    const fa = f[a.actor][pos], ft = f[a.target][1];
    const da = fa.dir, dt = -da;
    const u = clamp01((t - b.start) / b.dur);
    const home = HOME[a.actor][pos], thome = HOME[a.target][1];
    out.popA = clamp01((u - 0.3) / 0.12) * clamp01((0.98 - u) / 0.16);
    out.popX = thome - dt * 10;
    out.popY = GROUND - 136 - 12 * clamp01((u - 0.3) / 0.6);
    if (isCombo) {
      // 二号位 / 三号位连携攻击：从自己站位冲到敌方一号位面前出手，事毕退回
      const dest = thome + dt * 66;   // 停在目标身前 66px（我方在目标左侧、敌方在目标右侧）
      fa.x = home + (dest - home) * easeOutQuad(pulse(u, 0.03, 0.34, 0.58, 0.97));
      fa.armF = lerp(0.5, 1.85, pulse(u, 0.06, 0.3, 0.44, 0.72));
      fa.stride = 12 + 3 * pulse(u, 0.03, 0.34, 0.58, 0.97);
      fa.color = pulse(u, 0.02, 0.1, 0.88, 0.99) > 0.5 ? COLORS[a.actor] : AUX_COLORS[a.actor];
    } else if (b.kind === 'dodge') {
      fa.x = home + da * (REACH - 22) * easeOutQuad(pulse(u, 0.04, 0.34, 0.5, 0.92));
      fa.armF = lerp(0.55, 1.5, pulse(u, 0.06, 0.34, 0.5, 0.85));
    } else if (b.kind === 'block') {
      fa.x = home + da * (REACH - 6) * easeOutQuad(pulse(u, 0.04, 0.36, 0.52, 0.92));
      fa.armF = lerp(0.55, 1.75, pulse(u, 0.08, 0.38, 0.5, 0.86));
    } else {
      fa.x = home + da * REACH * easeOutQuad(pulse(u, 0.04, IMPACT - 0.02, 0.56, 0.94));
      fa.armF = lerp(0.55, 1.8, pulse(u, 0.08, 0.3, 0.42, 0.72));
    }
    if (b.kind === 'dodge') {
      const k = pulse(u, 0.26, 0.42, 0.58, 0.96);
      ft.x = thome - dt * 42 * easeOutQuad(k);
      ft.hop = -Math.sin(Math.PI * clamp01((u - 0.28) / 0.5)) * 22;
      ft.armF = 1.1; ft.armB = -0.9;
      out.word = isCombo ? '连携攻击' : '闪避';
      out.color = isCombo ? COLORS[a.actor] : COLORS.dodge; out.num = null;
    } else if (b.kind === 'block') {
      const brace = pulse(u, 0.24, 0.4, 0.72, 0.96);
      ft.armF = lerp(0.55, 1.25, brace); ft.armB = lerp(-0.45, 1.0, brace);
      ft.lean = -4 * brace; ft.x = thome - dt * 8 * brace;
      out.word = isCombo ? '连携攻击' : '格挡';
      out.color = isCombo ? COLORS[a.actor] : COLORS.block; out.num = null;
    } else {
      const react = pulse(u, IMPACT, IMPACT + 0.06, 0.6, 0.94);
      ft.x = thome - dt * 16 * react;
      ft.lean = -5 * react;
      if (b.kind === 'ko') {
        fall(ft, thome, easeInQuad(clamp01((u - IMPACT) / (0.88 - IMPACT))));
        if (u >= IMPACT && u < IMPACT + 0.07) ft.color = '#ffffff';
      } else if (u >= IMPACT && u < IMPACT + 0.07) {
        ft.color = '#ffffff';
      }
      out.word = isCombo ? '连携攻击' : (a.outcome === '普通' ? null : a.outcome);
      out.color = isCombo ? COLORS[a.actor] : (a.outcome === '破招' ? COLORS.counter : COLORS.crit);
      out.num = a.viewerDamage > 0 ? '-' + fmtNum(a.viewerDamage) : null;
    }
  }

  /* 某时刻的连携值：每个节拍在命中时刻（IMPACT）应用该节拍记录的 gaugeAfter */
  function gaugesAt(tl, t) {
    const g = { A: { p2: 0, p3: 0 }, B: { p2: 0, p3: 0 } };
    for (const b of tl.beats) {
      if (t < b.start + b.dur * IMPACT) break;
      const a = b.action;
      if (a.gaugeAfter) g[a.actor] = { p2: a.gaugeAfter.p2, p3: a.gaugeAfter.p3 };
    }
    return g;
  }

  function stateAt(tl, t) {
    t = Math.max(0, Math.min(tl.duration, t));
    const f = { A: [null, null, null, null], B: [null, null, null, null] };
    for (const s of ['A', 'B']) for (let p = 1; p <= 3; p++) f[s][p] = makeFighter(s, p);
    const out = {
      fighters: f, gauge: gaugesAt(tl, t),
      A: f.A[1], B: f.B[1],   // 兼容：顶层 A / B 始终指双方一号位
      word: null, num: null, color: COLORS.text, popA: 0, popX: 0, popY: 0
    };
    for (const s of ['A', 'B']) for (let p = 1; p <= 3; p++) {
      const g = f[s][p], ph = s === 'A' ? 0 : 1.7;
      g.hop = Math.sin(t / 280 + ph + p * 0.6) * 1.2;
      g.armF = 0.55 + 0.05 * Math.sin(t / 420 + ph);
    }
    if (t < tl.intro.end) {
      const u = tl.intro.dur > 0 ? t / tl.intro.dur : 1;
      for (const s of ['A', 'B']) for (let p = 1; p <= 3; p++) {
        const g = f[s][p];
        if (p > 1) {   // 辅助位整场站在自己的位置，开场只做轻微踏步
          g.hop = -Math.abs(Math.sin(u * Math.PI * 5 + p)) * 1.6;
          continue;
        }
        const ph = u * Math.PI * 5;
        g.x = lerp(s === 'A' ? -26 : W + 26, HOME[s][1], easeOutQuad(u));
        g.hop = -Math.abs(Math.sin(ph)) * 3.5; g.stride = 11 + Math.sin(ph) * 5;
        g.armF = 0.55 + Math.sin(ph) * 0.5; g.armB = -0.45 - Math.sin(ph) * 0.5;
      }
    } else if (t >= tl.outro.start) {
      for (const s of ['A', 'B']) {
        if (t >= tl.koAt[s]) fall(f[s][1], HOME[s][1], 1);
        else if (tl.winner === s) {
          // 胜者一号位庆祝：会心/连携击杀时，立功的二号位 / 三号位举臂
          const wp = tl.winnerPos || 1;
          const g = f[s][wp];
          g.armF = 2.5 + Math.sin(t / 170) * 0.14; g.armB = -0.5;
          if (wp > 1) g.color = COLORS[s];
        }
      }
    } else {
      const b = beatAt(tl, t);
      for (const s of ['A', 'B']) if (t >= tl.koAt[s] && !(b && b.kind === 'ko')) fall(f[s][1], HOME[s][1], 1);
      if (b) applyBeat(b, t, f, out);
    }
    return out;
  }

  /* ═════════════════════════════════════════════════════════════════════════
     四、绘制：纯色底 + 地面线 + 两个线条小人 + 少量 fillText（无阴影/发光）
     ═════════════════════════════════════════════════════════════════════════ */

  function drawStick(ctx, g) {
    ctx.save();
    ctx.translate(g.x, GROUND + (g.rot ? -6 : 0));   // 倒地时整体略抬离地面线
    if (g.rot) ctx.rotate(g.rot);
    if (g.scale && g.scale !== 1) ctx.scale(g.scale, g.scale);
    const d = g.dir, hipY = -42 + g.hop, shX = g.lean, shY = hipY - 30, L = 20;
    ctx.strokeStyle = g.color; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, hipY); ctx.lineTo(d * g.stride, 0);                                // 前腿
    ctx.moveTo(0, hipY); ctx.lineTo(-d * g.stride, 0);                               // 后腿
    ctx.moveTo(0, hipY); ctx.lineTo(shX, shY);                                       // 躯干
    ctx.moveTo(shX, shY); ctx.lineTo(shX + d * Math.sin(g.armF) * L, shY + Math.cos(g.armF) * L); // 前臂
    ctx.moveTo(shX, shY); ctx.lineTo(shX + d * Math.sin(g.armB) * L, shY + Math.cos(g.armB) * L); // 后臂
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(shX, shY - 11, 8.5, 0, Math.PI * 2);                                     // 头
    ctx.stroke();
    ctx.restore();
  }

  // 二号位 / 三号位的连携值条：宽度按 0–100 填充，快满时变金色提示
  function drawGauge(ctx, side, pos, val) {
    const x = HOME[side][pos], y = GROUND - 98, w = 34, h = 5, v = Math.max(0, Math.min(100, val || 0));
    ctx.fillStyle = COLORS.line; ctx.fillRect(x - w / 2, y, w, h);
    if (v > 0) { ctx.fillStyle = v >= 80 ? COLORS.crit : AUX_COLORS[side]; ctx.fillRect(x - w / 2, y, w * v / 100, h); }
    ctx.font = '10px ' + FONT; ctx.fillStyle = '#7f8ea3'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText((POS_LABEL[pos] || '') + ' ' + Math.round(v), x, y - 9);
  }

  function renderFrame(ctx, tl, t) {
    ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = COLORS.line; ctx.lineWidth = 2; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(0, GROUND + 1.5); ctx.lineTo(W, GROUND + 1.5); ctx.stroke();
    if (!tl) return;
    const s = stateAt(tl, t);
    const F = s.fighters;
    for (const side of ['A', 'B']) for (const pos of [2, 3]) drawStick(ctx, F[side][pos]);   // 辅助位先画，位于一号位身后
    drawStick(ctx, F.A[1]);
    drawStick(ctx, F.B[1]);
    for (const side of ['A', 'B']) {
      drawGauge(ctx, side, 2, s.gauge[side].p2);
      drawGauge(ctx, side, 3, s.gauge[side].p3);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (s.popA > 0 && (s.word || s.num)) {
      ctx.globalAlpha = s.popA;
      let y = s.popY;
      if (s.word) {
        ctx.font = 'bold 26px ' + FONT; ctx.fillStyle = s.color;
        ctx.fillText(s.word, s.popX, y);
        y += 25;
      }
      if (s.num) {
        ctx.font = 'bold 20px ' + FONT; ctx.fillStyle = s.word ? s.color : COLORS.text;
        ctx.fillText(s.num, s.popX, y);
      }
      ctx.globalAlpha = 1;
    }
    if (t >= tl.koAt.A || t >= tl.koAt.B) {
      ctx.font = '900 46px ' + FONT; ctx.fillStyle = COLORS.ko;
      ctx.fillText('K.O.', W / 2, 78);
    }
  }

  /* ═════════════════════════════════════════════════════════════════════════
     五、播放器：无任何控件，载入即自动播放；只在播放时用 rAF 绘制（约 30fps），
        滚出视口自动暂停、滚回续播，整段播完即停
     ═════════════════════════════════════════════════════════════════════════ */

  const player = {
    canvas: null, ctx: null, tl: null, t: 0, playing: false, ended: false,
    raf: 0, lastTs: 0, lastPaint: 0, els: {}, io: null, captionKey: '', byView: false
  };
  const $ = (id) => document.getElementById(id);

  function bindUI() {
    const els = player.els;
    els.card = $('cricketAnimCard');
    els.canvas = player.canvas = $('cricketAnimCanvas');
    els.capText = $('cricketAnimCapText');
    if (!els.canvas) return false;
    player.ctx = els.canvas.getContext('2d', { alpha: false });
    if (typeof IntersectionObserver !== 'undefined' && els.card) {
      player.io = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) {
          if (player.byView && !player.ended) { player.byView = false; play(); }
        } else if (player.playing) { player.byView = true; stop(); paint(); }
      }, { threshold: 0.01 });
      player.io.observe(els.card);
    }
    return true;
  }

  function stop() {
    player.playing = false;
    if (player.raf) cancelAnimationFrame(player.raf);
    player.raf = 0;
  }

  function paint() {
    if (!player.ctx) return;
    const tl = player.tl, els = player.els;
    renderFrame(player.ctx, tl, player.t);
    if (!tl) return;
    const cap = captionAt(tl, player.t);
    if (cap.key !== player.captionKey) {
      player.captionKey = cap.key;
      if (els.capText) els.capText.textContent = cap.text;
    }
    if (els.card) els.card.classList.toggle('is-playing', player.playing);
  }

  function tick(ts) {
    const tl = player.tl;
    if (!player.playing || !tl) return;
    const dt = player.lastTs ? Math.min(120, ts - player.lastTs) : 0;
    player.lastTs = ts;
    player.t = Math.min(tl.duration, player.t + dt);
    if (!player.lastPaint || ts - player.lastPaint >= FRAME_MS) { player.lastPaint = ts; paint(); }
    if (player.t >= tl.duration) { player.ended = true; stop(); paint(); return; }
    player.raf = requestAnimationFrame(tick);
  }

  function play() {
    if (!player.tl || player.playing) return;
    if (player.ended) { player.ended = false; player.t = 0; }
    player.byView = false; player.playing = true; player.lastTs = 0; player.lastPaint = 0;
    player.raf = requestAnimationFrame(tick);
    paint();
  }
  function pause() { stop(); paint(); }
  function replay() {
    if (!player.tl) return;
    player.t = 0; player.ended = false; player.playing = false;
    paint(); play();
  }
  function seek(ms) {
    const tl = player.tl;
    if (!tl) return;
    player.t = Math.max(0, Math.min(tl.duration, Number(ms) || 0));
    player.ended = player.t >= tl.duration; player.lastTs = 0;
    if (player.ended) stop();
    paint();
  }

  /* 载入一段回合战斗文本：解析 → 10 秒时间轴 → 显示卡片 → 自动播放（无控件） */
  function load(text, options) {
    options = options || {};
    if (!player.ctx && !bindUI()) return null;
    const parsed = parseRoundLog(text);
    const tl = buildTimeline(parsed, { durationMs: TOTAL_MS });
    stop();
    player.tl = tl; player.t = 0; player.ended = false; player.lastTs = 0; player.lastPaint = 0;
    player.captionKey = ''; player.byView = false;
    const els = player.els;
    if (els.card) els.card.hidden = false;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const auto = options.autoPlay !== undefined ? options.autoPlay : !reduce;
    if (!tl.actions.length) { player.t = tl.intro.end; paint(); }   // 无行动回合：直接停在提示画面，不空转
    else if (auto) play();
    else paint();
    return tl;
  }
  function reset() {
    stop();
    player.tl = null; player.t = 0; player.ended = false; player.captionKey = '';
    if (player.els.card) player.els.card.hidden = true;
  }
  function init() {
    if (player.ctx) return;
    bindUI();
    if (player.ctx) paint();
  }

  return {
    TOTAL_MS, W, H, COLORS,
    parseRoundLog, buildTimeline, beatAt, captionAt, stateAt, renderFrame,
    init, load, reset, play, pause, replay, seek, player
  };
});
