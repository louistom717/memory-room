/**
 * 生成中国地图的省界与市界。
 *
 *   public/geo/china-provinces.json  省级轮廓 = 该省全部 ADM2 单元的并集（geoBoundaries PDDL）
 *   public/geo/china-cities.json     应用内城市边界：按官方 adcode 从 DataV GeoAtlas 取，逐城核对
 *   public/geo/china-south-sea.json  南海诸岛小图（仅装饰，不参与省界/市界）
 *
 * 省界来自 geoBoundaries CHN ADM2 并集；市界改为 DataV GeoAtlas 的官方 adcode 数据，
 * 因为 ADM2 对中国的“地级市”常只给出城区/附郭县，直接匹配会画出错误轮廓。
 * 每个城市的 adcode、行政级别与呈现方式登记在 scripts/data/city-boundaries.json：
 *   - 名称能与官方行政区精确对应的，按该 adcode 取边界；
 *   - 景区、镇、台湾城市等无法取得对应行政边界的，不画边界，只保留标记点。
 * 因此市界不再由“最近质心/相邻单元”推断生成。
 *
 * 数据来源：
 *   省界：https://github.com/wmgeolab/geoBoundaries/blob/9469f09/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson （PDDL 1.0）
 *   市界：https://geo.datav.aliyun.com/areas_v3/bound/{adcode}.json （阿里云 DataV GeoAtlas，数据来自高德开放平台；
 *         按 DataV 说明仅供学习交流，版权归高德，非国家测绘主管部门发布的政府版标准边界）
 *
 * 用法：
 *   node scripts/build-china-cities.mjs
 *   ADM2_PATH=/path/to/geoBoundaries-CHN-ADM2.geojson node scripts/build-china-cities.mjs
 *
 * 首次生成会把清洗后的 ADM2 快照写到 scripts/data/china-adm2.json（带 province 属性），
 * 之后直接读快照即可离线复现省界；市界需要联网从 DataV 拉取，生成结果一并提交。
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import polygonClipping from 'polygon-clipping';

const SOURCE_COMMIT = '9469f09';
const SOURCE_RAW =
  `https://raw.githubusercontent.com/wmgeolab/geoBoundaries/${SOURCE_COMMIT}/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson`;
const SOURCE_MEDIA =
  `https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/${SOURCE_COMMIT}/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson`;
const LICENSE = 'PDDL 1.0';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'scripts', 'data');
const DATAV_PATH = path.join(DATA_DIR, 'china-provinces-datav.json');
const SNAPSHOT_PATH = path.join(DATA_DIR, 'china-adm2.json');
const CITY_MAPPING_PATH = path.join(DATA_DIR, 'city-boundaries.json');
const PROVINCES_OUT = path.join(ROOT, 'public', 'geo', 'china-provinces.json');
const CITIES_OUT = path.join(ROOT, 'public', 'geo', 'china-cities.json');
const SOUTH_SEA_OUT = path.join(ROOT, 'public', 'geo', 'china-south-sea.json');
const SOURCES_OUT = path.join(ROOT, 'public', 'geo', 'SOURCES.json');
const CACHE_PATH = path.join(os.tmpdir(), 'geoBoundaries-CHN-ADM2.geojson');

/** ADM2 里澳门是一个没有 shapeName 的单元，用范围兜底识别。 */
const MACAU_BOUNDS = { west: 113.4, east: 113.7, south: 21.9, north: 22.3 };

const round6 = (value) => Math.round(value * 1e6) / 1e6;

function isPosition(value) {
  return Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number';
}

function forEachPosition(coords, cb) {
  if (isPosition(coords)) {
    cb(coords);
    return;
  }
  if (Array.isArray(coords)) for (const item of coords) forEachPosition(item, cb);
}

function bboxOf(coords) {
  const box = { minLng: Infinity, minLat: Infinity, maxLng: -Infinity, maxLat: -Infinity };
  forEachPosition(coords, ([lng, lat]) => {
    if (lng < box.minLng) box.minLng = lng;
    if (lng > box.maxLng) box.maxLng = lng;
    if (lat < box.minLat) box.minLat = lat;
    if (lat > box.maxLat) box.maxLat = lat;
  });
  return box;
}

function ringArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}

