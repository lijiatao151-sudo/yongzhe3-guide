/* 物品 3D 内嵌模块（v8）：主站物品详情页「3D 查看」。
 * 只在用户首次点开时由 app.js 动态 import —— three.js 与模型数据都不进首屏。
 * 导出 mountItem3D(rootEl, itemId) -> Promise<handle>，handle.destroy() 释放 WebGL。 */
import { createItemStage, TYPE_LABEL, loadModelEntry } from './item3d-core.js';

/* v10: 只下载该物品所在命名空间分片（约30-50KB），不再整包 1MB。 */

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

export async function mountItem3D(rootEl, itemId) {
  const entry = await loadModelEntry(itemId);
  if (!entry) throw new Error('no 3d model for ' + itemId);

  const theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  rootEl.replaceChildren();
  const stageBox = el('div', 'i3d-stage');
  const canvas = el('canvas', 'i3d-canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '可旋转的物品 3D 模型：' + entry.name);
  const loading = el('div', 'i3d-loading', '正在加载模型…');
  stageBox.append(canvas, loading);

  const bar = el('div', 'i3d-bar');
  const kindText = entry.fb ? '图标挤出兜底' : TYPE_LABEL[entry.t];
  const meta = el('span', 'i3d-meta', kindText + (entry.origin === 'ritual' ? ' · 仪式材料产物' : entry.specimen ? ' · 样板' : ' · 黑暗仪式本身'));
  const spinBtn = el('button', 'btn btn-sm i3d-btn', '暂停旋转');
  spinBtn.type = 'button';
  spinBtn.setAttribute('aria-pressed', 'true');
  const resetBtn = el('button', 'btn btn-sm i3d-btn', '重置视角');
  resetBtn.type = 'button';
  const fullLink = el('a', 'btn btn-sm i3d-btn', '全部 3D 列表');
  fullLink.href = './item3d.html?item=' + encodeURIComponent(itemId);
  bar.append(meta, spinBtn, resetBtn, fullLink);

  const note = el('p', 'i3d-note');
  note.textContent = entry.fb
    ? '这件是图标挤出兜底，不是原模型。兜底原因：' + entry.fb + '。拖动可旋转，滚轮缩放。'
    : '按 MC 原版模型数据渲染：像素贴图不改色。拖动可旋转，滚轮缩放。'
      + (entry.roles ? '仪式角色：' + entry.roles.join('、') + '。' : '')
      + (entry.missingTex ? '缺失贴图：' + entry.missingTex.join('、') + '。' : '');

  rootEl.append(stageBox, bar, note);

  let stage;
  try {
    stage = createItemStage(canvas, {
      theme,
      onSpinChange(spin) {
        spinBtn.textContent = spin ? '暂停旋转' : '继续旋转';
        spinBtn.setAttribute('aria-pressed', spin ? 'true' : 'false');
      },
    });
  } catch (e) {
    loading.textContent = '这台设备暂时无法启动 WebGL，无法显示 3D。';
    throw e;
  }
  spinBtn.addEventListener('click', () => stage.toggleSpin());
  resetBtn.addEventListener('click', () => stage.resetView());

  const onTheme = (e) => stage.setTheme(e && e.detail ? e.detail.theme : document.documentElement.getAttribute('data-theme'));
  window.addEventListener('yz3:themechange', onTheme);

  let destroyed = false;
  const result = await stage.setEntry(entry);
  if (!destroyed) loading.remove();

  const handle = {
    entry,
    state: () => stage.state(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      window.removeEventListener('yz3:themechange', onTheme);
      stage.destroy();
      if (window.__item3dEmbed === handle) window.__item3dEmbed = null;
    },
  };
  window.__item3dEmbed = handle;
  if (result && result.meshes === 0 && !result.stale) throw new Error('empty model for ' + itemId);
  return handle;
}
