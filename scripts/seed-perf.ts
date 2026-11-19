/**
 * 性能压测数据生成器。
 *
 *   npm run seed:perf            # 生成到 ./data-perf（已存在则拒绝）
 *   npm run seed:perf -- ./dir   # 指定目录
 *   npm run seed:perf -- ./dir --force
 *
 * 做法：先用 sharp 生成 12 张不同色调的底图并真实走一遍导入流程（原图 + 三档缩略图），
 * 再克隆出 3000 条照片记录共用这些文件，避免在磁盘上堆 12000 个重复文件。
 * 同时写入一本影集、几条随笔、一面墙、展厅作品与三座城市，方便性能与观感走查。
 */
import { existsSync } from 'node:fs';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { Store } from '../src/server/store/store.ts';
import { importPhotoFile } from '../src/server/media/images.ts';
import { nowIso, todayKey } from '../src/shared/dates.ts';
import type { Album, ExhibitionItem, Location, Note, Photo, WallItem } from '../src/shared/types.ts';

const TOTAL = Number(process.env.PERF_PHOTOS ?? 3000);
const BASE_COUNT = 12;
const COLORS = [
  '#8a6f5a', '#5b7a8c', '#a8834f', '#6d7f63', '#8c5b62', '#5f6b8a',
  '#b09a7a', '#48665f', '#96705a', '#6a5f7f', '#7f8a5e', '#5a6d75',
];

const target = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'data-perf');
const force = process.argv.includes('--force');

