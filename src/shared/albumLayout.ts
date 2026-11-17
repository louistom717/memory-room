import type { Album, AlbumStyle, BodyPosition, BodySize, Note, Photo } from './types.ts';

export interface AlbumBlock {
  photoId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  noteText?: string;
}

export interface AlbumPage {
  kind: 'cover' | 'photos';
  pageNumber: number;
  title?: string;
  blocks: AlbumBlock[];
  captionY: number;
}

export interface StylePreset {
  label: string;
  description: string;
  background: string;
  ink: string;
  paper: string;
  photosPerPage: number;
}

export const STYLE_PRESETS: Record<AlbumStyle, StylePreset> = {
  editorial: {
    label: '杂志',
    description: '大图压页，图注在页脚，留白克制',
    background: '#f6f2ea',
    ink: '#22201d',
    paper: '#efe8dc',
    photosPerPage: 1,
  },
  gallery: {
    label: '画廊',
    description: '四周留白，照片像被装裱过',
    background: '#fbfbf9',
    ink: '#1d1d1b',
    paper: '#f0efeb',
    photosPerPage: 1,
  },
  diary: {
    label: '手帐',
    description: '两页拼贴，照片错落，像随身本子',
    background: '#f7f1e6',
    ink: '#3a322a',
    paper: '#efe4d2',
    photosPerPage: 2,
  },
  cinema: {
    label: '银幕',
    description: '满版黑底，字幕式图注，安静而重',
    background: '#0f0f10',
    ink: '#f2f0eb',
    paper: '#1b1b1d',
    photosPerPage: 1,
  },
};

export const PAGE_PRESETS = {
  a4: { widthMm: 210, heightMm: 297, label: '竖版 A4' },
  square: { widthMm: 210, heightMm: 210, label: '方形 210×210' },
} as const;

export type PagePreset = keyof typeof PAGE_PRESETS;

const BODY_SIZE_MM: Record<BodySize, number> = { sm: 3.4, md: 4.2, lg: 5.2 };

export function bodyFontMm(size: BodySize): number {
  return BODY_SIZE_MM[size];
}

export function captionTop(y: number, position: BodyPosition): number {
  if (position === 'top') return 0.035;
  if (position === 'side') return y;
  return y;
}

interface PhotoNoteMap {
  get(photoId: string): string | undefined;
}

export function noteTextByPhoto(notes: Note[]): PhotoNoteMap {
  const map = new Map<string, string>();
  for (const note of notes) {
    for (const pid of note.photoIds) {
      const prev = map.get(pid);
      const text = note.text.trim();
      if (!text) continue;
      map.set(pid, prev ? `${prev}\n${text}` : text);
    }
  }
  return { get: (id: string) => map.get(id) };
}

function singleLayout(style: AlbumStyle): { x: number; y: number; w: number; h: number; captionY: number } {
  switch (style) {
    case 'editorial':
      return { x: 0.06, y: 0.05, w: 0.88, h: 0.7, captionY: 0.78 };
    case 'gallery':
      return { x: 0.13, y: 0.08, w: 0.74, h: 0.64, captionY: 0.755 };
    case 'cinema':
      return { x: 0, y: 0.04, w: 1, h: 0.72, captionY: 0.795 };
    case 'diary':
    default:
      return { x: 0.1, y: 0.12, w: 0.8, h: 0.6, captionY: 0.76 };
  }
}

export function buildAlbumPages(params: {
  album: Pick<Album, 'title' | 'stylePreset' | 'typography' | 'photoIds' | 'coverPhotoId'>;
  photos: Photo[];
  notes: Note[];
  includeNotes?: boolean;
}): AlbumPage[] {
  const { album, photos, notes, includeNotes = true } = params;
  const preset = STYLE_PRESETS[album.stylePreset];
  const byId = new Map(photos.map((p) => [p.id, p]));
  const noteText = noteTextByPhoto(notes);
  const pages: AlbumPage[] = [];

  const coverPhoto = album.coverPhotoId ? byId.get(album.coverPhotoId) : undefined;
  pages.push({
    kind: 'cover',
    pageNumber: 1,
    title: album.title,
    blocks: coverPhoto
      ? [{ photoId: coverPhoto.id, x: 0.08, y: 0.12, w: 0.84, h: 0.66 }]
      : [],
    captionY: 0.86,
  });

  const ids = album.photoIds.filter((id) => byId.has(id));
  const perPage = preset.photosPerPage;
  let pageNumber = 2;

  for (let i = 0; i < ids.length; i += perPage) {
    const slice = ids.slice(i, i + perPage);
    let blocks: AlbumBlock[];
    let captionY: number;

    if (slice.length === 2 && album.stylePreset === 'diary') {
      blocks = [
        { photoId: slice[0], x: 0.06, y: 0.07, w: 0.56, h: 0.4 },
        { photoId: slice[1], x: 0.34, y: 0.5, w: 0.6, h: 0.4 },
      ];
      captionY = 0.9;
    } else if (slice.length === 1) {
      const l = singleLayout(album.stylePreset);
      blocks = [{ photoId: slice[0], x: l.x, y: l.y, w: l.w, h: l.h }];
      captionY = l.captionY;
    } else {
      const l = singleLayout(album.stylePreset);
      blocks = slice.map((id, idx) => ({
        photoId: id,
        x: idx === 0 ? l.x : l.x + 0.46,
        y: l.y,
        w: l.w / 2 - 0.01,
        h: l.h,
      }));
      captionY = l.captionY;
    }

    if (includeNotes) {
      blocks = blocks.map((b) => ({ ...b, noteText: noteText.get(b.photoId) }));
    }

    pages.push({ kind: 'photos', pageNumber, blocks, captionY });
    pageNumber += 1;
  }

  return pages;
}

export function coverPhotoFor(album: Pick<Album, 'coverPhotoId' | 'photoIds'>): string | null {
  if (album.coverPhotoId) return album.coverPhotoId;
  return album.photoIds[0] ?? null;
}
