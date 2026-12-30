#!/usr/bin/env node
/**
 * 勇者之章Ⅲ v3.11.5 本地图鉴 · 本地服务器
 * ---------------------------------------------------------------------------
 * 零依赖，只使用 Node.js 内置模块（需要 Node 18+，推荐 Node 24）。
 *
 * 功能：
 *   1. 静态托管 ./web 目录（默认 http://127.0.0.1:8765）
 *   2. GET  /api/health            → { ok: true }
 *   3. POST /api/refresh-progress  → 调用 build_data.py --progress-only 刷新存档进度
 *   4. 端口被占用时自动顺延（最多 20 个端口），启动后视情况打开系统默认浏览器
 *   5. Ctrl+C / SIGTERM 优雅退出
 *
 * 用法：
 *   node server.mjs [--port 8765] [--host 127.0.0.1] [--no-open]
 *   PORT=8800 node server.mjs
 *
 * 更多说明见 README.md（开发者说明 / 自测说明见 docs/SERVER_TESTS.md）。
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.dirname(__filename);
const WEB_ROOT = path.join(ROOT, 'web');
const INDEX_FILE = path.join(WEB_ROOT, 'index.html');
const STATS_FILE = path.join(WEB_ROOT, 'data', 'stats.json');
const BUILD_SCRIPT = path.join(ROOT, 'build_data.py');

const APP_NAME = '勇者之章Ⅲ 本地图鉴';
const DEFAULT_PORT = 8765;
const DEFAULT_HOST = '127.0.0.1';
const MAX_PORT_TRIES = 20; // 端口被占用时最多尝试的端口数（含起始端口）
const DEFAULT_REFRESH_TIMEOUT_MS = 120_000;
const REFRESH_TIMEOUT_MS = (() => {
  const n = Number(process.env.YH3_REFRESH_TIMEOUT_MS);
  return Number.isFinite(n) && n >= 1000 ? Math.min(n, 600_000) : DEFAULT_REFRESH_TIMEOUT_MS;
})();
const MAX_OUTPUT_CHARS = 32_000; // 子进程输出保留的最大字符数（用于错误信息尾部）

// ---------------------------------------------------------------------------
// 运行时状态（只读/退出用）
// ---------------------------------------------------------------------------
const runtime = {
  server: null,
  activeChild: null, // 正在运行的 build_data.py 子进程
  shuttingDown: false,
};

// 正在进行的刷新任务；并发请求复用同一个 Promise（单飞）
let refreshPromise = null;

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------
function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

function isInsideOrSame(root, target) {
  return target === root || isInside(root, target);
}

function fileExists(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function displayHost(host) {
  // 监听在通配地址时，浏览器应访问本机回环地址
  if (!host || host === '0.0.0.0' || host === '::' || host === '::0') return '127.0.0.1';
  if (host.includes(':') && !host.startsWith('[')) return `[${host}]`; // IPv6
  return host;
}

/** 取子进程输出末尾若干字符，用于错误的可读摘要 */
function tailOf(text, max = 600) {
  const t = String(text || '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!t) return '';
  if (t.length <= max) return t;
  return '…' + t.slice(-max);
}

// ---------------------------------------------------------------------------
// MIME 类型
// ---------------------------------------------------------------------------
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.zip': 'application/zip',
};

// ---------------------------------------------------------------------------
// HTTP 响应助手
// ---------------------------------------------------------------------------
function sendJson(req, res, status, payload, extraHeaders = {}) {
  if (res.writableEnded || res.destroyed) return;
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  if (req.method === 'HEAD') res.end();
  else res.end(body);
}

