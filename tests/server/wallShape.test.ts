import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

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

  it('缺少宽高的老便签按 1:1 保存，宽高不设上下限，非正值回落到极小正值', async () => {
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
            width: 40,
            height: 0.001,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const byId = new Map(wall.wall.items.map((item: { id: string }) => [item.id, item]));
    expect(byId.get('shape-plain')).toMatchObject({ width: 1, height: 1 });
    expect(byId.get('shape-extreme')).toMatchObject({ width: 40, height: 0.001 });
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

  it('拍立得相纸大小与形状随墙面保存，重启后仍然保持', async () => {
    const photoA = await importOne(server.app, 'wide.jpg', '#9a5b3a');
    const photoB = await importOne(server.app, 'old.jpg', '#3a6b9a');
    const saved = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'cork',
        items: [
          {
            id: 'polaroid-wide',
            type: 'polaroid',
            photoId: photoA.id,
            noteId: null,
            caption: '宽一点的相纸',
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
            zIndex: 1,
            width: 1.7,
            height: 0.55,
          },
          {
            id: 'polaroid-old',
            type: 'polaroid',
            photoId: photoB.id,
            noteId: null,
            caption: '',
            x: 0.3,
            y: 0.7,
            scale: 1,
            rotation: 0,
            zIndex: 2,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    await server.close();
    server = await startServer(dataDir);
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const byId = new Map(wall.wall.items.map((item: { id: string }) => [item.id, item]));
    expect(byId.get('polaroid-wide')).toMatchObject({ width: 1.7, height: 0.55 });
    // 老拍立得没有宽高时按 1:1 保存，外观不变
    expect(byId.get('polaroid-old')).toMatchObject({ width: 1, height: 1 });
  });
});
