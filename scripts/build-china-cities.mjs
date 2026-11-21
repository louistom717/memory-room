/**
 * 生成中国地图的省级与市级行政区划边界。
 *
 *   public/geo/china-prefectures.json  省内全部下辖单元（市块 / 区县块）
 *   public/geo/china-provinces.json    省界 = 同一省内全部下辖单元的并集
 *   public/geo/china-cities.json       应用内县级城市（adcode 不在地级分区里）的高亮边界
 *   public/geo/china-south-sea.json    南海诸岛岛礁与海上国境线（右下小图，不参与省界/市界）
 *
 * 只有一个数据源：阿里云 DataV GeoAtlas 的官方 6 位 adcode 边界（数据来自高德开放平台）。
 * 逐省读取 `{adcode}_full.json` 的下辖单元，绝不另取一套省级轮廓：
 *   - 市界：直接写出这批单元；
 *   - 省界：把同一批单元的所有环拆成无向边，相邻单元之间成对出现的边是内部边、成对抵消，
 *     剩下的边就是省界，再按端点串成闭环。省界因此天然由市块顶点组成，二者共用完全相同的顶点。
 * 合并过程不做 Douglas–Peucker、不取最近邻、不拟合，避免再次出现省界与市界错开。
 * 逐省登记见 scripts/data/province-boundaries.json，原始数据缓存见 scripts/data/datav-cache/。
 *
 * 南海诸岛小图由两个同源要素组成：三沙市（460300）的岛礁块 + 100000_JD 海上国境线（十段线）。
 * 二者只在小图中呈现，不并入省界、市界或点亮填色。
 *
 * 已知限制（继续如实保留）：
 *   - 台湾：DataV 只有省级 710000.json，查不到下辖市界，按省级绘制并注明；
 *   - 三沙（460300）：辖区覆盖南海诸岛、超出主图取景，不并入省市边界，只在右下角小图中呈现；
 *   - 景区与镇类目的地：没有对应行政 adcode，查不到边界，只保留标记点。
 *
 * 用法：
 *   node scripts/build-china-cities.mjs            # 优先读本地缓存，缺失时才联网
 *   node scripts/build-china-cities.mjs --offline  # 只用缓存，缺文件直接报错
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'scripts', 'data');
const REGISTRY_PATH = path.join(DATA_DIR, 'province-boundaries.json');
const CITY_MAPPING_PATH = path.join(DATA_DIR, 'city-boundaries.json');
const SOUTH_SEA_SOURCE = path.join(DATA_DIR, 'china-provinces-datav.json');
const PREFECTURES_OUT = path.join(ROOT, 'public', 'geo', 'china-prefectures.json');
const PROVINCES_OUT = path.join(ROOT, 'public', 'geo', 'china-provinces.json');
const CITIES_OUT = path.join(ROOT, 'public', 'geo', 'china-cities.json');
const SOUTH_SEA_OUT = path.join(ROOT, 'public', 'geo', 'china-south-sea.json');
const SOURCES_OUT = path.join(ROOT, 'public', 'geo', 'SOURCES.json');

const OFFLINE = process.argv.includes('--offline');
const DATAV_BASE = 'https://geo.datav.aliyun.com/areas_v3/bound';
const LICENSE = 'DataV.GeoAtlas 数据仅供学习和交流使用，版权归高德开放平台；不是国家测绘主管部门发布的政府版标准边界';
const LICENSE_URL = 'https://help.aliyun.com/zh/datav/datav-7-0/user-guide/datav-geoatlas-widgets/';

const round6 = (value) => Math.round(value * 1e6) / 1e6;
const vkey = ([lng, lat]) => `${lng},${lat}`;

/* ---------- GCJ-02 → WGS84（DataV 为高德底图） ---------- */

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

/** 逐点换算；同一对共享顶点输入相同、输出也相同，所以相邻单元的共享边仍然逐点重合。 */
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

/* ---------- 几何工具 ---------- */

function ringArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}

