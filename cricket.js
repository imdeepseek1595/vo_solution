/* ==========================================================================
   赛博斗蛐蛐 · 单回合推演 & 蒙特卡洛模拟
   - 纯函数引擎（Node 可直接 require）与页面 UI 一体
   - 参考 util/battle_sim.py 的克制链、触发判定顺序、伤害与连携值规则
   - 四项属性的触发概率由「属性值」与全局「概率系数」共同换算
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.CricketSim = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => api.init());
    else api.init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ───────────── 常量与默认值 ───────────── */
  const ATTRS = ['crit', 'dodge', 'block', 'counter'];
  const ATTR_LABELS = { crit: '会心', dodge: '闪避', block: '格挡', counter: '破招' };
  const COUNTERS = { crit: 'dodge', dodge: 'counter', counter: 'block', block: 'crit' };
  const SIDE_META = { A: { label: '我方', badge: 'A', tone: 'a' }, B: { label: '敌方', badge: 'B', tone: 'b' } };

  const ATTR_MIN = 0, ATTR_MAX = 9999;
  const COEF_DEFAULT = 300, COEF_MIN = 0, COEF_MAX = 999999;
  const AP_MIN = 0, AP_MAX = 50;
  const SIMULATIONS = 10000;
  const SIM_MIN = 1, SIM_MAX = 100000;

  /* 面板不展示、仅参与内部计算的默认战斗属性。 */
  const HIDDEN = Object.freeze({ viewers: 1000, stress: 300, attack: 150 });

  const RULES = Object.freeze({
    critMult: 1.5,       // 会心：本次伤害 ×1.5
    counterRatio: 0.3,   // 破招：追加等同于原始伤害 30% 的同接伤害
    counterMult: 1.0,
    clashMult: 2.0,      // 拼点：优势方（克制方）的策略属性 ×2.0（仅对抗值，不改变战斗属性）
    suppress: 0.3,       // 触发概率：被压制方（被克制方）的策略属性降低 30%（属性 ×(1 − 0.3) = ×0.7）
    apCost: 0.25,        // 每次攻击消耗 0.25 行动值
    apPerTurn: 1,        // 行动值整数位每减少 1（消耗 1 点 = 4 次攻击）换对方行动
    probCap: 1,
    comboBase: 20,       // 会心额外连携值：1 号位 +20（同时拆出 2 号位 +12、3 号位 +8）
    combo2: 12,
    combo3: 8
  });

  function defaultSide() {
    return {
      attrs: { crit: 100, dodge: 100, block: 100, counter: 100 },
      ap: 2
    };
  }
  function defaultConfig() {
    return { coef: COEF_DEFAULT, A: defaultSide(), B: defaultSide() };
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function sideLabel(side) { return SIDE_META[side].label; }
  function attrLabel(attr) { return ATTR_LABELS[attr]; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* ───────────── 随机数（可复现） ───────────── */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomSeed() {
    try {
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        return arr[0] >>> 0;
      }
    } catch (_) { /* 回退到时间种子 */ }
    return ((Date.now() & 0xFFFFFFFF) ^ Math.floor(Math.random() * 0x100000000)) >>> 0;
  }

  /* ───────────── 策略对抗与触发率修正 ───────────── */
  function pickStrategy(attrs) {
    // 属性最高者作为本回合策略；平手按 会心 > 闪避 > 格挡 > 破招。
    return ATTRS.reduce((best, attr) => (attrs[attr] > attrs[best] ? attr : best), ATTRS[0]);
  }

  function resolveClash(a, b) {
    const aStrategy = pickStrategy(a.attrs);
    const bStrategy = pickStrategy(b.attrs);
    let advantage = null;
    let relation;
    if (COUNTERS[aStrategy] === bStrategy) {
      advantage = 'A';
      relation = `我方「${attrLabel(aStrategy)}」克制敌方「${attrLabel(bStrategy)}」`;
    } else if (COUNTERS[bStrategy] === aStrategy) {
      advantage = 'B';
      relation = `敌方「${attrLabel(bStrategy)}」克制我方「${attrLabel(aStrategy)}」`;
    } else {
      relation = `我方「${attrLabel(aStrategy)}」对敌方「${attrLabel(bStrategy)}」无克制关系`;
    }
    const aAttr = Number(a.attrs[aStrategy]);
    const bAttr = Number(b.attrs[bStrategy]);
    // 拼点时只有优势方（克制方）的策略属性 ×2.0；被压制方与其他属性不变；战斗时不翻倍。
    const aMult = advantage === 'A' ? RULES.clashMult : 1;
    const bMult = advantage === 'B' ? RULES.clashMult : 1;
    const aValue = Math.round(aAttr * aMult * 1e6) / 1e6;
    const bValue = Math.round(bAttr * bMult * 1e6) / 1e6;
    let winner = null;
    if (aValue > bValue) winner = 'A';
    else if (bValue > aValue) winner = 'B';
    const tie = winner === null;
    // 平手约定：有克制关系时由优势方（克制方）先行动；无克制关系时由我方（挑战方）先行动。
    const first = tie ? (advantage || 'A') : winner;
    const reason = advantage
      ? `${relation} → ${sideLabel(advantage)}为优势方（克制方），${sideLabel(advantage)}策略属性 ×${RULES.clashMult.toFixed(1)} 计入对抗值；${sideLabel(advantage === 'A' ? 'B' : 'A')}为被压制方（被克制方），拼点属性不翻倍`
      : `${relation} → 双方均不翻倍，按各自策略属性比较对抗值`;
    let outcome;
    if (tie) {
      outcome = `对抗值平手（我方 ${aValue} = 敌方 ${bValue}）→ ${sideLabel(first)}先行动`;
    } else {
      const winVal = winner === 'A' ? aValue : bValue;
      const loseVal = winner === 'A' ? bValue : aValue;
      outcome = `对抗值 ${sideLabel(winner)} ${winVal} > ${sideLabel(winner === 'A' ? 'B' : 'A')} ${loseVal} → ${sideLabel(winner)}拼点胜利，先行动`;
    }
    return {
      aStrategy, bStrategy,
      aAttr, bAttr,
      aMult, bMult,
      aValue, bValue,
      advantage,
      winner, first, tie,
      reason, outcome
    };
  }

  /* 触发概率：属性越高、概率系数越小，触发概率越高（只参与内部计算，不在页面展示公式）。 */
  function triggerProbability(attr, coef) {
    const a = Number(attr), k = Number(coef);
    if (!Number.isFinite(a) || !Number.isFinite(k) || a <= 0) return 0;
    const denom = a + k;
    if (!(denom > 0)) return 0;
    return clamp(a / denom, 0, RULES.probCap);
  }

  function effectiveSuppressedAttr(rawAttr) {
    // 被压制方策略属性 ×(1 − suppress) = ×0.7（只作用于触发概率计算，不改变战斗属性本身）
    return Math.round(Number(rawAttr) * (1 - RULES.suppress) * 1e6) / 1e6;
  }

  function resolveRates(config, clash) {
    const coef = Number(config.coef);
    const baseRates = {};
    const rates = {};
    const rateMods = { A: null, B: null };
    for (const side of ['A', 'B']) {
      baseRates[side] = {};
      rates[side] = {};
      for (const attr of ATTRS) {
        baseRates[side][attr] = triggerProbability(config[side].attrs[attr], coef);
        rates[side][attr] = baseRates[side][attr];
      }
    }
    if (clash.advantage) {
      const adv = clash.advantage;                       // 优势方（克制方）
      const sup = adv === 'A' ? 'B' : 'A';               // 被压制方（被克制方）
      const advAttr = clash[adv === 'A' ? 'aStrategy' : 'bStrategy'];
      const supAttr = clash[adv === 'A' ? 'bStrategy' : 'aStrategy'];
      const advRaw = Number(config[adv].attrs[advAttr]);
      const supRaw = Number(config[sup].attrs[supAttr]);
      // 优势方策略属性 ×1.0（不变）；被压制方策略属性 ×0.7 后再换算触发概率；其他属性不变。
      const advEff = Math.round(advRaw * 1e6) / 1e6;
      const supEff = effectiveSuppressedAttr(supRaw);
      const advFinal = triggerProbability(advEff, coef);
      const supFinal = triggerProbability(supEff, coef);
      rates[adv][advAttr] = advFinal;
      rates[sup][supAttr] = supFinal;
      rateMods[adv] = {
        attr: advAttr, kind: 'advantage',
        base: baseRates[adv][advAttr], final: advFinal,
        rawAttr: advRaw, attrMult: 1, effectiveAttr: advEff
      };
      rateMods[sup] = {
        attr: supAttr, kind: 'suppress',
        base: baseRates[sup][supAttr], final: supFinal,
        rawAttr: supRaw, attrMult: 1 - RULES.suppress, effectiveAttr: supEff
      };
    }
    return { baseRates, rates, rateMods };
  }

  /* ───────────── 输入校验 ───────────── */
  function validateSide(sideKey, raw) {
    const who = sideLabel(sideKey);
    const errors = [];
    const attrs = {};
    let ap = 0;
    const mark = (group, attr, text) => errors.push({
      id: group === 'ap' ? `cricket${sideKey}_ap` : `cricket${sideKey}_${group}_${attr}`, text
    });
    for (const attr of ATTRS) {
      const aStr = String(raw.attrs && raw.attrs[attr] !== undefined ? raw.attrs[attr] : '').trim();
      const aVal = Number(aStr);
      if (aStr === '' || !Number.isFinite(aVal)) mark('attr', attr, `${who}「${attrLabel(attr)}」属性值不能为空`);
      else if (!Number.isInteger(aVal)) mark('attr', attr, `${who}「${attrLabel(attr)}」属性值必须是整数`);
      else if (aVal < ATTR_MIN || aVal > ATTR_MAX) mark('attr', attr, `${who}「${attrLabel(attr)}」属性值需在 ${ATTR_MIN}–${ATTR_MAX} 之间`);
      else attrs[attr] = aVal;
    }
    const apStr = String(raw.ap !== undefined ? raw.ap : '').trim();
    const apVal = Number(apStr);
    if (apStr === '' || !Number.isFinite(apVal)) mark('ap', '', `${who}行动值不能为空`);
    else if (!Number.isInteger(apVal)) mark('ap', '', `${who}行动值必须是整数`);
    else if (apVal < AP_MIN || apVal > AP_MAX) mark('ap', '', `${who}行动值需在 ${AP_MIN}–${AP_MAX} 之间`);
    else ap = apVal;
    return { ok: errors.length === 0, errors, value: { attrs, ap } };
  }

  function validateCoef(raw) {
    const str = String(raw === undefined || raw === null ? '' : raw).trim();
    const n = Number(str);
    const fail = (text) => ({ ok: false, errors: [{ id: 'cricketProbCoef', text }], value: COEF_DEFAULT });
    if (str === '') return fail('概率系数不能为空');
    if (!Number.isFinite(n)) return fail('概率系数必须是数字');
    if (n < COEF_MIN || n > COEF_MAX) return fail(`概率系数需在 ${COEF_MIN}–${COEF_MAX} 之间`);
    return { ok: true, errors: [], value: n };
  }

  function validateSimCount(raw) {
    const str = String(raw === undefined || raw === null ? '' : raw).trim();
    const n = Number(str);
    const fail = (text) => ({ ok: false, errors: [{ id: 'cricketSimCount', text }], value: SIMULATIONS });
    if (str === '') return fail('模拟次数不能为空');
    if (!Number.isFinite(n)) return fail('模拟次数必须是整数');
    if (!Number.isInteger(n)) return fail('模拟次数必须是整数');
    if (n < SIM_MIN || n > SIM_MAX) return fail(`模拟次数需在 ${SIM_MIN}–${SIM_MAX.toLocaleString('en-US')} 之间`);
    return { ok: true, errors: [], value: n };
  }

  /* ───────────── 单回合模拟 ───────────── */
  function emptyCounts() { return { crit: 0, dodge: 0, block: 0, counter: 0 }; }
  function emptyCombo() { return { total: 0, p2: 0, p3: 0 }; }
  function emptyDamage() { return { stress: 0, viewers: 0, total: 0 }; }
  function emptySideSummary() {
    return {
      counts: emptyCounts(),
      combo: emptyCombo(),
      dealt: emptyDamage(),
      taken: emptyDamage(),
      remaining: { stress: 0, viewers: 0 }
    };
  }
  function addDamage(target, stress, viewers) {
    target.stress += stress;
    target.viewers += viewers;
    target.total += stress + viewers;
  }

  /* 行动顺序：每次攻击消耗 0.25 行动值；拼点胜利者先行动；
     行动值整数位每减少 1（消耗 1 点 = 4 次攻击）换对方行动；
     一方行动值耗尽后由另一方继续，双方耗尽后结束。 */
  function buildActionOrder(apA, apB, first) {
    const units = { A: Math.round(Number(apA) * 4), B: Math.round(Number(apB) * 4) };
    const perTurn = Math.max(1, Math.round(Number(RULES.apPerTurn) * 4)); // 1 点 = 4 次攻击
    const order = [];
    let actor = first === 'B' ? 'B' : 'A';
    let guard = 0;
    while ((units.A > 0 || units.B > 0) && guard < 100000) {
      guard += 1;
      if (units[actor] <= 0) { actor = actor === 'A' ? 'B' : 'A'; continue; }
      const attacks = Math.min(perTurn, units[actor]);
      for (let i = 0; i < attacks; i++) { units[actor] -= 1; order.push(actor); }
      actor = actor === 'A' ? 'B' : 'A';
    }
    return order;
  }

  function simulateRound(config, seed, options) {
    const detail = !options || options.detail !== false;
    const a = config.A, b = config.B;
    const clash = resolveClash(a, b);
    const rateInfo = resolveRates(config, clash);
    const rng = mulberry32(seed >>> 0);

    // 行动顺序由拼点胜者与行动值决定（不再随机排序）
    const order = buildActionOrder(a.ap, b.ap, clash.first);
    const apUnits = { A: Math.round(a.ap * 4), B: Math.round(b.ap * 4) }; // 以 0.25 为单位，避免浮点误差

    const pools = {
      A: { stress: HIDDEN.stress, viewers: HIDDEN.viewers },
      B: { stress: HIDDEN.stress, viewers: HIDDEN.viewers }
    };
    const summary = { A: emptySideSummary(), B: emptySideSummary() };
    const actions = [];
    let actionCount = 0;
    let aborted = false, battleOver = false, winner = null;

    for (let i = 0; i < order.length; i++) {
      const actor = order[i];
      const target = actor === 'A' ? 'B' : 'A';
      const actorRates = rateInfo.rates[actor];
      const targetRates = rateInfo.rates[target];
      const before = { stress: pools[target].stress, viewers: pools[target].viewers };
      const apCostUnits = Math.max(1, Math.round(Number(RULES.apCost) * 4));
      const apBeforeUnits = apUnits[actor];
      apUnits[actor] = Math.max(0, apUnits[actor] - apCostUnits);
      const apBefore = apBeforeUnits / 4;
      const apAfter = apUnits[actor] / 4;
      actionCount += 1;

      let dodged = false, blocked = false, crit = false, counter = false;
      let raw = 0, stressDamage = 0, normalViewers = 0, counterViewers = 0, viewerDamage = 0, combo = 0;

      // 判定顺序：目标闪避 → 目标格挡 → 攻击方会心 → 攻击方破招。
      dodged = rng() < targetRates.dodge;
      if (!dodged) {
        blocked = rng() < targetRates.block;
        if (!blocked) {
          crit = rng() < actorRates.crit;
          counter = rng() < actorRates.counter;
        }
      }

      if (dodged) {
        summary[target].counts.dodge += 1;
      } else if (blocked) {
        summary[target].counts.block += 1;
      } else {
        raw = HIDDEN.attack * (crit ? RULES.critMult : 1) * (counter ? RULES.counterMult : 1);
        stressDamage = Math.min(pools[target].stress, raw);
        pools[target].stress -= stressDamage;
        const overflow = raw - stressDamage;
        normalViewers = Math.min(pools[target].viewers, overflow);
        pools[target].viewers -= normalViewers;
        if (counter && pools[target].viewers > 0) {
          counterViewers = Math.min(pools[target].viewers, raw * RULES.counterRatio);
          pools[target].viewers -= counterViewers;
        }
        viewerDamage = normalViewers + counterViewers;
        addDamage(summary[actor].dealt, stressDamage, viewerDamage);
        addDamage(summary[target].taken, stressDamage, viewerDamage);
        if (crit) {
          summary[actor].counts.crit += 1;
          combo = RULES.comboBase;
          summary[actor].combo.total += RULES.comboBase;
          summary[actor].combo.p2 += RULES.combo2;
          summary[actor].combo.p3 += RULES.combo3;
        }
        if (counter) summary[actor].counts.counter += 1;
      }

      const after = { stress: pools[target].stress, viewers: pools[target].viewers };
      const outcome = dodged ? '闪避' : blocked ? '格挡' : (crit && counter ? '会心+破招' : crit ? '会心' : counter ? '破招' : '普通');
      const defeated = after.viewers <= 0;
      if (detail) {
        actions.push({
          index: i + 1, actor, target, outcome,
          dodged, blocked, crit, counter,
          raw, stressDamage, normalViewers, counterViewers, viewerDamage, combo,
          before, after, defeated,
          apBefore, apAfter
        });
      }

      if (defeated) {
        battleOver = true;
        winner = actor;
        aborted = i < order.length - 1;
        break;
      }
    }

    for (const side of ['A', 'B']) {
      summary[side].remaining = { stress: pools[side].stress, viewers: pools[side].viewers };
    }
    const total = {
      counts: emptyCounts(), combo: emptyCombo(), dealt: emptyDamage(), taken: emptyDamage()
    };
    for (const side of ['A', 'B']) {
      for (const k of ATTRS) total.counts[k] += summary[side].counts[k];
      for (const k of ['total', 'p2', 'p3']) total.combo[k] += summary[side].combo[k];
      for (const k of ['stress', 'viewers', 'total']) {
        total.dealt[k] += summary[side].dealt[k];
        total.taken[k] += summary[side].taken[k];
      }
    }
    summary.total = total;

    return {
      seed: seed >>> 0,
      coef: Number(config.coef),
      sides: {
        A: { attrs: clone(a.attrs), ap: a.ap, strategy: clash.aStrategy },
        B: { attrs: clone(b.attrs), ap: b.ap, strategy: clash.bStrategy }
      },
      clash,
      first: clash.first,
      baseRates: rateInfo.baseRates,
      rates: rateInfo.rates,
      rateMods: rateInfo.rateMods,
      order,
      actions,
      actionCount,
      summary,
      battleOver, winner, aborted,
      hidden: { ...HIDDEN }
    };
  }

  /* ───────────── 蒙特卡洛模拟 ───────────── */
  function simulateMany(config, n, seed) {
    const count = n === undefined ? SIMULATIONS : Number(n);
    if (!Number.isInteger(count) || count <= 0) throw new Error('模拟次数必须为正整数');
    const baseSeed = (seed === undefined ? randomSeed() : seed) >>> 0;
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    const sum = {
      counts: { total: emptyCounts(), A: emptyCounts(), B: emptyCounts() },
      combo: { total: { total: 0, p2: 0, p3: 0 }, A: { total: 0, p2: 0, p3: 0 }, B: { total: 0, p2: 0, p3: 0 } },
      dealt: { A: emptyDamage(), B: emptyDamage() },
      taken: { A: emptyDamage(), B: emptyDamage() },
      remaining: { A: { stress: 0, viewers: 0 }, B: { stress: 0, viewers: 0 } },
      actions: 0, battleOver: 0, wins: { A: 0, B: 0, none: 0 }
    };

    for (let i = 0; i < count; i++) {
      const roundSeed = (baseSeed + Math.imul(i + 1, 0x9E3779B1)) >>> 0;
      const r = simulateRound(config, roundSeed, { detail: false });
      for (const side of ['A', 'B']) {
        for (const k of ATTRS) {
          sum.counts[side][k] += r.summary[side].counts[k];
          sum.counts.total[k] += r.summary[side].counts[k];
        }
        for (const k of ['total', 'p2', 'p3']) {
          sum.combo[side][k] += r.summary[side].combo[k];
          sum.combo.total[k] += r.summary[side].combo[k];
        }
        for (const k of ['stress', 'viewers', 'total']) {
          sum.dealt[side][k] += r.summary[side].dealt[k];
          sum.taken[side][k] += r.summary[side].taken[k];
        }
        sum.remaining[side].stress += r.summary[side].remaining.stress;
        sum.remaining[side].viewers += r.summary[side].remaining.viewers;
      }
      sum.actions += r.actionCount;
      if (r.battleOver) sum.battleOver += 1;
      if (r.winner === 'A') sum.wins.A += 1;
      else if (r.winner === 'B') sum.wins.B += 1;
      else sum.wins.none += 1;
    }

    const avgDamage = (d) => ({ stress: d.stress / count, viewers: d.viewers / count, total: d.total / count });
    const avgCombo = (c) => ({ total: c.total / count, p2: c.p2 / count, p3: c.p3 / count });
    const avg = {
      counts: {},
      countsA: {},
      countsB: {},
      combo: { total: avgCombo(sum.combo.total), A: avgCombo(sum.combo.A), B: avgCombo(sum.combo.B) },
      dealt: { A: avgDamage(sum.dealt.A), B: avgDamage(sum.dealt.B) },
      taken: { A: avgDamage(sum.taken.A), B: avgDamage(sum.taken.B) },
      remaining: {
        A: { stress: sum.remaining.A.stress / count, viewers: sum.remaining.A.viewers / count },
        B: { stress: sum.remaining.B.stress / count, viewers: sum.remaining.B.viewers / count }
      },
      actions: sum.actions / count,
      battleOverRate: sum.battleOver / count,
      winRate: { A: sum.wins.A / count, B: sum.wins.B / count, none: sum.wins.none / count }
    };
    for (const k of ATTRS) {
      avg.counts[k] = sum.counts.total[k] / count;
      avg.countsA[k] = sum.counts.A[k] / count;
      avg.countsB[k] = sum.counts.B[k] / count;
    }
    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return { n: count, seed: baseSeed, avg, elapsedMs: t1 - t0 };
  }

  /* ───────────── 一回合日志 ───────────── */
  function pct(v) { return (v * 100).toFixed(1) + '%'; }
  function fmtViewer(v) { return Number.isInteger(v) ? String(v) : v.toFixed(1); }
  function fmtDamage(v) { return Number.isInteger(v) ? String(v) : v.toFixed(1); }

  function fmtAttrNum(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return String(v);
    if (Number.isInteger(n)) return String(n);
    return String(Math.round(n * 100) / 100);
  }

  function formatRateLine(report, side) {
    const mod = report.rateMods[side];
    return ATTRS.map((attr) => {
      const fin = report.rates[side][attr];
      if (mod && mod.attr === attr) {
        if (mod.kind === 'advantage') {
          return `${attrLabel(attr)} ${pct(fin)}（属性 ${fmtAttrNum(mod.rawAttr)} × ${Number(mod.attrMult).toFixed(1)}，不变）`;
        }
        return `${attrLabel(attr)} ${pct(fin)}（属性 ${fmtAttrNum(mod.rawAttr)} × ${fmtAttrNum(mod.attrMult)} = ${fmtAttrNum(mod.effectiveAttr)}，被压制）`;
      }
      return `${attrLabel(attr)} ${pct(fin)}`;
    }).join(' ｜ ');
  }

  function formatActionLog(act) {
    const actor = sideLabel(act.actor), target = sideLabel(act.target);
    const apNote = act.apBefore === undefined ? '' : `（${actor}行动值 ${fmtAttrNum(act.apBefore)} → ${fmtAttrNum(act.apAfter)}）`;
    const head = `[${String(act.index).padStart(2, '0')}] ${actor} → ${target}${apNote}：`;
    if (act.dodged) {
      return `${head}闪避！本次伤害完全无效（${target} 抗压 ${fmtDamage(act.before.stress)} / 同接 ${fmtViewer(act.before.viewers)} 不变）`;
    }
    if (act.blocked) {
      return `${head}格挡！本次伤害完全无效（${target} 抗压 ${fmtDamage(act.before.stress)} / 同接 ${fmtViewer(act.before.viewers)} 不变）`;
    }
    const formula = `基础 ${act.raw / (act.crit ? RULES.critMult : 1) / (act.counter ? RULES.counterMult : 1)}${act.crit ? ' × 会心 1.5' : ''}${act.counter ? ' × 破招 1.0' : ''} = ${fmtDamage(act.raw)}`;
    const parts = [`${head}${act.outcome}！${formula}`];
    parts.push(`抗压 -${fmtDamage(act.stressDamage)}（${fmtDamage(act.before.stress)} → ${fmtDamage(act.after.stress)}）`);
    const overflow = act.raw - act.stressDamage;
    if (act.normalViewers > 0) {
      parts.push(`溢出 ${fmtDamage(overflow)} → 同接 -${fmtDamage(act.normalViewers)}（${fmtViewer(act.before.viewers)} → ${fmtViewer(act.before.viewers - act.normalViewers)}）`);
    } else if (overflow > 0) {
      parts.push(`溢出 ${fmtDamage(overflow)}，但${target}同接已为 0`);
    } else {
      parts.push('无溢出伤害');
    }
    if (act.counter) {
      if (act.counterViewers > 0) {
        const pre = act.before.viewers - act.normalViewers;
        parts.push(`破招追加 ${fmtDamage(act.raw * RULES.counterRatio)}（同接 ${fmtViewer(pre)} → ${fmtViewer(act.after.viewers)}）`);
      } else if (act.counterViewers === 0 && act.after.viewers > 0) {
        parts.push('破招追加 0（目标同接已为 0）');
      }
    }
    if (act.crit) {
      parts.push(`会心额外连携值 +${RULES.comboBase}（2号位 +${RULES.combo2} / 3号位 +${RULES.combo3}）`);
    }
    if (act.defeated) parts.push(`${target}同接归零，出局`);
    return parts.join('；');
  }

  function formatSideSummaryLine(report, side) {
    const s = report.summary[side];
    return `${sideLabel(side)}：造成 抗压 ${fmtDamage(s.dealt.stress)} / 同接 ${fmtDamage(s.dealt.viewers)} / 合计 ${fmtDamage(s.dealt.total)}；受到 抗压 ${fmtDamage(s.taken.stress)} / 同接 ${fmtDamage(s.taken.viewers)} / 合计 ${fmtDamage(s.taken.total)}；剩余 抗压 ${fmtDamage(s.remaining.stress)} / 同接 ${fmtViewer(s.remaining.viewers)}`;
  }
  function formatSideTriggerLine(report, side) {
    const s = report.summary[side];
    return `${sideLabel(side)}：会心 ${s.counts.crit} 次、格挡 ${s.counts.block} 次、闪避 ${s.counts.dodge} 次、破招 ${s.counts.counter} 次；会心额外连携值合计 ${s.combo.total}（2号位 +${s.combo.p2} / 3号位 +${s.combo.p3}）`;
  }

  function formatRoundLog(report) {
    const a = report.sides.A, b = report.sides.B;
    const L = [];
    L.push('════════ 一回合战斗记录 ════════');
    L.push(`回合种子：${report.seed}`);
    L.push(`概率系数：${report.coef}`);
    L.push('');
    const clash = report.clash;
    L.push('【策略对抗（拼点）】');
    L.push(`我方：${attrLabel(clash.aStrategy)} 属性 ${fmtAttrNum(clash.aAttr)}${clash.advantage === 'A' ? ` × ${fmtAttrNum(clash.aMult)}（克制方拼点加成）` : ''} = 对抗值 ${fmtAttrNum(clash.aValue)}`);
    L.push(`敌方：${attrLabel(clash.bStrategy)} 属性 ${fmtAttrNum(clash.bAttr)}${clash.advantage === 'B' ? ` × ${fmtAttrNum(clash.bMult)}（克制方拼点加成）` : ''} = 对抗值 ${fmtAttrNum(clash.bValue)}`);
    L.push(`关系：${clash.reason}`);
    if (clash.advantage) {
      const adv = clash.advantage;
      const sup = adv === 'A' ? 'B' : 'A';
      const advAttr = clash[adv === 'A' ? 'aStrategy' : 'bStrategy'];
      const supAttr = clash[sup === 'A' ? 'aStrategy' : 'bStrategy'];
      L.push(`触发概率中的属性值：优势方 ${sideLabel(adv)}「${attrLabel(advAttr)}」× 1.0（不变）；被压制方 ${sideLabel(sup)}「${attrLabel(supAttr)}」× ${fmtAttrNum(1 - RULES.suppress)}（1 − ${RULES.suppress}）；其他属性不变`);
    } else {
      L.push('触发概率中的属性值：无克制关系，双方属性均不变');
    }
    L.push(`拼点结果：${clash.outcome}`);
    L.push('');
    L.push('【本回合生效触发率】');
    L.push(`我方：${formatRateLine(report, 'A')}`);
    L.push(`敌方：${formatRateLine(report, 'B')}`);
    L.push('');
    L.push('【行动顺序】');
    L.push(`行动值：我方 ${a.ap} / 敌方 ${b.ap}；每次攻击 -${RULES.apCost} 行动值，行动值整数位每减少 1（${Math.round(RULES.apPerTurn / RULES.apCost)} 次攻击）换对方行动`);
    L.push(`先手：${sideLabel(report.first)}（${clash.tie ? '拼点平手' : '拼点胜利'}）`);
    const runs = [];
    for (const s of report.order) {
      if (runs.length && runs[runs.length - 1].side === s) runs[runs.length - 1].n += 1;
      else runs.push({ side: s, n: 1 });
    }
    L.push(`共 ${report.order.length} 次行动：${runs.length ? runs.map((r) => `${sideLabel(r.side)}×${r.n}`).join(' → ') : '无'}`);
    L.push('');
    L.push('【逐次行动】');
    if (!report.actions.length) {
      L.push('双方行动值均为 0，本回合没有任何行动。');
    } else {
      let prev = null;
      for (const act of report.actions) {
        if (prev && prev.actor !== act.actor) {
          L.push(`—— 换 ${sideLabel(act.actor)} 行动（${sideLabel(prev.actor)}行动值 ${fmtAttrNum(prev.apAfter)}）——`);
        }
        L.push(formatActionLog(act));
        prev = act;
      }
    }
    L.push('');
    L.push('【回合小结】');
    L.push(formatSideSummaryLine(report, 'A'));
    L.push(formatSideTriggerLine(report, 'A'));
    L.push(formatSideSummaryLine(report, 'B'));
    L.push(formatSideTriggerLine(report, 'B'));
    const t = report.summary.total;
    L.push(`合计：造成 抗压 ${fmtDamage(t.dealt.stress)} / 同接 ${fmtDamage(t.dealt.viewers)} / 合计 ${fmtDamage(t.dealt.total)}；受到 抗压 ${fmtDamage(t.taken.stress)} / 同接 ${fmtDamage(t.taken.viewers)} / 合计 ${fmtDamage(t.taken.total)}；会心额外连携值 ${t.combo.total}（2号位 +${t.combo.p2} / 3号位 +${t.combo.p3}）`);
    L.push('');
    L.push('【回合结果】');
    if (report.battleOver) {
      const loser = report.winner === 'A' ? 'B' : 'A';
      const left = report.order.length - report.actions.length;
      L.push(`${sideLabel(report.winner)} 将 ${sideLabel(loser)} 同接打至 0，战斗提前结束${left > 0 ? `；剩余 ${left} 次行动作废` : ''}。`);
    } else if (!report.order.length) {
      L.push('双方行动值均为 0，本回合未发生战斗。');
    } else {
      L.push('本回合结束，双方同接均未归零，未分胜负。');
    }
    return L.join('\n');
  }

  /* ───────────── 页面 UI ───────────── */
  let initialized = false;
  let ui = null;

  function inputHtml(sideKey) {
    const meta = SIDE_META[sideKey];
    const def = defaultSide();
    const rows = ATTRS.map((attr) => {
      const label = attrLabel(attr);
      const aid = `cricket${sideKey}_attr_${attr}`;
      return `
        <div class="cricket-row" data-attr="${attr}">
          <label for="${aid}"><i class="cricket-attr-dot dot-${attr}"></i>${label}</label>
          <input id="${aid}" data-side="${sideKey}" data-group="attr" data-attr="${attr}" type="number" inputmode="numeric" min="${ATTR_MIN}" max="${ATTR_MAX}" step="1" value="${def.attrs[attr]}" autocomplete="off" aria-label="${meta.label} ${label}属性值">
        </div>`;
    }).join('');
    return `
      <div class="cricket-side-head">
        <span class="cricket-side-badge">${meta.badge}</span>
        <div class="cricket-side-title">
          <h3>${meta.label}<span class="cricket-side-sub">${sideKey === 'A' ? '挑战方' : '守擂方'}</span></h3>
          <p>属性值决定策略对抗与触发概率：拼点胜者先行动，克制方拼点属性 ×2.0，被克制方触发概率属性 ×0.7（战斗属性本身不变）。</p>
        </div>
      </div>
      <div class="cricket-fields">
        ${rows}
        <div class="cricket-row cricket-row-ap">
          <label for="cricket${sideKey}_ap"><i class="cricket-attr-dot dot-ap"></i>行动值</label>
          <input id="cricket${sideKey}_ap" data-side="${sideKey}" data-group="ap" type="number" inputmode="numeric" min="${AP_MIN}" max="${AP_MAX}" step="1" value="${def.ap}" autocomplete="off" aria-label="${meta.label} 行动值">
          <span class="cricket-ap-hint">每次攻击 -0.25 行动值（1 点 = 4 次攻击）</span>
        </div>
      </div>`;
  }

  function readRawSide(sideKey) {
    const raw = { attrs: {}, ap: '' };
    const rootEl = sideKey === 'A' ? ui.sideA : ui.sideB;
    rootEl.querySelectorAll('input[data-group]').forEach((inp) => {
      const g = inp.dataset.group;
      if (g === 'attr') raw.attrs[inp.dataset.attr] = inp.value;
      else if (g === 'ap') raw.ap = inp.value;
    });
    return raw;
  }

  function clearInvalid() {
    if (ui.form) ui.form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.removeAttribute('aria-invalid'));
    if (ui.simCount) ui.simCount.removeAttribute('aria-invalid');
  }
  function showError(errors) {
    clearInvalid();
    for (const err of errors) {
      const el = err.id && document.getElementById(err.id);
      if (el) el.setAttribute('aria-invalid', 'true');
    }
    ui.error.hidden = false;
    ui.error.textContent = '请修正以下输入：\n' + errors.map((e) => '· ' + e.text).join('\n');
  }
  function hideError() {
    ui.error.hidden = true;
    ui.error.textContent = '';
    clearInvalid();
  }

  function f2(v) { return (Number(v) || 0).toFixed(2); }

  function buildSummaryHtml(sim) {
    const avg = sim.avg;
    const triggerRows = ['crit', 'block', 'dodge', 'counter'].map((k) => {
      const cap = k.charAt(0).toUpperCase() + k.slice(1);
      return `<tr data-trigger="${k}">
        <th scope="row"><i class="cricket-attr-dot dot-${k}"></i>${attrLabel(k)}</th>
        <td class="cricket-num cricket-total" id="cricketAvg${cap}" data-metric="count-${k}-total">${f2(avg.counts[k])}</td>
        <td class="cricket-num" data-metric="count-${k}-A">${f2(avg.countsA[k])}</td>
        <td class="cricket-num" data-metric="count-${k}-B">${f2(avg.countsB[k])}</td>
      </tr>`;
    }).join('');

    const damageRows = [
      ['dealt-A', '我方造成', '造成'], ['taken-A', '我方受到', '受到'],
      ['dealt-B', '敌方造成', '造成'], ['taken-B', '敌方受到', '受到']
    ].map(([key, label, sideWord]) => {
      const [kind, side] = key.split('-');
      const d = avg[kind][side];
      return `<tr data-damage="${key}">
        <th scope="row"><span class="cricket-side-tag tag-${side}">${side}</span>${label}</th>
        <td class="cricket-num" data-metric="${key}-stress">${f2(d.stress)}</td>
        <td class="cricket-num" data-metric="${key}-viewers">${f2(d.viewers)}</td>
        <td class="cricket-num cricket-total" data-metric="${key}-total">${f2(d.total)}</td>
      </tr>`;
    }).join('');

    const winPct = (v) => (v * 100).toFixed(1) + '%';
    return `
      <div class="cricket-stat-block">
        <div class="cricket-block-head">
          <h4>平均触发次数 <span>每回合 · 合计 / 我方 / 敌方</span></h4>
        </div>
        <div class="cricket-table-wrap">
          <table class="cricket-table cricket-trigger-table">
            <thead><tr><th scope="col">触发</th><th scope="col">合计</th><th scope="col">我方</th><th scope="col">敌方</th></tr></thead>
            <tbody>${triggerRows}</tbody>
          </table>
        </div>
      </div>

      <div class="cricket-stat-block">
        <div class="cricket-block-head">
          <h4>会心额外连携值 <span>每次会心 +20（2号位 +12 / 3号位 +8）</span></h4>
        </div>
        <div class="cricket-combo-grid">
          <div class="cricket-combo-main">
            <span class="cricket-combo-label">每回合合计</span>
            <strong id="cricketAvgCombo" data-metric="combo-total">${f2(avg.combo.total.total)}</strong>
          </div>
          <div class="cricket-combo-cell"><span>2号位</span><b id="cricketAvgCombo2" data-metric="combo-p2">${f2(avg.combo.total.p2)}</b></div>
          <div class="cricket-combo-cell"><span>3号位</span><b id="cricketAvgCombo3" data-metric="combo-p3">${f2(avg.combo.total.p3)}</b></div>
          <div class="cricket-combo-cell"><span>我方</span><b id="cricketAvgComboA" data-metric="combo-A">${f2(avg.combo.A.total)}</b></div>
          <div class="cricket-combo-cell"><span>敌方</span><b id="cricketAvgComboB" data-metric="combo-B">${f2(avg.combo.B.total)}</b></div>
        </div>
      </div>

      <div class="cricket-stat-block">
        <div class="cricket-block-head">
          <h4>平均造成 / 受到的抗压与同接 <span>每回合平均</span></h4>
        </div>
        <div class="cricket-table-wrap">
          <table class="cricket-table cricket-damage-table">
            <thead><tr><th scope="col">伤害</th><th scope="col">抗压</th><th scope="col">同接</th><th scope="col">合计</th></tr></thead>
            <tbody>${damageRows}</tbody>
          </table>
        </div>
      </div>

      <div class="cricket-footnote">
        <span>平均出手 <b data-metric="actions">${f2(avg.actions)}</b> 次</span>
        <span>同接归零提前结束 <b data-metric="battleOverRate">${winPct(avg.battleOverRate)}</b></span>
        <span>我方胜率 <b data-metric="winRateA">${winPct(avg.winRate.A)}</b></span>
        <span>敌方胜率 <b data-metric="winRateB">${winPct(avg.winRate.B)}</b></span>
        <span>样本 <b>${sim.n.toLocaleString('en-US')}</b> 场</span>
        <span>引擎耗时 <b data-metric="elapsedMs">${f2(sim.elapsedMs)}</b> ms</span>
      </div>`;
  }

  function runBattle() {
    if (!ui) return null;
    const checks = ['A', 'B'].map((side) => validateSide(side, readRawSide(side)));
    const coefCheck = validateCoef(ui.coef ? ui.coef.value : COEF_DEFAULT);
    const simCheck = validateSimCount(ui.simCount ? ui.simCount.value : SIMULATIONS);
    const errors = [...coefCheck.errors, ...checks.flatMap((c) => c.errors), ...simCheck.errors];
    if (errors.length) {
      showError(errors);
      return null;
    }
    hideError();
    const config = { coef: coefCheck.value, A: checks[0].value, B: checks[1].value };
    const roundSeed = randomSeed();
    const simSeed = randomSeed();
    const round = simulateRound(config, roundSeed);
    const sim = simulateMany(config, simCheck.value, simSeed);

    ui.log.textContent = formatRoundLog(round);
    ui.logSeed.textContent = `回合种子 ${roundSeed}`;
    ui.simSeed.textContent = `模拟种子 ${simSeed}`;
    ui.summary.innerHTML = buildSummaryHtml(sim);
    ui.placeholder.hidden = true;
    ui.results.hidden = false;
    ui.last = { config, round, sim };
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof ui.results.scrollIntoView === 'function') {
      try { ui.results.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } catch (_) { /* 忽略 */ }
    }
    return ui.last;
  }

  function resetCricket() {
    if (!ui) return;
    if (ui.coef) ui.coef.value = String(COEF_DEFAULT);
    ['A', 'B'].forEach((side) => {
      const rootEl = side === 'A' ? ui.sideA : ui.sideB;
      rootEl.querySelectorAll('input[data-group]').forEach((inp) => {
        inp.value = inp.dataset.group === 'ap' ? defaultSide().ap : defaultSide().attrs[inp.dataset.attr];
      });
    });
    if (ui.simCount) ui.simCount.value = String(SIMULATIONS);
    hideError();
    ui.results.hidden = true;
    ui.placeholder.hidden = false;
    ui.log.textContent = '';
    ui.summary.innerHTML = '';
    ui.last = null;
  }

  function init() {
    if (initialized) return;
    const form = document.getElementById('cricketForm');
    if (!form) return;
    initialized = true;
    ui = {
      form,
      coef: document.getElementById('cricketProbCoef'),
      sideA: document.getElementById('cricketSideA'),
      sideB: document.getElementById('cricketSideB'),
      error: document.getElementById('cricketError'),
      placeholder: document.getElementById('cricketPlaceholder'),
      results: document.getElementById('cricketResults'),
      log: document.getElementById('cricketLog'),
      logSeed: document.getElementById('cricketLogSeed'),
      simSeed: document.getElementById('cricketSimSeed'),
      simCount: document.getElementById('cricketSimCount'),
      summary: document.getElementById('cricketSummary'),
      btnReset: document.getElementById('btnCricketReset'),
      last: null
    };
    ui.sideA.innerHTML = inputHtml('A');
    ui.sideB.innerHTML = inputHtml('B');
    if (ui.simCount) {
      if (!ui.simCount.value) ui.simCount.value = String(SIMULATIONS);
      ui.simCount.addEventListener('input', () => {
        ui.simCount.removeAttribute('aria-invalid');
        if (ui.error && !ui.error.hidden) { ui.error.hidden = true; ui.error.textContent = ''; }
      });
      ui.simCount.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); runBattle(); }
      });
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); runBattle(); });
    form.addEventListener('input', (e) => {
      if (e.target && e.target.matches && e.target.matches('input[data-group], #cricketProbCoef')) {
        e.target.removeAttribute('aria-invalid');
        if (!ui.error.hidden) { ui.error.hidden = true; ui.error.textContent = ''; }
      }
    });
    if (ui.btnReset) ui.btnReset.addEventListener('click', resetCricket);
  }

  return {
    ATTRS, ATTR_LABELS, COUNTERS, SIDE_META, HIDDEN, RULES, SIMULATIONS, SIM_MIN, SIM_MAX,
    ATTR_MIN, ATTR_MAX, COEF_DEFAULT, COEF_MIN, COEF_MAX, AP_MIN, AP_MAX,
    defaultSide, defaultConfig,
    mulberry32, randomSeed, pickStrategy, resolveClash, triggerProbability, effectiveSuppressedAttr, resolveRates, buildActionOrder, validateSide, validateCoef, validateSimCount,
    simulateRound, simulateMany, formatRoundLog,
    init, resetCricket, runBattle,
    getUI: () => ui
  };
});
