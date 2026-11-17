import { describe, expect, it } from 'vitest';
import { STYLE_PRESETS, buildAlbumPages, noteTextByPhoto } from '../../src/shared/albumLayout.ts';
import type { Album, Note, Photo } from '../../src/shared/types.ts';

function photo(id: string, takenAt: string): Photo {
  return {
    id,
    originalName: `${id}.jpg`,
    originalPath: `originals/${id}.jpg`,
    thumbPath: `thumbs/${id}_640.webp`,
    thumbs: {
      '240': `thumbs/${id}_240.webp`,
      '640': `thumbs/${id}_640.webp`,
      '1600': `thumbs/${id}_1600.webp`,
    },
    takenAt,
    takenAtSource: 'exif',
    importedAt: takenAt,
    width: 100,
    height: 100,
    fileSize: 1,
    hash: `sha256:${id}`,
    mimeType: 'image/jpeg',
    accentColor: '#888888',
    deletedAt: null,
  };
}

function note(id: string, text: string, photoIds: string[]): Note {
  return {
    id,
    text,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    photoIds,
    sourceModule: 'album',
    calendarReminder: null,
  };
}

const photos = [photo('a', '2025-08-01T10:00:00'), photo('b', '2025-08-02T10:00:00'), photo('c', '2025-08-03T10:00:00')];

function album(stylePreset: Album['stylePreset']): Album {
  return {
    id: 'album-1',
    title: '测试影集',
    coverPhotoId: 'c',
    photoIds: ['a', 'b', 'c'],
    stylePreset,
    typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastExportAt: null,
  };
}

describe('共享影集版式', () => {
  it('四套预设都生成封面，并按照片顺序分页', () => {
    for (const style of Object.keys(STYLE_PRESETS) as Album['stylePreset'][]) {
      const pages = buildAlbumPages({ album: album(style), photos, notes: [] });
      expect(pages[0].kind).toBe('cover');
      expect(pages[0].blocks[0].photoId).toBe('c');
      expect(pages[0].title).toBe('测试影集');
      const photoPages = pages.filter((p) => p.kind === 'photos');
      expect(photoPages.length).toBe(Math.ceil(3 / STYLE_PRESETS[style].photosPerPage));
      const rendered = photoPages.flatMap((p) => p.blocks.map((b) => b.photoId));
      expect(rendered).toEqual(['a', 'b', 'c']);
      for (const page of photoPages) {
        expect(page.blocks.length).toBeLessThanOrEqual(STYLE_PRESETS[style].photosPerPage);
        for (const block of page.blocks) {
          expect(block.w).toBeGreaterThan(0);
          expect(block.h).toBeGreaterThan(0);
          expect(block.x + block.w).toBeLessThanOrEqual(1.0001);
          expect(block.y + block.h).toBeLessThanOrEqual(1.0001);
        }
      }
    }
  });

  it('includeNotes 为 false 时不带随笔正文，为 true 时按照片合并多条随笔', () => {
    const notes = [note('n1', '第一句', ['a']), note('n2', '第二句', ['a', 'b'])];

    const withNotes = buildAlbumPages({ album: album('editorial'), photos, notes });
    expect(withNotes[1].blocks[0].noteText).toBe('第一句\n第二句');

    const withoutNotes = buildAlbumPages({ album: album('editorial'), photos, notes, includeNotes: false });
    expect(withoutNotes[1].blocks[0].noteText).toBeUndefined();

    const map = noteTextByPhoto(notes);
    expect(map.get('b')).toBe('第二句');
    expect(map.get('c')).toBeUndefined();
  });

  it('照片被删除后自动跳过，不影响其余页序', () => {
    const remaining = photos.filter((p) => p.id !== 'b');
    const pages = buildAlbumPages({ album: album('cinema'), photos: remaining, notes: [] });
    const rendered = pages.filter((p) => p.kind === 'photos').flatMap((p) => p.blocks.map((b) => b.photoId));
    expect(rendered).toEqual(['a', 'c']);
  });
});
