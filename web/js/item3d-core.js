/* 物品 3D 渲染核心（v8 抽出）：generated 贴图挤出 / elements 方块 / builtin/entity 实体。
 * 独立页 js/item3d.js 与主站内嵌 js/item3d-embed.js 共用；three 走主站 vendor 版，
 * 与仪式厅 ritual3d 同一份文件、共享缓存。数据：data/item3d-ritual.json（离线预编译）。 */
import * as THREE from '../vendor/three/three.module.min.js';

export const TYPE_LABEL = { g:'平面 · generated', e:'方块模型 · elements', ent:'实体模型 · builtin/entity' };


/* ---------------- 模型数据分片加载（v10） ----------------
 * 全量 item3d-ritual.json 1MB 不再整包下载：列表用 item3d-index.json，
 * 单件/仪式厅按命名空间分片 item3d-models/<ns>[~bucket].json 按需取，模块级缓存。
 * 分桶规则与 tools/shard_item3d.py 一致。分片缺失时回退全量文件（旧包兼容）。 */
const SHARD_BUCKETS = { goety: 16, minecraft: 8 };
export function shardOf(id) {
  const ns = String(id).split(':')[0];
  const n = SHARD_BUCKETS[ns] || 1;
  if (n === 1) return ns;
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.codePointAt(0)) % 1000003;
  return ns + '~' + (h % n);
}
const shardCache = new Map(); // shard -> Promise<Map<id,entry>>
let fullDataPromise = null;
function loadFullData() {
  if (!fullDataPromise) {
    fullDataPromise = fetch('./data/item3d-ritual.json')
      .then(r => { if (!r.ok) throw new Error('item3d data ' + r.status); return r.json(); })
      .then(d => new Map((d.items || []).map(e => [e.id, e])));
    fullDataPromise.catch(() => { fullDataPromise = null; });
  }
  return fullDataPromise;
}
export function loadModelShard(shard) {
  if (!shardCache.has(shard)) {
    const promise = fetch('./data/item3d-models/' + encodeURIComponent(shard) + '.json')
      .then(r => { if (!r.ok) throw new Error('shard ' + shard + ' ' + r.status); return r.json(); })
      .then(d => new Map((d.items || []).map(e => [e.id, e])))
      .catch(() => loadFullData()); // 旧包无分片时回退
    shardCache.set(shard, promise);
  }
  return shardCache.get(shard);
}
export async function loadModelEntry(id) {
  const map = await loadModelShard(shardOf(id));
  return map.get(id) || null;
}
export async function loadModelEntries(ids) {
  const shards = [...new Set(ids.map(shardOf))];
  const maps = await Promise.all(shards.map(loadModelShard));
  const out = new Map();
  for (const m of maps) for (const [k, v] of m) out.set(k, v);
  return out;
}
let indexPromise = null;
export function loadModelIndex() {
  if (!indexPromise) {
    indexPromise = fetch('./data/item3d-index.json')
      .then(r => { if (!r.ok) throw new Error('item3d index ' + r.status); return r.json(); })
      .then(d => ({
        stats: d.stats,
        items: (d.items || []).map(e => ({
          ...e,
          ns: e.id.split(':')[0],
          icon: 'icon' in e ? e.icon : 'icons/' + e.id.replace(':', '/') + '.png',
        })),
      }))
      .catch(() => fetch('./data/item3d-ritual.json').then(r => r.json())
        .then(d => ({ stats: d.stats, items: d.items || [] })));
    indexPromise.catch(() => { indexPromise = null; });
  }
  return indexPromise;
}

const texCache = new Map();
const imgCache = new Map();

const DIRS = ['down','up','north','south','east','west'];
const SHADE = { up:1.0, down:0.5, north:0.8, south:0.8, east:0.6, west:0.6 };


function loadTexture(path) {
  if (!texCache.has(path)) {
    const tex = new THREE.TextureLoader().load('./' + path);
    tex.magFilter = 1003; // NearestFilter（裁剪版 three 未导出常量）
    tex.minFilter = 1005; // NearestMipmapLinearFilter
    tex.colorSpace = THREE.SRGBColorSpace;
    texCache.set(path, tex);
  }
  return texCache.get(path);
}
function loadImage(path) {
  if (!imgCache.has(path)) {
    imgCache.set(path, new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = './' + path;
    }));
  }
  return imgCache.get(path);
}
function basicMat(map, extra = {}) {
  return new THREE.MeshBasicMaterial({ map, alphaTest: 0.1, toneMapped: false, ...extra });
}

