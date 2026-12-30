/* ==========================================================================
   黑暗仪式环境需求数据（v13）
   --------------------------------------------------------------------------
   来源：MC 百科黑暗仪式环境表（https://www.mcmod.cn/item/760396.html，已查）
   与图鉴 rituals.json 的 goety:ritual raw.craftType 对照（415 条，16 种）。
   - 13 种已核验类型给出环境方块组 + 条件文字，仪式厅在祭坛外围成圈示意摆放；
     数量大的组只摆代表个数（shown），标签写总数与示意个数。
   - master_forge / te_magic / the_end（启示录相关）：图鉴有配方但环境口径
     未核验，只标注未核验，不编造方块。
   - prophecy（预言）/ overgrowth（增生）：MC 百科环境表有，但图鉴数据无对应
     craftType、无配方入口；仅在此预置数据表，不在页面编造配方。
   环境方块位置是示意摆法（外围台地环），不是游戏要求的固定坐标。
   ========================================================================== */

const G = (id, name, count, shown, note) => ({ id, name, count, shown: shown == null ? count : shown, ...(note ? { note } : {}) });

export const RITUAL_ENV_DEFS = {
  animation: {
    name: '活力', verified: true,
    condition: '环境方块齐备即可（无额外维度/群系条件）',
    groups: [
      G('minecraft:ladder', '梯子', 15, 10),
      G('minecraft:rail', '铁轨', 15, 10),
      G('minecraft:carved_pumpkin', '雕刻南瓜', 1),
    ],
  },
  necroturgy: {
    name: '死灵', verified: true,
    condition: '须在夜晚进行',
    groups: [
      G('minecraft:stone_brick_slab', '非木台阶', 16, 10, '非木质台阶任意，图中以石砖台阶代表'),
      G('minecraft:sculk', '幽匿块', 16, 10),
      G('minecraft:potted_poppy', '非空花盆', 8, 8, '任意非空花盆，图中以盆栽虞美人代表'),
    ],
  },
  forge: {
    name: '锻造', verified: true,
    condition: '环境方块齐备即可（无额外维度/群系条件）',
    groups: [
      G('minecraft:lava_cauldron', '装满熔岩的炼药锅', 1),
      G('minecraft:furnace', '熔炉/高炉', 2, 2, '熔炉或高炉均可，图中以熔炉代表'),
      G('minecraft:anvil', '铁砧', 1),
    ],
  },
  magic: {
    name: '魔法', verified: true,
    condition: '讲台上须放书与笔',
    groups: [
      G('minecraft:bookshelf', '书架', 16, 10),
      G('minecraft:enchanting_table', '附魔台', 1),
      G('minecraft:lectern', '讲台', 1, 1, '讲台上放书与笔'),
    ],
  },
  sky: {
    name: '天空', verified: true,
    condition: '在 Y>128 高处或天境可免环境方块；否则须备齐下列方块',
    groups: [
      G('goety:marble', '大理石', 8, 8, '大理石类方块，图中以 goety:marble 代表'),
      G('goety:jade_tiles', '玉瓷砖', 16, 10),
      G('goety:indented_gold', '平滑金块', 4),
    ],
  },
  storm: {
    name: '风暴', verified: true,
    condition: '须满足天空条件（Y>128 或天境，或备齐天空方块）、上方无遮挡且正值雷暴天气',
    groups: [
      { ...G('minecraft:lightning_rod', '避雷针', 4), scale: 2.2 },
      G('minecraft:chain', '锁链', 20, 10),
      G('minecraft:copper_block', '铜块', 12, 12),
    ],
  },
  sabbath: {
    name: '安息', verified: true,
    condition: '环境方块齐备即可（无额外维度/群系条件）',
    groups: [
      G('minecraft:crying_obsidian', '哭泣的黑曜石', 8, 8),
      G('minecraft:obsidian', '黑曜石', 16, 10),
      G('minecraft:soul_fire', '灵魂火', 4),
    ],
  },
  adept_nether: {
    name: '进阶下界', verified: true,
    condition: '须在下界（或对应下界群系）进行',
    groups: [
      G('minecraft:smooth_basalt', '平滑玄武岩', 8, 8),
      G('minecraft:blackstone', '黑石', 16, 10),
      G('minecraft:glowstone', '荧石', 4),
    ],
  },
  expert_nether: {
    name: '专家下界', verified: true,
    condition: '须在下界（或对应下界群系）进行',
    groups: [
      G('minecraft:nether_bricks', '下界砖块', 32, 10),
      G('minecraft:nether_wart', '下界疣', 8, 8),
      G('minecraft:wither_skeleton_skull', '凋灵骷髅头颅', 4),
    ],
  },
  geoturgy: {
    name: '大地', verified: true,
    condition: '在 Y<32 低处可免环境方块；否则须备齐下列方块',
    groups: [
      G('minecraft:smithing_table', '锻造台', 1),
      G('minecraft:amethyst_block', '紫水晶块', 8, 8),
      G('minecraft:deepslate', '深板岩', 16, 10),
    ],
  },
  frost: {
    name: '霜冻', verified: true,
    condition: '在降雪群系可免环境方块；否则须备齐下列方块',
    groups: [
      G('minecraft:ice', '冰', 16, 10),
      G('minecraft:snow_block', '雪块', 8, 8),
      G('goety:freezing_lamp', '极寒冰灯', 4),
    ],
  },
  deep: {
    name: '深渊', verified: true,
    condition: '须在水下进行；在深海群系可免环境方块，否则须备齐下列方块',
    groups: [
      G('minecraft:sea_lantern', '海晶灯', 4),
      G('minecraft:prismarine', '海晶石', 16, 10),
      G('minecraft:granite', '花岗岩', 16, 10),
    ],
  },
  end: {
    name: '末地', verified: true,
    condition: '须在末地进行',
    groups: [
      G('goety:void_block', '虚空块', 16, 10),
      G('minecraft:end_stone_bricks', '末地石砖', 64, 12),
      G('minecraft:purpur_block', '紫珀块', 32, 10),
    ],
  },
  /* 启示录相关：图鉴有配方（master_forge 30 / te_magic 6 / the_end 1），
     但 MC 百科环境表未查到确切口径——只标注未核验，不编方块。 */
  master_forge: { name: '大师锻造', verified: false, condition: '环境需求数据未核验（启示录类型）', groups: [] },
  te_magic: { name: '启示录魔法', verified: false, condition: '环境需求数据未核验（启示录类型）', groups: [] },
  the_end: { name: '终焉', verified: false, condition: '环境需求数据未核验（启示录类型）', groups: [] },
  /* MC 百科环境表有、图鉴数据无对应 craftType：预置数据，页面无配方入口。 */
  prophecy: {
    name: '预言', verified: true, noRecipeData: true,
    condition: '蜡烛须点燃（图鉴数据暂无此 craftType 配方，仅预置环境数据）',
    groups: [
      G('goety:crystal_ball', '水晶球', 1),
      G('minecraft:candle', '蜡烛', 16, 10, '须点燃'),
      G('minecraft:skeleton_skull', '骷髅头颅', 1),
    ],
  },
  overgrowth: {
    name: '增生', verified: true, noRecipeData: true,
    condition: '在丛林群系可免环境方块；否则须备齐下列方块（图鉴数据暂无此 craftType 配方，仅预置环境数据）',
    groups: [
      G('minecraft:oak_leaves', '叶子', 32, 10, '任意叶子，图中以橡树树叶代表'),
      G('goety:overgrown_roots', '增生之根', 16, 10),
      G('minecraft:moss_block', '苔藓块', 16, 10),
    ],
  },
};

