/* ==========================================================================
   勇者之章Ⅲ · G4 冒险终端 — g4-terminal.js
   经典脚本（无 import/export，挂 window.Y3G4）。只依赖同源 data/*.json。
   模块：工作台 / 规划台 / 收藏与笔记 / 数据健康 / 搜索 / 命令面板（Ctrl/Cmd+K）
   路由由 app.js 的 handleRoute 调 Y3G4.route({tab,itemId,chapterId,questId,query})。
   ========================================================================== */
(function () {
  'use strict';

  if (window.Y3G4 && window.Y3G4.__g4) return;

  var VERSION = '1.0.0';
  var G4_TABS = ['workbench', 'planner', 'favorites', 'health', 'search'];
  var TAB_TITLES = { workbench: '工作台', planner: '规划台', favorites: '收藏', health: '数据健康', search: '搜索' };
  var LS = {
    fav: 'yz3.favorites.v1',
    notes: 'yz3.favorites.notes.v1',
    searchHistory: 'yz3.g4.search-history.v1',
    recent: 'yz3.recent.v1',
    plans: 'yz3.planner-plans.v1',
    draft: 'yz3.planner-draft.v1',
    inv: 'yz3.planner-inventory.v1',
    strategy: 'yz3.planner-strategy.v1',
    onboarding: 'yz3.g4.onboarded.v1'
  };
  var RITUAL_INBOX = 'y3.ritual-planner-inbox';
  var STRATEGIES = [
    { id: 'first', label: '默认：按配方索引顺序' },
    { id: 'most-output', label: '最多产出：优先单次产出多的配方' },
    { id: 'min-deficit', label: '最小缺口：优先缺口更小的路径' }
  ];
  var DESTINATIONS = [
    { title: '工作台', href: '#/workbench', desc: '进度 · 下一步 · 章节 · 最近查看', icon: 'sparkle', kw: 'workbench 首页 总览 dashboard' },
    { title: '图鉴', href: '#/', desc: '全量物品检索与筛选', icon: 'book', kw: 'items 图鉴 物品 codex' },
    { title: '任务', href: '#/quests', desc: '分组章节与任务路线', icon: 'map', kw: 'quests 任务 路线' },
    { title: '规划台', href: '#/planner', desc: '多目标 · 库存 · 配方树 · 分享', icon: 'scroll', kw: 'planner 规划 计划 求解' },
    { title: '仪式厅', href: '#/rituals', desc: '仪式考据与 3D 祭坛', icon: 'cube', kw: 'rituals ritual 仪式' },
    { title: '攻略', href: '#/guide', desc: '分阶段路线指南', icon: 'compass', kw: 'guide 攻略 路线' },
    { title: '收藏', href: '#/favorites', desc: '收藏 · 笔记 · 我的数据', icon: 'pin', kw: 'favorites 收藏 笔记 导入 导出' },
    { title: '数据健康', href: '#/health', desc: '构建快照与数据体检清单', icon: 'shield', kw: 'health 数据 健康 质量' }
  ];

  /* ------------------------------------------------------------------ *
   * 基础工具
   * ------------------------------------------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function encId(id) { return encodeURIComponent(String(id)).replace(/%3A/gi, ':'); }
  function itemHref(id) { return '#/item/' + encId(id); }
  function questHref(cid, qid) { return '#/quests/' + encodeURIComponent(String(cid || '')) + '/' + encodeURIComponent(String(qid || '')); }
  function ritualHref(id) { return '#/ritual/' + encodeURIComponent(String(id || '')); }
  function nsOf(id) { var s = String(id || ''); var i = s.indexOf(':'); return i > 0 ? s.slice(0, i) : s; }
  function fmt(n) { var v = Number(n); if (!isFinite(v)) return '—'; try { return v.toLocaleString('en-US'); } catch (e) { return String(v); } }
  function plainNum(n) { var v = Number(n); return isFinite(v) ? String(v) : ''; }
  function nowISO() { return new Date().toISOString(); }
  function stamp() {
    var d = new Date();
    function p(x) { return (x < 10 ? '0' : '') + x; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }
  function uid(prefix) { return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
  function slug(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x'; }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'dataset') { for (var dk in v) { if (v[dk] != null) el.dataset[dk] = String(v[dk]); } }
        else if (k === 'style' && typeof v === 'object') { for (var sk in v) { if (Object.prototype.hasOwnProperty.call(v, sk)) { if (sk.indexOf('--') === 0) el.style.setProperty(sk, String(v[sk])); else el.style[sk] = v[sk]; } } }
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      }
    }
    appendKids(el, Array.prototype.slice.call(arguments, 2));
    return el;
  }
  function appendKids(el, kids) {
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k == null || k === false || k === true) continue;
      if (Array.isArray(k)) { appendKids(el, k); continue; }
      if (k && k.nodeType) el.appendChild(k);
      else el.appendChild(document.createTextNode(String(k)));
    }
  }
  function frag() { var f = document.createDocumentFragment(); appendKids(f, Array.prototype.slice.call(arguments)); return f; }
  function clear(el) { if (el) { while (el.firstChild) el.removeChild(el.firstChild); } return el; }
  function svgIcon(name, cls) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'g4-ico ' + (cls || ''));
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    var u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#i-' + name);
    s.appendChild(u);
    return s;
  }
  function itemTile(it, size) {
    var name = (it && (it.name || it.id)) || '?';
    var ch = Array.from(String(name).trim() || '?')[0] || '?';
    if (/[a-z]/i.test(ch)) ch = ch.toUpperCase();
    var ns = (it && it.ns) || nsOf(it && it.id);
    var hue = 0; var s = String(ns || name); for (var i = 0; i < s.length; i++) hue = (hue * 31 + s.charCodeAt(i)) % 360;
    return h('span', { class: 'g4-tile', 'aria-hidden': 'true', style: { '--g4-hue': String(hue), width: (size || 34) + 'px', height: (size || 34) + 'px', fontSize: Math.round((size || 34) * 0.42) + 'px' } }, ch);
  }

  /* ------------------------------------------------------------------ *
   * localStorage / 收藏 / 笔记 / 最近查看 / 我的数据
   * ------------------------------------------------------------------ */
  function lsGet(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw); } catch (e) { return fallback; }
  }
  function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function readFavIds() {
    var raw = lsGet(LS.fav, []);
    if (Array.isArray(raw)) return raw.filter(function (x) { return typeof x === 'string' && x; });
    if (raw && Array.isArray(raw.ids)) return raw.ids.filter(function (x) { return typeof x === 'string' && x; });
    return [];
  }
  function writeFavIds(ids) { return lsSet(LS.fav, ids); }
  function isFavorite(id) { return readFavIds().indexOf(String(id)) >= 0; }
  function readNotes() {
    var raw = lsGet(LS.notes, {});
    var out = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (var k in raw) {
        if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
        if (typeof raw[k] === 'string') out[k] = raw[k];
        else if (raw[k] && typeof raw[k].text === 'string') out[k] = raw[k].text;
      }
    }
    return out;
  }
  function writeNotes(n) { return lsSet(LS.notes, n); }
  function getNote(id) { var n = readNotes(); return typeof n[id] === 'string' ? n[id] : ''; }
  function setNote(id, text) {
    var n = readNotes();
    if (String(text || '').trim() === '') delete n[id]; else n[id] = String(text);
    writeNotes(n);
    return Object.prototype.hasOwnProperty.call(n, id);
  }
  function readRecent() {
    try {
      var arr = JSON.parse(localStorage.getItem(LS.recent) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (x) { return x && typeof x.id === 'string'; }).slice(0, 12);
    } catch (e) { return []; }
  }
  function saveRecent(arr) { try { localStorage.setItem(LS.recent, JSON.stringify(arr)); } catch (e) { /* 隐私模式 */ } }
  function readSearchHistory() {
    var a = lsGet(LS.searchHistory, []);
    if (!Array.isArray(a)) return [];
    return a.filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(0, 8);
  }
  function pushSearchHistory(q) {
    q = String(q || '').trim(); if (!q) return;
    var a = readSearchHistory().filter(function (x) { return x !== q; });
    a.unshift(q); lsSet(LS.searchHistory, a.slice(0, 8));
  }
  function syncFavButtons(id, on) {
    $$('[data-g4-fav]').forEach(function (b) {
      if (b.getAttribute('data-g4-fav') !== id) return;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? '★ 已收藏' : '☆ 收藏';
      b.setAttribute('title', on ? '点击取消收藏' : '点击加入收藏');
    });
    $$('[data-g4-fav-sync]').forEach(function (b) {
      if (b.getAttribute('data-g4-fav-sync') !== id) return;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? '★ 已收藏' : '☆ 收藏';
      b.setAttribute('aria-label', (on ? '取消收藏 ' : '收藏 ') + id);
    });
  }
  function setFavorite(id, on) {
    id = String(id || ''); if (!id) return false;
    var ids = readFavIds(); var i = ids.indexOf(id);
    if (on === undefined) on = i < 0;
    if (on) { if (i < 0) ids.unshift(id); } else if (i >= 0) { ids.splice(i, 1); }
    writeFavIds(ids);
    syncFavButtons(id, !!on);
    try { window.dispatchEvent(new CustomEvent('y3g4:favchange', { detail: { itemId: id, on: !!on } })); } catch (e) { /* */ }
    return !!on;
  }
  function toggleFavorite(id) { return setFavorite(id, !isFavorite(id)); }

  function readPlans() {
    var raw = lsGet(LS.plans, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (p) { return p && typeof p === 'object' && typeof p.id === 'string'; }).map(function (p) {
      return {
        id: p.id, name: typeof p.name === 'string' && p.name.trim() ? p.name : '未命名计划',
        createdAt: p.createdAt || '', updatedAt: p.updatedAt || '',
        targets: Array.isArray(p.targets) ? p.targets.filter(function (t) { return t && typeof t.id === 'string'; }).map(function (t) { return { id: t.id, qty: Math.max(1, Math.ceil(Number(t.qty) || 1)) }; }) : [],
        inventory: p.inventory && typeof p.inventory === 'object' && !Array.isArray(p.inventory) ? p.inventory : {},
        strategy: typeof p.strategy === 'string' ? p.strategy : 'first',
        choices: p.choices && typeof p.choices === 'object' ? p.choices : { recipes: {}, candidates: {} }
      };
    });
  }
  function writePlans(plans) { return lsSet(LS.plans, plans); }

  /* ------------------------------------------------------------------ *
   * 数据加载与索引
   * ------------------------------------------------------------------ */
  var DATA = {};
  var PENDING = {};
  var IDX = { itemIndex: null, itemMap: null, questIndex: null, ritualIndex: null, recipeIndex: null, guideRows: null };

  function dataUrl(name) { return new URL('data/' + name + '.json', document.baseURI).href; }
  function loadData(name) {
    if (DATA[name]) return Promise.resolve(DATA[name]);
    if (PENDING[name]) return PENDING[name];
    PENDING[name] = fetch(dataUrl(name), { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) { var e = new Error('数据文件 ' + name + '.json 加载失败（HTTP ' + res.status + '）'); e.kind = 'data'; e.status = res.status; throw e; }
        return res.json();
      })
      .then(function (json) { DATA[name] = json; delete PENDING[name]; return json; })
      .catch(function (err) { delete PENDING[name]; throw err; });
    return PENDING[name];
  }
  function ensureItemIndex() {
    if (IDX.itemIndex) return Promise.resolve(IDX.itemIndex);
    return loadData('index').then(function (json) {
      if (IDX.itemIndex) return IDX.itemIndex;
      var rows = (json && Array.isArray(json.items)) ? json.items : [];
      var arr = new Array(rows.length); var map = new Map();
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i] || [];
        var it = { id: String(r[0] || ''), name: String(r[1] || r[0] || ''), ns: String(r[2] || nsOf(r[0])), icon: String(r[3] || ''), py: String(r[4] || '') };
        it.nameLower = normText(it.name); it.idLower = normText(it.id); it.pyLower = normText(it.py);
        arr[i] = it; map.set(it.id, it);
      }
      IDX.itemIndex = arr; IDX.itemMap = map;
      return arr;
    });
  }
  function itemById(id) {
    if (IDX.itemMap && IDX.itemMap.get(id)) return IDX.itemMap.get(id);
    return { id: String(id), name: String(id), ns: nsOf(id), icon: '', py: '', nameLower: normText(id), idLower: normText(id), pyLower: '' };
  }
  function getQuestIndex() {
    if (IDX.questIndex) return IDX.questIndex;
    var qj = DATA.quests; if (!qj || !qj.quests) return [];
    var chMap = new Map();
    (qj.chapters || []).forEach(function (c) { chMap.set(c.id, c); });
    var arr = Object.keys(qj.quests).map(function (id) {
      var q = qj.quests[id] || {}; var ch = chMap.get(q.c) || {};
      return { id: q.id || id, title: q.t || q.id || id, chapterId: q.c || '', chapterTitle: ch.title || '', q: q };
    });
    IDX.questIndex = arr; return arr;
  }
  function getRitualIndex() {
    if (IDX.ritualIndex) return IDX.ritualIndex;
    var rj = DATA.rituals; if (!rj || !rj.recipes) return [];
    IDX.ritualIndex = Object.keys(rj.recipes).map(function (id) {
      var r = rj.recipes[id] || {};
      return { id: r.id || id, name: r.name || r.id || id, typeName: r.typeName || '', mod: r.mod || '', r: r };
    });
    return IDX.ritualIndex;
  }
  function getRecipeIndex() {
    if (IDX.recipeIndex) return IDX.recipeIndex;
    var rj = DATA.recipes; if (!rj) return [];
    var arr = [];
    for (var uidKey in rj) {
      if (!Object.prototype.hasOwnProperty.call(rj, uidKey)) continue;
      var r = rj[uidKey] || {};
      var outs = (r.o || []).map(function (o) { return { id: String((o && o[0]) || ''), count: Number((o && o[1]) || 1) || 1 }; });
      arr.push({ uid: uidKey, station: r.s || r.t || '', out: outs, r: r });
    }
    IDX.recipeIndex = arr; return arr;
  }
  function getGuideRows() {
    if (IDX.guideRows) return IDX.guideRows;
    var g = DATA.guide; if (!g || !Array.isArray(g.phases)) return [];
    IDX.guideRows = g.phases.map(function (ph, i) {
      var items = (ph.items || []).map(function (x) { return (x && (x.name || x.id)) || ''; });
      return { index: i, name: ph.name || ('阶段 ' + (i + 1)), subtitle: ph.subtitle || '', goals: ph.goals || [], tips: ph.tips || [], items: items, ph: ph };
    });
    return IDX.guideRows;
  }

  /* -------------------------- 搜索匹配 -------------------------- */
  function normText(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFKC'); }
  function tokenize(q) { var s = normText(q).trim(); if (!s) return []; return s.split(/\s+/).filter(Boolean).slice(0, 4); }
  function scoreMatch(hay, q) {
    hay = normText(hay); if (!hay) return 0;
    var i = hay.indexOf(q); if (i < 0) return 0;
    if (i === 0) return 30;
    var prev = hay.charAt(i - 1);
    return /[\s:：\-_/·|（(、,，]/.test(prev) ? 24 : 16;
  }
  function fieldScore(fields, tokens) {
    var total = 0;
    for (var t = 0; t < tokens.length; t++) {
      var best = 0;
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i]; if (!f || !f[0]) continue;
        var s = scoreMatch(f[0], tokens[t]);
        if (s) { var v = s * (f[1] || 1); if (v > best) best = v; }
      }
      if (!best) return 0;
      total += best;
    }
    return total;
  }
  function rankItems(tokens, opts) {
    if (!IDX.itemIndex || !tokens.length) return [];
    var favs = opts && opts.favOnly ? new Set(readFavIds()) : null;
    var out = [];
    for (var i = 0; i < IDX.itemIndex.length; i++) {
      var it = IDX.itemIndex[i];
      if (favs && !favs.has(it.id)) continue;
      var sc = fieldScore([[it.nameLower, 3], [it.idLower, 2], [it.ns, 1], [it.pyLower, 1]], tokens);
      if (sc) out.push({ s: sc, it: it });
    }
    out.sort(function (a, b) { return b.s - a.s || (a.it.name < b.it.name ? -1 : a.it.name > b.it.name ? 1 : 0); });
    return out.map(function (x) { return x.it; });
  }
  function rankQuests(tokens) {
    var arr = getQuestIndex(); if (!arr.length || !tokens.length) return [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var q = arr[i];
      var sc = fieldScore([[normText(q.title), 3], [normText(q.id), 2], [normText(q.chapterTitle), 1]], tokens);
      if (sc) out.push({ s: sc, v: q });
    }
    out.sort(function (a, b) { return b.s - a.s; });
    return out.map(function (x) { return x.v; });
  }
  function rankRituals(tokens) {
    var arr = getRitualIndex(); if (!arr.length || !tokens.length) return [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var r = arr[i];
      var sc = fieldScore([[normText(r.name), 3], [normText(r.id), 2], [normText(r.typeName), 1], [normText(r.mod), 1]], tokens);
      if (sc) out.push({ s: sc, v: r });
    }
    out.sort(function (a, b) { return b.s - a.s; });
    return out.map(function (x) { return x.v; });
  }
  function recipeLabel(rec) {
    var outs = (rec.out || []).map(function (o) { return itemById(o.id).name + (o.count > 1 ? ' ×' + o.count : ''); });
    return outs.join(' + ') || rec.uid;
  }
  function rankRecipes(tokens) {
    var arr = getRecipeIndex(); if (!arr.length || !tokens.length) return [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var rec = arr[i];
      var sc = fieldScore([[normText(rec.uid), 2], [normText(recipeLabel(rec)), 3], [normText(rec.station), 1]], tokens);
      if (sc) out.push({ s: sc, v: rec });
    }
    out.sort(function (a, b) { return b.s - a.s; });
    return out.map(function (x) { return x.v; });
  }
  function rankGuide(tokens) {
    var arr = getGuideRows(); if (!arr.length || !tokens.length) return [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var g = arr[i];
      var sc = fieldScore([[normText(g.name), 3], [normText(g.subtitle), 1], [normText(g.goals.join(' ')), 1], [normText(g.tips.join(' ')), 1], [normText(g.items.join(' ')), 1]], tokens);
      if (sc) out.push({ s: sc, v: g });
    }
    out.sort(function (a, b) { return b.s - a.s; });
    return out.map(function (x) { return x.v; });
  }

  /* ------------------------------------------------------------------ *
   * 实时播报 / 状态
   * ------------------------------------------------------------------ */
  function announce(msg) {
    var live = document.getElementById('g4-live');
    if (!live) return;
    live.textContent = '';
    var t = msg == null ? '' : String(msg);
    live.textContent = t;
  }
  function setText(id, msg) { var el = document.getElementById(id); if (el) el.textContent = msg == null ? '' : String(msg); }

  /* ------------------------------------------------------------------ *
   * 命令面板（Ctrl/Cmd+K）
   * ------------------------------------------------------------------ */
  var CMD = { open: false, returnFocus: null, composing: false, timer: 0, rows: [], active: -1, query: '', loaded: false, loading: false, loadError: false, ready: false };

  function ensureDialog() {
    if (CMD.ready) return;
    var dlg = document.getElementById('g4-command-dialog');
    if (!dlg) {
      dlg = h('dialog', { id: 'g4-command-dialog', class: 'g4-cmdk', 'aria-labelledby': 'g4-cmdk-title', 'aria-modal': 'true' },
        h('div', { class: 'g4-cmdk-box' },
          h('h2', { id: 'g4-cmdk-title', class: 'g4-sr' }, '命令面板'),
          h('div', { class: 'g4-cmdk-search' },
            svgIcon('search', 'g4-cmdk-search-ico'),
            h('input', {
              id: 'g4-cmdk-input', class: 'g4-cmdk-input', type: 'text', role: 'combobox',
              'aria-expanded': 'true', 'aria-controls': 'g4-cmdk-results', 'aria-autocomplete': 'list',
              'aria-label': '搜索物品、任务、仪式、配方、攻略或页面', 'aria-describedby': 'g4-cmdk-hint',
              placeholder: '搜索物品、任务、仪式、配方、攻略，或跳转页面…', autocomplete: 'off', spellcheck: 'false'
            }),
            h('kbd', { class: 'g4-cmdk-esc' }, 'Esc')
          ),
          h('p', { id: 'g4-cmdk-status', class: 'g4-cmdk-status', role: 'status', 'aria-live': 'polite' }, ''),
          h('div', { id: 'g4-cmdk-results', class: 'g4-cmdk-results', role: 'listbox', 'aria-label': '命令结果' }, ''),
          h('div', { class: 'g4-cmdk-foot', id: 'g4-cmdk-hint' },
            h('span', {}, h('kbd', {}, '↑'), h('kbd', {}, '↓'), ' 选择'),
            h('span', {}, h('kbd', {}, 'Enter'), ' 打开'),
            h('span', {}, h('kbd', {}, 'Esc'), ' 关闭'),
            h('span', { class: 'g4-cmdk-foot-right' }, h('button', { type: 'button', id: 'g4-cmdk-clear-history', class: 'g4-linkbtn' }, '清空最近搜索'))
          )
        )
      );
      document.body.appendChild(dlg);
    }
    var input = $('#g4-cmdk-input', dlg);
    input.addEventListener('input', function () {
      if (CMD.composing) return;
      CMD.query = input.value;
      scheduleCmdRender();
    });
    input.addEventListener('compositionstart', function () { CMD.composing = true; });
    input.addEventListener('compositionend', function () { CMD.composing = false; CMD.query = input.value; scheduleCmdRender(); });
    input.addEventListener('keydown', function (e) {
      if (e.isComposing || CMD.composing || e.keyCode === 229) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); moveCmd(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveCmd(-1); }
      else if (e.key === 'Home') { if (CMD.rows.length) { e.preventDefault(); setCmdActive(0, true); } }
      else if (e.key === 'End') { if (CMD.rows.length) { e.preventDefault(); setCmdActive(CMD.rows.length - 1, true); } }
      else if (e.key === 'Enter') { e.preventDefault(); activateCmd(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeCmd(); }
    });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeCmd(); });
    dlg.addEventListener('mousedown', function (e) { if (e.target === dlg) closeCmd(); });
    dlg.addEventListener('keydown', function (e) {
      if (!CMD.open || e.key !== 'Tab') return;
      var f = Array.prototype.slice.call(dlg.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(function (x) {
        return x.getClientRects().length > 0 && x.tabIndex >= 0 && !x.hasAttribute('hidden');
      });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1], act = document.activeElement;
      if (e.shiftKey) {
        if (act === first || act === dlg || !dlg.contains(act)) { e.preventDefault(); last.focus(); }
      } else if (act === last || !dlg.contains(act)) {
        e.preventDefault(); first.focus();
      }
    });
    dlg.addEventListener('close', function () {
      CMD.open = false;
      var rf = CMD.returnFocus; CMD.returnFocus = null;
      if (rf && rf !== document.body && rf.isConnected && typeof rf.focus === 'function') { try { rf.focus(); } catch (e) { /* */ } }
      announce('命令面板已关闭');
    });
    CMD.ready = true;
  }
  function scheduleCmdRender() {
    clearTimeout(CMD.timer);
    CMD.timer = setTimeout(function () { if (CMD.open) renderCmd(); }, 120);
  }
  function readCmdHistory() { return readSearchHistory(); }
  function openCmd() {
    ensureDialog();
    var dlg = document.getElementById('g4-command-dialog'); var input = $('#g4-cmdk-input', dlg);
    if (!dlg || !input) return;
    if (CMD.open) return;
    CMD.returnFocus = document.activeElement;
    CMD.open = true; CMD.query = input.value || ''; CMD.active = -1;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    renderCmd();
    setTimeout(function () { try { input.focus(); input.select(); } catch (e) { /* */ } }, 0);
    announce('命令面板已打开。输入搜索物品、任务、仪式、配方、攻略或页面。');
    if (!CMD.loaded && !CMD.loading) loadCmdData();
  }
  function closeCmd(immediate) {
    var dlg = document.getElementById('g4-command-dialog');
    if (!dlg || !CMD.open) { CMD.open = false; return; }
    if (immediate) {
      CMD.open = false;
      if (dlg.open && typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
      var rf = CMD.returnFocus; CMD.returnFocus = null;
      if (rf && rf !== document.body && rf.isConnected && typeof rf.focus === 'function') { try { rf.focus(); } catch (e) { /* */ } }
      return;
    }
    if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else { dlg.removeAttribute('open'); CMD.open = false; }
  }
  function loadCmdData() {
    if (CMD.loading) return;
    CMD.loading = true;
    Promise.all([ensureItemIndex(), loadData('quests'), loadData('guide'), loadData('rituals'), loadData('recipes')])
      .then(function () { CMD.loaded = true; CMD.loadError = false; })
      .catch(function () { CMD.loaded = false; CMD.loadError = true; })
      .then(function () { CMD.loading = false; if (CMD.open) renderCmd(); });
  }
  function cmdRowHtml(r, idx, active) {
    var kindLabel = { dest: '页面', item: '物品', quest: '任务', ritual: '仪式', recipe: '配方', guide: '攻略', history: '最近搜索' }[r.kind] || '结果';
    var kids = [];
    if (r.kind === 'item') kids.push(itemTile(r.item, 30));
    else if (r.kind === 'quest') kids.push(h('span', { class: 'g4-cmd-ico', 'aria-hidden': 'true' }, svgIcon('flag')));
    else if (r.kind === 'ritual') kids.push(h('span', { class: 'g4-cmd-ico', 'aria-hidden': 'true' }, svgIcon('cube')));
    else if (r.kind === 'recipe') kids.push(h('span', { class: 'g4-cmd-ico', 'aria-hidden': 'true' }, svgIcon('scroll')));
    else if (r.kind === 'guide') kids.push(h('span', { class: 'g4-cmd-ico', 'aria-hidden': 'true' }, svgIcon('compass')));
    else if (r.kind === 'history') kids.push(h('span', { class: 'g4-cmd-ico', 'aria-hidden': 'true' }, svgIcon('history')));
    else kids.push(h('span', { class: 'g4-cmd-ico', 'aria-hidden': 'true' }, svgIcon(r.icon || 'arrow-right')));
    kids.push(h('span', { class: 'g4-cmd-main' }, h('span', { class: 'g4-cmd-label' }, r.title), r.sub ? h('span', { class: 'g4-cmd-sub' }, r.sub) : null));
    kids.push(h('span', { class: 'g4-cmd-kind' }, kindLabel));
    var el = h('button', {
      type: 'button', id: 'g4-cmdk-opt-' + idx, class: 'g4-cmdk-item' + (active ? ' is-active' : ''), role: 'option',
      'aria-selected': active ? 'true' : 'false', 'data-g4-cmd-idx': String(idx), tabindex: '-1'
    }, kids);
    return el;
  }
  function renderCmd() {
    if (!CMD.open) return;
    var box = document.getElementById('g4-cmdk-results'); var input = document.getElementById('g4-cmdk-input'); var status = document.getElementById('g4-cmdk-status');
    if (!box || !input || !status) return;
    var q = input.value; CMD.query = q;
    var tokens = tokenize(q);
    var rows = []; var out = [];
    var history = readCmdHistory();
    var ready = CMD.loaded && IDX.itemIndex;
    function add(r) { rows.push(r); }
    function group(label) { out.push(h('div', { class: 'g4-cmdk-group', role: 'presentation' }, label)); }
    function opt(r) { var idx = rows.length; add(r); out.push(cmdRowHtml(r, idx, idx === 0)); }

    if (!tokens.length) {
      if (history.length) {
        group('最近搜索');
        history.forEach(function (hq) { opt({ kind: 'history', query: hq, title: hq, sub: '重新搜索' }); });
      }
      group('前往页面');
      DESTINATIONS.forEach(function (d) { opt({ kind: 'dest', href: d.href, title: d.title, sub: d.desc, icon: d.icon }); });
      if (ready) {
        var hot = (DATA.stats && DATA.stats.welcome && DATA.stats.welcome.hot) || [];
        var hotRows = hot.map(function (id) { return IDX.itemMap.get(id); }).filter(Boolean).slice(0, 6);
        if (hotRows.length) {
          group('热门物品');
          hotRows.forEach(function (it) { opt({ kind: 'item', href: itemHref(it.id), title: it.name, sub: it.id, item: it }); });
        }
      }
    } else {
      var dm = [];
      DESTINATIONS.forEach(function (d) {
        var sc = fieldScore([[d.title, 3], [d.kw, 2], [d.desc, 1]], tokens);
        if (sc) dm.push({ s: sc, d: d });
      });
      dm.sort(function (a, b) { return b.s - a.s; });
      if (dm.length) { group('页面'); dm.slice(0, 4).forEach(function (x) { var d = x.d; opt({ kind: 'dest', href: d.href, title: d.title, sub: d.desc, icon: d.icon }); }); }
      if (ready) {
        var its = rankItems(tokens).slice(0, 8);
        if (its.length) { group('物品'); its.forEach(function (it) { opt({ kind: 'item', href: itemHref(it.id), title: it.name, sub: it.id, item: it }); }); }
      }
      var qs = rankQuests(tokens).slice(0, 5);
      if (qs.length) { group('任务'); qs.forEach(function (q1) { opt({ kind: 'quest', href: questHref(q1.chapterId, q1.id), title: q1.title, sub: '任务 · ' + (q1.chapterTitle || q1.chapterId) }); }); }
      if (ready) {
        var rs = rankRituals(tokens).slice(0, 4);
        if (rs.length) { group('仪式'); rs.forEach(function (r) { opt({ kind: 'ritual', href: ritualHref(r.id), title: r.name, sub: '仪式 · ' + (r.typeName || r.mod) }); }); }
        var recs = rankRecipes(tokens).slice(0, 4);
        if (recs.length) { group('配方'); recs.forEach(function (rec) { opt({ kind: 'recipe', href: rec.out.length ? itemHref(rec.out[0].id) : itemHref(rec.uid), title: recipeLabel(rec), sub: '配方 · ' + rec.uid + (rec.station ? ' · ' + rec.station : '') }); }); }
        var gs = rankGuide(tokens).slice(0, 3);
        if (gs.length) { group('攻略'); gs.forEach(function (g) { opt({ kind: 'guide', href: '#/guide', title: g.name, sub: '攻略 · ' + g.subtitle }); }); }
      }
    }
    clear(box);
    CMD.rows = rows;
    if (!rows.length) {
      CMD.active = -1; input.removeAttribute('aria-activedescendant');
      box.appendChild(h('div', { class: 'g4-cmdk-empty' }, h('p', {}, tokens.length ? ('没有找到与「' + q.trim() + '」匹配的结果。') : '暂时没有可显示的内容。'), h('p', { class: 'g4-muted' }, '试试物品名、ID、任务标题、仪式名或页面名。')));
      status.textContent = tokens.length ? ('没有找到与「' + q.trim() + '」匹配的结果') : '暂无结果';
    } else {
      appendKids(box, out);
      CMD.active = 0; applyCmdActive(false); input.setAttribute('aria-activedescendant', 'g4-cmdk-opt-0');
      status.textContent = '共 ' + rows.length + ' 条结果' + (CMD.loading ? ' · 索引载入中…' : '');
    }
    if (CMD.loadError) status.textContent = '索引加载失败，仅显示页面入口';
    else if (CMD.loading) status.textContent = (rows.length ? '共 ' + rows.length + ' 条 · ' : '') + '索引载入中…';
  }
  function applyCmdActive(scroll) {
    var box = document.getElementById('g4-cmdk-results'); if (!box) return;
    $$('.g4-cmdk-item', box).forEach(function (b, i) {
      var on = i === CMD.active;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && scroll) { try { b.scrollIntoView({ block: 'nearest' }); } catch (e) { /* */ } }
    });
    var input = document.getElementById('g4-cmdk-input');
    if (input) { if (CMD.active >= 0 && CMD.rows[CMD.active]) input.setAttribute('aria-activedescendant', 'g4-cmdk-opt-' + CMD.active); else input.removeAttribute('aria-activedescendant'); }
  }
  function setCmdActive(i, scroll) {
    if (!CMD.rows.length) return;
    CMD.active = ((i % CMD.rows.length) + CMD.rows.length) % CMD.rows.length;
    applyCmdActive(scroll);
  }
  function moveCmd(delta) { if (!CMD.rows.length) return; setCmdActive((CMD.active < 0 ? 0 : CMD.active + delta), true); }
  function activateCmd(idx) {
    var i = (idx == null) ? CMD.active : idx;
    var r = CMD.rows[i]; if (!r) return;
    var input = document.getElementById('g4-cmdk-input');
    if (r.kind === 'history') {
      if (input) { input.value = r.query; CMD.query = r.query; input.focus(); }
      renderCmd(); return;
    }
    var q = input ? input.value.trim() : '';
    if (q) pushSearchHistory(q);
    closeCmd();
    if (r.href) {
      if (location.hash === r.href) { /* 同一路由：已在该页 */ }
      else location.hash = r.href;
    }
  }
  function clearCmdHistory() {
    lsSet(LS.searchHistory, []);
    renderCmd();
    announce('最近搜索已清空');
  }

  /* ------------------------------------------------------------------ *
   * 壳层 / 路由
   * ------------------------------------------------------------------ */
  var state = {
    tab: null, sig: null, route: null, ever: false,
    healthDetail: null, healthCalc: null,
    search: { q: '', scope: 'all', favOnly: false },
    planner: null
  };

  function getQuery(r) {
    if (r && r.query && typeof r.query.get === 'function') return r.query;
    return new URLSearchParams('');
  }
  function qGet(q, name) { try { return q.get(name) || ''; } catch (e) { return ''; } }
  function qAll(q, name) { try { return q.getAll(name) || []; } catch (e) { return []; } }

  function ensureRoot() {
    var app = document.getElementById('g4-app');
    if (!app) {
      app = h('div', { id: 'g4-app', class: 'g4-app', 'data-g4-app': '' });
      var view = document.getElementById('view-g4');
      if (view) view.appendChild(app);
    }
    var root = document.getElementById('g4-root');
    if (!root) {
      root = h('div', { id: 'g4-root', class: 'g4-root', 'data-g4-root': '' },
        h('div', { id: 'g4-live', class: 'g4-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }),
        h('div', { id: 'g4-view', class: 'g4-view-root' })
      );
      app.appendChild(root);
    }
    ensureDialog();
    return root;
  }
  function renderShell(tab) {
    var view = document.getElementById('g4-view');
    clear(view);
    var page = h('div', { class: 'g4-page g4-page-' + tab, 'data-g4-view': tab });
    view.appendChild(page);
    return page;
  }
  function pageHead(eyebrow, title, titleId, lede) {
    return h('header', { class: 'g4-page-head' },
      h('p', { class: 'g4-eyebrow' }, eyebrow),
      h('h1', { id: titleId, class: 'g4-page-title', tabindex: '-1' }, title),
      lede ? h('p', { class: 'g4-lede' }, lede) : null
    );
  }
  function loadingBlock(page, id, label) {
    clear(page);
    page.appendChild(h('div', { class: 'g4-state g4-loading', id: id, role: 'status', 'aria-live': 'polite' },
      h('span', { class: 'g4-spinner', 'aria-hidden': 'true' }),
      h('p', {}, label || '正在加载…')));
  }
  function renderRouteError(tab, err) {
    var view = document.getElementById('g4-view'); if (!view) return;
    clear(view);
    var msg = (err && err.message) ? err.message : '未知问题';
    view.appendChild(h('div', { class: 'g4-page g4-page-error', 'data-g4-view': tab },
      h('div', { class: 'g4-state g4-error', id: 'g4-error', role: 'alert' },
        h('p', { class: 'g4-eyebrow' }, '加载遇到问题'),
        h('h1', { class: 'g4-page-title', tabindex: '-1' }, (TAB_TITLES[tab] || '这页') + '暂时没能加载出来'),
        h('p', {}, '本页依赖的本地数据没有读取成功。请检查本地静态服务与数据文件后重试。'),
        h('p', { class: 'g4-muted g4-small g4-error-detail' }, '错误信息：' + msg),
        h('button', { type: 'button', class: 'g4-btn g4-btn-gold', id: 'g4-error-retry', 'data-g4-retry': tab }, svgIcon('reload'), '重试')
      )));
    announce((TAB_TITLES[tab] || '页面') + '加载失败，可点击重试');
  }
  function hashIsG4(hh) { return /^#\/(workbench|planner|favorites|health|search)(?:[\/?]|$)/.test(hh || ''); }
  function onHashChangeOutside() {
    if (!hashIsG4(location.hash || '')) {
      state.tab = null; state.sig = null; state.route = null;
      if (CMD.open) closeCmd(true);
    }
  }
  window.addEventListener('hashchange', onHashChangeOutside);

  async function route(r) {
    if (typeof r === 'string') r = { tab: r };
    r = r || {};
    var tab = G4_TABS.indexOf(r.tab) >= 0 ? r.tab : 'workbench';
    ensureRoot();
    var query = getQuery(r);
    var sigParts = [tab];
    if (tab === 'search') sigParts.push('q=' + qGet(query, 'q'));
    if (tab === 'planner') sigParts.push(['s=' + qGet(query, 's'), 'inv=' + qGet(query, 'inv'), 'choices=' + qGet(query, 'choices'), 'targets=' + qAll(query, 'target').join(','), 'qty=' + qGet(query, 'qty')].join('|'));
    var sig = sigParts.join('§');
    var view = document.getElementById('g4-view');
    var rendered = view ? view.querySelector('[data-g4-view="' + tab + '"]') : null;
    if (state.tab === tab && state.sig === sig && rendered) return;
    var prev = state.tab; var first = !state.ever;
    state.tab = tab; state.sig = sig; state.route = r;
    if (CMD.open) closeCmd(true);
    var boot = document.getElementById('g4-boot'); if (boot) boot.hidden = true;
    document.title = (TAB_TITLES[tab] || '冒险终端') + ' · 勇者之章Ⅲ 图鉴';
    var tabChanged = prev !== tab || first;
    if (!first && tabChanged) {
      try { window.scrollTo(0, 0); } catch (e) { /* */ }
      announce((TAB_TITLES[tab] || '冒险终端') + ' 页面');
    }
    var page = renderShell(tab);
    try {
      if (tab === 'workbench') await viewWorkbench(page);
      else if (tab === 'favorites') await viewFavorites(page);
      else if (tab === 'health') await viewHealth(page);
      else if (tab === 'search') await viewSearch(page, r);
      else if (tab === 'planner') await viewPlanner(page, r);
      state.ever = true;
    } catch (err) {
      state.ever = true;
      if (state.tab === tab && state.sig === sig) renderRouteError(tab, err);
      return;
    }
    if (!first && tabChanged && state.tab === tab) {
      var hd = view.querySelector('[data-g4-view="' + tab + '"] h2.g4-page-title');
      if (hd && typeof hd.focus === 'function') { try { hd.focus({ preventScroll: true }); } catch (e) { try { hd.focus(); } catch (e2) { /* */ } } }
    }
  }
  function hide() { state.tab = null; state.sig = null; state.route = null; if (CMD.open) closeCmd(true); }

  /* ------------------------------------------------------------------ *
   * 最近查看（工作台与收藏共用）
   * ------------------------------------------------------------------ */
  function recentNodes() {
    var list = readRecent();
    if (!list.length) return [h('p', { class: 'g4-empty g4-small' }, '还没有查看过物品。去图鉴逛逛，或从搜索开始。')];
    return list.slice(0, 8).map(function (r) {
      var it = itemById(r.id);
      var nm = (r.name && String(r.name)) || it.name;
      return h('a', { class: 'g4-recent-item', href: itemHref(r.id), 'data-g4-recent': r.id },
        itemTile({ id: r.id, name: nm, ns: r.ns || it.ns }, 30),
        h('span', { class: 'g4-recent-name' }, nm),
        h('span', { class: 'g4-recent-ns' }, r.ns || it.ns || ''));
    });
  }
  function refreshRecentUI() {
    var a = document.getElementById('g4-wb-recent-list'); if (a) { clear(a); appendKids(a, recentNodes()); }
    var b = document.getElementById('g4-fav-recent'); if (b) { clear(b); appendKids(b, recentNodes()); }
  }

  /* ------------------------------------------------------------------ *
   * 工作台
   * ------------------------------------------------------------------ */
  function wbChapterStats(ch, doneSet) {
    var ids = Array.isArray(ch.quests) ? ch.quests : [];
    var d = 0; for (var i = 0; i < ids.length; i++) if (doneSet.has(ids[i])) d++;
    return { total: ids.length, done: d };
  }
  async function viewWorkbench(page) {
    loadingBlock(page, 'g4-wb-loading', '正在整理工作台数据…');
    var res = await Promise.all([loadData('stats'), loadData('progress'), loadData('quests'), loadData('guide')]);
    if (state.tab !== 'workbench') return;
    var stats = res[0] || {}, progress = res[1] || {}, qj = res[2] || {}, guide = res[3] || {};
    var counts = stats.counts || {};
    var quests = qj.quests || {};
    var chapters = Array.isArray(qj.chapters) ? qj.chapters.slice() : [];
    chapters.sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
    var chMap = new Map(); chapters.forEach(function (c) { chMap.set(c.id, c); });
    var groups = Array.isArray(qj.groups) ? qj.groups.slice() : [];
    groups.sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
    var allQuests = Object.keys(quests).map(function (id) { return quests[id]; }).filter(Boolean);
    var completedArr = Array.isArray(progress.completed) ? progress.completed.filter(function (x) { return typeof x === 'string'; }) : [];
    var doneSet = new Set(completedArr);
    var done = 0; allQuests.forEach(function (q) { if (doneSet.has(q.id)) done++; });
    if (typeof progress.matchedCompletedCount === 'number' && isFinite(progress.matchedCompletedCount)) done = Math.max(0, Math.min(allQuests.length || progress.matchedCompletedCount, progress.matchedCompletedCount));
    var total = Number(progress.total) || allQuests.length || Number(counts.quests) || 0;
    var pct = total > 0 ? Math.max(0, Math.min(100, Math.round(done / total * 100))) : 0;

    // 章节顺序：组内章节优先，未分组的章节追加在后
    var chapterOrder = []; var seenCh = new Set();
    groups.forEach(function (g) { (g.chapters || []).forEach(function (cid) { if (chMap.has(cid) && !seenCh.has(cid)) { seenCh.add(cid); chapterOrder.push(chMap.get(cid)); } }); });
    chapters.forEach(function (c) { if (!seenCh.has(c.id)) { seenCh.add(c.id); chapterOrder.push(c); } });

    // 下一步：按章节顺序找「未完成且前置全部完成」的前 4 个任务
    var nexts = [];
    for (var ci = 0; ci < chapterOrder.length && nexts.length < 4; ci++) {
      var ch = chapterOrder[ci]; var ids = Array.isArray(ch.quests) ? ch.quests : [];
      for (var qi = 0; qi < ids.length && nexts.length < 4; qi++) {
        var q = quests[ids[qi]]; if (!q || doneSet.has(q.id)) continue;
        var deps = Array.isArray(q.deps) ? q.deps : [];
        var ok = true; for (var di = 0; di < deps.length; di++) { if (!doneSet.has(deps[di])) { ok = false; break; } }
        if (ok) nexts.push({ q: q, ch: ch });
      }
    }
    // 最近完成 / 解锁（按存档 completed 列表倒序，取仍存在于任务数据的记录）
    var doneQuests = [];
    for (var ri = completedArr.length - 1; ri >= 0 && doneQuests.length < 4; ri--) {
      var dq = quests[completedArr[ri]]; if (dq) doneQuests.push(dq);
    }

    clear(page);
    page.appendChild(pageHead('冒险终端 · OVERVIEW', '冒险工作台', 'g4-wb-heading',
      (progress.save ? '存档「' + progress.save + '」' : '你的存档') + ' 的冒险进度、下一步建议与最近足迹，都由本地数据实时计算。'));
    page.appendChild(h('p', { class: 'g4-status', id: 'g4-wb-status', role: 'status', 'aria-live': 'polite' }, ''));

    // 首次引导（可关闭，刷新不重复）
    var onboarded = false;
    try { onboarded = localStorage.getItem(LS.onboarding) === '1'; } catch (e) { /* */ }
    if (!onboarded) {
      page.appendChild(h('section', { class: 'g4-onboarding', id: 'g4-wb-onboarding', 'aria-labelledby': 'g4-wb-onboarding-title' },
        h('div', { class: 'g4-onboarding-head' },
          h('p', { class: 'g4-eyebrow' }, '首次使用引导'),
          h('h2', { id: 'g4-wb-onboarding-title' }, '欢迎来到冒险终端'),
          h('p', { class: 'g4-muted g4-small' }, '这里是 G4 新增的工作台。四件小事带你快速上手；关闭后不会再自动出现。')),
        h('ul', { class: 'g4-onboarding-list' },
          h('li', {}, h('strong', {}, '看一眼工作台：'), '进度环、下一步建议与章节概览都随任务存档变化。'),
          h('li', {}, h('strong', {}, '随时找东西：'), '顶部「图鉴」支持名称 / ID / 拼音；按 Ctrl+K（⌘K）打开命令面板，可搜物品、任务、仪式、配方、攻略与页面。'),
          h('li', {}, h('strong', {}, '做一份计划：'), '在「规划台」添加目标与库存，自动得到配方树、基础材料、缺口与制作顺序；物品详情可「加入规划台」。'),
          h('li', {}, h('strong', {}, '留下笔记与收藏：'), '收藏、笔记、计划和最近查看只保存在本机浏览器，可在「收藏」页导出 / 导入 JSON。')),
        h('div', { class: 'g4-onboarding-actions' },
          h('button', { type: 'button', class: 'g4-btn g4-btn-gold', id: 'g4-wb-onboarding-close' }, svgIcon('check'), '知道了，开始冒险'),
          h('a', { class: 'g4-btn', href: '#/health' }, '看看数据健康'))
      ));
    }

    // 进度卡
    var ring = h('div', { class: 'g4-ring', role: 'img', 'aria-label': '任务进度 ' + pct + '%，已完成 ' + done + ' / ' + total },
      h('span', { class: 'g4-ring-num' }, pct + '%'),
      h('span', { class: 'g4-ring-cap' }, '任务进度'));
    ring.style.setProperty('--g4-pct', String(pct));
    var progressCard = h('section', { class: 'g4-card g4-wb-progress', id: 'g4-wb-progress', 'aria-labelledby': 'g4-wb-progress-title', 'data-g4-progress-pct': String(pct), 'data-g4-progress-done': String(done), 'data-g4-progress-total': String(total) },
      h('div', { class: 'g4-wb-progress-top' }, ring,
        h('div', { class: 'g4-wb-progress-copy' },
          h('h2', { id: 'g4-wb-progress-title' }, '存档进度'),
          h('p', { class: 'g4-wb-progress-line' }, '已完成 ', h('strong', {}, String(done)), ' / ', h('strong', {}, String(total)), ' 个任务'),
          h('p', { class: 'g4-muted g4-small' }, '存档：' + (progress.save || '未命名') + ' · 进度更新于 ' + (progress.updatedAt || '未知')),
          (completedArr.length > done) ? h('p', { class: 'g4-muted g4-small' }, '完成记录共 ' + completedArr.length + ' 条（另有 ' + (completedArr.length - done) + ' 条已不在当前任务数据中，不计入进度）。') : null,
          h('div', { class: 'g4-actions' },
            h('a', { class: 'g4-btn g4-btn-gold', href: '#/quests' }, svgIcon('map'), '查看任务路线'),
            h('a', { class: 'g4-btn', href: '#/planner' }, svgIcon('scroll'), '打开规划台'))
        )
      ));

    // 接下来
    var nextCard = h('section', { class: 'g4-card g4-wb-next', id: 'g4-wb-next', 'aria-labelledby': 'g4-wb-next-title' },
      h('div', { class: 'g4-card-head' },
        h('h2', { id: 'g4-wb-next-title' }, '接下来可以做什么'),
        h('span', { class: 'g4-meta' }, '由进度实时计算')),
      nexts.length ? h('div', { class: 'g4-next-list' }, nexts.map(function (x) {
        return h('article', { class: 'g4-next-item', 'data-g4-next': x.q.id },
          h('p', { class: 'g4-next-chapter' }, svgIcon('map'), x.ch.title || '未命名章节'),
          h('a', { class: 'g4-next-title', href: questHref(x.q.c || x.ch.id, x.q.id) }, x.q.t || x.q.id),
          h('a', { class: 'g4-btn g4-btn-sm', href: questHref(x.q.c || x.ch.id, x.q.id), 'aria-label': '打开任务：' + (x.q.t || x.q.id) }, '打开任务', svgIcon('arrow-right')));
      })) : h('p', { class: 'g4-empty g4-small', id: 'g4-wb-next-empty' },
        total > 0 && done >= total ? '全部任务都已完成，去收藏页整理你的战利品或笔记吧。' : total === 0 ? '任务数据为空，暂时没有可推荐的任务。' : '当前没有前置条件已满足的未完成任务；可能剩下的任务还在等待前置，或位于尚未解锁的分支。'),
      nexts.length ? h('p', { class: 'g4-muted g4-small' }, '计算口径：按「组 → 章节 → 任务」顺序，取未完成且 deps 全部已完成的前 4 个任务。') : null,
      h('div', { class: 'g4-actions' }, h('a', { class: 'g4-linkbtn', href: '#/quests' }, '查看全部任务路线 →')));

    page.appendChild(h('div', { class: 'g4-wb-grid' }, progressCard, nextCard));

    // 快捷搜索与快捷入口
    page.appendChild(h('section', { class: 'g4-card g4-wb-quick', 'aria-labelledby': 'g4-wb-quick-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-wb-quick-title' }, '快捷搜索'), h('span', { class: 'g4-meta' }, '物品 · 任务 · 仪式 · 配方 · 攻略')),
      h('form', { class: 'g4-wb-search', id: 'g4-wb-search-form', role: 'search', 'aria-label': '快捷搜索' },
        h('label', { class: 'g4-sr', for: 'g4-wb-search' }, '搜索物品、任务、仪式、配方或攻略'),
        h('input', { id: 'g4-wb-search', class: 'g4-input', type: 'search', placeholder: '搜索物品、任务、仪式…（Enter 搜索）', autocomplete: 'off' }),
        h('button', { type: 'submit', class: 'g4-btn g4-btn-gold', id: 'g4-wb-search-btn' }, svgIcon('search'), '搜索')),
      h('div', { class: 'g4-quick-links', 'aria-label': '快捷入口' },
        h('a', { class: 'g4-quick-link', href: '#/planner' }, svgIcon('scroll'), h('span', {}, '规划台'), h('small', {}, '多目标 · 库存 · 配方树')),
        h('a', { class: 'g4-quick-link', href: '#/favorites' }, svgIcon('pin'), h('span', {}, '收藏与笔记'), h('small', {}, '我的数据、导出与导入')),
        h('a', { class: 'g4-quick-link', href: '#/health' }, svgIcon('shield'), h('span', {}, '数据健康'), h('small', {}, '构建快照 · 数据体检')),
        h('a', { class: 'g4-quick-link', href: '#/search' }, svgIcon('search'), h('span', {}, '搜索全站'), h('small', {}, '物品 / 任务 / 仪式 / 配方 / 攻略')))
    ));

    // 最近获得 / 解锁 与 最近查看
    page.appendChild(h('div', { class: 'g4-wb-grid g4-wb-grid-even' },
      h('section', { class: 'g4-card', id: 'g4-wb-done', 'aria-labelledby': 'g4-wb-done-title' },
        h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-wb-done-title' }, '最近获得 / 解锁'), h('span', { class: 'g4-meta' }, '任务存档记录')),
        doneQuests.length ? h('ul', { class: 'g4-done-list' }, doneQuests.map(function (q) {
          var c = chMap.get(q.c) || {};
          return h('li', { 'data-g4-done-quest': q.id },
            h('a', { href: questHref(q.c, q.id) }, q.t || q.id),
            h('span', { class: 'g4-meta' }, c.title || ''));
        })) : h('p', { class: 'g4-empty g4-small' }, '还没有已完成的任务。完成的任务会按存档记录出现在这里。'),
        h('p', { class: 'g4-muted g4-small' }, '来自进度文件的 completed 列表；优先展示最近 4 条仍在任务数据中的完成记录。')),
      h('section', { class: 'g4-card', id: 'g4-wb-recent', 'aria-labelledby': 'g4-wb-recent-title' },
        h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-wb-recent-title' }, '最近查看'),
          h('button', { type: 'button', class: 'g4-linkbtn', id: 'g4-wb-clear-recent' }, '清空最近查看')),
        h('div', { class: 'g4-recent-list', id: 'g4-wb-recent-list' }, recentNodes()),
        h('p', { class: 'g4-muted g4-small' }, '最近查看最多保留 12 条，打开物品详情后自动更新。'))
    ));

    // 数据概览
    var statItems = [
      { key: 'items', label: '件物品', value: counts.items, href: '#/' },
      { key: 'recipes', label: '条配方', value: counts.recipes, href: null },
      { key: 'quests', label: '个任务', value: counts.quests, href: '#/quests' },
      { key: 'rituals', label: '条仪式', value: counts.rituals, href: '#/rituals' },
      { key: 'guide', label: '个攻略阶段', value: (guide.phases || []).length, href: '#/guide' },
      { key: 'chapters', label: '个章节', value: chapters.length, href: '#/quests' }
    ];
    page.appendChild(h('section', { class: 'g4-card', id: 'g4-wb-stats', 'aria-labelledby': 'g4-wb-stats-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-wb-stats-title' }, '数据概览'), h('span', { class: 'g4-meta' }, '构建于 ' + (stats.builtAt || '未知') + ' · ' + (stats.pack || ''))),
      h('ul', { class: 'g4-stat-grid' }, statItems.map(function (s) {
        var inner = [h('strong', { 'data-g4-stat': s.key }, plainNum(s.value)), h('span', {}, s.label)];
        return h('li', {}, s.href ? h('a', { class: 'g4-stat-link', href: s.href }, inner) : h('span', { class: 'g4-stat-link' }, inner));
      })),
      h('p', { class: 'g4-muted g4-small' }, '数量来自 build 产物 stats.json；攻略阶段数与章节数按 guide.json / quests.json 实际条目计数。')));

    // 章节概览
    var groupInfos = [];
    var grouped = new Set();
    groups.forEach(function (g) {
      var chs = (g.chapters || []).map(function (cid) { return chMap.get(cid); }).filter(Boolean);
      chs.forEach(function (c) { grouped.add(c.id); });
      groupInfos.push({ id: g.id, title: g.title || '未命名分组', order: Number(g.order) || 0, chapters: chs });
    });
    var rest = chapters.filter(function (c) { return !grouped.has(c.id); });
    if (rest.length) groupInfos.push({ id: '_rest', title: '其他章节', order: 999, chapters: rest });
    var groupDone = 0, groupTotal = 0;
    groupInfos.forEach(function (gi) { gi.chapters.forEach(function (c) { var st = wbChapterStats(c, doneSet); groupDone += st.done; groupTotal += st.total; }); });
    page.appendChild(h('section', { class: 'g4-card', id: 'g4-wb-chapters', 'aria-labelledby': 'g4-wb-chapters-title' },
      h('div', { class: 'g4-card-head' },
        h('h2', { id: 'g4-wb-chapters-title' }, '章节概览'),
        h('span', { class: 'g4-meta', id: 'g4-wb-chapter-total' }, groupInfos.length + ' 组 · ' + chapters.length + ' 章 · ' + fmt(groupTotal) + ' 个任务')),
      h('div', { class: 'g4-wb-groups' }, groupInfos.map(function (gi) {
        var gd = 0, gt = 0;
        gi.chapters.forEach(function (c) { var st = wbChapterStats(c, doneSet); gd += st.done; gt += st.total; });
        return h('div', { class: 'g4-wb-group', 'data-g4-group': gi.id },
          h('div', { class: 'g4-wb-group-head' }, h('h3', {}, gi.title), h('span', { class: 'g4-meta' }, gd + ' / ' + gt + ' 完成')),
          h('ul', { class: 'g4-chapter-list' }, gi.chapters.map(function (c) {
            var st = wbChapterStats(c, doneSet);
            var a = h('a', { class: 'g4-chapter-chip', href: '#/quests/' + encodeURIComponent(c.id), 'data-g4-chapter': c.id, 'data-g4-chapter-done': String(st.done), 'data-g4-chapter-total': String(st.total) },
              h('span', { class: 'g4-chapter-title' }, c.title || c.id),
              h('span', { class: 'g4-chapter-count' }, st.done + '/' + st.total));
            a.style.setProperty('--g4-pct', String(st.total ? Math.round(st.done / st.total * 100) : 0));
            return h('li', {}, a);
          })));
      })),
      h('p', { class: 'g4-muted g4-small' }, '合计 ' + groupDone + ' / ' + groupTotal + ' 个任务已完成；点击章节进入对应任务路线。')));

    // 底部状态（可被操作更新：如清空最近查看）
    page.appendChild(h('p', { class: 'g4-status', id: 'g4-wb-foot-status', role: 'status', 'aria-live': 'polite' }, ''));
    announce('工作台已载入：已完成 ' + done + ' / ' + total + ' 个任务，' + nexts.length + ' 个下一步建议');
  }

  /* ------------------------------------------------------------------ *
   * 我的数据：导出 / 导入（收藏页）
   * ------------------------------------------------------------------ */
  function downloadJSON(filename, obj) {
    var text = JSON.stringify(obj, null, 2);
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a);
    try { a.click(); } catch (e) { /* */ }
    setTimeout(function () { try { document.body.removeChild(a); } catch (e) { /* */ } try { URL.revokeObjectURL(url); } catch (e2) { /* */ } }, 800);
  }
  function readPlannerInventory() {
    var inv = lsGet(LS.inv, {});
    if (!inv || typeof inv !== 'object' || Array.isArray(inv)) inv = {};
    var out = {};
    for (var k in inv) { if (Object.prototype.hasOwnProperty.call(inv, k)) { var n = Number(inv[k]); if (isFinite(n) && n >= 0) out[k] = Math.floor(n); } }
    return out;
  }
  function readPlannerStrategy() {
    var s = lsGet(LS.strategy, 'first');
    return (s === 'first' || s === 'most-output' || s === 'min-deficit') ? s : 'first';
  }
  function myDataSnapshot() {
    return {
      schema: 'y3.g4.mydata/v1', version: 1, exportedAt: nowISO(),
      favorites: readFavIds(), notes: readNotes(), plans: readPlans(), recent: readRecent(),
      plannerInventory: readPlannerInventory(), plannerStrategy: readPlannerStrategy(), searchHistory: readSearchHistory()
    };
  }
  function exportMyData() {
    var data = myDataSnapshot();
    var name = 'y3-g4-mydata-' + stamp() + '.json';
    downloadJSON(name, data);
    var m = '已导出 ' + name + '（收藏 ' + data.favorites.length + ' · 笔记 ' + Object.keys(data.notes).length + ' · 计划 ' + data.plans.length + '）';
    var msg = document.getElementById('g4-fav-import-msg'); if (msg) msg.textContent = m;
    var st = document.getElementById('g4-fav-status'); if (st) st.textContent = m;
    announce(m);
    return data;
  }
  function sanitizeMyData(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('根节点应为 JSON 对象');
    var out = {};
    if (raw.favorites !== undefined) {
      if (!Array.isArray(raw.favorites) || raw.favorites.some(function (x) { return typeof x !== 'string'; })) throw new Error('favorites 应为字符串数组');
      out.favorites = raw.favorites;
    }
    if (raw.notes !== undefined) {
      if (!raw.notes || typeof raw.notes !== 'object' || Array.isArray(raw.notes)) throw new Error('notes 应为对象');
      for (var nk in raw.notes) { if (Object.prototype.hasOwnProperty.call(raw.notes, nk) && typeof raw.notes[nk] !== 'string') throw new Error('notes 的值应为字符串'); }
      out.notes = raw.notes;
    }
    if (raw.plans !== undefined) {
      if (!Array.isArray(raw.plans)) throw new Error('plans 应为数组');
      out.plans = raw.plans.filter(function (p) { return p && typeof p === 'object' && typeof p.id === 'string'; }).map(function (p) {
        var inv = (p.inventory && typeof p.inventory === 'object' && !Array.isArray(p.inventory)) ? p.inventory : {};
        return {
          id: p.id, name: typeof p.name === 'string' && p.name.trim() ? p.name : '未命名计划',
          createdAt: p.createdAt || '', updatedAt: p.updatedAt || '',
          targets: Array.isArray(p.targets) ? p.targets.filter(function (t) { return t && typeof t.id === 'string'; }).map(function (t) { return { id: t.id, qty: Math.max(1, Math.ceil(Number(t.qty) || 1)) }; }) : [],
          inventory: inv,
          strategy: (p.strategy === 'first' || p.strategy === 'most-output' || p.strategy === 'min-deficit') ? p.strategy : 'first',
          choices: (p.choices && typeof p.choices === 'object') ? p.choices : { recipes: {}, candidates: {} }
        };
      });
    }
    if (raw.recent !== undefined) {
      if (!Array.isArray(raw.recent)) throw new Error('recent 应为数组');
      out.recent = raw.recent.filter(function (r) { return r && typeof r === 'object' && typeof r.id === 'string'; }).slice(0, 12).map(function (r) { return { id: r.id, name: r.name || '', ns: r.ns || '', icon: r.icon || '' }; });
    }
    if (raw.plannerInventory !== undefined) {
      if (!raw.plannerInventory || typeof raw.plannerInventory !== 'object' || Array.isArray(raw.plannerInventory)) throw new Error('plannerInventory 应为对象');
      out.plannerInventory = raw.plannerInventory;
    }
    if (raw.plannerStrategy !== undefined) {
      if (typeof raw.plannerStrategy !== 'string') throw new Error('plannerStrategy 应为字符串');
      out.plannerStrategy = raw.plannerStrategy;
    }
    if (raw.searchHistory !== undefined) {
      if (!Array.isArray(raw.searchHistory) || raw.searchHistory.some(function (x) { return typeof x !== 'string'; })) throw new Error('searchHistory 应为字符串数组');
      out.searchHistory = raw.searchHistory;
    }
    return out;
  }
  function applyImportedData(raw) {
    var d = sanitizeMyData(raw);
    var c = { favorites: 0, notes: 0, plans: 0 };
    if (d.favorites) {
      var fav = readFavIds();
      d.favorites.forEach(function (id) { if (id && fav.indexOf(id) < 0) { fav.unshift(id); c.favorites++; } });
      writeFavIds(fav);
    }
    if (d.notes) {
      var nn = readNotes();
      for (var k in d.notes) { if (!Object.prototype.hasOwnProperty.call(d.notes, k)) continue; if (d.notes[k].trim() === '') delete nn[k]; else { nn[k] = d.notes[k]; c.notes++; } }
      writeNotes(nn);
    }
    if (d.plans) {
      var plans = readPlans();
      d.plans.forEach(function (p) {
        var i = -1; for (var j = 0; j < plans.length; j++) { if (plans[j].id === p.id) { i = j; break; } }
        if (i >= 0) plans[i] = p; else plans.push(p);
        c.plans++;
      });
      writePlans(plans);
    }
    if (d.recent) saveRecent(d.recent);
    if (d.plannerInventory) {
      var inv = readPlannerInventory();
      for (var ik in d.plannerInventory) { if (Object.prototype.hasOwnProperty.call(d.plannerInventory, ik)) { var v = Number(d.plannerInventory[ik]); if (isFinite(v) && v >= 0) inv[ik] = Math.floor(v); } }
      lsSet(LS.inv, inv);
    }
    if (d.plannerStrategy && ['first', 'most-output', 'min-deficit'].indexOf(d.plannerStrategy) >= 0) lsSet(LS.strategy, d.plannerStrategy);
    if (d.searchHistory) {
      var seen = {}; var merged = [];
      d.searchHistory.concat(readSearchHistory()).forEach(function (q) { q = String(q || '').trim(); if (q && !seen[q]) { seen[q] = 1; merged.push(q); } });
      lsSet(LS.searchHistory, merged.slice(0, 8));
    }
    return c;
  }
  function importMyDataFile(file) {
    if (!file) return;
    var msg = document.getElementById('g4-fav-import-msg');
    function setMsg(text, tone) { if (msg) { msg.textContent = text; msg.setAttribute('data-tone', tone || ''); } }
    var reader = new FileReader();
    reader.onerror = function () { setMsg('导入失败：文件读取失败（未改动现有数据）。', 'err'); announce('导入失败：文件读取失败'); };
    reader.onload = function () {
      var raw;
      try { raw = JSON.parse(String(reader.result || '')); }
      catch (e) { setMsg('导入失败：文件不是有效的 JSON（未改动现有数据）。', 'err'); announce('导入失败：文件不是有效的 JSON'); return; }
      try {
        var c = applyImportedData(raw);
        var m = '已导入：收藏 +' + c.favorites + ' · 笔记 ' + c.notes + ' · 计划 ' + c.plans + '。';
        setMsg(m, 'ok'); announce(m);
        var st = document.getElementById('g4-fav-status'); if (st) st.textContent = m;
        if (state.tab === 'favorites') renderFavoritesList();
        refreshRecentUI();
      } catch (e2) {
        var mm = '导入失败：文件结构不符合「我的数据」格式（未改动现有数据）。' + (e2 && e2.message ? '（' + e2.message + '）' : '');
        setMsg(mm, 'err'); announce('导入失败：文件结构不符合要求');
      }
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------ *
   * 收藏与笔记
   * ------------------------------------------------------------------ */
  state.favQuery = '';
  var noteTimers = {};
  function noteStateEl(id) {
    var els = $$('[data-g4-note-state]');
    for (var i = 0; i < els.length; i++) if (els[i].getAttribute('data-g4-note-state') === id) return els[i];
    return null;
  }
  function persistNote(id, ta, auto) {
    var has = setNote(id, ta ? ta.value : '');
    var el = noteStateEl(id);
    if (el) { el.textContent = has ? ('已保存 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false })) : '暂无笔记'; el.setAttribute('data-tone', 'ok'); }
    if (!auto) announce(has ? '笔记已保存' : '笔记已清空');
    return has;
  }
  function scheduleNoteSave(id, ta) {
    if (noteTimers[id]) clearTimeout(noteTimers[id]);
    var el = noteStateEl(id); if (el) { el.textContent = '正在输入，稍后自动保存…'; el.setAttribute('data-tone', ''); }
    noteTimers[id] = setTimeout(function () { delete noteTimers[id]; persistNote(id, ta, true); }, 400);
  }
  function renderFavoritesList() {
    var host = document.getElementById('g4-fav-list'); if (!host) return;
    var inp = document.getElementById('g4-fav-search'); state.favQuery = inp ? inp.value : (state.favQuery || '');
    var q = String(state.favQuery || '').trim().toLowerCase();
    var ids = readFavIds(); var notes = readNotes();
    var countEl = document.getElementById('g4-fav-count');
    if (countEl) countEl.textContent = '共 ' + ids.length + ' 件收藏 · ' + Object.keys(notes).length + ' 条笔记';
    var rows = ids.map(function (id) { var it = itemById(id); return { id: id, name: it.name || id, ns: it.ns || nsOf(id) }; });
    var shown = q ? rows.filter(function (r) { return (r.id + ' ' + r.name + ' ' + r.ns).toLowerCase().indexOf(q) >= 0; }) : rows;
    clear(host);
    if (!ids.length) {
      host.appendChild(h('div', { class: 'g4-empty', id: 'g4-fav-empty' },
        h('p', {}, '还没有收藏任何物品。'),
        h('p', { class: 'g4-small g4-muted' }, '打开任意物品详情，点击「☆ 收藏」即可加入这里。'),
        h('a', { class: 'g4-btn g4-btn-gold', href: '#/' }, '去图鉴看看')));
      return;
    }
    if (!shown.length) {
      host.appendChild(h('div', { class: 'g4-empty', id: 'g4-fav-empty' },
        h('p', {}, '没有匹配「' + state.favQuery + '」的收藏。'),
        h('p', { class: 'g4-small g4-muted' }, '换个关键词，或清空筛选。')));
      return;
    }
    var frag = document.createDocumentFragment();
    shown.forEach(function (r, i) {
      var note = typeof notes[r.id] === 'string' ? notes[r.id] : '';
      var ta = h('textarea', { class: 'g4-textarea', id: 'g4-note-' + i, 'data-g4-note': r.id, rows: '3', placeholder: '写下获取途径、用途或自己的备忘…（自动保存）', 'aria-label': '笔记：' + r.name });
      ta.value = note;
      frag.appendChild(h('article', { class: 'g4-fav-card', 'data-g4-fav-card': r.id },
        h('div', { class: 'g4-fav-head' },
          itemTile(r, 44),
          h('div', { class: 'g4-fav-title' },
            h('a', { class: 'g4-fav-name', href: itemHref(r.id) }, r.name),
            h('code', { class: 'g4-id' }, r.id)),
          h('div', { class: 'g4-fav-actions' },
            h('a', { class: 'g4-btn g4-btn-sm', href: itemHref(r.id) }, '查看详情'),
            h('button', { type: 'button', class: 'g4-btn g4-btn-sm g4-danger', 'data-g4-fav-remove': r.id, 'aria-label': '取消收藏：' + r.name }, '取消收藏'))),
        h('label', { class: 'g4-sr', for: 'g4-note-' + i }, '笔记：' + r.name),
        ta,
        h('div', { class: 'g4-note-foot' },
          h('span', { class: 'g4-note-state', 'data-g4-note-state': r.id, role: 'status' }, note ? '已保存' : '暂无笔记'),
          h('button', { type: 'button', class: 'g4-btn g4-btn-sm', 'data-g4-note-save': r.id }, '保存笔记'))
      ));
    });
    host.appendChild(frag);
  }
  async function viewFavorites(page) {
    loadingBlock(page, 'g4-fav-loading', '正在读取收藏…');
    var idxErr = null;
    try { await ensureItemIndex(); } catch (e) { idxErr = e; }
    if (state.tab !== 'favorites') return;
    state.favQuery = '';
    clear(page);
    page.appendChild(pageHead('收藏夹 · MY DATA', '收藏与笔记', 'g4-fav-heading', '收藏的物品、随手笔记与个人数据都只保存在这台设备的浏览器里。可导出 JSON 备份，或导入到另一台设备；导入为合并，不会删除现有数据。'));
    page.appendChild(h('p', { class: 'g4-status', id: 'g4-fav-status', role: 'status', 'aria-live': 'polite' }, idxErr ? '物品索引加载失败：' + idxErr.message + '（收藏列表仍可查看 ID）' : ''));
    page.appendChild(h('section', { class: 'g4-card g4-fav-toolbar-card', 'aria-label': '收藏与笔记工具' },
      h('div', { class: 'g4-toolbar' },
        h('label', { class: 'g4-sr', for: 'g4-fav-search' }, '按名称或 ID 筛选收藏'),
        h('input', { type: 'search', class: 'g4-input g4-fav-search', id: 'g4-fav-search', placeholder: '筛选收藏名称 / ID…', autocomplete: 'off' }),
        h('button', { type: 'button', class: 'g4-btn g4-btn-gold', id: 'g4-fav-export' }, svgIcon('external'), '导出我的数据'),
        h('button', { type: 'button', class: 'g4-btn', id: 'g4-fav-import' }, svgIcon('history'), '导入数据'),
      h('input', { type: 'file', id: 'g4-fav-import-file', class: 'g4-file-input', accept: 'application/json,.json', tabindex: '-1', 'aria-label': '选择要导入的收藏与笔记 JSON 文件' }),
        h('span', { class: 'g4-meta', id: 'g4-fav-count' }, '')),
      h('p', { class: 'g4-status g4-small', id: 'g4-fav-import-msg', role: 'status', 'aria-live': 'polite' }, ''),
      h('p', { class: 'g4-muted g4-small' }, '导出内容：收藏、笔记、规划台保存的计划、最近查看、规划台库存与策略、搜索历史。导入按 id 合并计划与收藏、合并笔记与库存，不删除现有数据。')));
    page.appendChild(h('div', { id: 'g4-fav-list', class: 'g4-fav-list' }));
    page.appendChild(h('section', { class: 'g4-card', id: 'g4-fav-recent-card', 'aria-labelledby': 'g4-fav-recent-title' },
      h('div', { class: 'g4-card-head' },
        h('h2', { id: 'g4-fav-recent-title' }, '最近查看'),
        h('button', { type: 'button', class: 'g4-linkbtn', id: 'g4-fav-clear-recent' }, '清空最近查看')),
      h('div', { class: 'g4-recent-list', id: 'g4-fav-recent' }, recentNodes())));
    renderFavoritesList();
    announce('收藏页已载入：' + readFavIds().length + ' 件收藏');
  }

  /* ------------------------------------------------------------------ *
   * 数据健康
   * ------------------------------------------------------------------ */
  function computeHealth(indexItems, badges, rituals, stats) {
    var out = {
      missingIcons: [], emptyNames: [], orphanIds: [], dups: [], unknownSlots: [], unknownRituals: [], allUnknown: [],
      typeUnknown: [], gradeC: [], evidenceGaps: []
    };
    var byName = new Map();
    indexItems.forEach(function (it) {
      if (!it.icon) out.missingIcons.push(it);
      if (!String(it.name || '').trim()) out.emptyNames.push(it);
      var key = String(it.name || '').trim();
      if (key) { if (!byName.has(key)) byName.set(key, []); byName.get(key).push(it); }
    });
    byName.forEach(function (arr, name) { if (arr.length > 1) out.dups.push({ name: name, items: arr }); });
    out.dups.sort(function (a, b) { return b.items.length - a.items.length || a.name.localeCompare(b.name, 'zh'); });
    var b = badges && typeof badges === 'object' ? badges : {};
    Object.keys(b).forEach(function (id) {
      var v = b[id];
      var z = Array.isArray(v) && Number(v[0]) === 0 && Number(v[1]) === 0;
      if (z) out.orphanIds.push(id);
    });
    var rj = rituals || {};
    var types = Array.isArray(rj.types) ? rj.types : Object.keys(rj.types || {}).map(function (k) { var t = rj.types[k] || {}; return t.id ? t : Object.assign({ id: k }, t); });
    types.forEach(function (t) { if (!t) return; if (t.placementClass === 'unknown' || t.placementUnknown === true) out.typeUnknown.push(t); });
    var recs = rj.recipes || {};
    Object.keys(recs).forEach(function (rid) {
      var r = recs[rid] || {}; var slots = Array.isArray(r.slots) ? r.slots : [];
      var un = 0, unkList = [];
      slots.forEach(function (s, si) { if (s && s.constraint === 'unknown') { un++; unkList.push({ ritualId: r.id || rid, ritualName: r.name || rid, slotId: s.slotId || s.id || ('slot-' + (si + 1)), labelNo: s.labelNo || s.no || (si + 1), name: s.name || '' }); } });
      if (un > 0) { out.unknownRituals.push({ id: r.id || rid, name: r.name || rid, typeName: r.typeName || '', unknown: un, total: slots.length }); out.unknownSlots = out.unknownSlots.concat(unkList); }
      if (slots.length > 0 && un === slots.length) out.allUnknown.push({ id: r.id || rid, name: r.name || rid, unknown: un, total: slots.length });
      if (r.evidenceGrade !== 'A') out.gradeC.push({ id: r.id || rid, name: r.name || rid, grade: r.evidenceGrade || '未标注', typeName: r.typeName || '' });
      if (r.evidenceGrade === 'A' && (!Array.isArray(r.evidenceRefs) || r.evidenceRefs.length === 0)) out.evidenceGaps.push({ id: r.id || rid, name: r.name || rid });
    });
    out.typeUnknownCount = out.typeUnknown.length;
    out.unknownSlotCount = out.unknownSlots.length;
    out.unknownRitualCount = out.unknownRituals.length;
    out.allUnknownCount = out.allUnknown.length;
    out.duplicateGroupCount = out.dups.length;
    out.duplicateItemCount = out.dups.reduce(function (n, g) { return n + g.items.length; }, 0);
    try { out.badgeKeys = Object.keys(b).length; } catch (e) { out.badgeKeys = 0; }
    out.totalRituals = Object.keys(recs).length;
    out.totalTypes = types.length;
    return out;
  }
  function healthDetailSpec(key, calc) {
    switch (key) {
      case 'missing-icons': return { title: '缺失图标的物品', desc: 'index.json 中 icon 字段为空的物品；界面上以首字色块占位。', items: calc.missingIcons, href: function (x) { return itemHref(x.id); }, label: function (x) { return (x.name || x.id) + ' — ' + x.id; } };
      case 'orphans': return { title: '无徽章数据的物品（[0,0]）', desc: 'badges.json 中对应值为 [0,0]（无「获得 / 解锁」徽章记录）的物品 ID。', items: calc.orphanIds, href: function (id) { return itemHref(id); }, label: function (id) { return (itemById(id).name || id) + ' — ' + id; } };
      case 'unknown-rituals': return { title: '含未考证槽位的仪式', desc: '至少有一个 slot.constraint === "unknown" 的仪式。清单是数据状态，不代表游戏内不可用。', items: calc.unknownRituals, href: function (x) { return '#/ritual/' + encodeURIComponent(x.id); }, label: function (x) { return (x.name || x.id) + ' — ' + (x.typeName || '') + '（' + x.unknown + '/' + x.total + ' 槽未考证）'; } };
      case 'duplicate-names': return { title: '重名物品', desc: '中文名完全相同的物品分组（同名不同 ID，可能是不同模组的同名物）。', items: calc.dups, href: null, label: null, render: function (g) { return h('div', { class: 'g4-health-dup' }, h('strong', {}, g.name + ' ×' + g.items.length), h('div', { class: 'g4-health-dup-items' }, g.items.map(function (it) { return h('a', { href: itemHref(it.id) }, it.id); }))); } };
      case 'unknown-slots': return { title: '未考证槽位', desc: '所有 constraint === "unknown" 的仪式槽位（含所属仪式）。', items: calc.unknownSlots, href: function (x) { return '#/ritual/' + encodeURIComponent(x.ritualId); }, label: function (x) { return (x.ritualName || x.ritualId) + ' · 槽位 ' + x.labelNo + ' ' + (x.name || '') + ' — ' + x.ritualId; } };
      case 'empty-names': return { title: '空名称物品', desc: 'name 字段为空的物品。', items: calc.emptyNames, href: function (x) { return itemHref(x.id); }, label: function (x) { return x.id; } };
      case 'evidence-gaps': return { title: '缺证据引用的 A 级仪式', desc: 'evidenceGrade === "A" 但 evidenceRefs 为空的仪式（应为 0）。', items: calc.evidenceGaps, href: function (x) { return '#/ritual/' + encodeURIComponent(x.id); }, label: function (x) { return (x.name || x.id) + ' — ' + x.id; } };
      case 'grade-c': return { title: '非 A 级证据的仪式', desc: 'evidenceGrade 不是 "A" 的仪式。', items: calc.gradeC, href: function (x) { return '#/ritual/' + encodeURIComponent(x.id); }, label: function (x) { return (x.name || x.id) + ' — ' + x.grade + ' 级 · ' + (x.typeName || '') + ' · ' + x.id; } };
      case 'unknown-types': return { title: '摆放类型未考证的仪式大类', desc: 'placementClass === "unknown" 的仪式类型定义。', items: calc.typeUnknown, href: function (t) { return '#/rituals'; }, label: function (t) { return (t.name || t.typeName || t.id) + ' — ' + t.id; } };
      default: return null;
    }
  }
  function renderHealthDetail(key) {
    var calc = state.healthCalc; if (!calc) return;
    var spec = healthDetailSpec(key, calc); if (!spec) return;
    var detail = document.getElementById('g4-health-detail'); if (!detail) return;
    var opener = state.healthOpener || null;
    var total = spec.items.length; var limit = 150; var shown = spec.items.slice(0, limit);
    clear(detail);
    detail.hidden = false;
    detail.appendChild(h('div', { class: 'g4-card-head' },
      h('h2', { id: 'g4-health-detail-title', tabindex: '-1' }, spec.title),
      h('button', { type: 'button', class: 'g4-btn g4-btn-sm', 'data-g4-health-close': '1', id: 'g4-health-detail-close' }, svgIcon('close'), '收起清单')));
    detail.appendChild(h('p', { class: 'g4-muted g4-small', id: 'g4-health-detail-desc' }, spec.desc));
    detail.appendChild(h('p', { class: 'g4-meta', id: 'g4-health-detail-count' }, '共 ' + fmt(total) + ' 条' + (total > limit ? '，当前显示前 ' + limit + ' 条（其余 ' + fmt(total - limit) + ' 条未展开）' : '')));
    var listEl = h('div', { class: 'g4-health-list', id: 'g4-health-detail-list' });
    if (!total) listEl.appendChild(h('p', { class: 'g4-empty g4-small' }, '这一类目前没有条目。'));
    else shown.forEach(function (x) {
      var li;
      if (spec.render) li = h('div', { class: 'g4-health-row g4-health-row-group' }, spec.render(x));
      else if (spec.href) li = h('div', { class: 'g4-health-row' }, h('a', { href: spec.href(x) }, spec.label(x)));
      else li = h('div', { class: 'g4-health-row' }, spec.label ? spec.label(x) : String(x));
      listEl.appendChild(li);
    });
    detail.appendChild(listEl);
    state.healthDetail = key;
    try { detail.scrollIntoView({ block: 'nearest' }); } catch (e) { /* */ }
    var closeBtn = document.getElementById('g4-health-detail-close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    announce(spec.title + '：共 ' + total + ' 条' + (total > limit ? '，显示前 ' + limit + ' 条' : ''));
  }
  function closeHealthDetail() {
    var detail = document.getElementById('g4-health-detail'); if (detail) { detail.hidden = true; clear(detail); }
    var opener = state.healthOpener;
    state.healthDetail = null; state.healthOpener = null;
    if (opener && document.contains(opener)) { try { opener.focus({ preventScroll: true }); } catch (e) { /* */ } }
    announce('已收起清单');
  }
  async function viewHealth(page) {
    loadingBlock(page, 'g4-health-loading', '正在体检数据…');
    var res = await Promise.all([loadData('stats'), ensureItemIndex(), loadData('badges'), loadData('rituals')]);
    if (state.tab !== 'health') return;
    var stats = res[0] || {}, indexItems = res[1] || [], badges = res[2] || {}, rituals = res[3] || {};
    var calc = computeHealth(indexItems, badges, rituals, stats);
    calc.stats = stats;
    state.healthCalc = calc; state.healthDetail = null; state.healthOpener = null;
    var counts = stats.counts || {};
    clear(page);
    page.appendChild(pageHead('数据可信度 · DATA HEALTH', '数据健康', 'g4-health-heading', '所有指标都在浏览器里由原始数据文件实时计算，不用任何写死的占位数字。点击「查看清单」可看明细与跳转链接。'));
    page.appendChild(h('p', { class: 'g4-status', id: 'g4-health-status', role: 'status', 'aria-live': 'polite' }, '已实时计算：' + fmt(calc.missingIcons.length) + ' 个缺图标、' + fmt(calc.orphanIds.length) + ' 个无徽章记录、' + fmt(calc.duplicateGroupCount) + ' 组重名。'));

    // 构建快照
    var statRows = [
      ['items', '物品', counts.items, '#/'], ['recipes', '配方', counts.recipes, null], ['quests', '任务', counts.quests, '#/quests'],
      ['chapters', '章节', counts.chapters, '#/quests'], ['groups', '任务分组', counts.groups, '#/quests'], ['rituals', '仪式', counts.rituals, '#/rituals'],
      ['tags', '标签', counts.tags, null], ['icons', '图标记录', counts.icons, null], ['lootTables', '掉落表', counts.lootTables, null]
    ];
    page.appendChild(h('section', { class: 'g4-card', id: 'g4-health-snapshot', 'aria-labelledby': 'g4-health-snapshot-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-health-snapshot-title' }, '构建快照'), h('span', { class: 'g4-meta' }, 'stats.json · 构建于 ' + (stats.builtAt || '未知'))),
      h('p', { class: 'g4-muted g4-small' }, '资源包：' + (stats.pack || '未知') + ' · 累计实测：物品 ' + fmt(indexItems.length) + ' 条（index.json 实际长度）· 仪式 ' + fmt(calc.totalRituals) + ' 条 · ' + fmt(calc.totalTypes) + ' 个仪式类型 · 徽章键 ' + fmt(calc.badgeKeys) + ' 个。'),
      h('dl', { class: 'g4-health-counts' }, statRows.map(function (r) {
        return h('div', { class: 'g4-health-count' },
          h('dt', {}, r[1]),
          h('dd', {}, h('strong', { 'data-g4-health-count': r[0] }, plainNum(r[2])),
            (r[2] !== indexItems.length && r[0] === 'items') ? h('span', { class: 'g4-warn-text' }, '（与 index 实算 ' + indexItems.length + ' 不一致）') : null));
      }))));

    var zeroVals = [
      ['empty-names', '空名称物品', calc.emptyNames.length, 'name 为空的物品（应为 0）', 'no'],
      ['evidence-gaps', 'A 级但缺证据引用', calc.evidenceGaps.length, 'evidenceGrade 为 A 且 evidenceRefs 为空（应为 0）', 'no']
    ];
    var cards = [
      { key: 'missing-icons', cls: 'warn', title: '缺失图标', value: calc.missingIcons.length, unit: '件', note: 'index.json 中 icon 字段为空；图鉴与工作台用首字色块占位。' },
      { key: 'orphans', cls: 'warn', title: '无徽章记录（[0,0]）', value: calc.orphanIds.length, unit: '件', note: 'badges.json 中「获得 / 解锁」均为 0 的物品数量；不是缺失物品，仅表示没有徽章数据。' },
      { key: 'unknown-rituals', cls: 'info', title: '含未考证槽位的仪式', value: calc.unknownRitualCount, unit: '条', note: '含至少 1 个 constraint=unknown 槽。其中 ' + fmt(calc.unknownSlotCount) + ' 个未知槽、' + fmt(calc.allUnknownCount) + ' 条全部槽位未考证、' + fmt(calc.typeUnknownCount) + ' 个摆放类型级 unknown。' },
      { key: 'duplicate-names', cls: 'info', title: '重名物品（组）', value: calc.duplicateGroupCount, unit: '组', note: '中文名完全相同的分组，共 ' + fmt(calc.duplicateItemCount) + ' 件物品；多为不同模组同名物，不一定算错，需要人工或按 ID 区分。' },
      { key: 'unknown-slots', cls: 'info', title: '未考证槽位', value: calc.unknownSlotCount, unit: '个', note: '所有仪式槽中 constraint=unknown 的槽位数（这是数据缺口，不是游戏实测结论）。' },
      { key: 'grade-c', cls: 'info', title: '非 A 级证据的仪式', value: calc.gradeC.length, unit: '条', note: 'evidenceGrade 非 A 的仪式（应为 C 级或未标注）。' },
      { key: 'unknown-types', cls: 'info', title: '摆放类型未考证的大类', value: calc.typeUnknown.length, unit: '个', note: '仪式类型定义 placementClass=unknown 的类别数。' }
    ];
    var grid = h('section', { class: 'g4-health-grid', 'aria-label': '核心体检指标' });
    cards.forEach(function (c) {
      grid.appendChild(h('article', { class: 'g4-health-card g4-health-' + c.cls, 'data-g4-health-metric': c.key },
        h('p', { class: 'g4-health-label' }, c.title),
        h('p', { class: 'g4-health-value' }, h('strong', { 'data-g4-health-value': c.key }, plainNum(c.value)), h('span', { class: 'g4-health-unit' }, c.unit)),
        h('p', { class: 'g4-muted g4-small' }, c.note),
        h('button', { type: 'button', class: 'g4-linkbtn g4-health-open', 'data-g4-health-open': c.key, 'aria-label': '查看' + c.title + '清单' }, '查看清单（' + fmt(c.value) + '） →')));
    });
    zeroVals.forEach(function (z) {
      grid.appendChild(h('article', { class: 'g4-health-card g4-health-ok', 'data-g4-health-metric': z[0] },
        h('p', { class: 'g4-health-label' }, z[1]),
        h('p', { class: 'g4-health-value' }, h('strong', { 'data-g4-health-value': z[0] }, plainNum(z[2])), h('span', { class: 'g4-health-unit' }, '件')),
        h('p', { class: 'g4-muted g4-small' }, z[3]),
        h('button', { type: 'button', class: 'g4-linkbtn g4-health-open', 'data-g4-health-open': z[0], 'aria-label': '查看' + z[1] + '清单' }, '查看清单（' + fmt(z[2]) + '） →')));
    });
    page.appendChild(grid);

    // 明细抽屉
    page.appendChild(h('section', { class: 'g4-card g4-health-detail', id: 'g4-health-detail', hidden: true, 'aria-label': '指标明细' }, ''));

    // 命令状态（真实探测，不伪造）
    page.appendChild(h('section', { class: 'g4-card', id: 'g4-health-commands', 'aria-labelledby': 'g4-health-commands-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-health-commands-title' }, '构建与校验'), h('span', { class: 'g4-meta' }, '当前运行状态')),
      h('ul', { class: 'g4-health-cmd-list' },
        h('li', {}, h('span', {}, '接口探测 GET /api/health'), h('span', { class: 'g4-cmd-status', id: 'g4-health-api', 'data-g4-health-api': 'pending' }, '检查中…')),
        h('li', {}, h('span', {}, 'build_data.py'), h('span', { class: 'g4-cmd-status', 'data-g4-cmd-status': 'build' }, '未记录（未知）')),
        h('li', {}, h('span', {}, 'validate_data.py'), h('span', { class: 'g4-cmd-status', 'data-g4-cmd-status': 'validate' }, '未记录（未知）')),
        h('li', {}, h('span', {}, 'ritual_build.py'), h('span', { class: 'g4-cmd-status', 'data-g4-cmd-status': 'ritual' }, '未记录（未知）'))),
      h('p', { class: 'g4-muted g4-small' }, '仓库没有写入构建 / 校验脚本的运行日志，因此这三项只能如实显示「未记录（未知）」，本页不伪造成功或失败。接口探测是浏览器现在发起的真实请求；若以纯静态服务打开，/api/health 可能不可用。')));

    page.appendChild(h('section', { class: 'g4-card', 'aria-labelledby': 'g4-health-scope-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-health-scope-title' }, '口径与数据来源')),
      h('ul', { class: 'g4-health-scope' },
        h('li', {}, '全部计数在浏览器内由以下原始数据实时计算：index.json（物品索引）、badges.json（徽章）、rituals.json（仪式槽位与证据等级）、stats.json（构建快照）。'),
        h('li', {}, '「缺失图标」= icon 为空字符串；「无徽章记录」= badges[id] === [0,0]；「重名」= name 完全相同（组数 / 件数）；「未考证」= slots[].constraint === "unknown"，类型级为 placementClass === "unknown"。'),
        h('li', {}, '这些数字是数据质量提示，不是游戏内可用性结论；未考证项目请以游戏实测为准。'),
        h('li', {}, '独立复核方式：在浏览器控制台运行 window.Y3G4.healthSnapshot() 可直接取得同一份实时计数。'))));

    // 真实探测 /api/health
    var apiEl = document.getElementById('g4-health-api');
    try {
      var r = await fetch(new URL('api/health', document.baseURI).href, { cache: 'no-store', headers: { Accept: 'application/json' } });
      var okJson = null; try { okJson = await r.json(); } catch (e2) { /* */ }
      if (apiEl) {
        if (r.ok && okJson && okJson.ok === true) { apiEl.textContent = '正常（HTTP 200 · {"ok":true}）'; apiEl.setAttribute('data-g4-health-api', 'ok'); }
        else { apiEl.textContent = '异常（HTTP ' + r.status + '）'; apiEl.setAttribute('data-g4-health-api', 'fail'); }
      }
    } catch (e3) {
      if (apiEl) { apiEl.textContent = '不可用（请求失败）'; apiEl.setAttribute('data-g4-health-api', 'fail'); }
    }
    announce('数据健康已载入：缺图标 ' + calc.missingIcons.length + '，无徽章记录 ' + calc.orphanIds.length + '，未考证仪式 ' + calc.unknownRitualCount + '，重名组 ' + calc.duplicateGroupCount + '，空名 ' + calc.emptyNames.length + '，证据缺口 ' + calc.evidenceGaps.length);
  }

  /* ------------------------------------------------------------------ *
   * 全站搜索
   * ------------------------------------------------------------------ */
  var SEARCH_SCOPE_DEFS = [
    { id: 'items', label: '物品', limit: 30 },
    { id: 'quests', label: '任务', limit: 20 },
    { id: 'rituals', label: '仪式', limit: 20 },
    { id: 'recipes', label: '配方', limit: 20 },
    { id: 'guide', label: '攻略', limit: 10 }
  ];
  var searchTimer = null;
  var searchSeq = 0;

  async function runSearch(q, scope, favOnly) {
    var tokens = tokenize(q);
    var out = { items: [], quests: [], rituals: [], recipes: [], guide: [], tokens: tokens };
    if (!tokens.length) return out;
    var scopes = scope === 'all' ? SEARCH_SCOPE_DEFS.map(function (s) { return s.id; }) : [scope];
    var jobs = [];
    if (scopes.indexOf('items') >= 0) jobs.push(ensureItemIndex());
    if (scopes.indexOf('quests') >= 0) jobs.push(loadData('quests'));
    if (scopes.indexOf('rituals') >= 0) jobs.push(loadData('rituals'));
    if (scopes.indexOf('recipes') >= 0) jobs.push(loadData('recipes'));
    if (scopes.indexOf('guide') >= 0) jobs.push(loadData('guide'));
    await Promise.all(jobs);
    if (favOnly) {
      // 只有物品可以被收藏：开启「仅看收藏」后其他类型不再返回结果
      if (scopes.indexOf('items') >= 0) out.items = rankItems(tokens, { favOnly: true });
      return out;
    }
    if (scopes.indexOf('items') >= 0) out.items = rankItems(tokens);
    if (scopes.indexOf('quests') >= 0) out.quests = rankQuests(tokens);
    if (scopes.indexOf('rituals') >= 0) out.rituals = rankRituals(tokens);
    if (scopes.indexOf('recipes') >= 0) out.recipes = rankRecipes(tokens);
    if (scopes.indexOf('guide') >= 0) out.guide = rankGuide(tokens);
    return out;
  }

  function searchSuggestList(extraClass) {
    var hot = (state.search && state.search.hotNames) || [];
    if (!hot.length) return null;
    return h('div', { class: 'g4-search-suggest ' + (extraClass || '') },
      h('p', { class: 'g4-meta' }, '没有头绪？试试这些热门物品：'),
      h('div', { class: 'g4-chip-row' }, hot.slice(0, 8).map(function (nm) {
        return h('button', { type: 'button', class: 'g4-chip g4-chip-btn', 'data-g4-search-suggest': nm }, nm);
      })));
  }

  function searchStatusText(q, res, total) {
    if (!q) return '输入关键词开始搜索；也可点下方热门词直接试试。';
    if (!total) return '没有找到与「' + q + '」相关的结果。可换个关键词、扩大范围，或取消「仅看收藏」。';
    return '找到 ' + total + ' 条结果 · 关键词「' + q + '」';
  }

  function renderSearchResults(q, scope, favOnly, res) {
    var host = document.getElementById('g4-search-results'); if (!host) return;
    var statusEl = document.getElementById('g4-search-status');
    var total = res.items.length + res.quests.length + res.rituals.length + res.recipes.length + res.guide.length;
    if (statusEl) statusEl.textContent = searchStatusText(q, res, total);
    clear(host);
    var sugg = searchSuggestList(); if (sugg) host.appendChild(sugg);
    if (total === 0) {
      host.appendChild(h('div', { class: 'g4-empty', id: 'g4-search-empty' }, h('p', {}, '没有找到与「' + q + '」相关的结果。'),
        h('p', { class: 'g4-small g4-muted' }, '可以：换一个更短的关键词；在顶部切换搜索范围；或取消「仅看收藏」。'),
        h('a', { class: 'g4-btn', href: '#/' }, '回图鉴按名称 / ID / 拼音搜索')));
      announce('搜索「' + q + '」没有结果');
      return;
    }
    var frag = document.createDocumentFragment();
    var want = scope === 'all' ? SEARCH_SCOPE_DEFS : SEARCH_SCOPE_DEFS.filter(function (s) { return s.id === scope; });
    want.forEach(function (def) {
      var arr = res[def.id] || []; if (!arr.length) return;
      var limit = def.limit; var shown = arr.slice(0, limit);
      var sec = h('section', { class: 'g4-result-group', 'data-g4-group': def.id, 'data-g4-group-count': String(arr.length) });
      sec.appendChild(h('div', { class: 'g4-result-group-head' },
        h('h2', {}, def.label + '（' + fmt(arr.length) + '）'),
        arr.length > limit ? h('span', { class: 'g4-meta' }, '显示前 ' + limit + ' 条，共 ' + fmt(arr.length) + ' 条') : null));
      var list = h('div', { class: 'g4-result-list' });
      shown.forEach(function (v) { list.appendChild(searchResultRow(def.id, v)); });
      sec.appendChild(list);
      frag.appendChild(sec);
    });
    host.appendChild(frag);
    announce('搜索「' + q + '」找到 ' + total + ' 条结果');
  }

  function searchResultRow(kind, v) {
    if (kind === 'items') {
      var it = v; var on = isFavorite(it.id);
      return h('div', { class: 'g4-result-item', 'data-g4-search-item': it.id },
        h('a', { class: 'g4-result-link', href: itemHref(it.id) }, itemTile(it, 36),
          h('span', { class: 'g4-result-main' }, h('span', { class: 'g4-result-title' }, it.name || it.id), h('span', { class: 'g4-result-sub' }, it.id))),
        h('button', { type: 'button', class: 'g4-result-fav', 'data-g4-search-fav': it.id, 'aria-pressed': on ? 'true' : 'false', 'aria-label': (on ? '取消收藏：' : '收藏：') + (it.name || it.id), title: on ? '取消收藏' : '加入收藏' }, on ? '★' : '☆'));
    }
    if (kind === 'quests') {
      return h('div', { class: 'g4-result-item', 'data-g4-search-quest': v.id },
        h('a', { class: 'g4-result-link', href: questHref(v.chapterId, v.id) }, itemTile({ name: v.title, ns: v.chapterId }, 36),
          h('span', { class: 'g4-result-main' }, h('span', { class: 'g4-result-title' }, v.title || v.id), h('span', { class: 'g4-result-sub' }, v.id + ' · ' + (v.chapterTitle || '未分组章节')))));
    }
    if (kind === 'rituals') {
      return h('div', { class: 'g4-result-item', 'data-g4-search-ritual': v.id },
        h('a', { class: 'g4-result-link', href: '#/ritual/' + encodeURIComponent(v.id) }, itemTile({ name: v.name, ns: v.mod }, 36),
          h('span', { class: 'g4-result-main' }, h('span', { class: 'g4-result-title' }, v.name || v.id), h('span', { class: 'g4-result-sub' }, [v.typeName, v.mod, v.id].filter(Boolean).join(' · ')))));
    }
    if (kind === 'recipes') {
      var firstOut = v.out && v.out[0] ? itemById(v.out[0].id) : { name: '?', ns: '' };
      return h('div', { class: 'g4-result-item', 'data-g4-search-recipe': v.uid },
        h('div', { class: 'g4-result-link g4-result-static' }, itemTile(firstOut, 36),
          h('span', { class: 'g4-result-main' }, h('span', { class: 'g4-result-title' }, recipeLabel(v)), h('span', { class: 'g4-result-sub' }, (v.station || '未知工作站') + ' · ' + v.uid))),
        h('a', { class: 'g4-btn g4-btn-sm', href: '#/planner?target=' + encodeURIComponent((v.out && v.out[0] && v.out[0].id) || ''), 'aria-label': '以此为目标准备规划：' + recipeLabel(v) }, '去规划'));
    }
    // guide
    return h('div', { class: 'g4-result-item', 'data-g4-search-guide': String(v.index + 1) },
      h('a', { class: 'g4-result-link', href: '#/guide' }, itemTile({ name: v.name, ns: 'guide' }, 36),
        h('span', { class: 'g4-result-main' }, h('span', { class: 'g4-result-title' }, '阶段 ' + (v.index + 1) + ' · ' + v.name), h('span', { class: 'g4-result-sub' }, v.subtitle || ''))));
  }

  async function runSearchAndRender() {
    var input = document.getElementById('g4-search-input'); if (!input) return;
    var sc = state.search || (state.search = { q: '', scope: 'all', favOnly: false });
    var q = String(input.value || '').trim(); sc.q = q;
    var favEl = document.getElementById('g4-search-fav-only'); if (favEl) sc.favOnly = !!favEl.checked;
    var statusEl = document.getElementById('g4-search-status');
    var host = document.getElementById('g4-search-results');
    if (!q) {
      try { history.replaceState(null, '', '#/search'); } catch (e) { /* */ }
      if (host) { clear(host); var sg = searchSuggestList(); if (sg) host.appendChild(sg); }
      if (statusEl) statusEl.textContent = searchStatusText('', null, 0);
      return;
    }
    try { history.replaceState(null, '', '#/search?q=' + encodeURIComponent(q)); } catch (e) { /* */ }
    if (statusEl) statusEl.textContent = '正在搜索「' + q + '」…';
    if (host) {
      clear(host);
      host.appendChild(h('div', { class: 'g4-state g4-loading g4-search-inline', role: 'status' }, h('span', { class: 'g4-spinner', 'aria-hidden': 'true' }), h('p', {}, '正在搜索「' + q + '」…')));
    }
    var seq = ++searchSeq;
    var res;
    try { res = await runSearch(q, sc.scope, sc.favOnly); }
    catch (e) { if (seq !== searchSeq) return; if (statusEl) statusEl.textContent = '搜索失败：' + (e && e.message ? e.message : e); if (host) clear(host); return; }
    if (seq !== searchSeq) return;
    if (state.tab !== 'search') return;
    state.search.last = res;
    renderSearchResults(q, sc.scope, sc.favOnly, res);
  }

  function setSearchScope(scope) {
    var sc = state.search || (state.search = { q: '', scope: 'all', favOnly: false });
    if (scope !== 'all' && !SEARCH_SCOPE_DEFS.some(function (s) { return s.id === scope; })) scope = 'all';
    sc.scope = scope;
    $$('#g4-search-scopes [data-g4-search-scope]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-g4-search-scope') === scope ? 'true' : 'false'); });
    runSearchAndRender();
  }

  async function viewSearch(page, r) {
    loadingBlock(page, 'g4-search-loading', '正在准备搜索数据…');
    var q = qGet(getQuery(r), 'q');
    var res = await Promise.all([ensureItemIndex(), loadData('stats')]);
    if (state.tab !== 'search') return;
    var stats = res[1] || {};
    var hotIds = (stats.welcome && Array.isArray(stats.welcome.hot)) ? stats.welcome.hot : [];
    var hotNames = [];
    hotIds.forEach(function (id) { var nm = itemById(id).name; if (nm && hotNames.indexOf(nm) < 0) hotNames.push(nm); });
    state.search = { q: q, scope: 'all', favOnly: false, hotNames: hotNames.slice(0, 8), last: null };
    clear(page);
    page.appendChild(pageHead('全站检索 · SEARCH', '搜索全站', 'g4-search-heading', '一次搜索物品、任务、仪式、配方与攻略。结果按相关度排序，支持限定范围与「仅看收藏」；搜索词会写回地址栏，可直接分享或刷新。'));
    page.appendChild(h('p', { class: 'g4-status', id: 'g4-search-status', role: 'status', 'aria-live': 'polite' }, ''));
    var input = h('input', { class: 'g4-input g4-search-input', id: 'g4-search-input', type: 'search', value: q, placeholder: '搜索物品、任务、仪式、配方、攻略…（如：铁、祭坛、深渊）', autocomplete: 'off', 'aria-label': '全站搜索关键词', name: 'q' });
    page.appendChild(h('form', { class: 'g4-search-form', id: 'g4-search-form', role: 'search', 'aria-label': '全站搜索' },
      h('label', { class: 'g4-sr', for: 'g4-search-input' }, '全站搜索关键词'),
      input,
      h('button', { type: 'submit', class: 'g4-btn g4-btn-gold', id: 'g4-search-submit' }, svgIcon('search'), '搜索'),
      h('button', { type: 'button', class: 'g4-btn', id: 'g4-search-clear' }, '清空')));
    page.appendChild(h('div', { class: 'g4-search-controls' },
      h('div', { class: 'g4-search-scopes', id: 'g4-search-scopes', role: 'group', 'aria-label': '搜索范围' },
        [{ id: 'all', label: '全部' }].concat(SEARCH_SCOPE_DEFS.map(function (s) { return { id: s.id, label: s.label }; })).map(function (s) {
          return h('button', { type: 'button', class: 'g4-chip g4-chip-btn g4-search-scope', 'data-g4-search-scope': s.id, 'aria-pressed': s.id === 'all' ? 'true' : 'false' }, s.label);
        })),
      h('label', { class: 'g4-check g4-search-favcheck', for: 'g4-search-fav-only' },
        h('input', { type: 'checkbox', id: 'g4-search-fav-only' }), h('span', {}, '仅看收藏物品'))));
    page.appendChild(h('div', { class: 'g4-search-results', id: 'g4-search-results' }));
    if (!q) {
      var sg = searchSuggestList(); if (sg) document.getElementById('g4-search-results').appendChild(sg);
      setText('g4-search-status', searchStatusText('', null, 0));
    } else {
      await runSearchAndRender();
    }
    announce('搜索页已载入' + (q ? '，关键词「' + q + '」' : ''));
  }

  /* ------------------------------------------------------------------ *
   * 规划台
   * ------------------------------------------------------------------ */
  var corePromise = null;
  var plannerIndexCache = { recipesRef: null, idx: null };
  var solveTimer = null;
  var PLANNER_WORK_STATUS = { 'no-recipe': '无可用配方', 'base-shortage': '基础材料不足', 'unresolved-tag': '标签无法解析', cycle: '循环依赖', limit: '超出计算上限', stock: '库存满足' };

  function normalizeChoices(c) {
    var out = { recipes: {}, candidates: {} };
    if (c && typeof c === 'object') {
      if (c.recipes && typeof c.recipes === 'object') { for (var k in c.recipes) { if (Object.prototype.hasOwnProperty.call(c.recipes, k) && typeof c.recipes[k] === 'string') out.recipes[k] = c.recipes[k]; } }
      if (c.candidates && typeof c.candidates === 'object') { for (var k2 in c.candidates) { if (Object.prototype.hasOwnProperty.call(c.candidates, k2) && typeof c.candidates[k2] === 'string') out.candidates[k2] = c.candidates[k2]; } }
    }
    return out;
  }
  function loadPlannerState() {
    if (state.planner) return state.planner;
    var p = { targets: [], inventory: readPlannerInventory(), strategy: readPlannerStrategy(), choices: { recipes: {}, candidates: {} }, plan: null, solving: false, seq: 0, notice: '', error: '', activePlanId: null, lastQuerySig: null, shareUrl: '' };
    var draft = lsGet(LS.draft, null);
    if (draft && typeof draft === 'object' && !Array.isArray(draft)) {
      if (Array.isArray(draft.targets)) p.targets = draft.targets.filter(function (t) { return t && typeof t.id === 'string' && t.id; }).map(function (t) { return { id: t.id, qty: Math.max(1, Math.ceil(Number(t.qty) || 1)) }; });
      if (draft.inventory && typeof draft.inventory === 'object' && !Array.isArray(draft.inventory)) {
        for (var k in draft.inventory) { if (Object.prototype.hasOwnProperty.call(draft.inventory, k)) { var n = Number(draft.inventory[k]); if (isFinite(n) && n >= 0) p.inventory[k] = Math.floor(n); } }
      }
      if (draft.strategy === 'first' || draft.strategy === 'most-output' || draft.strategy === 'min-deficit') p.strategy = draft.strategy;
      if (draft.choices) p.choices = normalizeChoices(draft.choices);
    }
    state.planner = p; return p;
  }
  function savePlannerDraft() {
    var p = state.planner; if (!p) return;
    lsSet(LS.draft, { targets: p.targets, inventory: p.inventory, strategy: p.strategy, choices: p.choices });
    lsSet(LS.inv, p.inventory); lsSet(LS.strategy, p.strategy);
  }
  function plannerQuerySig(query) {
    return JSON.stringify([qAll(query, 'target'), qGet(query, 'qty'), qGet(query, 'inv'), qGet(query, 'strategy'), qGet(query, 'choices'), qGet(query, 's')]);
  }
  function applyPlannerQuery(p, query) {
    var notice = '';
    var rawS = qGet(query, 's');
    if (rawS) {
      try {
        var obj = JSON.parse(rawS);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj) || (obj.targets === undefined && obj.inventory === undefined && obj.strategy === undefined && obj.choices === undefined)) throw new Error('bad');
        if (Array.isArray(obj.targets)) p.targets = obj.targets.filter(function (t) { return t && typeof t.id === 'string' && t.id; }).map(function (t) { return { id: t.id, qty: Math.max(1, Math.ceil(Number(t.qty) || 1)) }; });
        if (obj.inventory && typeof obj.inventory === 'object' && !Array.isArray(obj.inventory)) {
          var ni = {}; for (var k in obj.inventory) { if (Object.prototype.hasOwnProperty.call(obj.inventory, k)) { var n = Number(obj.inventory[k]); if (isFinite(n) && n >= 0) ni[k] = Math.floor(n); } }
          p.inventory = ni;
        }
        if (obj.strategy === 'first' || obj.strategy === 'most-output' || obj.strategy === 'min-deficit') p.strategy = obj.strategy;
        if (obj.choices) p.choices = normalizeChoices(obj.choices);
      } catch (e) { notice = '分享链接中的参数无法读取，已按安全默认值处理。'; }
    }
    var ts = qAll(query, 'target');
    var qtyRaw = qGet(query, 'qty'); var qtyN = Number(qtyRaw);
    ts.forEach(function (id) { id = String(id || '').trim(); if (!id) return; var q = (isFinite(qtyN) && qtyN >= 1) ? Math.ceil(qtyN) : 1; var ex = p.targets.filter(function (t) { return t.id === id; })[0]; if (ex) ex.qty += q; else p.targets.push({ id: id, qty: q }); });
    var invQ = qGet(query, 'inv');
    if (invQ) { try { var io = JSON.parse(invQ); if (io && typeof io === 'object' && !Array.isArray(io)) { for (var ik in io) { if (Object.prototype.hasOwnProperty.call(io, ik)) { var v = Number(io[ik]); if (isFinite(v) && v >= 0) p.inventory[ik] = Math.floor(v); } } } else throw new Error('bad'); } catch (e2) { notice = '分享链接中的参数无法读取，已按安全默认值处理。'; } }
    var st = qGet(query, 'strategy'); if (st === 'first' || st === 'most-output' || st === 'min-deficit') p.strategy = st;
    var ch = qGet(query, 'choices'); if (ch) { try { p.choices = normalizeChoices(JSON.parse(ch)); } catch (e3) { notice = '分享链接中的参数无法读取，已按安全默认值处理。'; } }
    p.notice = notice;
    return notice;
  }
  function ensurePlannerCore() {
    if (window.Y3PlannerCore) return Promise.resolve(window.Y3PlannerCore);
    if (corePromise) return corePromise;
    corePromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = new URL('js/planner-core.js', document.baseURI).href;
      s.async = true;
      s.onload = function () { if (window.Y3PlannerCore) resolve(window.Y3PlannerCore); else { corePromise = null; reject(new Error('规划核心加载后未就绪')); } };
      s.onerror = function () { corePromise = null; reject(new Error('规划核心脚本 js/planner-core.js 加载失败')); };
      document.head.appendChild(s);
    });
    return corePromise;
  }
  function getPlannerIndex(P) {
    if (plannerIndexCache.recipesRef === DATA.recipes && plannerIndexCache.tagsRef === DATA.tags && plannerIndexCache.idx) return plannerIndexCache.idx;
    var idx = P.buildRecipeIndex(DATA.recipes, DATA.tags);
    plannerIndexCache = { recipesRef: DATA.recipes, tagsRef: DATA.tags, idx: idx };
    return idx;
  }
  function scheduleSolve(delay) {
    if (solveTimer) clearTimeout(solveTimer);
    solveTimer = setTimeout(function () { solveTimer = null; runPlannerSolve(); }, typeof delay === 'number' ? delay : 180);
  }
  async function runPlannerSolve() {
    var p = state.planner; if (!p) return;
    var seq = ++p.seq;
    p.error = '';
    if (!p.targets.length) { p.plan = null; p.solving = false; markPlannerNotice(''); renderPlannerResults(); return; }
    p.solving = true;
    var stEl = document.getElementById('g4-plan-status');
    if (stEl) stEl.textContent = '正在求解…';
    try {
      var P = await ensurePlannerCore();
      await Promise.all([loadData('recipes'), loadData('tags')]);
      if (seq !== p.seq) return;
      var idx = getPlannerIndex(P);
      var res = P.plan({ targets: p.targets, inventory: p.inventory, recipes: idx, tags: DATA.tags, strategy: p.strategy, choices: p.choices, baseItems: [] });
      if (seq !== p.seq) return;
      p.plan = res; p.solving = false;
      renderPlannerResults();
      markPlannerNotice(res && res.feasible ? '求解完成：目标可完成。' : '求解完成：存在缺口或受阻步骤，详见下方清单。');
    } catch (e) {
      if (seq !== p.seq) return;
      p.solving = false; p.plan = null; p.error = (e && e.message) ? e.message : String(e);
      renderPlannerResults();
      markPlannerNotice('求解失败：' + p.error);
    }
  }

  /* ---- 规划台：列表渲染 ---- */
  function renderPlannerTargets() {
    var host = document.getElementById('g4-plan-targets'); if (!host) return;
    var p = state.planner; clear(host);
    if (!p || !p.targets.length) { host.appendChild(h('p', { class: 'g4-empty g4-small', id: 'g4-plan-targets-empty' }, '还没有目标。搜索物品并「加入目标」。')); return; }
    p.targets.forEach(function (t) {
      var it = itemById(t.id); var nm = it.name || t.id;
      host.appendChild(h('div', { class: 'g4-plan-target-row', 'data-g4-target-id': t.id },
        itemTile(it, 30),
        h('div', { class: 'g4-plan-target-main' }, h('a', { class: 'g4-plan-target-name', href: itemHref(t.id) }, nm), h('code', { class: 'g4-id' }, t.id)),
        h('input', { type: 'number', class: 'g4-input g4-qty', 'data-g4-target-qty': t.id, min: '1', step: '1', value: String(t.qty), 'aria-label': '目标数量：' + nm, inputmode: 'decimal' }),
        h('button', { type: 'button', class: 'g4-btn g4-btn-sm g4-danger', 'data-g4-target-remove': t.id, 'aria-label': '移除目标：' + nm }, svgIcon('trash'), '移除')));
    });
  }
  function renderPlannerInventory() {
    var host = document.getElementById('g4-plan-inv-list'); if (!host) return;
    var p = state.planner; clear(host);
    var ids = p ? Object.keys(p.inventory) : [];
    if (!ids.length) { host.appendChild(h('p', { class: 'g4-empty g4-small', id: 'g4-plan-inv-empty' }, '还没有录入库存。可以不填；有库存时会优先抵扣。')); return; }
    ids.forEach(function (id) {
      var it = itemById(id); var nm = it.name || id;
      host.appendChild(h('div', { class: 'g4-plan-inv-row', 'data-g4-inv-id': id },
        h('div', { class: 'g4-plan-target-main' }, h('a', { class: 'g4-plan-target-name', href: itemHref(id) }, nm), h('code', { class: 'g4-id' }, id)),
        h('input', { type: 'number', class: 'g4-input g4-qty', 'data-g4-inv-qty': id, min: '0', step: '1', value: String(p.inventory[id]), 'aria-label': '库存数量：' + nm, inputmode: 'decimal' }),
        h('button', { type: 'button', class: 'g4-btn g4-btn-sm g4-danger', 'data-g4-inv-remove': id, 'aria-label': '移除库存：' + nm }, svgIcon('trash'), '移除')));
    });
  }
  function renderPlannerSaved() {
    var host = document.getElementById('g4-plan-list'); if (!host) return;
    var plans = readPlans(); clear(host);
    if (!plans.length) { host.appendChild(h('p', { class: 'g4-empty g4-small', id: 'g4-plan-list-empty' }, '还没有保存的计划。')); return; }
    plans.forEach(function (pl) {
      host.appendChild(h('div', { class: 'g4-plan-saved-row', 'data-g4-plan-id': pl.id },
        h('input', { class: 'g4-input', id: 'g4-plan-rename-' + pl.id, type: 'text', value: pl.name, 'data-g4-plan-rename': pl.id, 'aria-label': '计划名称：' + pl.name, maxlength: '60' }),
        h('span', { class: 'g4-meta g4-plan-saved-meta' }, pl.targets.length + ' 个目标 · 更新于 ' + (pl.updatedAt || '—')),
        h('button', { type: 'button', class: 'g4-btn g4-btn-sm', 'data-g4-plan-load': pl.id, 'aria-label': '载入计划：' + pl.name }, '载入'),
        h('button', { type: 'button', class: 'g4-btn g4-btn-sm g4-danger', 'data-g4-plan-delete': pl.id, 'aria-label': '删除计划：' + pl.name }, '删除')));
    });
  }
  function readRitualInbox() {
    try {
      var raw = JSON.parse(localStorage.getItem(RITUAL_INBOX) || 'null');
      if (raw && typeof raw === 'object' && raw.kind === 'ritual' && raw.recipeName) return raw;
    } catch (e) { /* */ }
    return null;
  }
  function ritualInboxTargets(inbox) {
    var map = new Map();
    (Array.isArray(inbox && inbox.slots) ? inbox.slots : []).forEach(function (s) {
      var id = Array.isArray(s.candidates) && s.candidates[0];
      if (!id) return;
      var qty = Math.max(1, Math.ceil(Number(s.count) || 1));
      map.set(id, (map.get(id) || 0) + qty);
    });
    return Array.from(map, function (e) { return { id: e[0], qty: e[1] }; });
  }
  function renderPlannerInbox() {
    var host = document.getElementById('g4-plan-ritual'); if (!host) return;
    var inbox = readRitualInbox(); clear(host);
    if (!inbox) { host.hidden = true; return; }
    host.hidden = false;
    var slots = Array.isArray(inbox.slots) ? inbox.slots : [];
    var steps = Array.isArray(inbox.steps) ? inbox.steps : [];
    host.appendChild(h('section', { class: 'g4-plan-ritual-inner', 'aria-labelledby': 'g4-plan-ritual-title', 'data-g4-ritual-inbox': inbox.recipeId || '' },
      h('div', { class: 'g4-card-head' },
        h('h2', { id: 'g4-plan-ritual-title' }, '来自仪式台的规划'),
        h('span', { class: 'g4-meta' }, [inbox.typeName, inbox.recipeName].filter(Boolean).join(' · '))),
      h('p', { class: 'g4-muted g4-small' }, '仪式台已把仪式「' + (inbox.recipeName || '') + '」的步骤与材料建议写入本机收件箱。你可以一键把材料加入目标；也可以打开原仪式回看三维结构，或忽略这条建议。'),
      steps.length ? h('ol', { class: 'g4-plan-ritual-steps' }, steps.map(function (s, i) {
        return h('li', {}, h('strong', {}, '第 ' + (s.no || (i + 1)) + ' 步 · ' + (s.title || '')), s.description ? h('span', { class: 'g4-muted g4-small' }, ' — ' + s.description) : null);
      })) : null,
      h('p', { class: 'g4-meta' }, '材料建议（按第一候选，仅为推荐摆法）：'),
      h('ul', { class: 'g4-plan-ritual-materials' }, slots.map(function (s) {
        var id = Array.isArray(s.candidates) && s.candidates[0];
        var nm = id ? (itemById(id).name || id) : '（无候选）';
        return h('li', {}, h('span', {}, (s.labelNo != null ? '#' + s.labelNo + ' ' : '') + (s.name || '材料') + ' ×' + (s.count || 1)), h('span', { class: 'g4-meta' }, nm + (Array.isArray(s.candidates) && s.candidates.length > 1 ? '（' + s.candidates.length + ' 个候选）' : '')));
      })),
      h('div', { class: 'g4-actions g4-plan-ritual-actions' },
        h('button', { type: 'button', class: 'g4-btn g4-btn-gold', id: 'g4-plan-ritual-apply' }, svgIcon('scroll'), '把仪式材料加入目标'),
        h('a', { class: 'g4-btn', id: 'g4-plan-ritual-open', href: '#/ritual/' + encodeURIComponent(String(inbox.recipeId || '')) }, '回看仪式'),
        h('button', { type: 'button', class: 'g4-btn', id: 'g4-plan-ritual-dismiss' }, '忽略'))));
  }
  function renderPlannerSuggest(kind) {
    var p = state.planner; if (!p) return;
    var target = kind === 'target';
    var input = document.getElementById(target ? 'g4-plan-item-search' : 'g4-plan-inv-search');
    var host = document.getElementById(target ? 'g4-plan-suggest' : 'g4-plan-inv-suggest');
    if (!input || !host) return;
    var q = String(input.value || '').trim();
    clear(host);
    if (!q || !IDX.itemIndex) { host.hidden = true; return; }
    var arr = rankItems(tokenize(q)).slice(0, 8);
    host.hidden = false;
    if (!arr.length) { host.appendChild(h('p', { class: 'g4-empty g4-small' }, '没有匹配「' + q + '」的物品。')); return; }
    arr.forEach(function (it) {
      if (target) host.appendChild(h('button', { type: 'button', class: 'g4-plan-suggest-item', 'data-g4-plan-suggest': it.id }, itemTile(it, 26), h('span', {}, it.name), h('code', { class: 'g4-id' }, it.id)));
      else host.appendChild(h('button', { type: 'button', class: 'g4-plan-suggest-item', 'data-g4-plan-inv-suggest': it.id }, itemTile(it, 26), h('span', {}, it.name), h('code', { class: 'g4-id' }, it.id)));
    });
  }
  function hidePlannerSuggest(id) { var el = document.getElementById(id); if (el) { el.hidden = true; clear(el); } }

  /* ---- 规划台：增删改 ---- */
  function markPlannerNotice(text) { setText('g4-plan-status', text); }
  function addPlannerTarget(id) {
    var p = state.planner; if (!p) return false;
    id = String(id || '').trim(); if (!id) return false;
    var qEl = document.getElementById('g4-plan-qty'); var raw = qEl ? qEl.value : '1';
    var n = Number(raw);
    if (raw === '' || !isFinite(n) || n < 1) {
      if (qEl) { qEl.setAttribute('aria-invalid', 'true'); try { qEl.focus(); } catch (e) { /* */ } }
      markPlannerNotice('目标数量需为 ≥ 1 的数字（向上取整），未加入目标。');
      return false;
    }
    var qty = Math.ceil(n);
    var ex = p.targets.filter(function (t) { return t.id === id; })[0];
    if (ex) ex.qty += qty; else p.targets.push({ id: id, qty: qty });
    if (qEl) { qEl.removeAttribute('aria-invalid'); qEl.value = '1'; }
    var s = document.getElementById('g4-plan-item-search'); if (s) s.value = '';
    hidePlannerSuggest('g4-plan-suggest');
    savePlannerDraft(); renderPlannerTargets(); scheduleSolve(200); renderPlannerInbox();
    p.notice = '';
    markPlannerNotice('已加入目标：' + (itemById(id).name || id) + ' ×' + qty + (qty !== n ? '（数量按向上取整）' : '') + '，正在重算。');
    announce('已加入目标 ' + (itemById(id).name || id));
    return true;
  }
  function addPlannerInventory(id) {
    var p = state.planner; if (!p) return false;
    id = String(id || '').trim(); if (!id) return false;
    var qEl = document.getElementById('g4-plan-inv-qty'); var raw = qEl ? qEl.value : '1';
    var n = Number(raw);
    if (raw === '' || !isFinite(n) || n < 0) {
      if (qEl) { qEl.setAttribute('aria-invalid', 'true'); try { qEl.focus(); } catch (e) { /* */ } }
      markPlannerNotice('库存数量需为 ≥ 0 的数字（向下取整），未加入库存。');
      return false;
    }
    var qty = Math.floor(n);
    p.inventory[id] = Math.max(0, Math.floor(Number(p.inventory[id]) || 0)) + qty;
    if (qEl) { qEl.removeAttribute('aria-invalid'); qEl.value = '1'; }
    var s = document.getElementById('g4-plan-inv-search'); if (s) s.value = '';
    hidePlannerSuggest('g4-plan-inv-suggest');
    savePlannerDraft(); renderPlannerInventory(); scheduleSolve(200);
    p.notice = '';
    markPlannerNotice('已加入库存：' + (itemById(id).name || id) + ' ×' + qty + (qty !== n ? '（数量按向下取整）' : '') + '，正在重算。');
    announce('已加入库存 ' + (itemById(id).name || id));
    return true;
  }
  function removePlannerTarget(id) {
    var p = state.planner; if (!p) return;
    p.targets = p.targets.filter(function (t) { return t.id !== id; });
    savePlannerDraft(); renderPlannerTargets(); scheduleSolve(150);
    markPlannerNotice('已移除目标：' + (itemById(id).name || id) + '。');
    announce('已移除目标');
  }
  function removePlannerInventory(id) {
    var p = state.planner; if (!p) return;
    delete p.inventory[id];
    savePlannerDraft(); renderPlannerInventory(); scheduleSolve(150);
    markPlannerNotice('已移除库存项：' + (itemById(id).name || id) + '。');
  }
  function setPlannerStrategy(value) {
    var p = state.planner; if (!p) return;
    if (value !== 'first' && value !== 'most-output' && value !== 'min-deficit') return;
    p.strategy = value; savePlannerDraft(); scheduleSolve(120);
    markPlannerNotice('策略已切换：' + (STRATEGIES.filter(function (s) { return s.id === value; })[0] || {}).label + '，正在重算。');
  }

  /* ---- 规划台：结果渲染 ---- */
  function planStatusLabel(st) {
    return ({ crafted: '可制作', blocked: '受阻', missing: '缺料', cycle: '循环', stock: '库存/富余' })[st] || st || '未知';
  }
  function planNodeEl(n) {
    var it = itemById(n.itemId);
    var kids = (Array.isArray(n.children) && n.children.length) ? h('ul', { class: 'g4-tree-children' }, n.children.map(planNodeEl)) : null;
    return h('li', { class: 'g4-tree-node g4-tree-' + (n.status || 'unknown'), 'data-g4-node-status': n.status || '', 'data-g4-node-item': n.itemId },
      h('div', { class: 'g4-tree-line' },
        h('span', { class: 'g4-tree-bullet', 'aria-hidden': 'true' }, '•'),
        h('a', { class: 'g4-tree-name', href: itemHref(n.itemId) }, it.name || n.itemId),
        h('span', { class: 'g4-tree-qty' }, '×' + n.qty),
        h('span', { class: 'g4-status-pill g4-pill-' + (n.status || '') }, planStatusLabel(n.status)),
        n.crafts != null ? h('span', { class: 'g4-meta' }, '制作 ' + n.crafts + ' 次' + (n.outputPerCraft ? '（每次产 ' + n.outputPerCraft + '）' : '')) : null,
        n.fromStock ? h('span', { class: 'g4-meta' }, '库存抵扣 ' + n.fromStock) : null,
        n.fromCredit ? h('span', { class: 'g4-meta' }, '副产物抵扣 ' + n.fromCredit) : null),
      kids);
  }
  function stepLabel(station, type) { return station || type || '未知方式'; }
  function inputsLabel(inputs) {
    return (Array.isArray(inputs) ? inputs : []).map(function (inp) {
      var c = Array.isArray(inp.candidates) ? inp.candidates : [];
      var nm = c.length ? (itemById(c[0]).name || c[0]) + (c.length > 1 ? ' 等 ' + c.length + ' 种' : '') : '？';
      return nm + ' ×' + (inp.count || 1);
    }).join(' + ');
  }
  function outputsLabel(outputs) {
    return (Array.isArray(outputs) ? outputs : []).map(function (o) { return (itemById(o.id).name || o.id) + ' ×' + (o.count || 1); }).join(' + ');
  }
  function renderPlannerResults() {
    var p = state.planner; if (!p) return;
    var res = p.plan;
    var empty = document.getElementById('g4-plan-empty');
    var sum = document.getElementById('g4-plan-summary');
    var feas = document.getElementById('g4-plan-feasible');
    var note = document.getElementById('g4-plan-summary-note');
    var counts = document.getElementById('g4-plan-counts');
    var alerts = document.getElementById('g4-plan-alerts');
    var meta = document.getElementById('g4-plan-summary-meta');
    var treeHost = document.getElementById('g4-plan-tree');
    var baseHost = document.getElementById('g4-plan-base');
    var missingHost = document.getElementById('g4-plan-missing');
    var stepsHost = document.getElementById('g4-plan-steps');
    var altHost = document.getElementById('g4-plan-alternatives');
    var candHost = document.getElementById('g4-plan-candidates');
    var probHost = document.getElementById('g4-plan-probability');
    if (!treeHost) return;
    // 清空
    [treeHost, baseHost, missingHost, stepsHost, altHost, candHost, probHost, alerts, counts].forEach(function (el) { if (el) clear(el); });
    if (empty) empty.hidden = !!(p.targets.length && res);
    if (sum) { sum.setAttribute('data-g4-plan-feasible', res ? (res.feasible ? 'true' : 'false') : ''); sum.setAttribute('data-g4-plan-steps', res ? String((res.steps || []).length) : '0'); sum.setAttribute('data-g4-plan-missing', res ? String((res.missing || []).length) : '0'); sum.setAttribute('data-g4-plan-targets', String(p.targets.length)); }

    if (!p.targets.length) {
      if (feas) { feas.textContent = '添加目标后自动生成计划'; feas.removeAttribute('data-state'); }
      if (note) note.textContent = '在上方搜索物品并「加入目标」，结果会在这里自动出现。';
      if (meta) meta.textContent = '';
      if (alerts) { alerts.hidden = true; }
      [treeHost, baseHost, missingHost, stepsHost, altHost, candHost, probHost].forEach(function (el) { el.appendChild(h('p', { class: 'g4-empty g4-small' }, '暂无结果。')); });
      return;
    }
    if (p.error) {
      if (feas) { feas.textContent = '求解失败：' + p.error; feas.setAttribute('data-state', 'error'); }
      if (note) note.textContent = '可以点击「重新求解」重试；若持续失败，请确认 js/planner-core.js 与 data/recipes.json 可访问。';
      if (alerts) { alerts.hidden = false; alerts.appendChild(h('div', { class: 'g4-alert g4-alert-bad', role: 'alert' }, h('strong', {}, '求解失败：'), p.error, h('div', {}, h('button', { type: 'button', class: 'g4-btn g4-btn-sm', id: 'g4-plan-core-retry', 'data-g4-plan-core-retry': '1' }, '重试求解')))); }
      return;
    }
    if (!res) {
      if (feas) { feas.textContent = '正在求解…'; feas.setAttribute('data-state', 'working'); }
      if (note) note.textContent = '正在读取配方与计算，请稍候。';
      return;
    }
    var steps = Array.isArray(res.steps) ? res.steps : [];
    var missing = Array.isArray(res.missing) ? res.missing : [];
    var base = Array.isArray(res.base) ? res.base : [];
    var tree = Array.isArray(res.tree) ? res.tree : [];
    var alts = Array.isArray(res.alternatives) ? res.alternatives : [];
    var cands = Array.isArray(res.candidateChoices) ? res.candidateChoices : [];
    var probs = Array.isArray(res.probability) ? res.probability : [];
    var exec = steps.filter(function (s) { return !s.blocked; }).length;
    var blocked = steps.length - exec;
    if (feas) {
      feas.setAttribute('data-state', res.feasible ? 'ok' : 'blocked');
      feas.textContent = res.feasible
        ? '✓ 可以完成：按当前配方、库存与选择，目标都有可执行路径。'
        : '✗ 暂时无法完成：存在缺口、循环依赖或未解析标签，详见下方（受阻步骤仍会列出以方便调整）。';
    }
    if (note) note.textContent = '状态由 plan.feasible 与 tree 节点状态实时得出；缺料明细见「缺口清单」。';
    if (meta) meta.textContent = '目标 ' + p.targets.length + ' 个 · 可执行步骤 ' + exec + ' / 共 ' + steps.length;

    if (counts) appendKids(counts, [
      h('span', { class: 'g4-chip' }, '制作步骤 ' + steps.length + '（可执行 ' + exec + ' · 受阻 ' + blocked + '）'),
      h('span', { class: 'g4-chip' }, '基础材料 ' + base.length + ' 种'),
      h('span', { class: 'g4-chip' }, '缺口 ' + missing.length + ' 项'),
      h('span', { class: 'g4-chip' }, '替代配方 ' + alts.length + ' 组'),
      h('span', { class: 'g4-chip' }, 'Tag 候选 ' + cands.length + ' 组'),
      h('span', { class: 'g4-chip' }, '概率项 ' + probs.length)
    ]);
    if (alerts) {
      alerts.hidden = false;
      if (p.notice) alerts.appendChild(h('div', { class: 'g4-alert g4-alert-warn', 'data-g4-plan-notice': '1' }, p.notice));
      if (res.cycles && res.cycles.length) alerts.appendChild(h('div', { class: 'g4-alert g4-alert-warn' }, h('strong', {}, '循环依赖：'), res.cycles.map(function (c) { return (c && c.path ? c.path.join(' → ') : String(c)); }).join('；')));
      if (res.unresolvedTags && res.unresolvedTags.length) alerts.appendChild(h('div', { class: 'g4-alert g4-alert-warn' }, h('strong', {}, '未解析标签：'), res.unresolvedTags.map(function (t) { return typeof t === 'string' ? t : (t.tag || t.id || String(t)); }).join('、')));
      (Array.isArray(res.warnings) ? res.warnings : []).forEach(function (w) { alerts.appendChild(h('div', { class: 'g4-alert g4-alert-warn' }, String(w))); });
      if (!alerts.childNodes.length) alerts.hidden = true;
    }
    // 配方树
    if (tree.length) treeHost.appendChild(h('ul', { class: 'g4-tree-root' }, tree.map(planNodeEl)));
    else treeHost.appendChild(h('p', { class: 'g4-empty g4-small' }, '没有需要展开的配方树节点。'));
    // 基础材料
    if (base.length) base.forEach(function (b) {
      var it = itemById(b.id);
      baseHost.appendChild(h('div', { class: 'g4-plan-line', 'data-g4-base-item': b.id },
        h('a', { href: itemHref(b.id) }, it.name || b.id), h('span', { class: 'g4-plan-line-qty' }, '×' + b.qty),
        h('span', { class: 'g4-meta' }, '需 ' + b.qty + ' · 库存抵扣 ' + (b.fromStock || 0) + ' · 尚缺 ' + (b.missing != null ? b.missing : Math.max(0, b.qty - (b.fromStock || 0))) + (b.reason && b.missing ? '（' + (PLANNER_WORK_STATUS[b.reason] || b.reason) + '）' : ''))));
    }); else baseHost.appendChild(h('p', { class: 'g4-empty g4-small' }, '没有基础材料项（可能全部由库存满足）。'));
    // 缺口
    if (missing.length) missing.forEach(function (m) {
      var it = itemById(m.id);
      missingHost.appendChild(h('div', { class: 'g4-plan-line g4-plan-missing-line', 'data-g4-missing-item': m.id },
        h('a', { href: itemHref(m.id) }, it.name || m.id), h('span', { class: 'g4-plan-line-qty' }, '缺 ' + m.qty),
        h('span', { class: 'g4-status-pill g4-pill-missing' }, PLANNER_WORK_STATUS[m.reason] || m.reason || '缺口')));
    }); else missingHost.appendChild(h('p', { class: 'g4-empty g4-small g4-ok-text' }, '没有缺口：目标可由现有库存或配方全部满足。'));
    // 制作顺序
    if (steps.length) {
      steps.forEach(function (s) {
        var blockedS = !!s.blocked;
        stepsHost.appendChild(h('article', { class: 'g4-plan-step' + (blockedS ? ' is-blocked' : ''), 'data-g4-step-order': String(s.order), 'data-g4-step-item': s.itemId, 'data-g4-step-blocked': blockedS ? 'true' : 'false' },
          h('div', { class: 'g4-plan-step-head' },
            h('span', { class: 'g4-plan-step-no' }, '#' + s.order),
            h('strong', { class: 'g4-plan-step-title' }, (itemById(s.itemId).name || s.itemId) + ' ×' + (s.outputs && s.outputs.find(function (o) { return o.id === s.itemId; }) ? (s.outputs.find(function (o) { return o.id === s.itemId; }).count || 1) * s.crafts : s.crafts)),
            h('span', { class: 'g4-status-pill g4-pill-' + (blockedS ? 'blocked' : 'crafted') }, blockedS ? '受阻（不可执行）' : '可执行'),
            h('span', { class: 'g4-meta' }, h('code', {}, stepLabel(s.station, s.type)))),
          h('p', { class: 'g4-plan-step-line' }, h('span', { class: 'g4-meta' }, '制作 '), h('strong', {}, s.crafts + ' 次'), h('span', { class: 'g4-meta' }, ' · 投入：'), inputsLabel(s.inputs), h('span', { class: 'g4-meta' }, ' · 产出：'), outputsLabel(s.outputs)),
          h('p', { class: 'g4-meta g4-small' }, '配方：' + (s.recipeId || '—') + ' · 类型：' + (s.type || '—'))));
      });
    } else stepsHost.appendChild(h('p', { class: 'g4-empty g4-small' }, '无需制作步骤（目标可能已由库存满足，或没有可用配方）。'));
    // 替代配方
    if (alts.length) alts.forEach(function (a) {
      var it = itemById(a.itemId);
      altHost.appendChild(h('div', { class: 'g4-plan-alt', 'data-g4-plan-alt-item': a.itemId },
        h('p', { class: 'g4-plan-alt-title' }, h('strong', {}, it.name || a.itemId), h('span', { class: 'g4-meta' }, '（' + (a.options || []).length + ' 个候选配方 · 当前选择来源：' + (a.source === 'explicit' ? '手动' : '策略') + '）')),
        h('div', { class: 'g4-plan-alt-opts' }, (a.options || []).map(function (o) {
          var on = a.chosen === o.recipeId;
          return h('button', { type: 'button', class: 'g4-plan-alt-opt' + (on ? ' is-active' : ''), 'data-g4-plan-alt': a.itemId, 'data-g4-plan-recipe': o.recipeId, 'aria-pressed': on ? 'true' : 'false' },
            h('span', { class: 'g4-plan-alt-station' }, o.station || o.type || '未知方式'),
            h('span', { class: 'g4-plan-alt-out' }, outputsLabel(o.outputs)),
            h('span', { class: 'g4-meta g4-small' }, '投入：' + inputsLabel(o.inputs)));
        }))));
    }); else altHost.appendChild(h('p', { class: 'g4-empty g4-small' }, '当前目标没有多配方可选项。'));
    // tag 候选
    if (cands.length) cands.forEach(function (c) {
      var sel = h('select', { class: 'g4-select g4-plan-cand-select', 'data-g4-plan-cand': c.key, 'aria-label': '候选：' + (c.tags || []).join(' / ') });
      sel.appendChild(h('option', { value: '' }, '（未选择 / 自动）'));
      (c.options || []).forEach(function (opt) {
        var nm = itemById(opt).name || opt;
        sel.appendChild(h('option', { value: opt }, nm + ' — ' + opt));
      });
      sel.value = c.chosen || '';
      candHost.appendChild(h('div', { class: 'g4-plan-cand', 'data-g4-plan-cand-row': c.key },
        h('p', { class: 'g4-plan-cand-title' }, h('strong', {}, (c.tags || [c.key]).join(' / ')), h('span', { class: 'g4-meta' }, ' · 配方 ' + c.recipeId + ' · 第 ' + (Number(c.ingredientIndex) + 1) + ' 个原料 · 共 ' + (c.options || []).length + ' 个候选' + (c.reason === 'unresolved' ? ' · 未解析' : ''))),
        h('label', { class: 'g4-sr', for: 'g4-plan-cand-' + slug(c.key) }, '选择候选物品：' + (c.tags || []).join(' / ')),
        sel,
        h('p', { class: 'g4-muted g4-small' }, c.reason === 'unresolved' ? '自动选择未能确定候选；可手动选一个具体物品。' : '切换后会作为 choices.candidates 输入重新求解。')));
    }); else candHost.appendChild(h('p', { class: 'g4-empty g4-small' }, '没有需要手选的 Tag 候选。'));
    // 概率
    if (probs.length) probs.forEach(function (pr) {
      var chance = Number(pr.chance);
      var pctTxt = isFinite(chance) ? ((chance <= 1 ? chance * 100 : chance).toFixed(chance <= 1 ? 1 : 0) + '%') : '未知';
      probHost.appendChild(h('div', { class: 'g4-plan-prob', 'data-g4-plan-prob': pr.itemId || '' },
        h('p', {}, h('strong', {}, itemById(pr.itemId).name || pr.itemId), h('span', { class: 'g4-meta' }, ' · 概率 ' + pctTxt + ' · 期望制作 ' + (pr.expectedCrafts != null ? pr.expectedCrafts : (pr.expectedCraftsRaw != null ? pr.expectedCraftsRaw : '—')) + ' 次')),
        h('p', { class: 'g4-muted g4-small' }, pr.worstCaseCrafts == null ? '无保底：worstCaseCrafts=null，不能写「必得」；实际次数可能更多。' : ('最坏情况 ' + pr.worstCaseCrafts + ' 次' + (pr.pityEvery ? '，每 ' + pr.pityEvery + ' 次保底' : '') + '。'))));
    }); else probHost.appendChild(h('p', { class: 'g4-empty g4-small' }, '当前计划没有概率类配方提示。'));
  }

  /* ---- 规划台：保存 / 导出 / 导入 / 分享 ---- */
  function sanitizePlannerPlanObj(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    var targets = Array.isArray(p.targets) ? p.targets.filter(function (t) { return t && typeof t.id === 'string' && t.id; }).map(function (t) { return { id: t.id, qty: Math.max(1, Math.ceil(Number(t.qty) || 1)) }; }) : null;
    if (!targets) return null;
    var inventory = {};
    if (p.inventory && typeof p.inventory === 'object' && !Array.isArray(p.inventory)) { for (var k in p.inventory) { if (Object.prototype.hasOwnProperty.call(p.inventory, k)) { var n = Number(p.inventory[k]); if (isFinite(n) && n >= 0) inventory[k] = Math.floor(n); } } }
    return { id: typeof p.id === 'string' && p.id ? p.id : uid('plan'), name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 80) : '导入的计划', createdAt: p.createdAt || nowISO(), updatedAt: p.updatedAt || nowISO(), targets: targets, inventory: inventory, strategy: (p.strategy === 'first' || p.strategy === 'most-output' || p.strategy === 'min-deficit') ? p.strategy : 'first', choices: normalizeChoices(p.choices) };
  }
  function saveCurrentPlan() {
    var p = state.planner; if (!p) return false;
    var nameEl = document.getElementById('g4-plan-name');
    var name = nameEl ? String(nameEl.value || '').trim() : '';
    if (!name) {
      markPlannerNotice('请先给这份计划起个名字，再点「保存计划」。');
      if (nameEl) { nameEl.setAttribute('aria-invalid', 'true'); try { nameEl.focus(); } catch (e) { /* */ } }
      return false;
    }
    if (nameEl) nameEl.removeAttribute('aria-invalid');
    var plans = readPlans();
    var existing = plans.filter(function (pl) { return pl.name === name; })[0];
    var old = existing || (p.activePlanId ? plans.filter(function (pl) { return pl.id === p.activePlanId; })[0] : null);
    var obj = { id: old ? old.id : uid('plan'), name: name, createdAt: old ? (old.createdAt || nowISO()) : nowISO(), updatedAt: nowISO(), targets: p.targets.map(function (t) { return { id: t.id, qty: t.qty }; }), inventory: Object.assign({}, p.inventory), strategy: p.strategy, choices: normalizeChoices(p.choices) };
    if (old) { plans = plans.map(function (pl) { return pl.id === obj.id ? obj : pl; }); }
    else plans.push(obj);
    writePlans(plans);
    p.activePlanId = obj.id;
    renderPlannerSaved();
    var m = '已保存计划「' + name + '」（' + obj.targets.length + ' 个目标）。';
    setText('g4-plan-save-msg', m); markPlannerNotice(m); announce(m);
    return true;
  }
  function loadPlan(id) {
    var p = state.planner; if (!p) return;
    var pl = readPlans().filter(function (x) { return x.id === id; })[0]; if (!pl) return;
    p.targets = pl.targets.map(function (t) { return { id: t.id, qty: t.qty }; });
    p.inventory = Object.assign({}, pl.inventory);
    p.strategy = pl.strategy; p.choices = normalizeChoices(pl.choices);
    p.activePlanId = pl.id; p.notice = '';
    savePlannerDraft();
    try { history.replaceState(null, '', '#/planner'); } catch (e) { /* */ }
    p.lastQuerySig = plannerQuerySig(new URLSearchParams(''));
    var nameEl = document.getElementById('g4-plan-name'); if (nameEl) { nameEl.value = pl.name; nameEl.removeAttribute('aria-invalid'); }
    var sel = document.getElementById('g4-plan-strategy'); if (sel) sel.value = p.strategy;
    renderPlannerTargets(); renderPlannerInventory(); renderPlannerSaved(); scheduleSolve(50);
    var m = '已载入计划「' + pl.name + '」。';
    setText('g4-plan-save-msg', m); markPlannerNotice(m); announce(m);
  }
  function deletePlan(id) {
    var plans = readPlans(); var dead = plans.filter(function (x) { return x.id === id; })[0]; if (!dead) return;
    writePlans(plans.filter(function (x) { return x.id !== id; }));
    var p = state.planner; if (p && p.activePlanId === id) p.activePlanId = null;
    renderPlannerSaved();
    var m = '已删除计划「' + dead.name + '」。';
    setText('g4-plan-save-msg', m); markPlannerNotice(m); announce(m);
  }
  function renamePlan(id, newName) {
    var plans = readPlans(); var pl = plans.filter(function (x) { return x.id === id; })[0]; if (!pl) return;
    var nm = String(newName == null ? '' : newName).trim();
    var input = document.getElementById('g4-plan-rename-' + id);
    if (!nm) { if (input) input.value = pl.name; markPlannerNotice('计划名称不能为空，已恢复原名。'); return; }
    if (nm === pl.name) return;
    pl.name = nm.slice(0, 80); pl.updatedAt = nowISO();
    writePlans(plans); renderPlannerSaved();
    var m = '已重命名计划为「' + pl.name + '」。'; setText('g4-plan-save-msg', m); markPlannerNotice(m);
  }
  function exportPlanner() {
    var p = state.planner; if (!p) return;
    var nameEl = document.getElementById('g4-plan-name');
    var data = {
      schema: 'y3.planner.export/v1', version: 1, exportedAt: nowISO(),
      current: { schema: 'y3.planner.state/v1', schemaVersion: 1, name: nameEl ? nameEl.value.trim() : '', targets: p.targets, inventory: p.inventory, strategy: p.strategy, choices: p.choices },
      plans: readPlans()
    };
    var name = 'y3-planner-' + stamp() + '.json';
    downloadJSON(name, data);
    var m = '已导出 ' + name + '（当前状态 + ' + data.plans.length + ' 个保存计划）。';
    setText('g4-plan-import-msg', m); markPlannerNotice(m); announce(m);
  }
  function importPlannerFile(file) {
    if (!file) return;
    function msg(text, tone) { var el = document.getElementById('g4-plan-import-msg'); if (el) { el.textContent = text; el.setAttribute('data-tone', tone || ''); } }
    var reader = new FileReader();
    reader.onerror = function () { msg('导入失败：文件读取失败（未改动现有计划）。', 'err'); announce('导入失败：文件读取失败'); };
    reader.onload = function () {
      var raw;
      try { raw = JSON.parse(String(reader.result || '')); }
      catch (e) { msg('导入失败：文件不是有效的 JSON（未改动现有计划）。', 'err'); announce('导入失败：文件不是有效的 JSON'); return; }
      try {
        if (!raw || typeof raw !== 'object') throw new Error('根节点不是对象');
        var incoming = []; var current = null;
        if (Array.isArray(raw)) incoming = raw;
        else if (Array.isArray(raw.plans)) incoming = raw.plans.slice();
        else if (raw.schema === 'y3.planner.state/v1' || Array.isArray(raw.targets)) { current = sanitizePlannerPlanObj(raw); if (!current) throw new Error('结构不符合要求'); }
        else throw new Error('结构不符合要求');
        var sanitized = [];
        for (var i = 0; i < incoming.length; i++) { var sp = sanitizePlannerPlanObj(incoming[i]); if (sp) sanitized.push(sp); }
        if (!sanitized.length && !current) throw new Error('结构不符合要求');
        if (raw.schema === 'y3.planner.export/v1' && raw.current) { var cc = sanitizePlannerPlanObj(raw.current); if (cc) current = cc; }
        var plans = readPlans();
        sanitized.forEach(function (sp) { var idx = -1; for (var j = 0; j < plans.length; j++) if (plans[j].id === sp.id) { idx = j; break; } if (idx >= 0) plans[idx] = sp; else plans.push(sp); });
        writePlans(plans);
        renderPlannerSaved();
        var loadedTxt = '';
        if (current) {
          var p = state.planner;
          p.targets = current.targets.map(function (t) { return { id: t.id, qty: t.qty }; });
          p.inventory = Object.assign({}, current.inventory); p.strategy = current.strategy; p.choices = normalizeChoices(current.choices); p.notice = '';
          savePlannerDraft();
          var sel = document.getElementById('g4-plan-strategy'); if (sel) sel.value = p.strategy;
          var nameEl = document.getElementById('g4-plan-name'); if (nameEl) nameEl.value = current.name === '导入的计划' ? '' : current.name;
          renderPlannerTargets(); renderPlannerInventory(); scheduleSolve(50);
          loadedTxt = '，并已载入当前状态';
        }
        var m = '已导入 ' + sanitized.length + ' 个计划' + loadedTxt + '。';
        msg(m, 'ok'); markPlannerNotice(m); announce(m);
      } catch (e2) {
        var mm = '导入失败：计划文件结构不符合要求（未改动现有计划）。';
        msg(mm, 'err'); announce('导入失败：计划文件结构不符合要求');
      }
    };
    reader.readAsText(file);
  }
  async function sharePlanner() {
    var p = state.planner; if (!p) return '';
    var stateObj = { schema: 'y3.planner.state/v1', schemaVersion: 1, targets: p.targets, inventory: p.inventory, strategy: p.strategy, choices: p.choices };
    var enc = encodeURIComponent(JSON.stringify(stateObj));
    var url = location.origin + location.pathname + '#/planner?s=' + enc;
    window.__g4LastShareUrl = url;
    var input = document.getElementById('g4-plan-share-url'); if (input) input.value = url;
    try { history.replaceState(null, '', '#/planner?s=' + enc); } catch (e) { /* */ }
    p.shareUrl = url;
    p.lastQuerySig = plannerQuerySig(new URLSearchParams('s=' + enc));
    var ok = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(url); ok = true; } } catch (e2) { ok = false; }
    if (!ok) {
      try { if (input) { input.focus(); input.select(); } ok = document.execCommand('copy'); } catch (e3) { ok = false; }
    }
    var m = ok ? '已复制分享链接（刷新或发给别人可恢复当前目标 / 库存 / 策略 / 选择）。' : '已生成分享链接，但自动复制失败：请手动复制下方「分享链接」输入框。';
    setText('g4-plan-share-msg', m); markPlannerNotice(m); announce(m);
    return url;
  }

  async function viewPlanner(page, r) {
    loadingBlock(page, 'g4-plan-loading', '正在准备规划台…');
    var p = loadPlannerState();
    var query = getQuery(r);
    var qsig = plannerQuerySig(query);
    if (p.lastQuerySig !== qsig) { p.lastQuerySig = qsig; applyPlannerQuery(p, query); savePlannerDraft();
      // v12: target/qty 是一次性动作，应用后从 URL 摘掉，避免刷新重复叠加/移除后复活
      if (query.getAll('target').length || query.get('qty')) { try { history.replaceState(null, '', '#/planner'); p.lastQuerySig = plannerQuerySig(new URLSearchParams('')); } catch (e) { /* */ } } }
    var idxErr = null;
    try { await ensureItemIndex(); } catch (e) { idxErr = e; }
    if (state.tab !== 'planner') return;
    if (idxErr) { renderRouteError('planner', idxErr); return; }
    var coreErr = null;
    try { await ensurePlannerCore(); } catch (e2) { coreErr = e2; }
    if (state.tab !== 'planner') return;
    clear(page);
    page.appendChild(pageHead('规划台 · PLANNER', '规划台', 'g4-plan-heading', '添加目标与库存，自动生成配方树、基础材料、缺口与制作顺序。全部在本机计算；结果由本地配方数据推导，请以游戏内实际为准。'));
    page.appendChild(h('p', { class: 'g4-status', id: 'g4-plan-status', role: 'status', 'aria-live': 'polite' }, coreErr ? '规划核心加载失败：' + coreErr.message + '。可点击「重新求解」重试。' : ''));

    var left = h('div', { class: 'g4-plan-left' });
    left.appendChild(h('section', { class: 'g4-card g4-plan-inputs', 'aria-labelledby': 'g4-plan-goals-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-goals-title' }, '目标与库存'), h('span', { class: 'g4-meta' }, '目标 ≥1 向上取整 · 库存 ≥0 向下取整')),
      h('div', { class: 'g4-plan-add-row' },
        h('label', { class: 'g4-sr', for: 'g4-plan-item-search' }, '搜索要规划的目标物品'),
        h('input', { class: 'g4-input', id: 'g4-plan-item-search', type: 'search', placeholder: '搜索目标物品名 / ID…', autocomplete: 'off' }),
        h('label', { class: 'g4-sr', for: 'g4-plan-qty' }, '目标数量'),
        h('input', { class: 'g4-input g4-qty', id: 'g4-plan-qty', type: 'number', min: '1', step: '1', value: '1', inputmode: 'decimal', 'aria-label': '目标数量' }),
        h('button', { type: 'button', class: 'g4-btn g4-btn-gold', id: 'g4-plan-add' }, '加入目标')),
      h('div', { class: 'g4-plan-suggest', id: 'g4-plan-suggest', hidden: true }),
      h('div', { class: 'g4-plan-targets', id: 'g4-plan-targets', 'aria-label': '规划目标列表' }),
      h('hr', { class: 'g4-hr' }),
      h('div', { class: 'g4-plan-add-row' },
        h('label', { class: 'g4-sr', for: 'g4-plan-inv-search' }, '搜索已有库存物品'),
        h('input', { class: 'g4-input', id: 'g4-plan-inv-search', type: 'search', placeholder: '搜索已有库存物品…', autocomplete: 'off' }),
        h('label', { class: 'g4-sr', for: 'g4-plan-inv-qty' }, '库存数量'),
        h('input', { class: 'g4-input g4-qty', id: 'g4-plan-inv-qty', type: 'number', min: '0', step: '1', value: '1', inputmode: 'decimal', 'aria-label': '库存数量' }),
        h('button', { type: 'button', class: 'g4-btn', id: 'g4-plan-inv-add' }, '加入库存')),
      h('div', { class: 'g4-plan-suggest', id: 'g4-plan-inv-suggest', hidden: true }),
      h('div', { class: 'g4-plan-inv', id: 'g4-plan-inv-list', 'aria-label': '已有库存列表' }),
      h('div', { class: 'g4-solve-row' },
        h('label', { class: 'g4-field-label', for: 'g4-plan-strategy' }, '策略'),
        h('select', { class: 'g4-select', id: 'g4-plan-strategy' }, STRATEGIES.map(function (s) { return h('option', { value: s.id }, s.label); })),
        h('button', { type: 'button', class: 'g4-btn', id: 'g4-plan-solve' }, svgIcon('reload'), '重新求解')),
      h('p', { class: 'g4-muted g4-small' }, '修改目标、库存、策略或替代选择后会自动重算；「重新求解」也可手动触发。')));

    var right = h('div', { class: 'g4-plan-right' });
    right.appendChild(h('section', { class: 'g4-card g4-plan-summary-card', 'aria-labelledby': 'g4-plan-summary-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-summary-title' }, '规划结果'), h('span', { class: 'g4-meta', id: 'g4-plan-summary-meta' }, '')),
      h('p', { class: 'g4-plan-feasible', id: 'g4-plan-feasible' }, '添加目标后自动生成计划'),
      h('p', { class: 'g4-muted g4-small', id: 'g4-plan-summary-note' }, ''),
      h('div', { class: 'g4-plan-counts', id: 'g4-plan-counts' }, ''),
      h('div', { class: 'g4-plan-alerts', id: 'g4-plan-alerts', hidden: true }, ''),
      h('div', { class: 'g4-plan-empty', id: 'g4-plan-empty' }, '还没有目标：在左侧搜索物品并「加入目标」，即可看到配方树、缺口与制作顺序。')));
    right.appendChild(h('section', { class: 'g4-card', id: 'g4-plan-tree-card', 'aria-labelledby': 'g4-plan-tree-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-tree-title' }, '配方树'), h('span', { class: 'g4-meta' }, '目标 → 中间材料 → 基础材料；颜色表示状态')),
      h('div', { class: 'g4-plan-tree', id: 'g4-plan-tree' })));
    right.appendChild(h('section', { class: 'g4-card', id: 'g4-plan-base-card', 'aria-labelledby': 'g4-plan-base-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-base-title' }, '基础材料'), h('span', { class: 'g4-meta' }, '叶子原料及库存抵扣')),
      h('div', { class: 'g4-plan-list', id: 'g4-plan-base' })));
    right.appendChild(h('section', { class: 'g4-card', id: 'g4-plan-missing-card', 'aria-labelledby': 'g4-plan-missing-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-missing-title' }, '缺口清单'), h('span', { class: 'g4-meta' }, '净缺口与原因')),
      h('div', { class: 'g4-plan-list', id: 'g4-plan-missing' })));
    right.appendChild(h('section', { class: 'g4-card', id: 'g4-plan-steps-card', 'aria-labelledby': 'g4-plan-steps-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-steps-title' }, '制作顺序'), h('span', { class: 'g4-meta' }, '已按后序排好：原料步骤在前')),
      h('div', { class: 'g4-plan-steps', id: 'g4-plan-steps' })));
    right.appendChild(h('section', { class: 'g4-card', id: 'g4-plan-alternatives-card', 'aria-labelledby': 'g4-plan-alternatives-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-alternatives-title' }, '替代配方'), h('span', { class: 'g4-meta' }, '点选即切换并重算')),
      h('div', { class: 'g4-plan-alternatives', id: 'g4-plan-alternatives' })));
    right.appendChild(h('section', { class: 'g4-card', id: 'g4-plan-candidates-card', 'aria-labelledby': 'g4-plan-candidates-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-candidates-title' }, 'Tag 候选'), h('span', { class: 'g4-meta' }, '为标签型原料指定具体物品')),
      h('div', { class: 'g4-plan-candidates', id: 'g4-plan-candidates' })));
    right.appendChild(h('section', { class: 'g4-card', id: 'g4-plan-probability-card', 'aria-labelledby': 'g4-plan-probability-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-probability-title' }, '概率与保底'), h('span', { class: 'g4-meta' }, '概率不是必得')),
      h('div', { class: 'g4-plan-probability', id: 'g4-plan-probability' })));

    var grid = h('div', { class: 'g4-plan-grid' }, left, right);
    page.appendChild(grid);

    page.appendChild(h('section', { class: 'g4-card g4-plan-saved', 'aria-labelledby': 'g4-plan-saved-title' },
      h('div', { class: 'g4-card-head' }, h('h2', { id: 'g4-plan-saved-title' }, '保存、分享与导入导出'), h('span', { class: 'g4-meta' }, '仅保存在本机浏览器')),
      h('div', { class: 'g4-plan-save-row' },
        h('label', { class: 'g4-sr', for: 'g4-plan-name' }, '计划名称'),
        h('input', { class: 'g4-input', id: 'g4-plan-name', type: 'text', placeholder: '给这份计划起个名字（如：铁镐量产）', maxlength: '60', autocomplete: 'off' }),
        h('button', { type: 'button', class: 'g4-btn g4-btn-gold', id: 'g4-plan-save' }, '保存计划')),
      h('p', { class: 'g4-status g4-small', id: 'g4-plan-save-msg', role: 'status', 'aria-live': 'polite' }, ''),
      h('div', { class: 'g4-plan-list', id: 'g4-plan-list' }),
      h('div', { class: 'g4-toolbar g4-plan-io' },
        h('button', { type: 'button', class: 'g4-btn', id: 'g4-plan-export' }, svgIcon('external'), '导出计划 JSON'),
        h('button', { type: 'button', class: 'g4-btn', id: 'g4-plan-import' }, svgIcon('history'), '导入计划 JSON'),
      h('input', { type: 'file', id: 'g4-plan-import-file', class: 'g4-file-input', accept: 'application/json,.json', tabindex: '-1', 'aria-label': '选择要导入的规划 JSON 文件' }),
        h('button', { type: 'button', class: 'g4-btn', id: 'g4-plan-share' }, svgIcon('copy'), '复制分享链接')),
      h('p', { class: 'g4-status g4-small', id: 'g4-plan-import-msg', role: 'status', 'aria-live': 'polite' }, ''),
      h('label', { class: 'g4-sr', for: 'g4-plan-share-url' }, '分享链接'),
      h('input', { class: 'g4-input g4-plan-share-input', id: 'g4-plan-share-url', type: 'text', readonly: true, value: p.shareUrl || '', placeholder: '点击「复制分享链接」后，这里会出现可恢复当前目标 / 库存 / 策略 / 选择的链接', autocomplete: 'off' }),
      h('p', { class: 'g4-status g4-small', id: 'g4-plan-share-msg', role: 'status', 'aria-live': 'polite' }, ''),
      h('p', { class: 'g4-muted g4-small' }, '导出 JSON 含当前状态与全部已保存计划；导入会在校验通过后合并计划并载入当前状态。分享链接把当前目标、库存、策略与替代选择编码进 URL，不含任何个人笔记。')));

    var sel = document.getElementById('g4-plan-strategy'); if (sel) sel.value = p.strategy;
    renderPlannerTargets(); renderPlannerInventory(); renderPlannerSaved(); renderPlannerInbox();
    renderPlannerResults();
    if (coreErr) {
      // 延迟重试一次（脚本可能刚加载完）
      ensurePlannerCore().then(function () { if (state.tab === 'planner') scheduleSolve(0); }).catch(function () { /* 保留错误状态，等用户点「重新求解」 */ });
    } else {
      await runPlannerSolve();
    }
    announce('规划台已载入：' + p.targets.length + ' 个目标' + (p.plan ? ('，' + (p.plan.feasible ? '可完成' : '有缺口')) : ''));
  }

  /* ------------------------------------------------------------------ *
   * Part F：全局事件接线、快捷键与对外 API
   * ------------------------------------------------------------------ */
  function closestOf(el, sel) {
    while (el && el !== document) {
      if (el.nodeType === 1 && el.matches && el.matches(sel)) return el;
      el = el.parentElement;
    }
    return null;
  }
  function plannerResolveId(which) {
    var input = document.getElementById(which === 'inv' ? 'g4-plan-inv-search' : 'g4-plan-item-search');
    if (!input) return '';
    var raw = String(input.value || '').trim();
    if (!raw) return '';
    if (IDX.itemMap && IDX.itemMap.has(raw)) return raw;
    var hit = null;
    if (IDX.itemIndex) {
      for (var i = 0; i < IDX.itemIndex.length; i++) {
        if (IDX.itemIndex[i].name === raw) { hit = IDX.itemIndex[i].id; break; }
      }
    }
    if (hit) return hit;
    var arr = rankItems(tokenize(raw));
    return arr.length ? arr[0].id : '';
  }

  function onG4Click(e) {
    var t = e.target instanceof Element ? e.target : null;
    if (!t) return;

    /* 跳到主要内容：保留当前 SPA 路由，只移动焦点 */
    if (closestOf(t, '.skip-link')) {
      e.preventDefault();
      var mainEl = document.getElementById('main');
      if (mainEl) { try { mainEl.focus({ preventScroll: false }); } catch (err) { mainEl.focus(); } }
      return;
    }

    /* 命令面板 */
    if (closestOf(t, '#g4-command-btn')) { e.preventDefault(); openCmd(); return; }
    var cmdOpt = closestOf(t, '[data-g4-cmd-idx]');
    if (cmdOpt) { e.preventDefault(); activateCmd(Number(cmdOpt.getAttribute('data-g4-cmd-idx'))); return; }
    if (closestOf(t, '#g4-cmdk-clear-history')) { clearCmdHistory(); return; }

    /* 收藏 / 笔记 */
    var favBtn = closestOf(t, '[data-g4-fav], [data-g4-fav-sync]');
    if (favBtn) {
      e.preventDefault();
      var fid = favBtn.getAttribute('data-g4-fav') || favBtn.getAttribute('data-g4-fav-sync');
      var onNow = toggleFavorite(fid);
      if (state.tab === 'favorites') renderFavoritesList();
      announce(onNow ? '已收藏 ' + (itemById(fid).name || fid) : '已取消收藏 ' + (itemById(fid).name || fid));
      return;
    }
    var favDel = closestOf(t, '[data-g4-fav-remove]');
    if (favDel) {
      e.preventDefault();
      var did = favDel.getAttribute('data-g4-fav-remove');
      setFavorite(did, false); renderFavoritesList();
      announce('已取消收藏 ' + (itemById(did).name || did));
      return;
    }
    var noteSave = closestOf(t, '[data-g4-note-save]');
    if (noteSave) {
      e.preventDefault();
      var nid = noteSave.getAttribute('data-g4-note-save');
      var card = noteSave.closest('[data-g4-fav-card]');
      var ta = card ? card.querySelector('textarea[data-g4-note]') : null;
      persistNote(nid, ta, false);
      return;
    }

    /* 数据健康 */
    var hOpen = closestOf(t, '[data-g4-health-open]');
    if (hOpen) { e.preventDefault(); state.healthOpener = hOpen; renderHealthDetail(hOpen.getAttribute('data-g4-health-open')); return; }
    if (closestOf(t, '[data-g4-health-close]')) { e.preventDefault(); closeHealthDetail(); return; }
    var retryBtn = closestOf(t, '[data-g4-retry]');
    if (retryBtn) {
      e.preventDefault();
      route({ tab: retryBtn.getAttribute('data-g4-retry'), query: new URLSearchParams('') });
      return;
    }

    /* 工作台 */
    if (closestOf(t, '#g4-wb-onboarding-close')) {
      e.preventDefault();
      try { localStorage.setItem(LS.onboarding, '1'); } catch (err) { /* */ }
      var ob = document.getElementById('g4-wb-onboarding'); if (ob) ob.remove();
      announce('引导已关闭，可以从工作台开始冒险了');
      return;
    }
    if (closestOf(t, '#g4-wb-clear-recent') || closestOf(t, '#g4-fav-clear-recent')) {
      e.preventDefault();
      saveRecent([]); refreshRecentUI();
      setText('g4-wb-foot-status', '已清空最近查看');
      announce('已清空最近查看');
      return;
    }

    /* 收藏页工具 */
    if (closestOf(t, '#g4-fav-export')) { e.preventDefault(); exportMyData(); return; }
    if (closestOf(t, '#g4-fav-import')) {
      e.preventDefault();
      var fi = document.getElementById('g4-fav-import-file'); if (fi) fi.click();
      return;
    }

    /* 搜索 */
    var scopeBtn = closestOf(t, '#g4-search-scopes [data-g4-search-scope]');
    if (scopeBtn) { e.preventDefault(); setSearchScope(scopeBtn.getAttribute('data-g4-search-scope')); return; }
    var sug = closestOf(t, '[data-g4-search-suggest]');
    if (sug) {
      e.preventDefault();
      var si = document.getElementById('g4-search-input');
      if (si) { si.value = sug.getAttribute('data-g4-search-suggest'); runSearchAndRender(); }
      return;
    }
    var sFav = closestOf(t, '[data-g4-search-fav]');
    if (sFav) {
      e.preventDefault();
      var sfid = sFav.getAttribute('data-g4-search-fav');
      var sfOn = toggleFavorite(sfid);
      sFav.textContent = sfOn ? '★' : '☆';
      sFav.setAttribute('aria-pressed', sfOn ? 'true' : 'false');
      sFav.setAttribute('title', sfOn ? '取消收藏' : '加入收藏');
      announce(sfOn ? '已收藏' : '已取消收藏');
      return;
    }
    if (closestOf(t, '#g4-search-clear')) {
      e.preventDefault();
      var cin = document.getElementById('g4-search-input');
      if (cin) { cin.value = ''; try { cin.focus(); } catch (err2) { /* */ } }
      runSearchAndRender();
      return;
    }

    /* 规划台 */
    var ps = closestOf(t, '[data-g4-plan-suggest]');
    if (ps) { e.preventDefault(); addPlannerTarget(ps.getAttribute('data-g4-plan-suggest')); return; }
    var pis = closestOf(t, '[data-g4-plan-inv-suggest]');
    if (pis) { e.preventDefault(); addPlannerInventory(pis.getAttribute('data-g4-plan-inv-suggest')); return; }
    if (closestOf(t, '#g4-plan-add')) {
      e.preventDefault();
      var tid = plannerResolveId('target');
      if (!tid) { markPlannerNotice('请先在上方搜索并选择一个物品，再点「加入目标」。'); return; }
      addPlannerTarget(tid);
      return;
    }
    if (closestOf(t, '#g4-plan-inv-add')) {
      e.preventDefault();
      var iid = plannerResolveId('inv');
      if (!iid) { markPlannerNotice('请先在上方搜索并选择一个物品，再点「加入库存」。'); return; }
      addPlannerInventory(iid);
      return;
    }
    var trm = closestOf(t, '[data-g4-target-remove]');
    if (trm) { e.preventDefault(); removePlannerTarget(trm.getAttribute('data-g4-target-remove')); return; }
    var irm = closestOf(t, '[data-g4-inv-remove]');
    if (irm) { e.preventDefault(); removePlannerInventory(irm.getAttribute('data-g4-inv-remove')); return; }
    var altBtn = closestOf(t, '[data-g4-plan-alt]');
    if (altBtn) {
      e.preventDefault();
      var pAlt = state.planner;
      if (pAlt) {
        pAlt.choices = normalizeChoices(pAlt.choices);
        pAlt.choices.recipes[altBtn.getAttribute('data-g4-plan-alt')] = altBtn.getAttribute('data-g4-plan-recipe');
        savePlannerDraft(); scheduleSolve(80);
        markPlannerNotice('已切换替代配方，正在重算。');
        announce('已切换配方');
      }
      return;
    }
    if (closestOf(t, '#g4-plan-solve') || closestOf(t, '[data-g4-plan-core-retry]')) {
      e.preventDefault(); runPlannerSolve(); return;
    }
    if (closestOf(t, '#g4-plan-save')) { e.preventDefault(); saveCurrentPlan(); return; }
    if (closestOf(t, '#g4-plan-export')) { e.preventDefault(); exportPlanner(); return; }
    if (closestOf(t, '#g4-plan-import')) {
      e.preventDefault();
      var pfi = document.getElementById('g4-plan-import-file'); if (pfi) pfi.click();
      return;
    }
    if (closestOf(t, '#g4-plan-share')) { e.preventDefault(); sharePlanner(); return; }
    var pload = closestOf(t, '[data-g4-plan-load]');
    if (pload) { e.preventDefault(); loadPlan(pload.getAttribute('data-g4-plan-load')); return; }
    var pdel = closestOf(t, '[data-g4-plan-delete]');
    if (pdel) {
      e.preventDefault();
      var delId = pdel.getAttribute('data-g4-plan-delete');
      var pl = readPlans().filter(function (x) { return x.id === delId; })[0];
      var okDel = true;
      try { okDel = window.confirm('确定删除计划「' + ((pl && pl.name) || delId) + '」吗？删除后不可恢复。'); } catch (err3) { okDel = true; }
      if (okDel) deletePlan(delId); else announce('已取消删除');
      return;
    }
    if (closestOf(t, '#g4-plan-ritual-apply')) {
      e.preventDefault();
      var inbox = readRitualInbox();
      var list = ritualInboxTargets(inbox);
      var pRit = state.planner;
      if (pRit && list.length) {
        list.forEach(function (x) {
          var ex = pRit.targets.filter(function (y) { return y.id === x.id; })[0];
          if (ex) ex.qty += x.qty; else pRit.targets.push({ id: x.id, qty: x.qty });
        });
        savePlannerDraft(); renderPlannerTargets(); scheduleSolve(80);
        markPlannerNotice('已把仪式材料 ' + list.length + ' 项加入目标，正在重算。');
        announce('已把仪式材料加入规划目标');
      } else {
        markPlannerNotice('这条仪式建议里没有可加入的材料候选。');
      }
      return;
    }
    if (closestOf(t, '#g4-plan-ritual-dismiss')) {
      e.preventDefault();
      try { localStorage.removeItem(RITUAL_INBOX); } catch (err4) { /* */ }
      renderPlannerInbox();
      announce('已忽略仪式建议');
      return;
    }
  }

  function onG4Input(e) {
    var t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    var note = closestOf(t, 'textarea[data-g4-note]');
    if (note) { scheduleNoteSave(note.getAttribute('data-g4-note'), note); return; }
    if (closestOf(t, '#g4-fav-search')) { renderFavoritesList(); return; }
    if (closestOf(t, '#g4-plan-item-search')) { renderPlannerSuggest('target'); return; }
    if (closestOf(t, '#g4-plan-inv-search')) { renderPlannerSuggest('inv'); return; }
    if (closestOf(t, '#g4-search-input')) { return; }
    if (closestOf(t, '#g4-wb-search')) { t.removeAttribute('aria-invalid'); setText('g4-wb-status', ''); return; }
  }

  function onG4Change(e) {
    var t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    var tq = closestOf(t, '[data-g4-target-qty]');
    if (tq) {
      var p = state.planner; if (!p) return;
      var id = tq.getAttribute('data-g4-target-qty');
      var n = Number(tq.value); if (!isFinite(n) || n < 1) n = 1;
      n = Math.ceil(n); tq.value = String(n);
      var row = p.targets.filter(function (x) { return x.id === id; })[0];
      if (row) row.qty = n;
      savePlannerDraft(); scheduleSolve(80);
      return;
    }
    var iq = closestOf(t, '[data-g4-inv-qty]');
    if (iq) {
      var p2 = state.planner; if (!p2) return;
      var id2 = iq.getAttribute('data-g4-inv-qty');
      var n2 = Number(iq.value); if (!isFinite(n2) || n2 < 0) n2 = 0;
      n2 = Math.floor(n2); iq.value = String(n2);
      p2.inventory[id2] = n2;
      savePlannerDraft(); scheduleSolve(80);
      return;
    }
    var cand = closestOf(t, '[data-g4-plan-cand]');
    if (cand) {
      var p3 = state.planner; if (!p3) return;
      p3.choices = normalizeChoices(p3.choices);
      var key = cand.getAttribute('data-g4-plan-cand');
      var val = String(cand.value || '');
      if (val) p3.choices.candidates[key] = val; else delete p3.choices.candidates[key];
      savePlannerDraft(); scheduleSolve(80);
      markPlannerNotice('已更新候选选择，正在重算。');
      return;
    }
    if (closestOf(t, '#g4-plan-strategy')) { setPlannerStrategy(t.value); return; }
    var rn = closestOf(t, '[data-g4-plan-rename]');
    if (rn) { renamePlan(rn.getAttribute('data-g4-plan-rename'), rn.value); return; }
    if (closestOf(t, '#g4-fav-import-file')) { importMyDataFile(t.files && t.files[0]); return; }
    if (closestOf(t, '#g4-plan-import-file')) { importPlannerFile(t.files && t.files[0]); return; }
    if (closestOf(t, '#g4-search-fav-only')) {
      var sc = state.search || (state.search = { q: '', scope: 'all', favOnly: false });
      sc.favOnly = !!t.checked; runSearchAndRender(); return;
    }
  }

  function onG4Submit(e) {
    var t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (t.id === 'g4-wb-search-form') {
      e.preventDefault();
      var wi = document.getElementById('g4-wb-search');
      var q = wi ? String(wi.value || '').trim() : '';
      if (!q) {
        if (wi) { wi.setAttribute('aria-invalid', 'true'); try { wi.focus(); } catch (err0) { /* */ } }
        setText('g4-wb-status', '请输入要搜索的关键词，再按 Enter。');
        announce('请输入要搜索的关键词');
        return;
      }
      if (wi) wi.removeAttribute('aria-invalid');
      if (location.hash === '#/search?q=' + encodeURIComponent(q)) runSearchAndRender();
      else location.hash = '#/search?q=' + encodeURIComponent(q);
      return;
    }
    if (t.id === 'g4-search-form') {
      e.preventDefault();
      runSearchAndRender();
      return;
    }
  }

  function onG4Keydown(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      var k = e.key || '';
      if (k === 'k' || k === 'K') {
        if (!(e.target instanceof Element) || !closestOf(e.target, '[data-g4-nokey]')) {
          e.preventDefault(); openCmd();
        }
        return;
      }
    }
    if (e.key !== 'Enter') return;
    var t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (closestOf(t, '#g4-plan-item-search')) {
      var box = document.getElementById('g4-plan-suggest');
      var first = box ? box.querySelector('[data-g4-plan-suggest]') : null;
      if (first) { e.preventDefault(); addPlannerTarget(first.getAttribute('data-g4-plan-suggest')); }
      else {
        var id = plannerResolveId('target');
        if (id) { e.preventDefault(); addPlannerTarget(id); }
      }
      return;
    }
    if (closestOf(t, '#g4-plan-inv-search')) {
      var box2 = document.getElementById('g4-plan-inv-suggest');
      var first2 = box2 ? box2.querySelector('[data-g4-plan-inv-suggest]') : null;
      if (first2) { e.preventDefault(); addPlannerInventory(first2.getAttribute('data-g4-plan-inv-suggest')); }
      else {
        var id2 = plannerResolveId('inv');
        if (id2) { e.preventDefault(); addPlannerInventory(id2); }
      }
      return;
    }
  }

  var g4EventsBound = false;
  function bindG4Events() {
    if (g4EventsBound) return;
    g4EventsBound = true;
    document.addEventListener('click', onG4Click, false);
    document.addEventListener('input', onG4Input, false);
    document.addEventListener('change', onG4Change, false);
    document.addEventListener('submit', onG4Submit, false);
    document.addEventListener('keydown', onG4Keydown, false);
  }

  bindG4Events();

  window.Y3G4 = {
    __g4: true,
    version: VERSION,
    tabs: G4_TABS.slice(),
    route: route,
    hide: hide,
    openCommandPalette: openCmd,
    closeCommandPalette: function () { closeCmd(true); },
    isFavorite: isFavorite,
    setFavorite: setFavorite,
    toggleFavorite: toggleFavorite,
    myDataSnapshot: myDataSnapshot,
    exportMyData: exportMyData,
    readRecent: readRecent,
    saveRecent: saveRecent,
    refreshRecentUI: refreshRecentUI,
    healthSnapshot: function () {
      var c = state.healthCalc;
      if (!c) return null;
      return {
        missingIcons: c.missingIcons.length, emptyNames: c.emptyNames.length, orphanIds: c.orphanIds.length,
        duplicateGroupCount: c.duplicateGroupCount, duplicateItemCount: c.duplicateItemCount,
        unknownRitualCount: c.unknownRitualCount, unknownSlotCount: c.unknownSlotCount,
        allUnknownCount: c.allUnknownCount, typeUnknownCount: c.typeUnknownCount,
        gradeC: c.gradeC.length, evidenceGaps: c.evidenceGaps.length,
        totalRituals: c.totalRituals, totalTypes: c.totalTypes
      };
    }
  };

})();
