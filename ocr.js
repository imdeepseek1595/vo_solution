/* 芯盒战术棋盘 · 截图识别（本地 Tesseract.js OCR）
 * 流程：图片规范化 → 右侧白色卡牌连通域检测 → 卡名条带多配置 OCR → 卡库模糊匹配；
 *       全图 2× OCR → 解析「养成属性」中的 意志 / 逻辑 / 感知。
 * 不做任何联网请求：引擎与语言包均来自 ./vendor/tesseract/。
 */
(function () {
  'use strict';

  const REF_W = 1278; // 实验用参考宽度：1278×588 的游戏横屏截图
  const TESS_BASE = new URL('vendor/tesseract/', location.href).href;
  const CAT_KEY = { 1: 'block', 2: 'dodge', 3: 'crit', 4: 'break' };
  const ATTR_KEYS = ['will', 'logic', 'perception'];
  const ATTR_NAMES = { will: '意志', logic: '逻辑', perception: '感知' };
  const ROLE_OPTS = [['role1', '角色1'], ['role2', '角色2'], ['role3', '角色3']];
  const ROLE_NAMES = { role1: '角色1', role2: '角色2', role3: '角色3' };
  const ATTR_CAP = 9999;

  /* 卡名条带 OCR 配置：primary 命中度高时跳过其余；否则逐个尝试并取最佳 */
  const BAND_CONFIGS = [
    { top: 0.72, width: 396, pad: 24, smooth: 'high', gray: false },
    { top: 0.76, width: 528, pad: 0, smooth: 'high', gray: false },
    { top: 0.72, width: 528, pad: 24, smooth: 'high', gray: false },
    { top: 0.72, width: 396, pad: 24, smooth: 'low', gray: false },
    { top: 0.72, width: 396, pad: 24, smooth: 'high', gray: true },
    { top: 0.76, width: 528, pad: 0, smooth: 'high', gray: true },
  ];

  /* ───────────── 小工具 ───────────── */
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function getCards() {
    return (window.CHESS_DATA && Array.isArray(window.CHESS_DATA.cards)) ? window.CHESS_DATA.cards : [];
  }

  function psmValue(name) {
    const P = (window.Tesseract && window.Tesseract.PSM) || { AUTO: '3', SINGLE_LINE: '7' };
    return P[name] || (name === 'SINGLE_LINE' ? '7' : '3');
  }

  /* ───────────── Tesseract 引擎（延迟加载，本地资源） ───────────── */
  let libPromise = null;
  let workerPromise = null;
  let activeLogger = null;

  function loadLib() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (libPromise) return libPromise;
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TESS_BASE + 'tesseract.min.js';
      s.async = true;
      s.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error('OCR 引擎加载失败'));
      };
      s.onerror = () => reject(new Error('无法加载本地 OCR 引擎，请确认通过本地 HTTP 服务打开页面且 vendor/tesseract 文件完整'));
      document.head.appendChild(s);
    }).catch((err) => { libPromise = null; throw err; });
    return libPromise;
  }

  function ensureWorker(onPhase) {
    if (!workerPromise) {
      if (onPhase) onPhase({ phase: 'engine', label: '加载本地 OCR 引擎（首次需要几秒）…', pct: 0.03 });
      workerPromise = (async () => {
        if (location.protocol === 'file:') {
          throw new Error('截图识别需要通过本地 HTTP 服务打开页面（例如在 html 目录运行 python3 -m http.server 8765，再访问 http://127.0.0.1:8765/）');
        }
        const T = await loadLib();
        const worker = await T.createWorker('chi_sim+eng', 1, {
          workerPath: TESS_BASE + 'worker.min.js',
          corePath: TESS_BASE,
          langPath: TESS_BASE + 'lang',
          gzip: true,
          cacheMethod: 'none',
          workerBlobURL: false,
          logger: (m) => { if (activeLogger) activeLogger(m); },
        });
        return worker;
      })().catch((err) => { workerPromise = null; throw err; });
    }
    return workerPromise;
  }

  async function recognizeWithProgress(worker, image, onLog) {
    activeLogger = onLog || null;
    try {
      return await worker.recognize(image);
    } finally {
      activeLogger = null;
    }
  }

  /* ───────────── 图像基础处理 ───────────── */
  function loadImageElement(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片解码失败，请换一张 PNG / JPG 截图'));
      img.src = url;
    });
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function makeCanonical(img) {
    const W = img.naturalWidth || img.width;
    const H = img.naturalHeight || img.height;
    if (!W || !H) throw new Error('图片尺寸无效');
    const cw = REF_W;
    const ch = Math.max(1, Math.round(H * REF_W / W));
    const canvas = makeCanvas(cw, ch);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, W, H, 0, 0, cw, ch);
    return canvas;
  }

  function makeThumb(canonical) {
    const tw = 220;
    const th = Math.max(1, Math.round(canonical.height * tw / canonical.width));
    const c = makeCanvas(tw, th);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canonical, 0, 0, canonical.width, canonical.height, 0, 0, tw, th);
    try { return c.toDataURL('image/jpeg', 0.72); } catch (e) { return ''; }
  }

  /* ───────────── 右侧持有心得卡：白色方块检测（连通域） ───────────── */
  function detectHeldCardRects(canvas) {
    const W = canvas.width, H = canvas.height;
    const x0 = Math.floor(W * 0.70); // 右侧面板
    const w = W - x0;
    if (w < 20) return [];
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let imgData;
    try { imgData = ctx.getImageData(x0, 0, w, H); } catch (e) { return []; }
    const px = imgData.data;
    const mask = new Uint8Array(w * H);
    const WHITE = 170;
    for (let y = 0; y < H; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = (row + x) * 4;
        if (px[i] >= WHITE && px[i + 1] >= WHITE && px[i + 2] >= WHITE) mask[row + x] = 1;
      }
    }
    const queue = new Int32Array(w * H);
    const minSize = Math.max(28, Math.round(W * 0.030));
    const maxSize = Math.round(W * 0.082);
    const rects = [];
    for (let start = 0; start < mask.length; start++) {
      if (mask[start] !== 1) continue;
      let head = 0, tail = 0;
      queue[tail++] = start;
      mask[start] = 2;
      let minX = w, maxX = 0, minY = H, maxY = 0, count = 0;
      while (head < tail) {
        const p = queue[head++];
        const y = Math.floor(p / w), x = p - y * w;
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x > 0 && mask[p - 1] === 1) { mask[p - 1] = 2; queue[tail++] = p - 1; }
        if (x < w - 1 && mask[p + 1] === 1) { mask[p + 1] = 2; queue[tail++] = p + 1; }
        if (y > 0 && mask[p - w] === 1) { mask[p - w] = 2; queue[tail++] = p - w; }
        if (y < H - 1 && mask[p + w] === 1) { mask[p + w] = 2; queue[tail++] = p + w; }
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      if (bw < minSize || bw > maxSize || bh < minSize || bh > maxSize) continue;
      const ar = bw / bh;
      if (ar < 0.76 || ar > 1.32) continue;
      const fill = count / (bw * bh);
      if (fill < 0.28) continue;
      rects.push({ x: x0 + minX, y: minY, w: bw, h: bh });
    }
    rects.sort((a, b) => (a.y - b.y) || (a.x - b.x));
    return rects;
  }

  /* ───────────── 卡名 OCR + 卡库模糊匹配 ───────────── */
  function renderBand(canvas, rect, cfg) {
    const top = rect.y + Math.floor(rect.h * 0.0); // 预留：rect 可能略高于实际方块
    const sy = top + Math.floor(rect.h * cfg.top);
    const sh = Math.max(6, rect.y + rect.h - sy);
    const sw = rect.w;
    const bh = Math.max(8, Math.round(sh * cfg.width / sw));
    const band = makeCanvas(cfg.width, bh);
    const bctx = band.getContext('2d', { willReadFrequently: true });
    bctx.imageSmoothingEnabled = cfg.smooth !== 'off';
    bctx.imageSmoothingQuality = cfg.smooth === 'low' ? 'low' : 'high';
    bctx.drawImage(canvas, rect.x, sy, sw, sh, 0, 0, cfg.width, bh);
    if (cfg.gray) {
      const d = bctx.getImageData(0, 0, cfg.width, bh);
      const a = d.data;
      let mn = 255, mx = 0;
      for (let i = 0; i < a.length; i += 4) {
        const g = Math.round(0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]);
        a[i] = a[i + 1] = a[i + 2] = g;
        if (g < mn) mn = g;
        if (g > mx) mx = g;
      }
      if (mx > mn) {
        const k = 255 / (mx - mn);
        for (let i = 0; i < a.length; i += 4) {
          const v = clampNum(Math.round((a[i] - mn) * k), 0, 255);
          a[i] = a[i + 1] = a[i + 2] = v;
        }
      }
      bctx.putImageData(d, 0, 0);
    }
    if (!cfg.pad) return band;
    // 与实验一致：用缩放后首行各通道最小值作为四周纯色留白（通常为白色边框 → 白边）
    const row = bctx.getImageData(0, 0, cfg.width, 1).data;
    let r = 255, g = 255, b = 255;
    for (let i = 0; i < cfg.width; i++) {
      r = Math.min(r, row[i * 4]);
      g = Math.min(g, row[i * 4 + 1]);
      b = Math.min(b, row[i * 4 + 2]);
    }
    const out = makeCanvas(cfg.width + 2 * cfg.pad, bh + 2 * cfg.pad);
    const octx = out.getContext('2d');
    octx.fillStyle = `rgb(${r},${g},${b})`;
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(band, cfg.pad, cfg.pad);
    return out;
  }

  function normalizeName(s) { return String(s || '').replace(/[^\u4e00-\u9fa5]/g, ''); }

  function lcsLen(a, b) {
    const m = a.length, n = b.length;
    if (!m || !n) return 0;
    let prev = new Uint16Array(n + 1);
    let cur = new Uint16Array(n + 1);
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        cur[j] = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
      }
      const t = prev; prev = cur; cur = t;
      cur.fill(0);
    }
    return prev[n];
  }

  function matchCardName(text, cards) {
    const list = cards || getCards();
    const t = normalizeName(text);
    if (t.length < 2) return null;
    let exact = null;
    for (const c of list) {
      if (t.includes(c.name) && (!exact || c.name.length > exact.name.length)) exact = c;
    }
    if (exact) return { card: exact, score: 1, exact: true };
    let best = null, bestScore = 0;
    for (const c of list) {
      const l = lcsLen(t, c.name);
      const score = (2 * l) / (t.length + c.name.length);
      if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && best && t.length === c.name.length && t.length !== best.name.length)) {
        bestScore = score; best = c;
      }
    }
    if (best && bestScore >= 0.5) return { card: best, score: bestScore, exact: false };
    return null;
  }

  async function recognizeTile(worker, canvas, rect, onPhase) {
    let best = null; // { card, score, conf, raw }
    let bestRaw = '';
    for (let ci = 0; ci < BAND_CONFIGS.length; ci++) {
      if (onPhase) onPhase(ci);
      const cfg = BAND_CONFIGS[ci];
      const band = renderBand(canvas, rect, cfg);
      await worker.setParameters({ tessedit_pageseg_mode: psmValue('SINGLE_LINE') });
      const { data } = await recognizeWithProgress(worker, band, null);
      const raw = String(data.text || '').replace(/\s+/g, '').trim();
      const conf = Number(data.confidence) || 0;
      const m = matchCardName(raw);
      if (raw.length > bestRaw.length) bestRaw = raw;
      const attempt = { card: m ? m.card : null, score: m ? m.score : 0, conf, raw };
      if (!best || attempt.score > best.score + 1e-9 || (Math.abs(attempt.score - best.score) <= 1e-9 && attempt.conf > best.conf)) best = attempt;
      if (best.card && best.score >= 0.85) break;
    }
    if (best && best.card) {
      const c = best.card;
      return {
        cardId: c.id, name: c.name, tagId: c.tagId, tag: c.tag, rarityId: c.rarityId, rarity: c.rarity,
        rarityColor: c.rarityColor || '#9fb1c5', score: best.score, raw: best.raw, conf: best.conf,
      };
    }
    return { card: null, raw: bestRaw, conf: best ? best.conf : 0 };
  }

  /* ───────────── 角色养成属性：全图 2× OCR + 解析 ───────────── */
  function parseAttrs(text) {
    const src = String(text || '').replace(/\r/g, '');
    const attrs = { will: null, logic: null, perception: null };
    let scope = src;
    const s0 = src.indexOf('养成属性');
    const s1 = src.indexOf('角色属性');
    if (s0 >= 0) scope = src.slice(s0, s1 > s0 ? s1 : src.length);
    const scanGrades = (str) => {
      const out = [];
      const re = /([A-Ga-g])\s*[+＋]?\s*[（(]\s*(\d{1,4})\s*[）)]/g;
      let m;
      while ((m = re.exec(str))) {
        const n = parseInt(m[2], 10);
        if (Number.isFinite(n) && n <= ATTR_CAP) out.push(n);
      }
      return out;
    };
    let toks = scanGrades(scope);
    if (toks.length < 3) {
      const all = scanGrades(src);
      // 以 scope 中的结果为前缀，尽量补全
      if (all.length >= 3) toks = all;
    }
    if (toks.length >= 3) {
      attrs.will = clampNum(toks[0], 0, ATTR_CAP);
      attrs.logic = clampNum(toks[1], 0, ATTR_CAP);
      attrs.perception = clampNum(toks[2], 0, ATTR_CAP);
    }
    const lines = src.split('\n').map((s) => s.trim()).filter(Boolean);
    for (const key of ATTR_KEYS) {
      if (attrs[key] !== null) continue;
      const line = lines.find((l) => l.includes(ATTR_NAMES[key]));
      if (!line) continue;
      let mm = /[（(]\s*(\d{1,4})\s*[）)]/.exec(line);
      if (!mm) mm = /[:：]\s*(?:[A-Ga-g][+＋]?\s*)?(\d{1,4})\b/.exec(line);
      if (mm) attrs[key] = clampNum(parseInt(mm[1], 10), 0, ATTR_CAP);
    }
    return attrs;
  }

  async function recognizeAttrs(worker, canonical, onLog) {
    const up = makeCanvas(canonical.width * 2, canonical.height * 2);
    const ctx = up.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canonical, 0, 0, canonical.width, canonical.height, 0, 0, up.width, up.height);
    await worker.setParameters({ tessedit_pageseg_mode: psmValue('AUTO') });
    const { data } = await recognizeWithProgress(worker, up, onLog);
    return { raw: String(data.text || ''), attrs: parseAttrs(data.text) };
  }

  /* ───────────── 单张图片识别（供 UI 与测试调用） ───────────── */
  async function recognizeBlob(blob, onProgress) {
    const emit = (p) => { if (typeof onProgress === 'function') onProgress(p); };
    emit({ phase: 'decode', label: '读取图片…', pct: 0.03 });
    const url = URL.createObjectURL(blob);
    let img;
    try {
      img = await loadImageElement(url);
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
    const canonical = makeCanonical(img);
    URL.revokeObjectURL(url);
    const thumb = makeThumb(canonical);
    const worker = await ensureWorker(emit);
    const rects = detectHeldCardRects(canonical);
    const cards = [];
    const unmatched = [];
    for (let i = 0; i < rects.length; i++) {
      const total = rects.length;
      emit({ phase: 'cards', label: `识别心得卡 ${i + 1}/${total}`, pct: 0.18 + 0.45 * (i / total) });
      try {
        const r = await recognizeTile(worker, canonical, rects[i], (ci) => {
          emit({ phase: 'cards', label: `识别心得卡 ${i + 1}/${total}（方案 ${ci + 1}）`, pct: 0.18 + 0.45 * ((i + ci / BAND_CONFIGS.length) / total) });
        });
        if (r.cardId) cards.push(r); else unmatched.push(r.raw || '');
      } catch (e) {
        unmatched.push('');
      }
    }
    emit({ phase: 'attrs', label: '识别角色属性…', pct: 0.65 });
    const attr = await recognizeAttrs(worker, canonical, (m) => {
      if (m && m.status === 'recognizing text') {
        emit({ phase: 'attrs', label: '识别角色属性…', pct: 0.65 + 0.33 * (Number(m.progress) || 0) });
      }
    });
    emit({ phase: 'done', label: '识别完成', pct: 1 });
    return { cards, unmatched, attrs: attr.attrs, attrRaw: attr.raw, tileCount: rects.length, width: canonical.width, height: canonical.height, thumb };
  }

  /* ───────────── 截图识别弹窗 UI ───────────── */
  let ocrModal = null;
  const ocrState = { items: [], busy: false, seq: 0 };
  const $ = (id) => document.getElementById(id);

  function setProgress(label, pct) {
    const prog = $('ocrProgress'); if (!prog) return;
    prog.hidden = false;
    $('ocrProgressText').textContent = label || '识别中…';
    const p = clampNum(Math.round(Number(pct) || 0), 0, 100);
    $('ocrProgressPct').textContent = p + '%';
    $('ocrProgressFill').style.width = p + '%';
  }
  function hideProgress() {
    const prog = $('ocrProgress'); if (!prog) return;
    prog.hidden = true;
  }
  function setOcrMsg(text, type) {
    const el = $('ocrMsg'); if (!el) return;
    el.hidden = !text;
    el.textContent = text || '';
    el.className = 'ocr-msg' + (type ? ' ' + type : '');
  }

  function updateOcrSummary() {
    const el = $('ocrSummary'); const apply = $('ocrApply');
    if (!el) return;
    const done = ocrState.items.filter((it) => it.status === 'done');
    if (!ocrState.items.length) { el.textContent = '尚未识别'; apply.disabled = true; return; }
    if (ocrState.busy && !done.length) { el.textContent = '识别中…'; apply.disabled = true; return; }
    let cardSel = 0;
    let attrItems = 0;
    done.forEach((it) => {
      cardSel += (it.cards || []).filter((c) => c.checked).length;
      if (it.attrs && ATTR_KEYS.some((k) => it.attrs[k] != null)) attrItems++;
    });
    const parts = [];
    if (cardSel) parts.push(`${cardSel} 张卡牌`);
    if (attrItems) parts.push(`${attrItems} 组属性`);
    el.textContent = parts.length ? `待写入：${parts.join(' · ')}` : '未识别到可写入的内容';
    apply.disabled = ocrState.busy || (!cardSel && !attrItems);
  }

  function setBusy(busy) {
    ocrState.busy = !!busy;
    if (!ocrModal) return;
    ocrModal.classList.toggle('busy', ocrState.busy);
    const close = $('ocrClose'), cancel = $('ocrCancel'), files = $('ocrFiles');
    if (close) close.disabled = ocrState.busy;
    if (cancel) cancel.disabled = ocrState.busy;
    if (files) files.disabled = ocrState.busy;
    updateOcrSummary();
  }

  function renderOcrResults() {
    const results = $('ocrResults'), empty = $('ocrEmpty');
    if (!results) return;
    if (!ocrState.items.length) {
      results.innerHTML = '';
      if (empty) empty.hidden = false;
      updateOcrSummary();
      return;
    }
    if (empty) empty.hidden = true;
    results.innerHTML = ocrState.items.map((item) => {
      const statusLabel = item.status === 'pending' ? '等待识别' : item.status === 'running' ? '识别中…' : item.status === 'error' ? '识别失败' : '识别完成';
      let body = '';
      if (item.status === 'done') {
        const cardsHtml = item.cards.length
          ? item.cards.map((c, ci) => {
              const catKey = CAT_KEY[c.tagId] || 'block';
              return `<label class="ocr-chip cat-${catKey}" style="--rar:${esc(c.rarityColor)}" title="匹配度 ${Math.round(c.score * 100)}%">
                <input type="checkbox" data-ocr-card="${item.id}" data-idx="${ci}"${c.checked ? ' checked' : ''}>
                <span class="ocr-chip-name">${esc(c.name)}</span><small>${esc(c.tag)} · ${esc(c.rarity)}</small>
              </label>`;
            }).join('')
          : `<span class="ocr-none">${item.tileCount ? `检测到 ${item.tileCount} 张卡牌，但未匹配到卡库` : '未检测到右侧心得卡（请确认截图包含右侧「装备心得」列表）'}</span>`;
        const attr = item.attrs || { will: null, logic: null, perception: null };
        const hasAttr = ATTR_KEYS.some((k) => attr[k] != null);
        const attrHtml = ATTR_KEYS.map((k) => `<span class="ocr-attr${attr[k] == null ? ' na' : ''}"><b>${ATTR_NAMES[k]}</b><i>${attr[k] == null ? '—' : attr[k]}</i></span>`).join('');
        const roleOpts = ROLE_OPTS.map(([v, n]) => `<option value="${v}"${item.role === v ? ' selected' : ''}>${n}</option>`).join('');
        const roleHtml = `<label class="ocr-role"><span>写入至</span><select data-ocr-role="${item.id}"${hasAttr ? '' : ' disabled'}>${roleOpts}</select></label>`;
        const warn = [];
        if (!item.cards.length && item.tileCount) warn.push('卡名识别置信度不足，该图没有可写入的卡牌');
        if (item.cards.length && item.unmatched.length) warn.push(`另有 ${item.unmatched.length} 张卡牌未匹配到卡库`);
        if (hasAttr && ATTR_KEYS.some((k) => attr[k] == null)) warn.push('仅识别到部分属性，缺失项保持原值不变');
        body = `<div class="ocr-sec"><div class="ocr-sec-label"><em>心得卡 · ${item.cards.length} 张</em><small>取消勾选可排除误识别</small></div><div class="ocr-chips">${cardsHtml}</div></div>
          <div class="ocr-sec ocr-sec-attrs"><div class="ocr-sec-label">养成属性</div><div class="ocr-attrs">${attrHtml}</div>${roleHtml}</div>
          ${warn.length ? `<div class="ocr-item-warn">${warn.map(esc).join('；')}</div>` : ''}`;
      } else if (item.status === 'error') {
        body = `<div class="ocr-item-error">${esc(item.error || '识别失败')}</div>`;
      } else {
        body = `<div class="ocr-item-wait">${item.status === 'running' ? '正在识别卡牌与角色属性…' : '排队中，等待前面的截图完成…'}</div>`;
      }
      return `<div class="ocr-item ${item.status === 'done' ? 'done' : ''}${item.status === 'error' ? ' err' : ''}${item.status === 'running' ? ' running' : ''}" data-ocr-item="${item.id}">
        <div class="ocr-item-head">
          ${item.thumb ? `<img class="ocr-thumb" src="${item.thumb}" alt="">` : '<span class="ocr-thumb placeholder" aria-hidden="true"></span>'}
          <div class="ocr-item-meta"><strong>${esc(item.name)}</strong><span class="ocr-item-status">${statusLabel}</span></div>
        </div>
        ${body}
      </div>`;
    }).join('');
    updateOcrSummary();
  }

  function resetOCR() {
    ocrState.seq++;
    ocrState.items = [];
    ocrState.busy = false;
    const files = $('ocrFiles'); if (files) { files.value = ''; files.disabled = false; }
    const close = $('ocrClose'), cancel = $('ocrCancel');
    if (close) close.disabled = false;
    if (cancel) cancel.disabled = false;
    ocrModal && ocrModal.classList.remove('busy', 'has-items');
    renderOcrResults();
    hideProgress();
    setOcrMsg('', '');
  }

  async function handleFiles(fileList) {
    if (ocrState.busy) return;
    const files = Array.from(fileList || []).filter((f) => f && (/^image\//i.test(f.type || '') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name || '')));
    if (!files.length) { setOcrMsg('请选择图片文件（PNG / JPG / WebP 等）。', 'warn'); return; }
    if (location.protocol === 'file:') {
      setOcrMsg('截图识别需要通过本地 HTTP 服务打开页面：在 html 目录运行 python3 -m http.server 8765，再访问 http://127.0.0.1:8765/ 。', 'warn');
      return;
    }
    const seq = ++ocrState.seq;
    ocrState.items = files.map((file, i) => ({
      id: 'it' + i + '_' + seq, name: file.name || `截图 ${i + 1}`, status: 'pending',
      cards: [], unmatched: [], attrs: null, attrRaw: '', tileCount: 0, role: 'role1', error: null, thumb: '',
    }));
    setOcrMsg('', '');
    setBusy(true);
    setProgress('准备识别…', 2);
    renderOcrResults();
    for (let i = 0; i < files.length; i++) {
      if (seq !== ocrState.seq) return;
      const item = ocrState.items[i];
      item.status = 'running';
      renderOcrResults();
      const base = i / files.length;
      try {
        const res = await recognizeBlob(files[i], (p) => {
          if (seq !== ocrState.seq) return;
          const overall = (base + clampNum(Number(p.pct) || 0, 0, 1) / files.length) * 100;
          setProgress(`${files.length > 1 ? `第 ${i + 1}/${files.length} 张 · ` : ''}${p.label || '识别中…'}`, overall);
        });
        if (seq !== ocrState.seq) return;
        item.status = 'done';
        item.thumb = res.thumb || '';
        item.tileCount = res.tileCount || 0;
        item.cards = (res.cards || []).map((c) => ({ ...c, checked: true }));
        item.unmatched = res.unmatched || [];
        item.attrs = res.attrs || { will: null, logic: null, perception: null };
        item.attrRaw = res.attrRaw || '';
      } catch (err) {
        if (seq !== ocrState.seq) return;
        item.status = 'error';
        item.error = (err && err.message) ? err.message : String(err);
      }
      renderOcrResults();
    }
    if (seq !== ocrState.seq) return;
    setBusy(false);
    setProgress('识别完成', 100);
    updateOcrSummary();
  }

  function collectSelection() {
    const ids = [];
    const jobs = [];
    ocrState.items.forEach((item) => {
      if (item.status !== 'done') return;
      (item.cards || []).forEach((c) => { if (c.checked) ids.push(c.cardId); });
      if (item.attrs && ATTR_KEYS.some((k) => item.attrs[k] != null)) jobs.push({ role: item.role || 'role1', attrs: item.attrs });
    });
    return { ids, jobs };
  }

  function applyOCR() {
    if (ocrState.busy) return;
    const { ids, jobs } = collectSelection();
    if (!ids.length && !jobs.length) return;
    const App = window.XinheApp;
    if (!App) { setOcrMsg('页面尚未初始化完成，请稍后重试。', 'warn'); return; }
    let added = 0;
    if (ids.length && typeof App.addCardsToCandidates === 'function') added = App.addCardsToCandidates(ids);
    const roleNames = [];
    let attrJobs = 0;
    if (typeof App.addCharacterAttrs === 'function') {
      jobs.forEach((job) => {
        const changed = App.addCharacterAttrs(job.role, job.attrs);
        attrJobs++;
        if (changed && !roleNames.includes(ROLE_NAMES[job.role])) roleNames.push(ROLE_NAMES[job.role]);
      });
    }
    const parts = [];
    if (added) parts.push(`已添加 ${added} 张心得卡到候选区`);
    if (roleNames.length) parts.push(`已写入${roleNames.join('、')}的属性`);
    else if (attrJobs) parts.push('角色属性与识别结果一致，无需改动');
    const msg = parts.join('；') || '没有可写入的内容';
    if (typeof App.toast === 'function') App.toast(msg, 'ok');
    closeOCR(true);
  }

  function openOCR() {
    if (!ocrModal) return;
    if (ocrState.busy) return;
    resetOCR();
    ocrModal.hidden = false;
    if (location.protocol === 'file:') {
      setOcrMsg('当前为 file:// 打开：截图识别需要本地 HTTP 服务（在 html 目录运行 python3 -m http.server 8765 后访问 http://127.0.0.1:8765/）。其余功能不受影响。', 'warn');
    }
    const drop = $('ocrDrop'); if (drop && typeof drop.focus === 'function') { drop.setAttribute('tabindex', '-1'); drop.focus({ preventScroll: true }); }
  }

  function closeOCR(force) {
    if (!ocrModal || ocrModal.hidden) return;
    if (ocrState.busy && !force) return;
    ocrModal.hidden = true;
    resetOCR();
  }

  function initOcrUI() {
    ocrModal = $('ocrModal');
    if (!ocrModal) return;
    const btn = $('btnOcr');
    if (btn) btn.addEventListener('click', openOCR);
    ocrModal.addEventListener('click', (e) => {
      const closer = e.target.closest('[data-ocr-close]');
      if (closer) { closeOCR(false); return; }
    });
    const drop = $('ocrDrop'), input = $('ocrFiles');
    if (input) input.addEventListener('change', () => {
      const picked = Array.from(input.files || []);
      input.value = '';
      handleFiles(picked);
    });
    if (drop) {
      ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!ocrState.busy) drop.classList.add('dragover');
      }));
      ['dragleave', 'dragend'].forEach((ev) => drop.addEventListener(ev, (e) => {
        e.preventDefault(); e.stopPropagation();
        drop.classList.remove('dragover');
      }));
      drop.addEventListener('drop', (e) => {
        e.preventDefault(); e.stopPropagation();
        drop.classList.remove('dragover');
        if (ocrState.busy) return;
        const dt = e.dataTransfer || {};
        let files = [];
        if (dt.files && dt.files.length) files = Array.from(dt.files);
        else if (dt.items) files = Array.from(dt.items).filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean);
        handleFiles(files);
      });
    }
    const results = $('ocrResults');
    if (results) {
      results.addEventListener('change', (e) => {
        const t = e.target;
        if (!t) return;
        if (t.matches && t.matches('input[data-ocr-card]')) {
          const item = ocrState.items.find((it) => it.id === t.dataset.ocrCard);
          const idx = Number(t.dataset.idx);
          if (item && item.cards && item.cards[idx]) item.cards[idx].checked = !!t.checked;
          const chip = t.closest && t.closest('.ocr-chip');
          if (chip) chip.classList.toggle('off', !t.checked);
          updateOcrSummary();
        } else if (t.matches && t.matches('select[data-ocr-role]')) {
          const item = ocrState.items.find((it) => it.id === t.dataset.ocrRole);
          if (item) item.role = t.value;
        }
      });
    }
    const apply = $('ocrApply');
    if (apply) apply.addEventListener('click', applyOCR);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !ocrModal || ocrModal.hidden) return;
      if (ocrState.busy) { e.preventDefault(); e.stopPropagation(); return; }
      e.preventDefault(); e.stopPropagation();
      closeOCR(false);
    }, true);
  }

  initOcrUI();

  window.XinheOCR = {
    open: openOCR,
    close: () => closeOCR(false),
    recognizeBlob,
    recognizeFile: (file, onProgress) => recognizeBlob(file, onProgress),
    detectHeldCardRects,
    renderBand,
    parseAttrs,
    matchCardName: (text) => matchCardName(text),
    ready: () => ensureWorker().then(() => true),
    getState: () => ocrState,
    _bandConfigs: BAND_CONFIGS,
  };
})();
