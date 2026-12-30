/* 勇者之章Ⅲ · Service Worker（新增文件；只服务同源静态资源）
 *
 * 策略（与 docs/验收/artifacts/g2/g2_contract.md 的 PWA 约定一致）：
 *  - 安装：预缓存“静态壳” SHELL（index/html/css/js/图标），不含 data/*、3D 模块、全量图标。
 *  - 激活：删除旧构建的 yz3-* 缓存；**不调用 clients.claim()**，首访页面不受 SW 控制，
 *          在线 reload 后才由本 SW 接管；这样 G2 首次进入 3D 路由时资源仍走原生网络，
 *          不会被 SW 的 network-first 改写或吞掉 page request 事件。
 *  - 同源 GET：network-first → 成功则写入 runtime 缓存（数据、已访问的图标/HTML/3D 等），
 *          断网时回退缓存；导航还回退 SHELL 的 index.html（SPA 的 hash 路由共用同一文档）。
 *  - /api/*：完全不拦截、不缓存（POST 刷新进度等保持原有错误处理）。
 *  - 跨域 URL：不拦截，页面本身也不允许任何外部运行时请求。
 *  - 更新：构建号变化 → 新缓存名；install 完成即 skipWaiting，旧页面由 pwa.js 监听
 *          controllerchange 后自动刷新一次（首次访问不会发生，因为没有 claim）。
 */
'use strict';

/** 每次发布静态壳/缓存策略变更时递增；缓存名必须带上它。 */
var SW_BUILD = '2026-12-19.11'; // v14 细节补齐（limits/前置/加载条件/excluded机制/非3D入口/数据缺失明示/标签原id）
var CACHE_PREFIX = 'yz3-';
var SHELL_CACHE = CACHE_PREFIX + 'shell-' + SW_BUILD;
var RUNTIME_CACHE = CACHE_PREFIX + 'runtime-' + SW_BUILD;

var SCOPE = new URL('./', self.location.href);
var INDEX_URL = new URL('./index.html', SCOPE).href;

/**
 * 静态壳清单 —— 只放“离线打开页面必需、且不随数据增长”的文件。
 * 不在这里放：data/**.json、items/*、web/vendor/three/**、js/ritual3d*.js、ritual-layout.js、
 * ritual3d-fallback.js、js/item3d*.js、item3d-embed.css、item3d.html、全量 web/icons/*.png。
 * （物品 3D 与仪式厅一样按需加载，访问后进 runtime 缓存。）
 * G4 三件套（web/g4.css、web/js/planner-core.js、web/js/g4-terminal.js）是首页 shell 的一部分，
 * 已在下面加入；若 G4 改名/新增首屏静态资源，请同步修改本数组并递增 SW_BUILD。
 */
var SHELL_ASSETS = [
  './index.html',
  './style.css',
  './g4.css',
  './theme-light.css',
  './app.js',
  './js/planner-core.js',
  './js/g4-terminal.js',
  './js/pwa.js',
  './manifest.webmanifest',
  './icons/pwa/icon-192.png',
  './icons/pwa/icon-512.png',
  './icons/pwa/icon-maskable-512.png'
];

/** 把相对路径解析为绝对 URL；scope 固定为 sw.js 同级根目录。 */
function shellUrls() {
  return SHELL_ASSETS.map(function (p) { return new URL(p, SCOPE).href; });
}

/* ------------------------------- install ------------------------------- */

self.addEventListener('install', function (event) {
  event.waitUntil((function () {
    // 同时建立 runtime 缓存（空缓存即可）：离线验收在首访后即可看到
    // yz3-shell-<build> 与 yz3-runtime-<build> 成对存在，不必等首次 reload。
    return Promise.all([caches.open(SHELL_CACHE), caches.open(RUNTIME_CACHE)]).then(function (opened) {
      // 逐个 add 便于在日志里定位缺哪个文件；全部成功才允许 SW 安装。
      return opened[0].addAll(shellUrls());
    }).then(function () {
      // 新 SW 立即进入 activating；不会 claim 现有页面，只在下次导航/刷新时接管。
      return self.skipWaiting();
    });
  })());
});

/* ------------------------------- activate ------------------------------ */

self.addEventListener('activate', function (event) {
  event.waitUntil((function () {
    return caches.keys().then(function (keys) {
      var stale = keys.filter(function (k) {
        return k.indexOf(CACHE_PREFIX) === 0 && k !== SHELL_CACHE && k !== RUNTIME_CACHE;
      });
      return Promise.all(stale.map(function (k) { return caches.delete(k); }));
    }).then(function () {
      // 明确不调用 self.clients.claim()：
      //  - 首次在线访问：页面保持未受控，G2 的 coldAdded / 懒加载 0 字节仍是原生网络事实；
      //  - 用户 reload 后新页面自然落在 SW 的 fetch 处理里，离线验收从那一刻开始。
      return undefined;
    });
  })());
});

/* -------------------------------- message ------------------------------ */

self.addEventListener('message', function (event) {
  var data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'GET_BUILD' && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ build: SW_BUILD, shellCache: SHELL_CACHE, runtimeCache: RUNTIME_CACHE });
  }
});