function ringCentroid(ring) {
  let twiceArea = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    twiceArea += cross;
    x += (ring[j][0] + ring[i][0]) * cross;
    y += (ring[j][1] + ring[i][1]) * cross;
  }
  if (Math.abs(twiceArea) < 1e-12) {
    const avg = ring.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
    return [avg[0] / ring.length, avg[1] / ring.length];
  }
  return [x / (3 * twiceArea), y / (3 * twiceArea)];
}

function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects = yi > point[1] !== yj > point[1]
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(point, polygon) {
  if (!pointInRing(point, polygon[0])) return false;
  for (let i = 1; i < polygon.length; i += 1) {
    if (pointInRing(point, polygon[i])) return false;
  }
  return true;
}

function pointInGeometry(point, geometry) {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') return pointInPolygon(point, geometry.coordinates);
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((polygon) => pointInPolygon(point, polygon));
  }
  return false;
}

/** 取面积最大的外环作为该要素的代表位置，用于归属省份与距离比较。 */
function representativePoint(geometry) {
  let best = null;
  let bestArea = -1;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    const ring = polygon[0];
    if (!ring || ring.length < 4) continue;
    const area = Math.abs(ringArea(ring));
    if (area > bestArea) {
      bestArea = area;
      best = ring;
    }
  }
  return best ? ringCentroid(best) : null;
}

function squaredDistance(a, b) {
  const latScale = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  const dx = (a[0] - b[0]) * latScale;
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

/** 清洗单个环：保留 6 位小数，去掉连续重复点，补上闭合点，丢弃退化环。 */
function cleanRing(ring) {
  const points = [];
  for (const position of ring) {
    const point = [round6(position[0]), round6(position[1])];
    const previous = points[points.length - 1];
    if (previous && previous[0] === point[0] && previous[1] === point[1]) continue;
    points.push(point);
  }
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) points.push([first[0], first[1]]);
  }
  if (points.length < 4 || ringArea(points) === 0) return null;
  return points;
}

function cleanPolygon(polygon) {
  if (!Array.isArray(polygon) || polygon.length === 0) return null;
  const outer = cleanRing(polygon[0]);
  if (!outer) return null;
  const holes = polygon.slice(1).map(cleanRing).filter(Boolean);
  return [outer, ...holes];
}

function cleanGeometry(geometry) {
  if (!geometry) return null;
  if (geometry.type === 'Polygon') {
    const polygon = cleanPolygon(geometry.coordinates);
    return polygon ? { type: 'Polygon', coordinates: polygon } : null;
  }
  if (geometry.type === 'MultiPolygon') {
    const polygons = geometry.coordinates.map(cleanPolygon).filter(Boolean);
    return polygons.length > 0 ? { type: 'MultiPolygon', coordinates: polygons } : null;
  }
  return null;
}

function countPositions(geometry) {
  let count = 0;
  forEachPosition(geometry.coordinates, () => { count += 1; });
  return count;
}

/* ---------- 市界：DataV GeoAtlas（GCJ-02）→ WGS84 + 轻量抽稀 ---------- */

const PI = Math.PI;
const GCJ_A = 6378245.0;
const GCJ_EE = 0.00669342162296594323;

function gcjTransformLat(x, y) {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  ret += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
  ret += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
  return ret;
}

function gcjTransformLng(x, y) {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  ret += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
  ret += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
  return ret;
}

/** DataV 边界是 GCJ-02（高德底图），底图与城市坐标是 WGS84，逐点换算。 */
function gcjToWgs([lng, lat]) {
  let wgsLng = lng;
  let wgsLat = lat;
  for (let i = 0; i < 3; i += 1) {
    const dLat = gcjTransformLat(wgsLng - 105, wgsLat - 35);
    const dLng = gcjTransformLng(wgsLng - 105, wgsLat - 35);
    const radLat = (wgsLat / 180) * PI;
    let magic = Math.sin(radLat);
    magic = 1 - GCJ_EE * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    const deltaLat = (dLat * 180) / (((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic)) * PI);
    const deltaLng = (dLng * 180) / ((GCJ_A / sqrtMagic) * Math.cos(radLat) * PI);
    wgsLat -= deltaLat;
    wgsLng -= deltaLng;
  }
  return [round6(wgsLng), round6(wgsLat)];
}