/* ---------------- generated 贴图挤出 ---------------- */
async function buildGenerated(entry) {
  const group = new THREE.Group();
  const W = 1.6, T = W / 16;
  for (let li = 0; li < entry.layers.length; li++) {
    const path = entry.layers[li];
    const img = await loadImage(path);
    const w = img.naturalWidth, h = img.naturalHeight;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;
    const alpha = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : data[(y * w + x) * 4 + 3];
    const tex = loadTexture(path);
    const zoff = li * 0.004;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(W, W * h / w), basicMat(tex));
    front.position.z = T / 2 + zoff;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, W * h / w), basicMat(tex));
    back.rotation.y = Math.PI;
    back.position.z = -T / 2 - zoff;
    group.add(front, back);
    const pos = [], col = [];
    const pw = W / w, ph = (W * h / w) / h;
    const quad = (x1, y1, x2, y2, shade, r, g, b) => {
      const zf = T / 2 + zoff, zb = -T / 2 - zoff;
      const v = [[x1,y1,zf],[x2,y2,zf],[x2,y2,zb],[x1,y1,zf],[x2,y2,zb],[x1,y1,zb]];
      for (const p of v) { pos.push(...p); col.push(r*shade, g*shade, b*shade); }
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (alpha(x, y) <= 10) continue;
      const i = (y * w + x) * 4;
      const r = data[i]/255, g = data[i+1]/255, b = data[i+2]/255;
      const x0 = -W/2 + x*pw, x1 = x0 + pw;
      const y1 = (W*h/w)/2 - y*ph, y0 = y1 - ph;
      if (alpha(x, y-1) <= 10) quad(x0, y1, x1, y1, 1.0, r, g, b);
      if (alpha(x, y+1) <= 10) quad(x1, y0, x0, y0, 0.5, r, g, b);
      if (alpha(x-1, y) <= 10) quad(x0, y0, x0, y1, 0.6, r, g, b);
      if (alpha(x+1, y) <= 10) quad(x1, y1, x1, y0, 0.6, r, g, b);
    }
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
      group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })));
    }
  }
  return group;
}

/* ---------------- elements 方块模型 ---------------- */
function faceCorners(dir, f, t) {
  const [fx, fy, fz] = f, [tx, ty, tz] = t;
  switch (dir) {
    case 'down':  return [[fx,fy,tz],[tx,fy,tz],[tx,fy,fz],[fx,fy,fz]];
    case 'up':    return [[fx,ty,fz],[tx,ty,fz],[tx,ty,tz],[fx,ty,tz]];
    case 'north': return [[tx,fy,fz],[fx,fy,fz],[fx,ty,fz],[tx,ty,fz]];
    case 'south': return [[fx,fy,tz],[tx,fy,tz],[tx,ty,tz],[fx,ty,tz]];
    case 'west':  return [[fx,fy,fz],[fx,fy,tz],[fx,ty,tz],[fx,ty,fz]];
    case 'east':  return [[tx,fy,tz],[tx,fy,fz],[tx,ty,fz],[tx,ty,tz]];
  }
}
function defaultUV(dir, f, t) {
  const [fx, fy, fz] = f, [tx, ty, tz] = t;
  switch (dir) {
    case 'down':  return [fx, 16-tz, tx, 16-fz];
    case 'up':    return [fx, fz, tx, tz];
    case 'north': return [16-tx, 16-ty, 16-fx, 16-fy];
    case 'south': return [fx, 16-ty, tx, 16-fy];
    case 'west':  return [fz, 16-ty, tz, 16-fy];
    case 'east':  return [16-tz, 16-ty, 16-fz, 16-fy];
  }
}
function rotatePoint(p, rot) {
  const o = rot.origin || [8,8,8];
  let [x, y, z] = [p[0]-o[0], p[1]-o[1], p[2]-o[2]];
  const a = rot.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  if (rot.axis === 'x') [y, z] = [y*c - z*s, y*s + z*c];
  else if (rot.axis === 'y') [x, z] = [x*c + z*s, -x*s + z*c];
  else if (rot.axis === 'z') [x, y] = [x*c - y*s, x*s + y*c];
  if (rot.rescale) {
    const k = 1 / Math.max(0.2, Math.abs(c));
    if (rot.axis === 'x') { y *= k; z *= k; }
    else if (rot.axis === 'y') { x *= k; z *= k; }
    else { x *= k; y *= k; }
  }
  return [x+o[0], y+o[1], z+o[2]];
}
function buildElements(entry) {
  const group = new THREE.Group();
  const byTex = new Map();
  for (const e of entry.els) {
    const [f, t, faces, rot, extra] = e;
    const shadeOff = extra && extra.shade === false;
    for (const face of faces) {
      const [di, ti, uv, frot] = face;
      const dir = DIRS[di];
      let corners = faceCorners(dir, f, t);
      if (rot) corners = corners.map(p => rotatePoint(p, rot));
      const u = uv || defaultUV(dir, f, t);
      let uvs = [[u[0],u[3]],[u[2],u[3]],[u[2],u[1]],[u[0],u[1]]];
      if (frot) {
        const k = ((frot / 90) % 4 + 4) % 4;
        uvs = uvs.map((_, i) => uvs[(i + k) % 4]);
      }
      if (!byTex.has(ti)) byTex.set(ti, { pos: [], uv: [], col: [] });
      const buf = byTex.get(ti);
      const shade = shadeOff ? 1 : SHADE[dir];
      for (const i of [0,1,2,0,2,3]) {
        const p = corners[i];
        buf.pos.push((p[0]-8)/16, p[1]/16, (p[2]-8)/16);
        buf.uv.push(uvs[i][0]/16, 1 - uvs[i][1]/16);
        buf.col.push(shade, shade, shade);
      }
    }
  }
  for (const [ti, buf] of byTex) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(buf.col), 3));
    group.add(new THREE.Mesh(geo, basicMat(loadTexture(entry.tex[ti]), { vertexColors: true, side: THREE.DoubleSide })));
  }
  return group;
}

