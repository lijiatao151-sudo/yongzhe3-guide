# 勇者之章Ⅲ v3.11.5 本地图鉴 · 数据契约

`web/data/` 下的自动数据由 `build_data.py` 生成；`accessories.json` 与 `guide.json` 为人工整理的社区资料（见文末）。前端只用 fetch 读这些 JSON，纯静态，无外部依赖。

## data/stats.json
```json
{
  "pack": "勇者之章Ⅲ v3.11.5",
  "builtAt": "2026-12-17 21:07:04",
  "counts": {"items": 18286, "recipes": 13500, "lootTables": 6435, "quests": 2318, "chapters": 26, "groups": 5, "tags": 2145, "icons": 16820, "rituals": 957},
  "namespaces": ["aether", "minecraft", "yuusha", "..."],
  "welcome": {"hot": ["treasurebags:treasure_bag", "yuusha:primordial_pearl", "..."]}
}
```
以上为 2026-12-17 21:07:04 构建的快照；`builtAt` 与 `counts` 以实际 `web/data/stats.json` 为准。`namespaces` 是 371 个物品命名空间的排序数组。`welcome.hot` 是构建时按任务目标/奖励出现次数预计算的 12 个热门物品 id（欢迎页首屏用，不加载 `quests.json`；打开任务页载入 quests 后仍由 `computeHotFromQuests()` 重算，结果同序）。`counts.items / recipes / quests / chapters / groups / icons / rituals` 可直接与产物对账；`counts.tags`（2,145）与 `counts.lootTables`（6,435）是 build_data 的全量扫描口径——`data/tags.json` 只导出其中展开后仍有物品成员的 1,358 个物品标签（物品详情里引用了其中 1,253 个），配方原料里的 614 个 `#` 标签另由 `tag_names.json` 给出中文名；产物里能反查到 6,249 个不同 loot tableId（详见 `docs/数据校验报告.md` 2-8）。

## data/index.json  （搜索索引）
```json
{
  "items": [
    ["minecraft:stone", "石头", "minecraft", "icons/minecraft/stone.png", "shi tou"],
    ["yuusha:imperial_claymore", "帝王克雷莫尔", "yuusha", "", ""]
  ]
}
```
数组顺序固定为 `[id, 中文名(已去颜色代码), 命名空间, 图标相对路径, 拼音搜索字段]`；图标缺失时为空字符串。
第 5 列为可选的 `py`：`|` 分隔的读音组合，组合内以小写空格分音节，例如 `zuan shi`、`zhang gong|chang gong`；没有拼音（纯符号/非中英文名）时为空串，旧数据缺这一列时前端回退为仅中文名/ID 搜索。由 `build_data.py` 的可选依赖 `pypinyin` 生成（长名字/过多多音字只保留默认读音，最多 8 种组合）。
`items` 数组顺序不定。当前约 2.86 MiB（3,000,259 字节，2026-12-17 00:14 构建；随物品名更新会略变，以实际文件为准）。图标文件名统一以 `.png` 结尾（16,820 个中 15 个源文件内容实为 GIF89a，见 `docs/数据校验报告.md` 3-5 / W1）。

## data/tags.json 与 data/tag_names.json  （标签原料）
`data/tags.json` 是 `{标签id: [成员物品id...]}`；顶层标签 id **不带 `#`**（例如 `"forge:ingots/iron"`），成员是展开递归子标签后的最终物品 id（只收 index 里存在的物品）。当前 1,358 个标签键（仅含有物品成员的物品标签；`counts.tags` 2,145 是包含方块 / 实体等所有类别的全量标签数，两者口径不同）。`data/tag_names.json` 是 `{"#标签id": "中文名"}`（键带 `#`），当前 614 条，正好对应配方原料里用到的 614 个 `#` 标签（G1 新增 11 条无官方 lang 的自拟中文名）；没有翻译的标签时前端回退显示原始 id。

## data/namespaces.json  （命名空间中文显示名）
`{命名空间id: "中文名"}`，当前 371 条，命名空间下拉与物品详情都用它显示中文名；缺项时回退原 id。