function sendText(req, res, status, text, extraHeaders = {}) {
  if (res.writableEnded || res.destroyed) return;
  const body = Buffer.from(String(text), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  if (req.method === 'HEAD') res.end();
  else res.end(body);
}

// ---------------------------------------------------------------------------
// 静态文件
// ---------------------------------------------------------------------------

/**
 * 不信任原始 URL 的路径部分：任何把 .. 当路径段、空字节、盘符/反斜杠绕行的请求一律 400。
 * 注意这里只看“路径段是否等于 ..”，所以 "..a.png" 这类正常文件名不受影响。
 */
function hasTraversal(decoded) {
  if (decoded.includes('\0')) return true;
  return decoded
    .replace(/\\/g, '/')
    .split('/')
    .some((seg) => seg === '..');
}

const WIN_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

/** 判断一个已解码的路径段是否不允许作为 web/ 下的文件名 */
function isUnsafeSegment(seg) {
  if (seg === '..' || seg.includes('\0')) return true;
  if (seg.startsWith('.')) return true; // 不对外暴露隐藏文件/目录
  if (process.platform === 'win32') {
    if (/[<>:"|?*]/.test(seg)) return true;
    if (/[. ]$/.test(seg)) return true; // Windows 会悄悄去掉尾随点/空格，避免歧义
    if (WIN_RESERVED_NAME.test(seg)) return true; // CON / NUL / COM1 ...
  }
  return false;
}

async function handleStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    writeAllow(res, 'GET, HEAD');
    return sendText(req, res, 405, '405 方法不允许：静态资源只支持 GET / HEAD');
  }

  // 使用原始 req.url（而不是已归一化的 url.pathname）判断穿越：
  // new URL() 会把 /../ 归一化掉，单靠它查不出 /../README.md。
  const rawUrl = req.url || '/';
  const rawPath = rawUrl.startsWith('/') ? rawUrl.split('#')[0].split('?')[0] : url.pathname;

  let decodedRaw;
  try {
    decodedRaw = decodeURIComponent(rawPath);
  } catch {
    return sendText(req, res, 400, '400 请求路径的 URL 编码无效');
  }
  if (hasTraversal(decodedRaw)) {
    return sendText(req, res, 400, '400 非法路径：禁止访问 web/ 目录以外的内容');
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    return sendText(req, res, 400, '400 请求路径的 URL 编码无效');
  }
  const segments = decodedPath
    .replace(/\\/g, '/')
    .split('/')
    .filter((s) => s !== '' && s !== '.');
  if (segments.some(isUnsafeSegment)) {
    return sendText(req, res, 400, '400 非法路径');
  }

  const relPath = segments.join(path.sep);
  let filePath = path.resolve(WEB_ROOT, relPath || 'index.html');
  if (!isInside(WEB_ROOT, filePath)) {
    return sendText(req, res, 400, '400 非法路径');
  }

  let stat = null;
  try {
    stat = await fsp.stat(filePath);
  } catch (err) {
    if (err && !['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'].includes(err.code)) {
      console.error(`[static] stat 失败 ${filePath}: ${err.message}`);
    }
  }

  if (!stat) {
    // 兜底：不带扩展名的页面路径 + 浏览器导航请求（Accept 含 text/html）→ 回退 index.html。
    // （前端用 hash 路由，正常不会发这类请求；这里只是防止旧链接/意外刷新出现 404。）
    const acceptsHtml = String(req.headers.accept || '').includes('text/html');
    if (relPath && path.extname(relPath) === '' && acceptsHtml) {
      try {
        stat = await fsp.stat(INDEX_FILE);
        filePath = INDEX_FILE;
      } catch {
        /* index.html 不存在 → 按 404 处理 */
      }
    }
  }

  if (!stat || !stat.isFile()) {
    return sendText(req, res, 404, `404 未找到: ${url.pathname}`);
  }

  await streamFile(req, res, filePath, stat);
}

const gzipCache = new Map(); // v10: filePath -> {etag, gz}

async function streamFile(req, res, filePath, stat) {
  // 防符号链接越界：真实路径必须仍在 web/ 内（web/ 内普通文件都满足）
  try {
    const [realRoot, realFile] = await Promise.all([fsp.realpath(WEB_ROOT), fsp.realpath(filePath)]);
    if (!isInsideOrSame(realRoot, realFile)) {
      return sendText(req, res, 404, '404 未找到');
    }
  } catch {
    return sendText(req, res, 404, '404 未找到');
  }

  const rel = path.relative(WEB_ROOT, filePath).split(path.sep).join('/');
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  // v10 缓存分级：图标/贴图/vendor 长缓存；其余 ETag 协商（改了才重新下载，未改 304）。
  const longCache = rel.startsWith('icons/') || rel.startsWith('item3d-assets/') || rel.startsWith('vendor/');
  const cacheControl = longCache ? 'public, max-age=2592000, immutable' : 'no-cache';
  const etag = '"' + stat.size.toString(36) + '-' + Math.floor(stat.mtimeMs).toString(36) + '"';

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { 'ETag': etag, 'Cache-Control': cacheControl });
    res.end();
    return;
  }

  // v10 gzip：文本类（html/js/css/json/svg）压缩后传输，压缩结果按 etag 内存缓存。
  const compressible = ['.html', '.htm', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.md', '.xml', '.webmanifest'].includes(ext);
  const acceptGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  if (compressible && acceptGzip && stat.size > 1024) {
    try {
      let body = gzipCache.get(filePath);
      if (!body || body.etag !== etag) {
        const raw = await fsp.readFile(filePath);
        body = { etag, gz: zlib.gzipSync(raw, { level: 6 }) };
        if (gzipCache.size > 200) gzipCache.clear();
        gzipCache.set(filePath, body);
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': String(body.gz.length),
        'Content-Encoding': 'gzip',
        'Vary': 'Accept-Encoding',
        'Cache-Control': cacheControl,
        'ETag': etag,
        'Last-Modified': stat.mtime.toUTCString(),
      });
      res.end(req.method === 'HEAD' ? undefined : body.gz);
      return;
    } catch { /* 压缩失败回退明文流 */ }
  }

  const headers = {
    'Content-Type': contentType,
    'Content-Length': String(stat.size),
    'Cache-Control': cacheControl,
    'ETag': etag,
    'Last-Modified': stat.mtime.toUTCString(),
  };

  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.once('error', (err) => {
    console.error(`[static] 读取失败 ${filePath}: ${err.message}`);
    if (!res.headersSent) {
      try {
        sendText(req, res, 500, '500 读取文件失败');
      } catch {
        res.destroy();
      }
    } else {
      res.destroy();
    }
  });
  stream.once('open', () => {
    if (res.destroyed || res.writableEnded) {
      stream.destroy();
      return;
    }
    res.writeHead(200, headers);
    stream.pipe(res);
  });
  res.once('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
function writeAllow(res, allow) {
  if (!res.headersSent) res.setHeader('Allow', allow);
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  if (pathname === '/api/health') {
    if (req.method === 'GET' || req.method === 'HEAD') {
      return sendJson(req, res, 200, { ok: true });
    }
    writeAllow(res, 'GET, HEAD');
    return sendJson(req, res, 405, { ok: false, error: '只支持 GET 请求' });
  }

  if (pathname === '/api/refresh-progress') {
    if (req.method !== 'POST') {
      writeAllow(res, 'POST');
      return sendJson(req, res, 405, { ok: false, error: '只支持 POST 请求' });
    }
    return handleRefreshProgress(req, res);
  }

  // 其它 /api/* 一律 404 JSON（包括 /api 本身）
  return sendJson(req, res, 404, { ok: false, error: '接口不存在' });
}

async function handleRefreshProgress(req, res) {
  try {
    // 只接受同源页面的调用：带 Origin 的跨站请求会被浏览器标成别的 host，直接拒绝
    const origin = req.headers.origin;
    if (origin) {
      let sameOrigin = false;
      try {
        sameOrigin = new URL(origin).host === String(req.headers.host || '');
      } catch {
        sameOrigin = false;
      }
      if (!sameOrigin) {
        return sendJson(req, res, 403, { ok: false, error: '跨站请求被拒绝' });
      }
    }

    // 本接口不需要请求体；丢弃任何请求体，避免占住连接
    req.resume();

    const result = await refreshProgress();
    if (result.ok) {
      return sendJson(req, res, 200, { ok: true, message: '存档进度已刷新' });
    }
    return sendJson(req, res, 500, {
      ok: false,
      error: result.error || '存档进度刷新失败',
    });
  } catch (err) {
    console.error('[refresh] 未预期的错误:', err);
    if (!res.headersSent) {
      return sendJson(req, res, 500, {
        ok: false,
        error: `存档进度刷新失败: ${err && err.message ? err.message : String(err)}`,
      });
    }
    res.destroy();
  }
}

// ---------------------------------------------------------------------------
// 存档进度刷新：py build_data.py --progress-only（回退 python）
// ---------------------------------------------------------------------------
function pythonCandidates() {
  // 可选：YH3_PYTHON 指定解释器（路径或命令名），优先于默认探测
  const override = String(process.env.YH3_PYTHON || '').trim();
  if (override) return [{ cmd: override, args: [] }];
  if (process.platform === 'win32') {
    return [
      { cmd: 'py', args: [] },
      { cmd: 'python', args: [] },
      { cmd: 'python3', args: [] },
    ];
  }
  return [
    { cmd: 'python3', args: [] },
    { cmd: 'python', args: [] },
  ];
}

/**
 * 强制结束一个子进程。Windows 下 py.exe 可能还派生了一层 python.exe：
 * 先用 taskkill /T 结束整棵进程树，等它结束后再兜底 child.kill()，
 * 避免先杀 py.exe 导致 python.exe 变成孤儿继续跑。
 */
function killChildTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;

  const fallbackKill = () => {
    try {
      if (child.exitCode === null) child.kill();
    } catch {
      /* 已退出 */
    }
  };

  if (process.platform === 'win32' && child.pid) {
    let finished = false;
    const runFallbackOnce = () => {
      if (finished) return;
      finished = true;
      fallbackKill();
    };
    try {
      const k = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
      k.on('error', runFallbackOnce);
      k.on('close', runFallbackOnce);
    } catch {
      runFallbackOnce();
    }
    const t = setTimeout(runFallbackOnce, 1500);
    t.unref?.();
    return;
  }

  try {
    child.kill('SIGTERM');
  } catch {
    /* 已退出 */
  }
  const t = setTimeout(() => {
    try {
      if (child.exitCode === null) child.kill('SIGKILL');
    } catch {
      /* 已退出 */
    }
  }, 1000);
  t.unref?.();
}

