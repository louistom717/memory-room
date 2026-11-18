import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { geoMercator, geoNaturalEarth1, geoPath, type GeoPath, type GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { api, ApiError, thumbUrl } from '../api.ts';
import { useApp } from '../state.ts';
import { excerpt, formatDateCN } from '../lib/format.ts';
import { localDateKeyFromIso, todayKey } from '../../shared/dates.ts';
import { cityByCode, isCityRecord, searchCities, type CityRecord } from '../../shared/cities.ts';
import { chinaProvinceStroke } from '../../shared/footprintMap.ts';
import type { Location } from '../../shared/types.ts';
import '../styles/footprint.css';

interface GeoAssets {
  countries: FeatureCollection<Geometry>;
  land: Feature<Geometry>;
  china: FeatureCollection<Geometry>;
}

interface HitTarget {
  city: CityRecord;
  location: Location | null;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function countryMatches(city: CityRecord, mode: 'world' | 'china'): boolean {
  return mode === 'world' || city.country === '中国';
}

export default function FootprintPage() {
  const { openViewer, openNote, openDrawer, toast } = useApp();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<'world' | 'china'>('world');
  const [assets, setAssets] = useState<GeoAssets | null>(null);
  const [cities, setCities] = useState<CityRecord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCity, setSelectedCity] = useState<CityRecord | null>(null);
  const [search, setSearch] = useState('');
  const [visitDraft, setVisitDraft] = useState(() => todayKey());
  const [noteDraft, setNoteDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);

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
  const geoCacheRef = useRef<{ key: string; projection: GeoProjection; path: GeoPath } | null>(null);
  const assetsRef = useRef<GeoAssets | null>(null);
  const citiesRef = useRef<CityRecord[]>([]);
  const locationsRef = useRef<Location[]>([]);
  const hoverRef = useRef<{ target: HitTarget; x: number; y: number } | null>(null);
  const pulseRef = useRef<{ lng: number; lat: number; start: number } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(
    null,
  );
  const animRef = useRef<number | null>(null);
  const drawRef = useRef<() => void>(() => undefined);

  assetsRef.current = assets;
  citiesRef.current = cities;
  locationsRef.current = locations;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [worldRes, chinaRes, cityRes] = await Promise.all([
          fetch('/geo/world-110m.json'),
          fetch('/geo/china-provinces.json'),
          fetch('/cities/cities.json'),
        ]);
        if (!worldRes.ok || !chinaRes.ok || !cityRes.ok) throw new Error('地图数据加载失败');
        const topology = (await worldRes.json()) as Topology;
        const china = (await chinaRes.json()) as FeatureCollection<Geometry>;
        const rawCities = (await cityRes.json()) as unknown;
        const list = Array.isArray(rawCities) ? rawCities.filter(isCityRecord) : [];
        if (!alive) return;
        setAssets({
          countries: feature(topology, topology.objects.countries as GeometryCollection) as unknown as FeatureCollection<Geometry>,
          land: feature(topology, topology.objects.land as GeometryCollection) as unknown as Feature<Geometry>,
          china,
        });
        setCities(list);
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

    const cacheKey = `${mode}-${w.toFixed(1)}x${h.toFixed(1)}`;
    if (!geoCacheRef.current || geoCacheRef.current.key !== cacheKey) {
      const projection =
        mode === 'world'
          ? geoNaturalEarth1().fitExtent(
              [
                [20, 20],
                [w - 20, h - 20],
              ],
              { type: 'Sphere' } as unknown as Feature<Geometry>,
            )
          : geoMercator().fitExtent(
              [
                [30, 30],
                [w - 30, h - 30],
              ],
              currentAssets.china,
            );
      geoCacheRef.current = { key: cacheKey, projection, path: geoPath(projection, ctx) };
    }
    const { projection, path } = geoCacheRef.current;
    const view = viewRef.current;
    const lit = locationsRef.current.filter(
      (l) => l.lit && Number.isFinite(l.lng) && Number.isFinite(l.lat),
    );

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ocean = ctx.createLinearGradient(0, 0, 0, h);
    ocean.addColorStop(0, '#f4f3ee');
    ocean.addColorStop(1, '#e7e6e0');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    ctx.beginPath();
    path(mode === 'world' ? currentAssets.countries : currentAssets.china);
    ctx.fillStyle = '#dcd9d0';
    ctx.fill();
    ctx.strokeStyle = 'rgba(84, 82, 74, 0.4)';
    ctx.lineWidth = 0.55 / view.scale;
    ctx.stroke();
    ctx.restore();

    const fog = fogRef.current;
    const fctx = fog?.getContext('2d');
    if (fog && fctx) {
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.clearRect(0, 0, w, h);
      fctx.save();
      fctx.translate(view.x, view.y);
      fctx.scale(view.scale, view.scale);
      fctx.beginPath();
      geoPath(projection, fctx)(mode === 'world' ? currentAssets.land : currentAssets.china);
      fctx.clip();
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.fillStyle = mode === 'world' ? 'rgba(233, 231, 224, 0.93)' : 'rgba(230, 228, 221, 0.84)';
      fctx.fillRect(0, 0, w, h);
      fctx.globalCompositeOperation = 'destination-out';
      const now = performance.now();
      for (const location of lit) {
        const point = projection([location.lng, location.lat]);
        if (!point) continue;
        const x = point[0] * view.scale + view.x;
        const y = point[1] * view.scale + view.y;
        const base = (mode === 'world' ? 30 : 36) * Math.min(1.9, Math.sqrt(view.scale));
        let radius = base;
        const pulse = pulseRef.current;
        if (pulse && Math.abs(pulse.lng - location.lng) < 1e-6 && Math.abs(pulse.lat - location.lat) < 1e-6) {
          const progress = clamp((now - pulse.start) / 900, 0, 1);
          radius = base * easeOut(progress);
        }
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
    // 放大后也不会变粗，点亮的城市与圆圈仍然是视觉重点。
    if (mode === 'china') {
      const province = chinaProvinceStroke(view.scale);
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(view.scale, view.scale);
      ctx.beginPath();
      path(currentAssets.china);
      ctx.strokeStyle = province.color;
      ctx.lineWidth = province.lineWidth / view.scale;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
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
      const radius = active ? 5.2 : 4;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 253, 247, 0.82)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#b8875a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 新点亮的波纹
    const pulse = pulseRef.current;
    if (pulse) {
      const point = toScreen(pulse.lng, pulse.lat);
      if (point) {
        const progress = clamp((performance.now() - pulse.start) / 1100, 0, 1);
        ctx.beginPath();
        ctx.arc(point.x, point.y, 10 + 52 * easeOut(progress), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(184, 135, 90, ${0.75 * (1 - progress)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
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
      ctx.beginPath();
      geoPath(insetProjection, ctx)(currentAssets.china);
      ctx.fillStyle = '#dcd9d0';
      ctx.fill();
      ctx.strokeStyle = 'rgba(84, 82, 74, 0.42)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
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
  }, [mode]);

  useEffect(() => {
    drawRef.current = draw;
    draw();
  }, [draw, locations, cities, assets]);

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
      drawRef.current();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [mode]);

  useEffect(
    () => () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    },
    [],
  );

  const pulse = () => {
    if (animRef.current) cancelAnimationFrame(animRef.current);
    const tick = () => {
      drawRef.current();
      const active = pulseRef.current;
      if (active && performance.now() - active.start < 1100) {
        animRef.current = requestAnimationFrame(tick);
      } else {
        pulseRef.current = null;
        animRef.current = null;
        drawRef.current();
      }
    };
    animRef.current = requestAnimationFrame(tick);
  };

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
      const location = await api.createLocation({
        cityName: selectedCity.nameZh,
        countryName: selectedCity.country,
        cityCode: selectedCity.code,
        lng: selectedCity.lng,
        lat: selectedCity.lat,
        visit: visitDraft || todayKey(),
      });
      pulseRef.current = { lng: location.lng, lat: location.lat, start: performance.now() };
      pulse();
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
        drawRef.current();
      }
      return;
    }
    const hit = findCityAt(event.clientX - rect.left, event.clientY - rect.top);
    const previous = hoverRef.current;
    if (hit) {
      hoverRef.current = { target: hit, x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (!previous || previous.target.city.code !== hit.city.code) drawRef.current();
    } else if (previous) {
      hoverRef.current = null;
      drawRef.current();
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
      drawRef.current();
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
              drawRef.current();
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
              drawRef.current();
            }}
          >
            －
          </button>
          <button
            aria-label="回到全图"
            onClick={() => {
              viewRef.current = { scale: 1, x: 0, y: 0 };
              drawRef.current();
            }}
          >
            ⟲
          </button>
        </div>

        <div className="fp-legend">
          <span className="fp-legend-dot" />
          已点亮
          <span className="fp-legend-ring" />
          可点亮
          {mode === 'china' && <em>南海诸岛见右下小图</em>}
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