## data/items/<namespace>.json  （物品详情，按命名空间分片）
```json
{
  "minecraft:stone": {
    "name": "石头",
    "id": "minecraft:stone",
    "ns": "minecraft",
    "icon": "icons/minecraft/stone.png",
    "tags": ["minecraft:mineable/pickaxe", "minecraft:stone_bricks"],
    "madeBy": ["minecraft:stone"],
    "usedIn": ["minecraft:stone_bricks", "..."],
    "loot": [["block", "minecraft:stone", "石头", "minecraft:blocks/stone"]],
    "quests": ["2F1E9E09EF5C5478"]
  }
}
```
- `tags`: 物品标签 id（不带 `#`），可能很多，最多给 24 个。
- `madeBy`: 产出该物品的配方 uid 数组，在 recipes.json 里查。
- `usedIn`: 以该物品为原料的配方 uid 数组（可能很大，前端记得“展开全部”）。
- `loot`: `[kind, sourceId, sourceName, tableId]`
  - kind = `"block"` 破坏方块掉落 / `"entity"` 实体掉落 / `"chest"` 箱子战利品 / 其它（如 `"gameplay"`）。前端按中文分类徽标展示（未知 kind 兜底显示「其他来源」），原始 kind 只放进 title / data-kind 属性。
  - sourceId 如 `"minecraft:zombie"`；sourceName 是中文名（已去颜色代码）。
  - tableId 是战利品表 id，如 `"minecraft:entities/zombie"`。
- `quests`: 任务 id 数组。quests.json 的 `quests` 里查。
- 某个字段没有内容时给 `[]`。

## data/recipes.json  （全部配方，uid → 配方）
```json
{
  "minecraft:oak_planks": {
    "t": "minecraft:crafting_shapeless",
    "s": "工作台（无序）",
    "o": [["minecraft:oak_planks", 4]],
    "i": [[["minecraft:oak_log"], 1]],
    "g": ["# #"],          // 仅有序配方有：pattern 行（可含空格）。非有序配方没有此字段
    "k": {"#": ["minecraft:oak_log"]},   // 仅有序配方有：字符 → 备选原料 id 数组
    "src": "ct"            // 可选：来自 CraftTweaker 脚本时出现
  }
}
```
- `t`: 配方 type。
- `s`: 中文机器/工作站名称，如 `工作台`, `熔炉`, `切石机`, `锻造台`, `仪式`；构建时优先采用 `labels_zh.json` 的 `recipeTypes` 翻译，没有映射时才回退 type。
- `o`: 产出 `[itemId, count]` 数组（一般 1 个；farmersdelight:cutting 可能有多个）。
- `i`: 原料列表。每项 `[备选id数组, 数量]`；备选里可能是以 `#` 开头的标签 id，如 `"#forge:ingots/iron"`（表示任意铁锭），前端要能优雅显示标签名并说明“任意铁锭”。数量是该原料在整个配方中需要的总次数。
- `g` / `k`: 仅 shaped 配方。`g` 是一行一个字符串，`k` 把字符映射到备选 id 数组（字符 `" "` 不在 k 里）。
- 前端显示配方时：优先用 g/k 画 3×3 网格（实际最大宽度可能 4×4，按 g 的尺寸），下方再列原料清单；非 shaped 用 i 列表。
- recipes.json 会常驻内存（约 3–6MB），在第一次打开物品详情时按需 fetch 一次。

## data/quests.json
```json
{
  "groups": [{"id": "4D78AB976801888E", "title": "魔术回路", "order": 1, "chapters": ["6", "6D8EE37DEE226164"]}],
  "chapters": [
    {"id": "6", "file": "6", "group": "4D78AB976801888E", "title": "咒法", "icon": "icons/minecraft/...", "order": 1,
     "quests": ["2F1E9E09EF5C5478", "..."]}
  ],
  "quests": {
    "2F1E9E09EF5C5478": {
      "id": "2F1E9E09EF5C5478",
      "c": "6",
      "t": "做完这俩任务即可",
      "sub": "",
      "d": ["描述第一行（可能带 &6 等颜色代码）", "第二行"],
      "deps": ["705D07861C3ABC1B"],
      "tasks": [{"ty": "item", "item": "minecraft:iron_ingot", "count": 16, "text": "铁锭"}],
      "rewards": [{"ty": "item", "item": "yuusha:...", "count": 1}],
      "x": 1.5, "y": -2.0
    }
  }
}
```
- `title`/`sub`/描述里可能有 Minecraft 格式代码：`&6`, `&l`, `&r`, `§a` 等；前端做简单解析（颜色 + 粗体），不要当 HTML 直接 innerHTML（先转义文本再转换）。
- 描述里可能出现 `{@pagebreak}`（FTB 分页符），可显示成细分隔线或忽略。
- `d` 没有描述时为 `[]`；`sub` 无则 `""`。
- `t` 是构建时算好的纯文本标题（已去颜色代码）：优先 quest title，其次任务物品名，再次副标题/描述首行。
- tasks 的 `ty` 可能是 `item` / `kill` / `advancement` / `checkmark` / ...；没有 `item` 的任务前端用 `text` 显示，别崩。
- rewards 当前主要解析 item 类型（`{"ty":"item","item":"id","count":1}`），其它奖励可能缺失（只给 `{"ty":"random"}` 之类，没有 item）。前端只显示有 item 的；没有 item 的可显示“随机奖励”。
- `chapters[].icon` 是相对 web 根的图标路径或空字符串。`chapters[].quests` 是任务 id 数组。