/** 运行一次 `cmd [args...] build_data.py --progress-only`，返回 {code, signal, timedOut, output} 或 {spawnError}。 */
function spawnBuildOnce(cmd, args) {
  return new Promise((resolve) => {
    let child = null;
    let settled = false;
    let output = '';
    let timedOut = false;
    let timer = null;
    let killTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(killTimer);
      if (runtime.activeChild === child) runtime.activeChild = null;
      resolve(result);
    };

    try {
      child = spawn(cmd, [...args, BUILD_SCRIPT, '--progress-only'], {
        cwd: ROOT,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
      });
    } catch (err) {
      resolve({ spawnError: err });
      return;
    }

    runtime.activeChild = child;

    const append = (chunk, isErr) => {
      const text = chunk.toString('utf8');
      output = (output + text).slice(-MAX_OUTPUT_CHARS);
      // 把 build_data.py 的日志实时转发到本服务器控制台（方便排查）
      try {
        if (isErr) process.stderr.write(text);
        else process.stdout.write(text);
      } catch {
        /* 控制台不可写时忽略 */
      }
    };
    child.stdout.on('data', (c) => append(c, false));
    child.stderr.on('data', (c) => append(c, true));

    // 超时保护：不能因为 build_data.py 卡住而让刷新请求永远挂着
    timer = setTimeout(() => {
      timedOut = true;
      console.error(
        `\n[refresh] build_data.py 运行超过 ${Math.round(REFRESH_TIMEOUT_MS / 1000)} 秒，正在终止 ...`
      );
      killChildTree(child);
      // 万一 kill 后迟迟等不到 close，也在 3 秒后兜底返回
      killTimer = setTimeout(
        () => finish({ code: null, signal: 'SIGKILL', timedOut: true, output }),
        3000
      );
      killTimer.unref?.();
    }, REFRESH_TIMEOUT_MS);
    timer.unref?.();

    child.on('error', (err) => finish({ spawnError: err }));
    child.on('close', (code, signal) => finish({ code, signal, timedOut, output }));
  });
}