/* --------------------------------- fetch ------------------------------- */

function isApiPath(url) {
  var p = url.pathname;
  if (p.indexOf(SCOPE.pathname) === 0) p = p.slice(SCOPE.pathname.length);
  return p === 'api' || p.indexOf('api/') === 0;
}

function isCacheable(res) {
  // 只缓存自己的 200 响应：不缓存 404 错误页、206 Range、opaque 跨域响应、浏览器内部响应。
  return !!res && res.status === 200 && (res.type === 'basic' || res.type === 'default');
}

function offlineJson(url) {
  return new Response(JSON.stringify({
    ok: false,
    offline: true,
    error: 'offline-not-cached',
    message: '当前离线，且该资源尚未被缓存：' + url.pathname
  }), {
    status: 503,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function offlineHtml() {
  var html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>离线 · 勇者之章Ⅲ</title>' +
    '<style>html{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070a13;color:#ece7db;font:16px/1.7 "Microsoft YaHei","PingFang SC",system-ui,sans-serif}main{max-width:36em;padding:2em;text-align:center}h1{font-size:1.5em;color:#f0d08f}p{color:#b9b3a6}button{margin-top:1em;padding:.5em 1.2em;border-radius:999px;border:1px solid rgba(231,195,124,.55);background:transparent;color:#ffd991;font:inherit;cursor:pointer}</style>' +
    '</head><body><main><h1>离线中 · 这个页面还没有缓存</h1>' +
    '<p>请先联网访问一次该页面，之后断网也能查看已访问过的内容。</p>' +
    '<button type="button" onclick="location.reload()">重试连接</button></main></body></html>';
  return new Response(html, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

/* 1×1 透明 GIF：离线时未缓存的图标不应把控制台刷满 503，也不该出现碎图。 */
var TRANSPARENT_GIF = new Uint8Array([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00,
  0x80, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff,
  0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
  0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b
]);

function offlineImage() {
  return new Response(TRANSPARENT_GIF, {
    status: 200,
    headers: {
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store'
    }
  });
}

async function networkFirst(request, url) {
  var isNavigate = request.mode === 'navigate' || request.destination === 'document';

  try {
    // 同源 network-first：在线永远拿真实网络结果（服务端数据/页面更新即时可见）。
    var fresh = await fetch(request);
    if (isCacheable(fresh)) {
      try {
        var runtime = await caches.open(RUNTIME_CACHE);
        await runtime.put(request, fresh.clone());
      } catch (e) {
        // 缓存写入失败（配额/不可缓存响应）不影响在线响应返回。
      }
    }
    return fresh;
  } catch (e) {
    // 断网（或网络层失败）：先查 runtime 里有没有这个 URL 的最近成功响应。
    var cached = await caches.match(request);
    if (cached) return cached;

    if (isNavigate) {
      // SPA 的 hash 路由共用同一份 index.html；只要在线访问过一次（或安装过 SW），离线也能打开外壳。
      var shell = await caches.open(SHELL_CACHE);
      var index = await shell.match(INDEX_URL);
      if (index) return index;
      return offlineHtml();
    }
    if (request.destination === 'image') return offlineImage();
    return offlineJson(url);
  }
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== SCOPE.origin) return;          // 外部请求不拦截、不缓存
  if (isApiPath(url)) return;                        // /api/* 完全不接管
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  event.respondWith(routeStrategy(request, url, event));
});

/* v10 分级策略（构建号递增即整缓存失效，覆盖新包不会吃旧文件）：
 * - cache-first：除进度类外全部随构建走，命中零网络（改文件必须递增 SW_BUILD）；
 * - network-first：data/progress.json、data/stats.json（会被刷新脚本改写）。 */
function relPath(url) {
  var p = url.pathname;
  if (p.indexOf(SCOPE.pathname) === 0) p = p.slice(SCOPE.pathname.length);
  return p;
}
async function cacheFirst(request, url) {
  var cached = await caches.match(request);
  if (cached) return cached;
  return networkFirst(request, url);
}
async function staleWhileRevalidate(request, url, event) {
  var cached = await caches.match(request);
  var network = fetch(request).then(async function (fresh) {
    if (isCacheable(fresh)) {
      try {
        var runtime = await caches.open(RUNTIME_CACHE);
        await runtime.put(request, fresh.clone());
      } catch (e) {}
    }
    return fresh;
  });
  if (cached) {
    if (event && event.waitUntil) event.waitUntil(network.catch(function () {}));
    return cached;
  }
  try { return await network; }
  catch (e) { return networkFirst(request, url); }
}
function routeStrategy(request, url, event) {
  var rel = relPath(url);
  // 进度类数据会被刷新脚本改写，永远走网络；其余随构建走，cache-first 零网络。
  // 改任何静态文件/数据后必须递增 SW_BUILD（见文件头），否则旧缓存不失效。
  if (rel === 'data/progress.json' || rel === 'data/stats.json') {
    return networkFirst(request, url);
  }
  return cacheFirst(request, url);
}