## data/progress.json  （存档进度；来自保存文件，构建/刷新生成）
```json
{
  "save": "枪线",
  "updatedAt": "2026-12-17 00:17:10",
  "completed": ["4EABF5BDEB72041C", "1C47A8B5A91307FF"],
  "completedCount": 797,
  "matchedCompletedCount": 382,
  "total": 2318
}
```
以上是 2026-12-17 00:14 构建后的快照；`completed` 实际 797 条（其中 415 条不在当前任务集里，见 README「已知限制」），示例只写前两条，`completedCount` 才是数组长度。`matchedCompletedCount` 是 `completed` 中仍存在于 `quests.json` 的任务数（当前 382），供欢迎页在未加载 `quests.json` 时显示与旧版一致的「382 / 2,318」；载入 quests 后仍按原逻辑重算。`updatedAt` 每次构建或「刷新存档进度」都会更新；`total` 等于 `quests.json` 的任务数（当前 2,318）。
存档里 `completed` 键为 quest id，表示已完成。前端用 `Set(completed)` 给任务/章节进度打勾；`completed` 可能包含 quests.json 里不存在的 id（忽略）。存档里的 claimed 等别的信息不需要。

## data/badges.json  （列表快捷标记）
`{itemId: [有合成 0/1, 有掉落 0/1]}`，当前 18,286 个键（与 index 一一对应）。第 1 位表示该物品出现在某条配方的产出里（`madeBy` 非空），第 2 位表示它有掉落来源（`loot` 非空）；只是标记，不是数量。前端据此在列表 / 搜索结果的物品名旁显示「合成」「掉落」小徽标，缺项时忽略。

## data/accessories.json  （社区饰品推荐，人工整理，非自动生成）
前端「饰品推荐」页渲染；文件缺失或字段不全时兜底不崩。主要字段：
- `title` `subtitle` `version` `updatedAt` `generatedAt` `note` `disclaimer`
- `sources`: `[{id, title, url, version, type, credibility, note, accessed}]`
- `routes`: `[{id, name, confidence, sourceIds, tags, summary, versionNote, stages:[{name, items:[{id?, name, slot?, why}], tips:[...]}]}]`（11 条流派）
- `generalTips`: 字符串数组
- `slotGuide`: `[{slot, note?, items:[{name, id?}]}]`（60 条栏位表，解析自社区帖）

## data/guide.json  （社区流程攻略，人工整理，非自动生成）
- `title` `note` `sources:[{title, url}]`
- `phases`: `[{name, subtitle, goals:[...], tips:[...], items:[{id?, name, why}]}]`（8 个阶段）
来源为文章 URL 列表；note 标注了版本差异与不确定项。`items[].id` 均可落回 index。

## data/rituals.json  （仪式摆放考据，G1 新增；由 build_data.py 调用 ritual_build.py 自动生成）

只收录 type id 名含 `ritual` / `altar` / `infusion` 的配方（15 个类型、957 条）以及逐条可追溯的证据；不是游戏机制全集。`excluded` 另记了 9 个语义相关但未纳入的候选（G3）。`docs/仪式摆放考据.md` 是这些结论的正文；`docs/验收/g1_ritual_data_check.py` 是机器契约测试。

