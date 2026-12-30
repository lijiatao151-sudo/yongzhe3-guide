/*!
 * Y3 Planner Core v1.0.0 — G4 合成规划台纯核心
 * UMD: browser -> window.Y3PlannerCore, Node -> module.exports
 * 无依赖 / 无 DOM / 无 localStorage / 同步纯函数（除内部只读索引缓存）。
 *
 * 主入口：Y3PlannerCore.plan(input)（也支持位置参数 plan(targets, inventory, recipes, options)）
 * 详见 _g2_tmp/planner_core_api.md
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.Y3PlannerCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var VERSION = '1.0.0';
  var PLAN_SCHEMA = 'y3.planner.plan/v1';
  var INDEX_SCHEMA = 'y3.recipe-index/v1';
  var AIR = 'minecraft:air';

  var DEFAULTS = {
    maxNodes: 20000,
    maxDepth: 100,
    maxCrafts: 1000000
  };

  /* ------------------------------------------------------------------ */
  /* small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isIdx(v) {
    return !!v && typeof v === 'object' &&
      (v.__y3PlannerIndex === true || (v.schema === INDEX_SCHEMA && !!v.byId && !!v.byOutput));
  }
  function warn(state, text) {
    if (!state.warnSet[text]) {
      state.warnSet[text] = true;
      state.warnings.push(text);
    }
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : NaN; }
  function ceilInt(n) { return Math.ceil(n - 1e-9); }
  function arrClone(a) { return Array.isArray(a) ? a.slice() : []; }

  /* ------------------------------------------------------------------ */
  /* tag helpers                                                         */
  /* ------------------------------------------------------------------ */

  function tagRoot(tags) {
    if (!isObj(tags)) return null;
    if (isObj(tags.tags) && !hasOwn(tags, 'minecraft:planks')) return tags.tags;
    return tags;
  }

  /** resolve '#name' (or 'name') -> [itemId,...] or null when unresolved/empty */
  function resolveTag(tags, tag) {
    var root = tagRoot(tags);
    if (!root || typeof tag !== 'string') return null;
    var seen = Object.create(null);
    function walk(t) {
      var name = t.charAt(0) === '#' ? t.slice(1) : t;
      if (seen[name]) return [];
      seen[name] = true;
      var v = null;
      if (hasOwn(root, name)) v = root[name];
      else if (hasOwn(root, '#' + name)) v = root['#' + name];
      if (!Array.isArray(v)) return null;
      var out = [];
      for (var i = 0; i < v.length; i++) {
        var m = v[i];
        if (typeof m !== 'string' || !m) continue;
        if (m.charAt(0) === '#') {
          var sub = walk(m);
          if (sub) for (var j = 0; j < sub.length; j++) if (out.indexOf(sub[j]) < 0) out.push(sub[j]);
        } else if (out.indexOf(m) < 0) out.push(m);
      }
      return out.length ? out : null;
    }
    return walk(tag);
  }

  /* ------------------------------------------------------------------ */
  /* recipe normalization + index                                        */
  /* ------------------------------------------------------------------ */

  function normCandidates(cands) {
    var out = [];
    if (typeof cands === 'string') cands = [cands];
    if (!Array.isArray(cands)) return out;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (typeof c !== 'string' || !c) continue;
      if (c === AIR || c === 'air') continue;
      if (out.indexOf(c) < 0) out.push(c);
    }
    return out;
  }

  function normInputs(raw) {
    var list = null;
    if (Array.isArray(raw)) list = raw;
    else if (raw && typeof raw === 'object') list = raw; // tolerate single object
    if (!list) return [];
    var seq = Array.isArray(list) ? list : [list];
    var out = [];
    for (var i = 0; i < seq.length; i++) {
      var e = seq[i];
      var cands = null, cnt = 1;
      if (Array.isArray(e)) {
        cands = e[0];
        if (e.length > 1 && e[1] != null) cnt = e[1];
      } else if (typeof e === 'string') {
        cands = [e];
      } else if (isObj(e)) {
        if (e.candidates != null) cands = e.candidates;
        else if (e.options != null) cands = e.options;
        else if (e.items != null) cands = e.items;
        else if (e.tag != null) cands = [e.tag];
        else if (e.item != null) cands = [e.item];
        else if (e.id != null) cands = [e.id];
        cnt = e.count != null ? e.count : 1;
      }
      var n = num(cnt);
      if (!isFinite(n) || n <= 0) continue;
      cnt = Math.max(1, Math.ceil(n - 1e-9));
      cands = normCandidates(cands);
      if (!cands.length) continue; // minecraft:air / empty -> drop slot
      out.push({ candidates: cands, count: cnt });
    }
    return out;
  }

  function normOutputs(raw) {
    var seq = Array.isArray(raw) ? raw : null;
    if (!seq) return [];
    var out = [];
    for (var i = 0; i < seq.length; i++) {
      var e = seq[i];
      var id = null, cnt = 1, chanceRaw = null;
      if (Array.isArray(e)) {
        id = e[0];
        if (e.length > 1 && e[1] != null) cnt = e[1];
        if (e.length > 2 && e[2] != null) chanceRaw = e[2];
      } else if (typeof e === 'string') {
        id = e;
      } else if (isObj(e)) {
        id = e.id != null ? e.id : (e.item != null ? e.item : e.itemId);
        if (e.count != null) cnt = e.count;
        if (e.chance != null) chanceRaw = e.chance;
        else if (e.probability != null) chanceRaw = e.probability;
      }
      if (typeof id !== 'string' || !id) continue;
      var n = num(cnt);
      if (!isFinite(n) || n <= 0) continue;
      cnt = Math.max(1, Math.ceil(n - 1e-9));
      var obj = { id: id, count: cnt };
      if (chanceRaw != null) {
        var ch = num(chanceRaw);
        if (!isFinite(ch) || ch <= 0) continue; // never drops
        if (ch < 1) obj.chance = ch;
      }
      out.push(obj);
    }
    return out;
  }

  function normalizeRecipe(raw, id) {
    if (!isObj(raw)) return null;
    var rid = id || raw.recipeId || raw.id || raw.key || null;
    if (typeof rid !== 'string' || !rid) return null;
    var type = raw.type != null ? raw.type : raw.t;
    var station = raw.station != null ? raw.station : raw.s;
    var outs = normOutputs(raw.outputs != null ? raw.outputs : raw.o);
    if (!outs.length) return null;
    var ins = normInputs(raw.inputs != null ? raw.inputs : raw.i);
    var rec = {
      recipeId: rid,
      type: typeof type === 'string' ? type : '',
      station: typeof station === 'string' ? station : '',
      outputs: outs,
      inputs: ins
    };
    var pe = raw.pityEvery != null ? raw.pityEvery : raw.pity;
    if (pe != null) {
      var pn = num(pe);
      if (isFinite(pn) && pn >= 1) rec.pityEvery = Math.floor(pn);
    }
    return rec;
  }

  var INDEX_CACHE = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

  function buildRecipeIndex(recipes, tags) {
    if (isIdx(recipes)) return recipes;
    var cacheable = !!recipes && typeof recipes === 'object';
    if (cacheable && INDEX_CACHE && INDEX_CACHE.has(recipes)) {
      var hit = INDEX_CACHE.get(recipes);
      if (tags && !hit.tags) hit.tags = tags;
      return hit;
    }

    var index = {
      __y3PlannerIndex: true,
      schema: INDEX_SCHEMA,
      kind: INDEX_SCHEMA,
      version: VERSION,
      recipes: [],
      byId: Object.create(null),
      byOutput: Object.create(null),
      warnings: [],
      tags: tags || null
    };

    function add(rid, raw) {
      var rec = normalizeRecipe(raw, rid);
      if (!rec) {
        index.warnings.push('INVALID_RECIPE: 配方 ' + String(rid) + ' 缺有效产出，已跳过');
        return;
      }
      if (hasOwn(index.byId, rec.recipeId)) {
        index.warnings.push('DUPLICATE_RECIPE: 配方 id ' + rec.recipeId + ' 重复，保留第一条');
        return;
      }
      index.recipes.push(rec);
      index.byId[rec.recipeId] = rec;
      var seen = Object.create(null);
      for (var i = 0; i < rec.outputs.length; i++) {
        var oid = rec.outputs[i].id;
        if (seen[oid]) continue;
        seen[oid] = true;
        if (!index.byOutput[oid]) index.byOutput[oid] = [];
        index.byOutput[oid].push(rec.recipeId);
      }
    }

    if (Array.isArray(recipes)) {
      for (var i = 0; i < recipes.length; i++) {
        var r = recipes[i];
        if (!isObj(r)) continue;
        add(r.recipeId || r.id || r.key, r);
      }
    } else if (isObj(recipes)) {
      var keys = Object.keys(recipes);
      // 若传的是 buildRecipeIndex 产物但标记丢了，也认出来
      if (isIdx(recipes)) return recipes;
      for (var k = 0; k < keys.length; k++) add(keys[k], recipes[keys[k]]);
    }

    if (cacheable && INDEX_CACHE) INDEX_CACHE.set(recipes, index);
    return index;
  }

  function recipeSummary(r) {
    var s = {
      recipeId: r.recipeId,
      type: r.type,
      station: r.station,
      outputs: [],
      inputs: []
    };
    for (var i = 0; i < r.outputs.length; i++) {
      var o = r.outputs[i];
      var oc = { id: o.id, count: o.count };
      if (o.chance != null) oc.chance = o.chance;
      s.outputs.push(oc);
    }
    for (var j = 0; j < r.inputs.length; j++) {
      s.inputs.push({ candidates: r.inputs[j].candidates.slice(), count: r.inputs[j].count });
    }
    if (r.pityEvery != null) s.pityEvery = r.pityEvery;
    return s;
  }

  /* ------------------------------------------------------------------ */
  /* input normalization                                                 */
  /* ------------------------------------------------------------------ */

  function normalizeTargets(raw, state) {
    var order = [], map = Object.create(null);
    function add(id, qv) {
      if (typeof id !== 'string' || !id) {
        warn(state, 'INVALID_TARGET: 目标缺少有效物品 id，已忽略');
        return;
      }
      var n = num(qv == null ? 1 : qv);
      if (!isFinite(n) || n <= 0) {
        warn(state, 'INVALID_TARGET: 目标 ' + id + ' 的数量 ' + JSON.stringify(qv) + ' 无效（需 > 0），已忽略');
        return;
      }
      var q = ceilInt(n);
      if (Math.abs(n - q) > 1e-9) warn(state, 'TARGET_ROUNDED: 目标 ' + id + ' 数量 ' + n + ' 向上取整为 ' + q);
      if (!hasOwn(map, id)) { map[id] = 0; order.push(id); }
      map[id] += q;
    }
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var e = raw[i];
        if (Array.isArray(e)) add(e[0], e.length > 1 ? e[1] : 1);
        else if (typeof e === 'string') add(e, 1);
        else if (isObj(e)) add(e.id != null ? e.id : (e.item != null ? e.item : e.itemId), e.qty != null ? e.qty : (e.count != null ? e.count : 1));
      }
    } else if (isObj(raw) && (hasOwn(raw, 'id') || hasOwn(raw, 'item') || hasOwn(raw, 'itemId'))) {
      // 单个目标对象 {id, qty} / {item, qty}
      add(raw.id != null ? raw.id : (raw.item != null ? raw.item : raw.itemId), raw.qty != null ? raw.qty : (raw.count != null ? raw.count : 1));
    } else if (isObj(raw)) {
      var ks = Object.keys(raw);
      for (var k = 0; k < ks.length; k++) {
        var v = raw[ks[k]];
        add(ks[k], isObj(v) && v.qty != null ? v.qty : (isObj(v) && v.count != null ? v.count : v));
      }
    } else if (typeof raw === 'string') add(raw, 1);
    var out = [];
    for (var j = 0; j < order.length; j++) out.push({ id: order[j], qty: map[order[j]] });
    return out;
  }

  function normalizeInventory(raw, state) {
    var inv = {};
    function add(id, qv) {
      if (typeof id !== 'string' || !id) return;
      var n = num(qv);
      if (!isFinite(n) || n <= 0) return;
      var q = Math.floor(n + 1e-9);
      if (q <= 0) return;
      if (Math.abs(n - q) > 1e-9) warn(state, 'INVENTORY_FLOORED: 库存 ' + id + ' 数量 ' + n + ' 向下取整为 ' + q);
      inv[id] = (inv[id] || 0) + q;
    }
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var e = raw[i];
        if (Array.isArray(e)) add(e[0], e.length > 1 ? e[1] : 1);
        else if (isObj(e)) add(e.id != null ? e.id : e.item, e.qty != null ? e.qty : e.count);
      }
    } else if (isObj(raw)) {
      var ks = Object.keys(raw);
      for (var k = 0; k < ks.length; k++) {
        var v = raw[ks[k]];
        add(ks[k], isObj(v) ? (v.qty != null ? v.qty : v.count) : v);
      }
    }
    return inv;
  }

  function normalizeBaseItems(raw) {
    var out = Object.create(null);
    function add(x) { if (typeof x === 'string' && x) out[x] = true; }
    if (!raw) return out;
    if (Array.isArray(raw)) { for (var i = 0; i < raw.length; i++) add(raw[i]); }
    else if (typeof raw === 'string') add(raw);
    else if (typeof raw.forEach === 'function' && typeof raw.size === 'number') raw.forEach(add);
    else if (isObj(raw)) { var ks = Object.keys(raw); for (var k = 0; k < ks.length; k++) if (raw[ks[k]]) add(ks[k]); }
    return out;
  }

  function normalizeChoices(raw) {
    var out = { recipes: {}, candidates: {} };
    if (!isObj(raw)) return out;
    var r = raw.recipes || raw.recipe || raw.recipeChoices;
    if (isObj(r)) {
      var kr = Object.keys(r);
      for (var i = 0; i < kr.length; i++) if (typeof r[kr[i]] === 'string') out.recipes[kr[i]] = r[kr[i]];
    }
    var c = raw.candidates || raw.tags || raw.tagItems || raw.candidateChoices;
    if (isObj(c)) {
      var kc = Object.keys(c);
      for (var m = 0; m < kc.length; m++) if (typeof c[kc[m]] === 'string') out.candidates[kc[m]] = c[kc[m]];
    }
    return out;
  }

  var STRATEGY_ALIAS = {
    'first': 'first', 'declared': 'first', 'default': 'first',
    'most-output': 'most-output', 'fewest-crafts': 'most-output', 'max-output': 'most-output',
    'min-deficit': 'min-deficit', 'inventory-first': 'min-deficit'
  };

  /* ------------------------------------------------------------------ */
  /* candidate picking                                                   */
  /* ------------------------------------------------------------------ */

  function candidateInfo(ing, recipe, ingIndex, state, record) {
    var tokens = ing.candidates || [];
    var options = [], tags = [], unresolved = [], seen = Object.create(null);
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (typeof t !== 'string' || !t) continue;
      if (t.charAt(0) === '#') {
        tags.push(t);
        var members = resolveTag(state.tags, t);
        if (members) {
          for (var j = 0; j < members.length; j++) {
            if (!seen[members[j]]) { seen[members[j]] = true; options.push(members[j]); }
          }
        } else unresolved.push(t);
      } else if (!seen[t]) {
        seen[t] = true;
        options.push(t);
      }
    }
    var key = tags.length === 1 ? tags[0] : (recipe.recipeId + '#' + ingIndex);
    var info = {
      key: key, tags: tags, options: options, unresolved: unresolved,
      chosen: null, reason: 'unresolved'
    };

    if (record) {
      for (var u = 0; u < unresolved.length; u++) {
        var tag = unresolved[u];
        warn(state, 'UNRESOLVED_TAG: 配方 ' + recipe.recipeId + ' 第 ' + (ingIndex + 1) + ' 个原料含未解析 tag ' + tag + '（tags 索引无此条目），该候选已忽略');
        var uk = recipe.recipeId + '#' + ingIndex + '#' + tag;
        if (!state.unresolvedMap[uk]) {
          state.unresolvedMap[uk] = { tag: tag, recipeId: recipe.recipeId, ingredientIndex: ingIndex };
          state.unresolvedOrder.push(uk);
        }
      }
    }

    if (options.length) {
      var picks = [];
      picks.push(recipe.recipeId + '#' + ingIndex);
      if (tags.length === 1 && state.choices.candidates[tags[0]] != null) picks.push(tags[0]);
      for (var q = 0; q < tags.length; q++) picks.push(tags[q]);
      var chosen = null, reason = 'first';
      for (var p = 0; p < picks.length; p++) {
        var pk = picks[p];
        if (!hasOwn(state.choices.candidates, pk)) continue;
        var want = state.choices.candidates[pk];
        if (options.indexOf(want) >= 0) { chosen = want; reason = 'override'; break; }
        if (record) warn(state, 'INVALID_CANDIDATE_CHOICE: 配方 ' + recipe.recipeId + ' 第 ' + (ingIndex + 1) + ' 个原料的 choices.candidates[' + JSON.stringify(pk) + ']=' + JSON.stringify(want) + ' 不在候选 ' + JSON.stringify(options) + '，已忽略');
      }
      if (!chosen) chosen = options[0];
      info.chosen = chosen;
      info.reason = reason;
    }

    if (record && (options.length > 1 || tags.length > 0 || unresolved.length > 0)) {
      var ck = recipe.recipeId + '#' + ingIndex;
      if (!state.candMap[ck]) {
        state.candMap[ck] = {
          key: key,
          recipeId: recipe.recipeId,
          ingredientIndex: ingIndex,
          tags: tags.slice(),
          options: options.slice(),
          chosen: info.chosen,
          reason: info.reason,
          unresolvedTags: unresolved.slice()
        };
        state.candOrder.push(ck);
      }
    }
    return info;
  }

  function firstCandidateItem(ing, state) {
    var tokens = ing.candidates || [];
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (typeof t !== 'string' || !t) continue;
      if (t.charAt(0) === '#') {
        var ms = resolveTag(state.tags, t);
        if (ms && ms.length) return ms[0];
      } else return t;
    }
    return null;
  }

  function pickRecipe(state, itemId) {
    if (hasOwn(state.chosenMap, itemId)) return state.chosenMap[itemId];
    var cands = state.index.byOutput[itemId] || [];
    if (!cands.length) { state.chosenMap[itemId] = null; return null; }
    var chosen = null, source = 'strategy';
    if (hasOwn(state.choices.recipes, itemId)) {
      var ex = state.choices.recipes[itemId];
      if (cands.indexOf(ex) >= 0) { chosen = ex; source = 'explicit'; }
      else warn(state, 'INVALID_RECIPE_CHOICE: 物品 ' + itemId + ' 的 choices.recipes 指定 ' + JSON.stringify(ex) + ' 不在候选 ' + JSON.stringify(cands) + '，已回退 strategy=' + state.strategy);
    }
    if (!chosen) {
      if (state.strategy === 'most-output') {
        var best = -1;
        for (var i = 0; i < cands.length; i++) {
          var r = state.index.byId[cands[i]], sc = 0;
          for (var j = 0; j < r.outputs.length; j++) if (r.outputs[j].id === itemId && r.outputs[j].chance == null) sc += r.outputs[j].count;
          if (sc > best) { best = sc; chosen = cands[i]; }
        }
      } else if (state.strategy === 'min-deficit') {
        var bestScore = Infinity;
        for (var a = 0; a < cands.length; a++) {
          var rr = state.index.byId[cands[a]], score = 0;
          for (var b = 0; b < rr.inputs.length; b++) {
            var ci = firstCandidateItem(rr.inputs[b], state);
            var have = ci ? (state.inventoryInitial[ci] || 0) : 0;
            score += Math.max(0, rr.inputs[b].count - have);
          }
          if (score < bestScore) { bestScore = score; chosen = cands[a]; }
        }
      }
      if (!chosen) chosen = cands[0];
    }
    state.chosenMap[itemId] = chosen;
    state.chosen[itemId] = chosen;
    if (cands.length > 1 && !state.altMap[itemId]) {
      var opts = [];
      for (var c = 0; c < cands.length; c++) opts.push(recipeSummary(state.index.byId[cands[c]]));
      state.altMap[itemId] = { itemId: itemId, chosen: chosen, source: source, options: opts };
      state.altOrder.push(itemId);
    }
    return chosen;
  }

  /* ------------------------------------------------------------------ */
  /* core recursive solver                                               */
  /* ------------------------------------------------------------------ */

  function addNeed(state, id, qty) {
    if (!hasOwn(state.needMap, id)) { state.needMap[id] = 0; state.needOrder.push(id); }
    state.needMap[id] += qty;
  }
  function addMissing(state, id, qty, reason) {
    var key = id + '\u0001' + reason;
    if (!hasOwn(state.missingMap, key)) {
      state.missingMap[key] = { id: id, qty: 0, reason: reason };
      state.missingOrder.push(key);
    }
    state.missingMap[key].qty += qty;
  }
  function stampNode(state, itemId, qty, role, status) {
    state.nodeCount++;
    var node = {
      nodeId: 'n' + (++state.seq),
      itemId: itemId,
      qty: qty,
      role: role,
      status: status || 'stock',
      recipeId: null,
      crafts: 0,
      outputPerCraft: 0,
      fromStock: 0,
      fromCredit: 0,
      deficit: 0,
      blocked: false,
      children: []
    };
    addNeed(state, itemId, qty);
    return node;
  }
  function limitLeaf(state, itemId, qty, role) {
    var node = stampNode(state, itemId, qty, role, 'missing');
    node.reason = 'limit';
    node.blocked = true;
    node.deficit = qty;
    addMissing(state, itemId, qty, 'limit');
    warn(state, 'LIMIT: 达到规划规模上限（' + (state.nodeCount > state.limits.maxNodes ? 'maxNodes' : 'maxDepth') + '），已停止展开 ' + itemId + '；可提高 limits 后重试');
    return node;
  }

  function ensure(state, itemId, qty, role) {
    if (state.nodeCount >= state.limits.maxNodes || state.stack.length >= state.limits.maxDepth) {
      return limitLeaf(state, itemId, qty, role);
    }
    var node = stampNode(state, itemId, qty, role, 'stock');

    // 1) inventory first
    var invHave = state.inventory[itemId] || 0;
    if (invHave > 0) {
      var take = Math.min(qty, invHave);
      state.inventory[itemId] = invHave - take;
      state.inventoryUsed[itemId] = (state.inventoryUsed[itemId] || 0) + take;
      node.fromStock = take;
    }
    var remain = qty - node.fromStock;

    // 2) byproduct credit
    if (remain > 0) {
      var cr = state.credit[itemId] || 0;
      if (cr > 0) {
        var use = Math.min(remain, cr);
        state.credit[itemId] = cr - use;
        node.fromCredit = use;
        remain -= use;
      }
    }
    node.deficit = remain;
    if (remain <= 0) { node.status = 'stock'; return node; }

    // 3) cycle check (no stock/credit could break it)
    if (state.activePos[itemId] !== undefined) {
      var idx = state.activePos[itemId];
      var path = state.stack.slice(idx).concat(itemId);
      state.cycles.push({ path: path, qty: remain });
      addMissing(state, itemId, remain, 'cycle');
      warn(state, 'CYCLE: 检测到循环依赖 ' + path.join(' → ') + '；未展开该分支（缺口 ' + remain + '，不会无限递归）');
      node.status = 'cycle';
      node.blocked = true;
      node.cycle = path.slice();
      return node;
    }

    // 4) choose recipe
    var rid = pickRecipe(state, itemId);
    if (!rid) {
      var isBase = !!state.baseSet[itemId];
      node.reason = isBase ? 'base-shortage' : 'no-recipe';
      node.status = 'missing';
      node.blocked = true;
      addMissing(state, itemId, remain, node.reason);
      warn(state, 'MISSING: ' + itemId + ' ×' + remain + ' 缺料（' + (isBase ? '基础材料不足 base-shortage' : '无可用配方 no-recipe') + '）');
      return node;
    }
    var recipe = state.index.byId[rid];

    // 5) how many crafts? deterministic output first, else expected probabilistic
    var detCount = 0, probExpected = 0, probCount = 0, probMin = Infinity, probMax = 0, chances = [], allSameChance = true;
    for (var oi = 0; oi < recipe.outputs.length; oi++) {
      var o = recipe.outputs[oi];
      if (o.id !== itemId) continue;
      if (o.chance != null) {
        probExpected += o.count * o.chance;
        probCount += o.count;
        if (o.count > probMax) probMax = o.count;
        if (o.count < probMin) probMin = o.count;
        if (chances.length && chances[chances.length - 1] !== o.chance) allSameChance = false;
        chances.push(o.chance);
      } else detCount += o.count;
    }
    if (detCount <= 0 && probExpected <= 0) {
      node.reason = 'no-recipe';
      node.status = 'missing';
      node.blocked = true;
      addMissing(state, itemId, remain, 'no-recipe');
      warn(state, 'RECIPE_OUTPUT_MISMATCH: 配方 ' + rid + ' 实际不产出 ' + itemId + '，按缺口处理');
      return node;
    }

    var crafts, probInfo = null;
    node.recipeId = rid;
    if (detCount > 0) {
      crafts = ceilInt(remain / detCount);
      node.outputPerCraft = detCount;
    } else {
      var rawExpected = remain / probExpected;
      crafts = ceilInt(rawExpected);
      node.outputPerCraft = probExpected;
      node.probabilistic = true;
      var pity = recipe.pityEvery != null ? recipe.pityEvery : null;
      var worst = null;
      if (pity != null) worst = (Math.ceil(remain / Math.max(1, probMax)) - 1) * pity + 1;
      probInfo = {
        nodeId: node.nodeId,
        itemId: itemId,
        recipeId: rid,
        chance: allSameChance && chances.length ? chances[0] : null,
        chances: chances.slice(),
        count: probCount,
        deficit: remain,
        expectedUnitsPerCraft: probExpected,
        expectedCraftsRaw: rawExpected,
        expectedCrafts: crafts,
        worstCaseCrafts: worst,
        pityEvery: pity
      };
      state.probability.push(probInfo);
      node.probability = {
        chance: probInfo.chance, chances: probInfo.chances, count: probCount,
        expectedUnitsPerCraft: probExpected, expectedCraftsRaw: rawExpected,
        expectedCrafts: crafts, worstCaseCrafts: worst, pityEvery: pity
      };
      var ptext = 'PROBABILITY: ' + itemId + ' 由配方 ' + rid + ' 概率产出（每次 ' + probCount + ' 个，概率 ' +
        (allSameChance && chances.length ? chances[0] : JSON.stringify(chances)) + '；期望每次 ' + probExpected + ' 个）。按期望需 ' +
        crafts + ' 次（' + crafts + ' = ceil(' + remain + ' / ' + probExpected + ')）；这是期望值，不是必得。';
      if (pity != null) ptext += ' 有保底：pityEvery=' + pity + '，最坏需 ' + worst + ' 次。';
      else ptext += ' 无保底：最坏情况尝试次数无上限，请预留余量。';
      warn(state, ptext);
    }
    node.crafts = crafts;
    if (crafts > state.limits.maxCrafts) {
      node.status = 'missing';
      node.blocked = true;
      node.reason = 'limit';
      node.limit = 'maxCrafts';
      addMissing(state, itemId, remain, 'limit');
      warn(state, 'LIMIT: 物品 ' + itemId + ' 需要 ' + crafts + ' 次制作，超过 maxCrafts=' + state.limits.maxCrafts + '，已停止展开；可提高 limits 后重试');
      return node;
    }

    // 6) expand ingredients with this item on the active stack
    state.activePos[itemId] = state.stack.length;
    state.stack.push(itemId);
    var blocked = false;
    for (var ii = 0; ii < recipe.inputs.length; ii++) {
      var ing = recipe.inputs[ii];
      var childQty = ing.count * crafts;
      var info = candidateInfo(ing, recipe, ii, state, true);
      var child;
      if (!info.options.length) {
        var tagId = info.unresolved.length ? info.unresolved[0] : '#unresolved';
        child = stampNode(state, tagId, childQty, 'ingredient', 'missing');
        child.reason = 'unresolved-tag';
        child.blocked = true;
        child.deficit = childQty;
        child.tags = info.unresolved.slice();
        addMissing(state, tagId, childQty, 'unresolved-tag');
      } else {
        child = ensure(state, info.chosen, childQty, 'ingredient');
      }
      node.children.push(child);
      if (child.blocked) blocked = true;
    }
    state.stack.pop();
    delete state.activePos[itemId];

    // 7) blocked -> no output credit; credits only from completed crafts
    if (blocked) {
      node.status = 'blocked';
      node.blocked = true;
      return node;
    }

    // 8) commit: deterministic outputs only; own required amount is consumed by this node
    for (var oo = 0; oo < recipe.outputs.length; oo++) {
      var out = recipe.outputs[oo];
      if (out.chance != null) continue; // uncertain output never used as guaranteed credit
      if (out.id === itemId) continue;
      state.credit[out.id] = (state.credit[out.id] || 0) + out.count * crafts;
    }
    var ownCredit = detCount * crafts - remain;
    if (ownCredit > 0) state.credit[itemId] = (state.credit[itemId] || 0) + ownCredit;

    node.status = 'crafted';
    node.blocked = false;
    return node;
  }

  /* ------------------------------------------------------------------ */
  /* post-processing                                                     */
  /* ------------------------------------------------------------------ */

  function walkTree(tree, fn) {
    (function rec(node) {
      fn(node);
      for (var i = 0; i < node.children.length; i++) rec(node.children[i]);
    })(tree[0]);
  }
  function eachNode(nodes, fn) {
    for (var i = 0; i < nodes.length; i++) {
      (function rec(node) {
        fn(node);
        for (var j = 0; j < node.children.length; j++) rec(node.children[j]);
      })(nodes[i]);
    }
  }

  function buildSteps(state, tree) {
    var steps = [];
    function rec(node) {
      for (var i = 0; i < node.children.length; i++) rec(node.children[i]);
      if (node.recipeId != null && node.crafts > 0) {
        var r = state.index.byId[node.recipeId];
        steps.push({
          order: steps.length + 1,
          nodeId: node.nodeId,
          itemId: node.itemId,
          recipeId: node.recipeId,
          crafts: node.crafts,
          blocked: !!node.blocked,
          station: r ? r.station : '',
          type: r ? r.type : '',
          inputs: r ? r.inputs.map(function (x) { return { candidates: x.candidates.slice(), count: x.count }; }) : [],
          outputs: r ? r.outputs.map(function (x) { var y = { id: x.id, count: x.count }; if (x.chance != null) y.chance = x.chance; return y; }) : []
        });
      }
    }
    for (var t = 0; t < tree.length; t++) rec(tree[t]);
    return steps;
  }

  function buildBase(state, tree) {
    var map = Object.create(null), order = [];
    eachNode(tree, function (node) {
      if (node.recipeId != null || node.status === 'cycle' || node.status === 'blocked') return;
      var id = node.itemId;
      if (!id || id.charAt(0) === '#') return;
      if (state.index.byOutput[id] && state.index.byOutput[id].length) return; // stock-covered but craftable -> not a base material
      if (!map[id]) {
        map[id] = { id: id, qty: 0, fromStock: 0, missing: 0, reason: node.reason || (state.baseSet[id] ? 'base-shortage' : 'no-recipe') };
        order.push(id);
      }
      map[id].qty += node.qty;
      map[id].fromStock += node.fromStock;
      map[id].missing += node.deficit;
    });
    return order.map(function (id) { return map[id]; });
  }

  /* ------------------------------------------------------------------ */
  /* plan()                                                              */
  /* ------------------------------------------------------------------ */

  function looksLikePlanInput(x) {
    if (!isObj(x)) return false;
    if (hasOwn(x, 'targets') || hasOwn(x, 'goals') || hasOwn(x, 'inventory') || hasOwn(x, 'recipes') || hasOwn(x, 'choices') || hasOwn(x, 'baseItems')) return true;
    if (hasOwn(x, 'options') && isObj(x.options) && (hasOwn(x.options, 'targets') || hasOwn(x.options, 'inventory') || hasOwn(x.options, 'recipes'))) return true;
    return false;
  }

  function plan(a, b, c, d) {
    var input;
    if (looksLikePlanInput(a) && !(isObj(a) && hasOwn(a, 'id') && !hasOwn(a, 'targets') && !hasOwn(a, 'goals'))) {
      input = a;
    } else if (arguments.length === 1 && isObj(a) && (hasOwn(a, 'id') || hasOwn(a, 'item'))) {
      input = { targets: a };
    } else if (arguments.length === 2 && isObj(a) && (hasOwn(a, 'id') || hasOwn(a, 'item')) && !isObj(a).targets) {
      // plan(target, inventory) — recipes impossible unless supplied as inventory.recipes
      input = { targets: [a], inventory: b };
    } else {
      input = { targets: a, inventory: b, recipes: c, options: d };
    }
    var opts = isObj(input.options) ? input.options : {};

    var state = {
      warnings: [],
      warnSet: Object.create(null)
    };

    // recipes index
    var recipesArg = input.recipes != null ? input.recipes : (input.index != null ? input.index : (input.recipeIndex != null ? input.recipeIndex : input.recipeData));
    var index;
    if (isIdx(recipesArg)) index = recipesArg;
    else if (recipesArg != null) index = buildRecipeIndex(recipesArg);
    else { index = buildRecipeIndex([]); warn(state, 'NO_RECIPES: 未提供 recipes 索引；所有目标都会按缺口处理'); }
    state.index = index;
    for (var wi = 0; wi < index.warnings.length; wi++) warn(state, index.warnings[wi]);

    var tagsArg = input.tags != null ? input.tags : (input.tagIndex != null ? input.tagIndex : (input.tagsJson != null ? input.tagsJson : (opts.tags != null ? opts.tags : index.tags)));
    state.tags = tagsArg || null;

    // limits / strategy / choices / base
    var limRaw = isObj(input.limits) ? input.limits : (isObj(opts.limits) ? opts.limits : {});
    state.limits = {
      maxNodes: isFinite(num(limRaw.maxNodes)) && num(limRaw.maxNodes) > 0 ? Math.floor(num(limRaw.maxNodes)) : DEFAULTS.maxNodes,
      maxDepth: isFinite(num(limRaw.maxDepth)) && num(limRaw.maxDepth) > 0 ? Math.floor(num(limRaw.maxDepth)) : DEFAULTS.maxDepth,
      maxCrafts: isFinite(num(limRaw.maxCrafts)) && num(limRaw.maxCrafts) > 0 ? Math.floor(num(limRaw.maxCrafts)) : DEFAULTS.maxCrafts
    };
    var stratRaw = input.strategy != null ? input.strategy : (opts.strategy != null ? opts.strategy : 'first');
    stratRaw = String(stratRaw);
    if (!hasOwn(STRATEGY_ALIAS, stratRaw)) {
      warn(state, 'STRATEGY_FALLBACK: 未知 strategy ' + JSON.stringify(stratRaw) + '，已回退 first（可选 first / most-output / min-deficit）');
      state.strategy = 'first';
    } else state.strategy = STRATEGY_ALIAS[stratRaw];

    state.choices = normalizeChoices(input.choices != null ? input.choices : (opts.choices != null ? opts.choices : null));
    state.baseSet = normalizeBaseItems(input.baseItems != null ? input.baseItems : (input.rawItems != null ? input.rawItems : opts.baseItems));

    state.targets = normalizeTargets(input.targets != null ? input.targets : (input.goals != null ? input.goals : (opts.targets != null ? opts.targets : [])), state);
    state.inventory = normalizeInventory(input.inventory != null ? input.inventory : (input.stock != null ? input.stock : (input.have != null ? input.have : (opts.inventory != null ? opts.inventory : {}))), state);
    state.inventoryInitial = {};
    for (var ik in state.inventory) if (hasOwn(state.inventory, ik)) state.inventoryInitial[ik] = state.inventory[ik];
    state.inventoryUsed = {};

    // output accumulators
    state.chosen = {};
    state.chosenMap = Object.create(null);
    state.altMap = Object.create(null);
    state.altOrder = [];
    state.candMap = Object.create(null);
    state.candOrder = [];
    state.unresolvedMap = Object.create(null);
    state.unresolvedOrder = [];
    state.needMap = Object.create(null);
    state.needOrder = [];
    state.missingMap = Object.create(null);
    state.missingOrder = [];
    state.credit = Object.create(null);
    state.cycles = [];
    state.probability = [];
    state.activePos = Object.create(null);
    state.stack = [];
    state.nodeCount = 0;
    state.seq = 0;

    var tree = [];
    for (var ti = 0; ti < state.targets.length; ti++) {
      var tgt = state.targets[ti];
      tree.push(ensure(state, tgt.id, tgt.qty, 'target'));
    }
    if (!state.targets.length) warn(state, 'NO_TARGETS: 未提供有效目标（targets 为空或全部无效）');

    var feasible = true;
    for (var fi = 0; fi < tree.length; fi++) if (tree[fi].blocked) feasible = false;

    var needs = [];
    for (var ni = 0; ni < state.needOrder.length; ni++) needs.push({ id: state.needOrder[ni], qty: state.needMap[state.needOrder[ni]] });
    var missing = [];
    for (var mi = 0; mi < state.missingOrder.length; mi++) missing.push(state.missingMap[state.missingOrder[mi]]);
    var alternatives = [];
    for (var ai = 0; ai < state.altOrder.length; ai++) alternatives.push(state.altMap[state.altOrder[ai]]);
    var candidateChoices = [];
    for (var ci = 0; ci < state.candOrder.length; ci++) candidateChoices.push(state.candMap[state.candOrder[ci]]);
    var unresolvedTags = [];
    for (var ui = 0; ui < state.unresolvedOrder.length; ui++) unresolvedTags.push(state.unresolvedMap[state.unresolvedOrder[ui]]);
    var surplus = [];
    for (var sk in state.credit) if (hasOwn(state.credit, sk) && state.credit[sk] > 0) surplus.push({ id: sk, qty: state.credit[sk] });
    var inventoryUsed = {}, inventoryLeft = {};
    for (var iu in state.inventoryInitial) if (hasOwn(state.inventoryInitial, iu)) {
      inventoryUsed[iu] = state.inventoryUsed[iu] || 0;
      inventoryLeft[iu] = state.inventoryInitial[iu] - inventoryUsed[iu];
    }
    var steps = buildSteps(state, tree);
    var crafts = {};
    for (var si = 0; si < steps.length; si++) crafts[steps[si].recipeId] = (crafts[steps[si].recipeId] || 0) + steps[si].crafts;

    return {
      schema: PLAN_SCHEMA,
      version: VERSION,
      feasible: feasible,
      strategy: state.strategy,
      targets: state.targets,
      inventory: state.inventoryInitial,
      tree: tree,
      needs: needs,
      missing: missing,
      cycles: state.cycles,
      warnings: state.warnings,
      alternatives: alternatives,
      chosen: state.chosen,
      steps: steps,
      crafts: crafts,
      probability: state.probability,
      candidateChoices: candidateChoices,
      base: buildBase(state, tree),
      surplus: surplus,
      unresolvedTags: unresolvedTags,
      inventoryUsed: inventoryUsed,
      inventoryLeft: inventoryLeft
    };
  }

  /* ------------------------------------------------------------------ */
  /* public API                                                          */
  /* ------------------------------------------------------------------ */

  function recipesForItem(indexOrRecipes, itemId) {
    var idx = isIdx(indexOrRecipes) ? indexOrRecipes : buildRecipeIndex(indexOrRecipes || []);
    var ids = idx.byOutput[itemId] || [];
    var out = [];
    for (var i = 0; i < ids.length; i++) out.push(recipeSummary(idx.byId[ids[i]]));
    return out;
  }

  return {
    version: VERSION,
    VERSION: VERSION,
    PLAN_SCHEMA: PLAN_SCHEMA,
    INDEX_SCHEMA: INDEX_SCHEMA,
    plan: plan,
    solve: plan,
    buildPlan: plan,
    buildRecipeIndex: buildRecipeIndex,
    normalizeRecipe: normalizeRecipe,
    recipeSummary: recipeSummary,
    resolveTag: resolveTag,
    recipesForItem: recipesForItem
  };
});