function squaredSegmentDistance(point, start, end) {
  let x = start[0];
  let y = start[1];
  let dx = end[0] - x;
  let dy = end[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) { x = end[0]; y = end[1]; }
    else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = point[0] - x;
  dy = point[1] - y;
  return dx * dx + dy * dy;
}

function douglasPeucker(points, tolerance) {
  if (points.length <= 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  let index = 0;
  let max = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const distance = squaredSegmentDistance(points[i], first, last);
    if (distance > max) { max = distance; index = i; }
  }
  if (max <= tolerance * tolerance) return [first, last];
  return [
    ...douglasPeucker(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...douglasPeucker(points.slice(index), tolerance),
  ];
}

/** 闭合环以最远两点为锚抽稀，避免首尾同点导致整环被压成一条线。 */
function simplifyRing(ring, tolerance) {
  if (ring.length < 6) return ring;
  const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
  const points = closed ? ring.slice(0, -1) : ring;
  if (points.length < 4) return ring;
  let far = 1;
  let max = -1;
  for (let i = 1; i < points.length; i += 1) {
    const distance = (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2;
    if (distance > max) { max = distance; far = i; }
  }
  const head = douglasPeucker(points.slice(0, far + 1), tolerance);
  const tail = douglasPeucker([...points.slice(far), points[0]], tolerance);
  const simplified = [...head.slice(0, -1), ...tail];
  return simplified.length >= 4 ? simplified : ring;
}

function simplifyGeometry(geometry, tolerance) {
  if (geometry.type === 'Polygon') {
    return { type: 'Polygon', coordinates: geometry.coordinates.map((ring) => simplifyRing(ring, tolerance)) };
  }
  return {
    type: 'MultiPolygon',
    coordinates: geometry.coordinates.map((polygon) => polygon.map((ring) => simplifyRing(ring, tolerance))),
  };
}

function convertGeometry(geometry) {
  if (geometry.type === 'Polygon') {
    return { type: 'Polygon', coordinates: geometry.coordinates.map((ring) => ring.map(gcjToWgs)) };
  }
  return {
    type: 'MultiPolygon',
    coordinates: geometry.coordinates.map((polygon) => polygon.map((ring) => ring.map(gcjToWgs))),
  };
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function fetchDataVCity(adcode, attempt = 1) {
  const url = `https://geo.datav.aliyun.com/areas_v3/bound/${adcode}.json`;
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 memory-room-build/1.0', Referer: 'https://datav.aliyun.com/' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (attempt >= 4) throw new Error(`拉取 ${adcode} 失败：${error.message}`);
    await wait(800 * attempt);
    return fetchDataVCity(adcode, attempt + 1);
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function loadSource() {
  const explicit = process.env.ADM2_PATH;
  const candidates = [
    explicit,
    path.join(os.tmpdir(), 'chn-adm2.geojson'),
    path.join(os.tmpdir(), 'chn-adm2-media.geojson'),
    CACHE_PATH,
  ].filter(Boolean);
  for (const file of candidates) {
    try {
      const text = await readFile(file, 'utf8');
      if (text.trimStart().startsWith('version https://git-lfs')) continue;
      const parsed = JSON.parse(text);
      if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
        console.log(`ADM2 源数据：${file}`);
        return parsed;
      }
    } catch {
      // 继续尝试下一个候选路径
    }
  }
  const text = await downloadSource();
  await writeFile(CACHE_PATH, text, 'utf8');
  console.log(`ADM2 源数据已下载：${CACHE_PATH}`);
  return JSON.parse(text);
}

async function downloadSource() {
  for (const url of [SOURCE_RAW, SOURCE_MEDIA]) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        console.log(`下载 ${url}（第 ${attempt} 次）…`);
        const res = await fetch(url, { redirect: 'follow' });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const text = await res.text();
        if (text.trimStart().startsWith('version https://git-lfs')) {
          throw new Error('GitHub 返回了 LFS 指针，改用 media 地址');
        }
        JSON.parse(text);
        return text;
      } catch (err) {
        console.warn(`失败：${err.message}`);
      }
    }
  }
  throw new Error('无法获取 geoBoundaries CHN ADM2 源数据，请通过 ADM2_PATH 指定本地文件');
}