```json
{
  "schemaVersion": "g1.0",
  "pack": "勇者之章Ⅲ v3.11.5",
  "edition": "Minecraft 1.20.1 Forge · 勇者之章Ⅲ v3.11.5",
  "builtAt": "2026-12-16",             // 数据快照日
  "generatedAt": "2026-12-17 21:07:04",
  "verifiedAt": "2026-12-16",
  "coordinateNote": "坐标单位为方块格；[0,0,0] 是主祭坛/触发器所在方块格，世界原点取其底部中心：方块占 x,z∈[-0.5,0.5]、y∈[0,1]；+X=东，+Y=上，+Z=南，北=-Z。slot.coord 为 null 表示没有可考的固定坐标（free/unknown）。fixed 坐标已换算到相对主祭坛/核心方块；free 不给出坐标。所有朝向字段：north=北(-Z)，east=东(+X)，south=南(+Z)，west=西(-X)，up=上(+Y)，down=下(-Y)，any=朝向不限，unknown=未考证。",
  "evidenceGrades": {"A": "本包 1.20.1 原始 JSON / jar 字节码或源码 / 本包实测截图。", "B": "同版本官方文档或官方源码说明。", "C": "其它版本 wiki / 社区线索 / 未安装模组的资料，仅作线索。", "unknown": "没有足够 A/B 证据，明示未知。"},
  "typeCount": 15,
  "recipeCount": 957,
  "types": {"goety:ritual": {}},
  "recipes": {"goety:abyss_crown": {}},
  "evidence": {"EV-GOETY": {}},
  "excluded": [{"id": "goety:brazier", "count": 9, "reason": "..."}]
}
```

- `types[typeId]`：`name`、`placementClass`（`fixed` 固定坐标 / `free` 自由摆放 / `environment-only` 仅环境条件、无站位坐标 / `none` 无空间摆放 / `unknown` 证据不足）、`placementLabel`、`oneLine`、`eligibleFor3D`、`structure`、`range`、`mainItem`、`order`、`facing`、`environment`（字符串数组）、`steps`（字符串数组）、`limits`（字符串数组）、`evidenceRefs`、`evidenceGrade`、`id`、`mod`、`count`（实际 recipe 条数）。`type.count` 之和 = `recipeCount` = `recipes` 的实际条数。
- `recipes[recipeId]`：`id`、`type`、`typeName`、`mod`、`name`、`outputs`、`sourceFile`、`sourceEntry`、`raw`（原始配方 JSON，保留 JSON 原值）、`rawConditions`（若原始配方有加载条件）、`steps`、`slots`、`environment`、`evidenceGrade`、`evidenceRefs`、`lastVerified`、`applicableVersion`、`notes`。
  - `outputs` 是对象数组：`kind` ∈ `item` / `mob` / `structure` / `other`；有 `id`、`name`、`count`、`role`；mob 还保留 `offset` / `spread` / `data` 等原始字段，`count` 可能为 null；这不是摆放坐标。
  - `slots[]`：`slotId`、`role`、`coord`（`[x,y,z]` 相对原点，可为 null；[0,0,0] 表示原点方块）、`layer`（coord 的 y；可为 null）、`candidates`（物品/tag id 数组，至少 1 个）、`count`（正整数）、`facing`（`north|east|south|west|up|down|any|unknown`）、`constraint`（`fixed|free|suggested|unknown`）、`note`、`evidenceRefs`；可选 `orientation`（多朝向候选：`east|north|south|west`）与 `tagMembers`（`{ "#tag": [展开后的成员] }`，空数组表示本包未展开/无成员）。
  - 固定槽必须有 `coord`、`layer == coord[1]`、`constraint="fixed"`；free/unknown 的 `coord` 必须为 null，unknown 的 `layer` 为 null、`facing="unknown"`。`suggested` 不受 fixed 强制。`evidenceGrade` 为 `A|B|C|unknown`；`fixed` 槽要求 A/B 级证据。
  - 坐标取整：固定机械槽位是**方块相对坐标**（例如 TLM 东向的 `[2,-1,-3]` 表示相对四方神龛核心向东 +2、下 1、北 3）。没有坐标时显示“任选基座（共 N 个可选位）”等由 `placementClass` / `range` 推导的文字，不画箭头，不编造坐标。
