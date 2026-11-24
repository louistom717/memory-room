import type {
  Album,
  AppConfig,
  Exhibition,
  FootprintColors,
  HomeData,
  ImportJobView,
  Location,
  Note,
  Photo,
  PhotoRef,
  PhotoRelinkResult,
  PostcardData,
  ReminderEntry,
  Sticker,
  Wall,
  WallItem,
} from '../shared/types.ts';
import type { AlbumPage } from '../shared/albumLayout.ts';

export class ApiError extends Error {
  code: string;
  status: number;
  refs?: PhotoRef[];
  constructor(message: string, code: string, status: number, refs?: PhotoRef[]) {
    super(message);
    this.code = code;
    this.status = status;
    this.refs = refs;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const payload = (data ?? {}) as { error?: { code?: string; message?: string; refs?: PhotoRef[] } };
    throw new ApiError(
      payload.error?.message ?? `请求失败（${res.status}）`,
      payload.error?.code ?? 'HTTP_ERROR',
      res.status,
      payload.error?.refs,
    );
  }
  return data as T;
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

export interface CutoutPayload {
  ok: boolean;
  reason: string | null;
  width: number;
  height: number;
  coverage: number;
  durationMs: number;
  inferenceMs: number;
  /** data:image/png;base64,... 透明背景结果 */
  png: string;
}

export interface Bootstrap {
  app: AppConfig;
  dataDir: string;
  counts: { photos: number; notes: number; albums: number; cities: number };
  alerts: { level: 'warning' | 'error'; message: string }[];
  readOnly: boolean;
}

export interface PhotoPage {
  items: Photo[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

export interface CalendarHiddenEntry {
  photoId: string;
  date: string;
  hiddenAt: string;
  photo?: Photo | null;
}

export interface CalendarMonthDay {
  date: string;
  photoIds: string[];
  photos: Photo[];
  reminderNoteIds: string[];
  notes: Note[];
}

export interface CalendarMonth {
  view: 'month';
  month: string;
  days: CalendarMonthDay[];
  hidden: CalendarHiddenEntry[];
}

export interface CalendarYearMonth {
  month: number;
  photoCount: number;
  reminderCount: number;
  photoDays: number[];
  reminderDays: number[];
}

export interface CalendarYear {
  view: 'year';
  year: number;
  months: CalendarYearMonth[];
  hidden: CalendarHiddenEntry[];
}

export interface AlbumDetail {
  album: Album;
  pages: AlbumPage[];
}

export interface WallPayload {
  wall: Wall;
  walls: Wall[];
  currentWallId: string;
  notes: Note[];
}

export const api = {
  bootstrap: () => request<Bootstrap>('/api/bootstrap'),
  home: () => request<HomeData>('/api/home'),
  rename: (appName: string) => request<{ app: AppConfig }>('/api/app', jsonInit('PATCH', { appName })),
  saveAppFont: (appFont: string | null) =>
    request<{ app: AppConfig }>('/api/app', jsonInit('PATCH', { appFont })),
  markToolbarHintSeen: () =>
    request<{ app: AppConfig }>('/api/app', jsonInit('PATCH', { toolbarHintSeen: true })),
  saveAppTextScale: (appTextScale: number) =>
    request<{ app: AppConfig }>('/api/app', jsonInit('PATCH', { appTextScale })),
  saveAppTextColor: (appTextColor: string | null) =>
    request<{ app: AppConfig }>('/api/app', jsonInit('PATCH', { appTextColor })),
  saveFootprintColors: (footprintColors: FootprintColors) =>
    request<{ app: AppConfig }>('/api/app', jsonInit('PATCH', { footprintColors })),

  photos: (offset = 0, limit = 120) =>
    request<PhotoPage>(`/api/photos?offset=${offset}&limit=${limit}`),
  photosByIds: (ids: string[]) =>
    request<PhotoPage>(`/api/photos?ids=${encodeURIComponent(ids.join(','))}`),
  photo: (id: string) => request<Photo>(`/api/photos/${id}`),
  photoNotes: (id: string) => request<Note[]>(`/api/photos/${id}/notes`),
  photoRefs: (id: string) => request<{ count: number; refs: PhotoRef[] }>(`/api/photos/${id}/refs`),
  deletePhoto: (id: string, force = false) =>
    request<{ ok: true; removed: number; affectedModules: string[] }>(
      `/api/photos/${id}${force ? '?force=1' : ''}`,
      { method: 'DELETE' },
    ),

  importPhotos: async (files: File[]): Promise<ImportJobView> => {
    const form = new FormData();
    for (const file of files) form.append('files', file, file.name);
    const { jobId } = await request<{ jobId: string }>('/api/photos/import', {
      method: 'POST',
      body: form,
    });
    return pollJob(jobId);
  },
  job: (id: string) => request<ImportJobView>(`/api/jobs/${id}`),
  /** 让服务端在指定文件夹里按内容哈希找回原图，把数据目录里的副本替换为硬链接 */
  relinkPhotos: (folder: string) =>
    request<PhotoRelinkResult>('/api/photos/relink', jsonInit('POST', { folder })),

  notes: (photoId?: string, limit?: number) => {
    const params = new URLSearchParams();
    if (photoId) params.set('photoId', photoId);
    if (limit) params.set('limit', String(limit));
    const qs = params.toString();
    return request<Note[]>(`/api/notes${qs ? `?${qs}` : ''}`);
  },
  note: (id: string) => request<Note>(`/api/notes/${id}`),
  createNote: (input: {
    text: string;
    photoIds?: string[];
    sourceModule?: string;
    calendarReminder?: { enabled: boolean; month?: number; day?: number };
  }) => request<Note>('/api/notes', jsonInit('POST', input)),
  updateNote: (
    id: string,
    input: {
      text?: string;
      photoIds?: string[];
      calendarReminder?: { enabled: boolean; month?: number; day?: number } | null;
      fontFamily?: string | null;
      bold?: boolean;
    },
  ) => request<Note>(`/api/notes/${id}`, jsonInit('PATCH', input)),
  deleteNote: (id: string) => request<{ ok: true }>(`/api/notes/${id}`, { method: 'DELETE' }),

  albums: () => request<Album[]>('/api/albums'),
  album: (id: string) => request<AlbumDetail>(`/api/albums/${id}`),
  createAlbum: (input: {
    title: string;
    photoIds: string[];
    coverPhotoId?: string;
    stylePreset: string;
    typography: unknown;
    layout?: unknown;
    pageRatio?: string;
    coverPreset?: string;
    coverColor?: string | null;
    coverColors?: Record<string, string> | null;
    spineTexts?: unknown;
    paper?: unknown;
  }) => request<Album>('/api/albums', jsonInit('POST', input)),
  updateAlbum: (id: string, input: Record<string, unknown>) =>
    request<Album>(`/api/albums/${id}`, jsonInit('PATCH', input)),
  deleteAlbum: (id: string) => request<{ ok: true }>(`/api/albums/${id}`, { method: 'DELETE' }),
  exportAlbum: (id: string, preset: 'a4' | 'square', includeNotes: boolean) =>
    request<{ fileId: string; fileName: string; downloadUrl: string; bytes: number; preset: string }>(
      `/api/albums/${id}/export`,
      jsonInit('POST', { preset, includeNotes }),
    ),

  exhibitionHalls: () => request<Exhibition[]>('/api/exhibitions'),
  exhibitionHall: (hallId: string) => request<Exhibition>(`/api/exhibitions/${hallId}`),
  createExhibition: (name: string, space?: string) =>
    request<Exhibition>('/api/exhibitions', jsonInit('POST', { name, space })),
  updateExhibition: (hallId: string, input: { name?: string; space?: string; textures?: unknown }) =>
    request<Exhibition>(`/api/exhibitions/${hallId}`, jsonInit('PATCH', input)),
  addExhibitionWall: (hallId: string, name?: string) =>
    request<Exhibition>(`/api/exhibitions/${hallId}/walls`, jsonInit('POST', { name })),
  saveExhibitionWall: (hallId: string, wallId: string, input: { items?: unknown[]; name?: string }) =>
    request<Exhibition>(`/api/exhibitions/${hallId}/walls/${wallId}`, jsonInit('PATCH', input)),
  deleteExhibitionWall: (hallId: string, wallId: string) =>
    request<Exhibition>(`/api/exhibitions/${hallId}/walls/${wallId}`, { method: 'DELETE' }),
  reorderExhibitionWalls: (hallId: string, wallIds: string[]) =>
    request<Exhibition>(`/api/exhibitions/${hallId}/walls/order`, jsonInit('PUT', { wallIds })),

  /** 贴纸库：本地抠图产物，存在数据目录里 */
  stickers: () => request<{ items: Sticker[] }>('/api/stickers'),
  /** 上传一张图，服务端用本地模型抠出主体并返回透明 PNG */
  cutout: async (file: File | Blob, filename = 'sticker.png'): Promise<CutoutPayload> => {
    const form = new FormData();
    form.append('file', file, filename);
    return request<CutoutPayload>('/api/stickers/cutout', { method: 'POST', body: form });
  },
  createSticker: (input: { blob: Blob; name: string; source?: Sticker['source'] }) => {
    const form = new FormData();
    form.append('file', input.blob, 'sticker.png');
    form.append('name', input.name);
    form.append('source', input.source ?? 'cutout');
    return request<{ sticker: Sticker }>('/api/stickers', { method: 'POST', body: form });
  },
  renameSticker: (id: string, name: string) =>
    request<{ sticker: Sticker }>(`/api/stickers/${id}`, jsonInit('PATCH', { name })),
  deleteSticker: (id: string) =>
    request<{ ok: true; removedFromWalls: number }>(`/api/stickers/${id}`, { method: 'DELETE' }),
  stickerUrl: (id: string) => `/media/sticker/${id}`,

  wall: () => request<WallPayload>('/api/wall'),
  saveWall: (wallId: string, input: {
    wallpaper?: string;
    items: WallItem[];
    backgroundImage?: string | null;
    customPapers?: string[];
    customWallpapers?: string[];
  }) => request<WallPayload>(`/api/walls/${wallId}`, jsonInit('PUT', input)),
  createWall: (name?: string) =>
    request<WallPayload>('/api/walls', jsonInit('POST', name ? { name } : {})),
  renameWall: (wallId: string, name: string | null) =>
    request<WallPayload>(`/api/walls/${wallId}`, jsonInit('PATCH', { name })),
  deleteWall: (wallId: string) =>
    request<WallPayload>(`/api/walls/${wallId}`, { method: 'DELETE' }),
  selectWall: (wallId: string) =>
    request<WallPayload>('/api/walls/current', jsonInit('PUT', { wallId })),

  calendarMonth: (month: string) => request<CalendarMonth>(`/api/calendar?month=${month}`),
  calendarYear: (year: number) => request<CalendarYear>(`/api/calendar?year=${year}`),
  reminders: (limit = 8) => request<ReminderEntry[]>(`/api/calendar/reminders?limit=${limit}`),
  postcard: () =>
    request<{ postcard: PostcardData | null; shownOn: string | null; today: string }>(
      '/api/calendar/postcard',
    ),
  markPostcardSeen: () => request<{ ok: true }>('/api/calendar/postcard/seen', { method: 'POST' }),
  hidePhotoFromCalendar: (photoId: string, date: string) =>
    request<{ ok: true }>('/api/calendar/hide', jsonInit('POST', { photoId, date })),
  unhidePhotoFromCalendar: (photoId: string, date: string) =>
    request<{ ok: true }>(`/api/calendar/hide/${photoId}?date=${date}`, { method: 'DELETE' }),

  locations: () => request<{ locations: Location[]; notes: Note[] }>('/api/locations'),
  createLocation: (input: {
    cityName: string;
    countryName?: string;
    cityCode?: string;
    lng: number;
    lat: number;
    visit?: string;
  }) => request<Location>('/api/locations', jsonInit('POST', input)),
  updateLocation: (id: string, input: Record<string, unknown>) =>
    request<Location>(`/api/locations/${id}`, jsonInit('PATCH', input)),
  /** 导入照片后确认点亮城市：只提交城市编码与照片 id，日期与坐标由服务端决定 */
  applyImportLocations: (cities: { cityCode: string; photoIds: string[] }[]) =>
    request<{ created: number; updated: number; locations: Location[] }>(
      '/api/locations/from-import',
      jsonInit('POST', { cities }),
    ),

  exportBackup: () =>
    request<{ fileId: string; fileName: string; bytes: number; downloadUrl: string }>(
      '/api/backup/export',
      { method: 'POST' },
    ),
  restoreBackup: async (file: File) => {
    const form = new FormData();
    form.append('backup', file, file.name);
    return request<{ ok: boolean; restored: string; rollbackDir: string | null; warnings: string[] }>(
      '/api/backup/restore',
      { method: 'POST', body: form },
    );
  },
};

async function pollJob(jobId: string): Promise<ImportJobView> {
  for (;;) {
    const job = await api.job(jobId);
    if (job.status !== 'running') return job;
    await new Promise((r) => setTimeout(r, 400));
  }
}

export function thumbUrl(photo: Photo, size: '240' | '640' | '1600' = '640'): string {
  return photoThumbUrlById(photo.id, size);
}

/** 只有照片 id 时也拼得出缩略图地址，随心贴的自定义背景与便签纸用它。 */
export function photoThumbUrlById(id: string, size: '240' | '640' | '1600' = '640'): string {
  return `/media/thumb/${id}/${size}`;
}

export function originalUrl(photo: Photo): string {
  return `/media/original/${photo.id}`;
}
