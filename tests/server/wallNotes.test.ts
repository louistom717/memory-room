import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

describe('随心贴便签长期保留', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-notes-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新建随笔并贴到墙上后，接口同时返回随笔正文与便签位置', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '今天路过一棵开花的树', sourceModule: 'wall' },
    });
    expect(created.statusCode).toBe(201);
    const note = created.json();

    const saved = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'cork',
        items: [
          {
            id: 'sticky-1',
            type: 'note',
            noteId: note.id,
            paperColor: '#f3e7c9',
            x: 0.3,
            y: 0.3,
            scale: 1,
            rotation: -4.5,
            zIndex: 1,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    const wall = await server.app.inject({ method: 'GET', url: '/api/wall' });
    const body = wall.json();
    expect(body.notes.find((entry: { id: string }) => entry.id === note.id)?.text).toBe(
      '今天路过一棵开花的树',
    );
    expect(body.wall.items).toHaveLength(1);
    expect(body.wall.items[0].noteId).toBe(note.id);
  });

  it('重启服务后便签与墙上位置仍然存在', async () => {
    await server.close();
    server = await startServer(dataDir);
    const wall = await server.app.inject({ method: 'GET', url: '/api/wall' });
    const body = wall.json();
    expect(body.notes).toHaveLength(1);
    expect(body.notes[0].text).toBe('今天路过一棵开花的树');
    expect(body.wall.items[0].noteId).toBe(body.notes[0].id);
  });

  it('便签随笔被删除时，主动清理墙上的便签而不是留下空壳', async () => {
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const noteId = wall.notes[0].id;
    const removed = await server.app.inject({ method: 'DELETE', url: `/api/notes/${noteId}` });
    expect(removed.statusCode).toBe(200);

    const after = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(after.notes).toHaveLength(0);
    expect(after.wall.items).toHaveLength(0);
  });
});