- `evidence[evidenceId]`：`id`、`grade`、`claim`、`source`、`locator`、`verifiedAt`（`YYYY-MM-DD`）、`appliesTo`；可带 `method` / `url` / `notes`。`recipes[].evidenceRefs` / `slots[].evidenceRefs` 必须能解析到这里。
- `excluded[]`：`{id, count, reason}`，是 G1 明确未纳入的候选，不进 `types`/`recipes` 计数。
- `#/rituals` 只加载 `rituals.json` 渲染类型筛选和列表；`#/ritual/<urlencoded recipeId>` 是该条的详情页（数据来自 `rituals.json`，含槽位清单、证据等级、来源、最后核验日期）。G2 的 3D 视图必须只在进入 `#/ritual/...` 后按需加载重型库。
- `rituals.json` 全量约 3.79 MB，首页/图鉴页不得整包加载。

## 前端页面（web/index.html + app.js + style.css）
- 顶部品牌 + 十个标签页：`工作台`、`物品图鉴`（默认）、`任务路线`、`规划台`、`仪式厅`、`路线指南`、`收藏`、`数据健康`、`饰品推荐`、`关于`；右上角「搜索 / Ctrl K」打开全局命令面板。
- hash 路由：`#/`、`#/item/<urlencoded id>`、`#/quests`、`#/quests/<chapterId>`、`#/quests/<chapterId>/<questId>`、`#/accessories`、`#/guide`、`#/about`、`#/rituals`、`#/ritual/<urlencoded recipeId>`；兼容旧写法 `#/quests?quest=<questId>`。
- 列表用 `data/badges.json`（`{itemId:[有合成 0/1, 有掉落 0/1]}`）显示快捷标记，缺失时忽略；徽标在首次实际筛选时按需加载，欢迎页首屏不载入 `badges.json`。
- 物品图鉴：搜索框（中文名/英文 id/拼音全拼或首字母均可，实时过滤；读 index 第 5 列）、命名空间 filter 下拉（中文名来自 namespaces.json，可选 “全部”）、结果列表（分页/加载更多，避免一次渲染 18286 行卡顿）、每条显示图标 + 名称 + 快捷标记（raw id 不显示在卡片主视图，仅存于 `li.item-card[data-id]`，仍可用英文 id 搜索）。输入为空时显示欢迎区：数据概览统计 + 存档进度概览 + 最近查看（localStorage）。
- 点击物品 → 详情（hash 路由 `#/item/<id>`）：
  - 头部：大图标、名称、命名空间、标签；物品 ID（可复制）与名称原文（仅当与显示名不同时列出）收在默认折叠的「查看数据 ID」区（`details#detail-idfold`，含 `#detail-id` 与复制按钮），默认不显示 raw ID；当前 18,286 件物品名已全部中文化（仅 `minecraft:tnt` 的 `TNT` 为官方名、照常显示），此区通常只列 ID；
  - “怎么获得”：madeBy 配方卡片（中文配方类型徽标 + 中文导语；shaped 用 g/k 画网格、图例与逐行摆法，其它配方列 o/i 原料；原料可点击跳转；`#` 标签原料可点开成员浮层，读 tags.json / tag_names.json；原始 uid / 类型 `t` 与产出、原料、图例 raw id 收在默认折叠的「查看数据 ID」里；未知配方、缺符号都有中文兜底）+ loot 来源列表（按 kind 分类图标/徽标：方块/实体/箱子…）；都没有就显示提示；
  - “用于”：usedIn 配方（折叠，默认显示前 5 个）；
  - “相关任务”：quests 的标题列表 + 可跳到任务页并定位；
  - 返回/关闭。
- 任务路线：左侧分组 → 章节树（完成数/总数 progress bar）；顶部全局进度。右侧：选中章节的 quest 列表（搜索、筛选“未完成”），显示完成状态、标题/小标题、目标（图标+名字+数量）、前置任务、奖励、描述（解析 MC 颜色码）。点击展开/折叠。“下一步推荐”找前置都完成、自己未完成的任务。进度来自 progress.json；`POST ./api/refresh-progress` 刷新（失败只提示，不阻塞）。
- 饰品推荐：`accessories.json` → 流派路线（阶段 → 物品卡片）+ `slotGuide` 全栏位表 + generalTips。
- 路线指南：`guide.json` → 8 阶段时间线（goals / tips / items）+ 来源。
- 关于：数据来源、统计、构建时间、免责声明、使用说明。
- 视觉：深色、有幻想/像素感，用系统字体；不使用任何外链。响应式（窗口 ≥1024 宽体验最好，窄屏也不崩）。
- 无需登录、无需 npm install、无构建步骤；现代浏览器即可。

