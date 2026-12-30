/* ==========================================================================
   勇者之章Ⅲ · 3D 仪式台渲染器（G2）
   --------------------------------------------------------------------------
   导出：mountRitual3D(host, recipe, typeDef, data, options = {}) → handle
   依赖：../vendor/three/three.module.min.js（本地）、./ritual-layout.js（G2 布局）、
         ./ritual3d-fallback.js（G2 静态降级，按需 import）。
   约定：所有 r3d-* 样式由 web/ritual3d.css 提供；本文件只写内联的
         left/top 百分比（标签定位）与 mesh opacity（Three 材质），不改 DOM 结构类。
   无网络请求、无外链字体、不写其它文件。
   ========================================================================== */

import * as THREE from '../vendor/three/three.module.min.js';
import { buildRitualScene } from './ritual-layout.js';
import { buildModelGroup, loadModelEntries } from './item3d-core.js';
import { getRitualEnv, envGroupLabel, envPlacements, ENV_APPROX_MODELS } from './ritual-env.js';

const DEG = Math.PI / 180;
const STEP_FALLBACK_TITLES = ['搭结构', '摆基座', '放材料', '放触媒 / 主物品', '启动仪式'];
const VIEW_PRESETS = {
  iso: { azimuth: 38, elevation: 31, zoom: 1 },
  top: { azimuth: 0, elevation: 86, zoom: 1 },
  front: { azimuth: 0, elevation: 8, zoom: 1 },
};
const VIEW_LABELS = { iso: '等距', top: '俯视', front: '正视', custom: '自定义' };
const ZOOM_MIN = 0.55;
const ZOOM_MAX = 2.6;
const EL_MIN = 4;
const EL_MAX = 88;
const AUTO_ROTATE_DEG = 16; // 度/秒
const ITEM_PALETTE = ['#ffd27a', '#c8a2ff', '#7fe0d0', '#ff9b9b', '#9fd3ff', '#ffe08a', '#b7f0a0', '#ffb0e0'];
const FALLBACK_NOTE_HIDE = 'hidden';

/* ==========================================================================
   1b. 真建模数据（v9）：data/item3d-ritual.json（v7/v8 的 2,076 件）+
   data/item3d-hall.json（仪式厅补建模 732 件 + 14 结构方块 + tag 代表）。
   只在仪式厅挂载时 fetch（本模块本身已被 app.js 动态 import，懒加载不变）；
   加载失败则回退旧色块/宝石渲染，不阻断仪式厅。
   ========================================================================== */
/* v10: 只下载当前仪式涉及的模型分片 + hall 补建模，不再整包 1MB+343KB。
   hall 文件与分片都模块级缓存，切换仪式只补新分片。 */
let hallFilePromise = null;
function loadHallFile() {
  if (!hallFilePromise) {
    hallFilePromise = fetch('./data/item3d-hall.json')
      .then((r) => { if (!r.ok) throw new Error('item3d-hall ' + r.status); return r.json(); });
    hallFilePromise.catch(() => { hallFilePromise = null; });
  }
  return hallFilePromise;
}
async function loadHallModels(neededIds) {
  const hall = await loadHallFile();
  const items = new Map();
  for (const e of hall.items || []) items.set(e.id, e);
  const tagReps = hall.tagReps || {};
  const want = new Set(neededIds || []);
  for (const id of [...want]) if (items.has(id)) want.delete(id);
  // tag 代表物品也要在手边
  for (const rep of Object.values(tagReps)) if (!items.has(rep)) want.add(rep);
  if (want.size) {
    const shardItems = await loadModelEntries([...want]);
    for (const [k, v] of shardItems) if (!items.has(k)) items.set(k, v);
  }
  return {
    items,
    structures: new Map(Object.entries(hall.structures || {})),
    tagReps,
  };
}

/* 模型模板缓存：同 id 只建一次几何，实例 clone 共享几何、克隆材质（各自淡入淡出）。
   LRU 上限防泄漏；淘汰时 dispose 几何/模板材质（贴图走 item3d-core 共享缓存）。 */
const MODEL_TEMPLATE_CAP = 160;
const modelTemplates = new Map(); // id -> Promise<{group, center, size, minY} | null>
function modelTemplate(entry) {
  if (!entry) return Promise.resolve(null);
  const key = entry.id + '|' + (entry.origin === 'hall-structure' ? 'struct' : 'item');
  if (modelTemplates.has(key)) {
    const hit = modelTemplates.get(key);
    modelTemplates.delete(key);
    modelTemplates.set(key, hit);
    return hit;
  }
  const promise = buildModelGroup(entry).then((group) => {
    if (!group) return null;
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    group.traverse((o) => { if (o.geometry) o.geometry.userData.r3dShared = true; });
    return { group, size, center, minY: box.min.y };
  }).catch(() => null);
  modelTemplates.set(key, promise);
  while (modelTemplates.size > MODEL_TEMPLATE_CAP) {
    const oldestKey = modelTemplates.keys().next().value;
    const oldest = modelTemplates.get(oldestKey);
    modelTemplates.delete(oldestKey);
    oldest.then((tpl) => {
      if (!tpl) return;
      tpl.group.traverse((o) => {
        if (o.geometry) { try { o.geometry.dispose(); } catch (e) { /* */ } }
        const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of mats) { try { m.dispose(); } catch (e) { /* */ } }
      });
    }).catch(() => { /* */ });
  }
  return promise;
}

/** 由模板克隆一个实例：材质克隆（可独立透明度），返回 { inner, fadeMats, meshes }。 */
function instantiateModel(tpl) {
  const inner = tpl.group.clone(true);
  const fadeMats = [];
  let meshes = 0;
  inner.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = mats.map((m) => {
      const c = m.clone();
      c.transparent = true;
      c.toneMapped = true; // 与仪式厅 ACES 色调映射统一，避免模型像贴纸一样发亮
      fadeMats.push({ mat: c, base: 1 });
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });
  return { inner, fadeMats, meshes };
}

/* ==========================================================================
   1. 小工具
   ========================================================================== */

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

