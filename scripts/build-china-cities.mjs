/**
 * 生成中国地图的省界与市界：两级共用同一套 geoBoundaries CHN ADM2 数据。
 *
 *   public/geo/china-provinces.json  省级轮廓 = 该省全部 ADM2 单元的并集
 *   public/geo/china-cities.json     应用内 164 个城市对应的 ADM2 单元
 *   public/geo/china-south-sea.json  南海诸岛小图（仅装饰，不参与省界/市界）
 *
 * 省界不再单独取一套省级边界，而是由市界同一批多边形按省合并得到，
 * 因此省界与市界必然共用同一条边：相邻单元共享完全相同的顶点，
 * 并集只删掉内部边，不会出现缝隙、重叠或跨省溢出。
 *
 * 数据来源（PDDL 1.0）：
 *   https://github.com/wmgeolab/geoBoundaries/blob/9469f09/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson
 *
 * 省份名称 / adcode / centroid 与南海诸岛小图取自 DataV GeoAtlas，
 * 只用于命名、归属判断和小图装饰，不进入省界或市界几何。
 *
 * 用法：
 *   node scripts/build-china-cities.mjs
 *   ADM2_PATH=/path/to/geoBoundaries-CHN-ADM2.geojson node scripts/build-china-cities.mjs
 *
 * 首次生成会把清洗后的 ADM2 快照写到 scripts/data/china-adm2.json（带 province 属性），
 * 之后直接读快照即可离线复现；快照与生成脚本一并提交。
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
const CITIES_PATH = path.join(ROOT, 'public', 'cities', 'cities.json');
const DATAV_PATH = path.join(DATA_DIR, 'china-provinces-datav.json');
const SNAPSHOT_PATH = path.join(DATA_DIR, 'china-adm2.json');
const PROVINCES_OUT = path.join(ROOT, 'public', 'geo', 'china-provinces.json');
const CITIES_OUT = path.join(ROOT, 'public', 'geo', 'china-cities.json');
const SOUTH_SEA_OUT = path.join(ROOT, 'public', 'geo', 'china-south-sea.json');
const SOURCES_OUT = path.join(ROOT, 'public', 'geo', 'SOURCES.json');
const CACHE_PATH = path.join(os.tmpdir(), 'geoBoundaries-CHN-ADM2.geojson');

/** 直辖市与特别行政区在渲染时复用省级轮廓，不需要 ADM2 条目。 */
const REGION_PROVINCE_BY_CODE = {
  'CN-BEIJING': '北京市',
  'CN-SHANGHAI': '上海市',
  'CN-TIANJIN': '天津市',
  'CN-CHONGQING': '重庆市',
  'CN-HONGKONG': '香港特别行政区',
  'CN-MACAU': '澳门特别行政区',
};
/** 台湾城市与三沙保持圆圈标记，不臆造城市边界。 */
const SKIP_CODES = new Set([
  'CN-SANSHA',
  'CN-TAIPEI',
  'CN-KAOHSIUNG',
  'CN-TAICHUNG',
  'CN-TAINAN',
  'CN-HUALIEN',
  'CN-KENTING',
]);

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

function normalizeName(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');
}

const ADMIN_SUFFIXES = [
  'zizhixian',
  'zizhizhou',
  'zizhiqi',
  'zizhiqu',
  'zizhi',
  'diqu',
  'meng',
  'xian',
  'shi',
  'qu',
  'zhou',
  'qi',
];

