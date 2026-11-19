/**
 * 生成 public/geo/china-cities.json：从 geoBoundaries CHN ADM2 全量边界中，
 * 只保留应用内城市列表用到的行政边界，并保持 buildCityBoundaryIndex 需要的格式：
 *   Feature.properties.codes: string[]
 *   Feature.properties.names?: string[]
 * 坐标系为 WGS84（GeoJSON 默认的 lon/lat）。
 *
 * 数据来源（PDDL 1.0）：
 *   https://github.com/wmgeolab/geoBoundaries/blob/9469f09/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson
 *   https://www.geoboundaries.org/api/current/gbOpen/CHN/ADM2/
 *
 * 用法：
 *   node scripts/build-china-cities.mjs
 *   ADM2_PATH=/path/to/geoBoundaries-CHN-ADM2.geojson node scripts/build-china-cities.mjs
 *
 * 若本地没有源文件，会依次尝试 raw.githubusercontent.com / media.githubusercontent.com
 * 下载到系统临时目录。GitHub 的 raw 地址对 LFS 文件返回指针文本，遇到时会自动换 media 地址。
 */
import { readFile, writeFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const SOURCE_COMMIT = '9469f09';
const SOURCE_RAW =
  `https://raw.githubusercontent.com/wmgeolab/geoBoundaries/${SOURCE_COMMIT}/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson`;
const SOURCE_MEDIA =
  `https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/${SOURCE_COMMIT}/releaseData/gbOpen/CHN/ADM2/geoBoundaries-CHN-ADM2.geojson`;
const LICENSE = 'PDDL 1.0';

const ROOT = process.cwd();
const CITIES_PATH = path.join(ROOT, 'public', 'cities', 'cities.json');
const PROVINCES_PATH = path.join(ROOT, 'public', 'geo', 'china-provinces.json');
const OUT_PATH = path.join(ROOT, 'public', 'geo', 'china-cities.json');
const REFERENCE_PATH = path.join(ROOT, 'public', 'geo', 'china-cities.json');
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
/** 台湾城市与三沙保持圆圈标记，不臆造边界。 */
const SKIP_CODES = new Set([
  'CN-SANSHA',
  'CN-TAIPEI',
  'CN-KAOHSIUNG',
  'CN-TAICHUNG',
  'CN-TAINAN',
  'CN-HUALIEN',
  'CN-KENTING',
]);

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
        console.log(`源数据：${file}`);
        return parsed;
      }
    } catch {
      // 继续尝试下一个候选路径
    }
  }
  const text = await downloadSource();
  await writeFile(CACHE_PATH, text, 'utf8');
  console.log(`源数据已下载：${CACHE_PATH}`);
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

function provinceAssigner(provinces) {
  const entries = provinces.features.map((feature) => {
    const point = feature.properties?.centroid ?? representativePoint(feature.geometry);
    return { name: feature.properties?.name ?? '', feature, point };
  });
  return (point) => {
    const direct = entries.find((entry) => entry.name && pointInGeometry(point, entry.feature.geometry));
    if (direct) return direct.name;
    let best = null;
    let bestDistance = Infinity;
    for (const entry of entries) {
      if (!entry.name || !entry.point) continue;
      const distance = squaredDistance(point, entry.point);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = entry;
      }
    }
    return best?.name ?? '';
  };
}

function bboxDistance(a, b) {
  return Math.abs(a.minLng - b.minLng)
    + Math.abs(a.maxLng - b.maxLng)
    + Math.abs(a.minLat - b.minLat)
    + Math.abs(a.maxLat - b.maxLat);
}

async function loadReference() {
  try {
    const raw = await readJson(REFERENCE_PATH);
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
  const [cities, provinces, source, reference] = await Promise.all([
    readJson(CITIES_PATH),
    readJson(PROVINCES_PATH),
    loadSource(),
    loadReference(),
  ]);

  if (!Array.isArray(cities)) throw new Error('cities.json 格式异常');
  const provinceOf = provinceAssigner(provinces);

  const targets = cities.filter(
    (city) => city.country === '中国'
      && !(city.code in REGION_PROVINCE_BY_CODE)
      && !SKIP_CODES.has(city.code),
  );
  console.log(`目标城市：${targets.length}（源要素：${source.features.length}）`);

  const candidates = [];
  let rawPositions = 0;
  for (const feature of source.features) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    rawPositions += countPositions(geometry);
    const point = representativePoint(geometry);
    if (!point) continue;
    const shapeName = String(feature.properties?.shapeName ?? '');
    candidates.push({
      feature,
      shapeName,
      base: baseShapeName(shapeName),
      point,
      province: provinceOf(point),
      bbox: bboxOf(geometry.coordinates),
    });
  }

  const byProvince = new Map();
  for (const candidate of candidates) {
    if (!byProvince.has(candidate.province)) byProvince.set(candidate.province, []);
    byProvince.get(candidate.province).push(candidate);
  }

  const chosen = new Map(); // candidate -> codes[]
  const methods = [];
  for (const city of targets) {
    const name = normalizeName(city.nameEn);
    const pool = byProvince.get(city.province) ?? [];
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
  const features = [];
  let outPositions = 0;
  for (const [candidate, entries] of chosen) {
    const geometry = cleanGeometry(candidate.feature.geometry);
    if (!geometry) {
      console.warn(`跳过退化几何：${candidate.shapeName}`);
      continue;
    }
    const codes = entries.map((entry) => entry.code);
    codes.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    const names = [...new Set(entries.map((entry) => entry.nameZh))];
    features.push({
      type: 'Feature',
      properties: { codes, names },
      geometry,
    });
    outPositions += countPositions(geometry);
  }
  features.sort(
    (a, b) => (order.get(a.properties.codes[0]) ?? 0) - (order.get(b.properties.codes[0]) ?? 0),
  );

  const output = { type: 'FeatureCollection', features };
  await writeFile(OUT_PATH, JSON.stringify(output), 'utf8');
  const info = await stat(OUT_PATH);

  const named = methods.filter((entry) => entry.method === 'name-exact' || entry.method === 'name-prefix');
  const referenced = methods.filter((entry) => entry.method === 'reference-match');
  const fallbacks = methods.filter(
    (entry) => !['name-exact', 'name-prefix', 'reference-match'].includes(entry.method),
  );
  console.log(`写出：${OUT_PATH}`);
  console.log(`要素 ${features.length}，编码 ${methods.length}，源坐标 ${rawPositions} → 输出坐标 ${outPositions}`);
  console.log(`文件大小：${(info.size / 1024 / 1024).toFixed(2)} MB`);
  console.log(`名称匹配 ${named.length}，沿用旧映射 ${referenced.length}，回退 ${fallbacks.length}`);
  for (const entry of fallbacks) {
    console.log(`  回退 ${entry.city.code} ${entry.city.nameZh} → ${entry.picked.shapeName}（${entry.method}）`);
  }
  console.log(`许可：${LICENSE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