/* ---------------- 实体 cuboid 模型 ---------------- */
function boxUV(u, v, dx, dy, dz, mirror) {
  const faces = {
    up:    [u+dz, v, u+dz+dx, v+dz],
    down:  [u+dz+dx, v, u+dz+dx+dx, v+dz],
    west:  [u, v+dz, u+dz, v+dz+dy],
    north: [u+dz, v+dz, u+dz+dx, v+dz+dy],
    east:  [u+dz+dx, v+dz, u+dz+dx+dz, v+dz+dy],
    south: [u+dz+dx+dz, v+dz, u+dz+dx+dz+dx, v+dz+dy],
  };
  if (mirror) {
    [faces.east, faces.west] = [faces.west, faces.east];
    for (const d of DIRS) { const f = faces[d]; faces[d] = [f[2], f[1], f[0], f[3]]; }
  }
  return faces;
}

/* 裁剪版 three 未导出 Matrix4：实体部件变换用自写 4x4（行主序，R = Rz*Ry*Rx，与原 Euler 'ZYX' 等价） */
function matCompose(tx, ty, tz, rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    cz*cy, cz*sy*sx - sz*cx, cz*sy*cx + sz*sx, tx,
    sz*cy, sz*sy*sx + cz*cx, sz*sy*cx - cz*sx, ty,
    -sy,   cy*sx,            cy*cx,            tz,
    0, 0, 0, 1,
  ];
}
function matMul(a, b) {
  const o = new Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    o[r*4+c] = a[r*4]*b[c] + a[r*4+1]*b[4+c] + a[r*4+2]*b[8+c] + a[r*4+3]*b[12+c];
  }
  return o;
}
function matApply(m, p) {
  return [
    m[0]*p[0] + m[1]*p[1] + m[2]*p[2] + m[3],
    m[4]*p[0] + m[5]*p[1] + m[6]*p[2] + m[7],
    m[8]*p[0] + m[9]*p[1] + m[10]*p[2] + m[11],
  ];
}
const MAT_IDENTITY = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];

