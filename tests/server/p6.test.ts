import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';
import { PAPER_COLORS, WALL_COORD_MAX, WALL_COORD_MIN, WALL_MAX_ITEMS, WALLPAPER_KEYS } from '../../src/shared/wall.ts';

async function getWall(server: TestServer) {
  const res = await server.app.inject({ method: 'GET', url: '/api/wall' });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('P6 随心贴：便签、拍立得、墙纸与持久化', () => {
  let dataDir: string;
  let server: TestServer;
  let photo: { id: string };
  let noteId = '';

  beforeAll(async () => {
    dataDir = await tempDir('memory-p6-');
    server = await startServer(dataDir);
    photo = await importOne(server.app, 'p6-a.jpg', '#8a6b45');
    const noteRes = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '今天下午的光很好，猫在窗台上睡了一下午。', sourceModule: 'wall' },
    });
    expect(noteRes.statusCode).toBe(201);
    noteId = noteRes.json().id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('空墙默认软木墙纸；贴一张便签 + 一张拍立得后都能读回', async () => {
    const initial = await getWall(server);
    expect(initial.wall.wallpaper).toBe('cork');
    expect(initial.wall.items).toEqual([]);

    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'cork',
        items: [
          { id: 'note-1', type: 'note', noteId, paperColor: PAPER_COLORS[1].value, x: 0.24, y: 0.3, scale: 1, rotation: -4.5, zIndex: 1 },
          { id: 'pola-1', type: 'polaroid', photoId: photo.id, caption: '夏天的风', x: 0.62, y: 0.4, scale: 1.2, rotation: 3, zIndex: 2 },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const saved = res.json();
    expect(saved.items).toHaveLength(2);
    expect(saved.items[0].type).toBe('note');
    expect(saved.items[0].paperColor).toBe(PAPER_COLORS[1].value);
    expect(saved.items[1].type).toBe('polaroid');
    expect(saved.items[1].caption).toBe('夏天的风');

    const reread = await getWall(server);
    expect(reread.wall.items).toHaveLength(2);
    // GET 同时带上随笔，便签文字才能直接渲染
    const note = reread.notes.find((n: { id: string }) => n.id === noteId);
    expect(note.text).toContain('猫在窗台上');
  });

  it('换墙纸不挪动已贴物品，位置与样式原样保留', async () => {
    const before = await getWall(server);
    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'dusk',
        items: before.wall.items,
      },
    });
    expect(res.statusCode).toBe(200);
    const after = res.json();
    expect(after.wallpaper).toBe('dusk');
    expect(after.items.map((item: { id: string; x: number; y: number }) => [item.id, item.x, item.y])).toEqual(
      before.wall.items.map((item: { id: string; x: number; y: number }) => [item.id, item.x, item.y]),
    );
    expect((await getWall(server)).wall.wallpaper).toBe('dusk');
  });

  it('越界尺寸/坐标/倾斜被夹紧，未知墙纸与纸色退回默认值', async () => {
    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'gold',
        items: [
          { id: 'note-1', type: 'note', noteId, paperColor: '#123456', x: -9, y: 5, scale: 9, rotation: 88, zIndex: 1 },
          { id: 'pola-1', type: 'polaroid', photoId: photo.id, caption: 'x'.repeat(120), x: 0.5, y: 0.5, scale: 0.01, rotation: -88, zIndex: 2 },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const saved = res.json();
    expect(saved.wallpaper).toBe('cork');
    expect(saved.items[0].x).toBe(WALL_COORD_MIN);
    expect(saved.items[0].y).toBe(WALL_COORD_MAX);
    expect(saved.items[0].scale).toBe(3);
    expect(saved.items[0].rotation).toBe(15);
    expect(saved.items[0].paperColor).toBe(PAPER_COLORS[0].value);
    expect(saved.items[1].scale).toBe(0.4);
    expect(saved.items[1].rotation).toBe(-15);
    expect(saved.items[1].caption).toHaveLength(60);
  });

  it('引用不存在的随笔/照片、重复 id、超量都返回 400，且不写坏现有墙', async () => {
    const before = await getWall(server);

    const badNote = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        items: [{ id: 'x1', type: 'note', noteId: 'missing-note', paperColor: '#f3e7c9', x: 0.3, y: 0.3, scale: 1, rotation: 0, zIndex: 1 }],
      },
    });
    expect(badNote.statusCode).toBe(400);

    const badPhoto = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        items: [{ id: 'x2', type: 'polaroid', photoId: 'missing-photo', caption: '', x: 0.3, y: 0.3, scale: 1, rotation: 0, zIndex: 1 }],
      },
    });
    expect(badPhoto.statusCode).toBe(400);

    const duplicate = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        items: [
          { id: 'same', type: 'note', noteId, paperColor: '#f3e7c9', x: 0.3, y: 0.3, scale: 1, rotation: 0, zIndex: 1 },
          { id: 'same', type: 'note', noteId, paperColor: '#f3e7c9', x: 0.5, y: 0.5, scale: 1, rotation: 0, zIndex: 2 },
        ],
      },
    });
    expect(duplicate.statusCode).toBe(400);

    const tooMany = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        items: Array.from({ length: WALL_MAX_ITEMS + 1 }, (_, index) => ({
          id: `bulk-${index}`,
          type: 'note',
          noteId,
          paperColor: PAPER_COLORS[0].value,
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          zIndex: index,
        })),
      },
    });
    expect(tooMany.statusCode).toBe(400);

    const after = await getWall(server);
    expect(after.wall.items).toEqual(before.wall.items);
    expect(after.wall.wallpaper).toBe(before.wall.wallpaper);
  });

  it('关掉服务再打开，墙纸与物品（含层级）都还在', async () => {
    await server.close();
    server = await startServer(dataDir);
    const reopened = await getWall(server);
    expect(WALLPAPER_KEYS).toContain(reopened.wall.wallpaper);
    expect(reopened.wall.items).toHaveLength(2);
    const ids = reopened.wall.items.map((item: { id: string }) => item.id);
    expect(ids).toEqual(['note-1', 'pola-1']);
    const polaroid = reopened.wall.items.find((item: { id: string }) => item.id === 'pola-1');
    expect(polaroid.zIndex).toBe(2);
    expect(polaroid.caption).toBe('x'.repeat(60));
  });
});