async function doRefreshProgress() {
  const startedAt = Date.now();
  const candidates = pythonCandidates();
  let lastSpawnError = '';

  console.log(`[refresh] 开始刷新存档进度：${candidates[0].cmd} build_data.py --progress-only`);

  for (let i = 0; i < candidates.length; i++) {
    const { cmd, args } = candidates[i];
    const result = await spawnBuildOnce(cmd, args);

    if (result.spawnError) {
      const err = result.spawnError;
      lastSpawnError = `无法启动 "${cmd}"（${err.code || err.message}）`;
      console.warn(`[refresh] ${lastSpawnError}`);
      // 只有“命令不存在/不能执行”才回退到下一个候选（py → python → python3）
      const notAvailable = err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM';
      if (notAvailable && i + 1 < candidates.length) {
        console.warn(`[refresh] 回退尝试 "${candidates[i + 1].cmd}" ...`);
        continue;
      }
      if (notAvailable) break;
      continue;
    }

    if (result.timedOut) {
      return {
        ok: false,
        error: `刷新超时：build_data.py 运行超过 ${Math.round(REFRESH_TIMEOUT_MS / 1000)} 秒，已终止。`,
      };
    }

    if (result.code === 0) {
      console.log(`[refresh] 存档进度已刷新（耗时 ${Date.now() - startedAt} ms）`);
      return { ok: true };
    }

    const tail = tailOf(result.output);
    const reason = result.signal
      ? `被信号 ${result.signal} 终止`
      : `退出码 ${result.code === null || result.code === undefined ? '未知' : result.code}`;
    console.error(`[refresh] build_data.py 执行失败（${reason}）`);
    return {
      ok: false,
      error: `刷新失败（build_data.py ${reason}）${tail ? '：' + tail : ''}`,
    };
  }

  return {
    ok: false,
    error: `无法调用 Python 运行 build_data.py（${lastSpawnError || '未找到 py / python'}）。请先安装 Python 3 并加入 PATH，或设置环境变量 YH3_PYTHON 指定解释器路径。`,
  };
}

