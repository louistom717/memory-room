import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  albumFileSchema,
  appSchema,
  calendarFileSchema,
  exhibitionFileSchema,
  locationFileSchema,
  noteFileSchema,
  photoFileSchema,
  SCHEMA_VERSION,
  stickerFileSchema,
  wallFileSchema,
} from '../../shared/schemas.ts';
import type { AppConfig, DataState, FootprintColors } from '../../shared/types.ts';
import { nowIso } from '../../shared/dates.ts';
import { DEFAULT_APP_NAME } from '../../shared/appDefaults.ts';
import {
  DEFAULT_APP_TEXT_SCALE,
  migrateAppTextScale,
  parseAppTextScale,
} from '../../shared/appText.ts';
import { normalizeExhibition } from '../../shared/exhibition.ts';
import { normalizeAlbumRecord } from '../../shared/albumModel.ts';
import { migrateFootprintColors } from '../../shared/footprintMap.ts';
import { createWall, normalizeWallState } from '../../shared/wall.ts';
import { readJsonFile, writeJsonAtomic } from './atomic.ts';
import { dataPaths, ensureDirs, type DataPaths } from './paths.ts';

export type StoreKey = keyof DataState;

export interface Alert {
  level: 'warning' | 'error';
  message: string;
}

export class StoreError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function defaultApp(): AppConfig {
  const now = nowIso();
  return {
    schemaVersion: SCHEMA_VERSION,
    appName: DEFAULT_APP_NAME,
    createdAt: now,
    lastOpenedAt: now,
    ui: {
      lastPostcardShownOn: null,
      exhibitionsRetiredAt: null,
      footprintColors: null,
      appFont: null,
      toolbarHintSeen: false,
      appTextScale: DEFAULT_APP_TEXT_SCALE,
      appTextColor: null,
    },
  };
}

export function defaultState(): DataState {
  return {
    app: defaultApp(),
    photos: [],
    notes: [],
    locations: [],
    albums: [],
    exhibitions: [
      {
        id: 'main',
        name: '一号展厅',
        wallPaper: 'white',
        updatedAt: nowIso(),
        walls: [{ id: 'main-wall-1', name: '墙面 1', items: [] }],
      },
    ],
    wall: { walls: [createWall('main')], currentWallId: 'main' },
    stickers: [],
    calendar: { hidden: [] },
  };
}

function serialize(key: StoreKey, state: DataState): unknown {
  switch (key) {
    case 'app':
      return state.app;
    case 'photos':
      return { version: SCHEMA_VERSION, photos: state.photos };
    case 'notes':
      return { version: SCHEMA_VERSION, notes: state.notes };
    case 'locations':
      return { version: SCHEMA_VERSION, locations: state.locations };
    case 'albums':
      return { version: SCHEMA_VERSION, albums: state.albums };
    case 'exhibitions':
      return { version: SCHEMA_VERSION, exhibitions: state.exhibitions };
    case 'wall':
      return { version: SCHEMA_VERSION, walls: state.wall.walls, currentWallId: state.wall.currentWallId };
    case 'stickers':
      return { version: SCHEMA_VERSION, stickers: state.stickers };
    case 'calendar':
      return { version: SCHEMA_VERSION, hidden: state.calendar.hidden };
  }
}

function fileFor(key: StoreKey, paths: DataPaths): string {
  switch (key) {
    case 'app':
      return paths.app;
    case 'photos':
      return paths.photos;
    case 'notes':
      return paths.notes;
    case 'locations':
      return paths.locations;
    case 'albums':
      return paths.albums;
    case 'exhibitions':
      return paths.exhibitions;
    case 'wall':
      return paths.wall;
    case 'stickers':
      return paths.stickers;
    case 'calendar':
      return paths.calendar;
  }
}

