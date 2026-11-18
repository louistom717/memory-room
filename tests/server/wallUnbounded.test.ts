import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

describe('随心贴无限画布：服务端保存接受大范围坐标', () => {
  let dataDir: string;
  let server: TestServer;
  let noteId = '';

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-unbounded-');
    server = await startServer(dataDir);
    const noteRes = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '拖到很远的地方也还在', sourceModule: 'wall' },
    });
    expect(noteRes.statusCode).toBe(201);
    noteId = noteRes.json().id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('负数与超过首屏数十倍的坐标原样返回，重启后位置不变', async () => {
    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'cork',
        items: [
          {
            id: 'note-far',
            type: 'note',
            noteId,
            paperColor: '#f3e7c9',
            x: -37.5,
            y: 64.25,
            scale: 1,
            rotation: 0,
            zIndex: 1,
          },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const saved = res.json();
    expect(saved.items[0].x).toBe(-37.5);
    expect(saved.items[0].y).toBe(64.25);

    // 重启后重新从磁盘读取，确认没有在加载时被夹回
    await server.close();
    server = await startServer(dataDir);
    const reread = await server.app.inject({ method: 'GET', url: '/api/wall' });
    expect(reread.statusCode).toBe(200);
    const wall = reread.json().wall;
    expect(wall.items[0].x).toBe(-37.5);
    expect(wall.items[0].y).toBe(64.25);
  });
});