/** 单飞：同一时刻只跑一个 build_data.py；期间到达的新请求复用同一个 Promise。 */
function refreshProgress() {
  if (refreshPromise) {
    console.log('[refresh] 已有刷新任务正在进行，本次请求复用同一个任务');
    return refreshPromise;
  }
  refreshPromise = doRefreshProgress()
    .catch((err) => {
      console.error('[refresh] 刷新任务异常:', err);
      return { ok: false, error: `刷新失败: ${err && err.message ? err.message : String(err)}` };
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

// ---------------------------------------------------------------------------
// 请求总入口
// ---------------------------------------------------------------------------
async function handleRequest(req, res) {
  // 基础安全响应头（writeHead 时会与之后的头合并）
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  let url;
  try {
    url = new URL(req.url || '/', 'http://127.0.0.1');
  } catch {
    return sendText(req, res, 400, '400 请求地址无效');
  }

  const pathname = url.pathname;

  // API 路由
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return handleApi(req, res, url);
  }

  // 静态资源
  return handleStatic(req, res, url);
}

function createHttpServer() {
  return http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('[错误] 处理请求失败:', err);
      try {
        if (!res.headersSent) sendText(req, res, 500, '500 服务器内部错误');
        else if (!res.writableEnded) res.destroy();
      } catch {
        /* 连接可能已断开 */
      }
    });
  });
}