function buildEntity(entry) {
  const [tw, th] = entry.texSize;
  const buf = { pos: [], uv: [], col: [] };
  const S = 1/16;
  function addBox(box, matrix) {
    const [pos, size, uvOff, mirror, inflate] = box;
    const inf = inflate || 0;
    const f = [pos[0]-inf, pos[1]-inf, pos[2]-inf];
    const t = [pos[0]+size[0]+inf, pos[1]+size[1]+inf, pos[2]+size[2]+inf];
    const uvs = boxUV(uvOff[0], uvOff[1], size[0], size[1], size[2], !!mirror);
    for (const dir of DIRS) {
      const corners = faceCorners(dir, f, t).map(p => matApply(matrix, [p[0]*S, -p[1]*S, p[2]*S]));
      // entity space y is flipped for display: model -y face is the visual top
      const faceDir = dir === 'down' ? 'up' : dir === 'up' ? 'down' : dir;
      const u = uvs[faceDir];
      const uvCorners = [[u[0],u[3]],[u[2],u[3]],[u[2],u[1]],[u[0],u[1]]];
      const shade = SHADE[faceDir];
      for (const i of [0,1,2,0,2,3]) {
        buf.pos.push(...corners[i]);
        buf.uv.push(uvCorners[i][0]/tw, 1 - uvCorners[i][1]/th);
        buf.col.push(shade, shade, shade);
      }
    }
  }
  function walk(part, parentMatrix) {
    const p = part.p || [0,0,0];
    const m = matCompose(p[0]*S, -p[1]*S, p[2]*S, -(p[3]||0), -(p[4]||0), (p[5]||0));
    const world = matMul(parentMatrix, m);
    for (const b of part.b || []) addBox(b, world);
    for (const c of part.c || []) walk(c, world);
  }
  walk(entry.root, MAT_IDENTITY);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(buf.col), 3));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, basicMat(loadTexture(entry.tex), { vertexColors: true, side: THREE.DoubleSide })));
  if (entry.yaw) group.rotation.y = entry.yaw;
  return group;
}

/* ---------------- 供仪式厅复用：按条目建模型组 ---------------- */
/** entry -> THREE.Group（generated 为异步：需读贴图算挤出侧面）。几何/材质归调用方处置；
 * 贴图走本模块缓存（与详情页展台共享），不要单独 dispose 贴图。 */
export async function buildModelGroup(entry) {
  if (!entry) return null;
  if (entry.t === 'e') return buildElements(entry);
  if (entry.t === 'ent') return buildEntity(entry);
  if (!entry.layers || !entry.layers.length) return null;
  return buildGenerated(entry);
}
export { disposeGroup };

/* ---------------- 展台 ---------------- */
function makePedestal(theme) {
  const light = theme === 'light';
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 64),
    new THREE.MeshBasicMaterial({ color: light ? 0xe9e0cb : 0x0d1b20, toneMapped: false }));
  disc.rotation.x = -Math.PI/2;
  g.add(disc);
  for (const [r, color, op] of (light ? [[1.25,0x9a7c46,0.85],[1.02,0x7c5a12,0.6],[0.72,0xb8a888,0.8]] : [[1.25,0x2c5a5e,0.9],[1.02,0x8a6a34,0.55],[0.72,0x1d3d42,0.7]])) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r + 0.012, 96),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, toneMapped: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI/2;
    ring.position.y = 0.002;
    g.add(ring);
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 48),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: light ? 0.18 : 0.42, toneMapped: false, depthWrite: false }));
  shadow.rotation.x = -Math.PI/2;
  shadow.position.y = 0.004;
  g.add(shadow);
  return g;
}

/* ---------------- 展台（可挂载 / 可销毁） ---------------- */
function frameModel(group) {
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 1.42 / maxDim;
  group.scale.setScalar(scale);
  group.position.set(-center.x*scale, -box.min.y*scale + 0.02, -center.z*scale);
  const modelRadius = Math.max(size.x, size.z) * scale / 2;
  return 3.4 + modelRadius * 1.1;
}

function disposeGroup(group) {
  if (!group) return;
  group.traverse(o => {
    if (o.geometry) { try { o.geometry.dispose(); } catch (_) {} }
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) { try { m.dispose(); } catch (_) {} }
  });
}

/**
 * 在给定 canvas 上建展台。返回 handle：
 *   setEntry(entry) -> Promise<{meshes}>；setSpin/toggleSpin/resetView/setTheme；
 *   state()；destroy()（停 RAF、释放几何/材质/纹理缓存、forceContextLoss）。
 * opts: { theme: 'dark'|'light', onSpinChange(spin) }
 */