function norm(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

function isRecord(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

function hashStr(s) {
  let h = 2166136261 >>> 0;
  const str = String(s == null ? '' : s);
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function baseId(id) {
  const s = String(id == null ? '' : id);
  const i = s.indexOf(':');
  return i >= 0 ? s.slice(i + 1) : s;
}

function fmtCoord(arr) {
  if (!Array.isArray(arr) || arr.length < 3) return '';
  return '[' + arr.slice(0, 3).map((n) => (Number.isFinite(Number(n)) ? Number(n) : String(n))).join(', ') + ']';
}

function safeName(id) {
  return String(id == null ? 'ritual' : id).replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'ritual';
}

function finitePos(p) {
  return Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((n) => Number.isFinite(Number(n)));
}

function pos3(p) { return [Number(p[0]), Number(p[1]), Number(p[2])]; }

function constraintOf(slot, placementClass) {
  const c = String((slot && slot.constraint) || '').toLowerCase();
  if (c === 'fixed' || c === 'free' || c === 'suggested' || c === 'unknown') return c;
  return String(placementClass || '').toLowerCase() === 'fixed' ? 'fixed' : 'free';
}

function facingText(facing) {
  const f = String(facing == null ? '' : facing).toLowerCase();
  if (!f || f === 'any') return '朝向不限';
  if (f === 'unknown') return '朝向未考证';
  const map = { north: '北', east: '东', south: '南', west: '西', up: '上', down: '下' };
  return map[f] ? '朝' + map[f] + '（' + f + '）' : f;
}

function placementLabel(typeDef) {
  const p = String((typeDef && typeDef.placementClass) || '').toLowerCase();
  if (p === 'fixed') return '固定结构（朝向模板）';
  if (p === 'free') return '自由摆位（推荐示意）';
  return p || '放置要求见考据';
}

function pickName(...cands) {
  for (const c of cands) { const s = norm(c); if (s) return s; }
  return '';
}

/* ==========================================================================
   2. 挂载入口（async：等待场景/降级渲染完成后再返回 handle）
   ========================================================================== */

export async function mountRitual3D(host, recipe, typeDef, data, options = {}) {
  if (!host || typeof host.appendChild !== 'function') throw new Error('mountRitual3D: 需要有效的 host 元素');
  const opts = isRecord(options) ? options : {};
  const rc = isRecord(recipe) ? recipe : {};
  const td = isRecord(typeDef) ? typeDef : {};
  const dt = isRecord(data) ? data : {};

  host.replaceChildren();
  host.innerHTML = SKELETON_HTML;

  const root = host;
  const $ = (sel) => root.querySelector(sel);
  const refs = {
    shell: $('#ritual-3d-shell'), loader: $('#r3d-loader'), layout: $('#r3d-layout'),
    heading: $('#r3d-heading'), stage: $('#r3d-stage'), canvas: $('#ritual-3d-canvas'), labels: $('#r3d-labels'),
    stepLabel: $('#r3d-step-label'), status: $('#r3d-status'), stepDesc: $('#r3d-step-desc'), steps: $('#r3d-steps'),
    timelineWrap: $('.r3d-timeline-wrap'), prev: $('#r3d-prev'), play: $('#r3d-play'), next: $('#r3d-next'),
    restart: $('#r3d-restart'), timeline: $('#r3d-timeline'), speed: $('#r3d-speed'),
    toolbar: $('.r3d-toolbar'), viewIso: $('#r3d-view-iso'), viewTop: $('#r3d-view-top'), viewFront: $('#r3d-view-front'),
    reset: $('#r3d-reset'), layer: $('#r3d-layer'), layerLabel: $('#r3d-layer-label'),
    toggleLabels: $('#r3d-toggle-labels'), toggleEnv: $('#r3d-toggle-env'), toggleRitualEnv: $('#r3d-toggle-ritual-env'),
    envBanner: $('#r3d-env-banner'), envPanel: $('#r3d-env-panel'), onlyRequired: $('#r3d-only-required'),
    toggleGhost: $('#r3d-toggle-ghost'), auto: $('#r3d-auto'), hint: $('.r3d-hint'),
    fallback: $('#ritual-3d-fallback'), sidebar: $('.r3d-sidebar'), slotList: $('#r3d-slot-list'),
    slotCount: $('#r3d-slot-count'), detail: $('.r3d-evidence-row'), badges: $('.r3d-badges'),
    recommend: $('.r3d-recommend-note'), order: $('.r3d-order-note'), warnings: $('#r3d-warnings'),
    copy: $('#r3d-copy-list'), exportPng: $('#r3d-export-png'), print: $('#r3d-print'), toPlanner: $('#r3d-to-planner'),
    fallbackNote: $('#r3d-fallback-note'), printSheet: $('#r3d-print-sheet'),
  };
  // 给所有静态 id 同步 data-testid（e2e/维护用）
  try { root.querySelectorAll('[id]').forEach((el) => { if (!el.hasAttribute('data-testid')) el.setAttribute('data-testid', el.id); }); } catch (e) { /* */ }

  const resolve = (id) => {
    const raw = String(id == null ? '' : id);
    if (!raw) return '';
    try {
      if (raw.charAt(0) === '#') {
        const t = typeof opts.lookupTagName === 'function' ? opts.lookupTagName(raw) : '';
        if (t) return String(t);
        return raw;
      }
      const n = typeof opts.lookupItemName === 'function' ? opts.lookupItemName(raw) : '';
      if (n != null && String(n).trim() !== '') return String(n);
    } catch (e) { /* */ }
    return raw;
  };

  const state = {
    azimuth: VIEW_PRESETS.iso.azimuth,
    elevation: VIEW_PRESETS.iso.elevation,
    zoom: 1,
    view: 'iso',
    step: 0,
    playing: false,
    autoRotate: !!(refs.auto && refs.auto.checked),
    layer: null,
    layerMode: false,
    fps: 60,
    ready: false,
    fallback: false,
    labelVisible: !refs.toggleLabels || refs.toggleLabels.checked !== false,
    envVisible: !refs.toggleEnv || refs.toggleEnv.checked !== false,
    ritualEnvVisible: !refs.toggleRitualEnv || refs.toggleRitualEnv.checked !== false,
    onlyRequired: !!(refs.onlyRequired && refs.onlyRequired.checked),
    ghostVisible: !refs.toggleGhost || refs.toggleGhost.checked !== false,
  };

  let destroyed = false;
  let built = false; // 3D 是否成功构建
  let scene = null;
  let placementClass = String(td.placementClass || '').toLowerCase();
  let sceneSlotNames = new Map(); // slotId → { names, short }
  const modelStats = { dataLoaded: false, structuresReal: 0, structuresFallback: 0, slotsReal: 0, slotsFallback: 0, product: null, envReal: 0, envApprox: 0, envFallback: 0, envShown: 0 };
  let sceneSteps = [];
  const listeners = [];
  const on = (target, type, fn, opt) => {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, opt);
    listeners.push([target, type, fn, opt]);
  };
  const offAll = () => {
    for (const [t, ty, fn, op] of listeners.splice(0)) {
      try { t.removeEventListener(ty, fn, op); } catch (e) { /* */ }
    }
  };

  /* ---- 场景数据（布局模块） ---- */
  try {
    scene = buildRitualScene(rc, td, { data: dt, ...(opts.orientation ? { orientation: opts.orientation } : {}) });
  } catch (e) {
    scene = null;
    try { console.error('[ritual3d:layout]', e); } catch (er) { /* */ }
  }
  if (!scene || !Array.isArray(scene.slots)) {
    // 布局失败：显示错误态（不进入 3D）
    const shell = refs.shell;
    if (shell) shell.dataset.state = 'error';
    if (refs.loader) {
      refs.loader.hidden = false;
      const msg = refs.loader.querySelector('#r3d-loader-msg');
      if (msg) msg.textContent = '摆位数据暂时没能读取，请稍后重试。';
    }
    const st = refs.status;
    if (st) st.textContent = '3D 仪式台数据加载失败，请稍后重试。';
    let handleErr = {
      destroy() { try { host.replaceChildren(); } catch (e) { /* */ } },
      getState() { return { ...getBaseState(), ready: false, active: !destroyed, fallback: false }; },
      setView() {}, resetView() {}, focusSlot() { return false; }, rotateBy() {}, zoomBy() {}, getScene() { return null; },
    };
    window.__ritual3d = handleErr; window.__ritual3dProbe = handleErr;
    return handleErr;
  }

  placementClass = String(td.placementClass || '').toLowerCase();
  const slots = Array.isArray(scene.slots) ? scene.slots : [];
  const structures = Array.isArray(scene.structures) ? scene.structures : [];
  sceneSteps = (Array.isArray(scene.steps) && scene.steps.length ? scene.steps : STEP_FALLBACK_TITLES.map((t) => ({ title: t, description: '', reveal: [] }))).slice(0, 5);
  while (sceneSteps.length < 5) sceneSteps.push({ title: STEP_FALLBACK_TITLES[sceneSteps.length], description: '', reveal: [] });
  const recipeName = pickName(rc.name, td.name, scene.recipeId, '仪式');
  const typeName = pickName(td.name, rc.typeName, rc.type, '仪式类型');
  const recipeId = pickName(scene.recipeId, rc.id, '');
  const typeId = pickName(scene.typeId, rc.type, td.id, '');
  const evidenceGrade = pickName(rc.evidenceGrade, td.evidenceGrade, '');
  // v13 环境需求：仅黑暗仪式按 craftType 匹配；其余仪式无环境环
  const ritualEnv = typeId === 'goety:ritual' ? getRitualEnv(rc.raw && rc.raw.craftType) : null;
  const envLayout = ritualEnv ? envPlacements(ritualEnv) : { radius: 0, items: [], anchors: [] };
  const evidenceRefs = (Array.isArray(rc.evidenceRefs) ? rc.evidenceRefs : (Array.isArray(td.evidenceRefs) ? td.evidenceRefs : [])).map(String);

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const arr = Array.isArray(s.candidates) ? s.candidates : [];
    const names = [];
    for (const c of arr) {
      const raw = isRecord(c) ? (c.id || c.name || c.item || '') : c;
      if (raw == null || raw === '') continue;
      const nm = resolve(String(raw));
      if (nm && !names.includes(nm)) names.push(nm);
    }
    let shortName = '';
    if (names.length) shortName = names[0];
    else shortName = pickName(String(s.role || '').split(/[（(]/)[0], s.display, s.slotId, '槽位');
    sceneSlotNames.set(String(s.slotId == null ? i : s.slotId), { names, short: shortName, list: names.length ? names.slice(0, 2).join(' / ') + (names.length > 2 ? ' 等 ' + names.length + ' 种' : '') : shortName });
  }
  const nameOfSlot = (slot, i) => {
    const key = String(slot && slot.slotId != null ? slot.slotId : i);
    return sceneSlotNames.get(key) || { names: [], short: pickName(slot && slot.role, '槽位'), list: pickName(slot && slot.role, '槽位') };
  };
  const slotQty = (slot) => '×' + (Number.isFinite(Number(slot && slot.count)) ? Number(slot.count) : 1);
  const slotStep = (slot) => { const n = Number(slot && slot.step); return Number.isFinite(n) ? clamp(Math.round(n), 0, 4) : 2; };

  /* ---- 状态/句柄（先建 handle，boot 中填充 Three 对象） ---- */
  function getBaseState() {
    return {
      azimuth: Math.round(state.azimuth * 100) / 100,
      elevation: Math.round(state.elevation * 100) / 100,
      zoom: Math.round(state.zoom * 1000) / 1000,
      step: state.step,
      playing: !!state.playing,
      autoRotate: !!state.autoRotate,
      layer: state.layer,
      layerMode: !!state.layerMode,
      view: state.view,
      fps: state.fps,
      ready: !!state.ready,
      active: !destroyed,
      fallback: !!state.fallback,
      models: { ...modelStats },
      env: ritualEnv ? {
        craftType: ritualEnv.craftType, name: ritualEnv.name, verified: !!ritualEnv.verified,
        visible: !!state.ritualEnvVisible,
        groups: ritualEnv.groups.map((g) => ({ id: g.id, name: g.name, count: g.count, shown: Math.min(g.shown, g.count) })),
        shownTotal: envLayout.items.length,
      } : null,
      render: (typeof renderer !== 'undefined' && renderer && renderer.info)
        ? { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles } : null,
    };
  }

  const handle = {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopPlayback(true);
      stopLoop();
      offAll();
      try { if (resizeObs) resizeObs.disconnect(); } catch (e) { /* */ }
      resizeObs = null;
      try { document.removeEventListener('visibilitychange', onVisibility); } catch (e) { /* */ }
      disposeThree();
      try {
        if (window.__ritual3d === handle) window.__ritual3d = null;
        if (window.__ritual3dProbe === handle) window.__ritual3dProbe = null;
      } catch (e) { /* */ }
      try { host.replaceChildren(); } catch (e) { /* */ }
    },
    getState: getBaseState,
    getScene: () => scene,
    setView: (name) => { try { setView(name); } catch (e) { /* */ } },
    resetView: () => { try { setView('iso'); } catch (e) { /* */ } },
    focusSlot: (slotId) => {
      try {
        const target = slots.find((s) => String(s.slotId) === String(slotId));
        if (!target) return false;
        setActiveSlot(String(target.slotId), { announce: true, scroll: true });
        return true;
      } catch (e) { return false; }
    },
    rotateBy: (radians) => {
      try {
        if (Number.isFinite(Number(radians))) { state.azimuth += Number(radians) / DEG; state.view = 'custom'; updateViewButtons(); applyCamera(); updateLabels(); }
      } catch (e) { /* */ }
    },
    zoomBy: (factor) => {
      try {
        if (Number.isFinite(Number(factor)) && Number(factor) > 0) { state.zoom = clamp(state.zoom * Number(factor), ZOOM_MIN, ZOOM_MAX); state.view = 'custom'; updateViewButtons(); applyCamera(); updateLabels(); }
      } catch (e) { /* */ }
    },
  };

  // 探针：一旦挂载就暴露（app.js 在 mount 解析后也会指向同一个 handle）
  window.__ritual3d = handle;
  window.__ritual3dProbe = handle;

  /* ========================================================================
     3. 静态 UI：步骤、槽位清单、徽标、说明
     ======================================================================== */

  // 标题
  if (refs.heading) refs.heading.textContent = '3D 仪式台 · ' + recipeName;

  // v13 环境横幅（场景上方）+ 侧栏环境清单 + 开关显隐
  try {
    const envCheckLabel = refs.toggleRitualEnv ? refs.toggleRitualEnv.closest('label') : null;
    if (!ritualEnv) {
      if (envCheckLabel) envCheckLabel.hidden = true;
      if (refs.envBanner) refs.envBanner.hidden = true;
      if (refs.envPanel) refs.envPanel.hidden = true;
    } else {
      if (refs.envBanner) {
        refs.envBanner.hidden = false;
        refs.envBanner.textContent = '环境需求 · ' + ritualEnv.name + '（' + ritualEnv.craftType + '）：' + ritualEnv.condition;
        refs.envBanner.classList.toggle('is-unverified', !ritualEnv.verified);
      }
      if (refs.envPanel) {
        refs.envPanel.hidden = false;
        refs.envPanel.replaceChildren();
        const h = document.createElement('h3');
        h.className = 'r3d-sidebar-title';
        h.textContent = '环境需求 · ' + ritualEnv.name + '（' + ritualEnv.craftType + '）';
        refs.envPanel.appendChild(h);
        const cond = document.createElement('p');
        cond.className = 'r3d-env-cond';
        cond.textContent = ritualEnv.condition;
        refs.envPanel.appendChild(cond);
        if (ritualEnv.groups.length) {
          const ul = document.createElement('ul');
          ul.className = 'r3d-env-list';
          for (const g of ritualEnv.groups) {
            const li = document.createElement('li');
            li.textContent = envGroupLabel(g) + (g.note ? '（' + g.note + '）' : '') + ' · ' + g.id;
            ul.appendChild(li);
          }
          refs.envPanel.appendChild(ul);
          const note = document.createElement('p');
          note.className = 'r3d-env-cond';
          note.textContent = '外围台地环为示意摆放，不是固定坐标；数量大的组只摆代表个数，实际须备齐总数。';
          refs.envPanel.appendChild(note);
        }
      }
    }
  } catch (e) { /* */ }

  // 步骤按钮
  try {
    refs.steps.replaceChildren();
    for (let i = 0; i < 5; i++) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'r3d-step';
      b.dataset.step = String(i);
      b.setAttribute('aria-label', '第 ' + (i + 1) + ' 步：' + (sceneSteps[i].title || STEP_FALLBACK_TITLES[i]));
      const no = document.createElement('span');
      no.className = 'r3d-step-no';
      no.setAttribute('aria-hidden', 'true');
      no.textContent = String(i + 1);
      b.appendChild(no);
      b.appendChild(document.createTextNode(' ' + String(sceneSteps[i].title || STEP_FALLBACK_TITLES[i])));
      on(b, 'click', () => { stopPlayback(true); setStep(i); });
      li.appendChild(b);
      refs.steps.appendChild(li);
    }
  } catch (e) { /* */ }

  // 槽位清单
  const slotButtons = new Map();
  try {
    refs.slotList.replaceChildren();
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const sid = String(s.slotId == null ? i : s.slotId);
      const nm = nameOfSlot(s, i);
      const c = constraintOf(s, placementClass);
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'r3d-slot-item';
      b.dataset.slotId = sid;
      b.setAttribute('aria-pressed', 'false');
      const no = document.createElement('span');
      no.className = 'r3d-slot-no';
      no.textContent = String(s.labelNo != null ? s.labelNo : i + 1);
      const name = document.createElement('span');
      name.className = 'r3d-slot-name';
      name.textContent = nm.list + ' ' + slotQty(s);
      const meta = document.createElement('span');
      meta.className = 'r3d-slot-meta';
      let placeTxt = '';
      if (c === 'fixed' && finitePos(s.coord)) placeTxt = '固定 ' + fmtCoord(s.coord);
      else if (c === 'unknown' || !finitePos(s.pos)) placeTxt = '未考证（不在 3D 落位）';
      else if (c === 'free' || c === 'suggested') placeTxt = '任意基座 · 示意位 ' + fmtCoord(s.pos);
      else placeTxt = '位 ' + fmtCoord(s.pos);
      meta.textContent = '槽位 ' + sid + ' · ' + placeTxt + ' · ' + facingText(s.facing);
      b.appendChild(no); b.appendChild(name); b.appendChild(meta);
      on(b, 'click', () => setActiveSlot(sid, { announce: true, scroll: false }));
      li.appendChild(b);
      refs.slotList.appendChild(li);
      slotButtons.set(sid, b);
    }
    if (refs.slotCount) refs.slotCount.textContent = '共 ' + slots.length + ' 槽位';
  } catch (e) { /* */ }

  // 徽标
  try {
    refs.badges.replaceChildren();
    const badges = [];
    if (evidenceGrade) badges.push('证据等级 ' + evidenceGrade);
    badges.push(placementLabel(td));
    badges.push(facingText(td.facing));
    badges.push(structures.length + ' 结构 / ' + slots.length + ' 槽');
    if (scene.orientation) badges.push('当前朝向 ' + scene.orientation);
    for (const t of badges) {
      const sp = document.createElement('span');
      sp.className = 'r3d-layer-note';
      sp.textContent = t;
      refs.badges.appendChild(sp);
    }
  } catch (e) { /* */ }

  // 推荐说明 / 顺序 / 提醒
  try {
    if (refs.recommend) {
      const note = norm(scene.recommendationNote) || (placementClass === 'free' ? '推荐摆法，游戏规则不要求：图中基座位置只是示意，可任选符合范围的非空基座。' : '按固定模板与坐标摆放；朝向整体使用。');
      refs.recommend.textContent = note;
    }
    if (refs.order) {
      const bits = [];
      if (td.order) bits.push('摆放顺序：' + norm(td.order));
      if (td.facing) bits.push('朝向：' + norm(td.facing));
      if (scene.orientationNote) bits.push(norm(scene.orientationNote));
      refs.order.textContent = bits.join(' ');
    }
    if (refs.warnings) {
      refs.warnings.replaceChildren();
      const ws = Array.isArray(scene.warnings) ? scene.warnings.filter(Boolean) : [];
      if (ws.length) {
        const det = document.createElement('details');
        const sum = document.createElement('summary');
        sum.textContent = '注意事项（' + ws.length + '）';
        det.appendChild(sum);
        const ul = document.createElement('ul');
        for (const w of ws) { const li = document.createElement('li'); li.textContent = String(w); ul.appendChild(li); }
        det.appendChild(ul);
        refs.warnings.appendChild(det);
      }
    }
  } catch (e) { /* */ }

  // 初始 detail 文本（无选中时给总览）
  try { refs.detail.textContent = '点击槽位查看候选、位置、朝向与证据（共 ' + slots.length + ' 槽）。'; } catch (e) { /* */ }

  /* ========================================================================
     4. 纯 UI 行为（不依赖 Three，降级态也可复用一部分）
     ======================================================================== */

  function setStatus(text) {
    if (!refs.status) return;
    const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (refs.status.textContent === s) { refs.status.textContent = ''; }
    refs.status.textContent = s;
  }

  function updateViewButtons() {
    const map = [[refs.viewIso, 'iso'], [refs.viewTop, 'top'], [refs.viewFront, 'front']];
    for (const [btn, key] of map) {
      if (!btn) continue;
      const pressed = state.view === key && !state.layerMode;
      btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      btn.classList.toggle('is-active', pressed);
    }
  }

  function updateLayerLabel() {
    if (!refs.layerLabel) return;
    refs.layerLabel.textContent = state.layerMode && state.layer !== null ? '第 ' + state.layer + ' 层' : '全部层';
    if (refs.layer) refs.layer.setAttribute('aria-valuetext', state.layerMode && state.layer !== null ? '第 ' + state.layer + ' 层' : '全部层');
  }

  function stepTitle(i) { return (sceneSteps[i] && sceneSteps[i].title) || STEP_FALLBACK_TITLES[i] || ('第 ' + (i + 1) + ' 步'); }
  function stepDesc(i) {
    let d = (sceneSteps[i] && sceneSteps[i].description) || '';
    if (i === 1 && placementClass === 'free' && d && !/任选\s*\d+\s*个/.test(d) && !/推荐摆法/.test(d)) {
      const n = slots.filter((s) => slotStep(s) === 2).length;
      d = d + ' 推荐摆法，游戏规则不要求：任选 ' + n + ' 个符合条件的非空基座即可。';
    }
    return d;
  }

  function updateStepUI(step, opts = {}) {
    if (refs.stepLabel) refs.stepLabel.textContent = '第 ' + (step + 1) + '/5 步 · ' + stepTitle(step);
    if (refs.stepDesc) refs.stepDesc.textContent = stepDesc(step);
    try {
      Array.from(refs.steps.querySelectorAll('.r3d-step')).forEach((b, i) => {
        const active = i === step;
        b.classList.toggle('is-active', active);
        if (active) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
    } catch (e) { /* */ }
    if (refs.timeline) { refs.timeline.value = String(step); refs.timeline.setAttribute('aria-valuetext', '第 ' + (step + 1) + '/5 步'); }
    if (refs.prev) refs.prev.disabled = step <= 0;
    if (refs.next) refs.next.disabled = step >= 4;
    if (!opts.silent) setStatus('第 ' + (step + 1) + '/5 步：' + stepTitle(step));
  }

  function updatePlayButton() {
    if (!refs.play) return;
    refs.play.setAttribute('aria-pressed', state.playing ? 'true' : 'false');
    refs.play.classList.toggle('is-active', state.playing);
    refs.play.textContent = state.playing ? '⏸ 暂停' : '▶ 播放';
    refs.play.setAttribute('aria-label', state.playing ? '暂停自动播放步骤' : '自动播放 5 个步骤');
  }

  let stepChangedAt = (typeof performance !== 'undefined' ? performance.now() : 0);

  function setStep(step, opts = {}) {
    const n = clamp(Math.round(Number(step) || 0), 0, 4);
    const changed = n !== state.step;
    state.step = n;
    if (changed || opts.force) stepChangedAt = performance.now();
    updateStepUI(n, { silent: !!opts.silent });
    if (built) applyVisibility();
    if (opts.status) setStatus(opts.status);
  }

  function setActiveSlot(slotId, opts = {}) {
    const sid = String(slotId == null ? '' : slotId);
    let target = null; let idx = -1;
    for (let i = 0; i < slots.length; i++) if (String(slots[i].slotId) === sid) { target = slots[i]; idx = i; break; }
    if (!target) return false;
    activeSlotId = sid;
    try {
      for (const [id, b] of slotButtons) {
        const onNow = id === sid;
        b.classList.toggle('is-active', onNow);
        b.setAttribute('aria-pressed', onNow ? 'true' : 'false');
      }
      for (const e of slotEntries) {
        const onNow = e.slotId === sid;
        if (e.label) e.label.classList.toggle('is-active', onNow);
      }
    } catch (e) { /* */ }

    // 详情文本
    try {
      const s = target; const nm = nameOfSlot(s, idx); const c = constraintOf(s, placementClass);
      const parts = [];
      parts.push('槽位 ' + sid + '（#' + (s.labelNo != null ? s.labelNo : idx + 1) + '）');
      if (nm.names.length) parts.push('候选：' + nm.names.join(' / '));
      if (s.role) parts.push('用途：' + norm(s.role));
      if (c === 'fixed' && finitePos(s.coord)) parts.push('固定坐标 ' + fmtCoord(s.coord) + '（第 ' + Number(s.coord[1]) + ' 层，整体随朝向模板）');
      else if (c === 'unknown' || !finitePos(s.pos)) parts.push('坐标未考证，不在 3D 中落位（不作推测）');
      else if (c === 'free' || c === 'suggested') parts.push('任意基座（推荐摆法，游戏规则不要求）；示意位 ' + fmtCoord(s.pos) + '，可任选符合范围的非空基座');
      else parts.push('位置 ' + fmtCoord(s.pos));
      parts.push('数量 ' + (Number.isFinite(Number(s.count)) ? Number(s.count) : 1));
      parts.push(facingText(s.facing));
      if (Array.isArray(s.evidenceRefs) && s.evidenceRefs.length) parts.push('证据：' + s.evidenceRefs.join('、'));
      if (s.note) parts.push('备注：' + norm(s.note));
      refs.detail.textContent = parts.join(' · ');
    } catch (e) { /* */ }

    if (opts.scroll && slotButtons.get(sid)) { try { slotButtons.get(sid).scrollIntoView({ block: 'nearest' }); } catch (e) { /* */ } }
    if (opts.announce !== false) setStatus('已选中槽位 ' + sid + '：' + (nameOfSlot(target, idx).short || '槽位'));
    return true;
  }
  let activeSlotId = null;

  /* ---- 视图/层 ---- */
  function exitLayerMode() {
    if (!state.layerMode && state.layer === null) return;
    state.layerMode = false;
    state.layer = null;
    if (refs.layer) refs.layer.value = refs.layer.dataset.allValue || refs.layer.min || '0';
    updateLayerLabel();
    if (built) applyVisibility();
  }

  function setView(name) {
    const key = Object.prototype.hasOwnProperty.call(VIEW_PRESETS, name) ? name : 'iso';
    const p = VIEW_PRESETS[key];
    state.azimuth = p.azimuth; state.elevation = p.elevation; state.zoom = p.zoom; state.view = key;
    state.inertiaAz = 0;
    exitLayerMode();
    updateViewButtons();
    if (built) { applyCamera(); updateLabels(); renderFrameNow(); }
    setStatus('视角：' + (VIEW_LABELS[key] || key));
  }

  function applyLayerFromRange() {
    if (!refs.layer) return;
    const y = Number(refs.layer.value);
    if (!Number.isFinite(y)) return;
    if (refs.layer.dataset.allValue !== undefined && y <= Number(refs.layer.dataset.allValue)) { exitLayerMode(); if (built) { applyCamera(); updateLabels(); renderFrameNow(); } setStatus('全部层视图'); return; }
    state.layer = y; state.layerMode = true;
    state.view = 'top'; state.azimuth = 0; state.elevation = 86; state.zoom = 1;
    state.inertiaAz = 0;
    updateViewButtons();
    updateLayerLabel();
    if (built) { applyVisibility(); applyCamera(); updateLabels(); renderFrameNow(); }
    setStatus('第 ' + y + ' 层视图（仅显示该层结构与槽位）');
  }

  /* ========================================================================
     5. Three.js 场景
     ======================================================================== */

  const THREE_NS = THREE;
  let renderer = null, camera = null, scene3d = null;
  let baseDist = 24, target = null;
  let rafId = 0, lastT = 0, fpsAcc = 0, fpsFrames = 0;
  let resizeObs = null;
  let envGroup = null, structGroup = null, itemGroup = null, envReqGroup = null;
  const envLabelEntries = [];
  const structureEntries = [];
  const slotEntries = [];
  const tmpVec = { v: null };
  let drag = { active: false, pointers: new Map(), lastX: 0, lastY: 0, pinchDist: 0 };
  let playTimer = 0;
  let disposed = false;

  function blockColor(block) {
    const s = String(block || '').toLowerCase();
    if (s.indexOf('red_wool') >= 0) return '#a93b48';
    if (s.indexOf('oak_log') >= 0 || s.indexOf('log') >= 0 || s.indexOf('wood') >= 0) return '#9b7550';
    if (s.indexOf('pedestal') >= 0) return '#5f5890';
    if (s.indexOf('dark_altar') >= 0 || (s.indexOf('altar') >= 0 && s.indexOf('goety') >= 0)) return '#2b2249';
    if (s.indexOf('altar') >= 0 || s.indexOf('core') >= 0) return '#6b3a4a';
    const h = hashStr(s || 'block') % 360;
    return 'hsl(' + h + ', 28%, 44%)';
  }

  function baseBounds() {
    let minX = 0, minY = 0, minZ = 0, maxX = 0, maxY = 1, maxZ = 0;
    const add = (p, padTop) => {
      if (!finitePos(p)) return;
      minX = Math.min(minX, p[0] - 0.5); maxX = Math.max(maxX, p[0] + 0.5);
      minZ = Math.min(minZ, p[2] - 0.5); maxZ = Math.max(maxZ, p[2] + 0.5);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1] + (padTop || 1));
    };
    for (const st of structures) add(st.pos, 1);
    for (const sl of slots) { if (constraintOf(sl, placementClass) !== 'unknown' && finitePos(sl.pos)) add(sl.pos, 1); }
    if (envLayout.items.length) {
      const R = envLayout.radius + 0.6;
      minX = Math.min(minX, -R); maxX = Math.max(maxX, R);
      minZ = Math.min(minZ, -R); maxZ = Math.max(maxZ, R);
      minY = Math.min(minY, -0.5);
    }
    return { minX, minY, minZ, maxX, maxY, maxZ };
  }

  function disposeThree() {
    disposed = true;
    try { cancelAnimationFrame(rafId); } catch (e) { /* */ }
    rafId = 0;
    try {
      if (scene3d) {
        scene3d.traverse((o) => {
          if (o.geometry && !(o.geometry.userData && o.geometry.userData.r3dShared) && typeof o.geometry.dispose === 'function') { try { o.geometry.dispose(); } catch (e) { /* */ } }
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) { if (m && typeof m.dispose === 'function') { try { m.dispose(); } catch (e) { /* */ } } }
          }
        });
      }
    } catch (e) { /* */ }
    try { if (renderer) { renderer.dispose(); } } catch (e) { /* */ }
    try { if (renderer && typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss(); } catch (e) { /* */ }
    renderer = null; camera = null; scene3d = null; envGroup = null; structGroup = null; itemGroup = null; envReqGroup = null;
    envLabelEntries.length = 0;
    structureEntries.length = 0; slotEntries.length = 0;
  }

  /* 真建模（v9）：结构方块用方块模型（原版比例占一格）、槽位物品用物品模型悬浮。
     模型数据缺失/未解析（包内无成员的 tag 等）才回退旧色块/宝石，逐件计入 modelStats。 */
  let hallModels = null;

  function slotModelEntry(slot) {
    if (!hallModels || !slot) return null;
    const cands = Array.isArray(slot.candidates) ? slot.candidates : [];
    for (const c of cands) {
      const raw = String(c == null ? '' : c);
      if (!raw) continue;
      if (raw.charAt(0) === '#') {
        const rep = hallModels.tagReps[raw];
        if (rep && hallModels.items.has(rep)) return hallModels.items.get(rep);
        const mem = slot.tagMembers && slot.tagMembers[raw];
        if (Array.isArray(mem)) {
          for (const m of mem) if (hallModels.items.has(m)) return hallModels.items.get(m);
        }
      } else if (hallModels.items.has(raw)) {
        return hallModels.items.get(raw);
      }
    }
    return null;
  }

  async function buildStructureEntries() {
    if (!structGroup) return;
    const jobs = structures.filter((st) => finitePos(st.pos)).map(async (st) => {
      const [x, y, z] = pos3(st.pos);
      const entry = hallModels ? (hallModels.structures.get(st.block) || hallModels.items.get(st.block)) : null;
      const tpl = entry ? await modelTemplate(entry) : null;
      const grp = new THREE.Group();
      let fadeMats = [];
      let edges = null;
      if (tpl) {
        const inst = instantiateModel(tpl);
        fadeMats = inst.fadeMats;
        // elements 方块模型本身即一格比例（y 0..1、xz 居中），不缩放；只做落位校正：
        // 底面贴格底、xz 中心对格心。generated/entity 异常尺寸才等比压进一格。
        let scale = 1;
        const maxDim = Math.max(tpl.size.x, tpl.size.y, tpl.size.z, 0.001);
        if (entry.t !== 'e' || maxDim > 1.6) scale = Math.min(1, 0.98 / maxDim);
        inst.inner.scale.setScalar(scale);
        inst.inner.position.set(-tpl.center.x * scale, -tpl.minY * scale, -tpl.center.z * scale);
        grp.add(inst.inner);
        modelStats.structuresReal++;
      } else {
        const box = new THREE.BoxGeometry(0.93, 0.93, 0.93);
        const col = blockColor(st.block || st.kind);
        const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.74, metalness: 0.1, transparent: true, opacity: 1, emissive: new THREE.Color(col), emissiveIntensity: 0.04 });
        const mesh = new THREE.Mesh(box, mat);
        mesh.position.y = 0.5;
        edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0xffe7b8, transparent: true, opacity: 0.22 }));
        mesh.add(edges);
        grp.add(mesh);
        fadeMats = [{ mat, base: 1 }];
        modelStats.structuresFallback++;
      }
      grp.position.set(x, y, z);
      // 底座标签（v9.1）：结构中文名标在底座下方，与上方材料编号标签区分样式
      let label = null;
      if (refs.labels) {
        const nm = (entry && entry.name) || resolve(st.block) || String(st.kind || '');
        if (nm && nm !== st.block) {
          label = document.createElement('div');
          label.className = 'r3d-label r3d-struct-label';
          label.dataset.block = String(st.block || '');
          label.textContent = nm;
          refs.labels.appendChild(label);
        }
      }
      return {
        mesh: grp, fadeMats, edges, label,
        pos: [x, y, z],
        kind: String(st.kind || ''),
        required: !!st.required,
        illustrative: !!st.illustrative,
        revealStep: String(st.kind || '').toLowerCase() === 'pedestal' ? 1 : 0,
      };
    });
    for (const e of await Promise.all(jobs)) {
      structGroup.add(e.mesh);
      structureEntries.push(e);
    }
  }

  function makeSlotLabel(slotId, noText, nameText, qtyText) {
    if (!refs.labels) return null;
    const label = document.createElement('div');
    label.className = 'r3d-label';
    label.dataset.slotId = slotId;
    const no = document.createElement('span'); no.className = 'r3d-label-no'; no.textContent = noText;
    const nmEl = document.createElement('span'); nmEl.className = 'r3d-label-name'; nmEl.textContent = nameText;
    const qty = document.createElement('span'); qty.className = 'r3d-label-qty'; qty.textContent = qtyText;
    label.appendChild(no); label.appendChild(nmEl); label.appendChild(qty);
    refs.labels.appendChild(label);
    return label;
  }

  async function buildSlotEntries() {
    if (!itemGroup) return;
    const jobs = [];
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      // malum 星灵槽 constraint=unknown（不是地面坐标），但布局给了 floating 示意位，照常展示真模型
      if (constraintOf(s, placementClass) === 'unknown' && String(s.display || '').toLowerCase().indexOf('floating') < 0) continue;
      if (!finitePos(s.pos)) continue;
      jobs.push(buildOneSlot(s, i));
    }
    for (const e of await Promise.all(jobs)) {
      if (!e) continue;
      itemGroup.add(e.group);
      slotEntries.push(e);
    }
    await buildProductEntry();
  }

  async function buildOneSlot(s, i) {
    const [x, y, z] = pos3(s.pos);
    const display = String(s.display || '').toLowerCase();
    let cy;
    if (display.indexOf('altar') >= 0) cy = y + 0.34;
    else if (display.indexOf('pedestal') >= 0) cy = y + 1.0 + 0.30;
    else if (display.indexOf('provider') >= 0) cy = y + 0.86;
    else cy = y + 0.58; // floating（malum 星灵示意位）
    const nm = nameOfSlot(s, i);
    const colorStr = ITEM_PALETTE[hashStr((s.candidates && s.candidates[0]) || s.slotId || ('slot' + i)) % ITEM_PALETTE.length];
    const col = new THREE.Color(colorStr);
    const grp = new THREE.Group();
    const spin = new THREE.Group();
    grp.add(spin);
    const fadeMats = [];
    const entry = slotModelEntry(s);
    const tpl = entry ? await modelTemplate(entry) : null;
    let halo = null;
    if (tpl) {
      const inst = instantiateModel(tpl);
      fadeMats.push(...inst.fadeMats);
      const target = display.indexOf('altar') >= 0 ? 0.7 : 0.62;
      const maxDim = Math.max(tpl.size.x, tpl.size.y, tpl.size.z, 0.001);
      const scale = target / maxDim;
      inst.inner.scale.setScalar(scale);
      inst.inner.position.set(-tpl.center.x * scale, -tpl.center.y * scale, -tpl.center.z * scale);
      spin.add(inst.inner);
      modelStats.slotsReal++;
    } else {
      // 兜底：旧八面体宝石（包内无成员 tag / 模型数据加载失败时）
      const mainMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, metalness: 0.5, emissive: col.clone().multiplyScalar(0.35), emissiveIntensity: 0.8, transparent: true, opacity: 1 });
      fadeMats.push({ mat: mainMat, base: 1 });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(display.indexOf('altar') >= 0 ? 0.26 : 0.21, 0), mainMat);
      if (display.indexOf('altar') >= 0) core.scale.set(1, 1.3, 1);
      spin.add(core);
      modelStats.slotsFallback++;
    }
    // 落地光环（选中高亮也靠它放大/增亮）
    const haloMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.34, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    halo = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.335, 32), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.34;
    grp.add(halo);
    grp.position.set(x, cy, z);
    const label = makeSlotLabel(String(s.slotId == null ? i : s.slotId),
      String(s.labelNo != null ? s.labelNo : i + 1), nm.short, slotQty(s));
    return {
      slotId: String(s.slotId == null ? i : s.slotId),
      slot: s, group: grp, fadeMats, spin, halo, haloMat, haloBase: 0.34,
      pos: [x, y, z], centerY: cy, anchorY: cy + 0.58,
      step: slotStep(s),
      illustrative: !!s.illustrative || constraintOf(s, placementClass) === 'free' || constraintOf(s, placementClass) === 'suggested',
      label,
      phase: (hashStr(String(s.slotId || i)) % 1000) / 1000 * Math.PI * 2,
    };
  }

  /* 产物展示：最后一步在主祭坛上方浮现产物真模型（仅 kind=item 且有模型时）。 */
  async function buildProductEntry() {
    if (!hallModels || !itemGroup) return;
    const outputs = Array.isArray(rc.outputs) ? rc.outputs : [];
    const out = outputs.find((o) => o && o.kind === 'item' && hallModels.items.has(o.id));
    if (!out) return;
    const entry = hallModels.items.get(out.id);
    const tpl = await modelTemplate(entry);
    if (!tpl) return;
    const altar = structures.find((st) => String(st.kind || '').toLowerCase() === 'altar' && finitePos(st.pos));
    const [ax, ay, az] = altar ? pos3(altar.pos) : [0, 0, 0];
    let topY = ay + 1;
    let cxSum = 0, czSum = 0, cN = 0;
    for (const st of structures) if (finitePos(st.pos)) {
      topY = Math.max(topY, Number(st.pos[1]) + 1);
      cxSum += Number(st.pos[0]); czSum += Number(st.pos[2]); cN++;
    }
    // 产物浮在结构重心上方（女仆祭坛鸟居在原点，产物放原点会被挡住）
    const px = cN ? cxSum / cN : ax;
    const pz = cN ? czSum / cN : az;
    const cy = Math.max(ay + 2.45, Math.min(topY + 0.95, ay + 3.15));
    const grp = new THREE.Group();
    const spin = new THREE.Group();
    grp.add(spin);
    const inst = instantiateModel(tpl);
    const maxDim = Math.max(tpl.size.x, tpl.size.y, tpl.size.z, 0.001);
    const scale = 0.92 / maxDim;
    inst.inner.scale.setScalar(scale);
    inst.inner.position.set(-tpl.center.x * scale, -tpl.center.y * scale, -tpl.center.z * scale);
    spin.add(inst.inner);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 40), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.46;
    grp.add(halo);
    grp.position.set(px, cy, pz);
    grp.visible = false;
    itemGroup.add(grp);
    const outName = pickName(out.name, resolve(out.id), out.id);
    const label = makeSlotLabel('__product', '产', outName, '×' + (Number.isFinite(Number(out.count)) ? Number(out.count) : 1));
    if (label) label.style.opacity = '0';
    modelStats.product = out.id;
    slotEntries.push({
      slotId: '__product', slot: null, group: grp, fadeMats: inst.fadeMats, spin, halo, haloMat, haloBase: 0.5,
      pos: [px, ay, pz], centerY: cy, anchorY: cy + 0.66,
      step: 4, illustrative: false, label, isProduct: true,
      phase: 0.7,
    });
  }

  /* v13 环境方块环：真模型优先（分片/hall），缺失的用 ritual-env 近似模型；
     同 id 共享模板几何。标签每组一个，锚在组扇区中心上方。 */
  async function buildEnvEntries() {
    if (!envReqGroup || !ritualEnv || !envLayout.items.length) return;
    const terrace = new THREE.Mesh(
      new THREE.RingGeometry(envLayout.radius - 0.85, envLayout.radius + 0.85, 96),
      new THREE.MeshBasicMaterial({ color: 0x232c4a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    );
    terrace.rotation.x = -Math.PI / 2;
    terrace.position.y = -0.48;
    envReqGroup.add(terrace);
    const jobs = envLayout.items.map(async (it) => {
      const approx = ENV_APPROX_MODELS[it.group.id] || null;
      const entry = approx || (hallModels ? hallModels.items.get(it.group.id) : null);
      const tpl = entry ? await modelTemplate(entry) : null;
      const grp = new THREE.Group();
      if (tpl) {
        const inst = instantiateModel(tpl);
        let scale = 1;
        const maxDim = Math.max(tpl.size.x, tpl.size.y, tpl.size.z, 0.001);
        if (entry.t !== 'e' || maxDim > 1.6) scale = Math.min(1, 0.95 / maxDim);
        if (it.group.scale) scale *= it.group.scale; // 避雷针等细长件放大示意
        inst.inner.scale.setScalar(scale);
        inst.inner.position.set(-tpl.center.x * scale, -tpl.minY * scale, -tpl.center.z * scale);
        grp.add(inst.inner);
        if (approx) modelStats.envApprox++; else modelStats.envReal++;
      } else {
        const box = new THREE.BoxGeometry(0.93, 0.93, 0.93);
        const col = blockColor(it.group.id);
        const mesh = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: col, roughness: 0.74, metalness: 0.1, emissive: new THREE.Color(col), emissiveIntensity: 0.04 }));
        mesh.position.y = 0.465;
        grp.add(mesh);
        modelStats.envFallback++;
      }
      grp.position.set(it.pos[0], it.pos[1], it.pos[2]);
      grp.rotation.y = it.angle;
      modelStats.envShown++;
      return grp;
    });
    for (const grp of await Promise.all(jobs)) envReqGroup.add(grp);
    if (refs.labels) {
      for (const a of envLayout.anchors) {
        const label = document.createElement('div');
        label.className = 'r3d-label r3d-env-label';
        label.dataset.envId = a.group.id;
        label.textContent = envGroupLabel(a.group);
        refs.labels.appendChild(label);
        envLabelEntries.push({ label, pos: a.pos, anchorY: a.pos[1] + 1.28 });
      }
    }
    envReqGroup.visible = state.ritualEnvVisible;
  }

  function buildEnvironment() {
    if (!envGroup) return;
    const b = baseBounds();
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const rad = Math.max(4, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 0.72);
    const floorY = b.minY - 0.52;

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(rad * 1.25, 64),
      new THREE.MeshBasicMaterial({ color: 0x1a2340, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
    );
    disc.rotation.x = -Math.PI / 2; disc.position.set(cx, floorY - 0.06, cz);
    envGroup.add(disc);

    for (let k = 0; k < 4; k++) {
      const r = rad * (0.42 + k * 0.21);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.018, 6, 72),
        new THREE.MeshBasicMaterial({ color: k === 2 ? 0xe8c47f : 0x7f8fd0, transparent: true, opacity: k === 2 ? 0.4 : 0.26, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2; ring.position.set(cx, floorY - 0.02, cz);
      envGroup.add(ring);
    }

    // 一点点星尘（小八面体）
    const dustMat = new THREE.MeshBasicMaterial({ color: 0xffe8b8, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false });
    const n = 26;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (hashStr('dust' + i) % 1000) / 1000;
      const rr = rad * (0.65 + ((hashStr('r' + i) % 1000) / 1000) * 0.9);
      const yy = floorY + 0.3 + ((hashStr('y' + i) % 1000) / 1000) * ((b.maxY - b.minY) + 2);
      const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), dustMat);
      d.position.set(cx + Math.cos(a) * rr, yy, cz + Math.sin(a) * rr);
      envGroup.add(d);
    }
    envGroup.visible = state.envVisible;
  }

  async function buildThree(preContext) {
    const canvas = refs.canvas;
    if (!canvas) throw new Error('缺少 canvas');
    // 先按布局后的真实尺寸初始化 backing store：WebGL context 一旦建好并上屏，
    // 再由 300×150 改大 canvas 会在软件光栅化环境下触发一次很贵的同步重分配。
    {
      const cw = Math.max(1, refs.stage ? refs.stage.clientWidth : 1);
      const ch = Math.max(1, refs.stage ? refs.stage.clientHeight : 1);
      const pr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(cw * pr));
      canvas.height = Math.max(1, Math.floor(ch * pr));
    }
    renderer = new THREE.WebGLRenderer(preContext
      ? { canvas, context: preContext, antialias: true, alpha: true, powerPreference: 'high-performance' }
      : { canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    try { renderer.outputColorSpace = THREE.SRGBColorSpace; } catch (e) { /* */ }
    try { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; } catch (e) { /* */ }
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); // v10 填充率优化

    scene3d = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, 1, 0.1, 500);

    const b = baseBounds();
    target = new THREE.Vector3((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    const spanXZ = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 3);
    const spanY = Math.max(b.maxY - b.minY, 2);
    baseDist = clamp(spanXZ * 1.18 + spanY * 0.55 + 4.5, 8, 44);
    try { scene3d.fog = new THREE.Fog(0x080c18, baseDist * 1.9, baseDist * 4.8); } catch (e) { /* */ }

    scene3d.add(new THREE.AmbientLight(0x6a5f8f, 0.85));
    const hemi = new THREE.HemisphereLight(0xcfd6ff, 0x241c36, 1.0);
    scene3d.add(hemi);
    const key = new THREE.DirectionalLight(0xffe6bd, 2.4);
    key.position.set(target.x + 9, target.y + 18, target.z + 12);
    scene3d.add(key);
    const rim = new THREE.DirectionalLight(0x8f7ee8, 1.1);
    rim.position.set(target.x - 12, target.y + 8, target.z - 10);
    scene3d.add(rim);
    const glow = new THREE.PointLight(0xffd793, 14, Math.max(12, spanXZ * 2.2), 2);
    glow.position.set(target.x, target.y + 4.5, target.z);
    scene3d.add(glow);

    envGroup = new THREE.Group(); envGroup.name = 'r3d-env';
    envReqGroup = new THREE.Group(); envReqGroup.name = 'r3d-ritual-env';
    structGroup = new THREE.Group(); structGroup.name = 'r3d-structures';
    itemGroup = new THREE.Group(); itemGroup.name = 'r3d-items';
    scene3d.add(envGroup); scene3d.add(envReqGroup); scene3d.add(structGroup); scene3d.add(itemGroup);
    buildEnvironment();
    await buildEnvEntries();
    await buildStructureEntries();
    await buildSlotEntries();

    tmpVec.v = new THREE.Vector3();

    try { canvas.addEventListener('webglcontextlost', onContextLost, false); listeners.push([canvas, 'webglcontextlost', onContextLost, false]); } catch (e) { /* */ }
  }

  function applyCamera() {
    if (!camera || !target) return;
    const el = clamp(state.elevation, EL_MIN, EL_MAX) * DEG;
    const az = state.azimuth * DEG;
    const aspectComp = camera.aspect && camera.aspect < 1 ? Math.pow(1 / camera.aspect, 0.55) : 1;
    const d = (baseDist * aspectComp) / clamp(state.zoom, ZOOM_MIN, ZOOM_MAX);
    camera.position.set(
      target.x + d * Math.cos(el) * Math.sin(az),
      target.y + d * Math.sin(el),
      target.z + d * Math.cos(el) * Math.cos(az)
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function measure() {
    if (!renderer || !refs.stage) return;
    const w = Math.max(1, refs.stage.clientWidth), h = Math.max(1, refs.stage.clientHeight);
    if (w < 2 || h < 2) return;
    const pr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
    if (refs.canvas.width !== Math.floor(w * pr) || refs.canvas.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function applyVisibility() {
    if (!built) return;
    const layerOn = state.layerMode && state.layer !== null;
    const envVis = state.ritualEnvVisible && !layerOn;
    if (envReqGroup) envReqGroup.visible = envVis;
    for (const e of envLabelEntries) if (e.label) e.label.style.display = envVis ? '' : 'none';
    if (refs.envBanner && ritualEnv) refs.envBanner.style.display = state.ritualEnvVisible ? '' : 'none';
    for (const e of structureEntries) {
      let vis = true;
      if (state.onlyRequired && e.illustrative) vis = false;
      if (layerOn && e.pos[1] !== state.layer) vis = false;
      e.mesh.visible = vis;
      if (e.label) e.label.style.display = vis ? '' : 'none';
    }
    for (const e of slotEntries) {
      let vis = true;
      if (state.onlyRequired && e.illustrative) vis = false;
      if (layerOn && e.pos[1] !== state.layer) vis = false;
      if (e.isProduct && state.step < 4) vis = false;
      e.group.visible = vis;
      if (e.label) e.label.style.display = vis ? '' : 'none';
    }
  }

  function renderFrameNow() {
    if (!renderer || !scene3d || !camera) return;
    try { renderer.render(scene3d, camera); } catch (e) { /* */ }
  }

  function updateLabels() {
    if (!camera || !refs.labels || !tmpVec.v) return;
    const w = refs.stage ? refs.stage.clientWidth : 1;
    const h = refs.stage ? refs.stage.clientHeight : 1;
    if (w < 2 || h < 2) return;
    for (const e of slotEntries) {
      if (!e.label) continue;
      if (e.label.style.display === 'none') continue;
      tmpVec.v.set(e.pos[0], e.anchorY, e.pos[2]);
      tmpVec.v.project(camera);
      const v = tmpVec.v;
      let lx = (v.x * 0.5 + 0.5) * 100;
      let ly = (-v.y * 0.5 + 0.5) * 100;
      if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
      const hw = e.label.offsetWidth ? (e.label.offsetWidth / 2 / w * 100 + 1) : 8;
      lx = clamp(lx, Math.min(hw, 48), Math.max(100 - hw, 52));
      ly = clamp(ly, 6, 94);
      // v10: transform 合成层位移，不再每帧改 left/top 触发布局
      e.label.style.transform = 'translate3d(' + (lx * w / 100).toFixed(1) + 'px,' + (ly * h / 100).toFixed(1) + 'px,0)';
      const below = v.y > 0.42; // 屏幕上半部的标签翻到锚点下方，避免被裁
      if (e._below !== below) {
        e._below = below;
        e.label.classList.toggle('is-below', below);
        e.label.dataset.placement = below ? 'below' : 'above';
      }
    }
    // 环境组标签锚在外围环上方
    for (const e of envLabelEntries) {
      if (!e.label || e.label.style.display === 'none') continue;
      tmpVec.v.set(e.pos[0], e.anchorY, e.pos[2]);
      tmpVec.v.project(camera);
      const v = tmpVec.v;
      let lx = (v.x * 0.5 + 0.5) * 100;
      let ly = (-v.y * 0.5 + 0.5) * 100;
      if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
      const hw3 = e.label.offsetWidth ? (e.label.offsetWidth / 2 / w * 100 + 1) : 8;
      lx = clamp(lx, Math.min(hw3, 48), Math.max(100 - hw3, 52));
      ly = clamp(ly, 6, 96);
      e.label.style.transform = 'translate3d(' + (lx * w / 100).toFixed(1) + 'px,' + (ly * h / 100).toFixed(1) + 'px,0)';
      const below = v.y > 0.42;
      if (e._below !== below) {
        e._below = below;
        e.label.classList.toggle('is-below', below);
        e.label.dataset.placement = below ? 'below' : 'above';
      }
    }
    // 底座标签锚在结构底面下方，始终显示在底座之下
    for (const e of structureEntries) {
      if (!e.label || e.label.style.display === 'none') continue;
      tmpVec.v.set(e.pos[0], e.pos[1] - 0.04, e.pos[2]);
      tmpVec.v.project(camera);
      const v = tmpVec.v;
      let lx = (v.x * 0.5 + 0.5) * 100;
      let ly = (-v.y * 0.5 + 0.5) * 100;
      if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
      const hw2 = e.label.offsetWidth ? (e.label.offsetWidth / 2 / w * 100 + 1) : 8;
      lx = clamp(lx, Math.min(hw2, 48), Math.max(100 - hw2, 52));
      ly = clamp(ly, 6, 96);
      e.label.style.transform = 'translate3d(' + (lx * w / 100).toFixed(1) + 'px,' + (ly * h / 100).toFixed(1) + 'px,0)';
    }
  }

  function easeOutBounce(t) {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
    if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
    t -= 2.625 / d1; return n1 * t * t + 0.984375;
  }

  function updateEntryFades(now) {
    if (!built) return;
    const tick = now || performance.now();
    const step = state.step;
    const since = tick - stepChangedAt;
    // 结构：示意位半透明虚影、未到揭示步更淡（语义同 v8，只是材质换成真模型克隆材质）
    for (const e of structureEntries) {
      const ghostBase = e.illustrative ? (state.ghostVisible ? 0.42 : 0.92) : 1;
      const factor = step >= e.revealStep ? 1 : 0.4;
      const opacity = clamp(ghostBase * factor, 0.05, 1);
      for (const fm of e.fadeMats) {
        fm.mat.opacity = opacity;
        fm.mat.depthWrite = opacity > 0.6;
      }
      if (e.edges && e.edges.material) e.edges.material.opacity = opacity < 0.5 ? 0.12 : 0.24;
      e.mesh.scale.setScalar(step >= e.revealStep ? 1 : 0.97);
      // 底座标签跟随结构显隐；已揭示时不跟虚影一起淡到看不清
      if (e.label) e.label.style.opacity = String(step >= e.revealStep ? Math.max(opacity, 0.88) : clamp(opacity, 0, 1));
    }
    // 槽位物品：未到步半透明预览、到步弹跳落下、缓慢自转+微浮；选中放大+光环增亮
    for (const e of slotEntries) {
      let factor = 1;
      let dropY = 0;
      let pop = 1;
      if (e.isProduct) {
        if (step < 4) factor = 0;
        else {
          const t = clamp(since / 700, 0, 1);
          factor = t;
          dropY = 1.1 * (1 - easeOutBounce(t));
          pop = 0.75 + 0.25 * clamp(since / 320, 0, 1);
        }
        const vis = factor > 0.01 && !(state.layerMode && state.layer !== null && e.pos[1] !== state.layer);
        e.group.visible = vis;
        if (e.label) {
          e.label.style.display = vis ? '' : 'none';
          e.label.style.opacity = String(clamp(factor, 0, 1));
        }
      } else if (step < e.step) factor = 0.26;
      else if (step === e.step && e.step > 0) {
        const t = clamp(since / 640, 0, 1);
        dropY = 2.6 * (1 - easeOutBounce(t));
        pop = 0.7 + 0.3 * clamp(since / 280, 0, 1);
        factor = 0.35 + 0.65 * clamp(since / 220, 0, 1);
      }
      const active = e.slotId === activeSlotId;
      const bob = Math.sin(tick * 0.0016 + e.phase) * 0.035;
      e.group.position.y = e.centerY + dropY + bob;
      e.group.scale.setScalar(pop * (active ? 1.18 : 1));
      for (const fm of e.fadeMats) {
        fm.mat.opacity = clamp(fm.base * factor, 0, 1);
        fm.mat.depthWrite = fm.mat.opacity > 0.6;
      }
      // 朝向镜头摆动（不整圈转）：平面物品不会转到侧面看不见，方块/实体也能看清正面与侧面
      if (e.spin) e.spin.rotation.y = state.azimuth * DEG + Math.sin(tick * 0.0009 + e.phase) * 0.55;
      if (e.halo) {
        e.haloMat.opacity = clamp(e.haloBase * factor * (active ? 2.6 : 1), 0, 0.95);
        const hs = active ? 1.3 : 1;
        e.halo.scale.set(hs, hs, 1);
      }
    }
  }

  /* ---- 动画循环 ---- */
  let lastAutoAz = 0;
  function frame(now) {
    if (destroyed || !built || disposed) return;
    rafId = requestAnimationFrame(frame);
    const dt = lastT ? Math.min(0.06, Math.max(0, (now - lastT) / 1000)) : 0.016;
    lastT = now;
    fpsAcc += dt; fpsFrames++;
    if (fpsAcc >= 0.5) { state.fps = Math.round(fpsFrames / fpsAcc); fpsAcc = 0; fpsFrames = 0; }

    // 惯性
    if (!drag.active && Math.abs(state.inertiaAz || 0) > 0.5) {
      state.azimuth += state.inertiaAz * dt;
      state.inertiaAz *= Math.exp(-4.2 * dt);
      if (Math.abs(state.inertiaAz) < 0.5) state.inertiaAz = 0;
    }
    // 自动旋转（层视图/拖拽/播放暂停时不转）
    if (state.autoRotate && !drag.active && !state.layerMode) {
      state.azimuth += AUTO_ROTATE_DEG * dt;
      lastAutoAz += AUTO_ROTATE_DEG * dt;
    }
    state.azimuth = ((state.azimuth % 360) + 360) % 360;

    applyCamera();
    updateEntryFades(now);
    updateLabels();
    renderFrameNow();
  }

  function startLoop() {
    if (rafId) return;
    lastT = 0;
    rafId = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (rafId) { try { cancelAnimationFrame(rafId); } catch (e) { /* */ } }
    rafId = 0;
  }

  /* ---- 播放 ---- */
  function updatePlayUI() { updatePlayButton(); }

  function stopPlayback(silent) {
    const was = state.playing;
    state.playing = false;
    if (playTimer) { clearTimeout(playTimer); playTimer = 0; }
    updatePlayButton();
    if (was && !silent) setStatus('已暂停自动播放');
  }

  function scheduleNext() {
    if (playTimer) { clearTimeout(playTimer); playTimer = 0; }
    if (!state.playing || destroyed) return;
    const speed = clamp(Number(refs.speed && refs.speed.value) || 1, 0.25, 4);
    const delay = (state.step === 0 ? 1000 : 2400) / speed;
    playTimer = setTimeout(() => {
      playTimer = 0;
      if (!state.playing || destroyed) return;
      if (state.step >= 4) { state.playing = false; updatePlayButton(); return; }
      setStep(state.step + 1);
      if (state.step >= 4) {
        state.playing = false;
        updatePlayButton();
        setStatus('播放完成：第 5/5 步 · ' + stepTitle(4));
      } else scheduleNext();
    }, delay);
  }

  function startPlayback() {
    if (state.playing) return;
    state.playing = true;
    if (state.step >= 4) setStep(0, { silent: true });
    updatePlayButton();
    setStatus('开始自动播放 5 个步骤（' + (refs.speed ? refs.speed.value : '1') + '×）');
    scheduleNext();
  }

  function togglePlayback() {
    if (state.playing) stopPlayback(false);
    else startPlayback();
  }

  /* ---- 指针交互 ---- */
  function localPointers() { return Array.from(drag.pointers.values()); }
  function pointerDistance() {
    const pts = localPointers();
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  function onPointerDown(ev) {
    if (!built || destroyed) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    try { refs.canvas.setPointerCapture(ev.pointerId); } catch (e) { /* */ }
    drag.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (drag.pointers.size === 1) {
      drag.active = true; drag.lastX = ev.clientX; drag.lastY = ev.clientY; drag.lastT = performance.now();
      drag.vx = 0; drag.vy = 0;
      state.inertiaAz = 0;
      if (refs.stage) refs.stage.dataset.dragging = 'true';
      if (refs.stage) refs.stage.classList.add('is-dragging');
    } else if (drag.pointers.size === 2) {
      drag.pinchDist = pointerDistance();
    }
    if (ev.pointerType === 'touch') { try { ev.preventDefault(); } catch (e) { /* */ } }
  }

  function onPointerMove(ev) {
    if (!drag.pointers.has(ev.pointerId)) return;
    drag.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (drag.pointers.size >= 2) {
      const d = pointerDistance();
      if (drag.pinchDist > 0 && d > 0) {
        state.zoom = clamp(state.zoom * (d / drag.pinchDist), ZOOM_MIN, ZOOM_MAX);
        state.view = 'custom'; updateViewButtons();
        applyCamera(); updateLabels();
      }
      drag.pinchDist = d;
      return;
    }
    if (!drag.active) return;
    const now = performance.now();
    const dt = Math.max(0.008, Math.min(0.08, (now - (drag.lastT || now)) / 1000));
    const dx = ev.clientX - drag.lastX;
    const dy = ev.clientY - drag.lastY;
    if (dx !== 0 || dy !== 0) {
      state.azimuth -= dx * 0.35;
      state.elevation = clamp(state.elevation - dy * 0.28, EL_MIN, EL_MAX);
      state.view = 'custom';
      drag.vx = (-dx * 0.35) / dt; drag.vy = (-dy * 0.28) / dt;
      updateViewButtons();
      applyCamera(); updateLabels();
    }
    drag.lastX = ev.clientX; drag.lastY = ev.clientY; drag.lastT = now;
  }

  function onPointerUp(ev) {
    if (!drag.pointers.has(ev.pointerId)) return;
    drag.pointers.delete(ev.pointerId);
    try { refs.canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* */ }
    if (drag.pointers.size === 0) {
      if (drag.active && ev.type !== 'pointercancel') {
        const v = drag.vx || 0;
        if (Math.abs(v) > 20) state.inertiaAz = clamp(v, -400, 400);
      }
      drag.active = false; drag.pinchDist = 0;
      if (refs.stage) { refs.stage.dataset.dragging = 'false'; refs.stage.classList.remove('is-dragging'); }
    } else if (drag.pointers.size === 1) {
      const p = localPointers()[0];
      drag.lastX = p.x; drag.lastY = p.y; drag.lastT = performance.now();
      drag.pinchDist = 0;
    }
  }

  function onWheel(ev) {
    if (!built || destroyed) return;
    ev.preventDefault();
    const dy = Number(ev.deltaY) || 0;
    const f = Math.exp(-dy * 0.0012);
    state.zoom = clamp(state.zoom * f, ZOOM_MIN, ZOOM_MAX);
    state.view = 'custom'; updateViewButtons();
    state.inertiaAz = 0;
    applyCamera(); updateLabels(); renderFrameNow();
  }

  function onKeyDown(ev) {
    if (!built || destroyed) return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const k = ev.key;
    let handled = true;
    switch (k) {
      case 'ArrowLeft': state.azimuth -= 6; break;
      case 'ArrowRight': state.azimuth += 6; break;
      case 'ArrowUp': state.zoom = clamp(state.zoom * 1.08, ZOOM_MIN, ZOOM_MAX); break;
      case 'ArrowDown': state.zoom = clamp(state.zoom / 1.08, ZOOM_MIN, ZOOM_MAX); break;
      case '+': case '=': state.zoom = clamp(state.zoom * 1.08, ZOOM_MIN, ZOOM_MAX); break;
      case '-': case '_': state.zoom = clamp(state.zoom / 1.08, ZOOM_MIN, ZOOM_MAX); break;
      case 'r': case 'R': state.azimuth = VIEW_PRESETS.iso.azimuth; state.elevation = VIEW_PRESETS.iso.elevation; state.zoom = 1; state.view = 'iso'; state.inertiaAz = 0; exitLayerMode(); updateViewButtons(); break;
      default: handled = false;
    }
    if (!handled) return;
    ev.preventDefault();
    if (k === 'ArrowLeft' || k === 'ArrowRight') state.view = state.view === 'top' && !state.layerMode ? state.view : 'custom';
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') { if (state.layerMode) exitLayerMode(); }
    updateViewButtons();
    applyCamera(); updateLabels(); renderFrameNow();
  }

  function onDblClick(ev) { if (!built) return; try { ev.preventDefault(); } catch (e) { /* */ } setView('iso'); }

  function onResize() { if (!built) return; measure(); applyCamera(); updateLabels(); renderFrameNow(); }

  function onVisibility() { if (document.hidden) { lastT = 0; } }

  /* ---- WebGL 上下文丢失 → 降级 ---- */
  function onContextLost(ev) {
    try { ev.preventDefault(); } catch (e) { /* */ }
    if (destroyed || state.fallback) return;
    try { console.warn('[ritual3d] WebGL context lost，切换为静态降级视图'); } catch (e) { /* */ }
    enterFallback('contextlost').catch(() => { /* */ });
  }

  /* ========================================================================
     6. 降级（reduced-motion / 无 WebGL / context lost）
     ======================================================================== */

  async function buildFallbackScene() {
    // TLM：四朝向是四套模板，降级表格需给出全部 24 槽（按朝向分组）
    try {
      if (Array.isArray(scene.orientationOptions) && scene.orientationOptions.length > 1) {
        const mergedSlots = [];
        const mergedStructures = [];
        const seenStruct = new Set();
        for (const ori of scene.orientationOptions) {
          let sc2 = null;
          if (String(ori) === String(scene.orientation)) sc2 = scene;
          else {
            try { sc2 = buildRitualScene(rc, td, { data: dt, orientation: ori }); } catch (e) { sc2 = null; }
          }
          if (!sc2 || !Array.isArray(sc2.slots)) continue;
          for (const sl of sc2.slots) mergedSlots.push(sl);
          for (const st of (sc2.structures || [])) {
            if (!finitePos(st.pos)) continue;
            const k = String(st.block) + '|' + pos3(st.pos).join(',');
            if (seenStruct.has(k)) continue;
            seenStruct.add(k); mergedStructures.push(st);
          }
        }
        if (mergedSlots.length) {
          return Object.assign({}, scene, { slots: mergedSlots, structures: mergedStructures.length ? mergedStructures : scene.structures, allOrientations: true });
        }
      }
    } catch (e) { /* */ }
    return scene;
  }

  async function enterFallback(reason) {
    if (built && !state.fallback && reason === 'reduced') { /* fallthrough */ }
    if (state.fallback || destroyed) return;
    state.fallback = true;
    state.ready = false;
    state.playing = false;
    if (playTimer) { clearTimeout(playTimer); playTimer = 0; }
    stopLoop();
    try { if (resizeObs) { resizeObs.disconnect(); resizeObs = null; } } catch (e) { /* */ }
    try { disposeThree(); } catch (e) { /* */ }
    built = false;

    try {
      refs.shell.dataset.state = 'fallback';
      if (refs.loader) refs.loader.hidden = true;
      refs.layout.hidden = false;
      refs.layout.classList.add('is-fallback');
      // 静态分步不自动播放：保留 .r3d-steps（5 个步骤按钮）与 #r3d-step-label/#r3d-step-desc 可点选查看；
      // 其余依赖 Three 的控件（画布/时间轴/工具栏/侧栏）隐藏。
      for (const el of [refs.stage, refs.toolbar, refs.timelineWrap, refs.sidebar, refs.hint]) { if (el) el.hidden = true; }
      if (refs.fallback) refs.fallback.hidden = false;
      if (refs.fallbackNote) refs.fallbackNote.hidden = false;
    } catch (e) { /* */ }

    const note = reason === 'reduced'
      ? '已按系统「减少动效」偏好降级为静态分层图与完整清单；关闭系统减少动效后可重新进入 3D。'
      : 'WebGL 不可用或已丢失上下文，已降级为静态分层图与完整清单；所有槽位、坐标与证据仍可阅读、选择与复制。';
    try { if (refs.fallbackNote) refs.fallbackNote.textContent = note; } catch (e) { /* */ }
    setStatus('已降级为静态层图：' + (reason === 'reduced' ? '系统开启了「减少动效」' : 'WebGL 不可用或上下文丢失') + '。表格与清单仍可完整阅读。');

    try {
      const fbScene = await buildFallbackScene();
      const mod = await import('./ritual3d-fallback.js');
      if (typeof mod.renderRitualFallback === 'function' && refs.fallback) {
        mod.renderRitualFallback(refs.fallback, fbScene, rc, td, dt, {
          lookupItemName: typeof opts.lookupItemName === 'function' ? opts.lookupItemName : undefined,
          lookupTagName: typeof opts.lookupTagName === 'function' ? opts.lookupTagName : undefined,
        });
      }
    } catch (e) {
      try { console.error('[ritual3d:fallback]', e); } catch (er) { /* */ }
      try { if (refs.fallback) refs.fallback.textContent = note + '（静态层图渲染失败，请使用下方槽位清单；若仍为空请刷新重试。）'; } catch (er) { /* */ }
    }
  }

  /* ========================================================================
     7. 复制 / 导出 / 打印 / 规划台
     ======================================================================== */

  function slotPlacementText(s) {
    const c = constraintOf(s, placementClass);
    if (c === 'fixed' && finitePos(s.coord)) return '固定坐标 ' + fmtCoord(s.coord) + '（随整体朝向模板）';
    if (c === 'unknown' || !finitePos(s.pos)) return '坐标未考证，不落 3D';
    if (c === 'free' || c === 'suggested') return '任意基座（推荐摆法，游戏规则不要求；示意位 ' + fmtCoord(s.pos) + '）';
    return '位置 ' + fmtCoord(s.pos);
  }

  function buildListText() {
    const L = [];
    L.push('勇者之章Ⅲ · 3D 仪式台材料与摆位清单');
    L.push('仪式：' + recipeName);
    L.push('类型：' + typeName + (typeId ? '（' + typeId + '）' : ''));
    if (recipeId) L.push('配方 ID：' + recipeId);
    if (evidenceGrade) L.push('证据等级：' + evidenceGrade + (evidenceRefs.length ? '（' + evidenceRefs.join('、') + '）' : ''));
    L.push('放置方式：' + placementLabel(td) + '；' + facingText(td.facing));
    if (scene.orientation) L.push('当前朝向：' + scene.orientation);
    L.push('槽位：' + slots.length + ' 个；结构：' + structures.length + ' 块');
    if (ritualEnv) {
      L.push('');
      L.push('【环境需求 · ' + ritualEnv.name + '（' + ritualEnv.craftType + '）】');
      L.push('条件：' + ritualEnv.condition);
      for (const g of ritualEnv.groups) L.push('- ' + envGroupLabel(g) + (g.note ? '（' + g.note + '）' : '') + ' · ' + g.id);
      if (ritualEnv.groups.length) L.push('外围环为示意摆放，不是固定坐标；数量大的组只摆代表个数，实际须备齐总数。');
    }
    L.push('');
    L.push('【五个步骤】');
    for (let i = 0; i < 5; i++) L.push((i + 1) + '. ' + stepTitle(i) + ' — ' + stepDesc(i));
    L.push('');
    L.push('【结构清单】');
    for (const st of structures) {
      if (!finitePos(st.pos)) continue;
      L.push('- ' + (st.block || st.kind || '结构') + ' ' + fmtCoord(st.pos) + (st.required ? ' · 必需' : ' · 示意/推荐') + (st.label ? ' · ' + norm(st.label) : ''));
    }
    L.push('');
    L.push('【槽位清单】');
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]; const nm = nameOfSlot(s, i);
      L.push('#' + (s.labelNo != null ? s.labelNo : i + 1) + ' ' + String(s.slotId || '') + ' ｜ ' + nm.list + ' ｜ ' + slotQty(s) + ' ｜ ' + slotPlacementText(s) + ' ｜ ' + facingText(s.facing) + ' ｜ 约束 ' + constraintOf(s, placementClass) + (Array.isArray(s.evidenceRefs) && s.evidenceRefs.length ? ' ｜ 证据 ' + s.evidenceRefs.join('、') : '') + (s.role ? ' ｜ ' + norm(s.role) : ''));
    }
    L.push('');
    if (scene.recommendationNote) { L.push('【推荐说明】'); L.push(norm(scene.recommendationNote)); L.push(''); }
    if (Array.isArray(scene.warnings) && scene.warnings.length) { L.push('【注意事项】'); for (const w of scene.warnings) L.push('- ' + norm(w)); L.push(''); }
    L.push('说明：标注「任意基座」「示意位」「推荐摆法」的位置不是游戏规则要求的固定坐标；固定坐标来自考证与数据快照。');
    return L.join('\n');
  }

  let lastListText = '';
  function copyList() {
    try {
      lastListText = buildListText();
      try { window.__ritual3dLastCopy = lastListText; } catch (e) { /* */ }
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(lastListText).catch(() => { /* 权限失败时仍保留 __ritual3dLastCopy / 文本域兜底 */ });
        }
      } catch (e) { /* */ }
      setStatus('已复制材料清单（' + slots.length + ' 槽位，含步骤、坐标、候选与证据）');
    } catch (e) {
      setStatus('复制清单失败，请重试。');
    }
  }

  let exportBusy = false;
  async function exportPng() {
    if (exportBusy || !built) return;
    exportBusy = true;
    try {
      setStatus('正在导出 PNG…');
      applyCamera(); updateEntryFades(performance.now()); updateLabels();
      const canvas = refs.canvas;
      const stageW = Math.max(1, refs.stage.clientWidth);
      const stageH = Math.max(1, refs.stage.clientHeight);
      // v12.1: 导出改 3D 视角大图——临时把渲染器放大到 1920 宽重渲染当前视角/步骤，
      // 同一帧内 drawImage 取图（preserveDrawingBuffer 已关，同步取图不黑），再恢复原尺寸。
      let exportW = 1920;
      let exportH = Math.round(exportW * stageH / stageW);
      if (exportH > 2400) { exportH = 2400; exportW = Math.round(exportH * stageW / stageH); }
      const scaleF = exportW / stageW;
      const titleH = Math.round((ritualEnv && state.ritualEnvVisible ? 118 : 72) * Math.min(scaleF, 2.2));
      const out = document.createElement('canvas');
      out.width = exportW; out.height = exportH + titleH;
      const ctx = out.getContext('2d');
      const light = document.documentElement.getAttribute('data-theme') === 'light';
      const bg = ctx.createLinearGradient(0, 0, 0, out.height);
      if (light) { bg.addColorStop(0, '#f7f2e6'); bg.addColorStop(0.68, '#efe6d3'); bg.addColorStop(1, '#e9dfc8'); }
      else { bg.addColorStop(0, '#0a1122'); bg.addColorStop(0.68, '#070c17'); bg.addColorStop(1, '#050810'); }
      ctx.fillStyle = bg; ctx.fillRect(0, 0, out.width, out.height);
      const prevPr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
      const prevZoom = state.zoom;
      const exportLabels = [];
      try {
        // 导出大图临时拉近 1.35 倍让模型占满画面（窄屏拉近会裁边缘基座，不拉），页面视角不变
        state.zoom = clamp(prevZoom * (stageW < 600 ? 1 : (envLayout.items.length && state.ritualEnvVisible ? 1.12 : 1.35)), ZOOM_MIN, ZOOM_MAX);
        renderer.setPixelRatio(1);
        renderer.setSize(exportW, exportH, false);
        camera.aspect = exportW / exportH;
        camera.updateProjectionMatrix();
        applyCamera(); updateEntryFades(performance.now()); updateLabels();
        renderFrameNow();
        ctx.drawImage(canvas, 0, titleH, exportW, exportH);
        // 恢复视角前先采下标签投影位置（恢复后 updateLabels 会改回原位）
        const grab = (el, kind) => {
          if (!el || el.style.display === 'none') return;
          if (el.style.opacity !== '' && Number(el.style.opacity) < 0.25) return;
          const m = /translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(el.style.transform || '');
          if (!m) return;
          const text = el.textContent.replace(/\s+/g, ' ').trim();
          if (text) exportLabels.push({ text, x: Number(m[1]), y: Number(m[2]), kind, isBase: kind === 'base', below: kind === 'base' || el.dataset.placement === 'below' });
        };
        for (const e of structureEntries) grab(e.label, 'base');
        for (const e of envLabelEntries) grab(e.label, 'env');
        for (const e of slotEntries) grab(e.label, 'slot');
      } finally {
        state.zoom = prevZoom;
        renderer.setPixelRatio(prevPr);
        measure(); applyCamera(); updateLabels(); renderFrameNow();
      }
      ctx.fillStyle = light ? '#4a3a14' : '#f5e9cf';
      ctx.font = '600 ' + Math.round(26 * Math.min(scaleF, 2.2)) + 'px sans-serif';
      ctx.textBaseline = 'middle';
      const titleScale = Math.min(scaleF, 2.2);
      ctx.fillText(String(recipeName || recipeId || '仪式') + ' · 第 ' + (state.step + 1) + '/5 步 ' + stepTitle(state.step), Math.round(20 * titleScale), ritualEnv && state.ritualEnvVisible ? Math.round(34 * titleScale) : titleH / 2);
      if (ritualEnv && state.ritualEnvVisible) {
        ctx.fillStyle = light ? '#1d5c33' : '#a8e6b0';
        ctx.font = '500 ' + Math.round(19 * titleScale) + 'px sans-serif';
        const envLine = '环境需求 · ' + ritualEnv.name + '（' + ritualEnv.craftType + '）：' + ritualEnv.condition
          + (ritualEnv.groups.length ? '；' + ritualEnv.groups.map((g) => envGroupLabel(g)).join('、') : '');
        ctx.fillText(envLine, Math.round(20 * titleScale), Math.round(76 * titleScale), out.width - Math.round(40 * titleScale));
      }
      for (const L of exportLabels) {
        const x = L.x * scaleF, y = L.y * (exportH / stageH) + titleH;
        const fs = Math.min(L.isBase ? 32 : 36, Math.max(20, Math.round((L.isBase ? 11 : 12.5) * scaleF)));
        ctx.font = (L.isBase ? '600 ' : '500 ') + fs + 'px sans-serif';
        const padX = Math.round(fs * 0.55);
        const tw = ctx.measureText(L.text).width + padX * 2;
        const th = Math.round(fs * 1.65);
        const bx = Math.max(4, Math.min(out.width - tw - 4, x - tw / 2));
        const by = Math.max(titleH + 4, Math.min(out.height - th - 4, L.below ? y + fs * 0.35 : y - th - fs * 0.35));
        ctx.fillStyle = L.kind === 'env' ? 'rgba(16,52,28,0.92)' : (L.isBase ? 'rgba(13,60,66,0.9)' : 'rgba(20,16,8,0.9)');
        ctx.strokeStyle = L.kind === 'env' ? 'rgba(140,220,150,0.6)' : (L.isBase ? 'rgba(110,190,185,0.55)' : 'rgba(232,196,127,0.5)');
        ctx.lineWidth = Math.max(1.5, scaleF);
        ctx.beginPath(); ctx.roundRect(bx, by, tw, th, Math.round(fs * 0.45)); ctx.fill(); ctx.stroke();
        ctx.fillStyle = L.kind === 'env' ? '#d8ffd8' : (L.isBase ? '#bfeef2' : '#f5e9cf'); ctx.textBaseline = 'middle';
        ctx.fillText(L.text, bx + padX, by + th / 2 + 1);
      }
      let url = '';
      let isBlob = false;
      try {
        const blob = await new Promise((res) => { try { out.toBlob(res, 'image/png'); } catch (e) { res(null); } });
        if (blob) { url = URL.createObjectURL(blob); isBlob = true; }
      } catch (e) { /* */ }
      if (!url) url = out.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ritual-3d-' + safeName(recipeId || recipeName) + '.png';
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { a.remove(); } catch (e) { /* */ }
        if (isBlob) { try { URL.revokeObjectURL(url); } catch (e) { /* */ } }
      }, 1200);
      setStatus('已导出 PNG 图片（' + a.download + '）');
    } catch (e) {
      setStatus('导出 PNG 失败，请重试或使用打印。');
    } finally {
      exportBusy = false;
    }
  }

  function buildPrintSheet() {
    const sheet = refs.printSheet;
    if (!sheet) return;
    sheet.replaceChildren();
    const h = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = String(text); return el; };

    sheet.appendChild(h('h1', '勇者之章Ⅲ · 3D 仪式台清单'));
    sheet.appendChild(h('h2', recipeName));
    sheet.appendChild(h('p', '类型：' + typeName + ' ｜ 配方：' + recipeId + ' ｜ 证据等级：' + (evidenceGrade || '未标注') + (evidenceRefs.length ? '（' + evidenceRefs.join('、') + '）' : '')));
    sheet.appendChild(h('p', '放置方式：' + placementLabel(td) + ' ｜ ' + facingText(td.facing) + (scene.orientation ? ' ｜ 当前朝向：' + scene.orientation : '')));

    if (ritualEnv) {
      sheet.appendChild(h('h2', '环境需求 · ' + ritualEnv.name + '（' + ritualEnv.craftType + '）'));
      sheet.appendChild(h('p', '条件：' + ritualEnv.condition));
      for (const g of ritualEnv.groups) sheet.appendChild(h('p', '- ' + envGroupLabel(g) + (g.note ? '（' + g.note + '）' : '') + ' · ' + g.id));
      if (ritualEnv.groups.length) sheet.appendChild(h('p', '外围环为示意摆放，不是固定坐标；数量大的组只摆代表个数，实际须备齐总数。'));
    }
    sheet.appendChild(h('h2', '五个步骤'));
    const ol = h('ol');
    for (let i = 0; i < 5; i++) { const li = h('li'); li.appendChild(h('strong', stepTitle(i) + '：')); li.appendChild(document.createTextNode(' ' + stepDesc(i))); ol.appendChild(li); }
    sheet.appendChild(ol);

    sheet.appendChild(h('h2', '结构清单（' + structures.length + ' 块）'));
    const t1 = h('table'); t1.className = 'r3d-print-table';
    const thead = h('thead'); const trh = h('tr');
    for (const t of ['方块', '坐标 [x, y, z]', '必需/示意', '说明']) trh.appendChild(h('th', t));
    thead.appendChild(trh); t1.appendChild(thead);
    const tb1 = h('tbody');
    for (const st of structures) {
      if (!finitePos(st.pos)) continue;
      const tr = h('tr');
      tr.appendChild(h('td', String(st.block || st.kind || '—')));
      tr.appendChild(h('td', fmtCoord(st.pos)));
      tr.appendChild(h('td', st.required ? '必需' : (st.illustrative ? '示意/推荐' : '补充')));
      tr.appendChild(h('td', norm(st.label || st.kind || '')));
      tb1.appendChild(tr);
    }
    t1.appendChild(tb1); sheet.appendChild(t1);

    sheet.appendChild(h('h2', '槽位清单（' + slots.length + ' 槽）'));
    const t2 = h('table'); t2.className = 'r3d-print-table';
    const th2 = h('thead'); const tr2 = h('tr');
    for (const t of ['槽号', '槽位 ID', '名称 / 候选', '数量', '位置', '朝向', '约束', '证据']) tr2.appendChild(h('th', t));
    th2.appendChild(tr2); t2.appendChild(th2);
    const tb2 = h('tbody');
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]; const nm = nameOfSlot(s, i);
      const tr = h('tr');
      tr.appendChild(h('td', String(s.labelNo != null ? s.labelNo : i + 1)));
      tr.appendChild(h('td', String(s.slotId || '')));
      tr.appendChild(h('td', nm.list));
      tr.appendChild(h('td', slotQty(s)));
      tr.appendChild(h('td', slotPlacementText(s)));
      tr.appendChild(h('td', facingText(s.facing)));
      tr.appendChild(h('td', constraintOf(s, placementClass)));
      tr.appendChild(h('td', Array.isArray(s.evidenceRefs) && s.evidenceRefs.length ? s.evidenceRefs.join('、') : '—'));
      tb2.appendChild(tr);
    }
    t2.appendChild(tb2); sheet.appendChild(t2);

    if (scene.recommendationNote) { sheet.appendChild(h('h2', '推荐说明')); sheet.appendChild(h('p', norm(scene.recommendationNote))); }
    if (Array.isArray(scene.warnings) && scene.warnings.length) {
      sheet.appendChild(h('h2', '注意事项'));
      const ul = h('ul');
      for (const w of scene.warnings) ul.appendChild(h('li', norm(w)));
      sheet.appendChild(ul);
    }
    sheet.appendChild(h('p', '说明：标注「任意基座」「示意位」「推荐摆法」的位置不是游戏规则要求的固定坐标；固定坐标来自考证与数据快照。本页由本地数据生成，无外部请求。'));
  }

  function sendToPlanner() {
    try {
      const payload = {
        schema: 'y3.ritual-planner-inbox/v1',
        kind: 'ritual',
        recipeId: recipeId || undefined,
        recipeName,
        typeId: typeId || undefined,
        typeName,
        orientation: scene.orientation || null,
        generatedAt: new Date().toISOString(),
        source: 'ritual3d',
        steps: sceneSteps.slice(0, 5).map((s, i) => ({ no: i + 1, title: s.title, description: stepDesc(i) })),
        slots: slots.map((s, i) => ({ slotId: s.slotId, labelNo: s.labelNo != null ? s.labelNo : i + 1, name: nameOfSlot(s, i).list, count: s.count, candidates: s.candidates, coord: s.coord, pos: s.pos, facing: s.facing, constraint: constraintOf(s, placementClass), step: slotStep(s), evidenceRefs: s.evidenceRefs })),
        structures: structures.filter((s) => finitePos(s.pos)).map((s) => ({ block: s.block, pos: s.pos, required: !!s.required, illustrative: !!s.illustrative, kind: s.kind })),
        environment: ritualEnv ? { craftType: ritualEnv.craftType, name: ritualEnv.name, verified: !!ritualEnv.verified, condition: ritualEnv.condition, groups: ritualEnv.groups.map((g) => ({ id: g.id, name: g.name, count: g.count, shown: Math.min(g.shown, g.count), note: g.note || null })) } : null,
        text: lastListText || buildListText(),
      };
      try { window.__ritual3dLastPlannerPayload = payload; } catch (e) { /* */ }
      localStorage.setItem('y3.ritual-planner-inbox', JSON.stringify(payload));
      setStatus('已送入规划台：配方与 ' + slots.length + ' 个槽位已写入本地收件箱（y3.ritual-planner-inbox）。');
    } catch (e) {
      setStatus('送入规划台失败：浏览器禁止写入本地存储。');
    }
  }

  /* ---- 事件绑定（全部入库，destroy 时统一解绑） ---- */
  function bindUI() {
    on(refs.prev, 'click', () => { stopPlayback(true); setStep(state.step - 1); });
    on(refs.next, 'click', () => { stopPlayback(true); setStep(state.step + 1); });
    on(refs.restart, 'click', () => {
      stopPlayback(true);
      setStep(0);
      setStatus('已重播：回到第 1/5 步 · ' + stepTitle(0));
    });
    on(refs.play, 'click', togglePlayback);
    on(refs.timeline, 'input', () => { stopPlayback(true); setStep(Number(refs.timeline.value)); });
    on(refs.speed, 'change', () => {
      if (state.playing) scheduleNext();
      setStatus('播放速度：' + refs.speed.value + '×');
    });

    on(refs.viewIso, 'click', () => setView('iso'));
    on(refs.viewTop, 'click', () => setView('top'));
    on(refs.viewFront, 'click', () => setView('front'));
    on(refs.reset, 'click', () => setView('iso'));

    on(refs.layer, 'input', applyLayerFromRange);

    on(refs.toggleLabels, 'change', () => {
      state.labelVisible = !!refs.toggleLabels.checked;
      if (refs.labels) refs.labels.hidden = !state.labelVisible;
      setStatus(state.labelVisible ? '槽位标签：显示' : '槽位标签：隐藏');
    });
    on(refs.toggleEnv, 'change', () => {
      state.envVisible = !!refs.toggleEnv.checked;
      if (envGroup) envGroup.visible = state.envVisible;
      renderFrameNow();
      setStatus(state.envVisible ? '环境氛围：显示' : '环境氛围：隐藏');
    });
    on(refs.toggleRitualEnv, 'change', () => {
      state.ritualEnvVisible = !!refs.toggleRitualEnv.checked;
      applyVisibility();
      renderFrameNow();
      setStatus(state.ritualEnvVisible ? '仪式环境：显示（外围环境方块与横幅）' : '仪式环境：隐藏');
    });
    on(refs.onlyRequired, 'change', () => {
      state.onlyRequired = !!refs.onlyRequired.checked;
      applyVisibility();
      renderFrameNow();
      setStatus(state.onlyRequired ? '只看必需结构：已隐藏示意/推荐的结构与槽位' : '只看必需结构：已恢复全部结构与槽位');
    });
    on(refs.toggleGhost, 'change', () => {
      state.ghostVisible = !!refs.toggleGhost.checked;
      renderFrameNow();
      setStatus(state.ghostVisible ? '示意位：半透明虚影' : '示意位：实色显示');
    });
    on(refs.auto, 'change', () => {
      state.autoRotate = !!refs.auto.checked;
      setStatus(state.autoRotate ? '自动旋转：开启' : '自动旋转：关闭');
    });

    on(refs.copy, 'click', copyList);
    on(refs.exportPng, 'click', () => { exportPng(); });
    on(refs.print, 'click', () => { setStatus('正在打开打印视图…'); try { window.print(); } catch (e) { setStatus('打印未能打开，请用浏览器菜单打印。'); } });
    on(refs.toPlanner, 'click', sendToPlanner);

    // canvas 交互（仅 canvas 上）
    on(refs.canvas, 'pointerdown', onPointerDown);
    on(refs.canvas, 'pointermove', onPointerMove);
    on(refs.canvas, 'pointerup', onPointerUp);
    on(refs.canvas, 'pointercancel', onPointerUp);
    on(refs.canvas, 'wheel', onWheel, { passive: false });
    on(refs.canvas, 'keydown', onKeyDown);
    on(refs.canvas, 'dblclick', onDblClick);
    on(refs.canvas, 'dragstart', (e) => { try { e.preventDefault(); } catch (er) { /* */ } });
    on(refs.canvas, 'contextmenu', (e) => { try { e.preventDefault(); } catch (er) { /* */ } });
    on(document, 'visibilitychange', onVisibility);
    try { window.addEventListener('resize', onResize); listeners.push([window, 'resize', onResize, undefined]); } catch (e) { /* */ }
  }

  /* ========================================================================
     8. 启动
     ======================================================================== */

  function hasRuntimeWebGL() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return false;
      try { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* */ }
      return true;
    } catch (e) { return false; }
  }

  const reducedMotion = () => {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  };

  async function boot() {
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
    // 层滑杆范围（在 3D 构建前即可设置）
    let layerMin = Infinity, layerMax = -Infinity;
    for (const st of structures) if (finitePos(st.pos)) { layerMin = Math.min(layerMin, Number(st.pos[1])); layerMax = Math.max(layerMax, Number(st.pos[1])); }
    for (const sl of slots) if (constraintOf(sl, placementClass) !== 'unknown' && finitePos(sl.pos)) { layerMin = Math.min(layerMin, Number(sl.pos[1])); layerMax = Math.max(layerMax, Number(sl.pos[1])); }
    if (!Number.isFinite(layerMin)) { layerMin = 0; layerMax = 0; }
    if (layerMax <= layerMin) layerMax = layerMin + 1;
    if (refs.layer) {
      refs.layer.min = String(layerMin - 1); refs.layer.max = String(layerMax); refs.layer.step = '1'; refs.layer.value = String(layerMin - 1); refs.layer.dataset.allValue = String(layerMin - 1);
      refs.layer.setAttribute('aria-valuetext', '全部层');
      refs.layer.setAttribute('aria-valuemin', String(layerMin)); refs.layer.setAttribute('aria-valuemax', String(layerMax));
    }
    updateLayerLabel();
    updateViewButtons();
    updatePlayButton();
    updatePlayButton();
    setStep(0, { silent: true, force: true });

    // 键盘/按钮等纯 UI 绑定（降级态也可用一小部分，不碍事）
    bindUI();
    buildPrintSheet();

    // 降级判断：减少动效 或 WebGL 不可用
    if (reducedMotion()) { await enterFallback('reduced'); return; }
    if (!hasRuntimeWebGL()) { await enterFallback('nowebgl'); return; }

    // 真建模数据与首屏布局并行加载；失败不阻断（回退色块/宝石）
    const neededIds = new Set();
    for (const st of structures) if (st.block) neededIds.add(String(st.block));
    for (const sl of slots) {
      for (const c of (Array.isArray(sl.candidates) ? sl.candidates : [])) {
        const raw = String(c == null ? '' : c);
        if (raw && raw.charAt(0) !== '#') neededIds.add(raw);
      }
      if (sl.tagMembers) for (const mem of Object.values(sl.tagMembers))
        if (Array.isArray(mem)) for (const m of mem) neededIds.add(String(m));
    }
    for (const o of (Array.isArray(rc.outputs) ? rc.outputs : [])) if (o && o.id) neededIds.add(String(o.id));
    if (ritualEnv) for (const g of ritualEnv.groups) if (!ENV_APPROX_MODELS[g.id]) neededIds.add(g.id);
    const modelsReady = loadHallModels([...neededIds])
      .then((m) => { hallModels = m; modelStats.dataLoaded = true; })
      .catch((e) => { try { console.warn('[ritual3d:models]', e); } catch (er) { /* */ } });

    // 占位：先展示布局，量尺寸，再建 renderer（失败也走降级）
    try {
      refs.layout.hidden = false;
      refs.loader.hidden = true;
      // 布局拆分：完整 3D 外壳首次自动布局在低端机约 50ms。先把侧栏和工具条
      // 隐藏，只结算主舞台布局并建 WebGL；之后分两帧恢复它们各自布局。
      // ready 时 DOM 与原来完全一致（全部可见、所有测试节点齐全）。
      if (refs.sidebar) refs.sidebar.style.display = 'none';
      if (refs.toolbar) refs.toolbar.style.display = 'none';
      await nextFrame();
      try { void refs.stage.clientWidth; void refs.stage.clientHeight; } catch (e) { /* */ }
      // 用 MessageChannel 切到下一个宏任务（不经过下一帧绘制，避免绘制排队
      // 让 WebGLRenderer 初始化从 ~10ms 涨到 100ms+）。
      await new Promise((resolve) => {
        try {
          const ch = new MessageChannel();
          ch.port1.onmessage = () => { try { ch.port1.close(); } catch (e) { /* */ } resolve(); };
          ch.port2.postMessage(0);
        } catch (e) { setTimeout(resolve, 0); }
      });
      // 冷路由首帧光栅化未结束时立刻建 WebGL context，Chromium 会把 ctor 拖到 150ms+；
      // 让出 400ms 待首屏绘制完成后，ctor 只需 ~8ms（fresh-browser 实测 100→80ms、200→8ms、400→9ms）。
      await new Promise((resolve) => setTimeout(resolve, 400));
      await modelsReady;
      await buildThree();
      built = true;
      await nextFrame();
      if (refs.sidebar) refs.sidebar.style.display = '';
      if (refs.toolbar) refs.toolbar.style.display = '';
      await nextFrame();
      measure();
      applyCamera();
      applyVisibility();
      updateEntryFades(performance.now());
      // 预编译材质程序，避免第一次 render 时同步等待所有 link 状态并超过 50ms 长任务门槛。
      try { if (typeof renderer.compileAsync === 'function') await renderer.compileAsync(scene3d, camera); } catch (e) { /* 编译失败交给首次 render 的降级路径 */ }
      await nextFrame();
      updateLabels();
      renderFrameNow();

      resizeObs = new ResizeObserver(() => { onResize(); });
      try { resizeObs.observe(refs.stage); } catch (e) { /* */ }

      state.ready = true;
      refs.shell.dataset.state = 'ready';
      setStatus('3D 仪式台已就绪：' + recipeName + ' · ' + slots.length + ' 槽位；可拖动旋转、滚轮缩放，或按步骤播放。');
      startLoop();
    } catch (e) {
      try { console.error('[ritual3d:init]', e); } catch (er) { /* */ }
      try { if (refs.sidebar) refs.sidebar.style.display = ''; } catch (er) { /* */ }
      state.ready = false; built = false;
      try { disposeThree(); } catch (er) { /* */ }
      await enterFallback('webgl-error');
    }
  }

  try {
    await boot();
  } catch (e) {
    try { console.error('[ritual3d:boot]', e); } catch (er) { /* */ }
    try { refs.shell.dataset.state = 'error'; if (refs.loader) refs.loader.hidden = false; } catch (er) { /* */ }
    setStatus('3D 仪式台启动失败，请刷新重试。');
  }

  return handle;
}

