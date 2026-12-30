/* ==========================================================================
 * 勇者之章Ⅲ v3.11.5 · 本地图鉴 — app.js
 * 原生 JavaScript（无框架 / 无构建 / 无外部依赖）。
 * 结构：
 *   1. 工具函数与常量
 *   2. 数据资源池（fetch + 解析 + 缓存 + 重试）
 *   3. 物品图鉴：搜索 / 欢迎区 / 详情
 *   4. 任务路线
 *   5. 饰品推荐 / 路线指南 / 关于
 *   6. 路由、全局事件与启动
 * 所有数据均来自 ./data/*.json；页面文本一律通过 DOM API / textContent 写入。
 * ========================================================================== */
/* ======================================================================
 * G5 明暗双主题控制器（原 web/js/theme.js，2026-12-19 合并进首屏 shell app.js；
 * 方案 A：避免独立的非 3D 首屏脚本被 g2 的 is3DPath 路径启发式计入 3D 资源）
 * ====================================================================== */
/* =========================================================================
   勇者之章Ⅲ · 明暗双主题控制器（G5）
   --------------------------------------------------------------------------
   · 存储：localStorage['yz3.theme'] = 'dark' | 'light'
   · 默认：跟随 prefers-color-scheme；无偏好 / 无法判断 → dark
   · 同步：<html data-theme="dark|light">、color-scheme、<meta name="theme-color">
   · 对外：window.Y3Theme = { get(), set(theme), toggle(), init() }
           （附加：subscribe(fn)、STORAGE_KEY，仅供站内其它模块可选使用）
   · 无依赖、无网络请求、不刷新页面、不注入布局；切换只改根元素属性。
   · 本段与 theme-light.css 配套；widget(#theme-toggle) 由 index.html 提供。
   ========================================================================= */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var STORAGE_KEY = 'yz3.theme';
  var THEMES = ['dark', 'light'];
  /* 与 style.css 的 body 背景 / 顶栏主色对齐：暗色沿用原值，浅色取纸面底色 */
  var META_COLOR = { dark: '#0a0e18', light: '#f3eee2' };
  var root = document.documentElement;

  var mql = null;
  try {
    mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  } catch (e) { mql = null; }

  var explicit = false;      // 用户是否显式选择过（本地存储里有合法值）
  var bound = false;         // 是否已绑定按钮 / 媒体查询 / storage 事件
  var listeners = [];

  function normalize(theme) {
    return theme === 'light' || theme === 'dark' ? theme : null;
  }

  function readStored() {
    try {
      return normalize(window.localStorage.getItem(STORAGE_KEY));
    } catch (e) { return null; }
  }

  function writeStored(theme) {
    try { window.localStorage.setItem(STORAGE_KEY, theme); } catch (e) { /* 隐私模式/配额满：仅本次会话生效 */ }
  }

  function systemTheme() {
    /* 无偏好 → dark（matchMedia 不存在或不支持时也走 dark） */
    try { return mql && mql.matches ? 'light' : 'dark'; } catch (e) { return 'dark'; }
  }

  function metaEl() {
    return document.querySelector('meta[name="theme-color"]');
  }

  /* 把主题写到 DOM：data-theme → color-scheme → theme-color → 按钮状态 */
  function apply(theme) {
    root.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;
    var meta = metaEl();
    if (meta) meta.setAttribute('content', META_COLOR[theme]);
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      var light = theme === 'light';
      btn.setAttribute('aria-pressed', light ? 'true' : 'false');
      btn.setAttribute('title', light ? '切换到深色主题' : '切换到浅色主题');
      btn.setAttribute('data-theme-state', theme);
    }
    return theme;
  }

  function emit(theme) {
    var detail = { theme: theme };
    try {
      window.dispatchEvent(new CustomEvent('yz3:themechange', { detail: detail }));
    } catch (e) { /* 老环境无 CustomEvent：忽略 */ }
    for (var i = listeners.length - 1; i >= 0; i--) {
      try { listeners[i](theme); } catch (e) { /* 单个订阅者出错不影响其它人 */ }
    }
  }

  /* 当前生效主题 */
  function get() {
    return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  /* 显式设置主题并持久化；非法值忽略并返回当前值 */
  function set(theme) {
    var t = normalize(theme);
    if (!t) return get();
    explicit = true;
    writeStored(t);
    apply(t);
    emit(t);
    return t;
  }

  /* 深 ⇄ 浅 */
  function toggle() {
    return set(get() === 'dark' ? 'light' : 'dark');
  }

  function onClick(ev) {
    if (ev) ev.preventDefault();
    toggle();
  }

  function onMediaChange() {
    /* 用户已在存储里显式选择 → 不再跟随系统 */
    if (explicit || readStored()) return;
    var t = systemTheme();
    apply(t);
    emit(t);
  }

  function onStorage(ev) {
    if (ev && ev.key !== STORAGE_KEY) return;
    var v = normalize(ev ? ev.newValue : null);
    if (v) {
      explicit = true;
      apply(v);
      emit(v);
    } else {
      /* 另一标签页清除了选择 → 回到跟随系统 */
      explicit = false;
      var t = systemTheme();
      apply(t);
      emit(t);
    }
  }

  function bind() {
    var btn = document.getElementById('theme-toggle');
    if (btn && btn.getAttribute('data-y3theme-bound') !== '1') {
      btn.addEventListener('click', onClick);
      btn.setAttribute('data-y3theme-bound', '1');
    }
    if (!bound) {
      bound = true;
      if (mql) {
        if (mql.addEventListener) mql.addEventListener('change', onMediaChange);
        else if (mql.addListener) mql.addListener(onMediaChange);
      }
      window.addEventListener('storage', onStorage);
    }
  }

  /* 可重复调用：重新读取存储 / 系统偏好并同步 UI（不写存储） */
  function init() {
    var stored = readStored();
    explicit = !!stored;
    var theme = stored || systemTheme();
    apply(theme);
    bind();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bind);
    }
    return theme;
  }

  window.Y3Theme = {
    get: get,
    set: set,
    toggle: toggle,
    init: init,
    /* —— 以下为可选扩展，不属验收接口 —— */
    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    STORAGE_KEY: STORAGE_KEY,
    THEMES: THEMES.slice()
  };

  /* defer 脚本在 DOM 解析完成之后、DOMContentLoaded 之前执行：
     这里立即套用，保证在首次绘制前就带上 data-theme，避免闪一下深色。 */
  init();
})();