export function createItemStage(canvas, opts = {}) {
  let theme = opts.theme === 'light' ? 'light' : 'dark';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = 0; // NoToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); // v10: 像素比封顶1.5，填充率-44%
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  let pedestal = makePedestal(theme);
  scene.add(pedestal);

  let theta = 0.52, phi = 1.45, zoom = 1, camDist = 4.2;
  let spinEnabled = true, dragging = false, dragPointer = null, lastX = 0, lastY = 0;
  let modelGroup = null, currentEntry = null, meshes = 0, destroyed = false, raf = 0, lastTime = 0;
  let setSeq = 0;
  let lastDrawnKey = '';

  function resize() {
    const el = canvas.parentElement;
    const w = el ? el.clientWidth : canvas.clientWidth;
    const h = el ? el.clientHeight : canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    lastDrawnKey = '';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
  window.addEventListener('resize', resize);
  resize();

  function animate(ts) {
    if (destroyed) return;
    raf = requestAnimationFrame(animate);
    if (document.hidden) { lastTime = ts; return; } // v10: 后台标签页不渲染
    const dt = Math.min(0.05, (ts - lastTime) / 1000 || 0);
    lastTime = ts;
    if (spinEnabled && !dragging) theta += dt * 0.35;
    // v10: 视角/模型/主题都没变时跳过重绘（暂停旋转后静置零 GPU 开销）
    const drawKey = theta.toFixed(4) + '|' + phi.toFixed(4) + '|' + zoom.toFixed(3) + '|' + theme + '|' + (currentEntry && currentEntry.id);
    if (drawKey === lastDrawnKey) return;
    lastDrawnKey = drawKey;
    const sp = Math.sin(phi), cp = Math.cos(phi), d = camDist / zoom;
    camera.position.set(Math.sin(theta)*sp*d, cp*d + 0.75, Math.cos(theta)*sp*d);
    camera.lookAt(0, 0.78, 0);
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(animate);

  function onPointerDown(e) {
    dragging = true; dragPointer = e.pointerId; lastX = e.clientX; lastY = e.clientY;
    canvas.classList.add('dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  }
  function onPointerMove(e) {
    if (!dragging || e.pointerId !== dragPointer) return;
    theta -= (e.clientX - lastX) * 0.01;
    phi = Math.min(2.6, Math.max(0.25, phi - (e.clientY - lastY) * 0.008));
    lastX = e.clientX; lastY = e.clientY;
  }
  function endDrag(e) {
    if (e.pointerId === dragPointer) { dragging = false; dragPointer = null; canvas.classList.remove('dragging'); }
  }
  function onWheel(e) {
    e.preventDefault();
    zoom = Math.min(2.6, Math.max(0.45, zoom * (e.deltaY < 0 ? 1.09 : 0.92)));
  }
  function onKey(e) {
    if (e.key === ' ') { setSpin(!spinEnabled); e.preventDefault(); }
    if (e.key === 'ArrowLeft') theta += 0.18;
    if (e.key === 'ArrowRight') theta -= 0.18;
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);

  function setSpin(on) {
    spinEnabled = !!on;
    if (opts.onSpinChange) opts.onSpinChange(spinEnabled);
  }

  async function setEntry(entry) {
    const seq = ++setSeq;
    currentEntry = entry;
    theta = entry.id.includes('_stairs') ? Math.PI - 0.52 : 0.52; phi = 1.45; zoom = 1;
    let group;
    if (entry.t === 'e') group = buildElements(entry);
    else if (entry.t === 'ent') group = buildEntity(entry);
    else group = await buildGenerated(entry);
    if (destroyed || seq !== setSeq) { disposeGroup(group); return { meshes: 0, stale: true }; }
    if (modelGroup) { scene.remove(modelGroup); disposeGroup(modelGroup); }
    modelGroup = group;
    camDist = frameModel(modelGroup);
    scene.add(modelGroup);
    meshes = 0;
    modelGroup.traverse(o => { if (o.isMesh) meshes++; });
    resize();
    return { meshes };
  }

  return {
    setEntry,
    setSpin,
    toggleSpin: () => setSpin(!spinEnabled),
    resetView: () => { theta = currentEntry && currentEntry.id.includes('_stairs') ? Math.PI - 0.52 : 0.52; phi = 1.45; zoom = 1; },
    setTheme(next) {
      const t = next === 'light' ? 'light' : 'dark';
      if (t === theme || destroyed) return;
      theme = t;
      scene.remove(pedestal); disposeGroup(pedestal);
      pedestal = makePedestal(theme);
      scene.add(pedestal);
    },
    state: () => ({ id: currentEntry && currentEntry.id, type: currentEntry && currentEntry.t,
      fb: !!(currentEntry && currentEntry.fb), meshes, spin: spinEnabled, theta, phi, destroyed }),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('keydown', onKey);
      disposeGroup(modelGroup); modelGroup = null;
      disposeGroup(pedestal);
      for (const tex of texCache.values()) { try { tex.dispose(); } catch (_) {} }
      texCache.clear();
      try { renderer.dispose(); } catch (_) {}
      try { renderer.forceContextLoss(); } catch (_) {}
    },
  };
}
