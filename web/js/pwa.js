/* 勇者之章Ⅲ · PWA 渐进增强（新增文件，不依赖 app.js 内部状态）
 *
 * 设计原则（G5 / 不污染 G2）：
 *  - 只在 window.load 之后、浏览器空闲时注册 Service Worker；不阻塞首屏，不抢先发请求。
 *  - 不调用 clients.claim()：首次访问不受 SW 控制；在线 reload 后才受控。
 *  - 只负责：注册/更新 SW、离线提示条、给验收脚本一个只读探针 window.Y3PWA。
 *  - 不缓存业务数据本身；数据缓存由 sw.js 的 network-first 在同源 GET 成功后顺带写入。
 */
(function () {
  'use strict';

  if (window.Y3PWA) return;

  var SW_URL = './sw.js';
  var SW_SCOPE = './';
  var VERSION = '1.0.0';
  var RELOAD_GUARD_KEY = 'yz3.pwa.reload';
  var swSupported = 'serviceWorker' in navigator;
  var hadController = !!(swSupported && navigator.serviceWorker.controller);
  var registration = null;
  var reloaded = false;
  var banner = null;

  var state = {
    version: VERSION,
    supported: swSupported,
    secureContext: !!window.isSecureContext,
    status: swSupported ? 'idle' : 'unsupported',
    registered: false,
    ready: false,
    active: false,
    controlling: hadController,
    updateAvailable: false,
    offline: !navigator.onLine,
    lastError: '',
    registeredAt: 0,
    updatedAt: Date.now()
  };

  function snapshot() {
    return {
      version: state.version,
      supported: state.supported,
      secureContext: state.secureContext,
      status: state.status,
      registered: state.registered,
      ready: state.ready,
      active: state.active,
      controlling: state.controlling,
      updateAvailable: state.updateAvailable,
      offline: state.offline,
      lastError: state.lastError,
      registeredAt: state.registeredAt,
      updatedAt: state.updatedAt
    };
  }

  function setState(patch) {
    if (patch) {
      for (var k in patch) {
        if (Object.prototype.hasOwnProperty.call(patch, k)) state[k] = patch[k];
      }
    }
    state.updatedAt = Date.now();
    try { document.documentElement.dataset.pwaState = state.status; } catch (e) {}
    try {
      window.dispatchEvent(new CustomEvent('y3:pwa-status', { detail: snapshot() }));
    } catch (e) {}
    return snapshot();
  }

  function setError(err, fallback) {
    var msg = '';
    if (err) msg = String(err.message || err.name || err);
    if (!msg) msg = fallback || '未知错误';
    return setState({ status: 'error', lastError: msg });
  }

  /* ------------------------------ 离线提示条 ------------------------------ */

  var BANNER_CSS = [
    '#pwa-offline-banner{position:sticky;top:0;z-index:120;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 10px;margin:0;padding:9px clamp(12px,3vw,24px);background:#241b0c;color:#ffe9c2;border-bottom:1px solid rgba(231,195,124,.55);font:500 13px/1.55 "Microsoft YaHei","PingFang SC","Noto Sans SC",system-ui,sans-serif;text-align:center;letter-spacing:.01em;}',
    '#pwa-offline-banner[hidden]{display:none !important;}',
    '#pwa-offline-banner .pwa-offline-dot{flex:none;width:8px;height:8px;border-radius:50%;background:#e7c37c;box-shadow:0 0 0 3px rgba(231,195,124,.18);animation:pwa-offline-pulse 1.8s ease-in-out infinite;}',
    '#pwa-offline-banner .pwa-offline-text{min-width:0;}',
    '#pwa-offline-banner .pwa-offline-retry{flex:none;appearance:none;background:rgba(231,195,124,.12);color:#ffd991;border:1px solid rgba(231,195,124,.55);border-radius:999px;padding:2px 11px;font:inherit;font-weight:700;line-height:1.5;cursor:pointer;}',
    '#pwa-offline-banner .pwa-offline-retry:hover{background:rgba(231,195,124,.22);}',
    '#pwa-offline-banner .pwa-offline-retry:focus-visible{outline:2px solid #ffd991;outline-offset:2px;}',
    '@keyframes pwa-offline-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
    '@media (prefers-reduced-motion: reduce){#pwa-offline-banner .pwa-offline-dot{animation:none;}}'
  ].join('\n');

  function ensureBanner() {
    if (banner && banner.isConnected) return banner;
    banner = document.getElementById('pwa-offline-banner');
    if (banner) return banner;

    if (!document.body) return null;
    if (!document.getElementById('pwa-offline-style')) {
      var style = document.createElement('style');
      style.id = 'pwa-offline-style';
      style.textContent = BANNER_CSS;
      (document.head || document.documentElement).appendChild(style);
    }

    banner = document.createElement('div');
    banner.id = 'pwa-offline-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.hidden = true;
    banner.innerHTML = '<span class="pwa-offline-dot" aria-hidden="true"></span>' +
      '<span class="pwa-offline-text">离线中 · 已访问的页面与数据仍可用；收藏、笔记和计划会保存在本机。</span>' +
      '<button type="button" class="pwa-offline-retry">重试连接</button>';
    var btn = banner.querySelector('.pwa-offline-retry');
    if (btn) btn.addEventListener('click', function () { window.location.reload(); });

    // 插在 skip-link 之后、页面主内容之前，保持“跳到主要内容”仍是最先可聚焦的元素。
    var skip = document.querySelector('.skip-link');
    if (skip && skip.parentNode === document.body) {
      skip.parentNode.insertBefore(banner, skip.nextSibling);
    } else {
      document.body.insertBefore(banner, document.body.firstChild);
    }
    return banner;
  }

  function showOfflineBanner() {
    var el = ensureBanner();
    if (!el) return false;
    el.hidden = false;
    return true;
  }

  function hideOfflineBanner() {
    var el = banner || document.getElementById('pwa-offline-banner');
    if (el) el.hidden = true;
  }

  function syncOnlineState() {
    var offline = !navigator.onLine;
    setState({ offline: offline });
    if (offline) showOfflineBanner(); else hideOfflineBanner();
  }

  window.addEventListener('offline', syncOnlineState);
  window.addEventListener('online', syncOnlineState);

  /* ------------------------------ 注册与更新 ------------------------------ */

  function watchWorker(worker) {
    if (!worker) return;
    var onState = function () {
      var s = worker.state;
      if (s === 'installed' && navigator.serviceWorker.controller) {
        // 已有页面被旧 SW 控制：这是更新，不是首访。通知新 SW 立即接管下一轮导航。
        setState({ updateAvailable: true });
        try { worker.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
      }
      if (s === 'activated') {
        setState({ active: true, ready: true, registered: true, status: 'ready' });
      }
      if (s === 'redundant' && state.status === 'registering') {
        setState({ lastError: 'Service Worker 安装失败（网络或缓存写入被拒绝）' });
      }
    };
    worker.addEventListener('statechange', onState);
    onState();
  }

  function watchRegistration(reg) {
    if (!reg) return;
    if (reg.installing) watchWorker(reg.installing);
    if (reg.waiting) watchWorker(reg.waiting);
    if (reg.active) {
      setState({ active: true, ready: true, registered: true, status: 'ready', controlling: !!navigator.serviceWorker.controller });
    }
    reg.addEventListener('updatefound', function () {
      if (reg.installing) watchWorker(reg.installing);
    });
  }

  async function doRegister() {
    if (!swSupported) { setState({ status: 'unsupported' }); return; }
    if (!window.isSecureContext) {
      setState({ status: 'unsupported', lastError: '当前页面不是安全上下文（需 HTTPS 或 localhost）' });
      return;
    }
    if (state.ready) return;

    setState({ status: 'registering', lastError: '' });
    try {
      registration = await navigator.serviceWorker.register(SW_URL, {
        scope: SW_SCOPE,
        updateViaCache: 'none'
      });
      state.registered = true;
      state.registeredAt = Date.now();
      watchRegistration(registration);

      // ready 在所有页面共享的注册完成安装并激活后 resolve；首访页面本身仍不被控制。
      await navigator.serviceWorker.ready;
      var active = registration.active || (navigator.serviceWorker.controller || null);
      setState({
        status: 'ready',
        registered: true,
        ready: true,
        active: !!registration.active,
        controlling: !!navigator.serviceWorker.controller,
        lastError: active ? '' : state.lastError
      });
      if (registration.active) {
        try { document.documentElement.dataset.pwaBuild = registration.active.scriptURL || ''; } catch (e) {}
      }
    } catch (err) {
      // 离线首访 / 安装失败：页面照常可用，只记录错误，不抛异常打扰 app。
      setError(err, 'Service Worker 注册失败');
    }
  }

  function scheduleRegister() {
    if (!swSupported) { setState({ status: 'unsupported' }); return; }
    var kick = function () {
      var go = function () { doRegister(); };
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(go, { timeout: 2200 });
      } else {
        setTimeout(go, 900);
      }
    };
    if (document.readyState === 'complete') {
      // pwa.js 被异步注入时也不阻塞：稍等片刻让页面先完成自己的收尾绘制再注册。
      setTimeout(kick, 300);
    } else {
      window.addEventListener('load', function () {
        // load 后等首屏稳定一小会儿再进空闲队列，避免抢占 G2 首屏指标测量窗口。
        setTimeout(kick, 700);
      }, { once: true });
    }
  }

  if (swSupported) {
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      var wasControlled = hadController;
      hadController = true;
      setState({ controlling: true, ready: true, active: true, status: 'ready', updateAvailable: false });
      // 只有“旧 SW 被新版本替换”才自动刷新一次；首访激活不 claim，不会走到这里。
      if (!wasControlled || reloaded) return;
      var guard = false;
      try { guard = sessionStorage.getItem(RELOAD_GUARD_KEY) === '1'; } catch (e) {}
      if (guard) return;
      reloaded = true;
      try { sessionStorage.setItem(RELOAD_GUARD_KEY, '1'); } catch (e) {}
      window.location.reload();
    });
  }

  /* ------------------------------ 探针与启动 ------------------------------ */

  window.Y3PWA = {
    version: VERSION,
    getState: snapshot,
    showOfflineNotice: showOfflineBanner,
    hideOfflineNotice: hideOfflineBanner
  };

  try {
    document.documentElement.dataset.pwaState = state.status;
    document.documentElement.dataset.pwaSupported = swSupported ? '1' : '0';
  } catch (e) {}

  function boot() {
    if (!document.getElementById('pwa-offline-banner')) ensureBanner();
    syncOnlineState();
    scheduleRegister();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
