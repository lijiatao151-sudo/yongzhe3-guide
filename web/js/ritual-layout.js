// 勇者之章 3 图鉴 · G2 3D 仪式台场景布局引擎
// 纯浏览器原生 ES module：无 import、无 DOM / Three.js / Node API 依赖。
//
// 坐标约定：1 方块 = 1 单位；原点 [0,0,0] 是主祭坛/核心方块所在格（底部中心），
// +X 东、+Y 上、+Z 南。所有 pos 都是整数方块格坐标，不是物品模型的渲染偏移。
// - fixed（touhou_little_maid:altar_crafting）：槽位坐标逐字取自 recipe.slots[].coord；
// - free 类型：坐标为「推荐/示意摆法」，不代表游戏强制要求。
//
// 口径（已与 lead / renderer / fallback 对齐）：
// - 每次调用只返回当前朝向的槽位；TLM 四朝向各调用一次（options.orientation）合并才覆盖全部固定槽。
// - scene.slots[].step 使用 0-based 索引，仅 2（材料，UI 第 3 步）或 3（触媒/主物品/焦点/试剂，UI 第 4 步）。
// - scene.slots[].labelNo 为数字 1..N，按传入 recipe.slots 中进入场景的槽位顺序。
// - free/示意槽：slot.pos === 承载它的 structure.pos（同格）；TLM：slot.pos === coord（不 +1）。
//   物品在基座/柱顶/火盆上方的视觉偏移由 renderer 负责。

const VERSION = 1;
const SCENE_ELIGIBLE_KEY = 'eligibleFor3D';

const TLM_ORIENTATIONS = ['east', 'north', 'south', 'west'];
const TLM_ORIENTATION_LABELS = { east: '东', north: '北', south: '南', west: '西' };

// 由 _g1_tmp/tlm_nbt_dump.txt 的四套 8×6×8 模板推导（世界坐标 = 模板坐标 + getCenterPos）。
// 每个模板 38 块：18 根原木柱（minecraft:oak_log）+ 20 块红色羊毛（minecraft:red_wool）；核心在 [0,0,0]。
const TLM_TEMPLATES = {"east":{"center":[0,-3,-3],"blocks":[{"pos":[0,-3,-1],"block":"minecraft:red_wool"},{"pos":[0,-3,2],"block":"minecraft:red_wool"},{"pos":[2,-3,-3],"block":"minecraft:oak_log"},{"pos":[2,-3,4],"block":"minecraft:oak_log"},{"pos":[5,-3,-3],"block":"minecraft:oak_log"},{"pos":[5,-3,4],"block":"minecraft:oak_log"},{"pos":[7,-3,-1],"block":"minecraft:oak_log"},{"pos":[7,-3,2],"block":"minecraft:oak_log"},{"pos":[0,-2,-1],"block":"minecraft:red_wool"},{"pos":[0,-2,2],"block":"minecraft:red_wool"},{"pos":[2,-2,-3],"block":"minecraft:oak_log"},{"pos":[2,-2,4],"block":"minecraft:oak_log"},{"pos":[5,-2,-3],"block":"minecraft:oak_log"},{"pos":[5,-2,4],"block":"minecraft:oak_log"},{"pos":[7,-2,-1],"block":"minecraft:oak_log"},{"pos":[7,-2,2],"block":"minecraft:oak_log"},{"pos":[0,-1,-1],"block":"minecraft:red_wool"},{"pos":[0,-1,2],"block":"minecraft:red_wool"},{"pos":[2,-1,-3],"block":"minecraft:oak_log"},{"pos":[2,-1,4],"block":"minecraft:oak_log"},{"pos":[5,-1,-3],"block":"minecraft:oak_log"},{"pos":[5,-1,4],"block":"minecraft:oak_log"},{"pos":[7,-1,-1],"block":"minecraft:oak_log"},{"pos":[7,-1,2],"block":"minecraft:oak_log"},{"pos":[0,0,-2],"block":"minecraft:red_wool"},{"pos":[0,0,-1],"block":"minecraft:red_wool"},{"pos":[0,0,0],"block":"minecraft:red_wool"},{"pos":[0,0,1],"block":"minecraft:red_wool"},{"pos":[0,0,2],"block":"minecraft:red_wool"},{"pos":[0,0,3],"block":"minecraft:red_wool"},{"pos":[0,1,-1],"block":"minecraft:red_wool"},{"pos":[0,1,2],"block":"minecraft:red_wool"},{"pos":[0,2,-2],"block":"minecraft:red_wool"},{"pos":[0,2,-1],"block":"minecraft:red_wool"},{"pos":[0,2,0],"block":"minecraft:red_wool"},{"pos":[0,2,1],"block":"minecraft:red_wool"},{"pos":[0,2,2],"block":"minecraft:red_wool"},{"pos":[0,2,3],"block":"minecraft:red_wool"}]},"north":{"center":[-3,-3,-7],"blocks":[{"pos":[-3,-3,-5],"block":"minecraft:oak_log"},{"pos":[-3,-3,-2],"block":"minecraft:oak_log"},{"pos":[-1,-3,-7],"block":"minecraft:oak_log"},{"pos":[-1,-3,0],"block":"minecraft:red_wool"},{"pos":[2,-3,-7],"block":"minecraft:oak_log"},{"pos":[2,-3,0],"block":"minecraft:red_wool"},{"pos":[4,-3,-5],"block":"minecraft:oak_log"},{"pos":[4,-3,-2],"block":"minecraft:oak_log"},{"pos":[-3,-2,-5],"block":"minecraft:oak_log"},{"pos":[-3,-2,-2],"block":"minecraft:oak_log"},{"pos":[-1,-2,-7],"block":"minecraft:oak_log"},{"pos":[-1,-2,0],"block":"minecraft:red_wool"},{"pos":[2,-2,-7],"block":"minecraft:oak_log"},{"pos":[2,-2,0],"block":"minecraft:red_wool"},{"pos":[4,-2,-5],"block":"minecraft:oak_log"},{"pos":[4,-2,-2],"block":"minecraft:oak_log"},{"pos":[-3,-1,-5],"block":"minecraft:oak_log"},{"pos":[-3,-1,-2],"block":"minecraft:oak_log"},{"pos":[-1,-1,-7],"block":"minecraft:oak_log"},{"pos":[-1,-1,0],"block":"minecraft:red_wool"},{"pos":[2,-1,-7],"block":"minecraft:oak_log"},{"pos":[2,-1,0],"block":"minecraft:red_wool"},{"pos":[4,-1,-5],"block":"minecraft:oak_log"},{"pos":[4,-1,-2],"block":"minecraft:oak_log"},{"pos":[-2,0,0],"block":"minecraft:red_wool"},{"pos":[-1,0,0],"block":"minecraft:red_wool"},{"pos":[0,0,0],"block":"minecraft:red_wool"},{"pos":[1,0,0],"block":"minecraft:red_wool"},{"pos":[2,0,0],"block":"minecraft:red_wool"},{"pos":[3,0,0],"block":"minecraft:red_wool"},{"pos":[-1,1,0],"block":"minecraft:red_wool"},{"pos":[2,1,0],"block":"minecraft:red_wool"},{"pos":[-2,2,0],"block":"minecraft:red_wool"},{"pos":[-1,2,0],"block":"minecraft:red_wool"},{"pos":[0,2,0],"block":"minecraft:red_wool"},{"pos":[1,2,0],"block":"minecraft:red_wool"},{"pos":[2,2,0],"block":"minecraft:red_wool"},{"pos":[3,2,0],"block":"minecraft:red_wool"}]},"south":{"center":[-4,-3,0],"blocks":[{"pos":[-4,-3,2],"block":"minecraft:oak_log"},{"pos":[-4,-3,5],"block":"minecraft:oak_log"},{"pos":[-2,-3,0],"block":"minecraft:red_wool"},{"pos":[-2,-3,7],"block":"minecraft:oak_log"},{"pos":[1,-3,0],"block":"minecraft:red_wool"},{"pos":[1,-3,7],"block":"minecraft:oak_log"},{"pos":[3,-3,2],"block":"minecraft:oak_log"},{"pos":[3,-3,5],"block":"minecraft:oak_log"},{"pos":[-4,-2,2],"block":"minecraft:oak_log"},{"pos":[-4,-2,5],"block":"minecraft:oak_log"},{"pos":[-2,-2,0],"block":"minecraft:red_wool"},{"pos":[-2,-2,7],"block":"minecraft:oak_log"},{"pos":[1,-2,0],"block":"minecraft:red_wool"},{"pos":[1,-2,7],"block":"minecraft:oak_log"},{"pos":[3,-2,2],"block":"minecraft:oak_log"},{"pos":[3,-2,5],"block":"minecraft:oak_log"},{"pos":[-4,-1,2],"block":"minecraft:oak_log"},{"pos":[-4,-1,5],"block":"minecraft:oak_log"},{"pos":[-2,-1,0],"block":"minecraft:red_wool"},{"pos":[-2,-1,7],"block":"minecraft:oak_log"},{"pos":[1,-1,0],"block":"minecraft:red_wool"},{"pos":[1,-1,7],"block":"minecraft:oak_log"},{"pos":[3,-1,2],"block":"minecraft:oak_log"},{"pos":[3,-1,5],"block":"minecraft:oak_log"},{"pos":[-3,0,0],"block":"minecraft:red_wool"},{"pos":[-2,0,0],"block":"minecraft:red_wool"},{"pos":[-1,0,0],"block":"minecraft:red_wool"},{"pos":[0,0,0],"block":"minecraft:red_wool"},{"pos":[1,0,0],"block":"minecraft:red_wool"},{"pos":[2,0,0],"block":"minecraft:red_wool"},{"pos":[-2,1,0],"block":"minecraft:red_wool"},{"pos":[1,1,0],"block":"minecraft:red_wool"},{"pos":[-3,2,0],"block":"minecraft:red_wool"},{"pos":[-2,2,0],"block":"minecraft:red_wool"},{"pos":[-1,2,0],"block":"minecraft:red_wool"},{"pos":[0,2,0],"block":"minecraft:red_wool"},{"pos":[1,2,0],"block":"minecraft:red_wool"},{"pos":[2,2,0],"block":"minecraft:red_wool"}]},"west":{"center":[-7,-3,-4],"blocks":[{"pos":[-7,-3,-2],"block":"minecraft:oak_log"},{"pos":[-7,-3,1],"block":"minecraft:oak_log"},{"pos":[-5,-3,-4],"block":"minecraft:oak_log"},{"pos":[-5,-3,3],"block":"minecraft:oak_log"},{"pos":[-2,-3,-4],"block":"minecraft:oak_log"},{"pos":[-2,-3,3],"block":"minecraft:oak_log"},{"pos":[0,-3,-2],"block":"minecraft:red_wool"},{"pos":[0,-3,1],"block":"minecraft:red_wool"},{"pos":[-7,-2,-2],"block":"minecraft:oak_log"},{"pos":[-7,-2,1],"block":"minecraft:oak_log"},{"pos":[-5,-2,-4],"block":"minecraft:oak_log"},{"pos":[-5,-2,3],"block":"minecraft:oak_log"},{"pos":[-2,-2,-4],"block":"minecraft:oak_log"},{"pos":[-2,-2,3],"block":"minecraft:oak_log"},{"pos":[0,-2,-2],"block":"minecraft:red_wool"},{"pos":[0,-2,1],"block":"minecraft:red_wool"},{"pos":[-7,-1,-2],"block":"minecraft:oak_log"},{"pos":[-7,-1,1],"block":"minecraft:oak_log"},{"pos":[-5,-1,-4],"block":"minecraft:oak_log"},{"pos":[-5,-1,3],"block":"minecraft:oak_log"},{"pos":[-2,-1,-4],"block":"minecraft:oak_log"},{"pos":[-2,-1,3],"block":"minecraft:oak_log"},{"pos":[0,-1,-2],"block":"minecraft:red_wool"},{"pos":[0,-1,1],"block":"minecraft:red_wool"},{"pos":[0,0,-3],"block":"minecraft:red_wool"},{"pos":[0,0,-2],"block":"minecraft:red_wool"},{"pos":[0,0,-1],"block":"minecraft:red_wool"},{"pos":[0,0,0],"block":"minecraft:red_wool"},{"pos":[0,0,1],"block":"minecraft:red_wool"},{"pos":[0,0,2],"block":"minecraft:red_wool"},{"pos":[0,1,-2],"block":"minecraft:red_wool"},{"pos":[0,1,1],"block":"minecraft:red_wool"},{"pos":[0,2,-3],"block":"minecraft:red_wool"},{"pos":[0,2,-2],"block":"minecraft:red_wool"},{"pos":[0,2,-1],"block":"minecraft:red_wool"},{"pos":[0,2,0],"block":"minecraft:red_wool"},{"pos":[0,2,1],"block":"minecraft:red_wool"},{"pos":[0,2,2],"block":"minecraft:red_wool"}]}};