(() => {
  'use strict';

  /* G2 冷首屏：首帧先不画全屏背景光晕/毛玻璃，首绘完成后再恢复装饰。
   * 用 paint 的 PerformanceObserver 而非 rAF：rAF 回调在本帧光栅化之前，
   * 若此时恢复大图层会把刚移走的首帧负载又加回来。 */
  (() => {
    const rootEl = document.documentElement;
    const done = () => {
      rootEl.classList.add('fp-done');
      window.dispatchEvent(new Event('y3-first-paint'));
    };
    try {
      if (window.PerformanceObserver) {
        const po = new PerformanceObserver((list) => {
          if (list.getEntries().some((e) => e.name === 'first-contentful-paint')) {
            po.disconnect();
            done();
          }
        });
        po.observe({ type: 'paint', buffered: true });
      } else done();
    } catch (e) { done(); }
  })();

  /* ======================================================================
   * 1. 工具函数与常量
   * ====================================================================== */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /** 安全地追加子节点：字符串一律成为文本节点，杜绝 innerHTML 注入。 */
  function append(el, children) {
    for (const c of children) {
      if (c == null || c === false || c === true) continue;
      if (Array.isArray(c)) append(el, c);
      else if (c instanceof Node) el.appendChild(c);
      else el.appendChild(document.createTextNode(String(c)));
    }
  }

  /** 极简 DOM 构建器：h('div', {class:'x', dataset:{k:1}}, child, 'text') */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'style') el.setAttribute('style', v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      }
    }
    append(el, children);
    return el;
  }

  /** 引用 index.html 内联 SVG sprite 的图标 */
  function svgIcon(name, cls) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', cls || 'ico');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  const nf = new Intl.NumberFormat('zh-CN');
  const fmtNum = (v) => (v == null || Number.isNaN(Number(v))) ? '—' : nf.format(Number(v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const asArray = (v) => Array.isArray(v) ? v : (v == null ? [] : [v]);
  const nsOf = (id) => { const s = String(id || ''); const i = s.indexOf(':'); return i > 0 ? s.slice(0, i) : ''; };
  const truncate = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  function hashForItem(id) {
    // 保留冒号（如 #/item/minecraft:stone），其余特殊字符做编码；刷新可还原。
    return '#/item/' + encodeURIComponent(String(id)).replace(/%3A/gi, ':');
  }
  function questHash(cid, qid) {
    return '#/quests/' + encodeURIComponent(String(cid)) + (qid ? '/' + encodeURIComponent(String(qid)) : '');
  }
  function absUrl(hash) {
    return location.href.split('#')[0] + hash;
  }

  /** 解析当前 hash → 路由对象 */
  function parseHash() {
    let raw = location.hash || '#/';
    raw = raw.replace(/^#/, '');
    if (!raw) raw = '/';
    if (raw[0] !== '/') raw = '/' + raw;
    const qi = raw.indexOf('?');
    const pathPart = qi >= 0 ? raw.slice(0, qi) : raw;
    const queryPart = qi >= 0 ? raw.slice(qi + 1) : '';
    let query;
    try { query = new URLSearchParams(queryPart); } catch (e) { query = new URLSearchParams(''); }
    const segs = pathPart.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch (e) { return s; } });
    const head = segs[0] || '';
    if (head === 'item') {
      return { tab: 'items', itemId: segs.length > 1 ? segs.slice(1).join('/') : null, chapterId: null, questId: null, query };
    }
    if (head === 'quests') {
      return { tab: 'quests', itemId: null, chapterId: segs[1] || null, questId: segs[2] || null, query };
    }
    if (head === 'rituals' || head === 'ritual') {
      const ritualId = head === 'ritual' && segs.length > 1 ? segs.slice(1).join('/') : null;
      return { tab: 'rituals', itemId: null, chapterId: null, questId: null, ritualId, query };
    }
    if (head === 'accessories' || head === 'guide' || head === 'about') {
      return { tab: head, itemId: null, chapterId: null, questId: null, query };
    }
    if (head === 'workbench' || head === 'planner' || head === 'favorites' || head === 'health' || head === 'search') {
      return { tab: head, itemId: null, chapterId: null, questId: null, query };
    }
    return { tab: 'items', itemId: null, chapterId: null, questId: null, query };
  }

  /* ---------- 图标盒：真实 32px 图标 + 有格调的占位 ---------- */
  function iconUrl(rel) {
    // SCHEMA：icon 形如 "icons/<ns>/<x>.png"，图标位于 web/icons/（站点根下），不是 web/data/icons/。
    const parts = String(rel).replace(/\\/g, '/').split('/').filter(Boolean).map(encodeURIComponent);
    return parts.join('/');
  }
  const ICON_HUES = [38, 202, 218, 232, 250, 168, 285, 46];
  function hueOf(str) {
    let x = 0; const s = String(str || '');
    for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) >>> 0;
    return ICON_HUES[x % ICON_HUES.length];
  }
  function initialOf(name) {
    const clean = String(name == null ? '' : name).replace(/[&§][0-9a-fk-or]/gi, '').replace(/^[\s\[\(【（「『"'`]+/, '').trim();
    const ch = Array.from(clean)[0] || '?';
    return /[a-z]/i.test(ch) ? ch.toUpperCase() : ch;
  }
  /**
   * 生成图标元素。
   * entry: {icon, name, ns?, id?}；缺图标、加载失败、非法路径均回退为渐变首字占位。
   */
  function iconEl(entry, size, opts) {
    size = Math.max(16, Math.round(size || 32));
    opts = opts || {};
    const e = entry || {};
    const name = e.name || e.id || '?';
    const box = h('span', { class: 'icon-box', style: `width:${size}px;height:${size}px;--init-size:${Math.max(9, Math.round(size * 0.42))}px`, 'aria-hidden': 'true' });
    const fallback = () => {
      if (box.dataset.fallback === '1') return;
      box.dataset.fallback = '1';
      box.classList.add('is-empty');
      box.style.setProperty('--hue', String(hueOf(e.ns || e.id || name)));
      box.replaceChildren(h('span', { class: 'icon-init' }, initialOf(name)));
    };
    const icon = typeof e.icon === 'string' ? e.icon.trim() : '';
    // 只接受本地相对路径；拒绝外链 / data: / 路径穿越，避免任何外部资源请求。
    if (!icon || /^[a-z][a-z0-9+.-]*:/i.test(icon) || /^\/\//.test(icon) || icon.includes('..')) { fallback(); return box; }
    const img = h('img', { src: iconUrl(icon), alt: '', width: size, height: size, loading: opts.eager ? 'eager' : 'lazy', decoding: 'async', draggable: 'false' });
    img.addEventListener('error', () => { if (img.parentNode === box || box.contains(img)) { box.replaceChildren(); fallback(); } }, { once: true });
    box.appendChild(img);
    return box;
  }

  /* G5 性能：把一段同步工作切成多个短任务（setTimeout 0 让出主线程，让输入/渲染先跑），
     避免「JSON.parse + 解析索引 + 首屏重绘」叠加成一个 >150ms 的长任务。 */
  function yieldToMain() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  /* ---------- 错误描述 ---------- */
  async function fetchJSON(path) {
    const url = new URL('data/' + path, document.baseURI).href;
    let res;
    try {
      res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
    } catch (e) {
      const err = new Error('无法连接本地静态服务' + (e && e.message ? '（' + e.message + '）' : ''));
      err.kind = 'network'; err.path = path; throw err;
    }
    if (!res.ok) {
      const err = new Error('HTTP ' + res.status + (res.status === 404 ? '（文件不存在）' : ''));
      err.kind = 'http'; err.status = res.status; err.url = url; err.path = path; throw err;
    }
    let text;
    try { text = await res.text(); } catch (e) { const err = new Error('读取响应内容失败'); err.kind = 'network'; err.path = path; throw err; }
    try { return JSON.parse(text); } catch (e) { const err = new Error('JSON 解析失败（' + (e && e.message ? e.message : e) + '）'); err.kind = 'parse'; err.path = path; throw err; }
  }
  function describeError(e) {
    if (!e) return '未知错误';
    if (e.kind === 'http') return '服务返回 HTTP ' + e.status + (e.status === 404 ? '，数据文件不存在' : '');
    if (e.kind === 'parse') return e.message || '数据格式解析失败';
    if (e.kind === 'network') return e.message || '无法连接本地静态服务';
    return e.message || String(e);
  }
  function hintFor(e) {
    if (location.protocol === 'file:') return '当前是 file:// 直接打开，浏览器会拦截 fetch。请在项目根运行 node server.mjs，然后访问 http://127.0.0.1:8765/。';
    if (e && e.kind === 'network') return '请确认本地服务正在运行（项目根执行 node server.mjs --no-open），再点「重新加载」。';
    if (e && e.kind === 'parse') return '数据文件可能正在写入或尚未写完，稍等片刻再点「重新加载」。';
    if (e && e.status === 404) return '数据尚未生成或文件缺失；生成后点「重新加载」即可。';
    return '';
  }

  /* ---------- 面向玩家的报错文案（主视图说人话；状态码/文件名/异常信息收进技术细节） ---------- */
  function playerError(e) {
    if (!e) return '发生了未知问题，请稍后再试。';
    if (location.protocol === 'file:') return '当前是直接打开的网页文件，浏览器不允许它读取本地数据。请按「使用说明」先启动本地服务再访问。';
    if (e.kind === 'http' && e.status === 404) return '数据文件还不存在，可能尚未生成。';
    if (e.kind === 'http') return '数据文件读取失败（HTTP ' + e.status + '）。';
    if (e.kind === 'network') return '连不上本地服务，可能服务没有在运行。';
    if (e.kind === 'parse') return '数据文件格式有误，可能正在写入或尚未写完。';
    if (e.kind === 'timeout') return '等待响应超时。';
    if (e.kind === 'refresh') return '服务没有接受这次刷新请求。';
    return '操作没有成功。';
  }

  /** 生成「查看技术细节」折叠块（默认收起；没有可展示细节时返回 null）。 */
  function techDetails(e) {
    if (!e) return null;
    const rows = [];
    const msg = String(e.message || '').trim();
    if (msg) rows.push(msg);
    if (e.status != null) rows.push('HTTP ' + e.status);
    if (e.path) rows.push(e.path.indexOf('api/') === 0 ? '接口：' + e.path : '数据文件：data/' + String(e.path).replace(/^data\//, ''));
    if (location.protocol === 'file:') rows.push('当前页面：' + location.href);
    if (!rows.length) return null;
    return h('details', { class: 'inline-tech' },
      h('summary', null, '查看技术细节'),
      h('div', { class: 'inline-tech-body' }, rows.map((t) => h('p', null, t))));
  }

  /* ---------- Toast ---------- */
  function toast(msg, kind) {
    const root = $('#toast-root');
    if (!root) return;
    const el = h('div', { class: 'toast' + (kind ? ' is-' + kind : ''), role: 'status' }, msg);
    root.appendChild(el);
    while (root.children.length > 2) root.firstElementChild.remove();
    setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 280); }, 2600);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* 继续尝试 execCommand 兜底 */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  function flashCopied(btn) {
    if (!btn) return;
    btn.classList.add('is-copied');
    setTimeout(() => btn.classList.remove('is-copied'), 1500);
  }

  /* ======================================================================
   * 2. 数据资源池
   * ====================================================================== */
  let routeSeq = 0;
  /* G5 性能：沿线渲染分片用的令牌（切路由 / 重渲染时让旧的分片定时器立即停手）。 */
  let guideRenderToken = 0;
  let accRouteRenderToken = 0;
  let accGeneralRenderToken = 0;
  let route = { tab: 'items', itemId: null, chapterId: null, questId: null, query: new URLSearchParams('') };

  const RES = {
    index: { file: 'index.json', status: 'idle', data: null, error: null, promise: null, parse: parseIndex, onLoad: onIndexLoaded },
    stats: { file: 'stats.json', status: 'idle', data: null, error: null, promise: null, onLoad: onStatsLoaded },
    progress: { file: 'progress.json', status: 'idle', data: null, error: null, promise: null, onLoad: onProgressLoaded },
    quests: { file: 'quests.json', status: 'idle', data: null, error: null, promise: null, parse: processQuests, onLoad: onQuestsLoaded },
    recipes: { file: 'recipes.json', status: 'idle', data: null, error: null, promise: null },
    badges: { file: 'badges.json', status: 'idle', data: null, error: null, promise: null, onLoad: onBadgesLoaded },
    tags: { file: 'tags.json', status: 'idle', data: null, error: null, promise: null, parse: parseTags },
    tagNames: { file: 'tag_names.json', status: 'idle', data: null, error: null, promise: null, parse: parseTagNames },
    namespaces: { file: 'namespaces.json', status: 'idle', data: null, error: null, promise: null, parse: parseNamespaces },
    accessories: { file: 'accessories.json', status: 'idle', data: null, error: null, promise: null },
    guide: { file: 'guide.json', status: 'idle', data: null, error: null, promise: null },
    rituals: { file: 'rituals.json', status: 'idle', data: null, error: null, promise: null }
  };

  /** 载入资源（带缓存、单飞、强制刷新）。失败时保留旧 data，status 记为 error。 */
  function load(name, opts) {
    const r = RES[name];
    const force = !!(opts && opts.force);
    if (r.status === 'ok' && !force) return Promise.resolve(r.data);
    if (r.promise) return r.promise;
    r.status = 'loading';
    r.error = null;
    r.promise = (async () => {
      try {
        let data = await fetchJSON(r.file);
        if (r.parse) data = await r.parse(data);
        r.data = data;
        r.status = 'ok';
        r.error = null;
        if (r.onLoad) {
          try { r.onLoad(data); } catch (err) { console.error('[onLoad:' + name + ']', err); }
        }
        // G5 性能：onLoad 里的统计/筛选填充与调用方 .then 里的首屏重绘之间让一帧，
        // 不把两段同步渲染叠在同一个任务里。
        await yieldToMain();
        return data;
      } catch (e) {
        r.status = 'error';
        r.error = e;
        throw e;
      } finally {
        r.promise = null;
      }
    })();
    return r.promise;
  }

  async function parseIndex(raw) {
    const src = raw && Array.isArray(raw.items) ? raw.items : [];
    const list = new Array(src.length);
    const byId = new Map();
    const nsCounts = new Map();
    for (let i = 0; i < src.length; i++) {
      if (i > 0 && i % 2000 === 0) await yieldToMain(); // G5 性能：分片解析，别一口气占主线程
      const row = src[i] || [];
      const id = String(row[0] == null ? '' : row[0]);
      if (!id) continue;
      const name = String(row[1] == null || row[1] === '' ? id : row[1]);
      const ns = String(row[2] || nsOf(id) || '');
      const idLower = id.toLowerCase();
      const pyRaw = String(row[4] == null ? '' : row[4]);
      const pyVariants = pyRaw ? pyRaw.split('|').filter(Boolean) : [];
      const pyCompact = pyVariants.map((v) => v.replace(/\s+/g, '')).join(' ');
      const pyInitials = pyVariants.map((v) => v.split(/\s+/).filter(Boolean).map((s) => s.charAt(0)).join('')).join(' ');
      const pyHay = pyRaw ? ' ' + pyRaw + ' ' + pyCompact + ' ' + pyInitials : '';
      const item = {
        id, name, ns, icon: String(row[3] || ''),
        nameLower: name.toLowerCase(), idLower,
        lower: (name + ' ' + id).toLowerCase(),
        pyHay, pyCompact, pyInitials,
        search: (name + ' ' + id).toLowerCase() + pyHay
      };
      list[i] = item;
      byId.set(id, item);
      nsCounts.set(ns, (nsCounts.get(ns) || 0) + 1);
    }
    const nsSorted = Array.from(nsCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return { list: list.filter(Boolean), byId, nsSorted, total: byId.size };
  }

  /** 解析 tags.json（标签 → 物品 id 列表）。容忍 { tags: {...} } / 顶层 map / [{tag, items}] 等形态。 */
  function parseTags(raw) {
    const map = new Map();
    const add = (key, list) => {
      const k = String(key == null ? '' : key).replace(/^#+/, '').trim();
      if (!k || !Array.isArray(list)) return;
      const ids = [];
      const seen = new Set();
      for (const x of list) {
        const id = typeof x === 'string' ? x : (x && typeof x === 'object' ? String(x.id || x.item || x.value || '') : '');
        if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
      }
      map.set(k, ids);
    };
    let src = raw && typeof raw === 'object' ? raw : null;
    if (src && !Array.isArray(src) && src.tags && typeof src.tags === 'object' && !Array.isArray(src.tags)) src = src.tags;
    if (Array.isArray(src)) {
      for (const row of src) if (row && typeof row === 'object') add(row.tag || row.id || row.key, row.items || row.members || row.values || row.ids);
    } else if (src) {
      for (const k of Object.keys(src)) add(k, src[k]);
    }
    return map;
  }

  /**
   * 懒加载标签成员表。tags.json 缺失（404）或解析失败都不致命：
   * 详情页会回退成「任意标签（暂无成员数据）」；404 时本次会话不再反复请求。
   */
  function loadTagsSafe() {
    const r = RES.tags;
    if (r.status === 'ok') return Promise.resolve(r.data);
    if (r.status === 'error' && r.error && r.error.status === 404) return Promise.resolve(null);
    return load('tags').catch(() => null);
  }

  /** 解析 tag_names.json：{ "#forge:ingots/iron": "铁锭", ... }（tag → 纯中文名，不带「任意」）。 */
  function parseTagNames(raw) {
    const map = new Map();
    let src = raw && typeof raw === 'object' ? raw : {};
    if (!Array.isArray(src) && src.tag_names && typeof src.tag_names === 'object') src = src.tag_names;
    if (Array.isArray(src)) {
      for (const row of src) if (row && row.tag != null && row.name != null) map.set(tagKey(row.tag), String(row.name).trim());
    } else {
      for (const k of Object.keys(src)) {
        const v = src[k];
        if (typeof v === 'string' && v.trim()) map.set(tagKey(k), v.trim());
      }
    }
    return map;
  }

  /** 懒加载标签中文名表；404/失败不致命（回退成员名兜底），404 后本会话不再反复请求。 */
  function loadTagNamesSafe() {
    const r = RES.tagNames;
    if (r.status === 'ok') return Promise.resolve(r.data);
    if (r.status === 'error' && r.error && r.error.status === 404) return Promise.resolve(null);
    return load('tagNames').catch(() => null);
  }

  /** 解析 namespaces.json：顶层 { ns: 中文名 }；容忍 { namespaces: {...} }。 */
  function parseNamespaces(raw) {
    const map = new Map();
    let src = raw && typeof raw === 'object' ? raw : {};
    if (!Array.isArray(src) && src.namespaces && typeof src.namespaces === 'object') src = src.namespaces;
    for (const k of Object.keys(src)) {
      const v = src[k];
      const nm = typeof v === 'string' ? v.trim() : (v && typeof v === 'object' && typeof v.name === 'string' ? v.name.trim() : '');
      if (k && nm) map.set(k, nm);
    }
    return map;
  }

  /** 懒加载命名空间中文名；失败时下拉回退显示 raw ns，不影响筛选。 */
  function loadNamespacesSafe() {
    const r = RES.namespaces;
    if (r.status === 'ok') return Promise.resolve(r.data);
    if (r.status === 'error' && r.error && r.error.status === 404) return Promise.resolve(null);
    return load('namespaces').catch(() => null);
  }

  /* ---------- 物品图鉴 UI 状态 ---------- */
  const itemsUi = {
    query: '', ns: '', key: null, filtered: null, shown: 0, pageSize: 60, timer: null,
    g4: { recipe: false, loot: false, obtainable: false, quest: false, unowned: false, type: '' }
  };
  const questsUi = { chapterId: null, query: '', incomplete: false, expanded: new Set(), collapsedGroups: new Set(), targetId: null, timer: null, view: 'list' };
  /* G4 旧页面升级所需的轻量状态（对比 / 配方树 / 任务物品缓存）。 */
  const g4Ui = { compare: [], recipeOutMap: null, recipeOutMapFor: null, questItemInfo: null, questItemInfoFor: null };
  const ui = { savedListScroll: null, detail: null, hotItems: null };
  const accUi = { data: null, routes: [], sources: [], generalTips: [], stageOverview: [], slotGuide: [], active: 0, renderedFor: null };

  /* ---------- 最近查看（localStorage） ---------- */
  const RECENT_KEY = 'yz3.recent.v1';
  function readRecent() {
    try {
      const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter((x) => x && typeof x.id === 'string').slice(0, 12).map((x) => ({
        id: x.id,
        name: typeof x.name === 'string' ? x.name : x.id,
        ns: typeof x.ns === 'string' ? x.ns : '',
        icon: typeof x.icon === 'string' ? x.icon : ''
      }));
    } catch (e) { return []; }
  }
  function saveRecent(arr) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(arr)); } catch (e) { /* 隐私模式 / 空间不足：静默降级 */ }
  }
  function pushRecent(it) {
    if (!it || !it.id) return;
    const arr = readRecent().filter((x) => x.id !== it.id);
    arr.unshift({ id: it.id, name: it.name || it.id, ns: it.ns || nsOf(it.id), icon: it.icon || '' });
    saveRecent(arr.slice(0, 12));
    if (route.tab === 'items' && !route.itemId) renderRecent();
  }

  function miniItem(e) {
    const nm = visibleItemName(e);
    return h('a', { class: 'mini-item', href: hashForItem(e.id), title: nm },
      iconEl(e, 32),
      h('span', { class: 'mini-item-text' },
        h('span', { class: 'mini-name' }, nm),
        h('details', { class: 'mini-idfold' },
          h('summary', { title: '查看物品 ID' }, 'ID'),
          h('code', { class: 'mini-id' }, e.id))));
  }

  function renderRecent() {
    const box = $('#recent-list');
    const clearBtn = $('#recent-clear');
    if (!box) return;
    const idx = RES.index.data;
    const list = readRecent().map((e) => {
      if (idx && idx.byId.has(e.id)) { const it = idx.byId.get(e.id); return { id: it.id, name: it.name, ns: it.ns, icon: it.icon }; }
      return e;
    });
    if (clearBtn) clearBtn.hidden = !list.length;
    if (!list.length) {
      box.replaceChildren(h('p', { class: 'mini-empty' }, '还没有查看记录。搜索或随机打开一件物品，它就会出现在这里。'));
      return;
    }
    box.replaceChildren(...list.map(miniItem));
  }

  /* ---------- 欢迎区：统计 / 存档进度 / 热门 ---------- */
  function fillStats() {
    const r = RES.stats;
    const counts = (r.data && r.data.counts) || {};
    for (const el of $$('[data-stat]')) {
      const v = counts[el.dataset.stat];
      el.textContent = v == null ? '—' : fmtNum(v);
    }
    const note = $('#stats-note');
    if (!note) return;
    if (r.status === 'error' && counts.items == null) {
      note.hidden = false;
      note.replaceChildren(h('span', null, '数据统计暂时读不到。' + playerError(r.error) + ' 物品与任务数据不受影响。'), techDetails(r.error));
    } else {
      note.hidden = true; note.replaceChildren();
    }
  }

  function fillWelcomeProgress() {
    const r = RES.progress;
    const p = r.data;
    const saveEl = $('#welcome-save-name'), countEl = $('#welcome-save-count'), pctEl = $('#welcome-save-pct');
    const bar = $('#welcome-save-bar'), prog = $('#welcome-save-progress'), stateEl = $('#welcome-save-state'), updEl = $('#welcome-save-updated');
    if (!saveEl) return;
    if (!p) {
      const failed = r.status === 'error';
      saveEl.textContent = '—'; countEl.textContent = '— / —'; pctEl.textContent = '—';
      bar.style.width = '0%'; prog.setAttribute('aria-valuenow', '0'); updEl.textContent = '';
      stateEl.classList.toggle('is-error', failed);
      stateEl.textContent = failed ? ('存档进度暂时读不到。' + playerError(r.error)) : '正在读取存档进度…';
      if (failed) stateEl.appendChild(techDetails(r.error));
      return;
    }
    const qm = RES.quests.data;
    let total = Number.isFinite(Number(p.total)) ? Number(p.total) : (qm ? qm.quests.size : null);
    let done = Number.isFinite(Number(p.completedCount)) ? Number(p.completedCount) : (Array.isArray(p.completed) ? p.completed.length : 0);
    if (qm && Array.isArray(p.completed)) { let n = 0; for (const id of p.completed) if (qm.quests.has(id)) n++; done = n; }
    // 首屏未加载 quests.json 时用构建时预算的匹配数，避免把 797 个旧存档 id 全算进去（正确是 382）。
    else if (Number.isFinite(Number(p.matchedCompletedCount))) { done = Number(p.matchedCompletedCount); }
    const pct = total ? Math.min(100, Math.round(done / total * 100)) : 0;
    saveEl.textContent = p.save || '未命名存档';
    countEl.textContent = fmtNum(done) + ' / ' + (total == null ? '—' : fmtNum(total));
    pctEl.textContent = pct + '%';
    bar.style.width = pct + '%';
    prog.setAttribute('aria-valuenow', String(pct));
    updEl.textContent = p.updatedAt ? ('更新于 ' + p.updatedAt) : '';
    stateEl.classList.remove('is-error');
    if (r.status === 'error' && r.error) {
      stateEl.replaceChildren(h('span', null, '刚刚重新读取进度失败，显示的是上一次的进度。'), techDetails(r.error));
    } else if (total != null && total > 0 && done >= total) {
      stateEl.textContent = '全部任务已完成，太强了！';
    } else {
      stateEl.textContent = '继续推进主线；任务路线页会给出「下一步推荐」。';
    }
  }

  const HOT_FALLBACK = ['minecraft:diamond', 'minecraft:iron_ingot', 'minecraft:gold_ingot', 'minecraft:netherite_ingot', 'minecraft:emerald', 'minecraft:iron_sword', 'minecraft:bread', 'minecraft:torch', 'minecraft:chest', 'minecraft:ender_pearl', 'minecraft:oak_planks', 'minecraft:cobblestone'];

  function computeHotFromQuests() {
    const qm = RES.quests.data;
    if (!qm) return;
    const counts = new Map();
    for (const q of qm.quests.values()) {
      for (const t of (q.tasks || [])) if (t && t.item) counts.set(t.item, (counts.get(t.item) || 0) + 1);
      for (const r of (q.rewards || [])) if (r && r.item) counts.set(r.item, (counts.get(r.item) || 0) + 1);
    }
    const idx = RES.index.data;
    const sorted = Array.from(counts.entries())
      .filter(([id]) => !idx || idx.byId.has(id))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12).map(([id]) => id);
    if (sorted.length) ui.hotItems = sorted;
  }

  function renderHot() {
    const idx = RES.index.data;
    const box = $('#hot-list');
    if (!idx || !box) return;
    let items = [];
    if (Array.isArray(ui.hotItems) && ui.hotItems.length) items = ui.hotItems.map((id) => idx.byId.get(id)).filter(Boolean).slice(0, 12);
    if (!items.length) items = HOT_FALLBACK.map((id) => idx.byId.get(id)).filter(Boolean);
    if (items.length < 12) {
      const seen = new Set(items.map((i) => i.id));
      for (const it of idx.list) { if (items.length >= 12) break; if (it.icon && !seen.has(it.id)) { items.push(it); seen.add(it.id); } }
    }
    const note = $('#hot-note');
    if (note) note.textContent = (ui.hotItems && ui.hotItems.length) ? '按任务目标 / 奖励中的出现次数' : '常用入门物品';
    box.replaceChildren(...items.map(miniItem));
  }

  function refreshWelcome() {
    fillStats();
    fillWelcomeProgress();
    renderRecent();
    renderHot();
  }

  /* ---------- 资源加载完成回调 ---------- */
  function onIndexLoaded() {
    populateNsFilter();
    loadNamespacesSafe().then(() => { if (RES.index.data) { populateNsFilter(); updateResultsSummary(); } }); // 中文 ns 到了再重绘下拉+搜索分布 chips（保留当前选择）
    refreshVisibleBadges();
    if (route.tab === 'items' && !route.itemId) { renderHot(); renderRecent(); }
    if (route.tab === 'accessories' && accUi.routes.length) renderAccRoute();
    if (route.tab === 'guide' && RES.guide.data) renderGuide(RES.guide.data);
    if (route.tab === 'items' && !route.itemId && isFiltering()) applyFilters({ force: true });
  }
  function onStatsLoaded() {
    fillStats(); fillAbout();
    // 欢迎页热门由 stats.welcome.hot 提供，不再为此预热 1.23MB 的 quests.json。
    const hot = RES.stats.data && RES.stats.data.welcome && RES.stats.data.welcome.hot;
    if (Array.isArray(hot) && hot.length) {
      ui.hotItems = hot.slice(0, 12);
      if (route.tab === 'items' && !route.itemId) renderHot();
    }
  }
  function onProgressLoaded() {
    applyProgressUpdate();
    g4Ui.questItemInfo = null;
    if (route.tab === 'items' && !route.itemId && g4FilterActive()) applyFilters({ force: true });
  }
  function onQuestsLoaded() {
    computeHotFromQuests();
    if (route.tab === 'items' && !route.itemId) { renderHot(); fillWelcomeProgress(); }
    g4Ui.questItemInfo = null;
    if (route.tab === 'items' && !route.itemId && g4FilterActive()) applyFilters({ force: true });
  }
  function onBadgesLoaded() {
    refreshVisibleBadges();
    if (route.tab === 'items' && !route.itemId && g4FilterActive()) applyFilters({ force: true });
  }

  /** 命名空间的中文名；namespaces.json 未收录时回退为原始 ns。 */
  function nsZhName(ns) {
    const nmap = RES.namespaces.data;
    const zh = nmap && typeof nmap.get === 'function' ? nmap.get(ns) : '';
    return zh || ns || '';
  }

  function populateNsFilter() {
    const sel = $('#ns-filter');
    const idx = RES.index.data;
    if (!sel || !idx) return;
    const cur = sel.value;
    const opts = [h('option', { value: '' }, '全部命名空间（' + fmtNum(idx.total) + ' 件）')];
    for (const [ns, count] of idx.nsSorted) opts.push(h('option', { value: ns, dataset: { ns } }, nsZhName(ns) + '（' + fmtNum(count) + ' 件）'));
    sel.replaceChildren(...opts);
    if (cur && idx.nsSorted.some(([ns]) => ns === cur)) sel.value = cur;
  }

  /* ======================================================================
   * 3. 物品图鉴：搜索列表 / 欢迎区
   * ====================================================================== */
  function isFiltering() { return itemsUi.query !== '' || itemsUi.ns !== ''; }

  /* ---------- G4：图鉴筛选 / 对比托盘 ---------- */
  function g4FilterActive() {
    const g = itemsUi.g4;
    return !!(g.recipe || g.loot || g.obtainable || g.quest || g.unowned || g.type);
  }

  /** 从任务数据推导「任务关联物品」与「已获得物品」（已完成任务的提交物 / 奖励）。 */
  function questItemInfo() {
    const qm = RES.quests.data;
    if (!qm || !qm.quests) return null;
    if (g4Ui.questItemInfo && g4Ui.questItemInfoFor === qm) return g4Ui.questItemInfo;
    const related = new Set();
    const obtained = new Set();
    const p = RES.progress.data;
    const done = new Set(p && Array.isArray(p.completed) ? p.completed : []);
    for (const q of qm.quests.values()) {
      const ok = done.has(q.id);
      for (const t of (q.tasks || [])) {
        if (t && typeof t === 'object' && typeof t.item === 'string') {
          related.add(t.item);
          if (ok) obtained.add(t.item);
        }
      }
      for (const r of (q.rewards || [])) {
        if (r && typeof r === 'object' && typeof r.item === 'string') {
          related.add(r.item);
          if (ok) obtained.add(r.item);
        }
      }
    }
    g4Ui.questItemInfo = { related, obtained };
    g4Ui.questItemInfoFor = qm;
    return g4Ui.questItemInfo;
  }

  function isItemUnowned(id) {
    const info = questItemInfo();
    if (!info) return null;
    return !info.obtained.has(id);
  }

  /** G4 图鉴筛选判定：数据未就绪时先放行，加载完成后会强制重算。 */
  function g4ItemPass(it) {
    const g = itemsUi.g4;
    const badges = RES.badges.data;
    const b = badges && typeof badges === 'object' ? badges[it.id] : null;
    const badgesReady = RES.badges.status === 'ok' && Array.isArray(b);
    const hasRecipe = badgesReady && Number(b[0]) > 0;
    const hasLoot = badgesReady && Number(b[1]) > 0;
    const info = questItemInfo();
    if (g.recipe && badgesReady && !hasRecipe) return false;
    if (g.loot && badgesReady && !hasLoot) return false;
    if (g.quest && info && !info.related.has(it.id)) return false;
    if (g.unowned && info && info.obtained.has(it.id)) return false;
    if (g.obtainable && badgesReady) {
      const byQuest = !!(info && info.related.has(it.id));
      if (!hasRecipe && !hasLoot && !byQuest) return false;
    }
    if (g.type === 'recipe' && badgesReady && !hasRecipe) return false;
    if (g.type === 'loot' && badgesReady && !hasLoot) return false;
    if (g.type === 'quest' && info && !info.related.has(it.id)) return false;
    if (g.type === 'other' && badgesReady) {
      const byQuest = !!(info && info.related.has(it.id));
      if (hasRecipe || hasLoot || byQuest) return false;
    }
    return true;
  }

  function g4FilterLabels() {
    const g = itemsUi.g4;
    const out = [];
    if (g.recipe) out.push('有配方');
    if (g.loot) out.push('有掉落');
    if (g.obtainable) out.push('可获得');
    if (g.quest) out.push('任务关联');
    if (g.unowned) out.push('只看未获得');
    if (g.type) out.push('类型：' + ({ recipe: '合成配方', loot: '掉落来源', quest: '任务奖励', other: '其他' }[g.type] || g.type));
    return out;
  }

  function g4Checkbox(id, label) {
    return h('label', { class: 'check-toggle g4-filter-toggle', for: id },
      h('input', { type: 'checkbox', id }),
      h('span', null, label));
  }

  /** 图鉴筛选条 + 对比托盘（只插入一次；样式由 g4.css 补充，缺省也能用）。 */
  function ensureItemsFilterBar() {
    const host = $('#items-list-view');
    if (!host || $('#g4-items-filters')) return;
    const toolbar = host.querySelector('.items-toolbar');
    const typeSel = h('select', { id: 'g4-filter-type', class: 'g4-type-select', 'aria-label': '按物品类型筛选' },
      h('option', { value: '' }, '全部类型'),
      h('option', { value: 'recipe' }, '合成配方'),
      h('option', { value: 'loot' }, '掉落来源'),
      h('option', { value: 'quest' }, '任务奖励'),
      h('option', { value: 'other' }, '其他'));
    const bar = h('div', { class: 'g4-items-filters', id: 'g4-items-filters', role: 'group', 'aria-label': '图鉴筛选' },
      h('span', { class: 'g4-filter-label' }, '筛选'),
      g4Checkbox('g4-filter-recipe', '有配方'),
      g4Checkbox('g4-filter-loot', '有掉落'),
      g4Checkbox('g4-filter-obtainable', '可获得'),
      g4Checkbox('g4-filter-quest', '任务关联'),
      g4Checkbox('g4-filter-unowned', '只看未获得'),
      h('label', { class: 'check-toggle g4-type-filter', for: 'g4-filter-type' }, h('span', null, '类型'), typeSel));
    if (toolbar) toolbar.insertAdjacentElement('afterend', bar);
    else host.insertBefore(bar, host.firstChild);
    const tray = h('div', { id: 'g4-compare-tray', class: 'g4-compare-tray', hidden: true, role: 'status', 'aria-live': 'polite' });
    bar.insertAdjacentElement('afterend', tray);
    const view = h('div', { id: 'g4-compare-view', class: 'g4-compare-view panel', hidden: true });
    tray.insertAdjacentElement('afterend', view);
  }

  function onG4FiltersChanged() {
    ensureItemsFilterBar();
    const g = itemsUi.g4;
    for (const key of ['recipe', 'loot', 'obtainable', 'quest', 'unowned']) {
      const el = document.getElementById('g4-filter-' + key);
      g[key] = !!(el && el.checked);
    }
    const typeEl = document.getElementById('g4-filter-type');
    g.type = typeEl ? typeEl.value : '';
    const reapply = () => {
      if (route && route.tab === 'items' && !route.itemId) applyFilters({ force: true });
    };
    if ((g.unowned || g.quest || g.obtainable || g.type === 'quest') && RES.quests.status !== 'ok') {
      load('quests').then(() => { g4Ui.questItemInfo = null; reapply(); }).catch(() => {});
    }
    if (g.unowned || g.quest || g.obtainable) {
      if (RES.progress.status !== 'ok') load('progress').then(() => { g4Ui.questItemInfo = null; reapply(); }).catch(() => {});
    }
    if (g.recipe || g.loot || g.obtainable || g.type) {
      if (RES.badges.status !== 'ok') load('badges').then(reapply).catch(() => {});
    }
    applyFilters({ force: true });
  }

  function compareItemName(id) {
    const idx = RES.index.data;
    const it = idx && idx.byId.get(id);
    return it ? visibleItemName(it) : id;
  }

  function toggleCompare(id) {
    const pos = g4Ui.compare.indexOf(id);
    if (pos >= 0) {
      g4Ui.compare.splice(pos, 1);
    } else {
      if (g4Ui.compare.length >= 4) {
        toast('最多只能选择 4 件物品进行对比，请先移除一件。', 'err');
        updateCompareTray();
        return;
      }
      g4Ui.compare.push(id);
    }
    updateCompareTray();
  }

  function updateCompareTray() {
    ensureItemsFilterBar();
    const tray = $('#g4-compare-tray');
    const view = $('#g4-compare-view');
    const n = g4Ui.compare.length;
    document.querySelectorAll('[data-g4-compare]').forEach((btn) => {
      const id = btn.getAttribute('data-g4-compare');
      const on = g4Ui.compare.indexOf(id) >= 0;
      const full = n >= 4;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('is-selected', on);
      btn.disabled = full && !on;
      btn.textContent = on ? '已选' : '对比';
    });
    if (!tray) return;
    tray.hidden = n === 0;
    if (!n) {
      tray.replaceChildren();
      if (view) view.hidden = true;
      return;
    }
    const chips = h('span', { class: 'g4-compare-chips' }, g4Ui.compare.map((id) => {
      const name = compareItemName(id);
      return h('span', { class: 'g4-compare-chip' }, h('span', null, name),
        h('button', { type: 'button', class: 'g4-compare-remove', 'data-g4-compare-remove': id, title: '移除 ' + name, 'aria-label': '移除 ' + name }, '×'));
    }));
    tray.replaceChildren(
      h('div', { class: 'g4-compare-tray-info' }, h('strong', null, '已选 ' + n + ' 件'), chips),
      h('div', { class: 'g4-compare-tray-actions' },
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', id: 'g4-compare-open', disabled: n < 1 }, '对比选中（' + n + '）'),
        h('button', { type: 'button', class: 'btn btn-sm', id: 'g4-compare-clear' }, '清空')));
    if (view && !view.hidden) renderCompareView();
  }

  function clearCompare() {
    g4Ui.compare = [];
    updateCompareTray();
  }

  function compareFact(label, value) {
    return h('div', { class: 'g4-compare-fact' }, h('span', { class: 'g4-compare-k' }, label), h('span', { class: 'g4-compare-v' }, value));
  }

  function renderCompareView() {
    const box = $('#g4-compare-view');
    if (!box) return;
    const n = g4Ui.compare.length;
    const idx = RES.index.data;
    const badges = RES.badges.data || {};
    const info = questItemInfo();
    box.replaceChildren(h('div', { class: 'g4-compare-view-head' },
      h('h2', { class: 'g4-compare-title' }, '物品对比（' + n + ' 列）'),
      h('button', { type: 'button', class: 'btn btn-sm', id: 'g4-compare-close' }, '关闭对比')));
    const grid = h('div', { class: 'g4-compare-grid', style: 'grid-template-columns:repeat(' + Math.max(1, n) + ',minmax(180px,1fr))' });
    for (const id of g4Ui.compare) {
      const it = idx && idx.byId.get(id);
      const b = Array.isArray(badges[id]) ? badges[id] : null;
      const name = it ? visibleItemName(it) : id;
      const tags = it && Array.isArray(it.tags) ? it.tags.map((t) => tagShort(t)).join('、') : '—';
      const unowned = info ? !info.obtained.has(id) : null;
      const col = h('article', { class: 'g4-compare-col panel', dataset: { compareId: id } },
        h('h3', { class: 'g4-compare-name' }, name),
        h('code', { class: 'g4-compare-id' }, id),
        compareFact('命名空间', it ? nsZhName(it.ns) : nsOf(id)),
        compareFact('合成配方', b ? fmtNum(b[0]) : '—'),
        compareFact('掉落来源', b ? fmtNum(b[1]) : '—'),
        compareFact('任务关联', info ? (info.related.has(id) ? '是' : '否') : '—'),
        compareFact('获得状态', unowned == null ? '—' : (unowned ? '未获得' : '已获得')),
        compareFact('标签', tags || '—'));
      grid.appendChild(col);
    }
    box.appendChild(grid);
    box.hidden = false;
  }

  function badgeEls(id) {
    const badges = RES.badges.data;
    const b = badges && typeof badges === 'object' ? badges[id] : null;
    const unowned = itemsUi.g4.unowned ? isItemUnowned(id) : null;
    if (!Array.isArray(b)) {
      if (unowned === true) return h('span', { class: 'item-badges' }, h('span', { class: 'badge badge-unowned', title: '尚未获得：任务进度中没有记录' }, '未获得'));
      return null;
    }
    const out = [];
    if (Number(b[0]) > 0) out.push(h('span', { class: 'badge badge-made', title: '有合成 / 加工配方' }, '合成'));
    if (Number(b[1]) > 0) out.push(h('span', { class: 'badge badge-loot', title: '有掉落 / 战利品来源' }, '掉落'));
    if (unowned === true) out.push(h('span', { class: 'badge badge-unowned', title: '尚未获得：任务进度中没有记录' }, '未获得'));
    return out.length ? h('span', { class: 'item-badges' }, out) : null;
  }

  function itemCard(it) {
    const nm = visibleItemName(it);
    const badges = badgeEls(it.id);
    const picked = g4Ui.compare.indexOf(it.id) >= 0;
    return h('li', { class: 'item-card', dataset: { id: it.id }, style: 'position:relative' },
      h('a', { class: 'item-card-link', href: hashForItem(it.id), title: nm, style: 'padding-right:66px' },
        iconEl(it, 32),
        h('span', { class: 'item-card-text' },
          h('span', { class: 'item-name' }, nm),
          badges ? h('span', { class: 'item-meta' }, badges) : null)),
      h('button', {
        type: 'button', class: 'btn btn-sm item-compare-btn' + (picked ? ' is-selected' : ''),
        'data-g4-compare': it.id, 'aria-pressed': picked ? 'true' : 'false',
        title: picked ? '移出对比' : '加入对比（最多 4 件）',
        style: 'position:absolute;top:8px;right:8px;z-index:2;padding:2px 7px;font-size:11px;line-height:1.5'
      }, picked ? '已选' : '对比'));
  }

  function showWelcome() {
    const w = $('#items-welcome'), r = $('#items-results');
    if (w) w.hidden = false;
    if (r) r.hidden = true;
    refreshWelcome();
  }
  function showResultsOnly() {
    const w = $('#items-welcome'), r = $('#items-results');
    if (w) w.hidden = true;
    if (r) r.hidden = false;
  }

  /** 归一化搜索词：全角转半角、小写、去重音、ü→v、弯引号当空格。 */
  function normalizeQuery(raw) {
    let s = String(raw || '').normalize('NFKC').toLowerCase().replace(/ü/g, 'v');
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.replace(/u:/g, 'v').replace(/[’']/g, ' ').trim().replace(/\s+/g, ' ');
  }

  /** G4：把当前图鉴过滤条件写回 URL（replaceState，不触发 hashchange / 不重绘整页）。 */
  function syncItemsUrl(raw, ns) {
    if (!route || route.tab !== 'items' || route.itemId) return;
    const p = new URLSearchParams();
    const qq = String(raw || '').trim();
    if (qq) p.set('q', qq);
    if (ns) p.set('ns', ns);
    const next = p.toString() ? '#/?' + p.toString() : '#/';
    if (location.hash === next) return;
    ui.lastListHash = next;
    try {
      history.replaceState(null, '', next);
    } catch (e) { /* file:// 或受限环境：过滤功能不受影响 */ }
  }

  /** 实时过滤：大小写不敏感、空格多关键词 AND、命名空间筛选；支持中文名 / ID / 拼音全拼 / 首字母。结果按页增量渲染。 */
  function applyFilters(opts) {
    opts = opts || {};
    const input = $('#item-search');
    const nsSel = $('#ns-filter');
    const raw = input ? input.value : '';
    const q = normalizeQuery(raw);
    const ns = nsSel ? nsSel.value : '';
    const clearBtn = $('#item-search-clear');
    if (clearBtn) clearBtn.hidden = !raw;
    itemsUi.query = q;
    itemsUi.ns = ns;
    syncItemsUrl(raw, ns);
    const key = q + '\u0000' + ns + '\u0000' + JSON.stringify(itemsUi.g4);
    const filtering = q !== '' || ns !== '' || g4FilterActive();
    if (!filtering) {
      itemsUi.key = key; itemsUi.filtered = null; itemsUi.shown = 0; itemsUi.nsDist = null;
      renderNsDist();
      showWelcome();
      return;
    }
    // 结果卡片的“合成/掉落”徽标按需加载：欢迎页不拉 badges.json。
    if (RES.badges.status === 'idle') load('badges').catch(() => {});
    if (!opts.force && itemsUi.key === key && itemsUi.filtered) { showResultsOnly(); return; }
    itemsUi.key = key;
    const idx = RES.index.data;
    if (!idx) return;
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const matched = [];
    // v11：按模组分布（忽略当前 ns 筛选、保留关键词+G4 条件），供结果摘要下 chips 切换模组
    const nsDist = new Map();
    for (const it of idx.list) {
      if (tokens.length && !tokens.every((t) => it.search.includes(t))) continue;
      if (!g4ItemPass(it)) continue;
      if (q) nsDist.set(it.ns, (nsDist.get(it.ns) || 0) + 1);
      if (ns && it.ns !== ns) continue;
      matched.push(it);
    }
    itemsUi.nsDist = q ? Array.from(nsDist.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) : null;
    if (tokens.length) {
      const qc = q.replace(/\s+/g, '');
      const score = (it) => {
        if (it.nameLower === q) return 0;
        if (it.nameLower.startsWith(q)) return 1;
        if (it.nameLower.replace(/\s+/g, '') === qc) return 1;
        if (it.idLower === q) return 2;
        if (it.idLower.startsWith(q)) return 2;
        if (tokens.every((t) => it.nameLower.includes(t))) return 3;
        if (it.pyHay) {
          if (it.pyCompact.split(' ').includes(qc)) return 4;
          if ((' ' + it.pyInitials + ' ').includes(' ' + qc + ' ')) return 4;
          if (it.pyCompact.startsWith(qc) || it.pyInitials.startsWith(qc)) return 5;
          if (it.pyHay.includes(q) || it.pyCompact.includes(qc)) return 6;
        }
        return 7;
      };
      const scored = matched.map((it, i) => ({ it, i, s: score(it) }));
      scored.sort((a, b) => a.s - b.s || a.i - b.i);
      itemsUi.filtered = scored.map((x) => x.it);
    } else {
      itemsUi.filtered = matched;
    }
    itemsUi.shown = 0;
    const grid = $('#items-grid');
    if (grid) grid.replaceChildren();
    showResultsOnly();
    const empty = $('#items-empty');
    if (empty) empty.hidden = itemsUi.filtered.length > 0;
    renderNextPage();
    updateResultsSummary();
  }

  /** v11：搜索结果按模组分布 chips（top 8 + 全部），仅关键词搜索时显示；点击设 ns 筛选。 */
  function renderNsDist() {
    let box = $('#results-ns-dist');
    const dist = itemsUi.nsDist;
    const show = !!(itemsUi.query && dist && dist.length > 1);
    if (!box) {
      if (!show) return;
      const head = document.querySelector('.results-head');
      if (!head || !head.parentNode) return;
      box = h('div', { id: 'results-ns-dist', class: 'results-ns-dist', role: 'group', 'aria-label': '按模组筛选搜索结果' });
      head.parentNode.insertBefore(box, head.nextSibling);
    }
    if (!show) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    const total = dist.reduce((a, [, n]) => a + n, 0);
    const chip = (nsVal, label, n) => h('button', {
      type: 'button', class: 'ns-dist-chip' + (itemsUi.ns === nsVal ? ' is-active' : ''),
      'data-ns-dist': nsVal, 'aria-pressed': itemsUi.ns === nsVal ? 'true' : 'false',
      title: nsVal ? ('只看「' + label + '」（' + nsVal + '）的 ' + fmtNum(n) + ' 件结果') : '看全部模组的结果'
    }, h('span', { class: 'ns-dist-name' }, label), h('span', { class: 'ns-dist-n' }, fmtNum(n)));
    const kids = [h('span', { class: 'ns-dist-label' }, '按模组'), chip('', '全部', total)];
    for (const [nsVal, n] of dist.slice(0, 8)) kids.push(chip(nsVal, nsZhName(nsVal), n));
    if (dist.length > 8) kids.push(h('span', { class: 'ns-dist-more', title: '其余模组可用上方命名空间下拉筛选' }, '另有 ' + (dist.length - 8) + ' 个模组'));
    box.replaceChildren(...kids);
  }

  function updateResultsSummary() {
    const el = $('#results-summary');
    if (!el) return;
    const total = itemsUi.filtered ? itemsUi.filtered.length : 0;
    const nodes = ['找到 ', h('strong', null, fmtNum(total)), ' 件物品'];
    if (itemsUi.query) nodes.push(' · 关键词 ', h('span', { class: 'q' }, '「' + itemsUi.query + '」'));
    if (itemsUi.ns) nodes.push(' · 命名空间 ', h('span', { class: 'q', title: '命名空间 ID：' + itemsUi.ns }, nsZhName(itemsUi.ns)));
    const fl = g4FilterLabels();
    if (fl.length) nodes.push(' · 筛选 ', h('span', { class: 'q' }, fl.join(' / ')));
    nodes.push(' · 已显示 ', h('strong', null, fmtNum(itemsUi.shown)), ' 件');
    el.replaceChildren(...nodes);
    renderNsDist();
  }

  function renderNextPage() {
    const list = itemsUi.filtered || [];
    const grid = $('#items-grid');
    if (!grid) return;
    const start = itemsUi.shown;
    const end = Math.min(list.length, start + itemsUi.pageSize);
    if (start === 0) grid.replaceChildren();
    const frag = document.createDocumentFragment();
    for (let i = start; i < end; i++) frag.appendChild(itemCard(list[i]));
    grid.appendChild(frag);
    itemsUi.shown = end;
    updateResultsSummary();
    const more = $('#items-more');
    const btn = $('#items-more-btn');
    const hint = $('#items-more-hint');
    const remaining = list.length - end;
    if (more) more.hidden = remaining <= 0;
    if (btn) btn.textContent = '加载更多（剩余 ' + fmtNum(remaining) + ' 件）';
    if (hint) hint.textContent = '已显示 ' + fmtNum(end) + ' / ' + fmtNum(list.length) + ' 件 · 每次再加载 ' + itemsUi.pageSize + ' 件';
  }

  function refreshVisibleBadges() {
    const grid = $('#items-grid');
    if (!grid) return;
    for (const li of grid.children) {
      const id = li.dataset.id;
      const text = li.querySelector('.item-card-text');
      if (!text || !id) continue;
      const old = text.querySelector('.item-badges');
      if (old) old.remove();
      let meta = text.querySelector('.item-meta');
      const b = badgeEls(id);
      if (!b) { if (meta) meta.remove(); continue; }
      if (!meta) { meta = h('span', { class: 'item-meta' }); text.appendChild(meta); }
      meta.appendChild(b);
    }
  }

  function updateItemSearchClear() {
    const input = $('#item-search');
    const btn = $('#item-search-clear');
    if (input && btn) btn.hidden = !input.value;
  }

  function clearItemSearch(focus) {
    const input = $('#item-search');
    const ns = $('#ns-filter');
    if (input) input.value = '';
    if (ns) ns.value = '';
    updateItemSearchClear();
    clearTimeout(itemsUi.timer);
    applyFilters({ force: true });
    if (focus && input) input.focus();
  }

  function pickRandomItem() {
    const idx = RES.index.data;
    if (!idx || !idx.list.length) { toast('物品索引尚未加载，无法随机', 'err'); return; }
    const it = idx.list[Math.floor(Math.random() * idx.list.length)];
    window.location.hash = hashForItem(it.id);
  }

  /* ---------- 关于页统计 ---------- */
  function fillAbout() {
    const r = RES.stats;
    const data = r.data;
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    const box = $('#about-stats');
    const note = $('#about-stats-note');
    const btn = $('#about-retry');
    if (!data) {
      set('#about-pack', '—'); set('#about-built', '—');
      if (box) box.replaceChildren(h('p', { class: 'inline-empty' }, r.status === 'error' ? '数据统计暂时读不到，稍后可以点「重新读取统计」再试。' : '正在读取数据统计…'));
      if (note) {
        note.hidden = r.status !== 'error';
        if (r.status === 'error') note.replaceChildren(h('span', null, '数据统计暂时读不到。' + playerError(r.error)), techDetails(r.error));
        else note.replaceChildren();
      }
      if (btn) btn.hidden = r.status !== 'error';
      return;
    }
    set('#about-pack', data.pack || '—');
    set('#about-built', data.builtAt || '—');
    set('#about-version', data.pack ? '' : '');
    const c = data.counts || {};
    const defs = [['items', '物品'], ['recipes', '配方'], ['lootTables', '掉落表'], ['quests', '任务'], ['chapters', '章节'], ['groups', '分组'], ['tags', '标签'], ['icons', '图标']];
    if (box) box.replaceChildren(...defs.filter(([k]) => c[k] != null).map(([k, label]) => h('div', { class: 'as-card' }, h('span', { class: 'as-label' }, label), h('span', { class: 'as-value' }, fmtNum(c[k])))));
    if (note) { note.hidden = true; note.replaceChildren(); }
    if (btn) btn.hidden = true;
  }

  /* ======================================================================
   * 3b. 物品详情（hash 路由 #/item/<id>）
   * ====================================================================== */
  const nsCache = new Map();
  function loadNs(ns) {
    if (nsCache.has(ns)) return nsCache.get(ns);
    const p = fetchJSON('items/' + encodeURIComponent(ns) + '.json')
      .then((data) => ({ data }))
      .catch((e) => { nsCache.delete(ns); throw e; });
    nsCache.set(ns, p);
    return p;
  }

  const LOOT_KIND_LABELS = {
    block: '方块掉落', entity: '实体掉落', chest: '箱子战利品', gameplay: '玩法奖励',
    archaeology: '考古', selectors: '条件选择', box: '礼盒', lootbox: '战利品箱',
    bags: '战利品袋', inject: '追加注入', additions: '追加内容', with: '组合掉落',
    zombie_dungeon: '地牢掉落', magic_items: '魔法物品', artifact: '遗物', gift: '礼物',
    boss: '首领掉落', fishing: '钓鱼', trade: '交易', crop: '作物', ore: '矿物', other: '其他来源',
    // 以下是本整合包数据里出现、但不是通用英文 kind 的补充映射（未列出的 kind 一律显示「其他来源」）
    crab_digging: '螃蟹挖掘', undead_army: '亡灵军团', small_nether_dungeon: '小型下界地牢',
    mob_groups: '生物群组', entity_equipment: '实体装备', entity_group: '实体组',
    relics: '遗物掉落', minecraft: '原版掉落', skeleton_dungeon: '骷髅地牢', spider_dungeon: '蜘蛛地牢',
    leviathan_archaeology_common: '利维坦考古（普通）', leviathan_archaeology_rare: '利维坦考古（稀有）',
    rosalyne: '罗莎琳', dame_fortuna: '命运女神', swampjaw: '沼泽巨口',
    reward_loot_table: '奖励掉落表', secondloot: '第二掉落表', thirdloot: '第三掉落表', fourthloot: '第四掉落表',
    small_dungeon: '小型地牢', advancements: '进度奖励', advancement: '进度奖励',
    stripping: '去皮掉落', items: '物品奖励', end_city_treasure: '末地城宝藏', abandoned_mineshaft: '废弃矿井',
    bellringer: '摇铃者', grant_book_on_first_join: '首次进服赠书', rewards: '奖励', gnaws_coin: '啃币',
    ring_gen: '戒指生成', ring_gen_all_schools: '戒指生成（全流派）', ring_gen_break_me: '戒指生成（破戒）',
    scroll_gen: '卷轴生成', scroll_gen_fire: '卷轴生成（火焰）', scroll_gen_magic_missile: '卷轴生成（魔法飞弹）',
    champion_loot: '冠军战利品', book: '书籍', give_smart_slab: '智能半砖', starting_inventory: '初始物品',
    reimu_reward: '博丽奖励', udumbara_chest_loot: '优昙华宝箱掉落',
    // 通用兜底（其它整合包/后续数据可能出现的同义 kind）
    mob_drop: '生物掉落', mob_loot: '生物掉落', block_drop: '方块掉落', entity_drop: '实体掉落', boss_drop: '首领掉落',
    chest_loot: '箱子战利品', structure: '结构宝箱', structure_loot: '结构宝箱', fishing_loot: '钓鱼',
    trading: '交易', bartering: '以物易物', gift_loot: '礼物', loot: '战利品', loot_table: '战利品表',
    raid: '袭击奖励', trial: '试炼奖励', achievement: '成就奖励', trigger: '触发奖励', command: '指令奖励'
  };
  /** kind → 中文徽标文字。未知 kind 不裸露显示，兜底为「其他来源」；原始 kind 只进 title / data-kind。 */
  function lootKindLabel(kind) {
    if (!kind) return '其他来源';
    if (LOOT_KIND_LABELS[kind]) return LOOT_KIND_LABELS[kind];
    const bare = String(kind).replace(/^[a-z0-9_]+:/i, '').toLowerCase();
    if (LOOT_KIND_LABELS[bare]) return LOOT_KIND_LABELS[bare];
    return '其他来源';
  }
  const TASK_TYPE_LABELS = {
    dimension: '到达维度', observation: '观察目标', checkmark: '确认事项', advancement: '进度达成',
    'pmmo:skill': '技能等级', item: '物品目标'
  };
  const REWARD_TYPE_LABELS = {
    random: '随机奖励', command: '指令奖励', xp: '经验奖励', choice: '可选奖励',
    'pmmo:levelreward': '技能等级奖励', 'pmmo:xpreward': '技能经验奖励'
  };

  function normalizeLoot(l) {
    if (Array.isArray(l)) return { kind: String(l[0] || ''), sourceId: String(l[1] || ''), sourceName: String(l[2] || ''), tableId: String(l[3] || '') };
    if (l && typeof l === 'object') return { kind: String(l.kind || l.type || ''), sourceId: String(l.sourceId || l.id || ''), sourceName: String(l.sourceName || l.name || ''), tableId: String(l.tableId || l.table || '') };
    return { kind: '', sourceId: '', sourceName: String(l || ''), tableId: '' };
  }
  function normAlts(a) {
    if (a == null) return [];
    if (typeof a === 'string') return [a];
    if (Array.isArray(a)) return a.map((x) => typeof x === 'string' ? x : (x && typeof x === 'object' ? String(x.item || x.id || x.tag || '') : '')).filter(Boolean);
    if (typeof a === 'object') return [String(a.item || a.id || a.tag || '')].filter(Boolean);
    return [];
  }
  function normalizeOuts(o) {
    if (!Array.isArray(o)) return [];
    return o.map((x) => {
      if (Array.isArray(x)) return { id: String(x[0] == null ? '' : x[0]), count: x[1] == null ? null : Number(x[1]) };
      if (x && typeof x === 'object') return { id: String(x.id || x.item || ''), count: x.count == null ? null : Number(x.count) };
      return { id: String(x || ''), count: null };
    }).filter((x) => x.id);
  }
  function normalizeIngs(i) {
    if (!Array.isArray(i)) return [];
    return i.map((x) => {
      if (Array.isArray(x)) return { alts: normAlts(x[0]), count: x[1] == null ? null : Number(x[1]) };
      if (x && typeof x === 'object') return { alts: normAlts(x.alts || x.items || x.id || x.item || x.tag), count: x.count == null ? null : Number(x.count) };
      return { alts: normAlts(x), count: null };
    }).filter((x) => x.alts.length);
  }

  /* ---------- 标签原料：把「任意 #forge:ingots/iron」翻译成成员物品 ---------- */
  const hasCJK = (s) => /[\u3400-\u9fff]/.test(String(s == null ? '' : s));
  /** '#forge:ingots/iron' / 'forge:ingots/iron' → tags.json 的 key（不带 #）。 */
  function tagKey(t) { return String(t == null ? '' : t).replace(/^#+/, '').trim(); }

  /** 一个标签的成员物品：按 tags.json 的顺序，只保留索引里存在的物品，去重。 */
  function tagMemberItems(tag) {
    const map = RES.tags.data;
    if (!map || typeof map.get !== 'function') return [];
    const raw = map.get(tagKey(tag));
    if (!raw || !raw.length) return [];
    const idx = RES.index.data;
    const seen = new Set();
    const items = [];
    for (const id of raw) {
      if (seen.has(id)) continue;
      seen.add(id);
      const it = idx ? idx.byId.get(id) : null;
      if (it) items.push(it);
    }
    return items;
  }
  const tagNamesTitle = (items) => items.map((x) => x.name).join('、');

  /* ---------- 可见名称：主视图只说中文；raw id / 英文名一律不进主视图 ---------- */
  // 仅放行全大写缩写/型号（TNT、AE2…）；其余非中文名视为未译，显示「未命名物品」而不是英文或 raw id。
  const LATIN_KEEP = /^[A-Z0-9][A-Z0-9 .+&_\-/]*$/;
  const fmtPer = (n) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(1));

  /** 可见物品名的唯一出口（index 有中文名→原样；全大写型号→原样；缺索引→未收录；未译→未命名物品）。 */
  const normItemId = (id) => (typeof id === 'string' && id && !id.includes(':') && !id.startsWith('#') ? 'minecraft:' + id : id); // v12: 裸 id（如 book）按原版补命名空间
  function itemDisplayName(id) {
    id = normItemId(id);
    const it = RES.index.data ? RES.index.data.byId.get(id) : null;
    if (!it) return '未收录物品';
    const nm = String(it.name == null ? '' : it.name).trim();
    if (hasCJK(nm)) return nm;
    if (LATIN_KEEP.test(nm)) return nm;
    return '未命名物品';
  }
  /** 给物品对象（卡片、最近查看、标题）取可展示的名字；规则同 itemDisplayName。 */
  function visibleItemName(it) {
    if (!it || typeof it !== 'object') return '未命名物品';
    let nm = String(it.name == null ? '' : it.name).trim();
    if (!nm && it.id) {
      const found = RES.index.data ? RES.index.data.byId.get(it.id) : null;
      if (found) nm = String(found.name == null ? '' : found.name).trim();
    }
    if (hasCJK(nm)) return nm;
    if (LATIN_KEEP.test(nm)) return nm;
    if (it.id && RES.index.data && !RES.index.data.byId.has(it.id)) return '未收录物品';
    return '未命名物品';
  }
  /** 标签中文名（来自 tag_names.json，值不带「任意」）；无数据时返回空串。 */
  function tagLabel(tag) {
    const m = RES.tagNames && RES.tagNames.data;
    if (!m || typeof m.get !== 'function') return '';
    return String(m.get(tagKey(tag)) || '').trim();
  }
  /** 主视图里标签的完整称呼（v14）：有中文名显示「任意 铁锭」；无中文名直接显示原标签 id「#forge:ingots/iron」，
   *  不再用首成员名冒充标签名（成员仍可在浮层里看）。标签中文名覆盖低（464/1358），原 id 便于对照游戏内 JEI。 */
  function tagShort(tag) {
    const lab = tagLabel(tag);
    if (lab) return '任意 ' + lab;
    return '#' + tagKey(tag);
  }
  function altDisplayName(alt) { return String(alt).startsWith('#') ? tagShort(alt) : itemDisplayName(alt); }
  function altNames(alts) { return alts.map(altDisplayName).filter((v, i, a) => v && a.indexOf(v) === i); }
  /** 句子里提到一份原料：「任意 铁锭 ×4」「任意一种（黄金护手 / 黄金吊坠）×1」。 */
  function ingText(ing) {
    const names = altNames(ing.alts);
    const core = names.length <= 1 ? (names[0] || '未记录材料') : '任意一种（' + names.join(' / ') + '）';
    return core + (ing.count != null ? ' ×' + ing.count : '');
  }
  function outDisplayName(id) { return String(id).startsWith('#') ? tagShort(id) : itemDisplayName(id); }

  /** 单个原料的完整说明（用于 title 提示）：纯中文，不带 raw id/tag。 */
  function altTitle(alt) {
    if (String(alt).startsWith('#')) {
      const items = tagMemberItems(alt), lab = tagLabel(alt);
      // v14：无中文名时名称即原标签 id；成员数仍在后面注明
      const name = lab ? '任意 ' + lab : '任意 ' + tagShort(alt) + '（标签中文名数据未收录）';
      return name + (items.length ? ' · 点击查看全部 ' + items.length + ' 种可用物品' : '（成员数据暂无）');
    }
    return itemDisplayName(alt);
  }

  /* 单个复用的标签成员浮层：可点击、可 Tab、Esc 关闭并还原焦点。 */
  const tagPop = { trigger: null, open: false, scrollX: 0, scrollY: 0 };
  const TAG_POP_FOCUSABLE = 'a[href], button:not([disabled])';

  function openTagPopover(trigger, tag) {
    const pop = $('#tag-popover');
    if (!pop) return;
    const items = tagMemberItems(tag);
    if (!items.length) return;
    if (tagPop.open) closeTagPopover(false);
    const title = $('#tag-pop-title');
    const sub = $('#tag-pop-sub');
    const list = $('#tag-pop-list');
    if (title) title.textContent = tagShort(tag);
    if (sub) sub.textContent = '任意以下 ' + items.length + ' 种物品均可 · 点击物品可查看详情';
    if (list) list.replaceChildren(...items.map((it) => {
      const name = itemDisplayName(it.id);
      return h('li', { class: 'tag-pop-row' },
        h('a', { class: 'tag-pop-item', href: hashForItem(it.id), title: '查看物品：' + name },
          iconEl(it, 26), h('span', { class: 'tag-pop-name' }, name)));
    }));
    pop.style.left = '0px';
    pop.style.top = '0px';
    pop.hidden = false;
    tagPop.trigger = trigger;
    tagPop.open = true;
    tagPop.scrollX = window.scrollX;
    tagPop.scrollY = window.scrollY;
    trigger.setAttribute('aria-expanded', 'true');
    // 贴在触发按钮下方；空间不够翻到上方；水平不超出视口。
    const r = trigger.getBoundingClientRect();
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const left = Math.min(Math.max(10, r.left), Math.max(10, vw - pw - 10));
    let top = r.bottom + 8;
    if (top + ph > vh - 10) top = r.top - ph - 8;
    if (top < 10) top = Math.max(10, vh - ph - 10);
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    // 若触发按钮此前触发了平滑滚动（focus/scrollIntoView），打开时立即把它钉在当前
    // 滚动位置，避免仍在进行的动画在浮层打开后继续发 scroll 事件把它关掉。
    try { window.scrollTo({ top: window.scrollY, left: window.scrollX, behavior: 'instant' }); }
    catch (e) { try { window.scrollTo(window.scrollX, window.scrollY); } catch (e2) { /* 忽略 */ } }
    // 布局落定后再记一次真实滚动位置，让宽限期后的比较以当前视口为基准。
    tagPop.scrollX = window.scrollX;
    tagPop.scrollY = window.scrollY;
    // 记录打开时刻：只忽略打开之前就已产生的排队 scroll 事件（聚焦滚入视口），
    // 用户打开后的真实滚动仍应立即关闭浮层。
    tagPop.openedAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const closeBtn = $('#tag-pop-close');
    if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ } }
  }

  function closeTagPopover(restoreFocus) {
    const pop = $('#tag-popover');
    const trigger = tagPop.trigger;
    tagPop.trigger = null;
    tagPop.open = false;
    if (pop && !pop.hidden) pop.hidden = true;
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus && document.body.contains(trigger)) { try { trigger.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ } }
    }
  }

  /** 标签原料的可视节点：有成员 → 首成员图标 +「任意 铁锭」按钮；否则 → 中文兜底。 */
  function tagIngNode(alt) {
    const items = tagMemberItems(alt);
    const key = tagKey(alt);
    const lab = tagLabel(alt);
    if (items.length) {
      const first = items[0];
      const more = items.length > 1 ? ' 等 ' + items.length + ' 种' : '';
      return h('button', { type: 'button', class: 'ing-tag ing-tag-btn', 'data-tag-pop': key, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: altTitle(alt) },
        iconEl(first, 20),
        h('span', { class: 'ing-any' }, '任意'),
        // v14：中文名优先；无中文名显示原标签 id（成员数附后，点开仍可看全部成员）
        h('span', { class: 'ing-tag-text' + (lab ? '' : ' is-tag-id') }, lab ? ' ' + lab : ' #' + key + more),
        h('span', { class: 'ing-tag-more', 'aria-hidden': 'true' }, svgIcon('chevron')));
    }
    const loading = RES.tags.status === 'loading' || RES.tags.status === 'idle';
    const txt = lab ? '任意 ' + lab : '任意 #' + key;
    return h('span', { class: 'ing-tag is-empty', title: txt + (loading ? ' · 成员数据加载中…' : ' · 成员数据未收录') },
      svgIcon('tag'),
      h('span', { class: 'ing-tag-text' + (lab ? '' : ' is-tag-id') }, txt + (loading ? '（成员加载中…）' : '（成员数据未收录）')));
  }

  function altNodes(alts, opts) {
    // plain：有序配方的图例里多个备选用「 / 」分隔（逐行摆法已经写明「任意一种（…）」）；
    // 无序配方仍用「或」连接，读起来更像一句材料说明。
    const plain = !!(opts && opts.plain);
    const nodes = [];
    alts.forEach((alt, i) => {
      if (i > 0) nodes.push(plain ? h('span', { class: 'ing-sep', 'aria-hidden': 'true' }, ' / ') : h('span', { class: 'ing-or' }, '或'));
      if (String(alt).startsWith('#')) {
        nodes.push(tagIngNode(alt));
      } else {
        alt = normItemId(alt);
        const it = RES.index.data ? RES.index.data.byId.get(alt) : null;
        const nm = itemDisplayName(alt);
        if (it) nodes.push(h('a', { class: 'ing-link', href: hashForItem(alt), title: nm }, iconEl(it, 20), h('span', { class: 'ing-name' }, nm)));
        else nodes.push(h('span', { class: 'ing-link is-unknown', title: '物品索引里没有这个 ID' }, '未收录物品'));
      }
    });
    if (!nodes.length) nodes.push(h('span', { class: 'ing-or' }, '未知原料'));
    return nodes;
  }

  function legendRow(ing, chars, meta) {
    const chText = Array.isArray(chars) ? chars.join(' ') : (chars || '');
    const note = meta && meta.cells > 0 && meta.per != null
      ? meta.cells + ' 格 · 每格 ' + fmtPer(meta.per) + ' 个' : '';
    return h('li', { class: 'ing-item' },
      chText ? h('span', { class: 'ing-char', title: '摆放图中的符号' }, chText) : null,
      h('span', { class: 'ing-alts' }, altNodes(ing.alts, chText ? { plain: true } : null)),
      ing.count != null ? h('span', { class: 'ing-amt' }, '×' + ing.count) : null,
      note ? h('span', { class: 'ing-note' }, note) : null);
  }

  function outChip(id, count) {
    if (typeof id === 'string' && id.startsWith('#')) {
      const kids = [h('span', { class: 'out-name' }, tagShort(id))];
      if (count != null) kids.push(h('span', { class: 'out-count' }, '×' + count));
      return h('span', { class: 'out-chip is-tag', title: altTitle(id) }, kids);
    }
    const it = RES.index.data ? RES.index.data.byId.get(id) : null;
    const name = itemDisplayName(id);
    const kids = [iconEl(it || { id, name, ns: nsOf(id), icon: '' }, 24), h('span', { class: 'out-name' }, name)];
    if (count != null) kids.push(h('span', { class: 'out-count' }, '×' + count));
    if (it) return h('a', { class: 'out-chip', href: hashForItem(id), title: '查看物品：' + name }, kids);
    return h('span', { class: 'out-chip is-unknown', title: '物品索引里没有这个 ID' }, kids);
  }

  /** v11：材料统计一行（种数按原料条目计；用量缺失时明说，不编造）。 */
  function recipeStatsNode(ings) {
    if (!ings.length) return null;
    let total = 0, known = true;
    for (const ing of ings) { if (ing.count == null) known = false; else total += ing.count; }
    const txt = '共 ' + ings.length + ' 种材料' + (known ? ' · 总用量 ×' + total : ' · 已记录用量 ×' + total + '（部分未记录）');
    return h('p', { class: 'recipe-stats' }, txt);
  }
  /** v11：产物大格（图标+名称+×数量，可点跳转）；标签/未收录产物为静态格。 */
  function craftOutputNode(o) {
    if (!o.length) return h('div', { class: 'craft-outputs' }, h('span', { class: 'craft-output is-unknown' }, '无产出记录'));
    return h('div', { class: 'craft-outputs' }, o.map((x) => {
      if (typeof x.id === 'string' && x.id.startsWith('#')) {
        return h('span', { class: 'craft-output is-tag', title: altTitle(x.id) },
          h('span', { class: 'craft-output-name' }, tagShort(x.id)),
          x.count != null ? h('span', { class: 'craft-output-count' }, '×' + x.count) : null);
      }
      const it = RES.index.data ? RES.index.data.byId.get(x.id) : null;
      const name = itemDisplayName(x.id);
      const kids = [iconEl(it || { id: x.id, name, ns: nsOf(x.id), icon: '' }, 44),
        h('span', { class: 'craft-output-name' }, name),
        x.count != null ? h('span', { class: 'craft-output-count' }, '×' + x.count) : null];
      if (it) return h('a', { class: 'craft-output', href: hashForItem(x.id), title: '查看物品：' + name }, kids);
      return h('span', { class: 'craft-output is-unknown', title: '物品索引里没有这个 ID' }, kids);
    }));
  }
  const flowArrow = () => h('span', { class: 'flow-arrow', 'aria-hidden': 'true', title: '输入 → 输出' }, '≫');

  function shapedInfo(r) {
    const g = r.g, k = r.k;
    if (!Array.isArray(g) || !g.length || !k || typeof k !== 'object' || Array.isArray(k)) return null;
    const rows = g.map((row) => Array.from(String(row == null ? '' : row)));
    const hgt = rows.length;
    const wid = Math.max(...rows.map((row) => row.length), 0);
    if (!wid || wid > 9 || hgt > 9) return null;
    return { rows, hgt, wid, k };
  }

  /** 在 shapedInfo 之上检查：图案里每个非空符号是否都有 k[ch]（且至少 1 个备选）。 */
  function shapedPlan(r) {
    const info = shapedInfo(r);
    if (!info) return { info: null, missing: [], complete: false };
    const missing = new Set();
    for (const row of info.rows) for (const ch of row) {
      if (ch === ' ' || ch === '\u3000') continue;
      if (!normAlts(info.k[ch]).length) missing.add(ch);
    }
    return { info, missing: Array.from(missing), complete: missing.size === 0 };
  }

  /** 数量按 i.alts 分组合计：key=JSON.stringify(alts)；per=总数/出现格数（当前数据恒 1）。 */
  function shapeCounts(shaped, ings) {
    const { rows, k } = shaped;
    const symbols = Object.keys(k);
    const occ = new Map();
    for (const row of rows) for (const ch of row) {
      if (ch !== ' ' && ch !== '\u3000' && k[ch]) occ.set(ch, (occ.get(ch) || 0) + 1);
    }
    const groups = new Map();
    for (const ch of symbols) {
      const alts = normAlts(k[ch]);
      if (!alts.length) continue;
      const key = JSON.stringify(alts);
      if (!groups.has(key)) groups.set(key, { alts, total: null, totalKnown: false, cellCount: 0, symbols: [] });
      const g = groups.get(key);
      g.symbols.push(ch);
      g.cellCount += occ.get(ch) || 0;
    }
    for (const ing of ings) {
      const key = JSON.stringify(ing.alts);
      if (!groups.has(key)) groups.set(key, { alts: ing.alts, total: null, totalKnown: false, cellCount: 0, symbols: [] });
      const g = groups.get(key);
      if (ing.count != null) { g.total = (g.total == null ? 0 : g.total) + ing.count; g.totalKnown = true; }
    }
    for (const g of groups.values()) g.per = (g.totalKnown && g.cellCount > 0) ? g.total / g.cellCount : null;
    return { groups, occ, symbols };
  }

  const KIND_BY_TYPE = {
    'minecraft:crafting_shaped': 'shaped', 'ct:shaped': 'shaped',
    'minecraft:crafting_shapeless': 'shapeless', 'ct:shapeless': 'shapeless',
    'minecraft:smelting': 'smelting', 'minecraft:blasting': 'blasting',
    'minecraft:smoking': 'smoking', 'minecraft:campfire_cooking': 'campfire',
    'minecraft:stonecutting': 'stonecutting', 'minecraft:smithing_transform': 'smithing'
  };

  function outputText(outs) {
    return outs.map((x) => outDisplayName(x.id) + (x.count != null ? ' ×' + x.count : '')).join('、');
  }
  function tail(verb, outs) {
    const t = outputText(outs);
    return t ? '，' + verb + ' ' + t : '';
  }
  /** 说明里的「在哪做」——按 t 优先，避免 fallback 文案（如「熔炉烧炼」）被当成站名。 */
  function stationOf(r) {
    const byT = {
      'minecraft:crafting_shaped': '工作台', 'ct:shaped': '工作台',
      'minecraft:crafting_shapeless': '工作台', 'ct:shapeless': '工作台',
      'minecraft:smelting': '熔炉', 'minecraft:blasting': '高炉', 'minecraft:smoking': '烟熏炉',
      'minecraft:campfire_cooking': '营火', 'minecraft:stonecutting': '切石机',
      'minecraft:smithing_transform': '锻造台', 'minecraft:smithing_trim': '锻造台'
    };
    if (byT[r.t]) return byT[r.t];
    const base = recipeTypeLabel(r).replace(/[（(].*$/, '')
      .replace(/(合成配方|合成|配方|制作|加工|烧炼|烹饪|切割|升级|纹饰)$/g, '').trim();
    if (!base || base === '其他' || /脚本|自定义|未知/.test(base)) return '';
    return base;
  }

  /** 一句人话讲清怎么做（纯文本，不拼 HTML）；没有把握的细节（站名/材料）不编造。 */
  function buildRecipeLead(r, m) {
    const { ings, outs, station, kind } = m;
    const st = station || '';
    const ins = ings.map(ingText).join('、');
    switch (kind) {
      case 'shaped': return '打开' + (st || '工作台') + '，按下面 ' + m.hgt + ' 行 × ' + m.wid + ' 列的图案摆好材料' + tail('就能做出', outs) + '。';
      case 'shapeless': return '打开' + (st || '工作台') + '，把下面这些材料放进去就行——不用看位置，也不分先后' + tail('就能做出', outs) + '。';
      case 'smelting': return '把 ' + ins + ' 放进' + (st || '熔炉') + '，加上燃料烧炼' + tail('就能得到', outs) + '。';
      case 'blasting': return '把 ' + ins + ' 放进' + (st || '高炉') + '，加上燃料烧炼' + tail('就能得到', outs) + '。';
      case 'smoking': return '把 ' + ins + ' 放进' + (st || '烟熏炉') + '，加上燃料熏制' + tail('就能得到', outs) + '。';
      case 'campfire': return '把 ' + ins + ' 放在点燃的' + (st || '营火') + '上烤' + tail('就能得到', outs) + '。';
      case 'stonecutting': return '把 ' + ins + ' 放进' + (st || '切石机') + '，选好要切的款式' + tail('就能切出', outs) + '（切石机不耗燃料）。';
      case 'smithing': {
        if (ings.length === 3) return '在' + (st || '锻造台') + '里放入三样材料：锻造模板「' + ingText(ings[0]) + '」、要升级的装备「' + ingText(ings[1]) + '」、添加材料「' + ingText(ings[2]) + '」' + tail('就能做出', outs) + '。';
        return '在' + (st || '锻造台') + '里放入 ' + ins + tail('就能做出', outs) + '。';
      }
      default:
        if (st) return '在「' + st + '」里用下面的材料制作' + tail('就能做出', outs) + '。';
        return '按下面记录的材料制作' + tail('就能做出', outs) + '。';
    }
  }

  /** 逐行 / title 用：多备选写成「任意一种（A / B / C）」；单个 tag 写「任意 铁锭」。 */
  function cellPhrase(alts) {
    const names = altNames(alts);
    if (!names.length) return '未记录材料';
    return names.length === 1 ? names[0] : '任意一种（' + names.join(' / ') + '）';
  }

  /** 逐行摆法（从左到右）；rows 按 wid 补空格；每格 ×per（当前恒 1）。 */
  function craftRowNodes(rows, wid, k, perByKey) {
    return h('ol', { class: 'craft-row-list' },
      rows.map((row, y) => h('li', { class: 'craft-row' },
        h('span', { class: 'craft-row-key' }, '第 ' + (y + 1) + ' 行'),
        h('span', { class: 'craft-row-cells' }, Array.from({ length: wid }, (_, x) => {
          const ch = row[x];
          if (ch === undefined || ch === ' ' || ch === '\u3000') return h('span', { class: 'craft-row-item is-blank' }, '空');
          const alts = normAlts(k[ch]);
          const per = perByKey.get(JSON.stringify(alts));
          const px = per != null ? '×' + fmtPer(per) : '';
          return h('span', { class: 'craft-row-item' },
            h('span', { class: 'craft-row-name' }, cellPhrase(alts)),
            px ? h('span', { class: 'craft-row-x' }, px) : null);
        })))));
  }

  function unknownRecipeCard(uid) {
    return h('article', { class: 'recipe-card', dataset: { recipeUid: uid, recipeKind: 'unknown' } },
      h('header', { class: 'recipe-head' }, h('span', { class: 'recipe-badge' }, '未知配方')),
      h('div', { class: 'recipe-body' },
        h('p', { class: 'inline-empty' }, '配方数据（recipes.json）中找不到这个配方，可能已随版本移除，或是脚本动态生成的配方。'),
        recipeRawDetails(uid, null)));
  }

  /**
   * 配方种类的通用中文兜底：数据里的 s 有中文时优先用 s；
   * 没有时查下面的对照表（覆盖原版常见类型），再不行显示「其他配方」。
   * raw r.t 只用于 title / data 属性，不再作为可见 chip。
   */
  const RECIPE_TYPE_FALLBACK = {
    'minecraft:crafting_shaped': '工作台合成（有序）', crafting_shaped: '工作台合成（有序）',
    'minecraft:crafting_shapeless': '工作台合成（无序）', crafting_shapeless: '工作台合成（无序）',
    'minecraft:smelting': '熔炉烧炼', smelting: '熔炉烧炼',
    'minecraft:blasting': '高炉烧炼', 'minecraft:smoking': '烟熏炉烹饪',
    'minecraft:campfire_cooking': '营火烹饪', campfire_cooking: '营火烹饪',
    'minecraft:stonecutting': '切石机切割',
    'minecraft:smithing_transform': '锻造台升级', 'minecraft:smithing_trim': '锻造台纹饰',
    'minecraft:crafting_special_repairitem': '工作台修复', 'minecraft:crafting_special_firework_rocket': '烟火合成',
    'minecraft:crafting_special_firework_star': '烟火之星合成', 'minecraft:crafting_special_armordye': '皮革染色',
    'minecraft:crafting_special_bannerduplicate': '旗帜复制', 'minecraft:crafting_special_banneraddpattern': '旗帜加纹',
    'minecraft:crafting_special_bookcloning': '成书复制', 'minecraft:crafting_special_mapcloning': '地图复制',
    'minecraft:crafting_special_mapextending': '地图扩展', 'minecraft:crafting_special_shielddecoration': '盾牌装饰',
    'minecraft:crafting_special_suspiciousstew': '迷之炖菜合成', 'minecraft:crafting_special_tippedarrow': '药箭合成',
    'minecraft:crafting_special_dye': '染色'
  };
  function recipeTypeLabel(r) {
    const s = String(r && r.s != null ? r.s : '').trim();
    if (s && hasCJK(s)) return s;
    const t = String(r && r.t != null ? r.t : '').trim();
    if (t && RECIPE_TYPE_FALLBACK[t]) return RECIPE_TYPE_FALLBACK[t];
    return '其他配方';
  }
  function recipeTypeRaw(r) {
    return String(r && r.t != null ? r.t : (r && r.s != null ? r.s : ''));
  }

  /** raw 数据（配方 ID / 类型 ID / raw 物品 ID / raw 标签）全部收进「查看数据 ID」折叠区，默认不显示。 */
  function recipeRawDetails(uid, r) {
    const lines = [['配方 ID', uid]];
    if (r) {
      const rawType = recipeTypeRaw(r);
      if (rawType) lines.push(['配方类型 ID', rawType]);
      if (r.src === 'ct') lines.push(['来源', 'ct（CraftTweaker 脚本）']);
      else if (r.src) lines.push(['来源', String(r.src)]);
      const o = normalizeOuts(r.o), ings = normalizeIngs(r.i);
      if (o.length) lines.push(['产出 ID', o.map((x) => x.id + (x.count != null ? ' ×' + x.count : '')).join('；')]);
      if (ings.length) lines.push(['原料 ID', ings.map((x) => x.alts.join(' | ') + (x.count != null ? ' ×' + x.count : '')).join('；')]);
      const k = r.k && typeof r.k === 'object' && !Array.isArray(r.k) ? r.k : null;
      if (k) lines.push(['图例 ID', Object.keys(k).map((ch) => ch + ' = ' + normAlts(k[ch]).join(' | ')).join('；')]);
      const tags = new Set();
      for (const x of ings) for (const a of x.alts) if (a.startsWith('#')) tags.add(a);
      for (const x of o) if (x.id.startsWith('#')) tags.add(x.id);
      if (tags.size) lines.push(['标签 ID', Array.from(tags).map((t) => t + (tagLabel(t) ? '=' + tagLabel(t) : '')).join('；')]);
    }
    return h('details', { class: 'recipe-raw' },
      h('summary', { class: 'recipe-raw-toggle' }, svgIcon('chevron'), h('span', null, '查看数据 ID')),
      h('div', { class: 'recipe-raw-body' }, lines.map(([kk, vv]) => h('div', { class: 'recipe-raw-line' },
        h('span', { class: 'recipe-raw-k' }, kk), h('code', { class: 'recipe-raw-v' }, vv)))));
  }

  /* v14：未纳入仪式厅的 9 类机制（rituals.json excluded，共 160 条）的机制说明。
     reason 原文照录自 rituals.json excluded[].reason；站名中文照录自 recipes.json 的 s。
     数据里只有这一句说明，结构/能量/耗时等详细操作说明未收录——卡片上明示，不编造。 */
  const EXCLUDED_MECHANISMS = {
    'malum:spirit_focusing': { name: '灵魂凝聚（精魂坩埚）', reason: 'Spirit Crucible 多方块聚焦，是独立的精魂坩埚类，不是 Spirit Altar 的摆放。' },
    'goety:cursed_infuser_recipes': { name: '诅咒注入器', reason: '单方块 infuser（名字是 infuser 不是 infusion）、需下方刷怪笼；没有多材料基座摆放，不进 G1 主类型。' },
    'eidolon:crucible': { name: '炼金坩埚', reason: '单方块坩埚炼制（水/热源/顺序），非 ritual_brazier 系列。' },
    'malum:runeworking': { name: '符文雕刻', reason: '单个符文工作台配方，没有多槽摆放。' },
    'malum:favor_of_the_void': { name: '虚空恩赐', reason: 'Weeping Well 世界结构/丢物转化，是独立机制。' },
    'goety:brazier': { name: '火盆仪式', reason: '语义相关候选（Necrotic Brazier），非 ritual/altar/infusion 类型名；已初读但未纳入 G1 数据，留待 G3。' },
    'forcecraft:transmutation': { name: '转化', reason: '仅 forge 条件配方且本包无 forcecraft jar；不能核验（unknown）。' },
    'evilcraft:blood_infuser': { name: '鲜血灌注器', reason: '名字是 infuser 不是 infusion；本包无 evilcraft jar，仅条件配方，不能核验。' }
  };
  function excludedMechanismNode(r) {
    const m = r && EXCLUDED_MECHANISMS[r.t];
    if (!m) return null;
    return h('div', { class: 'mechanism-note', role: 'note' },
      h('p', { class: 'mechanism-note-title' }, '机制说明 · ', m.name, '（未纳入仪式厅 3D）'),
      h('p', { class: 'mechanism-note-text' }, m.reason),
      h('p', { class: 'mechanism-note-missing' }, '详细操作说明（结构搭法 / 能量 / 耗时）数据缺失，图鉴未收录；下方只列已记录的材料与产物，请以游戏内 JEI 为准。'));
  }

  /** 渲染单张配方卡：先给一句人话（做法），shaped 再画 g/k 网格 + 图例 + 逐行摆法；raw 数据折叠。 */
  function recipeCard(uid, r) {
    if (!r || typeof r !== 'object') return unknownRecipeCard(uid);
    const o = normalizeOuts(r.o);
    const ings = normalizeIngs(r.i);
    const plan = shapedPlan(r);
    const shaped = plan.complete ? plan.info : null;
    const isShapedType = r.t === 'minecraft:crafting_shaped' || r.t === 'ct:shaped';
    const incomplete = plan.info ? !plan.complete : isShapedType;
    const kind = incomplete ? 'shaped-incomplete' : (KIND_BY_TYPE[r.t] || (shaped ? 'shaped' : 'generic'));
    const typeLabel = recipeTypeLabel(r);
    const station = stationOf(r);
    const rawType = recipeTypeRaw(r);
    const body = [];

    // 1) 产出：shaped / 有材料的非 shaped 由下面的「输入 ≫ 输出」流程行展示，不再重复堆一行；
    //    摆法不完整 / 无材料记录时保留顶部产出行。
    const flowShowsOut = !!shaped || (kind !== 'shaped-incomplete' && ings.length > 0 && o.length > 0);
    if (!flowShowsOut) {
      body.push(h('div', { class: 'recipe-out', title: '这份配方的产出' },
        h('span', { class: 'recipe-label' }, '产出'),
        o.length ? h('div', { class: 'recipe-outs' }, o.map((x) => outChip(x.id, x.count)))
                 : h('span', { class: 'related-empty' }, '无产出记录')));
    }

    // 2) 做法
    if (kind === 'shaped-incomplete') {
      const miss = plan.missing || [];
      body.push(h('div', { class: 'recipe-how' }, h('div', { class: 'recipe-in' },
        h('span', { class: 'recipe-label' }, '所需材料（摆法记录不完整）'),
        h('p', { class: 'recipe-warn', role: 'note' },
          '这个配方的摆放图记录不完整' + (miss.length ? '：图案里的符号' + miss.map((c) => '「' + c + '」').join('、') + '没有记录对应材料' : '') +
          '。下面只列出已记录的材料和数量，完整摆法请以游戏内配方书 / JEI 为准。'),
        recipeStatsNode(ings),
        ings.length ? h('ul', { class: 'ing-list' }, ings.map((ing) => legendRow(ing, '', null)))
                    : h('p', { class: 'inline-empty' }, '该配方没有记录已确认的原料。'))));
    } else if (shaped) {
      const { rows, hgt, wid, k } = shaped;
      const { groups } = shapeCounts(shaped, ings);
      const perByKey = new Map(Array.from(groups, ([key, g]) => [key, g.per]));
      const lead = buildRecipeLead(r, { ings, outs: o, shaped, hgt, wid, station, kind });
      const how = h('div', { class: 'recipe-how' });
      if (lead) how.appendChild(h('p', { class: 'recipe-lead' }, lead));
      if (hgt < 3 || wid < 3) how.appendChild(h('p', { class: 'recipe-note' }, '整块图案可以在 3×3 的工作台里上下左右挪动，只要相对位置不变、空白格不放东西就行。'));

      // 网格：格内左上角字母 + 图标；纯标签格可点开「任意 N 种」浮层；空格不显示字母。
      const cells = [];
      for (let y = 0; y < hgt; y++) {
        for (let x = 0; x < wid; x++) {
          const ch = rows[y][x];
          if (ch === undefined || ch === ' ' || ch === '\u3000') { cells.push(h('span', { class: 'craft-cell is-empty', 'aria-hidden': 'true' })); continue; }
          const alts = normAlts(k[ch]);
          const per = perByKey.get(JSON.stringify(alts));
          const phrase = cellPhrase(alts);
          const title = ch + ' · ' + phrase + (per != null ? '（每格 ' + fmtPer(per) + ' 个）' : '');
          const aria = '第 ' + (y + 1) + ' 行第 ' + (x + 1) + ' 列：' + phrase + (per != null ? '，每格 ' + fmtPer(per) + ' 个' : '');
          const firstItem = alts.find((a) => !a.startsWith('#'));
          const tagAlts = alts.filter((a) => a.startsWith('#'));
          const tagMembers = tagAlts.map((a) => ({ alt: a, items: tagMemberItems(a) })).filter((t) => t.items.length);
          let entry = firstItem && RES.index.data ? RES.index.data.byId.get(firstItem) : null;
          let onlyTagKey = '';
          if (!entry && tagMembers.length) {
            entry = tagMembers[0].items[0];
            if (!firstItem) onlyTagKey = tagKey(tagMembers[0].alt);
          }
          let inner;
          if (entry) inner = iconEl(entry, 30);
          else if (tagAlts.length) inner = h('span', { class: 'cell-tag-fallback', 'aria-hidden': 'true' }, svgIcon('tag'));
          else inner = h('span', { class: 'cell-tag-fallback', 'aria-hidden': 'true' }, '?');
          const cls = 'craft-cell' + (firstItem ? (alts.length > 1 ? ' is-multi' : '') : ' is-tag');
          const keyNode = h('span', { class: 'cell-key', 'aria-hidden': 'true' }, ch);
          let cell;
          if (firstItem && alts.length === 1) {
            cell = h('a', { class: cls, href: hashForItem(firstItem), title, 'aria-label': aria }, keyNode, inner);
          } else if (!firstItem && onlyTagKey) {
            cell = h('button', { type: 'button', class: cls + ' has-tag-pop', 'data-tag-pop': onlyTagKey, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: title + ' · 点击查看全部成员', 'aria-label': aria + '（点击查看全部成员）' },
              keyNode, inner, h('span', { class: 'cell-any', 'aria-hidden': 'true' }, '任'));
          } else {
            cell = h('span', { class: cls, title, 'aria-label': aria }, keyNode, inner);
          }
          if (per != null && per > 1) cell.appendChild(h('span', { class: 'cell-count', 'aria-hidden': 'true' }, '×' + fmtPer(per)));
          cells.push(cell);
        }
      }
      const ariaGrid = '有序合成摆放图，' + hgt + ' 行 × ' + wid + ' 列：' + rows.map((row, y) => '第 ' + (y + 1) + ' 行 ' + Array.from({ length: wid }, (_, x) => {
        const ch = row[x];
        if (ch === undefined || ch === ' ' || ch === '\u3000') return '空';
        const alts = normAlts(k[ch]);
        const per = perByKey.get(JSON.stringify(alts));
        return cellPhrase(alts) + ' ×' + (per != null ? fmtPer(per) : '1');
      }).join('、')).join('；');
      const grid = h('div', { class: 'craft-grid', style: '--cols:' + wid, role: 'group', 'aria-label': ariaGrid }, cells);

      // 图例：只认 i.alts 分组；字母（同 alts 的全部符号）+ 名称 + 总量 + 每格说明。
      let legend;
      if (ings.length) {
        legend = h('ul', { class: 'ing-list' }, ings.map((ing) => {
          const g = groups.get(JSON.stringify(ing.alts));
          return legendRow(ing, g ? g.symbols : [], g ? { cells: g.cellCount, per: g.per } : null);
        }));
      } else if (groups.size) {
        legend = h('ul', { class: 'ing-list' }, Array.from(groups.values()).map((g) => legendRow({ alts: g.alts, count: g.cellCount }, g.symbols, { cells: g.cellCount, per: g.per })));
      } else legend = h('span', { class: 'related-empty' }, '配方没有记录原料清单');
      const anyPerGt1 = Array.from(groups.values()).some((g) => g.per != null && g.per > 1);
      const legendNote = anyPerGt1
        ? '图例：格子左上角的字母表示这一格放什么；× 后面的数字是整份配方的总用量，每格放几个见右侧括号。'
        : '图例：格子左上角的字母表示这一格放什么；× 后面的数字是整份配方的总用量，每格放 1 个。';
      const statsNode = recipeStatsNode(ings.length ? ings : Array.from(groups.values()).map((g) => ({ alts: g.alts, count: g.cellCount })));
      if (statsNode) how.appendChild(statsNode);
      how.appendChild(h('div', { class: 'craft-wrap' },
        h('div', { class: 'craft-flow' }, grid, flowArrow(), craftOutputNode(o)),
        h('div', { class: 'craft-legend' },
          h('span', { class: 'recipe-label' }, '怎么摆'),
          h('p', { class: 'legend-note' }, legendNote), legend)));
      how.appendChild(h('div', { class: 'craft-rows' },
        h('span', { class: 'recipe-label' }, '逐行摆法（从左到右）'), craftRowNodes(rows, wid, k, perByKey)));
      body.push(how);
    } else {
      // 无序 / 熔炉 / 高炉 / 烟熏炉 / 营火 / 切石机 / 锻造台 / generic
      const how = h('div', { class: 'recipe-how' });
      if (ings.length) {
        how.appendChild(h('p', { class: 'recipe-lead' }, buildRecipeLead(r, { ings, outs: o, station, kind })));
        if (kind === 'campfire') how.appendChild(h('p', { class: 'recipe-note' }, '营火要先点燃，不消耗燃料。'));
        const statsNode = recipeStatsNode(ings);
        if (statsNode) how.appendChild(statsNode);
        // v11 流程行：材料 chips ≫ 产物（复用 altNodes/outChip，不再另列一份材料清单）
        how.appendChild(h('div', { class: 'recipe-flow', 'aria-label': '输入到输出：' + ings.map(ingText).join('、') + '，产出 ' + outputText(o) },
          h('div', { class: 'flow-mats' }, ings.map((ing) => h('span', { class: 'flow-mat' },
            h('span', { class: 'ing-alts' }, altNodes(ing.alts, { plain: true })),
            ing.count != null ? h('span', { class: 'ing-amt' }, '×' + ing.count) : null))),
          flowArrow(),
          h('div', { class: 'flow-outs' }, o.length ? o.map((x) => outChip(x.id, x.count)) : [h('span', { class: 'related-empty' }, '无产出记录')])));
      } else {
        how.appendChild(h('div', { class: 'recipe-in' },
          h('span', { class: 'recipe-label' }, '所需材料'),
          h('p', { class: 'inline-empty' }, '该配方没有记录原料（可能由脚本直接添加，或依赖特殊条件触发）。')));
      }
      body.push(how);
    }

    // v14：excluded 机制（精魂坩埚/诅咒注入器/炼金坩埚等 160 条）把机制说明挂到配方卡
    const mechNode = excludedMechanismNode(r);
    if (mechNode) body.push(mechNode);

    // 3) 数据 ID 折叠区（默认关闭）
    body.push(recipeRawDetails(uid, r));

    return h('article', { class: 'recipe-card', dataset: { recipeUid: uid, recipeKind: kind } },
      h('header', { class: 'recipe-head' },
        h('span', { class: 'recipe-badge', title: '配方类型：' + typeLabel, 'data-recipe-type': rawType }, typeLabel)),
      h('div', { class: 'recipe-body' }, body));
  }


  function buildLootGroups(lootRaw) {
    const items = asArray(lootRaw).map(normalizeLoot);
    if (!items.length) return null;
    const map = new Map();
    for (const l of items) { const k = l.kind || 'other'; if (!map.has(k)) map.set(k, []); map.get(k).push(l); }
    const PRIORITY = ['block', 'entity', 'chest', 'archaeology', 'gameplay', 'selectors', 'box', 'lootbox', 'bags', 'inject', 'additions', 'with'];
    const rank = (k) => { const i = PRIORITY.indexOf(k); return i >= 0 ? i : 100; };
    const kinds = Array.from(map.keys()).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    return kinds.map((kind) => {
      const rows = map.get(kind);
      const label = lootKindLabel(kind);
      const rawKind = kind || 'other';
      return h('div', { class: 'loot-group' },
        h('div', { class: 'loot-head' },
          h('span', { class: 'loot-kind', dataset: { kind: rawKind }, title: '来源类型（数据 ID：' + rawKind + '）' }, label),
          h('span', { class: 'loot-n' }, rows.length + ' 条')),
        h('ul', { class: 'loot-list' }, rows.map(lootRow)));
    });
  }

  /**
   * 单条掉落：默认只显示中文来源名（sourceName）；原始 sourceId / tableId 收进「查看数据 ID」折叠区，
   * 避免把 aether:chests/ruined_portal 之类的内部 ID 裸露给普通用户。
   */
  function lootRow(l) {
    const raw = [];
    if (l.sourceId) raw.push(['来源 ID', l.sourceId]);
    if (l.tableId && l.tableId !== l.sourceId) raw.push(['战利品表', l.tableId]);
    const main = l.sourceName || (raw.length ? '未翻译来源' : '未知来源');
    const row = h('li', { class: 'loot-row' }, h('div', { class: 'loot-main' }, main));
    if (raw.length) {
      const ids = h('div', { class: 'loot-raw-ids', hidden: true },
        raw.map(([k, v]) => h('div', { class: 'loot-raw-line' }, h('span', { class: 'loot-raw-k' }, k), h('code', { class: 'loot-raw-v' }, v))));
      row.appendChild(h('div', { class: 'loot-raw-wrap' },
        h('button', { type: 'button', class: 'loot-raw-toggle', 'data-action': 'toggle-loot-ids', 'aria-expanded': 'false', title: '显示这条来源的原始数据 ID' },
          svgIcon('chevron'), h('span', { class: 'loot-raw-toggle-text' }, '查看数据 ID')),
        ids));
    }
    return row;
  }

  function buildUsedSection(usedIn, recipes, recipesErr) {
    const sec = h('section', { class: 'panel detail-section', id: 'sec-used' });
    sec.appendChild(h('div', { class: 'sec-head' },
      h('h2', { class: 'sec-title' }, svgIcon('fire'), '用于'),
      h('span', { class: 'sec-count' }, '被 ' + fmtNum(usedIn.length) + ' 个配方当作原料')));
    const box = h('div', { id: 'used-list' });
    sec.appendChild(box);
    if (!usedIn.length) { box.appendChild(h('p', { class: 'inline-empty' }, '没有记录到以它为原料的配方。')); return sec; }
    if (!recipes) {
      box.appendChild(h('p', { class: 'inline-error' }, '配方数据暂时读不到，现在还不能显示用途。' + (recipesErr ? playerError(recipesErr) : '')));
      box.appendChild(techDetails(recipesErr) || h('span'));
      box.appendChild(h('div', { class: 'used-more-wrap' }, h('button', { type: 'button', class: 'btn btn-sm', 'data-action': 'retry-detail' }, svgIcon('reload'), '重新加载')));
      return sec;
    }
    const INITIAL = 5;
    const nodes = usedIn.map((uid) => recipeCard(uid, recipes[uid]));
    nodes.forEach((n, i) => { if (i >= INITIAL) n.hidden = true; });
    box.append(...nodes);
    if (nodes.length > INITIAL) {
      let expanded = false;
      const btn = h('button', { type: 'button', class: 'btn btn-sm', 'aria-expanded': 'false' }, '展开全部 ' + nodes.length + ' 个配方');
      btn.addEventListener('click', () => {
        expanded = !expanded;
        nodes.forEach((n, i) => { if (i >= INITIAL) n.hidden = !expanded; });
        btn.setAttribute('aria-expanded', String(expanded));
        btn.textContent = expanded ? '收起，只显示前 ' + INITIAL + ' 个' : '展开全部 ' + nodes.length + ' 个配方';
        if (!expanded) sec.scrollIntoView({ block: 'nearest' });
      });
      sec.appendChild(h('div', { class: 'used-more-wrap' }, btn));
    }
    return sec;
  }

  /** v11 资料卡（参考 MC百科资料卡结构，只用已有数据：无堆叠/稀有度/英文名，不编造）。 */
  function buildInfoCard(id, ns, tags, made, used, loot, quests, icon) {
    const giveCmd = '/give @p ' + id;
    const copyBtn = (text, label) => h('button', { type: 'button', class: 'copy-btn info-copy', 'data-copy': text, title: label + '：' + text }, svgIcon('copy'), '复制');
    const row = (label, ...kids) => h('div', { class: 'info-row' }, h('dt', { class: 'info-k' }, label), h('dd', { class: 'info-v' }, kids));
    const tagKids = tags.length ? tags.map((t) => {
      const key = tagKey(t);
      const lab = tagLabel(t);
      const disp = lab || '#' + key; // v14：无中文名显示原标签 id
      return h('button', { type: 'button', class: 'tag-chip info-tag-chip', title: '#' + key + (lab ? ' · ' + lab : '') + ' · 点击复制标签', 'data-copy': '#' + key }, disp);
    }) : [h('span', { class: 'related-empty' }, '无标签记录')];
    const counts = [['cube', '合成配方数', made], ['scroll', '作为原料数', used], ['chest', '掉落条目', loot], ['flag', '相关任务数', quests]];
    return h('section', { class: 'panel detail-section quick-facts info-card', id: 'sec-info', 'aria-label': '资料卡' },
      h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title' }, svgIcon('sparkle'), '资料卡')),
      h('dl', { class: 'info-table' },
        row('所属模组',
          ns ? h('a', { class: 'info-mod-link', href: '#/?ns=' + encodeURIComponent(ns), title: '看「' + nsZhName(ns) + '」的全部物品' }, nsZhName(ns)) : h('span', null, '未知模组'),
          ns ? h('code', { class: 'info-code info-ns' }, ns) : null),
        row('注册名', h('code', { class: 'info-code' }, id), copyBtn(id, '复制注册名')),
        row('物品命令', h('code', { class: 'info-code' }, giveCmd), copyBtn(giveCmd, '复制物品命令')),
        row('矿物词典 / 标签', h('span', { class: 'info-tags' }, tagKids)),
        // v14：数据缺失明示（核查清单 Top 4/10）——不留空白、不编造数值
        row('物品属性', h('span', { class: 'data-missing' }, '数据未收录（堆叠 / 稀有度 / 耐久 / 攻击 / 护甲 / 饱食等未导出）')),
        row('英文名', h('span', { class: 'data-missing' }, '数据未收录')),
        icon ? null : row('图标', h('span', { class: 'data-missing' }, '数据未收录（以名称首字占位）'))),
      h('ul', { class: 'facts-list info-counts' }, counts.map(([ic, label, n]) =>
        h('li', null, svgIcon(ic), h('span', { class: 'fact-label' }, label), h('b', { class: 'fact-num' }, fmtNum(n))))));
  }

  /** v11 相关物品：同模组相邻（index 顺序窗口）+ 同标签成员 + 上下条。只用已加载 index/tags。 */
  function relatedItemLink(it) {
    const nm = visibleItemName(it);
    return h('a', { class: 'related-item', href: hashForItem(it.id), title: nm },
      iconEl(it, 28), h('span', { class: 'related-item-name' }, nm));
  }
  function buildRelatedSection(id, ns, tags) {
    const idx = RES.index.data;
    if (!idx || !idx.list.length) return null;
    const sameNs = idx.list.filter((it) => it.ns === ns);
    const pos = sameNs.findIndex((it) => it.id === id);
    if (pos < 0 && !tags.length) return null;
    // 同模组窗口：以当前件为中心取相邻 12 件（不含自身，保持 index 顺序）
    let neighbors = [];
    if (pos >= 0 && sameNs.length > 1) {
      let start = Math.max(0, Math.min(pos - 6, sameNs.length - 13));
      neighbors = sameNs.slice(start, start + 13).filter((it) => it.id !== id).slice(0, 12);
      if (neighbors.length < 12) { // 靠边时向另一侧补齐
        const seen = new Set(neighbors.map((x) => x.id)); seen.add(id);
        for (const it of sameNs) { if (neighbors.length >= 12) break; if (!seen.has(it.id)) { neighbors.push(it); seen.add(it.id); } }
        neighbors.sort((a, b) => sameNs.indexOf(a) - sameNs.indexOf(b));
      }
    }
    // 同标签：各标签成员去重（不含自身）取 12
    let tagMates = [];
    if (tags.length) {
      const seen = new Set([id]);
      for (const t of tags) {
        for (const it of tagMemberItems(t)) {
          if (seen.has(it.id)) continue;
          seen.add(it.id); tagMates.push(it);
          if (tagMates.length >= 12) break;
        }
        if (tagMates.length >= 12) break;
      }
    }
    if (!neighbors.length && !tagMates.length && pos < 0) return null;
    const prev = pos > 0 ? sameNs[pos - 1] : null;
    const next = pos >= 0 && pos < sameNs.length - 1 ? sameNs[pos + 1] : null;
    const navLink = (it, dirLabel, cls) => it
      ? h('a', { class: 'prev-next-link ' + cls, href: hashForItem(it.id), title: dirLabel + '：' + visibleItemName(it) },
          cls === 'is-prev' ? svgIcon('arrow-left') : null,
          h('span', { class: 'prev-next-text' }, h('span', { class: 'prev-next-dir' }, dirLabel), h('span', { class: 'prev-next-name' }, visibleItemName(it))),
          cls === 'is-next' ? svgIcon('arrow-right') : null)
      : h('span', { class: 'prev-next-link is-disabled ' + cls, 'aria-disabled': 'true' },
          h('span', { class: 'prev-next-text' }, h('span', { class: 'prev-next-dir' }, dirLabel), h('span', { class: 'prev-next-name' }, '没有了')));
    const group = (title, items) => items.length ? h('div', { class: 'related-group' },
      h('h3', { class: 'sub-head' }, title, h('span', { class: 'sub-count' }, items.length + ' 件')),
      h('div', { class: 'related-grid' }, items.map(relatedItemLink))) : null;
    return h('section', { class: 'panel detail-section related-items', id: 'sec-related', 'aria-label': '相关物品' },
      h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title' }, svgIcon('gem'), '相关物品'),
        h('span', { class: 'sec-count' }, ns ? nsZhName(ns) : '')),
      group('同模组物品', neighbors),
      group('同标签物品', tagMates),
      h('nav', { class: 'prev-next-nav', 'aria-label': '同模组上一件 / 下一件' },
        navLink(prev, '上一件（同模组）', 'is-prev'),
        navLink(next, '下一件（同模组）', 'is-next')));
  }

  /* ---------- G4：物品详情配方树 ---------- */
  function recipeOutMap(recipes) {
    if (!recipes) return null;
    if (g4Ui.recipeOutMap && g4Ui.recipeOutMapFor === recipes) return g4Ui.recipeOutMap;
    const map = new Map();
    for (const uid of Object.keys(recipes)) {
      const r = recipes[uid];
      if (!r || !Array.isArray(r.o)) continue;
      for (const out of r.o) {
        if (!Array.isArray(out) || typeof out[0] !== 'string') continue;
        let arr = map.get(out[0]);
        if (!arr) { arr = []; map.set(out[0], arr); }
        arr.push(uid);
      }
    }
    g4Ui.recipeOutMap = map;
    g4Ui.recipeOutMapFor = recipes;
    return map;
  }

  function recipeItemName(id) {
    if (typeof id !== 'string') return String(id);
    if (id.charAt(0) === '#') return '标签 ' + id;
    const idx = RES.index.data;
    const it = idx && idx.byId.get(id);
    return it ? visibleItemName(it) : id;
  }

  function recipeIngredientText(entry) {
    const alts = Array.isArray(entry && entry[0]) ? entry[0] : [];
    const count = entry && entry[1];
    const names = alts.map(recipeItemName);
    const text = names.length ? names.join(' / ') : '未知材料';
    return text + (count != null ? ' ×' + count : '');
  }

  function buildRecipeNode(itemId, itemName, depth, ancestors, recipes, outMap) {
    const node = h('div', { class: 'g4-tree-node', dataset: { depth: String(depth), item: itemId } },
      h('div', { class: 'g4-tree-node-head' },
        h('span', { class: 'g4-tree-node-name' }, itemName),
        h('code', { class: 'g4-tree-node-id' }, itemId)));
    const uids = (outMap && outMap.get(itemId)) || [];
    if (!uids.length) {
      node.appendChild(h('p', { class: 'g4-tree-empty' }, '没有记录到「' + itemName + '」的合成配方（可能来自掉落 / 任务 / 交易 / 世界生成）。'));
      return node;
    }
    const list = h('ul', { class: 'g4-tree-recipes' });
    for (const uid of uids.slice(0, 20)) {
      const r = recipes[uid];
      if (!r) continue;
      const outputs = (Array.isArray(r.o) ? r.o : []).map((o) => recipeItemName(o && o[0]) + (o && o[1] != null ? ' ×' + o[1] : '')).join('、') || '—';
      const recipeLi = h('li', { class: 'g4-tree-recipe' },
        h('div', { class: 'g4-tree-recipe-head' },
          h('span', { class: 'g4-tree-recipe-title' }, r.s || r.t || '配方'),
          h('code', { class: 'g4-tree-recipe-id' }, uid)),
        h('p', { class: 'g4-tree-output' }, '产出：' + outputs));
      const ings = h('ul', { class: 'g4-tree-ingredients' });
      for (const entry of (Array.isArray(r.i) ? r.i : [])) {
        ings.appendChild(h('li', { class: 'g4-tree-ingredient' }, '材料：' + recipeIngredientText(entry)));
      }
      if (!ings.children.length) ings.appendChild(h('li', { class: 'g4-tree-ingredient' }, '材料：无记录'));
      recipeLi.appendChild(ings);
      /* 多层展开：材料本身也有配方时，用 <details> 懒加载下一层；ancestors 防止循环。 */
      if (depth < 3) {
        const nextAncestors = new Set(ancestors);
        nextAncestors.add(itemId);
        const subs = [];
        const seen = new Set();
        for (const entry of (Array.isArray(r.i) ? r.i : [])) {
          const alts = Array.isArray(entry && entry[0]) ? entry[0] : [];
          for (const alt of alts) {
            if (typeof alt !== 'string' || alt.charAt(0) === '#' || nextAncestors.has(alt) || seen.has(alt)) continue;
            if (outMap && outMap.has(alt)) { seen.add(alt); subs.push(alt); }
          }
        }
        if (subs.length) {
          const details = h('details', { class: 'g4-tree-branch' },
            h('summary', { class: 'g4-tree-branch-summary' }, '展开 ' + subs.length + ' 种材料的更下层配方'));
          details.addEventListener('toggle', () => {
            if (!details.open || details.dataset.built === '1') return;
            details.dataset.built = '1';
            const box = h('div', { class: 'g4-tree-children' });
            for (const sub of subs.slice(0, 12)) {
              box.appendChild(buildRecipeNode(sub, recipeItemName(sub), depth + 1, nextAncestors, recipes, outMap));
            }
            details.appendChild(box);
          });
          recipeLi.appendChild(details);
        }
      }
      list.appendChild(recipeLi);
    }
    node.appendChild(list);
    return node;
  }

  function buildRecipeTree(targetId, targetName, recipes) {
    const wrap = h('div', { class: 'g4-recipe-tree-inner' },
      h('p', { class: 'g4-tree-target' }, '目标：', h('strong', null, targetName), ' ', h('code', null, targetId)));
    const outMap = recipeOutMap(recipes);
    wrap.appendChild(buildRecipeNode(targetId, targetName, 0, new Set(), recipes, outMap));
    return wrap;
  }

  function buildDetail(entry, item, recipes, recipesErr) {
    const id = entry.id;
    const rawName = String((item && item.name) || (entry && entry.name) || '').trim();
    const name = rawName ? visibleItemName({ name: rawName, id }) : '未命名物品';
    const ns = item.ns || entry.ns || nsOf(id);
    const iconEntry = { icon: item.icon || entry.icon || '', name, ns, id };
    const madeBy = asArray(item.madeBy).filter((x) => typeof x === 'string');
    const usedIn = asArray(item.usedIn).filter((x) => typeof x === 'string');
    const loot = asArray(item.loot);
    const qids = asArray(item.quests).filter((x) => typeof x === 'string');
    const tags = asArray(item.tags).filter((x) => typeof x === 'string');
    const nodes = [];
    // v11 面包屑：图鉴 / <mod中文名> / <物品名>（mod 名跳列表 ns 筛选），保留返回
    nodes.push(h('div', { class: 'detail-topbar' },
      h('a', { class: 'detail-back', href: (ui.savedListHash || '#/') }, svgIcon('arrow-left'), '返回图鉴'),
      h('nav', { class: 'breadcrumb', 'aria-label': '面包屑' },
        h('a', { class: 'crumb', href: '#/' }, '图鉴'),
        h('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, '/'),
        ns ? h('a', { class: 'crumb', href: '#/?ns=' + encodeURIComponent(ns), title: '看「' + nsZhName(ns) + '」的全部物品（' + ns + '）' }, nsZhName(ns))
           : h('span', { class: 'crumb' }, '未知模组'),
        h('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, '/'),
        h('span', { class: 'crumb is-current', 'aria-current': 'page' }, name))));

    const meta = h('div', { class: 'detail-meta' },
      h('span', { class: 'chip chip-ns', title: ns ? '命名空间 ID：' + ns : '' }, '命名空间 ', h('b', null, ns ? nsZhName(ns) : '—')),
      h('span', { class: 'chip' }, '合成配方 ', h('b', null, fmtNum(madeBy.length))),
      h('span', { class: 'chip' }, '用于 ', h('b', null, fmtNum(usedIn.length))),
      h('span', { class: 'chip' }, '掉落来源 ', h('b', null, fmtNum(loot.length))),
      h('span', { class: 'chip' }, '相关任务 ', h('b', null, fmtNum(qids.length))));
    const tagRow = h('div', { class: 'detail-tags' }, h('span', { class: 'mini-label' }, '标签'));
    if (tags.length) tags.forEach((t) => {
      const key = tagKey(t);
      const title = altTitle(t) + ' · 点击复制标签';
      tagRow.appendChild(h('button', { type: 'button', class: 'tag-chip', title, 'data-copy': '#' + key }, tagShort(t)));
    });
    else tagRow.appendChild(h('span', { class: 'related-empty' }, '无标签'));

    nodes.push(h('header', { class: 'panel detail-hero' },
      h('div', { class: 'detail-icon' }, iconEl(iconEntry, 96, { eager: true })),
      h('div', { class: 'detail-info' },
        h('p', { class: 'eyebrow', title: ns ? '命名空间 ID：' + ns : '' }, '物品 · ' + (ns ? nsZhName(ns) : '未知命名空间')),
        h('h1', { class: 'detail-name' }, name),
        (() => {
          let favOn = false;
          try { favOn = !!(window.Y3G4 && window.Y3G4.isFavorite && window.Y3G4.isFavorite(id)); } catch (e) { /* G4 未加载时不影响详情 */ }
          return h('div', { class: 'g4-detail-actions' },
            h('button', { type: 'button', id: 'g4-fav-btn', class: 'btn btn-sm g4-fav-btn', 'data-g4-fav': id, 'aria-pressed': favOn ? 'true' : 'false', title: favOn ? '点击取消收藏' : '点击加入收藏' }, favOn ? '★ 已收藏' : '☆ 收藏'),
            h('a', { id: 'g4-plan-link', class: 'btn btn-sm', href: '#/planner?target=' + encodeURIComponent(id) }, '加入规划台'));
        })(),
        h('details', { class: 'raw-fold detail-idfold', id: 'detail-idfold' },
          h('summary', { title: '展开查看物品 ID 与名称原文' }, svgIcon('info'), h('span', null, '查看数据 ID')),
          h('div', { class: 'detail-idrow' },
            h('code', { class: 'detail-id', id: 'detail-id' }, id),
            h('button', { type: 'button', class: 'copy-btn', 'data-copy': id, title: '复制物品 ID' }, svgIcon('copy'), '复制 ID')),
          rawName && rawName !== name ? h('p', { class: 'detail-rawname' }, '名称原文：', h('code', null, rawName)) : null),
        meta, tagRow)));

    // ----- 怎么获得 -----
    let madeBlock;
    if (madeBy.length === 0) {
      madeBlock = h('p', { class: 'inline-empty' }, '合成 / 加工：数据未收录。可以看看下面的掉落来源，或检查它是否是任务 / 交易 / 特殊事件获得的物品。');
    } else if (!recipes) {
      madeBlock = h('div', null,
        h('p', { class: 'inline-error' }, '配方数据暂时读不到，现在还不能显示合成方式。' + (recipesErr ? playerError(recipesErr) : '')),
        techDetails(recipesErr),
        h('div', { class: 'used-more-wrap' }, h('button', { type: 'button', class: 'btn btn-sm', 'data-action': 'retry-detail' }, svgIcon('reload'), '重新加载')));
    } else {
      madeBlock = h('div', null, madeBy.map((uid) => recipeCard(uid, recipes[uid])));
    }
    const lootGroups = buildLootGroups(loot);

    nodes.push(h('div', { class: 'detail-grid' },
      h('div', { class: 'detail-main' },
        h('section', { class: 'panel detail-section', id: 'sec-obtain' },
          h('div', { class: 'sec-head' },
            h('h2', { class: 'sec-title' }, svgIcon('cube'), '怎么获得'),
            h('span', { class: 'sec-count' }, '合成 ' + fmtNum(madeBy.length) + ' · 掉落 ' + fmtNum(loot.length))),
          // v14：7,495 件无任何获取路径——整区明示「数据未收录」，不留空白误导
          (madeBy.length === 0 && loot.length === 0 && qids.length === 0)
            ? h('p', { class: 'obtain-missing', role: 'note' }, '获取方式：数据未收录（无合成 / 掉落 / 任务记录）。可能是创造专属、装饰变体或数据漏抓，不能据此断定游戏内无法获得。')
            : null,
          h('div', { class: 'sub-block' },
            h('h3', { class: 'sub-head' }, svgIcon('scroll'), '合成 / 加工', h('span', { class: 'sub-count' }, madeBy.length + ' 个配方')),
            madeBlock),
          h('div', { class: 'sub-block g4-recipe-tree-block' },
            h('h3', { class: 'sub-head' }, svgIcon('cube'), '配方树', h('span', { class: 'sub-count' }, '逐层展开材料来源')),
            h('button', { type: 'button', class: 'btn btn-sm g4-recipe-tree-toggle', 'data-g4-recipe-tree': id, 'data-g4-recipe-name': name, 'aria-expanded': 'false', 'aria-controls': 'g4-recipe-tree' }, '展开配方树'),
            h('div', { id: 'g4-recipe-tree', class: 'g4-recipe-tree', hidden: true })),
          h('div', { class: 'sub-block' },
            h('h3', { class: 'sub-head' }, svgIcon('chest'), '掉落 / 战利品来源', h('span', { class: 'sub-count' }, loot.length + ' 条')),
            // v14：掉落只有来源、没有概率/数量——明示，避免误以为必掉
            lootGroups ? h('p', { class: 'inline-note loot-missing-note' }, '概率 / 数量数据未收录：下面只记录来源，不代表必定掉落。') : null,
            lootGroups ? h('div', null, lootGroups) : h('p', { class: 'inline-empty' }, '掉落来源：数据未收录。'))),
        buildUsedSection(usedIn, recipes, recipesErr)),
      h('aside', { class: 'detail-side' },
        buildInfoCard(id, ns, tags, madeBy.length, usedIn.length, loot.length, qids.length, iconEntry.icon),
        h('section', { class: 'panel detail-section', id: 'sec-quests' },
          h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title' }, svgIcon('flag'), '相关任务'), h('span', { class: 'sec-count' }, fmtNum(qids.length) + ' 个')),
          h('div', { id: 'related-quests', class: 'related-quests' }, qids.length ? h('p', { class: 'related-empty' }, '正在读取任务数据…') : h('p', { class: 'related-empty' }, '没有记录到相关任务。'))))));
    const relatedSec = buildRelatedSection(id, ns, tags);
    if (relatedSec) nodes.push(relatedSec);
    return { nodes, qids };
  }

  function renderRelatedQuests(qids) {
    const box = $('#related-quests');
    const qm = RES.quests.data;
    if (!box || !qm) return;
    const p = RES.progress.data;
    const done = new Set(p && Array.isArray(p.completed) ? p.completed : []);
    const rows = [];
    for (const qid of qids) {
      const q = qm.quests.get(qid);
      if (!q) {
        rows.push(h('div', { class: 'related-quest', title: '相关任务数据中未找到这条任务记录' }, h('span', { class: 'rq-state', 'aria-hidden': 'true' }, '?'), h('span', { class: 'rq-text' }, h('span', { class: 'rq-title' }, '未找到任务记录'), h('span', { class: 'rq-chapter' }, '任务数据可能尚未同步'))));
        continue;
      }
      const cid = qm.chapterOf.get(qid);
      const ch = cid ? qm.chapters.get(cid) : null;
      const isDone = done.has(qid);
      // v14：标明这件物品在该任务里是目标还是奖励（及数量），数据来自 quests.json 反查
      const itemId = ui.detail && ui.detail.id;
      const roleParts = [];
      if (itemId) {
        for (const t of asArray(q.tasks)) if (t && t.item === itemId) roleParts.push('目标' + (t.count != null ? ' ×' + t.count : ''));
        for (const r of asArray(q.rewards)) if (r && r.item === itemId) roleParts.push('奖励' + (r.count != null ? ' ×' + r.count : ''));
      }
      const roleText = roleParts.length ? ' · 本物品：' + Array.from(new Set(roleParts)).join(' / ') : '';
      rows.push(h('a', { class: 'related-quest' + (isDone ? ' is-done' : ''), href: cid ? questHash(cid, qid) : '#/quests', dataset: { qid }, title: '在任务路线中查看：' + (q.t || qid) + (isDone ? '（已完成）' : '') },
        h('span', { class: 'rq-state', 'aria-hidden': 'true' }, isDone ? '✓' : ''),
        h('span', { class: 'rq-text' },
          h('span', { class: 'rq-title' }, q.t || qid),
          h('span', { class: 'rq-chapter', dataset: { base: (ch && ch.title ? ch.title : '未归类') + (isDone ? ' · 已完成' : '') } }, (ch && ch.title ? ch.title : '未归类') + (isDone ? ' · 已完成' : '') + roleText))));
    }
    box.replaceChildren(...rows);
  }

  async function fillRelatedQuests(qids) {
    const box = $('#related-quests');
    if (!box || !qids.length) return;
    box.replaceChildren(h('p', { class: 'related-empty' }, '正在读取任务数据…'));
    const epoch = routeSeq;
    try {
      await load('quests');
    } catch (e) {
      if (epoch !== routeSeq || !document.body.contains(box)) return;
      box.replaceChildren(
        h('p', { class: 'inline-error' }, '任务数据暂时读不到，无法显示相关任务。' + playerError(e)),
        h('div', { class: 'used-more-wrap' }, h('button', { type: 'button', class: 'btn btn-sm', 'data-action': 'retry-related' }, svgIcon('reload'), '重试')),
        techDetails(e));
      return;
    }
    load('progress').catch(() => { /* 进度读取失败不影响任务标题展示 */ });
    if (epoch !== routeSeq || !document.body.contains(box)) return;
    renderRelatedQuests(qids);
  }

  function updateRelatedQuestStates() {
    if (!ui.detail || !ui.detail.qids || !RES.quests.data) return;
    if (!$('#related-quests')) return;
    renderRelatedQuests(ui.detail.qids);
  }

  function itemNotFoundBlock(id, extra) {
    return h('div', null,
      h('a', { class: 'detail-back', href: (ui.savedListHash || '#/') }, svgIcon('arrow-left'), '返回图鉴'),
      h('div', { class: 'state-block' },
        h('span', { class: 'state-icon' }, svgIcon('search')),
        h('p', { class: 'state-title' }, '未找到这件物品'),
        h('p', { class: 'state-text' }, '图鉴索引中没有这件物品。可能是地址里的物品 ID 拼写有误，或它不在当前整合包的索引中。'),
        extra ? h('p', { class: 'state-hint' }, extra) : null,
        h('details', { class: 'raw-fold' }, h('summary', { title: '展开查看刚才查找的物品 ID' }, svgIcon('info'), h('span', null, '查看数据 ID')), h('code', { class: 'rq-qid' }, id)),
        h('div', { class: 'state-actions' },
          h('a', { class: 'btn btn-gold', href: '#/' }, svgIcon('arrow-left'), '返回图鉴重新搜索'),
          h('button', { type: 'button', class: 'btn', 'data-action': 'random-item' }, svgIcon('dice'), '随机一件物品'))));
  }

  function itemErrorBlock(id, e, title) {
    return h('div', null,
      h('a', { class: 'detail-back', href: (ui.savedListHash || '#/') }, svgIcon('arrow-left'), '返回图鉴'),
      h('div', { class: 'state-block state-error', role: 'alert' },
        h('span', { class: 'state-icon' }, svgIcon('alert')),
        h('p', { class: 'state-title' }, title || '物品详情加载失败'),
        h('p', { class: 'state-text' }, '没能读出这件物品的详情。' + playerError(e)),
        h('p', { class: 'state-hint' }, location.protocol === 'file:' ? '当前是直接打开的网页文件，请先启动本地服务（node server.mjs）再访问。' : '数据来自本地文件，启动服务后通常可以恢复；如果刚更新过数据，请稍等片刻再试。'),
        techDetails(e),
        h('div', { class: 'state-actions' },
          h('button', { type: 'button', class: 'btn btn-gold', 'data-action': 'retry-detail' }, svgIcon('reload'), '重新加载'),
          h('a', { class: 'btn', href: '#/' }, '返回图鉴'))));
  }

  /** 打开物品详情：按 hash 里的 id 动态读取 items/<ns>.json 的对应项。 */
  async function openItem(id, seq) {
    const detailEl = $('#item-detail');
    const listEl = $('#items-list-view');
    if (!detailEl || !listEl) return;
    // 从搜索框 Enter 进入详情时，焦点可能仍停在已隐藏的搜索框里；移出焦点，
    // 否则全局 keydown 会把 Esc 当作「输入框内 Escape」而忽略。
    const ae = document.activeElement;
    if (ae && ae !== document.body && typeof ae.blur === 'function' && ae.closest && ae.closest('#items-list-view')) ae.blur();
    listEl.hidden = true;
    detailEl.hidden = false;
    ui.detail = null;
    detailEl.replaceChildren(h('div', { class: 'state-block state-loading', role: 'status' },
      h('span', { class: 'spinner', 'aria-hidden': 'true' }),
      h('p', { class: 'state-title' }, '正在读取物品详情…'),
      h('p', { class: 'state-text' }, '正在整理这件物品的配方、掉落与任务信息。')));
    document.title = '加载中 · 勇者之章Ⅲ 图鉴';

    let idx;
    try { idx = await load('index'); } catch (e) { if (seq !== routeSeq) return; detailEl.replaceChildren(itemErrorBlock(id, e, '物品索引加载失败')); return; }
    if (seq !== routeSeq) return;
    const entry = idx.byId.get(id);
    if (!entry) { detailEl.replaceChildren(itemNotFoundBlock(id)); document.title = '未找到物品 · 勇者之章Ⅲ 图鉴'; return; }
    document.title = visibleItemName(entry) + ' · 勇者之章Ⅲ 图鉴';

    const ns = entry.ns || nsOf(id);
    let nsResp;
    try { nsResp = await loadNs(ns); } catch (e) { if (seq !== routeSeq) return; detailEl.replaceChildren(itemErrorBlock(id, e, '物品命名空间数据加载失败')); return; }
    if (seq !== routeSeq) return;
    const item = nsResp && nsResp.data ? (nsResp.data[id] || nsResp.data[entry.id]) : null;
    if (!item) {
      detailEl.replaceChildren(itemNotFoundBlock(id, '索引里有这件物品，但物品详情数据暂时缺失（可能尚未同步）。'));
      return;
    }

    let recipes = null, recipesErr = null;
    const tagsP = loadTagsSafe(); // 并行：标签成员表用于把「任意 #tag」翻成具体物品；失败不影响详情
    const tagNamesP = loadTagNamesSafe(); // 并行：标签中文名（tag_names.json）；无中文名显示原标签 id（v14）
    const nsNamesP = loadNamespacesSafe(); // v11：面包屑/资料卡要 mod 中文名（小文件，已加载则零请求）
    try { recipes = await load('recipes'); } catch (e) { recipesErr = e; }
    await Promise.all([tagsP, tagNamesP, nsNamesP]);
    if (seq !== routeSeq) return;

    let built;
    try { built = buildDetail(entry, item, recipes, recipesErr); }
    catch (e) { console.error('[detail]', e); detailEl.replaceChildren(itemErrorBlock(id, e, '物品详情渲染失败')); return; }
    detailEl.replaceChildren(...built.nodes);
    ui.detail = { qids: built.qids, id };
    attachRitual3DEntry(entry.id, seq).catch((e) => console.error('[ritual3d:entry]', e));
    attachItem3DEntry(entry.id, seq).catch((e) => console.error('[item3d:entry]', e));
    const shownName = visibleItemName({ name: (item && item.name) || (entry && entry.name) || '', id });
    document.title = shownName + ' · 勇者之章Ⅲ 图鉴';
    pushRecent({ id: entry.id, name: shownName, ns: entry.ns, icon: item.icon || entry.icon || '' });

    if (built.qids.length) {
      if (RES.quests.data) {
        renderRelatedQuests(built.qids);
        load('progress').catch(() => { /* 进度失败不阻塞详情 */ });
      } else {
        fillRelatedQuests(built.qids);
      }
    }
  }

  /* ======================================================================
   * 4. 任务路线
   * ====================================================================== */
  /** 把 quests.json 整理为便于渲染的模型（分组 → 章节 → 任务）。对缺失字段保持健壮。 */
  function processQuests(raw) {
    const qm = { groups: [], chapters: new Map(), chapterOrder: [], chapterQuests: new Map(), quests: new Map(), chapterOf: new Map(), questSeq: new Map(), chapterGroup: new Map() };
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawChapters = Array.isArray(src.chapters) ? src.chapters.filter((c) => c && c.id) : [];
    const byChId = new Map(rawChapters.map((c) => [c.id, c]));

    function addChapter(c) {
      if (qm.chapters.has(c.id)) return qm.chapters.get(c.id);
      const ch = Object.assign({}, c, { quests: Array.isArray(c.quests) ? c.quests.slice() : [] });
      qm.chapters.set(ch.id, ch);
      qm.chapterOrder.push(ch.id);
      qm.chapterQuests.set(ch.id, []);
      return ch;
    }

    const groupsRaw = Array.isArray(src.groups) ? src.groups.filter((g) => g && typeof g === 'object') : [];
    groupsRaw.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    if (!groupsRaw.length) groupsRaw.push({ id: '__all', title: '全部章节', order: 0, chapters: rawChapters.map((c) => c.id) });

    for (let gi = 0; gi < groupsRaw.length; gi++) {
      const g = groupsRaw[gi];
      const gid = String(g.id || ('group-' + gi));
      const chapters = [];
      for (const cid of (Array.isArray(g.chapters) ? g.chapters : [])) {
        const rc = byChId.get(cid);
        if (rc) chapters.push(addChapter(rc));
        else if (qm.chapters.has(cid)) chapters.push(qm.chapters.get(cid));
      }
      for (const rc of rawChapters) if (rc.group === gid && !chapters.some((c) => c.id === rc.id)) chapters.push(addChapter(rc));
      chapters.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      const grp = { id: gid, title: g.title || gid, order: Number(g.order) || 0, chapters };
      for (const ch of chapters) qm.chapterGroup.set(ch.id, grp.id);
      qm.groups.push(grp);
    }
    const inGroup = new Set();
    for (const g of qm.groups) for (const ch of g.chapters) inGroup.add(ch.id);
    const rest = rawChapters.filter((c) => !inGroup.has(c.id)).map(addChapter).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    if (rest.length) {
      const grp = { id: '__rest', title: '其他章节', order: 9999, chapters: rest };
      for (const ch of rest) qm.chapterGroup.set(ch.id, grp.id);
      qm.groups.push(grp);
    }

    // 任务：先按章节的 quests 顺序放置；未挂到章节的任务归入其 c 字段对应章节 / 未归类。
    const qSrc = src.quests && typeof src.quests === 'object' ? src.quests : {};
    const entries = Array.isArray(qSrc) ? qSrc.map((q) => [q && q.id, q]) : Object.entries(qSrc);
    const all = new Map();
    for (const [key, q0] of entries) {
      if (!q0 || typeof q0 !== 'object') continue;
      const q = q0;
      if (!q.id) q.id = String(key || '');
      if (!q.id) continue;
      all.set(q.id, q);
    }
    const placed = new Set();
    for (const ch of qm.chapters.values()) {
      for (const qid of ch.quests) {
        const q = all.get(qid);
        if (!q || placed.has(q.id)) continue;
        qm.chapterQuests.get(ch.id).push(q);
        qm.chapterOf.set(q.id, ch.id);
        qm.quests.set(q.id, q);
        placed.add(q.id);
      }
    }
    for (const q of all.values()) {
      if (placed.has(q.id)) continue;
      let cid = q.c ? String(q.c) : '';
      if (!cid || !qm.chapters.has(cid)) {
        const newId = cid || '__unfiled';
        let ch = qm.chapters.get(newId);
        if (!ch) ch = addChapter({ id: newId, title: cid ? ('章节 ' + cid) : '未归类任务', icon: '', order: 9999, group: '__unfiled', quests: [] });
        let grp = qm.groups.find((g) => g.id === '__unfiled');
        if (!grp) { grp = { id: '__unfiled', title: '未归类任务', order: 9998, chapters: [ch] }; qm.groups.push(grp); }
        else if (!grp.chapters.includes(ch)) grp.chapters.push(ch);
        qm.chapterGroup.set(ch.id, grp.id);
        cid = ch.id;
      }
      qm.chapterQuests.get(cid).push(q);
      qm.chapterOf.set(q.id, cid);
      qm.quests.set(q.id, q);
      placed.add(q.id);
    }
    for (const cid of qm.chapterOrder) {
      const arr = qm.chapterQuests.get(cid);
      arr.forEach((q, i) => qm.questSeq.set(q.id, { c: cid, i }));
    }
    for (const q of qm.quests.values()) {
      q.deps = Array.isArray(q.deps) ? q.deps.filter((x) => typeof x === 'string') : [];
      q.tasks = Array.isArray(q.tasks) ? q.tasks.filter((x) => x && typeof x === 'object') : [];
      q.rewards = Array.isArray(q.rewards) ? q.rewards.filter((x) => x && typeof x === 'object') : [];
      q.d = Array.isArray(q.d) ? q.d : (typeof q.d === 'string' ? [q.d] : []);
    }
    return qm;
  }

  function questStats() {
    const qm = RES.quests.data;
    const p = RES.progress.data;
    const doneSet = new Set(p && Array.isArray(p.completed) ? p.completed : []);
    let done = 0;
    if (qm) for (const id of doneSet) if (qm.quests.has(id)) done++;
    const total = qm ? qm.quests.size : 0;
    return { qm, p, hasProgress: !!p, doneSet, done, total, pct: total ? Math.round(done / total * 100) : 0 };
  }

  function firstIncompleteChapter(qm, doneSet) {
    for (const cid of qm.chapterOrder) {
      const arr = qm.chapterQuests.get(cid) || [];
      for (const q of arr) if (!doneSet.has(q.id)) return cid;
    }
    return null;
  }

  function resetQuestFilters() {
    questsUi.query = '';
    questsUi.incomplete = false;
    const s = $('#quest-search'); if (s) s.value = '';
    const c = $('#quest-search-clear'); if (c) c.hidden = true;
    const chk = $('#quest-incomplete'); if (chk) chk.checked = false;
  }

  function renderQuestsAll() {
    if (!RES.quests.data) return;
    const st = questStats();
    renderQuestsHeader(st);
    renderChapterTree(st);
    renderNextList(st);
    renderChapterHead(st);
    renderQuestList(st);
  }

  function renderQuestsHeader(st) {
    const p = st.p;
    const setT = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    setT('#qp-save', p && p.save ? p.save : '—');
    setT('#qp-updated', p && p.updatedAt ? '更新于 ' + p.updatedAt : '');
    setT('#qp-count', fmtNum(st.done) + ' / ' + fmtNum(st.total));
    setT('#qp-pct', st.pct + '%');
    setT('#sidebar-total', st.qm.chapterOrder.length + ' 章 · ' + fmtNum(st.total) + ' 任务');
    const bar = $('#qp-bar'); if (bar) bar.style.width = st.pct + '%';
    const prog = $('#qp-progress'); if (prog) prog.setAttribute('aria-valuenow', String(st.pct));
    const warning = $('#progress-warning');
    if (!warning) return;
    warning.replaceChildren();
    if (!st.hasProgress) {
      warning.hidden = false;
      warning.append(h('span', { class: 'qp-warn-text' }, '存档进度暂时读不到' + (RES.progress.error ? '：' + playerError(RES.progress.error) : '') + ' 当前先按未完成显示。'));
      const retry = h('button', { type: 'button', class: 'btn-text' }, svgIcon('reload'), '重新读取');
      retry.addEventListener('click', () => reloadProgress());
      warning.append(retry, techDetails(RES.progress.error));
    } else if (RES.progress.status === 'error' && RES.progress.error) {
      warning.hidden = false;
      warning.append(h('span', { class: 'qp-warn-text' }, '刚刚重新读取进度失败，显示的是上一次的进度。'), techDetails(RES.progress.error));
    } else {
      warning.hidden = true;
    }
  }

  function renderChapterTree(st) {
    const tree = $('#chapter-tree');
    if (!tree) return;
    const frag = [];
    for (const g of st.qm.groups) {
      let gDone = 0, gTotal = 0;
      for (const ch of g.chapters) {
        const arr = st.qm.chapterQuests.get(ch.id) || [];
        gTotal += arr.length;
        for (const q of arr) if (st.doneSet.has(q.id)) gDone++;
      }
      const collapsed = questsUi.collapsedGroups.has(g.id);
      const lis = g.chapters.map((ch) => {
        const arr = st.qm.chapterQuests.get(ch.id) || [];
        let d = 0; for (const q of arr) if (st.doneSet.has(q.id)) d++;
        const t = arr.length; const pct = t ? Math.round(d / t * 100) : 0;
        const active = ch.id === questsUi.chapterId;
        return h('li', null,
          h('a', { class: 'tree-chapter' + (active ? ' is-active' : '') + (t > 0 && d === t ? ' is-complete' : ''), href: questHash(ch.id), dataset: { chapter: ch.id }, 'aria-current': active ? 'page' : null, title: (ch.title || ch.id) + ' · 已完成 ' + d + ' / ' + t },
            h('span', { class: 'tc-main' }, h('span', { class: 'tc-title' }, ch.title || ch.id), h('span', { class: 'tc-count' }, d + '/' + t)),
            h('span', { class: 'progress tc-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + pct + '%' }))));
      });
      frag.push(h('div', { class: 'tree-group' + (collapsed ? ' is-collapsed' : ''), dataset: { group: g.id } },
        h('button', { type: 'button', class: 'tree-group-head', 'aria-expanded': collapsed ? 'false' : 'true', 'data-group-toggle': g.id },
          svgIcon('chevron'), h('span', { class: 'tg-name' }, g.title), h('span', { class: 'tg-count' }, gDone + '/' + gTotal)),
        h('ul', { class: 'tree-chapters' }, lis)));
    }
    tree.replaceChildren(...frag);
  }

  function renderNextList(st) {
    const box = $('#next-list');
    const sub = $('#next-sub');
    if (!box) return;
    const cur = [], others = [];
    for (const cid of st.qm.chapterOrder) {
      for (const q of (st.qm.chapterQuests.get(cid) || [])) {
        if (st.doneSet.has(q.id)) continue;
        if (!q.deps.every((d) => st.doneSet.has(d))) continue;
        (cid === questsUi.chapterId ? cur : others).push({ q, cid });
      }
    }
    const total = cur.length + others.length;
    if (sub) sub.textContent = total > 12 ? ('前置已完成 · 共 ' + fmtNum(total) + ' 项，优先当前章节显示前 12 项') : ('前置任务全部完成、自身未完成 · 共 ' + fmtNum(total) + ' 项');
    if (total === 0) {
      const allDone = st.total > 0 && st.done >= st.total;
      box.replaceChildren(h('div', { class: 'next-empty' + (allDone ? ' is-all-done' : '') },
        allDone
          ? '全部任务已完成，恭喜通关！可以回头补完章节或尝试其他流派。'
          : '暂时没有「前置已全部完成且自身未完成」的任务——可能是任务链还有未完成的前置，或存档进度尚未读取。可先完成上方章节中已解锁的任务。'));
      return;
    }
    const picks = cur.concat(others).slice(0, 12);
    box.replaceChildren(...picks.map(({ q, cid }) => {
      const ch = st.qm.chapters.get(cid);
      const task = q.tasks.find((t) => t && t.item);
      let iconEntry;
      if (task) {
        const it = RES.index.data ? RES.index.data.byId.get(task.item) : null;
        iconEntry = it || { id: task.item, name: task.text || task.item, ns: nsOf(task.item), icon: '' };
      } else {
        iconEntry = { name: ch ? ch.title : '任务', ns: 'chapter', icon: ch && ch.icon ? ch.icon : '' };
      }
      return h('a', { class: 'next-card', href: questHash(cid, q.id), title: (q.t || q.id) + ' · 点击定位任务' },
        iconEl(iconEntry, 28),
        h('span', { class: 'next-text' },
          h('span', { class: 'next-title' }, q.t || '未命名任务'),
          h('span', { class: 'next-ch' }, ((ch && ch.title) || '未归类') + ' · 目标 ' + q.tasks.length + ' 项')),
        h('span', { class: 'next-go' }, '前往 ›'));
    }));
  }

  function renderChapterHead(st) {
    const head = $('#chapter-head');
    if (!head) return;
    const ch = st.qm.chapters.get(questsUi.chapterId);
    if (!ch) { head.replaceChildren(h('p', { class: 'inline-empty' }, '请选择一个章节。')); return; }
    const arr = st.qm.chapterQuests.get(ch.id) || [];
    let d = 0; for (const q of arr) if (st.doneSet.has(q.id)) d++;
    const t = arr.length; const pct = t ? Math.round(d / t * 100) : 0;
    const grp = st.qm.groups.find((g) => g.chapters.some((c) => c.id === ch.id));
    const ci = st.qm.chapterOrder.indexOf(ch.id) + 1;
    const complete = t > 0 && d === t;
    head.replaceChildren(
      h('div', { class: 'chapter-head-top' },
        iconEl({ icon: ch.icon || '', name: ch.title || '章', ns: 'chapter' }, 40),
        h('div', { class: 'ch-title-wrap' },
          h('h2', { class: 'ch-title' }, ch.title || ch.id),
          h('p', { class: 'ch-sub' }, '分组：' + (grp ? grp.title : '—') + ' · 第 ' + ci + ' / ' + st.qm.chapterOrder.length + ' 章 · ' + t + ' 个任务')),
        complete ? h('span', { class: 'ch-complete' }, svgIcon('check'), ' 本章完成') : null),
      h('div', { class: 'ch-progress' },
        h('div', { class: 'progress', role: 'progressbar', 'aria-label': '当前章节完成进度', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, h('i', { style: 'width:' + pct + '%' })),
        h('span', { class: 'ch-count' }, '已完成 ' + d + ' / ' + t + ' · ' + pct + '%')));
  }

  function questHaystack(q) {
    const idx = RES.index.data;
    const key = idx ? '1' : '0';
    if (q.__hayKey === key && q.__hay != null) return q.__hay;
    const parts = [q.t || '', q.sub || '', ...(q.d || [])];
    for (const t of (q.tasks || [])) {
      parts.push(t.text || '', t.ty || '', t.item || '');
      if (t.item && idx) { const it = idx.byId.get(t.item); if (it) parts.push(it.name); }
    }
    for (const r of (q.rewards || [])) {
      parts.push(r.ty || '', r.item || '');
      if (r.item && idx) { const it = idx.byId.get(r.item); if (it) parts.push(it.name); }
    }
    for (const dep of (q.deps || [])) { const d = RES.quests.data && RES.quests.data.quests.get(dep); if (d) parts.push(d.t || ''); }
    q.__hay = parts.join('\n').toLowerCase();
    q.__hayKey = key;
    return q.__hay;
  }

  function taskChip(t) {
    if (!t || typeof t !== 'object') return null;
    if (t.item) {
      const it = RES.index.data ? RES.index.data.byId.get(t.item) : null;
      const nm = it ? visibleItemName(it) : '未收录物品';
      const label = (t.text && hasCJK(t.text)) ? t.text : nm;
      const kids = [iconEl(it || { id: t.item, name: label, ns: nsOf(t.item), icon: '' }, 24), h('span', { class: 'task-name' }, label)];
      if (t.count != null) kids.push(h('span', { class: 'task-count' }, '×' + t.count));
      return h('a', { class: 'task-chip', href: hashForItem(t.item), title: '查看物品：' + label }, kids);
    }
    const ty = String(t.ty || 'goal');
    const tyLabel = TASK_TYPE_LABELS[ty] || '任务目标';
    // 数据里不少非物品目标的 text 就等于类型名（如 checkmark / pmmo:skill），这时只显示中文类型，避免中英重复。
    const own = t.text && t.text !== ty && t.text !== tyLabel ? t.text : '';
    // v14：pmmo 技能目标只有类型名、等级数值未导出——明示
    const missing = ty === 'pmmo:skill' ? h('span', { class: 'chip-missing' }, '等级数值数据未收录') : null;
    return h('span', { class: 'task-chip is-text' }, h('span', { class: 'task-ty' }, tyLabel), own ? h('span', { class: 'task-name' }, own) : null, missing);
  }

  function depChip(d, st) {
    const qm = st.qm;
    const dq = qm.quests.get(d);
    if (!dq) return h('span', { class: 'dep-chip is-missing', title: '前置任务数据中未找到这条记录' }, h('span', { class: 'dep-mark', 'aria-hidden': 'true' }, '?'), h('span', { class: 'dep-name' }, '未找到的前置任务'));
    const cid = qm.chapterOf.get(d);
    const done = st.doneSet.has(d);
    return h('a', { class: 'dep-chip ' + (done ? 'is-done' : 'is-locked'), href: cid ? questHash(cid, d) : '#/quests', title: '跳转到前置任务：' + (dq.t || d) },
      h('span', { class: 'dep-mark', 'aria-hidden': 'true' }, done ? '✓' : '○'),
      h('span', { class: 'dep-name' }, dq.t || d));
  }

  function rewardChip(r) {
    if (!r || typeof r !== 'object') return null;
    if (r.item) {
      const it = RES.index.data ? RES.index.data.byId.get(r.item) : null;
      const label = it ? visibleItemName(it) : '未收录物品';
      const kids = [iconEl(it || { id: r.item, name: label, ns: nsOf(r.item), icon: '' }, 20), h('span', { class: 'task-name' }, label)];
      if (r.count != null) kids.push(h('span', { class: 'reward-count' }, '×' + r.count));
      return h('a', { class: 'reward-chip', href: hashForItem(r.item), title: '查看物品：' + label }, kids);
    }
    const ty = String(r.ty || 'reward');
    // v14：random/xp/command/choice/pmmo 奖励只有类型名、数值/内容未导出——明示，不编造
    return h('span', { class: 'reward-chip is-soft', title: '该奖励只有类型记录，数值/内容数据未收录' },
      h('span', { class: 'task-ty' }, REWARD_TYPE_LABELS[ty] || '额外奖励'),
      h('span', { class: 'chip-missing' }, '数值数据未收录'));
  }

  /* ---------- Minecraft 颜色代码 → 安全 span（先解析，全程 textContent / DOM，不碰 innerHTML） ---------- */
  const MC_COLOR_SET = '0123456789abcdef';
  function mcRuns(text) {
    const runs = [];
    let color = null, bold = false, italic = false, underline = false, strike = false, obf = false;
    const re = /([&§])([0-9a-fk-or])/gi;
    let last = 0, m;
    const push = (s) => { if (s) runs.push({ text: s, color, bold, italic, underline, strike, obf }); };
    while ((m = re.exec(text))) {
      push(text.slice(last, m.index));
      const code = m[2].toLowerCase();
      last = re.lastIndex;
      if (code === 'r') { color = null; bold = italic = underline = strike = obf = false; }
      else if (code === 'l') bold = true;
      else if (code === 'o') italic = true;
      else if (code === 'n') underline = true;
      else if (code === 'm') strike = true;
      else if (code === 'k') obf = true;
      else if (MC_COLOR_SET.includes(code)) { color = code; bold = italic = underline = strike = obf = false; }
    }
    push(text.slice(last));
    return runs;
  }
  function appendMcLine(wrap, line) {
    const lineEl = h('div', { class: 'mc-line' });
    for (const run of mcRuns(line)) {
      let cls = '';
      if (run.color != null) cls += ' mc-' + run.color;
      if (run.bold) cls += ' mc-b';
      if (run.italic) cls += ' mc-i';
      if (run.underline) cls += ' mc-u';
      if (run.strike) cls += ' mc-s';
      if (run.obf) cls += ' mc-k';
      if (cls) lineEl.appendChild(h('span', { class: cls.trim() }, run.text));
      else lineEl.appendChild(document.createTextNode(run.text));
    }
    wrap.appendChild(lineEl);
  }
  /** 数据中偶见的转义写法（\& 不跟颜色码、\'）还原成字面字符；&6 之类的颜色码不受影响。 */
  function unescapeMc(s) {
    return String(s == null ? '' : s).replace(/\\&(?![0-9a-fk-or])/gi, '&').replace(/\\'/g, "'");
  }
  const MC_IMAGE_RE = /\{image:[^{}]+\}/g;

  /**
   * 渲染任务描述（Minecraft 颜色码 + {@pagebreak} 分页）。
   * 描述里的 {image:...} 是 FTB 任务书的插图指令；图鉴没有导出这些贴图，
   * 这里把指令本身隐藏掉，统一在末尾给出说明，避免玩家看到原始语法。
   */
  function renderMcText(lines) {
    const wrap = h('div', { class: 'mc-text' });
    let imageCount = 0;
    const addText = (text) => {
      const pieces = text.split('{@pagebreak}');
      pieces.forEach((piece, idx) => {
        if (idx > 0) wrap.appendChild(h('hr', { class: 'mc-pagebreak' }));
        if (piece.trim() === '') {
          if (piece !== '' || idx === 0) wrap.appendChild(h('div', { class: 'mc-gap', 'aria-hidden': 'true' }));
          return;
        }
        appendMcLine(wrap, piece);
      });
    };
    for (const rawLine of lines) {
      if (typeof rawLine !== 'string') continue;
      const clean = unescapeMc(rawLine);
      const imgCount = (clean.match(/\{image:[^{}]+\}/g) || []).length;
      if (!imgCount) { addText(clean); continue; }
      imageCount += imgCount;
      const segs = clean.split(MC_IMAGE_RE);
      for (const seg of segs) if (seg.trim() !== '') addText(seg);
    }
    if (imageCount) wrap.appendChild(h('p', { class: 'mc-img-note' }, '本任务描述含 ' + imageCount + ' 张游戏内插图，图鉴暂未收录图片，请以游戏内任务书为准。'));
    if (!wrap.children.length) wrap.appendChild(h('div', { class: 'mc-gap', 'aria-hidden': 'true' }));
    return wrap;
  }

  /** 任务里未展示的英文原文、缺失的前置 ID：不丢弃，收进「查看数据 ID」折叠区（不直接裸露在主视图）。 */
  function questRawExtras(q, st) {
    const extras = [];
    const add = (k, v) => { const s = String(v == null ? '' : v).trim(); if (s) extras.push(['' + k, s]); };
    for (const t of (q.tasks || [])) {
      if (!t || typeof t !== 'object' || !t.item) continue;
      if (typeof t.text === 'string' && !hasCJK(t.text) && /[A-Za-z]{2,}/.test(t.text)) add('目标原文', t.text);
    }
    for (const r of (q.rewards || [])) {
      if (r && typeof r === 'object' && r.item && typeof r.text === 'string' && !hasCJK(r.text) && /[A-Za-z]{2,}/.test(r.text)) add('奖励原文', r.text);
    }
    for (const d of (q.deps || [])) {
      if (st && st.qm && !st.qm.quests.has(d)) add('缺失前置', d);
    }
    return extras;
  }

  function questCard(q, st) {
    const done = st.doneSet.has(q.id);
    const deps = q.deps || [];
    let depsDone = true; for (const d of deps) if (!st.doneSet.has(d)) { depsDone = false; break; }
    const state = done ? 'done' : (depsDone ? 'ready' : 'locked');
    const expanded = questsUi.expanded.has(q.id);
    const target = questsUi.targetId === q.id;
    const bodyId = 'qbody-' + q.id;
    const head = h('button', { type: 'button', class: 'quest-card-head', 'aria-expanded': expanded ? 'true' : 'false', 'aria-controls': bodyId },
      h('span', { class: 'q-status', 'aria-hidden': 'true' }, done ? svgIcon('check') : (state === 'ready' ? svgIcon('sparkle') : null)),
      h('span', { class: 'q-headtext' },
        h('span', { class: 'q-title' }, q.t || '未命名任务'),
        q.sub ? h('span', { class: 'q-sub' }, unescapeMc(q.sub)) : null),
      h('span', { class: 'q-chips' }, h('span', { class: 'q-chip is-' + state }, state === 'done' ? '已完成' : state === 'ready' ? '可进行' : '前置未完成')),
      svgIcon('chevron', 'ico q-chevron'));
    const tasks = q.tasks || [];
    const summary = h('div', { class: 'q-summary' },
      h('span', { class: 'q-summary-label' }, '目标'),
      tasks.length ? tasks.map((t) => taskChip(t)) : h('span', { class: 'q-targets-empty' }, '无物品目标，按任务描述完成'));

    const detailKids = [];
    if (q.d && q.d.length) detailKids.push(h('div', { class: 'q-block q-desc' }, h('div', { class: 'q-block-title' }, svgIcon('scroll'), '任务描述'), renderMcText(q.d)));
    else detailKids.push(h('div', { class: 'q-block q-desc' }, h('div', { class: 'q-block-title' }, svgIcon('scroll'), '任务描述'), h('span', { class: 'related-empty' }, '这个任务没有填写描述。')));
    detailKids.push(h('div', { class: 'q-block' },
      h('div', { class: 'q-block-title' }, svgIcon('flag'), '前置任务'),
      deps.length ? h('div', { class: 'q-deps' }, deps.map((d) => depChip(d, st))) : h('span', { class: 'related-empty' }, '无前置（起始任务）')));
    const rewards = q.rewards || [];
    detailKids.push(h('div', { class: 'q-block' },
      h('div', { class: 'q-block-title' }, svgIcon('gift'), '奖励'),
      rewards.length ? h('div', { class: 'q-rewards' }, rewards.map((r) => rewardChip(r))) : h('span', { class: 'related-empty' }, '无奖励记录')));
    const rawExtras = questRawExtras(q, st);
    detailKids.push(h('div', { class: 'q-foot' },
      h('details', { class: 'q-raw' }, h('summary', { class: 'q-raw-toggle', title: '展开查看任务数据 ID 与原文' }, svgIcon('chevron'), h('span', null, '查看数据 ID')), h('code', { class: 'q-id', title: '任务 ID' }, q.id),
        rawExtras.length ? h('div', { class: 'q-raw-extra' }, rawExtras.map(([k, v]) => h('p', null, h('span', { class: 'q-raw-k' }, k + '：'), h('code', null, v)))) : null),
      h('span', { class: 'q-foot-spacer' }),
      h('button', { type: 'button', class: 'btn-text', 'data-copy': absUrl(questHash(questsUi.chapterId, q.id)), title: '复制该任务的分享链接' }, svgIcon('copy'), '复制任务链接')));

    return h('article', { class: 'quest-card' + (done ? ' is-done' : state === 'ready' ? ' is-ready' : ' is-locked') + (expanded ? ' is-open' : '') + (target ? ' is-target' : ''), dataset: { qid: q.id }, id: 'q-' + q.id },
      head, summary, h('div', { class: 'q-detail', id: bodyId, hidden: !expanded }, detailKids));
  }

  /* ---------- G4：任务 2.0（树形 / 列表视图、上一 / 下一任务） ---------- */
  function questGlobalOrder(st) {
    const out = [];
    for (const cid of st.qm.chapterOrder) {
      for (const q of (st.qm.chapterQuests.get(cid) || [])) out.push(q);
    }
    return out;
  }

  function currentQuestIndex(st, order) {
    if (questsUi.targetId) {
      const pos = order.findIndex((q) => q.id === questsUi.targetId);
      if (pos >= 0) return pos;
    }
    const cq = st.qm.chapterQuests.get(questsUi.chapterId) || [];
    if (cq.length) return order.indexOf(cq[0]);
    return -1;
  }

  function updateQuestNav(st) {
    const prev = $('#g4-quest-prev');
    const next = $('#g4-quest-next');
    if (!prev && !next) return;
    const order = questGlobalOrder(st);
    const pos = currentQuestIndex(st, order);
    if (prev) prev.disabled = pos <= 0;
    if (next) next.disabled = pos < 0 || pos >= order.length - 1;
  }

  function syncQuestViewButtons() {
    for (const btn of $$('[data-g4-quest-view]')) {
      const on = btn.getAttribute('data-g4-quest-view') === questsUi.view;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('is-active', on);
    }
  }

  /** 任务页视图切换放在页头（DOM 顺序早于侧栏章节树，便于操作与测试定位）；上一 / 下一放在工具栏。 */
  function ensureQuestViewControls() {
    const head = $('.quests-head') || $('.quests-layout');
    if (head && !$('#g4-quest-viewbar')) {
      const bar = h('div', { class: 'g4-quest-viewbar', id: 'g4-quest-viewbar', role: 'group', 'aria-label': '任务视图切换' },
        h('span', { class: 'g4-quest-viewbar-label' }, '视图'),
        h('button', { type: 'button', class: 'btn btn-sm', 'data-g4-quest-view': 'tree' }, '树形'),
        h('button', { type: 'button', class: 'btn btn-sm', 'data-g4-quest-view': 'list' }, '列表'));
      head.appendChild(bar);
    }
    const toolbar = $('.quest-toolbar');
    if (toolbar && !$('#g4-quest-nav')) {
      toolbar.appendChild(h('div', { class: 'g4-quest-nav', id: 'g4-quest-nav', role: 'group', 'aria-label': '任务跳转' },
        h('button', { type: 'button', id: 'g4-quest-prev', class: 'btn btn-sm', 'data-g4-quest-nav': 'prev', disabled: true }, '上一任务'),
        h('button', { type: 'button', id: 'g4-quest-next', class: 'btn btn-sm', 'data-g4-quest-nav': 'next', disabled: true }, '下一任务')));
    }
    syncQuestViewButtons();
  }

  function renderQuestList(st) {
    const listEl = $('#quest-list');
    if (!listEl) return;
    const all = st.qm.chapterQuests.get(questsUi.chapterId) || [];
    const tokens = questsUi.query ? questsUi.query.split(/\s+/).filter(Boolean) : [];
    const filtering = tokens.length > 0 || questsUi.incomplete;
    const filtered = [];
    for (const q of all) {
      if (questsUi.incomplete && st.doneSet.has(q.id)) continue;
      if (tokens.length) { const hay = questHaystack(q); if (!tokens.every((t) => hay.includes(t))) continue; }
      filtered.push(q);
    }
    const countEl = $('#quest-filter-count');
    if (countEl) countEl.textContent = filtering ? ('显示 ' + filtered.length + ' / ' + all.length + ' 项') : ('本章 ' + all.length + ' 项');
    const emptyEl = $('#quest-empty');
    if (emptyEl) {
      emptyEl.hidden = filtered.length > 0;
      if (!filtered.length) {
        const t = $('#quest-empty-title'), m = $('#quest-empty-msg'), c = $('#quest-empty-clear');
        if (t) t.textContent = all.length === 0 ? '本章暂无任务' : '没有符合条件的任务';
        if (m) m.textContent = all.length === 0 ? '这个章节还没有任务记录。' : '试试缩短关键词，或取消「只看未完成」。';
        if (c) c.hidden = !filtering;
      }
    }
    listEl.className = 'quest-list ' + (questsUi.view === 'tree' ? 'is-tree-view' : 'is-list-view');
    if (questsUi.view === 'tree' && filtered.length) {
      const byId = new Map(filtered.map((q) => [q.id, q]));
      const children = new Map();
      const hasParent = new Set();
      for (const q of filtered) {
        for (const dep of (q.deps || [])) {
          if (!byId.has(dep)) continue;
          let arr = children.get(dep);
          if (!arr) { arr = []; children.set(dep, arr); }
          arr.push(q);
          hasParent.add(q.id);
        }
      }
      const visited = new Set();
      const branch = (q, depth) => {
        if (!q || visited.has(q.id) || depth > 30) return null;
        visited.add(q.id);
        const li = h('li', { class: 'quest-tree-node', dataset: { depth: String(depth) } }, questCard(q, st));
        const kids = (children.get(q.id) || []).filter((x) => !visited.has(x.id));
        if (kids.length) li.appendChild(h('ul', { class: 'quest-tree-children' }, kids.map((x) => branch(x, depth + 1))));
        return li;
      };
      const roots = filtered.filter((q) => !hasParent.has(q.id));
      const items = roots.map((q) => branch(q, 0)).filter(Boolean);
      for (const q of filtered) { if (!visited.has(q.id)) { const b = branch(q, 0); if (b) items.push(b); } }
      listEl.replaceChildren(
        h('p', { class: 'quest-tree-hint' }, '树形视图 · 按前置关系展开 · 共 ' + filtered.length + ' 个任务'),
        h('ul', { class: 'quest-tree' }, items));
    } else {
      const frag = document.createDocumentFragment();
      for (const q of filtered) frag.appendChild(questCard(q, st));
      listEl.replaceChildren(frag);
    }
    updateQuestNav(st);
  }

  function toggleQuestCard(qid) {
    const card = document.getElementById('q-' + qid);
    if (!card) return;
    const open = questsUi.expanded.has(qid);
    if (open) questsUi.expanded.delete(qid); else questsUi.expanded.add(qid);
    card.classList.toggle('is-open', !open);
    const body = card.querySelector('.q-detail');
    if (body) body.hidden = open;
    const head = card.querySelector('.quest-card-head');
    if (head) head.setAttribute('aria-expanded', String(!open));
  }

  function setRefreshMsg(text, kind) {
    const el = $('#quest-refresh-msg');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-ok', kind === 'ok');
    el.classList.toggle('is-err', kind === 'err');
  }

  /** 按钮：POST ./api/refresh-progress → 成功后 no-store 重读 progress.json → 重绘。 */
  let refreshingProgress = false;
  async function refreshProgressFromServer() {
    if (refreshingProgress) return;
    refreshingProgress = true;
    const btn = $('#btn-refresh-progress');
    const label = btn ? btn.querySelector('span') : null;
    const tech = $('#quest-refresh-tech');
    if (tech) { tech.hidden = true; tech.replaceChildren(); }
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
    if (label) label.textContent = '刷新中…';
    setRefreshMsg('正在请求服务刷新存档进度…', '');
    let timer = null;
    try {
      const ctrl = new AbortController();
      timer = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 30000);
      let res;
      try {
        res = await fetch(new URL('api/refresh-progress', document.baseURI).href, {
          method: 'POST', headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal
        });
      } catch (e) {
        const err = new Error(e && e.name === 'AbortError' ? '等待服务响应超过 30 秒' : '无法连接本地服务');
        err.kind = e && e.name === 'AbortError' ? 'timeout' : 'network';
        err.path = 'api/refresh-progress';
        throw err;
      } finally { if (timer) { clearTimeout(timer); timer = null; } }
      let payload = null;
      try { payload = await res.json(); } catch (e) { payload = null; }
      if (!res.ok || (payload && payload.ok === false)) {
        const err = new Error((payload && (payload.error || payload.message)) || ('服务返回 HTTP ' + res.status));
        err.kind = 'refresh'; err.status = res.status; err.path = 'api/refresh-progress';
        throw err;
      }
      setRefreshMsg('服务已刷新，正在重新读取进度…', 'ok');
      await load('progress', { force: true });
      applyProgressUpdate();
      const p = RES.progress.data;
      const done = p && Array.isArray(p.completed) ? p.completed.length : null;
      setRefreshMsg((payload && payload.message ? payload.message + ' · ' : '') + (done != null ? '已完成 ' + done + ' 项' : '进度已更新'), 'ok');
      toast('存档进度已刷新' + (done != null ? '（' + done + ' 项）' : ''), 'ok');
    } catch (e) {
      // 失败提示说人话；HTTP 状态、接口路径、原始异常收进默认收起的技术细节折叠区。
      let userMsg = '刷新存档进度失败。' + playerError(e);
      if (e && e.kind === 'refresh' && e.message && hasCJK(e.message)) userMsg = '刷新存档进度失败。' + e.message;
      setRefreshMsg(userMsg, 'err');
      toast('刷新存档进度失败，请稍后重试', 'err');
      if (tech) {
        tech.hidden = false;
        tech.replaceChildren(techDetails(e) || h('span', null, String((e && e.message) || e)));
      }
    } finally {
      refreshingProgress = false;
      if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); }
      if (label) label.textContent = '刷新存档进度';
    }
  }

  async function reloadProgress() {
    try {
      await load('progress', { force: true });
      applyProgressUpdate();
      toast('存档进度已重新读取', 'ok');
    } catch (e) {
      applyProgressUpdate();
      toast('读取存档进度失败。' + playerError(e), 'err');
    }
  }

  /** progress.json 更新后，按当前路由重绘相关区域（任务页 / 物品页相关任务 / 欢迎区）。 */
  function applyProgressUpdate() {
    try {
      if (route.tab === 'quests' && !$('#quests-app').hidden && RES.quests.data) renderQuestsAll();
      if (route.tab === 'items') {
        if (route.itemId) updateRelatedQuestStates();
        else if (!$('#items-welcome').hidden) fillWelcomeProgress();
      }
    } catch (e) { console.error('[applyProgressUpdate]', e); }
  }

  async function onQuestsRoute(r, seq, prev) {
    const loading = $('#quests-loading'), errEl = $('#quests-error'), app = $('#quests-app');
    loading.hidden = false; errEl.hidden = true; app.hidden = true;
    setRefreshMsg('', '');
    const refreshTech = $('#quest-refresh-tech'); if (refreshTech) { refreshTech.hidden = true; refreshTech.replaceChildren(); }
    let qm;
    try {
      const [qRes] = await Promise.all([load('quests'), load('progress').catch(() => null), load('index').catch(() => null)]);
      qm = qRes;
    } catch (e) {
      if (seq !== routeSeq) return;
      loading.hidden = true; errEl.hidden = false;
      $('#quests-error-msg').textContent = '任务数据暂时读不到，无法显示任务路线。' + playerError(e);
      const hintEl = $('#quests-error-hint');
      hintEl.textContent = hintFor(e) || '';
      const td = techDetails(e); if (td) hintEl.appendChild(td);
      return;
    }
    if (seq !== routeSeq) return;

    let qid = r.questId || (r.query && r.query.get('quest')) || null;
    let cid = r.chapterId || null;
    let notice = '';
    if (qid && qm.quests.has(qid)) {
      const actual = qm.chapterOf.get(qid);
      if (actual) cid = actual;
    } else if (qid) {
      notice = '未找到这次要打开的任务，已为你打开对应章节。';
    }
    if (cid && !qm.chapters.has(cid)) {
      if (!qid) notice = '未找到这次要打开的章节，已为你打开默认章节。';
      cid = null;
    }
    if (!cid) {
      const st0 = questStats();
      cid = (questsUi.chapterId && qm.chapters.has(questsUi.chapterId)) ? questsUi.chapterId : (firstIncompleteChapter(qm, st0.doneSet) || qm.chapterOrder[0] || null);
    }
    if (!cid || !qm.chapters.has(cid)) {
      loading.hidden = true; app.hidden = true; errEl.hidden = false;
      $('#quests-error-msg').textContent = '任务数据里没有任何章节或任务。';
      $('#quests-error-hint').textContent = '如果数据正在生成，请稍后点「重新加载」。';
      return;
    }
    loading.hidden = true; errEl.hidden = true; app.hidden = false;

    const targetQid = qid && qm.quests.has(qid) ? qid : null;
    const canonical = questHash(cid, targetQid);
    if (location.hash !== canonical) {
      try { history.replaceState(null, '', canonical); route = parseHash(); } catch (e) { /* 保持当前 hash 也能正常显示 */ }
    }
    const chapterChanged = questsUi.chapterId !== cid;
    questsUi.chapterId = cid;
    if (chapterChanged || targetQid) resetQuestFilters();
    const gid = qm.chapterGroup.get(cid);
    if (gid) questsUi.collapsedGroups.delete(gid);
    questsUi.targetId = targetQid;
    if (targetQid) questsUi.expanded.add(targetQid);
    renderQuestsAll();
    if (notice) toast(notice, '');

    if (targetQid) {
      const key = targetQid;
      requestAnimationFrame(() => {
        if (routeSeq !== seq) return;
        const card = document.getElementById('q-' + key);
        if (!card) return;
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        card.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
        const btn = card.querySelector('.quest-card-head');
        if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) { try { btn.focus(); } catch (e2) {} } }
      });
    } else if (!prev || prev.tab !== 'quests') {
      window.scrollTo(0, 0);
    } else if (chapterChanged) {
      requestAnimationFrame(() => {
        if (routeSeq !== seq) return;
        const head = $('#chapter-head');
        if (head) window.scrollTo(0, Math.max(0, head.getBoundingClientRect().top + window.scrollY - 78));
      });
    }
  }

  /* ======================================================================
   * 5. 饰品推荐 / 路线指南 / 关于
   * ====================================================================== */
  const CONF_LABEL = { high: '高可信', medium: '中可信', low: '参考' };
  const textOf = (v) => (typeof v === 'string' ? v : (v == null ? '' : String(v)));
  const isHttpUrl = (u) => /^https?:\/\//i.test(String(u || ''));

  /* 以下归一化函数尽量泛化：真实数据的字段是 routes / stages / items / why / slot / sources，
     同时兼容 categories、cards、reason、sections、字符串条目等常见变体。 */
  function normalizeAccItem(it) {
    if (it == null) return null;
    if (typeof it === 'string') return { name: it, id: '', slot: '', why: '' };
    if (typeof it !== 'object') return null;
    const id = textOf(it.id || it.item || it.itemId || '').trim();
    const name = textOf(it.name || it.label || it.title || it.cn || id) || id;
    const why = textOf(it.why || it.reason || it.note || it.desc || it.description || it.comment || '');
    const slot = textOf(it.slot || it.position || it.pos || '');
    return { name, id, why, slot };
  }
  function normalizeAccTips(v) {
    return asArray(v).map((t) => {
      if (t == null) return '';
      if (typeof t === 'string') return t;
      if (typeof t === 'object') return textOf(t.text || t.tip || t.note || t.content || t.desc || '');
      return String(t);
    }).filter(Boolean);
  }
  function normalizeSource(s, i) {
    if (s == null) return null;
    if (typeof s === 'string') {
      return { id: 's' + (i + 1), title: s, url: isHttpUrl(s) ? s : '', version: '', type: '', credibility: '', note: '', accessed: '' };
    }
    if (typeof s !== 'object') return null;
    const url = textOf(s.url || s.href || s.link || '').trim();
    return {
      id: textOf(s.id) || ('s' + (i + 1)),
      title: textOf(s.title || s.name || s.label || url) || ('来源 ' + (i + 1)),
      url,
      version: textOf(s.version || ''),
      type: textOf(s.type || s.kind || ''),
      credibility: textOf(s.credibility || ''),
      note: textOf(s.note || s.desc || s.description || ''),
      accessed: textOf(s.accessed || s.accessDate || s.date || '')
    };
  }
  function normalizeSources(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map((s, i) => normalizeSource(s, i)).filter(Boolean);
    if (typeof raw === 'object') {
      if (raw.url || raw.title || raw.name) return [normalizeSource(raw, 0)].filter(Boolean);
      return Object.keys(raw).map((k, i) => {
        const v = raw[k];
        if (v && typeof v === 'object') return normalizeSource(Object.assign({ id: k }, v), i);
        return normalizeSource({ id: k, title: String(k), url: typeof v === 'string' ? v : '' }, i);
      }).filter(Boolean);
    }
    return [];
  }
  function normalizeSlotGuide(raw) {
    return asArray(raw).map((sg) => {
      if (sg == null) return null;
      if (typeof sg === 'string') return { slot: sg, note: '', items: [] };
      if (typeof sg !== 'object') return null;
      const items = asArray(sg.items || sg.recommendations || sg.entries).map(normalizeAccItem).filter(Boolean);
      return {
        slot: textOf(sg.slot || sg.name || sg.title || sg.label) || '饰品栏位',
        note: textOf(sg.note || sg.desc || sg.description || sg.tip || ''),
        items
      };
    }).filter(Boolean);
  }
  function normalizeOverview(raw) {
    const v = raw.stageOverview || raw.overview || null;
    return asArray(v).map((o) => {
      if (o == null) return null;
      if (typeof o === 'string') return { title: o, text: '' };
      if (typeof o !== 'object') return null;
      return {
        title: textOf(o.title || o.name || o.stage || o.label) || '阶段',
        text: textOf(o.summary || o.desc || o.description || o.focus || o.text || o.goal || '')
      };
    }).filter(Boolean);
  }
  function normalizeAccessories(raw) {
    let src = raw;
    if (Array.isArray(raw)) src = { categories: raw };
    else if (!raw || typeof raw !== 'object') src = {};

    let routesIn = null;
    for (const key of ['routes', 'categories', 'sections', 'builds', 'recommendations']) {
      const v = src[key];
      if (Array.isArray(v)) { routesIn = v; break; }
      if (v && typeof v === 'object') {
        routesIn = Object.keys(v).map((k) => {
          const it = v[k];
          return (it && typeof it === 'object' && !Array.isArray(it)) ? Object.assign({ id: k, name: it.name || it.title || k }, it) : { id: k, name: k, items: it };
        });
        break;
      }
    }
    routesIn = Array.isArray(routesIn) ? routesIn : [];
    const routes = [];
    for (let i = 0; i < routesIn.length; i++) {
      const r = routesIn[i];
      if (r == null) continue;
      if (typeof r === 'string') {
        routes.push({ id: 'route-' + i, name: r, summary: '', confidence: '', versionNote: '', tags: [], sourceIds: [], stages: [] });
        continue;
      }
      if (typeof r !== 'object') continue;
      const stages = [];
      const stagesIn = asArray(r.stages);
      for (let j = 0; j < stagesIn.length; j++) {
        const st = stagesIn[j];
        if (!st || typeof st !== 'object') continue;
        stages.push({
          name: textOf(st.name || st.title || st.stage || st.label) || ('阶段 ' + (j + 1)),
          goal: textOf(st.goal || st.purpose || st.subtitle || st.desc || st.description || st.summary || ''),
          items: asArray(st.items || st.cards || st.recommendations || st.entries).map(normalizeAccItem).filter(Boolean),
          tips: normalizeAccTips(st.tips || st.notes || st.advice)
        });
      }
      if (!stages.length) {
        const items = asArray(r.items || r.cards || r.recommendations || r.entries).map(normalizeAccItem).filter(Boolean);
        const tips = normalizeAccTips(r.tips || r.notes);
        if (items.length || tips.length) stages.push({ name: textOf(r.stageTitle || r.stageName) || '推荐搭配', goal: '', items, tips });
      }
      routes.push({
        id: textOf(r.id) || ('route-' + i),
        name: textOf(r.name || r.title || r.label || r.labelName) || ('推荐路线 ' + (i + 1)),
        summary: textOf(r.summary || r.desc || r.description || r.intro || r.lead || ''),
        confidence: textOf(r.confidence || r.level || '').toLowerCase(),
        versionNote: textOf(r.versionNote || r.version || r.note || ''),
        tags: asArray(r.tags || r.keywords).map(textOf).filter(Boolean),
        sourceIds: asArray(r.sourceIds || r.sources || r.sourceRefs).map(textOf).filter(Boolean),
        stages
      });
    }
    return {
      title: textOf(src.title || '饰品推荐'),
      subtitle: textOf(src.subtitle || src.lead || src.description || '按职业 / 流派查看不同阶段的饰品搭配建议。'),
      note: textOf(src.note || ''),
      disclaimer: textOf(src.disclaimer || ''),
      version: textOf(src.version || ''),
      updatedAt: textOf(src.updatedAt || src.updated_at || src.date || ''),
      generatedAt: textOf(src.generatedAt || ''),
      routes,
      generalTips: normalizeAccTips(src.generalTips || src.tips || src.general || src.notes),
      slotGuide: normalizeSlotGuide(src.slotGuide || src.slotGuides || src.slots),
      overview: normalizeOverview(src),
      sources: normalizeSources(src.sources || src.references || src.refs)
    };
  }
  function applyAccessoryData(raw) {
    const a = normalizeAccessories(raw);
    accUi.data = a;
    accUi.routes = a.routes;
    accUi.sources = a.sources;
    accUi.generalTips = a.generalTips;
    accUi.stageOverview = a.overview;
    accUi.slotGuide = a.slotGuide;
    if (accUi.active >= a.routes.length) accUi.active = 0;
    return a;
  }

  /** 社区资料里少量中英混写的行话，展示前做温和的中文化（不改动原始数据文件）。 */
  function polishLoreText(s) {
    return String(s == null ? '' : s)
      .replace(/可信度\s*low/gi, '可信度较低')
      .replace(/可信度\s*high/gi, '可信度较高')
      .replace(/可信度\s*medium/gi, '可信度中等')
      .replace(/物品\s*id\b/gi, '物品 ID')
      .replace(/slotGuide/g, '栏位速查')
      .replace(/引用进\s*route/g, '引用进路线推荐')
      .replace(/\s*\bdebuff\b\s*/gi, '减益')
      .replace(/\s*\bbuff\b\s*/gi, '增益')
      .replace(/\s*\bBoss\b\s*/gi, '首领')
      .replace(/\bDPS\b/g, '输出')
      .replace(/\bCD\b/g, '冷却')
      .replace(/\s+vs\s+/gi, ' 对比 ');
  }

  /** 路线正文：先做行话中文化，再把裸路线 id（如 warrior）换成对应路线名，避免正文里出现数据键。 */
  function polishAccRouteText(s) {
    let t = polishLoreText(s);
    for (const r of (accUi.routes || [])) {
      if (!r.id || !/[A-Za-z]/.test(r.id)) continue;
      const esc = r.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp('(^|[^A-Za-z0-9_-])' + esc + '(?![A-Za-z0-9_-])', 'g');
      t = t.replace(re, (m, pre) => pre + '「' + r.name + '」');
    }
    return t;
  }

  function fillAccStatic(a) {
    const setT = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    setT('#acc-title', a.title);
    setT('#acc-lead', a.subtitle);
    const noteEl = $('#acc-note');
    if (noteEl) {
      const extra = [polishLoreText(a.note), polishLoreText(a.disclaimer)].filter(Boolean).join(' ');
      noteEl.textContent = extra;
      noteEl.hidden = !extra;
    }
    const meta = $('#acc-meta');
    if (meta) {
      const chips = [];
      if (a.version) chips.push(h('span', { class: 'chip chip-gold' }, h('b', null, '版本'), a.version));
      if (a.updatedAt || a.generatedAt) chips.push(h('span', { class: 'chip' }, h('b', null, '更新'), a.updatedAt || a.generatedAt));
      chips.push(h('span', { class: 'chip' }, h('b', null, '推荐路线'), String(a.routes.length)));
      if (a.sources.length) chips.push(h('span', { class: 'chip' }, h('b', null, '参考来源'), String(a.sources.length)));
      if (a.slotGuide.length) chips.push(h('span', { class: 'chip' }, h('b', null, '饰品栏位'), String(a.slotGuide.length)));
      meta.replaceChildren(...chips);
    }
  }

  function renderAccTabs() {
    const tabs = $('#acc-cats');
    if (!tabs) return;
    const routes = accUi.routes || [];
    tabs.hidden = routes.length === 0;
    tabs.replaceChildren(...routes.map((r, i) => {
      const conf = r.confidence && CONF_LABEL[r.confidence] ? r.confidence : '';
      const on = i === accUi.active;
      return h('button', {
        type: 'button', class: 'cat-tab' + (on ? ' is-active' : ''), role: 'tab', id: 'acc-tab-' + i,
        'aria-selected': on ? 'true' : 'false', 'aria-controls': 'acc-route', tabindex: on ? '0' : '-1',
        dataset: { accTab: String(i) }
      },
        h('span', { class: 'tab-idx', 'aria-hidden': 'true' }, pad2(i + 1)),
        conf ? h('span', { class: 'conf-dot' + (conf === 'high' ? '' : ' is-' + conf), 'aria-hidden': 'true' }) : null,
        h('span', null, r.name));
    }));
  }

  function renderAccRoute() {
    const box = $('#acc-route');
    if (!box) return;
    const routes = accUi.routes || [];
    const r = routes[accUi.active];
    if (!r) { box.replaceChildren(); box.removeAttribute('aria-labelledby'); return; }
    box.setAttribute('aria-labelledby', 'acc-tab-' + accUi.active);
    const sources = accUi.sources || [];
    const srcIndex = new Map(sources.map((s, i) => [s.id, i + 1]));
    const conf = r.confidence && CONF_LABEL[r.confidence] ? r.confidence : '';
    const intro = h('section', { class: 'panel route-intro', 'aria-label': r.name + ' 简介' },
      h('div', { class: 'route-intro-head' },
        h('h2', { class: 'route-name' }, r.name),
        conf ? h('span', { class: 'conf-badge is-' + conf, title: '攻略来源的可靠程度，仅供参考' }, CONF_LABEL[conf]) : null),
      r.summary ? h('p', { class: 'route-summary' }, polishAccRouteText(r.summary)) : null,
      r.tags.length ? h('div', { class: 'route-tags' }, r.tags.map((t) => h('span', { class: 'chip' }, '#' + t))) : null,
      r.versionNote ? h('p', { class: 'route-vnote' }, polishAccRouteText(r.versionNote)) : null,
      r.sourceIds.length ? h('p', { class: 'route-refs' }, '来源：', r.sourceIds.map((sid) => h('button', {
        type: 'button', class: 'src-ref', 'data-scroll-to': 'acc-sources', title: '查看参考来源列表', 'aria-label': '查看参考来源 ' + (srcIndex.get(sid) || sid)
      }, String(srcIndex.get(sid) || sid)))) : null);

    const stageCards = r.stages.map((st, j) => {
      const items = st.items.map((it) => {
        let iconEntry = null;
        if (it.id) {
          const found = RES.index.data ? RES.index.data.byId.get(it.id) : null;
          iconEntry = found || { id: it.id, name: it.name, ns: nsOf(it.id), icon: '' };
        }
        return h('div', { class: 'acc-item' },
          h('div', { class: 'acc-item-head' },
            h('span', { class: 'acc-item-name' }, it.name),
            it.slot ? h('span', { class: 'acc-slot' }, it.slot) : null),
          it.why ? h('p', { class: 'acc-item-why' }, polishLoreText(it.why)) : null,
          it.id ? h('a', { class: 'acc-item-link', href: hashForItem(it.id), title: '查看物品：' + it.name },
            iconEntry ? iconEl(iconEntry, 20) : null,
            h('span', null, '查看物品')) : null);
      });
      return h('section', { class: 'panel stage-card' },
        h('div', { class: 'stage-head' },
          h('span', { class: 'stage-num', 'aria-hidden': 'true' }, pad2(j + 1)),
          h('div', { class: 'stage-headtext' },
            h('h3', { class: 'stage-name' }, st.name),
            st.goal ? h('p', { class: 'stage-goal' }, polishLoreText(st.goal)) : null)),
        items.length ? h('div', { class: 'acc-items' }, items) : h('p', { class: 'related-empty' }, '这个阶段暂无具体饰品推荐。'),
        st.tips.length ? h('ul', { class: 'stage-tips' }, st.tips.map((t) => h('li', null, polishLoreText(t)))) : null);
    });
    const stageWrap = h('div', { class: 'stage-list' });
    box.replaceChildren(intro, stageWrap);
    const token = ++accRouteRenderToken;
    const aSeq = routeSeq;
    if (!stageCards.length) {
      stageWrap.appendChild(h('div', { class: 'panel stage-card' }, h('p', { class: 'related-empty' }, '这条路线暂时没有阶段推荐。')));
      return;
    }
    /* G5 性能：阶段卡（实测最多 4 张、上万节点）一次性 replaceChildren 会产生 >180ms 长任务。
       逐张用宏任务插入；换路线 / 换 tab 时令牌失效，旧定时器不会写进新 DOM。 */
    let si = 0;
    const putStage = () => {
      if (token !== accRouteRenderToken || aSeq !== routeSeq) return;
      stageWrap.appendChild(stageCards[si++]);
      if (si < stageCards.length) setTimeout(putStage, 0);
    };
    putStage();
  }

  function renderAccGeneral(a) {
    const box = $('#acc-general');
    if (!box) return;
    const kids = [];
    if (a.generalTips.length) {
      kids.push(h('section', { class: 'panel' },
        h('h2', { class: 'section-title' }, svgIcon('sparkle'), '通用建议'),
        h('ul', { class: 'general-tips' }, a.generalTips.map((t) => h('li', null, polishLoreText(t))))));
    }
    if (a.overview.length) {
      kids.push(h('section', { class: 'panel' },
        h('h2', { class: 'section-title' }, svgIcon('compass'), '阶段总览'),
        h('div', { class: 'overview-grid' }, a.overview.map((o) => h('div', { class: 'overview-card' },
          h('div', { class: 'slot-name' }, polishLoreText(o.title)),
          o.text ? h('p', { class: 'slot-note' }, polishLoreText(o.text)) : null)))));
    }
    let slotWrap = null, slotCards = null;
    if (a.slotGuide.length) {
      slotWrap = h('div', { class: 'slot-guide' });
      kids.push(h('section', { class: 'panel' },
        h('h2', { class: 'section-title' }, svgIcon('gem'), '饰品栏位总表'),
        h('p', { class: 'inline-note' }, '按饰品栏位整理的常见选择，共 ' + a.slotGuide.length + ' 个栏位，供搭配时参考；带链接的名称可点击查看物品详情。'),
        slotWrap));
      slotCards = a.slotGuide.map((sg) => {
        const items = sg.items.map((it) => {
          if (it.id) {
            const found = RES.index.data ? RES.index.data.byId.get(it.id) : null;
            return h('a', { class: 'slot-item', href: hashForItem(it.id), title: (it.why ? polishLoreText(it.why) + ' · ' : '') + it.name },
              iconEl(found || { id: it.id, name: it.name, ns: nsOf(it.id), icon: '' }, 16),
              h('span', null, it.name));
          }
          return h('span', { class: 'slot-item is-plain', title: it.why || it.name }, h('span', null, it.name));
        });
        return h('div', { class: 'slot-card' },
          h('div', { class: 'slot-name' }, polishLoreText(sg.slot)),
          sg.note ? h('p', { class: 'slot-note' }, polishLoreText(sg.note)) : null,
          items.length ? h('div', { class: 'slot-items' }, items) : null);
      });
    }
    box.replaceChildren(...kids);
    const token = ++accGeneralRenderToken;
    if (!slotWrap || !slotCards || !slotCards.length) return;
    /* G5 性能：60 个栏位 ~1600 个节点分 4 张一批用宏任务插入，避免一次性 >150ms 的长任务。 */
    const aSeq = routeSeq;
    let gi = 0;
    const putSlots = () => {
      if (token !== accGeneralRenderToken || aSeq !== routeSeq) return;
      const end = Math.min(gi + 4, slotCards.length);
      for (; gi < end; gi++) slotWrap.appendChild(slotCards[gi]);
      if (gi < slotCards.length) setTimeout(putSlots, 0);
    };
    putSlots();
  }

  /** 社区来源的类型 / 可信度中文标签（未知值原样回退；unavailable 视为不展示）。 */
  const SOURCE_KIND_LABEL = { 'mcmod-post': 'MC百科攻略帖', 'mcmod-modpack': 'MC百科整合包', 'qq-channel': 'QQ 频道', unavailable: '' };
  const SOURCE_CRED_LABEL = { high: '高可信', medium: '中可信', low: '低可信', unavailable: '' };

  function sourceItems(sources) {
    return sources.map((s) => {
      const li = h('li', null);
      if (isHttpUrl(s.url)) li.appendChild(h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title || s.url));
      else li.appendChild(h('span', null, s.title || '（未命名来源）'));
      const kindLabel = SOURCE_KIND_LABEL[s.type] === undefined ? '社区来源' : SOURCE_KIND_LABEL[s.type];
      if (kindLabel) { li.appendChild(document.createTextNode(' ')); li.appendChild(h('span', { class: 'source-kind' }, kindLabel)); }
      const credLabel = SOURCE_CRED_LABEL[s.credibility] === undefined ? '' : SOURCE_CRED_LABEL[s.credibility];
      const meta = [s.version, credLabel, s.accessed ? '访问于 ' + s.accessed : ''].filter(Boolean).join(' · ');
      if (s.note || meta) {
        let txt = '';
        if (s.note) txt += '— ' + polishLoreText(s.note);
        if (meta) txt += (txt ? ' ' : '— ') + '（' + meta + '）';
        li.appendChild(h('span', { class: 'source-note' }, txt));
      }
      return li;
    });
  }

  function renderAccSources(a) {
    const wrap = $('#acc-sources-wrap'), list = $('#acc-sources');
    if (!wrap || !list) return;
    if (!a.sources.length) { wrap.hidden = true; list.replaceChildren(); return; }
    wrap.hidden = false;
    list.replaceChildren(...sourceItems(a.sources));
  }

  function renderAccessories() {
    const raw = RES.accessories.data;
    if (!raw) return;
    const app = $('#acc-app'), empty = $('#acc-empty'), errEl = $('#acc-error'), loading = $('#acc-loading');
    const a = applyAccessoryData(raw);
    const hasContent = a.routes.length || a.generalTips.length || a.slotGuide.length || a.overview.length || a.sources.length;
    if (loading) loading.hidden = true;
    if (errEl) errEl.hidden = true;
    if (!hasContent) {
      if (app) app.hidden = true;
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    if (app) app.hidden = false;
    fillAccStatic(a);
    renderAccTabs();
    renderAccRoute();
    renderAccGeneral(a);
    renderAccSources(a);
  }

  function selectAccRoute(i) {
    if (!(i >= 0 && i < (accUi.routes || []).length)) return;
    accUi.active = i;
    const tabs = $('#acc-cats');
    if (tabs) {
      const list = $$('.cat-tab', tabs);
      list.forEach((b, k) => {
        const on = k === i;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
    }
    renderAccRoute();
    const routeEl = $('#acc-route');
    if (routeEl) {
      const top = routeEl.getBoundingClientRect().top + window.scrollY - 84;
      if (window.scrollY > top) window.scrollTo(0, Math.max(0, top));
    }
  }

  async function onAccessoriesRoute(seq, prev) {
    const loading = $('#acc-loading'), errEl = $('#acc-error'), empty = $('#acc-empty'), app = $('#acc-app');
    if (loading) loading.hidden = false;
    if (errEl) errEl.hidden = true;
    if (empty) empty.hidden = true;
    if (app) app.hidden = true;
    let err = null;
    try {
      await Promise.all([load('accessories'), load('index').catch(() => null)]);
    } catch (e) { err = e; }
    if (seq !== routeSeq) return;
    if (loading) loading.hidden = true;
    document.title = '饰品推荐 · 勇者之章Ⅲ 图鉴';
    if (!RES.accessories.data) {
      if (app) app.hidden = true;
      if (err && err.status === 404) {
        if (empty) empty.hidden = false;
      } else {
        if (errEl) errEl.hidden = false;
        const m = $('#acc-error-msg');
        if (m) {
          m.textContent = '饰品推荐数据暂时读不到。' + (err ? playerError(err) : '');
          const td = techDetails(err); if (td) m.appendChild(td);
        }
      }
      return;
    }
    renderAccessories();
    if (err) toast('饰品推荐刷新失败，显示的是上一次的内容。' + (err ? playerError(err) : ''), 'err');
    if (!prev || prev.tab !== 'accessories') window.scrollTo(0, 0);
  }

  /* ---------- 路线指南 ---------- */
  function guidePhases(raw) {
    const src = Array.isArray(raw) ? { phases: raw } : (raw && typeof raw === 'object' ? raw : {});
    const phaseArr = asArray(src.phases || src.stages || src.steps || src.sections).filter((p) => p && typeof p === 'object');
    const phases = phaseArr.map((p, i) => ({
      name: textOf(p.name || p.title || p.phase || p.label) || ('阶段 ' + (i + 1)),
      subtitle: textOf(p.subtitle || p.sub || p.tagline || ''),
      desc: textOf(p.desc || p.description || p.summary || p.text || p.intro || ''),
      goals: asArray(p.goals || p.objectives || p.aims).map(textOf).filter(Boolean),
      tips: normalizeAccTips(p.tips || p.notes || p.advice),
      items: asArray(p.items || p.recommendations).map((it) => {
        if (it == null) return null;
        if (typeof it === 'string') return { name: it, id: '', why: '' };
        if (typeof it !== 'object') return null;
        const id = textOf(it.id || it.item || it.itemId || '').trim();
        return { name: textOf(it.name || it.label || id) || id, id, why: textOf(it.why || it.reason || it.note || it.desc || '') };
      }).filter(Boolean)
    }));
    return { src, phases };
  }

  function renderGuide(raw) {
    const app = $('#guide-app'), empty = $('#guide-empty'), errEl = $('#guide-error'), loading = $('#guide-loading');
    const { src, phases } = guidePhases(raw);
    if (loading) loading.hidden = true;
    if (!phases.length) {
      if (app) app.hidden = true;
      if (errEl) errEl.hidden = true;
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    if (errEl) errEl.hidden = true;
    if (app) app.hidden = false;

    const title = textOf(src.title || src.name) || '路线指南';
    const lead = textOf(src.subtitle || src.summary || src.description || src.lead || '') || ('按阶段整理的通关路线与关键提示，共 ' + phases.length + ' 个阶段。');
    const tEl = $('#guide-title'), lEl = $('#guide-lead');
    if (tEl) tEl.textContent = title;
    if (lEl) lEl.textContent = lead;
    const note = textOf(src.note || '');
    const notice = $('#guide-notice'), noteEl = $('#guide-note');
    if (notice && noteEl) {
      noteEl.textContent = polishLoreText(note);
      notice.hidden = !note;
    }
    const sources = normalizeSources(src.sources || src.references || src.refs);
    const meta = $('#guide-meta');
    if (meta) {
      const chips = [h('span', { class: 'chip chip-gold' }, h('b', null, '阶段'), String(phases.length))];
      if (src.version) chips.push(h('span', { class: 'chip' }, h('b', null, '版本'), textOf(src.version)));
      if (src.updatedAt || src.generatedAt) chips.push(h('span', { class: 'chip' }, h('b', null, '更新'), textOf(src.updatedAt || src.generatedAt)));
      if (sources.length) chips.push(h('span', { class: 'chip' }, h('b', null, '来源'), String(sources.length)));
      meta.replaceChildren(...chips);
    }

    const lis = phases.map((p, i) => {
      const cardKids = [];
      cardKids.push(h('div', { class: 'phase-head' },
        h('h2', { class: 'phase-name' }, p.name),
        p.subtitle ? h('span', { class: 'phase-sub' }, p.subtitle) : null));
      if (p.desc) cardKids.push(h('p', { class: 'phase-text' }, polishLoreText(p.desc)));
      if (p.goals.length) {
        cardKids.push(h('div', { class: 'phase-label' }, svgIcon('flag'), '目标'));
        cardKids.push(h('ul', { class: 'phase-goals' }, p.goals.map((g) => h('li', null, polishLoreText(g)))));
      }
      if (p.tips.length) {
        cardKids.push(h('div', { class: 'phase-label' }, svgIcon('sparkle'), '提示'));
        cardKids.push(h('ul', { class: 'phase-tips' }, p.tips.map((t) => h('li', null, polishLoreText(t)))));
      }
      if (p.items.length) {
        cardKids.push(h('div', { class: 'phase-label' }, svgIcon('cube'), '相关物品'));
        cardKids.push(h('div', { class: 'phase-items' }, p.items.map((it) => {
          const idx = RES.index.data;
          const found = it.id && idx ? idx.byId.get(it.id) : null;
          const inner = [
            iconEl(found || { id: it.id || it.name, name: it.name, ns: nsOf(it.id), icon: '' }, 20),
            h('span', null, it.name),
            it.why ? h('span', { class: 'phase-item-why' }, polishLoreText(it.why)) : null
          ];
          return it.id ? h('a', { class: 'phase-item', href: hashForItem(it.id), title: '查看物品：' + it.name }, inner) : h('span', { class: 'phase-item', title: it.name }, inner);
        })));
      }
      return h('li', { class: 'guide-phase' },
        h('span', { class: 'phase-marker', 'aria-hidden': 'true' }, pad2(i + 1)),
        h('div', { class: 'panel phase-card' }, cardKids));
    });
    const tl = $('#guide-timeline');
    /* G5 性能：8 个阶段 ~1800 个节点一次性插入会产生 200ms 级的样式/布局长任务。
       逐阶段用宏任务插入，把成本摊成 8 个短任务；令牌 / routeSeq 变化时停手。 */
    if (tl) {
      tl.replaceChildren();
      const token = ++guideRenderToken;
      const gSeq = routeSeq;
      let gi = 0;
      const putPhase = () => {
        if (token !== guideRenderToken || gSeq !== routeSeq) return;
        tl.appendChild(lis[gi++]);
        if (gi < lis.length) setTimeout(putPhase, 0);
      };
      putPhase();
    }

    const sw = $('#guide-sources-wrap'), sl = $('#guide-sources');
    if (sw && sl) {
      if (sources.length) { sw.hidden = false; sl.replaceChildren(...sourceItems(sources)); }
      else { sw.hidden = true; sl.replaceChildren(); }
    }
  }

  async function onGuideRoute(seq, prev) {
    const loading = $('#guide-loading'), errEl = $('#guide-error'), empty = $('#guide-empty'), app = $('#guide-app');
    if (loading) loading.hidden = false;
    if (errEl) errEl.hidden = true;
    if (empty) empty.hidden = true;
    if (app) app.hidden = true;
    let err = null;
    try { await Promise.all([load('guide'), load('index').catch(() => null)]); } catch (e) { err = e; }
    if (seq !== routeSeq) return;
    if (loading) loading.hidden = true;
    document.title = '路线指南 · 勇者之章Ⅲ 图鉴';
    if (!RES.guide.data) {
      if (app) app.hidden = true;
      if (err && err.status === 404) {
        if (empty) empty.hidden = false;
      } else {
        if (errEl) errEl.hidden = false;
        const m = $('#guide-error-msg');
        if (m) {
          m.textContent = '路线指南数据暂时读不到。' + (err ? playerError(err) : '');
          const td = techDetails(err); if (td) m.appendChild(td);
        }
      }
      return;
    }
    renderGuide(RES.guide.data);
    if (err) toast('路线指南刷新失败，显示的是上一次的内容。' + (err ? playerError(err) : ''), 'err');
    if (!prev || prev.tab !== 'guide') window.scrollTo(0, 0);
  }

  /* ---------- 仪式厅（G1 纵向切片） ---------- */
  const RITUAL_SLICE_ID = 'goety:abyss_crown';
  const RITUAL_CONSTRAINT_LABELS = {
    fixed: '固定坐标', free: '任意基座', suggested: '推荐摆法（游戏规则不要求）', unknown: '未考证'
  };
  const RITUAL_FACING_LABELS = {
    any: '朝向不限', north: '朝北（-Z）', east: '朝东（+X）', south: '朝南（+Z）',
    west: '朝西（-X）', up: '朝上（+Y）', down: '朝下（-Y）', unknown: '未考证'
  };
  const RITUAL_CLASS_LABELS = {
    fixed: '固定摆位', free: '自由摆放', 'environment-only': '仅环境条件', none: '无空间要求', unknown: '未考证'
  };
  const RITUAL_OUTPUT_KIND_LABELS = { item: '物品', mob: '实体', structure: '结构', other: '其它' };

  function ritualHash(id) {
    return '#/ritual/' + encodeURIComponent(String(id)).replace(/%3A/gi, ':');
  }

  /* ---------- G2 3D 仪式台挂载（按需加载，离开路由时销毁） ---------- */
  let ritual3dHandle = null;
  let ritual3dMountToken = 0;

  function ensureRitual3dStyles() {
    if (document.querySelector('link[data-ritual3d-css]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'ritual3d.css';
    link.setAttribute('data-ritual3d-css', '1');
    document.head.appendChild(link);
  }

  function teardownRitual3D() {
    ritual3dMountToken++;
    const old = ritual3dHandle;
    ritual3dHandle = null;
    if (old && typeof old.destroy === 'function') {
      try { old.destroy(); } catch (e) { console.error('[ritual3d:destroy]', e); }
    }
    window.__ritual3d = null;
    window.__ritual3dProbe = null;
  }

  /* ---------- 物品 3D 内嵌（v8：详情页入口，点开才懒加载 three 与模型数据） ---------- */
  let item3dHandle = null;
  let item3dMountToken = 0;
  let item3dIdsPromise = null;

  function ensureItem3dStyles() {
    if (document.querySelector('link[data-item3d-css]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'item3d-embed.css';
    link.setAttribute('data-item3d-css', '1');
    document.head.appendChild(link);
  }

  function teardownItem3D() {
    item3dMountToken++;
    const old = item3dHandle;
    item3dHandle = null;
    if (old && typeof old.destroy === 'function') {
      try { old.destroy(); } catch (e) { console.error('[item3d:destroy]', e); }
    }
    window.__item3dEmbed = null;
  }

  /** 模型集 id 索引（约 41KB）：只在打开物品详情时取，首页不加载；失败则不显示入口。 */
  function loadItem3dIds() {
    if (!item3dIdsPromise) {
      item3dIdsPromise = fetchJSON('item3d-ids.json').then((raw) => {
        const set = new Set();
        const byNs = raw && raw.byNs ? raw.byNs : {};
        for (const ns of Object.keys(byNs)) {
          for (const name of asArray(byNs[ns])) set.add(ns + ':' + name);
        }
        return set;
      });
      item3dIdsPromise.catch(() => { item3dIdsPromise = null; });
    }
    return item3dIdsPromise;
  }

  async function attachItem3DEntry(itemId, seq) {
    const detailEl = $('#item-detail');
    if (!detailEl) return;
    let ids;
    try { ids = await loadItem3dIds(); } catch (e) { return; }
    if (seq !== routeSeq || !document.body.contains(detailEl) || !ui.detail || ui.detail.id !== itemId) return;
    if (!ids.has(itemId)) return;
    if (document.getElementById('item-3d-section')) return;

    ensureItem3dStyles(); // v12: 头部布局样式先行，避免未打开时按钮贴字、打开后跳动
    const body = h('div', { id: 'item-3d-root', class: 'item-3d-body', hidden: true });
    const toggle = h('button', {
      type: 'button', class: 'btn btn-gold btn-sm', id: 'item-3d-toggle',
      'aria-expanded': 'false', 'aria-controls': 'item-3d-root',
      title: '打开这件物品的 3D 模型，可拖动旋转'
    }, svgIcon('cube'), '打开 3D');
    const section = h('section', {
      id: 'item-3d-section', class: 'panel detail-section item-3d-section', 'aria-label': '3D 查看'
    },
      h('div', { class: 'item-3d-head' },
        h('h2', { class: 'sec-title' }, svgIcon('cube'), '3D 查看'),
        h('span', { class: 'sec-count' }, '按 MC 原版模型还原'),
        toggle),
      body);
    const hero = detailEl.querySelector('.detail-hero');
    if (hero && hero.parentNode === detailEl) detailEl.insertBefore(section, hero.nextSibling);
    else detailEl.appendChild(section);

    let open = false;
    toggle.addEventListener('click', async () => {
      if (open) {
        open = false;
        teardownItem3D();
        body.hidden = true;
        body.replaceChildren();
        toggle.setAttribute('aria-expanded', 'false');
        toggle.replaceChildren(svgIcon('cube'), document.createTextNode('打开 3D'));
        return;
      }
      open = true;
      body.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      toggle.replaceChildren(svgIcon('cube'), document.createTextNode('收起 3D'));
      body.replaceChildren(h('p', { class: 'inline-note' }, '正在加载 3D 模型…'));
      ensureItem3dStyles();
      const token = ++item3dMountToken;
      try {
        const mod = await import('./js/item3d-embed.js');
        if (seq !== routeSeq || token !== item3dMountToken || !document.body.contains(body)) return;
        const handle = await mod.mountItem3D(body, itemId);
        if (seq !== routeSeq || token !== item3dMountToken) {
          if (handle && typeof handle.destroy === 'function') {
            try { handle.destroy(); } catch (e) { console.error('[item3d:destroy-late]', e); }
          }
          return;
        }
        item3dHandle = handle || null;
      } catch (e) {
        if (seq !== routeSeq || token !== item3dMountToken) return;
        console.error('[item3d:mount]', e);
        open = false;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.replaceChildren(svgIcon('cube'), document.createTextNode('重试 3D'));
        body.replaceChildren(h('p', { class: 'inline-error' }, '3D 模型暂时没能启动。' + playerError(e)));
      }
    });
  }

  async function mountRitual3DForRoute(recipe, typeDef, data, seq) {
    const rootEl = document.getElementById('ritual-3d-root');
    if (!rootEl) return;
    const token = ++ritual3dMountToken;
    ensureRitual3dStyles();
    await loadTagNamesSafe();
    try {
      const mod = await import('./js/ritual3d.js');
      if (seq !== routeSeq || token !== ritual3dMountToken || !document.body.contains(rootEl)) return;
      const pendingHandle = mod.mountRitual3D(rootEl, recipe, typeDef, data, {
        lookupItemName: (id) => {
          const entry = RES.index.data && RES.index.data.byId && RES.index.data.byId.get(id);
          return entry ? (entry.name || String(id || '')) : String(id || '');
        },
        lookupTagName: (tag) => {
          const map = RES.tagNames.data;
          if (map instanceof Map) return map.get(String(tag || '').replace(/^#+/, '').trim()) || '';
          return map && typeof map === 'object' ? (map[tag] || '') : '';
        }
      });
      const handle = await pendingHandle;
      if (seq !== routeSeq || token !== ritual3dMountToken) {
        if (handle && typeof handle.destroy === 'function') {
          try { handle.destroy(); } catch (e) { console.error('[ritual3d:destroy-late]', e); }
        }
        return;
      }
      ritual3dHandle = handle || null;
    } catch (e) {
      if (seq !== routeSeq || token !== ritual3dMountToken) return;
      console.error('[ritual3d:mount]', e);
      rootEl.replaceChildren(h('div', { class: 'state-block state-error', role: 'alert' },
        h('p', { class: 'state-title' }, '3D 仪式台暂时没能启动'),
        h('p', { class: 'state-text' }, '下方文字槽位清单仍然可用。' + playerError(e))));
    }
  }

  /** 为物品详情找相关仪式（v14 起含非 3D 的 6 类 200 条）：当前物品是该仪式的产物、槽位材料或触媒。 */
  function ritualLinksForItem(itemId) {
    const data = RES.rituals.data;
    if (!data || !data.recipes) return [];
    const tags = RES.tags.data;
    const tagMembers = (tag) => {
      if (tags instanceof Map) return tags.get(tagKey(tag)) || [];
      if (tags && typeof tags === 'object') return asArray(tags[tagKey(tag)]);
      return [];
    };
    const hits = [];
    for (const rid of Object.keys(data.recipes)) {
      const r = data.recipes[rid];
      const t = data.types && data.types[r.type];
      if (!r || !t) continue; // v14：不再只收 eligibleFor3D，非 3D 类给文字说明入口
      const roles = [];
      if (asArray(r.outputs).some((o) => o && o.kind === 'item' && o.id === itemId)) roles.push('产物');
      for (const s of asArray(r.slots)) {
        const candidates = asArray(s.candidates);
        const hit = candidates.some((c) => c === itemId || (typeof c === 'string' && c.charAt(0) === '#' && tagMembers(c).includes(itemId)));
        if (hit) roles.push(s.role || '材料 / 触媒');
      }
      if (roles.length) hits.push({ recipe: r, roles: Array.from(new Set(roles)), eligible: !!t.eligibleFor3D });
    }
    hits.sort((a, b) => (b.eligible ? 1 : 0) - (a.eligible ? 1 : 0));
    return hits;
  }

  async function attachRitual3DEntry(itemId, seq) {
    const detailEl = $('#item-detail');
    if (!detailEl) return;
    let data;
    try {
      data = await load('rituals');
      await loadTagsSafe();
    } catch (e) {
      return;
    }
    if (seq !== routeSeq || !document.body.contains(detailEl) || !ui.detail || ui.detail.id !== itemId) return;
    const hits = ritualLinksForItem(itemId);
    if (!hits.length) return;
    const old = document.getElementById('ritual-3d-entry');
    if (old) old.remove();
    const linkFor = (hit, compact) => h('a', {
      class: compact ? 'btn btn-sm' : (hit.eligible ? 'btn btn-gold btn-sm' : 'btn btn-sm'),
      href: ritualHash(hit.recipe.id),
      title: (hit.eligible ? '在 3D 仪式台里查看：' : '查看仪式说明（无 3D 场景）：') + (hit.recipe.name || hit.recipe.id)
    }, hit.eligible ? '在 3D 里看怎么摆 · ' : '看仪式说明 · ', hit.recipe.name || hit.recipe.id,
      h('span', { class: 'ritual-3d-entry-role' }, '（' + hit.roles.join(' / ') + (hit.eligible ? '' : ' · 无 3D 场景') + '）'));
    const head = hits.slice(0, 3).map((hit) => linkFor(hit, false));
    const more = hits.length > 3 ? h('details', { class: 'ritual-3d-entry-more' },
      h('summary', null, '还有 ' + String(hits.length - 3) + ' 个相关仪式'),
      h('div', { class: 'ritual-3d-entry-links' }, hits.slice(3).map((hit) => linkFor(hit, true)))) : null;
    // G5 a11y：入口块插在 detail 最前面（h1 之前），这里不能用 h2，否则首个可见标题是 H2 造成标题层级跳级。
    // 用同款的 .section-title 非标题元素 + section aria-label，视觉与布局不变，标题顺序回到 H1 → H2 → H3。
    const has3d = hits.some((x) => x.eligible);
    const hasText = hits.some((x) => !x.eligible);
    const section = h('section', { id: 'ritual-3d-entry', class: 'panel ritual-section ritual-3d-entry', 'aria-label': has3d ? '在 3D 里看怎么摆' : '仪式说明' },
      h('div', { class: 'section-title' }, (has3d ? '相关仪式' : '仪式说明') + '（' + String(hits.length) + '）'),
      h('p', { class: 'inline-note' }, '这件物品是以下仪式的产物、材料或触媒。'
        + (has3d ? '标「在 3D 里看怎么摆」的点开可看 3D 摆放与分步演示；' : '')
        + (hasText ? '标「看仪式说明」的没有 3D 场景，点开看环境条件、操作步骤与注意事项文字。' : '')),
      h('div', { class: 'ritual-3d-entry-links' }, head), more);
    const topbar = detailEl.querySelector('.detail-topbar');
    if (topbar && topbar.parentNode === detailEl) detailEl.insertBefore(section, topbar.nextSibling);
    else detailEl.insertBefore(section, detailEl.firstChild);
  }

  function ritualFactList(rows) {
    const dl = h('dl', { class: 'ritual-facts' });
    for (const row of rows) {
      dl.appendChild(h('dt', null, row[0]));
      const dd = h('dd');
      if (row[1] instanceof Node) dd.appendChild(row[1]);
      else if (Array.isArray(row[1])) append(dd, row[1]);
      else dd.textContent = row[1] == null || row[1] === '' ? '—' : String(row[1]);
      dl.appendChild(dd);
    }
    return dl;
  }
  function ritualCandidateChip(candidate) {
    const text = String(candidate || '');
    const isTag = text.startsWith('#');
    const entry = (!isTag && RES.index.data) ? RES.index.data.byId.get(text) : null;
    const parts = [];
    if (entry) parts.push(iconEl(entry, 22));
    // v14：标签候选中文名优先，无中文名显示原标签 id
    parts.push(h('span', null, entry ? entry.name : (isTag ? tagShort(text) : text)));
    if (entry) parts.push(h('code', { class: 'ritual-cand-id' }, text));
    if (isTag) return h('span', { class: 'ritual-cand ritual-cand-tag' }, parts);
    return h('a', { class: 'ritual-cand', href: hashForItem(text) }, parts);
  }
  function ritualCoordText(slot, typeClass) {
    if (Array.isArray(slot.coord)) return JSON.stringify(slot.coord);
    if (slot.constraint === 'free') return '任意基座（无固定坐标）';
    if (slot.constraint === 'suggested') return '推荐位置（非游戏强制）';
    if (slot.constraint === 'unknown' && typeClass === 'none') return '不适用（本类型无空间摆放要求）';
    return '未考证（无固定坐标）';
  }
  function ritualSlotCard(slot, typeClass) {
    let constraint = RITUAL_CONSTRAINT_LABELS[slot.constraint] || slot.constraint || '未考证';
    if (slot.constraint === 'unknown' && typeClass === 'none') constraint = '不适用（无空间摆放）';
    const facing = RITUAL_FACING_LABELS[slot.facing] || slot.facing || '未考证';
    const coords = [];
    if (Array.isArray(slot.coord)) coords.push(h('span', { class: 'ritual-coord-wrap' }, '坐标 ', h('code', { class: 'ritual-coord' }, JSON.stringify(slot.coord)), '（相对主祭坛/核心）'));
    else coords.push(h('span', { class: 'ritual-coord-wrap' }, h('span', { class: 'ritual-coord is-null' }, ritualCoordText(slot, typeClass))));
    if (slot.layer != null) coords.push(h('span', { class: 'ritual-coord-wrap' }, '第 ', String(slot.layer), ' 层'));
    coords.push(h('span', { class: 'ritual-coord-wrap' }, h('span', { class: 'mini-label' }, '朝向'), facing));
    const candWrap = h('div', { class: 'ritual-cand-list' });
    for (const c of asArray(slot.candidates)) candWrap.appendChild(ritualCandidateChip(c));
    if (!candWrap.childNodes.length) candWrap.appendChild(h('span', { class: 'inline-empty' }, '未列出候选（unknown）'));
    return h('article', { class: 'ritual-slot', dataset: { slotId: slot.slotId || '' } },
      h('div', { class: 'ritual-slot-head' },
        h('div', null, h('span', { class: 'ritual-slot-id' }, slot.slotId || '（无槽位号）'), ' ', h('span', { class: 'ritual-slot-role' }, slot.role || '槽位')),
        h('div', { class: 'ritual-slot-badges' },
          h('span', { class: 'chip' }, constraint),
          h('span', { class: 'chip' }, '数量 ×', String(slot.count == null ? '—' : slot.count))
        )
      ),
      candWrap,
      coords.length ? h('div', { class: 'ritual-slot-meta' }, coords) : null,
      slot.note ? h('p', { class: 'ritual-slot-note' }, slot.note) : null
    );
  }
  function ritualSection(title, ...children) {
    return h('section', { class: 'panel ritual-section' },
      h('h2', { class: 'section-title' }, title),
      children
    );
  }
  /* v14：goety craftType 中文名（与 web/js/ritual-env.js 的 RITUAL_ENV_DEFS.name 一致，16 种） */
  const CRAFT_TYPE_NAMES = {
    animation: '活力', necroturgy: '死灵', forge: '锻造', magic: '魔法', sky: '天空',
    storm: '风暴', sabbath: '安息', adept_nether: '进阶下界', expert_nether: '专家下界',
    geoturgy: '大地', frost: '霜冻', deep: '深渊', end: '末地',
    master_forge: '大师锻造', te_magic: '启示录魔法', the_end: '终焉'
  };
  const codeSpan = (txt) => h('code', { class: 'ritual-inline-id' }, String(txt));
  /** 实体字段（entity_to_*）的人话：字符串 id 或 {tag, display_name}；中文名未收录时只给 id/tag。 */
  function ritualEntityText(v) {
    if (typeof v === 'string') return v;
    if (v && typeof v === 'object') {
      if (v.tag) return '标签 #' + v.tag;
      if (v.id) return String(v.id);
      if (v.display_name) return String(v.display_name);
    }
    return JSON.stringify(v);
  }
  /**
   * v14 前置条件行：把 raw 里结构化条件翻成中文行，不再只埋折叠 raw JSON。
   * 覆盖 goety research(62)/enchantment+xpLevelCost(53)/soulCost/duration/craftType(415)，
   * 以及其它类型的 mana/keepNbt/health/power/light/wissen/recipe_time/block_below/entity_to_*。
   * 研究/附魔/实体的中文名数据未收录，只给原 id 并明示，不编造译名。
   */
  function ritualPrereqRows(r) {
    const raw = (r && r.raw && typeof r.raw === 'object') ? r.raw : {};
    const rows = [];
    const num = (v) => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
    if (raw.craftType) {
      const zh = CRAFT_TYPE_NAMES[raw.craftType];
      rows.push(['仪式环境类型', h('span', null, zh ? zh + '（' : '', codeSpan(raw.craftType), zh ? '）' : '', '；环境方块/条件见下方「环境条件」与 3D 场景横幅')]);
    }
    if (num(raw.soulCost) != null) rows.push(['灵魂消耗', fmtNum(raw.soulCost)]);
    if (num(raw.duration) != null) rows.push(['持续时间', fmtNum(raw.duration) + ' tick']);
    if (raw.research) rows.push(['前置研究', h('span', null, codeSpan(raw.research), '（研究中文名数据未收录；未解锁该研究时仪式不可用）')]);
    if (raw.enchantment) rows.push(['附魔', h('span', null, codeSpan(raw.enchantment), '（附魔中文名数据未收录）')]);
    if (num(raw.xpLevelCost) != null) rows.push(['经验等级消耗', fmtNum(raw.xpLevelCost) + ' 级']);
    if (raw.entity_to_sacrifice) rows.push(['献祭实体', h('span', null, codeSpan(ritualEntityText(raw.entity_to_sacrifice)), '（实体中文名数据未收录）')]);
    if (raw.entity_to_convert) rows.push(['转化实体', h('span', null, codeSpan(ritualEntityText(raw.entity_to_convert)), '（实体中文名数据未收录）')]);
    if (raw.entity_to_summon) rows.push(['召唤实体', h('span', null, codeSpan(ritualEntityText(raw.entity_to_summon)), '（实体中文名数据未收录）')]);
    if (num(raw.mana) != null) rows.push(['魔力消耗', fmtNum(raw.mana)]);
    if (num(raw.healthRequirement) != null) rows.push(['生命值要求', fmtNum(raw.healthRequirement) + '（会真实扣血，见注意事项）']);
    if (raw.keepNbtOfReagent) rows.push(['保留试剂 NBT', '是（产物保留试剂的 NBT 数据）']);
    if (num(raw.power) != null) rows.push(['灵力要求', '≥ ' + fmtNum(raw.power)]);
    if (num(raw.light) != null) rows.push(['水晶光照值', 'Light > 0（本条 light=' + fmtNum(raw.light) + '）']);
    if (num(raw.wissen) != null) rows.push(['秘蕴值', fmtNum(raw.wissen)]);
    if (num(raw.recipe_time) != null) rows.push(['仪式耗时', fmtNum(raw.recipe_time) + ' tick']);
    if (raw.block_below && raw.block_below.block) {
      const bid = String(raw.block_below.block);
      const ent = RES.index.data ? RES.index.data.byId.get(bid) : null;
      rows.push(['正下方方块', h('span', null, ent ? visibleItemName(ent) + '（' : '', codeSpan(bid), ent ? '）' : '')]);
    }
    return rows;
  }
  /** v14 加载条件（conditions/rawConditions，55 条）翻成人话；这是数据加载判断，不是摆放/环境条件。 */
  function ritualConditionText(cond) {
    if (!cond || typeof cond !== 'object') return String(cond);
    const ty = String(cond.type || '');
    if (ty === 'forge:mod_loaded' && cond.modid) {
      const zh = nsZhName(String(cond.modid));
      return '需安装模组 ' + (zh && zh !== cond.modid ? zh + '（' + cond.modid + '）' : cond.modid) + '，否则这条配方不加载';
    }
    if (ty === 'forge:tag_empty' && cond.tag) return '标签 #' + cond.tag + ' 为空时才加载';
    if (ty === 'forge:not' && cond.value && typeof cond.value === 'object') {
      const v = cond.value;
      if (v.type === 'forge:tag_empty' && v.tag) {
        const lab = tagLabel('#' + v.tag);
        return '标签 #' + v.tag + (lab ? '（' + lab + '）' : '') + ' 非空（该标签下须有物品）时才加载';
      }
      if (v.type === 'forge:mod_loaded' && v.modid) {
        const zh = nsZhName(String(v.modid));
        return '未安装模组 ' + (zh && zh !== v.modid ? zh + '（' + v.modid + '）' : v.modid) + ' 时才加载（装了该模组则不加载）';
      }
      return '条件取反：' + ritualConditionText(v);
    }
    return '其它加载条件（原文见下）：' + JSON.stringify(cond);
  }
  function ritualLoadingConditions(r) {
    const out = [];
    const seen = new Set();
    const pushAll = (arr) => {
      for (const c of asArray(arr)) {
        const key = JSON.stringify(c);
        if (seen.has(key)) continue;
        seen.add(key); out.push(c);
      }
    };
    pushAll(r && r.rawConditions);
    pushAll(r && r.raw && r.raw.conditions);
    return out;
  }
  /** v14 注意事项（types[].limits，15 类全有）：详情段落 + 列表卡折叠共用。 */
  function ritualLimitsList(t) {
    const limits = asArray(t && t.limits).filter((x) => typeof x === 'string' && x.trim());
    if (!limits.length) return null;
    return h('ul', { class: 'ritual-list ritual-limits' }, limits.map((x) => h('li', null, x)));
  }

  function renderRitualList(data) {
    const types = Object.values(data.types || {}).sort((a, b) => (b.count || 0) - (a.count || 0));
    const recipes = Object.values(data.recipes || {});
    const firstByType = new Map();
    for (const r of recipes) if (!firstByType.has(r.type)) firstByType.set(r.type, r);
    const slice = (data.recipes || {})[RITUAL_SLICE_ID] || null;
    const sliceType = slice ? (data.types || {})[slice.type] || {} : {};
    const evCount = Object.keys(data.evidence || {}).length;
    const sliceCard = slice ? h('section', { class: 'panel ritual-slice' },
      h('p', { class: 'eyebrow' }, 'G1 · 纵向切片'),
      h('h2', { class: 'ritual-slice-title' }, slice.name),
      h('p', { class: 'ritual-slice-lead' }, sliceType.oneLine || ''),
      h('div', { class: 'ritual-chip-row' },
        h('span', { class: 'chip chip-gold' }, '证据等级 ', h('b', null, slice.evidenceGrade || 'unknown')),
        h('span', { class: 'chip' }, sliceType.name || slice.typeName || slice.type),
        h('span', { class: 'chip' }, '核验 ', slice.lastVerified || '未核验')
      ),
      h('p', { class: 'ritual-slice-note' }, '从原始配方 JSON、字节码证据到数据结构与页面展示的完整样例；先看见证据，再谈摆法。'),
      h('a', { class: 'btn btn-gold', href: ritualHash(slice.id) }, '打开纵向切片')
    ) : null;

    const typeCards = types.map((t) => {
      const first = firstByType.get(t.id);
      return h('article', { class: 'panel ritual-type-card' },
        h('div', { class: 'ritual-type-top' },
          h('h3', { class: 'ritual-type-name' }, t.name || t.id),
          h('span', { class: 'chip chip-gold' }, String(t.count == null ? '—' : t.count), ' 条')
        ),
        h('code', { class: 'ritual-type-id' }, t.id || ''),
        h('p', { class: 'ritual-type-line' }, t.oneLine || ''),
        h('div', { class: 'ritual-type-meta' },
          h('span', { class: 'chip' }, RITUAL_CLASS_LABELS[t.placementClass] || t.placementClass || '未考证'),
          h('span', { class: 'chip' }, '证据 ', t.evidenceGrade || 'unknown'),
          h('span', { class: 'chip' }, t.eligibleFor3D ? '纳入 3D' : '不入 3D')
        ),
        // v14：注意事项（types[].limits）15 类全展示，折叠不占首屏
        ritualLimitsList(t) ? h('details', { class: 'ritual-type-limits' },
          h('summary', null, '注意事项（' + asArray(t.limits).length + '）'),
          ritualLimitsList(t)) : null,
        first ? h('a', { class: 'link-more', href: ritualHash(first.id) }, '查看样例 ', h('span', { 'aria-hidden': 'true' }, '→')) : null
      );
    });

    // v14：未纳入仪式厅的 9 类机制（excluded 160 条）——展示已有机制说明，详细说明缺失明示
    const excluded = asArray(data.excluded);
    const excludedTotal = excluded.reduce((sum, x) => sum + (Number(x && x.count) || 0), 0);
    const excludedSection = excluded.length ? h('section', { class: 'ritual-excluded', 'aria-label': '未纳入仪式厅的机制' },
      h('div', { class: 'ritual-list-head' },
        h('h2', { class: 'section-title' }, '未纳入仪式厅的机制（' + excluded.length + ' 类 · ' + fmtNum(excludedTotal) + ' 条）'),
        h('p', { class: 'inline-note' }, '这些机制没有多槽摆放，不进 3D 仪式台；材料与产物仍可在物品详情的配方卡里看，卡上也挂了同样的机制说明。')),
      h('div', { class: 'ritual-type-grid' }, excluded.map((x) => {
        const m = EXCLUDED_MECHANISMS[x.id];
        return h('article', { class: 'panel ritual-type-card ritual-excluded-card' },
          h('div', { class: 'ritual-type-top' },
            h('h3', { class: 'ritual-type-name' }, (m && m.name) || x.id),
            h('span', { class: 'chip' }, fmtNum(Number(x.count) || 0), ' 条')),
          h('code', { class: 'ritual-type-id' }, x.id || ''),
          h('p', { class: 'ritual-type-line' }, x.reason || '机制说明数据缺失。'),
          h('p', { class: 'mechanism-note-missing' }, '详细操作说明（结构搭法 / 能量 / 耗时）数据缺失，图鉴未收录。'));
      }))) : null;

    return h('div', { class: 'ritual-page' },
      h('header', { class: 'page-head ritual-page-head' },
        h('div', { class: 'page-head-copy' },
          h('p', { class: 'eyebrow' }, '仪式厅 · 3D 仪式台'),
          h('h1', { class: 'page-title', id: 'ritual-page-title' }, '仪式与摆位考据'),
          h('p', { class: 'page-lead' },
            '已收录 ', String(data.typeCount == null ? types.length : data.typeCount), ' 类仪式 · ',
            String(data.recipeCount == null ? recipes.length : data.recipeCount), ' 条配方 · ',
            String(evCount), ' 条证据。点开任意仪式即可在 3D 仪式台里看结构摆法、材料位置与分步演示。')
        )
      ),
      sliceCard,
      h('div', { class: 'ritual-list-head' },
        h('h2', { class: 'section-title' }, '已收录的仪式类型'),
        h('p', { class: 'inline-note' }, '分类只是入口；每条的结论、来源与证据等级都在详情内。')
      ),
      h('div', { class: 'ritual-type-grid' }, typeCards),
      excludedSection,
      h('p', { class: 'inline-note' }, '结构方块与材料均为真模型；底座下方青色标签是结构名，上方编号标签是材料。')
    );
  }
  function renderRitualDetail(data, rid) {
    const r = (data.recipes || {})[rid];
    if (!r) {
      return h('div', { class: 'ritual-page' },
        h('div', { class: 'state-block state-error', role: 'alert' },
          h('span', { class: 'state-icon' }, svgIcon('alert')),
          h('p', { class: 'state-title' }, '没有这条仪式配方'),
          h('p', { class: 'state-text' }, '找不到配方 ID：', rid || '（空）', '。它可能不在已收录的仪式命名空间内。'),
          h('div', { class: 'state-actions' }, h('a', { class: 'btn btn-gold', href: '#/rituals' }, '返回仪式厅'))
        )
      );
    }
    const t = (data.types || {})[r.type] || {};
    const gradeDesc = (data.evidenceGrades || {})[r.evidenceGrade] || '';
    const env = Array.from(new Set([...(Array.isArray(r.environment) ? r.environment : []), ...(Array.isArray(t.environment) ? t.environment : [])]));
    const outputs = asArray(r.outputs).map((o) => {
      const name = o.name || o.id || '（未命名）';
      const kind = RITUAL_OUTPUT_KIND_LABELS[o.kind] || o.kind || '其它';
      const line = h('div', { class: 'ritual-output-main' },
        h('span', { class: 'chip' }, kind),
        h('span', { class: 'ritual-output-name' }, name),
        o.count != null ? h('span', { class: 'chip chip-gold' }, '×' + String(o.count)) : null
      );
      const sub = [];
      if (o.id) sub.push(h('code', { class: 'ritual-output-id' }, o.id));
      if (o.id && !String(o.id).startsWith('#') && RES.index.data && RES.index.data.byId.get(o.id)) {
        line.insertBefore(iconEl(RES.index.data.byId.get(o.id), 26), line.firstChild);
      }
      if (o.offset) sub.push(h('span', null, '生成偏移 ', h('code', null, JSON.stringify(o.offset))));
      if (o.spread) sub.push(h('span', null, '散布 ', h('code', null, JSON.stringify(o.spread))));
      if (o.data) sub.push(h('span', null, '附加数据 ', h('code', null, String(o.data).slice(0, 220))));
      return h('article', { class: 'ritual-output' }, line, sub.length ? h('div', { class: 'ritual-output-sub' }, sub) : null);
    });
    const facts = ritualFactList([
      ['配方类型', h('span', null, h('code', null, r.type), ' · ', t.name || r.typeName || '')],
      ['摆放分类', RITUAL_CLASS_LABELS[t.placementClass] || t.placementClass || '未考证'],
      ['主祭坛 / 核心', t.mainItem || '—'],
      ['摆放范围', t.range || '—'],
      ['顺序', t.order || '—'],
      ['朝向', t.facing || '—'],
      ['3D 资格', t.eligibleFor3D ? '进入 G2 的 3D 编排台候选' : '不进入 3D（仅文字 / 表格）']
    ]);
    const steps = asArray(r.steps).map((s) => h('li', null, typeof s === 'string' ? s : (s.text || JSON.stringify(s))));
    const prereqRows = ritualPrereqRows(r); // v14 前置条件中文行
    const loadConds = ritualLoadingConditions(r); // v14 加载条件（非摆放条件）
    const limitsNode = ritualLimitsList(t); // v14 注意事项
    const slots = asArray(r.slots).map((s) => ritualSlotCard(s, t.placementClass));
    const evidence = Array.from(new Set([...(r.evidenceRefs || []), ...(t.evidenceRefs || [])])).map((eid) => {
      const e = (data.evidence || {})[eid];
      if (!e) return h('article', { class: 'ritual-evidence' }, h('code', null, eid), ' （证据条目缺失）');
      const applies = Array.isArray(e.appliesTo) ? e.appliesTo.join('、') : (e.appliesTo || '');
      return h('article', { class: 'ritual-evidence', dataset: { evidenceId: eid } },
        h('div', { class: 'ritual-evidence-head' }, h('span', { class: 'ritual-evidence-grade' }, e.grade || 'unknown'), h('code', null, e.id || eid), h('span', { class: 'ritual-evidence-apply' }, applies)),
        h('p', { class: 'ritual-evidence-claim' }, e.claim || ''),
        h('dl', { class: 'ritual-evidence-meta' },
          h('dt', null, '来源'), h('dd', null, e.source || '—'),
          h('dt', null, '定位'), h('dd', null, h('code', null, e.locator || '—')),
          h('dt', null, '核验日期'), h('dd', null, e.verifiedAt || '—'),
          e.url ? h('dd', { class: 'ritual-evidence-url' }, h('a', { href: e.url, target: '_blank', rel: 'noopener' }, e.url)) : null
        )
      );
    });
    return h('div', { class: 'ritual-page', dataset: { ritualId: r.id } },
      h('div', { class: 'ritual-back-row' }, h('a', { class: 'btn btn-sm', href: '#/rituals' }, svgIcon('arrow-left'), '返回仪式厅')),
      h('header', { class: 'page-head ritual-page-head' },
        h('div', { class: 'page-head-copy' },
          h('p', { class: 'eyebrow' }, '仪式厅 / ', t.name || r.typeName || r.type),
          h('h1', { class: 'page-title', id: 'ritual-title' }, r.name || r.id),
          h('p', { class: 'page-lead' }, t.oneLine || ''),
          h('div', { class: 'ritual-chip-row' },
            h('span', { class: 'chip chip-gold' }, '证据等级 ', h('b', null, r.evidenceGrade || 'unknown')),
            h('span', { class: 'chip' }, '最后核验 ', r.lastVerified || '未核验'),
            h('span', { class: 'chip' }, r.applicableVersion || data.edition || '版本未注明')
          ),
          gradeDesc ? h('p', { class: 'inline-note ritual-grade-note' }, '证据等级说明：', gradeDesc) : null
        )
      ),
      h('div', { id: 'ritual-3d-root', class: 'ritual-3d-root' }),
      ritualSection('摆位结论',
        // v14：非 3D 类明示无场景、按文字操作，不留死路
        t.eligibleFor3D ? null : h('p', { class: 'ritual-text-only-note', role: 'note' }, '本类型不进入 3D 仪式台（无 3D 场景）；请按下方环境条件、前置条件、操作步骤与注意事项的文字说明操作。'),
        h('p', { class: 'ritual-structure' }, t.structure || '没有结构说明（unknown）。'),
        facts
      ),
      prereqRows.length ? ritualSection('前置条件', ritualFactList(prereqRows)) : null,
      env.length ? ritualSection('环境条件', h('ul', { class: 'ritual-list' }, env.map((x) => h('li', null, x)))) : null,
      loadConds.length ? ritualSection('加载条件（非摆放条件）',
        h('p', { class: 'inline-note' }, '这是配方数据加载时判断「这条在本包是否生效」的条件，不是游戏里要摆放或满足的环境要求；不满足时这条配方在本包不会加载。'),
        h('ul', { class: 'ritual-list ritual-load-conds' }, loadConds.map((c) =>
          h('li', null, ritualConditionText(c), ' ', h('code', { class: 'ritual-inline-id' }, JSON.stringify(c)))))) : null,
      limitsNode ? ritualSection('注意事项', limitsNode) : null,
      steps.length ? ritualSection('操作步骤', h('ol', { class: 'ritual-steps' }, steps)) : null,
      outputs.length ? ritualSection('产物 / 效果', h('div', { class: 'ritual-outputs' }, outputs)) : null,
      slots.length ? ritualSection('槽位清单（' + String(slots.length) + '）', h('p', { class: 'inline-note' }, '坐标 [x,y,z] 相对主祭坛/核心方块；+X 东、+Y 上、+Z 南，北为 -Z。free 槽位没有位置与朝向要求。'), h('div', { class: 'ritual-slot-list' }, slots)) : null,
      asArray(r.notes).length ? ritualSection('补充说明', h('ul', { class: 'ritual-list' }, asArray(r.notes).map((x) => h('li', null, x)))) : null,
      evidence.length ? ritualSection('证据与来源（' + String(evidence.length) + '）', h('div', { class: 'ritual-evidence-grid' }, evidence)) : null,
      ritualSection('原始数据与来源',
        ritualFactList([
          ['源文件', h('code', null, r.sourceFile || '—')],
          ['条目', h('code', null, r.sourceEntry || '—')],
          ['配方 ID', h('code', null, r.id || '—')],
          ['数据版本', data.edition || '—']
        ]),
        h('details', { class: 'ritual-raw' }, h('summary', null, '查看原始配方 JSON'), h('pre', { tabindex: '0' }, JSON.stringify(r.raw == null ? null : r.raw, null, 2))),
        h('p', { class: 'inline-note' }, '坐标口径：', data.coordinateNote || '')
      ),
      h('div', { class: 'ritual-back-row' }, h('a', { class: 'btn btn-sm', href: '#/rituals' }, svgIcon('arrow-left'), '返回仪式厅'))
    );
  }

  async function onRitualsRoute(r, seq, prev) {
    const loading = $('#ritual-loading'), errEl = $('#ritual-error'), app = $('#ritual-app'), host = $('#ritual-content');
    if (loading) loading.hidden = false;
    if (errEl) errEl.hidden = true;
    if (app) app.hidden = true;
    if (host) host.replaceChildren();
    try {
      const [data] = await Promise.all([load('rituals'), loadTagNamesSafe(), loadNamespacesSafe()]);
      if (seq !== routeSeq) return;
      if (r.ritualId) await load('index').catch(() => null);
      if (seq !== routeSeq) return;
      if (loading) loading.hidden = true;
      if (app) app.hidden = false;
      let detailPage = null;
      let deferredDetail = null;
      if (r.ritualId) {
        detailPage = renderRitualDetail(data, r.ritualId);
        // 3D 就绪前浏览器不必先为下方 660 个节点付一次 70ms 的样式/布局成本。
        // 保留头部、3D 根、摆位结论，把其余段落拆到两帧后再挂载并启动 3D。
        const children = Array.from(detailPage.children);
        const rootIdx = children.findIndex((n) => n.id === 'ritual-3d-root');
        if (rootIdx >= 0 && children.length > rootIdx + 2) {
          deferredDetail = children.slice(rootIdx + 2);
          for (const n of deferredDetail) n.remove();
        }
        host.replaceChildren(detailPage);
      } else {
        host.replaceChildren(renderRitualList(data));
      }
      if (deferredDetail) {
        await new Promise((resolve) => requestAnimationFrame(() => resolve()));
        if (seq !== routeSeq) return;
        detailPage.append(...deferredDetail);
        await new Promise((resolve) => requestAnimationFrame(() => resolve()));
        if (seq !== routeSeq) return;
      }
      if (r.ritualId) {
        const recipe = (data.recipes || {})[r.ritualId];
        const typeDef = recipe ? (data.types || {})[recipe.type] : null;
        if (recipe && typeDef && typeDef.eligibleFor3D) {
          mountRitual3DForRoute(recipe, typeDef, data, seq);
        }
      }
      document.title = (r.ritualId ? '仪式详情' : '仪式厅') + ' · 勇者之章Ⅲ 图鉴';
    } catch (e) {
      if (seq !== routeSeq) return;
      if (loading) loading.hidden = true;
      if (app) app.hidden = true;
      if (errEl) errEl.hidden = false;
      const m = $('#ritual-error-msg');
      if (m) m.textContent = '仪式考据数据暂时读不到。' + playerError(e);
      const hnt = $('#ritual-error-hint');
      if (hnt) { hnt.textContent = hintFor(e) || ''; const td = techDetails(e); if (td) hnt.appendChild(td); }
    }
    if (!prev || prev.tab !== 'rituals' || (r.ritualId || null) !== (prev.ritualId || null)) window.scrollTo(0, 0);
  }

  /* ---------- 关于 ---------- */
  function onAboutRoute(seq, prev) {
    fillAbout();
    load('stats').then(() => { if (seq === routeSeq) fillAbout(); }).catch(() => { if (seq === routeSeq) fillAbout(); });
    if (!prev || prev.tab !== 'about') window.scrollTo(0, 0);
  }

  /* ======================================================================
   * 6. 路由、全局事件与启动
   * ====================================================================== */
  const G4_TABS = new Set(['workbench', 'planner', 'favorites', 'health', 'search']);
  const TAB_TITLES = { items: '物品图鉴', workbench: '工作台', quests: '任务路线', planner: '规划台', rituals: '仪式厅', guide: '路线指南', favorites: '收藏', health: '数据健康', search: '搜索', accessories: '饰品推荐', about: '关于' };

  function setActiveTab(tab) {
    for (const a of $$('.tab[data-tab]')) {
      const on = a.dataset.tab === tab;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
  }

  async function onItemsRoute(r, seq, prev) {
    const listView = $('#items-list-view'), detailEl = $('#item-detail');
    const loading = $('#items-loading'), errEl = $('#items-error'), welcome = $('#items-welcome'), results = $('#items-results');

    if (r.itemId) {
      // 打开详情：切换到新物品时回到顶部（openItem 自身负责 list/detail 显隐与加载态）
      if (!prev || prev.tab !== 'items' || prev.itemId !== r.itemId) window.scrollTo(0, 0);
      await openItem(r.itemId, seq);
      return;
    }

    // 列表视图
    ui.lastListHash = location.hash || '#/';
    if (detailEl) detailEl.hidden = true;
    // G4：支持 #/?q=…&ns=… 可分享 URL（直接打开 / 刷新 / 前进后退）
    if (!r.itemId) {
      const inputEl = $('#item-search'), nsEl0 = $('#ns-filter');
      const qUrl = r.query ? (r.query.get('q') || '') : '';
      const nsUrl = r.query ? (r.query.get('ns') || '') : '';
      if (inputEl && inputEl.value !== qUrl) inputEl.value = qUrl;
      if (nsEl0) {
        if (nsEl0.options.length > 1) nsEl0.value = nsUrl;
        else if (nsUrl) {
          /* 索引/命名空间尚未加载时先保留 URL 里的 ns，避免同步 URL 时把筛选条件冲掉。 */
          if (!Array.from(nsEl0.options).some((o) => o.value === nsUrl)) nsEl0.appendChild(h('option', { value: nsUrl }, nsUrl));
          nsEl0.value = nsUrl;
        }
      }
    }
    if (listView) listView.hidden = false;
    ui.detail = null;

    let restoreY = null;
    if (prev && prev.tab === 'items' && prev.itemId && ui.savedListScroll != null) restoreY = ui.savedListScroll;
    ui.savedListScroll = null;

    if (!RES.index.data) {
      // 首屏不等 3MB index.json：先用 stats/progress 画出欢迎区，索引在后台加载。
      // 若用户在这期间输入搜索词，索引到达后会再调一次 applyFilters 渲染结果。
      if (loading) loading.hidden = true;
      if (errEl) errEl.hidden = true;
      if (welcome) welcome.hidden = false;
      if (results) results.hidden = true;
      let started = false;
      const startIndexLoad = () => {
        if (started) return;
        started = true;
        if (seq !== routeSeq || RES.index.data) return;
        load('index').then(() => {
          if (seq === routeSeq) {
            const nsEl = $('#ns-filter');
            const nsUrl = r.query ? (r.query.get('ns') || '') : '';
            if (nsEl && nsUrl) {
              const ok = Array.from(nsEl.options).some((o) => o.value === nsUrl);
              if (ok) nsEl.value = nsUrl;
            }
            applyFilters();
          }
        }).catch((e) => {
          if (seq !== routeSeq) return;
          if (loading) loading.hidden = true;
          if (errEl) errEl.hidden = false;
          const m = $('#items-error-msg'); if (m) m.textContent = '物品索引暂时读不到，图鉴还不能显示。' + playerError(e);
          const hnt = $('#items-error-hint');
          if (hnt) { hnt.textContent = hintFor(e) || ''; const td = techDetails(e); if (td) hnt.appendChild(td); }
          document.title = '物品图鉴 · 勇者之章Ⅲ 图鉴';
        });
      };
      // 等第一张内容帧出来再加载 3MB index，避免 JSON 解析和首次排版叠在一起。
      if (document.documentElement.classList.contains('fp-done')) startIndexLoad();
      else {
        window.addEventListener('y3-first-paint', startIndexLoad, { once: true });
        setTimeout(startIndexLoad, 3000);
      }
    }
    if (loading) loading.hidden = true;
    if (errEl) errEl.hidden = true;
    if (!r.itemId) document.title = '物品图鉴 · 勇者之章Ⅲ 图鉴';

    applyFilters();

    // 预热欢迎页统计/存档进度；badges/quests 改为使用点按需加载，不再占首屏
    load('stats').then(() => { if (seq === routeSeq) fillStats(); }).catch(() => { if (seq === routeSeq) refreshWelcome(); });
    load('progress').catch(() => { if (seq === routeSeq) fillWelcomeProgress(); });

    if (restoreY != null) {
      requestAnimationFrame(() => { if (seq === routeSeq) window.scrollTo(0, restoreY); });
    } else if (!prev || prev.tab !== 'items' || prev.itemId) {
      window.scrollTo(0, 0);
    }
  }

  function handleRoute() {
    closeTagPopover(false);
    teardownRitual3D();
    teardownItem3D();
    const seq = ++routeSeq;
    const prev = route;
    const r = parseHash();
    route = r;
    const tab = r.tab;
    setActiveTab(tab);
    const viewKey = G4_TABS.has(tab) ? 'g4' : tab;
    for (const v of $$('.view[data-view]')) v.hidden = v.dataset.view !== viewKey;
    if (!(tab === 'items' && r.itemId)) document.title = (TAB_TITLES[tab] || '图鉴') + ' · 勇者之章Ⅲ 图鉴';
    // 从物品列表进入详情时记下列表滚动位置，返回时还原
    if (prev.tab === 'items' && !prev.itemId && tab === 'items' && r.itemId) { ui.savedListScroll = window.scrollY; ui.savedListHash = ui.lastListHash || '#/'; }
    else if (tab === 'items' && r.itemId && prev.tab !== 'items') ui.savedListHash = null;

    if (tab === 'items') {
      onItemsRoute(r, seq, prev).catch((e) => { console.error('[route:items]', e); toast('物品页暂时没能显示出来，请稍后重试', 'err'); });
    } else if (tab === 'quests') {
      onQuestsRoute(r, seq, prev).catch((e) => {
        console.error('[route:quests]', e);
        const loading = $('#quests-loading'), errEl = $('#quests-error'), app = $('#quests-app');
        if (seq === routeSeq) {
          if (loading) loading.hidden = true;
          if (app) app.hidden = true;
          if (errEl) errEl.hidden = false;
          const m = $('#quests-error-msg'); if (m) m.textContent = '任务页暂时没能显示出来，请稍后重试。';
          const hnt = $('#quests-error-hint'); if (hnt) { hnt.textContent = ''; const td = techDetails(e); if (td) hnt.appendChild(td); }
        }
      });
    } else if (tab === 'accessories') {
      onAccessoriesRoute(seq, prev).catch((e) => { console.error('[route:accessories]', e); });
    } else if (tab === 'guide') {
      onGuideRoute(seq, prev).catch((e) => { console.error('[route:guide]', e); });
    } else if (tab === 'rituals') {
      onRitualsRoute(r, seq, prev).catch((e) => { console.error('[route:rituals]', e); });
    } else if (G4_TABS.has(tab)) {
      if (window.Y3G4 && typeof window.Y3G4.route === 'function') {
        Promise.resolve(window.Y3G4.route(r)).catch((e) => {
          console.error('[route:g4]', e);
          const boot = document.getElementById('g4-boot');
          if (boot) { boot.hidden = false; boot.textContent = '冒险终端暂时没能显示出来，请稍后重试。'; }
        });
      } else {
        const boot = document.getElementById('g4-boot');
        if (boot) { boot.hidden = false; boot.textContent = '冒险终端模块未加载。'; }
      }
    } else {
      onAboutRoute(seq, prev);
    }
  }

  /* ---------- 事件绑定（全部在 DOM 上委托或绑定一次） ---------- */
  let eventsBound = false;
  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;
    ensureItemsFilterBar();
    ensureQuestViewControls();
    updateCompareTray();

    /* 1) 全局 click 委托：复制 / 滚动定位 / 重试 / 随机 */
    document.addEventListener('click', (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      const tagTrigger = target.closest('[data-tag-pop]');
      if (tagTrigger) {
        e.preventDefault();
        const key = tagTrigger.getAttribute('data-tag-pop') || '';
        if (tagPop.open && tagPop.trigger === tagTrigger) closeTagPopover(true);
        else openTagPopover(tagTrigger, key);
        return;
      }
      if (target.closest('#tag-pop-close')) { e.preventDefault(); closeTagPopover(true); return; }
      /* G4：图鉴对比 */
      const compareBtn = target.closest('[data-g4-compare]');
      if (compareBtn) {
        e.preventDefault();
        const cid = compareBtn.getAttribute('data-g4-compare');
        if (cid) toggleCompare(cid);
        return;
      }
      const compareRemove = target.closest('[data-g4-compare-remove]');
      if (compareRemove) {
        e.preventDefault();
        const cid = compareRemove.getAttribute('data-g4-compare-remove');
        if (cid) toggleCompare(cid);
        return;
      }
      if (target.closest('#g4-compare-clear')) { e.preventDefault(); clearCompare(); return; }
      if (target.closest('#g4-compare-open')) { e.preventDefault(); renderCompareView(); return; }
      if (target.closest('#g4-compare-close')) {
        e.preventDefault();
        const cv = $('#g4-compare-view');
        if (cv) cv.hidden = true;
        return;
      }
      /* G4：详情页配方树 */
      const treeBtn = target.closest('button[data-g4-recipe-tree]');
      if (treeBtn) {
        e.preventDefault();
        const itemId = treeBtn.getAttribute('data-g4-recipe-tree') || '';
        const itemName = treeBtn.getAttribute('data-g4-recipe-name') || itemId;
        const box = document.getElementById('g4-recipe-tree');
        if (!box) return;
        if (box.hidden) {
        if (!box.dataset.built) {
          const recipes = RES.recipes.data;
          if (recipes) box.appendChild(buildRecipeTree(itemId, itemName, recipes));
          else box.appendChild(h('p', { class: 'g4-tree-empty' }, '配方数据暂时读不到，请稍后重试。'));
          if (recipes) box.dataset.built = '1';
        }
          box.hidden = false;
          treeBtn.setAttribute('aria-expanded', 'true');
          treeBtn.textContent = '收起配方树';
        } else {
          box.hidden = true;
          treeBtn.setAttribute('aria-expanded', 'false');
          treeBtn.textContent = '展开配方树';
        }
        return;
      }
      /* G4：任务视图切换 / 上一任务 / 下一任务 */
      const viewBtn = target.closest('[data-g4-quest-view]');
      if (viewBtn) {
        e.preventDefault();
        questsUi.view = viewBtn.getAttribute('data-g4-quest-view') === 'tree' ? 'tree' : 'list';
        syncQuestViewButtons();
        const st = RES.quests.data ? questStats() : null;
        if (st && route.tab === 'quests') renderQuestList(st);
        return;
      }
      const navBtn = target.closest('[data-g4-quest-nav]');
      if (navBtn) {
        e.preventDefault();
        const st = RES.quests.data ? questStats() : null;
        if (!st) return;
        const order = questGlobalOrder(st);
        const pos = currentQuestIndex(st, order);
        if (pos < 0) return;
        const to = pos + (navBtn.getAttribute('data-g4-quest-nav') === 'next' ? 1 : -1);
        if (to < 0 || to >= order.length) return;
        const q = order[to];
        const cid = st.qm.chapterOf.get(q.id);
        if (cid) location.hash = questHash(cid, q.id);
        return;
      }
      const lootToggle = target.closest('.loot-raw-toggle');
      if (lootToggle) {
        e.preventDefault();
        const ids = lootToggle.parentElement ? lootToggle.parentElement.querySelector('.loot-raw-ids') : null;
        const next = !(ids && !ids.hidden);
        if (ids) ids.hidden = !next;
        lootToggle.setAttribute('aria-expanded', next ? 'true' : 'false');
        lootToggle.classList.toggle('is-open', next);
        return;
      }
      const nsDistBtn = target.closest('[data-ns-dist]');
      if (nsDistBtn) {
        e.preventDefault();
        const sel = $('#ns-filter');
        if (sel) { sel.value = nsDistBtn.getAttribute('data-ns-dist') || ''; applyFilters({ force: true }); }
        return;
      }
      const copyBtn = target.closest('[data-copy]');
      if (copyBtn) {
        e.preventDefault();
        const text = copyBtn.getAttribute('data-copy') || '';
        copyText(text).then((ok) => {
          if (ok) { toast('已复制：' + truncate(text, 56), 'ok'); flashCopied(copyBtn); }
          else toast('复制失败，请手动选中文本复制', 'err');
        });
        return;
      }
      const scrollBtn = target.closest('[data-scroll-to]');
      if (scrollBtn) {
        const el = document.getElementById(scrollBtn.getAttribute('data-scroll-to') || '');
        if (el) {
          e.preventDefault();
          const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
          el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
          el.setAttribute('tabindex', '-1');
          try { el.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
        }
        return;
      }
      const actBtn = target.closest('[data-action]');
      if (actBtn) {
        const act = actBtn.getAttribute('data-action');
        if (act === 'random-item') { e.preventDefault(); pickRandomItem(); return; }
        if (act === 'retry-detail') { e.preventDefault(); handleRoute(); return; }
        if (act === 'retry-related') {
          e.preventDefault();
          if (ui.detail && ui.detail.qids && ui.detail.qids.length) fillRelatedQuests(ui.detail.qids);
          return;
        }
      }
    });

    /* 2) 全局键盘：Esc 关闭物品详情；"/" 聚焦搜索框 */
    document.addEventListener('keydown', (e) => {
      const t = e.target instanceof Element ? e.target : null;
      const editable = !!(t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
      if (e.key === 'Escape') {
        if (tagPop.open) { e.preventDefault(); e.stopPropagation(); closeTagPopover(true); return; }
        if (editable) return; // 输入框自行处理
        if (route.tab === 'items' && route.itemId) {
          e.preventDefault();
          window.location.hash = ui.savedListHash || '#/';
        }
        return;
      }
      if (e.key === '/' && !editable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (route.tab === 'items' && !route.itemId) {
          const input = $('#item-search');
          if (input) { e.preventDefault(); input.focus(); input.select(); }
        }
      }
    });

    /* 2b) 标签成员浮层：Tab 圈内循环、点击外部 / 滚动 / 缩放时关闭 */
    const tagPopEl = $('#tag-popover');
    if (tagPopEl) {
      tagPopEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab') return;
        const focusable = $$(TAG_POP_FOCUSABLE, tagPopEl).filter((el) => el.getClientRects().length > 0);
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && (document.activeElement === first || !tagPopEl.contains(document.activeElement))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault(); first.focus();
        }
      });
    }
    document.addEventListener('pointerdown', (e) => {
      if (!tagPop.open) return;
      const t = e.target instanceof Element ? e.target : null;
      if (!t) { closeTagPopover(false); return; }
      if (t.closest('#tag-popover')) return;
      if (tagPop.trigger && t.closest('[data-tag-pop]') === tagPop.trigger) return; // 交给 click 决定开关
      closeTagPopover(false);
    });
    window.addEventListener('resize', () => { if (tagPop.open) closeTagPopover(false); });
    // 打开浮层时记下滚动位置：点击按钮前浏览器可能刚把它滚进视口，排队的 scroll 事件
    // 到达时页面位置并未再变（delta≈0），此时不关闭；用户真正滚动（位置变化）才关闭。
    window.addEventListener('scroll', (e) => {
      if (!tagPop.open) return;
      if (typeof tagPop.openedAt === 'number' && e.timeStamp < tagPop.openedAt) return;
      if (Math.abs(window.scrollY - tagPop.scrollY) > 2 || Math.abs(window.scrollX - tagPop.scrollX) > 2) closeTagPopover(false);
    }, { passive: true });

    /* 3) 物品搜索 / 命名空间 / 加载更多 / 欢迎区 */
    const itemSearch = $('#item-search');
    if (itemSearch) {
      const schedule = () => {
        clearTimeout(itemsUi.timer);
        itemsUi.timer = setTimeout(() => { itemsUi.timer = null; applyFilters({ force: true }); }, 140);
      };
      itemSearch.addEventListener('compositionstart', () => { itemSearch.dataset.composing = '1'; });
      itemSearch.addEventListener('compositionend', () => { delete itemSearch.dataset.composing; updateItemSearchClear(); schedule(); });
      itemSearch.addEventListener('input', (e) => {
        if (e.isComposing || itemSearch.dataset.composing === '1') return;
        updateItemSearchClear();
        schedule();
      });
      itemSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (itemSearch.value) {
            e.preventDefault(); e.stopPropagation();
            clearItemSearch(true);
          }
          return;
        }
        if (e.key === 'Enter' && !e.isComposing) {
          if (itemSearch.dataset.composing === '1') return;
          e.preventDefault();
          clearTimeout(itemsUi.timer); itemsUi.timer = null;
          applyFilters({ force: true });
          const first = itemsUi.filtered && itemsUi.filtered[0];
          if (first) window.location.hash = hashForItem(first.id);
          else if (isFiltering()) toast('没有找到匹配的物品，换个关键词试试', '');
          return;
        }
      });
    }
    const itemSearchClear = $('#item-search-clear');
    if (itemSearchClear) itemSearchClear.addEventListener('click', () => clearItemSearch(true));
    const nsSel = $('#ns-filter');
    if (nsSel) nsSel.addEventListener('change', () => { clearTimeout(itemsUi.timer); itemsUi.timer = null; applyFilters({ force: true }); });
    for (const id of ['results-clear', 'btn-empty-clear']) {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', () => clearItemSearch(true));
    }
    for (const id of ['btn-random', 'btn-empty-random']) {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', () => pickRandomItem());
    }
    const moreBtn = $('#items-more-btn');
    if (moreBtn) moreBtn.addEventListener('click', () => renderNextPage());
    const g4Filters = $('#g4-items-filters');
    if (g4Filters) g4Filters.addEventListener('change', onG4FiltersChanged);
    const recentClear = $('#recent-clear');
    if (recentClear) recentClear.addEventListener('click', () => { saveRecent([]); renderRecent(); toast('已清空最近查看记录', ''); });
    for (const id of ['items-error-retry', 'quests-error-retry', 'acc-retry', 'guide-retry']) {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', () => handleRoute());
    }
    const aboutRetry = $('#about-retry');
    if (aboutRetry) aboutRetry.addEventListener('click', () => { load('stats', { force: true }).then(fillAbout).catch(fillAbout); });

    /* 4) 任务路线 */
    const refreshBtn = $('#btn-refresh-progress');
    if (refreshBtn) refreshBtn.addEventListener('click', () => refreshProgressFromServer());
    const tree = $('#chapter-tree');
    if (tree) {
      tree.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-group-toggle]') : null;
        if (!btn) return;
        const gid = btn.getAttribute('data-group-toggle');
        const group = btn.closest('.tree-group');
        if (!group) return;
        const collapsed = group.classList.toggle('is-collapsed');
        btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        if (collapsed) questsUi.collapsedGroups.add(gid); else questsUi.collapsedGroups.delete(gid);
      });
    }
    const qList = $('#quest-list');
    if (qList) {
      qList.addEventListener('click', (e) => {
        const head = e.target instanceof Element ? e.target.closest('.quest-card-head') : null;
        if (!head) return;
        const card = head.closest('.quest-card');
        if (card && card.dataset.qid) toggleQuestCard(card.dataset.qid);
      });
    }
    const qSearch = $('#quest-search');
    if (qSearch) {
      let qTimer = null;
      const syncQuestQuery = () => {
        questsUi.query = (qSearch.value || '').trim().toLowerCase();
        const cb = $('#quest-search-clear'); if (cb) cb.hidden = !qSearch.value;
        if (RES.quests.data) renderQuestList(questStats());
      };
      const schedule = () => {
        clearTimeout(qTimer);
        qTimer = setTimeout(() => { qTimer = null; syncQuestQuery(); }, 120);
      };
      qSearch.addEventListener('compositionstart', () => { qSearch.dataset.composing = '1'; });
      qSearch.addEventListener('compositionend', () => { delete qSearch.dataset.composing; schedule(); });
      qSearch.addEventListener('input', (e) => { if (e.isComposing || qSearch.dataset.composing === '1') return; schedule(); });
      qSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (qSearch.value) {
            e.preventDefault(); e.stopPropagation();
            qSearch.value = '';
            clearTimeout(qTimer); qTimer = null;
            syncQuestQuery();
            qSearch.focus();
          }
          return;
        }
        if (e.key === 'Enter' && !e.isComposing && qSearch.dataset.composing !== '1') {
          e.preventDefault();
          clearTimeout(qTimer); qTimer = null;
          syncQuestQuery();
        }
      });
    }
    const qSearchClear = $('#quest-search-clear');
    if (qSearchClear) {
      qSearchClear.addEventListener('click', () => {
        const qs = $('#quest-search');
        if (qs) { qs.value = ''; qs.focus(); }
        questsUi.query = '';
        qSearchClear.hidden = true;
        if (RES.quests.data) renderQuestList(questStats());
      });
    }
    const qIncomplete = $('#quest-incomplete');
    if (qIncomplete) {
      qIncomplete.addEventListener('change', () => {
        questsUi.incomplete = !!qIncomplete.checked;
        if (RES.quests.data) renderQuestList(questStats());
      });
    }
    const qEmptyClear = $('#quest-empty-clear');
    if (qEmptyClear) {
      qEmptyClear.addEventListener('click', () => {
        resetQuestFilters();
        if (RES.quests.data) renderQuestList(questStats());
      });
    }

    /* 5) 饰品推荐分类 tabs（点击 + 方向键） */
    const accCats = $('#acc-cats');
    if (accCats) {
      accCats.addEventListener('click', (e) => {
        const tab = e.target instanceof Element ? e.target.closest('.cat-tab') : null;
        if (!tab || !accCats.contains(tab)) return;
        const idx = Number(tab.dataset.accTab);
        if (Number.isFinite(idx)) selectAccRoute(idx);
      });
      accCats.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        const list = $$('.cat-tab', accCats);
        if (!list.length) return;
        let i = list.indexOf(document.activeElement);
        if (i < 0) i = accUi.active;
        if (e.key === 'ArrowLeft') i = (i - 1 + list.length) % list.length;
        else if (e.key === 'ArrowRight') i = (i + 1) % list.length;
        else if (e.key === 'Home') i = 0;
        else i = list.length - 1;
        e.preventDefault();
        selectAccRoute(i);
        const next = $$('.cat-tab', accCats)[i];
        if (next) next.focus();
      });
    }

    const ritualRetry = $('#ritual-retry');
    if (ritualRetry) {
      ritualRetry.addEventListener('click', () => {
        RES.rituals.status = 'idle';
        RES.rituals.error = null;
        handleRoute();
      });
    }

    window.addEventListener('hashchange', handleRoute);
  }

  function init() {
    bindEvents();
    load('stats').catch(() => {});
    handleRoute();
    // G5 性能：首页空闲时不再创建 16px 预热 WebGL2 context。该 idle 回调在慢机上会变成
    // 150–200ms 长任务（G5 冷首页长任务门槛 ≤150ms）；3D 的 WebGL2 context 改为首次进入时创建。
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