function isMacauFeature(feature) {
  if (feature.properties?.shapeName) return false;
  const box = bboxOf(feature.geometry.coordinates);
  return box.minLng >= MACAU_BOUNDS.west
    && box.maxLng <= MACAU_BOUNDS.east
    && box.minLat >= MACAU_BOUNDS.south
    && box.maxLat <= MACAU_BOUNDS.north;
}

/** 用 DataV 省界只做归属判断：点落在哪个省，找不到就取最近省。 */
function provinceAssigner(datav) {
  const entries = datav.features
    .filter((feature) => feature.properties?.name && feature.properties?.adcode !== '100000_JD')
    .map((feature) => ({
      name: feature.properties.name,
      adcode: String(feature.properties.adcode ?? ''),
      feature,
      point: feature.properties?.centroid ?? representativePoint(feature.geometry),
      bbox: bboxOf(feature.geometry.coordinates),
    }));
  const overlaps = (a, b) => a.minLng < b.maxLng && a.maxLng > b.minLng && a.minLat < b.maxLat && a.maxLat > b.minLat;
  return (point, box) => {
    for (const entry of entries) {
      if (box && !overlaps(box, entry.bbox)) continue;
      if (pointInGeometry(point, entry.feature.geometry)) return entry;
    }
    let best = null;
    let bestDistance = Infinity;
    for (const entry of entries) {
      if (!entry.point) continue;
      const distance = squaredDistance(point, entry.point);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = entry;
      }
    }
    return best;
  };
}

/** 把原始 ADM2 清洗成快照：6 位小数、去掉连续重复点，并写入省份归属。 */
function prepareFeatures(raw, datav) {
  const assign = provinceAssigner(datav);
  const prepared = [];
  let skipped = 0;
  for (const feature of raw.features) {
    const geometry = cleanGeometry(feature.geometry);
    if (!geometry) {
      skipped += 1;
      continue;
    }
    let province = null;
    if (isMacauFeature({ ...feature, geometry })) {
      province = { name: '澳门特别行政区', adcode: '820000' };
    } else {
      const point = representativePoint(geometry);
      if (point) province = assign(point, bboxOf(geometry.coordinates));
    }
    if (!province) {
      skipped += 1;
      continue;
    }
    prepared.push({
      type: 'Feature',
      properties: {
        name: String(feature.properties?.shapeName ?? ''),
        shapeID: String(feature.properties?.shapeID ?? ''),
        province: province.name,
        provinceAdcode: province.adcode,
      },
      geometry,
    });
  }
  if (skipped > 0) console.warn(`跳过 ${skipped} 个无法归属或退化的 ADM2 要素`);
  return prepared;
}

async function loadAdm2(datav) {
  try {
    const snapshot = await readJson(SNAPSHOT_PATH);
    if (snapshot?.type === 'FeatureCollection' && Array.isArray(snapshot.features)) {
      const ready = snapshot.features.every((feature) => feature?.properties?.province);
      if (ready) {
        console.log(`ADM2 快照：${SNAPSHOT_PATH}`);
        return snapshot.features;
      }
    }
  } catch {
    // 没有快照时从原始 ADM2 生成
  }
  const raw = await loadSource();
  const prepared = prepareFeatures(raw, datav);
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(SNAPSHOT_PATH, JSON.stringify({ type: 'FeatureCollection', features: prepared }), 'utf8');
  console.log(`ADM2 快照已写出：${SNAPSHOT_PATH}`);
  return prepared;
}

/** 合并同一省份的全部单元。相邻单元共享顶点，并集会删掉内部边，只保留省界。 */
function unionProvince(features) {
  const polygons = features.map((feature) =>
    feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates,
  );
  if (polygons.length === 1) return cleanGeometry({ type: 'MultiPolygon', coordinates: polygons[0] });
  const merged = polygonClipping.union(polygons[0], ...polygons.slice(1));
  return cleanGeometry({ type: 'MultiPolygon', coordinates: merged });
}

