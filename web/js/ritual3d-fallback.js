/**
 * G2 3D 仪式台 — SVG 降级层图与完整 DOM 清单
 *
 * 契约（docs/验收/artifacts/g2/g2_contract.md §4）：
 *   export function renderRitualFallback(container, scene, recipe, typeDef, data, options = {})
 *   - container 通常是 renderer 建好的 #ritual-3d-fallback；直接把它作为 root 填充并返回。
 *   - 若传入的是别的宿主，则在该宿主内创建 #ritual-3d-fallback.r3d-fallback 并返回它。
 *   - 返回 root 元素，不联网；全部文字均可选中复制。
 *
 * 本文件只依赖原生 DOM（createElement / createElementNS / textContent），
 * 不使用 innerHTML 拼接任何数据，也不依赖 web/ritual3d.css。
 * 所有样式都用 r3d-fb- 前缀，并通过本文件内的 <style> 注入到自己的 root 内。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const TITLE = '3D 不可用 · 层图与文字清单';
const REASON = '当前环境无法显示 3D，以下为同数据的可读摆位图与完整清单';
const ILLUSTRATIVE_TEXT = '示意位（推荐摆法，游戏规则不要求）';
const OWN_ATTR = 'data-r3d-fb-own';

const FACING_LABELS = {
  any: '朝向不限',
  north: '朝北（-Z）',
  east: '朝东（+X）',
  south: '朝南（+Z）',
  west: '朝西（-X）',
  up: '朝上（+Y）',
  down: '朝下（-Y）',
  unknown: '未考证',
};

const CONSTRAINT_LABELS = {
  fixed: '固定',
  free: '自由',
  suggested: '推荐示意',
  unknown: '未考证',
};

const PLACEMENT_CLASS_LABELS = {
  fixed: '固定摆位',
  free: '自由摆放',
  'environment-only': '仅环境条件',
  none: '无空间要求',
  unknown: '未考证',
};

const ORIENTATION_NAMES = {
  east: '东',
  north: '北',
  west: '西',
  south: '南',
  up: '上',
  down: '下',
};

// scene.slots[].display：物品实际“放在什么上面”。层图里物品编号圆标叠画在
// 对应结构格的上方；同格 structure 只画一次作底，不重复画第二个方块。
const DISPLAY_LABELS = {
  pedestal: '基座/柱顶',
  altar: '祭坛/核心方块',
  provider: '供体方块',
  floating: '悬浮位',
  hand: '手持（非放置）',
  other: '其他位置',
};
function displayLabelOf(display) {
  if (display == null || display === '') return '';
  const key = String(display).trim().toLowerCase();
  return DISPLAY_LABELS[key] || String(display);
}

const STYLE_TEXT = `
.r3d-fallback {
  --r3d-fb-bg: #0c1322;
  --r3d-fb-panel: #101a2d;
  --r3d-fb-panel-2: #0a111e;
  --r3d-fb-ink: #e7ecf6;
  --r3d-fb-muted: #9aa7bd;
  --r3d-fb-line: rgba(147, 166, 207, .22);
  --r3d-fb-line-strong: rgba(147, 166, 207, .42);
  --r3d-fb-gold: #e8c47f;
  --r3d-fb-blue: #8ebcff;
  --r3d-fb-orange: #ffb65c;
  --r3d-fb-orange-bg: rgba(255, 182, 92, .12);
  --r3d-fb-orange-line: rgba(255, 182, 92, .55);
  --r3d-fb-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
  margin: 0;
  padding: 18px;
  border: 1px solid var(--r3d-fb-line);
  border-radius: 14px;
  background: var(--r3d-fb-bg);
  color: var(--r3d-fb-ink);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  text-align: left;
}
.r3d-fallback *, .r3d-fallback *::before, .r3d-fallback *::after { box-sizing: border-box; }
.r3d-fallback h2, .r3d-fallback h3, .r3d-fallback h4, .r3d-fallback p, .r3d-fallback ul, .r3d-fallback ol, .r3d-fallback dl, .r3d-fallback dd, .r3d-fallback figure { margin: 0; }
.r3d-fallback ul, .r3d-fallback ol { padding: 0; list-style: none; }
.r3d-fallback code { font-family: var(--r3d-fb-mono); }
.r3d-fb-head { display: grid; gap: 6px; }
.r3d-fb-title { font-size: 19px; line-height: 1.35; letter-spacing: .01em; color: #f4e9cf; font-weight: 700; }
.r3d-fb-reason { color: var(--r3d-fb-muted); font-size: 13px; }
.r3d-fb-subject { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; margin-top: 2px; }
.r3d-fb-subject strong { font-size: 16px; color: #f2f5fb; }
.r3d-fb-recipe-id { color: #a9b8d2; font-size: 12px; word-break: break-all; }
.r3d-fb-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.r3d-fb-chip { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 5px; max-width: 100%; padding: 2px 8px; border: 1px solid var(--r3d-fb-line); border-radius: 7px; background: rgba(255, 255, 255, .025); font-size: 12px; color: var(--r3d-fb-muted); }
.r3d-fb-chip b { color: var(--r3d-fb-ink); font-weight: 600; }
.r3d-fb-chip-k { color: var(--r3d-fb-muted); font-size: 11px; }
.r3d-fb-grade-desc { margin-top: 8px; font-size: 12px; color: var(--r3d-fb-muted); }
.r3d-fb-warnings { margin-top: 10px; padding: 8px 12px; border: 1px solid rgba(126, 174, 255, .36); border-radius: 10px; background: rgba(126, 174, 255, .07); color: #cdd9ee; font-size: 12.5px; }
.r3d-fb-warnings ul { margin-top: 4px; display: grid; gap: 2px; padding-left: 16px; list-style: disc; }
.r3d-fb-banner { margin-top: 12px; padding: 10px 12px; border: 1px solid var(--r3d-fb-orange-line); border-radius: 10px; background: var(--r3d-fb-orange-bg); color: #ffe3bb; font-size: 13px; }
.r3d-fb-banner strong { color: #ffd296; }
.r3d-fb-banner p + p { margin-top: 4px; }
.r3d-fb-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 7px 16px; margin-top: 12px; padding: 10px 12px; border: 1px dashed var(--r3d-fb-line); border-radius: 10px; font-size: 12px; color: var(--r3d-fb-muted); }
.r3d-fb-legend-item { display: inline-flex; align-items: center; gap: 6px; }
.r3d-fb-legend b { color: var(--r3d-fb-ink); font-weight: 600; }
.r3d-fb-legend-dir { flex-basis: 100%; color: #c9d4e8; }
.r3d-fb-swatch { display: inline-flex; flex: none; width: 20px; height: 20px; align-items: center; justify-content: center; border-radius: 50%; font-size: 10px; font-weight: 700; line-height: 1; }
.r3d-fb-swatch.is-fixed { background: #1a2c48; color: #fff; border: 2px solid var(--r3d-fb-gold); }
.r3d-fb-swatch.is-illustrative { background: #3b2a12; color: #ffe3bb; border: 2px dashed var(--r3d-fb-orange); }
.r3d-fb-swatch.is-structure { border-radius: 3px; background: rgba(126, 174, 255, .34); border: 1px solid #9cc4ff; }
.r3d-fb-swatch.is-origin { border-radius: 3px; border: 1.5px dashed var(--r3d-fb-gold); background: rgba(232, 196, 127, .09); }
.r3d-fb-section { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--r3d-fb-line); min-width: 0; }
.r3d-fb-section-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; font-size: 15px; line-height: 1.4; color: #f0e6cf; font-weight: 700; }
.r3d-fb-section-sub { font-size: 12px; color: var(--r3d-fb-muted); font-weight: 400; }
.r3d-fb-note { margin-top: 8px; font-size: 12px; color: var(--r3d-fb-muted); }
.r3d-fb-steps-section { margin-top: 14px; padding-top: 12px; }
.r3d-fallback .r3d-fb-steps { display: grid; gap: 8px; margin-top: 9px; padding-left: 24px; list-style: decimal; color: #e9eef8; font-size: 13px; line-height: 1.55; }
.r3d-fallback .r3d-fb-steps > li { padding-left: 3px; }
.r3d-fallback .r3d-fb-steps > li::marker { color: var(--r3d-fb-gold); font-weight: 700; }
.r3d-fb-step-title { display: block; font-weight: 700; color: #f4ead4; }
.r3d-fb-step-desc { display: block; margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--r3d-fb-muted); }
.r3d-fb-orientation-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; color: var(--r3d-fb-muted); }
.r3d-fb-orientation-kicker { color: var(--r3d-fb-muted); }
.r3d-fb-orientation-chip { display: inline-block; padding: 1px 7px; border: 1px solid var(--r3d-fb-line); border-radius: 999px; font-size: 11.5px; color: #c9d4e8; background: rgba(255, 255, 255, .025); }
.r3d-fb-orientation-chip.is-current { border-color: var(--r3d-fb-gold); color: var(--r3d-fb-gold); background: rgba(232, 196, 127, .08); }
.r3d-fb-group { margin-top: 14px; min-width: 0; }
.r3d-fb-group + .r3d-fb-group { padding-top: 12px; border-top: 1px dashed var(--r3d-fb-line); }
.r3d-fb-group-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; font-size: 14.5px; line-height: 1.4; color: #edf1f9; font-weight: 700; }
.r3d-fb-group-meta { font-size: 12px; color: var(--r3d-fb-muted); font-weight: 400; }
.r3d-fb-current-tag { display: inline-block; padding: 1px 6px; border: 1px solid var(--r3d-fb-gold); border-radius: 999px; font-size: 11px; color: var(--r3d-fb-gold); font-weight: 500; }
.r3d-fb-figures { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 12px; align-items: start; margin-top: 10px; }
.r3d-fb-figure { min-width: 0; max-width: 100%; margin: 0; padding: 10px 12px 12px; border: 1px solid var(--r3d-fb-line); border-radius: 12px; background: var(--r3d-fb-panel); }
.r3d-fb-figcaption { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin-bottom: 8px; font-size: 13px; }
.r3d-fb-figcaption-title { font-weight: 700; color: #f2e8d2; }
.r3d-fb-figcaption-meta { color: var(--r3d-fb-muted); font-size: 12px; }
.r3d-fb-figcaption-sub { flex-basis: 100%; color: var(--r3d-fb-muted); font-size: 11.5px; }
.r3d-fb-figure-scroll { max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; border-radius: 8px; }
.r3d-fb-figure-scroll:focus-visible, .r3d-fb-table-wrap:focus-visible { outline: 2px solid var(--r3d-fb-gold); outline-offset: 2px; }
.r3d-fb-svg { display: block; width: 100%; height: auto; min-width: 420px; }
.r3d-fb-svg-empty { min-width: 300px; }
.r3d-fb-fig-note { margin-top: 6px; font-size: 11.5px; color: var(--r3d-fb-muted); }
.r3d-fb-struct-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 8px; font-size: 11.5px; color: var(--r3d-fb-muted); }
.r3d-fb-struct-legend-k { color: var(--r3d-fb-muted); }
.r3d-fb-struct-key { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 5px; }
.r3d-fb-struct-dot { flex: none; width: 10px; height: 10px; border-radius: 2px; background: rgba(126, 174, 255, .34); border: 1px solid #9cc4ff; }
.r3d-fb-struct-dot.is-optional { background: transparent; border-style: dashed; }
.r3d-fb-struct-dot.is-illustrative { background: rgba(255, 182, 92, .16); border-color: var(--r3d-fb-orange); border-style: dashed; }
.r3d-fb-struct-key code { font-size: 11px; color: #b9c8e3; }
.r3d-fb-struct-count { color: #c9d4e8; }
.r3d-fb-empty-diagram { margin-top: 10px; padding: 12px; border: 1px dashed var(--r3d-fb-line); border-radius: 12px; background: var(--r3d-fb-panel); max-width: 520px; }
.r3d-fb-empty-diagram .r3d-fb-svg { min-width: 260px; }

/* SVG internals — all selectors are scoped under .r3d-fb-svg */
.r3d-fb-svg .r3d-fb-structure.is-under-slot { fill: rgba(126, 174, 255, .10); stroke: rgba(156, 196, 255, .55); stroke-dasharray: 2 2; }
.r3d-fb-svg .r3d-fb-svg-bg { fill: #0a101d; stroke: rgba(147, 166, 207, .18); stroke-width: 1; }
.r3d-fb-svg .r3d-fb-grid-line { stroke: rgba(140, 164, 210, .17); stroke-width: 1; }
.r3d-fb-svg .r3d-fb-axis-line { stroke: rgba(232, 196, 127, .3); stroke-width: 1; stroke-dasharray: 2 4; }
.r3d-fb-svg .r3d-fb-origin-cell { fill: rgba(232, 196, 127, .08); stroke: var(--r3d-fb-gold); stroke-width: 1.4; stroke-dasharray: 4 2.5; }
.r3d-fb-svg .r3d-fb-structure { fill: rgba(126, 174, 255, .32); stroke: #9cc4ff; stroke-width: 1.2; }
.r3d-fb-svg .r3d-fb-structure.is-optional { fill: rgba(126, 174, 255, .08); stroke: rgba(156, 196, 255, .7); stroke-dasharray: 3 3; }
.r3d-fb-svg .r3d-fb-structure.is-illustrative { fill: rgba(255, 182, 92, .16); stroke: var(--r3d-fb-orange); stroke-dasharray: 3 2; }
.r3d-fb-svg .r3d-fb-structure-label { fill: #f4f8ff; font-weight: 600; text-anchor: middle; paint-order: stroke; stroke: rgba(7, 11, 20, .9); stroke-width: 2.2px; stroke-linejoin: round; pointer-events: none; }
.r3d-fb-svg .r3d-fb-axis-label { fill: #b9c5da; font-size: 10px; font-weight: 600; letter-spacing: .02em; }
.r3d-fb-svg .r3d-fb-slot-disc { fill: #172b49; stroke: var(--r3d-fb-gold); stroke-width: 2; }
.r3d-fb-svg .r3d-fb-slot-marker.is-illustrative .r3d-fb-slot-disc { fill: #3a2a12; stroke: var(--r3d-fb-orange); stroke-dasharray: 3 2; }
.r3d-fb-svg .r3d-fb-slot-no { fill: #fff; font-weight: 700; text-anchor: middle; pointer-events: none; }
.r3d-fb-svg .r3d-fb-slot-tag { font-weight: 700; text-anchor: middle; pointer-events: none; paint-order: stroke; stroke: rgba(7, 11, 20, .9); stroke-width: 2px; stroke-linejoin: round; }
.r3d-fb-svg .r3d-fb-slot-marker.is-fixed .r3d-fb-slot-tag { fill: #efd398; }
.r3d-fb-svg .r3d-fb-slot-marker.is-illustrative .r3d-fb-slot-tag { fill: var(--r3d-fb-orange); }
.r3d-fb-svg .r3d-fb-compass-line { stroke: rgba(160, 180, 220, .48); stroke-width: 1.2; }
.r3d-fb-svg .r3d-fb-compass-axis { stroke: rgba(232, 196, 127, .65); stroke-width: 1.4; }
.r3d-fb-svg .r3d-fb-compass-arrow { fill: rgba(232, 196, 127, .85); }
.r3d-fb-svg .r3d-fb-compass-label { fill: #cfdbef; font-size: 11px; font-weight: 600; text-anchor: middle; }
.r3d-fb-svg .r3d-fb-compass-hint { fill: #93a3bd; font-size: 11px; text-anchor: middle; }
.r3d-fb-svg .r3d-fb-compass-title { fill: #e8c47f; font-size: 12px; font-weight: 700; text-anchor: middle; }

/* Table */
.r3d-fb-table-wrap { margin-top: 10px; max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; border: 1px solid var(--r3d-fb-line); border-radius: 10px; background: var(--r3d-fb-panel-2); }
.r3d-fb-table { width: 100%; min-width: 1240px; border-collapse: collapse; font-size: 12.5px; line-height: 1.55; color: var(--r3d-fb-ink); }
.r3d-fb-table th, .r3d-fb-table td { padding: 8px 10px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--r3d-fb-line); }
.r3d-fb-table thead th { position: sticky; top: 0; z-index: 2; background: #18233b; color: #e9dfc7; font-size: 11.5px; font-weight: 700; white-space: nowrap; border-bottom: 1px solid var(--r3d-fb-line-strong); }
.r3d-fb-table tbody tr[data-slot-id]:hover { background: rgba(126, 174, 255, .06); }
.r3d-fb-table tbody tr:last-child td { border-bottom: 0; }
.r3d-fb-table .r3d-fb-col-no { width: 42px; text-align: right; font-variant-numeric: tabular-nums; }
.r3d-fb-table td.r3d-fb-col-no { color: var(--r3d-fb-gold); font-weight: 700; font-size: 13px; }
.r3d-fb-table .r3d-fb-col-slotid { white-space: nowrap; }
.r3d-fb-table .r3d-fb-col-count { white-space: nowrap; font-variant-numeric: tabular-nums; }
.r3d-fb-table .r3d-fb-col-layer, .r3d-fb-table .r3d-fb-col-facing, .r3d-fb-table .r3d-fb-col-constraint { white-space: nowrap; }
.r3d-fb-table .r3d-fb-col-evidence { min-width: 96px; }
.r3d-fb-table td.r3d-fb-col-role { min-width: 108px; color: #eaf0fa; }
.r3d-fb-table td.r3d-fb-col-note { min-width: 190px; color: #cfd7e6; }
.r3d-fb-table td.r3d-fb-col-candidates { min-width: 180px; }
.r3d-fb-slot-code { font-size: 11.5px; color: #d7e2f7; }
.r3d-fb-orient-badge { display: inline-block; margin-right: 4px; padding: 0 4px; border: 1px solid rgba(126, 174, 255, .3); border-radius: 4px; font-size: 10.5px; line-height: 1.5; color: #bcd5ff; white-space: nowrap; vertical-align: 1px; }
.r3d-fb-poscell { min-width: 156px; }
.r3d-fb-posline { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
.r3d-fb-posline code { font-size: 12px; font-weight: 600; color: #f0e4c9; white-space: nowrap; }
.r3d-fb-posline.is-illustrative code { color: #ffcf94; }
.r3d-fb-posline.is-illustrative .r3d-fb-pos-tag { display: inline-block; padding: 1px 6px; border: 1px solid var(--r3d-fb-orange-line); border-radius: 5px; background: rgba(255, 182, 92, .14); color: #ffd090; font-size: 11px; font-weight: 700; line-height: 1.45; }
.r3d-fb-fixed-tag { display: inline-block; padding: 1px 6px; border: 1px solid rgba(232, 196, 127, .45); border-radius: 5px; background: rgba(232, 196, 127, .1); color: #f4dca6; font-size: 11px; font-weight: 700; line-height: 1.45; }
.r3d-fb-pos-any { color: #e7ecf6; font-weight: 600; }
.r3d-fb-pos-hint { display: block; margin-top: 2px; font-size: 11px; color: var(--r3d-fb-muted); }
.r3d-fb-badges { display: flex; flex-wrap: wrap; gap: 4px; }
.r3d-fb-badge { display: inline-block; padding: 1px 7px; border: 1px solid transparent; border-radius: 999px; font-size: 11px; font-weight: 700; line-height: 1.5; white-space: nowrap; }
.r3d-fb-badge.is-fixed { color: #f4dca6; background: rgba(232, 196, 127, .13); border-color: rgba(232, 196, 127, .45); }
.r3d-fb-badge.is-free { color: #bcd5ff; background: rgba(126, 174, 255, .12); border-color: rgba(126, 174, 255, .4); }
.r3d-fb-badge.is-illustrative { color: #ffd090; background: rgba(255, 182, 92, .15); border-color: rgba(255, 182, 92, .55); }
.r3d-fb-badge.is-unknown { color: #c2c9d8; background: rgba(160, 170, 190, .08); border-color: rgba(160, 170, 190, .32); border-style: dashed; }
.r3d-fb-badge.is-grade { color: #f4dca6; background: rgba(232, 196, 127, .1); border-color: rgba(232, 196, 127, .35); }
.r3d-fb-cands { display: flex; flex-direction: column; gap: 4px; }
.r3d-fb-cand { display: block; overflow-wrap: anywhere; }
.r3d-fb-cand-name { color: var(--r3d-fb-ink); font-weight: 600; }
.r3d-fb-cand-id { font-size: 11.5px; color: #a9c1e6; overflow-wrap: anywhere; }
.r3d-fb-cand-tag { display: inline-block; padding: 0 4px; border-radius: 4px; background: rgba(255, 182, 92, .1); color: #ffd28a; font-size: 11.5px; overflow-wrap: anywhere; }
.r3d-fb-tag-members { display: block; margin-top: 1px; font-size: 11px; color: var(--r3d-fb-muted); }
.r3d-fb-ev-refs { display: flex; flex-wrap: wrap; gap: 3px; }
.r3d-fb-ev-ref { display: inline-block; padding: 0 4px; border: 1px solid var(--r3d-fb-line); border-radius: 4px; background: rgba(126, 174, 255, .08); color: #b9c8e3; font-family: var(--r3d-fb-mono); font-size: 11px; line-height: 1.6; white-space: nowrap; }
.r3d-fb-muted { color: var(--r3d-fb-muted); }
.r3d-fb-table-group th { padding: 7px 10px; background: #131d33; border-top: 1px solid var(--r3d-fb-line-strong); border-bottom: 1px solid var(--r3d-fb-line); color: #f0e2c2; font-size: 12px; font-weight: 700; text-align: left; }
.r3d-fb-table-group .r3d-fb-group-meta { margin-left: 8px; }
.r3d-fb-empty-row td { padding: 18px 12px; text-align: center; color: var(--r3d-fb-muted); }
.r3d-fb-evidence { margin-top: 12px; border: 1px solid var(--r3d-fb-line); border-radius: 10px; background: var(--r3d-fb-panel-2); }
.r3d-fb-evidence > summary { padding: 9px 12px; cursor: pointer; font-size: 12.5px; font-weight: 600; color: #e7dcc4; }
.r3d-fb-evidence-list { display: grid; gap: 8px; padding: 0 12px 12px; }
.r3d-fb-evidence-item { padding-top: 8px; border-top: 1px dashed var(--r3d-fb-line); font-size: 12px; color: var(--r3d-fb-muted); }
.r3d-fb-evidence-item b { color: var(--r3d-fb-ink); }
.r3d-fb-evidence-item p { margin-top: 3px; }
.r3d-fb-evidence-item code { font-size: 11px; color: #b9c8e3; overflow-wrap: anywhere; }
.r3d-fb-evidence-grade { display: inline-block; margin-left: 6px; }
.r3d-fb-footnote { margin-top: 10px; font-size: 12px; color: var(--r3d-fb-muted); }
.r3d-fb-footnote strong { color: #d5ddeb; }
.r3d-fb-foot { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--r3d-fb-line); font-size: 11.5px; color: var(--r3d-fb-muted); }
.r3d-fb-foot strong { color: #cbd5e6; font-weight: 600; }
.r3d-fb-sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

@media (max-width: 640px) {
  .r3d-fallback { padding: 12px; border-radius: 10px; }
  .r3d-fb-title { font-size: 17px; }
  .r3d-fb-svg { min-width: 380px; }
  .r3d-fb-table { font-size: 12px; }
}
`;

/* ------------------------------------------------------------------ */
/* Small DOM helpers (no innerHTML)                                    */
/* ------------------------------------------------------------------ */

function appendChildren(doc, parent, kids) {
  for (const kid of kids) {
    if (kid == null || kid === false || kid === true) continue;
    if (Array.isArray(kid)) {
      appendChildren(doc, parent, kid);
      continue;
    }
    if (typeof kid === 'object' && typeof kid.nodeType === 'number') {
      parent.appendChild(kid);
    } else {
      parent.appendChild(doc.createTextNode(String(kid)));
    }
  }
}

function setAttrs(node, attrs) {
  if (!attrs) return;
  for (const key of Object.keys(attrs)) {
    const val = attrs[key];
    if (val == null || val === false) continue;
    if (key === 'text') {
      node.textContent = String(val);
    } else if (key === 'dataset') {
      for (const dk of Object.keys(val)) {
        if (val[dk] == null) continue;
        node.setAttribute('data-' + dk.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), String(val[dk]));
      }
    } else if (val === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(val));
    }
  }
}

function h(doc, tag, attrs, ...kids) {
  const node = doc.createElement(tag);
  setAttrs(node, attrs);
  appendChildren(doc, node, kids);
  return node;
}

function svgEl(doc, tag, attrs, ...kids) {
  const node = doc.createElementNS(SVG_NS, tag);
  setAttrs(node, attrs);
  appendChildren(doc, node, kids);
  return node;
}

/* ------------------------------------------------------------------ */
/* Generic value helpers                                               */
/* ------------------------------------------------------------------ */

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

function isRecord(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string' && value.trim() !== '') return Number.isFinite(Number(value));
  return false;
}

/** 返回 [x,y,z] 或 null。null / 空串 / 布尔 / NaN 一律不当坐标。 */
function normPos(pos) {
  if (!Array.isArray(pos) || pos.length < 3) return null;
  if (!finiteNumber(pos[0]) || !finiteNumber(pos[1]) || !finiteNumber(pos[2])) return null;
  return [Number(pos[0]), Number(pos[1]), Number(pos[2])];
}

function posText(pos) {
  return '[' + pos.join(',') + ']';
}

/** 方块层号：scene 的 pos 若带渲染用的 +0.5 世界偏移，向下取整回方块层。 */
function blockLayerY(y) {
  const n = Number(y);
  if (!Number.isFinite(n)) return 0;
  return Number.isInteger(n) ? n : Math.floor(n + 1e-9);
}

function orientationName(value) {
  const key = String(value == null ? '' : value);
  const zh = ORIENTATION_NAMES[key.toLowerCase()];
  if (zh) return zh === key ? zh : zh + '（' + key + '）';
  return key;
}

function orientationShort(value) {
  const key = String(value == null ? '' : value);
  return ORIENTATION_NAMES[key.toLowerCase()] || key;
}

function orientationOptionValue(opt) {
  if (opt == null) return '';
  if (typeof opt === 'string' || typeof opt === 'number') return String(opt);
  if (typeof opt === 'object') {
    const v = opt.value != null ? opt.value : (opt.id != null ? opt.id : (opt.key != null ? opt.key : (opt.orientation != null ? opt.orientation : opt.name)));
    return v == null ? '' : String(v);
  }
  return '';
}

function orientationOptionLabel(opt) {
  const value = orientationOptionValue(opt);
  if (opt && typeof opt === 'object') {
    const rawLabel = opt.label != null ? opt.label : (opt.name != null ? opt.name : opt.title);
    if (rawLabel != null && String(rawLabel).trim() !== '') {
      const label = String(rawLabel);
      return label.includes(value) || !value ? label : label + '（' + value + '）';
    }
  }
  return orientationName(value);
}

function normalizeConstraint(raw, placementClass) {
  const c = String(raw == null ? '' : raw).toLowerCase();
  if (c === 'fixed' || c === 'free' || c === 'suggested' || c === 'unknown') return c;
  if (placementClass === 'fixed') return 'fixed';
  if (placementClass === 'free') return 'free';
  return 'unknown';
}

function facingLabel(facing) {
  const key = String(facing == null ? '' : facing).toLowerCase();
  if (!key) return '未考证';
  return FACING_LABELS[key] || String(facing);
}

function cleanLabel(value) {
  let s = String(value == null ? '' : value).trim();
  if (!s) return '';
  // 只去掉末尾的括号注释，如「主祭坛（goety:dark_altar）」→「主祭坛」
  const stripped = s.replace(/\s*[（(][^（）()]{0,80}[）)]\s*$/, '').trim();
  return stripped || s;
}

function shortBlockAbbrev(block) {
  const raw = String(block == null ? '' : block).trim();
  if (!raw) return '';
  const tail = raw.split(':').pop() || raw;
  const parts = tail.split(/[_\-\s]+/).filter(Boolean);
  if (parts.length > 1) return parts.map((p) => p.charAt(0).toUpperCase()).join('').slice(0, 4);
  return tail.slice(0, 3).toUpperCase();
}

function totalUnits(text) {
  let units = 0;
  for (const ch of String(text == null ? '' : text)) {
    units += /[\u0000-\u00ff]/.test(ch) ? 0.56 : 1;
  }
  return units;
}

function fitText(text, maxUnits) {
  const s = String(text == null ? '' : text);
  if (totalUnits(s) <= maxUnits) return s;
  const chars = Array.from(s);
  let out = '';
  let used = 0;
  for (const ch of chars) {
    const w = /[\u0000-\u00ff]/.test(ch) ? 0.56 : 1;
    if (used + w > maxUnits - 0.8) break;
    out += ch;
    used += w;
  }
  if (!out) out = chars[0] || '';
  return out.replace(/\s+$/, '') + '…';
}

/* ------------------------------------------------------------------ */
/* Optional item-name / tag lookups (from data or options)             */
/* ------------------------------------------------------------------ */

function entryName(entry) {
  if (entry == null) return '';
  if (typeof entry === 'string') return entry.trim();
  if (Array.isArray(entry)) {
    if (entry.length >= 2 && typeof entry[1] === 'string' && entry[1].trim()) return entry[1].trim();
    if (typeof entry[0] === 'string' && entry.length === 1) return entry[0].trim();
    return '';
  }
  if (typeof entry === 'object') {
    const n = entry.name != null ? entry.name : (entry.label != null ? entry.label : (entry.title != null ? entry.title : (entry.zh != null ? entry.zh : entry.displayName)));
    if (typeof n === 'string' && n.trim()) return n.trim();
  }
  return '';
}

function lookupStore(store, id) {
  if (store == null) return undefined;
  try {
    if (store instanceof Map || typeof store.get === 'function') {
      const v = store.get(id);
      if (v !== undefined) return v;
    }
  } catch (e) { /* ignore */ }
  if (typeof store === 'object') {
    try {
      if (Object.prototype.hasOwnProperty.call(store, id)) return store[id];
    } catch (e) { /* ignore */ }
  }
  return undefined;
}

function storeFromItems(items) {
  if (items == null) return null;
  if (items instanceof Map) return items;
  if (Array.isArray(items)) {
    const map = new Map();
    for (const row of items) {
      if (Array.isArray(row) && row.length >= 2) map.set(String(row[0]), { name: String(row[1] == null ? '' : row[1]) });
      else if (isRecord(row) && row.id != null) map.set(String(row.id), row);
    }
    return map.size ? map : null;
  }
  if (typeof items === 'object') return items;
  return null;
}

function buildNameResolver(data, options) {
  const stores = [];
  const fns = [];
  const dt = isRecord(data) ? data : {};
  const opts = isRecord(options) ? options : {};

  for (const key of ['lookupItemName', 'nameOf', 'getName', 'resolveName']) {
    if (typeof opts[key] === 'function') fns.push(opts[key]);
  }
  for (const key of ['nameOf', 'getName', 'resolveName', 'itemName']) {
    if (typeof dt[key] === 'function') fns.push(dt[key]);
  }

  if (data instanceof Map) stores.push(data);
  for (const key of ['itemNames', 'names', 'candidateNames', 'nameById', 'itemNameById', 'byId', 'entries', 'itemIndex']) {
    if (dt[key] != null) stores.push(dt[key]);
  }
  const itemStore = storeFromItems(dt.items);
  if (itemStore) stores.push(itemStore);
  for (const holder of [dt.index, dt.indexData]) {
    if (isRecord(holder)) {
      for (const key of ['byId', 'itemNames', 'names']) if (holder[key] != null) stores.push(holder[key]);
      if (isRecord(holder.data)) {
        for (const key of ['byId', 'itemNames', 'names']) if (holder.data[key] != null) stores.push(holder.data[key]);
        const s = storeFromItems(holder.data.items);
        if (s) stores.push(s);
      }
    }
  }

  const cache = new Map();
  return function nameOf(id) {
    const key = String(id == null ? '' : id);
    if (!key || key.charAt(0) === '#') return '';
    if (cache.has(key)) return cache.get(key);
    let out = '';
    for (const fn of fns) {
      try {
        const v = fn(key);
        const name = typeof v === 'string' ? v.trim() : entryName(v);
        if (name && name !== key) { out = name; break; }
      } catch (e) { /* ignore */ }
    }
    if (!out) {
      for (const store of stores) {
        try {
          const name = entryName(lookupStore(store, key));
          if (name && name !== key) { out = name; break; }
        } catch (e) { /* ignore */ }
      }
    }
    cache.set(key, out);
    return out;
  };
}

function buildTagNameResolver(options) {
  const opts = isRecord(options) ? options : {};
  const fns = [];
  if (typeof opts.lookupTagName === 'function') fns.push(opts.lookupTagName);
  if (typeof opts.tagName === 'function') fns.push(opts.tagName);
  return function tagNameOf(tag) {
    for (const fn of fns) {
      try {
        const v = fn(tag);
        if (typeof v === 'string' && v.trim()) return v.trim();
      } catch (e) { /* ignore */ }
    }
    return '';
  };
}

function localCandidateName(slot, id) {
  if (!slot || typeof slot !== 'object') return '';
  const cn = slot.candidateNames;
  if (cn == null) return '';
  let v;
  try {
    if (cn instanceof Map || typeof cn.get === 'function') v = cn.get(id);
    else if (typeof cn === 'object') v = cn[id];
  } catch (e) { v = undefined; }
  if (typeof v === 'string' && v.trim()) return v.trim();
  return entryName(v);
}

function tagMembersFor(tag, entry, recipe, data) {
  const stores = [];
  if (entry && entry.slot) stores.push(entry.slot.tagMembers);
  if (entry && entry.raw) stores.push(entry.raw.tagMembers);
  if (recipe) stores.push(recipe.tagMembers);
  if (isRecord(data)) {
    stores.push(data.tagMembers, data.tagMembersByTag, data.tagIndex);
    if (data.tags) {
      stores.push(data.tags);
      if (isRecord(data.tags) && data.tags.tags) stores.push(data.tags.tags);
    }
  }
  const bare = tag.replace(/^#+/, '');
  const keys = [tag, bare, '#' + bare];
  for (const store of stores) {
    if (store == null) continue;
    for (const key of keys) {
      const v = lookupStore(store, key);
      if (Array.isArray(v)) return v;
      if (v && typeof v === 'object') {
        if (Array.isArray(v.items)) return v.items;
        if (Array.isArray(v.members)) return v.members;
      }
    }
  }
  return [];
}

function memberText(member, nameOf) {
  if (typeof member === 'string') {
    const nm = nameOf(member);
    return nm ? nm + '（' + member + '）' : member;
  }
  if (isRecord(member)) {
    const id = member.id != null ? String(member.id) : (member.item != null ? String(member.item) : '');
    let nm = member.name != null ? String(member.name) : '';
    if (!nm && id) nm = nameOf(id);
    if (nm && id) return nm + '（' + id + '）';
    return nm || id || '';
  }
  return String(member == null ? '' : member);
}

/* ------------------------------------------------------------------ */
/* Grid layout                                                         */
/* ------------------------------------------------------------------ */

function sceneBounds(scene) {
  const b = scene && scene.bounds;
  if (!b || typeof b !== 'object') return null;
  if (Array.isArray(b.min) && Array.isArray(b.max)) {
    if (b.min.length >= 3 && b.max.length >= 3) {
      const vals = [Number(b.min[0]), Number(b.min[2]), Number(b.max[0]), Number(b.max[2])];
      if (vals.every(Number.isFinite)) return { minX: vals[0], maxX: vals[2], minZ: vals[1], maxZ: vals[3] };
    }
    if (b.min.length >= 2 && b.max.length >= 2) {
      const vals = [Number(b.min[0]), Number(b.min[1]), Number(b.max[0]), Number(b.max[1])];
      if (vals.every(Number.isFinite)) return { minX: vals[0], maxX: vals[2], minZ: vals[1], maxZ: vals[3] };
    }
  }
  if (finiteNumber(b.minX) && finiteNumber(b.maxX) && finiteNumber(b.minZ) && finiteNumber(b.maxZ)) {
    return { minX: Number(b.minX), maxX: Number(b.maxX), minZ: Number(b.minZ), maxZ: Number(b.maxZ) };
  }
  return null;
}

/**
 * 计算俯视网格的方块范围 + 像素布局。
 * entries 用 plotPos=[x, layerY, z]（fixed 用 coord，示意位用 pos 的方块格）。
 */
function computeGridLayout(scene, entries, structs) {
  const xs = [0];
  const zs = [0];
  for (const e of entries) {
    if (e.plotPos) { xs.push(e.plotPos[0]); zs.push(e.plotPos[2]); }
  }
  for (const s of structs) {
    xs.push(s.pos[0]);
    zs.push(s.pos[2]);
  }
  let minX = Math.min.apply(null, xs);
  let maxX = Math.max.apply(null, xs);
  let minZ = Math.min.apply(null, zs);
  let maxZ = Math.max.apply(null, zs);

  const explicit = sceneBounds(scene);
  let hasExplicit = false;
  if (explicit) {
    hasExplicit = true;
    minX = Math.min(minX, Math.floor(Math.min(explicit.minX, explicit.maxX)));
    maxX = Math.max(maxX, Math.ceil(Math.max(explicit.minX, explicit.maxX)));
    minZ = Math.min(minZ, Math.floor(Math.min(explicit.minZ, explicit.maxZ)));
    maxZ = Math.max(maxZ, Math.ceil(Math.max(explicit.minZ, explicit.maxZ)));
  } else {
    // 无显式 bounds 时给一格呼吸边距；只有原点时给 5×5。
    if (minX === 0 && maxX === 0) { minX = -2; maxX = 2; } else { minX -= 1; maxX += 1; }
    if (minZ === 0 && maxZ === 0) { minZ = -2; maxZ = 2; } else { minZ -= 1; maxZ += 1; }
  }
  if (!hasExplicit && minX === -2 && maxX === 2 && minZ === -2 && maxZ === 2) {
    // already padded for a single origin
  }
  const cols = maxX - minX + 1;
  const rows = maxZ - minZ + 1;
  const span = Math.max(cols, rows);
  let cell;
  if (span <= 9) cell = 36;
  else if (span <= 13) cell = 32;
  else if (span <= 18) cell = 28;
  else if (span <= 24) cell = 24;
  else if (span <= 32) cell = 19;
  else if (span <= 48) cell = 14;
  else cell = 9;

  const pads = { top: 24, right: 56, bottom: 24, left: 44 };
  const gridW = cols * cell;
  const gridH = rows * cell;
  return {
    minX, maxX, minZ, maxZ, cols, rows, cell,
    x0: pads.left, y0: pads.top, gridW, gridH,
    W: pads.left + gridW + pads.right,
    H: pads.top + gridH + pads.bottom,
    pads,
  };
}

/* ------------------------------------------------------------------ */
/* SVG builders                                                        */
/* ------------------------------------------------------------------ */

function structureLabelText(st) {
  const label = cleanLabel(st.label);
  if (label) return label;
  return shortBlockAbbrev(st.block) || '结构';
}

function buildMarkerSvg(doc, opts) {
  const { layout, y, layerSlots, layerStructs, groupLabel } = opts;
  const { minX, maxX, minZ, maxZ, cell, x0, y0, gridW, gridH, W, H } = layout;
  const aria = (groupLabel ? groupLabel + ' · ' : '') + '第 ' + y + ' 层俯视图：' +
    layerSlots.length + ' 个槽位，' + layerStructs.length + ' 个结构。方向：+X 东，-Z 北。';
  const svg = svgEl(doc, 'svg', {
    class: 'r3d-fb-svg',
    viewBox: '0 0 ' + W + ' ' + H,
    role: 'img',
    'aria-label': aria,
    preserveAspectRatio: 'xMidYMid meet',
  });
  svg.appendChild(svgEl(doc, 'title', null, aria));
  svg.appendChild(svgEl(doc, 'rect', {
    class: 'r3d-fb-svg-bg', x: '0.5', y: '0.5', width: String(W - 1), height: String(H - 1), rx: '10',
  }));

  // 网格线
  for (let i = 0; i <= layout.cols; i++) {
    const x = x0 + i * cell;
    svg.appendChild(svgEl(doc, 'line', { class: 'r3d-fb-grid-line', x1: x, y1: y0, x2: x, y2: y0 + gridH }));
  }
  for (let j = 0; j <= layout.rows; j++) {
    const yy = y0 + j * cell;
    svg.appendChild(svgEl(doc, 'line', { class: 'r3d-fb-grid-line', x1: x0, y1: yy, x2: x0 + gridW, y2: yy }));
  }

  // 坐标 0 轴（金色虚线十字）
  const zeroIn = 0 >= minX && 0 <= maxX && 0 >= minZ && 0 <= maxZ;
  const zeroCx = x0 + (0 - minX + 0.5) * cell;
  const zeroCy = y0 + (0 - minZ + 0.5) * cell;
  if (zeroIn) {
    svg.appendChild(svgEl(doc, 'line', { class: 'r3d-fb-axis-line', x1: x0, y1: zeroCy, x2: x0 + gridW, y2: zeroCy }));
    svg.appendChild(svgEl(doc, 'line', { class: 'r3d-fb-axis-line', x1: zeroCx, y1: y0, x2: zeroCx, y2: y0 + gridH }));
    svg.appendChild(svgEl(doc, 'rect', {
      class: 'r3d-fb-origin-cell',
      x: (x0 + (0 - minX) * cell + 1.6).toFixed(2),
      y: (y0 + (0 - minZ) * cell + 1.6).toFixed(2),
      width: (cell - 3.2).toFixed(2),
      height: (cell - 3.2).toFixed(2),
      rx: '3',
    }, svgEl(doc, 'title', null, '原点 [0,0,0]（主祭坛/核心方块格）')));
  }

  // 结构方块（矩形）。同格有槽位时：结构只画一次作底（虚线细框），
  // 物品由编号圆标叠画在其上方；不再为槽位画第二个方块，也不重复画结构。
  const slotNosByCell = new Map();
  for (const e of layerSlots) {
    const key = e.plotPos[0] + '|' + e.plotPos[2];
    if (!slotNosByCell.has(key)) slotNosByCell.set(key, []);
    slotNosByCell.get(key).push(e.no);
  }
  const structCells = new Set(layerStructs.map((s) => s.pos[0] + '|' + s.pos[2]));
  const structureFs = Math.max(5.6, Math.min(7.4, cell * 0.235));
  const inset = Math.max(1.6, cell * 0.09);
  for (const s of layerStructs) {
    const cx = x0 + (s.pos[0] - minX + 0.5) * cell;
    const cy = y0 + (s.pos[2] - minZ + 0.5) * cell;
    const w = cell - inset * 2;
    const cellKey = s.pos[0] + '|' + s.pos[2];
    const underSlotNos = slotNosByCell.get(cellKey) || [];
    const isUnderSlot = underSlotNos.length > 0;
    const rect = svgEl(doc, 'rect', {
      class: 'r3d-fb-structure' + (s.st.required === false ? ' is-optional' : '') + (s.illustrative ? ' is-illustrative' : '') + (isUnderSlot ? ' is-under-slot' : ''),
      x: (cx - w / 2).toFixed(2),
      y: (cy - w / 2).toFixed(2),
      width: w.toFixed(2),
      height: w.toFixed(2),
      rx: Math.min(5, w * 0.18).toFixed(2),
    });
    const fullLabel = cleanLabel(s.st.label) || String(s.st.block || '结构');
    const titleBits = [fullLabel, String(s.st.block || ''), s.st.required === false ? '可选（非必需）' : '必需', s.illustrative ? '位置示意（推荐摆法，游戏规则不要求）' : '', posText([s.pos[0], s.layer, s.pos[2]]), isUnderSlot ? '上方叠放槽位 ' + underSlotNos.join('、') + ' 的物品（同格结构只画一次）' : ''];
    rect.appendChild(svgEl(doc, 'title', null, titleBits.filter(Boolean).join(' · ')));
    svg.appendChild(rect);

    // 被编号圆标覆盖的格子不再在格内压字（名称仍见下方结构图例与 title）。
    let label = isUnderSlot ? '' : structureLabelText(s.st);
    if (label) {
      const maxUnits = Math.max(1.4, (w - 1.2) / structureFs);
      label = fitText(label, maxUnits);
      svg.appendChild(svgEl(doc, 'text', {
        class: 'r3d-fb-structure-label',
        x: cx.toFixed(2),
        y: (cy + structureFs * 0.34).toFixed(2),
        'font-size': structureFs.toFixed(2),
      }, label));
    }
  }

  // 槽位编号。同一格有多个槽位时散开，避免互相遮盖。
  const counts = new Map();
  for (const e of layerSlots) {
    const key = e.plotPos[0] + '|' + e.plotPos[2];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const used = new Map();
  const sorted = layerSlots.slice().sort((a, b) => a.no - b.no);
  for (const e of sorted) {
    const key = e.plotPos[0] + '|' + e.plotPos[2];
    const n = counts.get(key) || 1;
    const j = used.get(key) || 0;
    used.set(key, j + 1);

    let cx = x0 + (e.plotPos[0] - minX + 0.5) * cell;
    let cy = y0 + (e.plotPos[2] - minZ + 0.5) * cell;
    let r = Math.min(cell * 0.34, 11);
    let numFs = Math.max(6.5, Math.min(11, cell * 0.36));
    let qualifier = n === 1 && cell >= 24;
    if (n > 1) {
      let dx = 0, dy = 0;
      if (n === 2) {
        dx = (j === 0 ? -1 : 1) * cell * 0.23;
      } else if (n === 3) {
        const ang = -Math.PI / 2 + (j * 2 * Math.PI) / 3;
        dx = Math.cos(ang) * cell * 0.24;
        dy = Math.sin(ang) * cell * 0.24;
      } else {
        const cols = Math.ceil(Math.sqrt(n));
        const rows = Math.ceil(n / cols);
        dx = (j % cols - (cols - 1) / 2) * cell * 0.44;
        dy = (Math.floor(j / cols) - (rows - 1) / 2) * cell * 0.44;
      }
      cx += dx; cy += dy;
      r = Math.min(cell * 0.18, 6);
      numFs = Math.max(6, Math.min(8, cell * 0.21));
      qualifier = false;
    }
    const kind = e.illustrative ? 'illustrative' : 'fixed';
    const disp = e.slot.display == null ? '' : String(e.slot.display);
    const dispText = displayLabelOf(disp);
    const onStructure = structCells.has(key);
    const g = svgEl(doc, 'g', {
      class: 'r3d-fb-slot-marker ' + (e.illustrative ? 'is-illustrative' : 'is-fixed') + (onStructure ? ' is-on-structure' : ''),
      'data-slot-no': String(e.no),
      'data-slot-id': String(e.slot.slotId == null ? '' : e.slot.slotId),
      'data-kind': kind,
      'data-display': disp,
    });
    const kindText = e.illustrative ? ILLUSTRATIVE_TEXT : '固定';
    g.appendChild(svgEl(doc, 'title', null,
      e.no + ' · ' + (e.slot.slotId == null ? '（无槽位号）' : e.slot.slotId) +
      (e.slot.role ? ' · ' + e.slot.role : '') + ' · ' + kindText + ' · ' + posText(e.tablePos || e.plotPos) +
      (dispText ? ' · 物品放在' + dispText + (onStructure ? '上方' : '') + '（display=' + disp + '）' : '')));
    g.appendChild(svgEl(doc, 'circle', {
      class: 'r3d-fb-slot-disc', cx: cx.toFixed(2), cy: cy.toFixed(2), r: r.toFixed(2),
    }));
    g.appendChild(svgEl(doc, 'text', {
      class: 'r3d-fb-slot-no', x: cx.toFixed(2), y: (cy + numFs * 0.36).toFixed(2),
      'font-size': numFs.toFixed(2),
    }, String(e.no)));
    if (qualifier) {
      const qFs = Math.max(5.4, Math.min(7, cell * 0.22));
      g.appendChild(svgEl(doc, 'text', {
        class: 'r3d-fb-slot-tag', x: cx.toFixed(2), y: (cy + r + qFs + 0.2).toFixed(2),
        'font-size': qFs.toFixed(2),
      }, e.illustrative ? '示意位' : '固定'));
    }
    svg.appendChild(g);
  }

  // 方向标注（+X 东 / -Z 北）
  const axisLabels = [
    { x: x0 + gridW / 2, y: 15, anchor: 'middle', text: '↑ -Z 北' },
    { x: x0 + gridW + 8, y: y0 + gridH / 2 + 3.5, anchor: 'start', text: '+X 东 →' },
    { x: x0 + gridW / 2, y: y0 + gridH + 18, anchor: 'middle', text: '↓ +Z 南' },
    { x: x0 - 8, y: y0 + gridH / 2 + 3.5, anchor: 'end', text: '← -X 西' },
  ];
  for (const a of axisLabels) {
    svg.appendChild(svgEl(doc, 'text', {
      class: 'r3d-fb-axis-label', x: a.x.toFixed(2), y: a.y.toFixed(2), 'text-anchor': a.anchor,
    }, a.text));
  }
  return svg;
}

function buildCompassSvg(doc, message) {
  const W = 440, H = 186;
  const cx = W / 2, cy = 78;
  const aria = '方向图例：+X 东，-Z 北。' + (message || '');
  const svg = svgEl(doc, 'svg', {
    class: 'r3d-fb-svg r3d-fb-svg-empty',
    viewBox: '0 0 ' + W + ' ' + H,
    role: 'img',
    'aria-label': aria,
    preserveAspectRatio: 'xMidYMid meet',
  });
  svg.appendChild(svgEl(doc, 'title', null, aria));
  svg.appendChild(svgEl(doc, 'rect', { class: 'r3d-fb-svg-bg', x: '0.5', y: '0.5', width: String(W - 1), height: String(H - 1), rx: '10' }));
  // 十字轴
  svg.appendChild(svgEl(doc, 'line', { class: 'r3d-fb-compass-axis', x1: cx - 92, y1: cy, x2: cx + 92, y2: cy }));
  svg.appendChild(svgEl(doc, 'line', { class: 'r3d-fb-compass-axis', x1: cx, y1: cy - 50, x2: cx, y2: cy + 50 }));
  // 箭头
  svg.appendChild(svgEl(doc, 'polygon', { class: 'r3d-fb-compass-arrow', points: (cx + 102) + ',' + cy + ' ' + (cx + 90) + ',' + (cy - 5) + ' ' + (cx + 90) + ',' + (cy + 5) }));
  svg.appendChild(svgEl(doc, 'polygon', { class: 'r3d-fb-compass-arrow', points: cx + ',' + (cy - 60) + ' ' + (cx - 5) + ',' + (cy - 48) + ' ' + (cx + 5) + ',' + (cy - 48) }));
  svg.appendChild(svgEl(doc, 'polygon', { class: 'r3d-fb-compass-arrow', points: cx + ',' + (cy + 60) + ' ' + (cx - 5) + ',' + (cy + 48) + ' ' + (cx + 5) + ',' + (cy + 48) }));
  svg.appendChild(svgEl(doc, 'polygon', { class: 'r3d-fb-compass-arrow', points: (cx - 102) + ',' + cy + ' ' + (cx - 90) + ',' + (cy - 5) + ' ' + (cx - 90) + ',' + (cy + 5) }));
  svg.appendChild(svgEl(doc, 'text', { class: 'r3d-fb-compass-label', x: cx, y: cy - 68 }, '↑ -Z 北'));
  svg.appendChild(svgEl(doc, 'text', { class: 'r3d-fb-compass-label', x: cx + 108, y: cy + 4, 'text-anchor': 'start' }, '+X 东 →'));
  svg.appendChild(svgEl(doc, 'text', { class: 'r3d-fb-compass-label', x: cx, y: cy + 80 }, '↓ +Z 南'));
  svg.appendChild(svgEl(doc, 'text', { class: 'r3d-fb-compass-label', x: cx - 108, y: cy + 4, 'text-anchor': 'end' }, '← -X 西'));
  svg.appendChild(svgEl(doc, 'text', { class: 'r3d-fb-compass-title', x: cx, y: cy + 24 }, '原点'));
  if (message) svg.appendChild(svgEl(doc, 'text', { class: 'r3d-fb-compass-hint', x: cx, y: H - 20 }, message));
  return svg;
}

/* ------------------------------------------------------------------ */
/* Main export                                                         */
/* ------------------------------------------------------------------ */

export function renderRitualFallback(container, scene, recipe, typeDef, data, options = {}) {
  let root = null;
  let doc = null;
  let appended = false;
  try {
    if (!container || typeof container.appendChild !== 'function') return null;
    doc = container.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc || typeof doc.createElement !== 'function') return null;

    const sc = isRecord(scene) ? scene : {};
    const dt = isRecord(data) ? data : {};
    let rc = isRecord(recipe) ? recipe : {};
    let td = isRecord(typeDef) ? typeDef : {};

    // 允许只传 data，自动补齐 recipe / typeDef（不覆盖已传入的对象）。
    if (!rc.id && !rc.slots && !rc.type && sc.recipeId && isRecord(dt.recipes) && isRecord(dt.recipes[sc.recipeId])) {
      rc = dt.recipes[sc.recipeId];
    }
    if (!td.placementClass && !td.name && isRecord(dt.types)) {
      const tid = rc.type || sc.typeId;
      if (tid && isRecord(dt.types[tid])) td = dt.types[tid];
    }

    const placementClass = String(td.placementClass == null ? '' : td.placementClass).toLowerCase();
    const rawSlots = asArray(rc.slots).filter(isRecord);
    const sceneSlots = asArray(sc.slots).filter(isRecord);
    const slots = sceneSlots.length ? sceneSlots : rawSlots;

    const rawBySlotId = new Map();
    for (const raw of rawSlots) {
      if (raw && raw.slotId != null) {
        const k = String(raw.slotId);
        if (!rawBySlotId.has(k)) rawBySlotId.set(k, raw);
      }
    }

    // 统一槽位条目：scene 字段优先，G1 原始字段补缺（tagMembers / orientation 等）。
    const entries = slots.map((slot, index) => {
      const slotId = slot.slotId == null ? '' : String(slot.slotId);
      const raw = rawBySlotId.get(slotId) || null;
      const merged = Object.assign({}, raw || {}, slot);
      if (merged.orientation == null || merged.orientation === '') {
        if (sc.orientation != null && sc.orientation !== '') merged.orientation = sc.orientation;
      }
      const constraint = normalizeConstraint(merged.constraint, placementClass);
      const display = String(merged.display == null ? '' : merged.display).toLowerCase();
      // unknown 槽位即使 builder 给了 illustrative 演示位，也不能当作任何形式的坐标：
      // 它只进表（位置列写「未考证（无固定坐标）」），不进层图、不带 layer。
      const explicitIllustrative = constraint !== 'unknown' && (merged.illustrative === true ||
        /示意|推荐|illustr|suggest|recommend|example|demo|virtual|guide/.test(display));

      const coordPos = normPos(merged.coord);
      const scenePos = normPos(merged.pos);

      let plotPos = null;      // 画进层图的方块格坐标 [x, layerY, z]
      let tablePos = null;     // 表里「位置」列展示的坐标
      let illustrative = false;

      if (constraint === 'fixed' && !explicitIllustrative) {
        // 固定槽：只用 G1 的 coord（与快照/验收一一对应）；没有 coord 就不画、不编造。
        if (coordPos) {
          plotPos = [coordPos[0], coordPos[1], coordPos[2]];
          tablePos = coordPos;
        }
      } else if (constraint === 'free' || constraint === 'suggested' || explicitIllustrative) {
        illustrative = true;
        if (scenePos) {
          const layerY = Number.isInteger(scenePos[1]) ? scenePos[1] : blockLayerY(scenePos[1]);
          plotPos = [scenePos[0], layerY, scenePos[2]];
          // 演示位展示 scene 的 pos 原值（不冒充 G1 固定 coord）。
          tablePos = scenePos;
        }
      }

      if (tablePos && !plotPos) {
        plotPos = [tablePos[0], Number.isInteger(tablePos[1]) ? tablePos[1] : blockLayerY(tablePos[1]), tablePos[2]];
      }

      let layerValue = null;
      if (plotPos) layerValue = plotPos[1];
      else if (constraint !== 'unknown' && finiteNumber(merged.layer)) layerValue = Number(merged.layer);
      else if (constraint === 'fixed' && coordPos) layerValue = coordPos[1];

      return {
        no: index + 1,
        slot: merged,
        raw,
        slotId,
        role: merged.role == null ? '' : String(merged.role),
        constraint,
        illustrative,
        plotPos,
        tablePos,
        layerValue,
        orientation: merged.orientation == null || merged.orientation === '' ? '' : String(merged.orientation),
        rawLabelNo: merged.labelNo,
      };
    });

    // 结构块：scene.structures（方块格坐标，x/z 保持；y 向下取整回层号）。
    // 同一格同一 block 只保留一条：避免 builder 按槽位重复列出基座时层图重复画结构。
    const structures = asArray(sc.structures).filter(isRecord);
    const structEntries = [];
    const structSeen = new Set();
    for (const st of structures) {
      let p = normPos(st.pos);
      if (!p) p = normPos(st.coord);
      if (!p) continue;
      const layer = blockLayerY(p[1]);
      const block = String(st.block == null ? '' : st.block);
      const seenKey = layer + '|' + p[0] + '|' + p[2] + '|' + block;
      if (structSeen.has(seenKey)) continue;
      structSeen.add(seenKey);
      structEntries.push({
        st,
        pos: [p[0], layer, p[2]],
        layer,
        block,
        required: st.required !== false,
        illustrative: st.illustrative === true,
      });
    }
    const structCellKeysAll = new Set(structEntries.map((s) => s.layer + '|' + s.pos[0] + '|' + s.pos[2]));
    const hasStacked = entries.some((e) => e.plotPos && structCellKeysAll.has(e.plotPos[1] + '|' + e.plotPos[0] + '|' + e.plotPos[2]));

    // labelNo：builder 给的是 1..N；完整且唯一时直接沿用（保证「槽号」稳定），
    // 缺失/重复时用 1..N 顺序号兜底。无论哪种，层图圆编号 === 表中序号。
    try {
      const labelNos = entries.map((e) => e.rawLabelNo);
      const valid = labelNos.every((n) => finiteNumber(n) && Number.isInteger(Number(n)) && Number(n) > 0) &&
        new Set(labelNos.map((n) => Number(n))).size === entries.length;
      if (valid) entries.forEach((e, i) => { e.no = Number(labelNos[i]); });
    } catch (e) { /* keep 1..N */ }

    // 可选朝向组
    let optionsList = asArray(sc.orientationOptions);
    if (!optionsList.length) {
      const seen = [];
      for (const e of entries) if (e.orientation && !seen.includes(e.orientation)) seen.push(e.orientation);
      if (seen.length > 1) optionsList = seen;
    }
    const optionValues = optionsList.map(orientationOptionValue).filter(Boolean);

    // 分组（TLM 多朝向：按朝向分别出层图，绝不混画）
    const groupMap = new Map();
    for (const e of entries) {
      const key = e.orientation || '__all__';
      let g = groupMap.get(key);
      if (!g) { g = { key, entries: [] }; groupMap.set(key, g); }
      g.entries.push(e);
    }
    let groups = Array.from(groupMap.values());
    if (optionValues.length) {
      groups.sort((a, b) => {
        const ai = optionValues.indexOf(a.key);
        const bi = optionValues.indexOf(b.key);
        return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
      });
    }
    const showGroupHeadings = groups.length > 1 || groups.some((g) => g.key !== '__all__');

    const layout = computeGridLayout(sc, entries, structEntries);
    const nameOf = buildNameResolver(dt, options);
    const tagNameOf = buildTagNameResolver(options);

    const hasIllustrativePlot = entries.some((e) => e.illustrative && e.plotPos);
    const hasFree = entries.some((e) => e.constraint === 'free');
    const hasSuggested = entries.some((e) => e.constraint === 'suggested');
    const hasUnknown = entries.some((e) => e.constraint === 'unknown');
    const hasLooseFree = entries.some((e) => e.constraint === 'free' && !e.plotPos);
    const unplotted = entries.filter((e) => !e.plotPos);

    /* ---------------- root element ---------------- */
    let isRootContainer = false;
    try {
      isRootContainer = container.id === 'ritual-3d-fallback';
    } catch (e) { isRootContainer = false; }
    if (isRootContainer) {
      root = container;
    } else {
      root = h(doc, 'div', { id: 'ritual-3d-fallback', class: 'r3d-fallback' });
      const old = typeof container.querySelector === 'function' ? container.querySelector('#ritual-3d-fallback') : null;
      if (old && old !== root && old.parentNode) old.parentNode.removeChild(old);
    }
    try {
      const cls = String(root.getAttribute('class') || '');
      if (!/(^|\s)r3d-fallback(\s|$)/.test(cls)) root.setAttribute('class', (cls ? cls + ' ' : '') + 'r3d-fallback');
      if (!root.getAttribute('role')) root.setAttribute('role', 'region');
      if (!root.getAttribute('aria-labelledby')) root.setAttribute('aria-labelledby', 'r3d-fb-title');
      if (!root.getAttribute('aria-describedby')) root.setAttribute('aria-describedby', 'r3d-fb-reason');
      if (!root.getAttribute('data-testid')) root.setAttribute('data-testid', 'ritual-3d-fallback');
    } catch (e) { /* ignore */ }

    // 清掉本模块上一次塞进去的节点（保留 renderer 放在容器里的其它节点）。
    if (isRootContainer) {
      const kids = root.children ? Array.from(root.children) : [];
      for (const ch of kids) {
        try {
          if (ch.getAttribute && ch.getAttribute(OWN_ATTR)) root.removeChild(ch);
        } catch (e) { /* ignore */ }
      }
    }

    /* ---------------- content ---------------- */
    const content = h(doc, 'div', { class: 'r3d-fb-inner', [OWN_ATTR]: 'content' });
    const styleNode = h(doc, 'style', { [OWN_ATTR]: 'style' }, STYLE_TEXT);
    content.appendChild(h(doc, 'style', { [OWN_ATTR]: 'style' }, STYLE_TEXT));

    /* ---- header ---- */
    const head = h(doc, 'header', { class: 'r3d-fb-head' });
    head.appendChild(h(doc, 'h2', { class: 'r3d-fb-title', id: 'r3d-fb-title' }, TITLE));
    head.appendChild(h(doc, 'p', { class: 'r3d-fb-reason', id: 'r3d-fb-reason' }, REASON));

    const subjectParts = [];
    if (rc.name != null && String(rc.name).trim() !== '') subjectParts.push(h(doc, 'strong', null, String(rc.name)));
    if (rc.id != null && String(rc.id) !== '') subjectParts.push(h(doc, 'code', { class: 'r3d-fb-recipe-id' }, String(rc.id)));
    if (subjectParts.length) head.appendChild(h(doc, 'p', { class: 'r3d-fb-subject' }, subjectParts));
    content.appendChild(head);

    // 元信息 chips
    const chips = [];
    const typeName = td.name != null ? String(td.name) : (rc.typeName != null ? String(rc.typeName) : (rc.type != null ? String(rc.type) : ''));
    if (typeName) chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '类型'), h(doc, 'b', null, typeName)));
    if (td.placementClass) {
      const pc = String(td.placementClass);
      chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '摆位类型'), h(doc, 'b', null, (PLACEMENT_CLASS_LABELS[pc] || pc) + ' · ' + pc)));
    }
    const typeGrade = td.evidenceGrade != null && td.evidenceGrade !== '' ? String(td.evidenceGrade) : '';
    const recipeGrade = rc.evidenceGrade != null && rc.evidenceGrade !== '' ? String(rc.evidenceGrade) : '';
    if (typeGrade && recipeGrade && typeGrade !== recipeGrade) {
      chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '类型证据等级'), h(doc, 'b', null, typeGrade)));
      chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '配方证据等级'), h(doc, 'b', null, recipeGrade)));
    } else if (typeGrade || recipeGrade) {
      chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '证据等级'), h(doc, 'b', null, typeGrade || recipeGrade)));
    }
    const lastVerified = rc.lastVerified != null && rc.lastVerified !== '' ? String(rc.lastVerified) : (dt.lastVerified != null || dt.verifiedAt != null ? String(dt.lastVerified != null ? dt.lastVerified : dt.verifiedAt) : '');
    if (lastVerified) chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '最后核验'), h(doc, 'b', null, lastVerified)));
    const applicableVersion = rc.applicableVersion != null && rc.applicableVersion !== '' ? String(rc.applicableVersion) : (dt.applicableVersion != null && dt.applicableVersion !== '' ? String(dt.applicableVersion) : (dt.edition != null ? String(dt.edition) : ''));
    if (applicableVersion) chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '适用版本'), h(doc, 'b', null, applicableVersion)));
    chips.push(h(doc, 'span', { class: 'r3d-fb-chip' }, h(doc, 'span', { class: 'r3d-fb-chip-k' }, '槽位'), h(doc, 'b', null, String(entries.length) + ' 个')));
    content.appendChild(h(doc, 'div', { class: 'r3d-fb-chips', 'aria-label': '类型与证据信息' }, chips));

    // 真实证据等级说明（只使用 data.evidenceGrades 的原字符串）
    if (isRecord(dt.evidenceGrades)) {
      const seenGrades = [];
      for (const g of [typeGrade, recipeGrade]) if (g && !seenGrades.includes(g)) seenGrades.push(g);
      for (const g of seenGrades) {
        const desc = dt.evidenceGrades[g];
        if (typeof desc === 'string' && desc.trim() !== '') {
          content.appendChild(h(doc, 'p', { class: 'r3d-fb-grade-desc' }, '证据等级 ' + g + '：' + desc));
        }
      }
    }

    // scene.warnings
    const warnings = asArray(sc.warnings).map((w) => (typeof w === 'string' ? w : (w == null ? '' : String(w)))).filter((w) => w.trim() !== '');
    if (warnings.length) {
      content.appendChild(h(doc, 'div', { class: 'r3d-fb-warnings', role: 'status' },
        h(doc, 'strong', null, '层图提示'),
        h(doc, 'ul', null, warnings.map((w) => h(doc, 'li', null, w)))
      ));
    }

    // 推荐说明（真实 scene 字段）
    if (typeof sc.recommendationNote === 'string' && sc.recommendationNote.trim() !== '') {
      content.appendChild(h(doc, 'p', { class: 'r3d-fb-note' }, h(doc, 'strong', null, '推荐说明：'), sc.recommendationNote));
    }

    // 示意位 / 自由槽醒目提示
    if (hasIllustrativePlot || hasFree || hasSuggested) {
      const banner = h(doc, 'div', { class: 'r3d-fb-banner', role: 'note' });
      if (hasIllustrativePlot) {
        banner.appendChild(h(doc, 'p', null,
          h(doc, 'strong', null, '橙色虚线编号与表中橙色标签 = '), ILLUSTRATIVE_TEXT,
          '。它们只是推荐摆法，不是游戏规则要求的坐标。'));
      } else {
        banner.appendChild(h(doc, 'p', null,
          h(doc, 'strong', null, '注意：'), '若层图或表格为自由槽位给出位置，它只是' + ILLUSTRATIVE_TEXT + '，不是游戏规则要求的坐标。'));
      }
      if (hasLooseFree) {
        banner.appendChild(h(doc, 'p', null, '约束为「自由」的槽位没有固定坐标，位置列为「任意位」，不要求在某个格子。'));
      }
      content.appendChild(banner);
    }

    // 图例（+X 东 / -Z 北 必须明确可读）
    const legend = h(doc, 'div', { class: 'r3d-fb-legend', 'aria-label': '图例与方向' });
    legend.appendChild(h(doc, 'span', { class: 'r3d-fb-legend-item' },
      h(doc, 'span', { class: 'r3d-fb-swatch is-fixed', 'aria-hidden': 'true' }, '1'),
      h(doc, 'span', null, '固定坐标槽（金色实线编号，标「固定」）')));
    legend.appendChild(h(doc, 'span', { class: 'r3d-fb-legend-item' },
      h(doc, 'span', { class: 'r3d-fb-swatch is-illustrative', 'aria-hidden': 'true' }, '2'),
      h(doc, 'span', null, ILLUSTRATIVE_TEXT + '（橙色虚线编号）')));
    legend.appendChild(h(doc, 'span', { class: 'r3d-fb-legend-item' },
      h(doc, 'span', { class: 'r3d-fb-swatch is-structure', 'aria-hidden': 'true' }),
      h(doc, 'span', null, '结构方块（虚线 = 可选）')));
    legend.appendChild(h(doc, 'span', { class: 'r3d-fb-legend-item' },
      h(doc, 'span', { class: 'r3d-fb-swatch is-origin', 'aria-hidden': 'true' }),
      h(doc, 'span', null, h(doc, 'b', null, '原点 [0,0,0]'), '（主祭坛/核心方块格）')));
    legend.appendChild(h(doc, 'span', { class: 'r3d-fb-legend-dir' },
      '方向：', h(doc, 'b', null, '+X 东 →'), ' · ', h(doc, 'b', null, '-Z 北 ↑'),
      ' · ', h(doc, 'b', null, '-X 西 ←'), ' · ', h(doc, 'b', null, '+Z 南 ↓'),
      '（俯视图：上方为北，右方为东；每格 1 个方块）'));
    content.appendChild(legend);
    if (hasStacked) {
      content.appendChild(h(doc, 'p', { class: 'r3d-fb-note' },
        '叠放画法：物品按 display 画在基座/柱顶/供体方块上方——同格的结构只画一次作底（虚线细框），编号圆标就是放在其上的物品，不再另画第二个方块。'));
    }

    /* ---- 静态分步（scene.steps；不依赖动画/自动播放） ---- */
    const stepItems = [];
    let stepSourceName = '';
    const sceneStepList = asArray(sc.steps);
    const recipeStepList = asArray(rc.steps);
    const pickStepSource = sceneStepList.length ? sceneStepList : recipeStepList;
    if (sceneStepList.length) stepSourceName = 'scene.steps';
    else if (recipeStepList.length) stepSourceName = 'recipe.steps';
    for (let i = 0; i < pickStepSource.length; i += 1) {
      const rawStep = pickStepSource[i];
      let stepTitle = '';
      let stepDesc = '';
      let stepId = '';
      if (typeof rawStep === 'string') {
        stepTitle = rawStep;
      } else if (isRecord(rawStep)) {
        stepTitle = rawStep.title != null ? String(rawStep.title) : (rawStep.name != null ? String(rawStep.name) : '');
        stepDesc = rawStep.description != null ? String(rawStep.description) : (rawStep.desc != null ? String(rawStep.desc) : '');
        stepId = rawStep.id != null ? String(rawStep.id) : '';
      }
      if (stepTitle.trim() === '' && stepDesc.trim() === '') continue;
      stepItems.push({ no: i + 1, title: stepTitle, desc: stepDesc, id: stepId });
    }
    if (stepItems.length) {
      const stepsSection = h(doc, 'section', { class: 'r3d-fb-section r3d-fb-steps-section', 'aria-labelledby': 'r3d-fb-steps-title' },
        h(doc, 'h3', { class: 'r3d-fb-section-title', id: 'r3d-fb-steps-title' },
          '静态分步',
          h(doc, 'span', { class: 'r3d-fb-section-sub' },
            (stepSourceName ? stepSourceName + ' · ' : '') + '共 ' + stepItems.length + ' 步 · 不自动播放，可静态阅读')));
      const stepListEl = h(doc, 'ol', { class: 'r3d-fb-steps', 'aria-label': '静态分步步骤' });
      for (const st of stepItems) {
        const li = h(doc, 'li', {
          class: 'r3d-fb-step',
          dataset: {
            stepNo: String(st.no),
            stepId: st.id || undefined,
          },
        });
        li.appendChild(h(doc, 'span', { class: 'r3d-fb-step-title' }, st.title || ('第 ' + st.no + ' 步')));
        if (st.desc.trim() !== '') li.appendChild(h(doc, 'span', { class: 'r3d-fb-step-desc' }, st.desc));
        stepListEl.appendChild(li);
      }
      stepsSection.appendChild(stepListEl);
      content.appendChild(stepsSection);
    }

    /* ---- 分层摆位图 ---- */
    const diagSection = h(doc, 'section', { class: 'r3d-fb-section', 'aria-labelledby': 'r3d-fb-diagrams-title' },
      h(doc, 'h3', { class: 'r3d-fb-section-title', id: 'r3d-fb-diagrams-title' },
        '分层摆位图',
        h(doc, 'span', { class: 'r3d-fb-section-sub' }, '俯视；上方为北（-Z），右方为东（+X）；编号与下表序号一致')));
    if (optionsList.length) {
      const line = h(doc, 'p', { class: 'r3d-fb-orientation-line' },
        h(doc, 'span', { class: 'r3d-fb-orientation-kicker' }, '可选朝向：'));
      for (const opt of optionsList) {
        const val = orientationOptionValue(opt);
        const isCur = sc.orientation != null && String(sc.orientation) === val;
        line.appendChild(h(doc, 'span', { class: 'r3d-fb-orientation-chip' + (isCur ? ' is-current' : '') },
          orientationOptionLabel(opt) + (isCur ? ' · 当前' : '')));
      }
      diagSection.appendChild(line);
    }
    if (hasUnknown) {
      diagSection.appendChild(h(doc, 'p', { class: 'r3d-fb-note' }, '标记「未考证」的槽位没有足够证据，不画入层图，也不能当作确定的摆法。'));
    }

    let figureCount = 0;
    for (const group of groups) {
      const groupEl = h(doc, 'div', { class: 'r3d-fb-group' });
      const groupLabel = group.key === '__all__' ? '' : orientationName(group.key);
      if (showGroupHeadings) {
        const titleBits = [];
        if (group.key === '__all__') titleBits.push('全部槽位');
        else titleBits.push('朝向组：' + groupLabel);
        groupEl.appendChild(h(doc, 'h4', { class: 'r3d-fb-group-title' },
          titleBits,
          h(doc, 'span', { class: 'r3d-fb-group-meta' }, group.entries.length + ' 个槽位'),
          sc.orientation != null && String(sc.orientation) === group.key && group.key !== '__all__'
            ? h(doc, 'span', { class: 'r3d-fb-current-tag' }, '当前选择')
            : null));
      }

      const layerMap = new Map();
      const ensureLayer = (y) => {
        const key = Number(y);
        let l = layerMap.get(key);
        if (!l) { l = { y: key, slots: [], structs: [] }; layerMap.set(key, l); }
        return l;
      };
      for (const e of group.entries) if (e.plotPos) ensureLayer(e.plotPos[1]).slots.push(e);
      for (const s of structEntries) ensureLayer(s.layer).structs.push(s);
      const ys = Array.from(layerMap.keys()).sort((a, b) => a - b);

      if (!ys.length) {
        groupEl.appendChild(h(doc, 'p', { class: 'r3d-fb-note' },
          '本组没有可绘制的坐标槽位（自由摆放、未考证或仅环境条件）；完整信息见下表。'));
      } else {
        const figures = h(doc, 'div', { class: 'r3d-fb-figures' });
        for (const y of ys) {
          const layer = layerMap.get(y);
          const fig = h(doc, 'figure', { class: 'r3d-fb-figure' });
          const figTitle = '第 ' + y + ' 层（Y = ' + y + '）';
          fig.appendChild(h(doc, 'figcaption', { class: 'r3d-fb-figcaption' },
            h(doc, 'span', { class: 'r3d-fb-figcaption-title' }, figTitle),
            h(doc, 'span', { class: 'r3d-fb-figcaption-meta' }, layer.slots.length + ' 个槽位 · ' + layer.structs.length + ' 个结构'),
            layer.slots.length ? null : h(doc, 'span', { class: 'r3d-fb-figcaption-sub' }, '本层没有绘出的槽位（仅结构）。')));
          const scroll = h(doc, 'div', {
            class: 'r3d-fb-figure-scroll', tabindex: '0', role: 'region',
            'aria-label': (groupLabel ? groupLabel + ' · ' : '') + figTitle + '俯视图',
          });
          scroll.appendChild(buildMarkerSvg(doc, {
            layout, y, layerSlots: layer.slots, layerStructs: layer.structs, groupLabel,
          }));
          fig.appendChild(scroll);

          if (layer.structs.length) {
            // 结构图例：按 block + label + required 聚合计数
            const map = new Map();
            for (const s of layer.structs) {
              const k = s.block + '\u0000' + String(s.st.label == null ? '' : s.st.label) + '\u0000' + (s.required ? '1' : '0') + '\u0000' + (s.illustrative ? '1' : '0');
              let item = map.get(k);
              if (!item) { item = { block: s.block, label: s.st.label == null ? '' : String(s.st.label), required: s.required, illustrative: s.illustrative, count: 0 }; map.set(k, item); }
              item.count += 1;
            }
            const sLegend = h(doc, 'div', { class: 'r3d-fb-struct-legend' }, h(doc, 'span', { class: 'r3d-fb-struct-legend-k' }, '结构：'));
            for (const item of map.values()) {
              const nameText = cleanLabel(item.label) || item.block || '结构';
              sLegend.appendChild(h(doc, 'span', { class: 'r3d-fb-struct-key' },
                h(doc, 'span', { class: 'r3d-fb-struct-dot' + (item.required ? '' : ' is-optional') + (item.illustrative ? ' is-illustrative' : ''), 'aria-hidden': 'true' }),
                h(doc, 'span', null, nameText),
                item.block && cleanLabel(item.label) ? h(doc, 'code', null, item.block) : null,
                item.required ? null : h(doc, 'span', { class: 'r3d-fb-muted' }, '（可选）'),
                item.illustrative ? h(doc, 'span', { class: 'r3d-fb-muted' }, '（位置示意，推荐摆法，游戏规则不要求）') : null,
                h(doc, 'span', { class: 'r3d-fb-struct-count' }, '×' + item.count)));
            }
            fig.appendChild(sLegend);
          }
          figures.appendChild(fig);
          figureCount += 1;
        }
        groupEl.appendChild(figures);
      }
      diagSection.appendChild(groupEl);
    }

    if (figureCount === 0) {
      const empty = h(doc, 'div', { class: 'r3d-fb-empty-diagram' });
      empty.appendChild(buildCompassSvg(doc, entries.length ? '当前没有可绘制的坐标槽位（自由摆放、未考证或仅环境条件）' : '暂无槽位数据'));
      diagSection.appendChild(empty);
    } else if (unplotted.length) {
      diagSection.appendChild(h(doc, 'p', { class: 'r3d-fb-note' },
        '另有 ' + unplotted.length + ' 个槽位没有可绘制的固定坐标或示意坐标（自由摆放/未考证等），未画入层图；它们仍完整列在下表中。'));
    }
    if (entries.length === 0) {
      diagSection.appendChild(h(doc, 'p', { class: 'r3d-fb-note' }, '没有槽位数据可供绘制。'));
    }
    content.appendChild(diagSection);

    /* ---- 完整 DOM 表 ---- */
    const tableId = 'r3d-fb-table-title';
    const tableSection = h(doc, 'section', { class: 'r3d-fb-section', 'aria-labelledby': tableId },
      h(doc, 'h3', { class: 'r3d-fb-section-title', id: tableId },
        '完整清单',
        h(doc, 'span', { class: 'r3d-fb-section-sub' }, '共 ' + entries.length + ' 个槽位 · 真正的 DOM 表，可直接选中复制')));
    tableSection.appendChild(h(doc, 'p', { class: 'r3d-fb-note' }, '「序号」与层图中的编号一一对应；坐标均为相对主祭坛/核心方块格的方块坐标，不是世界坐标。'));

    const tableWrap = h(doc, 'div', {
      class: 'r3d-fb-table-wrap', tabindex: '0', role: 'region',
      'aria-label': '完整槽位清单（可横向滚动，可选中复制）',
    });
    const table = h(doc, 'table', { class: 'r3d-fb-table' });
    const columns = [
      ['序号', 'r3d-fb-col-no'],
      ['slotId', 'r3d-fb-col-slotid'],
      ['角色', 'r3d-fb-col-role'],
      ['位置', 'r3d-fb-col-pos'],
      ['层', 'r3d-fb-col-layer'],
      ['朝向', 'r3d-fb-col-facing'],
      ['约束', 'r3d-fb-col-constraint'],
      ['数量', 'r3d-fb-col-count'],
      ['候选', 'r3d-fb-col-candidates'],
      ['说明', 'r3d-fb-col-note'],
      ['证据引用', 'r3d-fb-col-evidence'],
    ];
    table.appendChild(h(doc, 'thead', null,
      h(doc, 'tr', null, columns.map((col) => h(doc, 'th', { scope: 'col', class: col[1] }, col[0])))));
    const tbody = h(doc, 'tbody');

    const badge = (cls, text) => h(doc, 'span', { class: 'r3d-fb-badge ' + cls }, text);

    const buildPositionCell = (entry) => {
      const wrap = h(doc, 'div', { class: 'r3d-fb-poscell' });
      if (entry.plotPos && entry.tablePos) {
        if (entry.illustrative) {
          // 自由/示意槽只给「任意位」与示意标签，不把推荐示意坐标写成数字方括号坐标；
          // 固定槽（下方 else）仍原样展示 [x,y,z]，unknown 槽另有独立分支且不进入这里。
          wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-posline is-illustrative' },
            h(doc, 'span', { class: 'r3d-fb-pos-any' }, '任意位（非固定）'),
            h(doc, 'span', { class: 'r3d-fb-pos-tag' }, ILLUSTRATIVE_TEXT)));
          wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint' }, '演示位置仅作推荐示意，不是固定坐标'));
        } else {
          wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-posline' },
            h(doc, 'code', null, posText(entry.tablePos)),
            h(doc, 'span', { class: 'r3d-fb-fixed-tag' }, '固定')));
        }
      } else if (entry.constraint === 'fixed') {
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-any' }, '未考证'));
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint' }, '数据未给出固定坐标，不画坐标'));
      } else if (entry.constraint === 'free') {
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-any' }, '任意位'));
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint' }, '自由摆放，无固定坐标'));
      } else if (entry.constraint === 'suggested') {
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-any' }, ILLUSTRATIVE_TEXT));
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint' }, '推荐摆法，非固定坐标'));
      } else if (entry.constraint === 'unknown') {
        // 未考证槽：不展示任何演示坐标（哪怕 builder 的 scene.pos 给了 illustrative 位）。
        // 位置列只写这一句，避免「未考证」与数字坐标同格出现被误读成确定摆法。
        wrap.appendChild(h(doc, 'span', {
          class: 'r3d-fb-pos-any',
          title: '证据不足，不能当作确定摆法；层图不绘制该槽位',
        }, '未考证（无固定坐标）'));
      } else if (placementClass === 'none') {
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-any' }, '无空间摆放要求'));
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint' }, '本类型没有需要摆放的槽位'));
      } else if (placementClass === 'environment-only') {
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-any' }, '无固定槽位'));
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint' }, '仅环境条件，无坐标可画'));
      } else {
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-any' }, '未考证'));
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint' }, '无固定坐标，不能当作确定摆法'));
      }
      // display：物品实际放在基座/柱顶/供体方块之上。层图里编号圆标已叠画在
      // 同格结构上方（结构只画一次）；这里给出文字口径，避免被读成同格第二个方块。
      const displayPos = entry.plotPos || entry.tablePos;
      const dsp = entry.slot && entry.slot.display != null ? String(entry.slot.display).trim().toLowerCase() : '';
      const dspText = displayLabelOf(dsp);
      if (displayPos && dspText) {
        const onStruct = structCellKeysAll.has(displayPos[1] + '|' + displayPos[0] + '|' + displayPos[2]);
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-pos-hint r3d-fb-pos-display' },
          '物品放在' + dspText + (onStruct ? '上方' : '') + '（display=' + dsp + '）'));
      }
      return h(doc, 'td', { class: 'r3d-fb-col-pos' }, wrap);
    };

    const buildConstraintCell = (entry) => {
      const wrap = h(doc, 'div', { class: 'r3d-fb-badges' });
      if (entry.constraint === 'fixed') wrap.appendChild(badge('is-fixed', '固定'));
      else if (entry.constraint === 'free') wrap.appendChild(badge('is-free', '自由'));
      else if (entry.constraint === 'suggested') wrap.appendChild(badge('is-illustrative', '推荐示意'));
      else wrap.appendChild(badge('is-unknown', '未考证'));
      if (entry.illustrative && entry.plotPos && entry.constraint !== 'suggested') {
        wrap.appendChild(badge('is-illustrative', '推荐示意'));
      }
      return h(doc, 'td', { class: 'r3d-fb-col-constraint' }, wrap);
    };

    const buildCandidatesCell = (entry) => {
      const cands = asArray(entry.slot.candidates).filter((c) => c != null && c !== '');
      const wrap = h(doc, 'div', { class: 'r3d-fb-cands' });
      if (!cands.length) {
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-muted' }, '未列出候选（数据未给出）'));
        return h(doc, 'td', { class: 'r3d-fb-col-candidates' }, wrap);
      }
      for (const c of cands) {
        if (typeof c === 'string') {
          if (c.charAt(0) === '#') {
            const box = h(doc, 'span', { class: 'r3d-fb-cand' });
            const tagName = tagNameOf(c);
            if (tagName) box.appendChild(h(doc, 'span', { class: 'r3d-fb-cand-name' }, tagName + ' '));
            box.appendChild(h(doc, 'code', { class: 'r3d-fb-cand-tag' }, c));
            const members = tagMembersFor(c, entry, rc, dt);
            if (members.length) {
              const shown = members.slice(0, 4).map((m) => memberText(m, nameOf)).filter(Boolean);
              box.appendChild(h(doc, 'span', { class: 'r3d-fb-tag-members' },
                '标签成员' + (members.length > 4 ? '示例' : '') + '：' + shown.join('、') +
                (members.length > 4 ? ' 等，共 ' + members.length + ' 项' : '')));
            }
            wrap.appendChild(box);
          } else {
            const box = h(doc, 'span', { class: 'r3d-fb-cand' });
            const localName = localCandidateName(entry.slot, c);
            const nm = localName || nameOf(c);
            if (nm) box.appendChild(h(doc, 'span', { class: 'r3d-fb-cand-name' }, nm + ' '));
            box.appendChild(h(doc, 'code', { class: 'r3d-fb-cand-id' }, c));
            wrap.appendChild(box);
          }
        } else if (isRecord(c)) {
          const id = c.id != null ? String(c.id) : (c.tag != null ? String(c.tag) : (c.item != null ? String(c.item) : ''));
          const nm = c.name != null ? String(c.name) : (id && id.charAt(0) !== '#' ? nameOf(id) : '');
          const box = h(doc, 'span', { class: 'r3d-fb-cand' });
          if (nm) box.appendChild(h(doc, 'span', { class: 'r3d-fb-cand-name' }, nm + ' '));
          if (id) box.appendChild(h(doc, 'code', { class: id.charAt(0) === '#' ? 'r3d-fb-cand-tag' : 'r3d-fb-cand-id' }, id));
          wrap.appendChild(box);
        } else {
          wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-cand' }, String(c)));
        }
      }
      return h(doc, 'td', { class: 'r3d-fb-col-candidates' }, wrap);
    };

    const buildEvidenceCell = (entry) => {
      const refs = asArray(entry.slot.evidenceRefs).map((r) => String(r == null ? '' : r)).filter(Boolean);
      if (!refs.length) return h(doc, 'td', { class: 'r3d-fb-col-evidence' }, h(doc, 'span', { class: 'r3d-fb-muted' }, '—'));
      const wrap = h(doc, 'div', { class: 'r3d-fb-ev-refs' });
      for (const ref of refs) {
        let claim = '';
        try {
          const ev = isRecord(dt.evidence) ? dt.evidence[ref] : null;
          if (ev && typeof ev.claim === 'string') claim = ev.claim;
        } catch (e) { /* ignore */ }
        wrap.appendChild(h(doc, 'span', { class: 'r3d-fb-ev-ref', title: claim || ('证据引用 ' + ref) }, ref));
      }
      return h(doc, 'td', { class: 'r3d-fb-col-evidence' }, wrap);
    };

    if (!entries.length) {
      tbody.appendChild(h(doc, 'tr', { class: 'r3d-fb-empty-row' },
        h(doc, 'td', { colspan: String(columns.length) }, '没有槽位数据。')));
    } else {
      const rowGroups = showGroupHeadings ? groups : [{ key: '__all__', entries }];
      for (const g of rowGroups) {
        if (showGroupHeadings) {
          const label = g.key === '__all__' ? '全部槽位' : '朝向组：' + orientationName(g.key);
          tbody.appendChild(h(doc, 'tr', { class: 'r3d-fb-table-group' },
            h(doc, 'th', { colspan: String(columns.length), scope: 'colgroup' },
              label,
              h(doc, 'span', { class: 'r3d-fb-group-meta' }, g.entries.length + ' 个槽位' + (sc.orientation != null && String(sc.orientation) === g.key && g.key !== '__all__' ? ' · 当前选择' : '')))));
        }
        for (const entry of g.entries) {
          const row = h(doc, 'tr', {
            class: entry.illustrative && entry.plotPos ? 'r3d-fb-row is-illustrative' : 'r3d-fb-row',
            dataset: {
              slotId: entry.slotId,
              slotNo: String(entry.no),
              constraint: entry.constraint,
              orientation: entry.orientation || undefined,
            },
          });
          row.appendChild(h(doc, 'td', { class: 'r3d-fb-col-no' }, String(entry.no)));

          const idCell = h(doc, 'td', { class: 'r3d-fb-col-slotid' });
          if (entry.orientation) {
            idCell.appendChild(h(doc, 'span', { class: 'r3d-fb-orient-badge', title: '所属朝向：' + orientationName(entry.orientation) }, orientationShort(entry.orientation)));
          }
          idCell.appendChild(h(doc, 'code', { class: 'r3d-fb-slot-code' }, entry.slotId || '（无槽位号）'));
          row.appendChild(idCell);

          row.appendChild(h(doc, 'td', { class: 'r3d-fb-col-role' }, entry.role || '—'));
          row.appendChild(buildPositionCell(entry));

          const layerCell = entry.layerValue == null ? '—' : 'Y = ' + entry.layerValue;
          row.appendChild(h(doc, 'td', { class: 'r3d-fb-col-layer' }, layerCell));

          row.appendChild(h(doc, 'td', { class: 'r3d-fb-col-facing' }, facingLabel(entry.slot.facing)));
          row.appendChild(buildConstraintCell(entry));
          row.appendChild(h(doc, 'td', { class: 'r3d-fb-col-count' }, entry.slot.count == null || entry.slot.count === '' ? '—' : String(entry.slot.count)));
          row.appendChild(buildCandidatesCell(entry));
          row.appendChild(h(doc, 'td', { class: 'r3d-fb-col-note' }, entry.slot.note == null || entry.slot.note === '' ? '—' : String(entry.slot.note)));
          row.appendChild(buildEvidenceCell(entry));
          tbody.appendChild(row);
        }
      }
    }
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    tableSection.appendChild(tableWrap);

    // 证据引用说明（只用 data.evidence 的真实字段）
    if (isRecord(dt.evidence)) {
      const refs = [];
      const pushRefs = (value) => {
        for (const r of asArray(value)) {
          const s = String(r == null ? '' : r);
          if (s && !refs.includes(s)) refs.push(s);
        }
      };
      pushRefs(rc.evidenceRefs);
      pushRefs(td.evidenceRefs);
      for (const e of entries) pushRefs(e.slot.evidenceRefs);
      const items = [];
      for (const ref of refs) {
        const ev = dt.evidence[ref];
        if (!isRecord(ev)) continue;
        items.push({ ref, ev });
      }
      if (items.length) {
        const details = h(doc, 'details', { class: 'r3d-fb-evidence' });
        details.appendChild(h(doc, 'summary', null, '证据引用说明（' + items.length + ' 条，展开查看来源）'));
        const list = h(doc, 'ul', { class: 'r3d-fb-evidence-list' });
        for (const { ref, ev } of items) {
          const li = h(doc, 'li', { class: 'r3d-fb-evidence-item' });
          const headBits = [h(doc, 'b', null, ref)];
          if (ev.grade != null && ev.grade !== '') headBits.push(h(doc, 'span', { class: 'r3d-fb-badge is-grade r3d-fb-evidence-grade' }, '等级 ' + String(ev.grade)));
          li.appendChild(h(doc, 'div', null, headBits));
          if (typeof ev.claim === 'string' && ev.claim.trim() !== '') li.appendChild(h(doc, 'p', null, ev.claim));
          const metaBits = [];
          if (ev.source != null && String(ev.source) !== '') metaBits.push('来源：' + String(ev.source));
          if (ev.locator != null && String(ev.locator) !== '') metaBits.push('定位：' + String(ev.locator));
          if (ev.verifiedAt != null && String(ev.verifiedAt) !== '') metaBits.push('核验：' + String(ev.verifiedAt));
          if (metaBits.length) li.appendChild(h(doc, 'p', null, metaBits.join(' · ')));
          list.appendChild(li);
        }
        details.appendChild(list);
        tableSection.appendChild(details);
      }
    }

    // 口径脚注
    const footnoteBits = [];
    if (hasFree || hasSuggested) footnoteBits.push('「自由」槽位无固定坐标（任意位）；橙色「推荐示意」/「示意位」只是推荐摆法，不是游戏规则要求的坐标。');
    if (hasUnknown) footnoteBits.push('「未考证」槽位没有足够证据，不能当作确定摆法。');
    if (footnoteBits.length) {
      tableSection.appendChild(h(doc, 'p', { class: 'r3d-fb-footnote' }, h(doc, 'strong', null, '读表口径：'), footnoteBits.join(' ')));
    }
    content.appendChild(tableSection);

    const coordNote = typeof dt.coordinateNote === 'string' && dt.coordinateNote.trim() !== ''
      ? dt.coordinateNote
      : '坐标以 [0,0,0] 为主祭坛/核心方块所在格；+X 东、+Y 上、+Z 南，北为 -Z。';
    content.appendChild(h(doc, 'p', { class: 'r3d-fb-foot' },
      h(doc, 'strong', null, '坐标口径 · '), coordNote,
      ' 本层图只按已收录数据与 scene.pos 绘制，不替代游戏内实测。'));

    /* ---------------- attach ---------------- */
    root.appendChild(content);
    if (!isRootContainer) {
      appended = true;
      container.appendChild(root);
    }
    return root;
  } catch (err) {
    // 永不向上抛错：尽量给出最小可读兜底。
    try {
      if (doc && container && typeof container.appendChild === 'function') {
        let fallbackRoot = root;
        if (!fallbackRoot) {
          fallbackRoot = h(doc, 'div', { id: 'ritual-3d-fallback', class: 'r3d-fallback', role: 'region' });
          root = fallbackRoot;
        }
        if (!appended && fallbackRoot !== container) {
          try { container.appendChild(fallbackRoot); appended = true; } catch (e2) { /* ignore */ }
        }
        try { fallbackRoot.appendChild(h(doc, 'style', null, STYLE_TEXT)); } catch (e2) { /* ignore */ }
        try { fallbackRoot.appendChild(h(doc, 'h2', { class: 'r3d-fb-title' }, TITLE)); } catch (e2) { /* ignore */ }
        try { fallbackRoot.appendChild(h(doc, 'p', { class: 'r3d-fb-reason' }, REASON)); } catch (e2) { /* ignore */ }
        try { fallbackRoot.appendChild(h(doc, 'p', { class: 'r3d-fb-note' }, '降级层渲染遇到问题，请刷新页面后重试。')); } catch (e2) { /* ignore */ }
        return fallbackRoot;
      }
    } catch (e2) { /* ignore */ }
    return root || (isRecord(container) ? null : null);
  }
}