## 运行
- 由 `server.mjs` 托管的纯静态站（URL 默认 http://127.0.0.1:8765） — 用相对路径 fetch `./data/...`。前端不要用绝对路径 `/data`（考虑深层路由），使用相对路径或 `new URL('data/index.json', location.href)`。
- hash 路由（`#/item/...` 等）由前端自己实现；页面刷新后要能还原。

## G4 冒险终端（本地状态 / 规划器契约）

G4 新增路由：`#/workbench`、`#/planner`、`#/favorites`、`#/health`、`#/search?q=<urlencoded>`，以及全局命令面板（Ctrl/⌘+K，不是独立路由）。旧路由全部保留。

### 浏览器本地存储（只存本机，不随站点上传）

| key | 类型 | 含义 |
|---|---|---|
| `yz3.favorites.v1` | `string[]` | 收藏物品 id 数组 |
| `yz3.favorites.notes.v1` | `Record<itemId,string>` | 收藏笔记 |
| `yz3.g4.search-history.v1` | `string[]` | 命令面板 / 搜索最近词 |
| `yz3.recent.v1` | `string[]` | 最近查看物品 id |
| `yz3.planner-plans.v1` | `object[]` | 保存的规划方案（含名称、目标、库存、策略、结果快照） |
| `yz3.planner-draft.v1` | `object` | 规划台当前草稿 |
| `yz3.planner-inventory.v1` | `Record<itemId,number>` | 规划台库存 |
| `yz3.planner-strategy.v1` | `"first"\|"most-output"\|"min-deficit"` | 配方选择策略 |
| `yz3.g4.onboarded.v1` | `"1"` | 工作台首次引导已关闭 |
| `y3.ritual-planner-inbox` | `object` | 3D 仪式台 → 规划台的一次性材料清单（消费后删除） |

「我的数据」导出为 JSON 聚合（`favorites` / `notes` / `plans` / `recent` 等），导入先校验结构，失败只提示、不覆盖。导出不含游戏存档本体，也不含服务器路径。

### `web/js/planner-core.js`（UMD，`window.Y3PlannerCore`；Node 可 `require`）

- `buildRecipeIndex(recipes, tags)`：把 `recipes.json` 的 `{t,s,o,i}` 与 `tags.json` 归一化为可复用只读索引；WeakMap 缓存同一 `recipes` 对象。
- `plan({targets, inventory, recipes, tags, options})`：返回 `schema:'y3.planner.plan/v1'` 的计划对象。
  - `targets`：`[{id,qty}]`（也接受 tuple / string / map / `{item,qty}`）；`inventory`：`{itemId: qty}`。
  - 返回字段：`feasible`、`tree`、`needs[{id,qty}]`、`missing[{id,qty,reason}]`（`no-recipe|base-shortage|unresolved-tag|cycle|limit`）、`cycles[{path,qty}]`、`steps[{order,nodeId,itemId,recipeId,crafts,blocked,station,type,inputs,outputs}]`、`crafts{recipeId:count}`、`probability[]`、`alternatives[]`、`candidateChoices[]`、`chosen{}`、`base[]`、`surplus[]`、`unresolvedTags[]`、`inventoryUsed{}`、`inventoryLeft{}`、`warnings[]`。
  - `steps` 为后序（原料先于成品），包含 `blocked` 步骤；`feasible:false` 时仍给全量计划。`probability[]` 是**期望模型**，无 `pityEvery` 时 `worstCaseCrafts:null` 并明确 warning「不是必得」「无保底」「最坏尝试次数无上限」。
  - `alternatives[].options` 为 `{recipeId,type,station,outputs,inputs,pityEvery?}`；切换写 `choices.recipes[itemId]=recipeId`。`candidateChoices[].options` 为 itemId 字符串数组；切换写 `choices.candidates[key]=itemId`（单 tag 时 key 为 `#tag`，否则 `recipeId#index`）。
  - 纯函数、不修改入参；同一输入两次输出 JSON 完全一致。`options` 支持 `strategy`（`first|most-output|min-deficit`）和 `limits`（`maxDepth/maxNodes/maxCrafts`）。