async function main() {
  const datav = await readJson(DATAV_PATH);
  if (!Array.isArray(datav?.features)) throw new Error('缺少 scripts/data/china-provinces-datav.json');

  const adm2 = await loadAdm2(datav);
  console.log(`ADM2 单元：${adm2.length}`);

  const provinceMeta = datav.features
    .filter((feature) => feature.properties?.name && feature.properties?.adcode !== '100000_JD')
    .map((feature) => ({
      name: feature.properties.name,
      adcode: String(feature.properties.adcode ?? ''),
      centroid: feature.properties?.centroid ?? representativePoint(feature.geometry),
    }));

  const byProvince = new Map(provinceMeta.map((province) => [province.name, []]));
  let orphan = 0;
  for (const feature of adm2) {
    const name = feature.properties?.province;
    if (!byProvince.has(name)) {
      orphan += 1;
      continue;
    }
    byProvince.get(name).push(feature);
  }
  if (orphan > 0) console.warn(`有 ${orphan} 个 ADM2 单元的省份名不在 DataV 列表中`);

  const provinceFeatures = [];
  let provincePositions = 0;
  for (const province of provinceMeta) {
    const units = byProvince.get(province.name) ?? [];
    if (units.length === 0) throw new Error(`省份 ${province.name} 没有任何 ADM2 单元`);
    const geometry = unionProvince(units);
    if (!geometry) throw new Error(`省份 ${province.name} 的并集为空`);
    provincePositions += countPositions(geometry);
    provinceFeatures.push({
      type: 'Feature',
      properties: {
        name: province.name,
        adcode: province.adcode,
        centroid: province.centroid,
        level: 'province',
        source: 'geoBoundaries CHN ADM2 union',
      },
      geometry,
    });
    console.log(`  ${province.name}：${units.length} 个单元 → ${countPositions(geometry)} 个边界点`);
  }

  const provinceOutput = { type: 'FeatureCollection', features: provinceFeatures };
  await writeFile(PROVINCES_OUT, JSON.stringify(provinceOutput), 'utf8');

  // 城市边界：逐城按官方 adcode 从 DataV 取，无法精确对应的城市只保留标记点。
  const mapping = await readJson(CITY_MAPPING_PATH);
  const cityFeatures = [];
  let cityPositions = 0;
  for (const entry of mapping.cities) {
    const geojson = await fetchDataVCity(entry.adcode);
    const feature = geojson.features?.find((item) => String(item.properties?.adcode) === entry.adcode)
      ?? geojson.features?.[0];
    if (!feature?.geometry) throw new Error(`DataV 没有返回 ${entry.code}（${entry.adcode}）的边界`);
    const geometry = simplifyGeometry(convertGeometry(feature.geometry), mapping.simplifyTolerance);
    cityFeatures.push({
      type: 'Feature',
      properties: {
        codes: [entry.code],
        names: [entry.nameZh],
        province: entry.province,
        provinceAdcode: entry.provinceCode,
        adcode: entry.adcode,
        officialName: entry.officialName,
        level: entry.level,
        source: 'DataV GeoAtlas',
        license: 'DataV 学习交流（版权归高德开放平台）',
      },
      geometry,
    });
    cityPositions += countPositions(geometry);
  }

  await writeFile(CITIES_OUT, JSON.stringify({ type: 'FeatureCollection', features: cityFeatures }), 'utf8');
  console.log(
    `写出 ${CITIES_OUT}：${cityFeatures.length} 个城市边界（${mapping.unavailable.length} 个仅标记点），${cityPositions} 个点`,
  );

  const southSea = datav.features.find((feature) => feature.properties?.adcode === '100000_JD');
  if (!southSea) throw new Error('DataV 数据里没有南海诸岛要素');
  const southSeaGeometry = cleanGeometry(southSea.geometry);
  if (!southSeaGeometry) throw new Error('南海诸岛要素几何为空');
  await writeFile(
    SOUTH_SEA_OUT,
    JSON.stringify({
      type: 'Feature',
      properties: { name: '南海诸岛', adcode: '100000_JD', source: 'DataV GeoAtlas' },
      geometry: southSeaGeometry,
    }),
    'utf8',
  );

  const provinceSize = (await stat(PROVINCES_OUT)).size;
  const citySize = (await stat(CITIES_OUT)).size;
  const southSeaSize = (await stat(SOUTH_SEA_OUT)).size;
  console.log(`写出 ${PROVINCES_OUT}：${provinceFeatures.length} 个省，${provincePositions} 个点，${(provinceSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`写出 ${CITIES_OUT}：${cityFeatures.length} 个边界，${cityPositions} 个点，${(citySize / 1024).toFixed(1)} KB`);
  console.log(`写出 ${SOUTH_SEA_OUT}：${(southSeaSize / 1024).toFixed(1)} KB`);

  const sources = {
    files: [
      {
        file: 'public/geo/china-cities.json',
        title: 'China city boundaries per official adcode (DataV GeoAtlas)',
        source: '阿里云 DataV GeoAtlas / 高德开放平台；逐城按官方 6 位 adcode 取边界',
        url: 'https://geo.datav.aliyun.com/areas_v3/bound/{adcode}.json',
        license: 'DataV.GeoAtlas 数据仅供学习和交流使用，版权归高德开放平台；非国家测绘主管部门发布的政府版标准边界',
        licenseUrl: 'https://help.aliyun.com/zh/datav/datav-7-0/user-guide/datav-geoatlas-widgets/',
        modifications:
          '由 scripts/build-china-cities.mjs 生成。城市清单与逐城核对结果见 scripts/data/city-boundaries.json：'
          + '名称能与官方行政区精确对应的城市，按该 6 位 adcode 从 DataV 取边界；景区、镇、台湾城市等没有可对应行政边界的，'
          + '不画边界、只保留标记点，不再使用最近质心或相邻单元推断。DataV 原始坐标为 GCJ-02，已逐点换算为 WGS84；'
          + `坐标保留 6 位小数，并用 Douglas–Peucker 以 ${mapping.simplifyTolerance}° 容差抽稀（约为图面 1px 以下）。`
          + '直辖市与特别行政区仍复用省级轮廓。',
      },
      {
        file: 'public/geo/china-provinces.json',
        title: 'China province boundaries generated as the union of the same ADM2 units',
        source: 'geoBoundaries gbOpen, CHN ADM2, build 2023-12-12 (boundaries represented 2017)',
        url: `https://github.com/wmgeolab/geoBoundaries/blob/${SOURCE_COMMIT}/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson`,
        downloadUrl: 'https://www.geoboundaries.org/api/current/gbOpen/CHN/ADM2/',
        license: 'Open Data Commons Public Domain Dedication and License (PDDL) v1.0',
        licenseUrl: 'https://opendatacommons.org/licenses/pddl/1-0/',
        modifications:
          '由 scripts/build-china-cities.mjs 用 polygon-clipping 把同一省份的全部 ADM2 单元合并生成；不单独简化省界，'
          + '省界与市界共享完全相同的顶点，城市多边形并集与省界重合。省份名称、adcode、centroid 取自 DataV GeoAtlas，'
          + '仅用于命名与归属判断，几何全部来自 ADM2。澳门在 ADM2 中是没有 shapeName 的单元，按范围识别后并入澳门特别行政区；'
          + '台湾省由 20 个 ADM2 单元合并；南海诸岛不在 ADM2 覆盖范围内，另见 china-south-sea.json。坐标保留 6 位小数。',
      },
      {
        file: 'public/geo/china-south-sea.json',
        title: 'South China Sea islands inset (decoration only, not used for province or city boundaries)',
        source: 'DataV GeoAtlas 100000_JD feature, extracted from the former public/geo/china-provinces.json',
        url: 'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json',
        license: 'DataV GeoAtlas 地理数据（阿里云），仅用于地图角落的南海诸岛示意，不参与省界/市界几何',
        licenseUrl: 'https://datav.aliyun.com/portal/school/atlas/area_selector',
        modifications:
          '由 scripts/build-china-cities.mjs 从 scripts/data/china-provinces-datav.json 中抽取 100000_JD 要素，只保留经纬度并四舍五入到 6 位小数。'
          + '该文件仅用于右下角南海诸岛小图的岛礁示意；省界、市界、雾层与点亮填色全部使用 ADM2 同源数据。',
      },
    ],
  };
  await writeFile(SOURCES_OUT, JSON.stringify(sources, null, 2), 'utf8');
  console.log(`许可：${LICENSE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
