import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

async function createWallNote(server: TestServer, text: string) {
  const created = await server.app.inject({
    method: 'POST',
    url: '/api/notes',
    payload: { text, sourceModule: 'wall' },
  });
  expect(created.statusCode).toBe(201);
  return created.json() as { id: string };
}

describe('随心贴便签形状', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-shape-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('便签宽高随墙面保存，重启服务后仍然是拖好的形状', async () => {
    const note = await createWallNote(server, '形状要留下来');
    const saved = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'cork',
        items: [
          {
            id: 'shape-1',
            type: 'note',
            noteId: note.id,
            paperColor: '#f3e7c9',
            x: 0.4,
            y: 0.4,
            scale: 1,
            rotation: 0,
            zIndex: 1,
            width: 1.6,
            height: 0.75,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    await server.close();
    server = await startServer(dataDir);
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(wall.wall.items).toHaveLength(1);
    expect(wall.wall.items[0].width).toBe(1.6);
    expect(wall.wall.items[0].height).toBe(0.75);
  });

  it('缺少宽高的老便签按 1:1 保存，越界宽高被夹在 0.5～2.4', async () => {
    const plain = await createWallNote(server, '老便签');
    const extreme = await createWallNote(server, '很宽的便签');
    const saved = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'linen',
        items: [
          {
            id: 'shape-plain',
            type: 'note',
            noteId: plain.id,
            paperColor: '#f6d8d2',
            x: 0.3,
            y: 0.3,
            scale: 1,
            rotation: 0,
            zIndex: 1,
          },
          {
            id: 'shape-extreme',
            type: 'note',
            noteId: extreme.id,
            paperColor: '#dfe8dc',
            x: 0.6,
            y: 0.6,
            scale: 1,
            rotation: 0,
            zIndex: 2,
            width: 9,
            height: 0.1,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const byId = new Map(wall.wall.items.map((item: { id: string }) => [item.id, item]));
    expect(byId.get('shape-plain')).toMatchObject({ width: 1, height: 1 });
    expect(byId.get('shape-extreme')).toMatchObject({ width: 2.4, height: 0.5 });
  });

  it('便签可以拖到首屏之外，坐标原样保存', async () => {
    const far = await createWallNote(server, '贴到远处的便签');
    const saved = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'cork',
        items: [
          {
            id: 'shape-far',
            type: 'note',
            noteId: far.id,
            paperColor: '#e2e6f0',
            x: 2.4,
            y: -1.5,
            scale: 1,
            rotation: 0,
            zIndex: 1,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(wall.wall.items[0]).toMatchObject({ x: 2.4, y: -1.5 });
  });
});