/** 清洗并换算单个环：去连续重复点、补闭合点、丢弃退化环。 */
function cleanRing(ring) {
  const points = [];
  for (const position of ring) {
    const point = gcjToWgs(position);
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
  const outer = cleanRing(polygon[0] ?? []);
  if (!outer) return null;
  const holes = polygon.slice(1).map(cleanRing).filter(Boolean);
  return [outer, ...holes];
}

/** 清洗几何并保留 Polygon / MultiPolygon 结构，供市块逐条输出。 */
function cleanGeometry(geometry) {
  if (geometry.type === 'Polygon') {
    const polygon = cleanPolygon(geometry.coordinates);
    return polygon ? { type: 'Polygon', coordinates: polygon } : null;
  }
  const polygons = geometry.coordinates.map(cleanPolygon).filter(Boolean);
  return polygons.length > 0 ? { type: 'MultiPolygon', coordinates: polygons } : null;
}

function polygonsOf(geometry) {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

function eachRing(geometry, cb) {
  for (const polygon of polygonsOf(geometry)) for (const ring of polygon) cb(ring);
}

function geometryArea(geometry) {
  let total = 0;
  for (const polygon of polygonsOf(geometry)) {
    total += Math.abs(ringArea(polygon[0]));
    for (const hole of polygon.slice(1)) total -= Math.abs(ringArea(hole));
  }
  return total;
}

function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > point[1] !== yj > point[1]
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/* ---------- 省界：由省内全部市块的边界边串成闭环 ---------- */

/**
 * 把同一省全部单元的环拆成无向边：成对出现的边是两个单元之间的内部接缝，成对抵消；
 * 只出现奇数次的边就是省界。再把省界边按端点串成闭环，复用市块的原顶点。
 */
function buildProvinceGeometry(units, provinceName) {
  const rings = [];
  for (const unit of units) eachRing(unit.geometry, (ring) => rings.push(ring));

  const edgeCounts = new Map();
  const vertexOf = new Map();
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i += 1) {
      const a = vkey(ring[i - 1]);
      const b = vkey(ring[i]);
      if (a === b) continue;
      vertexOf.set(a, ring[i - 1]);
      vertexOf.set(b, ring[i]);
      const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
      edgeCounts.set(edge, (edgeCounts.get(edge) ?? 0) + 1);
    }
  }

  const adjacent = new Map();
  for (const [edge, count] of edgeCounts) {
    if (count % 2 === 0) continue;
    const [a, b] = edge.split('|');
    if (!adjacent.has(a)) adjacent.set(a, []);
    if (!adjacent.has(b)) adjacent.set(b, []);
    adjacent.get(a).push(b);
    adjacent.get(b).push(a);
  }
  if (adjacent.size === 0) throw new Error(`${provinceName} 没有可用的省界边`);

  for (const [vertex, neighbours] of adjacent) {
    if (neighbours.length !== 2) {
      throw new Error(`${provinceName} 的省界在 ${vertex} 处不是简单闭环（度数 ${neighbours.length}）`);
    }
  }

  const used = new Set();
  const boundaryRings = [];
  for (const start of adjacent.keys()) {
    if (!adjacent.get(start).some((next) => !used.has(start < next ? `${start}|${next}` : `${next}|${start}`))) continue;
    const ring = [];
    let current = start;
    let previous = null;
    while (true) {
      ring.push(vertexOf.get(current));
      const next = adjacent.get(current).find((candidate) => {
        if (candidate === previous) return false;
        const edge = current < candidate ? `${current}|${candidate}` : `${candidate}|${current}`;
        return !used.has(edge);
      });
      if (!next) throw new Error(`${provinceName} 的省界在 ${current} 处断开`);
      used.add(current < next ? `${current}|${next}` : `${next}|${current}`);
      previous = current;
      current = next;
      if (current === start) break;
    }
    ring.push(vertexOf.get(start));
    if (ring.length >= 4) boundaryRings.push(ring);
  }

  // 区分外环与洞：洞会被某个外环包含；按包含链深度奇偶判断。
  const infos = boundaryRings.map((ring) => ({ ring, area: Math.abs(ringArea(ring)), parent: -1, depth: 0 }));
  infos.sort((a, b) => b.area - a.area);
  for (let i = 0; i < infos.length; i += 1) {
    let parent = -1;
    for (let j = 0; j < i; j += 1) {
      if (pointInRing(infos[i].ring[0], infos[j].ring)) {
        if (parent === -1 || infos[j].area < infos[parent].area) parent = j;
      }
    }
    infos[i].parent = parent;
    infos[i].depth = parent === -1 ? 0 : infos[parent].depth + 1;
  }

  const polygons = new Map();
  for (const info of infos) {
    if (info.depth % 2 === 0) {
      const ring = ringArea(info.ring) >= 0 ? info.ring : info.ring.slice().reverse();
      polygons.set(info, [ring]);
    } else {
      const parent = infos[info.parent];
      const polygon = polygons.get(parent);
      if (!polygon) throw new Error(`${provinceName} 的省界洞没有归属`);
      const hole = ringArea(info.ring) <= 0 ? info.ring : info.ring.slice().reverse();
      polygon.push(hole);
    }
  }

  const coordinates = [...polygons.values()];
  if (coordinates.length === 1) return { type: 'Polygon', coordinates: coordinates[0] };
  return { type: 'MultiPolygon', coordinates };
}