export function getRitualEnv(craftType) {
  const key = String(craftType == null ? '' : craftType).trim();
  const def = RITUAL_ENV_DEFS[key];
  return def ? { craftType: key, ...def } : null;
}

/** 组标签文字：数量大只摆代表时写「名称 ×总数（示意摆N个）」。 */
export function envGroupLabel(group) {
  const shown = Math.min(group.shown, group.count);
  return group.name + ' ×' + group.count + (shown < group.count ? '（示意摆' + shown + '个）' : '');
}

/* 外围台地环摆法：基座环半径 6，环境环半径 7.7、底面低半格（台地），
   不遮挡基座与材料标签；每组占一个等分扇区，组内沿弧等距。 */
export const ENV_RING_RADIUS = 7.7;
export const ENV_RING_Y = -0.45;

export function envPlacements(def) {
  const groups = (def && def.groups) || [];
  const items = [];
  const anchors = [];
  if (!groups.length) return { radius: ENV_RING_RADIUS, items, anchors };
  const sector = (Math.PI * 2) / groups.length;
  const start = (218 * Math.PI) / 180 - sector / 2; // 第一组居中于场景后方
  groups.forEach((group, gi) => {
    const shown = Math.min(group.shown, group.count);
    const center = start + sector * (gi + 0.5);
    const step = Math.min((sector * 0.88) / Math.max(shown, 1), (10.5 * Math.PI) / 180);
    for (let i = 0; i < shown; i++) {
      const a = center + (i - (shown - 1) / 2) * step;
      items.push({
        group, groupIndex: gi, index: i, angle: a,
        pos: [Math.sin(a) * ENV_RING_RADIUS, ENV_RING_Y, Math.cos(a) * ENV_RING_RADIUS],
      });
    }
    anchors.push({
      group, groupIndex: gi,
      pos: [Math.sin(center) * ENV_RING_RADIUS, ENV_RING_Y, Math.cos(center) * ENV_RING_RADIUS],
    });
  });
  return { radius: ENV_RING_RADIUS, items, anchors };
}