const GOETY_TYPE = 'goety:ritual';
const MALUM_TYPE = 'malum:spirit_infusion';
const TLM_TYPE = 'touhou_little_maid:altar_crafting';
const CRYSTAL_TYPE = 'wizards_reborn:crystal_infusion';
const CALL_TYPE = 'call_of_yucutan:ritual_transmutation';
const EIDOLON_TYPES = [
  'eidolon:ritual_brazier',
  'eidolon:ritual_brazier_crafting',
  'eidolon:ritual_brazier_summoning',
  'eidolon:ritual_brazier_location',
];
const SUPPORTED_TYPES = [
  GOETY_TYPE, MALUM_TYPE, TLM_TYPE, CRYSTAL_TYPE, CALL_TYPE, ...EIDOLON_TYPES,
];

const STEP_IDS = ['structure', 'pedestals', 'materials', 'activator', 'start'];
const STEP_TITLES = ['搭结构', '摆基座', '放材料', '放触媒 / 主物品', '启动仪式'];

const COMMON_COORD_NOTE = '坐标为整数方块格；原点 [0,0,0] 为主祭坛/核心方块所在格，+X 东、+Y 上、+Z 南。';
const COMMON_COORD_NOTE_FREE = '坐标为整数方块格；原点格为主祭坛/核心方块所在格，+X 东、+Y 上、+Z 南。推荐/示意位置不是固定坐标：任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）仅用于演示，不是游戏强制坐标。';
const COMMON_STEP_NOTE = 'steps/slots.step 使用 0-based 索引（0–4 对应 UI 第 1–5 步）；步骤是教学/演示顺序，不全是游戏强制的摆放顺序。';

/* ----------------------------------------------------------------------------
 * 对外入口
 * ------------------------------------------------------------------------- */

/**
 * 根据一条 recipe 与其 typeDef 生成可渲染的 3D 场景计划（不触碰 DOM / Three.js）。
 * options: { orientation?: 'east'|'north'|'south'|'west', data?: 任意（保留兼容，不读取） }
 * 不修改 recipe / typeDef / options；同一输入重复调用结果深度相等。
 */