async function main(): Promise<void> {
  if (existsSync(target)) {
    if (!force) {
      console.error(`目录已存在：${target}\n如确认覆盖，请追加 --force。`);
      process.exit(1);
    }
    await rm(target, { recursive: true, force: true });
  }

  const started = Date.now();
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'memory-perf-'));
  const store = await Store.open(target);

  const bases: Photo[] = [];
  for (let i = 0; i < BASE_COUNT; i += 1) {
    const file = path.join(tmp, `base-${i}.jpg`);
    await sharp({ create: { width: 1200, height: 900, channels: 3, background: COLORS[i] } })
      .jpeg({ quality: 82 })
      .toFile(file);
    const info = await stat(file);
    const outcome = await importPhotoFile(store, file, `perf-base-${i}.jpg`, 'image/jpeg', info.size);
    if (outcome.status !== 'imported' || !outcome.photo) {
      throw new Error(`底图导入失败：${outcome.reason ?? outcome.status}`);
    }
    bases.push(outcome.photo);
  }
  await store.update(['photos'], (draft) => {
    draft.photos.push(...bases);
  });

  const photos: Photo[] = [...bases];
  if (TOTAL > bases.length) {
    await store.update(['photos'], (draft) => {
      const index0 = personalIndexBase(new Date());
      for (let i = bases.length; i < TOTAL; i += 1) {
        const base = bases[i % BASE_COUNT]!;
        const year = 2023 + (i % 3);
        const month = (Math.floor(i / 3) % 12) + 1;
        const day = (i % 28) + 1;
        const hour = i % 24;
        const minute = (i * 7) % 60;
        const pad = (n: number) => String(n).padStart(2, '0');
        const clone: Photo = {
          ...base,
          id: randomUUID(),
          originalName: `perf-${String(i).padStart(4, '0')}.jpg`,
          takenAt: `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00`,
          importedAt: new Date(index0 + i * 1000).toISOString(),
          hash: `${base.hash}-perf-${i}`,
        };
        draft.photos.push(clone);
        photos.push(clone);
      }
    });
  }

  const noteA: Note = {
    id: randomUUID(),
    text: '沿海公路的傍晚，风把路边的芦苇压向一边。',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    photoIds: [photos[0]!.id],
    sourceModule: 'home',
    calendarReminder: { enabled: true, month: Number(todayKey().slice(5, 7)), day: Number(todayKey().slice(8, 10)), repeatYearly: true },
  };
  const noteB: Note = {
    id: randomUUID(),
    text: '把这次旅行的照片都放在一起，留给以后慢慢看。',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    photoIds: [photos[1]!.id, photos[2]!.id],
    sourceModule: 'footprint',
    calendarReminder: null,
  };
  const noteC: Note = {
    id: randomUUID(),
    text: '墙上的每一张照片，都值得一句手写的话。',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    photoIds: [],
    sourceModule: 'wall',
    calendarReminder: null,
  };
  await store.update(['notes'], (draft) => {
    draft.notes.push(noteA, noteB, noteC);
  });

  const album: Album = {
    id: randomUUID(),
    title: '沿海公路',
    coverPhotoId: photos[0]!.id,
    photoIds: photos.slice(0, 24).map((p) => p.id),
    stylePreset: 'editorial',
    typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
    createdAt: nowIso(),
    updatedAt: nowIso(),
    lastExportAt: null,
  };
  await store.update(['albums'], (draft) => {
    draft.albums.push(album);
  });

  const exhibitionItems: ExhibitionItem[] = photos.slice(0, 3).map((photo, i) => ({
    id: randomUUID(),
    photoId: photo.id,
    frame: (['wood', 'black', 'none'] as const)[i % 3]!,
    x: 0.22 + i * 0.28,
    y: 0.34,
    scale: 0.26,
    label: ['海边公路', '风经过的下午', '回程的车窗'][i] ?? '',
    z: i + 1,
  }));
  await store.update(['exhibitions'], (draft) => {
    draft.exhibitions[0]!.walls[0]!.items = exhibitionItems;
    draft.exhibitions[0]!.updatedAt = nowIso();
  });

  const wallItems: WallItem[] = [
    {
      id: randomUUID(),
      type: 'polaroid',
      photoId: photos[4]!.id,
      noteId: null,
      caption: '那天的光很好',
      x: 0.18,
      y: 0.22,
      scale: 1.05,
      rotation: -3,
      zIndex: 2,
    },
    {
      id: randomUUID(),
      type: 'polaroid',
      photoId: photos[5]!.id,
      noteId: null,
      caption: '回程的日落',
      x: 0.58,
      y: 0.46,
      scale: 0.92,
      rotation: 4,
      zIndex: 1,
    },
    {
      id: randomUUID(),
      type: 'note',
      noteId: noteC.id,
      paperColor: 'cream',
      x: 0.36,
      y: 0.62,
      scale: 1,
      rotation: -2,
      zIndex: 3,
    },
  ];
  await store.update(['wall'], (draft) => {
    draft.wall.walls[0].wallpaper = 'linen';
    draft.wall.walls[0].items = wallItems;
  });

  const locations: Location[] = [
    {
      id: randomUUID(),
      cityName: '上海',
      countryName: '中国',
      cityCode: 'CN-SHANGHAI',
      lng: 121.4737,
      lat: 31.2304,
      visits: ['2025-04-12'],
      photoIds: [photos[1]!.id, photos[2]!.id],
      noteIds: [noteB.id],
      lit: true,
    },
    {
      id: randomUUID(),
      cityName: '青岛',
      countryName: '中国',
      cityCode: 'CN-QINGDAO',
      lng: 120.3826,
      lat: 36.0671,
      visits: ['2025-08-01'],
      photoIds: [photos[3]!.id],
      noteIds: [],
      lit: true,
    },
    {
      id: randomUUID(),
      cityName: '东京',
      countryName: '日本',
      cityCode: 'JP-TOKYO',
      lng: 139.6917,
      lat: 35.6895,
      visits: ['2024-11-03', '2025-02-16'],
      photoIds: [photos[6]!.id],
      noteIds: [],
      lit: true,
    },
    {
      id: randomUUID(),
      cityName: '巴黎',
      countryName: '法国',
      cityCode: 'FR-PARIS',
      lng: 2.3522,
      lat: 48.8566,
      visits: ['2024-06-20'],
      photoIds: [],
      noteIds: [],
      lit: true,
    },
  ];
  await store.update(['locations'], (draft) => {
    draft.locations.push(...locations);
  });

  const photosInfo = await stat(path.join(target, 'library', 'photos.json'));
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`\n  压测数据已生成：${target}`);
  console.log(`  照片 ${photos.length} 张（复用 ${BASE_COUNT} 组原图/缩略图文件），photos.json ${(photosInfo.size / 1024 / 1024).toFixed(2)} MB`);
  console.log(`  影集 1 本 · 随笔 3 条 · 展厅 3 件 · 随心贴 ${wallItems.length} 件 · 城市 ${locations.length} 座`);
  console.log(`  用时 ${elapsed}s`);
  console.log(`  启动：set MEMORY_DATA_DIR=${target} && npm start\n`);
}

function personalIndexBase(now: Date): number {
  return now.getTime() - TOTAL * 1000;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