// ---------------------------------------------------------------------------
// 监听 / 端口顺延
// ---------------------------------------------------------------------------
function listenOnce(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    try {
      // exclusive: 避免 Windows 上 SO_REUSEADDR 让两个进程“同时”绑上同一端口造成误判
      server.listen({ port, host, exclusive: true });
    } catch (err) {
      server.removeListener('error', onError);
      server.removeListener('listening', onListening);
      reject(err);
    }
  });
}

/**
 * 从 basePort 开始依次尝试监听；被占用（EADDRINUSE）则 +1，最多尝试 MAX_PORT_TRIES 个端口。
 * basePort === 0 时交给系统分配一个空闲端口（只尝试一次）。
 */
async function startListening(host, basePort) {
  const attempts = basePort === 0 ? 1 : Math.min(MAX_PORT_TRIES, 65536 - basePort);
  let lastErr = null;

  for (let i = 0; i < attempts; i++) {
    const port = basePort === 0 ? 0 : basePort + i;
    const server = createHttpServer();
    try {
      await listenOnce(server, port, host);
      const address = server.address();
      const actualPort = address && typeof address === 'object' ? address.port : port;
      return { server, port: actualPort, requestedPort: port };
    } catch (err) {
      lastErr = err;
      if (err && err.code === 'EADDRINUSE') {
        if (basePort !== 0) {
          if (i < attempts - 1) console.log(`端口 ${port} 已被占用，尝试 ${port + 1} ...`);
          else console.log(`端口 ${port} 已被占用。`);
        }
        try {
          server.close();
        } catch {
          /* 尚未开始监听，忽略 */
        }
        continue;
      }
      try {
        server.close();
      } catch {
        /* 忽略 */
      }
      throw err;
    }
  }

  const err = new Error(
    `端口 ${basePort} 起连续 ${attempts} 个端口均被占用，无法启动服务器`
  );
  err.code = 'EADDRINUSE';
  err.cause = lastErr;
  throw err;
}

// ---------------------------------------------------------------------------
// 打开浏览器 / 优雅退出
// ---------------------------------------------------------------------------
function shouldAutoOpen(cli) {
  if (cli.open === false) return false;
  if (cli.open === true) return true;
  const ci = String(process.env.CI ?? '').trim().toLowerCase();
  if (ci && ci !== '0' && ci !== 'false' && ci !== 'no') return false; // CI 环境不弹浏览器
  const noOpen = String(process.env.YH3_NO_OPEN ?? '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(noOpen)) return false;
  // 默认只在交互式终端（双击 bat / 前台跑 node）时自动打开；被脚本/管道启动时不打扰桌面
  return Boolean(process.stdout.isTTY);
}

function openBrowser(url) {
  let cmd;
  let args;
  if (process.platform === 'win32') {
    cmd = 'cmd.exe';
    args = ['/d', '/c', 'start', '', url]; // 空串是 start 的窗口标题占位
  } else if (process.platform === 'darwin') {
    cmd = 'open';
    args = [url];
  } else {
    cmd = 'xdg-open';
    args = [url];
  }
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', (err) => {
      console.warn(`[提示] 无法自动打开浏览器（${err.message}），请手动访问 ${url}`);
    });
    child.unref();
  } catch (err) {
    console.warn(`[提示] 无法自动打开浏览器（${err && err.message}），请手动访问 ${url}`);
  }
}