export function buildRitualScene(recipe, typeDef, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const safeRecipe = recipe && typeof recipe === 'object' ? recipe : null;
  const recipeId = safeRecipe && typeof safeRecipe.id === 'string' ? safeRecipe.id : '';
  const typeId = (safeRecipe && typeof safeRecipe.type === 'string' ? safeRecipe.type : '')
    || (typeDef && typeof typeDef.id === 'string' ? typeDef.id : '');

  if (!safeRecipe) {
    return nonEligibleScene('缺少 recipe 数据，无法生成 3D 场景。', recipeId, typeId);
  }
  // options.data 是契约允许的可选入参：只用于在未传 typeDef 时按 recipe.type 查类型定义。
  const dataTypes = opts.data && typeof opts.data === 'object' && opts.data.types && typeof opts.data.types === 'object'
    ? opts.data.types
    : null;
  if (typeDef === undefined || typeDef === null) {
    if (dataTypes && typeId && dataTypes[typeId]) typeDef = dataTypes[typeId];
  }
  if (!typeDef || typeof typeDef !== 'object') {
    return nonEligibleScene('缺少 typeDef，无法确认该仪式类型是否支持 3D 场景。', recipeId, typeId);
  }
  if (typeDef.eligibleFor3D !== true) {
    return nonEligibleScene(
      `该仪式类型（${typeId || '未知'}）的 eligibleFor3D 不为 true，不生成 3D 场景；请回到 2D 图鉴/配方卡片查看。`,
      recipeId,
      typeId,
    );
  }
  if (!SUPPORTED_TYPES.includes(typeId)) {
    return nonEligibleScene(
      `该仪式类型（${typeId || '未知'}）虽标记为可 3D，但当前布局引擎尚未配置它的场景规则。`,
      recipeId,
      typeId,
    );
  }

  switch (typeId) {
    case GOETY_TYPE:
      return buildGoetyScene(safeRecipe, typeDef, opts);
    case MALUM_TYPE:
      return buildMalumScene(safeRecipe, typeDef, opts);
    case TLM_TYPE:
      return buildTlmScene(safeRecipe, typeDef, opts);
    case CRYSTAL_TYPE:
      return buildCrystalScene(safeRecipe, typeDef, opts);
    case CALL_TYPE:
      return buildCallScene(safeRecipe, typeDef, opts);
    default:
      if (EIDOLON_TYPES.includes(typeId)) return buildEidolonScene(safeRecipe, typeDef, opts);
      return nonEligibleScene(`未知类型 ${typeId || '未知'}。`, recipeId, typeId);
  }
}

/* ----------------------------------------------------------------------------
 * 基础工具
 * ------------------------------------------------------------------------- */

function nonEligibleScene(reason, recipeId, typeId) {
  return {
    eligible: false,
    eligibleFor3D: false,
    reason,
    recipeId: recipeId || '',
    typeId: typeId || '',
    warnings: [reason],
  };
}

function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

function copyVec(p) {
  return [p[0], p[1], p[2]];
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isVec3(value) {
  return Array.isArray(value) && value.length === 3 && value.every(isInt);
}

function zeroNormalize(n) {
  return n === 0 ? 0 : n;
}

/** 圆环候选点（xz 平面，整数，去重；从 +X 方向逆时针/按固定角度均匀取点）。 */
function ringPoints(radius, count) {
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count;
    const x = zeroNormalize(Math.round(radius * Math.cos(angle)));
    const z = zeroNormalize(Math.round(radius * Math.sin(angle)));
    let exists = false;
    for (const p of points) {
      if (p[0] === x && p[1] === z) {
        exists = true;
        break;
      }
    }
    if (!exists) points.push([x, z]);
  }
  return points;
}

/** 从候选圆环点中为 n 个对象挑选互不重复的位置（floor(i*P/n) 取点，n <= P 时必然唯一）。 */
function pickRingPositions(ring, count, y) {
  const out = [];
  if (!Array.isArray(ring) || ring.length === 0 || count <= 0) return out;
  for (let i = 0; i < count; i += 1) {
    const idx = Math.floor((i * ring.length) / count) % ring.length;
    const p = ring[idx];
    out.push([p[0], y, p[1]]);
  }
  return out;
}