/* ---------- 读取 / 下载 DataV 数据 ---------- */

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

function cacheFile(sourceFile) {
  return path.join(DATA_DIR, sourceFile);
}

async function fetchDataV(url) {
  if (OFFLINE) throw new Error(`离线模式缺少 ${url}`);
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 memory-room-build/1.0', Referer: 'https://datav.aliyun.com/' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 700 * attempt); });
    }
  }
  throw new Error(`拉取失败：${url}`);
}

/** 逐省读取缓存；缺失时才联网并把原始 JSON 写回缓存，保证下次可以离线复现。 */
async function loadProvinceData(entry) {
  const file = cacheFile(entry.sourceFile);
  try {
    const text = await readFile(file, 'utf8');
    return JSON.parse(text);
  } catch {
    console.log(`缓存缺失，下载 ${entry.sourceUrl}`);
    const text = await fetchDataV(entry.sourceUrl);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text, 'utf8');
    return JSON.parse(text);
  }
}

async function loadLocalOrFetch(adcode) {
  const file = cacheFile(path.join('datav-cache', `${adcode}.json`));
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    const text = await fetchDataV(`${DATAV_BASE}/${adcode}.json`);
    await writeFile(file, text, 'utf8');
    return JSON.parse(text);
  }
}

/* ---------- 主流程 ---------- */

const CITIES_PATH = path.join(ROOT, 'public', 'cities', 'cities.json');

/** 自治州名称里的民族限定词，用于还原与现有城市库一致的短名（恩施土家族苗族自治州 → 恩施）。 */
const ETHNIC_WORDS = [
  '蒙古', '维吾尔', '土家', '哈萨克', '柯尔克孜', '布依', '朝鲜', '哈尼', '傈僳', '景颇',
  '达斡尔', '仫佬', '撒拉', '毛南', '仡佬', '锡伯', '阿昌', '普米', '塔吉克', '乌孜别克',
  '俄罗斯', '鄂温克', '德昂', '保安', '裕固', '塔塔尔', '独龙', '鄂伦春', '赫哲', '门巴',
  '珞巴', '基诺', '回', '藏', '苗', '彝', '壮', '满', '侗', '瑶', '白', '傣', '佤', '畲',
  '高山', '拉祜', '水', '东乡', '纳西', '土', '羌', '布朗', '怒', '京',
];

function shortCityName(officialName) {
  if (officialName.endsWith('市')) return officialName.slice(0, -1);
  if (officialName.endsWith('地区')) return officialName.slice(0, -2);
  if (officialName.endsWith('盟')) return officialName.slice(0, -1);
  if (officialName.endsWith('自治州')) {
    // 取所有民族限定词中出现得最早的位置，避免按词表顺序误截（文山壮族苗族自治州 → 文山）。
    let cut = officialName.length - 3;
    for (const word of ETHNIC_WORDS) {
      const index = officialName.indexOf(word);
      if (index >= 2 && index < cut) cut = index;
    }
    return officialName.slice(0, cut);
  }
  return officialName;
}

