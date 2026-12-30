/* 物品 3D 独立列表页（v8）：渲染核心在 js/item3d-core.js，与主站详情页内嵌共用。
 * 数据 data/item3d-ritual.json（2,076 件）。 */
import { createItemStage, TYPE_LABEL, loadModelIndex, loadModelEntry } from './item3d-core.js';

let items = [], byId = new Map(), filtered = [], renderCount = 0;
let current = null, stage = null;
let filter = 'all', query = '', origin = 'all', nsFilter = 'all';
const $ = id => document.getElementById(id);

/* ---------------- 列表 ---------------- */
function badgeFor(e) {
  if (e.fb) return ['兜底', 'fb'];
  if (e.t === 'ent') return ['实体', 'ent'];
  if (e.t === 'e') return ['方块', ''];
  return ['平面', ''];
}
function applyFilter() {
  filtered = items.filter(e => {
    if (filter === 'specimen' && !e.specimen) return false;
    if (filter === 'fb' && !e.fb) return false;
    if (['g','e','ent'].includes(filter) && (e.t !== filter || e.fb)) return false;
    if (filter === 'all' && e.specimen) return false;
    if (origin !== 'all' && e.origin !== origin) return false;
    if (nsFilter !== 'all' && e.ns !== nsFilter) return false;
    if (query) {
      const q = query.toLowerCase();
      if (!e.name.toLowerCase().includes(q) && !e.id.toLowerCase().includes(q)) return false;
    }
    return true;
  });
  renderCount = 0;
  $('item-list').innerHTML = '';
  renderMore();
  $('rail-count').textContent = String(filtered.length);
}
function renderMore() {
  const list = $('item-list');
  const old = list.querySelector('.list-more');
  if (old) old.remove();
  const slice = filtered.slice(renderCount, renderCount + 60);
  const frag = document.createDocumentFragment();
  for (const e of slice) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'item-row';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', current && current.id === e.id ? 'true' : 'false');
    btn.dataset.id = e.id;
    const [label, cls] = badgeFor(e);
    btn.innerHTML = `${e.icon ? `<img loading="lazy" src="./${e.icon}" alt="">` : '<img alt="">'}
      <span class="row-copy"><span class="row-name"></span><span class="row-id"></span></span>
      <span class="row-badge ${cls}">${label}</span>`;
    btn.querySelector('.row-name').textContent = e.name;
    btn.querySelector('.row-id').textContent = e.id;
    btn.addEventListener('click', () => selectItem(e.id, true));
    frag.appendChild(btn);
  }
  renderCount += slice.length;
  list.appendChild(frag);
  if (renderCount < filtered.length) {
    const more = document.createElement('div');
    more.className = 'list-more';
    more.textContent = `已显示 ${renderCount} / ${filtered.length}，下滑加载更多`;
    list.appendChild(more);
  }
}

/* ---------------- 选择与信息 ---------------- */
async function selectItem(id, updateUrl = false) {
  const lite = byId.get(id);
  if (!lite) return;
  const full = lite.els || lite.layers || lite.tex ? lite : await loadModelEntry(id).catch(() => null);
  const entry = full ? { ...lite, ...full } : lite;
  byId.set(id, entry);
  current = entry;
  document.querySelectorAll('.item-row').forEach(r =>
    r.setAttribute('aria-selected', r.dataset.id === id ? 'true' : 'false'));
  if (updateUrl) {
    const url = new URL(location.href);
    url.searchParams.set('item', id);
    history.replaceState(null, '', url);
  }
  $('item-name').textContent = entry.name;
  $('item-id').textContent = entry.id;
  $('item-kind').textContent = entry.specimen ? '样板' : entry.origin === 'ritual' ? '仪式材料产物 · ' + entry.ns : '黑暗仪式本身';
  $('item-index').textContent = entry.specimen ? '样板' : String(items.filter(e => !e.specimen).findIndex(e => e.id === entry.id) + 1).padStart(3, '0');
  $('stage-file').textContent = 'item3d / ' + entry.id;
  $('accent-chip').textContent = entry.fb ? '兜底' : (entry.t === 'ent' ? 'ENTITY' : entry.t === 'e' ? 'ELEMENTS' : 'GENERATED');
  const icon = $('source-icon');
  if (entry.icon) { icon.src = './' + entry.icon; icon.style.visibility = 'visible'; }
  else icon.style.visibility = 'hidden';
  $('source-title').textContent = entry.icon ? '图鉴图标' : '无图鉴图标';
  const typeText = entry.fb ? '图标挤出兜底' : TYPE_LABEL[entry.t];
  $('item-desc').innerHTML = '';
  const desc = document.createElement('span');
  desc.textContent = `${entry.name}（${entry.id}）— ${typeText}。${entry.roles ? '仪式角色：' + entry.roles.join('、') + '。' : ''}${entry.src || ''}`;
  $('item-desc').appendChild(desc);
  if (entry.fb) {
    const warn = document.createElement('span');
    warn.className = 'fb-warn';
    warn.textContent = ` 兜底原因：${entry.fb}。`;
    $('item-desc').appendChild(warn);
  }
  const parts = [];
  if (entry.t === 'g') parts.push(['贴图层', (entry.layers || []).join('、') || '无']);
  if (entry.t === 'e') parts.push(['elements 数量', String(entry.els.length)], ['贴图', entry.tex.join('、')]);
  if (entry.t === 'ent') parts.push(['实体贴图', entry.tex], ['贴图尺寸', entry.texSize.join('×')]);
  if (entry.missingTex) parts.push(['缺失贴图', entry.missingTex.join('、')]);
  $('parts-list').innerHTML = parts.map((_, i) =>
    `<li class="part"><span class="part-num">${String(i+1).padStart(2,'0')}</span><span class="part-copy"><b></b><span></span></span></li>`).join('');
  [...$('parts-list').children].forEach((li, i) => {
    li.querySelector('b').textContent = parts[i][0];
    li.querySelector('.part-copy span').textContent = parts[i][1];
  });
  $('part-count').textContent = parts.length + ' 项';
  $('item-footnote').textContent = entry.fb
    ? '此件为图标挤出兜底，不是原模型；原因见上方。'
    : '按 MC 原版模型数据渲染：像素贴图不改色，面方向压暗照 MC 系数。';
  $('stage-loading').style.display = 'flex';
  try {
    const { meshes } = await stage.setEntry(entry);
    if (current !== entry) return;
    window.__item3dCurrent = { id: entry.id, type: entry.t, fb: !!entry.fb, meshes };
  } catch (err) {
    console.error(err);
    window.__item3dCurrent = { id: entry.id, error: String(err && err.message || err) };
  } finally {
    if (current === entry) $('stage-loading').style.display = 'none';
  }
}