function computeBounds(points) {
  let minX = 0;
  let minY = 0;
  let minZ = 0;
  let maxX = 0;
  let maxY = 0;
  let maxZ = 0;
  for (const p of points) {
    if (!isVec3(p)) continue;
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[2] < minZ) minZ = p[2];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
    if (p[2] > maxZ) maxZ = p[2];
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

function candidateText(slot, limit = 4) {
  const cs = slot && Array.isArray(slot.candidates) ? slot.candidates.filter((c) => typeof c === 'string') : [];
  if (cs.length === 0) return '';
  if (cs.length <= limit) return cs.join(' / ');
  return `${cs.slice(0, limit).join(' / ')} 等`;
}

function makeSteps(descriptions, reveal2, reveal3) {
  const reveals = [[], [], reveal2 || [], reveal3 || [], []];
  return STEP_IDS.map((id, i) => ({
    id,
    title: STEP_TITLES[i],
    description: descriptions[i],
    reveal: reveals[i].slice(),
  }));
}

function collectReveal(outSlots, step) {
  return outSlots.filter((s) => s.step === step).map((s) => s.slotId);
}

function commonWarnings(warnings, freeLayout = false) {
  return [...warnings, freeLayout ? COMMON_COORD_NOTE_FREE : COMMON_COORD_NOTE, COMMON_STEP_NOTE];
}

/** 收口成契约里的 scene 对象；labelNo 按进入场景的槽位顺序编号 1..N。 */
function makeScene(parts) {
  const slots = parts.slots.map((s, i) => {
    const out = {};
    for (const key of Object.keys(s)) out[key] = s[key];
    out.labelNo = i + 1;
    return out;
  });
  const structures = parts.structures.map((s) => ({ ...s, pos: copyVec(s.pos) }));
  const bounds = computeBounds([
    ...structures.map((s) => s.pos),
    ...slots.map((s) => s.pos),
    [0, 0, 0],
  ]);
  const steps = parts.steps.map((st) => ({
    id: st.id,
    title: st.title,
    description: st.description,
    reveal: st.reveal.slice(),
  }));
  return {
    version: VERSION,
    eligibleFor3D: true,
    recipeId: parts.recipeId,
    typeId: parts.typeId,
    orientation: parts.orientation,
    orientationOptions: parts.orientationOptions,
    orientationNote: parts.orientationNote,
    recommended: !!parts.recommended,
    recommendationNote: parts.recommendationNote,
    bounds,
    structures,
    slots,
    steps,
    warnings: parts.warnings,
  };
}

function rawOf(recipe) {
  return recipe.raw && typeof recipe.raw === 'object' ? recipe.raw : {};
}

function numOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/* ----------------------------------------------------------------------------
 * 1. goety:ritual — 黑暗祭坛 + 若干基座（free，推荐摆法）
 * ------------------------------------------------------------------------- */

function buildGoetyScene(recipe, typeDef, opts) {
  const typeId = GOETY_TYPE;
  const raw = rawOf(recipe);
  const src = Array.isArray(recipe.slots) ? recipe.slots : [];
  const warnings = [];

  const isCatalyst = (s) => !!s && (s.slotId === 'catalyst' || /触媒/.test(String(s.role || '')));
  const catalystSlots = src.filter(isCatalyst);
  const ingredientSlots = src.filter((s) => !isCatalyst(s));
  const mats = ingredientSlots.length;

  // 推荐摆法：半径 6 的 24 点圆环（全部在 x/y/z ±8 内），按槽位顺序等间隔取点。
  const matPositions = pickRingPositions(ringPoints(6, 24), mats, 0).map(copyVec);

  let cursor = 0;
  const outSlots = [];
  for (const s of src) {
    const base = cloneData(s);
    if (isCatalyst(s)) {
      outSlots.push({ ...base, pos: [0, 1, 0], step: 3, display: 'altar', illustrative: true });
    } else {
      const pos = matPositions[cursor] || [0, 0, 0];
      cursor += 1;
      outSlots.push({ ...base, pos: copyVec(pos), step: 2, display: 'pedestal', illustrative: true });
    }
  }

  const structures = [
    {
      pos: [0, 0, 0], block: 'goety:dark_altar', kind: 'altar', required: true, illustrative: false,
      label: '黑暗祭坛（主祭坛）',
    },
    ...matPositions.map((p, i) => ({
      pos: copyVec(p), block: 'goety:pedestal', kind: 'pedestal', required: false, illustrative: true,
      label: `基座 ${i + 1}（推荐示意位置）`,
    })),
  ];

  const rawInfo = [];
  if (raw.craftType) rawInfo.push(`craftType=${raw.craftType}`);
  if (Number.isFinite(raw.soulCost)) rawInfo.push(`soulCost=${raw.soulCost}`);
  if (Number.isFinite(raw.duration)) rawInfo.push(`duration=${raw.duration}`);
  const rawText = rawInfo.length > 0 ? rawInfo.join('、') : '仪式所需条件';
  const catCand = catalystSlots.map((s) => candidateText(s)).filter(Boolean).join('；');
  const firstIngredient = ingredientSlots[0];
  const ingCand = firstIngredient ? candidateText(firstIngredient) : '';

  const descriptions = [
    `在坐标原点格（主祭坛所在格）放置主祭坛 goety:dark_altar。本仪式没有多方块骨架，祭坛朝向不限。`,
    mats > 0
      ? `在黑暗祭坛三轴 ±8 格内，为 ${mats} 项材料各放 1 个非空 goety:pedestal（共 ${mats} 个）。任意基座位置都行：图中 ${mats} 个基座只是任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标），任选 ${mats} 个非空基座即可；非空基座数量必须严格等于 ${mats}，多出的空基座会被忽略。`
      : `本配方没有基座材料，不需要基座（非空基座数量必须为 0；空基座会被忽略）。`,
    mats > 0
      ? `把 ${mats} 项基座材料分别放到 ${mats} 个基座上，每座 1 项，顺序不限${ingCand ? `（材料候选示例：${ingCand}）` : ''}。基座上的材料不绑定到某个推荐位置，任选 ${mats} 个非空基座即可（任意位/示意位，非固定坐标）。`
      : `本配方没有基座材料，本步无新槽位。`,
    `把 catalyst 槽的触媒放到 goety:dark_altar 的触媒位（祭坛本体），1 件${catCand ? `（本配方触媒候选：${catCand}）` : ''}；触媒不要放到基座上。`,
    `满足仪式条件（${rawText}）后等待仪式完成。craftType 环境需求见场景上方横幅与外围环境方块环（示意摆放，不是固定坐标）；未核验类型只标注未核验。`,
  ];

  const recommendationNote = mats > 0
    ? `基座位置为推荐摆法，游戏规则不要求：goety:dark_altar 固定在坐标原点格，材料需要 ${mats} 个非空 goety:pedestal；任意基座位置都行，只要在三轴 ±8 范围内任选 ${mats} 个非空基座即可；图中 ${mats} 个基座只是体面、不重叠的任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）。触媒放在祭坛本体，不占基座。`
    : `本配方没有基座材料，不需要基座；主祭坛与触媒位是规则结构，没有推荐基座位置。触媒位在祭坛本体上方一格，只是祭坛上的槽位示意（示意摆法，游戏规则不要求，非固定坐标）。`;

  warnings.push(
    `非空 goety:pedestal 数量必须严格等于 ingredients 项数（${mats}）；空基座会被忽略，非空基座多放或少放都会失败。`,
    `基座上的每项材料各占 1 座；具体哪个材料放哪个基座、基座放在 ±8 范围内的哪个格都不要求（推荐摆法，游戏规则不要求；任意位/示意位，非固定坐标）。`,
    `图中基座 required:false 表示「位置不是硬性要求」，不是「基座可省」；本配方仍需要 ${mats} 个非空基座。`,
    `触媒位于黑暗祭坛本体上方的槽位（示意位，不是固定坐标）；基座位置同样是任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标），触媒不占基座。`,
    raw.craftType
      ? `craftType=${raw.craftType} 的环境需求已画入场景外围环（示意摆放，不是固定坐标；数量大的组只摆代表个数，实际须备齐总数），条件见场景上方横幅与侧栏环境清单。`
      : `本配方无 craftType 环境数据。`,
  );

  return makeScene({
    recipeId: recipe.id || '',
    typeId,
    orientation: null,
    orientationOptions: [],
    orientationNote: '朝向不限：goety 黑暗祭坛与基座没有朝向要求；坐标是相对主祭坛所在原点格的整数方块格，推荐基座位置不是固定坐标。',
    recommended: true,
    recommendationNote,
    structures,
    slots: outSlots,
    steps: makeSteps(descriptions, collectReveal(outSlots, 2), collectReveal(outSlots, 3)),
    warnings: commonWarnings(warnings, true),
  });
}

/* ----------------------------------------------------------------------------
 * 2. malum:spirit_infusion — 精魂祭坛 + extra 基座 + 星灵槽（free，推荐摆法）
 * ------------------------------------------------------------------------- */

function buildMalumScene(recipe, typeDef, opts) {
  const typeId = MALUM_TYPE;
  const raw = rawOf(recipe);
  const src = Array.isArray(recipe.slots) ? recipe.slots : [];
  const warnings = [];

  const isInput = (s) => !!s && (s.slotId === 'input-main' || /主材料/.test(String(s.role || '')));
  const isSpirit = (s) => !!s && (/^spirit-/.test(String(s.slotId || '')) || /星灵/.test(String(s.role || '')));
  const isExtra = (s) => !isInput(s) && !isSpirit(s);

  const extraSlots = src.filter(isExtra);
  const spiritSlots = src.filter(isSpirit);
  const inputSlots = src.filter(isInput);
  const extraCount = extraSlots.length;
  const spiritCount = spiritSlots.length;

  // 推荐摆法：extra 基座在 x/z ±3、y ±2 范围内取半径 3 的 8 点环（y=0）；星灵飘在祭坛上方 y=2。
  const extraPositions = pickRingPositions(ringPoints(3, 8), extraCount, 0).map(copyVec);
  let spiritPositions;
  if (spiritCount === 1) {
    spiritPositions = [[0, 2, 0]];
  } else {
    spiritPositions = pickRingPositions(ringPoints(1, 8), spiritCount, 2).map(copyVec);
  }

  let extraCursor = 0;
  let spiritCursor = 0;
  const outSlots = [];
  for (const s of src) {
    const base = cloneData(s);
    if (isInput(s)) {
      outSlots.push({ ...base, pos: [0, 1, 0], step: 3, display: 'altar', illustrative: true });
    } else if (isSpirit(s)) {
      const pos = spiritPositions[spiritCursor] || [0, 2, 0];
      spiritCursor += 1;
      outSlots.push({ ...base, pos: copyVec(pos), step: 3, display: 'floating', illustrative: true });
    } else {
      const pos = extraPositions[extraCursor] || [0, 0, 0];
      extraCursor += 1;
      outSlots.push({ ...base, pos: copyVec(pos), step: 2, display: 'pedestal', illustrative: true });
    }
  }

  const structures = [
    {
      pos: [0, 0, 0], block: 'malum:spirit_altar', kind: 'altar', required: true, illustrative: false,
      label: '精魂祭坛（主祭坛）',
    },
    ...extraPositions.map((p, i) => ({
      pos: copyVec(p), block: 'malum:runewood_item_pedestal', kind: 'pedestal', required: false, illustrative: true,
      label: `基座 ${i + 1}（推荐示意；可用任意 malum 基座/展示台）`,
    })),
  ];

  const extraDesc1 = extraCount > 0
    ? `在精魂祭坛 x/z ±3、y ±2 的范围内为 extra_items 放基座/展示台，共 ${extraCount} 个（每个 extra 槽对应 1 个）。可用 8 种 malum 基座方块之一：runewood / soulwood / tainted_rock / twisted_rock 的 item_pedestal 或 item_stand（图中用 malum:runewood_item_pedestal 代表）。图中 ${extraCount} 个基座只是任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）：任意基座位置都行，任选 ${extraCount} 个合法位置即可。`
    : `本配方 extra_items 为空，不需要基座（0 个）；本步无新槽位。`;
  const extraDesc2 = extraCount > 0
    ? `把 extra_items 逐一放到 ${extraCount} 个基座/展示台上，每座 1 项；同种材料可跨多个基座凑 count（例如 count 为 4 的槽可把总数分到多座，也可整组放在一座上）。`
    : `本配方 extra_items 为空，本步无新槽位。`;
  const inputText = inputSlots.length > 0
    ? `把主材料 input-main（${candidateText(inputSlots[0]) || '见 input-main 槽'}，1 件）放入 malum:spirit_altar 本体，不要放基座。`
    : `本配方没有 input-main 槽；`;
  const spiritText = spiritCount > 0
    ? `把 ${spiritCount} 个星灵分别放入祭坛自身的星灵槽（星灵不是物品，候选只是显示映射，不能放基座/展示台）。`
    : `本配方没有星灵槽。`;

  const descriptions = [
    `在坐标原点格（主祭坛所在格）放置主祭坛 malum:spirit_altar。单方块主祭坛、无多方块骨架，朝向不限。`,
    extraDesc1,
    extraDesc2,
    `${inputText}${spiritText}`,
    `当 input-main、extra_items 数量与 spirits 全部满足后即注魔产出；无额外多方块结构要求。`,
  ];

  const recommendationNote = extraCount > 0
    ? `基座位置为推荐摆法，游戏规则不要求：malum:spirit_altar 固定在坐标原点格，extra_items 需要 ${extraCount} 个基座承载；任意基座位置都行，只需在 x/z ±3、y ±2 范围内任选 ${extraCount} 个合法位置；图中 ${extraCount} 个基座只是不重叠的任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）。主材料与星灵在祭坛本体，不占基座。`
    : `主祭坛、主材料与星灵槽都是规则结构；本配方 extra_items 为空，不需要基座，没有推荐基座位置。主材料位于祭坛本体上方的槽位，星灵显示在祭坛上方更高处的浮动位（均为示意位，示意摆法，游戏规则不要求，非固定坐标），都不占基座。`;

  warnings.push(
    `星灵（spirit-*）不是物品：候选 id 只是显示映射，必须放入祭坛自身星灵槽，不能放到基座或展示台；数量必须满足 count。`,
    extraCount > 0
      ? `extra_items 的同种材料可跨多个基座凑 count；非空基座与材料总数须满足配方。图中基座 required:false 表示位置是示意，不是「基座可省」：本配方需要 ${extraCount} 个基座承载 extra_items。`
      : `本配方 extra_items 为空；基座为 0 个，不需要也不应多放非空基座。`,
    `主材料 input-main 在祭坛本体上方的槽位（示意位，不是固定坐标）；星灵显示在祭坛上方更高处的浮动位（示意高度为 y=2）。两者都不占基座。`,
    `基座方块可用 8 种 malum 基座/展示台中的任意一种；图中只画 malum:runewood_item_pedestal 作代表。`,
  );

  return makeScene({
    recipeId: recipe.id || '',
    typeId,
    orientation: null,
    orientationOptions: [],
    orientationNote: '朝向不限：malum 精魂祭坛、基座与星灵槽没有朝向要求；坐标是相对祭坛所在原点格的整数方块格，推荐基座与星灵显示位置不是固定坐标。',
    recommended: true,
    recommendationNote,
    structures,
    slots: outSlots,
    steps: makeSteps(descriptions, collectReveal(outSlots, 2), collectReveal(outSlots, 3)),
    warnings: commonWarnings(warnings, true),
  });
}

/* ----------------------------------------------------------------------------
 * 3. touhou_little_maid:altar_crafting — 8×6×8 固定 NBT 模板（fixed）
 * ------------------------------------------------------------------------- */

function buildTlmScene(recipe, typeDef, opts) {
  const typeId = TLM_TYPE;
  const raw = rawOf(recipe);
  const src = Array.isArray(recipe.slots) ? recipe.slots : [];
  const warnings = [];

  let orientation = TLM_ORIENTATIONS[0];
  if (opts.orientation !== undefined && opts.orientation !== null) {
    if (TLM_ORIENTATIONS.includes(opts.orientation)) {
      orientation = opts.orientation;
    } else {
      warnings.push(`options.orientation=${JSON.stringify(opts.orientation)} 不是有效朝向（east / north / south / west），已回退为 ${orientation}。`);
    }
  }

  const template = TLM_TEMPLATES && TLM_TEMPLATES[orientation] ? TLM_TEMPLATES[orientation] : null;
  const blocks = template && Array.isArray(template.blocks) ? template.blocks : [];
  const logCount = blocks.filter((b) => b.block === 'minecraft:oak_log').length;
  const woolCount = blocks.filter((b) => b.block === 'minecraft:red_wool').length;

  const structures = blocks.map((b, i) => {
    const pos = copyVec(b.pos);
    const isCore = pos[0] === 0 && pos[1] === 0 && pos[2] === 0 && b.block === 'minecraft:red_wool';
    let kind = 'support';
    let label = '结构方块';
    if (isCore) {
      kind = 'altar';
      label = '红羊毛核心（右键触发结构，ALTAR_TORII）';
    } else if (b.block === 'minecraft:red_wool') {
      label = '红色羊毛结构（ALTAR_TORII）';
    } else if (b.block === 'minecraft:oak_log') {
      label = '原木柱（#minecraft:logs）';
    }
    return { pos, block: b.block, kind, required: true, illustrative: false, label };
  });

  const currentSlots = src.filter((s) => s && s.orientation === orientation);
  const totalForRecipe = src.length;
  const otherOrientations = TLM_ORIENTATIONS.filter((o) => o !== orientation);
  const countByOrientation = {};
  for (const o of TLM_ORIENTATIONS) countByOrientation[o] = src.filter((s) => s && s.orientation === o).length;

  if (blocks.length === 0) warnings.push(`缺少 ${orientation} 朝向的模板数据，结构列表为空。`);
  if (blocks.length > 0 && blocks.length !== 38) warnings.push(`模板块数为 ${blocks.length}（期望 38），请核对 tlm_nbt_dump.txt。`);

  const outSlots = currentSlots.map((s, i) => {
    const coordOk = isVec3(s.coord);
    const pos = coordOk ? copyVec(s.coord) : [0, 0, 0];
    if (!coordOk) warnings.push(`槽 ${s.slotId || i + 1} 的 coord 不是整数三元组，无法按固定坐标摆放。`);
    return { ...cloneData(s), pos, step: 2, display: 'pedestal', illustrative: false };
  });
  const slotCount = outSlots.length;
  const first = outSlots[0] || null;
  const firstPosText = first ? `[${first.pos.join(',')}]` : '（无）';
  const power = numOrNull(raw.power);
  const powerText = power === null ? '配方要求值' : String(power);
  const emptyTopCount = slotCount < 6 ? 6 - slotCount : 0;

  const descriptions = [
    `按 ${orientation} 朝向模板搭 8×6×8 女仆祭坛：${logCount} 根原木柱（#minecraft:logs，图中用 minecraft:oak_log 代表）+ ${woolCount} 块 ALTAR_TORII 结构方块（图中用 minecraft:red_wool 代表），共 ${blocks.length} 块；红羊毛核心在原点 [0,0,0]。当前场景只画 ${orientation} 朝向这一套模板。`,
    `本仪式没有自由摆放的基座：柱顶槽位与结构由 8×6×8 NBT 模板固定，按 ${orientation} 朝向逐字取 slots[].coord（柱顶格 y=-1），不能用示意位置替换。当前朝向共 ${slotCount} 个固定槽${first ? `，例如 ${first.slotId} 固定在 ${firstPosText}` : ''}；切换其它朝向请用 options.orientation 重新生成。`,
    `按 ${orientation} 朝向把 ${slotCount} 项材料放到对应的 ${slotCount} 个固定柱顶槽（坐标见 slots[].pos 与 coord，原样取自 NBT 模板）；材料按多重集无序匹配，空柱顶必须保持为空${emptyTopCount > 0 ? `（本配方每朝向只用 ${slotCount} 个柱顶，其余 ${emptyTopCount} 个柱顶必须为空）` : ''}。`,
    `本步没有新的槽位：手持有耐久度的 touhou_little_maid:hakurei_gohei，右键点击核心红羊毛 [0,0,0] 的水平面触发结构匹配。玩家灵力（PowerCapability）≥ ${powerText} 是启动门槛，灵力不是方块。`,
    `结构、材料多重集与玩家 PowerCapability ≥ ${powerText} 都满足后，用御币触发即完成；产物生成在相对核心的 [3,3,3]（四个朝向一致）。`,
  ];

  warnings.push(
    `当前场景只包含 ${orientation} 朝向（本配方各朝向槽数：east ${countByOrientation.east} / north ${countByOrientation.north} / south ${countByOrientation.south} / west ${countByOrientation.west}）；切换其它朝向请用 options.orientation 重新生成；四朝向各调用一次合并才覆盖本配方的全部 ${totalForRecipe} 个固定槽。`,
    '结构为 NBT 模板的真实方块坐标：18 根柱子用 minecraft:oak_log 代表 #minecraft:logs；除核心 [0,0,0] 外的 19 块红色羊毛用 minecraft:red_wool 代表 #touhou_little_maid:altar_torii（red_wool / red_concrete / biomesoplenty:redwood_planks 等任一均可）。标签还接受更多方块，图中只是真实可用的代表，不是唯一选择。',
    `4 个柱顶槽按多重集无序匹配：同种材料可互换柱顶，空柱顶必须保持为空${emptyTopCount > 0 ? `（本配方有 ${emptyTopCount} 个空柱顶）` : ''}；非空槽的数量与材料也要一致。`,
    `玩家 PowerCapability ≥ ${powerText}（本配方 raw.power）与手持 touhou_little_maid:hakurei_gohei 是启动条件，不是方块；本场景未画玩家、灵力或御币。`,
    `产物生成在相对核心的 [3,3,3]（四个朝向一致）；该点不是槽位，未作为结构/槽位输出。其它朝向 ${otherOrientations.join(' / ')} 的结构与槽位不在本次场景内。`,
  );

  const recommendationNote = `固定模板摆法，不含推荐摆法：本配方使用 touhou_little_maid 8×6×8 NBT 模板，四朝向各一套；当前只显示 ${orientation} 朝向的 ${slotCount} 个固定柱顶槽与 ${blocks.length} 块结构。柱顶坐标原样取自 slot.coord，必须按真实模板照摆并精确匹配，是游戏硬性要求而非建议位置。`;

  return makeScene({
    recipeId: recipe.id || '',
    typeId,
    orientation,
    orientationOptions: TLM_ORIENTATIONS.slice(),
    orientationNote: `当前朝向：${orientation}（${TLM_ORIENTATION_LABELS[orientation]}）。可选朝向：east / north / south / west。四套朝向各自对应一套完整的 8×6×8 NBT 模板与固定柱顶槽；本场景每次只包含当前朝向的结构与槽位，切换朝向请用 options.orientation 重新生成（默认 east）。`,
    recommended: false,
    recommendationNote,
    structures,
    slots: outSlots,
    steps: makeSteps(descriptions, collectReveal(outSlots, 2), collectReveal(outSlots, 3)),
    warnings: commonWarnings(warnings),
  });
}

/* ----------------------------------------------------------------------------
 * 4. wizards_reborn:crystal_infusion — 符文基座 + 水晶 + 奥术基座供品
 * ------------------------------------------------------------------------- */

function buildCrystalScene(recipe, typeDef, opts) {
  const typeId = CRYSTAL_TYPE;
  const raw = rawOf(recipe);
  const src = Array.isArray(recipe.slots) ? recipe.slots : [];
  const warnings = [];
  const count = src.length;

  // 推荐摆法：水晶 [0,1,0] 为中心的半径 4、24 点环（y=0），全部落在三轴 ±4 内。
  const positions = pickRingPositions(ringPoints(4, 24), count, 0).map(copyVec);
  const outSlots = src.map((s, i) => ({
    ...cloneData(s),
    pos: copyVec(positions[i] || [0, 0, 0]),
    step: 2,
    display: 'pedestal',
    illustrative: true,
  }));

  const structures = [
    {
      pos: [0, 0, 0], block: 'wizards_reborn:runic_pedestal', kind: 'altar', required: true, illustrative: false,
      label: '符文基座（站体核心）',
    },
    {
      pos: [0, 1, 0], block: 'wizards_reborn:air_crystal', kind: 'support', required: true, illustrative: false,
      label: '水晶（站体必备；任意 wizards_reborn:*_crystal 均可，图中以 air_crystal 为例）',
    },
    ...positions.map((p, i) => ({
      pos: copyVec(p), block: 'wizards_reborn:arcane_pedestal', kind: 'pedestal', required: false, illustrative: true,
      label: `奥术基座 ${i + 1}（推荐示意位置）`,
    })),
  ];

  const light = numOrNull(raw.light);
  const lightText = light === null ? '' : `本配方数据 light=${light}；`;
  const firstCand = src[0] ? candidateText(src[0]) : '';

  const descriptions = [
    `先放核心站体：wizards_reborn:runic_pedestal 放在坐标原点格，其正上方一格放一块 wizards_reborn:*_crystal（图中以 wizards_reborn:air_crystal 为例，任意水晶变体均可）。站体是固定核心，不是推荐摆法。`,
    `在水晶所在位置的三轴 ±4 格范围内，为 ${count} 项供品各放 1 个非空 wizards_reborn:arcane_pedestal（共 ${count} 个）。图中 ${count} 个基座只是任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）：任意基座位置都行，任选 ${count} 个合法位置即可；水晶所在格及其正上方不能放基座，多放非空基座会导致失败。`,
    `把 ${count} 项供品分别放到 ${count} 个非空奥术基座上，每座 1 项，顺序不限${firstCand ? `（材料候选示例：${firstCand}）` : ''}；不匹配或多余的供品会使仪式失败。`,
    `本步没有新的槽位：触媒由手持的 Wissen Wand（法杖）承担，不是方块；还需水晶自身 Light>0（light 是水晶存储值，不是环境方块光等级）。${lightText}本场景不画任何光源方块。`,
    `用 Wissen Wand 启动，等待冷却（int(light×(1−0.15×共振))+20 tick）后产物从水晶上方掉落；每个供品独占一个非空奥术基座。`,
  ];

  warnings.push(
    `图中 ${count} 个 wizards_reborn:arcane_pedestal 的位置是任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标），但非空基座数量必须与 ingredients 项数相等（${count}），多一个或少一个都会失败。`,
    `基座只能放在以水晶所在格为中心的三轴 ±4 格范围内；水晶所在格与正上方一格不能放基座。`,
    `站体：wizards_reborn:runic_pedestal 固定在坐标原点格，其正上方一格是水晶（任意 wizards_reborn:*_crystal，图中以 air_crystal 为真实代表，不是唯一选择）；arcane_pedestal 之外的方块不是必需结构。`,
    `水晶自身 Light>0 是站体/水晶状态条件，不是环境方块；Wissen Wand 是手持物品。本场景未画光源方块、Wand 或玩家，也不声称满足 Light 条件。`,
    `图中基座 required:false 表示「位置不是硬性要求」，不是「基座可省」：本配方仍需要 ${count} 个非空奥术基座。`,
  );

  return makeScene({
    recipeId: recipe.id || '',
    typeId,
    orientation: null,
    orientationOptions: [],
    orientationNote: '朝向不限：wizards_reborn 水晶灌注站体没有朝向要求；坐标是相对符文基座所在原点格的整数方块格，水晶在基座正上方一格（固定站体位置）；推荐基座位置不是固定坐标。',
    recommended: true,
    recommendationNote: `基座位置为推荐摆法，游戏规则不要求：runic_pedestal 固定在坐标原点格、水晶固定在正上方一格（固定站体）；${count} 个奥术基座只需放在以水晶为中心的三轴 ±4 范围内（水晶格与正上方除外）：任意基座位置都行，任选 ${count} 个合法位置即可；图中 ${count} 个基座只是体面、不重叠的任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）。`,
    structures,
    slots: outSlots,
    steps: makeSteps(descriptions, collectReveal(outSlots, 2), collectReveal(outSlots, 3)),
    warnings: commonWarnings(warnings, true),
  });
}

/* ----------------------------------------------------------------------------
 * 5. call_of_yucutan:ritual_transmutation — 单方块神像（fixed 单方块）
 * ------------------------------------------------------------------------- */

function buildCallScene(recipe, typeDef, opts) {
  const typeId = CALL_TYPE;
  const src = Array.isArray(recipe.slots) ? recipe.slots : [];
  const warnings = [];
  const raw = rawOf(recipe);

  const offeringSlots = src.filter((s) => s && s.slotId === 'offering');
  const excludedSlots = src.filter((s) => s && (s.slotId === 'idol-block' || s.slotId === 'jei-display'));
  const idolSlots = src.filter((s) => s && s.slotId === 'idol-block');

  let idolBlock = '';
  if (idolSlots.length > 0 && Array.isArray(idolSlots[0].candidates) && typeof idolSlots[0].candidates[0] === 'string') {
    idolBlock = idolSlots[0].candidates[0];
  }
  if (!idolBlock && raw && Array.isArray(raw.ingredients) && raw.ingredients[1] && typeof raw.ingredients[1].item === 'string') {
    idolBlock = raw.ingredients[1].item;
  }

  const offering = offeringSlots[0] || null;
  const outSlots = offering
    ? [{ ...cloneData(offering), pos: [0, 1, 0], step: 2, display: 'altar', illustrative: true }]
    : [];

  let label = '神像（call_of_yucutan 仪式核心）';
  let blessing = '对应神像的祝福';
  if (idolBlock === 'call_of_yucutan:ah_puch_idol') {
    label = '阿普切神像（Ah Puch Idol）';
    blessing = 'AH_PUCH_BLESS';
  } else if (idolBlock === 'call_of_yucutan:kukulkan_idol') {
    label = '库库尔坎神像（Kukulkan Idol）';
    blessing = 'KUKULKAN_BLESS';
  }

  if (!idolBlock) warnings.push('未能从 recipe.slots 的 idol-block 或 raw.ingredients 读取神像方块 id。');
  if (!offering) warnings.push('配方没有 offering 槽位，场景没有可摆放的供品。');

  for (const s of excludedSlots) {
    if (s.slotId === 'idol-block') {
      warnings.push(`配方字段「idol-block」是配方字段（神像方块选择器），不是可摆放材料，已从场景槽位中排除；它只用于确定本配方应放置的神像方块（${idolBlock || '未知'}）。`);
    } else {
      warnings.push(`配方字段「${s.slotId}」是配方字段（JEI 虚拟展示物，代码不检查），不是可摆放材料，已从场景槽位中排除；JEI 只做展示。`);
    }
  }
  warnings.push(`本配方源 slots 共 ${src.length} 个，其中只有 offering 是真实可摆放槽位；idol-block 与 jei-display 不计入 scene.slots。`);

  if (!offering) {
    // 理论上数据不会出现；仍给一个完整的 5 步场景，避免抛错。
    return makeScene({
      recipeId: recipe.id || '', typeId, orientation: null, orientationOptions: [],
      orientationNote: '朝向不限：call_of_yucutan 嬗变仪式是单方块神像，没有朝向要求。',
      recommended: false,
      recommendationNote: '固定单方块规则摆法，不含推荐摆法：本配方没有可摆放的 offering 槽位。',
      structures: idolBlock ? [{ pos: [0, 0, 0], block: idolBlock, kind: 'altar', required: true, illustrative: false, label }] : [],
      slots: outSlots,
      steps: makeSteps([
        idolBlock ? `在原点 [0,0,0] 放置单方块神像 ${idolBlock}。` : '本配方缺少神像方块 id。',
        '本仪式没有基座或周围摆放范围：神像自身就是唯一站点。',
        '本配方没有可摆放的供品槽位。',
        '本步没有新的槽位。',
        '本配方没有可执行的供品摆放。',
      ], [], []),
      warnings: commonWarnings(warnings),
    });
  }

  const offeringCand = candidateText(offering) || '见 offering 槽候选';
  const structures = idolBlock
    ? [{ pos: [0, 0, 0], block: idolBlock, kind: 'altar', required: true, illustrative: false, label }]
    : [];

  const descriptions = [
    `在原点 [0,0,0] 放置单方块神像 ${idolBlock || '（未知神像 id）'}（${label}）。无多方块骨架、无基座，朝向不限。`,
    `本仪式没有基座或周围摆放范围：神像自身是唯一站点（0 个基座），不需要摆任何供料方块。`,
    `手持供品 ${offeringCand} 1 件，右键神像放入它唯一的供品槽（[0,1,0] 只是相对神像槽位的示意）；一次只放 1 件，没有其它可摆放材料。`,
    `本步没有新的槽位：没有独立的触媒或主物品槽。启动需要对应神像的祝福 ${blessing}（玩家状态，不是方块/物品）；供品已在第 3 步放入神像。`,
    `在对应祝福 ${blessing} 下等待 120 tick（6 秒）完成嬗变；祝福会被消耗，空手右键神像取回产物。`,
  ];

  warnings.push(
    `供品放入神像本体 [0,1,0] 仅为示意（不是基座）；本仪式没有基座、供料方块或范围要求，朝向不限。`,
    `祝福 ${blessing} 是启动条件（玩家状态，不是方块或物品），本场景未画；祝福会被消耗。`,
    `等待 120 tick（6 秒）后空手右键神像取回产物；该时间条件不是方块结构。`,
  );

  return makeScene({
    recipeId: recipe.id || '',
    typeId,
    orientation: null,
    orientationOptions: [],
    orientationNote: '朝向不限：call_of_yucutan 嬗变仪式是单方块神像（ah_puch_idol 或 kukulkan_idol 按配方二选一），没有朝向要求；坐标是相对神像 [0,0,0] 的整数方块格。',
    recommended: false,
    recommendationNote: '固定单方块规则摆法，不含推荐摆法：神像固定在原点 [0,0,0]，供品直接右键放入神像本体 [0,1,0]（仅为槽位示意），没有基座或周围摆法；配方里没有可推荐的自由坐标。',
    structures,
    slots: outSlots,
    steps: makeSteps(descriptions, collectReveal(outSlots, 2), collectReveal(outSlots, 3)),
    warnings: commonWarnings(warnings),
  });
}

/* ----------------------------------------------------------------------------
 * 6. eidolon:ritual_brazier* — 灵火盆 + 焦点/基座供体（required true，位置示意）
 * ------------------------------------------------------------------------- */

function buildEidolonScene(recipe, typeDef, opts) {
  const typeId = recipe.type || 'eidolon:ritual_brazier';
  const raw = rawOf(recipe);
  const src = Array.isArray(recipe.slots) ? recipe.slots : [];
  const warnings = [];

  const isReagent = (s) => !!s && (/^reagent-/.test(String(s.slotId || '')) || /主试剂/.test(String(s.role || '')));
  const isFocus = (s) => !!s && (/^focus-/.test(String(s.slotId || '')) || /焦点/.test(String(s.role || '')));
  const isInvariant = (s) => !!s && (/^invariant-/.test(String(s.slotId || '')) || /不变物品/.test(String(s.role || '')));

  const providerSlots = src.filter((s) => !isReagent(s));
  const focusSlots = src.filter((s) => isFocus(s));
  const invariantSlots = src.filter((s) => isInvariant(s));
  const pedestalSlots = src.filter((s) => !isReagent(s) && !isFocus(s) && !isInvariant(s));
  const providerCount = providerSlots.length;

  // 推荐摆法：17×17×17 范围内取半径 4、24 点环（y=0）；主试剂在火盆本体 [0,1,0]。
  const providerPositions = pickRingPositions(ringPoints(4, 24), providerCount, 0).map(copyVec);

  let providerCursor = 0;
  const outSlots = [];
  for (const s of src) {
    const base = cloneData(s);
    if (isReagent(s)) {
      outSlots.push({ ...base, pos: [0, 1, 0], step: 3, display: 'altar', illustrative: true });
    } else {
      const pos = providerPositions[providerCursor] || [0, 0, 0];
      providerCursor += 1;
      outSlots.push({
        ...base,
        pos: copyVec(pos),
        step: isFocus(s) ? 3 : 2,
        display: 'provider',
        illustrative: true,
      });
    }
  }

  const structures = [
    {
      pos: [0, 0, 0], block: 'eidolon:brazier', kind: 'altar', required: true, illustrative: false,
      label: '灵火盆（eidolon:brazier，主祭坛）',
    },
    ...providerSlots.map((s, i) => {
      const focus = isFocus(s);
      return {
        pos: copyVec(providerPositions[i] || [0, 0, 0]),
        block: focus ? 'eidolon:necrotic_focus' : 'eidolon:stone_hand',
        kind: 'provider',
        required: true,
        illustrative: true,
        label: focus
          ? `焦点供体 ${i + 1}（eidolon:necrotic_focus，位置示意）`
          : `供体 ${i + 1}（eidolon:stone_hand，位置示意）`,
      };
    }),
  ];

  const focusCount = focusSlots.length;
  const pedestalCount = pedestalSlots.length;
  const invariantCount = invariantSlots.length;
  const parts = [];
  if (focusCount > 0) parts.push(`焦点物品 ${focusCount} 个（必须放在 eidolon:necrotic_focus 上）`);
  if (pedestalCount > 0) parts.push(`基座供品 ${pedestalCount} 个`);
  if (invariantCount > 0) parts.push(`不变物品 ${invariantCount} 个`);
  const composition = parts.length > 0 ? parts.join('、') : '无供体条目';
  const materialRevealCount = pedestalCount + invariantCount;

  const descriptions = [
    `在坐标原点格（火盆所在格）放置核心方块 eidolon:brazier 灵火盆。本仪式没有多方块骨架，朝向不限。`,
    `在火盆周围 dx,dz 各 −8..8、dy −6..10 的 17×17×17 范围内放 ${providerCount} 个非空供体（provider）：${composition} 各占 1 个。焦点必须用 eidolon:necrotic_focus；基座供品与不变物品用 eidolon:stone_hand 或 eidolon:necrotic_focus 均可（图中以 stone_hand 为示意）。图中 ${providerCount} 个位置只是任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）：任意基座（供体）位置都行，任选 ${providerCount} 个合法位置即可；非空供体数量必须严格等于 ${providerCount}。`,
    materialRevealCount > 0
      ? `把基座供品与不变物品按原槽位逐一放到对应的非空供体上，每项 1 件，共 ${materialRevealCount} 件${invariantCount > 0 ? '；不变物品需保持存在直到仪式完成，不被消耗' : ''}。`
      : `本配方没有基座供品或不变物品，本步无新槽位。`,
    `把主试剂（reagent）放入 eidolon:brazier 火盆本体，不要放到供体上。${focusCount > 0 ? `把 ${focusCount} 个焦点物品放到 eidolon:necrotic_focus 焦点供体上（必须用焦点供体，不能放 stone_hand）。` : '本配方没有焦点物品。'}`,
    (() => {
      const base = `用打火石点燃火盆，80 tick 后开始处理、每步 40 tick；按规则消耗焦点、基座供品与主试剂（不变物品保持存在）`;
      if (typeId === 'eidolon:ritual_brazier_crafting') {
        const health = numOrNull(raw.healthRequirement);
        return `${base}，并真实扣除生命值（healthRequirement=${health === null ? '见类型定义' : health}）后产出物品。`;
      }
      if (typeId === 'eidolon:ritual_brazier_summoning') return `${base}，并召唤配方指定的实体。`;
      if (typeId === 'eidolon:ritual_brazier_location') return `${base}，并定位配方指定的结构。`;
      return `${base}后触发对应仪式效果（本类型无物品产物）。`;
    })(),
  ];

  if (typeId === 'eidolon:ritual_brazier_crafting') {
    const health = numOrNull(raw.healthRequirement);
    warnings.push(`本配方会真实扣除生命值：healthRequirement=${health === null ? '见类型定义' : health}（不是可忽略条件；请确保玩家生命值足够）。`);
  }
  warnings.push(
    `非空供体（provider）数量必须严格等于所需条目数（${providerCount}）；多一个或少一个都会失败，空供体不计。`,
    `焦点物品必须由 eidolon:necrotic_focus 承载；基座供品与不变物品可由 eidolon:stone_hand 或 eidolon:necrotic_focus 承载（图中以 stone_hand 为示意例子）。`,
    `图中 provider 的 required:true 表示供体方块是必需的（数量固定），illustrative:true 仅表示具体位置是示意、不是游戏强制坐标；坐标范围 dx,dz −8..8、dy −6..10。`,
    `主试剂放在 eidolon:brazier 火盆本体上方的槽位（示意位，不是固定坐标），不占供体；它不显示在基座上。`,
    invariantCount > 0
      ? `不变物品（invariant-*）必须保持存在直到仪式完成，不被消耗；图中放在供体上。`
      : '本配方没有不变物品。',
    `点燃需要打火石（手持物品）；80 tick 启动、每步 40 tick 是游戏时序，不是方块结构；本场景未画打火石、实体与粒子。`,
  );

  const recommendationNote = `供体位置为推荐摆法，游戏规则不要求：eidolon:brazier 固定在坐标原点格；周围 17×17×17 范围内任意合法位置都行，任选 ${providerCount} 个位置放非空供体即可（数量必须严格相等），其中焦点必须用 necrotic_focus，其余可用 stone_hand 或 necrotic_focus。图中环列只是不重叠的任意位/示意位（推荐摆法，游戏规则不要求，非固定坐标）；主试剂放在火盆本体，不占供体。`;

  return makeScene({
    recipeId: recipe.id || '',
    typeId,
    orientation: null,
    orientationOptions: [],
    orientationNote: '朝向不限：eidolon 灵火盆与供体没有朝向要求；坐标是相对火盆所在原点格的整数方块格，供体范围 dx,dz −8..8、dy −6..10；推荐供体位置不是固定坐标。',
    recommended: true,
    recommendationNote,
    structures,
    slots: outSlots,
    steps: makeSteps(descriptions, collectReveal(outSlots, 2), collectReveal(outSlots, 3)),
    warnings: commonWarnings(warnings, true),
  });
}

/* ----------------------------------------------------------------------------
 * 文本版场景说明（可选导出；不参与渲染，不依赖 DOM）
 * ------------------------------------------------------------------------- */

export function describeScene(scene) {
  if (!scene || typeof scene !== 'object') return '无效的仪式场景（scene 为空）。';
  const recipeId = scene.recipeId || '未知配方';
  const typeId = scene.typeId || '未知类型';
  if (scene.eligibleFor3D === false || scene.eligible === false) {
    return `${recipeId}（${typeId}）：不可生成 3D 场景。${scene.reason || '该类型不支持 3D 展示。'}`;
  }
  const lines = [];
  lines.push(`${recipeId} · ${typeId}`);
  lines.push(`朝向：${scene.orientation || '不限'}${Array.isArray(scene.orientationOptions) && scene.orientationOptions.length > 0 ? `（可选：${scene.orientationOptions.join(' / ')}）` : ''}`);
  if (scene.orientationNote) lines.push(`朝向说明：${scene.orientationNote}`);
  lines.push(`摆法性质：${scene.recommended ? '含推荐/示意摆法' : '不含推荐/示意摆法'}。${scene.recommendationNote || ''}`);
  if (scene.bounds && Array.isArray(scene.bounds.min) && Array.isArray(scene.bounds.max)) {
    lines.push(`范围：min [${scene.bounds.min.join(', ')}] → max [${scene.bounds.max.join(', ')}]`);
  }
  const structureCount = Array.isArray(scene.structures) ? scene.structures.length : 0;
  const slotCount = Array.isArray(scene.slots) ? scene.slots.length : 0;
  lines.push(`结构 ${structureCount} 块 / 槽位 ${slotCount} 个`);
  if (Array.isArray(scene.steps)) {
    scene.steps.forEach((st, i) => {
      const reveal = Array.isArray(st.reveal) && st.reveal.length > 0 ? st.reveal.join('、') : '无新槽位';
      lines.push(`第 ${i + 1} 步 · ${st.title}：${st.description}（reveal：${reveal}）`);
    });
  }
  if (Array.isArray(scene.warnings) && scene.warnings.length > 0) {
    lines.push('注意：');
    for (const w of scene.warnings) lines.push(`- ${w}`);
  }
  return lines.join('\n');
}