/* --------------------------------------------------------------------------
   补建模：现有模型集未覆盖的原版环境方块，自实现 elements 形状 +
   图鉴图标贴图近似（src 标注「近似」）。已覆盖的（书架/熔炉/铁砧/goety
   方块等）复用 item3d 分片与 hall 数据，不在此重复。
   soul_fire / sea_lantern 图标是动画条图，贴图为首帧裁剪图
   （item3d-assets/minecraft/block/ 下新增两张）。
   -------------------------------------------------------------------------- */
function approx(id, name, tex, els) {
  return {
    id, name, t: 'e', tex: [tex],
    els: els.map(([f, t]) => [f, t, [[0, 0, null, 0], [1, 0, null, 0], [2, 0, null, 0], [3, 0, null, 0], [4, 0, null, 0], [5, 0, null, 0]]]),
    src: '环境方块补建模：elements 形状自实现 + 图鉴图标贴图近似（非原版模型）',
    origin: 'ritual-env',
  };
}
const icon = (n) => 'icons/minecraft/' + n + '.png';
const CUBE = [[0, 0, 0], [16, 16, 16]];

export const ENV_APPROX_MODELS = {
  'minecraft:ladder': approx('minecraft:ladder', '梯子', icon('ladder'), [[[1, 0, 7], [15, 16, 9]]]),
  'minecraft:rail': approx('minecraft:rail', '铁轨', icon('rail'), [[[0, 0, 0], [16, 1, 16]]]),
  'minecraft:carved_pumpkin': approx('minecraft:carved_pumpkin', '雕刻南瓜', icon('carved_pumpkin'), [CUBE]),
  'minecraft:stone_brick_slab': approx('minecraft:stone_brick_slab', '石砖台阶', icon('stone_brick_slab'), [[[0, 0, 0], [16, 8, 16]]]),
  'minecraft:potted_poppy': approx('minecraft:potted_poppy', '盆栽虞美人', icon('potted_poppy'), [[[3, 0, 3], [13, 16, 13]]]),
  'minecraft:lava_cauldron': approx('minecraft:lava_cauldron', '装满熔岩的炼药锅', icon('lava_cauldron'), [[[1, 0, 1], [15, 16, 15]]]),
  'minecraft:enchanting_table': approx('minecraft:enchanting_table', '附魔台', icon('enchanting_table'), [[[0, 0, 0], [16, 12, 16]]]),
  'minecraft:lectern': approx('minecraft:lectern', '讲台', icon('lectern'), [[[2, 0, 2], [14, 16, 14]]]),
  'minecraft:chain': approx('minecraft:chain', '锁链', icon('chain'), [[[5, 0, 5], [11, 16, 11]]]),
  'minecraft:soul_fire': approx('minecraft:soul_fire', '灵魂火', 'item3d-assets/minecraft/block/soul_fire.png',
    [[[7, 0, 0], [9, 16, 16]], [[0, 0, 7], [16, 16, 9]]]),
  'minecraft:smooth_basalt': approx('minecraft:smooth_basalt', '平滑玄武岩', icon('smooth_basalt'), [CUBE]),
  'minecraft:blackstone': approx('minecraft:blackstone', '黑石', icon('blackstone'), [CUBE]),
  'minecraft:smithing_table': approx('minecraft:smithing_table', '锻造台', icon('smithing_table'), [CUBE]),
  'minecraft:deepslate': approx('minecraft:deepslate', '深板岩', icon('deepslate'), [CUBE]),
  'minecraft:ice': approx('minecraft:ice', '冰', icon('ice'), [CUBE]),
  'minecraft:sea_lantern': approx('minecraft:sea_lantern', '海晶灯', 'item3d-assets/minecraft/block/sea_lantern.png', [CUBE]),
  'minecraft:end_stone_bricks': approx('minecraft:end_stone_bricks', '末地石砖', icon('end_stone_bricks'), [CUBE]),
  'minecraft:purpur_block': approx('minecraft:purpur_block', '紫珀块', icon('purpur_block'), [CUBE]),
  'minecraft:candle': approx('minecraft:candle', '蜡烛', icon('candle'), [[[6, 0, 6], [10, 8, 10]]]),
  'minecraft:moss_block': approx('minecraft:moss_block', '苔藓块', icon('moss_block'), [CUBE]),
};
