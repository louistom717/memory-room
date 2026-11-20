import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { geoMercator, geoPath, type GeoContext, type GeoPermissibleObjects, type GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { api, ApiError, thumbUrl, type Bootstrap } from '../api.ts';
import { useApp } from '../state.ts';
import { excerpt, formatDateCN } from '../lib/format.ts';
import { localDateKeyFromIso, todayKey } from '../../shared/dates.ts';
import { cityByCode, isCityRecord, searchCities, type CityRecord } from '../../shared/cities.ts';
import {
  CHINA_LIT_FILL_ALPHA,
  CITY_BOUNDARY_STROKE,
  DEFAULT_FOOTPRINT_COLORS,
  chinaProvinceStroke,
  createChinaProjection,
  createWorldProjection,
  footprintAlpha,
  footprintShade,
  resolveFootprintColors,
} from '../../shared/footprintMap.ts';
import ColorPicker from '../components/ColorPicker.tsx';
import {
  REGION_PROVINCE_BY_CODE,
  buildCityBoundaryIndex,
  provinceFeatureByName,
  type CityBoundaryFeature,
} from '../../shared/cityBoundary.ts';
import type { FootprintColors, Location } from '../../shared/types.ts';
import '../styles/footprint.css';

interface GeoAssets {
  countries: FeatureCollection<Geometry>;
  land: Feature<Geometry>;
  /** 省级轮廓：由同一批 ADM2 市界单元按省合并而来，与城市边界共用顶点 */
  china: FeatureCollection<Geometry>;
  /** 南海诸岛小图：只做角落示意，不参与省界/市界绘制 */
  southSea: Feature<Geometry> | null;
}

interface HitTarget {
  city: CityRecord;
  location: Location | null;
}

interface GeoCache {
  key: string;
  projection: GeoProjection;
  /** 底图轮廓，按尺寸/模式缓存，拖动与缩放时不再重新投影所有多边形 */
  basePath: Path2D;
  /** 雾层裁剪用的陆地图层 */
  clipPath: Path2D;
  /** 中国分省界线与右下角小图共用的轮廓 */
  chinaPath: Path2D;
  /** 已点亮城市的行政边界，按城市编码索引 */
  cityPaths: Map<string, Path2D>;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** 把地理数据投影成 Path2D；Path2D 没有 beginPath，用一层轻量适配满足 d3 的接口。 */
function projectPath(projection: GeoProjection, object: GeoPermissibleObjects): Path2D {
  const path = new Path2D();
  const context = {
    beginPath: () => undefined,
    moveTo: (x: number, y: number) => path.moveTo(x, y),
    lineTo: (x: number, y: number) => path.lineTo(x, y),
    arc: (x: number, y: number, radius: number, startAngle: number, endAngle: number, anticlockwise?: boolean) =>
      path.arc(x, y, radius, startAngle, endAngle, anticlockwise),
    closePath: () => path.closePath(),
  } satisfies GeoContext;
  geoPath(projection, context)(object);
  return path;
}

function countryMatches(city: CityRecord, mode: 'world' | 'china'): boolean {
  return mode === 'world' || city.country === '中国';
}

const FOOTPRINT_COLOR_FIELDS: { key: keyof FootprintColors; label: string; aria: string }[] = [
  { key: 'lit', label: '已点亮', aria: '已点亮区域颜色' },
  { key: 'unlit', label: '未点亮', aria: '未点亮区域颜色' },
  { key: 'border', label: '边界线', aria: '行政区划边界线颜色' },
];

export default function FootprintPage() {
  const { bootstrap, openViewer, openNote, openDrawer, toast } = useApp();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<'world' | 'china'>('world');
  const [assets, setAssets] = useState<GeoAssets | null>(null);
  const [cities, setCities] = useState<CityRecord[]>([]);
  const [boundaries, setBoundaries] = useState<Map<string, CityBoundaryFeature>>(() => new Map());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCity, setSelectedCity] = useState<CityRecord | null>(null);
  const [search, setSearch] = useState('');
  const [visitDraft, setVisitDraft] = useState(() => todayKey());
  const [noteDraft, setNoteDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [colorTarget, setColorTarget] = useState<keyof FootprintColors | null>(null);
  const [footprintColors, setFootprintColors] = useState<FootprintColors>(() =>
    resolveFootprintColors(bootstrap?.app.ui.footprintColors),
  );
  const colorSaveTimer = useRef<number | null>(null);

  // 启动数据到达后回显已保存的配色。
  useEffect(() => {
    setFootprintColors(resolveFootprintColors(bootstrap?.app.ui.footprintColors));
  }, [bootstrap?.app.ui.footprintColors]);

  useEffect(
    () => () => {
      if (colorSaveTimer.current !== null) window.clearTimeout(colorSaveTimer.current);
    },
    [],
  );

  const commitFootprintColors = (next: FootprintColors) => {
    setFootprintColors(next);
    // 选色盘拖动时会连续触发，稍作防抖再落盘，避免每一步都写 app.json。
    if (colorSaveTimer.current !== null) window.clearTimeout(colorSaveTimer.current);
    colorSaveTimer.current = window.setTimeout(() => {
      colorSaveTimer.current = null;
      void api
        .saveFootprintColors(next)
        .then(({ app }) => {
          // 同步缓存里的启动数据，离开足迹页再回来时仍是刚保存的颜色。
          queryClient.setQueryData<Bootstrap>(['bootstrap'], (previous) =>
            previous ? { ...previous, app } : previous,
          );
        })
        .catch((err) => {
          toast((err as ApiError).message, 'error');
        });
    }, 250);
  };

  const locationsQuery = useQuery({ queryKey: ['locations'], queryFn: api.locations });
  const locations = useMemo(() => locationsQuery.data?.locations ?? [], [locationsQuery.data]);
  const notes = locationsQuery.data?.notes ?? [];

  const selectedLocation = useMemo(
    () => (selectedCity ? locations.find((l) => l.cityCode === selectedCity.code) ?? null : null),
    [locations, selectedCity],
  );

  const cityPhotosQuery = useQuery({
    queryKey: ['footprint', 'photos', selectedLocation?.photoIds.join(',') ?? ''],
    queryFn: () => api.photosByIds(selectedLocation?.photoIds ?? []),
    enabled: Boolean(selectedLocation && selectedLocation.photoIds.length > 0),
  });
  const cityPhotos = cityPhotosQuery.data?.items ?? [];
  const cityNotes = useMemo(
    () => (selectedLocation ? notes.filter((note) => selectedLocation.noteIds.includes(note.id)) : []),
    [notes, selectedLocation],
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fogRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const viewRef = useRef({ scale: 1, x: 0, y: 0 });
  const geoCacheRef = useRef<GeoCache | null>(null);
  const assetsRef = useRef<GeoAssets | null>(null);
  const citiesRef = useRef<CityRecord[]>([]);
  const locationsRef = useRef<Location[]>([]);
  const boundariesRef = useRef<Map<string, CityBoundaryFeature>>(new Map());
  const hoverRef = useRef<{ target: HitTarget; x: number; y: number } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(
    null,
  );
  const drawRef = useRef<() => void>(() => undefined);
  const frameRef = useRef<number | null>(null);

  assetsRef.current = assets;
  citiesRef.current = cities;
  locationsRef.current = locations;
  boundariesRef.current = boundaries;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [worldRes, chinaRes, cityRes, southSeaRes] = await Promise.all([
          fetch('/geo/world-110m.json'),
          fetch('/geo/china-provinces.json'),
          fetch('/cities/cities.json'),
          fetch('/geo/china-south-sea.json').catch(() => null),
        ]);
        if (!worldRes.ok || !chinaRes.ok || !cityRes.ok) throw new Error('地图数据加载失败');
        const topology = (await worldRes.json()) as Topology;
        const china = (await chinaRes.json()) as FeatureCollection<Geometry>;
        const rawCities = (await cityRes.json()) as unknown;
        const list = Array.isArray(rawCities) ? rawCities.filter(isCityRecord) : [];
        const southSea = southSeaRes?.ok ? ((await southSeaRes.json()) as Feature<Geometry>) : null;
        if (!alive) return;
        setAssets({
          countries: feature(topology, topology.objects.countries as GeometryCollection) as unknown as FeatureCollection<Geometry>,
          land: feature(topology, topology.objects.land as GeometryCollection) as unknown as Feature<Geometry>,
          china,
          southSea,
        });
        setCities(list);
        // 城市边界只用于点亮填充；缺失或损坏时地图照常显示圆圈与地区名
        try {
          const boundaryRes = await fetch('/geo/china-cities.json');
          if (boundaryRes.ok) {
            const rawBoundaries = (await boundaryRes.json()) as unknown;
            if (alive) setBoundaries(buildCityBoundaryIndex(rawBoundaries));
          }
        } catch {
          // 忽略：没有边界数据时退回旧的圆圈标记
        }
      } catch (err) {
        if (alive) setLoadError((err as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const findCityAt = useCallback((sx: number, sy: number): HitTarget | null => {
    const projection = geoCacheRef.current?.projection;
    const view = viewRef.current;
    if (!projection) return null;
    let best: HitTarget | null = null;
    let bestDistance = 13;
    const tryPoint = (target: HitTarget, radius: number) => {
      const point = projection([target.city.lng, target.city.lat]);
      if (!point) return;
      const x = point[0] * view.scale + view.x;
      const y = point[1] * view.scale + view.y;
      const distance = Math.hypot(sx - x, sy - y);
      if (distance <= radius && distance < bestDistance) {
        best = target;
        bestDistance = distance;
      }
    };
    for (const location of locationsRef.current) {
      if (!location.lit || !Number.isFinite(location.lng) || !Number.isFinite(location.lat)) continue;
      const city =
        cityByCode(citiesRef.current, location.cityCode) ??
        ({
          code: location.cityCode,
          nameZh: location.cityName,
          nameEn: location.cityName,
          country: location.countryName,
          lng: location.lng,
          lat: location.lat,
        } satisfies CityRecord);
      tryPoint({ city, location }, 13);
    }
    const threshold = mode === 'world' ? 2.4 : 1.7;
    if (view.scale >= threshold) {
      const litCodes = new Set(locationsRef.current.map((l) => l.cityCode));
      for (const city of citiesRef.current) {
        if (!countryMatches(city, mode) || litCodes.has(city.code)) continue;
        tryPoint({ city, location: null }, 9);
      }
    }
    return best;
  }, [mode]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const currentAssets = assetsRef.current;
    const { w, h, dpr } = sizeRef.current;
    if (!canvas || !ctx || !currentAssets || w <= 0 || h <= 0) return;

    const boundaryIndex = boundariesRef.current;
    const cacheKey = `${mode}-${w.toFixed(1)}x${h.toFixed(1)}-${mode === 'china' ? boundaryIndex.size : 0}`;
    if (!geoCacheRef.current || geoCacheRef.current.key !== cacheKey) {
      const projection = mode === 'world' ? createWorldProjection(w, h) : createChinaProjection(w, h);
      const cityPaths = new Map<string, Path2D>();
      if (mode === 'china') {
        // 直辖市与特别行政区没有独立的地级市边界，先用底图的省级轮廓；
        // 市界文件里也不再包含这些条目，避免出现区内分区。
        for (const [code, provinceName] of Object.entries(REGION_PROVINCE_BY_CODE)) {
          const feature = provinceFeatureByName(currentAssets.china, provinceName);
          if (feature) cityPaths.set(code, projectPath(projection, feature));
        }
        for (const [code, feature] of boundaryIndex) {
          if (!cityPaths.has(code)) cityPaths.set(code, projectPath(projection, feature));
        }
      }
      geoCacheRef.current = {
        key: cacheKey,
        projection,
        basePath: projectPath(projection, mode === 'world' ? currentAssets.countries : currentAssets.china),
        clipPath: projectPath(projection, mode === 'world' ? currentAssets.land : currentAssets.china),
        chinaPath: projectPath(projection, currentAssets.china),
        cityPaths,
      };
    }
    const { projection, basePath, clipPath, chinaPath, cityPaths } = geoCacheRef.current;
    const view = viewRef.current;
    const litColor = footprintColors.lit;
    const unlitColor = footprintColors.unlit;
    const borderColor = footprintColors.border;
    // 中国模式回到 v1.99：30% 点亮色叠在未点亮底图上；世界模式保持当前的不透明纯色。
    const litAreaFill =
      mode === 'china' ? footprintAlpha(litColor, CHINA_LIT_FILL_ALPHA) : litColor;
    const lit = locationsRef.current.filter(
      (l) => l.lit && Number.isFinite(l.lng) && Number.isFinite(l.lat),
    );

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ocean = ctx.createLinearGradient(0, 0, 0, h);
    ocean.addColorStop(0, footprintShade(unlitColor, 255, 0.45));
    ocean.addColorStop(1, unlitColor);
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    ctx.fillStyle = footprintShade(unlitColor, 0, 0.08);
    ctx.fill(basePath);
    ctx.strokeStyle = 'rgba(84, 82, 74, 0.4)';
    ctx.lineWidth = 0.55 / view.scale;
    ctx.stroke(basePath);
    ctx.restore();

    const fog = fogRef.current;
    const fctx = fog?.getContext('2d');
    if (fog && fctx) {
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.clearRect(0, 0, w, h);
      fctx.save();
      fctx.translate(view.x, view.y);
      fctx.scale(view.scale, view.scale);
      fctx.clip(clipPath);
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 世界地图与中国地图共用同一个雾层基准（0.84），未点亮底色、陆地/海面与雾层观感一致。
      fctx.fillStyle = footprintAlpha(unlitColor, 0.84);
      fctx.fillRect(0, 0, w, h);
      fctx.globalCompositeOperation = 'destination-out';
      for (const location of lit) {
        const point = projection([location.lng, location.lat]);
        if (!point) continue;
        const x = point[0] * view.scale + view.x;
        const y = point[1] * view.scale + view.y;
        const radius = (mode === 'world' ? 30 : 36) * Math.min(1.9, Math.sqrt(view.scale));
        const gradient = fctx.createRadialGradient(x, y, radius * 0.15, x, y, Math.max(4, radius));
        gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
        gradient.addColorStop(0.64, 'rgba(0, 0, 0, 1)');
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        fctx.fillStyle = gradient;
        fctx.beginPath();
        fctx.arc(x, y, Math.max(4, radius), 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.restore();
      fctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(fog, 0, 0, w, h);
    }

    // 中国地图：分省界线在雾层之上再描一遍。线细、半透明，隔着薄雾朦胧可见，
    // 放大后也不会变粗，点亮的城市标记仍然是视觉重点。
    if (mode === 'china') {
      const province = chinaProvinceStroke(view.scale);
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(view.scale, view.scale);
      ctx.strokeStyle = province.color;
      ctx.lineWidth = province.lineWidth / view.scale;
      ctx.lineJoin = 'round';
      ctx.stroke(chinaPath);
      ctx.restore();

      // 点亮城市的行政边界：整块填充 + 细描边，衬在分省界线之上、城市圆圈之下。
      // 中国模式沿用 v1.99 的 30% 叠色（改「未点亮」会跟着变）；世界模式保持不透明纯色。
      if (lit.length > 0 && cityPaths.size > 0) {
        ctx.save();
        ctx.translate(view.x, view.y);
        ctx.scale(view.scale, view.scale);
        ctx.fillStyle = litAreaFill;
        ctx.strokeStyle = footprintAlpha(borderColor, 0.7);
        // 画布已按视图缩放：除以 scale 后，线宽在屏幕上保持恒定细线，
        // 城市被放大时相对轮廓自然变细，且不会随缩放变粗或糊边。
        ctx.lineWidth = CITY_BOUNDARY_STROKE.width / view.scale;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        for (const location of lit) {
          const path = cityPaths.get(location.cityCode);
          if (!path) continue;
          ctx.fill(path);
          ctx.stroke(path);
        }
        ctx.restore();
      }
    }

    const toScreen = (lng: number, lat: number) => {
      const point = projection([lng, lat]);
      return point ? { x: point[0] * view.scale + view.x, y: point[1] * view.scale + view.y } : null;
    };

    const hover = hoverRef.current;
    const hoveredCode = hover?.target.city.code;

    // 可点亮的城市：放大后才出现，小小的空心点
    const threshold = mode === 'world' ? 2.4 : 1.7;
    if (view.scale >= threshold) {
      const litCodes = new Set(lit.map((l) => l.cityCode));
      for (const city of citiesRef.current) {
        if (!countryMatches(city, mode) || litCodes.has(city.code)) continue;
        const point = toScreen(city.lng, city.lat);
        if (!point || point.x < -20 || point.x > w + 20 || point.y < -20 || point.y > h + 20) continue;
        const active = hoveredCode === city.code;
        ctx.beginPath();
        ctx.arc(point.x, point.y, active ? 5 : 3, 0, Math.PI * 2);
        ctx.strokeStyle = active ? 'rgba(60, 58, 50, 0.9)' : 'rgba(80, 78, 70, 0.5)';
        ctx.lineWidth = active ? 1.6 : 1;
        ctx.stroke();
        if (active) {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 1.4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(60, 58, 50, 0.9)';
          ctx.fill();
        }
      }
    }

    // 已点亮的城市
    for (const location of lit) {
      const point = toScreen(location.lng, location.lat);
      if (!point) continue;
      const active = hoveredCode === location.cityCode;
      const radius = active ? 5.4 : 4.6;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 253, 247, 0.88)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = litColor;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 城市名
    ctx.font = '12px "Noto Serif SC", "Songti SC", serif';
    ctx.textBaseline = 'middle';
    if (view.scale >= 1.35 || lit.length <= 10) {
      for (const location of lit) {
        const point = toScreen(location.lng, location.lat);
        if (!point) continue;
        const label = cityByCode(citiesRef.current, location.cityCode)?.nameZh ?? location.cityName;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(248, 246, 240, 0.9)';
        ctx.strokeText(label, point.x + 10, point.y + 1);
        ctx.fillStyle = '#3c3a32';
        ctx.fillText(label, point.x + 10, point.y + 1);
      }
    }
    if (hoveredCode) {
      const location = lit.find((item) => item.cityCode === hoveredCode);
      if (location) {
        const point = toScreen(location.lng, location.lat);
        if (point) {
          const label = cityByCode(citiesRef.current, location.cityCode)?.nameZh ?? location.cityName;
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(248, 246, 240, 0.92)';
          ctx.strokeText(label, point.x + 10, point.y + 1);
          ctx.fillStyle = '#3c3a32';
          ctx.fillText(label, point.x + 10, point.y + 1);
        }
      }
    }

    if (mode === 'china') {
      const insetWidth = Math.min(156, Math.max(104, w * 0.16));
      const insetHeight = insetWidth * 0.8;
      const insetX = w - insetWidth - 22;
      const insetY = h - insetHeight - 52;
      ctx.fillStyle = 'rgba(248, 246, 240, 0.94)';
      ctx.strokeStyle = 'rgba(84, 82, 74, 0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(insetX, insetY, insetWidth, insetHeight);
      ctx.fill();
      ctx.stroke();
      const insetProjection = geoMercator().fitExtent(
        [
          [insetX + 7, insetY + 16],
          [insetX + insetWidth - 7, insetY + insetHeight - 6],
        ],
        {
          type: 'Polygon',
          coordinates: [
            [
              [105, 2],
              [125, 2],
              [125, 24],
              [105, 24],
              [105, 2],
            ],
          ],
        } as unknown as Feature<Geometry>,
      );
      ctx.save();
      ctx.beginPath();
      ctx.rect(insetX, insetY, insetWidth, insetHeight);
      ctx.clip();
      // 主图与南海诸岛共用同一投影：先画省界，再叠上 ADM2 覆盖不到的岛礁示意
      const drawInset = (object: Feature<Geometry> | FeatureCollection<Geometry>) => {
        ctx.beginPath();
        geoPath(insetProjection, ctx)(object);
        ctx.fillStyle = footprintShade(unlitColor, 0, 0.08);
        ctx.fill();
        ctx.strokeStyle = 'rgba(84, 82, 74, 0.42)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      };
      drawInset(currentAssets.china);
      if (currentAssets.southSea) drawInset(currentAssets.southSea);
      ctx.restore();
      ctx.font = '10px "Noto Sans SC", sans-serif';
      ctx.fillStyle = 'rgba(74, 72, 64, 0.75)';
      ctx.fillText('南海诸岛', insetX + 7, insetY + 11);
    }

    // 悬停提示
    if (hover) {
      const label = hover.target.location ? hover.target.city.nameZh : `${hover.target.city.nameZh} · 点击点亮`;
      const subtitle = hover.target.location ? '已点亮' : hover.target.city.country;
      ctx.font = '12px "Noto Sans SC", sans-serif';
      const width = Math.max(ctx.measureText(label).width, ctx.measureText(subtitle).width) + 22;
      const x = Math.min(w - width - 8, hover.x + 14);
      const y = Math.max(10, hover.y - 46);
      ctx.fillStyle = 'rgba(38, 37, 32, 0.88)';
      ctx.beginPath();
      ctx.roundRect(x, y, width, 40, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(248, 246, 240, 0.96)';
      ctx.fillText(label, x + 11, y + 15);
      ctx.fillStyle = 'rgba(206, 197, 182, 0.85)';
      ctx.font = '10.5px "Noto Sans SC", sans-serif';
      ctx.fillText(subtitle, x + 11, y + 29);
    }
  }, [mode, footprintColors.lit, footprintColors.unlit, footprintColors.border]);

  // 拖动、缩放、悬停都合并到一帧里绘制，指针事件再密也只重绘一次
  const scheduleDraw = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      drawRef.current();
    });
  }, []);

  useEffect(() => {
    drawRef.current = draw;
    draw();
  }, [draw, locations, cities, assets, boundaries]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const fog = fogRef.current;
      if (fog) {
        fog.width = canvas.width;
        fog.height = canvas.height;
      }
      sizeRef.current = { w: width, h: height, dpr };
      viewRef.current = { scale: 1, x: 0, y: 0 };
      drawRef.current();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    return () => observer.disconnect();
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const view = viewRef.current;
      const maxScale = mode === 'world' ? 9 : 7;
      const nextScale = clamp(view.scale * (event.deltaY < 0 ? 1.14 : 1 / 1.14), 0.9, maxScale);
      const ratio = nextScale / view.scale;
      viewRef.current = {
        scale: nextScale,
        x: mx - (mx - view.x) * ratio,
        y: my - (my - view.y) * ratio,
      };
      scheduleDraw();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [mode, scheduleDraw]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['locations'] }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
    ]);

  const switchMode = (next: 'world' | 'china') => {
    if (next === mode) return;
    setMode(next);
    setSelectedCity(null);
    setPanelOpen(false);
    viewRef.current = { scale: 1, x: 0, y: 0 };
  };

  const openCity = (city: CityRecord) => {
    setSelectedCity(city);
    setPanelOpen(true);
    setNoteDraft('');
    setVisitDraft(todayKey());
    setSearch('');
  };

  const lightUp = async () => {
    if (!selectedCity || busy) return;
    setBusy(true);
    try {
      await api.createLocation({
        cityName: selectedCity.nameZh,
        countryName: selectedCity.country,
        cityCode: selectedCity.code,
        lng: selectedCity.lng,
        lat: selectedCity.lat,
        visit: visitDraft || todayKey(),
      });
      await refresh();
      toast(`${selectedCity.nameZh}已点亮`);
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const addVisit = async (date: string) => {
    if (!selectedLocation) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      toast('请选择到访日期', 'error');
      return;
    }
    if (selectedLocation.visits.includes(date)) {
      toast('这个日期已经记下了');
      return;
    }
    try {
      await api.updateLocation(selectedLocation.id, { visits: [...selectedLocation.visits, date] });
      await refresh();
      toast('到访日期已补上');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const removeVisit = async (date: string) => {
    if (!selectedLocation) return;
    if (selectedLocation.visits.length <= 1) {
      toast('至少要保留一个到访日期', 'error');
      return;
    }
    try {
      await api.updateLocation(selectedLocation.id, {
        visits: selectedLocation.visits.filter((item) => item !== date),
      });
      await refresh();
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const addPhotos = () => {
    if (!selectedLocation) return;
    openDrawer({
      mode: 'select',
      multiple: true,
      title: `选出与${selectedLocation.cityName}有关的照片`,
      sourceModule: 'footprint',
      initialTab: 'photos',
      onConfirm: (photos) => {
        const merged = [...new Set([...selectedLocation.photoIds, ...photos.map((photo) => photo.id)])];
        void (async () => {
          try {
            await api.updateLocation(selectedLocation.id, { photoIds: merged });
            await refresh();
            toast('照片已放进这座城市');
          } catch (err) {
            toast((err as ApiError).message, 'error');
          }
        })();
      },
    });
  };

  const removePhoto = async (photoId: string) => {
    if (!selectedLocation) return;
    try {
      await api.updateLocation(selectedLocation.id, {
        photoIds: selectedLocation.photoIds.filter((id) => id !== photoId),
      });
      await refresh();
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const saveNote = async () => {
    const text = noteDraft.trim();
    if (!text || !selectedLocation) return;
    setBusy(true);
    try {
      const note = await api.createNote({ text, sourceModule: 'footprint' });
      await api.updateLocation(selectedLocation.id, { noteIds: [...selectedLocation.noteIds, note.id] });
      setNoteDraft('');
      await refresh();
      toast('随笔已留在这座城市');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const litCount = locations.filter((location) => location.lit).length;
  const searchResults = useMemo(() => searchCities(cities, search, 7), [cities, search]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: viewRef.current.x,
      originY: viewRef.current.y,
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const rect = event.currentTarget.getBoundingClientRect();
    if (drag) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) {
        viewRef.current = { ...viewRef.current, x: drag.originX + dx, y: drag.originY + dy };
        scheduleDraw();
      }
      return;
    }
    const hit = findCityAt(event.clientX - rect.left, event.clientY - rect.top);
    const previous = hoverRef.current;
    if (hit) {
      hoverRef.current = { target: hit, x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (!previous || previous.target.city.code !== hit.city.code) scheduleDraw();
    } else if (previous) {
      hoverRef.current = null;
      scheduleDraw();
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const hit = findCityAt(event.clientX - rect.left, event.clientY - rect.top);
    if (hit) openCity(hit.city);
  };

  const handlePointerLeave = () => {
    dragRef.current = null;
    if (hoverRef.current) {
      hoverRef.current = null;
      scheduleDraw();
    }
  };

  return (
    <div className={`footprint footprint-${mode}`}>
      <div className="fp-stage" ref={containerRef}>
        <canvas
          ref={canvasRef}
          className="fp-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
        />
        <canvas ref={fogRef} className="fp-hidden-canvas" aria-hidden="true" />

        {loadError && <div className="fp-error">{loadError}</div>}

        <header className="fp-top">
          <div className="fp-title">
            <p className="eyebrow">足迹</p>
            <h1>去过的地方</h1>
          </div>
          <div className="fp-top-right">
            <div className="fp-switch" role="group" aria-label="地图切换">
              <button className={mode === 'world' ? 'on' : ''} onClick={() => switchMode('world')}>
                世界
              </button>
              <button className={mode === 'china' ? 'on' : ''} onClick={() => switchMode('china')}>
                中国
              </button>
            </div>
            <span className="fp-count">
              已点亮 <strong>{litCount}</strong> 座城市
            </span>
          </div>
        </header>

        <div className="fp-search">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="找一座城市，点亮它"
            aria-label="搜索城市"
          />
          {search && (
            <div className="fp-results">
              {searchResults.length === 0 ? (
                <p className="muted small">没有找到这座城市，试试更短的名字。</p>
              ) : (
                searchResults.map((city) => {
                  const location = locations.find((item) => item.cityCode === city.code);
                  return (
                    <button key={city.code} onClick={() => openCity(city)}>
                      <span>{city.nameZh}</span>
                      <i>
                        {city.province ? `${city.province} · ` : ''}
                        {city.country}
                        {location?.lit ? ' · 已点亮' : ''}
                      </i>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="fp-zoom">
          <button
            aria-label="放大"
            onClick={() => {
              const view = viewRef.current;
              const cx = sizeRef.current.w / 2;
              const cy = sizeRef.current.h / 2;
              const next = clamp(view.scale * 1.25, 0.9, mode === 'world' ? 9 : 7);
              const ratio = next / view.scale;
              viewRef.current = { scale: next, x: cx - (cx - view.x) * ratio, y: cy - (cy - view.y) * ratio };
              scheduleDraw();
            }}
          >
            ＋
          </button>
          <button
            aria-label="缩小"
            onClick={() => {
              const view = viewRef.current;
              const cx = sizeRef.current.w / 2;
              const cy = sizeRef.current.h / 2;
              const next = clamp(view.scale / 1.25, 0.9, 9);
              const ratio = next / view.scale;
              viewRef.current = { scale: next, x: cx - (cx - view.x) * ratio, y: cy - (cy - view.y) * ratio };
              scheduleDraw();
            }}
          >
            －
          </button>
          <button
            aria-label="回到全图"
            onClick={() => {
              viewRef.current = { scale: 1, x: 0, y: 0 };
              scheduleDraw();
            }}
          >
            ⟲
          </button>
        </div>

        <div className="fp-legend">
          <span className="fp-legend-item">
            <span className="fp-legend-dot" style={{ background: footprintColors.lit }} />
            已点亮
          </span>
          <span className="fp-legend-item">
            <span className="fp-legend-swatch" style={{ background: footprintColors.unlit }} />
            未点亮
          </span>
          <span className="fp-legend-item">
            <span className="fp-legend-line" style={{ background: footprintColors.border }} />
            边界线
          </span>
          <span className="fp-legend-item">
            <span className="fp-legend-ring" />
            可点亮
          </span>
          {mode === 'china' && <em>南海诸岛见右下小图</em>}
        </div>

        <div className="fp-palette">
          <button
            type="button"
            className="fp-palette-toggle"
            aria-expanded={paletteOpen}
            aria-controls="fp-palette-box"
            onClick={() => {
              if (paletteOpen) setColorTarget(null);
              setPaletteOpen(!paletteOpen);
            }}
          >
            更改颜色
          </button>
          {paletteOpen && (
            <div className="fp-palette-box" id="fp-palette-box" role="group" aria-label="足迹配色">
              <div className="fp-palette-row">
                {FOOTPRINT_COLOR_FIELDS.map((field) => (
                  <button
                    key={field.key}
                    type="button"
                    className={`fp-swatch ${colorTarget === field.key ? 'on' : ''}`}
                    aria-label={field.aria}
                    aria-pressed={colorTarget === field.key}
                    onClick={() => setColorTarget(colorTarget === field.key ? null : field.key)}
                  >
                    <i
                      className={field.key === 'border' ? 'line' : ''}
                      style={{ background: footprintColors[field.key] }}
                    />
                    {field.label}
                  </button>
                ))}
              </div>
              {colorTarget && (
                <ColorPicker
                  label={FOOTPRINT_COLOR_FIELDS.find((field) => field.key === colorTarget)?.aria ?? '选择颜色'}
                  value={footprintColors[colorTarget]}
                  onChange={(hex) => commitFootprintColors({ ...footprintColors, [colorTarget]: hex })}
                />
              )}
              <button
                type="button"
                className="fp-palette-reset"
                onClick={() => {
                  setColorTarget(null);
                  commitFootprintColors(DEFAULT_FOOTPRINT_COLORS);
                }}
              >
                恢复默认颜色
              </button>
            </div>
          )}
        </div>

        <p className="fp-disclaimer">示意用途，非测绘地图</p>
      </div>

      <aside className={`fp-panel ${panelOpen && selectedCity ? 'open' : ''}`} aria-hidden={!panelOpen}>
        {selectedCity && (
          <>
            <header className="fp-panel-head">
              <div>
                <p className="eyebrow">{selectedCity.country}</p>
                <h2>{selectedCity.nameZh}</h2>
                <p className="fp-coords">
                  {selectedCity.lng.toFixed(2)}°, {selectedCity.lat.toFixed(2)}°
                </p>
              </div>
              <button
                className="icon-btn plain"
                aria-label="关闭"
                onClick={() => {
                  setPanelOpen(false);
                  setSelectedCity(null);
                }}
              >
                ×
              </button>
            </header>

            <div className="fp-panel-body">
              {!selectedLocation ? (
                <div className="fp-lightup">
                  <p>
                    这里还没有你的足迹。点亮之后，雾会从这里散开，照片与随笔都可以收进这座城市。
                  </p>
                  <label className="fp-field">
                    <span>第一次到访</span>
                    <input type="date" value={visitDraft} onChange={(event) => setVisitDraft(event.target.value)} />
                  </label>
                  <button className="btn" disabled={busy} onClick={() => void lightUp()}>
                    {busy ? '正在点亮…' : '点亮这座城市'}
                  </button>
                </div>
              ) : (
                <>
                  <section className="fp-section">
                    <h4>到访</h4>
                    <div className="fp-visits">
                      {selectedLocation.visits.map((visit) => (
                        <span key={visit} className="fp-visit">
                          {visit.replaceAll('-', '.')}
                          <button aria-label={`删除 ${visit}`} onClick={() => void removeVisit(visit)}>
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="fp-inline">
                      <input
                        type="date"
                        value={visitDraft}
                        onChange={(event) => setVisitDraft(event.target.value)}
                      />
                      <button className="btn ghost small" onClick={() => void addVisit(visitDraft)}>
                        补记一次
                      </button>
                    </div>
                  </section>

                  <section className="fp-section">
                    <div className="fp-section-head">
                      <h4>照片</h4>
                      <button className="btn text small" onClick={addPhotos}>
                        ＋ 添加照片
                      </button>
                    </div>
                    {cityPhotos.length > 0 ? (
                      <div className="fp-photos">
                        {cityPhotos.map((photo) => (
                          <figure key={photo.id}>
                            <button onClick={() => openViewer(photo.id)}>
                              <img src={thumbUrl(photo, '640')} alt={photo.originalName} loading="lazy" />
                            </button>
                            <figcaption>
                              <button className="btn text small" onClick={() => void removePhoto(photo.id)}>
                                移出
                              </button>
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    ) : (
                      <p className="muted small">还没有照片。把与这里有关的照片放进来。</p>
                    )}
                  </section>

                  <section className="fp-section">
                    <h4>随笔</h4>
                    {cityNotes.length > 0 ? (
                      <div className="fp-notes">
                        {cityNotes.map((note) => (
                          <button key={note.id} className="fp-note" onClick={() => openNote(note.id)}>
                            <span>{excerpt(note.text, 84)}</span>
                            <i>{formatDateCN(localDateKeyFromIso(note.createdAt))}</i>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="muted small">关于这里，还没有写下什么。</p>
                    )}
                    <div className="fp-compose">
                      <textarea
                        className="textarea"
                        placeholder="写一点与这座城市有关的事…"
                        value={noteDraft}
                        onChange={(event) => setNoteDraft(event.target.value)}
                      />
                      <button
                        className="btn small"
                        disabled={busy || !noteDraft.trim()}
                        onClick={() => void saveNote()}
                      >
                        记下
                      </button>
                    </div>
                  </section>
                </>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