export class Store {
  readonly paths: DataPaths;
  state: DataState;
  readonly alerts: Alert[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private readOnlyReason: string | null = null;

  private constructor(root: string) {
    this.paths = dataPaths(root);
    this.state = defaultState();
  }

  static async open(root: string): Promise<Store> {
    const store = new Store(root);
    await ensureDirs(store.paths);
    await store.load();
    await store.purgeTrash();
    return store;
  }

  get root(): string {
    return this.paths.root;
  }

  get readOnly(): boolean {
    return this.readOnlyReason !== null;
  }

  get readOnlyMessage(): string | null {
    return this.readOnlyReason;
  }

  private collectRecovery(result: { recoveredFromBackup: boolean; error: string | null }): void {
    if (result.recoveredFromBackup && result.error) {
      this.alerts.push({ level: 'warning', message: result.error });
    }
  }

  private async load(): Promise<void> {
    const defaults = defaultState();
    const now = nowIso();
    this.state.app = { ...defaults.app, lastOpenedAt: now };

    const app = await readJsonFile(this.paths.app, appSchema);
    if (app.data) {
      this.state.app = { ...(app.data as AppConfig), lastOpenedAt: now };
      if (app.recoveredFromBackup && app.error) this.alerts.push({ level: 'warning', message: app.error });
    } else if (app.error) {
      await this.failSafe(app.error);
    } else {
      await writeJsonAtomic(this.paths.app, this.state.app);
    }

    // 旧默认三档配色整体迁移到新默认并落盘；用户改过的配色原样保留。
    const savedColors = this.state.app.ui.footprintColors;
    const migratedColors = migrateFootprintColors(savedColors);
    if (!this.readOnly && migratedColors !== savedColors) {
      this.state.app.ui.footprintColors = migratedColors;
      await this.writeKey('app');
    }

    // 旧版文字大小按百分比保存（50 等于现在的 1.0），读取时换算成倍率并落盘。
    const savedScale = this.state.app.ui.appTextScale;
    const migratedScale = migrateAppTextScale(savedScale);
    if (migratedScale !== savedScale) {
      this.state.app.ui.appTextScale = migratedScale;
      if (!this.readOnly) await this.writeKey('app');
    }

    const photos = await readJsonFile(this.paths.photos, photoFileSchema);
    this.collectRecovery(photos);
    if (photos.data) this.state.photos = photos.data.photos as unknown as DataState['photos'];
    else if (photos.error) await this.failSafe(photos.error);

    const notes = await readJsonFile(this.paths.notes, noteFileSchema);
    this.collectRecovery(notes);
    if (notes.data) this.state.notes = notes.data.notes as unknown as DataState['notes'];
    else if (notes.error) await this.failSafe(notes.error);

    const locations = await readJsonFile(this.paths.locations, locationFileSchema);
    this.collectRecovery(locations);
    if (locations.data) this.state.locations = locations.data.locations as unknown as DataState['locations'];
    else if (locations.error) await this.failSafe(locations.error);

    const albums = await readJsonFile(this.paths.albums, albumFileSchema);
    this.collectRecovery(albums);
    if (albums.data) {
      const rawAlbums = albums.data.albums as unknown as Record<string, unknown>[];
      const normalized = rawAlbums.map((entry) => normalizeAlbumRecord(entry));
      this.state.albums = normalized as unknown as DataState['albums'];
      // 旧影集在读取时迁移到当前模型，并把迁移结果落盘，避免反复迁移。
      if (!this.readOnly && JSON.stringify(rawAlbums) !== JSON.stringify(normalized)) {
        await this.writeKey('albums');
      }
    } else if (albums.error) {
      await this.failSafe(albums.error);
    }

    const exhibitions = await readJsonFile(this.paths.exhibitions, exhibitionFileSchema);
    this.collectRecovery(exhibitions);
    const exhibitionsRetired = Boolean(this.state.app.ui.exhibitionsRetiredAt);
    if (exhibitions.data) {
      if (exhibitionsRetired) {
        this.state.exhibitions = exhibitions.data.exhibitions.map((entry) =>
          normalizeExhibition(entry as Parameters<typeof normalizeExhibition>[0]),
        ) as unknown as DataState['exhibitions'];
      } else {
        // 升级迁移，只做一次：个人作品展已下线，清空已有展厅与墙面布置，照片本身不受影响。
        const existingHalls = exhibitions.data.exhibitions;
        this.state.exhibitions = [];
        if (!this.readOnly) {
          if (existingHalls.length > 0) await this.writeKey('exhibitions');
          this.state.app.ui.exhibitionsRetiredAt = nowIso();
          await this.writeKey('app');
        }
      }
    } else if (exhibitions.error) {
      await this.failSafe(exhibitions.error);
    } else if (!this.readOnly) {
      // 全新数据目录：记下“无需迁移”，之后新增的展厅数据不会被当成旧数据清掉
      this.state.app.ui.exhibitionsRetiredAt = nowIso();
      await this.writeKey('app');
    }

    const wall = await readJsonFile(this.paths.wall, wallFileSchema);
    this.collectRecovery(wall);
    if (wall.data) {
      const rawWall = wall.data as { wall?: unknown; walls?: unknown; currentWallId?: unknown };
      const migrated = normalizeWallState(rawWall);
      this.state.wall = migrated as unknown as DataState['wall'];
      // 旧单墙格式在读取时迁移为 walls 数组并落盘，便签原样保留。
      if (!this.readOnly && rawWall.wall !== undefined) {
        await this.writeKey('wall');
      }
    } else if (wall.error) await this.failSafe(wall.error);

    const stickers = await readJsonFile(this.paths.stickers, stickerFileSchema);
    this.collectRecovery(stickers);
    if (stickers.data) {
      this.state.stickers = stickers.data.stickers as unknown as DataState['stickers'];
    } else if (stickers.error) {
      await this.failSafe(stickers.error);
    }

    const calendar = await readJsonFile(this.paths.calendar, calendarFileSchema);
    this.collectRecovery(calendar);
    if (calendar.data) {
      this.state.calendar = { hidden: calendar.data.hidden } as unknown as DataState['calendar'];
    } else if (calendar.error) {
      await this.failSafe(calendar.error);
    }

    // 全新数据目录仍初始化默认展厅，供保留的服务端接口与既有数据测试使用；
    // 已有展厅已在读取时清空，这里不会把它们补回来。
    if (!exhibitions.data && !exhibitions.error && this.state.exhibitions.length === 0) {
      this.state.exhibitions = defaults.exhibitions;
    }

    if (!app.data && !this.readOnly) await writeJsonAtomic(this.paths.app, this.state.app);
    if (!photos.data && !photos.error) await this.writeKey('photos');
    if (!notes.data && !notes.error) await this.writeKey('notes');
    if (!locations.data && !locations.error) await this.writeKey('locations');
    if (!albums.data && !albums.error) await this.writeKey('albums');
    if (!exhibitions.data && !exhibitions.error) await this.writeKey('exhibitions');
    if (!wall.data && !wall.error) await this.writeKey('wall');
    if (!stickers.data && !stickers.error) await this.writeKey('stickers');
    if (!calendar.data && !calendar.error) await this.writeKey('calendar');

    if (!this.readOnly) await writeJsonAtomic(this.paths.app, this.state.app);
  }

  private async failSafe(message: string): Promise<void> {
    this.readOnlyReason = message;
    this.alerts.push({ level: 'error', message: `${message} 已进入只读安全模式，数据未被清空。` });
  }

  private async purgeTrash(): Promise<void> {
    const cutoff = Date.now() - 30 * 86_400_000;
    let entries: string[] = [];
    try {
      entries = await readdir(this.paths.trash);
    } catch {
      return;
    }
    await Promise.all(
      entries.map(async (name) => {
        const target = path.join(this.paths.trash, name);
        try {
          const info = await stat(target);
          if (info.mtimeMs < cutoff) await rm(target, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }),
    );
  }

  private async writeKey(key: StoreKey): Promise<void> {
    await writeJsonAtomic(fileFor(key, this.paths), serialize(key, this.state));
  }

  async update(
    keys: StoreKey[],
    mutate: (draft: DataState) => void | Promise<void>,
  ): Promise<void> {
    if (this.readOnly) {
      throw new StoreError('DATA_READONLY', this.readOnlyReason ?? '数据目录处于只读安全模式', 503);
    }
    const run = async () => {
      const draft = structuredClone(this.state);
      await mutate(draft);

      const previous = new Map<StoreKey, string>();
      for (const key of keys) {
        const serialized = JSON.stringify(serialize(key, draft), null, 2);
        previous.set(key, serialized);
      }

      const written: StoreKey[] = [];
      try {
        for (const key of keys) {
          await writeJsonAtomic(fileFor(key, this.paths), JSON.parse(previous.get(key)!));
          written.push(key);
        }
      } catch (err) {
        for (const key of written) {
          const oldValue = JSON.stringify(serialize(key, this.state), null, 2);
          try {
            await writeJsonAtomic(fileFor(key, this.paths), JSON.parse(oldValue));
          } catch {
            // 回滚失败也保留原始错误
          }
        }
        throw new StoreError('WRITE_FAILED', `写入数据失败：${(err as Error).message}`, 500);
      }

      for (const key of keys) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (this.state as any)[key] = (draft as any)[key];
      }
    };

    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  async setAppName(name: string): Promise<void> {
    await this.update(['app'], (draft) => {
      draft.app.appName = name;
    });
  }

  async setAppFont(font: string | null): Promise<void> {
    await this.update(['app'], (draft) => {
      draft.app.ui.appFont = font;
    });
  }

  async markToolbarHintSeen(): Promise<void> {
    await this.update(['app'], (draft) => {
      draft.app.ui.toolbarHintSeen = true;
    });
  }

  async setAppTextScale(scale: number): Promise<void> {
    await this.update(['app'], (draft) => {
      draft.app.ui.appTextScale = parseAppTextScale(scale);
    });
  }

  async setAppTextColor(color: string | null): Promise<void> {
    await this.update(['app'], (draft) => {
      draft.app.ui.appTextColor = color;
    });
  }

  async setFootprintColors(colors: FootprintColors): Promise<void> {
    await this.update(['app'], (draft) => {
      draft.app.ui.footprintColors = {
        lit: colors.lit,
        unlit: colors.unlit,
        border: colors.border,
      };
    });
  }

  async reloadFromDisk(): Promise<void> {
    this.alerts.length = 0;
    this.readOnlyReason = null;
    this.state = defaultState();
    await ensureDirs(this.paths);
    await this.load();
  }

  async markPostcardShown(dateKey: string): Promise<void> {
    await this.update(['app'], (draft) => {
      draft.app.ui.lastPostcardShownOn = dateKey;
    });
  }

  originalAbs(relative: string): string {
    return path.join(this.root, ...relative.split('/'));
  }

  thumbsAbs(relative: string): string {
    return path.join(this.root, ...relative.split('/'));
  }

  async allocateTrashDir(): Promise<string> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(this.paths.trash, `${stamp}-${randomUUID().slice(0, 6)}`);
    await mkdir(dir, { recursive: true });
    return dir;
  }
}