function cityLine(city) {
  return `  { "code": ${JSON.stringify(city.code)}, "nameZh": ${JSON.stringify(city.nameZh)}, `
    + `"nameEn": ${JSON.stringify(city.nameEn)}, "country": "中国", `
    + `"province": ${JSON.stringify(city.province)}, "lng": ${city.lng}, "lat": ${city.lat} }`;
}

/** 城市清单保持一行一条的既有排版，只在末尾追加新增城市，避免整文件重排。 */
async function appendCities(appCities) {
  if (appCities.length === 0) return;
  const raw = await readFile(CITIES_PATH, 'utf8');
  const trimmed = raw.replace(/\s*\]\s*$/, '');
  await writeFile(CITIES_PATH, `${trimmed},\n${appCities.map(cityLine).join(',\n')}\n]\n`, 'utf8');
}

/**
 * 把主图里全部地级行政区的官方 adcode 与可选城市一一对应。
 * 编码统一用 CN-{adcode}，坐标用同一个 adcode 要素的官方中心点（GCJ-02 已换算 WGS84），
 * 不按名称或质心去匹配边界；已有条目（含已有拼音编码）保持不动。
 */
async function syncPrefectureCities(mapping, prefectureMeta) {
  const cityList = await readJson(CITIES_PATH);
  const usedCodes = new Set(cityList.map((city) => city.code));
  const usedNames = new Set(
    cityList.filter((city) => city.country === '中国').map((city) => city.nameZh),
  );
  const mappedAdcodes = new Set(mapping.cities.map((city) => String(city.adcode)));
  const mappings = [];
  const appCities = [];

  for (const meta of [...prefectureMeta.values()].sort((a, b) => a.adcode.localeCompare(b.adcode))) {
    if (mappedAdcodes.has(meta.adcode)) continue;
    const code = `CN-${meta.adcode}`;
    if (usedCodes.has(code)) throw new Error(`城市编码 ${code} 已被占用`);
    let nameZh = shortCityName(meta.officialName);
    if (usedNames.has(nameZh)) nameZh = meta.officialName;
    if (usedNames.has(nameZh)) throw new Error(`城市名称 ${nameZh} 重复，无法自动补齐`);
    usedCodes.add(code);
    usedNames.add(nameZh);
    mappedAdcodes.add(meta.adcode);
    const [lng, lat] = meta.center;
    mappings.push({
      code,
      nameZh,
      nameEn: meta.adcode,
      adcode: meta.adcode,
      officialName: meta.officialName,
      level: 'city',
      provinceCode: meta.provinceCode,
      province: meta.province,
      status: 'boundary',
    });
    appCities.push({
      code,
      nameZh,
      nameEn: meta.adcode,
      country: '中国',
      province: meta.province,
      lng,
      lat,
    });
  }

  mapping.cities.push(...mappings);
  mapping.bounds.cityBoundaries = mapping.cities.length;
  return { mappings, appCities };
}