function shutdown(signal) {
  if (runtime.shuttingDown) {
    console.log('\n再次收到退出信号，强制退出。');
    process.exit(1);
  }
  runtime.shuttingDown = true;
  console.log(`\n收到 ${signal}，正在停止服务器 ...`);

  // 若刷新子进程还在跑，一并结束，避免留下孤儿进程或写坏进度文件
  if (runtime.activeChild) {
    try {
      killChildTree(runtime.activeChild);
    } catch {
      /* 忽略 */
    }
  }

  const server = runtime.server;
  let exited = false;
  const finish = (code = 0) => {
    if (exited) return;
    exited = true;
    process.exit(code);
  };

  if (!server) {
    finish(0);
    return;
  }

  server.close(() => finish(0));
  try {
    server.closeIdleConnections?.();
  } catch {
    /* 旧版 Node 没有此方法 */
  }
  // 仍有挂着的连接（例如正在等待刷新结果的页面）：稍等后强制关闭，确保能退出
  const force = setTimeout(() => {
    try {
      server.closeAllConnections?.();
    } catch {
      /* 忽略 */
    }
  }, 1200);
  force.unref();
  const hard = setTimeout(() => finish(0), 4000);
  hard.unref();
}

// ---------------------------------------------------------------------------
// 命令行参数
// ---------------------------------------------------------------------------
function parsePortValue(raw, label) {
  const s = String(raw ?? '').trim();
  if (!/^\d{1,5}$/.test(s)) {
    throw new Error(`${label} 取值无效: "${raw}"（应为 0-65535 的整数）`);
  }
  const n = Number(s);
  if (!Number.isInteger(n) || n < 0 || n > 65535) {
    throw new Error(`${label} 取值无效: "${raw}"（应为 0-65535 的整数）`);
  }
  return n;
}

function parseCli(argv) {
  const opts = { port: null, host: null, open: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h' || arg === '/?') {
      opts.help = true;
    } else if (arg === '--no-open') {
      opts.open = false;
    } else if (arg === '--open') {
      opts.open = true;
    } else if (arg === '--port' || arg === '-p') {
      if (i + 1 >= argv.length) throw new Error('--port 后面需要跟一个端口号');
      opts.port = parsePortValue(argv[++i], '--port');
    } else if (arg.startsWith('--port=')) {
      opts.port = parsePortValue(arg.slice('--port='.length), '--port');
    } else if (arg === '--host') {
      if (i + 1 >= argv.length) throw new Error('--host 后面需要跟一个监听地址');
      opts.host = argv[++i].trim();
      if (!opts.host) throw new Error('--host 不能为空');
    } else if (arg.startsWith('--host=')) {
      opts.host = arg.slice('--host='.length).trim();
      if (!opts.host) throw new Error('--host 不能为空');
    } else {
      throw new Error(`未知参数: ${arg}`);
    }
  }
  return opts;
}