/** geoBoundaries 的 shapeName 是无声调拼音 + 行政后缀，如 Shijiazhuangshi、Mohexian。 */
function baseShapeName(shapeName) {
  let name = normalizeName(shapeName);
  for (const suffix of ADMIN_SUFFIXES) {
    if (name.length > suffix.length + 1 && name.endsWith(suffix)) {
      name = name.slice(0, -suffix.length);
      break;
    }
  }
  return name;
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

function bboxDistance(a, b) {
  return Math.abs(a.minLng - b.minLng)
    + Math.abs(a.maxLng - b.maxLng)
    + Math.abs(a.minLat - b.minLat)
    + Math.abs(a.maxLat - b.maxLat);
}

async function loadReference() {
  try {
    const raw = await readJson(CITIES_OUT);
    if (raw?.type !== 'FeatureCollection' || !Array.isArray(raw.features)) return new Map();
    const byCode = new Map();
    for (const feature of raw.features) {
      const codes = Array.isArray(feature?.properties?.codes) ? feature.properties.codes : [];
      for (const code of codes) {
        if (!byCode.has(code) && feature.geometry) {
          byCode.set(code, { geometry: feature.geometry, bbox: bboxOf(feature.geometry.coordinates) });
        }
      }
    }
    return byCode;
  } catch {
    return new Map();
  }
}

async function main() {
  const [cities, datav, reference] = await Promise.all([
    readJson(CITIES_PATH),
    readJson(DATAV_PATH),
    loadReference(),
  ]);
  if (!Array.isArray(cities)) throw new Error('cities.json 格式异常');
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

  // 城市边界：只保留应用内城市对应的单元；直辖市与特别行政区继续复用省级轮廓。
  const targets = cities.filter(
    (city) => city.country === '中国'
      && !(city.code in REGION_PROVINCE_BY_CODE)
      && !SKIP_CODES.has(city.code),
  );
  console.log(`目标城市：${targets.length}`);

  const candidates = adm2.map((feature) => {
    const point = representativePoint(feature.geometry);
    const shapeName = String(feature.properties?.name ?? '');
    return {
      feature,
      shapeName,
      base: baseShapeName(shapeName),
      point,
      province: feature.properties?.province,
      bbox: bboxOf(feature.geometry.coordinates),
    };
  });
  const candidatesByProvince = new Map();
  for (const candidate of candidates) {
    if (!candidatesByProvince.has(candidate.province)) candidatesByProvince.set(candidate.province, []);
    candidatesByProvince.get(candidate.province).push(candidate);
  }

  const chosen = new Map();
  const methods = [];
  for (const city of targets) {
    const name = normalizeName(city.nameEn);
    const pool = candidatesByProvince.get(city.province) ?? [];
    const cityPoint = [city.lng, city.lat];

    let picked = null;
    let method = '';

    // 旧文件里已有的人工核对结果优先：同一份 ADM2 数据里常有同名单位
    // （例如市区与周边县、旧译名与新译名），用包围盒最接近的要素保持历次生成结果一致。
    const ref = reference.get(city.code);
    if (ref) {
      let bestRef = null;
      let bestRefDistance = 0.02;
      for (const candidate of pool) {
        const distance = bboxDistance(candidate.bbox, ref.bbox);
        if (distance < bestRefDistance) {
          bestRef = candidate;
          bestRefDistance = distance;
        }
      }
      if (bestRef) {
        picked = bestRef;
        method = 'reference-match';
      }
    }

    let exact = null;
    let prefix = null;
    let contained = null;
    let nearest = null;
    let exactDistance = Infinity;
    let prefixDistance = Infinity;
    let containedDistance = Infinity;
    let nearestDistance = Infinity;

    if (!picked) {
      for (const candidate of pool) {
        const distance = squaredDistance(cityPoint, candidate.point);
        if (name.length >= 3 && candidate.base === name) {
          if (distance < exactDistance) {
            exact = candidate;
            exactDistance = distance;
          }
        } else if (
          candidate.base.length >= 3
          && name.length >= 3
          && (name.startsWith(candidate.base) || candidate.base.startsWith(name))
        ) {
          if (distance < prefixDistance) {
            prefix = candidate;
            prefixDistance = distance;
          }
        }
        if (distance < nearestDistance) {
          nearest = candidate;
          nearestDistance = distance;
        }
        if (distance < containedDistance && distance < 4) {
          if (pointInGeometry(cityPoint, candidate.feature.geometry)) {
            contained = candidate;
            containedDistance = distance;
          }
        }
      }
    }

    if (!picked) {
      picked = exact;
      method = 'name-exact';
    }
    if (!picked && prefix) {
      picked = prefix;
      method = 'name-prefix';
    }
    if (!picked && contained) {
      picked = contained;
      method = 'centroid-inside';
    }
    if (!picked && nearest) {
      picked = nearest;
      method = 'nearest-centroid';
    }
    if (!picked) {
      // 省份归属可能因要素大部分在海上而缺失，最后在全部要素里找包含点或最近质心。
      for (const candidate of candidates) {
        const distance = squaredDistance(cityPoint, candidate.point);
        if (distance < nearestDistance) {
          nearest = candidate;
          nearestDistance = distance;
        }
        if (distance < containedDistance && distance < 4 && pointInGeometry(cityPoint, candidate.feature.geometry)) {
          contained = candidate;
          containedDistance = distance;
        }
      }
      picked = contained ?? nearest;
      method = contained ? 'centroid-inside-global' : 'nearest-centroid-global';
    }
    if (!picked) throw new Error(`无法为 ${city.code} ${city.nameZh} 找到 ADM2 边界`);
    if (!chosen.has(picked)) chosen.set(picked, []);
    chosen.get(picked).push({ code: city.code, nameZh: city.nameZh });
    methods.push({ city, picked, method });
  }

  const order = new Map(targets.map((city, index) => [city.code, index]));
  const cityFeatures = [];
  let cityPositions = 0;
  for (const [candidate, entries] of chosen) {
    const geometry = candidate.feature.geometry;
    const codes = entries.map((entry) => entry.code);
    codes.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    const names = [...new Set(entries.map((entry) => entry.nameZh))];
    cityFeatures.push({
      type: 'Feature',
      properties: {
        codes,
        names,
        province: candidate.province,
        provinceAdcode: candidate.feature.properties?.provinceAdcode ?? '',
      },
      geometry,
    });
    cityPositions += countPositions(geometry);
  }
  cityFeatures.sort(
    (a, b) => (order.get(a.properties.codes[0]) ?? 0) - (order.get(b.properties.codes[0]) ?? 0),
  );

  await writeFile(CITIES_OUT, JSON.stringify({ type: 'FeatureCollection', features: cityFeatures }), 'utf8');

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

  const fallbacks = methods.filter(
    (entry) => !['name-exact', 'name-prefix', 'reference-match'].includes(entry.method),
  );
  const provinceSize = (await stat(PROVINCES_OUT)).size;
  const citySize = (await stat(CITIES_OUT)).size;
  const southSeaSize = (await stat(SOUTH_SEA_OUT)).size;
  console.log(`写出 ${PROVINCES_OUT}：${provinceFeatures.length} 个省，${provincePositions} 个点，${(provinceSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`写出 ${CITIES_OUT}：${cityFeatures.length} 个边界，${methods.length} 个编码，${cityPositions} 个点，${(citySize / 1024).toFixed(1)} KB`);
  console.log(`写出 ${SOUTH_SEA_OUT}：${(southSeaSize / 1024).toFixed(1)} KB`);
  console.log(`匹配：名称 ${methods.filter((m) => m.method.startsWith('name-')).length}，沿用旧映射 ${methods.filter((m) => m.method === 'reference-match').length}，回退 ${fallbacks.length}`);
  for (const entry of fallbacks) {
    console.log(`  回退 ${entry.city.code} ${entry.city.nameZh} → ${entry.picked.shapeName}（${entry.method}）`);
  }

  const sources = {
    files: [
      {
        file: 'public/geo/china-cities.json',
        title: 'China city boundaries (geoBoundaries CHN ADM2, same source as province boundaries)',
        source: 'geoBoundaries gbOpen, CHN ADM2, build 2023-12-12 (boundaries represented 2017)',
        url: `https://github.com/wmgeolab/geoBoundaries/blob/${SOURCE_COMMIT}/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson`,
        downloadUrl: 'https://www.geoboundaries.org/api/current/gbOpen/CHN/ADM2/',
        license: 'Open Data Commons Public Domain Dedication and License (PDDL) v1.0',
        licenseUrl: 'https://opendatacommons.org/licenses/pddl/1-0/',
        modifications:
          '由 scripts/build-china-cities.mjs 生成。以 public/cities/cities.json 为城市清单，逐城匹配同一份 geoBoundaries CHN ADM2 单元（Pinned commit '
          + `${SOURCE_COMMIT}）：优先沿用旧文件已核对的要素（按包围盒对应），否则用 nameEn 与 shapeName 的无声调拼音做精确/前缀匹配，再以点落在要素内或省内最近质心兜底。`
          + '直辖市、特别行政区、三沙与台湾城市保持原有圆圈/省级轮廓处理。坐标保留 6 位小数，去除连续重复点与退化环；每个要素新增 province / provinceAdcode，'
          + '与 china-provinces.json 来自同一批 ADM2 单元。未做任何简化或抽稀。',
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