/* ==========================================================================
   9. 静态骨架（无数据；数据由上方脚本填 textContent，避免 innerHTML 注入）
   ========================================================================== */

const SKELETON_HTML = [
  '<div id="ritual-3d-shell" data-state="loading">',
  '  <div class="r3d-loader" id="r3d-loader" role="status" aria-live="polite">',
  '    <span class="spinner" aria-hidden="true"></span>',
  '    <strong>正在准备 3D 仪式台…</strong>',
  '    <span id="r3d-loader-msg">加载 Three.js 场景与考据摆位。</span>',
  '  </div>',
  '  <div class="r3d-layout" id="r3d-layout" hidden>',
  '    <div class="r3d-main">',
  '      <h2 id="r3d-heading" class="r3d-heading">3D 仪式台</h2>',
  '      <div class="r3d-stage" id="r3d-stage" data-dragging="false">',
  '        <canvas id="ritual-3d-canvas" tabindex="0" aria-label="3D 仪式台：拖拽旋转，滚轮或双指缩放，方向键旋转与缩放，R 复位视图"></canvas>',
  '        <div class="r3d-env-banner" id="r3d-env-banner" hidden></div>',
  '        <div class="r3d-labels" id="r3d-labels" aria-hidden="true"></div>',
  '      </div>',
  '      <div class="r3d-step-head">',
  '        <h3 id="r3d-step-label">第 1/5 步 · 搭结构</h3>',
  '        <span id="r3d-status" role="status" aria-live="polite"></span>',
  '        <p id="r3d-step-desc"></p>',
  '      </div>',
  '      <ol class="r3d-steps" id="r3d-steps" aria-label="仪式步骤（5 步）"></ol>',
  '      <div class="r3d-timeline-wrap">',
  '        <button type="button" class="r3d-btn" id="r3d-prev" aria-label="上一步">◀ 上一步</button>',
  '        <button type="button" class="r3d-btn" id="r3d-play" aria-pressed="false" aria-label="自动播放 5 个步骤">▶ 播放</button>',
  '        <button type="button" class="r3d-btn" id="r3d-next" aria-label="下一步">下一步 ▶</button>',
  '        <button type="button" class="r3d-btn" id="r3d-restart">↺ 重播</button>',
  '        <input class="r3d-range" id="r3d-timeline" type="range" min="0" max="4" step="1" value="0" aria-label="步骤时间轴（第 1 到第 5 步）">',
  '        <select class="r3d-select" id="r3d-speed" aria-label="播放速度">',
  '          <option value="0.5">0.5×</option>',
  '          <option value="1" selected>1×</option>',
  '          <option value="2">2×</option>',
  '        </select>',
  '      </div>',
  '      <div class="r3d-toolbar" role="group" aria-label="3D 视图与显示选项">',
  '        <div class="r3d-toolbar-row">',
  '          <span class="r3d-field-label">视角</span>',
  '          <button type="button" class="r3d-btn" id="r3d-view-iso" aria-pressed="true" title="等距视角（默认）">等距</button>',
  '          <button type="button" class="r3d-btn" id="r3d-view-top" aria-pressed="false" title="俯视视角">俯视</button>',
  '          <button type="button" class="r3d-btn" id="r3d-view-front" aria-pressed="false" title="正视视角">正视</button>',
  '          <button type="button" class="r3d-btn" id="r3d-reset" title="复位视角（R / 双击画布）">↺ 复位视图</button>',
  '        </div>',
  '        <div class="r3d-toolbar-row">',
  '          <label class="r3d-field-label" for="r3d-layer">层视图</label>',
  '          <span class="r3d-layer-note" id="r3d-layer-label">全部层</span>',
  '          <input class="r3d-range" id="r3d-layer" type="range" min="0" max="1" step="1" value="0" aria-label="层视图（按方块层高筛选结构与槽位）">',
  '        </div>',
  '        <div class="r3d-toolbar-row">',
  '          <label class="r3d-check"><input type="checkbox" id="r3d-toggle-labels" checked> 槽位标注</label>',
  '          <label class="r3d-check"><input type="checkbox" id="r3d-toggle-env" checked> 环境氛围</label>',
  '          <label class="r3d-check"><input type="checkbox" id="r3d-toggle-ritual-env" checked> 仪式环境</label>',
  '          <label class="r3d-check"><input type="checkbox" id="r3d-only-required"> 只看必需结构</label>',
  '          <label class="r3d-check"><input type="checkbox" id="r3d-toggle-ghost" checked> 示意位半透明</label>',
  '          <label class="r3d-check"><input type="checkbox" id="r3d-auto" checked> 自动旋转</label>',
  '        </div>',
  '      </div>',
  '      <p class="r3d-hint">拖动旋转 · 滚轮 / 双指缩放 · 双击或按 R 复位 · 聚焦画布时用方向键旋转与缩放（← → 旋转，↑ ↓ 缩放）</p>',
  '      <div id="ritual-3d-fallback" class="r3d-fallback" hidden></div>',
  '    </div>',
  '    <aside class="r3d-sidebar" aria-label="槽位与材料清单">',
  '      <h3 class="r3d-sidebar-title">槽位清单 <span id="r3d-slot-count" class="r3d-layer-note">共 0 槽位</span></h3>',
  '      <ul class="r3d-slot-list" id="r3d-slot-list" aria-label="槽位清单（可点击查看证据与候选）"></ul>',
  '      <section class="r3d-env-panel" id="r3d-env-panel" aria-label="环境需求" hidden></section>',
  '      <div class="r3d-evidence-row" id="r3d-detail"></div>',
  '      <div class="r3d-badges"></div>',
  '      <div class="r3d-recommend-note"></div>',
  '      <div class="r3d-order-note"></div>',
  '      <div id="r3d-warnings"></div>',
  '      <div class="r3d-actions">',
  '        <button type="button" class="r3d-btn" id="r3d-copy-list">复制材料清单</button>',
  '        <button type="button" class="r3d-btn" id="r3d-export-png">导出 PNG</button>',
  '        <button type="button" class="r3d-btn" id="r3d-print">打印清单</button>',
  '        <button type="button" class="r3d-btn is-gold" id="r3d-to-planner">送入规划台</button>',
  '      </div>',
  '      <p class="r3d-fallback-note" id="r3d-fallback-note" hidden>此视图为静态降级版：内嵌 SVG 分层图 + 完整槽位表格；不依赖 WebGL，可阅读、选择与复制。</p>',
  '    </aside>',
  '  </div>',
  '</div>',
  '<div id="r3d-print-sheet" class="r3d-print-sheet" hidden></div>',
].join('\n');