function setSpin(on) { if (stage) stage.setSpin(on); }
function reflectSpin(spin) {
  $('toggle-spin').setAttribute('aria-pressed', spin ? 'true' : 'false');
  $('toggle-spin').textContent = spin ? '暂停旋转' : '继续旋转';
  $('stage-hint').textContent = spin ? '拖动旋转 · 松开后慢慢自转' : '拖动旋转 · 自转已暂停';
}

async function boot() {
  const canvas = $('stage-canvas');
  try {
    stage = createItemStage(canvas, { theme: 'dark', onSpinChange: reflectSpin });
  } catch (err) {
    $('stage-fallback').hidden = false;
    $('stage-loading').style.display = 'none';
    window.__item3dReady = false;
    return;
  }

  const data = await loadModelIndex(); // v10: 索引首屏，模型分片选中才下
  items = data.items;
  byId = new Map(items.map(e => [e.id, e]));
  const s = data.stats;
  $('top-note').textContent = `共 ${s.generated + s.elements + s.entity + s.fallback} 件 · 平面 ${s.generated} / 方块 ${s.elements} / 实体 ${s.entity} / 兜底 ${s.fallback}`;
  $('render-meta').textContent = `${items.length - 4} items + 4 specimens · item3d v8`;
  const nsCounts = new Map();
  for (const e of items) if (!e.specimen) nsCounts.set(e.ns, (nsCounts.get(e.ns) || 0) + 1);
  const sel = $('ns-select');
  for (const [ns, n] of [...nsCounts].sort((a, b) => b[1] - a[1]))
    sel.insertAdjacentHTML('beforeend', `<option value="${ns}">${ns} (${n})</option>`);
  sel.addEventListener('change', () => { nsFilter = sel.value; applyFilter(); });
  $('origin-chips').addEventListener('click', e => {
    const btn = e.target.closest('button[data-origin]');
    if (!btn) return;
    origin = btn.dataset.origin;
    document.querySelectorAll('#origin-chips button').forEach(b =>
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
    applyFilter();
  });

  $('item-search').addEventListener('input', e => { query = e.target.value.trim(); applyFilter(); });
  $('filter-chips').addEventListener('click', e => {
    const btn = e.target.closest('button[data-filter]');
    if (!btn) return;
    filter = btn.dataset.filter;
    document.querySelectorAll('#filter-chips button').forEach(b =>
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
    applyFilter();
  });
  $('item-list').addEventListener('scroll', e => {
    const el = e.target;
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 240 && renderCount < filtered.length) renderMore();
  });
  $('toggle-spin').addEventListener('click', () => stage.toggleSpin());
  $('reset-view').addEventListener('click', () => stage.resetView());

  applyFilter();
  const wanted = new URLSearchParams(location.search).get('item');
  const first = (wanted && byId.has(wanted)) ? wanted : 'goety:pine_chest';
  await selectItem(first, false);
  window.__item3d = {
    ready: true,
    select: id => selectItem(id, false),
    pause: () => setSpin(false),
    state: () => ({ current: current && current.id, spin: stage.state().spin,
      detail: window.__item3dCurrent || null, total: items.length, stage: stage.state() }),
  };
  window.__item3dReady = true;
}
boot().catch(err => {
  console.error(err);
  $('stage-loading').style.display = 'none';
  $('stage-fallback').hidden = false;
  window.__item3dReady = false;
});