function printHelp(write = console.log) {
  write(`勇者之章Ⅲ v3.11.5 本地图鉴 · 本地服务器

用法:
  node server.mjs [选项]

选项:
  --port <n>, -p <n>   监听端口（默认 8765；被占用时自动 +1 顺延，最多尝试 20 个端口）
  --host <地址>        监听地址（默认 127.0.0.1，仅本机可访问）
  --open               启动成功后打开系统默认浏览器
  --no-open            启动后不自动打开浏览器
  -h, --help           显示本帮助

环境变量:
  PORT                      同 --port（命令行参数优先）
  HOST                      同 --host
  YH3_PYTHON                指定运行 build_data.py 的 Python 解释器（默认依次尝试 py、python）
  YH3_REFRESH_TIMEOUT_MS    存档进度刷新的超时毫秒数（默认 120000）
  YH3_NO_OPEN=1             不自动打开浏览器
  CI=1                      不自动打开浏览器

示例:
  node server.mjs
  node server.mjs --port 9000 --no-open
  set PORT=8800 && node server.mjs

在交互式终端（例如双击 启动图鉴.bat）启动时，会自动尝试用默认浏览器打开图鉴页面。
`);
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------
async function main() {
  // 兜底：单个请求的异常不应让整个服务退出
  process.on('uncaughtException', (err) => {
    console.error('[错误] 未捕获异常:', err);
  });
  process.on('unhandledRejection', (err) => {
    console.error('[错误] 未处理的 Promise 拒绝:', err);
  });

  let cli;
  try {
    cli = parseCli(process.argv.slice(2));
  } catch (err) {
    console.error(`参数错误: ${err.message}\n`);
    printHelp(console.error);
    process.exitCode = 2;
    return;
  }
  if (cli.help) {
    printHelp(console.log);
    return;
  }

  // 起始端口：命令行 > 环境变量 PORT > 默认 8765
  let basePort = DEFAULT_PORT;
  if (cli.port !== null) {
    basePort = cli.port;
  } else if (process.env.PORT !== undefined && String(process.env.PORT).trim() !== '') {
    try {
      basePort = parsePortValue(process.env.PORT, '环境变量 PORT');
    } catch (err) {
      console.warn(`[警告] ${err.message}，改用默认端口 ${DEFAULT_PORT}。`);
      basePort = DEFAULT_PORT;
    }
  }

  const host = String(cli.host ?? process.env.HOST ?? DEFAULT_HOST).trim() || DEFAULT_HOST;

  console.log('============================================================');
  console.log('  勇者之章Ⅲ v3.11.5 本地图鉴 · 本地服务器');
  console.log('============================================================');
  console.log(`项目目录: ${ROOT}`);
  console.log(`起始端口: ${basePort === 0 ? '自动分配' : basePort}    监听地址: ${host}`);
  console.log('');

  let started;
  try {
    started = await startListening(host, basePort);
  } catch (err) {
    console.error(`[错误] 无法启动服务器: ${err && err.message ? err.message : err}`);
    if (err && err.code === 'EADDRINUSE') {
      console.error(
        basePort === 0
          ? '系统未能分配空闲端口，请重试或手动指定 --port。'
          : `端口 ${basePort} 起连续 ${Math.min(MAX_PORT_TRIES, 65536 - basePort)} 个端口均被占用。请关闭占用端口的程序，或用 --port 指定其它端口。`
      );
    } else if (err && err.code === 'EACCES') {
      console.error('没有权限监听该端口/地址，请换一个 1024 以上的端口。');
    } else if (err && (err.code === 'EADDRNOTAVAIL' || err.code === 'ENOTFOUND')) {
      console.error(`监听地址无效: ${host}（本机可能没有这个 IP）。默认请用 127.0.0.1。`);
    }
    process.exitCode = 1;
    return;
  }

  const { server, port } = started;
  runtime.server = server;
  server.on('error', (err) => {
    if (!runtime.shuttingDown) console.error('[错误] 服务器错误:', err.message);
  });

  const url = `http://${displayHost(host)}:${port}`;
  if (basePort !== 0 && port !== basePort) {
    console.log(`提示: 起始端口 ${basePort} 已被占用，已顺延到 ${port}。`);
  }
  console.log('');
  console.log(`勇者之章Ⅲ 本地图鉴已启动: ${url}  (Ctrl+C 停止)`);
  console.log('提示: 保持本窗口开启；按 Ctrl+C 或直接关闭窗口即可停止服务。');

  // 启动后的状态提示（前端/数据是否已生成）
  if (!fileExists(INDEX_FILE)) {
    console.warn('提示: 未找到 web/index.html（前端页面尚未生成）。请运行 重新生成数据.bat，或确认 web/ 目录完整。');
  }
  if (!fileExists(STATS_FILE)) {
    console.warn('提示: 未发现 web/data/stats.json（图鉴数据尚未生成）。请先运行 重新生成数据.bat。');
  }

  if (shouldAutoOpen(cli)) {
    console.log('正在尝试用系统默认浏览器打开图鉴页面 ...');
    setTimeout(() => openBrowser(url), 400).unref?.();
  }
  console.log('');

  // 退出信号
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  if (process.platform === 'win32') {
    process.on('SIGBREAK', () => shutdown('SIGBREAK'));
  }
}

main().catch((err) => {
  console.error('[错误] 服务器启动失败:', err);
  process.exitCode = 1;
});
