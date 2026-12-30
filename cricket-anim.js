/* ==========================================================================
   赛博斗蛐蛐 · 火柴人战斗动画（约 10 秒 / 回合）
   --------------------------------------------------------------------------
   - 输入：一回合「战斗记录」文本（cricket.js formatRoundLog 的输出）
   - 流程：parseRoundLog(text) → buildTimeline(parsed, { durationMs: 10000 })
           → 事件驱动的 Canvas 火柴人演出（播放 / 暂停 / 重播 / 拖动进度）
   - 纯函数部分（解析、时间轴、场景）不依赖 DOM，可在 Node 中直接测试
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
  const TOTAL_MS = 10000;          // 每个回合（整个动画）目标时长：10 秒
  const MAX_BEATS = 32;            // 最多 32 个演出节拍（默认配置一回合 32 次行动，正好一一对应）
  const MIN_BEAT_MS = 130;
  const MAX_BEAT_MS = 2300;
  const DEFAULT_POOLS = { stress: 300, viewers: 1000 };
  const LABEL = { A: '我方', B: '敌方' };
  const SIDE_OF = { '我方': 'A', '敌方': 'B' };
  const STAGE = Object.freeze({
    W: 1280, H: 720, ground: 600,
    home: { A: 400, B: 880 },
    chestY: 436, lowY: 470, koBack: 132, contactGap: 45
  });
  const COLORS = {
    A: '#c8ff5a', B: '#ff5c9f',
    crit: '#ffd166', dodge: '#5fe3ff', block: '#7fb8ff', counter: '#ff8a4c',
    white: '#f2f7ff', red: '#ff5d6c', teal: '#4fe0b0', dim: '#8fa1b5'
  };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function sideDir(side) { return side === 'A' ? 1 : -1; }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtNum(v) {
    const n = Number(v) || 0;
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
  }
  function easeOutCubic(k) { k = clamp01(k); return 1 - Math.pow(1 - k, 3); }
  function easeInCubic(k) { k = clamp01(k); return k * k * k; }
  function easeInOutCubic(k) { k = clamp01(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
  function easeOutQuad(k) { k = clamp01(k); return 1 - (1 - k) * (1 - k); }
  function easeInQuad(k) { k = clamp01(k); return k * k; }
  function easeOutBack(k) { k = clamp01(k); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }

  /* ═════════════════════════════════════════════════════════════════════════
     一、解析生成的战斗文本
     ═════════════════════════════════════════════════════════════════════════ */

  function parseAction(am) {
    const act = {
      index: Number(am[1]), actor: SIDE_OF[am[2]], target: SIDE_OF[am[3]],
      apBefore: am[5] !== undefined ? Number(am[5]) : null,
      apAfter: am[6] !== undefined ? Number(am[6]) : null,
      outcome: '普通', dodged: false, blocked: false, crit: false, counter: false, defeated: false,
      raw: 0, stressDamage: 0, normalViewers: 0, counterViewers: 0, viewerDamage: 0, combo: 0,
      before: { stress: null, viewers: null }, after: { stress: null, viewers: null }
    };
    const rest = am[7] || '';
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
      if (/^(我方|敌方)同接归零，出局$/.test(seg)) { act.defeated = true; continue; }
    }
    act.viewerDamage = act.normalViewers + act.counterViewers;
    return act;
  }

  /* 逐次行动回放：补齐未在文本中出现的 before / after，并推算双方初始资源。 */
  function finalizeActions(out) {
    const pools = { A: { ...DEFAULT_POOLS }, B: { ...DEFAULT_POOLS } };
    const initial = {};
    const counts = {
      A: { crit: 0, block: 0, dodge: 0, counter: 0 },
      B: { crit: 0, block: 0, dodge: 0, counter: 0 }
    };
    const dealt = { A: { stress: 0, viewers: 0, total: 0 }, B: { stress: 0, viewers: 0, total: 0 } };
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
        if (act.dodged) counts[t].dodge += 1; else counts[t].block += 1;
      } else {
        if (act.after.stress == null) act.after.stress = Math.max(0, act.before.stress - act.stressDamage);
        if (act.after.viewers == null) act.after.viewers = Math.max(0, act.before.viewers - act.viewerDamage);
        act.after.stress = Math.max(0, act.after.stress);
        act.after.viewers = Math.max(0, act.after.viewers);
        if (act.crit) counts[act.actor].crit += 1;
        if (act.counter) counts[act.actor].counter += 1;
        dealt[act.actor].stress += act.stressDamage;
        dealt[act.actor].viewers += act.viewerDamage;
        dealt[act.actor].total += act.stressDamage + act.viewerDamage;
      }
      pools[t] = { stress: act.after.stress, viewers: act.after.viewers };
    }
    out.initial = initial;
    out.totals = { counts, dealt };
    return out;
  }

  function parseRoundLog(text) {
    const raw = String(text == null ? '' : text);
    const lines = raw.split(/\r?\n/);
    const out = {
      raw, seed: null, coef: null, aggr: { A: null, B: null },
      clash: {
        aStrategy: null, aAttr: null, aMult: 1, aValue: null,
        bStrategy: null, bAttr: null, bMult: 1, bValue: null,
        relation: '', outcome: '', advantage: null, tie: false
      },
      first: null, plannedActions: 0, orderRuns: [],
      actions: [], result: { winner: null, loser: null, text: '', lines: [], leftover: 0, over: false },
      initial: {}, totals: null
    };
    let section = '';
    for (const rawLine of lines) {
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
        if ((m = line.match(/^共 (\d+) 次行动(?::(.*)|：(.*))?$/))) {
          out.plannedActions = Number(m[1]);
          const rest = m[2] !== undefined ? m[2] : (m[3] || '');
          const runs = [];
          const re = /(我方|敌方)×(\d+)/g; let r;
          while ((r = re.exec(rest))) runs.push({ side: SIDE_OF[r[1]], n: Number(r[2]) });
          out.orderRuns = runs;
          continue;
        }
      }
      if (section === '逐次行动' || /^\[\d+\]/.test(line)) {
        const am = line.match(/^\[(\d+)\]\s*(我方|敌方)\s*→\s*(我方|敌方)(?:（(我方|敌方)行动值\s*([\d.]+)\s*→\s*([\d.]+)）)?：(.*)$/);
        if (am) { out.actions.push(parseAction(am)); continue; }
      }
      if (section === '回合结果') {
        out.result.lines.push(line);
        if ((m = line.match(/^(我方|敌方) 将 (我方|敌方) 同接打至 0/))) {
          out.result.winner = SIDE_OF[m[1]]; out.result.loser = SIDE_OF[m[2]]; out.result.over = true;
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
     二、把一次行动序列编排成 ≤ 32 个演出节拍，并分配 10 秒时长
     ═════════════════════════════════════════════════════════════════════════ */

  function sigOf(a) {
    if (a.defeated) return 100;
    if (a.crit && a.counter) return 40;
    if (a.crit) return 30;
    if (a.counter) return 25;
    if (a.blocked) return 12;
    if (a.dodged) return 10;
    return 15;
  }
  function actionWeight(a) {
    if (a.dodged) return 0.86;
    if (a.blocked) return 0.92;
    let w = 1;
    if (a.crit) w += 0.45;
    if (a.counter) w += 0.35;
    if (a.defeated) w += 2.1;
    return w;
  }
  function beatWeight(b) {
    if (b.count === 1) {
      if (b.flags.dodge) return 0.86;
      if (b.flags.block) return 0.92;
      let w = 1;
      if (b.flags.crit) w += 0.45;
      if (b.flags.counter) w += 0.35;
      if (b.flags.defeated) w += 2.1;
      return w;
    }
    let w = 1 + 0.16 * Math.log2(b.count);
    if (b.flags.crit) w += 0.35;
    if (b.flags.counter) w += 0.25;
    if (b.defeated) w += 2.0;
    return w;
  }

  function groupActions(actions) {
    const n = actions.length;
    if (n === 0) return [];
    if (n <= MAX_BEATS) return actions.map((a) => [a]);
    const runs = [];
    for (const a of actions) {
      if (runs.length && runs[runs.length - 1].actor === a.actor) runs[runs.length - 1].actions.push(a);
      else runs.push({ actor: a.actor, actions: [a] });
    }
    if (runs.length <= MAX_BEATS) {
      const W = actions.reduce((s, a) => s + actionWeight(a), 0);
      const quotas = runs.map((r) => r.actions.reduce((s, a) => s + actionWeight(a), 0) / W * MAX_BEATS);
      const pieces = quotas.map((q, i) => clamp(Math.floor(q), 1, runs[i].actions.length));
      let total = pieces.reduce((a, b) => a + b, 0);
      while (total < MAX_BEATS) {
        let best = -1, bestScore = -Infinity;
        for (let i = 0; i < runs.length; i++) {
          if (pieces[i] >= runs[i].actions.length) continue;
          const score = quotas[i] - pieces[i];
          if (score > bestScore) { bestScore = score; best = i; }
        }
        if (best < 0) break;
        pieces[best] += 1; total += 1;
      }
      while (total > MAX_BEATS) {
        let best = -1, bestScore = Infinity;
        for (let i = 0; i < runs.length; i++) {
          if (pieces[i] <= 1) continue;
          if (pieces[i] - quotas[i] < bestScore) { bestScore = pieces[i] - quotas[i]; best = i; }
        }
        if (best < 0) break;
        pieces[best] -= 1; total -= 1;
      }
      const groups = [];
      runs.forEach((r, i) => {
        const k = pieces[i], len = r.actions.length;
        const base = Math.floor(len / k), extra = len % k;
        let pos = 0;
        for (let j = 0; j < k; j++) {
          const size = base + (j < extra ? 1 : 0);
          groups.push(r.actions.slice(pos, pos + size));
          pos += size;
        }
      });
      return groups;
    }
    // 连续行动段数已经超过节拍上限：按权重均匀切分（可能一拍内双方都有行动）
    const weights = actions.map(actionWeight);
    const W = weights.reduce((a, b) => a + b, 0);
    const cuts = [];
    let cum = 0, k = 1;
    for (let i = 0; i < n - 1 && k < MAX_BEATS; i++) {
      cum += weights[i];
      while (k < MAX_BEATS && cum >= W * k / MAX_BEATS) { cuts.push(i + 1); k += 1; }
    }
    const uniq = Array.from(new Set(cuts)).filter((c) => c > 0 && c < n);
    const groups = [];
    let prev = 0;
    for (const c of uniq) { groups.push(actions.slice(prev, c)); prev = c; }
    groups.push(actions.slice(prev));
    return groups;
  }

  function makeBeat(actions, index) {
    let main = actions[0];
    for (const a of actions) if (sigOf(a) >= sigOf(main)) main = a;
    const flags = { crit: false, counter: false, dodge: false, block: false, defeated: false };
    const outcomes = {};
    const sum = { stress: 0, viewers: 0, counterViewers: 0, combo: 0, raw: 0 };
    for (const a of actions) {
      flags.crit = flags.crit || a.crit;
      flags.counter = flags.counter || a.counter;
      flags.dodge = flags.dodge || a.dodged;
      flags.block = flags.block || a.blocked;
      flags.defeated = flags.defeated || a.defeated;
      outcomes[a.outcome] = (outcomes[a.outcome] || 0) + 1;
      sum.stress += a.stressDamage;
      sum.viewers += a.normalViewers;
      sum.counterViewers += a.counterViewers;
      sum.combo += a.combo;
      sum.raw += a.raw;
    }
    const single = actions.length === 1;
    const beat = {
      index, actions, count: actions.length, mainAction: main,
      actor: main.actor, target: main.target,
      flags: single ? {
        crit: main.crit, counter: main.counter, dodge: main.dodged, block: main.blocked, defeated: main.defeated
      } : flags,
      outcomes, sums: sum, defeated: flags.defeated,
      stressDamage: sum.stress, normalViewers: sum.viewers, counterViewers: sum.counterViewers,
      viewerDamage: sum.viewers + sum.counterViewers, combo: sum.combo,
      indexStart: actions[0].index, indexEnd: actions[actions.length - 1].index,
      mixedActors: actions.some((a) => a.actor !== main.actor),
      choreo: 'hit', impacts: [], lastImpact: 0.4, weight: 1, events: []
    };
    beat.weight = beatWeight(beat);
    return beat;
  }

  function allocateDurations(beats, introBase, outroBase, total) {
    const n = beats.length;
    if (!n) {
      const intro = Math.round(total * 0.24), outro = Math.round(total * 0.34);
      return { intro, outro, durs: [] };
    }
    let intro = introBase, outro = outroBase;
    const budget = Math.max(0, total - intro - outro);
    const W = beats.reduce((s, b) => s + b.weight, 0);
    const maxD = Math.max(60, Math.min(MAX_BEAT_MS, budget * 0.6));
    const minD = Math.min(MIN_BEAT_MS, budget / n * 0.6);
    let durs = beats.map((b) => clamp(budget * b.weight / W, minD, maxD));
    let sum = durs.reduce((a, b) => a + b, 0);
    let rem = budget - sum;
    if (rem > 1) {
      const introCap = Math.min(total * 0.30, introBase + total * 0.10);
      const outroCap = Math.min(total * 0.40, outroBase + total * 0.18);
      const toIntro = Math.min(rem * 0.3, Math.max(0, introCap - intro));
      intro += toIntro; rem -= toIntro;
      const toOutro = Math.min(rem * 0.34, Math.max(0, outroCap - outro));
      outro += toOutro; rem -= toOutro;
      for (let pass = 0; pass < 6 && rem > 1; pass++) {
        const idx = [];
        for (let i = 0; i < n; i++) if (durs[i] < maxD - 0.5) idx.push(i);
        if (!idx.length) break;
        const ws = idx.reduce((s, i) => s + beats[i].weight, 0);
        let used = 0;
        for (const i of idx) {
          const add = Math.min(rem * beats[i].weight / ws, maxD - durs[i]);
          durs[i] += add; used += add;
        }
        if (used < 0.5) break;
        rem -= used;
      }
      if (rem > 0.5) { const add = Math.min(rem, Math.max(0, introCap - intro)); intro += add; rem -= add; }
      if (rem > 0.5) { outro += rem; rem = 0; }
    } else if (rem < -1) {
      const k = budget / sum;
      durs = durs.map((d) => d * k);
    }
    intro = Math.round(intro); outro = Math.round(outro);
    durs = durs.map((d) => Math.max(1, Math.round(d)));
    const residual = Math.round(total) - intro - outro - durs.reduce((a, b) => a + b, 0);
    if (residual !== 0) durs[n - 1] = Math.max(1, durs[n - 1] + residual);
    return { intro, outro, durs };
  }

  /* ───────────── 每拍的特效事件与 HUD 资源变化 ───────────── */

  function planBeat(beat, tl) {
    beat.choreo = beat.count === 1 ? (beat.flags.dodge ? 'dodge' : beat.flags.block ? 'block' : 'hit') : 'flurry';
    const dur = beat.duration;
    const push = (ev) => { tl.events.push(ev); beat.events.push(ev); return ev; };
    const at = (f) => beat.start + f * dur;
    const popup = (tFrac, durMs, x, y, text, color, size) => push({
      type: 'popup', at: at(tFrac), dur: durMs, x, y, text, color, size, seed: tl.events.length + 1
    });
    const banner = (tFrac, durMs, text, sub, color) => push({
      type: 'banner', at: at(tFrac), dur: durMs, text, sub, color
    });

    if (beat.count === 1) {
      const act = beat.mainAction;
      const actor = act.actor, target = act.target;
      const dirA = sideDir(actor), dirT = sideDir(target);
      const cx = STAGE.home[target] + dirT * STAGE.contactGap;
      const cy = STAGE.chestY;
      beat.attackerX = STAGE.home[target] - dirA * 152;
      if (beat.choreo === 'dodge') {
        beat.impactAt = 0.36; beat.impacts = [0.36]; beat.lastImpact = 0.36;
        push({ type: 'slash', at: at(0.34), dur: Math.min(260, Math.max(140, dur * 0.5)), x: cx, y: cy - 12, dir: dirA, color: '#bfe6ff' });
        push({ type: 'burst', at: at(0.36), dur: 340, x: STAGE.home[target] - dirT * 46, y: cy - 30, style: 'dodge', dir: dirA, seed: beat.index * 13 + 1 });
        popup(0.37, Math.min(950, Math.max(620, dur * 0.95)), STAGE.home[target] + dirT * 4, 318, '闪避', COLORS.dodge, 36);
        push({ type: 'shake', at: at(0.36), dur: 180, amp: 3 });
      } else if (beat.choreo === 'block') {
        beat.impactAt = 0.36; beat.impacts = [0.36]; beat.lastImpact = 0.36;
        push({ type: 'shield', at: at(0.32), dur: Math.min(620, Math.max(320, dur * 0.7)), x: STAGE.home[target] - dirT * 8, y: cy - 4, dir: -dirT, color: '#7fb8ff' });
        push({ type: 'burst', at: at(0.36), dur: 360, x: cx, y: cy, style: 'block', dir: dirA, seed: beat.index * 13 + 2 });
        popup(0.37, Math.min(950, Math.max(620, dur * 0.95)), STAGE.home[target] + dirT * 4, 328, '格挡', COLORS.block, 36);
        push({ type: 'shake', at: at(0.36), dur: 220, amp: 5 });
      } else {
        const crit = act.crit, ctr = act.counter;
        const t1 = (crit || ctr) ? 0.30 : 0.34;
        const t2 = ctr ? 0.52 : null;
        beat.impactAt = t1; beat.impacts = t2 ? [t1, t2] : [t1]; beat.lastImpact = t2 || t1;
        push({ type: 'burst', at: at(t1), dur: crit ? 560 : 380, x: cx, y: cy, style: crit ? 'crit' : 'hit', dir: dirA, seed: beat.index * 17 + 1 });
        if (act.stressDamage > 0) popup(t1 + 0.015, 900, cx - dirA * 14, cy - 58, `抗压 -${fmtNum(act.stressDamage)}`, '#f6fbff', 28);
        if (act.normalViewers > 0) popup(t1 + 0.06, 920, cx + dirA * 36, cy - 102, `同接 -${fmtNum(act.normalViewers)}`, '#ffd0dc', 25);
        if (act.stressDamage > 0 || act.normalViewers > 0 || act.counterViewers > 0) {
          push({
            type: 'pool', at: at(t1), side: target, stress: act.after.stress,
            viewers: Math.max(0, act.before.viewers - act.normalViewers)
          });
        }
        if (crit) {
          banner(t1 + 0.012, 720, ctr ? '会心 + 破招' : '会心一击', `伤害 ×1.5 · 连携 +${act.combo || 20}`, COLORS.crit);
          popup(t1 + 0.10, 780, beat.attackerX + dirA * 34, 306, `连携 +${act.combo || 20}`, COLORS.crit, 23);
          push({ type: 'flash', at: at(t1), dur: 170, color: '#fff7df', peak: 0.2 });
          push({ type: 'shake', at: at(t1), dur: 320, amp: 13 });
        } else if (!ctr) {
          push({ type: 'shake', at: at(t1), dur: 200, amp: 6 });
        }
        if (ctr) {
          push({ type: 'burst', at: at(t2), dur: 480, x: cx - dirA * 6, y: cy + 32, style: 'counter', dir: dirA, seed: beat.index * 17 + 2 });
          if (act.counterViewers > 0) popup(t2 + 0.02, 900, cx - dirA * 4, cy + 38, `破招追加 -${fmtNum(act.counterViewers)}`, COLORS.counter, 27);
          push({ type: 'pool', at: at(t2), side: target, stress: act.after.stress, viewers: act.after.viewers });
          if (!crit) banner(t2 + 0.005, 700, '破招追击', `追加 ${fmtNum(act.raw * 0.3)} 同接伤害`, COLORS.counter);
          push({ type: 'flash', at: at(t2), dur: 150, color: '#ffe2cf', peak: 0.14 });
          push({ type: 'shake', at: at(t2), dur: 300, amp: crit ? 16 : 11 });
        }
        if (act.defeated) {
          const tf = beat.lastImpact + 0.012;
          push({ type: 'flash', at: at(tf), dur: 260, color: '#ffffff', peak: 0.32 });
          push({ type: 'shake', at: at(tf), dur: 520, amp: 22 });
          banner(tf, 780, '同接归零', `${LABEL[target]}出局 · 战斗提前结束`, '#ff5d6c');
          push({ type: 'burst', at: at(tf), dur: 640, x: STAGE.home[target] - dirT * 30, y: cy - 20, style: 'ko', dir: dirA, seed: beat.index * 17 + 3 });
        }
      }
      return;
    }

    /* ── 连击拍：一拍内合并展示多次行动 ── */
    const m = Math.min(beat.count, 8);
    beat.strikes = [];
    const baseFrac = 0.10, spanFrac = 0.68;
    let bannerDone = false;
    for (let j = 0; j < m; j++) {
      const from = Math.floor(j * beat.count / m), to = Math.floor((j + 1) * beat.count / m);
      const acts = beat.actions.slice(from, to);
      const f = baseFrac + spanFrac * (j + 0.5) / m;
      let main = acts[0];
      for (const a of acts) if (sigOf(a) >= sigOf(main)) main = a;
      let stress = 0, nv = 0, cv = 0, crit = false, ctr = false, block = false, dodge = false, def = false;
      for (const a of acts) {
        stress += a.stressDamage; nv += a.normalViewers; cv += a.counterViewers;
        crit = crit || a.crit; ctr = ctr || a.counter; block = block || a.blocked; dodge = dodge || a.dodged; def = def || a.defeated;
      }
      const target = main.target, dirT = sideDir(target), dirA = sideDir(main.actor);
      const cx = STAGE.home[target] + dirT * STAGE.contactGap + (j % 2 ? -dirT * 6 : dirT * 4);
      const cy = STAGE.chestY + (j % 3 === 0 ? -8 : j % 3 === 1 ? 12 : 24);
      const style = dodge && nv + cv === 0 && !crit && !ctr ? 'dodge' : block && nv + cv === 0 && !crit && !ctr ? 'block' : (crit && ctr) ? 'crit' : crit ? 'crit' : ctr ? 'counter' : 'hit';
      beat.strikes.push({ f, style, crit, counter: ctr, dodged: dodge, blocked: block, defeated: def, actor: main.actor, target });
      if (style === 'dodge') {
        push({ type: 'burst', at: at(f), dur: 260, x: STAGE.home[target] - dirT * 40, y: cy - 26, style: 'dodge', dir: dirA, seed: beat.index * 31 + j * 7 + 1 });
        popup(f, 620, STAGE.home[target] + dirT * 2, 326, '闪避', COLORS.dodge, 24);
      } else if (style === 'block') {
        push({ type: 'shield', at: at(f) - 50, dur: 300, x: STAGE.home[target] - dirT * 8, y: STAGE.chestY - 4, dir: -dirT, color: '#7fb8ff' });
        push({ type: 'burst', at: at(f), dur: 260, x: cx, y: STAGE.chestY, style: 'block', dir: dirA, seed: beat.index * 31 + j * 7 + 2 });
      } else {
        push({ type: 'burst', at: at(f), dur: crit ? 460 : 300, x: cx, y: cy, style: crit && ctr ? 'crit' : style, dir: dirA, seed: beat.index * 31 + j * 7 + 3 });
        if (stress > 0) popup(f, 760, cx - dirA * 10, cy - 50, `抗压 -${fmtNum(stress)}`, '#f6fbff', 22);
        if (nv > 0) popup(f + 0.03, 780, cx + dirA * 30, cy - 88, `同接 -${fmtNum(nv)}`, '#ffd0dc', 20);
        if (cv > 0) popup(f + 0.03, 800, cx, cy + 36, `破招 -${fmtNum(cv)}`, COLORS.counter, 21);
        push({ type: 'shake', at: at(f), dur: 180, amp: crit ? 10 : 4 });
        if ((crit || ctr) && !bannerDone) {
          const c1 = acts.filter((a) => a.crit).length, c2 = acts.filter((a) => a.counter).length;
          banner(f, 700, `连击 ×${beat.count}`, [c1 ? `会心 ×${c1}` : '', c2 ? `破招 ×${c2}` : ''].filter(Boolean).join(' · ') || '连续命中', crit ? COLORS.crit : COLORS.counter);
          bannerDone = true;
        }
      }
      // 该桶内每次行动完成后的资源状态（末次生效）
      let k = 0;
      for (const a of acts) {
        k += 1;
        if (a.dodged || a.blocked) continue;
        push({
          type: 'pool', at: at(f) + k * 0.01, side: a.target,
          stress: a.after.stress, viewers: a.after.viewers
        });
      }
      if (def) {
        push({ type: 'flash', at: at(f), dur: 260, color: '#ffffff', peak: 0.3 });
        push({ type: 'shake', at: at(f), dur: 480, amp: 20 });
        push({ type: 'burst', at: at(f), dur: 600, x: STAGE.home[target] - dirT * 30, y: cy - 20, style: 'ko', dir: dirA, seed: beat.index * 31 + j * 7 + 4 });
        banner(f + 0.01, 760, '同接归零', `${LABEL[target]}出局 · 战斗提前结束`, '#ff5d6c');
      }
    }
    beat.lastImpact = beat.strikes.length ? beat.strikes[beat.strikes.length - 1].f : 0.7;
    beat.impacts = beat.strikes.map((s) => s.f);
  }

  function buildTimeline(parsed, options) {
    options = options || {};
    const total = Number(options.durationMs) > 0 ? Math.round(Number(options.durationMs)) : TOTAL_MS;
    const actions = (parsed && parsed.actions) || [];
    const beats = groupActions(actions).map((chunk, i) => makeBeat(chunk, i));
    const n = beats.length;
    const over = !!(parsed && parsed.result && parsed.result.over);
    const introBase = (n === 0 ? 0.24 : n <= 4 ? 0.20 : 0.15) * total;
    const outroBase = (n === 0 ? 0.34 : n <= 4 ? 0.16 : over ? 0.125 : 0.115) * total;
    const alloc = allocateDurations(beats, introBase, outroBase, total);
    const initial = { A: { ...DEFAULT_POOLS }, B: { ...DEFAULT_POOLS } };
    if (parsed && parsed.initial) {
      for (const s of ['A', 'B']) if (parsed.initial[s]) initial[s] = { ...parsed.initial[s] };
    }
    const tl = {
      duration: total, parsed: parsed || null, beats,
      intro: { start: 0, end: alloc.intro, duration: alloc.intro },
      outro: { start: 0, end: total, duration: 0 },
      events: [], poolEvents: [], initial,
      totalActions: actions.length, compressed: actions.length > MAX_BEATS,
      marks: []
    };
    let cursor = alloc.intro;
    beats.forEach((b, i) => {
      b.start = cursor; b.end = cursor + alloc.durs[i]; b.duration = b.end - b.start;
      cursor = b.end;
      planBeat(b, tl);
      b.caption = describeBeat(b);
      if (b.flags.defeated) tl.marks.push({ at: b.start, type: 'ko' });
      else if (b.flags.crit || b.flags.counter) tl.marks.push({ at: b.start, type: 'crit' });
    });
    tl.outro = { start: cursor, end: total, duration: total - cursor };
    tl.events.sort((a, b) => a.at - b.at);
    settleEventLifetimes(tl);
    tl.poolEvents = tl.events.filter((e) => e.type === 'pool').sort((a, b) => a.at - b.at);
    tl.intro.caption = describeIntro(parsed || {});
    tl.outro.caption = describeOutro(parsed || {});
    return tl;
  }

  /* 让特效文字的生命周期跟着节拍走：旧弹字不压新弹字、新横幅顶掉旧横幅、纯视觉特效不拖到下个节拍之后太久 */
  function settleEventLifetimes(tl) {
    const evs = tl.events;
    for (const ev of evs) {
      if (ev.type !== 'burst' && ev.type !== 'shield' && ev.type !== 'slash') continue;
      let beat = null;
      for (const b of tl.beats) { if (ev.at >= b.start && ev.at < b.end) { beat = b; break; } }
      if (beat) ev.dur = Math.min(ev.dur, Math.max(90, beat.end + 70 - ev.at));
    }
    const pops = evs.filter((e) => e.type === 'popup');
    // 弹字不跨拍拖延：最晚在本拍结束后 110ms 淡出
    for (const p of pops) {
      let beat = null;
      for (const b of tl.beats) { if (p.at >= b.start && p.at < b.end) { beat = b; break; } }
      if (beat) p.dur = Math.min(p.dur, Math.max(80, beat.end + 110 - p.at));
    }
    const bans = evs.filter((e) => e.type === 'banner');
    for (let i = 0; i < bans.length - 1; i++) {
      const cur = bans[i], nxt = bans[i + 1];
      cur.dur = Math.min(cur.dur, Math.max(50, nxt.at - cur.at + 16));
    }
  }

  /* ───────────── 文案 ───────────── */
  function outcomeBreakdown(beat) {
    const o = beat.outcomes || {};
    const parts = [];
    if (o['普通']) parts.push(`普通 ×${o['普通']}`);
    if (o['会心']) parts.push(`会心 ×${o['会心']}`);
    if (o['破招']) parts.push(`破招 ×${o['破招']}`);
    if (o['会心+破招']) parts.push(`会心+破招 ×${o['会心+破招']}`);
    if (o['闪避']) parts.push(`闪避 ×${o['闪避']}`);
    if (o['格挡']) parts.push(`格挡 ×${o['格挡']}`);
    return parts.join(' · ');
  }
  function describeBeat(beat) {
    const a = beat.mainAction;
    if (beat.count === 1) {
      const who = `${LABEL[a.actor]} → ${LABEL[a.target]}`;
      if (a.dodged) return { key: 'b' + beat.index, index: `#${pad2(a.index)}`, text: `${who} · 闪避！本次伤害完全无效` };
      if (a.blocked) return { key: 'b' + beat.index, index: `#${pad2(a.index)}`, text: `${who} · 格挡！本次伤害完全无效` };
      const bits = [];
      if (a.stressDamage > 0) bits.push(`抗压 -${fmtNum(a.stressDamage)}`);
      if (a.normalViewers > 0) bits.push(`同接 -${fmtNum(a.normalViewers)}`);
      if (a.crit) bits.push(`会心 ×1.5 · 连携 +${a.combo}`);
      if (a.counter && a.counterViewers > 0) bits.push(`破招追加 -${fmtNum(a.counterViewers)}`);
      if (a.defeated) bits.push(`${LABEL[a.target]}同接归零出局`);
      return { key: 'b' + beat.index, index: `#${pad2(a.index)}`, text: `${who} · ${a.outcome}！${bits.join(' · ')}` };
    }
    const who = beat.mixedActors ? '双方交锋' : `${LABEL[beat.actor]} 连击`;
    const bits = [outcomeBreakdown(beat)];
    if (beat.stressDamage > 0) bits.push(`抗压 -${fmtNum(beat.stressDamage)}`);
    if (beat.viewerDamage > 0) bits.push(`同接 -${fmtNum(beat.viewerDamage)}`);
    if (beat.combo > 0) bits.push(`连携 +${beat.combo}`);
    if (beat.defeated) bits.push('同接归零出局');
    return { key: 'b' + beat.index, index: `#${pad2(beat.indexStart)}–${pad2(beat.indexEnd)}`, text: `${who} ×${beat.count}：${bits.join(' · ')}` };
  }
  function describeIntro(parsed) {
    const c = parsed.clash || {};
    const bits = [];
    if (c.aStrategy && c.bStrategy) {
      bits.push(`拼点：${LABEL.A} ${c.aStrategy} ${fmtNum(c.aAttr)}${c.aMult > 1 ? `×${fmtNum(c.aMult)}` : ''} = ${fmtNum(c.aValue)} ｜ ${LABEL.B} ${c.bStrategy} ${fmtNum(c.bAttr)}${c.bMult > 1 ? `×${fmtNum(c.bMult)}` : ''} = ${fmtNum(c.bValue)}`);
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

  /* ═════════════════════════════════════════════════════════════════════════
     三、骨架姿态库 + 每帧场景（纯函数：sceneAt(timeline, ms) → 可直接绘制）
     ═════════════════════════════════════════════════════════════════════════ */

  const RIG = Object.freeze({ torso: 70, headR: 27, neckToHead: 25, upperArm: 42, foreArm: 40, thigh: 56, shin: 58 });
  const RAD = Math.PI / 180;
  /* 角度约定：一律以「竖直向下 = 0°，朝面朝方向（前）= 正」。
     rot 躯干前倾；hd 头部相对躯干；shF/shB 前/后臂相对躯干抬起；elbF/elbB 肘/前臂向前弯；
     hipF/hipB 前/后腿相对躯干向前/后抬；kneeF/kneeB 膝/小腿向后弯。 */
  const POSES = {
    idle:      { rot: 5,  hd: 0,   shF: 16,  elbF: 24, shB: 10, elbB: 18, hipF: 16, kneeF: 14, hipB: 18, kneeB: 20 },
    ready:     { rot: 9,  hd: 2,   shF: 58,  elbF: 78, shB: 26, elbB: 66, hipF: 30, kneeF: 32, hipB: 34, kneeB: 38 },
    windup:    { rot: -12, hd: -4, shF: 24,  elbF: 44, shB: 50, elbB: 24, hipF: 28, kneeF: 28, hipB: 30, kneeB: 34 },
    lunge:     { rot: 26, hd: 8,   shF: 98,  elbF: 6,  shB: 60, elbB: 20, hipF: 50, kneeF: 72, hipB: 56, kneeB: 14 },
    follow:    { rot: 33, hd: 11,  shF: 104, elbF: 4,  shB: 55, elbB: 24, hipF: 54, kneeF: 74, hipB: 60, kneeB: 12 },
    guard:     { rot: -4, hd: 4,   shF: 72,  elbF: 96, shB: 46, elbB: 98, hipF: 26, kneeF: 44, hipB: 30, kneeB: 46 },
    brace:     { rot: 14, hd: 6,   shF: 70,  elbF: 100, shB: 50, elbB: 100, hipF: 40, kneeF: 56, hipB: 44, kneeB: 58 },
    leap:      { rot: -14, hd: -6, shF: 70,  elbF: 40, shB: 64, elbB: 46, hipF: 46, kneeF: 76, hipB: 42, kneeB: 60 },
    flinch:    { rot: -20, hd: -22, shF: 62, elbF: 52, shB: 46, elbB: 40, hipF: 34, kneeF: 36, hipB: 40, kneeB: 34 },
    flinchHeavy: { rot: -34, hd: -30, shF: 74, elbF: 46, shB: 58, elbB: 30, hipF: 40, kneeF: 46, hipB: 46, kneeB: 30 },
    victory:   { rot: -4, hd: -8,  shF: 158, elbF: 10, shB: 18, elbB: 34, hipF: 14, kneeF: 10, hipB: 14, kneeB: 12 },
    koFly:     { rot: -44, hd: -16, shF: 86, elbF: 30, shB: 66, elbB: 24, hipF: 56, kneeF: 44, hipB: 30, kneeB: 30 },
    collapse:  { rot: -80, hd: -6,  shF: 70, elbF: 20, shB: 24, elbB: 34, hipF: 160, kneeF: 16, hipB: 148, kneeB: 36 }
  };
  const POSE_KEYS = ['rot', 'hd', 'shF', 'elbF', 'shB', 'elbB', 'hipF', 'kneeF', 'hipB', 'kneeB'];

  function lerpPose(a, b, k) {
    const out = {};
    for (const key of POSE_KEYS) out[key] = (a[key] || 0) + ((b[key] || 0) - (a[key] || 0)) * k;
    return out;
  }
  function bump(u, a, b, c, d) {
    if (u <= a || u >= d) return 0;
    if (u < b) return easeOutQuad((u - a) / (b - a));
    if (u <= c) return 1;
    return 1 - easeInOutCubic((u - c) / (d - c));
  }
  function dirVec(theta) { const r = theta * RAD; return { x: Math.sin(r), y: Math.cos(r) }; }

  /* 正运动学：返回世界坐标关节（y 向下）。pose 已含相对角度，hip 为髋部世界坐标。 */
  function computeFK(pose, side, hipX, hipY) {
    const dir = sideDir(side);
    const rot = pose.rot || 0;
    const P = (fx, fy) => [hipX + dir * fx, hipY + fy];
    const neckV = { x: RIG.torso * Math.sin(rot * RAD), y: -RIG.torso * Math.cos(rot * RAD) };
    const neck = P(neckV.x, neckV.y);
    const shV = { x: neckV.x * 0.88, y: neckV.y * 0.88 };
    const shoulderV = { x: shV.x + 3 * Math.sin(rot * RAD), y: shV.y + 3 * Math.cos(rot * RAD) };
    const shoulder = P(shoulderV.x, shoulderV.y);
    const hd = rot + (pose.hd || 0);
    const headD = dirVec(hd);
    const headC = P(neckV.x + RIG.neckToHead * headD.x, neckV.y + RIG.neckToHead * headD.y);
    const arm = (shAng, elb) => {
      const u = dirVec(rot + shAng);
      const elbowV = { x: shoulderV.x + RIG.upperArm * u.x, y: shoulderV.y + RIG.upperArm * u.y };
      const f = dirVec(rot + shAng + elb);
      const handV = { x: elbowV.x + RIG.foreArm * f.x, y: elbowV.y + RIG.foreArm * f.y };
      return { elbow: P(elbowV.x, elbowV.y), hand: P(handV.x, handV.y), elbowV, handV };
    };
    const leg = (hipAng, knee) => {
      const t = dirVec(rot + hipAng);
      const kneeV = { x: RIG.thigh * t.x, y: RIG.thigh * t.y };
      const s = dirVec(rot + hipAng - knee);
      const footV = { x: kneeV.x + RIG.shin * s.x, y: kneeV.y + RIG.shin * s.y };
      return { knee: P(kneeV.x, kneeV.y), foot: P(footV.x, footV.y), kneeV, footV, drop: footV.y };
    };
    const aF = arm(pose.shF || 0, pose.elbF || 0);
    const aB = arm(-(pose.shB || 0), -Math.abs(pose.elbB || 0));
    const lF = leg(pose.hipF || 0, pose.kneeF || 0);
    const lB = leg(-(pose.hipB || 0), pose.kneeB || 0);
    return {
      side, dir, hip: [hipX, hipY], neck, shoulder, head: headC, headR: RIG.headR,
      elbowF: aF.elbow, handF: aF.hand, elbowB: aB.elbow, handB: aB.hand,
      kneeF: lF.knee, footF: lF.foot, kneeB: lB.knee, footB: lB.foot
    };
  }
  /* 站立时让伸得最远的那条腿落地：返回髋部离地高度 */
  function standingHipH(pose) {
    const rot = pose.rot || 0;
    const drop = (hipAng, knee) => RIG.thigh * Math.cos((rot + hipAng) * RAD) + RIG.shin * Math.cos((rot + hipAng - Math.abs(knee)) * RAD);
    return clamp(Math.max(drop(pose.hipF || 0, pose.kneeF || 0), drop(-(pose.hipB || 0), pose.kneeB || 0)), 12, 128);
  }

  function sideHome(side) { return STAGE.home[side]; }
  function initialFighter(side, x, pose) {
    const hipH = standingHipH(pose);
    return { side, dir: sideDir(side), x, hipH, pose, fk: computeFK(pose, side, x, STAGE.ground - hipH), mode: 'idle', grounded: true, alpha: 1 };
  }
  function placeFighter(side, x, pose, grounded) {
    const hipH = grounded === false ? 0 : standingHipH(pose);
    return { side, dir: sideDir(side), x, hipH, pose, fk: computeFK(pose, side, x, STAGE.ground - hipH), mode: 'idle', grounded: grounded !== false, alpha: 1 };
  }
  /* KO：hipX 为倒地后的髋部锚点，按姿态离地 */
  function makeKoFighter(side, x, pose) {
    const f = placeFighter(side, x, pose, false);
    const fk = computeFK(pose, side, x, 0);
    // 取头部底缘、脚底、髋、手的最低点贴地（保留 6px 厚度）
    const ys = [fk.head[1] + RIG.headR, fk.hip[1] + 8, fk.footF[1] + 4, fk.footB[1] + 4, fk.handF[1] + 4, fk.handB[1] + 4, fk.neck[1] + 10];
    const lowest = Math.max.apply(null, ys);
    const hipY = STAGE.ground - lowest;
    f.hipH = -lowest;
    f.fk = computeFK(pose, side, x, hipY);
    f.grounded = false;
    return f;
  }
  function koHipX(side) { return STAGE.home[side] - sideDir(side) * STAGE.koBack * 0.92; }

  function idlePose(side, t) {
    const ph = (side === 'A' ? 0 : 1.7) + t * 0.0042;
    const p = { ...POSES.idle };
    p.rot += Math.sin(ph) * 1.2;
    p.shF += Math.sin(ph + 1) * 4;
    p.elbF += Math.sin(ph + 2) * 5;
    p.shB += Math.sin(ph + 0.4) * 3;
    p.hd += Math.sin(ph + 0.6) * 2.5;
    p.kneeF += Math.sin(ph * 0.5) * 3;
    p.kneeB += Math.sin(ph * 0.5) * 3;
    return p;
  }
  function readyPose(side, t) {
    const ph = (side === 'A' ? 0.4 : 2.1) + t * 0.006;
    const p = { ...POSES.ready };
    p.rot += Math.sin(ph) * 1.6;
    p.shF += Math.sin(ph + 1.2) * 5;
    p.elbF += Math.sin(ph + 0.4) * 6;
    p.kneeF += Math.sin(ph * 0.7) * 4;
    p.hd += Math.sin(ph + 2) * 2;
    return p;
  }
  function victoryPose(side, t) {
    const ph = t * 0.009 + (side === 'A' ? 0 : 1.3);
    const p = { ...POSES.victory };
    p.shF += Math.sin(ph) * 7;
    p.elbF += Math.sin(ph + 0.6) * 8;
    p.rot += Math.sin(ph * 0.5) * 3;
    p.hd += Math.sin(ph * 0.5 + 1) * 4;
    p.kneeF += Math.abs(Math.sin(ph * 0.5)) * 6;
    return p;
  }

  /* 计算某个普通/连击拍在某局部进度 u 时，某一方的姿态与位移 */
  function beatPoseFor(beat, u, side, t) {
    const dirS = sideDir(side);
    const baseX = sideHome(side);
    const res = { pose: idlePose(side, t), x: baseX, mode: 'idle', grounded: true, ko: 'none' };
    if (beat.count !== 1) {
      // 连击拍：按每次命中脉冲叠加
      let actorPulse = 0, hitPulse = 0, dodgePulse = 0, blockPulse = 0, dxActor = 0, dxTarget = 0;
      for (const st of beat.strikes || []) {
        const f = st.f;
        if (st.style === 'dodge') {
          if (st.actor === side) {
            const p = bump(u, f - 0.07, f, f + 0.05, f + 0.16);
            if (p > actorPulse) { actorPulse = p; dxActor = (STAGE.home[st.target] - sideDir(st.actor) * 152) - baseX; }
          } else if (st.target === side) {
            const p = bump(u, f - 0.03, f, f + 0.06, f + 0.18);
            if (p > dodgePulse) dodgePulse = p;
          }
        } else if (st.style === 'block') {
          if (st.actor === side) {
            const p = bump(u, f - 0.07, f, f + 0.04, f + 0.14);
            if (p > actorPulse) { actorPulse = p; dxActor = (STAGE.home[st.target] - sideDir(st.actor) * 176) - baseX; }
          } else if (st.target === side) {
            const p = bump(u, f - 0.02, f + 0.01, f + 0.06, f + 0.16);
            if (p > blockPulse) blockPulse = p;
          }
        } else {
          if (st.actor === side) {
            const p = bump(u, f - 0.075, f, f + 0.035, f + 0.13);
            if (p > actorPulse) { actorPulse = p; dxActor = (STAGE.home[st.target] - sideDir(st.actor) * 152) - baseX; }
          } else if (st.target === side) {
            const p = bump(u, f - 0.005, f + 0.02, f + 0.055, f + 0.15);
            if (p > hitPulse) hitPulse = p;
            dxTarget -= dirS * 26 * bump(u, f - 0.005, f + 0.03, f + 0.06, f + 0.18);
          }
        }
      }
      let pose = idlePose(side, t);
      if (actorPulse > 0) {
        const wind = 1 - clamp01(actorPulse * 1.4);
        const p = wind > 0.05 ? lerpPose(POSES.windup, POSES.lunge, actorPulse) : lerpPose(POSES.windup, POSES.lunge, actorPulse);
        pose = lerpPose(pose, p, clamp01(actorPulse * 1.25));
        res.x = baseX + dxActor * easeOutQuad(actorPulse);
        res.mode = 'attack';
      }
      if (hitPulse > 0) {
        pose = lerpPose(pose, POSES.flinch, clamp01(hitPulse));
        res.x += dxTarget; res.mode = 'flinch';
      }
      if (dodgePulse > 0) {
        pose = lerpPose(pose, POSES.leap, clamp01(dodgePulse));
        res.x -= dirS * 88 * easeOutQuad(dodgePulse); res.mode = 'dodge';
      }
      if (blockPulse > 0) {
        pose = lerpPose(pose, POSES.guard, clamp01(blockPulse));
        res.x -= dirS * 12 * blockPulse; res.mode = 'block';
      }
      if (beat.defeated && beat.lastImpact != null) {
        // 连击末尾出局：最后一段打击之后进入击退
        const st = beat.strikes && beat.strikes[beat.strikes.length - 1];
        if (st && st.defeated && st.target === side) {
          const tf = st.f;
          if (u >= tf) {
            const k = easeOutCubic((u - tf) / 0.07);
            res.ko = 'fly';
            res.koK = k;
            res.pose = lerpPose(POSES.flinchHeavy, POSES.koFly, Math.min(1, k * 1.2));
            res.x = lerp(baseX - dirS * 26, koHipX(side), easeOutQuad((u - tf) / 0.09));
            res.mode = 'ko';
          }
        }
      }
      res.pose = pose;
      return res;
    }
    /* ── 单次行动 ── */
    const a = beat.mainAction;
    const crit = a.crit, ctr = a.counter;
    const heavy = crit || ctr;
    const t1 = heavy ? 0.30 : 0.34;
    const t2 = ctr ? 0.52 : null;
    const actor = a.actor, target = a.target;
    const isDodge = beat.choreo === 'dodge', isBlock = beat.choreo === 'block';
    if (isDodge || isBlock) {
      if (side === actor) {
        const dash = bump(u, 0.12, 0.32, 0.38, 0.80);
        const reach = STAGE.home[target] - sideDir(actor) * 176;
        const windK = bump(u, 0.0, 0.09, 0.11, 0.13);
        res.x = baseX + (reach - baseX) * easeOutQuad(dash);
        let p = lerpPose(idlePose(side, t), lerpPose(POSES.windup, POSES.lunge, dash), Math.min(1, dash * 1.6));
        if (dash < 0.02) p = lerpPose(idlePose(side, t), POSES.windup, windK);
        res.pose = p; res.mode = 'attack';
      } else if (isDodge) {
        const leapK = bump(u, 0.26, 0.40, 0.50, 0.80);
        res.x = baseX - dirS * 92 * easeOutQuad(leapK);
        res.pose = lerpPose(idlePose(side, t), POSES.leap, clamp01(leapK * 1.4));
        res.mode = 'dodge';
      } else {
        const brK = bump(u, 0.22, 0.34, 0.40, 0.82);
        const recoil = bump(u, 0.35, 0.38, 0.46, 0.70);
        res.x = baseX - dirS * (11 * brK + 17 * recoil);
        res.pose = lerpPose(idlePose(side, t), POSES.brace, clamp01(brK * 1.3));
        res.mode = 'block';
      }
      return res;
    }
    if (side === actor) {
      const last = t2 != null ? t2 : t1;
      const retStart = a.defeated ? 2 : last + 0.12;
      const retEnd = a.defeated ? 2.2 : last + 0.34;
      const targetX = STAGE.home[target] - dirS * 152;
      const windK = bump(u, 0, 0.09, 0.10, 0.14);
      const dash = bump(u, 0.11, t1 - 0.045, 0.995, 1.0);
      const ret = (u > retStart && u < retEnd) ? easeInOutCubic((u - retStart) / (retEnd - retStart)) : (u >= retEnd ? 1 : 0);
      let x, p;
      if (u < 0.11) { x = baseX; p = lerpPose(idlePose(side, t), POSES.windup, windK); }
      else if (u < retStart) { x = lerp(baseX, targetX, easeOutCubic(Math.min(1, dash))); p = lerpPose(POSES.windup, POSES.follow, clamp01(easeOutCubic(Math.min(1, dash)) * 1.15)); if (u > (t2 || t1) + 0.03) p = lerpPose(p, POSES.follow, 0.25 * Math.sin((u - (t2 || t1)) * 26)); }
      else if (u < retEnd) { x = lerp(targetX, baseX, ret); p = lerpPose(POSES.follow, idlePose(side, t), ret); }
      else { x = baseX; p = idlePose(side, t); }
      res.x = x; res.pose = p; res.mode = 'attack';
    } else {
      // 受击方
      if (a.defeated) {
        const tk = t2 != null ? t2 : t1;
        if (u < tk - 0.02) { res.pose = idlePose(side, t); res.x = baseX; }
        else if (u < tk + 0.17) {
          const k = easeOutCubic((u - (tk - 0.02)) / 0.19);
          res.x = baseX - dirS * lerp(0, 34, k);
          res.pose = lerpPose(idlePose(side, t), POSES.flinchHeavy, clamp01(k * 1.4));
          res.mode = 'flinch';
        } else {
          const flyK = easeOutQuad(clamp01((u - (tk + 0.17)) / 0.21));
          const fallK = easeOutCubic(clamp01((u - (tk + 0.33)) / 0.30));
          const xFly = lerp(baseX - dirS * 34, koHipX(side), flyK);
          res.x = xFly;
          res.pose = fallK < 0.001 && flyK < 0.02 ? POSES.flinchHeavy : lerpPose(POSES.flinchHeavy, POSES.koFly, flyK);
          if (u > tk + 0.30) {
            res.ko = 'fall';
            res.koK = fallK;
            res.pose = lerpPose(POSES.koFly, POSES.collapse, fallK);
          }
          res.mode = 'ko';
        }
      } else {
        const r1 = bump(u, t1 - 0.006, t1 + 0.035, t1 + 0.085, t1 + 0.26);
        const r2 = t2 != null ? bump(u, t2 - 0.006, t2 + 0.04, t2 + 0.10, t2 + 0.30) : 0;
        const strength = clamp01(Math.max(r1 * (crit ? 1 : 0.85), r2));
        let pp = idlePose(side, t);
        if (strength > 0) pp = lerpPose(pp, crit ? POSES.flinchHeavy : POSES.flinch, strength);
        res.pose = pp;
        res.x = baseX - dirS * (26 * bump(u, t1, t1 + 0.04, t1 + 0.10, t1 + 0.30) + (t2 != null ? 24 * bump(u, t2, t2 + 0.04, t2 + 0.10, t2 + 0.32) : 0));
        res.mode = strength > 0.05 ? 'flinch' : 'idle';
      }
    }
    return res;
  }

  /* 每个节拍结束后冻结的 KO 状态（作为后续节拍/终场的初态） */
  function frozenKo(side, t, fallDone) {
    const pose = fallDone ? POSES.collapse : POSES.koFly;
    return pose;
  }

  function sceneAt(tl, t) {
    t = clamp(t, 0, tl.duration);
    const scene = { t, phase: 'intro', beatIndex: -1, beat: null, u: 0, fighters: {}, shakeX: 0, shakeY: 0, caption: null };
    const beats = tl.beats;
    let koAt = { A: null, B: null };
    for (const b of beats) if (b.flags.defeated && koAt[b.target] == null) koAt[b.target] = b;
    const koBefore = (side, time) => koAt[side] && time >= koAt[side].end;

    let curBeat = null, u = 0;
    if (t < tl.intro.end) scene.phase = 'intro';
    else if (t >= tl.outro.start) scene.phase = 'outro';
    else {
      scene.phase = 'beats';
      for (let i = 0; i < beats.length; i++) {
        if (t < beats[i].end || i === beats.length - 1) { curBeat = beats[i]; scene.beatIndex = i; break; }
      }
      scene.beat = curBeat;
      u = curBeat.duration > 0 ? (t - curBeat.start) / curBeat.duration : 1;
      scene.u = u;
    }

    for (const side of ['A', 'B']) {
      const dirS = sideDir(side), home = STAGE.home[side];
      let f;
      if (scene.phase === 'intro') {
        const walkDur = tl.intro.duration * 0.52, walkK = clamp01(t / walkDur);
        const startX = side === 'A' ? -84 : STAGE.W + 84;
        const walking = walkK < 1;
        const x = lerp(startX, home, easeOutQuad(walkK));
        const settle = easeInOutCubic(clamp01((t / tl.intro.duration - 0.55) / 0.25));
        let pose = idlePose(side, t);
        if (walking) {
          const ph = t * 0.022 + (side === 'A' ? 0 : Math.PI);
          pose = { rot: 10 + Math.sin(ph * 2) * 1.5, hd: 2, shF: 24 + Math.sin(ph) * 30, elbF: 46 + Math.sin(ph) * 14, shB: 24 - Math.sin(ph) * 30, elbB: 46 - Math.sin(ph) * 14, hipF: 28 + Math.sin(ph) * 26, kneeF: 34 + Math.max(0, Math.cos(ph)) * 18, hipB: 28 - Math.sin(ph) * 26, kneeB: 34 + Math.max(0, -Math.cos(ph)) * 18 };
        } else {
          pose = lerpPose(idlePose(side, t), readyPose(side, t), settle);
        }
        f = placeFighter(side, x, pose, true);
        f.mode = settle > 0.5 && !walking ? 'ready' : 'idle';
      } else if (scene.phase === 'outro') {
        // 回溯：是否已有 KO
        let prior = null;
        if (koAt[side]) prior = koAt[side];
        if (prior) {
          const since = t - prior.end;
          const x = koHipX(side);
          f = makeKoFighter(side, x, POSES.collapse);
          f.mode = 'ko';
          // 落地后的一次轻微弹跳
          const bounce = Math.max(0, Math.sin(Math.min(1, since / 260) * Math.PI)) * (since < 260 ? 1 : 0);
          if (bounce > 0) { f.hipH -= bounce * 5; f.fk = computeFK(POSES.collapse, side, x, STAGE.ground + f.hipH); }
        } else if (tl.parsed && tl.parsed.result && tl.parsed.result.over && tl.parsed.result.winner === side) {
          const toX = home + dirS * 34;
          const moveK = easeInOutCubic(clamp01((t - tl.outro.start) / Math.min(420, Math.max(160, tl.outro.duration * 0.4))));
          const lastBeat = beats.length ? beats[beats.length - 1] : null;
          const fromX = lastBeat && lastBeat.defeated && lastBeat.actor === side
            ? STAGE.home[lastBeat.target] - dirS * 152 : home + dirS * 20;
          const x = lerp(fromX, toX, moveK);
          const p = lerpPose(POSES.lunge, victoryPose(side, t), moveK);
          f = placeFighter(side, x, p, true);
          f.mode = 'victory';
        } else {
          // 无胜者：回到待机（若刚结束战斗拍可能还在收招位，直接待机）
          f = placeFighter(side, home, idlePose(side, t), true);
          f.mode = 'idle';
        }
      } else {
        // 节拍阶段：先看此前是否已 KO
        const priorBeat = koAt[side] && t >= koAt[side].end;
        if (priorBeat) {
          const x = koHipX(side);
          f = makeKoFighter(side, x, POSES.collapse);
          f.mode = 'ko';
        } else {
          const r = beatPoseFor(curBeat, u, side, t);
          if (r.ko === 'fly') {
            const flyK = clamp01(r.koK || 0);
            f = makeKoFighter(side, r.x, POSES.koFly);
            f.mode = 'ko';
            void flyK;
          } else if (r.ko === 'fall') {
            f = makeKoFighter(side, r.x, r.pose);
            f.mode = 'ko';
          } else if (r.grounded === false) {
            f = placeFighter(side, r.x, r.pose, false);
            f.mode = r.mode;
          } else {
            f = placeFighter(side, r.x, r.pose, true);
            f.mode = r.mode;
          }
        }
      }
      f.name = LABEL[side];
      f.color = COLORS[side];
      scene.fighters[side] = f;
    }

    // 屏幕震动
    for (const ev of tl.events) {
      if (ev.type !== 'shake') continue;
      if (t < ev.at || t > ev.at + ev.dur) continue;
      const k = 1 - (t - ev.at) / ev.dur;
      const amp = ev.amp * k * k;
      scene.shakeX += Math.sin(t * 0.13 + ev.at) * amp;
      scene.shakeY += Math.cos(t * 0.17 + ev.at * 1.7) * amp * 0.8;
    }
    return scene;
  }

  /* 进度条标记 / 字幕 */
  function captionAt(tl, t) {
    if (t < tl.intro.start || t >= tl.outro.start && tl.beats.length === 0) {
      if (t < tl.intro.end || tl.beats.length === 0) return tl.intro.caption;
    }
    if (t < tl.intro.end) return tl.intro.caption;
    if (t >= tl.outro.start) return tl.outro.caption;
    for (const b of tl.beats) if (t >= b.start && t < b.end) return b.caption;
    return tl.outro.caption;
  }

  /* 资源快照（HUD 用）：返回 t 时刻的显示值（含 180ms 平滑）与延迟条数值 */
  function resourcesAt(tl, t) {
    const apply = (time) => {
      const s = { A: { ...tl.initial.A }, B: { ...tl.initial.B } };
      for (const ev of tl.poolEvents) { if (ev.at <= time) { s[ev.side].stress = ev.stress; s[ev.side].viewers = ev.viewers; } else break; }
      return s;
    };
    const lagTime = t - 240;
    const lag = apply(lagTime);
    // 平滑：找到最近的 pool 事件，用它之前的值向它之后插值
    const smooth = {};
    for (const side of ['A', 'B']) {
      let prev = { ...tl.initial[side] }, cur = prev, at = -1e9;
      for (const ev of tl.poolEvents) {
        if (ev.side !== side) continue;
        if (ev.at <= t) { prev = cur; cur = { stress: ev.stress, viewers: ev.viewers }; at = ev.at; }
        else break;
      }
      const k = easeOutCubic(clamp01((t - at) / 180));
      smooth[side] = { stress: lerp(prev.stress, cur.stress, k), viewers: lerp(prev.viewers, cur.viewers, k) };
    }
    return { now: smooth, lag };
  }

  /* __PART2_END__ */
  /* ═════════════════════════════════════════════════════════════════════════
     四、Canvas 绘制
     ═════════════════════════════════════════════════════════════════════════ */

  const FONT_UI = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
  const FONT_NUM = '"SF Mono",ui-monospace,Menlo,Consolas,monospace';
  const BURST_STYLE = {
    hit:     { ring: [18, 76],   sparks: 10, speed: [110, 280], size: [1.6, 3.2], cols: ['#ffffff', '#ffe9c8', '#ffd7a1'], grav: 260, life: 0.4 },
    crit:    { ring: [26, 150],  sparks: 26, speed: [180, 580], size: [1.8, 4.4], cols: ['#ffd166', '#fff2c2', '#ff9d5c', '#ffffff'], grav: 160, life: 0.46 },
    counter: { ring: [22, 110],  sparks: 18, speed: [150, 420], size: [1.6, 3.6], cols: ['#ff8a4c', '#ffd0a6', '#ffffff'], grav: 220, life: 0.4 },
    dodge:   { ring: [20, 78],   sparks: 9,  speed: [70, 160],  size: [1.4, 2.6], cols: ['#5fe3ff', '#c9f6ff'], grav: 0, life: 0.36 },
    block:   { ring: [34, 104],  sparks: 10, speed: [100, 260], size: [1.5, 3.0], cols: ['#7fb8ff', '#d6e9ff', '#ffffff'], grav: 200, life: 0.36 },
    ko:      { ring: [30, 240],  sparks: 44, speed: [200, 740], size: [2.0, 4.8], cols: ['#ff5d6c', '#ffb3ba', '#ffd166', '#ffffff'], grav: 560, life: 0.6 }
  };
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function ensureSparks(ev, count) {
    if (ev._sparks) return ev._sparks;
    const rnd = mulberry32((ev.seed || 1) * 7919 + 13);
    const arr = [];
    for (let i = 0; i < count; i++) arr.push({ ang: rnd() * Math.PI * 2, sp: rnd(), size: rnd(), rot: rnd() * 6.28 });
    ev._sparks = arr;
    return arr;
  }
  function radial(ctx, x, y, r, c0) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c0); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function hexPath(ctx, x, y, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = rot + i * Math.PI / 3;
      const px = x + Math.sin(a) * r * 0.74, py = y + Math.cos(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawBackground(ctx, t, scene) {
    const W = STAGE.W, H = STAGE.H, G = STAGE.ground;
    let g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#05080f'); g.addColorStop(0.55, '#0a1120'); g.addColorStop(1, '#060a11');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    radial(ctx, 640, 330, 560, 'rgba(88,199,255,0.10)');
    radial(ctx, 380, 470, 380, 'rgba(200,255,90,0.10)');
    radial(ctx, 900, 470, 380, 'rgba(255,92,159,0.11)');
    // 远景网格
    ctx.save();
    ctx.strokeStyle = 'rgba(120,170,255,0.055)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 80) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, G); }
    for (let y = 0; y <= G; y += 80) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
    ctx.restore();
    // 城市剪影
    ctx.save();
    const sky = [40, 90, 36, 120, 60, 44, 96, 70, 52, 112, 64, 80, 48, 104, 58, 86, 46, 74, 56];
    let bx = -10;
    for (let i = 0; i < sky.length; i++) {
      const bw = 46 + (i * 37) % 40, bh = sky[i] + ((i * 53) % 70);
      ctx.fillStyle = 'rgba(8,13,24,0.88)';
      ctx.fillRect(bx, G - bh, bw, bh);
      ctx.fillStyle = i % 2 ? 'rgba(200,255,90,0.11)' : 'rgba(255,92,159,0.11)';
      for (let wy = G - bh + 12; wy < G - 10; wy += 22) for (let wx = bx + 8; wx < bx + bw - 6; wx += 16) if (((wx * 13 + wy * 7 + i * 31) % 5) === 0) ctx.fillRect(wx, wy, 5, 8);
      bx += bw + 8;
    }
    ctx.restore();
    // 地平线霓虹
    const lg = ctx.createLinearGradient(0, 0, W, 0);
    lg.addColorStop(0, 'rgba(88,199,255,0)'); lg.addColorStop(0.28, 'rgba(88,199,255,0.85)'); lg.addColorStop(0.5, 'rgba(230,245,255,0.95)'); lg.addColorStop(0.72, 'rgba(255,92,159,0.85)'); lg.addColorStop(1, 'rgba(255,92,159,0)');
    ctx.save(); ctx.shadowColor = '#58c7ff'; ctx.shadowBlur = 18; ctx.fillStyle = lg; ctx.fillRect(0, G - 2, W, 3); ctx.restore();
    // 地面
    const fg = ctx.createLinearGradient(0, G, 0, H);
    fg.addColorStop(0, '#0e1728'); fg.addColorStop(0.4, '#0a111d'); fg.addColorStop(1, '#05080e');
    ctx.fillStyle = fg; ctx.fillRect(0, G, W, H - G);
    ctx.save();
    ctx.strokeStyle = 'rgba(120,170,255,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -900; x <= W + 900; x += 130) {
      ctx.moveTo(640 + (x - 640) * 0.16, G); ctx.lineTo(x, H);
    }
    for (const dy of [16, 38, 70, 112]) { ctx.moveTo(0, G + dy + 0.5); ctx.lineTo(W, G + dy + 0.5); }
    ctx.stroke();
    ctx.restore();
    // 站位光环
    for (const side of ['A', 'B']) {
      const hx = STAGE.home[side], col = COLORS[side];
      radial(ctx, hx, G + 10, 150, side === 'A' ? 'rgba(200,255,90,0.13)' : 'rgba(255,92,159,0.13)');
      ctx.save();
      ctx.strokeStyle = col; ctx.globalAlpha = 0.34; ctx.lineWidth = 2.5; ctx.shadowColor = col; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.ellipse(hx, G + 12, 102, 15, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 漂浮光尘
    ctx.save();
    for (let i = 0; i < 30; i++) {
      const px = ((i * 137.5 + t * 0.014 * ((i % 3) + 1)) % (W + 60)) - 30;
      const py = (((i * 83.3 - t * 0.02 * ((i % 4) + 1)) % G) + G) % G;
      const a = 0.08 + 0.12 * ((i * 7) % 10) / 10;
      ctx.fillStyle = i % 3 === 0 ? `rgba(200,255,90,${a})` : i % 3 === 1 ? `rgba(255,92,159,${a})` : `rgba(150,220,255,${a})`;
      ctx.beginPath(); ctx.arc(px, py, 1.2 + (i % 3) * 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawSkeleton(ctx, fk, color, dir, opts) {
    opts = opts || {};
    const alpha = opts.alpha == null ? 1 : opts.alpha;
    const bones = [
      [fk.hip, fk.neck],
      [fk.neck, fk.shoulder],
      [fk.shoulder, fk.elbowF], [fk.elbowF, fk.handF],
      [fk.shoulder, fk.elbowB], [fk.elbowB, fk.handB],
      [fk.hip, fk.kneeF], [fk.kneeF, fk.footF],
      [fk.hip, fk.kneeB], [fk.kneeB, fk.footB]
    ];
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha;
    // 外发光
    ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = opts.ghost ? 0 : 20; ctx.lineWidth = opts.ghost ? 8 : 11;
    ctx.beginPath();
    for (const b of bones) { ctx.moveTo(b[0][0], b[0][1]); ctx.lineTo(b[1][0], b[1][1]); }
    ctx.stroke();
    ctx.beginPath(); ctx.arc(fk.head[0], fk.head[1], fk.headR, 0, Math.PI * 2); ctx.stroke();
    if (opts.ghost) { ctx.restore(); return; }
    // 实心亮芯
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#f4fbff'; ctx.globalAlpha = alpha * 0.92; ctx.lineWidth = 4.5;
    ctx.beginPath();
    for (const b of bones) { ctx.moveTo(b[0][0], b[0][1]); ctx.lineTo(b[1][0], b[1][1]); }
    ctx.stroke();
    // 关节点
    ctx.fillStyle = color;
    for (const p of [fk.hip, fk.shoulder, fk.elbowF, fk.elbowB, fk.handF, fk.handB, fk.kneeF, fk.kneeB]) {
      ctx.beginPath(); ctx.arc(p[0], p[1], 4.2, 0, Math.PI * 2); ctx.fill();
    }
    // 脚
    ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const ft of [fk.footF, fk.footB]) {
      ctx.beginPath(); ctx.moveTo(ft[0], ft[1]); ctx.lineTo(ft[0] + dir * 15, ft[1] + 1); ctx.stroke();
    }
    // 手
    for (const hd of [fk.handF, fk.handB]) {
      ctx.fillStyle = '#f4fbff';
      ctx.beginPath(); ctx.arc(hd[0], hd[1], 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(hd[0], hd[1], 6.4, 0, Math.PI * 2); ctx.stroke();
    }
    // 头
    ctx.shadowColor = color; ctx.shadowBlur = 16;
    ctx.fillStyle = '#0a121f'; ctx.strokeStyle = color; ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.arc(fk.head[0], fk.head[1], fk.headR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    // 头带 + 眼睛（朝面向方向）
    const nx = fk.neck[0], ny = fk.neck[1], hx = fk.head[0], hy = fk.head[1];
    let fx = hx - nx, fy = hy - ny; const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
    if (opts.ko) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      for (const s of [-1, 1]) {
        const ex = hx + fx * 11 - fy * s * 8, ey = hy + fy * 11 + fx * s * 8;
        ctx.beginPath(); ctx.moveTo(ex - 4, ey - 4); ctx.lineTo(ex + 4, ey + 4); ctx.moveTo(ex + 4, ey - 4); ctx.lineTo(ex - 4, ey + 4); ctx.stroke();
      }
    } else {
      ctx.save();
      ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 8; ctx.fillStyle = '#ffffff';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + fx * 13 - fy * s * 7.5, hy + fy * 13 + fx * s * 7.5, 3.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    // 飘带（头顶后方）
    ctx.strokeStyle = color; ctx.lineWidth = 5.5; ctx.lineCap = 'round'; ctx.globalAlpha = alpha * 0.95;
    const bx0 = hx - fx * 21, by0 = hy - fy * 21;
    const wave = Math.sin((opts.time || 0) * 0.012 + (opts.phase || 0)) * 7;
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.quadraticCurveTo(bx0 - fx * 20 - fy * (10 + wave), by0 - fy * 20 + fx * (10 + wave), bx0 - fx * 36 - fy * (18 + wave * 1.4), by0 - fy * 36 + fx * (18 + wave * 1.4));
    ctx.stroke();
    ctx.restore();
  }

  function drawFighter(ctx, f, t, ghost) {
    const G = STAGE.ground;
    const hipWX = f.fk.hip[0], hipWY = f.fk.hip[1];
    const air = clamp(G - f.hipH + 30 - hipWY, 0, 220);
    if (!ghost) {
      ctx.save();
      const sr = 64 - clamp(air * 0.24, 0, 34);
      const sg = ctx.createRadialGradient(hipWX, G + 8, 4, hipWX, G + 8, sr);
      sg.addColorStop(0, 'rgba(0,0,0,0.6)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.ellipse(hipWX, G + 8, sr, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    drawSkeleton(ctx, f.fk, f.color, f.dir, { alpha: ghost ? ghost.alpha : (f.mode === 'ko' ? 0.94 : 1), ghost: !!ghost, ko: f.mode === 'ko', time: t, phase: f.side === 'A' ? 0 : 1.6 });
  }

  function drawBurst(ctx, ev, t) {
    const k = (t - ev.at) / ev.dur;
    if (k < 0 || k > 1) return;
    const S = BURST_STYLE[ev.style] || BURST_STYLE.hit;
    const ek = easeOutCubic(k);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 冲击环
    const r = lerp(S.ring[0], S.ring[1], ek);
    ctx.globalAlpha = Math.pow(1 - k, 1.6) * (ev.style === 'dodge' ? 0.7 : 0.95);
    ctx.strokeStyle = S.cols[0]; ctx.lineWidth = lerp(8, 1, k); ctx.shadowColor = S.cols[0]; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.ellipse(ev.x, ev.y, r, r * (ev.style === 'ko' ? 0.72 : 0.9), 0, 0, Math.PI * 2); ctx.stroke();
    if (ev.style === 'ko') {
      const r2 = lerp(20, 330, easeOutCubic(k));
      ctx.globalAlpha = (1 - k) * 0.55; ctx.lineWidth = lerp(5, 0.5, k);
      ctx.beginPath(); ctx.ellipse(ev.x, ev.y, r2, r2 * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // 中心闪光
    if (k < 0.3 && ev.style !== 'dodge') {
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = (1 - k / 0.3) * 0.8;
      radial(ctx, ev.x, ev.y, (ev.style === 'crit' ? 110 : 70) * (0.6 + k), ev.style === 'crit' ? 'rgba(255,236,180,0.9)' : ev.style === 'ko' ? 'rgba(255,150,160,0.9)' : 'rgba(255,255,255,0.8)');
      ctx.globalCompositeOperation = prevOp;
    }
    // 会心星芒
    if (ev.style === 'crit' && k < 0.55) {
      const kk = k / 0.55;
      ctx.globalAlpha = (1 - kk) * 0.9;
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 4; ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 14;
      const R = lerp(30, 96, easeOutCubic(kk));
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + 0.3 + kk * 0.5;
        const len = (i % 2 ? R * 0.62 : R);
        ctx.beginPath(); ctx.moveTo(ev.x + Math.cos(a) * 12, ev.y + Math.sin(a) * 12); ctx.lineTo(ev.x + Math.cos(a) * len, ev.y + Math.sin(a) * len); ctx.stroke();
      }
    }
    // 火花
    const sparks = ensureSparks(ev, S.sparks);
    ctx.shadowBlur = 8;
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      const life = S.life + (sp.size - 0.5) * 0.14;
      const p = k / Math.max(0.25, life);
      if (p > 1) continue;
      const a = sp.ang, speed = lerp(S.speed[0], S.speed[1], sp.sp);
      const dirX = ev.dir || 0;
      const biasX = dirX * speed * 0.35;
      const dist = speed * (1 - Math.pow(1 - p, 2)) * 0.95;
      const x = ev.x + Math.cos(a) * dist + biasX * p * (ev.style === 'dodge' ? 1.4 : 1);
      const y = ev.y + Math.sin(a) * dist * 0.86 + S.grav * p * p * 0.9;
      const sz = lerp(S.size[0], S.size[1], sp.size) * (1 - p * 0.55);
      ctx.globalAlpha = (1 - p) * 0.95;
      if (ev.style === 'dodge') {
        ctx.strokeStyle = S.cols[i % S.cols.length]; ctx.lineWidth = sz * 0.9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - biasX * 0.16 * (1 - p), y - Math.sin(a) * 8); ctx.stroke();
      } else if (ev.style === 'crit' || ev.style === 'counter') {
        ctx.fillStyle = S.cols[i % S.cols.length];
        ctx.save(); ctx.translate(x, y); ctx.rotate(sp.rot + p * 5);
        ctx.fillRect(-sz * 1.6, -sz * 0.42, sz * 3.2, sz * 0.84); ctx.fillRect(-sz * 0.42, -sz * 1.6, sz * 0.84, sz * 3.2);
        ctx.restore();
      } else {
        ctx.fillStyle = S.cols[i % S.cols.length];
        ctx.beginPath(); ctx.arc(x, y, sz, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawShield(ctx, ev, t) {
    const k = (t - ev.at) / ev.dur;
    if (k < 0 || k > 1) return;
    ctx.save();
    ctx.translate(ev.x, ev.y);
    ctx.scale(ev.dir, 1);
    const appear = easeOutCubic(Math.min(1, k * 5));
    const fade = k > 0.62 ? 1 - (k - 0.62) / 0.38 : 1;
    const R = 62 * (0.82 + 0.18 * appear);
    ctx.globalAlpha = (0.55 + 0.3 * Math.sin(k * Math.PI * 7)) * fade;
    ctx.lineWidth = 4.5; ctx.strokeStyle = ev.color; ctx.shadowColor = ev.color; ctx.shadowBlur = 18;
    hexPath(ctx, 0, 0, R, 0); ctx.stroke();
    ctx.globalAlpha *= 0.55; ctx.lineWidth = 2; hexPath(ctx, 0, 0, R * 0.72, 0.4); ctx.stroke();
    ctx.globalAlpha *= 0.35; hexPath(ctx, 0, 0, R * 0.44, 0.9); ctx.stroke();
    ctx.globalAlpha = (1 - k) * 0.8; ctx.lineWidth = 3;
    hexPath(ctx, 0, 0, R * (0.5 + 0.6 * easeOutCubic(k)), 0); ctx.stroke();
    ctx.restore();
  }

  function drawSlash(ctx, ev, t) {
    const k = (t - ev.at) / ev.dur;
    if (k < 0 || k > 1) return;
    ctx.save();
    ctx.translate(ev.x, ev.y); ctx.scale(ev.dir, 1);
    ctx.globalAlpha = (1 - k) * 0.85;
    ctx.strokeStyle = ev.color; ctx.lineWidth = lerp(7, 1.5, k); ctx.lineCap = 'round'; ctx.shadowColor = ev.color; ctx.shadowBlur = 16;
    for (let i = 0; i < 3; i++) {
      const off = i * 14;
      ctx.beginPath();
      ctx.arc(6 + off + k * 26, 0, 58 - i * 10, -0.9 + k * 0.3, 0.9 + k * 0.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPopup(ctx, ev, t) {
    const k = (t - ev.at) / ev.dur;
    if (k < 0 || k > 1) return;
    const appear = easeOutCubic(Math.min(1, k * 6));
    const alpha = k < 0.1 ? k / 0.1 : k > 0.72 ? Math.max(0, 1 - (k - 0.72) / 0.28) : 1;
    const rise = easeOutCubic(Math.min(1, k * 2.4)) * 36;
    const scale = 0.7 + 0.3 * appear + 0.06 * Math.sin(Math.min(1, k * 6) * Math.PI);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(ev.x, ev.y - rise);
    ctx.scale(scale, scale);
    ctx.font = `900 ${ev.size || 26}px ${FONT_UI}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(5,9,17,0.9)'; ctx.lineWidth = 7;
    ctx.strokeText(ev.text, 0, 0);
    ctx.fillStyle = ev.color || '#fff';
    ctx.shadowColor = ev.color || '#fff'; ctx.shadowBlur = 10;
    ctx.fillText(ev.text, 0, 0);
    ctx.restore();
  }

  function drawBanner(ctx, ev, t) {
    const k = (t - ev.at) / ev.dur;
    if (k < 0 || k > 1) return;
    const appear = easeOutCubic(Math.min(1, k * 6));
    const alpha = k < 0.07 ? k / 0.07 : k > 0.74 ? Math.max(0, 1 - (k - 0.74) / 0.26) : 1;
    const scale = 1.45 - 0.45 * appear;
    const cx = 640, cy = 168;
    ctx.save();
    ctx.globalAlpha = alpha * 0.78;
    const band = ctx.createLinearGradient(0, 0, STAGE.W, 0);
    band.addColorStop(0, 'rgba(4,8,15,0)'); band.addColorStop(0.22, 'rgba(4,8,15,0.82)'); band.addColorStop(0.78, 'rgba(4,8,15,0.82)'); band.addColorStop(1, 'rgba(4,8,15,0)');
    ctx.fillStyle = band; ctx.fillRect(0, cy - 54, STAGE.W, 108);
    ctx.globalAlpha = alpha * 0.9;
    const lineG = ctx.createLinearGradient(cx - 260, 0, cx + 260, 0);
    lineG.addColorStop(0, 'rgba(255,255,255,0)'); lineG.addColorStop(0.5, ev.color); lineG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lineG; ctx.fillRect(cx - 260, cy - 54, 520, 2); ctx.fillRect(cx - 260, cy + 52, 520, 2);
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy - (ev.sub ? 8 : 0)); ctx.scale(scale, scale);
    ctx.font = `italic 900 58px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(5,9,17,0.92)'; ctx.lineWidth = 9; ctx.strokeText(ev.text, 0, 0);
    ctx.fillStyle = ev.color; ctx.shadowColor = ev.color; ctx.shadowBlur = 22; ctx.fillText(ev.text, 0, 0);
    ctx.shadowBlur = 0;
    if (ev.sub) {
      ctx.font = `700 20px ${FONT_UI}`; ctx.fillStyle = '#e9f2ff'; ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = 'rgba(5,9,17,0.9)'; ctx.lineWidth = 5; ctx.strokeText(ev.sub, 0, 42); ctx.fillText(ev.sub, 0, 42);
    }
    ctx.restore();
  }

  function drawEffects(ctx, tl, t) {
    for (const ev of tl.events) {
      if (ev.at > t) break;
      if (ev.type === 'burst') drawBurst(ctx, ev, t);
      else if (ev.type === 'shield') drawShield(ctx, ev, t);
      else if (ev.type === 'slash') drawSlash(ctx, ev, t);
    }
    // 弹字只保留最近两条仍在寿命内的，避免快节奏回合里叠字
    const pops = [];
    for (const ev of tl.events) {
      if (ev.at > t) break;
      if (ev.type === 'popup' && t <= ev.at + ev.dur) pops.push(ev);
    }
    for (let i = Math.max(0, pops.length - 2); i < pops.length; i++) drawPopup(ctx, pops[i], t);
    for (const ev of tl.events) {
      if (ev.at > t) break;
      if (ev.type === 'banner') drawBanner(ctx, ev, t);
    }
  }

  function drawHUD(ctx, tl, t, res) {
    const W = STAGE.W;
    const maxV = { A: Math.max(1, tl.initial.A.viewers), B: Math.max(1, tl.initial.B.viewers) };
    const maxS = { A: Math.max(1, tl.initial.A.stress), B: Math.max(1, tl.initial.B.stress) };
    for (const side of ['A', 'B']) {
      const col = COLORS[side];
      const bw = 400, x = side === 'A' ? 46 : W - 46 - bw;
      const y = 34;
      const now = res.now[side], lag = res.lag[side];
      const vNow = clamp(now.viewers, 0, maxV[side]);
      const vLag = clamp(Math.max(lag.viewers, now.viewers), 0, maxV[side]);
      const sNow = clamp(now.stress, 0, maxS[side]);
      const low = vNow / maxV[side] < 0.26;
      ctx.save();
      ctx.textBaseline = 'middle';
      ctx.font = `900 24px ${FONT_UI}`;
      ctx.textAlign = side === 'A' ? 'left' : 'right';
      const label = side === 'A' ? '我方' : '敌方';
      const lx = side === 'A' ? x : x + bw;
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.fillText(label, lx, y + 14);
      ctx.shadowBlur = 0;
      ctx.font = `900 30px ${FONT_NUM}`;
      ctx.fillStyle = low ? '#ff8892' : '#f4fbff';
      ctx.fillText(fmtNum(Math.round(vNow)), side === 'A' ? x + bw : x, y + 12);
      ctx.font = `700 15px ${FONT_UI}`; ctx.fillStyle = 'rgba(200,214,232,0.72)';
      ctx.fillText('同接', side === 'A' ? x + bw - 112 : x + 118, y + 18);
      // 同接条
      const by = y + 38, bh = 16;
      rr(ctx, x, by, bw, bh, 8); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
      const lagW = bw * vLag / maxV[side];
      const nowW = bw * vNow / maxV[side];
      if (side === 'A') {
        rr(ctx, x, by, lagW, bh, 8); ctx.fillStyle = 'rgba(255,120,120,0.55)'; ctx.fill();
        rr(ctx, x, by, nowW, bh, 8);
        const gg = ctx.createLinearGradient(x, 0, x + bw, 0); gg.addColorStop(0, '#7dbb2a'); gg.addColorStop(1, '#e6ff8a');
        ctx.fillStyle = low ? '#ff7c8a' : gg; ctx.fill();
      } else {
        rr(ctx, x + bw - lagW, by, lagW, bh, 8); ctx.fillStyle = 'rgba(255,120,120,0.55)'; ctx.fill();
        rr(ctx, x + bw - nowW, by, nowW, bh, 8);
        const gg = ctx.createLinearGradient(x, 0, x + bw, 0); gg.addColorStop(0, '#ff8cc0'); gg.addColorStop(1, '#e0337c');
        ctx.fillStyle = low ? '#ff7c8a' : gg; ctx.fill();
      }
      // 抗压条
      const sy = by + bh + 8, sh = 8;
      ctx.font = `700 14px ${FONT_UI}`; ctx.fillStyle = 'rgba(255,190,90,0.92)';
      ctx.textAlign = side === 'A' ? 'left' : 'right';
      ctx.fillText(`抗压 ${fmtNum(Math.round(now.stress))}`, lx, sy + sh + 14);
      const sx = side === 'A' ? x + 92 : x, sw = bw - 92;
      rr(ctx, sx, sy, sw, sh, 4); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
      const sW = sw * sNow / maxS[side];
      if (side === 'A') { rr(ctx, sx, sy, sW, sh, 4); ctx.fillStyle = '#ffbe5a'; ctx.fill(); }
      else { rr(ctx, sx + sw - sW, sy, sW, sh, 4); ctx.fillStyle = '#ffbe5a'; ctx.fill(); }
      ctx.restore();
    }
    // 中央计时
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const cg = ctx.createLinearGradient(0, 16, 0, 96);
    cg.addColorStop(0, 'rgba(8,13,24,0.0)'); cg.addColorStop(0.5, 'rgba(8,13,24,0.55)'); cg.addColorStop(1, 'rgba(8,13,24,0.0)');
    ctx.fillStyle = cg; ctx.fillRect(556, 14, 168, 86);
    ctx.font = `800 13px ${FONT_UI}`; ctx.fillStyle = 'rgba(190,210,235,0.66)'; ctx.fillText('回合时钟', 640, 30);
    ctx.font = `800 27px ${FONT_NUM}`; ctx.fillStyle = '#f2f7ff';
    ctx.fillText(`${(t / 1000).toFixed(2)}s`, 640, 55);
    ctx.font = `700 12px ${FONT_NUM}`; ctx.fillStyle = 'rgba(190,210,235,0.5)';
    ctx.fillText(`/ ${(tl.duration / 1000).toFixed(2)}s`, 640, 78);
    ctx.restore();
  }

  function drawIntroOverlay(ctx, tl, t, scene) {
    const d = tl.intro.duration || 1;
    const k = t / d;
    const parsed = tl.parsed || {};
    const cx = 640, cy = 244;
    const vsIn = clamp01((k - 0.2) / 0.14), vsOut = clamp01((k - 0.86) / 0.1);
    if (vsIn > 0 && vsOut < 1) {
      const a = Math.min(1, vsIn) * (1 - vsOut);
      ctx.save();
      ctx.globalAlpha = a;
      const g = ctx.createLinearGradient(cx, cy - 110, cx, cy + 130);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(cx - 1.5, cy - 110, 3, 240);
      const sc = 1.9 - 0.9 * easeOutBack(vsIn);
      ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.rotate(-0.045);
      ctx.font = `italic 900 130px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(5,9,17,0.95)'; ctx.lineWidth = 16; ctx.strokeText('VS', 0, 0);
      const vg = ctx.createLinearGradient(-90, 0, 90, 0);
      vg.addColorStop(0, COLORS.A); vg.addColorStop(0.5, '#ffffff'); vg.addColorStop(1, COLORS.B);
      ctx.fillStyle = vg; ctx.shadowColor = 'rgba(255,255,255,0.6)'; ctx.shadowBlur = 26; ctx.fillText('VS', 0, 0);
      ctx.restore();
      const clash = parsed.clash || {};
      ctx.textBaseline = 'middle';
      if (clash.aStrategy) {
        ctx.font = `900 34px ${FONT_UI}`; ctx.textAlign = 'right'; ctx.fillStyle = COLORS.A; ctx.shadowColor = COLORS.A; ctx.shadowBlur = 14;
        ctx.fillText(`「${clash.aStrategy}」`, cx - 150, cy - 12);
        ctx.font = `700 17px ${FONT_NUM}`; ctx.fillStyle = 'rgba(226,240,255,0.82)'; ctx.shadowBlur = 0;
        ctx.fillText(`${fmtNum(clash.aAttr)}${clash.aMult > 1 ? ` × ${fmtNum(clash.aMult)}` : ''} = ${fmtNum(clash.aValue)}`, cx - 150, cy + 30);
      }
      if (clash.bStrategy) {
        ctx.font = `900 34px ${FONT_UI}`; ctx.textAlign = 'left'; ctx.fillStyle = COLORS.B; ctx.shadowColor = COLORS.B; ctx.shadowBlur = 14;
        ctx.fillText(`「${clash.bStrategy}」`, cx + 150, cy - 12);
        ctx.font = `700 17px ${FONT_NUM}`; ctx.fillStyle = 'rgba(226,240,255,0.82)'; ctx.shadowBlur = 0;
        ctx.fillText(`${fmtNum(clash.bAttr)}${clash.bMult > 1 ? ` × ${fmtNum(clash.bMult)}` : ''} = ${fmtNum(clash.bValue)}`, cx + 150, cy + 30);
      }
      if (clash.outcome) {
        ctx.font = `700 20px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(226,240,255,0.88)';
        const txt = clash.outcome.length > 34 ? clash.outcome.slice(0, 33) + '…' : clash.outcome;
        ctx.fillText(txt, cx, cy + 124);
      }
      if (parsed.first) {
        ctx.font = `800 17px ${FONT_UI}`; ctx.fillStyle = 'rgba(190,210,235,0.75)';
        ctx.fillText(`${LABEL[parsed.first]}先手 · 本回合共 ${parsed.plannedActions || tl.totalActions} 次行动`, cx, cy + 154);
      }
      ctx.restore();
    }
    const fk = clamp01((k - 0.83) / 0.17);
    if (fk > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, fk * 5) * (1 - clamp01((fk - 0.62) / 0.38) * 0.85);
      const sc = 1.7 - 0.7 * easeOutCubic(Math.min(1, fk * 4));
      ctx.translate(cx, 540); ctx.scale(sc, sc); ctx.rotate(-0.03);
      ctx.font = `italic 900 92px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(5,9,17,0.95)'; ctx.lineWidth = 14; ctx.strokeText('FIGHT!', 0, 0);
      const fg = ctx.createLinearGradient(-180, 0, 180, 0);
      fg.addColorStop(0, '#ffe27a'); fg.addColorStop(0.5, '#ffffff'); fg.addColorStop(1, '#ffb04a');
      ctx.fillStyle = fg; ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 26; ctx.fillText('FIGHT!', 0, 0);
      ctx.restore();
    }
  }

  function drawOutroOverlay(ctx, tl, t) {
    const o = tl.outro, k = o.duration > 0 ? (t - o.start) / o.duration : 1;
    const res = (tl.parsed && tl.parsed.result) || {};
    const over = !!res.over;
    const noAction = tl.totalActions === 0;
    const cx = 640, cy = 262;
    const inK = easeOutBack(clamp01(k / 0.22));
    const alpha = Math.min(1, Math.max(0, k) / 0.06);
    ctx.save();
    ctx.globalAlpha = alpha;
    const sc = 2.0 - 1.0 * clamp01(inK);
    ctx.translate(cx, cy); ctx.rotate(-0.06); ctx.scale(Math.max(0.05, sc), Math.max(0.05, sc));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    if (over) {
      ctx.font = `italic 900 150px ${FONT_UI}`;
      ctx.strokeStyle = 'rgba(5,9,17,0.95)'; ctx.lineWidth = 18; ctx.strokeText('K.O.', 0, 0);
      const g = ctx.createLinearGradient(-170, -70, 170, 70);
      g.addColorStop(0, '#ffd166'); g.addColorStop(0.45, '#ff6a72'); g.addColorStop(1, '#ff2f55');
      ctx.fillStyle = g; ctx.shadowColor = '#ff4050'; ctx.shadowBlur = 34; ctx.fillText('K.O.', 0, 0);
    } else if (noAction) {
      ctx.font = `italic 900 88px ${FONT_UI}`;
      ctx.strokeStyle = 'rgba(5,9,17,0.95)'; ctx.lineWidth = 14; ctx.strokeText('NO CONTEST', 0, 0);
      ctx.fillStyle = '#c9d6e8'; ctx.shadowColor = '#58c7ff'; ctx.shadowBlur = 22; ctx.fillText('NO CONTEST', 0, 0);
    } else {
      ctx.font = `italic 900 112px ${FONT_UI}`;
      ctx.strokeStyle = 'rgba(5,9,17,0.95)'; ctx.lineWidth = 16; ctx.strokeText('TIME UP', 0, 0);
      const g = ctx.createLinearGradient(-200, 0, 200, 0);
      g.addColorStop(0, '#5fe3ff'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#d4ff4f');
      ctx.fillStyle = g; ctx.shadowColor = '#5fe3ff'; ctx.shadowBlur = 28; ctx.fillText('TIME UP', 0, 0);
    }
    ctx.restore();
    const subIn = clamp01((k - 0.14) / 0.16);
    if (subIn > 0) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let sub, col = '#f2f7ff';
      if (over && res.winner) { sub = `${LABEL[res.winner]} 获胜 · 将${LABEL[res.loser]}同接打至 0`; col = COLORS[res.winner]; }
      else if (noAction) { sub = '双方行动值均为 0，本回合未发生战斗'; col = '#c9d6e8'; }
      else { sub = '双方同接均未归零，未分胜负'; col = '#d8e6f6'; }
      ctx.font = `800 26px ${FONT_UI}`;
      const tw = ctx.measureText(sub).width;
      rr(ctx, 640 - tw / 2 - 26, 350, tw + 52, 46, 23); ctx.fillStyle = 'rgba(6,11,20,0.78)'; ctx.fill();
      ctx.strokeStyle = col; ctx.globalAlpha = subIn * 0.6; ctx.lineWidth = 1.5; rr(ctx, 640 - tw / 2 - 26, 350, tw + 52, 46, 23); ctx.stroke();
      ctx.globalAlpha = subIn; ctx.fillStyle = col; ctx.fillText(sub, 640, 374);
      ctx.restore();
    }
  }

  function renderFrame(ctx, tl, t) {
    const W = STAGE.W, H = STAGE.H;
    if (!tl) { ctx.fillStyle = '#060a11'; ctx.fillRect(0, 0, W, H); return; }
    t = clamp(t, 0, tl.duration);
    const scene = sceneAt(tl, t);
    ctx.clearRect(0, 0, W, H);
    drawBackground(ctx, t, scene);
    // 世界层（受震屏影响）
    ctx.save();
    ctx.translate(-scene.shakeX, -scene.shakeY);
    // 残影：高速移动时
    for (const side of ['A', 'B']) {
      const f = scene.fighters[side];
      if (f.mode === 'attack' || f.mode === 'dodge' || f.mode === 'ko' || f.mode === 'flinch') {
        const prevTime = t - 26;
        if (prevTime >= 0) {
          const prev = sceneAt(tl, prevTime).fighters[side];
          if (Math.abs(f.x - prev.x) > 1.2 || Math.abs(f.hipH - prev.hipH) > 1.2) {
            drawFighter(ctx, prev, prevTime, { alpha: 0.2 });
            const prev2 = sceneAt(tl, prevTime - 26).fighters[side];
            if (Math.abs(f.x - prev2.x) > 2) drawFighter(ctx, prev2, prevTime - 26, { alpha: 0.09 });
          }
        }
      }
    }
    drawFighter(ctx, scene.fighters.A, t);
    drawFighter(ctx, scene.fighters.B, t);
    drawEffects(ctx, tl, t);
    if (scene.phase === 'intro') drawIntroOverlay(ctx, tl, t, scene);
    if (scene.phase === 'outro') drawOutroOverlay(ctx, tl, t);
    ctx.restore();
    // HUD
    drawHUD(ctx, tl, t, resourcesAt(tl, t));
    // 白色闪光
    let flash = 0;
    for (const ev of tl.events) {
      if (ev.type !== 'flash') continue;
      if (t >= ev.at && t <= ev.at + ev.dur) {
        const a = ev.peak * Math.pow(1 - (t - ev.at) / ev.dur, 2);
        if (a > flash) flash = a;
      }
    }
    if (flash > 0.004) { ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, W, H); }
    // 暗角
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.86);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  /* ═════════════════════════════════════════════════════════════════════════
     五、播放器 + 页面接入
     ═════════════════════════════════════════════════════════════════════════ */

  const player = {
    canvas: null, ctx: null, tl: null, t: 0, playing: false, ended: false,
    raf: 0, lastTs: 0, scaleX: 1, scaleY: 1,
    els: {}, ro: null, reduced: false, captionKey: '', onEnd: null
  };

  function $(id) { return document.getElementById(id); }
  function isReady() { return !!(player.canvas && player.ctx); }

  function applySize() {
    if (!isReady()) return;
    const c = player.canvas;
    const rect = c.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(rect.width * dpr));
    const h = Math.round(w * STAGE.H / STAGE.W);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    player.scaleX = w / STAGE.W; player.scaleY = h / STAGE.H;
  }

  function paint() {
    if (!isReady() || !player.tl) return;
    const ctx = player.ctx;
    ctx.save();
    ctx.setTransform(player.scaleX, 0, 0, player.scaleY, 0, 0);
    renderFrame(ctx, player.tl, player.t);
    ctx.restore();
    const tl = player.tl;
    const cap = captionAt(tl, player.t);
    if (player.els.capIndex && cap && cap.key !== player.captionKey) {
      player.captionKey = cap.key;
      player.els.capIndex.textContent = cap.index;
      player.els.capText.textContent = cap.text;
    }
    if (player.els.seek && document.activeElement !== player.els.seek) player.els.seek.value = String(Math.round(player.t));
    if (player.els.time) player.els.time.textContent = `${(player.t / 1000).toFixed(2)} / ${(tl.duration / 1000).toFixed(2)}`;
    if (player.els.play) player.els.play.textContent = player.playing ? '暂停' : (player.ended ? '重播' : '播放');
    if (player.els.state) player.els.state.textContent = player.playing ? '播放中' : (player.ended ? '已播完' : (player.t > 0 ? '已暂停' : '待播放'));
    if (player.els.card) player.els.card.classList.toggle('is-playing', player.playing);
  }

  function tick(ts) {
    if (!player.playing) return;
    if (!player.lastTs) player.lastTs = ts;
    const dt = Math.min(80, Math.max(0, ts - player.lastTs));
    player.lastTs = ts;
    player.t += dt;
    const dur = player.tl ? player.tl.duration : TOTAL_MS;
    if (player.t >= dur) {
      player.t = dur; player.playing = false; player.ended = true; player.raf = 0; paint();
      if (typeof player.onEnd === 'function') player.onEnd();
      return;
    }
    paint();
    player.raf = window.requestAnimationFrame(tick);
  }
  function play() {
    if (!player.tl) return;
    if (player.ended || player.t >= player.tl.duration) { player.t = 0; player.ended = false; }
    if (player.playing) return;
    player.playing = true; player.lastTs = 0;
    if (player.raf) window.cancelAnimationFrame(player.raf);
    player.raf = window.requestAnimationFrame(tick);
    paint();
  }
  function pause() {
    player.playing = false;
    if (player.raf) window.cancelAnimationFrame(player.raf);
    player.raf = 0; player.lastTs = 0;
    paint();
  }
  function replay() { player.t = 0; player.ended = false; player.playing = false; player.lastTs = 0; paint(); play(); }
  function seek(ms) {
    if (!player.tl) return;
    player.t = clamp(Number(ms) || 0, 0, player.tl.duration);
    player.ended = player.t >= player.tl.duration;
    if (player.ended) { player.playing = false; if (player.raf) window.cancelAnimationFrame(player.raf); player.raf = 0; }
    player.lastTs = 0;
    paint();
    if (player.playing && !player.raf) player.raf = window.requestAnimationFrame(tick);
  }

  function bindUI() {
    const els = player.els;
    els.card = $('cricketAnimCard'); els.stage = $('cricketAnimStage');
    els.canvas = player.canvas = $('cricketAnimCanvas');
    els.capIndex = $('cricketAnimCapIndex'); els.capText = $('cricketAnimCapText');
    els.seek = $('cricketAnimSeek'); els.time = $('cricketAnimTime');
    els.play = $('btnCricketAnimPlay'); els.replay = $('btnCricketAnimReplay'); els.state = $('cricketAnimState');
    els.beatCount = $('cricketAnimBeatCount'); els.duration = $('cricketAnimDuration');
    if (!els.canvas) return false;
    player.ctx = els.canvas.getContext('2d');
    if (els.play) els.play.addEventListener('click', () => { if (!player.tl) return; if (player.playing) pause(); else if (player.ended) replay(); else play(); });
    if (els.replay) els.replay.addEventListener('click', () => { if (player.tl) replay(); });
    if (els.seek) els.seek.addEventListener('input', () => { seek(Number(els.seek.value)); });
    if (els.stage && typeof ResizeObserver !== 'undefined') {
      player.ro = new ResizeObserver(() => { applySize(); paint(); });
      player.ro.observe(els.stage);
    }
    window.addEventListener('resize', () => { applySize(); paint(); });
    return true;
  }

  /* 载入一段回合战斗文本：解析 → 10 秒时间轴 → 显示卡片 → 自动播放 */
  function load(text, options) {
    options = options || {};
    if (!isReady() && !bindUI()) return null;
    const parsed = parseRoundLog(text);
    const tl = buildTimeline(parsed, { durationMs: TOTAL_MS });
    player.tl = tl; player.t = 0; player.ended = false; player.playing = false; player.lastTs = 0; player.captionKey = '';
    if (player.raf) window.cancelAnimationFrame(player.raf); player.raf = 0;
    if (player.els.card) { player.els.card.hidden = false; player.els.card.classList.remove('cricket-anim-enter'); void player.els.card.offsetWidth; player.els.card.classList.add('cricket-anim-enter'); }
    if (player.els.duration) player.els.duration.textContent = `${(tl.duration / 1000).toFixed(1)}s`;
    if (player.els.beatCount) player.els.beatCount.textContent = tl.beats.length ? `${tl.beats.length} 拍 / ${tl.totalActions} 次行动` : '无行动';
    if (player.els.seek) player.els.seek.max = String(tl.duration);
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      try { document.fonts.ready.then(() => { if (player.tl === tl) { applySize(); paint(); } }); } catch (e) { /* noop */ }
    }
    applySize();
    paint();
    const auto = options.autoPlay !== undefined ? options.autoPlay : !player.reduced;
    if (auto && tl.totalActions > 0) play(); else { player.t = 0; paint(); }
    return tl;
  }
  function reset() {
    player.playing = false; player.ended = false;
    if (player.raf) window.cancelAnimationFrame(player.raf); player.raf = 0;
    player.tl = null; player.t = 0; player.captionKey = '';
    if (player.els.card) player.els.card.hidden = true;
  }

  function init() {
    if (isReady()) return;
    player.reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bindUI();
    if (player.canvas) { applySize(); paint(); }
  }

  return {
    TOTAL_MS, MAX_BEATS, STAGE, COLORS,
    parseRoundLog, buildTimeline, groupActions, allocateDurations, makeBeat, describeBeat,
    POSES, computeFK, standingHipH, sceneAt, captionAt, resourcesAt, renderFrame,
    init, load, reset,
    player, play, pause, replay, seek
  };
});