- 规划台 UI 另外使用 `web/js/g4-terminal.js` 的 DOM 与事件；3D 仪式台只通过 `localStorage` 的一次性 inbox 交接，不直接调用规划器。

验收：`docs/验收/g4_planner_core_test.mjs`（302 断言）与 `docs/验收/G4-全终端验收报告.md`。

## G5 主题 / PWA / 无障碍契约

### 主题

- `document.documentElement.dataset.theme`：`dark`（默认）| `light`；`color-scheme` 同步。
- `localStorage['yz3.theme']`：`'dark'` | `'light'`。用户手动选择后记忆；无值或非法值跟随 `prefers-color-scheme: light`，否则 dark。
- `<meta name="theme-color">`：dark `#0a0e18`、light `#f3eee2`（与 body 背景一致）。
- `window.Y3Theme = { get(), set(theme), toggle(), init() }`；`#theme-toggle` 的 `aria-pressed` 表示浅色是否开启；切换时派发 `yz3:themechange` 事件。
- `web/theme-light.css` 只在 `html[data-theme="light"]` 下生效；`web/style.css` / `web/g4.css` 的默认值为深色。

### PWA

- `web/manifest.webmanifest`：`name` 勇者之章Ⅲ · 图鉴、`short_name` 勇者之章Ⅲ、`display` standalone、`start_url` ./、`scope` ./、`theme_color` #0a0e18、`background_color` #070a13；3 个本地图标（`web/icons/pwa/icon-192.png` any、`icon-512.png` any、`icon-maskable-512.png` maskable）。
- `web/sw.js`：`SW_BUILD = '2026-12-19.4'`；`yz3-shell-<SW_BUILD>` 预缓存 12 个 shell 文件（`index.html`、`style.css`、`theme-light.css`、`g4.css`、`app.js`、`js/g4-terminal.js`、`js/planner-core.js`、`js/pwa.js`、`manifest.webmanifest`、`icons/pwa/icon-192.png`、`icon-512.png`、`icon-maskable-512.png`），`yz3-runtime-<SW_BUILD>` 为同源数据运行时缓存；导航 network-first，shell cache-first；`/api/*` 永不缓存；离线且未缓存时返回 503 与可读错误，页面显示错误态与重试。
- `web/js/pwa.js`：`window.load` 后空闲注册 `./sw.js`，不抢首屏；提供只读探针 `window.Y3PWA`；离线提示条 `#pwa-offline-banner`（`role=status`）。
- 改动 shell 文件时必须同步 `SHELL_ASSETS` 并递增 `SW_BUILD`；`g5_pwa_check.mjs` 会断言 shell 缓存完整、无多余、版本化。

### 性能 / 无障碍 / 视觉回归

- 性能门禁阈值（`g5_perf_check.mjs`）：冷启动 LCP ≤ 1200 ms、冷启动 load ≤ 1500 ms、warm 首屏 ≤ 500 ms、CLS ≤ 0.05、长任务 ≤ 150 ms、搜索 p50 ≤ 100 ms / p95 ≤ 300 ms、JS 堆 ≤ 200 MB、3D 首次可交互 ≤ 1500 ms、3D 代码 Gzip ≤ 300 KB；进入 3D 前 0 个 3D 请求（实测数字见 G5 报告）。
- 无障碍：唯一可见 h1（加载 / 空 / 错误态可 WARN）、标题层级不跳级、Tab 顺序与可见 `:focus-visible`、对比度 ≥ 4.5:1（浅色主题同样）、移动端触控目标 ≥ 44 px（未达记 WARN）。
- 视觉回归基线在 `docs/验收/artifacts/g5/visual/baseline/`：64 张（10 条主路由 + 6 个状态场景，每个 2 主题 × 2 视口）；重定基线必须记录并评审。比对只掩码「更新于 <时间>」类易变时间戳，其余文本逐字比较；像素差异阈值 < 0.2%。

验收：`docs/验收/g5_full_run.mjs`（16 步 + 18 项静态断言）、`docs/验收/G5-全量验收报告.md`。