async function main() {
  const registry = await readJson(REGISTRY_PATH);
  const mapping = await readJson(CITY_MAPPING_PATH);
  if (!Array.isArray(registry?.provinces) || registry.provinces.length !== 34) {
    throw new Error('scripts/data/province-boundaries.json 必须登记 34 个省级单位');
  }

  const codesByAdcode = new Map();
  const prefectureFeatures = [];
  const provinceFeatures = [];
  const prefectureAdcodes = new Set();
  const prefectureMeta = new Map();
  const excludedUnits = [];
  const report = [];

  for (const entry of registry.provinces) {
    const data = await loadProvinceData(entry);
    const excluded = new Set(entry.excludedChildren ?? []);
    for (const feature of data.features) {
      const adcode = String(feature.properties?.adcode ?? '');
      if (!excluded.has(adcode)) continue;
      excludedUnits.push({
        adcode,
        name: String(feature.properties?.name ?? ''),
        level: String(feature.properties?.level ?? ''),
        province: entry.name,
      });
    }
    const rawUnits = data.features.filter((feature) => !excluded.has(String(feature.properties?.adcode)));
    if (rawUnits.length !== entry.childCount) {
      throw new Error(`${entry.name} 下辖单元数变化：登记 ${entry.childCount}，实际 ${rawUnits.length}`);
    }

    const units = [];
    for (const feature of rawUnits) {
      const geometry = cleanGeometry(feature.geometry);
      if (!geometry) continue;
      const adcode = String(feature.properties?.adcode ?? '');
      units.push({
        adcode,
        name: String(feature.properties?.name ?? ''),
        level: String(feature.properties?.level ?? ''),
        geometry,
      });
      prefectureAdcodes.add(adcode);
      if (adcode.endsWith('00') && String(feature.properties?.level) === 'city') {
        // 地级行政区的官方中心点与市界来自同一个 adcode 要素，坐标同为 GCJ-02，一并换算。
        const center = feature.properties?.center;
        if (!Array.isArray(center) || center.length !== 2) {
          throw new Error(`${adcode} ${feature.properties?.name} 缺少官方中心点`);
        }
        prefectureMeta.set(adcode, {
          adcode,
          officialName: String(feature.properties?.name ?? ''),
          level: 'city',
          province: entry.name,
          provinceCode: entry.adcode,
          center: gcjToWgs(center),
        });
      }
      prefectureFeatures.push({
        type: 'Feature',
        properties: {
          adcode,
          name: String(feature.properties?.name ?? ''),
          level: String(feature.properties?.level ?? ''),
          province: entry.name,
          provinceAdcode: entry.adcode,
          codes: [],
          source: 'DataV GeoAtlas',
          license: LICENSE,
        },
        geometry,
      });
    }
    if (units.length === 0) throw new Error(`${entry.name} 没有可用单元`);

    const geometry = entry.status === 'province-only'
      ? units[0].geometry
      : buildProvinceGeometry(units, entry.name);

    // 自检：省界面积与省内单元面积之和一致，说明合并没有引入新顶点或缝隙。
    const provinceArea = geometryArea(geometry);
    const unitArea = units.reduce((sum, unit) => sum + geometryArea(unit.geometry), 0);
    const areaGap = Math.abs(provinceArea - unitArea) / Math.max(provinceArea, 1e-12);
    if (areaGap > 1e-6) {
      throw new Error(`${entry.name} 省界与下辖单元面积不一致：${areaGap}`);
    }

    provinceFeatures.push({
      type: 'Feature',
      properties: {
        name: entry.name,
        adcode: entry.adcode,
        level: 'province',
        childLevel: entry.childLevel,
        childCount: units.length,
        excludedChildren: entry.excludedChildren ?? [],
        source: 'DataV GeoAtlas union',
        license: LICENSE,
      },
      geometry,
    });
    report.push({ adcode: entry.adcode, name: entry.name, units: units.length, cross: areaGap });
  }

  // 可选城市补齐：全国 332 个地级行政区逐个落到同 adcode 的市块上，缺一条就补一条。
  const added = await syncPrefectureCities(mapping, prefectureMeta);
  if (added.mappings.length > 0) {
    await writeFile(CITY_MAPPING_PATH, `${JSON.stringify(mapping, null, 2)}\n`, 'utf8');
    await appendCities(added.appCities);
  }

  // 市块编码要等补齐后再展开，保证新加的城市点亮时能找到整块官方市界。
  for (const city of mapping.cities) {
    const list = codesByAdcode.get(city.adcode) ?? [];
    list.push(city.code);
    codesByAdcode.set(city.adcode, list);
  }
  for (const feature of prefectureFeatures) {
    feature.properties.codes = codesByAdcode.get(feature.properties.adcode) ?? [];
  }

  // 应用内县级城市：adcode 不在任何地级分区里，单独取同一数据源的同级边界用于点亮填充。
  const supplemental = [];
  for (const city of mapping.cities) {
    if (prefectureAdcodes.has(city.adcode)) continue;
    const data = await loadLocalOrFetch(city.adcode);
    const feature = data.features?.find((item) => String(item.properties?.adcode) === city.adcode);
    if (!feature?.geometry) throw new Error(`DataV 没有返回 ${city.code}（${city.adcode}）的边界`);
    if (String(feature.properties?.name) !== city.officialName) {
      throw new Error(`${city.code} 的官方名称不符：${feature.properties?.name} ≠ ${city.officialName}`);
    }
    const geometry = cleanGeometry(feature.geometry);
    if (!geometry) throw new Error(`${city.code} 的边界为空`);
    supplemental.push({
      type: 'Feature',
      properties: {
        codes: [city.code],
        names: [city.nameZh],
        province: city.province,
        provinceAdcode: city.provinceCode,
        adcode: city.adcode,
        officialName: city.officialName,
        level: city.level,
        source: 'DataV GeoAtlas',
        license: LICENSE,
      },
      geometry,
    });
  }

  const covered = new Set(supplemental.map((feature) => feature.properties.codes[0]));
  for (const city of mapping.cities) {
    if (covered.has(city.code)) continue;
    const feature = prefectureFeatures.find((item) => item.properties.adcode === city.adcode);
    if (!feature) throw new Error(`${city.code}（${city.adcode}）既不在市块里，也没有补充边界`);
  }

  const prefecturesOutput = { type: 'FeatureCollection', features: prefectureFeatures };
  const provincesOutput = { type: 'FeatureCollection', features: provinceFeatures };
  const citiesOutput = { type: 'FeatureCollection', features: supplemental };
  await writeFile(PREFECTURES_OUT, JSON.stringify(prefecturesOutput), 'utf8');
  await writeFile(PROVINCES_OUT, JSON.stringify(provincesOutput), 'utf8');
  await writeFile(CITIES_OUT, JSON.stringify(citiesOutput), 'utf8');

  const southSeaSource = await readJson(SOUTH_SEA_SOURCE);
  const maritime = southSeaSource.features.find(
    (feature) => String(feature.properties?.adcode) === '100000_JD',
  );
  if (!maritime?.geometry) throw new Error('缺少海上国境线 100000_JD 要素');
  const hainanSource = await loadLocalOrFetch('460000_full');
  const sansha = hainanSource.features?.find(
    (feature) => String(feature.properties?.adcode) === '460300',
  );
  if (!sansha?.geometry) throw new Error('缺少南海诸岛岛礁 460300 要素');
  const maritimeGeometry = cleanGeometry(maritime.geometry);
  const islandGeometry = cleanGeometry(sansha.geometry);
  if (!maritimeGeometry) throw new Error('海上国境线几何为空');
  if (!islandGeometry) throw new Error('南海诸岛岛礁几何为空');
  await writeFile(
    SOUTH_SEA_OUT,
    JSON.stringify({
      type: 'FeatureCollection',
      properties: {
        title: '南海诸岛与海上国境线（中国地图右下小图）',
        source: 'DataV GeoAtlas 460300 / 100000_JD',
      },
      features: [
        {
          type: 'Feature',
          properties: {
            name: '南海诸岛',
            adcode: '460300',
            kind: 'islands',
            level: 'city',
            source: 'DataV GeoAtlas',
            license: LICENSE,
          },
          geometry: islandGeometry,
        },
        {
          type: 'Feature',
          properties: {
            name: '海上国境线',
            adcode: '100000_JD',
            kind: 'maritime-boundary',
            source: 'DataV GeoAtlas',
            license: LICENSE,
          },
          geometry: maritimeGeometry,
        },
      ],
    }),
    'utf8',
  );

  // 覆盖统计：把「全国地级行政区」与「应用内城市」分开记账，写进来源说明并逐项自检。
  const appCities = (await readJson(path.join(ROOT, 'public', 'cities', 'cities.json'))).filter(
    (city) => city?.country === '中国',
  );
  const levelCounts = prefectureFeatures.reduce((counts, feature) => {
    const level = String(feature.properties.level || 'unknown');
    counts[level] = (counts[level] ?? 0) + 1;
    return counts;
  }, {});
  const prefectureInMainMap = prefectureFeatures.filter(
    (feature) => feature.properties.level === 'city' && /00$/.test(String(feature.properties.adcode)),
  );
  const prefectureInsetOnly = excludedUnits.filter(
    (unit) => unit.level === 'city' && /00$/.test(unit.adcode),
  );
  const appBounds = mapping.bounds ?? {};
  if (
    appCities.length
    !== (appBounds.cityBoundaries ?? 0) + (appBounds.provinceOutlines ?? 0) + (appBounds.markerOnly ?? 0)
  ) {
    throw new Error(
      `应用内中国城市数与登记统计不一致：城市 ${appCities.length}，`
      + `市界 ${appBounds.cityBoundaries ?? 0} + 省级轮廓 ${appBounds.provinceOutlines ?? 0} + 仅标记 ${appBounds.markerOnly ?? 0}`,
    );
  }
  const coverage = {
    provinceUnits: provinceFeatures.length,
    blocks: prefectureFeatures.length,
    levels: levelCounts,
    prefectureLevel: {
      officialTotal: prefectureInMainMap.length + prefectureInsetOnly.length,
      inMainMap: prefectureInMainMap.length,
      insetOnly: prefectureInsetOnly.length,
    },
    appCities: {
      total: appCities.length,
      cityBoundaries: appBounds.cityBoundaries ?? 0,
      provinceOutlines: appBounds.provinceOutlines ?? 0,
      markerOnly: appBounds.markerOnly ?? 0,
    },
    insetOnly: prefectureInsetOnly.map((unit) => ({ adcode: unit.adcode, name: unit.name })),
    markerOnly: (mapping.unavailable ?? []).map((entry) => ({
      code: entry.code,
      name: entry.nameZh ?? entry.name ?? entry.code,
      reason: entry.reason,
    })),
  };

  const sources = {
    files: [
      {
        file: 'public/geo/china-prefectures.json',
        title: 'China prefecture/county blocks tiling each province (DataV GeoAtlas, per official adcode)',
        source: '阿里云 DataV GeoAtlas（数据来自高德开放平台），逐省读取 {adcode}_full.json 的全部下辖单元',
        url: `${DATAV_BASE}/{adcode}_full.json`,
        license: LICENSE,
        licenseUrl: LICENSE_URL,
        modifications:
          '由 scripts/build-china-cities.mjs 生成。逐省数据源、adcode、官方名称、级别与许可见 '
          + 'scripts/data/province-boundaries.json，原始响应缓存在 scripts/data/datav-cache/，可离线复现。'
          + '坐标由 GCJ-02 逐点换算为 WGS84 并保留 6 位小数；相邻单元之间的共享顶点换算结果完全相同，不做抽稀或拟合。'
          + '三沙市（460300）按已知限制排除，台湾只有省级单元。',
      },
      {
        file: 'public/geo/china-provinces.json',
        title: 'China province boundaries generated as the exact union of the same province blocks',
        source: '同一份 DataV GeoAtlas 下辖单元（见 china-prefectures.json）',
        url: `${DATAV_BASE}/{adcode}_full.json`,
        license: LICENSE,
        licenseUrl: LICENSE_URL,
        modifications:
          '由 scripts/build-china-cities.mjs 把同一省内全部下辖单元的轮廓拆成无向边，成对出现的内部接缝抵消，'
          + '剩余的省界边串成闭环。省界与市界因此共用完全相同的顶点，不单独取第二套省级数据，也不做抽稀、拟合或推断。'
          + '台湾省只有省级边界（710000.json），按省级绘制并注明；三沙不并入省界，见 scripts/data/province-boundaries.json。',
      },
      {
        file: 'public/geo/china-cities.json',
        title: 'County-level destination boundaries outside the prefecture tiling (DataV GeoAtlas)',
        source: '阿里云 DataV GeoAtlas（数据来自高德开放平台），按应用内城市的官方 6 位 adcode 取同级边界',
        url: `${DATAV_BASE}/{adcode}.json`,
        license: LICENSE,
        licenseUrl: LICENSE_URL,
        modifications:
          '由 scripts/build-china-cities.mjs 生成，只包含 adcode 不在地级市分区里的县级目的地（如平遥县、敦煌市），'
          + '用于点亮时按其真实行政边界填充。地级市与直辖市直接复用 china-prefectures.json / china-provinces.json 的同源轮廓。'
          + '逐城核对结果见 scripts/data/city-boundaries.json：查不到边界的景区、镇与台湾城市不画边界，只保留标记点。'
          + '原始坐标为 GCJ-02，已逐点换算为 WGS84 并保留 6 位小数。',
      },
      {
        file: 'public/geo/china-south-sea.json',
        title: 'South China Sea islands and maritime national boundary line (China map inset)',
        source:
          'DataV GeoAtlas：岛礁取三沙市 460300 的下辖块，海上国境线取 100000_JD（十段线）',
        url: `${DATAV_BASE}/460000_full.json`,
        license: LICENSE,
        licenseUrl: LICENSE_URL,
        modifications:
          '由 scripts/build-china-cities.mjs 生成：岛礁来自 scripts/data/datav-cache/460000_full.json 中三沙市（460300）的岛礁块，'
          + '海上国境线来自 scripts/data/china-provinces-datav.json 的 100000_JD 要素，两者同源。'
          + '原始坐标为 GCJ-02，已逐点换算为 WGS84 并保留 6 位小数，不做抽稀、拟合或推断。'
          + '主图只取 73°E–135°E、18°N–54°N，南海诸岛与海上国境线全部由右下角小图承载，并在主图用虚线指引。'
          + 'DataV 只提供岛礁轮廓与线段，不提供单岛名称；没有独立多边形可取的极小块不补画。'
          + '不参与省界、市界与点亮填色，也不并入 china-prefectures.json / china-provinces.json。',
      },
    ],
    coverage,
    notes: [
      '全国地级行政区按官方 6 位 adcode 取自 DataV GeoAtlas，未使用名称或质心匹配，未拼接非官方数据。',
      '可选城市已覆盖主图全部 332 个地级行政区：每个城市用官方 adcode 与同源市界一一对应，点亮后按该市块整块填充；台湾各市、三沙等没有主图官方市界的保留标记点，点亮只亮该点。',
      '原始坐标 GCJ-02 已逐点换算为 WGS84 并保留 6 位小数；相邻单元共享顶点换算结果一致，省界由省内市块合并生成，与市界重合无缝隙。',
      '为保证省界与市界严格重合，生成过程不做 Douglas–Peucker 抽稀、不拟合、不推断；早期版本的 0.003° 抽稀会让相邻单元各自取舍顶点，已在同源合并改造中移除。',
      '台湾省只有 DataV 省级边界，下辖台北、高雄、台中、台南、花莲、垦丁没有官方市界，只保留可点亮标记点；三沙市（460300）辖区覆盖南海诸岛、超出主图取景，不画主图市界，岛礁与海上国境线在右下角小图按官方轮廓呈现。',
      '查不到官方边界的景区与镇类目的地（五台山、长白山、周庄、乌镇、青海湖、喀纳斯）只保留可点亮标记点，不伪造边界。',
    ],
  };
  await writeFile(SOURCES_OUT, JSON.stringify(sources, null, 2), 'utf8');

  const size = async (file) => (await stat(file)).size;
  console.log(`市块：${prefectureFeatures.length} 个 → ${(await size(PREFECTURES_OUT) / 1024 / 1024).toFixed(2)} MB`);
  console.log(`省界：${provinceFeatures.length} 个 → ${(await size(PROVINCES_OUT) / 1024).toFixed(1)} KB`);
  console.log(`县级补充边界：${supplemental.length} 个 → ${(await size(CITIES_OUT) / 1024).toFixed(1)} KB`);
  for (const item of report) {
    console.log(`  ${item.adcode} ${item.name}：${item.units} 个市块，面积差 ${item.cross.toExponential(1)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
